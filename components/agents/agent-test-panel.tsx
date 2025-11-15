"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Loader2, PlayCircle, Send, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { Database } from "@/types/database";
import {
  mapVoiceStyleFromRecord,
  requestAgentResponse,
  speakText,
  type VoiceStyle,
} from "@/lib/voice";
import {
  getProviderLabel,
  SUPPORTED_LLM_PROVIDERS,
  type SupportedLlmProvider,
} from "@/lib/constants/llm";
import { cn } from "@/lib/utils";

type AgentRow = Database["public"]["Tables"]["agents"]["Row"];

type LogEntry = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  agentId: string;
  voiceStyle: VoiceStyle | null;
};

const createLogId = (prefix: string) =>
  `${prefix}-${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : Date.now().toString(36)}`;

type AgentTestPanelProps = {
  agents: AgentRow[];
};

export const AgentTestPanel = ({ agents }: AgentTestPanelProps) => {
  const DEFAULT_PROVIDER_OPTION = "server-default" as const;
  type ProviderSelectValue = typeof DEFAULT_PROVIDER_OPTION | SupportedLlmProvider;

  const [isActive, setIsActive] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [isSending, setIsSending] = useState(false);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(
    agents[0]?.id ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [llmProviderOverride, setLlmProviderOverride] =
    useState<ProviderSelectValue>(DEFAULT_PROVIDER_OPTION);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const selectedAgent = useMemo(
    () => agents.find((agent) => agent.id === selectedAgentId) ?? null,
    [agents, selectedAgentId],
  );

  useEffect(() => {
    if (!selectedAgentId && agents.length > 0) {
      setSelectedAgentId(agents[0].id);
      return;
    }
    if (
      selectedAgentId &&
      agents.length > 0 &&
      !agents.some((agent) => agent.id === selectedAgentId)
    ) {
      setSelectedAgentId(agents[0]?.id ?? null);
    }
  }, [agents, selectedAgentId]);

  const handleStartTest = () => {
    setIsActive(true);
    setError(null);
    setTimeout(() => {
      textareaRef.current?.focus();
    }, 50);
  };

  const captureLog = useCallback((entry: LogEntry) => {
    setLogs((previous) => [...previous.slice(-9), entry]);
  }, []);

  const handleSend = async () => {
    if (!selectedAgent || prompt.trim().length === 0 || isSending) {
      return;
    }

    setIsSending(true);
    setError(null);

    const message = prompt.trim();
    const timestamp = new Date().toISOString();
    captureLog({
      id: createLogId("user"),
      role: "user",
      content: message,
      createdAt: timestamp,
      agentId: selectedAgent.id,
      voiceStyle: null,
    });
    setPrompt("");

    try {
      const providerOverrideForRequest =
        llmProviderOverride === DEFAULT_PROVIDER_OPTION ? undefined : llmProviderOverride;

      const response = await requestAgentResponse({
        agentId: selectedAgent.id,
        message,
        systemPrompt: selectedAgent.system_prompt ?? undefined,
        tools: Array.isArray(selectedAgent.tools) ? selectedAgent.tools : null,
        llmProvider: providerOverrideForRequest,
      });

      captureLog({
        id: createLogId("assistant"),
        role: "assistant",
        content: response.output,
        createdAt: new Date().toISOString(),
        agentId: selectedAgent.id,
        voiceStyle: mapVoiceStyleFromRecord(
          (selectedAgent.voice_style as Record<string, unknown> | null) ?? null,
        ),
      });
    } catch (cause) {
      const messageText =
        cause instanceof Error
          ? cause.message
          : "The agent could not process your request.";
      setError(messageText);
    } finally {
      setIsSending(false);
    }
  };

  const handleSpeak = async (entry: LogEntry) => {
    if (entry.role !== "assistant") {
      return;
    }
    await speakText(entry.content, entry.voiceStyle);
  };

  return (
    <Card className="h-full rounded-3xl border border-border/70 bg-card/95 shadow-xl shadow-black/5">
      <CardHeader>
        <CardTitle className="text-lg font-semibold">Test agent</CardTitle>
        <CardDescription>
          Preview the voice experience before deploying it to your client workspace.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {agents.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border/60 bg-muted/30 p-4 text-sm text-muted-foreground">
            No agents yet. Use the form to create your first one.
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Select agent
              </label>
              <Select
                value={selectedAgentId ?? undefined}
                onValueChange={(value) => setSelectedAgentId(value)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Choose an agent" />
                </SelectTrigger>
                <SelectContent>
                  {agents.map((agent) => (
                    <SelectItem key={agent.id} value={agent.id}>
                      {agent.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-2xl border border-border/60 bg-gradient-to-br from-primary/5 via-background to-background p-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Sparkles className="size-4 text-primary" />
                {isActive
                  ? "You are connected to the /api/llm proxy. Each prompt logs to Supabase."
                  : "Start a test conversation using the LLM proxy and voice settings above."}
              </div>
              <Button
                className="mt-3"
                disabled={isActive}
                onClick={handleStartTest}
                size="sm"
                type="button"
              >
                Start test
              </Button>
            </div>

            <div className="space-y-2">
              <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                LLM provider
              </label>
              <Select
                value={llmProviderOverride}
                onValueChange={(value) => setLlmProviderOverride(value as ProviderSelectValue)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Server default" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={DEFAULT_PROVIDER_OPTION}>
                    Server default (env)
                  </SelectItem>
                  {SUPPORTED_LLM_PROVIDERS.map((provider) => (
                    <SelectItem key={provider} value={provider}>
                      {getProviderLabel(provider)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {isActive ? (
              <div className="space-y-2">
                <Textarea
                  ref={textareaRef}
                  placeholder="Type a prompt and press Send"
                  value={prompt}
                  onChange={(event) => setPrompt(event.target.value)}
                  rows={4}
                />
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>
                    LLM:{" "}
                    {llmProviderOverride === DEFAULT_PROVIDER_OPTION
                      ? "Server default"
                      : `${getProviderLabel(llmProviderOverride)} override`}{" "}
                    via /api/llm · Tools synced from agent configuration.
                  </span>
                  <Button
                    disabled={isSending || prompt.trim().length === 0}
                    onClick={handleSend}
                    size="sm"
                    type="button"
                  >
                    {isSending ? (
                      <>
                        <Loader2 className="mr-2 size-4 animate-spin" />
                        Sending
                      </>
                    ) : (
                      <>
                        <Send className="mr-2 size-4" />
                        Send
                      </>
                    )}
                  </Button>
                </div>
              </div>
            ) : null}

            {error ? (
              <p className="text-sm font-medium text-destructive">{error}</p>
            ) : null}

            <div className="space-y-3 rounded-xl border border-border/60 bg-muted/20 p-4">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-foreground">Test logs</p>
                <span className="text-xs text-muted-foreground">
                  {logs.length === 0 ? "No messages yet" : `${logs.length} message(s)`}
                </span>
              </div>
              {logs.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Once you send a prompt, the assistant response and tool usage will appear here.
                </p>
              ) : (
                <ul className="space-y-3 text-sm">
                  {logs.map((entry) => (
                    <li
                      key={entry.id}
                      className={cn(
                        "rounded-lg border border-border/40 bg-background/80 p-3",
                        entry.role === "assistant" ? "border-primary/40" : "",
                      )}
                    >
                      <div className="flex items-center justify-between text-xs uppercase text-muted-foreground">
                        <span>{entry.role === "assistant" ? "Assistant" : "You"}</span>
                        <time dateTime={entry.createdAt}>
                          {new Date(entry.createdAt).toLocaleTimeString()}
                        </time>
                      </div>
                      <p className="mt-2 whitespace-pre-wrap text-foreground">{entry.content}</p>
                      {entry.role === "assistant" ? (
                        <Button
                          className="mt-3"
                          onClick={() => handleSpeak(entry)}
                          size="sm"
                          type="button"
                          variant="secondary"
                        >
                          <PlayCircle className="mr-2 size-4" />
                          Play voice
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
};


