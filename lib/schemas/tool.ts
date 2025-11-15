import { z } from "zod";

const openAiParameterPropertySchema: z.ZodType<Record<string, unknown>> = z
  .object({
    type: z.string().min(1, "Property type is required."),
    description: z.string().max(500).optional(),
    enum: z
      .array(z.union([z.string(), z.number()]))
      .min(1, "Enum must contain at least one option.")
      .optional(),
    items: z
      .lazy(() => openAiParameterPropertySchema)
      .or(z.object({ type: z.string().min(1) }).passthrough())
      .optional(),
    properties: z
      .lazy(() => z.record(openAiParameterPropertySchema))
      .optional(),
    required: z.array(z.string().min(1)).optional(),
    default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  })
  .passthrough();

const openAiFunctionParametersSchema = z
  .object({
    type: z
      .literal("object", {
        errorMap: () => ({ message: "Parameters must be a JSON schema object." }),
      })
      .default("object"),
    properties: z
      .record(openAiParameterPropertySchema)
      .default({})
      .transform((properties) => properties),
    required: z.array(z.string().min(1)).optional(),
    additionalProperties: z.boolean().optional(),
  })
  .passthrough();

const openAiFunctionSchema = z.object({
  name: z
    .string()
    .min(1, "Function name is required.")
    .max(64, "Function name must be 64 characters or fewer.")
    .regex(/^[a-zA-Z0-9._-]+$/, {
      message:
        "Function name can only include letters, numbers, periods, underscores, and dashes.",
    }),
  description: z.string().max(500).optional(),
  parameters: openAiFunctionParametersSchema.default({
    type: "object",
    properties: {},
  }),
});

export const openAiToolSchema = z.object({
  type: z.literal("function", {
    errorMap: () => ({ message: "Tools must be OpenAI function tools." }),
  }),
  function: openAiFunctionSchema,
});

export const openAiToolPayloadSchema = z.object({
  name: z.string().min(2).max(120),
  description: z.string().max(200).optional(),
  config: openAiToolSchema,
});

export type OpenAiTool = z.infer<typeof openAiToolSchema>;



