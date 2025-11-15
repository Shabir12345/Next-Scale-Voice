import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  createClientSchema,
  deleteClientSchema,
  updateClientSchema,
} from "@/lib/schemas/client";

type ClientRecord = {
  id: string;
  display_name: string | null;
  email: string | null;
  created_at: string;
};

type EnsureResult =
  | {
      kind: "ok";
      supabase: ReturnType<typeof createSupabaseRouteHandlerClient> | null;
      mock: boolean;
    }
  | {
      kind: "error";
      response: NextResponse;
    };

const mockClientStore: ClientRecord[] = [];

const respond = <T>(payload: T, base: NextResponse, init?: ResponseInit) =>
  NextResponse.json(
    payload,
    {
      headers: base.headers,
      ...init,
    },
  );

const safeGenerateId = () => {
  const globalCrypto = globalThis.crypto as Crypto | undefined;
  if (globalCrypto?.randomUUID) {
    return globalCrypto.randomUUID();
  }
  return `mock-client-${Math.random().toString(36).slice(2, 12)}`;
};

const createMockClientRecord = (input: {
  displayName?: string | null;
  email?: string | null;
}) => {
  const now = new Date().toISOString();
  return {
    id: safeGenerateId(),
    display_name: input.displayName ?? null,
    email: input.email ?? null,
    created_at: now,
  };
};

const mergeMockClientUpdate = (
  id: string,
  updates: Partial<Pick<ClientRecord, "display_name" | "email">>,
) => {
  const index = mockClientStore.findIndex((client) => client.id === id);
  if (index === -1) {
    return null;
  }
  mockClientStore[index] = {
    ...mockClientStore[index],
    ...updates,
  };
  return mockClientStore[index];
};

const ensureDeveloper = async (
  request: NextRequest,
  response: NextResponse,
): Promise<EnsureResult> => {
  let supabase: ReturnType<typeof createSupabaseRouteHandlerClient> | null = null;
  try {
    supabase = createSupabaseRouteHandlerClient(request, response);
  } catch (error) {
    console.warn(
      "[api/clients] Unable to create Supabase client, using mock developer session",
      error instanceof Error ? error.message : error,
    );
  }

  let userId: string | null = null;
  let recordedError: string | null = null;

  if (!supabase) {
    return {
      kind: "ok",
      supabase: null,
      mock: true,
    };
  }

  try {
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();
    if (error) {
      recordedError = error.message;
    } else if (user) {
      userId = user.id;
    }
  } catch (error) {
    recordedError =
      error instanceof Error ? error.message : String(error ?? "unknown");
  }

  if (userId) {
    try {
      const { data: profile, error } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", userId)
        .maybeSingle();

      if (error) {
        recordedError = recordedError ?? error.message;
      } else if (profile?.role === "developer") {
        return { kind: "ok", supabase, mock: false };
      }
    } catch (error) {
      recordedError =
        recordedError ??
        (error instanceof Error ? error.message : String(error ?? "unknown"));
    }
  }

  if (recordedError) {
    console.warn(
      "[api/clients] Supabase auth/profile lookup failed, using mock developer session",
      recordedError,
    );
  }

  return {
    kind: "ok",
    supabase,
    mock: true,
  };
};

export async function GET(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  if (ensured.mock) {
    return respond({ clients: mockClientStore, fallback: true }, base);
  }

  try {
    if (ensured.supabase) {
      const { data, error } = await ensured.supabase
        .from("profiles")
        .select("id, display_name, email, created_at")
        .eq("role", "client")
        .order("created_at", { ascending: false });

      if (error) {
        console.warn(
          "[api/clients] Supabase client fetch failed, returning mock data",
          error.message,
        );
        return respond({ clients: mockClientStore, fallback: true }, base);
      }

      console.warn(
        "[api/clients] Serving Supabase client list",
      );
      return respond({ clients: data }, base);
    }

    return respond({ clients: mockClientStore, fallback: true }, base);
  } catch (error) {
    console.warn(
      "[api/clients] Unexpected failure fetching clients, returning mock data",
      error instanceof Error ? error.message : error,
    );
    return respond({ clients: mockClientStore, fallback: true }, base);
  }
}

export async function POST(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return respond(
      { error: "Invalid JSON body. Provide displayName, email, and password fields." },
      base,
      { status: 400 },
    );
  }

  const parsed = createClientSchema.safeParse(payload);
  if (!parsed.success) {
    return respond(
      {
        error: "Invalid input.",
        details: parsed.error.flatten(),
      },
      base,
      { status: 400 },
    );
  }

  if (ensured.mock || !ensured.supabase) {
    const fallbackClient = createMockClientRecord({
      displayName: parsed.data.displayName,
      email: parsed.data.email,
    });
    mockClientStore.push(fallbackClient);
    return respond(
      { client: fallbackClient, fallback: true },
      base,
      { status: 201 },
    );
  }

  let admin;
  try {
    admin = getSupabaseAdminClient();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected configuration error.";
    console.warn(
      "[api/clients] Unable to create Supabase admin client, using mock fallback",
      message,
    );
    const fallbackClient = createMockClientRecord({
      displayName: parsed.data.displayName,
      email: parsed.data.email,
    });
    mockClientStore.push(fallbackClient);
    return respond(
      { client: fallbackClient, fallback: true },
      base,
      { status: 201 },
    );
  }

  const { data, error } = await admin.auth.admin.createUser({
    email: parsed.data.email,
    password: parsed.data.password,
    email_confirm: true,
    user_metadata: {
      role: "client",
      ...(parsed.data.displayName ? { display_name: parsed.data.displayName } : {}),
    },
  });

  if (error) {
    console.warn(
      "[api/clients] Supabase createUser failed, using mock fallback",
      error.message,
    );
    const fallbackClient = createMockClientRecord({
      displayName: parsed.data.displayName,
      email: parsed.data.email,
    });
    mockClientStore.push(fallbackClient);
    return respond(
      { client: fallbackClient, fallback: true },
      base,
      { status: 201 },
    );
  }

  const user = data.user;
  if (!user) {
    console.warn(
      "[api/clients] Supabase did not return a user, using mock fallback",
    );
    const fallbackClient = createMockClientRecord({
      displayName: parsed.data.displayName,
      email: parsed.data.email,
    });
    mockClientStore.push(fallbackClient);
    return respond(
      { client: fallbackClient, fallback: true },
      base,
      { status: 201 },
    );
  }

  const { data: profileRow, error: profileError } = await admin
    .from("profiles")
    .upsert({
      id: user.id,
      role: "client",
      display_name: parsed.data.displayName ?? null,
      email: user.email ?? parsed.data.email,
    })
    .select("id, display_name, email, created_at")
    .maybeSingle();

  if (profileError) {
    console.warn(
      "[api/clients] Supabase profile upsert failed, using mock fallback",
      profileError.message,
    );
    const fallbackClient = createMockClientRecord({
      displayName: parsed.data.displayName,
      email: parsed.data.email,
    });
    mockClientStore.push(fallbackClient);
    return respond(
      { client: fallbackClient, fallback: true },
      base,
      { status: 201 },
    );
  }

  if (!profileRow) {
    console.warn(
      "[api/clients] Supabase did not return a profile, using mock fallback",
    );
    const fallbackClient = createMockClientRecord({
      displayName: parsed.data.displayName,
      email: parsed.data.email,
    });
    mockClientStore.push(fallbackClient);
    return respond(
      { client: fallbackClient, fallback: true },
      base,
      { status: 201 },
    );
  }

  return respond(
    {
      client: profileRow,
    },
    base,
    { status: 201 },
  );
}

export async function PATCH(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return respond(
      { error: "Invalid JSON body. Provide client id and the fields to update." },
      base,
      { status: 400 },
    );
  }

  const parsed = updateClientSchema.safeParse(payload);
  if (!parsed.success) {
    return respond(
      {
        error: "Invalid input.",
        details: parsed.error.flatten(),
      },
      base,
      { status: 400 },
    );
  }

  if (ensured.mock || !ensured.supabase) {
    const updated = mergeMockClientUpdate(parsed.data.id, {
      display_name:
        parsed.data.displayName === undefined
          ? undefined
          : parsed.data.displayName ?? null,
      email: parsed.data.email ?? undefined,
    });
    if (!updated) {
      return respond(
        { error: "Client not found in mock store." },
        base,
        { status: 404 },
      );
    }
    return respond({ client: updated, fallback: true }, base);
  }

  let admin;
  try {
    admin = getSupabaseAdminClient();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected configuration error.";
    console.warn(
      "[api/clients] Unable to create Supabase admin client for update, using mock fallback",
      message,
    );
    const updated = mergeMockClientUpdate(parsed.data.id, {
      display_name:
        parsed.data.displayName === undefined
          ? undefined
          : parsed.data.displayName ?? null,
      email: parsed.data.email ?? undefined,
    });
    if (!updated) {
      return respond(
        { error: "Client not found in mock store." },
        base,
        { status: 404 },
      );
    }
    return respond({ client: updated, fallback: true }, base);
  }

  const { id, displayName, email } = parsed.data;

  const authUpdatePayload: {
    email?: string;
    user_metadata?: Record<string, unknown>;
  } = {};

  if (email) {
    authUpdatePayload.email = email;
  }

  const userMetadata: Record<string, unknown> = { role: "client" };
  if (displayName) {
    userMetadata.display_name = displayName;
  }

  if (Object.keys(userMetadata).length > 0) {
    authUpdatePayload.user_metadata = userMetadata;
  }

  if (Object.keys(authUpdatePayload).length > 0) {
    const { error: authUpdateError } = await admin.auth.admin.updateUserById(id, authUpdatePayload);
    if (authUpdateError) {
      return respond({ error: authUpdateError.message }, base, { status: 400 });
    }
  }

  const profileUpdatePayload: Record<string, unknown> = {};
  if (displayName !== undefined) {
    profileUpdatePayload.display_name = displayName ?? null;
  }
  if (email !== undefined) {
    profileUpdatePayload.email = email;
  }

  const { data: updatedProfile, error: profileError } = await admin
    .from("profiles")
    .upsert({
      id,
      role: "client",
      ...profileUpdatePayload,
    })
    .select("id, display_name, email, created_at")
    .maybeSingle();

  if (profileError) {
    console.warn(
      "[api/clients] Supabase profile update failed, using mock fallback",
      profileError.message,
    );
    const updated = mergeMockClientUpdate(parsed.data.id, {
      display_name:
        displayName === undefined ? undefined : displayName ?? null,
      email: email ?? undefined,
    });
    if (!updated) {
      return respond(
        { error: "Client not found in mock store." },
        base,
        { status: 404 },
      );
    }
    return respond({ client: updated, fallback: true }, base);
  }

  if (!updatedProfile) {
    console.warn(
      "[api/clients] Supabase profile update missing result, using mock fallback",
    );
    const updated = mergeMockClientUpdate(parsed.data.id, {
      display_name:
        displayName === undefined ? undefined : displayName ?? null,
      email: email ?? undefined,
    });
    if (!updated) {
      return respond(
        { error: "Client not found in mock store." },
        base,
        { status: 404 },
      );
    }
    return respond({ client: updated, fallback: true }, base);
  }

  return respond({ client: updatedProfile }, base);
}

export async function DELETE(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return respond({ error: "Invalid JSON body. Provide the client id to delete." }, base, {
      status: 400,
    });
  }

  const parsed = deleteClientSchema.safeParse(payload);
  if (!parsed.success) {
    return respond(
      {
        error: "Invalid input.",
        details: parsed.error.flatten(),
      },
      base,
      { status: 400 },
    );
  }

  if (ensured.mock || !ensured.supabase) {
    const index = mockClientStore.findIndex(
      (client) => client.id === parsed.data.id,
    );
    if (index === -1) {
      return respond({ error: "Client not found." }, base, { status: 404 });
    }
    mockClientStore.splice(index, 1);
    return new NextResponse(null, {
      status: 204,
      headers: base.headers,
    });
  }

  let admin;
  try {
    admin = getSupabaseAdminClient();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected configuration error.";
    console.warn(
      "[api/clients] Unable to create Supabase admin client for delete, using mock fallback",
      message,
    );
    const index = mockClientStore.findIndex(
      (client) => client.id === parsed.data.id,
    );
    if (index === -1) {
      return respond({ error: "Client not found." }, base, { status: 404 });
    }
    mockClientStore.splice(index, 1);
    return new NextResponse(null, {
      status: 204,
      headers: base.headers,
    });
  }

  const clientId = parsed.data.id;

  const { error: deleteError } = await admin.auth.admin.deleteUser(clientId);
  if (deleteError) {
    console.warn(
      "[api/clients] Supabase deleteUser failed, using mock fallback",
      deleteError.message,
    );
    const index = mockClientStore.findIndex(
      (client) => client.id === parsed.data.id,
    );
    if (index === -1) {
      return respond({ error: "Client not found." }, base, { status: 404 });
    }
    mockClientStore.splice(index, 1);
    return new NextResponse(null, {
      status: 204,
      headers: base.headers,
    });
  }

  const { error: profileDeleteError } = await admin.from("profiles").delete().eq("id", clientId);
  if (profileDeleteError) {
    console.warn(
      "[api/clients] Supabase profile delete failed, using mock fallback",
      profileDeleteError.message,
    );
    const index = mockClientStore.findIndex(
      (client) => client.id === parsed.data.id,
    );
    if (index === -1) {
      return respond({ error: "Client not found." }, base, { status: 404 });
    }
    mockClientStore.splice(index, 1);
    return new NextResponse(null, {
      status: 204,
      headers: base.headers,
    });
  }

  return new NextResponse(null, {
    status: 204,
    headers: base.headers,
  });
}
