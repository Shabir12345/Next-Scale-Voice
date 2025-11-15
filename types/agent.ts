import type { Database } from "./database";
import type { OpenAiTool } from "@/lib/schemas/tool";

export type VoiceStyleConfig = {
  tone: "neutral" | "calm" | "excited";
  pitch: number;
  rate: number;
  volume: number;
};

export type AgentRow = Database["public"]["Tables"]["agents"]["Row"];
export type AgentInsert = Database["public"]["Tables"]["agents"]["Insert"];
export type AgentUpdate = Database["public"]["Tables"]["agents"]["Update"];

export type ToolConfig = OpenAiTool;

