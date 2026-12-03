import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { renderDiagramBundle, writeRepoDiagramIndex } from "./cli/renderCore";
import { sanitizeSlug } from "./cli/shared";

interface LibraryEntry {
  id: string;
  label: string;
  source: "examples" | "outputs";
  repo?: string;
  slug: string;
  data: unknown;
}

function collectJsonFiles(rootDir: string, source: "examples" | "outputs"): LibraryEntry[] {
  if (!existsSync(rootDir)) return [];
  const items: LibraryEntry[] = [];

  const walk = (dir: string, relPrefix: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(full, rel);
      } else if (entry.isFile() && entry.name.endsWith(".json") && entry.name !== "index.json") {
        try {
          const data = JSON.parse(readFileSync(full, "utf8"));
          if (data && typeof data === "object" && "nodes" in data && "edges" in data) {
            const parts = rel.split("/");
            const slug = path.basename(entry.name, ".json");
            const repo = source === "outputs" && parts.length >= 3 ? parts[0] : undefined;
            items.push({
              id: `${source}:${rel.replace(/\.json$/, "")}`,
              label: `${source}/${rel.replace(/\.json$/, "")}`,
              source,
              repo,
              slug,
              data,
            });
          }
        } catch {
          // Ignore malformed JSON files
        }
      }
    }
  };

  walk(rootDir, "");
  return items.sort((a, b) => a.label.localeCompare(b.label));
}

function archgridLibraryPlugin(): Plugin {
  return {
    name: "archgrid-library-api",
    configureServer(server) {
      server.middlewares.use("/api/diagrams/save", (req, res, next) => {
        if (req.method !== "POST") return next();
        let body = "";
        req.on("data", (chunk) => {
          body += String(chunk);
        });
        req.on("end", async () => {
          try {
            const payload = JSON.parse(body) as { slug?: string; repo?: string; data?: unknown };
            const slug = sanitizeSlug(payload.slug || "diagram");
            const repo = payload.repo?.trim() ? sanitizeSlug(payload.repo) : undefined;
            const outDir = repo ? path.resolve("outputs", repo, slug) : path.resolve("outputs", slug);

            const result = await renderDiagramBundle({
              input: payload.data,
              outDir,
              name: slug,
              presets: ["wide", "column", "phone"],
              locales: ["en", "id"],
              themes: ["dark", "light"],
              formats: ["svg", "png", "webp"],
              strict: false,
            });

            if (!result.ok) {
              res.statusCode = 400;
              res.setHeader("Content-Type", "application/json");
              res.end(
                JSON.stringify({
                  ok: false,
                  errors: result.report.schemaErrors.concat(result.report.checks.flatMap((c) => c.errors)),
                }),
              );
              return;
            }

            if (repo) {
              writeRepoDiagramIndex(path.resolve("outputs", repo), repo);
            }

            res.setHeader("Content-Type", "application/json");
            res.end(
              JSON.stringify({
                ok: true,
                slug,
                repo,
                outDir: path.relative(process.cwd(), outDir),
                artifactCount: result.artifacts.length,
                zeroCrossings: result.zeroCrossings,
              }),
            );
          } catch (err) {
            res.statusCode = 500;
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify({ ok: false, errors: [err instanceof Error ? err.message : "Save failed"] }));
          }
        });
      });

      server.middlewares.use("/api/diagrams", (_req, res) => {
        const examples = collectJsonFiles(path.resolve("examples"), "examples");
        const outputs = collectJsonFiles(path.resolve("outputs"), "outputs");
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify({ items: [...outputs, ...examples], canSave: true }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), archgridLibraryPlugin()],
});
