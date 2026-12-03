import voiceAi from "../../examples/voice-ai-contact-center.json";
import migration from "../../examples/aria-acs-to-livekit.json";
import keyless from "../../examples/keyless-azure.json";
import type { Architecture } from "../engine/schema";

export interface DiagramEntry {
  id: string;
  label: string;
  source: string;
  data: Architecture;
}

export const BUILTIN_EXAMPLES: DiagramEntry[] = [
  {
    id: "examples:voice-ai-contact-center",
    label: "examples/voice-ai-contact-center",
    source: "examples",
    data: voiceAi as Architecture,
  },
  {
    id: "examples:aria-acs-to-livekit",
    label: "examples/aria-acs-to-livekit",
    source: "examples",
    data: migration as Architecture,
  },
  {
    id: "examples:keyless-azure",
    label: "examples/keyless-azure",
    source: "examples",
    data: keyless as Architecture,
  },
];
