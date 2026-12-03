import { writeFileSync } from "node:fs";
import path from "node:path";
import { optimizeArchitecture } from "../src/engine/optimize";
import { ArchitectureSchema } from "../src/engine/schema";
import { boolFlag, loadArchitectureInput, parseCliArgs, parseLocales, parsePresets, strFlag } from "./shared";

function printHelp() {
  console.log(`Usage: bun run diagram:optimize <file.json> [options]

Options:
  --write               Overwrite <file.json> with the optimized node row ordering
  --out <path>          Write optimized JSON to a different file
  --presets <list>      Comma-separated presets (default: wide,column,phone)
  --locales <list>      Comma-separated locales (default: en,id)
  --diagram <key.path>  Extract nested diagram (e.g. post-slug.diagram-id)
  --json                Emit machine-readable JSON output
  --help                Show this help`);
}

function main() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  if (boolFlag(flags, "help") || positional.length === 0) {
    printHelp();
    process.exit(positional.length === 0 && !boolFlag(flags, "help") ? 1 : 0);
  }

  const filePath = positional[0];
  const writeInPlace = boolFlag(flags, "write");
  const outPath = strFlag(flags, "out");
  const jsonMode = boolFlag(flags, "json");
  const presets = parsePresets(strFlag(flags, "presets"), ["wide", "column", "phone"]);
  const locales = parseLocales(strFlag(flags, "locales"));
  const diagramPath = strFlag(flags, "diagram");

  const raw = loadArchitectureInput(filePath, diagramPath);
  const parsed = ArchitectureSchema.safeParse(raw);
  if (!parsed.success) {
    console.error("Schema errors:");
    for (const issue of parsed.error.issues) {
      console.error(`  - ${issue.path.join(".") || "root"}: ${issue.message}`);
    }
    process.exit(1);
  }

  const result = optimizeArchitecture(parsed.data, { presets, locales });
  const beforeCrossings = result.before.checks.reduce((sum, c) => sum + c.crossings, 0);
  const afterCrossings = result.after.checks.reduce((sum, c) => sum + c.crossings, 0);

  if (writeInPlace || outPath) {
    const target = path.resolve(outPath ?? filePath);
    writeFileSync(target, `${JSON.stringify(result.architecture, null, 2)}\n`, "utf8");
  }

  if (jsonMode) {
    console.log(
      JSON.stringify(
        {
          ok: result.after.ok,
          zeroCrossings: result.after.zeroCrossings,
          changed: result.changed,
          passes: result.passes,
          beforeCrossings,
          afterCrossings,
          checks: result.after.checks.map((c) => ({
            preset: c.preset,
            locale: c.locale,
            crossings: c.crossings,
            errors: c.errors,
          })),
          architecture: result.architecture,
        },
        null,
        2,
      ),
    );
  } else {
    console.log(
      `Optimize ${filePath}: crossings ${beforeCrossings} -> ${afterCrossings} (changed=${result.changed}, passes=${result.passes})`,
    );
    for (const c of result.after.checks) {
      console.log(`  [${c.errors.length === 0 ? "OK" : "FAIL"}] ${c.preset.padEnd(6)} (${c.locale}) crossings=${c.crossings}`);
    }
    if (writeInPlace || outPath) {
      console.log(`Wrote optimized JSON to ${path.resolve(outPath ?? filePath)}`);
    }
  }

  process.exit(result.after.ok && result.after.zeroCrossings ? 0 : 1);
}

main();
