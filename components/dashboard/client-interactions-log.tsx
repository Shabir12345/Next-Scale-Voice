"use client";

import {
  Component,
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileDown,
  Loader2,
  RefreshCw,
  Search,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useSupabase } from "@/components/providers";
import type { Database } from "@/types/database";
import {
  normalizeInteractionRecord,
  normalizeInteractions,
  type NormalizedInteraction,
} from "@/lib/interactions";

type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];

type InteractionsApiResponse = {
  interactions: NormalizedInteraction[];
  meta?: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type ClientInteractionsLogProps = {
  agentId: string;
  initialRecords: InteractionRow[];
  initialTotal: number;
  enableRealtime?: boolean;
};

const PAGE_SIZE_OPTIONS = ["25", "50", "100"];

const formatDuration = (durationMs: number | null): string => {
  if (!durationMs || durationMs <= 0) {
    return "—";
  }
  if (durationMs < 1000) {
    return `${durationMs} ms`;
  }
  return `${(durationMs / 1000).toFixed(2)} s`;
};

class InteractionsErrorBoundary extends Component<
  { children: ReactNode },
  { hasError: boolean; message: string }
> {
  static getDerivedStateFromError(error: unknown) {
    return {
      hasError: true,
      message:
        error instanceof Error ? error.message : "Something went wrong while rendering.",
    };
  }

  override componentDidCatch(error: unknown, info: unknown) {
    console.error("[InteractionsErrorBoundary]", error, info);
  }

  private handleReset = () => {
    this.setState({ hasError: false, message: "" });
  };

  override render() {
    if (this.state.hasError) {
      return (
        <Card className="border-red-100 bg-red-50 text-red-900">
          <CardHeader className="flex flex-col gap-2">
            <CardTitle className="flex items-center gap-2 text-base font-semibold">
              <AlertCircle className="size-4" />
              Unable to load interactions
            </CardTitle>
            <p className="text-sm text-red-800">{this.state.message}</p>
          </CardHeader>
          <CardContent>
            <Button onClick={this.handleReset} variant="secondary" size="sm">
              Try again
            </Button>
          </CardContent>
        </Card>
      );
    }
    return this.props.children;
  }
}

export const ClientInteractionsLog = ({
  agentId,
  initialRecords,
  initialTotal,
  enableRealtime = true,
}: ClientInteractionsLogProps) => {
  const { supabase } = useSupabase();
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(Number(PAGE_SIZE_OPTIONS[0]));
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [records, setRecords] = useState<NormalizedInteraction[]>(
    normalizeInteractions(initialRecords),
  );
  const [total, setTotal] = useState(initialTotal);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedRowId, setExpandedRowId] = useState<string | null>(null);
  const [realtimeNotice, setRealtimeNotice] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 400);
    return () => {
      window.clearTimeout(timer);
    };
  }, [searchTerm]);

  const buildQuery = useCallback(
    (extra?: Record<string, string>) => {
      const params = new URLSearchParams({
        agentId,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }
      if (startDate) {
        params.set("startDate", startDate);
      }
      if (endDate) {
        params.set("endDate", endDate);
      }
      if (extra) {
        Object.entries(extra).forEach(([key, value]) => {
          if (value) {
            params.set(key, value);
          }
        });
      }
      return params.toString();
    },
    [agentId, debouncedSearch, endDate, page, pageSize, startDate],
  );

  const fetchInteractions = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/interactions?${buildQuery()}`, {
        method: "GET",
        signal: controller.signal,
        headers: {
          Accept: "application/json",
        },
      });

      if (!response.ok) {
        throw new Error("Unable to load interactions. Please try again.");
      }

      const data = (await response.json()) as InteractionsApiResponse;
      setRecords(data.interactions ?? []);
      if (data.meta) {
        setTotal(data.meta.total);
        setPage(data.meta.page);
      }
      setRealtimeNotice(false);
    } catch (requestError) {
      if ((requestError as Error).name === "AbortError") {
        return;
      }
      const message =
        requestError instanceof Error
          ? requestError.message
          : "Unexpected error while fetching interactions.";
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    void fetchInteractions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, debouncedSearch, startDate, endDate]);

  useEffect(() => {
    if (!enableRealtime) {
      return () => undefined;
    }

    const channel = supabase
      .channel(`client-interactions-${agentId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "interactions",
          filter: `agent_id=eq.${agentId}`,
        },
        (payload) => {
          const newRow = payload.new as InteractionRow;
          const normalized = normalizeInteractionRecord(newRow);
          const createdDate = newRow.created_at.slice(0, 10);

          const matchesDate =
            (!startDate || createdDate >= startDate) &&
            (!endDate || createdDate <= endDate);
          const matchesSearch =
            !debouncedSearch ||
            `${newRow.input_text} ${newRow.output_text}`
              .toLowerCase()
              .includes(debouncedSearch.toLowerCase());

          if (page === 1 && matchesDate && matchesSearch) {
            setRecords((current) =>
              [normalized, ...current].slice(0, pageSize),
            );
          } else {
            setRealtimeNotice(true);
          }
          setTotal((current) => current + 1);
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [agentId, supabase, page, pageSize, debouncedSearch, startDate, endDate, enableRealtime]);

  const handleExportCsv = useCallback(async () => {
    try {
      const response = await fetch(
        `/api/interactions?${buildQuery({ format: "csv" })}`,
        {
          headers: {
            Accept: "text/csv",
          },
        },
      );
      if (!response.ok) {
        throw new Error("Unable to export CSV.");
      }
      const csvText = await response.text();
      const blob = new Blob([csvText], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `interactions-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (exportError) {
      setError(
        exportError instanceof Error
          ? exportError.message
          : "Something went wrong while creating the CSV export.",
      );
    }
  }, [buildQuery]);

  const handleClearFilters = () => {
    setSearchTerm("");
    setDebouncedSearch("");
    setStartDate("");
    setEndDate("");
    setPage(1);
  };

  const rangeSummary = useMemo(() => {
    if (!records.length) {
      return "0";
    }
    const rangeStart = (page - 1) * pageSize + 1;
    const rangeEnd = Math.min(rangeStart + records.length - 1, total);
    return `${rangeStart}-${rangeEnd}`;
  }, [page, pageSize, records.length, total]);

  return (
    <InteractionsErrorBoundary>
      <Card className="border-slate-200 bg-white shadow-sm">
        <CardHeader className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <CardTitle className="text-lg font-semibold text-slate-900">
              Interaction log
            </CardTitle>
            <p className="text-sm text-slate-500">
              Live Supabase feed with advanced filters, transcript view, and CSV export.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {realtimeNotice ? (
              <Badge variant="secondary" className="bg-amber-100 text-amber-900">
                New interactions available
              </Badge>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              onClick={() => void fetchInteractions()}
              disabled={isLoading}
            >
              {isLoading ? (
                <>
                  <Loader2 className="mr-2 size-4 animate-spin" />
                  Loading…
                </>
              ) : (
                <>
                  <RefreshCw className="mr-2 size-4" />
                  Refresh
                </>
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleExportCsv()}
            >
              <FileDown className="mr-2 size-4" />
              Export CSV
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-5 pt-6">
          <div className="grid gap-3 md:grid-cols-[minmax(0,2fr)_repeat(2,minmax(0,1fr))_auto_auto]">
            <label className="flex items-center rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-500 focus-within:border-slate-400 focus-within:text-slate-900">
              <Search className="mr-2 size-4" />
              <Input
                className="border-0 p-0 focus-visible:ring-0"
                placeholder="Search query or response"
                value={searchTerm}
                onChange={(event) => {
                  setSearchTerm(event.target.value);
                  setPage(1);
                }}
              />
            </label>
            <Input
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                setPage(1);
              }}
              aria-label="Start date"
            />
            <Input
              type="date"
              value={endDate}
              onChange={(event) => {
                setEndDate(event.target.value);
                setPage(1);
              }}
              aria-label="End date"
            />
            <Select
              value={String(pageSize)}
              onValueChange={(value) => {
                setPageSize(Number(value));
                setPage(1);
              }}
            >
              <SelectTrigger className="text-sm">
                <SelectValue placeholder="Rows" />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option} rows
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="ghost"
              className="justify-self-end"
              onClick={handleClearFilters}
            >
              Clear
            </Button>
          </div>

          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900">
              {error}
            </div>
          ) : null}

          <div className="overflow-x-auto rounded-xl border border-slate-100">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Query</th>
                  <th className="px-4 py-3 font-medium">Response</th>
                  <th className="px-4 py-3 font-medium">Tool Used</th>
                  <th className="px-4 py-3 font-medium">Duration</th>
                  <th className="px-4 py-3 font-medium text-right">Transcript</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((record) => {
                  const isExpanded = expandedRowId === record.id;
                  return (
                    <Fragment key={record.id}>
                      <tr className="align-top">
                        <td className="whitespace-nowrap p-4 text-xs text-slate-500">
                          <time dateTime={record.created_at}>
                            {new Date(record.created_at).toLocaleString()}
                          </time>
                        </td>
                        <td className="max-w-xs p-4 font-mono text-[13px] leading-relaxed text-slate-900">
                          <p className="whitespace-pre-wrap">{record.input_text}</p>
                        </td>
                        <td className="max-w-xl p-4 font-mono text-[13px] leading-relaxed text-slate-700">
                          <p className="whitespace-pre-wrap">{record.output_text}</p>
                        </td>
                        <td className="p-4">
                          {record.tool_used ? (
                            <Badge variant="secondary" className="bg-slate-100 text-slate-700">
                              {record.tool_used}
                            </Badge>
                          ) : (
                            <span className="text-xs text-slate-400">None</span>
                          )}
                        </td>
                        <td className="p-4 text-sm text-slate-800">
                          {formatDuration(record.durationMs)}
                        </td>
                        <td className="p-4 text-right">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-slate-600 hover:text-slate-900"
                            onClick={() =>
                              setExpandedRowId((current) =>
                                current === record.id ? null : record.id,
                              )
                            }
                          >
                            {isExpanded ? (
                              <>
                                Hide
                                <ChevronUp className="ml-2 size-4" />
                              </>
                            ) : (
                              <>
                                View
                                <ChevronDown className="ml-2 size-4" />
                              </>
                            )}
                          </Button>
                        </td>
                      </tr>
                      {isExpanded ? (
                        <tr>
                          <td colSpan={6} className="bg-slate-50/70 px-8 pb-6 pt-1">
                            <div className="space-y-3 rounded-xl border border-slate-100 bg-white/80 p-4">
                              {record.transcript.map((entry, index) => (
                                <div
                                  key={`${record.id}-${entry.role}-${index}`}
                                  className="rounded-lg border border-slate-200 bg-slate-50 p-3"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs uppercase tracking-wide text-slate-500">
                                    <span className="font-semibold">{entry.role}</span>
                                    {entry.timestamp ? (
                                      <time dateTime={entry.timestamp}>
                                        {new Date(entry.timestamp).toLocaleTimeString()}
                                      </time>
                                    ) : null}
                                  </div>
                                  <p className="mt-2 whitespace-pre-wrap font-mono text-[13px] leading-relaxed text-slate-900">
                                    {entry.text}
                                  </p>
                                </div>
                              ))}
                              {record.tool_note ? (
                                <div className="rounded-lg border border-slate-200 bg-emerald-50 p-3 text-sm text-emerald-900">
                                  <p className="font-semibold uppercase tracking-wide text-emerald-700">
                                    Tool note
                                  </p>
                                  <p className="mt-1 whitespace-pre-wrap font-mono text-[13px]">
                                    {record.tool_note}
                                  </p>
                                </div>
                              ) : null}
                            </div>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
            {records.length === 0 && !isLoading ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                No interactions found for this filter set. Adjust the search or date range to try again.
              </div>
            ) : null}
          </div>

          <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 text-sm text-slate-600 md:flex-row md:items-center md:justify-between">
            <p>
              Showing <span className="font-semibold text-slate-900">{rangeSummary}</span> of{" "}
              <span className="font-semibold text-slate-900">{total}</span> interactions
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.max(1, current - 1))}
                disabled={page === 1 || isLoading}
              >
                Previous
              </Button>
              <span className="text-xs uppercase tracking-wide text-slate-500">
                Page {page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                disabled={page === totalPages || isLoading}
              >
                Next
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </InteractionsErrorBoundary>
  );
};


