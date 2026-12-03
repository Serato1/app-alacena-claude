// Fotos para la IA: se achican en el teléfono antes de enviarlas (más rápido y con menos datos).
export type PickedImage = { mimeType: string; data: string; thumb: string };

/** Achica la foto (máx. 1280 px, JPEG) para enviarla rápido a la IA. */
export async function compressImage(file: File): Promise<PickedImage> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = reject;
      im.src = url;
    });
    const draw = (max: number, q: number) => {
      const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const c = document.createElement("canvas");
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL("image/jpeg", q);
    };
    const full = draw(1280, 0.8);
    return { mimeType: "image/jpeg", data: full.split(",")[1] ?? "", thumb: draw(320, 0.7) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

