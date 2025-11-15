import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { env } from "@/lib/env";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import {
  buildOfflineAssistantResponse,
  mapVoiceStyleFromRecord,
} from "@/lib/voice";
import { normalizeOpenAiTools } from "@/lib/llm";
import { executeTool } from "@/lib/tools/execute";
import {
  parseAssistantPayload,
  type AssistantPayload,
} from "@/lib/ollama-parser";

const jsonResponse = <T>(
  payload: T,
  baseResponse: NextResponse,
  init?: ResponseInit,
) =>
  NextResponse.json(payload, {
    headers: baseResponse.headers,
    ...init,
  });

export async function POST(request: NextRequest) {
  const requestBody = await request.json().catch(() => null);

  if (!requestBody || typeof requestBody.message !== "string") {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 },
    );
  }

  const { message, agentId } = requestBody;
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
  const voiceTone = voiceStyle.tone ?? "neutral";
  const voiceStyleSnippet = `Match a ${voiceTone} tone with speaking rate ${voiceStyle.rate ?? 1}x, pitch ${voiceStyle.pitch ?? 1}, volume ${voiceStyle.volume ?? 0.7}, and ${
    voiceStyle.gender ?? "neutral"
  } presentation. Keep responses concise, conversational, and easy to narrate aloud.`;

  const agentTools = normalizeOpenAiTools(agent.tools ?? []);
  const toolIdentifiers = agentTools.map((tool) => tool.function.name);
  const formattedToolList = agentTools.map((tool) => {
    const description = tool.function.description?.trim() ?? "";
    return `- ${tool.function.name}${description ? `: ${description}` : ""}`;
  });

  const calendarTool =
    agentTools.find((tool) =>
      tool.function.name.toLowerCase().includes("calendar"),
    ) ?? null;
  const calendarFunctionName =
    calendarTool?.function.name ?? "calendar_schedule_event";

  const resolveFriendlyToolName = (toolName: string) =>
    toolName.toLowerCase().includes("calendar") ? "calendar" : toolName;

  const toolInventorySnippet =
    formattedToolList.length > 0
      ? `Configured helper tools you may call:\n${formattedToolList.join("\n")}`
      : "No additional helper tools are configured beyond the mock calendar helper described below.";

  const calendarInstructionSnippet = `You can optionally request the helper tool "${calendarFunctionName}" when the user asks you to plan or book meetings. When you want to use this tool, respond with JSON like:
{"reply": "<what you say to the user>", "tool_call": {"name": "${calendarFunctionName}", "arguments": {"summary": "...", "start_time": "2024-01-15T17:00:00Z", "end_time": "2024-01-15T17:30:00Z"}}}`;

  const responseFormatSnippet =
    'Always respond with a single JSON object: {"reply": "<assistant response>", "tool_call": null | {"name": "<tool identifier>", "arguments": {...}}}. Never return plain text or multiple JSON documents.';

  const systemPromptContent = [
    typeof agent.system_prompt === "string" && agent.system_prompt.trim().length
      ? agent.system_prompt.trim()
      : "You are a helpful voice assistant.",
    voiceStyleSnippet,
    toolInventorySnippet,
    calendarInstructionSnippet,
    responseFormatSnippet,
  ]
    .filter(Boolean)
    .join("\n\n");

  const {
    data: recentInteractions,
    error: historyError,
  } = await supabase
    .from("interactions")
    .select("input_text, output_text")
    .eq("agent_id", agent.id)
    .order("created_at", { ascending: false })
    .limit(6);

  if (historyError) {
    console.warn(
      "[api/ollama] failed to load recent interactions",
      historyError.message,
    );
  }

  const historyMessages =
    recentInteractions
      ?.reverse()
      .flatMap((interaction) => {
        const sequence: Array<{ role: "user" | "assistant"; content: string }> =
          [];
        const userTurn =
          typeof interaction.input_text === "string"
            ? interaction.input_text.trim()
            : "";
        const assistantTurn =
          typeof interaction.output_text === "string"
            ? interaction.output_text.trim()
            : "";
        if (userTurn) {
          sequence.push({ role: "user", content: userTurn });
        }
        if (assistantTurn) {
          sequence.push({ role: "assistant", content: assistantTurn });
        }
        return sequence;
      })
      .filter((entry) => entry.content.length > 0) ?? [];

  const promptMessages = [
    {
      role: "system" as const,
      content: systemPromptContent,
    },
    ...historyMessages.slice(-10),
    {
      role: "user" as const,
      content: message,
    },
  ];

  let llmResponse = "";
  let rawModelJSON: unknown = null;
  let usedFallbackResponse = false;
  let ollamaErrorMessage: string | null = null;
  let warningMessage: string | null = null;

  try {
    const response = await fetch(`${env.OLLAMA_BASE_URL}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: env.OLLAMA_MODEL,
        stream: false,
        messages: promptMessages,
      }),
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      const bodyText = await response.text();
      throw new Error(
        `Ollama request failed: ${response.status} ${response.statusText}${
          bodyText ? ` - ${bodyText}` : ""
        }`,
      );
    }

    const data = (await response.json()) as {
      message?: { content?: string };
      raw_model_output?: unknown;
    };

    llmResponse = data.message?.content?.trim() ?? "";
    rawModelJSON = data;
  } catch (error) {
    usedFallbackResponse = true;
    ollamaErrorMessage =
      error instanceof Error ? error.message : "Unknown Ollama error";
    console.warn("Falling back to mock LLM response", error);
    warningMessage =
      "Local model request failed. Provided offline guidance instead.";
    const offline = buildOfflineAssistantResponse(message);
    llmResponse = JSON.stringify({
      reply: offline.reply,
      tool_call: offline.toolNote
        ? {
            name: offline.toolUsed,
            arguments: { note: offline.toolNote },
          }
        : null,
    });
  }

  type AssistantPayload = {
    reply: string | null;
    tool_call:
      | null
      | {
          name: string;
          arguments: Record<string, unknown>;
        };
  };

  const { payload: assistantPayload, parsed: assistantPayloadWasJson } =
    parseAssistantPayload(llmResponse);

  if (!assistantPayloadWasJson && llmResponse.trim().length > 0) {
    warningMessage ??=
      "Model response was not valid JSON. Used recovered text reply.";
  }

  let responseBody = assistantPayload.reply ?? "";
  if (!responseBody) {
    responseBody =
      "I could not generate a detailed response, but I'm here if you would like to try again.";
    warningMessage ??= "Assistant response was empty. Returned fallback text.";
  }

  let toolUsed: string | null = null;
  let toolNote: string | null = null;
  let toolMetadata: Record<string, unknown> | null = null;

  const toolCall = assistantPayload.tool_call;

  if (toolCall) {
    const execution = await executeTool(
      {
        name: toolCall.name,
        arguments: toolCall.arguments ?? {},
      },
      {
        agentId: agent.id,
        userId: user.id,
      },
    );

    toolMetadata = {
      tool_call: toolCall,
      source: assistantPayloadWasJson ? "model" : "coerced",
      execution,
    };

    if (execution.status === "success") {
      const toolIdentifier =
        typeof execution.data?.tool === "string"
          ? (execution.data.tool as string)
          : toolCall.name;
      toolUsed = toolIdentifier
        ? resolveFriendlyToolName(toolIdentifier)
        : null;
      toolNote = execution.summary;
      responseBody = `${responseBody}\n\n${toolNote}`.trim();
    } else if (execution.status === "error") {
      warningMessage ??=
        execution.error ??
        `Tool "${toolCall.name}" could not be executed.`;
    } else if (execution.status === "skipped") {
      warningMessage ??=
        `Tool "${toolCall.name}" is not recognized.`;
    }
  }

  if (!toolUsed) {
    // Guard rail: basic keyword detection if LLM ignored schema
    if (/\b(schedule|meeting|book|calendar)\b/i.test(message)) {
      const guardExecution = await executeTool(
        {
          name: calendarFunctionName,
          arguments: {},
        },
        { agentId: agent.id, userId: user.id },
      );
      toolUsed =
        typeof guardExecution.data?.tool === "string"
          ? resolveFriendlyToolName(guardExecution.data.tool as string)
          : resolveFriendlyToolName(calendarFunctionName);
      toolNote = guardExecution.summary;
      responseBody = `${responseBody}\n\n${toolNote}`.trim();
      toolMetadata = {
        ...(toolMetadata ?? {}),
        tool_call: toolMetadata?.tool_call ?? null,
        guardTriggered: true,
        execution: guardExecution,
        source: toolMetadata?.source ?? "keyword_guard",
      };
      warningMessage ??=
        warningMessage ??
        "Model reply matched scheduling keywords. Applied calendar helper.";
    }
  }

  const combinedResponse = responseBody;

  const ollamaMetadata = {
    usedFallback: usedFallbackResponse,
    error: ollamaErrorMessage,
    model: env.OLLAMA_MODEL,
    baseUrl: env.OLLAMA_BASE_URL,
    parsedJson: assistantPayloadWasJson,
    historyMessages: historyMessages.length,
    historyInteractions: recentInteractions?.length ?? 0,
    promptMessages: promptMessages.length,
    toolsAvailable: toolIdentifiers,
    warning: warningMessage,
  };

  await supabase.from("interactions").insert({
    agent_id: agent.id,
    input_text: message,
    output_text: combinedResponse,
    tool_used: toolUsed,
    metadata: {
      tool_note: toolNote,
      raw_model_json: rawModelJSON,
      tool_metadata: toolMetadata,
      ollama: ollamaMetadata,
      prompt_metadata: {
        history_messages: historyMessages.length,
        history_interactions: recentInteractions?.length ?? 0,
        prompt_messages: promptMessages.length,
      },
      warning: warningMessage,
    },
  });

  return jsonResponse(
    {
      output: combinedResponse,
      toolUsed,
      toolNote,
      warning: warningMessage,
      metadata: {
        tool: toolMetadata,
        ollama: ollamaMetadata,
        prompt: {
          historyMessages: historyMessages.length,
          historyInteractions: recentInteractions?.length ?? 0,
          promptMessages: promptMessages.length,
        },
      },
    },
    baseResponse,
    { status: 200 },
  );
}


