import { validateArchitecture } from "../src/engine/validate";
import { boolFlag, loadArchitectureInput, parseCliArgs, parseLocales, parsePresets, strFlag } from "./shared";

function printHelp() {
  console.log(`Usage: bun run diagram:validate <file.json> [options]

Options:
  --strict              Fail (exit 1) when any layout has edge crossings (> 0)
  --json                Emit machine-readable JSON output
  --presets <list>      Comma-separated presets (wide,column,drawer,phone). Default: all
  --locales <list>      Comma-separated locales (en,id). Default: en,id
  --diagram <key.path>  Extract nested diagram (e.g. post-slug.diagram-id)
  --help                Show this help`);
}

function main() {
  const { positional, flags } = parseCliArgs(process.argv.slice(2));
  if (boolFlag(flags, "help") || positional.length === 0) {
    printHelp();
    process.exit(positional.length === 0 && !boolFlag(flags, "help") ? 1 : 0);
  }

  const filePath = positional[0];
  const strict = boolFlag(flags, "strict");
  const jsonMode = boolFlag(flags, "json");
  const diagramPath = strFlag(flags, "diagram");
  const locales = parseLocales(strFlag(flags, "locales"));
  const presets = parsePresets(strFlag(flags, "presets"), ["wide", "column", "drawer", "phone"]);

  const input = loadArchitectureInput(filePath, diagramPath);
  const report = validateArchitecture(input, { locales, presets });

  if (jsonMode) {
    const compact = {
      ok: report.ok,
      zeroCrossings: report.zeroCrossings,
      schemaErrors: report.schemaErrors,
      checks: report.checks.map((c) => ({
        preset: c.preset,
        locale: c.locale,
        width: c.width,
        height: c.height,
        crossings: c.crossings,
        edgeLength: c.edgeLength,
        quality: c.quality,
        errors: c.errors,
      })),
    };
    console.log(JSON.stringify(compact, null, 2));
  } else {
    if (report.schemaErrors.length > 0) {
      console.error("Schema errors:");
      for (const err of report.schemaErrors) console.error(`  - ${err}`);
    } else {
      console.log(`Validation report for ${filePath}:`);
      for (const c of report.checks) {
        const status = c.errors.length === 0 ? "OK" : "FAIL";
        console.log(
          `  [${status}] ${c.preset.padEnd(6)} (${c.locale})  ${String(c.width).padStart(4)}x${String(c.height).padEnd(4)}  crossings=${c.crossings}  relaxed=${c.quality.relaxed} fallback=${c.quality.fallback} lanes=${c.quality.lanes}`,
        );
        for (const err of c.errors) {
          console.error(`         ! ${err}`);
        }
      }
      if (!report.zeroCrossings) {
        console.warn(
          `\nWarning: edge crossings detected (> 0). Run: bun run diagram:optimize ${filePath} --write`,
        );
      }
    }
  }

  const passed = report.ok && (!strict || report.zeroCrossings);
  process.exit(passed ? 0 : 1);
}

main();
