import type { DiagramKind } from "./layout";

export type DiagramTheme = "dark" | "light";

export interface ThemeTokens {
  ink: string;
  ink2: string;
  edge: string;
  card: string;
  cardBorder: string;
  async: string;
  nodeFill: string;
  nodeFillOpacity: number;
  groupStroke: string;
  groupStrokeOpacity: number;
  head: number;
  radius: number;
  kind: Record<DiagramKind, { color: string; border: string; opacity: number }>;
}

export const THEME_TOKENS: Record<DiagramTheme, ThemeTokens> = {
  dark: {
    ink: "#f4f4f5",
    ink2: "#a1a1aa",
    edge: "#8b8b94",
    card: "#0b0b12",
    cardBorder: "#27272a",
    async: "#a78bfa",
    nodeFill: "#ffffff",
    nodeFillOpacity: 0.05,
    groupStroke: "#ffffff",
    groupStrokeOpacity: 0.16,
    head: 7,
    radius: 6,
    kind: {
      client: { color: "#22d3ee", border: "#22d3ee", opacity: 0.5 },
      service: { color: "#60a5fa", border: "#ffffff", opacity: 0.16 },
      ai: { color: "#a78bfa", border: "#a78bfa", opacity: 0.5 },
      data: { color: "#34d399", border: "#34d399", opacity: 0.45 },
      human: { color: "#fbbf24", border: "#fbbf24", opacity: 0.45 },
      external: { color: "#e5e7eb", border: "#ffffff", opacity: 0.16 },
    },
  },
  light: {
    ink: "#09090b",
    ink2: "#52525b",
    edge: "#71717a",
    card: "#ffffff",
    cardBorder: "#e4e4e7",
    async: "#7c3aed",
    nodeFill: "#f8fafc",
    nodeFillOpacity: 1,
    groupStroke: "#09090b",
    groupStrokeOpacity: 0.18,
    head: 7,
    radius: 6,
    kind: {
      client: { color: "#0e7490", border: "#06b6d4", opacity: 0.65 },
      service: { color: "#1d4ed8", border: "#94a3b8", opacity: 0.7 },
      ai: { color: "#6d28d9", border: "#8b5cf6", opacity: 0.65 },
      data: { color: "#047857", border: "#10b981", opacity: 0.65 },
      human: { color: "#b45309", border: "#f59e0b", opacity: 0.65 },
      external: { color: "#3f3f46", border: "#a1a1aa", opacity: 0.7 },
    },
  },
};
