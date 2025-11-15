"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Mic, PauseCircle, Send, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  buildOfflineAssistantResponse,
  createAudioBlob,
  ensureMicrophonePermission,
  getSpeechRecognition,
  isMediaRecorderSupported,
  SERVER_TRANSCRIPTION_ENABLED,
  requestAgentResponse,
  speakText,
  TRANSCRIPTION_MAX_DURATION_SECONDS,
  transcribeAudioBlob,
  type MicrophonePermissionState,
  type VoiceStyle,
} from "@/lib/voice";
import { useSupabase } from "@/components/providers";

type ConversationMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolUsed?: string | null;
  createdAt: string;
  toolExecution?: {
    summary: string;
    status: "success" | "skipped" | "error";
    data?: Record<string, unknown> | null;
    error?: string | null;
  } | null;
};

type VoiceChatProps = {
  agent: {
    id: string;
    name: string;
    systemPrompt: string;
    voiceStyle: VoiceStyle | null;
    tools?: Array<Record<string, unknown> | string> | null;
  };
  showToolBadges?: boolean;
};

const MAX_OFFLINE_MESSAGES = 50;

const createMessageId = (role: ConversationMessage["role"], createdAt: string) =>
  `${role}-${createdAt}`;

export const VoiceChat = ({ agent, showToolBadges = true }: VoiceChatProps) => {
  const { supabase } = useSupabase();

  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isRequestingMic, setIsRequestingMic] = useState(false);
  const [recognitionError, setRecognitionError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [textPrompt, setTextPrompt] = useState("");
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [messages, setMessages] = useState<ConversationMessage[]>([]);
  const [micPermission, setMicPermission] =
    useState<MicrophonePermissionState>("prompt");
  const [isSpeechSupported, setIsSpeechSupported] = useState<
    boolean | null
  >(null);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [transcriptionStrategy, setTranscriptionStrategy] = useState<
    "server" | "browser"
  >(SERVER_TRANSCRIPTION_ENABLED ? "server" : "browser");
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionNotice, setTranscriptionNotice] = useState<string | null>(
    null,
  );
  const [recordingStartedAt, setRecordingStartedAt] = useState<number | null>(
    null,
  );

  const recognitionRef = useRef<SpeechRecognition | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const usingServerRecorderRef = useRef(false);

  const stopMediaStreamTracks = useCallback(
    (stream: MediaStream | null | undefined) => {
      stream?.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
    },
    [],
  );

  const startServerRecording = useCallback(async (): Promise<boolean> => {
    if (!isMediaRecorderSupported()) {
      return false;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      return false;
    }

    try {
      const mimeType = (() => {
        if (typeof MediaRecorder === "undefined") {
          return undefined;
        }
        if (MediaRecorder.isTypeSupported("audio/webm;codecs=opus")) {
          return "audio/webm;codecs=opus";
        }
        if (MediaRecorder.isTypeSupported("audio/webm")) {
          return "audio/webm";
        }
        return undefined;
      })();

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(
        stream,
        mimeType ? { mimeType } : undefined,
      );

      recordedChunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          recordedChunksRef.current.push(event.data);
        }
      };
      recorder.onerror = (event) => {
        console.warn("MediaRecorder error", event);
        stopMediaStreamTracks(stream);
        recordedChunksRef.current = [];
        mediaRecorderRef.current = null;
        usingServerRecorderRef.current = false;
        setRecognitionError(
          "High-accuracy recording failed. Using browser speech recognition instead.",
        );
        setTranscriptionNotice("Using browser speech recognition instead.");
        setTranscriptionStrategy("browser");
      };

      mediaRecorderRef.current = recorder;
      usingServerRecorderRef.current = true;
      recorder.start();
      return true;
    } catch (error) {
      console.warn("Unable to start MediaRecorder", error);
      setRecognitionError(
        "Could not start high-accuracy recording. Switching to browser speech recognition.",
      );
      setTranscriptionNotice("Using browser speech recognition instead.");
      return false;
    }
  }, [setRecognitionError, setTranscriptionStrategy, stopMediaStreamTracks]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    setHasHydrated(true);
    setIsSpeechSupported(
      "SpeechRecognition" in window || "webkitSpeechRecognition" in window,
    );
  }, []);

  const appendConversation = useCallback((newMessages: ConversationMessage[]) => {
    setMessages((previous) => {
      const combined = [...previous, ...newMessages].slice(-MAX_OFFLINE_MESSAGES);
      combined.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      return combined;
    });
  }, []);

  const bootstrapHistory = useCallback(async () => {
    try {
      const response = await fetch(`/api/interactions?agentId=${agent.id}&limit=25`, {
        method: "GET",
        next: { revalidate: 0 },
      });

      if (!response.ok) {
        throw new Error("Failed to fetch previous conversations.");
      }

      const data = (await response.json()) as {
        interactions?: Array<{
          id: string;
          input_text: string;
          output_text: string;
          tool_used: string | null;
          created_at: string;
        }>;
      };

      const historicalMessages: ConversationMessage[] = [];
      (data.interactions ?? []).forEach((interaction) => {
        const timestamp = interaction.created_at ?? new Date().toISOString();
        historicalMessages.push({
          id: createMessageId("user", `${timestamp}-user-${interaction.id}`),
          role: "user",
          content: interaction.input_text,
          createdAt: timestamp,
        });
        const executionMetadata =
          interaction.metadata &&
          typeof interaction.metadata === "object" &&
          interaction.metadata !== null &&
          typeof (interaction.metadata as Record<string, unknown>).tool_metadata === "object"
            ? ((interaction.metadata as Record<string, unknown>).tool_metadata as Record<string, unknown>)
            : null;
        const execution =
          executionMetadata &&
          typeof executionMetadata.execution === "object" &&
          executionMetadata.execution !== null
            ? (executionMetadata.execution as {
                summary?: unknown;
                status?: unknown;
                data?: unknown;
                error?: unknown;
              })
            : null;

        historicalMessages.push({
          id: createMessageId("assistant", `${timestamp}-assistant-${interaction.id}`),
          role: "assistant",
          content: interaction.output_text,
          toolUsed: interaction.tool_used,
          toolExecution: execution
            ? {
                summary:
                  typeof execution.summary === "string"
                    ? execution.summary
                    : "",
                status:
                  execution.status === "skipped" ||
                  execution.status === "error" ||
                  execution.status === "success"
                    ? execution.status
                    : "success",
                data:
                  execution.data && typeof execution.data === "object"
                    ? (execution.data as Record<string, unknown>)
                    : null,
                error:
                  typeof execution.error === "string" ? execution.error : null,
              }
            : null,
          createdAt: new Date(new Date(timestamp).getTime() + 10).toISOString(),
        });
      });

      setMessages(historicalMessages);
    } catch (error) {
      console.error(error);
    }
  }, [agent.id]);

  useEffect(() => {
    void bootstrapHistory();
  }, [bootstrapHistory]);

  useEffect(() => {
    const channel = supabase
      .channel(`interactions-agent-${agent.id}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "interactions",
          filter: `agent_id=eq.${agent.id}`,
        },
        (payload) => {
          const newInteraction = payload.new as {
            id: string;
            input_text: string;
            output_text: string;
            tool_used: string | null;
            created_at: string;
          };

          appendConversation([
            {
              id: createMessageId("user", `${newInteraction.created_at}-user-${newInteraction.id}`),
              role: "user",
              content: newInteraction.input_text,
              createdAt: newInteraction.created_at,
            },
            {
              id: createMessageId(
                "assistant",
                `${newInteraction.created_at}-assistant-${newInteraction.id}`,
              ),
              role: "assistant",
              content: newInteraction.output_text,
              toolUsed: newInteraction.tool_used,
              createdAt: new Date(new Date(newInteraction.created_at).getTime() + 10).toISOString(),
            },
          ]);
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR") {
          console.warn("Real-time subscription error for interactions channel.");
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [agent.id, appendConversation, supabase]);

  const sendPrompt = useCallback(
    async (prompt: string) => {
      const trimmed = prompt.trim();
      if (!trimmed || isProcessing) {
        return;
      }

      setApiError(null);
      setIsProcessing(true);

      const timestamp = new Date().toISOString();
      appendConversation([
        {
          id: createMessageId("user", `${timestamp}-user-local`),
          role: "user",
          content: trimmed,
          createdAt: timestamp,
        },
      ]);

      try {
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;

        const data = await requestAgentResponse(
          {
            agentId: agent.id,
            message: trimmed,
            systemPrompt: agent.systemPrompt,
            tools: agent.tools ?? null,
          },
          { signal: controller.signal },
        );

        const executionPayload =
          data.metadata?.tool &&
          typeof data.metadata.tool === "object" &&
          data.metadata.tool !== null &&
          "execution" in data.metadata.tool
            ? ((data.metadata.tool as Record<string, unknown>).execution as
                | {
                    summary?: unknown;
                    status?: unknown;
                    data?: unknown;
                    error?: unknown;
                  }
                | null)
            : null;

        if (data.metadata?.llm?.usedFallback) {
          const provider =
            data.metadata.llm?.provider && data.metadata.llm.provider !== "mock"
              ? ` (${data.metadata.llm.provider})`
              : "";
          const messageText =
            data.metadata.llm?.error ??
            "The cloud LLM was unreachable. A mock response was returned instead.";
          setApiError(`LLM fallback${provider}: ${messageText}`);
        } else if (
          executionPayload?.status === "error" &&
          typeof executionPayload.error === "string"
        ) {
          setApiError(executionPayload.error);
        }

        const answer = data.output?.trim() ?? "Sorry, I could not generate a response.";

        const answerTimestamp = new Date().toISOString();
        appendConversation([
          {
            id: createMessageId("assistant", `${answerTimestamp}-assistant-local`),
            role: "assistant",
            content: answer,
            createdAt: answerTimestamp,
            toolUsed: data.toolUsed ?? null,
            toolExecution: executionPayload
              ? {
                  summary:
                    typeof executionPayload.summary === "string"
                      ? executionPayload.summary
                      : "",
                  status:
                    executionPayload.status === "success" ||
                    executionPayload.status === "skipped" ||
                    executionPayload.status === "error"
                      ? executionPayload.status
                      : "success",
                  data:
                    executionPayload.data && typeof executionPayload.data === "object"
                      ? (executionPayload.data as Record<string, unknown>)
                      : null,
                  error:
                    typeof executionPayload.error === "string"
                      ? executionPayload.error
                      : null,
                }
              : null,
          },
        ]);

        setIsSpeaking(true);
        const utterances = await speakText(answer, agent.voiceStyle);
        if (utterances && utterances.length > 0) {
          const finalUtterance =
            utterances[utterances.length - 1];
          const resetSpeaking = () => setIsSpeaking(false);
          finalUtterance.onend = resetSpeaking;
          finalUtterance.onerror = resetSpeaking;
        } else {
          setIsSpeaking(false);
        }
      } catch (error) {
        console.error(error);
        const errorMessage =
          error instanceof Error
            ? error.message
            : "The voice agent could not process your request.";
        setApiError(errorMessage);

        const fallback = buildOfflineAssistantResponse(trimmed);
        const answerTimestamp = new Date().toISOString();
        appendConversation([
          {
            id: createMessageId("assistant", `${answerTimestamp}-assistant-offline`),
            role: "assistant",
            content: fallback.reply,
            createdAt: answerTimestamp,
            toolUsed: fallback.toolUsed,
          },
        ]);

        setIsSpeaking(true);
        const utterances = await speakText(fallback.reply, agent.voiceStyle);
        if (utterances && utterances.length > 0) {
          const finalUtterance =
            utterances[utterances.length - 1];
          const resetSpeaking = () => setIsSpeaking(false);
          finalUtterance.onend = resetSpeaking;
          finalUtterance.onerror = resetSpeaking;
        } else {
          setIsSpeaking(false);
        }
      } finally {
        setIsProcessing(false);
        setTextPrompt("");
      }
    },
    [agent.id, agent.systemPrompt, agent.tools, agent.voiceStyle, appendConversation, isProcessing],
  );

  const finishServerRecording = useCallback(async () => {
    const recorder = mediaRecorderRef.current;
    const startedAt = recordingStartedAt;

    if (!recorder) {
      usingServerRecorderRef.current = false;
      setRecordingStartedAt(null);
      return;
    }

    await new Promise<void>((resolve) => {
      const cleanup = () => {
        stopMediaStreamTracks(recorder.stream);
        mediaRecorderRef.current = null;
        recordedChunksRef.current = [];
        usingServerRecorderRef.current = false;
        setRecordingStartedAt(null);
      };

      recorder.onstop = async () => {
        const blob = createAudioBlob(
          recordedChunksRef.current,
          recorder.mimeType,
        );
        cleanup();

        if (!blob || blob.size < 512) {
          setRecognitionError(
            "Captured audio was too short. Please try speaking again.",
          );
          resolve();
          return;
        }

        const durationSeconds =
          typeof startedAt === "number"
            ? (Date.now() - startedAt) / 1000
            : undefined;

        if (
          durationSeconds &&
          durationSeconds > TRANSCRIPTION_MAX_DURATION_SECONDS
        ) {
          setRecognitionError(
            `Audio exceeded the ${TRANSCRIPTION_MAX_DURATION_SECONDS}-second limit. Falling back to browser speech recognition for future turns.`,
          );
          setTranscriptionStrategy("browser");
          setTranscriptionNotice("Using browser speech recognition instead.");
          resolve();
          return;
        }

        setIsTranscribing(true);
        setTranscriptionNotice("Transcribing audio…");
        const result = await transcribeAudioBlob(blob, {
          durationSeconds,
        });
        setIsTranscribing(false);
        setTranscriptionNotice(null);

        if (result.text && result.text.trim().length > 0) {
          await sendPrompt(result.text);
        } else {
          const message =
            result.error ??
            "Transcription did not return any text. Please try again.";
          setRecognitionError(message);
          if (result.fallback) {
            setTranscriptionStrategy("browser");
            setTranscriptionNotice("Using browser speech recognition instead.");
          }
        }
        resolve();
      };

      recorder.onerror = (event) => {
        console.warn("MediaRecorder encountered an error", event);
        cleanup();
        setRecognitionError(
          "Recording ended unexpectedly. Switching to browser speech recognition.",
        );
        setTranscriptionStrategy("browser");
        resolve();
      };

      try {
        recorder.stop();
      } catch (error) {
        console.warn("MediaRecorder stop failed", error);
        cleanup();
        resolve();
      }
    });
  }, [
    recordingStartedAt,
    sendPrompt,
    setRecognitionError,
    setTranscriptionStrategy,
    stopMediaStreamTracks,
    setIsTranscribing,
    setTranscriptionNotice,
  ]);

  const stopListening = useCallback(async () => {
    setIsListening(false);
    setInterimTranscript("");

    if (usingServerRecorderRef.current) {
      await finishServerRecording();
      return;
    }

    const recognition = recognitionRef.current;
    if (recognition) {
      recognition.onresult = null;
      recognition.onerror = null;
      recognition.onend = null;
      recognition.stop();
      recognitionRef.current = null;
    }
  }, [finishServerRecording]);

  const startListening = useCallback(async () => {
    if (isListening) {
      return;
    }

    setRecognitionError(null);
    setTranscriptionNotice(null);

    setIsRequestingMic(true);
    const permission = await ensureMicrophonePermission();
    setMicPermission(permission.state);
    setIsRequestingMic(false);

    if (permission.state === "unsupported") {
      setRecognitionError(
        "Microphone capture is not supported in this browser. Use the text input below instead.",
      );
      return;
    }

    if (permission.state === "denied") {
      setRecognitionError(
        permission.error ??
          "Microphone permission denied. Enable it in your browser privacy settings or use text input.",
      );
      return;
    }

    if (
      transcriptionStrategy === "server" &&
      SERVER_TRANSCRIPTION_ENABLED
    ) {
      const started = await startServerRecording();
      if (started) {
        setIsListening(true);
        setRecordingStartedAt(Date.now());
        setTranscriptionNotice("Capturing high-accuracy audio…");
        return;
      }

      setTranscriptionStrategy("browser");
      setTranscriptionNotice("Using browser speech recognition instead.");
    }

    const recognition = getSpeechRecognition();
    if (!recognition) {
      setRecognitionError(
        "Speech recognition is not supported in this browser. Use the text input below instead.",
      );
      return;
    }

    recognitionRef.current = recognition;
    setInterimTranscript("");

    recognition.lang = "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;

    let finalTranscript = "";

    recognition.onresult = (event) => {
      const index = event.results.length - 1;
      const result = index >= 0 ? event.results.item(index) : null;
      if (!result) {
        return;
      }
      const transcript = result[0]?.transcript ?? "";
      if (result.isFinal) {
        finalTranscript = transcript;
        setInterimTranscript("");
      } else {
        setInterimTranscript(transcript);
      }
    };

    recognition.onerror = (event) => {
      console.warn("Speech recognition error", event.error);
      setRecognitionError(
        "Microphone input failed. Please try again or use text input instead.",
      );
      void stopListening();
    };

    recognition.onend = () => {
      setIsListening(false);
      recognitionRef.current = null;
      if (finalTranscript) {
        void sendPrompt(finalTranscript);
      }
    };

    setIsListening(true);
    recognition.start();
  }, [
    isListening,
    sendPrompt,
    startServerRecording,
    stopListening,
    transcriptionStrategy,
    setTranscriptionStrategy,
  ]);

  useEffect(() => {
    return () => {
      void stopListening();
      abortControllerRef.current?.abort();
    };
  }, [stopListening]);

  return (
    <Card className="border-border/60">
      <CardHeader className="space-y-2">
        <CardTitle className="flex items-center justify-between gap-3 text-base sm:text-lg">
          <span>Voice chat with {agent.name}</span>
          {showToolBadges && hasHydrated && (
            <span className="text-xs text-muted-foreground">
              {isSpeechSupported === null
                ? "Checking microphone support…"
                : isSpeechSupported
                  ? micPermission === "granted"
                    ? "Microphone ready"
                    : "Microphone permission required"
                  : "Speech recognition unavailable"}
            </span>
          )}
        </CardTitle>
        {recognitionError ? (
          <p className="text-sm text-destructive">{recognitionError}</p>
        ) : null}
        {apiError ? <p className="text-sm text-destructive">{apiError}</p> : null}
      </CardHeader>

      <CardContent className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <Button
            aria-pressed={isListening}
            className={cn(isListening ? "bg-destructive hover:bg-destructive/90" : "")}
            disabled={
              isProcessing ||
              isRequestingMic ||
              (!SERVER_TRANSCRIPTION_ENABLED && isSpeechSupported === false)
            }
            onClick={() => {
              if (isListening) {
                void stopListening();
              } else {
                void startListening();
              }
            }}
            type="button"
            variant={isListening ? "destructive" : "default"}
          >
            {isListening ? <PauseCircle className="mr-2 size-4" /> : <Mic className="mr-2 size-4" />}
            {isListening ? "Stop listening" : isRequestingMic ? "Requesting access…" : "Start voice capture"}
          </Button>

          <div
            className={cn(
              "flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium transition-colors",
              isListening
                ? "bg-primary/10 text-primary"
                : "bg-muted text-muted-foreground",
            )}
          >
            {isListening || isRequestingMic ? (
              <>
                <Loader2 className="size-3 animate-spin" />
                {isRequestingMic ? "Requesting..." : "Listening..."}
              </>
            ) : (
              <>
                <Volume2 className="size-3" />
                Ready
              </>
            )}
          </div>

          <div
            className={cn(
              "ml-auto flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium",
              isSpeaking ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
            )}
          >
            {isSpeaking ? <Volume2 className="size-3 animate-pulse" /> : <VolumeX className="size-3" />}
            {isSpeaking ? "Speaking" : "Silent"}
          </div>
        </div>

        {transcriptionNotice ? (
          <p className="text-xs text-muted-foreground">{transcriptionNotice}</p>
        ) : null}
        {isTranscribing ? (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="size-3 animate-spin" />
            Transcribing audio…
          </p>
        ) : null}

        {interimTranscript ? (
          <div className="rounded-md border border-dashed border-primary/50 bg-primary/5 p-3 text-sm text-primary">
            {interimTranscript}
          </div>
        ) : null}

        <section
          aria-live="polite"
          className="h-[320px] overflow-y-auto rounded-lg border border-border/60 bg-muted/30 p-4"
        >
          {messages.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Start a conversation using your microphone or by typing below. Every turn will be logged for this agent.
            </p>
          ) : (
            <ul className="space-y-4">
              {messages.map((message) => (
                <li
                  key={message.id}
                  className={cn(
                    "flex flex-col gap-1 rounded-lg border border-border/40 bg-background/90 p-3 shadow-sm",
                    message.role === "assistant"
                      ? "ml-auto max-w-[85%] border-primary/30 bg-primary/5"
                      : "mr-auto max-w-[85%]",
                  )}
                >
                  <div className="flex items-center justify-between text-xs uppercase text-muted-foreground">
                    <span>{message.role === "assistant" ? agent.name : "You"}</span>
                    <time dateTime={message.createdAt}>
                      {new Date(message.createdAt).toLocaleTimeString()}
                    </time>
                  </div>
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {message.content}
                  </p>
                  {showToolBadges && message.role === "assistant" && message.toolUsed ? (
                    <Badge variant="secondary" className="w-fit text-[10px] uppercase tracking-wide">
                      Tool · {message.toolUsed}
                    </Badge>
                  ) : null}
                  {message.role === "assistant" && message.toolExecution ? (
                    <div className="mt-2 space-y-1 rounded-md border border-border/30 bg-muted/20 p-2 text-xs text-muted-foreground">
                      <p className="font-medium text-foreground">
                        Tool outcome · {message.toolExecution.status}
                      </p>
                      <p className="text-foreground">{message.toolExecution.summary}</p>
                      {message.toolExecution.data ? (
                        <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words text-[11px] text-foreground/80">
                          {JSON.stringify(message.toolExecution.data, null, 2)}
                        </pre>
                      ) : null}
                      {message.toolExecution.error ? (
                        <p className="text-destructive">{message.toolExecution.error}</p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>

      <CardFooter className="flex flex-col gap-3">
        <Textarea
          aria-label="Send a message to the agent"
          autoComplete="off"
          autoCorrect="on"
          disabled={isProcessing}
          onChange={(event) => setTextPrompt(event.target.value)}
          onKeyDown={(event) => {
            if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
              event.preventDefault();
              void sendPrompt(textPrompt);
            }
          }}
          placeholder="Type a message for the agent and press Ctrl+Enter to send."
          value={textPrompt}
        />
        <div className="flex w-full items-center justify-between text-xs text-muted-foreground">
          <span>Every exchange is saved to Supabase so you can review it later.</span>
          <Button disabled={isProcessing || textPrompt.trim() === ""} onClick={() => void sendPrompt(textPrompt)} size="sm">
            {isProcessing ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Processing...
              </>
            ) : (
              <>
                <Send className="mr-2 size-4" />
                Send
              </>
            )}
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
};


