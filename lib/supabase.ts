import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { openAiToolSchema, type OpenAiTool } from "@/lib/schemas/tool";

export type AppSupabaseClient = SupabaseClient<Database>;

type AgentRow = Database["public"]["Tables"]["agents"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];
type ToolRow = Database["public"]["Tables"]["tools"]["Row"];

export type AgentWithClient = AgentRow & {
  client?: Pick<ProfileRow, "id" | "display_name" | "email"> | null;
};

export type ClientOption = Pick<ProfileRow, "id" | "display_name" | "email">;
export type ClientRosterItem = Pick<
  ProfileRow,
  "id" | "display_name" | "email" | "created_at"
>;
export type ToolOption = Pick<ToolRow, "id" | "name" | "description"> & {
  config: OpenAiTool | null;
};

export type InteractionVolumePoint = {
  date: string;
  total: number;
};

export type AnalyticsSnapshot = {
  counts: {
    agents: number;
    clients: number;
    interactions: number;
  };
  series: InteractionVolumePoint[];
  generatedAt: string;
};

type InteractionRow = Pick<Database["public"]["Tables"]["interactions"]["Row"], "id" | "created_at">;

const createIsoDateKey = (date: Date) => date.toISOString().slice(0, 10);

const seedRandom = (seed: number) => {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
};

export const generateEmptySeries = (days: number): InteractionVolumePoint[] => {
  const now = new Date();
  const series: InteractionVolumePoint[] = [];

  for (let index = days - 1; index >= 0; index -= 1) {
    const day = new Date(now);
    day.setDate(now.getDate() - index);
    series.push({
      date: createIsoDateKey(day),
      total: 0,
    });
  }

  return series;
};

export const generateMockSeries = (days: number): InteractionVolumePoint[] => {
  return generateEmptySeries(days).map((point, index) => {
    const base = 4 + Math.round(seedRandom(index + 1) * 6);
    const signal = Math.round((index % 7) / 2);
    return {
      ...point,
      total: Math.max(1, base + signal),
    };
  });
};

export const buildInteractionSeries = (rows: InteractionRow[], days: number): InteractionVolumePoint[] => {
  const buckets = generateEmptySeries(days).reduce<Record<string, number>>((accumulator, point) => {
    accumulator[point.date] = point.total;
    return accumulator;
  }, {});

  rows.forEach((row) => {
    const key = row.created_at ? row.created_at.slice(0, 10) : null;
    if (key && Object.prototype.hasOwnProperty.call(buckets, key)) {
      buckets[key] += 1;
    }
  });

  const series = Object.entries(buckets)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([date, total]) => ({
      date,
      total,
    }));

  const hasInteractions = series.some((point) => point.total > 0);

  return hasInteractions ? series : generateMockSeries(days);
};

export const selectAgentsWithClient = async (
  supabase: AppSupabaseClient,
  options: { clientId?: string } = {},
) => {
  let query = supabase
    .from("agents")
    .select(
      `
        *,
        client:profiles!agents_client_id_fkey (
          id,
          display_name,
          email
        )
      `,
    )
    .order("updated_at", { ascending: false });

  if (options.clientId) {
    query = query.eq("client_id", options.clientId);
  }

  const { data, error } = await query;

  return {
    agents: (data ?? []) as AgentWithClient[],
    error,
  };
};

export const selectClientProfiles = async (supabase: AppSupabaseClient) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, email")
    .eq("role", "client")
    .order("display_name", { ascending: true });

  return {
    clients: (data ?? []) as ClientOption[],
    error,
  };
};

export const selectClientRoster = async (supabase: AppSupabaseClient) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, display_name, email, created_at")
    .eq("role", "client")
    .order("created_at", { ascending: false });

  return {
    clients: (data ?? []) as ClientRosterItem[],
    error,
  };
};

export const selectToolCatalog = async (supabase: AppSupabaseClient) => {
  const { data, error } = await supabase
    .from("tools")
    .select("id, name, description, config")
    .order("created_at", { ascending: true });

  return {
    tools: (data ?? []).map((tool) => {
      const parsed = tool.config ? openAiToolSchema.safeParse(tool.config) : null;
      return {
        ...tool,
        config: parsed?.success ? parsed.data : null,
      };
    }),
    error,
  };
};


