import { redirect } from "next/navigation";
import { AgentWorkspace } from "@/components/agents/agent-workspace";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  selectAgentsWithClient,
  selectClientProfiles,
  selectToolCatalog,
} from "@/lib/supabase";
import { BASE_TOOL_DEFINITIONS } from "@/lib/constants/tools";

export default async function DeveloperAgentsPage() {
  const supabase = await getSupabaseServerClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "developer") {
    redirect("/dashboard/client");
  }

  const [agentsResult, clientsResult, toolsResult] = await Promise.all([
    selectAgentsWithClient(supabase),
    selectClientProfiles(supabase),
    selectToolCatalog(supabase),
  ]);

  if (agentsResult.error) {
    console.warn(
      "[developer/agents] fetch agents fell back to cached data",
      agentsResult.error?.message ?? agentsResult.error,
    );
  }
  if (clientsResult.error) {
    console.warn(
      "[developer/agents] fetch clients fell back to cached data",
      clientsResult.error?.message ?? clientsResult.error,
    );
  }
  if (toolsResult.error) {
    console.warn(
      "[developer/agents] fetch tools fell back to defaults",
      toolsResult.error?.message ?? toolsResult.error,
    );
  }

  const fallbackTools = BASE_TOOL_DEFINITIONS.map((tool) => ({
    id: tool.id,
    name: tool.name,
    description: tool.description,
    config: structuredClone(tool.config),
  }));

  return (
    <AgentWorkspace
      clients={clientsResult.clients ?? []}
      initialAgents={agentsResult.agents ?? []}
      tools={
        toolsResult.tools && toolsResult.tools.length > 0
          ? toolsResult.tools
          : fallbackTools
      }
    />
  );
}

