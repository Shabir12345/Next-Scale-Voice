"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Bar,
} from "recharts";
import { useSupabase } from "@/components/providers";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AnalyticsSnapshot } from "@/lib/supabase";
import { cn } from "@/lib/utils";

const INITIAL_STATE: AnalyticsSnapshot = {
  counts: {
    agents: 0,
    clients: 0,
    interactions: 0,
  },
  series: [],
  generatedAt: new Date(0).toISOString(),
};

const fetchAnalyticsSnapshot = async (signal?: AbortSignal): Promise<AnalyticsSnapshot> => {
  const response = await fetch("/api/analytics", {
    method: "GET",
    cache: "no-store",
    signal,
  });

  if (!response.ok) {
    let details: { error?: string } | null = null;
    try {
      details = await response.json();
    } catch {
      // ignore parse errors, fall back to generic message
    }
    throw new Error(details?.error ?? "Failed to load analytics metrics.");
  }

  return (await response.json()) as AnalyticsSnapshot;
};

export const AnalyticsDashboardClient = () => {
  const { supabase } = useSupabase();
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot>(INITIAL_STATE);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const numberFormatter = useMemo(
    () =>
      new Intl.NumberFormat(undefined, {
        maximumFractionDigits: 0,
      }),
    [],
  );

  const loadSnapshot = useCallback(
    async ({ showSpinner, signal }: { showSpinner?: boolean; signal?: AbortSignal } = {}) => {
      if (showSpinner) {
        setLoading(true);
      }

      try {
        const data = await fetchAnalyticsSnapshot(signal);
        setSnapshot(data);
        setError(null);
      } catch (loadError) {
        if (signal?.aborted) {
          return;
        }
        const message = loadError instanceof Error ? loadError.message : "Unexpected error.";
        setError(message);
      } finally {
        if (showSpinner) {
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    const controller = new AbortController();
    loadSnapshot({ showSpinner: true, signal: controller.signal });

    return () => {
      controller.abort();
    };
  }, [loadSnapshot]);

  useEffect(() => {
    const channel = supabase
      .channel("developer-analytics-interactions")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "interactions",
        },
        () => {
          setRefreshing(true);
          loadSnapshot()
            .catch(() => {
              // errors handled in loadSnapshot
            })
            .finally(() => {
              setRefreshing(false);
            });
        },
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadSnapshot, supabase]);

  const chartData = useMemo(() => snapshot.series, [snapshot.series]);
  const counts = snapshot.counts;
  const lastUpdatedLabel = useMemo(() => {
    if (!snapshot.generatedAt || snapshot.generatedAt === INITIAL_STATE.generatedAt) {
      return "--";
    }

    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(snapshot.generatedAt));
  }, [snapshot.generatedAt]);

  const hasData = chartData.length > 0;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div className="space-y-6">
        <Card>
          <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base sm:text-lg">Key metrics</CardTitle>
              <p className="text-sm text-muted-foreground">Realtime counts for the core Supabase tables.</p>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              <span className={cn("inline-flex items-center gap-2", refreshing && "text-primary")}>Last updated:</span>
              <span>{lastUpdatedLabel}</span>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {error && (
              <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-3">
              <MetricTile
                formatter={numberFormatter}
                label="Agents"
                value={counts.agents}
                loading={loading && counts.agents === 0}
              />
              <MetricTile
                formatter={numberFormatter}
                label="Clients"
                value={counts.clients}
                loading={loading && counts.clients === 0}
              />
              <MetricTile
                formatter={numberFormatter}
                label="Interactions logged"
                value={counts.interactions}
                loading={loading && counts.interactions === 0}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setRefreshing(true);
                  const controller = new AbortController();
                  loadSnapshot({ showSpinner: true, signal: controller.signal })
                    .catch(() => {
                      // already handled in loadSnapshot
                    })
                    .finally(() => {
                      setRefreshing(false);
                    });
                }}
                disabled={loading || refreshing}
              >
                {refreshing || loading ? "Refreshing…" : "Refresh now"}
              </Button>
              <p className="text-xs text-muted-foreground">
                Metrics automatically refresh when new interactions are inserted in Supabase.
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Operational guidance</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Enable Supabase realtime on the `interactions` table (requires the Pro plan or above) so your deployed
              dashboard mirrors this page. The channel used here stays light enough for production workloads and keeps
              operators aware of agent and client health without manual refreshes.
            </p>
            <p>
              Persist the full LLM prompts and responses in the `interactions` table. That unlocks downstream quality
              metrics—prompt success rate, hallucination review, and token cost tracking for OpenAI usage.
            </p>
            <p>
              For deeper analytics, stream interaction events to a warehouse via Supabase Edge Functions or the new
              Kafka source. That enables granular metrics like per-intent success rate and tool-call latency.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Recent interaction volume</CardTitle>
          </CardHeader>
          <CardContent className="h-72">
            {loading && !hasData ? (
              <div className="flex h-full items-center justify-center text-sm text-muted-foreground">
                Loading analytics…
              </div>
            ) : (
              <ResponsiveContainer>
                <ComposedChart data={chartData} margin={{ left: 0, right: 0, top: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.3} />
                  <XAxis
                    dataKey="date"
                    stroke="hsl(var(--muted-foreground))"
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    dataKey="total"
                    allowDecimals={false}
                    stroke="hsl(var(--muted-foreground))"
                    tick={{ fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    contentStyle={{
                      borderRadius: "0.75rem",
                      backgroundColor: "hsl(var(--background))",
                      borderColor: "hsl(var(--border))",
                      boxShadow: "var(--shadow-sm)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="total" name="Interactions" fill="hsl(var(--primary))" fillOpacity={0.3} />
                  <Line type="monotone" dataKey="total" name="Trend" stroke="hsl(var(--primary))" strokeWidth={2} />
                </ComposedChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Next steps</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Connect Grafana, Metabase, or Vercel Analytics to monitor latency and tool call behaviour. Once
              your interaction volume grows, schedule Supabase exports into a data warehouse for longer-term
              retention.
            </p>
            <p>
              Configure alerting on top of this API route. For example, trigger a Slack notification if
              interactions fall below a threshold for an hour—common when microphone permissions or LLM runtimes
              fail.
            </p>
            <p>
              Stage 4 introduces hooks for streaming events into a lakehouse. Use this page as the sanity check
              before enabling those pipelines.
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base sm:text-lg">Monitor LLM API usage</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-muted-foreground">
            <p>
              Track OpenAI request IDs and total tokens per interaction. Pair those metrics with cost dashboards
              so you can quickly identify runaway conversations or regressions after prompt updates.
            </p>
            <p>
              Alert when interactions stop logging completions altogether—it often signals misconfigured API keys or
              quota exhaustion. Combine that signal with the realtime chart above to confirm overall traffic is healthy.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

type MetricTileProps = {
  label: string;
  value: number;
  loading?: boolean;
  formatter: Intl.NumberFormat;
};

const MetricTile = ({ label, value, loading, formatter }: MetricTileProps) => {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/20 p-4">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-foreground">
        {loading ? <span className="animate-pulse">--</span> : formatter.format(value)}
      </p>
    </div>
  );
};
