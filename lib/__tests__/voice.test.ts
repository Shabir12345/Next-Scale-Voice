import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buildOfflineAssistantResponse,
  DEFAULT_VOICE_STYLE,
  getSpeechRecognition,
  mapVoiceStyleFromRecord,
  speakText,
  transcribeAudioBlob,
} from "@/lib/voice";

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognition;
    webkitSpeechRecognition?: new () => SpeechRecognition;
    speechSynthesis?: {
      cancel: () => void;
      getVoices: () => SpeechSynthesisVoice[];
      onvoiceschanged: ((this: SpeechSynthesis, ev: Event) => any) | null;
      speak: (utterance: SpeechSynthesisUtterance) => void;
    };
  }

  interface SpeechSynthesisUtteranceConstructor {
    new (text: string): SpeechSynthesisUtterance;
  }

  var SpeechSynthesisUtterance: SpeechSynthesisUtteranceConstructor;
}

describe("voice utilities", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    delete (window as Record<string, unknown>).SpeechRecognition;
    delete (window as Record<string, unknown>).webkitSpeechRecognition;
    delete (window as Record<string, unknown>).speechSynthesis;
    // @ts-expect-error - cleanup test global
    delete globalThis.SpeechSynthesisUtterance;
  });

  it("returns null when speech recognition is unavailable", () => {
    expect(getSpeechRecognition()).toBeNull();
  });

  it("creates a speech recognition instance when available", () => {
    class MockSpeechRecognition implements SpeechRecognition {
      continuous = false;
      grammars = {} as any;
      interimResults = false;
      lang = "en-US";
      maxAlternatives = 1;
      onaudioend = null;
      onaudiostart = null;
      onend = null;
      onerror = null;
      onnomatch = null;
      onresult = null;
      onsoundend = null;
      onsoundstart = null;
      onspeechend = null;
      onspeechstart = null;
      onstart = null;
      abort = vi.fn();
      start = vi.fn();
      stop = vi.fn();
      addEventListener = vi.fn();
      removeEventListener = vi.fn();
      dispatchEvent = vi.fn(() => true);
    }

    window.SpeechRecognition = MockSpeechRecognition as unknown as typeof window.SpeechRecognition;

    const instance = getSpeechRecognition();
    expect(instance).toBeInstanceOf(MockSpeechRecognition);
  });

  it("speaks text using browser synthesis when available", async () => {
    const speakMock = vi.fn();
    const cancelMock = vi.fn();
    const voices: SpeechSynthesisVoice[] = [
      {
        default: true,
        lang: "en-US",
        localService: true,
        name: "Test Female",
        voiceURI: "test-female",
      },
    ];
    window.speechSynthesis = {
      cancel: cancelMock,
      getVoices: () => voices,
      onvoiceschanged: null,
      speak: speakMock,
    };

    class MockSpeechSynthesisUtterance {
      text: string;
      pitch = 1;
      rate = 1;
      volume = 1;
      lang = "en-US";
      voice: SpeechSynthesisVoice | null = null;
      onend: (() => void) | null = null;
      onerror: (() => void) | null = null;
      constructor(text: string) {
        this.text = text;
      }
    }

    // @ts-expect-error - assign test-only global
    globalThis.SpeechSynthesisUtterance = MockSpeechSynthesisUtterance;

    const utterances = await speakText("Hello world!", {
      pitch: 1.2,
      rate: 0.9,
      volume: 0.8,
      gender: "female",
    });

    expect(utterances).toBeTruthy();
    expect(cancelMock).toHaveBeenCalledTimes(1);
    expect(speakMock).toHaveBeenCalledTimes(1);
    const firstUtterance = utterances?.[0] as MockSpeechSynthesisUtterance;
    expect(firstUtterance.pitch).not.toBe(0);
    expect(firstUtterance.voice?.name).toBe("Test Female");
  });

  it("maps stored voice style safely", () => {
    expect(mapVoiceStyleFromRecord(null)).toEqual(DEFAULT_VOICE_STYLE);
    expect(
      mapVoiceStyleFromRecord({
        tone: "calm",
        pitch: 0.9,
        rate: 0.95,
        volume: 0.6,
      }),
    ).toEqual({
      ...DEFAULT_VOICE_STYLE,
      tone: "calm",
      pitch: 0.9,
      rate: 0.95,
      volume: 0.6,
    });
    expect(
      mapVoiceStyleFromRecord({
        tone: 123,
      } as unknown as Record<string, unknown>),
    ).toEqual(DEFAULT_VOICE_STYLE);
  });

  it("builds an offline assistant response with tool detection", () => {
    const simple = buildOfflineAssistantResponse("Hello there");
    expect(simple.toolUsed).toBeNull();
    expect(simple.reply).toContain("Hello there");

    const withTool = buildOfflineAssistantResponse("Can you schedule a meeting tomorrow?");
    expect(withTool.toolUsed).toBe("calendar");
    expect(withTool.reply).toContain("Mock calendar");
    expect(withTool.toolNote).toBeTruthy();
  });

  it("falls back gracefully when server transcription is disabled", async () => {
    const blob = new Blob(["audio"]);
    const result = await transcribeAudioBlob(blob);
    expect(result.fallback).toBe(true);
    expect(result.text).toBeNull();
    expect(result.error).toBeDefined();
  });
});


