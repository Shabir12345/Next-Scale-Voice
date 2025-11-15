import type { OpenAiTool } from "@/lib/schemas/tool";

type BaseToolDefinition = {
  id: string;
  name: string;
  description: string;
  config: OpenAiTool;
};

export const BASE_TOOL_DEFINITIONS: BaseToolDefinition[] = [
  {
    id: "calendar",
    name: "Calendar",
    description: "Mock calendar integration for scheduling meetings.",
    config: {
      type: "function",
      function: {
        name: "calendar_schedule_event",
        description:
          "Create a calendar event in the mock calendar provider. Use this when the user asks you to book or adjust a meeting.",
        parameters: {
          type: "object",
          properties: {
            summary: {
              type: "string",
              description: "Human readable event title or meeting subject.",
            },
            start_time: {
              type: "string",
              description: "ISO 8601 timestamp for when the event begins.",
            },
            end_time: {
              type: "string",
              description: "ISO 8601 timestamp for when the event ends.",
            },
            attendees: {
              type: "array",
              description: "List of attendee email addresses.",
              items: {
                type: "string",
              },
            },
            notes: {
              type: "string",
              description: "Additional context to include with the invite.",
            },
          },
          required: ["summary", "start_time", "end_time"],
        },
      },
    },
  },
];

export type ToolId = BaseToolDefinition["id"];

