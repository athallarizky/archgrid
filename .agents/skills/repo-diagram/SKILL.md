---
name: repo-diagram
description: >-
  Analyze any target repository or codebase mentioned by the user, design an accurate
  architecture graph in ArchGrid JSON format, auto-optimize layout for zero crossings,
  and render structured SVG + PNG + WebP + JSON outputs.
---

# Repo-to-Architecture-Diagram Skill

Use this skill whenever the user asks to create an architecture diagram for a repository, service, or system (for example: *"Create an architecture diagram for ../my-service"* or *"Buatkan diagram arsitektur untuk repo foo"*).

## Goal

Produce clean, accurate, bilingual (`en` + `id`) architecture diagrams that:
1. Reflect real components and data/control flows observed in the target repository (never invent unverified services).
2. Validate cleanly against `ArchitectureSchema` with zero layout errors and **zero edge crossings (`crossings === 0`)** across `wide`, `column`, and `phone` presets.
3. Output a structured bundle under `outputs/<slug>/` (or `outputs/<repo>/<view>/` for multi-diagram repos):
   - `<name>.json` and `README.md` (with GitHub dark/light `<picture>` embed snippets)
   - `<preset>/<theme>/<name>.<locale>.{svg,png,webp}` across `wide|column|phone`, `dark|light`, and `en|id`

---

## Step-by-Step Agentic Workflow

### 1. Inspect the Target Repository
Read the target repository directly (package manifests, entrypoints, configs, Docker/IaC, routes/handlers, queues, databases, AI/LLM clients, auth):
- Check `package.json` / `pyproject.toml` / `go.mod` / `Cargo.toml` / `wrangler.toml` / `docker-compose.yml` / Terraform or Bicep files.
- Identify **actors & entrypoints** (`client`, `human`), **compute/services** (`service`), **AI models/agents** (`ai`), **storage/search/caches/queues** (`data`), and **third-party/CI systems** (`external`).
- Note **direction of flow**, **async boundaries** (queues, webhooks, cron, indexing pipelines -> `async: true`), and **hosting/trust boundaries** (e.g. `"group": "Cloudflare"`).
- For larger systems, split into focused views (for example `overview`, `pipeline`, `e2e`) and group them under `--repo <repo-slug>`.

### 2. Map to `ArchitectureSchema`
Keep each diagram focused and scannable (**5 to 12 nodes** is ideal).

Schema rules:
- `nodes[]`:
  - `id`: lowercase kebab-case slug (`^[a-z0-9]+(?:-[a-z0-9]+)*$`).
  - `label`: short name (`string` or `{ "en": "...", "id": "..." }`). Keep concise so wrapping stays compact.
  - `sublabel`: optional `{ "en": "...", "id": "..." }` (key role, protocol, or runtime detail).
  - `layer`: integer `>= 0` (left-to-right column in `wide` mode; top-to-bottom band in `column`/`phone`).
  - `row`: integer `>= 0` (vertical position inside a `layer`).
  - `kind`: one of `"client" | "service" | "ai" | "data" | "human" | "external"`.
  - `group`: optional shared string framing adjacent nodes (place grouped nodes in neighboring layers/rows).
- `edges[]`:
  - `from`, `to`: valid node `id`s.
  - `label`: optional short flow description (`string` or `{ "en": "...", "id": "..." }`, ideally 1 to 3 words).
  - `async`: optional `true` for background/queued/event-driven edges (renders dashed violet arrow).

### 3. Write Draft JSON, Auto-Optimize, & Validate
Write the draft JSON (for example `outputs/<slug>/<slug>.json` or a temporary working file) and validate:

```bash
bun run diagram:validate <draft.json> --strict --json
```

If `crossings > 0`, run the built-in row-order optimizer:

```bash
bun run diagram:optimize <draft.json> --write --json
```

If structural errors or crossings still remain (e.g. a label overflows a narrow node or an edge spans awkwardly across layers), refine the JSON labels/layers manually and re-run `diagram:validate --strict --json` until `ok === true` and `zeroCrossings === true`.

### 4. Render Structured Multi-Format Bundle
Run `diagram:render` (supports `--optimize` and `--strict`):

Single diagram:
```bash
bun run diagram:render <draft.json> --name <slug> --optimize --strict --json
```

Multi-diagram repository (groups views under `outputs/<repo>/<view>/` and updates `outputs/<repo>/README.md` + `index.json`):
```bash
bun run diagram:render <draft.json> --repo <repo-slug> --name <view-slug> --optimize --strict --json
```

This generates:
- `wide|column|phone` x `dark|light` x `en|id` x `svg|png|webp`
- Canonical `<name>.json` and `README.md` embed snippets

### 5. Report to the User
Summarize:
- Which target repo files/components informed the diagram.
- Generated output path (`outputs/<slug>/` or `outputs/<repo>/`).
- Validation results (`width x height` and `crossings=0` across presets).
- Note that running `bun run dev` lets the user inspect or edit the diagram visually and click **Save to outputs/** to regenerate all variants.
