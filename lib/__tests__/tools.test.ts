import { describe, expect, it } from "vitest";
import { executeTool } from "@/lib/tools/execute";

const context = {
  agentId: "agent-123",
  userId: "user-456",
};

describe("tool execution helper", () => {
  it("simulates calendar scheduling with normalized output", async () => {
    const result = await executeTool(
      {
        name: "calendar.schedule_event",
        arguments: {
          summary: "Team sync",
          date: "2024-11-15",
          time: "09:30",
          duration_minutes: 45,
          attendees: ["alice@example.com", "bob@example.com"],
        },
      },
      context,
    );

    expect(result.status).toBe("success");
    expect(result.summary).toContain("Team sync");
    expect(result.data?.tool).toBe("calendar.schedule_event");
    expect(result.data?.event).toMatchObject({
      summary: "Team sync",
      durationMinutes: 45,
      attendees: ["alice@example.com", "bob@example.com"],
      agentId: context.agentId,
    });
  });

  it("returns skipped for unknown tools", async () => {
    const result = await executeTool(
      { name: "unknown.tool", arguments: {} },
      context,
    );

    expect(result.status).toBe("skipped");
    expect(result.summary).toContain("not recognized");
  });
});



