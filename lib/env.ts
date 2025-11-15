import { z } from "zod";

const truthyValues = ["1", "true", "yes", "on"];

const normalizeEnvValue = (value: string | undefined): string | undefined =>
  value && value.length > 0 ? value : undefined;

const parseBooleanFlag = (
  value: string | undefined,
  defaultValue = false,
) => {
  if (typeof value !== "string") {
    return defaultValue;
  }
  return truthyValues.includes(value.toLowerCase());
};

const rawEnv = {
  NODE_ENV: normalizeEnvValue(process.env.NODE_ENV),
  NEXT_PUBLIC_SUPABASE_URL: normalizeEnvValue(
    process.env.NEXT_PUBLIC_SUPABASE_URL,
  ),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: normalizeEnvValue(
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ),
  SUPABASE_URL: normalizeEnvValue(process.env.SUPABASE_URL),
  SUPABASE_ANON_KEY: normalizeEnvValue(process.env.SUPABASE_ANON_KEY),
  OLLAMA_BASE_URL: normalizeEnvValue(process.env.OLLAMA_BASE_URL),
  OLLAMA_MODEL: normalizeEnvValue(process.env.OLLAMA_MODEL),
  NEXT_PUBLIC_TRANSCRIPTION_ENABLED: normalizeEnvValue(
    process.env.NEXT_PUBLIC_TRANSCRIPTION_ENABLED,
  ),
  NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS: normalizeEnvValue(
    process.env.NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS,
  ),
  OPENAI_API_KEY: normalizeEnvValue(process.env.OPENAI_API_KEY),
  OPENAI_MODEL: normalizeEnvValue(process.env.OPENAI_MODEL),
  OPENAI_BASE_URL: normalizeEnvValue(process.env.OPENAI_BASE_URL),
  DEMO_MODE: normalizeEnvValue(process.env.DEMO_MODE),
} as const;

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_URL: z.string().optional(),
  SUPABASE_ANON_KEY: z.string().optional(),
  NEXT_PUBLIC_TRANSCRIPTION_ENABLED: z.string().optional(),
  NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS: z.string().optional(),
  OLLAMA_BASE_URL: z
    .string()
    .default("http://localhost:11434")
    .transform((value) => value.replace(/\/$/, "")),
  OLLAMA_MODEL: z
    .string()
    .default("llama3.1")
    .transform((value) => value.trim()),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z
    .string()
    .default("gpt-4o-mini")
    .transform((value) => value.trim()),
  OPENAI_BASE_URL: z
    .string()
    .default("https://api.openai.com/v1")
    .transform((value) => value.replace(/\/$/, "")),
  DEMO_MODE: z.string().optional(),
});

const hasSupabaseConfig =
  Boolean(rawEnv.SUPABASE_URL && rawEnv.SUPABASE_URL.length > 0) ||
  Boolean(rawEnv.NEXT_PUBLIC_SUPABASE_URL && rawEnv.NEXT_PUBLIC_SUPABASE_URL.length > 0);

const parsed = envSchema.safeParse(rawEnv);

if (!parsed.success) {
  console.error(
    "❌ Invalid environment variables",
    parsed.error.flatten().fieldErrors,
  );
  throw new Error("Invalid environment configuration. Check your .env file.");
}

const {
  NODE_ENV,
  NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY,
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  OLLAMA_BASE_URL,
  OLLAMA_MODEL,
  NEXT_PUBLIC_TRANSCRIPTION_ENABLED,
  NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS,
  OPENAI_API_KEY,
  OPENAI_MODEL,
  OPENAI_BASE_URL,
  DEMO_MODE,
} = parsed.data;

const resolvedSupabaseUrl =
  SUPABASE_URL ??
  NEXT_PUBLIC_SUPABASE_URL ??
  "http://127.0.0.1:54321";
const resolvedSupabaseKey =
  SUPABASE_ANON_KEY ??
  NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  "dev-anon-key";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn(
    "⚠️ Supabase environment variables not detected. Falling back to mock values. Real Supabase calls will fail gracefully.",
  );
}

if (!OPENAI_API_KEY) {
  console.warn(
    "⚠️ OPENAI_API_KEY not set. OpenAI chat completions will be disabled until you configure it.",
  );
}

const transcriptionEnabled = parseBooleanFlag(NEXT_PUBLIC_TRANSCRIPTION_ENABLED, false);

const parsedTranscriptionDuration = Number.parseInt(
  NEXT_PUBLIC_TRANSCRIPTION_MAX_DURATION_SECONDS ?? "",
  10,
);
const transcriptionMaxDuration =
  Number.isFinite(parsedTranscriptionDuration) && parsedTranscriptionDuration > 0
    ? Math.min(Math.max(parsedTranscriptionDuration, 5), 300)
    : 60;

const demoMode = parseBooleanFlag(DEMO_MODE, false);

export const env = {
  NODE_ENV,
  SUPABASE_URL: resolvedSupabaseUrl,
  SUPABASE_ANON_KEY: resolvedSupabaseKey,
  NEXT_PUBLIC_SUPABASE_URL: NEXT_PUBLIC_SUPABASE_URL ?? resolvedSupabaseUrl,
  NEXT_PUBLIC_SUPABASE_ANON_KEY:
    NEXT_PUBLIC_SUPABASE_ANON_KEY ?? resolvedSupabaseKey,
  SUPABASE_CONFIGURED: hasSupabaseConfig && !demoMode,
  OLLAMA_BASE_URL,
  OLLAMA_MODEL,
  TRANSCRIPTION_ENABLED: transcriptionEnabled,
  TRANSCRIPTION_MAX_DURATION_SECONDS: transcriptionMaxDuration,
  OPENAI_API_KEY: OPENAI_API_KEY ?? null,
  OPENAI_MODEL,
  OPENAI_BASE_URL,
  DEMO_MODE: demoMode,
};

