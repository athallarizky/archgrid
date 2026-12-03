import type { Architecture, Locale, NodeKind } from "./schema";
import type { DiagramNode, DiagramText } from "./layout";

type AuthoredLabel = Architecture["nodes"][number]["label"];

export type ResolvedArchitecture = Omit<Architecture, "nodes" | "edges"> & {
  nodes: (Omit<Architecture["nodes"][number], "label"> & { label: string })[];
  edges: (Omit<Architecture["edges"][number], "label"> & { label?: string })[];
};

export const NODE_KIND_LABELS: Record<Locale, Record<NodeKind, string>> = {
  en: {
    client: "Client",
    service: "Service",
    ai: "AI",
    data: "Data",
    human: "Human",
    external: "External",
  },
  id: {
    client: "Klien",
    service: "Layanan",
    ai: "AI",
    data: "Data",
    human: "Manusia",
    external: "Eksternal",
  },
};

export const DIAGRAM_WORDS: Record<
  Locale,
  {
    flow: (from: string, to: string) => string;
    async: string;
    summary: (count: number, flows: string) => string;
  }
> = {
  en: {
    flow: (from, to) => `${from} to ${to}`,
    async: "asynchronous",
    summary: (count, flows) => `Architecture diagram with ${count} components. ${flows}`,
  },
  id: {
    flow: (from, to) => `${from} ke ${to}`,
    async: "asinkron",
    summary: (count, flows) => `Diagram arsitektur dengan ${count} komponen. ${flows}`,
  },
};

function labelFor(value: AuthoredLabel, locale: Locale): string {
  return typeof value === "string" ? value : value[locale];
}

export function resolveArchitecture(graph: Architecture, locale: Locale): ResolvedArchitecture {
  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({ ...node, label: labelFor(node.label, locale) })),
    edges: graph.edges.map(({ label, ...edge }) =>
      label === undefined ? edge : { ...edge, label: labelFor(label, locale) },
    ),
  };
}

/** Node texts for `layoutArchitecture`: localized kind, label, and sublabel. */
export function diagramTexts(
  locale: Locale,
  kindLabel: (kind: DiagramNode["kind"]) => string = (kind) => NODE_KIND_LABELS[locale][kind],
): (node: DiagramNode) => DiagramText {
  return (n) => ({
    kind: kindLabel(n.kind).toLocaleUpperCase(locale),
    label: n.label,
    sublabel: n.sublabel?.[locale],
  });
}

/** Accessible text summary of the diagram's component count and flows. */
export function diagramSummary(
  architecture: ResolvedArchitecture,
  words: {
    flow: (from: string, to: string) => string;
    async: string;
    summary: (count: number, flows: string) => string;
  },
): string {
  const byId = new Map(architecture.nodes.map((n) => [n.id, n.label]));
  const flows = architecture.edges
    .map((e) =>
      [words.flow(byId.get(e.from)!, byId.get(e.to)!), e.label, e.async ? words.async : undefined]
        .filter(Boolean)
        .join(", "),
    )
    .join("; ");
  return words.summary(architecture.nodes.length, `${flows}.`);
}
