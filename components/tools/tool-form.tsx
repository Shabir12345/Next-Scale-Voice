"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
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
import { createZodResolver } from "@/lib/utils/zod-resolver";
import { BASE_TOOL_DEFINITIONS } from "@/lib/constants/tools";
import { openAiToolSchema } from "@/lib/schemas/tool";

const toolSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters long."),
  description: z
    .string()
    .max(200, "Description must be 200 characters or fewer.")
    .optional(),
  config: z
    .string()
    .transform((value) => value.trim())
    .transform((value) => (value.length === 0 ? "{}" : value)),
});

type ToolFormValues = z.infer<typeof toolSchema>;

type ToolResource = {
  id: string;
  name: string;
  description: string | null;
  config: Record<string, unknown> | null;
};

type ToolFormProps = {
  mode?: "create" | "edit";
  initialTool?: ToolResource | null;
  onCreated?: () => Promise<void> | void;
  onUpdated?: (tool: ToolResource) => Promise<void> | void;
  onCancel?: () => void;
};

export const ToolForm = ({
  mode = "create",
  initialTool,
  onCreated,
  onUpdated,
  onCancel,
}: ToolFormProps) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [configError, setConfigError] = useState<string | null>(null);

  const defaultConfigString = useMemo(() => {
    const baseTool = BASE_TOOL_DEFINITIONS[0];
    return JSON.stringify(baseTool?.config ?? { type: "function", function: { name: "tool_name", parameters: { type: "object", properties: {} } } }, null, 2);
  }, []);

  const defaults = useMemo(() => {
    if (mode === "edit" && initialTool) {
      return {
        name: initialTool.name,
        description: initialTool.description ?? "",
        config: JSON.stringify(initialTool.config ?? {}, null, 2),
      };
    }
    return {
      name: "",
      description: "",
      config: defaultConfigString,
    };
  }, [defaultConfigString, initialTool, mode]);

  const form = useForm<ToolFormValues>({
    resolver: createZodResolver({ schema: toolSchema }),
    defaultValues: defaults,
  });

  useEffect(() => {
    form.reset(defaults);
    // Reset any validation message tied to the previous config payload.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setConfigError(null);
  }, [defaults, form]);

  const handleSubmit = useCallback(
    async (values: ToolFormValues) => {
      setIsSubmitting(true);
      setStatusMessage(null);
      setConfigError(null);

      let parsedConfig: unknown;
      try {
        parsedConfig = JSON.parse(values.config);
      } catch {
        form.setError("config", {
          message: "Config must be valid JSON.",
        });
        setIsSubmitting(false);
        return;
      }

      const validatedConfig = openAiToolSchema.safeParse(parsedConfig);
      if (!validatedConfig.success) {
        setConfigError(validatedConfig.error.errors[0]?.message ?? "Config must match the OpenAI tool schema.");
        setIsSubmitting(false);
        return;
      }

      const isEditMode = mode === "edit" && initialTool;
      const endpoint = isEditMode ? `/api/tools/${initialTool.id}` : "/api/tools";
      const method = isEditMode ? "PUT" : "POST";

      const response = await fetch(endpoint, {
        method,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: values.name,
          description: values.description,
          config: validatedConfig.data,
        }),
      });

      if (!response.ok) {
        const data = await response.json().catch(() => null);
        setStatusMessage(
          data?.error ??
            (isEditMode
              ? "Unable to update tool. Check your input and try again."
              : "Unable to create tool. Check your input and try again."),
        );
        setIsSubmitting(false);
        return;
      }

      const payload = (await response.json()) as { tool: ToolResource };

      if (isEditMode) {
        setStatusMessage("Tool updated.");
        await onUpdated?.(payload.tool);
        setIsSubmitting(false);
        return;
      }

      setStatusMessage("Tool created.");
      form.reset({
        name: "",
        description: "",
        config: defaultConfigString,
      });
      await onCreated?.();
      setIsSubmitting(false);
    },
    [defaultConfigString, form, initialTool, mode, onCreated, onUpdated],
  );

  const submitLabel = mode === "edit" ? "Save changes" : "Create tool";
  const submittingLabel = mode === "edit" ? "Saving..." : "Creating...";

  return (
    <div className="rounded-lg border border-border/70 bg-card p-4 shadow-sm">
      <Form {...form}>
        <form className="space-y-4" onSubmit={form.handleSubmit(handleSubmit)} noValidate>
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Name</FormLabel>
                <FormControl>
                  <Input autoComplete="off" placeholder="Calendar" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Description</FormLabel>
                <FormControl>
                  <Textarea
                    className="min-h-[80px]"
                    placeholder="Explain what this tool does."
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="config"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Config (JSON)</FormLabel>
                <FormControl>
                  <Textarea
                    className="min-h-[160px] font-mono text-xs"
                    placeholder='{"provider":"google","mode":"mock"}'
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          {configError ? (
            <p className="text-sm text-destructive">{configError}</p>
          ) : statusMessage ? (
            <p className="text-sm text-muted-foreground">{statusMessage}</p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3">
            <Button disabled={isSubmitting} type="submit">
              {isSubmitting ? submittingLabel : submitLabel}
            </Button>
            {mode === "edit" ? (
              <Button
                onClick={() => {
                  onCancel?.();
                }}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
            ) : null}
          </div>
        </form>
      </Form>
    </div>
  );
};


