import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { z } from "zod";
import { openAiToolSchema } from "@/lib/schemas/tool";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";

export const sanitizeToolConfig = (
  config: z.infer<typeof openAiToolSchema>,
  fallbackDescription?: string | null,
) => {
  const clonedConfig = structuredClone(config);
  if (!clonedConfig.function.description && fallbackDescription) {
    clonedConfig.function.description = fallbackDescription;
  }
  return clonedConfig;
};

export const toolPayloadSchema = z.object({
  name: z
    .string()
    .min(2, "Name must be at least 2 characters long.")
    .max(120, "Name must be 120 characters or fewer."),
  description: z.string().max(200, "Description must be 200 characters or fewer.").optional().nullable(),
  config: openAiToolSchema,
});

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

export async function GET(request: NextRequest) {
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  const supabase = ensured.supabase;
  const { data, error } = await supabase
    .from("tools")
    .select("*")
    .order("created_at", { ascending: false });

  if (error) {
    return respond({ error: error.message }, base, { status: 500 });
  }

  return respond({ tools: data }, base);
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const base = new NextResponse();
  const ensured = await ensureDeveloper(request, base);
  if (ensured.kind === "error") {
    return ensured.response;
  }

  const supabase = ensured.supabase;
  const parsed = toolPayloadSchema.safeParse(body);

  if (!parsed.success) {
    return respond({ error: parsed.error.flatten() }, base, { status: 422 });
  }

  const { name, description, config } = parsed.data;
  const configPayload = sanitizeToolConfig(config, description ?? name);

  const { data, error } = await supabase
    .from("tools")
    .insert([
      {
        name,
        description: description ?? null,
        config: configPayload,
      },
    ])
    .select()
    .single();

  if (error) {
    return respond({ error: error.message }, base, { status: 500 });
  }

  return respond({ tool: data }, base, { status: 201 });
}


