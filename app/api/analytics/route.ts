import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { buildInteractionSeries, type AnalyticsSnapshot } from "@/lib/supabase";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";

const DAYS_OF_HISTORY = 30;

const respond = <T>(payload: T, base: NextResponse, init?: ResponseInit) =>
  NextResponse.json(
    payload,
    {
      headers: base.headers,
      ...init,
    },
  );

const ensureDeveloper = async (request: NextRequest, response: NextResponse) => {
  const supabase = createSupabaseRouteHandlerClient(request, response);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { kind: "error" as const, response: respond({ error: "Unauthorized" }, response, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "developer") {
    return { kind: "error" as const, response: respond({ error: "Forbidden" }, response, { status: 403 }) };
  }

  return { kind: "ok" as const, supabase };
};

export async function GET(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  const supabase = ensured.supabase;
  const [agentsResult, clientsResult, interactionsResult] = await Promise.all([
    supabase.from("agents").select("id", { head: true, count: "exact" }),
    supabase.from("profiles").select("id", { head: true, count: "exact" }).eq("role", "client"),
    supabase.from("interactions").select("id", { head: true, count: "exact" }),
  ]);

  if (agentsResult.error || clientsResult.error || interactionsResult.error) {
    const message =
      agentsResult.error?.message || clientsResult.error?.message || interactionsResult.error?.message;
    return respond({ error: message ?? "Failed to load analytics metrics." }, base, { status: 500 });
  }

  const since = new Date();
  since.setHours(0, 0, 0, 0);
  since.setDate(since.getDate() - (DAYS_OF_HISTORY - 1));

  const { data: interactionRows, error: interactionRowsError } = await supabase
    .from("interactions")
    .select("id, created_at")
    .gte("created_at", since.toISOString())
    .order("created_at", { ascending: true });

  if (interactionRowsError) {
    return respond({ error: interactionRowsError.message }, base, { status: 500 });
  }

  const series = buildInteractionSeries(interactionRows ?? [], DAYS_OF_HISTORY);

  const payload: AnalyticsSnapshot = {
    counts: {
      agents: agentsResult.count ?? 0,
      clients: clientsResult.count ?? 0,
      interactions: interactionsResult.count ?? 0,
    },
    series,
    generatedAt: new Date().toISOString(),
  };

  return respond(payload, base);
}
