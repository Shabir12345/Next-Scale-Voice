"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
} from "react";
import { Bot, PlusCircle, RefreshCw, Users, Wrench } from "lucide-react";
import { AgentForm } from "@/components/agents/agent-form";
import type { AgentFormProps } from "@/components/agents/agent-form";
import type { AgentFormInput } from "@/lib/schemas/agent";
import { AgentTable } from "@/components/agents/agent-table";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { Database } from "@/types/database";
import { useSupabase } from "@/components/providers";
import { openAiToolSchema, type OpenAiTool } from "@/lib/schemas/tool";
import { AgentTestPanel } from "@/components/agents/agent-test-panel";

type AgentRow = Database["public"]["Tables"]["agents"]["Row"] & {
  client?: {
    id: string;
    display_name: string | null;
    email: string | null;
  } | null;
};

type ClientRow = {
  id: string;
  display_name: string | null;
  email: string | null;
};

type ToolRow = Pick<
  Database["public"]["Tables"]["tools"]["Row"],
  "id" | "name" | "description"
> & { config: OpenAiTool | null };

type AgentWorkspaceProps = {
  initialAgents: AgentRow[];
  clients: ClientRow[];
  tools: ToolRow[];
};

const resolveToolName = (tool: unknown): string | null => {
  if (!tool) {
    return null;
  }
  if (typeof tool === "string") {
    return tool;
  }
  if (typeof tool === "object") {
    const candidate = tool as {
      function?: { name?: unknown };
      name?: unknown;
    };
    const functionName = candidate.function?.name;
    if (typeof functionName === "string" && functionName.trim().length > 0) {
      return functionName;
    }
    if (typeof candidate.name === "string" && candidate.name.trim().length > 0) {
      return candidate.name;
    }
  }
  return null;
};

const normalizeTools = (tools: unknown): OpenAiTool[] => {
  if (!Array.isArray(tools)) {
    return [];
  }
  return tools
    .map((tool) => {
      const parsed = openAiToolSchema.safeParse(tool);
      if (parsed.success) {
        return parsed.data;
      }
      if (tool && typeof tool === "object" && "config" in tool) {
        const nested = (tool as { config?: unknown }).config;
        const nestedParsed = openAiToolSchema.safeParse(nested);
        if (nestedParsed.success) {
          return nestedParsed.data;
        }
      }
      return null;
    })
    .filter((tool): tool is OpenAiTool => tool !== null);
};

export const AgentWorkspace = ({
  initialAgents,
  clients,
  tools,
}: AgentWorkspaceProps) => {
  const { supabase } = useSupabase();
  const [agents, setAgents] = useState<AgentRow[]>(initialAgents);
  const [clientOptions, setClientOptions] = useState<ClientRow[]>(clients);
  const [toolOptions, setToolOptions] = useState<ToolRow[]>(tools);
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const formSectionRef = useRef<HTMLDivElement | null>(null);

  const activeAgent = useMemo(
    () => agents.find((agent) => agent.id === activeAgentId),
    [activeAgentId, agents],
  );

  const refreshAgents = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const [agentResponse, clientResponse, toolResponse] = await Promise.all([
        fetch("/api/agents", { cache: "no-store" }),
        fetch("/api/clients", { cache: "no-store" }),
        fetch("/api/tools", { cache: "no-store" }),
      ]);

      if (agentResponse.ok) {
        const agentData = await agentResponse.json();
        setAgents(agentData.agents ?? []);
      }

      if (clientResponse.ok) {
        const clientData = await clientResponse.json();
        setClientOptions(clientData.clients ?? []);
      }

      if (toolResponse.ok) {
        const toolData = await toolResponse.json();
        const parsedTools = Array.isArray(toolData.tools)
          ? toolData.tools.map((tool: ToolRow) => {
              const parsedConfig = tool?.config
                ? openAiToolSchema.safeParse(tool.config)
                : null;
              return {
                ...tool,
                config: parsedConfig?.success ? parsedConfig.data : null,
              };
            })
          : [];
        setToolOptions(parsedTools);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const handleEdit = useCallback((agentId: string) => {
    setActiveAgentId(agentId);
  }, []);

  const handleResetSelection = useCallback(() => {
    setActiveAgentId(null);
  }, []);

  const scrollToForm = useCallback(() => {
    if (formSectionRef.current) {
      formSectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, []);

  const handleStartCreate = useCallback(() => {
    handleResetSelection();
    requestAnimationFrame(scrollToForm);
  }, [handleResetSelection, scrollToForm]);

  const mapAgentToDefaults = useCallback(
    (agent: AgentRow): AgentFormProps["defaultValues"] => ({
      id: agent.id,
      name: agent.name,
      systemPrompt: agent.system_prompt,
      voiceStyle: (agent.voice_style ??
        {
          tone: "neutral",
          pitch: 1,
          rate: 1,
          volume: 0.7,
        }) as AgentFormInput["voiceStyle"],
      tools: normalizeTools(agent.tools ?? []),
      clientId: agent.client_id,
    }),
    [],
  );

  const upsertAgent = useCallback(
    (agent: AgentRow) => {
      setAgents((prev) => {
        const nextClient =
          agent.client ??
          clientOptions.find((client) => client.id === agent.client_id) ??
          null;

        const nextAgent: AgentRow = {
          ...agent,
          client: nextClient,
        };

        const index = prev.findIndex((item) => item.id === agent.id);
        if (index === -1) {
          return [nextAgent, ...prev];
        }
        const copy = [...prev];
        copy[index] = nextAgent;
        return copy;
      });
    },
    [clientOptions],
  );

  const removeAgent = useCallback((agentId: string) => {
    setAgents((prev) => prev.filter((agent) => agent.id !== agentId));
    setActiveAgentId((current) => (current === agentId ? null : current));
  }, []);

  useEffect(() => {
    const agentChannel = supabase
      .channel("developer-agents-dashboard")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "agents",
        },
        async () => {
          await refreshAgents();
        },
      )
      .subscribe();

    const clientChannel = supabase
      .channel("developer-clients-dashboard")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "profiles",
        },
        async (payload) => {
          const newRole =
            (payload.new as { role?: string } | null)?.role ??
            (payload.old as { role?: string } | null)?.role ??
            null;

          if (newRole === "client") {
            await refreshAgents();
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(agentChannel);
      void supabase.removeChannel(clientChannel);
    };
  }, [refreshAgents, supabase]);

  const availableToolOptions = useMemo(() => {
    if (toolOptions.length > 0) {
      return toolOptions;
    }
    return [
      {
        id: "calendar",
        name: "Calendar",
        description: "Mock calendar integration for scheduling meetings.",
        config: {
          type: "function",
          function: {
            name: "calendar_schedule_event",
            description:
              "Create a calendar event in the mock calendar provider. Use this when the user asks you to book or adjust a meeting.",
            parameters: {
              type: "object",
              properties: {
                summary: { type: "string" },
                start_time: { type: "string" },
                end_time: { type: "string" },
              },
              required: ["summary", "start_time", "end_time"],
            },
          },
        },
      },
    ];
  }, [toolOptions]);

  const workspaceStats = useMemo(() => {
    const assigned = agents.reduce(
      (count, agent) => (agent.client_id ? count + 1 : count),
      0,
    );
    const uniqueTools = new Set<string>();
    agents.forEach((agent) => {
      if (!Array.isArray(agent.tools)) {
        return;
      }
      agent.tools.forEach((tool) => {
        const key = resolveToolName(tool);
        if (key) {
          uniqueTools.add(key);
        }
      });
    });
    return {
      totalAgents: agents.length,
      assignedAgents: assigned,
      uniqueTools: uniqueTools.size,
    };
  }, [agents]);

  return (
    <div className="space-y-10">
      <section className="rounded-3xl border border-border/40 bg-gradient-to-br from-background via-background to-primary/5 p-6 shadow-lg shadow-primary/5 ring-1 ring-black/5 md:p-8">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-primary">
              Agent workspace
            </p>
            <h2 className="mt-2 text-3xl font-semibold text-foreground sm:text-4xl">
              Build, deploy, and test voice agents faster
            </h2>
            <p className="mt-3 text-sm text-muted-foreground">
              Create new automations, connect them to clients, and validate behaviors without leaving your dashboard.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button
              onClick={() => refreshAgents()}
              size="sm"
              variant="outline"
              disabled={isRefreshing}
            >
              <RefreshCw className={`mr-2 size-4 ${isRefreshing ? "animate-spin" : ""}`} />
              {isRefreshing ? "Syncing" : "Sync workspace"}
            </Button>
            <Button className="shadow-md" onClick={handleStartCreate} size="sm">
              <PlusCircle className="mr-2 size-4" />
              Add agent
            </Button>
          </div>
        </div>
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <StatCard
            icon={Bot}
            label="Agents"
            value={workspaceStats.totalAgents}
            description="Voice agents configured for deployment."
          />
          <StatCard
            icon={Users}
            label="Assignments"
            value={workspaceStats.assignedAgents}
            description="Agents aligned to client accounts."
          />
          <StatCard
            icon={Wrench}
            label="Unique tools"
            value={workspaceStats.uniqueTools}
            description="Integrations connected across agents."
          />
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <div ref={formSectionRef}>
          <Card className="h-full rounded-3xl border border-border/70 bg-card/95 shadow-xl shadow-black/5">
          <CardHeader className="space-y-2">
            <CardTitle className="text-xl">
              {activeAgent ? "Edit agent" : "Create a new agent"}
            </CardTitle>
            <CardDescription>
              Configure prompts, assign clients, and connect tools in one place.
            </CardDescription>
            {activeAgent ? (
              <Button onClick={handleResetSelection} size="sm" variant="ghost">
                Cancel editing
              </Button>
            ) : null}
          </CardHeader>
          <CardContent className="p-6 pt-0">
            <AgentForm
              clients={clientOptions.map((client) => ({
                id: client.id,
                displayName: client.display_name,
                email: client.email,
              }))}
              tools={availableToolOptions}
              defaultValues={activeAgent ? mapAgentToDefaults(activeAgent) : undefined}
              onSuccess={(agent) => {
                upsertAgent(agent);
                setActiveAgentId(null);
              }}
            />
          </CardContent>
          </Card>
        </div>

        <Card className="h-full rounded-3xl border border-border/70 bg-card/95 shadow-xl shadow-black/5">
          <CardContent className="p-6">
            <AgentTable
              agents={agents}
              clients={clientOptions}
              isRefreshing={isRefreshing}
              onDelete={removeAgent}
              onEdit={handleEdit}
              onRefresh={refreshAgents}
            />
          </CardContent>
        </Card>

        <AgentTestPanel agents={agents} />
      </section>
    </div>
  );
};

type StatCardProps = {
  icon: ComponentType<{ className?: string }>;
  label: string;
  value: number;
  description: string;
};

const StatCard = ({ icon: Icon, label, value, description }: StatCardProps) => (
  <div className="rounded-2xl border border-border/60 bg-card/80 p-5 shadow-sm">
    <div className="flex items-center gap-3">
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <Icon className="size-5" />
      </div>
      <div>
        <p className="text-xs font-semibold uppercase text-muted-foreground">
          {label}
        </p>
        <p className="text-2xl font-semibold text-foreground">{value}</p>
      </div>
    </div>
    <p className="mt-3 text-xs text-muted-foreground">{description}</p>
  </div>
);


