import { redirect } from "next/navigation";
import { VoiceChat } from "@/components/voice/voice-chat";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import {
  demoClientSession,
  getDemoAgent,
} from "@/lib/demo/client";
import type { VoiceStyle } from "@/lib/voice";

const mapVoiceStyle = (voiceStyle: Record<string, unknown> | null): VoiceStyle | null => {
  if (!voiceStyle) return null;

  const tone = typeof voiceStyle.tone === "string" ? voiceStyle.tone : undefined;
  const pitch = typeof voiceStyle.pitch === "number" ? voiceStyle.pitch : undefined;
  const rate = typeof voiceStyle.rate === "number" ? voiceStyle.rate : undefined;
  const volume = typeof voiceStyle.volume === "number" ? voiceStyle.volume : undefined;
  const gender =
    voiceStyle.gender === "female" || voiceStyle.gender === "male" || voiceStyle.gender === "neutral"
      ? (voiceStyle.gender as VoiceStyle["gender"])
      : undefined;
  const voiceId = typeof voiceStyle.voiceId === "string" ? voiceStyle.voiceId : undefined;
  const language = typeof voiceStyle.language === "string" ? voiceStyle.language : undefined;

  return {
    tone,
    pitch,
    rate,
    volume,
    gender,
    voiceId,
    language,
  };
};

export default async function ClientVoiceWorkspacePage() {
  const supabase = env.SUPABASE_CONFIGURED ? await getSupabaseServerClient() : null;
  let user: { id: string } | null = null;

  if (supabase) {
    const {
      data: { user: supabaseUser },
    } = await supabase.auth.getUser();
    user = supabaseUser;
  } else {
    user = demoClientSession.user;
  }

  if (!user) {
    redirect("/login");
  }

  let agent: { id: string; name: string; system_prompt: string; voice_style: Record<string, unknown> | null; tools: unknown } | null =
    null;
  if (supabase) {
    const { data } = await supabase
      .from("agents")
      .select("*")
      .eq("client_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    agent = data ?? null;
  } else {
    agent = getDemoAgent();
  }

  if (!agent) {
    redirect("/dashboard/client");
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base sm:text-lg">
            Real-time voice session for {agent.name}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            The MVP voice experience uses your browser&apos;s built-in Web Speech API for both speech-to-text and
            text-to-speech. Spoken queries are sent to our secured `/api/llm` endpoint, which calls OpenAI on
            the server so your API key never touches the browser. If the cloud model is unavailable, we fall
            back to a deterministic mock response.
          </p>
          <p>
            Press the microphone button or type a message to interact with the agent. All exchanges are logged
            instantly to Supabase so your team can audit them.
          </p>
        </CardContent>
      </Card>

      <VoiceChat
        agent={{
          id: agent.id,
          name: agent.name,
          systemPrompt: agent.system_prompt,
          voiceStyle: mapVoiceStyle(agent.voice_style as Record<string, unknown> | null),
          tools: Array.isArray(agent.tools) ? agent.tools : null,
        }}
      />
    </div>
  );
}


