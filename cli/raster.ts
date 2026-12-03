import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Resvg } from "@resvg/resvg-js";
import sharp from "sharp";
import type { OutputFormat } from "./shared";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "..");

const FONT_FILES = [
  path.join(ROOT, "node_modules/@fontsource/inter/files/inter-latin-400-normal.woff"),
  path.join(ROOT, "node_modules/@fontsource/inter/files/inter-latin-600-normal.woff"),
  path.join(ROOT, "node_modules/@fontsource/inter/files/inter-latin-700-normal.woff"),
  path.join(ROOT, "node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff"),
].filter((file) => existsSync(file));

export interface RasterResult {
  png?: Buffer;
  webp?: Buffer;
}

export async function rasterizeSvg(
  svg: string,
  options: { scale?: number; formats: readonly OutputFormat[] },
): Promise<RasterResult> {
  const needPng = options.formats.includes("png");
  const needWebp = options.formats.includes("webp");
  if (!needPng && !needWebp) return {};

  const resvg = new Resvg(svg, {
    fitTo: { mode: "zoom", value: options.scale ?? 2 },
    font: {
      fontFiles: FONT_FILES,
      loadSystemFonts: true,
      defaultFontFamily: "Inter",
    },
  });

  const pngBuffer = resvg.render().asPng();
  const out: RasterResult = {};
  if (needPng) out.png = pngBuffer;
  if (needWebp) {
    out.webp = await sharp(pngBuffer).webp({ quality: 92 }).toBuffer();
  }
  return out;
}
