import { useEffect, useMemo, useRef, useState } from "react";
import { DiagramSvg } from "../engine/DiagramSvg";
import { drawnDiagram } from "../engine/layout";
import { optimizeArchitecture } from "../engine/optimize";
import type { Architecture, ArchitectureEdgeInput, ArchitectureNodeInput, Locale, NodeKind } from "../engine/schema";
import { serializeDiagramSvg } from "../engine/serializeSvg";
import { DIAGRAM_WORDS, diagramSummary, resolveArchitecture } from "../engine/text";
import type { DiagramTheme } from "../engine/themes";
import { validateArchitecture, type LayoutCheckResult, type PresetName } from "../engine/validate";
import { BUILTIN_EXAMPLES, type DiagramEntry } from "./examples";
import { svgToRasterBlob } from "./exportRaster";

type ViewFilter = "all" | "wide" | "column" | "phone";
type EditorTab = "visual" | "json";
type BgMode = "card" | "transparent";

const NODE_KINDS: NodeKind[] = ["client", "service", "ai", "data", "human", "external"];

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function readLocalized(val: string | { en: string; id: string } | undefined, loc: Locale): string {
  if (!val) return "";
  return typeof val === "string" ? val : val[loc];
}

function writeLocalized(
  current: string | { en: string; id: string } | undefined,
  loc: Locale,
  next: string,
): string | { en: string; id: string } {
  if (!current || typeof current === "string") {
    return next;
  }
  return { ...current, [loc]: next };
}

function PanZoomViewport({
  zoom,
  children,
}: {
  zoom: number | "fit";
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ x: number; y: number; left: number; top: number } | null>(null);

  const onMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (zoom === "fit" || !ref.current) return;
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      left: ref.current.scrollLeft,
      top: ref.current.scrollTop,
    };
  };

  const onMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragRef.current || !ref.current) return;
    ref.current.scrollLeft = dragRef.current.left - (e.clientX - dragRef.current.x);
    ref.current.scrollTop = dragRef.current.top - (e.clientY - dragRef.current.y);
  };

  const stopDrag = () => {
    dragRef.current = null;
  };

  return (
    <div
      ref={ref}
      className="svg-pan-wrap"
      onMouseDown={onMouseDown}
      onMouseMove={onMouseMove}
      onMouseUp={stopDrag}
      onMouseLeave={stopDrag}
    >
      <div
        className={`svg-zoom-inner ${zoom === "fit" ? "svg-fit" : ""}`}
        style={zoom === "fit" ? undefined : { zoom }}
      >
        {children}
      </div>
    </div>
  );
}

export function App() {
  const initialParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const initialExample =
    BUILTIN_EXAMPLES.find((ex) => ex.id.endsWith(initialParams?.get("example") ?? "__none__")) ??
    BUILTIN_EXAMPLES[0];
  const initialTheme: DiagramTheme = initialParams?.get("theme") === "light" ? "light" : "dark";
  const initialViewParam = initialParams?.get("view");
  const initialView: ViewFilter =
    initialViewParam === "wide" || initialViewParam === "column" || initialViewParam === "phone"
      ? initialViewParam
      : "all";
  const initialTab: EditorTab = initialParams?.get("tab") === "json" ? "json" : "visual";

  const [library, setLibrary] = useState<(DiagramEntry & { repo?: string; slug?: string })[]>(BUILTIN_EXAMPLES);
  const [canSaveDisk, setCanSaveDisk] = useState(false);
  const [selectedId, setSelectedId] = useState<string>(initialExample.id);
  const [repoGroup, setRepoGroup] = useState<string>("");
  const [slug, setSlug] = useState<string>(initialExample.label.split("/").pop() || "diagram");
  const [jsonText, setJsonText] = useState<string>(() => JSON.stringify(initialExample.data, null, 2));
  const [locale, setLocale] = useState<Locale>("en");
  const [theme, setTheme] = useState<DiagramTheme>(initialTheme);
  const [viewFilter, setViewFilter] = useState<ViewFilter>(initialView);
  const [editorTab, setEditorTab] = useState<EditorTab>(initialTab);
  const [bgMode, setBgMode] = useState<BgMode>("card");
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const loadLibrary = async () => {
    try {
      const res = await fetch("/api/diagrams");
      if (!res.ok) return;
      const payload = (await res.json()) as {
        items?: (DiagramEntry & { repo?: string; slug?: string })[];
        canSave?: boolean;
      };
      if (payload.items?.length) setLibrary(payload.items);
      if (payload.canSave) setCanSaveDisk(true);
    } catch {
      // Static build uses BUILTIN_EXAMPLES only.
    }
  };

  useEffect(() => {
    void loadLibrary();
  }, []);

  const parsedState = useMemo(() => {
    try {
      const raw = JSON.parse(jsonText) as unknown;
      return { raw, parseError: null as string | null };
    } catch (err) {
      return { raw: null, parseError: err instanceof Error ? err.message : "Invalid JSON" };
    }
  }, [jsonText]);

  const activePresets: PresetName[] = useMemo(
    () => (viewFilter === "all" ? ["wide", "column", "phone"] : [viewFilter]),
    [viewFilter],
  );

  const report = useMemo(() => {
    if (parsedState.parseError) return null;
    return validateArchitecture(parsedState.raw, { locales: [locale], presets: activePresets });
  }, [parsedState.parseError, parsedState.raw, locale, activePresets]);

  const validArch = useMemo(() => {
    if (parsedState.parseError || !report || report.schemaErrors.length > 0) return null;
    return parsedState.raw as Architecture;
  }, [parsedState.parseError, parsedState.raw, report]);

  const summaryText = useMemo(() => {
    if (!validArch) return "";
    const resolved = resolveArchitecture(validArch, locale);
    return diagramSummary(resolved, DIAGRAM_WORDS[locale]);
  }, [validArch, locale]);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 2200);
  };

  const selectDiagram = (id: string) => {
    const found = library.find((item) => item.id === id);
    if (!found) return;
    setSelectedId(found.id);
    setRepoGroup(found.repo ?? "");
    setSlug(found.slug ?? (found.label.split("/").pop() || "diagram"));
    setJsonText(JSON.stringify(found.data, null, 2));
  };

  const updateArch = (updater: (prev: Architecture) => Architecture) => {
    if (!validArch) return;
    const next = updater(structuredClone(validArch));
    setJsonText(JSON.stringify(next, null, 2));
  };

  const handleAutoOptimize = () => {
    if (!validArch) return;
    const res = optimizeArchitecture(validArch, { presets: ["wide", "column", "phone"], locales: ["en", "id"] });
    if (res.changed) {
      setJsonText(JSON.stringify(res.architecture, null, 2));
      notify(res.after.zeroCrossings ? "Optimized: 0 crossings" : "Optimized layout");
    } else {
      notify(res.after.zeroCrossings ? "Already 0 crossings" : "No better row order found");
    }
  };

  const handleSaveToOutputs = async () => {
    if (!validArch || !canSaveDisk) return;
    setSaving(true);
    try {
      const res = await fetch("/api/diagrams/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          slug: slug || "diagram",
          repo: repoGroup.trim() || undefined,
          data: validArch,
        }),
      });
      const payload = (await res.json()) as { ok: boolean; outDir?: string; artifactCount?: number; errors?: string[] };
      if (!res.ok || !payload.ok) {
        notify(payload.errors?.[0] ?? "Save failed");
      } else {
        await loadLibrary();
        notify(`Saved ${payload.artifactCount} files -> ${payload.outDir}`);
      }
    } catch {
      notify("Save request failed");
    } finally {
      setSaving(false);
    }
  };

  const handleCopyJson = async () => {
    await navigator.clipboard.writeText(jsonText);
    notify("JSON copied");
  };

  const handleDownloadJson = () => {
    downloadBlob(
      `${slug || "diagram"}.json`,
      new Blob([`${jsonText.trim()}\n`], { type: "application/json" }),
    );
  };

  const makeSvg = (check: LayoutCheckResult) =>
    serializeDiagramSvg(drawnDiagram(check.layout), {
      background: bgMode,
      theme,
      title: summaryText,
    });

  const handleCopySvg = async (check: LayoutCheckResult) => {
    await navigator.clipboard.writeText(makeSvg(check));
    notify(`Copied ${check.preset} SVG`);
  };

  const handleDownloadSvg = (check: LayoutCheckResult) => {
    downloadBlob(
      `${slug || "diagram"}.${check.preset}.${theme}.${check.locale}.svg`,
      new Blob([makeSvg(check)], { type: "image/svg+xml" }),
    );
  };

  const handleDownloadRaster = async (check: LayoutCheckResult, format: "png" | "webp") => {
    const blob = await svgToRasterBlob(makeSvg(check), format, 2);
    downloadBlob(`${slug || "diagram"}.${check.preset}.${theme}.${check.locale}.${format}`, blob);
  };

  const handleDownloadAllSvgs = () => {
    if (!report) return;
    for (const check of report.checks) {
      handleDownloadSvg(check);
    }
  };

  const addNode = () => {
    updateArch((arch) => {
      const idx = arch.nodes.length + 1;
      const maxLayer = arch.nodes.reduce((m, n) => Math.max(m, n.layer), 0);
      arch.nodes.push({
        id: `node-${idx}`,
        label: { en: `Service ${idx}`, id: `Layanan ${idx}` },
        layer: maxLayer,
        row: arch.nodes.filter((n) => n.layer === maxLayer).length,
        kind: "service",
      });
      return arch;
    });
  };

  const addEdge = () => {
    updateArch((arch) => {
      if (arch.nodes.length < 2) return arch;
      arch.edges.push({
        from: arch.nodes[0].id,
        to: arch.nodes[1].id,
        label: "request",
      });
      return arch;
    });
  };

  const updateNode = (index: number, patch: Partial<ArchitectureNodeInput>) => {
    updateArch((arch) => {
      const oldId = arch.nodes[index].id;
      const nextNode = { ...arch.nodes[index], ...patch };
      arch.nodes[index] = nextNode;
      if (patch.id && patch.id !== oldId) {
        for (const e of arch.edges) {
          if (e.from === oldId) e.from = patch.id;
          if (e.to === oldId) e.to = patch.id;
        }
      }
      return arch;
    });
  };

  const removeNode = (index: number) => {
    updateArch((arch) => {
      const removed = arch.nodes[index].id;
      arch.nodes.splice(index, 1);
      arch.edges = arch.edges.filter((e) => e.from !== removed && e.to !== removed);
      return arch;
    });
  };

  const updateEdge = (index: number, patch: Partial<ArchitectureEdgeInput>) => {
    updateArch((arch) => {
      arch.edges[index] = { ...arch.edges[index], ...patch };
      return arch;
    });
  };

  const removeEdge = (index: number) => {
    updateArch((arch) => {
      arch.edges.splice(index, 1);
      return arch;
    });
  };

  const numericZoom = zoom === "fit" ? 1 : zoom;

  return (
    <div className="shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" />
          <div>
            <div className="brand-title">ArchGrid</div>
            <div className="brand-sub font-mono">Architecture Diagram Studio</div>
          </div>
        </div>

        <div className="toolbar">
          <select
            className="select font-mono"
            value={selectedId}
            onChange={(e) => selectDiagram(e.target.value)}
            aria-label="Load diagram"
          >
            {library.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>

          <div className="seg" role="group" aria-label="Preset filter">
            {(["all", "wide", "column", "phone"] as const).map((v) => (
              <button
                key={v}
                type="button"
                className={viewFilter === v ? "active" : ""}
                onClick={() => setViewFilter(v)}
              >
                {v === "all" ? "All 3" : v}
              </button>
            ))}
          </div>

          <div className="seg" role="group" aria-label="Theme">
            {(["dark", "light"] as const).map((t) => (
              <button
                key={t}
                type="button"
                className={theme === t ? "active" : ""}
                onClick={() => setTheme(t)}
              >
                {t === "dark" ? "Dark" : "Light"}
              </button>
            ))}
          </div>

          <div className="seg" role="group" aria-label="Locale">
            {(["en", "id"] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                className={locale === loc ? "active font-mono" : "font-mono"}
                onClick={() => setLocale(loc)}
              >
                {loc.toUpperCase()}
              </button>
            ))}
          </div>

          <div className="seg" role="group" aria-label="SVG Background">
            {(["card", "transparent"] as const).map((bg) => (
              <button
                key={bg}
                type="button"
                className={bgMode === bg ? "active" : ""}
                onClick={() => setBgMode(bg)}
              >
                {bg === "card" ? "Card" : "Clear"}
              </button>
            ))}
          </div>

          <button type="button" className="btn accent" disabled={!validArch} onClick={handleAutoOptimize}>
            Auto-Solve 0x
          </button>

          {canSaveDisk && (
            <button
              type="button"
              className="btn primary"
              disabled={!validArch || saving}
              onClick={handleSaveToOutputs}
            >
              {saving ? "Saving..." : "Save to outputs/"}
            </button>
          )}

          <button type="button" className="btn" onClick={handleCopyJson}>
            {toast ?? "Copy JSON"}
          </button>
          <button type="button" className="btn" onClick={handleDownloadJson}>
            JSON
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!report || !report.ok}
            onClick={handleDownloadAllSvgs}
          >
            SVG{activePresets.length > 1 ? "s" : ""}
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="editor-pane">
          <div className="pane-tabs">
            <div className="seg">
              <button
                type="button"
                className={editorTab === "visual" ? "active" : ""}
                onClick={() => setEditorTab("visual")}
              >
                Visual Builder
              </button>
              <button
                type="button"
                className={editorTab === "json" ? "active" : ""}
                onClick={() => setEditorTab("json")}
              >
                JSON Editor
              </button>
            </div>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                className="input font-mono"
                style={{ maxWidth: 110 }}
                value={repoGroup}
                onChange={(e) => setRepoGroup(e.target.value)}
                placeholder="repo (opt)"
                aria-label="Repository group"
                title="Optional repo subfolder under outputs/<repo>/<slug>"
              />
              <input
                className="input font-mono"
                style={{ maxWidth: 150 }}
                value={slug}
                onChange={(e) => setSlug(e.target.value)}
                placeholder="diagram-slug"
                aria-label="Export slug"
              />
            </div>
          </div>

          <div className="editor-scroll">
            {parsedState.parseError && <div className="error-box font-mono">JSON Error: {parsedState.parseError}</div>}
            {report && report.schemaErrors.length > 0 && (
              <div className="error-box font-mono">
                {report.schemaErrors.map((err, i) => (
                  <div key={i}>• {err}</div>
                ))}
              </div>
            )}

            {editorTab === "json" || !validArch ? (
              <textarea
                className="json-area font-mono"
                value={jsonText}
                onChange={(e) => setJsonText(e.target.value)}
                spellCheck={false}
              />
            ) : (
              <>
                <div>
                  <div className="section-header">
                    <span className="section-title font-mono">Nodes ({validArch.nodes.length})</span>
                    <button type="button" className="btn sm primary" onClick={addNode}>
                      + Add Node
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {validArch.nodes.map((node, i) => (
                      <div key={i} className="item-card">
                        <div className="row-3">
                          <div className="field">
                            <label>ID</label>
                            <input
                              className="input font-mono"
                              value={node.id}
                              onChange={(e) => updateNode(i, { id: e.target.value })}
                            />
                          </div>
                          <div className="field">
                            <label>Kind</label>
                            <select
                              className="input"
                              value={node.kind}
                              onChange={(e) => updateNode(i, { kind: e.target.value as NodeKind })}
                            >
                              {NODE_KINDS.map((k) => (
                                <option key={k} value={k}>
                                  {k}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label>Group</label>
                            <input
                              className="input"
                              value={node.group ?? ""}
                              placeholder="Optional"
                              onChange={(e) =>
                                updateNode(i, { group: e.target.value ? e.target.value : undefined })
                              }
                            />
                          </div>
                        </div>

                        <div className="row-2">
                          <div className="field">
                            <label>Label ({locale.toUpperCase()})</label>
                            <input
                              className="input"
                              value={readLocalized(node.label, locale)}
                              onChange={(e) =>
                                updateNode(i, { label: writeLocalized(node.label, locale, e.target.value) })
                              }
                            />
                          </div>
                          <div className="field">
                            <label>Sublabel ({locale.toUpperCase()})</label>
                            <input
                              className="input"
                              value={node.sublabel ? node.sublabel[locale] : ""}
                              placeholder="Optional"
                              onChange={(e) => {
                                const val = e.target.value;
                                if (!val && !node.sublabel) return;
                                if (!val && node.sublabel && !node.sublabel[locale === "en" ? "id" : "en"]) {
                                  updateNode(i, { sublabel: undefined });
                                } else {
                                  const other = node.sublabel?.[locale === "en" ? "id" : "en"] || val;
                                  updateNode(i, {
                                    sublabel:
                                      locale === "en"
                                        ? { en: val || other, id: other }
                                        : { en: other, id: val || other },
                                  });
                                }
                              }}
                            />
                          </div>
                        </div>

                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <div style={{ display: "flex", gap: 8 }}>
                            <div className="field" style={{ width: 72 }}>
                              <label>Layer</label>
                              <input
                                type="number"
                                min={0}
                                className="input font-mono"
                                value={node.layer}
                                onChange={(e) => updateNode(i, { layer: Math.max(0, Number(e.target.value) || 0) })}
                              />
                            </div>
                            <div className="field" style={{ width: 72 }}>
                              <label>Row</label>
                              <input
                                type="number"
                                min={0}
                                className="input font-mono"
                                value={node.row}
                                onChange={(e) => updateNode(i, { row: Math.max(0, Number(e.target.value) || 0) })}
                              />
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn sm danger"
                            disabled={validArch.nodes.length <= 1}
                            onClick={() => removeNode(i)}
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="section-header">
                    <span className="section-title font-mono">Edges ({validArch.edges.length})</span>
                    <button type="button" className="btn sm primary" onClick={addEdge}>
                      + Add Edge
                    </button>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {validArch.edges.map((edge, i) => (
                      <div key={i} className="item-card">
                        <div className="row-2">
                          <div className="field">
                            <label>From</label>
                            <select
                              className="input font-mono"
                              value={edge.from}
                              onChange={(e) => updateEdge(i, { from: e.target.value })}
                            >
                              {validArch.nodes.map((n) => (
                                <option key={n.id} value={n.id}>
                                  {n.id}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div className="field">
                            <label>To</label>
                            <select
                              className="input font-mono"
                              value={edge.to}
                              onChange={(e) => updateEdge(i, { to: e.target.value })}
                            >
                              {validArch.nodes.map((n) => (
                                <option key={n.id} value={n.id}>
                                  {n.id}
                                </option>
                              ))}
                            </select>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                          <div className="field" style={{ flex: 1 }}>
                            <label>Label ({locale.toUpperCase()})</label>
                            <input
                              className="input"
                              value={readLocalized(edge.label, locale)}
                              placeholder="Optional"
                              onChange={(e) => {
                                const val = e.target.value;
                                updateEdge(i, {
                                  label: val ? writeLocalized(edge.label, locale, val) : undefined,
                                });
                              }}
                            />
                          </div>
                          <label className="checkbox-row">
                            <input
                              type="checkbox"
                              checked={Boolean(edge.async)}
                              onChange={(e) => updateEdge(i, { async: e.target.checked ? true : undefined })}
                            />
                            async
                          </label>
                          <button type="button" className="btn sm danger" onClick={() => removeEdge(i)}>
                            Delete
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}
          </div>
        </section>

        <section className="preview-pane">
          <div className="status-bar">
            <div className="status-group">
              {report && report.schemaErrors.length === 0 ? (
                <>
                  <span className={`pill font-mono ${report.ok ? "ok" : "err"}`}>
                    {report.ok ? "Soundness: OK" : "Soundness: Errors"}
                  </span>
                  <span className={`pill font-mono ${report.zeroCrossings ? "ok" : "warn"}`}>
                    {report.zeroCrossings ? "Crossings: 0" : "Crossings > 0"}
                  </span>
                  {report.checks.map((c) => (
                    <span
                      key={`${c.preset}-${c.locale}`}
                      className={`pill font-mono ${c.errors.length ? "err" : c.crossings > 0 ? "warn" : ""}`}
                    >
                      {c.preset}: {c.width}x{c.height} (x={c.crossings})
                    </span>
                  ))}
                </>
              ) : (
                <span className="pill err font-mono">Fix JSON/Schema errors to preview</span>
              )}
            </div>

            <div className="seg" role="group" aria-label="Zoom controls">
              <button
                type="button"
                className={zoom === "fit" ? "active font-mono" : "font-mono"}
                onClick={() => setZoom("fit")}
              >
                Fit
              </button>
              <button
                type="button"
                className="font-mono"
                onClick={() => setZoom(Math.max(0.5, Number((numericZoom - 0.15).toFixed(2))))}
              >
                -
              </button>
              <button
                type="button"
                className={zoom === 1 ? "active font-mono" : "font-mono"}
                onClick={() => setZoom(1)}
              >
                {zoom === "fit" ? "100%" : `${Math.round(zoom * 100)}%`}
              </button>
              <button
                type="button"
                className="font-mono"
                onClick={() => setZoom(Math.min(2.2, Number((numericZoom + 0.15).toFixed(2))))}
              >
                +
              </button>
            </div>
          </div>

          <div className="preview-scroll">
            {report?.checks.map((c) => (
              <article
                key={`${c.preset}-${c.locale}`}
                className={`diagram-card ${theme === "light" ? "light-card" : ""} ${bgMode === "transparent" ? "transparent-bg" : ""}`}
              >
                <div className="diagram-card-head">
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span className="font-mono" style={{ fontSize: 13, fontWeight: 600 }}>
                      {c.preset} ({theme}, {c.locale})
                    </span>
                    <span className="pill font-mono">
                      {c.width} × {c.height}
                    </span>
                    <span className={`pill font-mono ${c.crossings === 0 ? "ok" : "warn"}`}>
                      crossings={c.crossings}
                    </span>
                  </div>
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    <button type="button" className="btn sm" onClick={() => void handleCopySvg(c)}>
                      Copy SVG
                    </button>
                    <button type="button" className="btn sm" onClick={() => handleDownloadSvg(c)}>
                      .svg
                    </button>
                    <button type="button" className="btn sm" onClick={() => void handleDownloadRaster(c, "png")}>
                      .png 2x
                    </button>
                    <button type="button" className="btn sm" onClick={() => void handleDownloadRaster(c, "webp")}>
                      .webp 2x
                    </button>
                  </div>
                </div>

                {c.errors.length > 0 && (
                  <div className="error-box font-mono" style={{ marginBottom: 12 }}>
                    {c.errors.map((err, i) => (
                      <div key={i}>• {err}</div>
                    ))}
                  </div>
                )}

                <PanZoomViewport zoom={zoom}>
                  <DiagramSvg layout={drawnDiagram(c.layout)} theme={theme} ariaLabel={summaryText} />
                </PanZoomViewport>
              </article>
            ))}

            {summaryText && (
              <div className="summary-box">
                <div className="section-title font-mono" style={{ marginBottom: 6 }}>
                  Accessible Summary & GitHub Embed
                </div>
                <div style={{ marginBottom: 8 }}>{summaryText}</div>
                <code className="font-mono" style={{ color: "var(--cyan)", fontSize: 11 }}>
                  {`<img alt="${slug || "diagram"} architecture" src="./wide/${theme}/${slug || "diagram"}.${locale}.svg" />`}
                </code>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
