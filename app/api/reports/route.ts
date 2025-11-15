import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { env } from "@/lib/env";
import { getDemoAgent, getDemoInteractions } from "@/lib/demo/client";
import type { Database } from "@/types/database";

type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];
type AgentRow = Pick<Database["public"]["Tables"]["agents"]["Row"], "id" | "name">;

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

const LOOKBACK_DAYS = 14;

const respond = <T>(payload: T, base: NextResponse, init?: ResponseInit) =>
  NextResponse.json(
    payload,
    {
      headers: base.headers,
      ...init,
    },
  );

const buildEmptyPayload = (agents?: AgentRow[]): ReportsPayload => ({
  generatedAt: new Date().toISOString(),
  lookbackDays: LOOKBACK_DAYS,
  overall: {
    totalInteractions: 0,
    successfulInteractions: 0,
    successRate: 0,
  },
  conversationTrend: [],
  agentSummaries:
    agents?.map((agent) => ({
      agentId: agent.id,
      agentName: agent.name,
      totalInteractions: 0,
      successfulInteractions: 0,
      successRate: 0,
    })) ?? [],
  customOutputs: [
    {
      id: "appointments",
      title: "Appointments booked",
      value: "0",
      helper: "Your automations have not booked meetings yet.",
      meta: "Monitoring past 14 days",
    },
    {
      id: "follow-ups",
      title: "Follow-ups sent",
      value: "0",
      helper: "Trigger CRM or email workflows to populate this stat.",
      meta: "Awaiting interactions",
    },
    {
      id: "handoffs",
      title: "Warm handoffs",
      value: "0",
      helper: "Escalations to humans will appear here.",
      meta: "Live feed",
    },
  ],
  notifications: [
    {
      id: "no-activity",
      title: "No conversations yet",
      description: "Start a voice session to unlock your reporting and exports.",
      timestamp: "Just now",
      level: "info",
    },
  ],
});

const isTruthyString = (value: unknown) =>
  typeof value === "string" && value.trim().length > 0;

const normalizeDateKey = (isoString: string) => {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return new Date().toISOString().slice(0, 10);
  }
  return date.toISOString().slice(0, 10);
};

const safeStringFromMetadata = (metadata: Record<string, unknown> | null | undefined) => {
  if (!metadata) {
    return "";
  }
  try {
    return JSON.stringify(metadata).toLowerCase();
  } catch {
    return "";
  }
};

const wasSuccessfulInteraction = (interaction: InteractionRow): boolean => {
  const metadata = (interaction.metadata as Record<string, unknown> | null) ?? null;
  if (metadata) {
    const successFlag = metadata.success;
    if (typeof successFlag === "boolean") {
      return successFlag;
    }

    const status = metadata.status;
    if (typeof status === "string") {
      const normalized = status.toLowerCase();
      if (normalized === "success" || normalized === "completed") {
        return true;
      }
      if (normalized === "error" || normalized === "failed") {
        return false;
      }
    }

    const toolMetadata = (metadata.tool_metadata ??
      metadata.tool) as Record<string, unknown> | undefined;

    if (toolMetadata) {
      const toolSuccess = toolMetadata.success;
      if (typeof toolSuccess === "boolean") {
        return toolSuccess;
      }
      const toolStatus = toolMetadata.status;
      if (typeof toolStatus === "string") {
        const normalized = toolStatus.toLowerCase();
        if (normalized.includes("success") || normalized.includes("booked")) {
          return true;
        }
        if (normalized.includes("failed") || normalized.includes("error")) {
          return false;
        }
      }
    }

    const llmMetadata = metadata.llm;
    if (llmMetadata && typeof llmMetadata === "object") {
      const llmError = (llmMetadata as Record<string, unknown>).error;
      if (isTruthyString(llmError)) {
        return false;
      }
    }
  }

  return isTruthyString(interaction.output_text);
};

type IntentCategory = "appointment" | "follow_up" | "handoff" | null;

const detectIntentCategory = (interaction: InteractionRow): IntentCategory => {
  const metadataRecord = (interaction.metadata as Record<string, unknown> | null) ?? null;
  const haystack = [
    interaction.tool_used ?? "",
    interaction.output_text ?? "",
    safeStringFromMetadata(metadataRecord),
  ]
    .join(" ")
    .toLowerCase();

  if (
    /\b(appointment|calendar|book|meeting|schedule)\b/.test(haystack)
  ) {
    return "appointment";
  }
  if (/\b(follow[-\s]?up|reminder|email|outreach)\b/.test(haystack)) {
    return "follow_up";
  }
  if (/\b(handoff|escalat|transfer|warm intro|handover)\b/.test(haystack)) {
    return "handoff";
  }

  return null;
};

const buildReportsPayload = (agents: AgentRow[], interactions: InteractionRow[]): ReportsPayload => {
  if (!agents?.length) {
    return buildEmptyPayload();
  }

  if (!interactions?.length) {
    return buildEmptyPayload(agents);
  }

  const agentMap = new Map<string, AgentSummary>(
    agents.map((agent) => [
      agent.id,
      {
        agentId: agent.id,
        agentName: agent.name,
        totalInteractions: 0,
        successfulInteractions: 0,
        successRate: 0,
      },
    ]),
  );

  const dateBuckets = new Map<string, Map<string, { total: number; success: number }>>();
  const customCounters = {
    appointments: 0,
    followUps: 0,
    handoffs: 0,
  };

  for (const interaction of interactions) {
    const agentEntry = agentMap.get(interaction.agent_id);
    if (!agentEntry) {
      continue;
    }

    const success = wasSuccessfulInteraction(interaction);
    agentEntry.totalInteractions += 1;
    if (success) {
      agentEntry.successfulInteractions += 1;
    }

    const dateKey = normalizeDateKey(interaction.created_at);
    if (!dateBuckets.has(dateKey)) {
      dateBuckets.set(dateKey, new Map());
    }
    const agentBucket = dateBuckets.get(dateKey)!;
    const bucket = agentBucket.get(interaction.agent_id) ?? { total: 0, success: 0 };
    bucket.total += 1;
    if (success) {
      bucket.success += 1;
    }
    agentBucket.set(interaction.agent_id, bucket);

    const intent = detectIntentCategory(interaction);
    if (intent === "appointment" && success) {
      customCounters.appointments += 1;
    } else if (intent === "follow_up") {
      customCounters.followUps += 1;
    } else if (intent === "handoff") {
      customCounters.handoffs += 1;
    }
  }

  const agentSummaries = Array.from(agentMap.values()).map((summary) => ({
    ...summary,
    successRate:
      summary.totalInteractions > 0
        ? summary.successfulInteractions / summary.totalInteractions
        : 0,
  }));

  const totalInteractions = interactions.length;
  const successfulInteractions = agentSummaries.reduce(
    (sum, summary) => sum + summary.successfulInteractions,
    0,
  );
  const successRate =
    totalInteractions > 0 ? successfulInteractions / totalInteractions : 0;

  const conversationTrend: ConversationPoint[] = Array.from(dateBuckets.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, buckets]) => ({
      date,
      buckets: Array.from(buckets.entries()).map(([agentId, stats]) => ({
        agentId,
        agentName: agentMap.get(agentId)?.agentName ?? "Agent",
        total: stats.total,
        successful: stats.success,
        successRate: stats.total > 0 ? stats.success / stats.total : 0,
      })),
    }));

  const customOutputs: CustomOutput[] = [
    {
      id: "appointments",
      title: "Appointments booked",
      value: String(customCounters.appointments),
      helper:
        customCounters.appointments > 0
          ? "Calendar automations confirmed these bookings."
          : "Ask your agent to schedule meetings to populate this metric.",
      meta: `Success share ${
        successRate > 0
          ? `${Math.round(
              (customCounters.appointments / Math.max(successfulInteractions, 1)) * 100,
            )}%`
          : "Collecting"
      }`,
    },
    {
      id: "follow-ups",
      title: "Follow-ups sent",
      value: String(customCounters.followUps),
      helper:
        customCounters.followUps > 0
          ? "CRM + email workflows are sending reminders."
          : "No automated follow-ups detected in this window.",
      meta: "Includes reminders + recap emails",
    },
    {
      id: "handoffs",
      title: "Warm handoffs",
      value: String(customCounters.handoffs),
      helper:
        customCounters.handoffs > 0
          ? "High-intent leads are being escalated to humans."
          : "No escalations detected. Great for full automation.",
      meta: "Escalations flagged by the agent",
    },
  ];

  const notifications: NotificationItem[] = [
    {
      id: "success-rate",
      title:
        successRate >= 0.7
          ? "Conversion streak unlocked"
          : "Conversion dip detected",
      description:
        successRate >= 0.7
          ? `Success rate is ${Math.round(successRate * 100)}% for the past ${LOOKBACK_DAYS} days.`
          : `Success rate is ${Math.round(successRate * 100)}%. Review prompts or tooling to boost outcomes.`,
      timestamp: "Just now",
      level: successRate >= 0.7 ? "success" : "warning",
    },
    {
      id: "appointments-update",
      title: `${customCounters.appointments} appointments booked`,
      description:
        customCounters.appointments > 0
          ? "Calendar automation is active. Download the PDF to share with your team."
          : "No appointments booked. Try prompting the agent to secure a time.",
      timestamp: "30 min ago",
      level: customCounters.appointments > 0 ? "info" : "warning",
    },
    {
      id: "follow-ups-update",
      title: `${customCounters.followUps} follow-ups drafted`,
      description:
        customCounters.followUps > 0
          ? "New follow-up reminders are ready for review."
          : "Encourage the agent to send follow-ups after each call.",
      timestamp: "2 hrs ago",
      level: "info",
    },
  ];

  return {
    generatedAt: new Date().toISOString(),
    lookbackDays: LOOKBACK_DAYS,
    overall: {
      totalInteractions,
      successfulInteractions,
      successRate,
    },
    conversationTrend,
    agentSummaries,
    customOutputs,
    notifications,
  };
};

export async function GET(request: NextRequest) {
  const base = new NextResponse();

  if (!env.SUPABASE_CONFIGURED) {
    const demoAgent = getDemoAgent();
    const demoInteractions = getDemoInteractions();
    return respond(
      buildReportsPayload([demoAgent], demoInteractions),
      base,
    );
  }

  const supabase = createSupabaseRouteHandlerClient(request, base);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return respond({ error: "Unauthorized" }, base, { status: 401 });
  }

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (profileError) {
    return respond({ error: profileError.message }, base, { status: 500 });
  }

  if (!profile || profile.role !== "client") {
    return respond({ error: "Forbidden" }, base, { status: 403 });
  }

  const { data: agents, error: agentsError } = await supabase
    .from("agents")
    .select("id, name")
    .eq("client_id", user.id)
    .order("created_at", { ascending: true })
    .returns<AgentRow[]>();

  if (agentsError) {
    return respond({ error: agentsError.message }, base, { status: 500 });
  }

  if (!agents?.length) {
    return respond(buildEmptyPayload(), base);
  }

  const since = new Date();
  since.setUTCHours(0, 0, 0, 0);
  since.setUTCDate(since.getUTCDate() - (LOOKBACK_DAYS - 1));

  const agentIds = agents.map((agent) => agent.id);

  const { data: interactions, error: interactionsError } = await supabase
    .from("interactions")
    .select("id, agent_id, created_at, output_text, tool_used, metadata")
    .in("agent_id", agentIds)
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: true })
    .returns<InteractionRow[]>();

  if (interactionsError) {
    return respond({ error: interactionsError.message }, base, { status: 500 });
  }

  return respond(buildReportsPayload(agents, interactions ?? []), base);
}


