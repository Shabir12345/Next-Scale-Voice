import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { agentBaseInputSchema } from "@/lib/schemas/agent";

const mapResponse = <T>(
  data: T,
  base: NextResponse,
  init?: ResponseInit,
) =>
  NextResponse.json(data, {
    headers: base.headers,
    ...init,
  });

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const initialResponse = new NextResponse();
  const supabase = createSupabaseRouteHandlerClient(request, initialResponse);
  const id = params.id;

  if (!id) {
    return mapResponse({ error: "Missing agent id." }, initialResponse, {
      status: 400,
    });
  }

  const body = await request.json().catch(() => null);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return mapResponse({ error: "Unauthorized" }, initialResponse, {
      status: 401,
    });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "developer") {
    return mapResponse({ error: "Forbidden" }, initialResponse, {
      status: 403,
    });
  }

  const parsed = agentBaseInputSchema.partial().safeParse(body);

  if (!parsed.success) {
    return mapResponse({ error: parsed.error.flatten() }, initialResponse, {
      status: 422,
    });
  }

  const payload = parsed.data;

  if (Object.keys(payload).length === 0) {
    return mapResponse(
      { error: "Provide at least one field to update." },
      initialResponse,
      { status: 400 },
    );
  }

  const updatePayload: Record<string, unknown> = {};
  if (payload.name !== undefined) updatePayload.name = payload.name;
  if (payload.systemPrompt !== undefined) {
    updatePayload.system_prompt = payload.systemPrompt;
  }
  if (payload.voiceStyle !== undefined) {
    updatePayload.voice_style = payload.voiceStyle;
  }
  if (payload.tools !== undefined) {
    updatePayload.tools = payload.tools;
  }
  if (payload.clientId !== undefined) {
    updatePayload.client_id = payload.clientId;
  }

  const { data, error } = await supabase
    .from("agents")
    .update(updatePayload)
    .eq("id", id)
    .select()
    .single();

  if (error) {
    return mapResponse({ error: error.message }, initialResponse, {
      status: 500,
    });
  }

  return mapResponse({ agent: data }, initialResponse);
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const initialResponse = new NextResponse();
  const supabase = createSupabaseRouteHandlerClient(request, initialResponse);
  const id = params.id;

  if (!id) {
    return mapResponse({ error: "Missing agent id." }, initialResponse, {
      status: 400,
    });
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return mapResponse({ error: "Unauthorized" }, initialResponse, {
      status: 401,
    });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "developer") {
    return mapResponse({ error: "Forbidden" }, initialResponse, {
      status: 403,
    });
  }

  const { error } = await supabase.from("agents").delete().eq("id", id);

  if (error) {
    return mapResponse({ error: error.message }, initialResponse, {
      status: 500,
    });
  }

  return new NextResponse(null, {
    status: 204,
    headers: initialResponse.headers,
  });
}

