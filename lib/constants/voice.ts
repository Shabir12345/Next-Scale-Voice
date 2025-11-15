export const VOICE_STYLE_PRESETS = [
  {
    id: "neutral",
    label: "Neutral",
    description: "Balanced delivery suitable for most conversations.",
    pitch: 1,
    rate: 1,
    volume: 0.7,
  },
  {
    id: "calm",
    label: "Calm",
    description: "Steady, reassuring tone for support interactions.",
    pitch: 0.85,
    rate: 0.85,
    volume: 0.5,
  },
  {
    id: "excited",
    label: "Excited",
    description: "Energetic tone for announcements and sales flows.",
    pitch: 1.2,
    rate: 1.25,
    volume: 0.85,
  },
] as const;

