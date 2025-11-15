import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { executeTool } from "@/lib/tools/execute";

const jsonResponse = <T>(
  payload: T,
  base: NextResponse,
  init?: ResponseInit,
) =>
  NextResponse.json(payload, {
    headers: base.headers,
    ...init,
  });

const payloadSchema = z.object({
  agentId: z.string().uuid(),
  tool_call: z.object({
    name: z.string().min(1),
    arguments: z.record(z.unknown()).optional(),
  }),
});

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const baseResponse = new NextResponse();
  const parsed = payloadSchema.safeParse(body);

  if (!parsed.success) {
    return jsonResponse(
      { error: parsed.error.flatten() },
      baseResponse,
      { status: 422 },
    );
  }

  const {
    agentId,
    tool_call: { name, arguments: toolArguments = {} },
  } = parsed.data;

  const supabase = createSupabaseRouteHandlerClient(request, baseResponse);

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return jsonResponse({ error: "Unauthorized" }, baseResponse, {
      status: 401,
    });
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const { data: agent, error: agentError } = await supabase
    .from("agents")
    .select("id, client_id, created_by")
    .eq("id", agentId)
    .maybeSingle();

  if (agentError || !agent) {
    return jsonResponse({ error: "Agent not found." }, baseResponse, {
      status: 404,
    });
  }

  if (profile?.role === "client" && agent.client_id !== user.id) {
    return jsonResponse({ error: "Forbidden" }, baseResponse, {
      status: 403,
    });
  }

  const result = await executeTool(
    { name, arguments: toolArguments },
    {
      agentId,
      userId: user.id,
    },
  );

  return jsonResponse(
    {
      result,
    },
    baseResponse,
    { status: 200 },
  );
}



