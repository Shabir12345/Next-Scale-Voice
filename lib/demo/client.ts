import type { Session, User } from "@supabase/supabase-js";
import type { Database } from "@/types/database";

type AgentRow = Database["public"]["Tables"]["agents"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];

const DEMO_CLIENT_ID = "11111111-2222-3333-4444-555555555555";
const DEMO_DEVELOPER_ID = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
const DEMO_AGENT_ID = "agent-demo-0001";

const NOW = Date.now();

const isoMinutesAgo = (minutesAgo: number) =>
  new Date(NOW - minutesAgo * 60 * 1000).toISOString();

const cloneJson = <T>(value: T): T => JSON.parse(JSON.stringify(value));

const demoUser: User = {
  id: DEMO_CLIENT_ID,
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { role: "client", display_name: "Demo Client" },
  aud: "authenticated",
  email: "client@nextscale.demo",
  phone: null,
  created_at: isoMinutesAgo(60 * 24 * 30),
  confirmed_at: isoMinutesAgo(60 * 24 * 30),
  email_confirmed_at: isoMinutesAgo(60 * 24 * 30),
  last_sign_in_at: isoMinutesAgo(5),
  role: "authenticated",
  updated_at: isoMinutesAgo(5),
  identities: [],
  factors: [],
  is_anonymous: false,
};

export const demoClientSession: Session = {
  access_token: "demo-access-token",
  refresh_token: "demo-refresh-token",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: "bearer",
  user: demoUser,
};

export const demoClientProfile: ProfileRow = {
  id: DEMO_CLIENT_ID,
  role: "client",
  display_name: "Cleo Waters",
  email: "cleo@northstar.ai",
  created_at: isoMinutesAgo(60 * 24 * 45),
};

const demoAgentBase: AgentRow = {
  id: DEMO_AGENT_ID,
  name: "Northstar Concierge",
  system_prompt:
    "You are Northstar Concierge, a voice agent that handles sales follow-ups, calendar automation, and human handoffs for enterprise onboarding. Keep replies concise and confident.",
  voice_style: {
    tone: "warm",
    pitch: 1.05,
    rate: 0.96,
    volume: 1,
    gender: "female",
    voiceId: "allura",
    language: "en-US",
  },
  tools: [
    {
      type: "function",
      function: {
        name: "book_calendar_slot",
        description: "Book or update calendar events for intro calls.",
        parameters: {
          type: "object",
          properties: {
            attendee: { type: "string" },
            date: { type: "string" },
            time: { type: "string" },
          },
          required: ["attendee", "date", "time"],
        },
      },
    },
    {
      type: "function",
      function: {
        name: "send_follow_up",
        description: "Send a branded follow-up email summarizing the call.",
        parameters: {
          type: "object",
          properties: {
            recipient: { type: "string" },
            summary: { type: "string" },
          },
          required: ["recipient", "summary"],
        },
      },
    },
    "calendar",
  ],
  client_id: DEMO_CLIENT_ID,
  created_by: DEMO_DEVELOPER_ID,
  created_at: isoMinutesAgo(60 * 24 * 20),
  updated_at: isoMinutesAgo(10),
};

type DemoScenario = {
  id: string;
  minutesAgo: number;
  input: string;
  output: string;
  tool?: string | null;
  success?: boolean;
  durationMs?: number;
  summary?: string;
  intent?: "appointment" | "follow_up" | "handoff" | null;
  error?: string | null;
};

const scenarioData: DemoScenario[] = [
  {
    id: "001",
    minutesAgo: 35,
    input: "Book a kickoff with Harper next Tuesday at 9am PST.",
    output:
      "I confirmed a kickoff with Harper for next Tuesday at 9:00 AM Pacific and sent the invite.",
    tool: "calendar",
    summary: "Booked Harper kickoff",
    intent: "appointment",
    success: true,
    durationMs: 1850,
  },
  {
    id: "002",
    minutesAgo: 90,
    input: "Send a recap follow-up to the Finch Ops team.",
    output:
      "I drafted a follow-up email for Finch Operations recapping the pipeline changes and queued it for your review.",
    tool: "send_follow_up",
    summary: "Follow-up queued for Finch Ops",
    intent: "follow_up",
    success: true,
    durationMs: 1420,
  },
  {
    id: "003",
    minutesAgo: 140,
    input: "Warm handoff Victor Lee to the solutions team.",
    output:
      "Handed Victor Lee to the solutions desk with a full transcript and tagged it for urgent review.",
    tool: "handoff",
    summary: "Escalated Victor Lee to human team",
    intent: "handoff",
    success: true,
    durationMs: 1675,
  },
  {
    id: "004",
    minutesAgo: 220,
    input: "What did the last prospect ask about security?",
    output:
      "Their last question centered on SOC 2 audit cadence and data residency. I reassured them about quarterly attestations.",
    tool: null,
    success: true,
    durationMs: 980,
  },
  {
    id: "005",
    minutesAgo: 320,
    input: "Schedule a follow-up with Nora on Friday afternoon.",
    output:
      "Tried to find a window for Nora on Friday but both calendars are full. Want me to propose Monday morning instead?",
    tool: "calendar",
    summary: "Calendar conflict for Nora",
    intent: "appointment",
    success: false,
    durationMs: 1560,
    error: "Nora calendar unavailable Friday",
  },
  {
    id: "006",
    minutesAgo: 470,
    input: "Book a prep call with the Atlas account team Wednesday 2pm EST.",
    output:
      "Booked the Atlas prep call for Wednesday at 2:00 PM Eastern and attached agenda notes.",
    tool: "calendar",
    summary: "Atlas prep call confirmed",
    intent: "appointment",
    success: true,
    durationMs: 1760,
  },
  {
    id: "007",
    minutesAgo: 640,
    input: "Log that Milo asked about migrating legacy voice scripts.",
    output:
      "Captured Milo's migration question and linked it to the handoff notes so the engineering liaison can follow up.",
    tool: null,
    success: true,
    durationMs: 890,
  },
  {
    id: "008",
    minutesAgo: 820,
    input: "Send Samira a follow-up reminding her about the compliance packet.",
    output:
      "Queued a follow-up for Samira with the compliance packet link and timeline reminder.",
    tool: "send_follow_up",
    summary: "Compliance reminder drafted",
    intent: "follow_up",
    success: true,
    durationMs: 1330,
  },
  {
    id: "009",
    minutesAgo: 980,
    input: "Escalate Malik's account to a human — he needs a warm intro.",
    output:
      "Escalated Malik's account to your partner liaison with a warm intro summary and transcript of his concerns.",
    tool: "handoff",
    summary: "Malik escalation queued",
    intent: "handoff",
    success: true,
    durationMs: 1500,
  },
  {
    id: "010",
    minutesAgo: 1230,
    input: "Set up onboarding rehearsal with Quinn Thursday morning.",
    output:
      "Reserved Thursday at 10:30 AM for Quinn's onboarding rehearsal and confirmed with the trainer.",
    tool: "calendar",
    summary: "Onboarding rehearsal booked",
    intent: "appointment",
    success: true,
    durationMs: 1710,
  },
  {
    id: "011",
    minutesAgo: 1500,
    input: "Send a quick follow-up to the Apex finance team.",
    output:
      "Sent a brief follow-up summarizing pricing discussion to the Apex finance team with next steps.",
    tool: "send_follow_up",
    summary: "Apex finance follow-up sent",
    intent: "follow_up",
    success: true,
    durationMs: 1220,
  },
  {
    id: "012",
    minutesAgo: 2000,
    input: "Any blockers from yesterday's queue?",
    output:
      "No blockers. Two conversations converted and one is waiting on handbook approval.",
    tool: null,
    success: true,
    durationMs: 910,
  },
];

const buildMetadata = (scenario: DemoScenario, createdAt: string) => {
  const summary = scenario.summary ?? null;
  const execution =
    scenario.tool && summary
      ? {
          summary,
          status: scenario.success === false ? "error" : "success",
          data: {
            intent: scenario.intent ?? null,
          },
          error: scenario.error ?? null,
        }
      : null;

  return {
    success: scenario.success !== false,
    status:
      scenario.success === false
        ? "needs_follow_up"
        : scenario.intent === "handoff"
          ? "handoff_completed"
          : "success",
    durationMs: scenario.durationMs ?? 1200,
    tool_note: summary,
    transcript: [
      { role: "user", text: scenario.input, timestamp: createdAt },
      {
        role: "assistant",
        text: scenario.output,
        timestamp: new Date(new Date(createdAt).getTime() + 2000).toISOString(),
      },
    ],
    tool_metadata: execution
      ? {
          execution,
          transcript: [
            {
              role: "assistant",
              text: scenario.output,
              timestamp: createdAt,
            },
          ],
        }
      : null,
    llm: {
      provider: "mock",
      usedFallback: true,
      durationMs: scenario.durationMs ?? 1200,
      latencyMs: scenario.durationMs ?? 1200,
    },
  };
};

const demoInteractionsBase: InteractionRow[] = scenarioData
  .map((scenario) => {
    const createdAt = isoMinutesAgo(scenario.minutesAgo);
    return {
      id: `demo-interaction-${scenario.id}`,
      agent_id: DEMO_AGENT_ID,
      created_at: createdAt,
      input_text: scenario.input,
      output_text: scenario.output,
      tool_used: scenario.tool ?? null,
      metadata: buildMetadata(scenario, createdAt),
    };
  })
  .sort((a, b) => b.created_at.localeCompare(a.created_at));

export const getDemoAgent = (): AgentRow => ({
  ...demoAgentBase,
  voice_style: cloneJson(demoAgentBase.voice_style),
  tools: cloneJson(demoAgentBase.tools),
});

export const getDemoInteractions = (): InteractionRow[] =>
  demoInteractionsBase.map((record) => ({
    ...record,
    metadata: cloneJson(record.metadata),
  }));

export const demoUserRecord = demoUser;
export const demoAgentId = DEMO_AGENT_ID;
export const demoClientId = DEMO_CLIENT_ID;

export type DemoInteractionFilter = {
  search?: string;
  startDate?: string | null;
  endDate?: string | null;
};

const matchesSearch = (record: InteractionRow, value: string) => {
  if (!value) {
    return true;
  }
  const haystack = `${record.input_text} ${record.output_text} ${
    typeof record.metadata === "string" ? record.metadata : JSON.stringify(record.metadata ?? "")
  }`
    .toLowerCase()
    .replace(/\s+/g, " ");
  return haystack.includes(value.toLowerCase());
};

const withinDateRange = (
  record: InteractionRow,
  startDate?: string | null,
  endDate?: string | null,
) => {
  if (!startDate && !endDate) {
    return true;
  }
  const created = record.created_at.slice(0, 10);
  if (startDate && created < startDate) {
    return false;
  }
  if (endDate && created > endDate) {
    return false;
  }
  return true;
};

export const filterDemoInteractions = ({
  search,
  startDate,
  endDate,
}: DemoInteractionFilter) => {
  const records = getDemoInteractions();
  return records.filter(
    (record) => matchesSearch(record, search ?? "") && withinDateRange(record, startDate, endDate),
  );
};


