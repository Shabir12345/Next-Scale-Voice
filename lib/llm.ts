import "server-only";

import { GoogleGenerativeAI } from "@google/generative-ai";
import type {
  Content as GeminiContent,
  FunctionCall as GeminiFunctionCall,
  FunctionDeclarationsTool,
  FunctionDeclaration,
  Part as GeminiPart,
} from "@google/generative-ai";
import OpenAI from "openai";
import type {
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from "openai/resources/chat/completions";
import { isSupportedLlmProvider, type SupportedLlmProvider } from "@/lib/constants/llm";
import { serverEnv } from "@/lib/env.server";

export type LlmToolCall = {
  name: string;
  arguments: Record<string, unknown>;
};

export type QueryLlmResult = {
  content: string;
  toolCalls: LlmToolCall[];
  raw: unknown;
  provider: SupportedLlmProvider | "mock";
};

export type QueryLlmOptions = {
  messages: ChatCompletionMessageParam[];
  tools?: ChatCompletionTool[];
  temperature?: number;
  signal?: AbortSignal;
  provider?: SupportedLlmProvider;
};

const openAiClient = serverEnv.OPENAI_API_KEY
  ? new OpenAI({
      apiKey: serverEnv.OPENAI_API_KEY,
    })
  : null;

const geminiClient = serverEnv.GEMINI_API_KEY
  ? new GoogleGenerativeAI(serverEnv.GEMINI_API_KEY)
  : null;

const DEFAULT_PROVIDER: SupportedLlmProvider = isSupportedLlmProvider(serverEnv.LLM_PROVIDER)
  ? serverEnv.LLM_PROVIDER
  : "openai";

const resolveProvider = (candidate?: SupportedLlmProvider): SupportedLlmProvider =>
  candidate && isSupportedLlmProvider(candidate) ? candidate : DEFAULT_PROVIDER;

const normalizeContent = (
  content: unknown,
): { text: string; hasRichParts: boolean } => {
  if (!content) {
    return { text: "", hasRichParts: false };
  }
  if (typeof content === "string") {
    return { text: content, hasRichParts: false };
  }
  if (Array.isArray(content)) {
    const parts = content
      .map((part) => {
        if (!part) return "";
        if (typeof part === "string") {
          return part;
        }
        if (typeof part === "object" && "text" in part && typeof part.text === "string") {
          return part.text;
        }
        return "";
      })
      .filter(Boolean);
    return {
      text: parts.join("\n").trim(),
      hasRichParts: parts.length > 1,
    };
  }
  return { text: String(content), hasRichParts: false };
};

const mapToolsToGemini = (
  tools?: ChatCompletionTool[],
): FunctionDeclarationsTool[] | undefined => {
  if (!tools?.length) {
    return undefined;
  }

  const functionDeclarations: FunctionDeclaration[] =
    tools
      .filter(
        (tool): tool is ChatCompletionTool & {
          function: NonNullable<ChatCompletionTool["function"]>;
        } => tool.type === "function" && Boolean(tool.function?.name),
      )
      .map((tool) => ({
        name: tool.function!.name,
        description: tool.function?.description ?? undefined,
        parameters: tool.function?.parameters as FunctionDeclaration["parameters"],
      })) ?? [];

  if (functionDeclarations.length === 0) {
    return undefined;
  }

  return [
    {
      functionDeclarations,
    },
  ];
};

const toGeminiRole = (role: string): GeminiContent["role"] => {
  if (role === "assistant") {
    return "model";
  }
  if (role === "user" || role === "model") {
    return role;
  }
  return "user";
};

const mapMessagesToGemini = (messages: ChatCompletionMessageParam[]): {
  contents: GeminiContent[];
  systemInstruction?: string;
} => {
  const contents: GeminiContent[] = [];
  const systemParts: string[] = [];

  messages.forEach((message) => {
    const { text } = normalizeContent(message.content);
    if (!text) {
      return;
    }

    if (message.role === "system") {
      systemParts.push(text);
      return;
    }

    contents.push({
      role: toGeminiRole(message.role),
      parts: [{ text }],
    });
  });

  if (contents.length === 0) {
    throw new Error("Gemini request requires at least one non-system message.");
  }

  return {
    contents,
    systemInstruction: systemParts.length > 0 ? systemParts.join("\n\n") : undefined,
  };
};

const parseGeminiParts = (parts: GeminiPart[] | undefined): { text: string; toolCalls: LlmToolCall[] } => {
  if (!parts?.length) {
    return { text: "", toolCalls: [] };
  }

  const textSegments: string[] = [];
  const toolCalls: LlmToolCall[] = [];

  parts.forEach((part) => {
    if ("text" in part && typeof part.text === "string") {
      textSegments.push(part.text);
      return;
    }
    if ("functionCall" in part && part.functionCall) {
      const call = part.functionCall as GeminiFunctionCall;
      const args =
        call?.args && typeof call.args === "object" ? (call.args as Record<string, unknown>) : {};
      toolCalls.push({
        name: call?.name ?? "unknown",
        arguments: args,
      });
    }
  });

  return {
    text: textSegments.join("\n").trim(),
    toolCalls,
  };
};

const queryOpenAi = async ({
  messages,
  tools,
  temperature,
  signal,
}: Omit<QueryLlmOptions, "provider">): Promise<QueryLlmResult> => {
  if (!openAiClient) {
    throw new Error("OpenAI API key is not configured. Set OPENAI_API_KEY in your environment.");
  }

  const completion = await openAiClient.chat.completions.create(
    {
      model: serverEnv.OPENAI_MODEL,
      messages,
      temperature,
      tools: tools && tools.length > 0 ? tools : undefined,
      tool_choice: tools && tools.length > 0 ? "auto" : "none",
    },
    { signal },
  );

  const choice = completion.choices?.[0];
  const message = choice?.message;
  const { text } = normalizeContent(message?.content);

  const toolCalls =
    (message?.tool_calls ?? []).map((toolCall) => {
      const args = (() => {
        if (!toolCall?.function?.arguments) return {};
        try {
          const parsed = JSON.parse(toolCall.function.arguments);
          return typeof parsed === "object" && parsed !== null ? parsed : {};
        } catch {
          return {};
        }
      })();
      return {
        name: toolCall.function?.name ?? "unknown",
        arguments: args,
      };
    }) ?? [];

  return {
    content: text.trim(),
    toolCalls,
    raw: completion,
    provider: "openai",
  };
};

const queryGemini = async ({
  messages,
  tools,
  temperature,
  signal,
}: Omit<QueryLlmOptions, "provider">): Promise<QueryLlmResult> => {
  if (!geminiClient) {
    throw new Error(
      "Google Gemini API key is not configured. Set GEMINI_API_KEY in your environment.",
    );
  }

  const { contents, systemInstruction } = mapMessagesToGemini(messages);
  const geminiTools = mapToolsToGemini(tools);

  const model = geminiClient.getGenerativeModel({
    model: serverEnv.GEMINI_MODEL,
    ...(systemInstruction ? { systemInstruction } : {}),
  });

  const response = await model.generateContent(
    {
      contents,
      tools: geminiTools,
      generationConfig: {
        temperature,
      },
    },
    signal ? { signal } : undefined,
  );

  const candidate = response.response?.candidates?.[0];
  const { text, toolCalls } = parseGeminiParts(candidate?.content?.parts);

  return {
    content: text,
    toolCalls,
    raw: response,
    provider: "gemini",
  };
};

export const queryLLM = async ({
  messages,
  tools,
  temperature = 0.7,
  signal,
  provider: providerOverride,
}: QueryLlmOptions): Promise<QueryLlmResult> => {
  if (serverEnv.USE_LOCAL_LLM) {
    // In the near future we will pivot to Ollama for local inference:
    // if (process.env.USE_LOCAL_LLM === "true") {
    //   const { chat } = await import("ollama");
    //   return await chat({ model: "llama3", messages });
    // }
    console.warn(
      "[lib/llm] USE_LOCAL_LLM is enabled but local inference is not implemented yet.",
    );
  }

  const provider = resolveProvider(providerOverride);

  if (provider === "gemini") {
    return queryGemini({ messages, tools, temperature, signal });
  }

  return queryOpenAi({ messages, tools, temperature, signal });
};
