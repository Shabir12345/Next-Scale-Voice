import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { FilterOperator } from "@supabase/postgrest-js";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { normalizeInteractions } from "@/lib/interactions";
import { env } from "@/lib/env";
import {
  demoAgentId,
  filterDemoInteractions,
} from "@/lib/demo/client";
import type { Database } from "@/types/database";

const respond = <T>(
  payload: T,
  base: NextResponse,
  init?: ResponseInit,
) =>
  NextResponse.json(payload, {
    headers: base.headers,
    ...init,
  });

const sanitizeSearchValue = (value: string) =>
  value
    .replace(/[%_]/g, (match) => `\\${match}`)
    .replace(/,/g, " ")
    .slice(0, 200);

const parseDateParam = (value: string | null): string | null => {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : null;
};

const formatDateBoundary = (value: string, isEnd?: boolean) =>
  `${value}T${isEnd ? "23:59:59" : "00:00:00"}`;

const buildCsv = (rows: ReturnType<typeof normalizeInteractions>) => {
  const headers = [
    "Date",
    "Query",
    "Response",
    "Tool Used",
    "Duration (ms)",
    "Tool Note",
    "Transcript",
  ];

  const escape = (value: string) =>
    `"${value.replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;

  const body = rows
    .map((row) => {
      const transcript = row.transcript
        .map((entry) => `[${entry.role}] ${entry.text}`)
        .join(" | ");
      return [
        row.created_at,
        row.input_text,
        row.output_text,
        row.tool_used ?? "",
        String(row.durationMs ?? ""),
        row.tool_note ?? "",
        transcript,
      ]
        .map((value) => escape(value ?? ""))
        .join(",");
    })
    .join("\n");

  return `${headers.map(escape).join(",")}\n${body}`;
};

type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];

const handleDemoInteractions = ({
  agentId,
  format,
  searchValue,
  startDate,
  endDate,
  legacyLimitMode,
  limitParam,
  baseResponse,
  safePage,
  safePageSize,
}: {
  agentId: string;
  format: string;
  searchValue: string;
  startDate: string | null;
  endDate: string | null;
  legacyLimitMode: boolean;
  limitParam: number;
  baseResponse: NextResponse;
  safePage: number;
  safePageSize: number;
}) => {
  if (agentId !== demoAgentId) {
    return respond({ error: "Agent not found." }, baseResponse, { status: 404 });
  }

  const filtered = filterDemoInteractions({
    search: searchValue,
    startDate,
    endDate,
  }).sort((a, b) => b.created_at.localeCompare(a.created_at));

  if (format === "csv") {
    const normalized = normalizeInteractions(filtered.slice(0, 1000));
    const csv = buildCsv(normalized);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        ...baseResponse.headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="interactions-${agentId}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (legacyLimitMode && Number.isFinite(limitParam)) {
    const boundedLimit = Math.min(500, Math.max(1, limitParam));
    const limited = filtered.slice(0, boundedLimit);
    const normalized = normalizeInteractions(limited);
    return respond(
      {
        interactions: normalized,
        meta: {
          page: 1,
          pageSize: boundedLimit,
          total: normalized.length,
          totalPages: 1,
        },
      },
      baseResponse,
    );
  }

  const total = filtered.length;
  const totalPages = total === 0 ? 1 : Math.max(1, Math.ceil(total / safePageSize));
  const resolvedPage = total === 0 ? 1 : Math.min(safePage, totalPages);
  const from = (resolvedPage - 1) * safePageSize;
  const to = from + safePageSize;
  const pageData = filtered.slice(from, to);
  const normalized = normalizeInteractions(pageData);

  return respond(
    {
      interactions: normalized,
      meta: {
        page: resolvedPage,
        pageSize: safePageSize,
        total,
        totalPages,
      },
    },
    baseResponse,
  );
};

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const agentId = searchParams.get("agentId");
  const limitParam = Number.parseInt(searchParams.get("limit") ?? "", 10);
  const pageParam = Number.parseInt(searchParams.get("page") ?? "1", 10);
  const pageSizeParam = Number.parseInt(searchParams.get("pageSize") ?? "25", 10);
  const rawSearch = searchParams.get("search")?.trim() ?? "";
  const searchValue = rawSearch ? sanitizeSearchValue(rawSearch) : "";
  let startDate = parseDateParam(searchParams.get("startDate"));
  let endDate = parseDateParam(searchParams.get("endDate"));
  const format = searchParams.get("format")?.toLowerCase() ?? "json";

  if (!agentId) {
    return NextResponse.json(
      { error: "Missing agentId parameter." },
      { status: 400 },
    );
  }

  if (startDate && endDate && startDate > endDate) {
    [startDate, endDate] = [endDate, startDate];
  }

  const baseResponse = new NextResponse();
  const legacyLimitMode =
    Number.isFinite(limitParam) &&
    !searchParams.has("page") &&
    !searchParams.has("pageSize");
  const safePage = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
  const safePageSize = Number.isFinite(pageSizeParam)
    ? Math.min(100, Math.max(10, pageSizeParam))
    : 25;

  if (!env.SUPABASE_CONFIGURED) {
    return handleDemoInteractions({
      agentId,
      format,
      searchValue,
      startDate,
      endDate,
      legacyLimitMode,
      limitParam,
      baseResponse,
      safePage,
      safePageSize,
    });
  }

  const supabase = createSupabaseRouteHandlerClient(request, baseResponse);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return respond({ error: "Unauthorized" }, baseResponse, { status: 401 });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const { data: agent } = await supabase
    .from("agents")
    .select("id, client_id, created_by")
    .eq("id", agentId)
    .maybeSingle();

  if (!agent) {
    return respond({ error: "Agent not found." }, baseResponse, {
      status: 404,
    });
  }

  if (profile?.role === "client" && agent.client_id !== user.id) {
    return respond({ error: "Forbidden" }, baseResponse, { status: 403 });
  }

  type FilterableQuery<T> = {
    eq: (column: string, value: string) => T;
    gte: (column: string, value: string) => T;
    lte: (column: string, value: string) => T;
    or: (filters: string, operator?: FilterOperator) => T;
  };

  const applyFilters = <T extends FilterableQuery<T>>(query: T): T => {
    let filteredQuery = query.eq("agent_id", agentId);

    if (startDate) {
      filteredQuery = filteredQuery.gte(
        "created_at",
        formatDateBoundary(startDate),
      );
    }

    if (endDate) {
      filteredQuery = filteredQuery.lte(
        "created_at",
        formatDateBoundary(endDate, true),
      );
    }

    if (searchValue) {
      filteredQuery = filteredQuery.or(
        `input_text.ilike.%${searchValue}%,output_text.ilike.%${searchValue}%`,
      );
    }

    return filteredQuery;
  };

  if (format === "csv") {
    const EXPORT_LIMIT = 1000;
    const { data: csvData, error: csvError } = await applyFilters(
      supabase.from("interactions").select("*"),
    )
      .order("created_at", { ascending: false })
      .limit(EXPORT_LIMIT)
      .returns<InteractionRow[]>();

    if (csvError) {
      console.error("[api/interactions] CSV export failed", csvError.message);
      return respond(
        { error: "Unable to export CSV." },
        baseResponse,
        { status: 500 },
      );
    }

    const normalized = normalizeInteractions(csvData);
    const csv = buildCsv(normalized);
    return new NextResponse(csv, {
      status: 200,
      headers: {
        ...baseResponse.headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="interactions-${agentId}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (legacyLimitMode) {
    const boundedLimit = Math.min(500, Math.max(1, limitParam));
    const { data: legacyData, error: legacyError } = await applyFilters(
      supabase.from("interactions").select("*"),
    )
      .order("created_at", { ascending: false })
      .limit(boundedLimit)
      .returns<InteractionRow[]>();

    if (legacyError) {
      console.warn(
        "[api/interactions] legacy limit fallback",
        legacyError.message,
      );
      return respond({ interactions: [], fallback: true }, baseResponse);
    }

    const normalized = normalizeInteractions(legacyData);
    return respond(
      {
        interactions: normalized,
        meta: {
          page: 1,
          pageSize: boundedLimit,
          total: normalized.length,
          totalPages: 1,
        },
      },
      baseResponse,
    );
  }

  const { count: totalRows, error: countError } = await applyFilters(
    supabase.from("interactions").select("id", { count: "exact", head: true }),
  );

  if (countError) {
    console.error("[api/interactions] count failed", countError.message);
    return respond(
      { error: "Unable to count interactions." },
      baseResponse,
      { status: 500 },
    );
  }

  const total = totalRows ?? 0;
  const totalPages = total === 0 ? 1 : Math.max(1, Math.ceil(total / safePageSize));
  const resolvedPage = total === 0 ? 1 : Math.min(safePage, totalPages);
  const from = (resolvedPage - 1) * safePageSize;
  const to = from + safePageSize - 1;

  const { data: pageData, error: pageError } = await applyFilters(
    supabase.from("interactions").select("*"),
  )
    .order("created_at", { ascending: false })
    .range(from, to)
    .returns<InteractionRow[]>();

  if (pageError) {
    console.error("[api/interactions] query failed", pageError.message);
    return respond(
      { error: "Unable to load interactions." },
      baseResponse,
      { status: 500 },
    );
  }

  const normalized = normalizeInteractions(pageData);

  return respond(
    {
      interactions: normalized,
      meta: {
        page: resolvedPage,
        pageSize: safePageSize,
        total,
        totalPages,
      },
    },
    baseResponse,
  );
}

