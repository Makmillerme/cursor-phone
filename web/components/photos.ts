"use client";

export type PreparedPhoto = {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  src: string;
};

const MAX_EDGE = 1600;
const MAX_BYTES = 1_400_000;

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Можна додати лише фото");
  }

  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Це фото не відкривається у браузері");
  });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Не вдалося підготувати фото");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("Не вдалося стиснути фото"))),
      "image/jpeg",
      0.82,
    );
  });
  if (blob.size > MAX_BYTES) throw new Error("Фото завелике");

  const data = await blobToBase64(blob);
  return {
    id: crypto.randomUUID(),
    name: file.name || "фото",
    mimeType: "image/jpeg",
    data,
    src: `data:image/jpeg;base64,${data}`,
  };
}

function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Не вдалося прочитати фото"));
    reader.readAsDataURL(blob);
  });
}
