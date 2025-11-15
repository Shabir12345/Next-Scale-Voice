"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import { Loader2, Pencil, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToolForm } from "@/components/tools/tool-form";
import { useSupabase } from "@/components/providers";
import { BASE_TOOL_DEFINITIONS } from "@/lib/constants/tools";
import { openAiToolSchema, type OpenAiTool } from "@/lib/schemas/tool";

export type ToolRow = {
  id: string;
  name: string;
  description: string | null;
  config: OpenAiTool | null;
  created_at: string;
};

type ToolWorkspaceProps = {
  initialTools: ToolRow[];
};

export const ToolWorkspace = ({ initialTools }: ToolWorkspaceProps) => {
  const { supabase } = useSupabase();
  const [tools, setTools] = useState<ToolRow[]>(initialTools);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [editingTool, setEditingTool] = useState<ToolRow | null>(null);

  const refreshTools = useCallback(async () => {
    setIsRefreshing(true);
    setErrorMessage(null);

    try {
      const response = await fetch("/api/tools", {
        method: "GET",
        next: { revalidate: 0 },
      });

      if (!response.ok) {
        throw new Error("Failed to refresh tools.");
      }

      const data = (await response.json()) as { tools?: ToolRow[] };
      const sanitized = (data.tools ?? []).map((tool) => {
        if (!tool.config) {
          return tool;
        }
        const parsed = openAiToolSchema.safeParse(tool.config);
        return parsed.success
          ? { ...tool, config: parsed.data }
          : { ...tool, config: null };
      });
      setTools(sanitized);
    } catch (error) {
      console.error(error);
      setErrorMessage("Unable to refresh tools. Try again later.");
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  const handleDelete = useCallback(
    async (toolId: string) => {
      const confirmDelete = window.confirm(
        "Delete this tool? Agents using it may lose functionality until you update them.",
      );
      if (!confirmDelete) return;

      setSubmittingId(toolId);
      setErrorMessage(null);

      try {
        const response = await fetch(`/api/tools/${toolId}`, {
          method: "DELETE",
        });

        if (!response.ok) {
          const data = await response.json().catch(() => null);
          throw new Error(data?.error ?? "Unable to delete tool.");
        }

        setEditingTool((current) => (current?.id === toolId ? null : current));
        await refreshTools();
      } catch (error) {
        console.error(error);
        setErrorMessage(
          error instanceof Error ? error.message : "Failed to delete tool. Try again.",
        );
      } finally {
        setSubmittingId(null);
      }
    },
    [refreshTools],
  );

  const baseTools = useMemo(
    () =>
      BASE_TOOL_DEFINITIONS.map((tool) => ({
        ...tool,
        config: JSON.stringify(tool.config, null, 2),
      })),
    [],
  );

  const handleEditSaved = useCallback(
    async (updatedTool: ToolRow) => {
      setTools((prev) => {
        const index = prev.findIndex((tool) => tool.id === updatedTool.id);
        if (index === -1) {
          return [updatedTool, ...prev];
        }
        const copy = [...prev];
        copy[index] = updatedTool;
        return copy;
      });
      setEditingTool(null);
      await refreshTools();
    },
    [refreshTools],
  );

  useEffect(() => {
    const channel = supabase
      .channel("developer-tools-dashboard")
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "tools",
        },
        async () => {
          await refreshTools();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [refreshTools, supabase]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-foreground">Base tools</h2>
        <p className="text-sm text-muted-foreground">
          Register reusable integrations that agents can opt into. Extend this list as your use cases
          expand.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {baseTools.map((tool) => (
            <div
              key={tool.id}
              className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-4 text-sm text-primary"
            >
              <p className="font-semibold">{tool.name}</p>
              <p className="mt-1 text-primary/80">{tool.description}</p>
              <pre className="mt-3 overflow-x-auto rounded bg-primary/10 p-3 font-mono text-[11px] leading-tight text-primary/90">
                {tool.config}
              </pre>
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-4">
        <h3 className="text-base font-semibold text-foreground">Create a tool</h3>
        <p className="text-sm text-muted-foreground">
          Provide a name, short description, and JSON config that your agents will receive when they call
          this tool. A simple config keeps the MVP mock-friendly.
        </p>
        <ToolForm mode="create" onCreated={refreshTools} />
      </div>

      {editingTool ? (
        <div className="space-y-4 rounded-lg border border-border/70 bg-card p-4 shadow-sm">
          <div>
            <h3 className="text-base font-semibold text-foreground">Edit tool</h3>
            <p className="text-sm text-muted-foreground">
              Update the metadata or configuration. Agents that use this tool will see changes
              immediately.
            </p>
          </div>
          <ToolForm
            initialTool={editingTool}
            mode="edit"
            onCancel={() => setEditingTool(null)}
            onUpdated={handleEditSaved}
          />
        </div>
      ) : null}

      <div className="flex items-center justify-between">
        <div>
          <p className="text-sm font-medium text-foreground">
            {tools.length} tool{tools.length === 1 ? "" : "s"} configured.
          </p>
          {errorMessage ? (
            <p className="text-xs text-destructive">{errorMessage}</p>
          ) : null}
        </div>
        <Button
          disabled={isRefreshing}
          onClick={() => void refreshTools()}
          size="sm"
          variant="outline"
        >
          {isRefreshing ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Refreshing
            </>
          ) : (
            <>
              <RefreshCw className="mr-2 size-4" />
              Refresh
            </>
          )}
        </Button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-border/70 bg-card shadow-sm">
        <table className="min-w-full divide-y divide-border text-left text-sm">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Description</th>
              <th className="px-4 py-3 font-medium">Config</th>
              <th className="px-4 py-3 font-medium">Created</th>
              <th className="px-4 py-3 font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60">
            {tools.map((tool) => (
              <tr key={tool.id}>
                <td className="whitespace-nowrap px-4 py-3 text-sm font-medium text-foreground">
                  {tool.name}
                </td>
                <td className="px-4 py-3 text-sm text-muted-foreground">
                  {tool.description ?? "—"}
                </td>
                <td className="px-4 py-3">
                  <pre className="max-w-xs overflow-x-auto rounded-md bg-muted/30 p-2 text-xs text-muted-foreground">
                    {JSON.stringify(tool.config ?? {}, null, 2)}
                  </pre>
                </td>
                <td className="whitespace-nowrap px-4 py-3 text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(tool.created_at), { addSuffix: true })}
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      onClick={() => {
                        setEditingTool(tool);
                      }}
                      size="sm"
                      variant="secondary"
                    >
                      <Pencil className="mr-2 size-4" />
                      Edit
                    </Button>
                    <Button
                      disabled={submittingId === tool.id}
                      onClick={() => void handleDelete(tool.id)}
                      size="sm"
                      variant="destructive"
                    >
                      <Trash2 className="mr-2 size-4" />
                      {submittingId === tool.id ? "Deleting..." : "Delete"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {tools.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No tools configured yet. Use the form above to add one.
          </div>
        ) : null}
      </div>

      <div className="rounded-lg border border-dashed border-primary/40 bg-primary/5 p-4 text-sm text-primary">
        <p className="font-semibold">Next up</p>
        <p>
          Connect this list to external providers (e.g., Google Calendar) by storing OAuth tokens in
          Supabase Vault. The current MVP keeps everything local and mock-friendly.
        </p>
      </div>
    </div>
  );
};


