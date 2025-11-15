import { describe, expect, it } from "vitest";
import { parseAssistantPayload } from "@/lib/ollama-parser";

describe("parseAssistantPayload", () => {
  it("parses structured JSON replies", () => {
    const json = JSON.stringify({
      reply: "Hello there!",
      tool_call: {
        name: "calendar.schedule_event",
        arguments: { summary: "Demo call" },
      },
    });

    const { payload, parsed } = parseAssistantPayload(json);
    expect(parsed).toBe(true);
    expect(payload.reply).toBe("Hello there!");
    expect(payload.tool_call).toEqual({
      name: "calendar.schedule_event",
      arguments: { summary: "Demo call" },
    });
  });

  it("extracts embedded JSON content from free-form text", () => {
    const response =
      'Sure thing! {"reply":"All set.","tool_call":{"name":"calendar.schedule_event","arguments":{"date":"2024-01-10"}}} Let me know if you need anything else.';

    const { payload, parsed } = parseAssistantPayload(response);
    expect(parsed).toBe(true);
    expect(payload.reply).toBe("All set.");
    expect(payload.tool_call?.name).toBe("calendar.schedule_event");
    expect(payload.tool_call?.arguments).toEqual({ date: "2024-01-10" });
  });

  it("falls back to plain text when parsing fails", () => {
    const { payload, parsed } = parseAssistantPayload("Just a sentence.");
    expect(parsed).toBe(false);
    expect(payload.reply).toBe("Just a sentence.");
    expect(payload.tool_call).toBeNull();
  });
});


