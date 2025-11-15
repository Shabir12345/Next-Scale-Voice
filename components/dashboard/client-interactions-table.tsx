"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Search } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSupabase } from "@/components/providers";
import type { Database } from "@/types/database";

type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];

type ClientInteractionsTableProps = {
  agentId: string;
  initialRecords: InteractionRow[];
};

export const ClientInteractionsTable = ({
  agentId,
  initialRecords,
}: ClientInteractionsTableProps) => {
  const { supabase } = useSupabase();
  const [records, setRecords] = useState<InteractionRow[]>(initialRecords);
  const [searchValue, setSearchValue] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch(
        `/api/interactions?agentId=${agentId}&limit=200`,
        {
          method: "GET",
          next: { revalidate: 0 },
        },
      );

      if (!response.ok) {
        throw new Error("Unable to refresh interactions.");
      }

      const data = (await response.json()) as {
        interactions?: InteractionRow[];
      };

      setRecords(
        (data.interactions ?? []).sort((a, b) =>
          b.created_at.localeCompare(a.created_at),
        ),
      );
    } catch (error) {
      console.error(error);
    } finally {
      setIsRefreshing(false);
    }
  }, [agentId]);

  useEffect(() => {
    const channel = supabase
      .channel(`client-dashboard-interactions-${agentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "interactions",
          filter: `agent_id=eq.${agentId}`,
        },
        (payload) => {
          const row = payload.new as InteractionRow;
          setRecords((previous) => {
            const exists = previous.some((record) => record.id === row.id);
            if (exists) {
              return previous;
            }
            return [row, ...previous].slice(0, 200);
          });
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [agentId, supabase]);

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      const matchesSearch = (() => {
        if (!searchValue) return true;
        const haystack = `${record.input_text} ${record.output_text}`.toLowerCase();
        return haystack.includes(searchValue.toLowerCase());
      })();

      const matchesStart = (() => {
        if (!startDate) return true;
        return record.created_at >= `${startDate}T00:00:00`;
      })();

      const matchesEnd = (() => {
        if (!endDate) return true;
        return record.created_at <= `${endDate}T23:59:59`;
      })();

      return matchesSearch && matchesStart && matchesEnd;
    });
  }, [endDate, records, searchValue, startDate]);

  const clearFilters = () => {
    setSearchValue("");
    setStartDate("");
    setEndDate("");
  };

  return (
    <Card className="border-slate-200 bg-white shadow-sm">
      <CardHeader className="gap-2 space-y-4 md:flex md:flex-row md:items-center md:justify-between md:space-y-0">
        <div>
          <CardTitle className="text-lg font-semibold text-slate-900">
            Interaction history
          </CardTitle>
          <p className="text-sm text-slate-500">
            Live updates from Supabase. Filter by search or date range.
          </p>
        </div>
        <Button
          onClick={() => void refresh()}
          size="sm"
          variant="outline"
          disabled={isRefreshing}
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
      <CardContent className="space-y-4">
        <div className="grid gap-3 md:grid-cols-[2fr_1fr_1fr_auto]">
          <label className="flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 focus-within:border-slate-400 focus-within:text-slate-900">
            <Search className="mr-2 size-4" />
            <Input
              className="border-0 p-0 focus-visible:ring-0"
              placeholder="Search query or response"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
            />
          </label>
          <Input
            type="date"
            value={startDate}
            onChange={(event) => setStartDate(event.target.value)}
            aria-label="Start date"
          />
          <Input
            type="date"
            value={endDate}
            onChange={(event) => setEndDate(event.target.value)}
            aria-label="End date"
          />
          <Button
            type="button"
            variant="ghost"
            className="justify-self-end"
            onClick={clearFilters}
          >
            Clear
          </Button>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm text-slate-700">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">Date</th>
                <th className="px-3 py-2 font-medium">Query</th>
                <th className="px-3 py-2 font-medium">Response</th>
                <th className="px-3 py-2 font-medium">Tool used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filteredRecords.map((record) => (
                <tr key={record.id} className="align-top">
                  <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">
                    <time dateTime={record.created_at}>
                      {new Date(record.created_at).toLocaleString()}
                    </time>
                  </td>
                  <td className="max-w-xs px-3 py-3 text-slate-900">
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {record.input_text}
                    </p>
                  </td>
                  <td className="max-w-xl px-3 py-3 text-slate-700">
                    <p className="whitespace-pre-wrap leading-relaxed">
                      {record.output_text}
                    </p>
                  </td>
                  <td className="px-3 py-3">
                    {record.tool_used ? (
                      <Badge variant="secondary" className="bg-slate-100 text-xs text-slate-700">
                        {record.tool_used}
                      </Badge>
                    ) : (
                      <span className="text-xs text-slate-400">None</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredRecords.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No interactions match this filter. Try adjusting the date range or
              clearing the search input.
            </div>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
};


