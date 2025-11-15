"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { FileDown, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const LazyConversationChart = dynamic(
  () =>
    import("./conversation-chart").then(
      (mod) => mod.ConversationSuccessChart,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[320px] items-center justify-center text-sm text-slate-500">
        Loading chart…
      </div>
    ),
  },
);

type ConversationBucket = {
  agentId: string;
  agentName: string;
  total: number;
  successful: number;
  successRate: number;
};

type ConversationPoint = {
  date: string;
  buckets: ConversationBucket[];
};

type AgentSummary = {
  agentId: string;
  agentName: string;
  totalInteractions: number;
  successfulInteractions: number;
  successRate: number;
};

type CustomOutput = {
  id: string;
  title: string;
  value: string;
  helper: string;
  meta: string;
};

type NotificationLevel = "info" | "success" | "warning";

type NotificationItem = {
  id: string;
  title: string;
  description: string;
  timestamp: string;
  level: NotificationLevel;
};

type ReportsPayload = {
  generatedAt: string;
  lookbackDays: number;
  overall: {
    totalInteractions: number;
    successfulInteractions: number;
    successRate: number;
  };
  conversationTrend: ConversationPoint[];
  agentSummaries: AgentSummary[];
  customOutputs: CustomOutput[];
  notifications: NotificationItem[];
};

type ReportsClientProps = {
  clientName: string;
};

const formatPercent = (value: number) =>
  Number.isFinite(value) ? `${(value * 100).toFixed(1)}%` : "0%";

const formatTimestamp = (iso: string) => {
  const timestamp = new Date(iso);
  if (Number.isNaN(timestamp.getTime())) {
    return "Just now";
  }
  return timestamp.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

export const ReportsClient = ({ clientName }: ReportsClientProps) => {
  const [data, setData] = useState<ReportsPayload | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const fetchReports = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/reports", {
        method: "GET",
        credentials: "include",
      });
      const payload = (await response
        .json()
        .catch(() => null)) as ReportsPayload | { error?: string } | null;

      if (!response.ok || !payload || "error" in (payload ?? {})) {
        throw new Error(
          (payload as { error?: string } | null)?.error ??
            "Unable to load reports."
        );
      }

      setData(payload as ReportsPayload);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load reports."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchReports();
  }, [fetchReports]);

  const handleExport = useCallback(() => {
    if (typeof window === "undefined") {
      return;
    }
    setIsExporting(true);
    window.print();
    setTimeout(() => {
      setIsExporting(false);
    }, 600);
  }, []);

  const chartData = useMemo(() => {
    if (!data?.conversationTrend.length) {
      return [];
    }
    const formatter = new Intl.DateTimeFormat(undefined, {
      month: "short",
      day: "numeric",
    });
    return data.conversationTrend.map((point) => {
      const label = formatter.format(new Date(`${point.date}T00:00:00`));
      const row: Record<string, string | number> = { label };
      point.buckets.forEach((bucket) => {
        row[bucket.agentName] = Number(
          (bucket.successRate * 100).toFixed(1)
        );
      });
      return row;
    });
  }, [data]);

  const agentNames = useMemo(() => {
    if (!data?.agentSummaries.length) {
      return [];
    }
    return data.agentSummaries.map((agent) => agent.agentName);
  }, [data]);

  const renderNotifications = () => {
    if (!data?.notifications.length) {
      return (
        <p className="text-sm text-slate-500">
          Nothing new right now. We will surface alerts here when the agent detects notable shifts.
        </p>
      );
    }

    const levelStyles: Record<NotificationLevel, string> = {
      info: "bg-slate-100 text-slate-700",
      success: "bg-emerald-100 text-emerald-700",
      warning: "bg-amber-100 text-amber-700",
    };

    return (
      <ul className="space-y-3">
        {data.notifications.map((notification) => (
          <li
            key={notification.id}
            className="rounded-xl border border-slate-100 bg-white/80 px-4 py-3"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">
                {notification.title}
              </p>
              <span
                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${levelStyles[notification.level]}`}
              >
                {notification.level}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              {notification.description}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {notification.timestamp}
            </p>
          </li>
        ))}
      </ul>
    );
  };

  const renderCustomOutputs = () => {
    if (!data?.customOutputs.length) {
      return (
        <p className="text-sm text-slate-500">
          Custom KPIs will appear after your agent books meetings or triggers workflows.
        </p>
      );
    }

    return (
      <div className="space-y-4">
        {data.customOutputs.map((output) => (
          <div
            key={output.id}
            className="rounded-2xl border border-slate-100 bg-slate-50 px-4 py-3"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  {output.title}
                </p>
                <p className="text-xs text-slate-500">{output.meta}</p>
              </div>
              <p className="text-2xl font-semibold text-slate-900">
                {output.value}
              </p>
            </div>
            <p className="mt-2 text-sm text-slate-600">{output.helper}</p>
          </div>
        ))}
      </div>
    );
  };

  if (error) {
    return (
      <Card className="border-slate-200 bg-white shadow-sm">
        <CardHeader>
          <CardTitle className="text-base">Unable to load reports</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button onClick={() => void fetchReports()}>Try again</Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription>Lookback window</CardDescription>
            <CardTitle className="text-3xl">
              {data?.lookbackDays ?? 14}d
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-500">
            Last synced {data ? formatTimestamp(data.generatedAt) : "…"}
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription>Total interactions</CardDescription>
            <CardTitle className="text-3xl">
              {data?.overall.totalInteractions ?? (isLoading ? "…" : 0)}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-500">
            {data?.overall.successfulInteractions ?? 0} marked as successful
          </CardContent>
        </Card>

        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardDescription>Success rate</CardDescription>
            <CardTitle className="text-3xl">
              {data ? formatPercent(data.overall.successRate) : "…"}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-slate-500">
            Powered by {clientName}&rsquo;s assigned agents
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="border-b border-slate-100 pb-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div>
                <CardTitle className="text-lg">
                  Conversation success by agent
                </CardTitle>
                <CardDescription>
                  Success rate per agent over the past {data?.lookbackDays ?? 14} days.
                </CardDescription>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={handleExport}
                  size="sm"
                  variant="outline"
                  disabled={isExporting || isLoading}
                >
                  <FileDown className="mr-2 size-4" />
                  Export PDF
                </Button>
                <Button
                  onClick={() => void fetchReports()}
                  size="sm"
                  variant="default"
                  disabled={isLoading}
                >
                  <RefreshCw
                    className={`mr-2 size-4 ${
                      isLoading ? "animate-spin" : ""
                    }`}
                  />
                  Refresh
                </Button>
              </div>
            </div>
            {data?.agentSummaries.length ? (
              <div className="mt-4 flex flex-wrap gap-2">
                {data.agentSummaries.map((summary) => (
                  <Badge
                    key={summary.agentId}
                    variant="secondary"
                    className="bg-slate-100 text-xs text-slate-700"
                  >
                    {summary.agentName}: {formatPercent(summary.successRate)}
                  </Badge>
                ))}
              </div>
            ) : null}
          </CardHeader>
          <CardContent className="pt-6">
            {isLoading && !data ? (
              <div className="flex h-[320px] items-center justify-center text-sm text-slate-500">
                Loading latest metrics…
              </div>
            ) : chartData.length && agentNames.length ? (
              <LazyConversationChart data={chartData} agentNames={agentNames} />
            ) : (
              <div className="flex h-[300px] flex-col items-center justify-center gap-2 text-sm text-slate-500">
                <p>No interactions recorded in this window.</p>
                <p className="text-xs text-slate-400">
                  Start a conversation with your agent to unlock the graph.
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6">
          <Card className="border-slate-200 bg-white shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg">Custom outputs</CardTitle>
              <CardDescription>
                Sample KPIs captured from agent automations.
              </CardDescription>
            </CardHeader>
            <CardContent>{renderCustomOutputs()}</CardContent>
          </Card>

          <Card className="border-slate-200 bg-white shadow-sm">
            <CardHeader>
              <CardTitle className="text-lg">Notifications</CardTitle>
              <CardDescription>
                Real-time updates about bookings, alerts, and follow-ups.
              </CardDescription>
            </CardHeader>
            <CardContent>{renderNotifications()}</CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};


