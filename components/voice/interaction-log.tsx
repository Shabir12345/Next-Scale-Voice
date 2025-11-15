"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useSupabase } from "@/components/providers";

const dateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  dateStyle: "short",
  timeStyle: "medium",
  hour12: true,
  timeZone: "UTC",
});

const formatTimestamp = (isoString: string) => dateTimeFormatter.format(new Date(isoString));

type InteractionRecord = {
  id: string;
  agent_id: string;
  created_at: string;
  input_text: string;
  output_text: string;
  tool_used: string | null;
};

type InteractionLogProps = {
  agentId: string;
  initialInteractions: InteractionRecord[];
  enableRealtime?: boolean;
};

export const InteractionLog = ({
  agentId,
  initialInteractions,
  enableRealtime = true,
}: InteractionLogProps) => {
  const { supabase } = useSupabase();
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [interactions, setInteractions] =
    useState<InteractionRecord[]>(() => [...initialInteractions]);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch(`/api/interactions?agentId=${agentId}&limit=100`, {
        method: "GET",
        next: { revalidate: 0 },
      });

      if (!response.ok) {
        throw new Error("Unable to refetch interactions.");
      }

      const data = (await response.json()) as {
        interactions?: InteractionRecord[];
      };

      setInteractions(
        (data.interactions ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at)),
      );
    } catch (error) {
      console.error(error);
    } finally {
      setIsRefreshing(false);
    }
  }, [agentId]);

  useEffect(() => {
    if (!enableRealtime) {
      return () => undefined;
    }

    const channel = supabase
      .channel(`interaction-log-${agentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "interactions",
          filter: `agent_id=eq.${agentId}`,
        },
        (payload) => {
          const record = payload.new as InteractionRecord;

          setInteractions((previous) => {
            if (previous.some((interaction) => interaction.id === record.id)) {
              return previous;
            }

            return [record, ...previous].slice(0, 100);
          });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [agentId, supabase, enableRealtime]);

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-4">
        <div>
          <CardTitle className="text-base sm:text-lg">Conversation log</CardTitle>
          <p className="text-xs text-muted-foreground">
            Last {interactions.length} interactions for this agent.
          </p>
        </div>
        <Button
          disabled={isRefreshing}
          onClick={() => void refresh()}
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
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="min-w-full divide-y divide-border text-left text-sm">
          <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
            <tr>
              <th className="px-3 py-2 font-medium">Time</th>
              <th className="px-3 py-2 font-medium">Client input</th>
              <th className="px-3 py-2 font-medium">Agent response</th>
              <th className="px-3 py-2 font-medium">Tool</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/60 text-sm">
            {interactions.map((interaction) => (
              <tr key={interaction.id} className="align-top">
                <td className="whitespace-nowrap p-3 text-xs text-muted-foreground">
                  <time dateTime={interaction.created_at}>{formatTimestamp(interaction.created_at)}</time>
                </td>
                <td className="max-w-xs p-3 text-sm leading-relaxed text-foreground">
                  <p className="whitespace-pre-wrap">{interaction.input_text}</p>
                </td>
                <td className="max-w-lg p-3 text-sm leading-relaxed text-foreground">
                  <p className="whitespace-pre-wrap">{interaction.output_text}</p>
                </td>
                <td className="p-3 text-xs text-muted-foreground">
                  {interaction.tool_used ? (
                    <Badge variant="secondary" className="uppercase tracking-wide">
                      {interaction.tool_used}
                    </Badge>
                  ) : (
                    <span className="text-muted-foreground/70">—</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {interactions.length === 0 ? (
          <div className="py-10 text-center text-sm text-muted-foreground">
            No interactions recorded yet. Start a voice chat to generate logs.
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
};


