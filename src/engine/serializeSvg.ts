import type { DrawnDiagram } from "./layout";
import { LINE_GAP, PAD, lineHeight } from "./metrics";
import { arrowHead, edgePath, r1 } from "./DiagramSvg";
import { THEME_TOKENS, type DiagramTheme } from "./themes";

export interface SerializeSvgOptions {
  /** `"card"` wraps the diagram in a themed card with 24 px padding and border; `"transparent"` keeps the bare viewBox. */
  background?: "card" | "transparent";
  /** `"dark"` (Neon Grid) or `"light"`. Defaults to `"dark"`. */
  theme?: DiagramTheme;
  /** Accessible `<title>` embedded inside the SVG file. */
  title?: string;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/**
 * Serializes a laid-out diagram to a standalone, self-contained SVG string ready to save to disk or embed.
 */
export function serializeDiagramSvg(layout: DrawnDiagram, options: SerializeSvgOptions = {}): string {
  const bg = options.background ?? "card";
  const theme = options.theme ?? "dark";
  const tokens = THEME_TOKENS[theme];
  const pad = bg === "card" ? 24 : 0;
  const totalW = layout.width + pad * 2;
  const totalH = layout.height + pad * 2;
  const p = layout.preset;

  const lines: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" fill="none">`,
    `  <style>`,
    `    text { font-family: "Inter", ui-sans-serif, system-ui, -apple-system, sans-serif; }`,
    `    .font-mono { font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace; }`,
    `  </style>`,
  ];

  if (options.title) {
    lines.push(`  <title>${escapeXml(options.title)}</title>`);
  }

  if (bg === "card") {
    lines.push(
      `  <rect x="0.5" y="0.5" width="${totalW - 1}" height="${totalH - 1}" rx="12" fill="${tokens.card}" stroke="${tokens.cardBorder}" />`,
    );
  }

  lines.push(pad > 0 ? `  <g transform="translate(${pad} ${pad})">` : `  <g>`);

  for (const g of layout.groups) {
    lines.push(`    <g>`);
    lines.push(
      `      <rect x="${r1(g.x)}" y="${r1(g.y)}" width="${r1(g.w)}" height="${r1(g.h)}" rx="14" fill="none" stroke="${tokens.groupStroke}" stroke-opacity="${tokens.groupStrokeOpacity}" stroke-dasharray="2 4" />`,
    );
    lines.push(
      `      <text x="${r1(g.labelX)}" y="${r1(g.y - 6)}" fill="${tokens.ink2}" font-size="${p.kindSize}" font-family="JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace" class="font-mono" letter-spacing="0.06em">${escapeXml(g.label.toUpperCase())}</text>`,
    );
    lines.push(`    </g>`);
  }

  for (const n of layout.nodes) {
    const k = tokens.kind[n.kind];
    let y = n.y + PAD + p.kindSize * 0.85;
    const kindY = y;
    y += 6 + p.labelSize * 0.95;
    const labelY = y;
    y += (n.label.length - 1) * lineHeight(p.labelSize) + LINE_GAP + 4 + p.subSize * 0.95;
    const subY = y;

    lines.push(`    <g>`);
    lines.push(
      `      <rect x="${r1(n.x)}" y="${r1(n.y)}" width="${r1(n.w)}" height="${r1(n.h)}" rx="8" fill="${tokens.nodeFill}" fill-opacity="${tokens.nodeFillOpacity}" stroke="${k.border}" stroke-opacity="${k.opacity}" />`,
    );
    lines.push(
      `      <text x="${r1(n.x + PAD)}" y="${r1(kindY)}" fill="${k.color}" font-size="${p.kindSize}" font-family="JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, monospace" class="font-mono" letter-spacing="0.06em">${escapeXml(n.kindLabel)}</text>`,
    );
    lines.push(`      <text fill="${tokens.ink}" font-size="${p.labelSize}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif" font-weight="600">`);
    n.label.forEach((line, i) => {
      lines.push(
        `        <tspan x="${r1(n.x + PAD)}" y="${r1(labelY + i * lineHeight(p.labelSize))}">${escapeXml(line)}</tspan>`,
      );
    });
    lines.push(`      </text>`);

    if (n.sublabel.length > 0) {
      lines.push(`      <text fill="${tokens.ink2}" font-size="${p.subSize}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif">`);
      n.sublabel.forEach((line, i) => {
        lines.push(
          `        <tspan x="${r1(n.x + PAD)}" y="${r1(subY + i * lineHeight(p.subSize))}">${escapeXml(line)}</tspan>`,
        );
      });
      lines.push(`      </text>`);
    }
    lines.push(`    </g>`);
  }

  for (const edge of layout.edges) {
    const color = edge.async ? tokens.async : tokens.edge;
    const tip = edge.points[edge.points.length - 1];
    const dash = edge.async ? ` stroke-dasharray="5 4"` : "";
    lines.push(`    <g>`);
    lines.push(
      `      <path d="${edgePath(edge.points, edge.head, tokens)}" fill="none" stroke="${color}" stroke-width="1.5"${dash} />`,
    );
    lines.push(`      <path d="${arrowHead(tip, edge.head, tokens)}" fill="${color}" />`);
    if (edge.label) {
      const l = edge.label;
      lines.push(
        `      <rect x="${r1(l.x)}" y="${r1(l.y)}" width="${r1(l.w)}" height="${r1(l.h)}" rx="4" fill="${tokens.card}" />`,
      );
      lines.push(`      <text fill="${tokens.ink2}" font-size="${p.edgeSize}" font-family="Inter, ui-sans-serif, system-ui, -apple-system, sans-serif" text-anchor="middle">`);
      l.lines.forEach((line, i) => {
        lines.push(
          `        <tspan x="${r1(l.x + l.w / 2)}" y="${r1(l.y + 1 + p.edgeSize * 0.95 + i * lineHeight(p.edgeSize))}">${escapeXml(line)}</tspan>`,
        );
      });
      lines.push(`      </text>`);
    }
    lines.push(`    </g>`);
  }

  lines.push(`  </g>`);
  lines.push(`</svg>`);
  return `${lines.join("\n")}\n`;
}
