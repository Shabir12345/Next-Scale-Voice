import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createSupabaseRouteHandlerClient } from "@/lib/supabase/middleware";
import { serverEnv } from "@/lib/env.server";

const jsonResponse = <T>(
  payload: T,
  base: NextResponse,
  init?: ResponseInit,
) =>
  NextResponse.json(payload, {
    headers: base.headers,
    ...init,
  });

const extractTextFromResponse = async (
  response: Response,
): Promise<{ text: string | null; raw: unknown }> => {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    const data = (await response.json().catch(() => null)) as
      | {
          text?: string;
          result?: string;
          data?: Array<{ text?: string }>;
        }
      | null;
    const textCandidate =
      data?.text ??
      data?.result ??
      data?.data?.find((item) => typeof item?.text === "string")?.text ??
      null;
    return { text: typeof textCandidate === "string" ? textCandidate : null, raw: data };
  }

  const plainText = await response.text();
  return {
    text: plainText.trim().length > 0 ? plainText.trim() : null,
    raw: plainText,
  };
};

const resolveTimeout = () =>
  serverEnv.TRANSCRIPTION_API_TIMEOUT_MS ?? 20_000;

export async function POST(request: NextRequest) {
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

  if (!serverEnv.TRANSCRIPTION_API_URL) {
    return jsonResponse(
      {
        error: "Transcription service not configured.",
        fallback: true,
      },
      baseResponse,
      { status: 503 },
    );
  }

  const formData = await request.formData().catch(() => null);
  const audioField = formData?.get("audio");
  if (!(audioField instanceof Blob)) {
    return jsonResponse(
      { error: "Missing audio payload. Provide audio as FormData \"audio\"." },
      baseResponse,
      { status: 400 },
    );
  }

  const durationSeconds =
    typeof formData?.get("durationSeconds") === "string"
      ? Number.parseFloat(formData!.get("durationSeconds") as string)
      : undefined;

  const upstreamForm = new FormData();
  upstreamForm.append("file", audioField, "speech.webm");
  upstreamForm.append("model", serverEnv.TRANSCRIPTION_MODEL ?? "whisper-1");
  upstreamForm.append("response_format", "json");
  if (Number.isFinite(durationSeconds)) {
    upstreamForm.append("duration_seconds", durationSeconds!.toString());
  }

  try {
    const response = await fetch(serverEnv.TRANSCRIPTION_API_URL, {
      method: "POST",
      headers: {
        ...(serverEnv.TRANSCRIPTION_API_KEY
          ? { Authorization: `Bearer ${serverEnv.TRANSCRIPTION_API_KEY}` }
          : {}),
      },
      body: upstreamForm,
      signal: AbortSignal.timeout(resolveTimeout()),
    });

    if (!response.ok) {
      const bodyText = await response.text().catch(() => "");
      const errorMessage = `Transcription request failed: ${response.status} ${response.statusText}${
        bodyText ? ` - ${bodyText}` : ""
      }`;
      console.warn("[api/transcriptions] upstream error", errorMessage);
      return jsonResponse(
        { error: "Transcription failed. Please try again later.", fallback: true },
        baseResponse,
        { status: 502 },
      );
    }

    const { text, raw } = await extractTextFromResponse(response);
    if (!text) {
      console.warn(
        "[api/transcriptions] upstream returned empty transcript",
        raw,
      );
      return jsonResponse(
        {
          error: "Transcription succeeded but no text was returned.",
          fallback: true,
        },
        baseResponse,
        { status: 502 },
      );
    }

    return jsonResponse(
      {
        text,
        metadata: {
          durationSeconds: Number.isFinite(durationSeconds)
            ? durationSeconds
            : null,
          provider: serverEnv.TRANSCRIPTION_API_URL,
        },
      },
      baseResponse,
      { status: 200 },
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown transcription error";
    console.warn("[api/transcriptions] exception", message);
    return jsonResponse(
      { error: message, fallback: true },
      baseResponse,
      { status: 504 },
    );
  }
}



