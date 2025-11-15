import Link from "next/link";
import { redirect } from "next/navigation";
import {
  Activity,
  FileText,
  History,
  Sparkles,
} from "lucide-react";
import { ClientInteractionsLog } from "@/components/dashboard/client-interactions-log";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { normalizeInteractions } from "@/lib/interactions";
import { env } from "@/lib/env";
import {
  demoClientProfile,
  demoClientSession,
  getDemoAgent,
  getDemoInteractions,
} from "@/lib/demo/client";
import type { Database } from "@/types/database";

type AgentRow = Database["public"]["Tables"]["agents"]["Row"];
type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];
type ProfileRow = Database["public"]["Tables"]["profiles"]["Row"];

const formatAverageDuration = (values: number[]): string => {
  if (!values.length) {
    return "Collecting data";
  }
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (average < 1000) {
    return `${Math.round(average)} ms`;
  }
  return `${(average / 1000).toFixed(2)} s`;
};

export default async function ClientInteractionsPage() {
  const usingDemoData = !env.SUPABASE_CONFIGURED;
  const supabase = env.SUPABASE_CONFIGURED ? await getSupabaseServerClient() : null;

  let user: { id: string; email?: string | null } | null = null;
  if (supabase) {
    const {
      data: { user: supabaseUser },
    } = await supabase.auth.getUser();
    user = supabaseUser;
  } else {
    user = demoClientSession.user;
  }

  if (!user) {
    redirect("/login");
  }

  let profile: ProfileRow | null = null;
  if (supabase) {
    const { data } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle<ProfileRow>();
    profile = data ?? null;
  } else {
    profile = demoClientProfile;
  }

  if (!profile || profile.role !== "client") {
    redirect("/dashboard");
  }

  let agent: AgentRow | null = null;
  if (supabase) {
    const { data } = await supabase
      .from("agents")
      .select("*")
      .eq("client_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle<AgentRow>();
    agent = data ?? null;
  } else {
    agent = getDemoAgent();
  }

  if (!agent) {
    return (
      <div className="max-w-2xl space-y-4">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-xl font-semibold text-slate-900">
              No agent is connected yet
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-sm text-slate-600">
            <p>
              Your developer has not assigned an AI voice agent to this client workspace.
              Once an agent is connected, real-time interaction logs, transcripts, and
              analytics will appear here automatically.
            </p>
            <p>
              Need help? Share this link with your developer so they can add you from their
              dashboard:{" "}
              <Link className="text-primary underline" href="/dashboard/developer/clients">
                /dashboard/developer/clients
              </Link>
              .
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  let initialRecords: InteractionRow[] = [];
  let totalCount: number | null | undefined = null;

  if (supabase && env.SUPABASE_CONFIGURED) {
    const { data } = await supabase
      .from("interactions")
      .select("*")
      .eq("agent_id", agent.id)
      .order("created_at", { ascending: false })
      .limit(25)
      .returns<InteractionRow[]>();
    initialRecords = data ?? [];

    const { count } = await supabase
      .from("interactions")
      .select("id", { count: "exact", head: true })
      .eq("agent_id", agent.id);
    totalCount = count;
  } else {
    const demoRecords = getDemoInteractions();
    initialRecords = demoRecords.slice(0, 25);
    totalCount = demoRecords.length;
  }

  const normalized = normalizeInteractions(initialRecords);
  const durationSamples = normalized
    .map((record) => record.durationMs)
    .filter((value): value is number => typeof value === "number" && value > 0);
  const lastInteractionAt = normalized[0]?.created_at
    ? new Date(normalized[0].created_at).toLocaleString()
    : "No interactions yet";
  const uniqueTools = Array.from(
    new Set(normalized.map((record) => record.tool_used).filter(Boolean)),
  );

  const totalInteractions = typeof totalCount === "number" ? totalCount : normalized.length;

  return (
    <div className="space-y-8">
      <section className="rounded-3xl border border-transparent bg-gradient-to-r from-slate-900 via-slate-800 to-indigo-900 p-6 text-white shadow-xl lg:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2">
            <Badge
              variant="secondary"
              className="bg-white/15 text-xs font-semibold uppercase tracking-wide text-white"
            >
              Real-time telemetry
            </Badge>
            <h1 className="text-3xl font-semibold">Interaction Intelligence</h1>
            <p className="max-w-2xl text-sm text-slate-200">
              Explore every query your AI agent receives, inspect transcripts, and export
              structured logs for auditing. Filters, pagination, and live updates are
              ready out of the box.
            </p>
          </div>
          <div className="flex flex-col items-start gap-3 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm">
            <div className="flex items-center gap-2 text-slate-200">
              <Sparkles className="size-4 text-amber-300" />
              Assigned agent
            </div>
            <p className="text-xl font-semibold text-white">{agent.name}</p>
            <p className="text-slate-200">
              Last interaction: <span className="font-medium">{lastInteractionAt}</span>
            </p>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <History className="size-4 text-slate-900" />
              Total interactions
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold text-slate-900">{totalInteractions}</p>
            <p className="text-xs text-slate-500">Across all time</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <Activity className="size-4 text-emerald-500" />
              Avg response time
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold text-slate-900">
              {formatAverageDuration(durationSamples)}
            </p>
            <p className="text-xs text-slate-500">Based on recent logs</p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <FileText className="size-4 text-indigo-500" />
              Tool coverage
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold text-slate-900">{uniqueTools.length}</p>
            <p className="text-xs text-slate-500">
              {uniqueTools.length ? uniqueTools.slice(0, 3).join(", ") : "No tool logs yet"}
            </p>
          </CardContent>
        </Card>
        <Card className="border-slate-200 bg-white shadow-sm">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium text-slate-500">
              <Sparkles className="size-4 text-purple-500" />
              Export-ready
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-semibold text-slate-900">CSV & transcripts</p>
            <p className="text-xs text-slate-500">Download with one click</p>
          </CardContent>
        </Card>
      </section>

      <ClientInteractionsLog
        agentId={agent.id}
        initialRecords={initialRecords}
        initialTotal={totalInteractions}
        enableRealtime={!usingDemoData}
      />
    </div>
  );
}


