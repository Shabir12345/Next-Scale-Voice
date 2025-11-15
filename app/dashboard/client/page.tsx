import Link from "next/link";
import { redirect } from "next/navigation";
import { ClientDashboardContent } from "./_components/client-dashboard-content";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { mapVoiceStyleFromRecord } from "@/lib/voice";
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

const MAX_INTERACTIONS = 200;

const normalizeTools = (
  tools: AgentRow["tools"],
): Array<Record<string, unknown> | string> => {
  if (Array.isArray(tools)) {
    return tools as Array<Record<string, unknown> | string>;
  }
  return [];
};

export default async function ClientDashboardPage() {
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

  const clientName = profile.display_name ?? user.email ?? "Client";
  const userEmail = user.email ?? profile.email ?? "client@nextscale.voice";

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
      <div className="mx-auto max-w-2xl">
        <Card className="border border-blue-100 bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-xl font-semibold text-slate-900">
              No agent assigned yet
            </CardTitle>
            <CardDescription>
              We couldn’t find a voice agent linked to this client workspace.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-slate-600">
            <p>
              Ask your developer to connect a Next Scale Voice agent to your account. Once
              an agent is assigned you’ll see voice controls, logs, and analytics here.
            </p>
            <p>
              Developers can add you from their console by visiting{" "}
              <code className="rounded bg-slate-100 px-1">/dashboard/developer/clients</code>.
            </p>
            <Button asChild className="bg-slate-900 text-white hover:bg-slate-800">
              <Link href="/dashboard/developer/clients">Open developer console</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const interactions =
    supabase && env.SUPABASE_CONFIGURED
      ? (
          await supabase
            .from("interactions")
            .select("*")
            .eq("agent_id", agent.id)
            .order("created_at", { ascending: false })
            .limit(MAX_INTERACTIONS)
            .returns<InteractionRow[]>()
        ).data ?? []
      : getDemoInteractions().slice(0, MAX_INTERACTIONS);

  const voiceStyle = mapVoiceStyleFromRecord(
    (agent.voice_style as Record<string, unknown> | null) ?? null,
  );

  const toolList = normalizeTools(agent.tools);

  return (
    <ClientDashboardContent
      agent={{
        id: agent.id,
        name: agent.name,
        systemPrompt: agent.system_prompt,
        voiceStyle,
        tools: toolList,
      }}
      clientName={clientName}
      initialInteractions={interactions}
      userEmail={userEmail}
      enableRealtime={!usingDemoData}
    />
  );
}


