import { env } from "./env";
import type { SupportedLlmProvider } from "@/lib/constants/llm";

export type VoiceGender = "female" | "male" | "neutral";

export type VoiceStyle = {
  tone?: string | null;
  pitch?: number | null;
  rate?: number | null;
  volume?: number | null;
  gender?: VoiceGender | null;
  voiceId?: string | null;
  language?: string | null;
};

export type MicrophonePermissionState =
  | "granted"
  | "denied"
  | "prompt"
  | "unsupported";

type SpeechRecognitionConstructor =
  | typeof window.SpeechRecognition
  | typeof window.webkitSpeechRecognition;

const hasWindow = () => typeof window !== "undefined";
const hasNavigator = () => typeof navigator !== "undefined";

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, value));

const FEMALE_VOICE_HINTS = [
  "female",
  "woman",
  "samantha",
  "victoria",
  "allison",
  "ava",
  "amelia",
  "emma",
  "olivia",
  "luna",
  "mia",
  "sarah",
  "joanna",
  "natalie",
  "nicole",
  "scarlett",
] as const;

const MALE_VOICE_HINTS = [
  "male",
  "man",
  "daniel",
  "michael",
  "matthew",
  "david",
  "brian",
  "christopher",
  "henry",
  "james",
  "john",
  "liam",
  "noah",
  "william",
] as const;

const pickVoiceHints = (gender?: VoiceGender | null) =>
  gender === "male"
    ? MALE_VOICE_HINTS
    : gender === "female"
      ? FEMALE_VOICE_HINTS
      : ([] as readonly string[]);

const toneAdjustments: Record<
  string,
  { pitch: number; rate: number; jitter: number }
> = {
  neutral: { pitch: 0, rate: 0, jitter: 0.02 },
  calm: { pitch: -0.08, rate: -0.05, jitter: 0.015 },
  excited: { pitch: 0.12, rate: 0.08, jitter: 0.03 },
};

const fallbackLanguage = "en-US";

let cachedVoices: SpeechSynthesisVoice[] | null = null;
let isLoadingVoices = false;

export const SERVER_TRANSCRIPTION_ENABLED = env.TRANSCRIPTION_ENABLED;
export const TRANSCRIPTION_MAX_DURATION_SECONDS =
  env.TRANSCRIPTION_MAX_DURATION_SECONDS;

export const isMediaRecorderSupported = () =>
  hasWindow() && typeof window.MediaRecorder !== "undefined";

export const createAudioBlob = (chunks: Blob[], mimeType?: string) => {
  if (chunks.length === 0) {
    return null;
  }
  const type = mimeType ?? "audio/webm";
  return new Blob(chunks, { type });
};

export type ServerTranscriptionResult = {
  text: string | null;
  error?: string | null;
  fallback?: boolean;
  metadata?: {
    durationSeconds?: number | null;
    provider?: string | null;
  };
};

export const transcribeAudioBlob = async (
  audio: Blob,
  metadata?: { durationSeconds?: number },
): Promise<ServerTranscriptionResult> => {
  if (!SERVER_TRANSCRIPTION_ENABLED) {
    return {
      text: null,
      error: "Server transcription is disabled.",
      fallback: true,
    };
  }

  if (!hasWindow()) {
    return {
      text: null,
      error: "Server transcription is unavailable in this environment.",
      fallback: true,
    };
  }

  const formData = new FormData();
  formData.append("audio", audio, "speech.webm");
  if (metadata?.durationSeconds) {
    formData.append(
      "durationSeconds",
      metadata.durationSeconds.toString(),
    );
  }

  try {
    const response = await fetch("/api/transcriptions", {
      method: "POST",
      body: formData,
      headers: {
        Accept: "application/json",
      },
    });

    if (!response.ok) {
      const data = (await response.json().catch(() => null)) as
        | ServerTranscriptionResult
        | null;
      return (
        data ?? {
          text: null,
          error: "Unable to transcribe the audio.",
          fallback: true,
        }
      );
    }

    const data = (await response.json()) as ServerTranscriptionResult;
    return data;
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Unknown transcription error";
    return {
      text: null,
      error: message,
      fallback: true,
    };
  }
};

const waitForVoices = async (): Promise<SpeechSynthesisVoice[]> => {
  if (!hasWindow() || !window.speechSynthesis?.getVoices) {
    return [];
  }

  if (cachedVoices && cachedVoices.length > 0) {
    return cachedVoices;
  }

  const voices = window.speechSynthesis.getVoices();

  if (voices.length > 0) {
    cachedVoices = voices;
    return voices;
  }

  if (isLoadingVoices) {
    // avoid assigning multiple handlers
    return new Promise((resolve) => {
      const fallbackTimer = window.setTimeout(() => {
        const loaded = window.speechSynthesis?.getVoices?.() ?? [];
        cachedVoices = loaded;
        resolve(loaded);
      }, 1500);

      const handle = () => {
        const loaded = window.speechSynthesis?.getVoices?.() ?? [];
        if (loaded.length > 0) {
          window.clearTimeout(fallbackTimer);
          window.speechSynthesis!.onvoiceschanged = null;
          cachedVoices = loaded;
          resolve(loaded);
        }
      };

      window.speechSynthesis!.onvoiceschanged = handle;
    });
  }

  isLoadingVoices = true;

  return new Promise((resolve) => {
    const timeout = window.setTimeout(() => {
      isLoadingVoices = false;
      const loaded = window.speechSynthesis?.getVoices?.() ?? [];
      cachedVoices = loaded;
      resolve(loaded);
    }, 1500);

    window.speechSynthesis!.onvoiceschanged = () => {
      const loaded = window.speechSynthesis?.getVoices?.() ?? [];
      if (loaded.length > 0) {
        window.clearTimeout(timeout);
        window.speechSynthesis!.onvoiceschanged = null;
        isLoadingVoices = false;
        cachedVoices = loaded;
        resolve(loaded);
      }
    };
  });
};

const matchesVoiceHint = (voice: SpeechSynthesisVoice, hint: string) =>
  voice.name.toLowerCase().includes(hint) ||
  voice.voiceURI.toLowerCase().includes(hint);

const selectPreferredVoice = (
  voices: SpeechSynthesisVoice[],
  style?: VoiceStyle | null,
): SpeechSynthesisVoice | null => {
  if (!voices.length) {
    return null;
  }

  const preferredId = style?.voiceId?.trim()?.toLowerCase();
  const preferredLanguage = style?.language?.trim()?.toLowerCase();
  const genderHints = pickVoiceHints(style?.gender);

  if (preferredId) {
    const idMatch =
      voices.find(
        (voice) =>
          voice.voiceURI.toLowerCase() === preferredId ||
          voice.name.toLowerCase() === preferredId,
      ) ??
      voices.find(
        (voice) =>
          voice.voiceURI.toLowerCase().includes(preferredId) ||
          voice.name.toLowerCase().includes(preferredId),
      );
    if (idMatch) {
      return idMatch;
    }
  }

  const languageMatches =
    preferredLanguage && preferredLanguage.length > 0
      ? voices.filter((voice) =>
          voice.lang.toLowerCase().startsWith(preferredLanguage),
        )
      : voices.filter((voice) => voice.lang.toLowerCase().startsWith("en"));

  const voicePool =
    languageMatches.length > 0 ? languageMatches : voices;

  const hinted =
    genderHints.length > 0
      ? voicePool.filter((voice) =>
          genderHints.some((hint) => matchesVoiceHint(voice, hint)),
        )
      : voicePool;

  if (hinted.length > 0) {
    return hinted[0] ?? null;
  }

  const defaultVoice =
    voicePool.find((voice) => voice.default) ?? voicePool[0] ?? null;

  return defaultVoice;
};

const splitIntoSegments = (text: string): string[] => {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];

  const sentences =
    normalized.match(/[^.!?]+[.!?]?/g) ?? [normalized];

  const segments: string[] = [];

  sentences.forEach((sentence) => {
    const trimmed = sentence.trim();
    if (!trimmed) {
      return;
    }
    const commaSplit = trimmed.split(/,\s*/);
    commaSplit.forEach((segment, index) => {
      const reconstructed =
        index < commaSplit.length - 1 ? `${segment},` : segment;
      const candidate = reconstructed.trim();
      if (candidate) {
        segments.push(candidate);
      }
    });
  });

  return segments;
};

const computePitch = (
  basePitch: number,
  tone: string,
  segment: string,
): number => {
  const toneAdjustment = toneAdjustments[tone] ?? toneAdjustments.neutral;
  const punctuationBoost = /[!?]$/.test(segment) ? 0.1 : 0;
  const jitter =
    (Math.random() - 0.5) * (toneAdjustment?.jitter ?? toneAdjustments.neutral.jitter);

  return clamp(
    basePitch + toneAdjustment.pitch + punctuationBoost + jitter,
    0,
    2,
  );
};

const computeRate = (
  baseRate: number,
  tone: string,
  segment: string,
): number => {
  const toneAdjustment = toneAdjustments[tone] ?? toneAdjustments.neutral;
  const punctuationBoost = /[!?]$/.test(segment) ? 0.05 : 0;
  const lengthAdjustment = segment.length > 160 ? -0.1 : 0;
  const jitter =
    (Math.random() - 0.5) * (toneAdjustment?.jitter ?? toneAdjustments.neutral.jitter);

  return clamp(
    baseRate + toneAdjustment.rate + punctuationBoost + lengthAdjustment + jitter,
    0.5,
    2,
  );
};

export const DEFAULT_VOICE_STYLE: Required<VoiceStyle> = {
  tone: "neutral",
  pitch: 1,
  rate: 1,
  volume: 0.7,
  gender: "female",
  voiceId: "",
  language: fallbackLanguage,
};

export const mapVoiceStyleFromRecord = (
  value: Record<string, unknown> | null,
): VoiceStyle => {
  if (!value) {
    return { ...DEFAULT_VOICE_STYLE };
  }

  const tone =
    typeof value.tone === "string" ? value.tone : DEFAULT_VOICE_STYLE.tone;
  const pitch =
    typeof value.pitch === "number" ? value.pitch : DEFAULT_VOICE_STYLE.pitch;
  const rate =
    typeof value.rate === "number" ? value.rate : DEFAULT_VOICE_STYLE.rate;
  const volume =
    typeof value.volume === "number" ? value.volume : DEFAULT_VOICE_STYLE.volume;
  const gender =
    value.gender === "female" || value.gender === "male" || value.gender === "neutral"
      ? value.gender
      : DEFAULT_VOICE_STYLE.gender;
  const voiceId =
    typeof value.voiceId === "string" ? value.voiceId : DEFAULT_VOICE_STYLE.voiceId;
  const language =
    typeof value.language === "string" && value.language.trim().length > 0
      ? value.language
      : DEFAULT_VOICE_STYLE.language;

  return {
    tone,
    pitch,
    rate,
    volume,
    gender,
    voiceId,
    language,
  };
};

export const getSpeechRecognition = (): SpeechRecognition | null => {
  if (!hasWindow()) {
    return null;
  }

  const SpeechRecognitionImpl = (window.SpeechRecognition ??
    window.webkitSpeechRecognition) as SpeechRecognitionConstructor | undefined;

  if (!SpeechRecognitionImpl) {
    return null;
  }

  return new SpeechRecognitionImpl();
};

export const speakText = async (
  text: string,
  style?: VoiceStyle | null,
): Promise<SpeechSynthesisUtterance[] | null> => {
  if (!hasWindow() || !window.speechSynthesis) {
    return null;
  }
  if (typeof SpeechSynthesisUtterance === "undefined") {
    return null;
  }

  const segments = splitIntoSegments(text);
  if (segments.length === 0) {
    return null;
  }

  const voices = await waitForVoices();
  const selectedVoice = selectPreferredVoice(voices, style);

  const voiceStyle: Required<VoiceStyle> = {
    ...DEFAULT_VOICE_STYLE,
    ...(style ?? {}),
  } as Required<VoiceStyle>;
  const tone = voiceStyle.tone ?? DEFAULT_VOICE_STYLE.tone;
  const basePitch = voiceStyle.pitch ?? DEFAULT_VOICE_STYLE.pitch;
  const baseRate = voiceStyle.rate ?? DEFAULT_VOICE_STYLE.rate;
  const baseVolume = voiceStyle.volume ?? DEFAULT_VOICE_STYLE.volume;
  const language =
    voiceStyle.language?.trim() ??
    selectedVoice?.lang ??
    DEFAULT_VOICE_STYLE.language;

  const utterances = segments.map((segment) => {
    const utterance = new SpeechSynthesisUtterance(segment);
    if (selectedVoice) {
      utterance.voice = selectedVoice;
    }
    utterance.lang = language;
    utterance.pitch = computePitch(basePitch, tone ?? DEFAULT_VOICE_STYLE.tone, segment);
    utterance.rate = computeRate(baseRate, tone ?? DEFAULT_VOICE_STYLE.tone, segment);
    utterance.volume = clamp(baseVolume, 0, 1);
    return utterance;
  });

  const synthesis = window.speechSynthesis;
  synthesis.cancel();

  utterances.forEach((utterance, index) => {
    const next = utterances[index + 1];
    if (next) {
      const originalEnd = utterance.onend;
      utterance.onend = (event) => {
        originalEnd?.(event);
        synthesis.speak(next);
      };
      const originalError = utterance.onerror;
      utterance.onerror = (event) => {
        originalError?.(event);
        synthesis.speak(next);
      };
    }
  });

  synthesis.speak(utterances[0]);

  return utterances;
};

const stopStreamTracks = (stream: MediaStream | null | undefined) => {
  stream?.getTracks().forEach((track) => {
    try {
      track.stop();
    } catch {
      // no-op
    }
  });
};

export const ensureMicrophonePermission = async (): Promise<{
  state: MicrophonePermissionState;
  error?: string;
}> => {
  if (!hasNavigator()) {
    return { state: "unsupported" };
  }

  const mediaDevices = navigator.mediaDevices;

  const requestStream = async () => {
    if (!mediaDevices?.getUserMedia) {
      return { state: "unsupported" as MicrophonePermissionState };
    }

    try {
      const stream = await mediaDevices.getUserMedia({ audio: true });
      stopStreamTracks(stream);
      return { state: "granted" as MicrophonePermissionState };
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Microphone access could not be granted.";
      return { state: "denied" as MicrophonePermissionState, error: message };
    }
  };

  try {
    if ("permissions" in navigator && navigator.permissions?.query) {
      const status = await navigator.permissions.query({
        name: "microphone" as PermissionName,
      });

      if (status.state === "granted") {
        return { state: "granted" };
      }
      if (status.state === "denied") {
        return { state: "denied" };
      }

      // state === "prompt" or unknown -> trigger request
      return requestStream();
    }
  } catch {
    // fall through to request stream
  }

  return requestStream();
};

export const buildOfflineAssistantResponse = (
  prompt: string,
): {
  reply: string;
  toolUsed: string | null;
  toolNote: string | null;
} => {
  const trimmed = prompt.trim();
  const baseReply =
    trimmed.length > 0
      ? `I cannot reach the local model right now, but based on your request "${trimmed}", here is my best guidance.`
      : "I cannot reach the local model right now, but I can still share general guidance.";

  const calendarDetected = /\b(schedule|meeting|calendar|book)\b/i.test(
    trimmed,
  );

  if (calendarDetected) {
    const note =
      "📅 Mock calendar: penciled in a 30-minute meeting tomorrow at 10:00 AM. We will sync with your real calendar provider once it is connected.";
    return {
      reply: `${baseReply}\n\n${note}`,
      toolUsed: "calendar",
      toolNote: note,
    };
  }

  return {
    reply: baseReply,
    toolUsed: null,
    toolNote: null,
  };
};

export type AgentLlmRequestPayload = {
  agentId: string;
  message: string;
  systemPrompt?: string;
  tools?: Array<Record<string, unknown> | string> | null;
  llmProvider?: SupportedLlmProvider | null;
};

export type AgentLlmResponse = {
  output: string;
  toolUsed: string | null;
  toolNote: string | null;
  metadata?: {
    llm?: {
      provider?: string | null;
      error?: string | null;
      usedFallback?: boolean;
    } | null;
    tool?: Record<string, unknown> | null;
    [key: string]: unknown;
  };
};

export const requestAgentResponse = async (
  payload: AgentLlmRequestPayload,
  options?: { signal?: AbortSignal },
): Promise<AgentLlmResponse> => {
  const response = await fetch("/api/llm", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: options?.signal,
  });

  if (!response.ok) {
    const data = (await response.json().catch(() => null)) as
      | { error?: string }
      | null;
    throw new Error(data?.error ?? "The voice agent could not process your request.");
  }

  const data = (await response.json()) as AgentLlmResponse;
  return data;
};

export const extractLatencyFromMetadata = (
  metadata: unknown,
): number | null => {
  if (!metadata || typeof metadata !== "object") {
    return null;
  }

  const record = metadata as Record<string, unknown>;
  const llmMetadata = record.llm;
  if (!llmMetadata || typeof llmMetadata !== "object") {
    return null;
  }

  const llmRecord = llmMetadata as Record<string, unknown>;
  const candidateKeys = [
    "latencyMs",
    "response_time_ms",
    "durationMs",
    "responseTimeMs",
  ];

  for (const key of candidateKeys) {
    const value = llmRecord[key];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) {
      return value;
    }
  }

  return null;
};


