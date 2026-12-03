import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { drawnDiagram } from "../src/engine/layout";
import { optimizeArchitecture } from "../src/engine/optimize";
import type { Architecture, Locale } from "../src/engine/schema";
import { serializeDiagramSvg } from "../src/engine/serializeSvg";
import { DIAGRAM_WORDS, diagramSummary, resolveArchitecture } from "../src/engine/text";
import type { DiagramTheme } from "../src/engine/themes";
import { validateArchitecture, type PresetName, type ValidationReport } from "../src/engine/validate";
import { rasterizeSvg } from "./raster";
import type { OutputFormat } from "./shared";

export interface RenderedArtifact {
  file: string;
  preset: PresetName;
  theme: DiagramTheme;
  locale: Locale;
  format: OutputFormat;
  width: number;
  height: number;
  crossings: number;
}

export interface RenderBundleOptions {
  input: unknown;
  outDir: string;
  name: string;
  presets?: readonly PresetName[];
  locales?: readonly Locale[];
  themes?: readonly DiagramTheme[];
  formats?: readonly OutputFormat[];
  background?: "card" | "transparent";
  title?: string;
  strict?: boolean;
  optimize?: boolean;
  scale?: number;
}

export interface RenderBundleResult {
  ok: boolean;
  zeroCrossings: boolean;
  optimized: boolean;
  jsonFile?: string;
  readmeFile?: string;
  artifacts: RenderedArtifact[];
  report: ValidationReport;
}

function buildDiagramReadme(
  name: string,
  presets: readonly PresetName[],
  themes: readonly DiagramTheme[],
  locales: readonly Locale[],
  formats: readonly OutputFormat[],
): string {
  const defaultLocale = locales[0] ?? "en";
  const preferredExt = formats.includes("svg") ? "svg" : formats[0];
  const hasDarkLight = themes.includes("dark") && themes.includes("light");
  const lines: string[] = [
    `# ${name}`,
    "",
    "Generated with [ArchGrid](https://github.com/athallarizky/archgrid).",
    "",
  ];

  if (presets.includes("wide") && preferredExt) {
    lines.push("## GitHub Embed Snippet", "", "```html");
    if (hasDarkLight) {
      lines.push("<picture>");
      lines.push(
        `  <source media="(prefers-color-scheme: dark)" srcset="./wide/dark/${name}.${defaultLocale}.${preferredExt}" />`,
      );
      lines.push(
        `  <source media="(prefers-color-scheme: light)" srcset="./wide/light/${name}.${defaultLocale}.${preferredExt}" />`,
      );
      lines.push(
        `  <img alt="${name} architecture" src="./wide/dark/${name}.${defaultLocale}.${preferredExt}" />`,
      );
      lines.push("</picture>");
    } else {
      const t = themes[0] ?? "dark";
      lines.push(`<img alt="${name} architecture" src="./wide/${t}/${name}.${defaultLocale}.${preferredExt}" />`);
    }
    lines.push("```", "");
  }

  lines.push("## Generated Files", "", "| Preset | Theme | Locale | Formats |", "|---|---|---|---|");
  for (const preset of presets) {
    for (const theme of themes) {
      for (const locale of locales) {
        const links = formats
          .map((fmt) => `[${fmt}](./${preset}/${theme}/${name}.${locale}.${fmt})`)
          .join(" · ");
        lines.push(`| ${preset} | ${theme} | ${locale} | ${links} |`);
      }
    }
  }
  lines.push("");
  return lines.join("\n");
}

export async function renderDiagramBundle(options: RenderBundleOptions): Promise<RenderBundleResult> {
  const presets = options.presets ?? (["wide", "column", "phone"] as const);
  const locales = options.locales ?? (["en", "id"] as const);
  const themes = options.themes ?? (["dark", "light"] as const);
  const formats = options.formats ?? (["svg", "png", "webp"] as const);
  const background = options.background ?? "card";
  const strict = Boolean(options.strict);

  let data = options.input;
  let optimized = false;
  let report = validateArchitecture(data, { locales, presets });

  if (options.optimize && report.schemaErrors.length === 0 && (!report.zeroCrossings || !report.ok)) {
    const opt = optimizeArchitecture(data as Architecture, { locales, presets });
    data = opt.architecture;
    optimized = opt.changed;
    report = opt.after;
  }

  if (!report.ok || (strict && !report.zeroCrossings)) {
    return {
      ok: false,
      zeroCrossings: report.zeroCrossings,
      optimized,
      artifacts: [],
      report,
    };
  }

  const outDir = path.resolve(options.outDir);
  mkdirSync(outDir, { recursive: true });

  const jsonFile = path.join(outDir, `${options.name}.json`);
  writeFileSync(jsonFile, `${JSON.stringify(data, null, 2)}\n`, "utf8");

  const artifacts: RenderedArtifact[] = [];
  const needRaster = formats.includes("png") || formats.includes("webp");

  for (const check of report.checks) {
    const resolved = resolveArchitecture(data as Architecture, check.locale);
    const summary = diagramSummary(resolved, DIAGRAM_WORDS[check.locale]);
    const title = options.title ? `${options.title} (${check.preset}, ${check.locale})` : summary;

    for (const theme of themes) {
      const targetDir = path.join(outDir, check.preset, theme);
      mkdirSync(targetDir, { recursive: true });

      const svg = serializeDiagramSvg(drawnDiagram(check.layout), {
        background,
        theme,
        title,
      });

      if (formats.includes("svg")) {
        const svgPath = path.join(targetDir, `${options.name}.${check.locale}.svg`);
        writeFileSync(svgPath, svg, "utf8");
        artifacts.push({
          file: svgPath,
          preset: check.preset,
          theme,
          locale: check.locale,
          format: "svg",
          width: check.width,
          height: check.height,
          crossings: check.crossings,
        });
      }

      if (needRaster) {
        const raster = await rasterizeSvg(svg, { scale: options.scale ?? 2, formats });
        if (raster.png) {
          const pngPath = path.join(targetDir, `${options.name}.${check.locale}.png`);
          writeFileSync(pngPath, raster.png);
          artifacts.push({
            file: pngPath,
            preset: check.preset,
            theme,
            locale: check.locale,
            format: "png",
            width: check.width * (options.scale ?? 2),
            height: check.height * (options.scale ?? 2),
            crossings: check.crossings,
          });
        }
        if (raster.webp) {
          const webpPath = path.join(targetDir, `${options.name}.${check.locale}.webp`);
          writeFileSync(webpPath, raster.webp);
          artifacts.push({
            file: webpPath,
            preset: check.preset,
            theme,
            locale: check.locale,
            format: "webp",
            width: check.width * (options.scale ?? 2),
            height: check.height * (options.scale ?? 2),
            crossings: check.crossings,
          });
        }
      }
    }
  }

  const readmeFile = path.join(outDir, "README.md");
  writeFileSync(readmeFile, buildDiagramReadme(options.name, presets, themes, locales, formats), "utf8");

  return {
    ok: true,
    zeroCrossings: report.zeroCrossings,
    optimized,
    jsonFile,
    readmeFile,
    artifacts,
    report,
  };
}

/**
 * Updates `index.json` and `README.md` inside a multi-diagram repo folder (e.g. `outputs/<repo>/`).
 */
export function writeRepoDiagramIndex(repoDir: string, repoSlug: string) {
  const absRepo = path.resolve(repoDir);
  if (!existsSync(absRepo)) return;
  const views: { name: string; json: string; previewDark?: string; previewLight?: string; summaryEn?: string }[] = [];

  for (const entry of readdirSync(absRepo, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const jsonPath = path.join(absRepo, entry.name, `${entry.name}.json`);
    if (!existsSync(jsonPath)) continue;
    try {
      const arch = JSON.parse(readFileSync(jsonPath, "utf8")) as Architecture;
      const summaryEn = diagramSummary(resolveArchitecture(arch, "en"), DIAGRAM_WORDS.en);
      const darkSvg = path.join(absRepo, entry.name, "wide", "dark", `${entry.name}.en.svg`);
      const lightSvg = path.join(absRepo, entry.name, "wide", "light", `${entry.name}.en.svg`);
      views.push({
        name: entry.name,
        json: `./${entry.name}/${entry.name}.json`,
        previewDark: existsSync(darkSvg) ? `./${entry.name}/wide/dark/${entry.name}.en.svg` : undefined,
        previewLight: existsSync(lightSvg) ? `./${entry.name}/wide/light/${entry.name}.en.svg` : undefined,
        summaryEn,
      });
    } catch {
      // Ignore invalid view directories
    }
  }

  views.sort((a, b) => a.name.localeCompare(b.name));
  writeFileSync(path.join(absRepo, "index.json"), `${JSON.stringify({ repo: repoSlug, views }, null, 2)}\n`, "utf8");

  const md: string[] = [`# ${repoSlug} Architecture Diagrams`, ""];
  for (const v of views) {
    md.push(`## ${v.name}`, "");
    if (v.summaryEn) md.push(v.summaryEn, "");
    if (v.previewDark && v.previewLight) {
      md.push(
        `<picture>`,
        `  <source media="(prefers-color-scheme: dark)" srcset="${v.previewDark}" />`,
        `  <source media="(prefers-color-scheme: light)" srcset="${v.previewLight}" />`,
        `  <img alt="${v.name} architecture" src="${v.previewDark}" />`,
        `</picture>`,
        "",
      );
    } else if (v.previewDark) {
      md.push(`![${v.name} architecture](${v.previewDark})`, "");
    }
    md.push(`Source JSON: [\`${v.name}.json\`](${v.json}) | [Full exports](./${v.name}/README.md)`, "");
  }
  writeFileSync(path.join(absRepo, "README.md"), md.join("\n"), "utf8");
}
