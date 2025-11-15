export type AssistantPayload = {
  reply: string | null;
  tool_call:
    | null
    | {
        name: string;
        arguments: Record<string, unknown>;
      };
};

const coerceAssistantPayload = (value: unknown): AssistantPayload | null => {
  if (!value || typeof value !== "object") {
    return null;
  }

  const record = value as Record<string, unknown>;
  const reply =
    typeof record.reply === "string" && record.reply.trim().length > 0
      ? record.reply.trim()
      : null;

  const toolCallRaw = record.tool_call;
  if (
    toolCallRaw &&
    typeof toolCallRaw === "object" &&
    !Array.isArray(toolCallRaw)
  ) {
    const toolRecord = toolCallRaw as Record<string, unknown>;
    const name =
      typeof toolRecord.name === "string" && toolRecord.name.trim().length > 0
        ? toolRecord.name.trim()
        : "";
    if (name) {
      const argumentsRecord =
        toolRecord.arguments && typeof toolRecord.arguments === "object"
          ? (toolRecord.arguments as Record<string, unknown>)
          : {};
      return {
        reply,
        tool_call: {
          name,
          arguments: argumentsRecord,
        },
      };
    }
  }

  return {
    reply,
    tool_call: null,
  };
};

export const parseAssistantPayload = (
  content: string,
): { payload: AssistantPayload; parsed: boolean } => {
  const trimmed = content.trim();
  if (!trimmed) {
    return {
      payload: { reply: null, tool_call: null },
      parsed: false,
    };
  }

  const attemptParse = (input: string) => {
    try {
      return JSON.parse(input) as unknown;
    } catch {
      return null;
    }
  };

  const direct = coerceAssistantPayload(attemptParse(trimmed));
  if (direct) {
    return { payload: direct, parsed: true };
  }

  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (jsonMatch?.[0]) {
    const extracted = coerceAssistantPayload(attemptParse(jsonMatch[0]));
    if (extracted) {
      return { payload: extracted, parsed: true };
    }
  }

  return {
    payload: { reply: trimmed, tool_call: null },
    parsed: false,
  };
};


