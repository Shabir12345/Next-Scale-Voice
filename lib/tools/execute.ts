type ToolExecutionStatus = "success" | "skipped" | "error";

export type ToolExecutionContext = {
  agentId: string;
  userId: string;
};

export type ToolCallInput = {
  name: string;
  arguments?: Record<string, unknown> | null;
};

export type ToolExecutionResult = {
  status: ToolExecutionStatus;
  summary: string;
  data?: Record<string, unknown>;
  error?: string;
};

const clampNumber = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const withDefault = <T>(candidates: Array<T | null | undefined>, fallback: T) => {
  for (const candidate of candidates) {
    if (
      candidate !== undefined &&
      candidate !== null &&
      (typeof candidate !== "string" || candidate.trim().length > 0)
    ) {
      return candidate as T;
    }
  }
  return fallback;
};

const getNextBusinessDay = (anchor: Date): Date => {
  const result = new Date(anchor);
  result.setDate(result.getDate() + 1);
  if (result.getDay() === 0) {
    result.setDate(result.getDate() + 1);
  } else if (result.getDay() === 6) {
    result.setDate(result.getDate() + 2);
  }
  return result;
};

const parseDate = (value: unknown): Date => {
  if (typeof value !== "string" || value.trim().length === 0) {
    return getNextBusinessDay(new Date());
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    return getNextBusinessDay(new Date());
  }
  return parsed;
};

const parseTime = (value: unknown): { hours: number; minutes: number } => {
  if (typeof value !== "string" || value.trim().length === 0) {
    return { hours: 10, minutes: 0 };
  }

  const match = value
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?:\s*(am|pm))?$/i);
  if (!match) {
    return { hours: 10, minutes: 0 };
  }
  let hours = Number.parseInt(match[1] ?? "10", 10);
  const minutes = Number.parseInt(match[2] ?? "0", 10);
  const meridiem = match[3]?.toLowerCase() ?? null;

  if (meridiem) {
    if (meridiem === "am") {
      hours = hours % 12;
    } else if (meridiem === "pm") {
      hours = hours % 12 + 12;
    }
  }

  hours = clampNumber(hours, 0, 23);
  return { hours, minutes: clampNumber(minutes, 0, 59) };
};

const simulateCalendarEvent = async (
  args: Record<string, unknown>,
  context: ToolExecutionContext,
): Promise<ToolExecutionResult> => {
  const summary = withDefault(
    [typeof args.summary === "string" ? args.summary.trim() : null],
    "Meeting with client",
  );
  const location =
    typeof args.location === "string" ? args.location.trim() : null;
  const attendees =
    Array.isArray(args.attendees) && args.attendees.length > 0
      ? args.attendees
          .filter(
            (value) => typeof value === "string" && value.trim().length > 0,
          )
          .map((value) => (value as string).trim())
      : [];

  const date = parseDate(args.date);
  const { hours, minutes } = parseTime(args.time);
  date.setHours(hours, minutes, 0, 0);

  const durationMinutes =
    typeof args.duration_minutes === "number" && Number.isFinite(args.duration_minutes)
      ? clampNumber(Math.round(args.duration_minutes), 15, 480)
      : 30;

  const endDate = new Date(date.getTime() + durationMinutes * 60_000);

  const startDisplay = date.toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const summaryParts = [
    `📅 Mock calendar: scheduled "${summary}"`,
    `on ${startDisplay}`,
    `for ${durationMinutes} minutes`,
  ];
  if (attendees.length > 0) {
    summaryParts.push(`with ${attendees.join(", ")}`);
  }
  if (location) {
    summaryParts.push(`at ${location}`);
  }

  const eventPayload = {
    summary,
    location,
    attendees,
    start: date.toISOString(),
    end: endDate.toISOString(),
    durationMinutes,
    agentId: context.agentId,
  };

  return {
    status: "success",
    summary: summaryParts.join(" "),
    data: {
      tool: "calendar.schedule_event",
      event: eventPayload,
      source: "simulation",
    },
  };
};

export const executeTool = async (
  toolCall: ToolCallInput,
  context: ToolExecutionContext,
): Promise<ToolExecutionResult> => {
  const normalizedName = toolCall.name.toLowerCase();
  const argumentsRecord = toolCall.arguments ?? {};

  if (normalizedName === "calendar.schedule_event" || normalizedName.includes("calendar")) {
    return simulateCalendarEvent(argumentsRecord, context);
  }

  return {
    status: "skipped",
    summary: `Tool "${toolCall.name}" is not recognized.`,
    data: {
      requestedTool: toolCall.name,
    },
  };
};



