import { addDays, format } from "date-fns";
import { getDemoInteractions } from "./client";

export type DemoTimeRange = "7d" | "30d" | "90d";

export type TrendPoint = {
  label: string;
  interactions: number;
  conversions: number;
  escalations: number;
  avgHandle: number;
};

export type SentimentPoint = {
  label: string;
  csat: number;
  sentiment: number;
};

export type ChannelDatum = {
  channel: string;
  value: number;
};

export type ToolUsageDatum = {
  tool: string;
  usage: number;
  successRate: number;
};

export type AgentPerformanceDatum = {
  id: string;
  agent: string;
  successRate: number;
  avgHandle: number;
  satisfaction: number;
  escalations: number;
};

export type ClientHealthDatum = {
  id: string;
  client: string;
  licenses: number;
  adoption: number;
  lastActive: string;
  risk: "low" | "medium" | "high";
};

export type VoiceQualitySnapshot = {
  latencyMs: number;
  stability: number;
  wordAccuracy: number;
  callDropRate: number;
  waveformHealth: number;
};

export type RecentInteractionSummary = {
  id: string;
  summary: string;
  owner: string;
  intent: string;
  status: "success" | "needs_follow_up" | "pending";
  occurred: string;
};

export type DemoAnalyticsPayload = {
  range: DemoTimeRange;
  rangeLabel: string;
  summary: {
    totalInteractions: number;
    totalChange: number;
    automationRate: number;
    automationChange: number;
    avgHandle: number;
    avgHandleChange: number;
    csat: number;
    csatChange: number;
  };
  interactionTrend: TrendPoint[];
  sentimentTrend: SentimentPoint[];
  channelMix: ChannelDatum[];
  toolUsage: ToolUsageDatum[];
  agentPerformance: AgentPerformanceDatum[];
  clientHealth: ClientHealthDatum[];
  voiceQuality: VoiceQualitySnapshot;
  automationCoverage: {
    coverage: number;
    liveEscalations: number;
    autoHandOffRate: number;
  };
  recentInteractions: RecentInteractionSummary[];
};

const RANGE_LABELS: Record<DemoTimeRange, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
};

const BASE_DATE = new Date("2025-03-01T12:00:00Z");

const buildTrendSeries = (days: number): TrendPoint[] => {
  return Array.from({ length: days }, (_, idx) => {
    const reverseIndex = days - idx - 1;
    const dateLabel =
      days <= 30
        ? format(addDays(BASE_DATE, -reverseIndex), "MMM d")
        : format(addDays(BASE_DATE, -reverseIndex), "MM/dd");

    const seasonal = Math.sin((idx + 2) / 2.4);
    const microTrend = Math.cos((idx + 1) / 3.1);
    const interactions = Math.round(210 + seasonal * 45 + microTrend * 18 + idx * 0.7);
    const conversions = Math.round(interactions * 0.34 + 6 * Math.cos(idx / 2.2));
    const escalations = Math.max(3, Math.round(6 + 1.5 * Math.sin(idx / 2.8)));
    const avgHandle = Math.round(46 + 7 * (1 - seasonal) + 3 * Math.sin(idx / 4));

    return {
      label: dateLabel,
      interactions,
      conversions,
      escalations,
      avgHandle,
    };
  });
};

const TREND_BY_RANGE: Record<DemoTimeRange, TrendPoint[]> = {
  "7d": buildTrendSeries(7),
  "30d": buildTrendSeries(30),
  "90d": buildTrendSeries(90),
};

const SUMMARY_BY_RANGE: Record<DemoTimeRange, DemoAnalyticsPayload["summary"]> = {
  "7d": {
    totalInteractions: 1480,
    totalChange: 0.11,
    automationRate: 0.86,
    automationChange: 0.04,
    avgHandle: 51,
    avgHandleChange: -0.06,
    csat: 4.7,
    csatChange: 0.03,
  },
  "30d": {
    totalInteractions: 5630,
    totalChange: 0.18,
    automationRate: 0.83,
    automationChange: 0.05,
    avgHandle: 53,
    avgHandleChange: -0.04,
    csat: 4.6,
    csatChange: 0.02,
  },
  "90d": {
    totalInteractions: 16240,
    totalChange: 0.24,
    automationRate: 0.8,
    automationChange: 0.06,
    avgHandle: 56,
    avgHandleChange: -0.03,
    csat: 4.5,
    csatChange: 0.02,
  },
};

const SENTIMENT_SERIES: SentimentPoint[] = Array.from({ length: 12 }, (_, idx) => {
  const label = `Week ${idx + 1}`;
  const csat = 4.3 + 0.05 * Math.sin(idx / 1.8) + 0.03 * Math.cos(idx / 2.7);
  const sentiment = 78 + 4 * Math.sin(idx / 2.2) + 2 * Math.cos(idx / 2.8);
  return {
    label,
    csat: Number(csat.toFixed(2)),
    sentiment: Number(sentiment.toFixed(1)),
  };
});

const CHANNEL_MIX: ChannelDatum[] = [
  { channel: "Voice", value: 52 },
  { channel: "SMS", value: 18 },
  { channel: "Email", value: 21 },
  { channel: "Slack", value: 9 },
];

const TOOL_USAGE: ToolUsageDatum[] = [
  { tool: "Calendar automation", usage: 420, successRate: 0.91 },
  { tool: "CRM enrichment", usage: 360, successRate: 0.87 },
  { tool: "Follow-up drafting", usage: 305, successRate: 0.9 },
  { tool: "Data lookup", usage: 220, successRate: 0.82 },
  { tool: "Human handoff", usage: 140, successRate: 0.76 },
];

const AGENT_PERFORMANCE: AgentPerformanceDatum[] = [
  {
    id: "agent-001",
    agent: "Northstar Concierge",
    successRate: 0.9,
    avgHandle: 49,
    satisfaction: 4.8,
    escalations: 3,
  },
  {
    id: "agent-002",
    agent: "Atlas Post-Sales",
    successRate: 0.84,
    avgHandle: 54,
    satisfaction: 4.6,
    escalations: 5,
  },
  {
    id: "agent-003",
    agent: "Finch Support",
    successRate: 0.82,
    avgHandle: 57,
    satisfaction: 4.5,
    escalations: 6,
  },
  {
    id: "agent-004",
    agent: "Relay Talent Screener",
    successRate: 0.79,
    avgHandle: 61,
    satisfaction: 4.4,
    escalations: 7,
  },
];

const CLIENT_HEALTH: ClientHealthDatum[] = [
  {
    id: "client-001",
    client: "Northstar AI",
    licenses: 58,
    adoption: 0.91,
    lastActive: "2h ago",
    risk: "low",
  },
  {
    id: "client-002",
    client: "Atlas Hardware",
    licenses: 34,
    adoption: 0.78,
    lastActive: "6h ago",
    risk: "medium",
  },
  {
    id: "client-003",
    client: "Finch Ops",
    licenses: 26,
    adoption: 0.66,
    lastActive: "1d ago",
    risk: "medium",
  },
  {
    id: "client-004",
    client: "Relay Partners",
    licenses: 18,
    adoption: 0.54,
    lastActive: "3d ago",
    risk: "high",
  },
];

const VOICE_QUALITY: VoiceQualitySnapshot = {
  latencyMs: 620,
  stability: 0.94,
  wordAccuracy: 0.91,
  callDropRate: 0.02,
  waveformHealth: 0.88,
};

const AUTOMATION_COVERAGE = {
  coverage: 0.74,
  liveEscalations: 38,
  autoHandOffRate: 0.63,
};

const buildRecentInteractions = (): RecentInteractionSummary[] => {
  return getDemoInteractions()
    .slice(0, 6)
    .map((record) => {
      const metadata = (record.metadata ?? {}) as Record<string, any>;
      const summary =
        metadata.tool_note ??
        metadata.summary ??
        metadata?.tool_metadata?.execution?.summary ??
        record.input_text.slice(0, 80);

      const intent =
        metadata?.tool_metadata?.execution?.data?.intent ??
        metadata?.intent ??
        (record.tool_used ? record.tool_used.toString() : "general");

      const status =
        (metadata.status as RecentInteractionSummary["status"]) ??
        (metadata.success === false ? "needs_follow_up" : "success");

      return {
        id: record.id,
        summary,
        owner: "Northstar Concierge",
        intent,
        status,
        occurred: record.created_at,
      };
    });
};

export const getDemoAnalytics = (range: DemoTimeRange = "30d"): DemoAnalyticsPayload => {
  return {
    range,
    rangeLabel: RANGE_LABELS[range],
    summary: SUMMARY_BY_RANGE[range],
    interactionTrend: TREND_BY_RANGE[range],
    sentimentTrend: SENTIMENT_SERIES,
    channelMix: CHANNEL_MIX,
    toolUsage: TOOL_USAGE,
    agentPerformance: AGENT_PERFORMANCE,
    clientHealth: CLIENT_HEALTH,
    voiceQuality: VOICE_QUALITY,
    automationCoverage: AUTOMATION_COVERAGE,
    recentInteractions: buildRecentInteractions(),
  };
};

