export const SUPPORTED_LLM_PROVIDERS = ["openai", "gemini"] as const;

export type SupportedLlmProvider = (typeof SUPPORTED_LLM_PROVIDERS)[number];

export const isSupportedLlmProvider = (
  value: unknown,
): value is SupportedLlmProvider =>
  typeof value === "string" &&
  SUPPORTED_LLM_PROVIDERS.includes(value as SupportedLlmProvider);

export const getProviderLabel = (provider: SupportedLlmProvider): string => {
  switch (provider) {
    case "gemini":
      return "Google Gemini";
    case "openai":
    default:
      return "OpenAI";
  }
};


