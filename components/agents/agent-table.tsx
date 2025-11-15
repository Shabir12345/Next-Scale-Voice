"use client";

import { useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/providers";
import type { Database } from "@/types/database";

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

type AgentTableProps = {
  agents: AgentRow[];
  clients: ClientRow[];
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onRefresh: () => Promise<void> | void;
  isRefreshing: boolean;
};

export const AgentTable = ({
  agents,
  clients,
  onEdit,
  onDelete,
  onRefresh,
  isRefreshing,
}: AgentTableProps) => {
  const [isDeletingId, setIsDeletingId] = useState<string | null>(null);
  const { toast } = useToast();

  const formatToolLabel = (tool: unknown): string | null => {
    if (!tool) return null;
    if (typeof tool === "string") {
      return tool;
    }
    if (typeof tool === "object") {
      const candidate = tool as {
        function?: { name?: unknown; description?: unknown };
        name?: unknown;
      };
      if (
        typeof candidate.function?.name === "string" &&
        candidate.function.name.trim().length > 0
      ) {
        return candidate.function.name;
      }
      if (typeof candidate.name === "string" && candidate.name.trim().length > 0) {
        return candidate.name;
      }
    }
    return null;
  };

  const handleDelete = async (agentId: string) => {
    const confirmation = window.confirm(
      "Delete this agent? This will remove its configuration and interaction link.",
    );
    if (!confirmation) return;

    setIsDeletingId(agentId);

    try {
      const response = await fetch(`/api/agents?id=${agentId}`, {
        method: "DELETE",
      });

      if (!response.ok && response.status !== 204) {
        const data = await response.json().catch(() => null);
        toast({
          variant: "destructive",
          title: "Unable to delete agent",
          description:
            data?.error ??
            "We couldn't delete this agent. Please try again in a moment.",
        });
        setIsDeletingId(null);
        return;
      }

      onDelete(agentId);
      toast({
        variant: "success",
        title: "Agent deleted",
      });
    } catch (error) {
      console.error(error);
      toast({
        variant: "destructive",
        title: "Network error",
        description: "Please check your connection and try again.",
      });
    } finally {
      setIsDeletingId(null);
    }
  };

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-semibold text-foreground">Agents</h3>
          <p className="text-sm text-muted-foreground">
            {agents.length} agent{agents.length === 1 ? "" : "s"} configured.
          </p>
        </div>
        <Button
          onClick={() => onRefresh()}
          size="sm"
          variant="outline"
          disabled={isRefreshing}
        >
          <RefreshCw
            className={`mr-2 size-4 ${isRefreshing ? "animate-spin" : ""}`}
          />
          Refresh
        </Button>
      </div>

      <div className="flex-1 overflow-x-auto">
        <table className="min-w-full divide-y divide-border text-left text-sm">
          <thead className="bg-muted/50">
            <tr>
              <th className="px-4 py-3 font-medium text-muted-foreground">Agent</th>
              <th className="px-4 py-3 font-medium text-muted-foreground">Client</th>
              <th className="px-4 py-3 font-medium text-muted-foreground">Tools</th>
              <th className="px-4 py-3 font-medium text-muted-foreground">Updated</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {agents.map((agent) => {
              const client =
                agent.client ??
                clients.find((item) => item.id === agent.client_id) ??
                null;
              const tools = Array.isArray(agent.tools) ? agent.tools : [];

              return (
                <tr key={agent.id}>
                  <td className="px-4 py-3">
                    <div className="flex flex-col">
                      <span className="font-medium text-foreground">
                        {agent.name}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {agent.system_prompt.slice(0, 90)}
                        {agent.system_prompt.length > 90 ? "..." : ""}
                      </span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {client ? (
                      <div className="flex flex-col">
                        <span className="font-medium text-foreground">
                          {client.display_name ?? client.email ?? "Unnamed client"}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {client.email ?? "No email provided"}
                        </span>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">Unassigned</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-2">
                      {tools.length > 0 ? (
                        (tools as unknown[]).map((toolItem, index) => {
                          if (!toolItem) return null;
                          const label = formatToolLabel(toolItem) ?? "Tool";
                          return (
                            <Badge key={`${agent.id}-tool-${index}`} variant="secondary">
                              {label}
                            </Badge>
                          );
                        })
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          No tools
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {agent.updated_at
                      ? formatDistanceToNow(new Date(agent.updated_at), {
                          addSuffix: true,
                        })
                      : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Button
                        onClick={() => onEdit(agent.id)}
                        size="sm"
                        variant="outline"
                      >
                        <Pencil className="mr-2 size-4" />
                        Edit
                      </Button>
                      <Button
                        disabled={isDeletingId === agent.id}
                        onClick={() => handleDelete(agent.id)}
                        size="sm"
                        variant="destructive"
                      >
                        <Trash2 className="mr-2 size-4" />
                        {isDeletingId === agent.id ? "Deleting..." : "Delete"}
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {agents.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 py-12 text-center text-sm text-muted-foreground">
            <p>No agents yet. Use the form to create your first one.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
};

