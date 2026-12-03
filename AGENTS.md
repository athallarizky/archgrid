# AGENTS.md - ArchGrid

ArchGrid is an open-source, standalone architecture diagram studio (Mini App UI + CLI + layout/SVG/raster engine).

## Commands

| Command | Purpose |
|---|---|
| `bun install` | Install dependencies |
| `bun run dev` | Start the standalone Mini App UI (`http://localhost:5173`) |
| `bun run test` | Run Vitest suite (`tests/engine.test.ts`) |
| `bun run build` | Typecheck and build the Mini App to `dist/` |
| `bun run diagram:validate <file.json> [--strict] [--json]` | Validate schema, soundness, and crossing counts |
| `bun run diagram:optimize <file.json> [--write] [--json]` | Auto-optimize node `row` order to eliminate crossings |
| `bun run diagram:render <file.json\|dir> [--repo <slug>] [--optimize] [--strict]` | Render structured `preset/theme/locale.{svg,png,webp}` bundle + JSON + README |

## Agentic Diagram Workflow

When the user asks to generate a diagram for another repository, follow `.agents/skills/repo-diagram/SKILL.md`:
1. Inspect the target repository's real architecture (entrypoints, services, data stores, AI/LLM components, queues/async jobs, external APIs, hosting boundaries).
2. Author `<slug>.json` matching `src/engine/schema.ts`.
3. Validate with `bun run diagram:validate <path> --strict --json` and auto-solve crossings with `bun run diagram:optimize <path> --write`.
4. Render the structured bundle with `bun run diagram:render <path> [--repo <repo-slug>] --optimize --strict`.

## Engine & Repo Invariants

- Keep `src/engine/` pure TypeScript (no Node `fs` or native binary imports inside `layout.ts`, `DiagramSvg.tsx`, `serializeSvg.ts`, `themes.ts`, `text.ts`, `optimize.ts`, or `validate.ts`) so CLI and browser Mini App share identical measurements and rendering.
- Keep `outputs/` gitignored (local workspace artifacts) and never commit personal filesystem paths, credentials, or private project data.
