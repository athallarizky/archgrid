# ArchGrid

**Deterministic Architecture Diagram Studio, Multi-Format CLI Renderer (`SVG` / `PNG` / `WebP`), and Agentic Skill for Codebases.**

ArchGrid turns a simple JSON graph (or an AI agent's inspection of any repository) into clean, zero-crossing architecture diagrams across responsive layouts (`wide`, `column`, `phone`), themes (`dark`, `light`), and languages (`en`, `id`).

Originally adapted from the build-time SVG diagram engine in [ShinyQ-HQ](https://github.com/ShinyQ/ShinyQ-HQ), packaged as a standalone, reusable open-source studio and CLI.

---

## Studio Preview

### Visual Builder & Dark Neon Grid (`wide` preset)
![ArchGrid Studio Dark Mode](./docs/assets/studio-dark.png)

### JSON Editor & Light Mode with Group Frames
![ArchGrid Studio Light Mode](./docs/assets/studio-light.png)

---

## Rendered Diagram Examples

### 1. Realtime Voice AI Contact Center (`wide`, adaptive dark/light)
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/voice-ai/wide/dark/voice-ai-contact-center.en.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/assets/voice-ai/wide/light/voice-ai-contact-center.en.png" />
  <img alt="Realtime Voice AI Contact Center architecture diagram" src="./docs/assets/voice-ai/wide/dark/voice-ai-contact-center.en.png" />
</picture>

### 2. Responsive Mobile Layout (`phone` preset) & Grouped Boundary (`keyless-azure`)
<table>
  <tr>
    <td valign="top" width="66%">
      <strong>Keyless Cloud Auth Flow (<code>group</code> frame)</strong><br /><br />
      <picture>
        <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/keyless-azure/wide/dark/keyless-azure.en.png" />
        <source media="(prefers-color-scheme: light)" srcset="./docs/assets/keyless-azure/wide/light/keyless-azure.en.png" />
        <img alt="Keyless Azure auth architecture" src="./docs/assets/keyless-azure/wide/dark/keyless-azure.en.png" />
      </picture>
    </td>
    <td valign="top" width="34%" align="center">
      <strong>Phone Layout (318 px)</strong><br /><br />
      <img alt="Phone layout diagram" src="./docs/assets/voice-ai/phone/dark/voice-ai-contact-center.en.png" width="240" />
    </td>
  </tr>
</table>

---

## Features

- **Deterministic, DOM-Free Layout Engine:** Uses fixed Inter advance-width tables (`interWidth`) so Node/Bun CLI and browser previews produce pixel-identical wrapping, box sizing, and orthogonal routing.
- **Zero-Crossing Auto-Solver (`diagram:optimize`):** Automatically searches `row` permutations and barycenter orderings per layer to eliminate edge crossings across `wide`, `column`, and `phone` presets.
- **Standalone Mini App UI:**
  - Two-way **Visual Builder** and **JSON Editor**
  - Live `wide`, `column`, and `phone` previews with **Dark / Light** theme and **EN / ID** toggle
  - Real-time soundness & crossing diagnostics + **Auto-Solve 0x** button
  - **Zoom / Fit / Drag-to-Pan** viewport
  - One-click **Copy SVG**, **Copy JSON**, **Download `.svg` / `.png` (2x) / `.webp` (2x)**, and **Save to `outputs/`** (in `bun run dev`)
- **Structured Multi-Format CLI Export:** Generates organized `svg`, `png` (2x), and `webp` (2x) bundles plus ready-to-paste GitHub `<picture>` README snippets.
- **Agentic Workflow Skill:** Includes [`.agents/skills/repo-diagram/SKILL.md`](./.agents/skills/repo-diagram/SKILL.md) so coding agents can inspect any repository you mention and output validated diagrams automatically.

---

## Quick Start

```bash
git clone https://github.com/athallarizky/archgrid.git
cd archgrid
bun install
bun run dev
```

Open the local URL printed by Vite (default `http://localhost:5173`). You can load built-in examples from `examples/` or any diagram generated into `outputs/`.

---

## CLI Usage

### 1. Validate a Diagram JSON
```bash
bun run diagram:validate examples/voice-ai-contact-center.json --strict
```
Flags:
- `--strict`: exits non-zero if any preset/locale has edge crossings (`> 0`).
- `--json`: prints machine-readable diagnostics (`width`, `height`, `crossings`, `errors`).
- `--presets wide,column,drawer,phone` and `--locales en,id`.

### 2. Auto-Solve Crossings (`diagram:optimize`)
```bash
bun run diagram:optimize my-diagram.json --write
```
Reorders node `row` indices per `layer` to minimize/eliminate edge crossings and layout collisions.

### 3. Render Structured Bundle (`diagram:render`)
```bash
# Single diagram -> outputs/my-system/
bun run diagram:render examples/voice-ai-contact-center.json --name my-system --optimize --strict

# Multi-diagram repository -> outputs/my-repo/<view>/ + combined outputs/my-repo/README.md
bun run diagram:render ./my-repo-diagrams/ --repo my-repo --optimize --strict
```

Generated folder structure:
```text
outputs/<name>/
├── <name>.json
├── README.md
├── wide/
│   ├── dark/
│   │   ├── <name>.en.svg
│   │   ├── <name>.en.png
│   │   ├── <name>.en.webp
│   │   ├── <name>.id.svg
│   │   ├── <name>.id.png
│   │   └── <name>.id.webp
│   └── light/
│       └── ...
├── column/
│   ├── dark/
│   └── light/
└── phone/
    ├── dark/
    └── light/
```

Optional flags: `--presets`, `--locales`, `--themes dark,light`, `--formats svg,png,webp`, `--bg card|transparent`, `--scale 2`, `--out <dir>`, `--json`.

---

## Agentic Usage (Repo -> Diagram)

Open an AI coding agent inside `archgrid` and mention the repository you want to map:

> "Create an architecture diagram for `../my-backend-service`"

Following [`.agents/skills/repo-diagram/SKILL.md`](./.agents/skills/repo-diagram/SKILL.md), the agent will:
1. Inspect the target repo's entrypoints, services, AI components, data stores, queues, and infra config.
2. Author bilingual `nodes` & `edges` JSON matching `src/engine/schema.ts`.
3. Run `diagram:validate --strict --json` and `diagram:optimize --write` until `crossings === 0`.
4. Render the complete `svg` + `png` + `webp` + `json` bundle into `outputs/<slug>/`.

*(You do not need to run `bun run dev` for the agentic CLI pipeline. Run `bun run dev` afterward only if you want to inspect or tweak the diagram visually.)*

---

## JSON Schema Reference

```json
{
  "nodes": [
    {
      "id": "web-client",
      "label": { "en": "Web Client", "id": "Klien Web" },
      "sublabel": { "en": "React SPA", "id": "SPA React" },
      "layer": 0,
      "row": 0,
      "kind": "client",
      "group": "Edge"
    },
    {
      "id": "api",
      "label": "FastAPI Service",
      "layer": 1,
      "row": 0,
      "kind": "service"
    }
  ],
  "edges": [
    {
      "from": "web-client",
      "to": "api",
      "label": { "en": "HTTPS", "id": "HTTPS" },
      "async": false
    }
  ]
}
```

- **`kind`**: `"client"` | `"service"` | `"ai"` | `"data"` | `"human"` | `"external"`
- **`layer` / `row`**: non-negative integers (`0, 1, 2...`). `layer` advances left-to-right in `wide` mode and top-to-bottom in `column`/`phone`.
- **`group`** *(optional)*: draws a dashed boundary frame around nodes sharing the same group name.
- **`async`** *(optional)*: draws a dashed violet arrow for queued, event-driven, or background flows.

---

## Verification & Development

```bash
bun run test       # Run Vitest unit & layout soundness tests
bun run typecheck  # TypeScript check
bun run build      # Build standalone Mini App to dist/
```

## License

[MIT](./LICENSE)
