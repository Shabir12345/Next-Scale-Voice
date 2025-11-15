"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Mic2,
  PieChart as PieChartIcon,
  Sparkles,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import {
  DemoTimeRange,
  getDemoAnalytics,
  type DemoAnalyticsPayload,
} from "@/lib/demo/analytics-dashboard";

const TIME_RANGES: { label: string; value: DemoTimeRange }[] = [
  { label: "7 days", value: "7d" },
  { label: "30 days", value: "30d" },
  { label: "90 days", value: "90d" },
];

const TREND_METRICS = {
  interactions: { label: "Interactions", color: "hsl(var(--primary))" },
  conversions: { label: "Automations", color: "#22c55e" },
  escalations: { label: "Escalations", color: "#f97316" },
};

type TrendMetricKey = keyof typeof TREND_METRICS;

const statusVariants: Record<
  DemoAnalyticsPayload["recentInteractions"][number]["status"],
  { label: string; tone: string }
> = {
  success: { label: "Resolved", tone: "bg-emerald-100 text-emerald-900 border-emerald-200" },
  pending: { label: "In queue", tone: "bg-amber-100 text-amber-900 border-amber-200" },
  needs_follow_up: { label: "Needs review", tone: "bg-rose-100 text-rose-900 border-rose-200" },
};

const percentageFormatter = new Intl.NumberFormat(undefined, {
  style: "percent",
  maximumFractionDigits: 0,
});

const sentimentFormatter = new Intl.NumberFormat(undefined, {
  maximumFractionDigits: 1,
});

const numberFormatter = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

const dateFormatter = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});

export const DeveloperAnalyticsDemo = () => {
  const [range, setRange] = useState<DemoTimeRange>("30d");
  const [visibleMetrics, setVisibleMetrics] = useState<TrendMetricKey[]>(["interactions", "conversions"]);

  const analytics = useMemo(() => getDemoAnalytics(range), [range]);

  const handleToggleMetric = (metric: TrendMetricKey) => {
    setVisibleMetrics((current) => {
      if (current.includes(metric)) {
        return current.length === 1 ? current : current.filter((key) => key !== metric);
      }
      return [...current, metric];
    });
  };

  const summaryCards = [
    {
      key: "interactions",
      label: "Voice interactions",
      icon: Activity,
      value: numberFormatter.format(analytics.summary.totalInteractions),
      delta: analytics.summary.totalChange,
      helper: "vs prior period",
    },
    {
      key: "automation",
      label: "Automation success",
      icon: Sparkles,
      value: percentageFormatter.format(analytics.summary.automationRate),
      delta: analytics.summary.automationChange,
      helper: "playbooks completed",
    },
    {
      key: "handleTime",
      label: "Avg handle time",
      icon: Clock,
      value: `${analytics.summary.avgHandle}s`,
      delta: analytics.summary.avgHandleChange,
      helper: "faster is better",
      inverse: true,
    },
    {
      key: "csat",
      label: "Client CSAT",
      icon: Mic2,
      value: sentimentFormatter.format(analytics.summary.csat),
      delta: analytics.summary.csatChange,
      helper: "/ 5 satisfaction",
    },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-slate-50 to-blue-50 p-6 shadow-sm">
        <div className="flex flex-col gap-3">
          <p className="text-sm font-semibold uppercase text-blue-500">Demo workspace overview</p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">Operational intelligence</h1>
              <p className="max-w-2xl text-sm text-slate-600">
                Real-time view of agent automation, client adoption, and voice quality. These widgets pull the same
                signals you collect under Agents, Tools, Voice, and Reports—now stitched together for an executive-ready
                story.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {TIME_RANGES.map(({ label, value }) => (
                <Button
                  key={value}
                  variant={value === range ? "default" : "outline"}
                  size="sm"
                  onClick={() => setRange(value)}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
        </div>
        <p className="text-xs uppercase tracking-wide text-slate-500">{analytics.rangeLabel}</p>
      </header>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards.map(({ key, label, icon: Icon, value, delta, helper, inverse }) => (
          <Card key={key} className="border border-slate-200 bg-white shadow-sm">
            <CardHeader className="flex flex-row items-start justify-between gap-3 pb-2">
              <div>
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
                <div className="mt-3 text-2xl font-semibold text-slate-900">{value}</div>
              </div>
              <div className="rounded-full bg-slate-100 p-2 text-slate-600">
                <Icon className="h-5 w-5" />
              </div>
            </CardHeader>
            <CardContent className="flex items-center justify-between">
              <div className="text-xs text-slate-500">{helper}</div>
              <DeltaPill value={delta} inverse={inverse} />
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="border border-slate-200 shadow-sm">
          <CardHeader className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
            <div>
              <CardTitle className="text-lg text-slate-900">Interaction throughput</CardTitle>
              <CardDescription>
                Combined view of interactions, successful automations, and escalations during {analytics.rangeLabel}.
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {(Object.keys(TREND_METRICS) as TrendMetricKey[]).map((metric) => (
                <Button
                  key={metric}
                  size="sm"
                  variant={visibleMetrics.includes(metric) ? "default" : "ghost"}
                  className={cn(
                    "border border-slate-200",
                    visibleMetrics.includes(metric) && "bg-slate-900 text-white hover:bg-slate-800",
                  )}
                  onClick={() => handleToggleMetric(metric)}
                >
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: TREND_METRICS[metric].color }}
                    />
                    {TREND_METRICS[metric].label}
                  </span>
                </Button>
              ))}
            </div>
          </CardHeader>
          <CardContent className="h-80">
            <ResponsiveContainer>
              <ComposedChart data={analytics.interactionTrend} margin={{ left: 0, right: 0, top: 10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.25} />
                <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 12 }} />
                <YAxis
                  yAxisId="volume"
                  stroke="hsl(var(--muted-foreground))"
                  tick={{ fontSize: 12 }}
                  allowDecimals={false}
                />
                <YAxis
                  yAxisId="time"
                  orientation="right"
                  stroke="hsl(var(--muted-foreground))"
                  tick={{ fontSize: 12 }}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    borderRadius: "0.75rem",
                    backgroundColor: "hsl(var(--background))",
                    borderColor: "hsl(var(--border))",
                    boxShadow: "var(--shadow-sm)",
                  }}
                />
                {visibleMetrics.includes("interactions") && (
                  <Area
                    yAxisId="volume"
                    type="monotone"
                    dataKey="interactions"
                    stroke={TREND_METRICS.interactions.color}
                    fill={TREND_METRICS.interactions.color}
                    fillOpacity={0.12}
                    strokeWidth={2.5}
                  />
                )}
                {visibleMetrics.includes("conversions") && (
                  <Line
                    yAxisId="volume"
                    type="monotone"
                    dataKey="conversions"
                    stroke={TREND_METRICS.conversions.color}
                    strokeWidth={2.5}
                    dot={false}
                  />
                )}
                {visibleMetrics.includes("escalations") && (
                  <Bar
                    yAxisId="volume"
                    dataKey="escalations"
                    fill={TREND_METRICS.escalations.color}
                    radius={[6, 6, 0, 0]}
                    barSize={18}
                  />
                )}
                <Line
                  yAxisId="time"
                  type="monotone"
                  dataKey="avgHandle"
                  stroke="#64748b"
                  strokeDasharray="4 4"
                  strokeWidth={2}
                  dot={false}
                  name="Avg handle (sec)"
                />
                <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: 12 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card className="border border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-900">Sentiment & CSAT trend</CardTitle>
            <CardDescription>Rolling view ties directly into the Reports > Conversations export.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-56">
              <ResponsiveContainer>
                <LineChart data={analytics.sentimentTrend}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.25} />
                  <XAxis dataKey="label" stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} />
                  <YAxis stroke="hsl(var(--muted-foreground))" tick={{ fontSize: 11 }} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "0.75rem",
                      backgroundColor: "hsl(var(--background))",
                      borderColor: "hsl(var(--border))",
                    }}
                  />
                  <Line type="monotone" dataKey="csat" stroke="#2563eb" strokeWidth={2.5} dot={false} />
                  <Line type="monotone" dataKey="sentiment" stroke="#22c55e" strokeWidth={2.5} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
            <div className="grid gap-3 text-sm">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <div>
                  <p className="text-xs uppercase text-slate-500">Automation coverage</p>
                  <p className="text-base font-semibold text-slate-900">
                    {percentageFormatter.format(analytics.automationCoverage.coverage)}
                  </p>
                </div>
                <Badge variant="secondary" className="bg-emerald-100 text-emerald-900">
                  +5% vs last quarter
                </Badge>
              </div>
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span>{analytics.automationCoverage.liveEscalations} live escalations / wk</span>
                <span>{percentageFormatter.format(analytics.automationCoverage.autoHandOffRate)} auto handoffs</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2 border border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-900">Tool execution performance</CardTitle>
            <CardDescription>Mock data mirrors the usage you record in Tools & Reports.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="h-64">
              <ResponsiveContainer>
                <BarChart data={analytics.toolUsage} margin={{ left: 0, right: 0, top: 10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" strokeOpacity={0.25} />
                  <XAxis dataKey="tool" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="usage" orientation="left" stroke="hsl(var(--muted-foreground))" />
                  <YAxis yAxisId="success" orientation="right" stroke="hsl(var(--muted-foreground))" tickFormatter={(value) => `${Math.round(value * 100)}%`} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: "0.75rem",
                      backgroundColor: "hsl(var(--background))",
                      borderColor: "hsl(var(--border))",
                    }}
                  />
                  <Bar yAxisId="usage" dataKey="usage" fill="hsl(var(--primary))" radius={[6, 6, 0, 0]} barSize={26} />
                  <Line
                    yAxisId="success"
                    type="monotone"
                    dataKey="successRate"
                    stroke="#16a34a"
                    strokeWidth={2.5}
                    dot={{ r: 3, fill: "#16a34a" }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="border border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-900">Channel mix</CardTitle>
            <CardDescription>Pairs with Voice + Messaging toggles inside each agent.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="mx-auto h-64 w-full max-w-xs">
              <ResponsiveContainer>
                <PieChart>
                  <Tooltip
                    contentStyle={{
                      borderRadius: "0.75rem",
                      backgroundColor: "hsl(var(--background))",
                      borderColor: "hsl(var(--border))",
                    }}
                  />
                  <Pie
                    data={analytics.channelMix}
                    innerRadius={50}
                    outerRadius={80}
                    paddingAngle={3}
                    dataKey="value"
                  >
                    {analytics.channelMix.map((entry, index) => (
                      <Cell
                        key={entry.channel}
                        fill={["#2563eb", "#22d3ee", "#f97316", "#6366f1"][index % 4]}
                      />
                    ))}
                  </Pie>
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="space-y-2 text-sm">
              {analytics.channelMix.map((channel) => (
                <div key={channel.channel} className="flex items-center justify-between rounded-md bg-slate-50 px-3 py-2">
                  <span className="font-medium text-slate-700">{channel.channel}</span>
                  <span className="text-slate-500">{channel.value}%</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2 border border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-900">Agent performance</CardTitle>
            <CardDescription>Quick audit of the agents you track under Agents & Voice.</CardDescription>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="py-2">Agent</th>
                  <th className="py-2">Success rate</th>
                  <th className="py-2">Avg handle</th>
                  <th className="py-2">CSAT</th>
                  <th className="py-2 text-right">Escalations</th>
                </tr>
              </thead>
              <tbody>
                {analytics.agentPerformance.map((agent) => (
                  <tr key={agent.id} className="border-t border-slate-100">
                    <td className="py-3 font-medium text-slate-700">{agent.agent}</td>
                    <td className="py-3">
                      <div className="flex items-center gap-2">
                        <ProgressBar value={agent.successRate * 100} color="bg-emerald-500" />
                        <span>{percentageFormatter.format(agent.successRate)}</span>
                      </div>
                    </td>
                    <td className="py-3 text-slate-600">{agent.avgHandle}s</td>
                    <td className="py-3 text-slate-600">{agent.satisfaction.toFixed(1)}</td>
                    <td className="py-3 text-right text-slate-600">{agent.escalations}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="border border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-900">Client health</CardTitle>
            <CardDescription>Mirror of the Clients view with quick adoption signals.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {analytics.clientHealth.map((client) => (
              <div key={client.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{client.client}</p>
                    <p className="text-xs text-slate-500">{client.licenses} seats • {client.lastActive}</p>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      "capitalize",
                      client.risk === "low" && "border-emerald-200 bg-emerald-50 text-emerald-900",
                      client.risk === "medium" && "border-amber-200 bg-amber-50 text-amber-900",
                      client.risk === "high" && "border-rose-200 bg-rose-50 text-rose-900",
                    )}
                  >
                    {client.risk} risk
                  </Badge>
                </div>
                <div className="mt-3">
                  <p className="text-xs uppercase text-slate-500">Adoption</p>
                  <ProgressBar value={client.adoption * 100} color="bg-blue-600" />
                  <p className="mt-1 text-xs text-slate-500">{percentageFormatter.format(client.adoption)}</p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <Card className="border border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-slate-900">Voice quality</CardTitle>
            <CardDescription>Uses the same telemetry collected in Voice → Live monitoring.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <MetricRow label="Round-trip latency" helper="Target &lt; 700 ms">
              <span className="text-sm font-semibold text-slate-900">{analytics.voiceQuality.latencyMs} ms</span>
            </MetricRow>
            <MetricRow label="Stream stability">
              <ProgressStat value={analytics.voiceQuality.stability} tone="emerald" />
            </MetricRow>
            <MetricRow label="Word accuracy">
              <ProgressStat value={analytics.voiceQuality.wordAccuracy} tone="blue" />
            </MetricRow>
            <MetricRow label="Call drop rate" helper="Alert if > 3%">
              <ProgressStat value={1 - analytics.voiceQuality.callDropRate} tone="amber" inverse />
            </MetricRow>
            <MetricRow label="Waveform health">
              <ProgressStat value={analytics.voiceQuality.waveformHealth} tone="purple" />
            </MetricRow>
          </CardContent>
        </Card>

        <Card className="border border-slate-200 shadow-sm">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-lg text-slate-900">Recent interactions</CardTitle>
              <CardDescription>Sample pulled from Logs → Interaction archive.</CardDescription>
            </div>
            <Badge variant="secondary" className="gap-1 bg-slate-100 text-slate-800">
              <PieChartIcon className="h-3.5 w-3.5" />
              Live demo
            </Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {analytics.recentInteractions.map((interaction) => {
              const variant = statusVariants[interaction.status];
              return (
                <div key={interaction.id} className="rounded-xl border border-slate-100 bg-white p-4 shadow-[0px_1px_2px_rgba(15,23,42,0.08)]">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-semibold text-slate-900">{interaction.summary}</p>
                    <span className={cn("rounded-full border px-2 py-0.5 text-[11px] font-semibold", variant.tone)}>
                      {variant.label}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                    <span>{interaction.owner}</span>
                    <span className="h-1 w-1 rounded-full bg-slate-300" />
                    <span className="capitalize">{interaction.intent.replace(/_/g, " ")}</span>
                    <span className="h-1 w-1 rounded-full bg-slate-300" />
                    <span>{dateFormatter.format(new Date(interaction.occurred))}</span>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </section>
    </div>
  );
};

const DeltaPill = ({ value, inverse }: { value: number; inverse?: boolean }) => {
  const formatted = `${value > 0 ? "+" : ""}${Math.round(value * 100)}%`;
  const positive = inverse ? value < 0 : value > 0;
  const Icon = positive ? ArrowUpRight : ArrowDownRight;

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
        positive ? "bg-emerald-100 text-emerald-900" : "bg-rose-100 text-rose-900",
      )}
    >
      <Icon className="h-3 w-3" />
      {formatted}
    </span>
  );
};

const ProgressBar = ({ value, color = "bg-blue-600" }: { value: number; color?: string }) => {
  return (
    <div className="h-2 w-24 rounded-full bg-slate-200">
      <div className={cn("h-2 rounded-full", color)} style={{ width: `${Math.min(100, value)}%` }} />
    </div>
  );
};

const MetricRow = ({ label, helper, children }: { label: string; helper?: string; children: ReactNode }) => {
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-slate-100 bg-slate-50 p-3">
      <div className="text-xs font-semibold uppercase text-slate-500">{label}</div>
      <div className="flex items-center justify-between text-sm text-slate-700">{children}</div>
      {helper ? <p className="text-xs text-slate-500">{helper}</p> : null}
    </div>
  );
};

const ProgressStat = ({ value, tone, inverse }: { value: number; tone: "emerald" | "blue" | "amber" | "purple"; inverse?: boolean }) => {
  const palette: Record<"emerald" | "blue" | "amber" | "purple", string> = {
    emerald: "bg-emerald-500",
    blue: "bg-blue-500",
    amber: "bg-amber-500",
    purple: "bg-purple-500",
  };
  const percentageValue = inverse ? 1 - value : value;

  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 rounded-full bg-slate-200">
        <div className={cn("h-2 rounded-full", palette[tone])} style={{ width: `${Math.min(100, percentageValue * 100)}%` }} />
      </div>
      <span className="text-sm font-semibold text-slate-900">{percentageFormatter.format(value)}</span>
    </div>
  );
};

