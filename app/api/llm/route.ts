import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import type { ChatCompletionTool } from "openai/resources/chat/completions";
import { BASE_TOOL_DEFINITIONS } from "@/lib/constants/tools";
import { isSupportedLlmProvider, type SupportedLlmProvider } from "@/lib/constants/llm";
import { queryLLM } from "@/lib/llm";
import { buildOfflineAssistantResponse, mapVoiceStyleFromRecord } from "@/lib/voice";
import { executeTool } from "@/lib/tools/execute";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";

type JsonLike =
  | Record<string, unknown>
  | Array<JsonLike>
  | string
  | number
  | boolean
  | null;

const jsonResponse = <T>(
  payload: T,
  baseResponse: NextResponse,
  init?: ResponseInit,
) =>
  NextResponse.json(payload, {
    headers: baseResponse.headers,
    ...init,
  });

const normalizeTools = (
  agentTools: unknown,
  requestTools: unknown,
): ChatCompletionTool[] => {
  const candidates: unknown[] = [];

  if (Array.isArray(agentTools)) {
    candidates.push(...agentTools);
  }
  if (Array.isArray(requestTools)) {
    candidates.push(...requestTools);
  }

  const normalized: ChatCompletionTool[] = [];

  candidates.forEach((tool) => {
    if (!tool) {
      return;
    }

    if (typeof tool === "string") {
      const matched =
        BASE_TOOL_DEFINITIONS.find(
          (definition) =>
            definition.id === tool ||
            definition.name.toLowerCase() === tool.toLowerCase(),
        ) ?? null;
      if (matched) {
        normalized.push(matched.config as ChatCompletionTool);
      }
      return;
    }

    if (typeof tool === "object") {
      const candidate = tool as Record<string, unknown>;
      if (candidate.type === "function" && typeof candidate.function === "object") {
        normalized.push(candidate as ChatCompletionTool);
        return;
      }
      if (candidate.config && typeof candidate.config === "object") {
        const config = candidate.config as Record<string, unknown>;
        if (config.type === "function" && typeof config.function === "object") {
          normalized.push(config as ChatCompletionTool);
        }
      }
    }
  });

  if (normalized.length > 0) {
    return normalized;
  }

  return BASE_TOOL_DEFINITIONS.map((tool) => tool.config as ChatCompletionTool);
};

const parseAssistantPayload = (content: string) => {
  const trimmed = content.trim();
  if (!trimmed) {
    return null;
  }

  const attemptParse = (input: string) => {
    try {
      return JSON.parse(input) as JsonLike;
    } catch {
      return null;
    }
  };

  const direct = attemptParse(trimmed);
  if (direct) {
    return direct;
  }

  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (jsonMatch?.[0]) {
    return attemptParse(jsonMatch[0]);
  }

  return null;
};

export async function POST(request: NextRequest) {
  const requestBody = await request.json().catch(() => null);

  if (
    !requestBody ||
    typeof requestBody.message !== "string" ||
    typeof requestBody.agentId !== "string"
  ) {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const {
    message,
    agentId,
    systemPrompt: systemPromptOverride,
    tools: requestTools,
    llmProvider: requestProvider,
  } = requestBody as {
    message: string;
    agentId: string;
    systemPrompt?: string;
    tools?: unknown;
    llmProvider?: unknown;
  };

  let providerOverride: SupportedLlmProvider | null = null;
  if (typeof requestProvider === "string" && requestProvider.trim().length > 0) {
    if (!isSupportedLlmProvider(requestProvider)) {
      return NextResponse.json({ error: "Unsupported llmProvider." }, { status: 400 });
    }
    providerOverride = requestProvider;
  }

  const baseResponse = new NextResponse();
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
    .select("*")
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

  const voiceStyle = mapVoiceStyleFromRecord(
    (agent.voice_style as Record<string, unknown> | null) ?? null,
  );

  const styleSnippet = `Speak with a ${
    voiceStyle.tone ?? "neutral"
  } tone. Adjust your rate to ${voiceStyle.rate ?? 1} and pitch to ${voiceStyle.pitch ?? 1}. Maintain clarity and keep replies concise unless the user asks for details.`;

  const toolGuidance =
    "If a tool is relevant, call it with accurate arguments. After any tool call, summarize the action you took for the user in plain English.";

  const systemPrompt = `${systemPromptOverride ?? agent.system_prompt}\n\n${styleSnippet}\n\n${toolGuidance}`;

  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: message },
  ] as const;

  const tools = normalizeTools(agent.tools, requestTools);

  const agentRecord = agent as Record<string, unknown>;
  const rawAgentProvider =
    (typeof agentRecord["llm_provider"] === "string" ? (agentRecord["llm_provider"] as string) : null) ??
    (typeof agentRecord["llmProvider"] === "string" ? (agentRecord["llmProvider"] as string) : null);
  const agentProvider = rawAgentProvider && isSupportedLlmProvider(rawAgentProvider) ? rawAgentProvider : null;

  let llmResult: Awaited<ReturnType<typeof queryLLM>> | null = null;
  let llmError: string | null = null;
  const llmTimerStart = Date.now();
  let llmDurationMs: number | null = null;

  try {
    llmResult = await queryLLM({
      messages,
      tools,
      provider: providerOverride ?? agentProvider ?? undefined,
    });
  } catch (error) {
    llmError = error instanceof Error ? error.message : "Unknown LLM error";
  } finally {
    llmDurationMs = Date.now() - llmTimerStart;
  }

  let replyText = llmResult?.content?.trim() ?? "";
  let toolUsed: string | null = null;
  let toolNote: string | null = null;
  let toolMetadata: Record<string, unknown> | null = null;
  let usedFallback = false;

  const parsedPayload = replyText ? parseAssistantPayload(replyText) : null;

  let toolCallFromPayload: { name: string; arguments: Record<string, unknown> } | null =
    null;

  if (parsedPayload && typeof parsedPayload === "object" && !Array.isArray(parsedPayload)) {
    const payloadObject = parsedPayload as Record<string, unknown>;
    const replyCandidate = payloadObject.reply;
    if (typeof replyCandidate === "string" && replyCandidate.trim()) {
      replyText = replyCandidate.trim();
    }

    const toolCall = payloadObject.tool_call;
    if (toolCall && typeof toolCall === "object") {
      const toolName =
        typeof (toolCall as { name?: unknown }).name === "string"
          ? ((toolCall as { name?: string }).name ?? "").trim()
          : "";
      const args =
        (toolCall as { arguments?: unknown }).arguments && typeof (toolCall as { arguments?: unknown }).arguments === "object"
          ? ((toolCall as { arguments?: Record<string, unknown> }).arguments ?? {})
          : {};
      toolMetadata = {
        tool_call: toolCall,
        source: "message_payload",
      };
      if (toolName) {
        toolCallFromPayload = { name: toolName, arguments: args };
      }
    }
  }

  const primaryToolCall = llmResult?.toolCalls?.[0] ?? null;
  const toolCallFromProvider = primaryToolCall
    ? {
        name: primaryToolCall.name,
        arguments:
          (primaryToolCall.arguments &&
            typeof primaryToolCall.arguments === "object"
            ? (primaryToolCall.arguments as Record<string, unknown>)
            : {}) ?? {},
      }
    : null;

  const toolCallToExecute = toolCallFromProvider ?? toolCallFromPayload;

  if (toolCallToExecute) {
    const execution = await executeTool(toolCallToExecute, {
      agentId: agent.id,
      userId: user.id,
    });

    toolMetadata = {
      ...(toolMetadata ?? {}),
      tool_call: toolCallToExecute,
      execution,
      source: primaryToolCall ? "provider" : "message_payload",
    };

    if (execution.status === "success") {
      console.log("[tool-execution] Completed tool run", {
        tool: toolCallToExecute.name,
        summary: execution.summary,
        agentId: agent.id,
        userId: user.id,
        metadata: execution.data ?? null,
      });
      const toolIdentifier =
        typeof execution.data?.tool === "string"
          ? (execution.data.tool as string)
          : toolCallToExecute.name;
      toolUsed = toolIdentifier.includes("calendar")
        ? "calendar"
        : toolIdentifier;
      toolNote = execution.summary;
      if (!replyText) {
        replyText =
          "The requested tool has been executed successfully. Let me know if you need any adjustments.";
      }
      if (!replyText.includes(execution.summary)) {
        replyText = `${replyText}\n\n${execution.summary}`.trim();
      }
    } else if (execution.status === "error") {
      toolNote = execution.summary;
      toolUsed = toolUsed ?? toolCallToExecute.name;
      llmError =
        llmError ??
        execution.error ??
        `Tool "${toolCallToExecute.name}" failed to execute.`;
    } else if (execution.status === "skipped") {
      toolNote = execution.summary;
    }
  }

  if (!replyText) {
    const fallback = buildOfflineAssistantResponse(message);
    replyText = fallback.reply;
    toolUsed = fallback.toolUsed;
    toolNote = fallback.toolNote;
    toolMetadata = {
      ...(toolMetadata ?? {}),
      fallback: true,
    };
    usedFallback = true;
  }

  await supabase.from("interactions").insert({
    agent_id: agent.id,
    input_text: message,
    output_text: replyText,
    tool_used: toolUsed,
    metadata: {
      tool_note: toolNote,
      tool_metadata: toolMetadata,
      llm: {
        provider: llmResult?.provider ?? "mock",
        usedFallback: usedFallback || !llmResult,
        error: llmError,
        durationMs: llmDurationMs,
        latencyMs: llmDurationMs,
      },
      raw_model_json: llmResult?.raw ?? null,
    },
  });

  if (toolNote && !replyText.includes(toolNote)) {
    replyText = `${replyText}\n\n${toolNote}`.trim();
  }

  const responseBody = {
    output: replyText,
    toolUsed,
    toolNote,
    metadata: {
      tool: toolMetadata,
      llm: {
        provider: llmResult?.provider ?? "mock",
        error: llmError,
        usedFallback: usedFallback || !llmResult,
        durationMs: llmDurationMs,
        latencyMs: llmDurationMs,
      },
    },
  };

  return jsonResponse(responseBody, baseResponse, { status: 200 });
}


