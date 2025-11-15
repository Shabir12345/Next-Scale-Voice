import "server-only";
import { z } from "zod";

const serverEnvSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z
    .string()
    .min(1, "SUPABASE_SERVICE_ROLE_KEY is required for privileged operations.")
    .optional(),
  TRANSCRIPTION_API_URL: z.string().url().optional(),
  TRANSCRIPTION_API_KEY: z.string().optional(),
  TRANSCRIPTION_MODEL: z.string().optional(),
  TRANSCRIPTION_API_TIMEOUT_MS: z
    .union([z.string(), z.number()])
    .optional()
    .transform((value) => {
      if (value === undefined || value === null) {
        return undefined;
      }
      const parsed =
        typeof value === "number" ? value : Number.parseInt(value, 10);
      if (!Number.isFinite(parsed) || parsed <= 0) {
        return undefined;
      }
      return Math.min(Math.max(parsed, 5_000), 60_000);
    }),
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_MODEL: z.string().optional(),
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_MODEL: z.string().optional(),
  LLM_PROVIDER: z
    .enum(["openai", "gemini"])
    .optional()
    .transform((value) => value ?? "openai"),
  USE_LOCAL_LLM: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
});

const parsed = serverEnvSchema.safeParse(process.env);

if (!parsed.success) {
  console.error(
    "❌ Invalid server-side environment variables",
    parsed.error.flatten().fieldErrors,
  );
  throw new Error(
    "Invalid server environment configuration. Check SUPABASE_SERVICE_ROLE_KEY.",
  );
}

export const serverEnv = {
  ...parsed.data,
  OPENAI_MODEL: parsed.data.OPENAI_MODEL ?? "gpt-4o-mini",
  GEMINI_MODEL: parsed.data.GEMINI_MODEL ?? "gemini-1.5-flash",
  USE_LOCAL_LLM: parsed.data.USE_LOCAL_LLM ?? false,
  LLM_PROVIDER: parsed.data.LLM_PROVIDER ?? "openai",
} as {
  SUPABASE_SERVICE_ROLE_KEY?: string;
  TRANSCRIPTION_API_URL?: string;
  TRANSCRIPTION_API_KEY?: string;
  TRANSCRIPTION_MODEL?: string;
  TRANSCRIPTION_API_TIMEOUT_MS?: number;
  OPENAI_API_KEY?: string;
  OPENAI_MODEL: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL: string;
  USE_LOCAL_LLM: boolean;
  LLM_PROVIDER: "openai" | "gemini";
};

