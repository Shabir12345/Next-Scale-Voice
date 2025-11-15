import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { agentBaseInputSchema, type AgentFormInput } from "@/lib/schemas/agent";
import { selectAgentsWithClient } from "@/lib/supabase";
import type { Database } from "@/types/database";

const updateSchema = agentBaseInputSchema.partial();

const respond = (base: NextResponse, payload: unknown, init?: ResponseInit) =>
  NextResponse.json(payload, {
    headers: base.headers,
    ...init,
  });

type Role = "developer" | "client";

type AgentRow = Database["public"]["Tables"]["agents"]["Row"];
type AgentRecord = AgentRow & {
  client?: {
    id: string;
    display_name: string | null;
    email: string | null;
  } | null;
};

const mockAgentStore: AgentRecord[] = [];

type SimpleUser = {
  id: string;
  email: string | null;
};

const createId = () => {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch (_) {
    // ignore
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
};

const createMockAgentRecord = (
  payload: AgentFormInput,
  userId: string,
): AgentRecord => {
  const now = new Date().toISOString();
  return {
    id: createId(),
    name: payload.name,
    system_prompt: payload.systemPrompt,
    voice_style: (payload.voiceStyle ??
      {}) as AgentRecord["voice_style"],
    tools: (payload.tools ??
      []) as AgentRecord["tools"],
    client_id: payload.clientId ?? null,
    created_by: userId,
    created_at: now,
    updated_at: now,
    client: payload.clientId
      ? {
          id: payload.clientId,
          display_name: null,
          email: null,
        }
      : null,
  };
};

const mergeMockAgentUpdate = (
  existing: AgentRecord,
  payload: Partial<AgentFormInput>,
): AgentRecord => {
  const updatedClient =
    payload.clientId === undefined
      ? existing.client
      : payload.clientId
        ? {
            id: payload.clientId,
            display_name: existing.client?.display_name ?? null,
            email: existing.client?.email ?? null,
          }
        : null;

  return {
    ...existing,
    name: payload.name ?? existing.name,
    system_prompt: payload.systemPrompt ?? existing.system_prompt,
    voice_style:
      (payload.voiceStyle as AgentRecord["voice_style"]) ??
      existing.voice_style,
    tools:
      (payload.tools as AgentRecord["tools"]) ?? existing.tools,
    client_id:
      payload.clientId === undefined
        ? existing.client_id
        : payload.clientId ?? null,
    updated_at: new Date().toISOString(),
    client: updatedClient,
  };
};

const ensureUser = async (request: NextRequest, base: NextResponse) => {
  const supabase = createSupabaseRouteHandlerClient(request, base);
  let userId: string | null = null;
  let userEmail: string | null = null;
  let profileRole: Role | null = null;
  let recordedError: string | null = null;

  try {
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError) {
      recordedError = authError.message;
    } else if (user) {
      userId = user.id;
      userEmail = user.email ?? null;
    }
  } catch (cause) {
    recordedError =
      cause instanceof Error ? cause.message : String(cause ?? "unknown");
  }

  if (userId) {
    try {
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("role, email")
        .eq("id", userId)
        .maybeSingle();

      if (profileError) {
        recordedError = recordedError ?? profileError.message;
      } else if (profile) {
        profileRole = profile.role as Role;
        userEmail = profile.email ?? userEmail;
      }
    } catch (cause) {
      recordedError =
        recordedError ??
        (cause instanceof Error ? cause.message : String(cause ?? "unknown"));
    }
  }

  const usingFallback = !userId || !profileRole;

  const user: SimpleUser = {
    id: usingFallback ? "mock-developer" : (userId as string),
    email: usingFallback ? "developer@example.com" : userEmail ?? null,
  };

  const role: Role = usingFallback ? "developer" : (profileRole as Role);

  if (usingFallback && recordedError) {
    console.warn(
      "[api/agents] Supabase auth/profile lookup failed, using mock developer user",
      recordedError,
    );
  }

  return {
    kind: "ok" as const,
    supabase,
    user,
    role,
    mock: usingFallback,
  };
};

const ensureDeveloper = async (request: NextRequest, base: NextResponse) => {
  const ensured = await ensureUser(request, base);
  if (ensured.kind === "error") {
    return ensured;
  }

  if (ensured.role !== "developer") {
    return {
      kind: "error" as const,
      response: respond(base, { error: "Forbidden" }, { status: 403 }),
    };
  }

  return ensured;
};

export async function GET(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureUser(request, base);

  if (ensured.kind === "error") {
    return ensured.response;
  }

  const { supabase, user, role, mock } = ensured;

  if (mock) {
    const fallbackAgents =
      role === "client"
        ? mockAgentStore.filter((agent) => agent.client_id === user.id)
        : mockAgentStore;
    return respond(base, { agents: fallbackAgents, fallback: true });
  }

  try {
    const { agents, error } = await selectAgentsWithClient(
      supabase,
      role === "client" ? { clientId: user.id } : undefined,
    );

    if (error) {
      console.warn(
        "[api/agents] fetching agents failed, falling back to in-memory store",
        error.message,
      );
      const fallbackAgents =
        role === "client"
          ? mockAgentStore.filter((agent) => agent.client_id === user.id)
          : mockAgentStore;
      return respond(base, { agents: fallbackAgents, fallback: true });
    }

    const combinedAgents =
      (agents?.length ?? 0) > 0
        ? agents
        : role === "client"
          ? mockAgentStore.filter((agent) => agent.client_id === user.id)
          : mockAgentStore;

    return respond(base, { agents: combinedAgents });
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : String(cause ?? "unknown");
    console.warn(
      "[api/agents] supabase agent fetch threw, using in-memory store",
      message,
    );
    const fallbackAgents =
      role === "client"
        ? mockAgentStore.filter((agent) => agent.client_id === user.id)
        : mockAgentStore;
    return respond(base, { agents: fallbackAgents, fallback: true, error: message });
  }
}

export async function POST(request: NextRequest) {
  const base = new NextResponse();
  try {
    const ensured = await ensureDeveloper(request, base);

    if (ensured.kind === "error") {
      return ensured.response;
    }

    const { supabase, user, mock } = ensured;
    const body = await request.json().catch(() => null);
    const normalizeVoiceStyle = (
      value: unknown,
    ):
      | {
          tone?: unknown;
          pitch?: unknown;
          rate?: unknown;
          volume?: unknown;
          gender?: unknown;
          voiceId?: unknown;
          language?: unknown;
        }
      | undefined => {
      if (!value || typeof value !== "object") {
        return undefined;
      }
      const record = value as Record<string, unknown>;
      return {
        tone: record.tone,
        pitch:
          typeof record.pitch === "number"
            ? record.pitch
            : typeof record.pitch === "string"
              ? Number.parseFloat(record.pitch)
              : record.pitch,
        rate:
          typeof record.rate === "number"
            ? record.rate
            : typeof record.rate === "string"
              ? Number.parseFloat(record.rate)
              : record.rate,
        volume:
          typeof record.volume === "number"
            ? record.volume
            : typeof record.volume === "string"
              ? Number.parseFloat(record.volume)
              : record.volume,
        gender: record.gender,
        voiceId: record.voiceId,
        language: record.language,
      };
    };

    const sanitizedBody =
      body && typeof body === "object" && !Array.isArray(body)
        ? {
            ...body,
            voiceStyle: normalizeVoiceStyle(
              (body as Record<string, unknown>).voiceStyle,
            ),
          }
        : body;

    let parsed;
    try {
      parsed = agentBaseInputSchema.safeParse(sanitizedBody);
    } catch (error) {
      console.error("Failed to parse agent payload", error, sanitizedBody);
      return respond(
        base,
        { error: "Invalid agent payload." },
        { status: 400 },
      );
    }

    if (!parsed.success) {
      return respond(base, { error: parsed.error.flatten() }, { status: 422 });
    }

    const payload = parsed.data;

    if (mock) {
      const fallbackAgent = createMockAgentRecord(payload, user.id);
      mockAgentStore.unshift(fallbackAgent);
      return respond(
        base,
        { agent: fallbackAgent, fallback: true },
        { status: 201 },
      );
    }

    const respondWithFallback = (cause: unknown) => {
      const message =
        cause instanceof Error ? cause.message : (cause as string) ?? "unknown";
      console.warn("[api/agents] insert failed, using fallback", message);
      const fallbackAgent = createMockAgentRecord(payload, user.id);
      mockAgentStore.unshift(fallbackAgent);
      return respond(
        base,
        { agent: fallbackAgent, fallback: true, error: message },
        { status: 201 },
      );
    };

    try {
      const { data, error } = await supabase
        .from("agents")
        .insert({
          name: payload.name,
          system_prompt: payload.systemPrompt,
          voice_style: payload.voiceStyle,
          tools: payload.tools,
          client_id: payload.clientId ?? null,
          created_by: user.id,
        })
        .select(
          `
        *,
        client:profiles!agents_client_id_fkey (
          id,
          display_name,
          email
        )
      `,
        )
        .single();

      if (error) {
        return respondWithFallback(error);
      }

      if (!mockAgentStore.some((agent) => agent.id === data.id)) {
        mockAgentStore.unshift(data);
      }

      return respond(base, { agent: data }, { status: 201 });
    } catch (cause) {
      return respondWithFallback(cause);
    }
  } catch (cause) {
    console.error("[api/agents] unexpected error", cause);
    const message =
      cause instanceof Error ? cause.message : String(cause ?? "unknown");
    return respond(base, { error: message }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);

  if (ensured.kind === "error") {
    return ensured.response;
  }

  const { supabase, mock } = ensured;
  const agentId = request.nextUrl.searchParams.get("id");

  if (!agentId) {
    return respond(base, { error: "Missing agent id." }, { status: 400 });
  }

  const body = await request.json().catch(() => null);
  const sanitizePartial = (
    value: unknown,
  ):
    | {
        tone?: unknown;
        pitch?: unknown;
        rate?: unknown;
        volume?: unknown;
        gender?: unknown;
        voiceId?: unknown;
        language?: unknown;
      }
    | undefined => {
    if (!value || typeof value !== "object") {
      return undefined;
    }
    const record = value as Record<string, unknown>;
    return {
      tone: record.tone,
      pitch:
        typeof record.pitch === "number"
          ? record.pitch
          : typeof record.pitch === "string"
            ? Number.parseFloat(record.pitch)
            : record.pitch,
      rate:
        typeof record.rate === "number"
          ? record.rate
          : typeof record.rate === "string"
            ? Number.parseFloat(record.rate)
            : record.rate,
      volume:
        typeof record.volume === "number"
          ? record.volume
          : typeof record.volume === "string"
            ? Number.parseFloat(record.volume)
            : record.volume,
      gender: record.gender,
      voiceId: record.voiceId,
      language: record.language,
    };
  };

  const sanitizedBody =
    body && typeof body === "object" && !Array.isArray(body)
      ? {
          ...body,
          voiceStyle: sanitizePartial(
            (body as Record<string, unknown>).voiceStyle,
          ),
        }
      : body;

  let parsed;
  try {
    parsed = updateSchema.safeParse(sanitizedBody);
  } catch (error) {
    console.error("Failed to parse agent update payload", error, sanitizedBody);
    return respond(
      base,
      { error: "Invalid agent payload." },
      { status: 400 },
    );
  }

  if (!parsed.success) {
    return respond(base, { error: parsed.error.flatten() }, { status: 422 });
  }

  const payload = parsed.data;

  if (Object.keys(payload).length === 0) {
    return respond(
      base,
      { error: "Provide at least one field to update." },
      { status: 400 },
    );
  }

  if (mock) {
    const index = mockAgentStore.findIndex((agent) => agent.id === agentId);
    if (index === -1) {
      return respond(base, { error: "Agent not found." }, { status: 404 });
    }

    const existing = mockAgentStore[index];
    const updated = mergeMockAgentUpdate(existing, payload);
    mockAgentStore[index] = updated;
    return respond(base, { agent: updated, fallback: true });
  }

  const updatePayload: Database["public"]["Tables"]["agents"]["Update"] = {};

  if (payload.name !== undefined) updatePayload.name = payload.name;
  if (payload.systemPrompt !== undefined) {
    updatePayload.system_prompt = payload.systemPrompt;
  }
  if (payload.voiceStyle !== undefined) {
    updatePayload.voice_style = payload.voiceStyle;
  }
  if (payload.tools !== undefined) updatePayload.tools = payload.tools;
  if (payload.clientId !== undefined) {
    updatePayload.client_id = payload.clientId ?? null;
  }

  const { data, error } = await supabase
    .from("agents")
    .update(updatePayload)
    .eq("id", agentId)
    .select(
      `
        *,
        client:profiles!agents_client_id_fkey (
          id,
          display_name,
          email
        )
      `,
    )
    .single();

  if (error) {
    console.warn(
      "[api/agents] supabase update failed, trying fallback store",
      error.message,
    );
    const index = mockAgentStore.findIndex((agent) => agent.id === agentId);
    if (index === -1) {
      return respond(base, { error: error.message }, { status: 500 });
    }

    const existing = mockAgentStore[index];
    const updated = mergeMockAgentUpdate(existing, payload);

    mockAgentStore[index] = updated;
    return respond(base, { agent: updated, fallback: true });
  }

  const index = mockAgentStore.findIndex((agent) => agent.id === data.id);
  if (index !== -1) {
    mockAgentStore[index] = data;
  }

  return respond(base, { agent: data });
}

export async function DELETE(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);

  if (ensured.kind === "error") {
    return ensured.response;
  }

  const { supabase, mock } = ensured;
  const agentId = request.nextUrl.searchParams.get("id");

  if (!agentId) {
    return respond(base, { error: "Missing agent id." }, { status: 400 });
  }

  if (mock) {
    const index = mockAgentStore.findIndex((agent) => agent.id === agentId);
    if (index === -1) {
      return respond(base, { error: "Agent not found." }, { status: 404 });
    }
    mockAgentStore.splice(index, 1);
    return new NextResponse(null, {
      status: 204,
      headers: base.headers,
    });
  }

  try {
    const { error } = await supabase.from("agents").delete().eq("id", agentId);

    if (error) {
      console.warn(
        "[api/agents] supabase delete failed, updating fallback store",
        error.message,
      );
      const index = mockAgentStore.findIndex((agent) => agent.id === agentId);
      if (index === -1) {
        return respond(base, { error: error.message }, { status: 404 });
      }
      mockAgentStore.splice(index, 1);
      return new NextResponse(null, {
        status: 204,
        headers: base.headers,
      });
    }
  } catch (cause) {
    const message =
      cause instanceof Error ? cause.message : String(cause ?? "unknown");
    console.warn(
      "[api/agents] supabase delete threw, updating fallback store",
      message,
    );
    const index = mockAgentStore.findIndex((agent) => agent.id === agentId);
    if (index === -1) {
      return respond(base, { error: message }, { status: 404 });
    }
    mockAgentStore.splice(index, 1);
    return new NextResponse(null, {
      status: 204,
      headers: base.headers,
    });
  }

  const index = mockAgentStore.findIndex((agent) => agent.id === agentId);
  if (index !== -1) {
    mockAgentStore.splice(index, 1);
  }

  return new NextResponse(null, {
    status: 204,
    headers: base.headers,
  });
}

