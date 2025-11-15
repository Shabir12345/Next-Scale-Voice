"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/components/providers";
import { VOICE_STYLE_PRESETS } from "@/lib/constants/voice";
import { BASE_TOOL_DEFINITIONS } from "@/lib/constants/tools";
import {
  agentBaseInputSchema,
  type AgentFormInput,
} from "@/lib/schemas/agent";
import { createZodResolver } from "@/lib/utils/zod-resolver";
import type { Database } from "@/types/database";
import { openAiToolSchema, type OpenAiTool } from "@/lib/schemas/tool";

type ClientOption = {
  id: string;
  displayName: string | null;
  email: string | null;
};

type ToolOption = Pick<
  Database["public"]["Tables"]["tools"]["Row"],
  "id" | "name" | "description"
> & { config: OpenAiTool | null };

type AgentRecord = Database["public"]["Tables"]["agents"]["Row"] & {
  client?: {
    id: string;
    display_name: string | null;
    email: string | null;
  } | null;
};

const formSchema = agentBaseInputSchema.extend({
  voiceStylePreset: z.string(),
});

type FormSchema = z.infer<typeof formSchema>;

export type AgentFormProps = {
  clients: ClientOption[];
  tools: ToolOption[];
  defaultValues?: Partial<AgentFormInput> & { id?: string };
  onSuccess?: (agent: AgentRecord) => void;
};

const buildDefaultValues = (
  defaults?: Partial<AgentFormInput>,
): AgentFormInput => {
  const coerceTools = (input?: unknown): OpenAiTool[] => {
    if (!Array.isArray(input)) {
      return [];
    }
    return input
      .map((tool) => {
        const parsed = openAiToolSchema.safeParse(tool);
        if (parsed.success) {
          return parsed.data;
        }
        if (tool && typeof tool === "object" && "config" in tool) {
          const nested = (tool as { config?: unknown }).config;
          const nestedParsed = openAiToolSchema.safeParse(nested);
          if (nestedParsed.success) {
            return nestedParsed.data;
          }
        }
        return null;
      })
      .filter((tool): tool is OpenAiTool => tool !== null);
  };

  const baseTools =
    defaults?.tools && defaults.tools.length > 0
      ? coerceTools(defaults.tools)
      : BASE_TOOL_DEFINITIONS.map((tool) => structuredClone(tool.config));

  return {
    name: "",
    systemPrompt:
      "You are an experienced AI voice agent who assists users with scheduling, calendar summaries, and conversational support. Keep responses concise and friendly.",
    voiceStyle: {
      tone: "neutral",
      pitch: 1,
      rate: 1,
      volume: 0.7,
      gender: "female",
      voiceId: "",
      language: "en-US",
      ...defaults?.voiceStyle,
    },
    tools: baseTools,
    clientId: defaults?.clientId ?? null,
    ...defaults,
  };
};

const toneIsValid = (tone: unknown): tone is AgentFormInput["voiceStyle"]["tone"] =>
  tone === "neutral" || tone === "calm" || tone === "excited";

const toolMatches = (
  tool: OpenAiTool,
  candidate: ToolOption,
) => {
  const toolName = tool.function?.name ?? null;
  const candidateName = candidate.config?.function?.name ?? candidate.id ?? null;
  if (toolName && candidateName) {
    return toolName === candidateName;
  }
  return false;
};

export const AgentForm = ({
  clients,
  tools,
  defaultValues,
  onSuccess,
}: AgentFormProps) => {
  const isEditing = Boolean(defaultValues?.id);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { toast } = useToast();

  const availableTools: ToolOption[] = useMemo(() => {
    if (tools.length > 0) {
      return tools.map((tool) => ({
        ...tool,
        config: tool.config ?? null,
      }));
    }
    return BASE_TOOL_DEFINITIONS.map((tool) => ({
      id: tool.id,
      name: tool.name,
      description: tool.description,
      config: tool.config,
    }));
  }, [tools]);

  const initialValues = useMemo(
    () => buildDefaultValues(defaultValues),
    [defaultValues],
  );

  const form = useForm<FormSchema>({
    resolver: createZodResolver({ schema: formSchema }),
    defaultValues: {
      ...initialValues,
      voiceStylePreset: toneIsValid(initialValues.voiceStyle.tone)
        ? initialValues.voiceStyle.tone
        : "neutral",
    },
  });

  const selectedTools = useWatch({
    control: form.control,
    name: "tools",
  }) as OpenAiTool[] | undefined;

  const buildLocalAgentRecord = useCallback(
    (input: AgentFormInput): AgentRecord => {
      const agentId =
        typeof crypto !== "undefined" && "randomUUID" in crypto
          ? crypto.randomUUID()
          : `local-${Date.now().toString(36)}`;
      const timestamp = new Date().toISOString();
      const assignedClient = input.clientId
        ? clients.find((client) => client.id === input.clientId)
        : null;

      return {
        id: agentId,
        name: input.name,
        system_prompt: input.systemPrompt,
        voice_style: (input.voiceStyle ??
          {}) as AgentRecord["voice_style"],
        tools: (input.tools ??
          []) as AgentRecord["tools"],
        client_id: input.clientId ?? null,
        created_by: "local-developer",
        created_at: timestamp,
        updated_at: timestamp,
        client: assignedClient
          ? {
              id: assignedClient.id,
              display_name: assignedClient.displayName,
              email: assignedClient.email,
            }
          : null,
      };
    },
    [clients],
  );

  useEffect(() => {
    const resetValues = buildDefaultValues(defaultValues);
    form.reset({
      ...resetValues,
      voiceStylePreset: toneIsValid(resetValues.voiceStyle.tone)
        ? resetValues.voiceStyle.tone
        : "neutral",
    });
  }, [defaultValues, form]);

  const handleSubmit = useCallback(
    async (values: FormSchema) => {
      setIsSubmitting(true);
      const payload: AgentFormInput = {
        name: values.name,
        systemPrompt: values.systemPrompt,
        voiceStyle: values.voiceStyle,
        tools: values.tools,
        clientId: values.clientId ?? null,
      };

      const url = isEditing
        ? `/api/agents?id=${defaultValues?.id}`
        : "/api/agents";
      const method = isEditing ? "PUT" : "POST";

      try {
        const response = await fetch(url, {
          method,
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        });

        if (!response.ok) {
          const error = await response.json().catch(() => null);
          const message =
            error?.error?.message ??
            error?.error?.form ??
            (typeof error?.error === "string" ? error.error : null) ??
            "Something went wrong while saving the agent.";

          if (response.status >= 500) {
            const fallbackAgent = buildLocalAgentRecord(payload);
            onSuccess?.(fallbackAgent);
            toast({
              variant: "success",
              title: "Agent saved locally",
              description:
                "Supabase is unavailable, so the agent was saved to the in-memory workspace. Data will reset on refresh.",
            });
            if (!isEditing) {
              form.reset({
                ...buildDefaultValues(),
                voiceStylePreset: "neutral",
              });
            }
            setIsSubmitting(false);
            return;
          }

          toast({
            variant: "destructive",
            title: "Unable to save agent",
            description: message,
          });
          setIsSubmitting(false);
          return;
        }

        const data = (await response.json()) as { agent: AgentRecord };
        toast({
          variant: "success",
          title: isEditing ? "Agent updated" : "Agent created",
        });
        onSuccess?.(data.agent);

        if (!isEditing) {
          form.reset({
            ...buildDefaultValues(),
            voiceStylePreset: "neutral",
          });
        }
      } catch (error) {
        console.error(error);
        const fallbackAgent = buildLocalAgentRecord(payload);
        onSuccess?.(fallbackAgent);
        toast({
          variant: "success",
          title: "Agent saved locally",
          description:
            "We couldn't reach Supabase, so the agent is stored in-memory for this session.",
        });
        if (!isEditing) {
          form.reset({
            ...buildDefaultValues(),
            voiceStylePreset: "neutral",
          });
        }
      } finally {
        setIsSubmitting(false);
      }
    },
    [
      buildLocalAgentRecord,
      defaultValues?.id,
      form,
      isEditing,
      onSuccess,
      toast,
    ],
  );

  const toggleTool = (toolId: string, checked: boolean) => {
    const current = selectedTools ?? [];
    const toolDefinition = availableTools.find((tool) => tool.id === toolId);

    if (!toolDefinition) {
      return;
    }

    if (!toolDefinition.config) {
      return;
    }

    const clonedTool = structuredClone(toolDefinition.config);

    if (checked) {
      const withoutDuplicates = current.filter(
        (tool) => !toolMatches(tool, toolDefinition),
      );

      form.setValue(
        "tools",
        [
          ...withoutDuplicates,
          clonedTool,
        ] as OpenAiTool[],
        { shouldDirty: true },
      );
      return;
    }

    form.setValue(
      "tools",
      current.filter(
        (tool) => !toolMatches(tool, toolDefinition),
      ) as OpenAiTool[],
      { shouldDirty: true },
    );
  };

  const handleVoicePresetChange = (presetId: string) => {
    const preset = VOICE_STYLE_PRESETS.find((item) => item.id === presetId);
    if (!preset) return;
    const current = form.getValues("voiceStyle");
    form.setValue(
      "voiceStyle",
      {
        ...current,
        tone: preset.id,
        pitch: preset.pitch,
        rate: preset.rate,
        volume: preset.volume,
      },
      { shouldDirty: true },
    );
    form.setValue("voiceStylePreset", preset.id, { shouldDirty: true });
  };

  const renderSlider = (
    label: string,
    fieldName: "voiceStyle.pitch" | "voiceStyle.rate" | "voiceStyle.volume",
    min: number,
    max: number,
    step: number,
    suffix?: string,
  ) => (
    <FormField
      control={form.control}
      name={fieldName}
      render={({ field }) => (
        <FormItem>
          <div className="flex items-center justify-between gap-2">
            <FormLabel>{label}</FormLabel>
            <span className="text-xs font-medium text-muted-foreground">
              {field.value.toFixed(2)}
              {suffix}
            </span>
          </div>
          <FormControl>
            <input
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              max={max}
              min={min}
              onChange={(event) => field.onChange(parseFloat(event.target.value))}
              step={step}
              type="range"
              value={field.value}
            />
          </FormControl>
          <FormMessage />
        </FormItem>
      )}
    />
  );

  return (
    <Form {...form}>
      <form className="space-y-6" onSubmit={form.handleSubmit(handleSubmit)}>
        <div className="grid gap-4 md:grid-cols-2">
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Agent name</FormLabel>
                <FormControl>
                  <Input placeholder="Support agent – North America" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="clientId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Assigned client</FormLabel>
                <Select
                  onValueChange={(value) =>
                    field.onChange(value === "unassigned" ? null : value)
                  }
                  value={field.value ?? "unassigned"}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select client" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="unassigned">Unassigned</SelectItem>
                    {clients.map((client) => (
                      <SelectItem key={client.id} value={client.id}>
                        {client.displayName ?? client.email ?? client.id}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="systemPrompt"
          render={({ field }) => (
            <FormItem>
              <FormLabel>System prompt</FormLabel>
              <FormControl>
                <Textarea
                  className="min-h-[160px]"
                  placeholder="Describe the voice agent's behavior, tone, and goals."
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid gap-4 md:grid-cols-2">
          <FormField
            control={form.control}
            name="voiceStylePreset"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Voice style</FormLabel>
                <Select
                  onValueChange={(value) => {
                    field.onChange(value);
                    handleVoicePresetChange(value);
                  }}
                  value={field.value}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose a preset" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {VOICE_STYLE_PRESETS.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {preset.label} — {preset.description}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="voiceStyle.gender"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Voice gender preference</FormLabel>
                <Select onValueChange={field.onChange} value={field.value}>
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a preference" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    <SelectItem value="female">Female (recommended)</SelectItem>
                    <SelectItem value="neutral">Neutral</SelectItem>
                    <SelectItem value="male">Male</SelectItem>
                  </SelectContent>
                </Select>
                <p className="text-xs text-muted-foreground">
                  We try to pick a matching local voice; exact availability depends on the browser/OS.
                </p>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-4">
            {renderSlider("Pitch", "voiceStyle.pitch", 0, 2, 0.05)}
            {renderSlider("Rate", "voiceStyle.rate", 0.5, 2, 0.05)}
            {renderSlider("Volume", "voiceStyle.volume", 0, 1, 0.05)}
          </div>

          <div className="grid gap-4">
            <FormField
              control={form.control}
              name="voiceStyle.language"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Language / locale</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="en-US"
                      {...field}
                    />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    Use an IETF tag such as en-US, en-GB, or es-ES to bias the voice selection.
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="voiceStyle.voiceId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Preferred voice name (optional)</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="Samantha"
                      {...field}
                    />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">
                    Enter a specific voice name/URI (e.g. “Samantha”, “Google UK English Female”) if you know it.
                  </p>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        <FormField
          control={form.control}
          name="tools"
          render={() => (
            <FormItem>
              <FormLabel>Tools</FormLabel>
              <div className="grid gap-3 rounded-lg border border-border/60 bg-background p-4">
                {availableTools.map((tool) => {
                  const checked = selectedTools?.some((selected) =>
                    toolMatches(selected, tool),
                  );

                  return (
                    <label
                      key={tool.id}
                      className="flex items-start gap-3 rounded-md border border-transparent p-2 hover:border-border"
                    >
                      <Checkbox
                        checked={checked}
                        onCheckedChange={(value) =>
                          toggleTool(tool.id, Boolean(value))
                        }
                      />
                      <span>
                        <span className="block text-sm font-medium text-foreground">
                          {tool.name}
                        </span>
                        {tool.description ? (
                          <span className="text-sm text-muted-foreground">
                            {tool.description}
                          </span>
                        ) : null}
                      </span>
                    </label>
                  );
                })}
              </div>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="flex justify-end">
          <Button disabled={isSubmitting} type="submit">
            {isSubmitting
              ? isEditing
                ? "Saving..."
                : "Creating..."
              : isEditing
                ? "Save changes"
                : "Create agent"}
          </Button>
        </div>
      </form>
    </Form>
  );
};


