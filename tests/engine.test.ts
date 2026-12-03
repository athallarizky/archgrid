import { describe, expect, it } from "vitest";
import { rasterizeSvg } from "../cli/raster";
import keyless from "../examples/keyless-azure.json";
import migration from "../examples/aria-acs-to-livekit.json";
import voiceAi from "../examples/voice-ai-contact-center.json";
import { arrowHead, edgePath } from "../src/engine/DiagramSvg";
import { assignGrid, DIAGRAM_PRESETS, drawnDiagram, edgeCrossings, layoutArchitecture, wrapText } from "../src/engine/layout";
import { optimizeArchitecture } from "../src/engine/optimize";
import { ArchitectureSchema, type Architecture } from "../src/engine/schema";
import { serializeDiagramSvg } from "../src/engine/serializeSvg";
import { DIAGRAM_WORDS, diagramSummary, diagramTexts, resolveArchitecture, type ResolvedArchitecture } from "../src/engine/text";
import { validateArchitecture } from "../src/engine/validate";

const EXAMPLES: [string, Architecture][] = [
  ["voice-ai-contact-center", voiceAi as Architecture],
  ["aria-acs-to-livekit", migration as Architecture],
  ["keyless-azure", keyless as Architecture],
];

describe("archgrid diagram engine", () => {
  it("wraps by measured width and keeps long words intact", () => {
    expect(wrapText("Agent Framework YAML agents", 120, 13, true)).toEqual(["Agent Framework", "YAML agents"]);
    expect(wrapText("Supercalifragilistic", 40, 12)).toEqual(["Supercalifragilistic"]);
    expect(wrapText("Microsoft-Decision-1", 100, 13, true)).toEqual(["Microsoft-", "Decision-1"]);
  });

  it("keeps authored grid in wide mode and packs layers in phone mode", () => {
    const arch: ResolvedArchitecture = {
      nodes: [
        { id: "a", label: "A", layer: 0, row: 0, kind: "client" },
        { id: "b", label: "B", layer: 1, row: 0, kind: "service" },
        { id: "c", label: "C", layer: 1, row: 2, kind: "data" },
        { id: "d", label: "D", layer: 1, row: 3, kind: "ai" },
      ],
      edges: [],
    };
    expect(Object.fromEntries(assignGrid(arch, DIAGRAM_PRESETS.wide))).toEqual({
      a: { band: 0, slot: 0 },
      b: { band: 1, slot: 0 },
      c: { band: 1, slot: 2 },
      d: { band: 1, slot: 3 },
    });
    expect(Object.fromEntries(assignGrid(arch, DIAGRAM_PRESETS.phone))).toEqual({
      a: { band: 0, slot: 0.5 },
      b: { band: 1, slot: 0 },
      c: { band: 1, slot: 1 },
      d: { band: 2, slot: 0.5 },
    });
  });

  it("draws rounded orthogonal paths and arrowheads", () => {
    expect(edgePath([[0, 0], [20, 0], [20, 20]], [0, 1])).toBe("M0 0L14 0Q20 0 20 6L20 14");
    expect(arrowHead([20, 20], [0, 1])).toBe("M20 20L15.8 13L24.2 13Z");
  });

  it.each(EXAMPLES)("validates %s across all presets and locales with zero crossings", (name, data) => {
    const report = validateArchitecture(data);
    expect(report.schemaErrors, name).toEqual([]);
    expect(report.ok, `${name} soundness`).toBe(true);
    expect(report.zeroCrossings, `${name} crossings`).toBe(true);
    for (const check of report.checks) {
      expect(check.errors).toEqual([]);
      expect(check.crossings).toBe(0);
    }
  });

  it("serializes standalone dark and light SVGs and escapes XML", () => {
    const parsed = ArchitectureSchema.parse(keyless);
    const resolved = resolveArchitecture(parsed, "id");
    const layout = layoutArchitecture(resolved, diagramTexts("id"), DIAGRAM_PRESETS.wide);
    const summary = diagramSummary(resolved, DIAGRAM_WORDS.id);

    const darkSvg = serializeDiagramSvg(drawnDiagram(layout), { theme: "dark", background: "card", title: "A & B <test>" });
    expect(darkSvg).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(darkSvg).toContain("<title>A &amp; B &lt;test&gt;</title>");
    expect(darkSvg).toContain('fill="#0b0b12"');
    expect(darkSvg).toContain("AZURE");

    const lightSvg = serializeDiagramSvg(drawnDiagram(layout), { theme: "light", background: "card" });
    expect(lightSvg).toContain('fill="#ffffff"');
    expect(lightSvg).toContain('stroke="#e4e4e7"');

    const bareSvg = serializeDiagramSvg(drawnDiagram(layout), { background: "transparent" });
    expect(bareSvg).not.toContain('stroke="#27272a"');
    expect(summary).toContain("Diagram arsitektur dengan");
    expect(edgeCrossings(layout.edges).crossings).toBe(0);
  });

  it("rasterizes SVG to 2x PNG and WebP buffers", async () => {
    const parsed = ArchitectureSchema.parse(keyless);
    const resolved = resolveArchitecture(parsed, "en");
    const layout = layoutArchitecture(resolved, diagramTexts("en"), DIAGRAM_PRESETS.wide);
    const svg = serializeDiagramSvg(drawnDiagram(layout), { theme: "dark", background: "card" });
    const raster = await rasterizeSvg(svg, { scale: 2, formats: ["png", "webp"] });

    expect(raster.png?.subarray(0, 4)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    expect(raster.webp?.subarray(0, 4).toString("ascii")).toBe("RIFF");
  });

  it("optimizes a tangled graph (>5 nodes in a layer) down to zero crossings", () => {
    const tangled: Architecture = {
      nodes: [
        { id: "c0", label: "Client 0", layer: 0, row: 0, kind: "client" },
        { id: "c1", label: "Client 1", layer: 0, row: 1, kind: "client" },
        { id: "c2", label: "Client 2", layer: 0, row: 2, kind: "client" },
        { id: "c3", label: "Client 3", layer: 0, row: 3, kind: "client" },
        { id: "c4", label: "Client 4", layer: 0, row: 4, kind: "client" },
        { id: "c5", label: "Client 5", layer: 0, row: 5, kind: "client" },
        { id: "s0", label: "Service 0", layer: 1, row: 2, kind: "service" },
        { id: "s1", label: "Service 1", layer: 1, row: 0, kind: "service" },
        { id: "s2", label: "Service 2", layer: 1, row: 4, kind: "service" },
        { id: "s3", label: "Service 3", layer: 1, row: 1, kind: "service" },
        { id: "s4", label: "Service 4", layer: 1, row: 5, kind: "service" },
        { id: "s5", label: "Service 5", layer: 1, row: 3, kind: "service" },
      ],
      edges: [
        { from: "c0", to: "s0" },
        { from: "c1", to: "s1" },
        { from: "c2", to: "s2" },
        { from: "c3", to: "s3" },
        { from: "c4", to: "s4" },
        { from: "c5", to: "s5" },
      ],
    };

    const result = optimizeArchitecture(tangled, { presets: ["wide"], locales: ["en"] });
    expect(result.before.zeroCrossings).toBe(false);
    expect(result.changed).toBe(true);
    expect(result.after.ok).toBe(true);
    expect(result.after.zeroCrossings).toBe(true);
  });

  it("reports schema errors for unknown edge targets or duplicate node ids", () => {
    const bad = {
      nodes: [
        { id: "api", label: "API", layer: 0, row: 0, kind: "service" },
        { id: "api", label: "Dup", layer: 1, row: 0, kind: "service" },
      ],
      edges: [{ from: "api", to: "missing" }],
    };
    const report = validateArchitecture(bad);
    expect(report.ok).toBe(false);
    expect(report.schemaErrors.some((e) => e.includes('Duplicate node id "api"'))).toBe(true);
    expect(report.schemaErrors.some((e) => e.includes('Unknown architecture node "missing"'))).toBe(true);
  });
});
