import { extractLatencyFromMetadata } from "@/lib/voice";
import type { Database } from "@/types/database";

type InteractionRow = Database["public"]["Tables"]["interactions"]["Row"];

export type TranscriptMessage = {
  role: string;
  text: string;
  timestamp: string | null;
};

export type NormalizedInteraction = InteractionRow & {
  durationMs: number | null;
  tool_note: string | null;
  transcript: TranscriptMessage[];
};

const asRecord = (value: unknown): Record<string, unknown> | null => {
  if (value && typeof value === "object") {
    return value as Record<string, unknown>;
  }
  return null;
};

const toPlainText = (value: unknown): string => {
  if (typeof value === "string") {
    return value;
  }
  if (Array.isArray(value)) {
    return value
      .map((entry) => {
        if (typeof entry === "string") {
          return entry;
        }
        if (entry && typeof entry === "object" && "text" in entry && typeof entry.text === "string") {
          return entry.text;
        }
        if (
          entry &&
          typeof entry === "object" &&
          "content" in entry &&
          typeof (entry as { content?: unknown }).content === "string"
        ) {
          return (entry as { content?: string }).content ?? "";
        }
        return "";
      })
      .join(" ")
      .trim();
  }
  if (value && typeof value === "object") {
    if ("text" in value && typeof (value as { text?: unknown }).text === "string") {
      return ((value as { text?: string }).text ?? "").trim();
    }
    if ("content" in value && typeof (value as { content?: unknown }).content === "string") {
      return ((value as { content?: string }).content ?? "").trim();
    }
  }
  return "";
};

const normalizeTranscriptArray = (
  input: InteractionRow,
  candidate: unknown,
): TranscriptMessage[] | null => {
  if (!Array.isArray(candidate)) {
    return null;
  }

  const messages = candidate
    .map((entry, index) => {
      if (!entry || typeof entry !== "object") {
        if (typeof entry === "string" && entry.trim().length > 0) {
          return {
            role: index === 0 ? "user" : "assistant",
            text: entry.trim(),
            timestamp: input.created_at,
          };
        }
        return null;
      }

      const record = entry as Record<string, unknown>;
      const roleCandidate =
        "role" in record && typeof record.role === "string" ? record.role.trim() : "";
      const textSource =
        ("content" in record ? record.content : undefined) ??
        ("text" in record ? record.text : undefined);
      const textCandidate = toPlainText(textSource ?? null);
      if (!textCandidate) {
        return null;
      }

      const timestampCandidate =
        ("timestamp" in record && typeof record.timestamp === "string"
          ? record.timestamp
          : "created_at" in record && typeof record.created_at === "string"
            ? record.created_at
            : "at" in record && typeof record.at === "string"
              ? record.at
              : input.created_at);

      return {
        role: roleCandidate || (index === 0 ? "user" : "assistant"),
        text: textCandidate,
        timestamp: timestampCandidate,
      };
    })
    .filter((message): message is TranscriptMessage => Boolean(message && message.text.length));

  if (messages.length === 0) {
    return null;
  }

  return messages;
};

const findTranscriptCandidate = (metadata: Record<string, unknown> | null): unknown => {
  if (!metadata) {
    return null;
  }

  const toolMetadata = asRecord(metadata["tool_metadata"]);
  const executionCandidate =
    toolMetadata && "execution" in toolMetadata ? (toolMetadata.execution as unknown) : null;
  const executionMetadata = asRecord(executionCandidate);

  const candidates = [
    metadata["transcript"],
    metadata["conversation"],
    metadata["messages"],
    toolMetadata?.["transcript"],
    executionMetadata?.["transcript"],
  ];

  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate;
    }
  }

  return null;
};

export const normalizeInteractionRecord = (
  record: InteractionRow,
): NormalizedInteraction => {
  const metadata = asRecord(record.metadata);
  const durationMs = extractLatencyFromMetadata(metadata);
  const toolNoteCandidate =
    metadata && typeof metadata["tool_note"] === "string"
      ? (metadata["tool_note"] as string)
      : null;
  const tool_note =
    toolNoteCandidate && toolNoteCandidate.trim().length > 0
      ? toolNoteCandidate.trim()
      : null;

  const transcriptCandidate = findTranscriptCandidate(metadata);
  const transcript =
    normalizeTranscriptArray(record, transcriptCandidate) ?? [
      {
        role: "user",
        text: record.input_text,
        timestamp: record.created_at,
      },
      {
        role: "assistant",
        text: record.output_text,
        timestamp: record.created_at,
      },
    ];

  return {
    ...record,
    durationMs,
    tool_note,
    transcript,
  };
};

export const normalizeInteractions = (
  records: InteractionRow[] | null | undefined,
): NormalizedInteraction[] => {
  if (!records?.length) {
    return [];
  }
  return records.map((record) => normalizeInteractionRecord(record));
};


