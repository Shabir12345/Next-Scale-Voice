import { redirect } from "next/navigation";
import { InteractionLog } from "@/components/voice/interaction-log";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import {
  demoClientSession,
  getDemoAgent,
  getDemoInteractions,
} from "@/lib/demo/client";

type InteractionRecord = {
  id: string;
  agent_id: string;
  created_at: string;
  input_text: string;
  output_text: string;
  tool_used: string | null;
};

export default async function ClientLogsPage() {
  const usingDemoData = !env.SUPABASE_CONFIGURED;
  const supabase = env.SUPABASE_CONFIGURED ? await getSupabaseServerClient() : null;

  let user: { id: string } | null = null;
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

  let agent: { id: string } | null = null;
  if (supabase) {
    const { data } = await supabase
      .from("agents")
      .select("*")
      .eq("client_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    agent = data ?? null;
  } else {
    agent = getDemoAgent();
  }

  if (!agent) {
    redirect("/dashboard/client");
  }

  const interactions =
    supabase && env.SUPABASE_CONFIGURED
      ? (
          await supabase
            .from("interactions")
            .select("*")
            .eq("agent_id", agent.id)
            .order("created_at", { ascending: false })
            .limit(100)
            .returns<InteractionRecord[]>()
        ).data ?? []
      : getDemoInteractions().slice(0, 100);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="text-base sm:text-lg">Interaction history export</CardTitle>
            <p className="text-sm text-muted-foreground">
              Download your recent activity as a JSON file for manual review or integration tests.
            </p>
          </div>
          <Button
            asChild
            size="sm"
            variant="outline"
          >
            <a
              download={`agent-${agent.id}-interactions.json`}
              href={`data:application/json;charset=utf-8,${encodeURIComponent(
                JSON.stringify({ agentId: agent.id, interactions }, null, 2),
              )}`}
            >
              Export JSON
            </a>
          </Button>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          <p>
            The developer dashboard also offers CSV exports and tooling configuration management. This quick
            export is handy for auditing conversations or sharing with your support team.
          </p>
        </CardContent>
      </Card>

      <InteractionLog
        agentId={agent.id}
        initialInteractions={interactions}
        enableRealtime={!usingDemoData}
      />
    </div>
  );
}


