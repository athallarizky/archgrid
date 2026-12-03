import { layoutCost } from "./layout";
import type { Architecture, Locale } from "./schema";
import { validateArchitecture, type PresetName, type ValidationReport } from "./validate";

export interface OptimizeOptions {
  presets?: readonly PresetName[];
  locales?: readonly Locale[];
  maxPasses?: number;
}

export interface OptimizeResult {
  architecture: Architecture;
  changed: boolean;
  passes: number;
  before: ValidationReport;
  after: ValidationReport;
}

interface Score {
  crossings: number;
  errors: number;
  secondary: number;
  report: ValidationReport;
}

function evaluate(arch: Architecture, presets: readonly PresetName[], locales: readonly Locale[]): Score {
  const report = validateArchitecture(arch, { presets, locales });
  let crossings = 0;
  let errors = report.schemaErrors.length;
  let secondary = 0;
  for (const c of report.checks) {
    crossings += c.crossings;
    errors += c.errors.length;
    secondary += layoutCost(c.layout);
  }
  return { crossings, errors, secondary, report };
}

function isStrictlyBetter(next: Score, cur: Score): boolean {
  if (next.crossings !== cur.crossings) return next.crossings < cur.crossings;
  if (next.errors !== cur.errors) return next.errors < cur.errors;
  return next.secondary < cur.secondary - 0.05;
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) =>
    permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]),
  );
}

function assignOrder(arch: Architecture, layer: number, orderedIds: string[], rows?: number[]): Architecture {
  const next = structuredClone(arch);
  const byId = new Map(next.nodes.map((n) => [n.id, n]));
  orderedIds.forEach((id, idx) => {
    const node = byId.get(id);
    if (node && node.layer === layer) {
      node.row = rows ? rows[idx] : idx;
    }
  });
  return next;
}

function barycenterOrder(arch: Architecture, layer: number, direction: "fromPrev" | "fromNext" | "both"): string[] {
  const layerNodes = arch.nodes.filter((n) => n.layer === layer);
  const nodeMap = new Map(arch.nodes.map((n) => [n.id, n]));
  const scored = layerNodes.map((n) => {
    const neighborRows: number[] = [];
    for (const e of arch.edges) {
      if (e.from === n.id) {
        const target = nodeMap.get(e.to);
        if (target && (direction === "both" || (direction === "fromNext" && target.layer > layer) || (direction === "fromPrev" && target.layer < layer))) {
          neighborRows.push(target.row);
        }
      }
      if (e.to === n.id) {
        const source = nodeMap.get(e.from);
        if (source && (direction === "both" || (direction === "fromPrev" && source.layer < layer) || (direction === "fromNext" && source.layer > layer))) {
          neighborRows.push(source.row);
        }
      }
    }
    const avg = neighborRows.length > 0 ? neighborRows.reduce((a, b) => a + b, 0) / neighborRows.length : n.row;
    return { id: n.id, avg, row: n.row };
  });
  return scored.sort((a, b) => a.avg - b.avg || a.row - b.row).map((x) => x.id);
}

/**
 * Searches node row assignments within each layer (preserving authored layers) to eliminate edge crossings
 * and layout errors across the requested presets and locales.
 */
export function optimizeArchitecture(input: Architecture, options: OptimizeOptions = {}): OptimizeResult {
  const presets = options.presets ?? (["wide", "column", "phone"] as const);
  const locales = options.locales ?? (["en", "id"] as const);
  const maxPasses = options.maxPasses ?? 4;

  const beforeScore = evaluate(input, presets, locales);
  if (beforeScore.crossings === 0 && beforeScore.errors === 0) {
    return {
      architecture: structuredClone(input),
      changed: false,
      passes: 0,
      before: beforeScore.report,
      after: beforeScore.report,
    };
  }

  let bestArch = structuredClone(input);
  let bestScore = beforeScore;
  const layers = [...new Set(bestArch.nodes.map((n) => n.layer))].sort((a, b) => a - b);

  let passes = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    passes = pass + 1;
    let improved = false;

    for (const layer of layers) {
      const nodesInLayer = bestArch.nodes.filter((n) => n.layer === layer).sort((a, b) => a.row - b.row);
      if (nodesInLayer.length <= 1) continue;

      const currentIds = nodesInLayer.map((n) => n.id);
      const currentRows = nodesInLayer.map((n) => n.row);

      // 1. Try barycenter orderings (both preserving current row slots and compact 0..n-1)
      const candidates: { ids: string[]; rows?: number[] }[] = [
        { ids: currentIds },
        { ids: barycenterOrder(bestArch, layer, "fromPrev"), rows: currentRows },
        { ids: barycenterOrder(bestArch, layer, "fromPrev") },
        { ids: barycenterOrder(bestArch, layer, "fromNext"), rows: currentRows },
        { ids: barycenterOrder(bestArch, layer, "fromNext") },
        { ids: barycenterOrder(bestArch, layer, "both"), rows: currentRows },
        { ids: barycenterOrder(bestArch, layer, "both") },
      ];

      // 2. For small layers (<= 5), evaluate all permutations; for larger layers, evaluate pairwise swaps
      if (currentIds.length <= 5) {
        for (const perm of permutations(currentIds)) {
          candidates.push({ ids: perm, rows: currentRows });
          candidates.push({ ids: perm });
        }
      } else {
        for (let i = 0; i < currentIds.length; i++) {
          for (let j = i + 1; j < currentIds.length; j++) {
            const swapped = [...currentIds];
            [swapped[i], swapped[j]] = [swapped[j], swapped[i]];
            candidates.push({ ids: swapped, rows: currentRows });
            candidates.push({ ids: swapped });
          }
        }
      }

      // 3. Also try shifting individual nodes into sparse row slots (up to maxRow + 1) to relieve wide crossings
      const maxRow = Math.max(...currentRows, nodesInLayer.length);
      if (nodesInLayer.length <= 4 && maxRow <= 4) {
        for (let idx = 0; idx < currentIds.length; idx++) {
          for (let r = 0; r <= maxRow + 1; r++) {
            if (currentRows.includes(r)) continue;
            const shifted = [...currentRows];
            shifted[idx] = r;
            const paired = currentIds
              .map((id, k) => ({ id, row: shifted[k] }))
              .sort((a, b) => a.row - b.row);
            candidates.push({ ids: paired.map((p) => p.id), rows: paired.map((p) => p.row) });
          }
        }
      }

      const seen = new Set<string>();
      for (const cand of candidates) {
        const key = `${cand.ids.join(",")}|${cand.rows?.join(",") ?? "compact"}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const trial = assignOrder(bestArch, layer, cand.ids, cand.rows);
        const score = evaluate(trial, presets, locales);
        if (isStrictlyBetter(score, bestScore)) {
          bestArch = trial;
          bestScore = score;
          improved = true;
          if (bestScore.crossings === 0 && bestScore.errors === 0) break;
        }
      }
      if (bestScore.crossings === 0 && bestScore.errors === 0) break;
    }

    if (!improved || (bestScore.crossings === 0 && bestScore.errors === 0)) break;
  }

  return {
    architecture: bestArch,
    changed: JSON.stringify(bestArch) !== JSON.stringify(input),
    passes,
    before: beforeScore.report,
    after: bestScore.report,
  };
}
