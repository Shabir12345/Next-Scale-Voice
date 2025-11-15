import { describe, expect, it } from "vitest";
import { createAgentSchema, agentBaseInputSchema } from "@/lib/schemas/agent";

const validVoiceStyle = {
  tone: "neutral" as const,
  pitch: 1,
  rate: 1,
  volume: 1,
};

const validTool = {
  name: "calendar",
  description: "Mock calendar integration",
  config: {
    provider: "google",
    mode: "mock",
  },
};

describe("Agent schemas", () => {
  it("accepts a complete agent payload", () => {
    const payload = {
      name: "Support assistant",
      systemPrompt: "You are a helpful voice assistant that schedules meetings.",
      voiceStyle: validVoiceStyle,
      clientId: null,
      createdBy: "550e8400-e29b-41d4-a716-446655440000",
    };

    const result = createAgentSchema.safeParse(payload);
    if (!result.success) {
      console.error(result.error);
    }
    expect(result.success).toBe(true);
  });

  it("rejects invalid voice style settings", () => {
    const payload = {
      name: "Support assistant",
      systemPrompt: "Prompt",
      voiceStyle: {
        ...validVoiceStyle,
        pitch: 2, // out of range
      },
      tools: [validTool],
      clientId: null,
      createdBy: "550e8400-e29b-41d4-a716-446655440000",
    };

    expect(() => createAgentSchema.parse(payload)).toThrow();
  });

  it("requires a descriptive system prompt", () => {
    const payload = {
      name: "S",
      systemPrompt: "Short",
      voiceStyle: validVoiceStyle,
      tools: [],
      clientId: null,
    };

    expect(() => agentBaseInputSchema.parse(payload)).toThrow();
  });
});


