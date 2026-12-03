import {
  DIAGRAM_PRESETS,
  PAD,
  edgeCrossings,
  groupLabelBox,
  layoutArchitecture,
  monoWidth,
  rectsOverlap,
  segmentHits,
  textWidth,
  type DiagramLayout,
  type Rect,
} from "./layout";
import { ArchitectureSchema, type Architecture, type Locale } from "./schema";
import { diagramTexts, resolveArchitecture, type ResolvedArchitecture } from "./text";

export type PresetName = keyof typeof DIAGRAM_PRESETS;

export interface LayoutCheckResult {
  preset: PresetName;
  locale: Locale;
  width: number;
  height: number;
  crossings: number;
  edgeLength: number;
  quality: DiagramLayout["quality"];
  errors: string[];
  layout: DiagramLayout;
}

export interface ValidationReport {
  ok: boolean;
  zeroCrossings: boolean;
  schemaErrors: string[];
  checks: LayoutCheckResult[];
}

const onBorder = ([x, y]: readonly [number, number], r: Rect) =>
  ((Math.abs(x - r.x) < 0.5 || Math.abs(x - r.x - r.w) < 0.5) && y >= r.y - 0.5 && y <= r.y + r.h + 0.5) ||
  ((Math.abs(y - r.y) < 0.5 || Math.abs(y - r.y - r.h) < 0.5) && x >= r.x - 0.5 && x <= r.x + r.w + 0.5);

export function checkSoundness(
  name: string,
  arch: ResolvedArchitecture,
  layout: DiagramLayout,
): string[] {
  const errors: string[] = [];
  const byId = new Map(layout.nodes.map((n) => [n.id, n]));

  if (layout.nodes.length !== arch.nodes.length) {
    errors.push(`${name}: node count mismatch (${layout.nodes.length} vs ${arch.nodes.length})`);
  }

  for (let i = 0; i < layout.nodes.length; i++) {
    for (let j = i + 1; j < layout.nodes.length; j++) {
      if (rectsOverlap(layout.nodes[i], layout.nodes[j])) {
        errors.push(`${name}: node "${layout.nodes[i].id}" overlaps "${layout.nodes[j].id}"`);
      }
    }
  }

  const labels: Rect[] = [];
  arch.edges.forEach((e, i) => {
    const edge = layout.edges[i];
    const pts = edge.points;
    const fromBox = byId.get(e.from);
    const toBox = byId.get(e.to);
    if (!fromBox || !onBorder(pts[0], fromBox)) {
      errors.push(`${name}: edge ${e.from} -> ${e.to} does not start on source border`);
    }
    if (!toBox || !onBorder(pts[pts.length - 1], toBox)) {
      errors.push(`${name}: edge ${e.from} -> ${e.to} does not end on target border`);
    }
    for (let k = 1; k < pts.length; k++) {
      const [ax, ay] = pts[k - 1];
      const [bx, by] = pts[k];
      if (Math.abs(ax - bx) >= 0.01 && Math.abs(ay - by) >= 0.01) {
        errors.push(`${name}: edge ${e.from} -> ${e.to} has a non-orthogonal segment`);
      }
    }
    if (Boolean(edge.label) !== Boolean(e.label)) {
      errors.push(`${name}: label presence mismatch for ${e.from} -> ${e.to}`);
    }
    if (edge.label) {
      for (const n of layout.nodes) {
        if (rectsOverlap(edge.label, n)) {
          errors.push(`${name}: label "${edge.label.lines.join(" ")}" covers node "${n.id}"`);
        }
      }
      for (const l of labels) {
        if (rectsOverlap(edge.label, l)) {
          errors.push(`${name}: label "${edge.label.lines.join(" ")}" covers another label`);
        }
      }
      if (edge.label.x < 0 || edge.label.x + edge.label.w > layout.width) {
        errors.push(`${name}: label "${edge.label.lines.join(" ")}" extends past canvas width`);
      }
      labels.push(edge.label);
    }
  });

  for (const n of layout.nodes) {
    if (n.x < 0 || n.y < 0 || n.x + n.w > layout.width || n.y + n.h > layout.height) {
      errors.push(`${name}: node "${n.id}" is outside canvas bounds`);
    }
    const inner = n.w - 2 * PAD + 1;
    for (const line of n.label) {
      if (textWidth(line, layout.preset.labelSize, true) > inner) {
        errors.push(`${name}: label line "${line}" overflows node "${n.id}"`);
      }
    }
    for (const line of n.sublabel) {
      if (textWidth(line, layout.preset.subSize) > inner) {
        errors.push(`${name}: sublabel line "${line}" overflows node "${n.id}"`);
      }
    }
  }

  for (const g of layout.groups) {
    if (g.y - layout.preset.kindSize - 6 < 0) {
      errors.push(`${name}: group "${g.label}" name sits outside top canvas bound`);
    }
    const box = groupLabelBox(g, layout.preset.kindSize);
    if (g.labelX < g.x || g.labelX + monoWidth(g.label, layout.preset.kindSize) > g.x + g.w) {
      errors.push(`${name}: group "${g.label}" name overflows its frame`);
    }
    arch.edges.forEach((e, i) => {
      const pts = layout.edges[i].points;
      for (let k = 1; k < pts.length; k++) {
        if (segmentHits(pts[k - 1], pts[k], box)) {
          errors.push(`${name}: edge ${e.from} -> ${e.to} crosses group "${g.label}" name`);
        }
      }
    });
    for (const n of layout.nodes) {
      if (rectsOverlap(box, n)) {
        errors.push(`${name}: group "${g.label}" name covers node "${n.id}"`);
      }
    }
    for (const l of labels) {
      if (rectsOverlap(box, l)) {
        errors.push(`${name}: group "${g.label}" name covers an edge label`);
      }
    }
  }

  if (layout.preset.maxWidth && layout.width > layout.preset.maxWidth) {
    errors.push(`${name}: width ${layout.width} exceeds maxWidth ${layout.preset.maxWidth}`);
  }

  return errors;
}

export function validateArchitecture(
  input: unknown,
  options: { locales?: readonly Locale[]; presets?: readonly PresetName[] } = {},
): ValidationReport {
  const parsed = ArchitectureSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      zeroCrossings: false,
      schemaErrors: parsed.error.issues.map((issue) => `${issue.path.join(".") || "root"}: ${issue.message}`),
      checks: [],
    };
  }

  const arch: Architecture = parsed.data;
  const locales = options.locales ?? (["en", "id"] as const);
  const presets = options.presets ?? (Object.keys(DIAGRAM_PRESETS) as PresetName[]);

  const checks: LayoutCheckResult[] = [];
  for (const locale of locales) {
    const resolved = resolveArchitecture(arch, locale);
    const texts = diagramTexts(locale);
    for (const preset of presets) {
      const layout = layoutArchitecture(resolved, texts, DIAGRAM_PRESETS[preset]);
      const { crossings, length } = edgeCrossings(layout.edges);
      const errors = checkSoundness(`${preset}/${locale}`, resolved, layout);
      checks.push({
        preset,
        locale,
        width: layout.width,
        height: layout.height,
        crossings,
        edgeLength: Math.round(length),
        quality: layout.quality,
        errors,
        layout,
      });
    }
  }

  const ok = checks.every((c) => c.errors.length === 0);
  const zeroCrossings = checks.every((c) => c.crossings === 0);

  return {
    ok,
    zeroCrossings,
    schemaErrors: [],
    checks,
  };
}
