import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { sanitizeToolConfig, toolPayloadSchema } from "../route";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

const respond = <T>(payload: T, base: NextResponse, init?: ResponseInit) =>
  NextResponse.json(
    payload,
    {
      headers: base.headers,
      ...init,
    },
  );

const ensureDeveloper = async (request: NextRequest, response: NextResponse) => {
  const supabase = createSupabaseRouteHandlerClient(request, response);
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { kind: "error" as const, response: respond({ error: "Unauthorized" }, response, { status: 401 }) };
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  if (!profile || profile.role !== "developer") {
    return { kind: "error" as const, response: respond({ error: "Forbidden" }, response, { status: 403 }) };
  }

  return { kind: "ok" as const, supabase };
};

export async function DELETE(request: NextRequest, { params }: { params: { id: string } }) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  const supabase = ensured.supabase;
  const toolId = params.id;

  if (!toolId) {
    return respond({ error: "Missing tool id." }, base, { status: 400 });
  }

  const { error } = await supabase.from("tools").delete().eq("id", toolId);

  if (error) {
    return respond({ error: error.message }, base, { status: 500 });
  }

  return new NextResponse(null, {
    status: 204,
    headers: base.headers,
  });
}

export async function PUT(
  request: NextRequest,
  { params }: { params: { id: string } },
) {
  const body = await request.json().catch(() => null);
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  const supabase = ensured.supabase;
  const toolId = params.id;

  if (!toolId) {
    return respond({ error: "Missing tool id." }, base, { status: 400 });
  }

  const parsed = toolPayloadSchema.safeParse(body);
  if (!parsed.success) {
    return respond({ error: parsed.error.flatten() }, base, { status: 422 });
  }

  const { name, description, config } = parsed.data;
  const configPayload = sanitizeToolConfig(config, description ?? name);
  const { data, error } = await supabase
    .from("tools")
    .update({
      name,
      description: description ?? null,
      config: configPayload,
    })
    .eq("id", toolId)
    .select()
    .single();

  if (error) {
    return respond({ error: error.message }, base, { status: 500 });
  }

  return respond({ tool: data }, base);
}


