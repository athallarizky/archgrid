import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { renderDiagramBundle, writeRepoDiagramIndex } from "./renderCore";
import {
  boolFlag,
  loadArchitectureInput,
  parseCliArgs,
  parseFormats,
  parseLocales,
  parsePresets,
  parseThemes,
  sanitizeSlug,
  strFlag,
} from "./shared";

function printHelp() {
  console.log(`Usage: bun run diagram:render <file.json | dir/> [options]

Outputs a structured folder layout:
  <out>/<preset>/<theme>/<name>.<locale>.<format>
  e.g. outputs/aksara/wide/dark/aksara.en.svg

Options:
  --out <dir>           Output directory (default: outputs/<repo>/<name> or outputs/<name>)
  --repo <slug>         Group diagram(s) under outputs/<repo>/<name> with a combined README.md & index.json
  --name <slug>         Diagram slug (default: derived from input filename)
  --presets <list>      wide,column,drawer,phone (default: wide,column,phone)
  --locales <list>      en,id (default: en,id)
  --themes <list>       dark,light (default: dark,light)
  --formats <list>      svg,png,webp (default: svg,png,webp)
  --bg <card|transparent> Background style (default: card)
  --scale <number>      Raster scale factor for PNG/WebP (default: 2)
  --title <text>        Optional <title> embedded in each SVG
  --diagram <key.path>  Extract nested diagram (e.g. post-slug.diagram-id)
  --optimize            Auto-optimize row order for 0 crossings before rendering
  --strict              Abort if any crossing (> 0) remains
  --json                Emit machine-readable JSON output
  --help                Show this help`);
}

async function main() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  if (boolFlag(flags, "help") || positional.length === 0) {
    printHelp();
    process.exit(positional.length === 0 && !boolFlag(flags, "help") ? 1 : 0);
  }

  const targetPath = path.resolve(positional[0]);
  const repoSlugRaw = strFlag(flags, "repo");
  const repoSlug = repoSlugRaw ? sanitizeSlug(repoSlugRaw) : undefined;
  const locales = parseLocales(strFlag(flags, "locales"), ["en", "id"]);
  const presets = parsePresets(strFlag(flags, "presets"), ["wide", "column", "phone"]);
  const themes = parseThemes(strFlag(flags, "themes"), ["dark", "light"]);
  const formats = parseFormats(strFlag(flags, "formats"), ["svg", "png", "webp"]);
  const bgRaw = strFlag(flags, "bg") ?? "card";
  if (bgRaw !== "card" && bgRaw !== "transparent") {
    throw new Error(`Invalid --bg "${bgRaw}". Use "card" or "transparent".`);
  }
  const scale = Number(strFlag(flags, "scale") ?? 2) || 2;
  const strict = boolFlag(flags, "strict");
  const optimize = boolFlag(flags, "optimize") || boolFlag(flags, "autofix");
  const jsonMode = boolFlag(flags, "json");
  const title = strFlag(flags, "title");
  const diagramPath = strFlag(flags, "diagram");

  const isDir = statSync(targetPath).isDirectory();
  const files = isDir
    ? readdirSync(targetPath)
        .filter((f) => f.endsWith(".json"))
        .sort()
        .map((f) => path.join(targetPath, f))
    : [targetPath];

  if (files.length === 0) {
    console.error(`No .json files found in ${targetPath}`);
    process.exit(1);
  }

  const results = [];
  let anyFailed = false;

  for (const file of files) {
    const baseName = sanitizeSlug(
      !isDir && strFlag(flags, "name")
        ? strFlag(flags, "name")!
        : path.basename(file, path.extname(file)),
    );
    const outDir = !isDir && strFlag(flags, "out")
      ? path.resolve(strFlag(flags, "out")!)
      : repoSlug
        ? path.resolve("outputs", repoSlug, baseName)
        : path.resolve("outputs", baseName);

    const input = loadArchitectureInput(file, diagramPath);
    const result = await renderDiagramBundle({
      input,
      outDir,
      name: baseName,
      presets,
      locales,
      themes,
      formats,
      background: bgRaw,
      title,
      strict,
      optimize,
      scale,
    });

    if (!result.ok) anyFailed = true;
    results.push({ name: baseName, outDir, ...result });
  }

  if (repoSlug && !anyFailed) {
    const repoRoot = strFlag(flags, "out") && isDir
      ? path.resolve(strFlag(flags, "out")!)
      : path.resolve("outputs", repoSlug);
    writeRepoDiagramIndex(repoRoot, repoSlug);
  }

  if (jsonMode) {
    console.log(
      JSON.stringify(
        {
          ok: !anyFailed,
          repo: repoSlug,
          bundles: results.map((r) => ({
            name: r.name,
            outDir: r.outDir,
            ok: r.ok,
            zeroCrossings: r.zeroCrossings,
            optimized: r.optimized,
            jsonFile: r.jsonFile,
            readmeFile: r.readmeFile,
            artifactCount: r.artifacts.length,
            errors: r.report.schemaErrors.concat(r.report.checks.flatMap((c) => c.errors)),
            crossings: r.report.checks.map((c) => ({
              preset: c.preset,
              locale: c.locale,
              crossings: c.crossings,
            })),
          })),
        },
        null,
        2,
      ),
    );
  } else {
    for (const r of results) {
      if (!r.ok) {
        console.error(`Failed "${r.name}":`);
        for (const err of r.report.schemaErrors) console.error(`  Schema: ${err}`);
        for (const c of r.report.checks) {
          for (const err of c.errors) console.error(`  Layout (${c.preset}/${c.locale}): ${err}`);
          if (strict && c.crossings > 0) {
            console.error(`  Strict: ${c.preset}/${c.locale} has ${c.crossings} crossing(s).`);
          }
        }
      } else {
        console.log(`Rendered "${r.name}" -> ${r.outDir} (${r.artifacts.length} files, optimized=${r.optimized})`);
        console.log(`  JSON  : ${r.jsonFile}`);
        console.log(`  README: ${r.readmeFile}`);
      }
    }
  }

  process.exit(anyFailed ? 1 : 0);
}

main();
