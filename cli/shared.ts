import { readFileSync } from "node:fs";
import path from "node:path";
import { DIAGRAM_PRESETS } from "../src/engine/layout";
import type { Locale } from "../src/engine/schema";
import type { DiagramTheme } from "../src/engine/themes";
import type { PresetName } from "../src/engine/validate";

export type OutputFormat = "svg" | "png" | "webp";

export interface ParsedArgs {
  positional: string[];
  flags: Map<string, string | boolean>;
}

export function parseCliArgs(argv: readonly string[]): ParsedArgs {
  const positional: string[] = [];
  const flags = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    if (eq !== -1) {
      flags.set(arg.slice(2, eq), arg.slice(eq + 1));
      continue;
    }
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) {
      flags.set(key, next);
      i++;
    } else {
      flags.set(key, true);
    }
  }
  return { positional, flags };
}

export function strFlag(flags: Map<string, string | boolean>, key: string): string | undefined {
  const val = flags.get(key);
  return typeof val === "string" ? val : undefined;
}

export function boolFlag(flags: Map<string, string | boolean>, key: string): boolean {
  const val = flags.get(key);
  return val === true || val === "true";
}

export function parseLocales(raw: string | undefined, fallback: readonly Locale[] = ["en", "id"]): Locale[] {
  if (!raw) return [...fallback];
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of items) {
    if (item !== "en" && item !== "id") {
      throw new Error(`Unsupported locale "${item}". Expected "en" or "id".`);
    }
  }
  return items as Locale[];
}

export function parsePresets(raw: string | undefined, defaultPresets: readonly PresetName[]): PresetName[] {
  if (!raw) return [...defaultPresets];
  const valid = new Set(Object.keys(DIAGRAM_PRESETS));
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of items) {
    if (!valid.has(item)) {
      throw new Error(`Unknown preset "${item}". Valid presets: ${[...valid].join(", ")}`);
    }
  }
  return items as PresetName[];
}

export function parseThemes(raw: string | undefined, fallback: readonly DiagramTheme[] = ["dark", "light"]): DiagramTheme[] {
  if (!raw) return [...fallback];
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of items) {
    if (item !== "dark" && item !== "light") {
      throw new Error(`Unsupported theme "${item}". Expected "dark" or "light".`);
    }
  }
  return items as DiagramTheme[];
}

export function parseFormats(
  raw: string | undefined,
  fallback: readonly OutputFormat[] = ["svg", "png", "webp"],
): OutputFormat[] {
  if (!raw) return [...fallback];
  const items = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const item of items) {
    if (item !== "svg" && item !== "png" && item !== "webp") {
      throw new Error(`Unsupported format "${item}". Expected "svg", "png", or "webp".`);
    }
  }
  return items as OutputFormat[];
}

export function sanitizeSlug(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "diagram"
  );
}

export function loadArchitectureInput(filePath: string, diagramPath?: string): unknown {
  const abs = path.resolve(filePath);
  const raw = JSON.parse(readFileSync(abs, "utf8")) as Record<string, unknown>;
  if (diagramPath) {
    const parts = diagramPath.split(".");
    let cur: unknown = raw;
    for (const part of parts) {
      if (cur && typeof cur === "object" && part in (cur as Record<string, unknown>)) {
        cur = (cur as Record<string, unknown>)[part];
      } else {
        throw new Error(`Diagram path "${diagramPath}" not found in ${abs}`);
      }
    }
    return cur;
  }
  if (raw && typeof raw === "object" && "architecture" in raw && !("nodes" in raw)) {
    return raw.architecture;
  }
  return raw;
}
