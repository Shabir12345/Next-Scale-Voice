import { redirect } from "next/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ToolWorkspace, type ToolRow } from "@/components/tools/tool-workspace";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { openAiToolSchema } from "@/lib/schemas/tool";

export default async function DeveloperToolsPage() {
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

  const { data: tools = [] } = await supabase
    .from("tools")
    .select("*")
    .order("created_at", { ascending: false })
    .returns<ToolRow[]>();

  const sanitizedTools: ToolRow[] = tools.map((tool) => {
    const parsed = tool.config ? openAiToolSchema.safeParse(tool.config) : null;
    return {
      ...tool,
      config: parsed?.success ? parsed.data : null,
    };
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">Tooling library</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6 text-sm text-muted-foreground">
          <p>
            Define reusable tools that your agents can access through structured prompts. Start with the
            built-in calendar integration and extend this list as you add more capabilities.
          </p>
          <p>
          Tools are stored in Supabase with JSON configs so you can version integrations and sync them across
          environments. The local Ollama pipeline can interpret tool suggestions and call them via your own
          worker processes.
          </p>
        </CardContent>
      </Card>

      <ToolWorkspace initialTools={sanitizedTools} />
    </div>
  );
}


