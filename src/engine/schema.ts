import { z } from "zod";

export const LocaleSchema = z.enum(["en", "id"]);
export type Locale = z.infer<typeof LocaleSchema>;

export const nonEmpty = z.string().trim().min(1);

export const SlugSchema = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase kebab-case slug (a-z, 0-9, hyphens)");

export const LocalizedTextSchema = z.strictObject({
  en: nonEmpty,
  id: nonEmpty,
});
export type LocalizedText = z.infer<typeof LocalizedTextSchema>;

export const ArchitectureLabelSchema = z.union([nonEmpty, LocalizedTextSchema]);

export const NodeKindSchema = z.enum(["client", "service", "ai", "data", "human", "external"]);
export type NodeKind = z.infer<typeof NodeKindSchema>;

export const ArchitectureNodeSchema = z.strictObject({
  id: SlugSchema,
  label: ArchitectureLabelSchema,
  sublabel: LocalizedTextSchema.optional(),
  layer: z.number().int().min(0),
  row: z.number().int().min(0),
  kind: NodeKindSchema,
  /** Optional frame around related nodes in the drawn diagram (for example a cloud or platform name). */
  group: nonEmpty.optional(),
});
export type ArchitectureNodeInput = z.infer<typeof ArchitectureNodeSchema>;

export const ArchitectureEdgeSchema = z.strictObject({
  from: SlugSchema,
  to: SlugSchema,
  label: ArchitectureLabelSchema.optional(),
  async: z.boolean().optional(),
});
export type ArchitectureEdgeInput = z.infer<typeof ArchitectureEdgeSchema>;

export const ArchitectureSchema = z
  .strictObject({
    nodes: z.array(ArchitectureNodeSchema).min(1),
    edges: z.array(ArchitectureEdgeSchema),
  })
  .superRefine((arch, ctx) => {
    const ids = new Set<string>();
    arch.nodes.forEach((node, i) => {
      if (ids.has(node.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["nodes", i, "id"],
          message: `Duplicate node id "${node.id}"`,
        });
      }
      ids.add(node.id);
    });
    arch.edges.forEach((edge, i) => {
      for (const end of ["from", "to"] as const) {
        if (!ids.has(edge[end])) {
          ctx.addIssue({
            code: "custom",
            path: ["edges", i, end],
            message: `Unknown architecture node "${edge[end]}"`,
          });
        }
      }
    });
  });

export type Architecture = z.infer<typeof ArchitectureSchema>;

export const PostDiagramsSchema = z.record(SlugSchema, z.record(SlugSchema, ArchitectureSchema));
export type PostDiagrams = z.infer<typeof PostDiagramsSchema>;
