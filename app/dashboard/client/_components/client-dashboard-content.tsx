"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  ArrowUpRight,
  Clock,
  Headphones,
  Loader2,
  Sparkles,
  TrendingUp,
  type LucideIcon,
} from "lucide-react";
import { format, subDays, eachDayOfInterval } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useSupabase } from "@/components/providers";
import { VoiceChat } from "@/components/voice/voice-chat";
import { ClientActivityChart } from "@/components/dashboard/client-activity-chart";
import { extractLatencyFromMetadata, type VoiceStyle } from "@/lib/voice";
import type { Database } from "@/types/database";
import { cn } from "@/lib/utils";

type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];

type DashboardAgent = {
  id: string;
  name: string;
  systemPrompt: string;
  voiceStyle: VoiceStyle;
  tools: Array<Record<string, unknown> | string>;
};

type ClientDashboardContentProps = {
  clientName: string;
  userEmail: string;
  agent: DashboardAgent;
  initialInteractions: InteractionRow[];
  enableRealtime?: boolean;
};

const METRIC_LOOKBACK_DAYS = 7;
const CHART_LOOKBACK_DAYS = 30;
const UPDATES_LOOKBACK_MS = 24 * 60 * 60 * 1000;

const deriveOutcome = (metadata: InteractionRow["metadata"]): string => {
  if (!metadata || typeof metadata !== "object") {
    return "Logged";
  }

  const record = metadata as Record<string, unknown>;
  const statusCandidate = record.status ?? record.outcome ?? record.result;

  if (typeof statusCandidate === "string" && statusCandidate.trim().length > 0) {
    return statusCandidate;
  }

  if (record.success === true) {
    return "Success";
  }

  if (record.success === false) {
    return "Needs follow-up";
  }

  return "Processed";
};

const isSuccessOutcome = (metadata: InteractionRow["metadata"]) => {
  if (!metadata || typeof metadata !== "object") {
    return false;
  }

  const record = metadata as Record<string, unknown>;
  if (record.success === true) {
    return true;
  }
  if (typeof record.status === "string") {
    return record.status.toLowerCase().includes("success");
  }
  if (typeof record.outcome === "string") {
    return record.outcome.toLowerCase().includes("success");
  }
  return false;
};

const formatLatencyLabel = (latencyMs: number | null) => {
  if (!latencyMs) {
    return "Collecting data";
  }
  return `${(latencyMs / 1000).toFixed(2)}s`;
};

const formatLatencyShort = (latencyMs: number | null) => {
  if (!latencyMs) {
    return "—";
  }
  return `${(latencyMs / 1000).toFixed(2)}s`;
};

const getOutcomeBadgeClasses = (outcome: string) => {
  const normalized = outcome.toLowerCase();
  if (normalized.includes("success") || normalized.includes("resolved")) {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (
    normalized.includes("fail") ||
    normalized.includes("error") ||
    normalized.includes("follow")
  ) {
    return "border-amber-200 bg-amber-50 text-amber-700";
  }
  return "border-slate-200 bg-slate-50 text-slate-600";
};

export const ClientDashboardContent = ({
  clientName,
  userEmail,
  agent,
  initialInteractions,
  enableRealtime = true,
}: ClientDashboardContentProps) => {
  const { supabase } = useSupabase();
  const [interactions, setInteractions] =
    useState<InteractionRow[]>(initialInteractions);
  const [currentNowMs, setCurrentNowMs] = useState(() => Date.now());
  const [isSubscribing, setIsSubscribing] = useState(enableRealtime);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setCurrentNowMs(Date.now());
    }, 60_000);
    return () => {
      window.clearInterval(intervalId);
    };
  }, []);

  useEffect(() => {
    if (!enableRealtime) {
      setIsSubscribing(false);
      return () => undefined;
    }

    setIsSubscribing(true);
    const channel = supabase
      .channel(`client-dashboard-${agent.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "interactions",
          filter: `agent_id=eq.${agent.id}`,
        },
        (payload) => {
          const row = payload.new as InteractionRow;
          setInteractions((previous) => {
            const exists = previous.some((interaction) => interaction.id === row.id);
            if (exists) {
              return previous;
            }
            return [row, ...previous].slice(0, 200);
          });
          setCurrentNowMs(Date.now());
        },
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setIsSubscribing(false);
        }
        if (status === "CHANNEL_ERROR") {
          setIsSubscribing(false);
          console.warn("Client dashboard real-time channel error");
        }
      });

    return () => {
      setIsSubscribing(false);
      void supabase.removeChannel(channel);
    };
  }, [agent.id, supabase, enableRealtime]);

  const numberFormatter = useMemo(() => new Intl.NumberFormat("en-US"), []);

  const recentInteractionsCount = useMemo(() => {
    const lookbackMs = METRIC_LOOKBACK_DAYS * 24 * 60 * 60 * 1000;
    return interactions.filter((interaction) => {
      const timestamp = new Date(interaction.created_at).getTime();
      return currentNowMs - timestamp <= lookbackMs;
    }).length;
  }, [currentNowMs, interactions]);

  const updatesCount = useMemo(() => {
    return interactions.filter((interaction) => {
      const timestamp = new Date(interaction.created_at).getTime();
      return currentNowMs - timestamp <= UPDATES_LOOKBACK_MS;
    }).length;
  }, [currentNowMs, interactions]);

  const latencySamples = useMemo(() => {
    return interactions
      .map((interaction) =>
        extractLatencyFromMetadata(
          (interaction.metadata as Record<string, unknown> | null) ?? null,
        ),
      )
      .filter(
        (value): value is number => typeof value === "number" && Number.isFinite(value),
      );
  }, [interactions]);

  const averageResponseMs = latencySamples.length
    ? Math.round(
        latencySamples.reduce((sum, sample) => sum + sample, 0) / latencySamples.length,
      )
    : null;

  const successRate = useMemo(() => {
    let considered = 0;
    let successes = 0;

    interactions.forEach((interaction) => {
      if (interaction.metadata) {
        considered += 1;
        if (isSuccessOutcome(interaction.metadata)) {
          successes += 1;
        }
      }
    });

    if (considered === 0) {
      return null;
    }

    return Math.round((successes / considered) * 100);
  }, [interactions]);

  const averageResponseLabel = formatLatencyLabel(averageResponseMs);
  const successRateLabel =
    successRate === null ? "Collecting data" : `${successRate}%`;

  const heroStats = useMemo<
    Array<{
      label: string;
      value: string;
      helper: string;
      icon: LucideIcon;
      accent: string;
    }>
  >(
    () => [
      {
        label: "Recent interactions",
        value: numberFormatter.format(recentInteractionsCount),
        helper: `Past ${METRIC_LOOKBACK_DAYS} days`,
        icon: Headphones,
        accent: "bg-blue-100 text-blue-900",
      },
      {
        label: "Updates available",
        value: numberFormatter.format(updatesCount),
        helper: "Last 24 hours",
        icon: Sparkles,
        accent: "bg-amber-100 text-amber-900",
      },
      {
        label: "Avg response time",
        value: averageResponseLabel,
        helper: "Live rolling average",
        icon: Clock,
        accent: "bg-emerald-100 text-emerald-900",
      },
    ],
    [averageResponseLabel, numberFormatter, recentInteractionsCount, updatesCount],
  );

  const summaryMetrics = useMemo<
    Array<{
      label: string;
      value: string;
      helper: string;
      icon: LucideIcon;
    }>
  >(
    () => [
      {
        label: `Total interactions (${METRIC_LOOKBACK_DAYS} days)`,
        value: numberFormatter.format(recentInteractionsCount),
        helper: "Aggregated across the Supabase feed",
        icon: Activity,
      },
      {
        label: "Success rate",
        value: successRateLabel,
        helper: "Based on structured metadata outcomes",
        icon: TrendingUp,
      },
      {
        label: "Avg response time",
        value: averageResponseLabel,
        helper: "Duration from request to agent reply",
        icon: Clock,
      },
    ],
    [averageResponseLabel, numberFormatter, recentInteractionsCount, successRateLabel],
  );

  const chartData = useMemo(() => {
    const endDate = new Date();
    const startDate = subDays(endDate, CHART_LOOKBACK_DAYS - 1);
    const days = eachDayOfInterval({ start: startDate, end: endDate });

    const counts = new Map<string, number>();
    days.forEach((day) => {
      counts.set(format(day, "yyyy-MM-dd"), 0);
    });

    interactions.forEach((interaction) => {
      const key = format(new Date(interaction.created_at), "yyyy-MM-dd");
      if (counts.has(key)) {
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    });

    return days.map((day) => {
      const key = format(day, "yyyy-MM-dd");
      return {
        date: format(day, "MMM d"),
        total: counts.get(key) ?? 0,
      };
    });
  }, [interactions]);

  const conversationRows = useMemo(() => {
    return [...interactions]
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 5);
  }, [interactions]);

  const liveIndicatorText = enableRealtime
    ? "Live Supabase feed"
    : "Realtime paused in demo mode";

  return (
    <div className="space-y-8">
      <section
        aria-labelledby="client-dashboard-welcome"
        className="rounded-3xl border border-blue-100 bg-gradient-to-r from-white via-blue-50 to-blue-100 px-6 py-8 shadow-sm"
      >
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-3">
            <p className="text-sm uppercase tracking-wide text-blue-600">Client workspace</p>
            <h1
              className="text-3xl font-semibold text-slate-900"
              id="client-dashboard-welcome"
            >
              Welcome back, {clientName}
            </h1>
            <p className="text-sm text-slate-600">
              Signed in as client:{" "}
              <span className="font-medium text-slate-900">{clientName}</span>{" "}
              · {userEmail}
            </p>
            <span
              aria-live="polite"
              role="status"
              className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-white/80 px-3 py-1 text-xs font-medium text-blue-700"
            >
              {isSubscribing ? (
                <Loader2 className="size-3 animate-spin" />
              ) : (
                <Sparkles className="size-3" />
              )}
              {liveIndicatorText}
            </span>
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {heroStats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-white/60 bg-white/80 p-4 shadow-sm"
            >
              <div
                className={cn(
                  "flex size-9 items-center justify-center rounded-full",
                  stat.accent,
                )}
                aria-hidden
              >
                <stat.icon className="size-4" />
              </div>
              <p className="mt-3 text-xs uppercase tracking-wide text-slate-500">
                {stat.label}
              </p>
              <p className="text-2xl font-semibold text-slate-900">{stat.value}</p>
              <p className="text-xs text-slate-500">{stat.helper}</p>
            </div>
          ))}
        </div>
      </section>

      <section
        aria-labelledby="summary-metrics-heading"
        className="grid gap-4 md:grid-cols-3"
        id="summary-metrics"
      >
        <h2 className="sr-only" id="summary-metrics-heading">
          Summary metrics
        </h2>
        {summaryMetrics.map((metric) => (
          <Card
            key={metric.label}
            className="border border-blue-100 bg-white shadow-sm transition hover:shadow-md"
          >
            <CardHeader className="space-y-2">
              <div className="flex items-center gap-2 text-sm text-slate-500">
                <metric.icon className="size-4" aria-hidden />
                <span>{metric.label}</span>
              </div>
              <CardTitle className="text-3xl font-semibold text-slate-900">
                {metric.value}
              </CardTitle>
              <CardDescription>{metric.helper}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </section>

      <section id="reports" aria-labelledby="agent-usage-heading" className="scroll-mt-24">
        <h2 className="sr-only" id="agent-usage-heading">
          Agent usage graph
        </h2>
        <ClientActivityChart data={chartData} />
      </section>

      <section
        aria-labelledby="conversation-results-heading"
        className="scroll-mt-24"
        id="interactions"
      >
        <Card className="border border-blue-100 bg-white shadow-sm">
          <CardHeader className="gap-4 md:flex md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle id="conversation-results-heading">
                Conversation results
              </CardTitle>
              <CardDescription>
                Top 5 interactions with outcomes and voice latency.
              </CardDescription>
            </div>
            <Button asChild size="sm" variant="ghost">
              <Link
                aria-label="View all conversation logs"
                className="inline-flex items-center gap-2"
                href="/dashboard/client/logs"
              >
                View All
                <ArrowUpRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-100 text-left text-sm text-slate-700">
                <caption className="sr-only">
                  Conversation results with outcomes and response times.
                </caption>
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 font-medium">Query</th>
                    <th className="px-3 py-2 font-medium">Outcome</th>
                    <th className="px-3 py-2 font-medium">Agent response time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {conversationRows.map((interaction) => {
                    const outcome = deriveOutcome(interaction.metadata);
                    const latency = extractLatencyFromMetadata(
                      (interaction.metadata as Record<string, unknown> | null) ?? null,
                    );
                    return (
                      <tr key={interaction.id} className="align-top">
                        <td className="whitespace-nowrap p-3 text-xs text-slate-500">
                          <time dateTime={interaction.created_at}>
                            {new Date(interaction.created_at).toLocaleString()}
                          </time>
                        </td>
                        <td className="max-w-sm p-3 text-slate-900">
                          <p className="line-clamp-3 whitespace-pre-wrap">{interaction.input_text}</p>
                        </td>
                        <td className="p-3">
                          <Badge
                            className={cn(
                              "rounded-full px-2.5 py-0.5 text-xs capitalize",
                              getOutcomeBadgeClasses(outcome),
                            )}
                            variant="outline"
                          >
                            {outcome}
                          </Badge>
                        </td>
                        <td className="whitespace-nowrap p-3 text-sm text-slate-700">
                          {formatLatencyShort(latency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {conversationRows.length === 0 ? (
                <div className="py-6 text-center text-sm text-slate-500">
                  No interactions yet. Start a voice chat to populate analytics.
                </div>
              ) : null}
            </div>
          </CardContent>
        </Card>
      </section>

      <section
        aria-labelledby="voice-chat-heading"
        className="scroll-mt-24 space-y-4"
        id="settings"
      >
        <div className="rounded-2xl border border-blue-100 bg-white p-6 shadow-sm">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <h2 className="text-xl font-semibold text-slate-900" id="voice-chat-heading">
                Voice chat
              </h2>
              <p className="text-sm text-slate-600">
                Launch the speech-to-text, OpenAI (lib/llm.ts), and text-to-speech pipeline powered
                by <code className="rounded bg-slate-100 px-1">lib/voice.ts</code>. Every turn is
                logged in Supabase for auditing.
              </p>
            </div>
            <Button
              asChild
              className="bg-slate-900 text-white hover:bg-slate-800"
              size="lg"
            >
              <a href="#voice-chat" aria-label="Jump to the voice chat controls">
                <Headphones className="mr-2 size-4" />
                Start Voice Chat
              </a>
            </Button>
          </div>
        </div>

        <div id="voice-chat" className="scroll-mt-24">
          {/* VoiceChat streams STT + OpenAI completions defined in lib/voice.ts and lib/llm.ts */}
          <VoiceChat
            agent={{
              id: agent.id,
              name: agent.name,
              systemPrompt: agent.systemPrompt,
              voiceStyle: agent.voiceStyle,
              tools: agent.tools,
            }}
            showToolBadges={false}
          />
        </div>
      </section>
    </div>
  );
};


