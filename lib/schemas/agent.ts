import { z } from "zod";
import { openAiToolSchema } from "@/lib/schemas/tool";

export const voiceStyleSchema = z.object({
  tone: z.enum(["neutral", "calm", "excited"]).default("neutral"),
  pitch: z.number().min(0).max(2).default(1),
  rate: z.number().min(0.5).max(2).default(1),
  volume: z.number().min(0).max(1).default(0.7),
  gender: z.enum(["female", "male", "neutral"]).default("female"),
  voiceId: z
    .string()
    .max(120)
    .default("")
    .transform((value) => value.trim()),
  language: z
    .string()
    .default("en-US")
    .transform((value) => {
      const trimmed = value.trim();
      if (!trimmed) {
        return "en-US";
      }
      const [language, region] = trimmed.split("-");
      if (region) {
        return `${language.toLowerCase()}-${region.toUpperCase()}`;
      }
      return language.toLowerCase();
    })
    .refine(
      (value) => /^[a-z]{2}(?:-[A-Z]{2})?$/.test(value),
      "Language must be an IETF language tag such as en-US.",
    ),
});

const agentToolInputSchema = z
  .union([
    openAiToolSchema,
    z.object({
      config: openAiToolSchema,
    }).transform((legacy) => legacy.config),
  ])
  .pipe(openAiToolSchema);

export const agentBaseInputSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters."),
  systemPrompt: z
    .string()
    .min(10, "Provide a detailed system prompt for the agent."),
  voiceStyle: voiceStyleSchema,
  tools: z.array(agentToolInputSchema).default([]),
  clientId: z.string().uuid().nullable().optional(),
});

export const createAgentSchema = agentBaseInputSchema.extend({
  createdBy: z.string().uuid(),
});

export const updateAgentSchema = agentBaseInputSchema.partial().extend({
  id: z.string().uuid(),
});

export type AgentFormInput = z.infer<typeof agentBaseInputSchema>;

