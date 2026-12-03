/**
 * Browser-side rasterizer for static builds: converts a standalone SVG string into a 2x PNG or WebP Blob.
 */
export async function svgToRasterBlob(
  svgString: string,
  format: "png" | "webp",
  scale = 2,
): Promise<Blob> {
  const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to load SVG into browser canvas"));
      el.src = url;
    });

    const width = Math.max(1, Math.round((img.naturalWidth || img.width) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || img.height) * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0);

    const mime = format === "png" ? "image/png" : "image/webp";
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (blob) => {
          if (blob) resolve(blob);
          else reject(new Error(`Failed to encode ${format}`));
        },
        mime,
        0.94,
      );
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}
