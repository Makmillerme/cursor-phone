"use client";

export type PreparedPhoto = {
  id: string;
  name: string;
  mimeType: string;
  data: string;
  src: string;
};

const MAX_EDGE = 1600;
const MAX_IMAGE_BYTES = 1_400_000;
const MAX_FILE_BYTES = 4_000_000;

export async function preparePhoto(file: File): Promise<PreparedPhoto> {
  return prepareAttachment(file);
}

export async function prepareAttachment(file: File): Promise<PreparedPhoto> {
  let raster =
    file.type.startsWith("image/") && file.type !== "image/svg+xml" && file.type !== "image/svg";
  // Android gallery often omits MIME — probe with createImageBitmap.
  if (!raster && !file.type) {
    try {
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      raster = true;
    } catch {
      /* not a decodeable image */
    }
  }
  if (raster) {
    try {
      return await compressImage(file);
    } catch {
      /* send the original file instead of failing the attach */
    }
  }
  if (file.size === 0) throw new Error("Порожній файл");
  if (file.size > MAX_FILE_BYTES) throw new Error("Файл завеликий");
  const data = await blobToBase64(file);
  const mimeType =
    file.type ||
    mimeFromName(file.name) ||
    (raster ? "image/jpeg" : "application/octet-stream");
  const preview = raster || mimeType.startsWith("image/");
  return {
    id: crypto.randomUUID(),
    name: file.name || "файл",
    mimeType,
    data,
    src: preview ? `data:${mimeType};base64,${data}` : "",
  };
}

async function compressImage(file: File): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("Це зображення не відкривається у браузері");
  });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Не вдалося підготувати зображення");
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("Не вдалося стиснути зображення"))),
      "image/jpeg",
      0.82,
    );
  });
  if (blob.size > MAX_IMAGE_BYTES) throw new Error("Зображення завелике");

  const data = await blobToBase64(blob);
  return {
    id: crypto.randomUUID(),
    name: file.name || "фото",
    mimeType: "image/jpeg",
    data,
    src: `data:image/jpeg;base64,${data}`,
  };
}

function mimeFromName(name: string) {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "application/pdf";
  if (ext === "json") return "application/json";
  if (ext === "csv") return "text/csv";
  if (ext === "txt" || ext === "md" || ext === "log") return "text/plain";
  if (ext === "ts" || ext === "tsx" || ext === "js" || ext === "jsx" || ext === "mjs") return "text/plain";
  if (ext === "css" || ext === "html" || ext === "xml" || ext === "svg") return "text/plain";
  if (ext === "zip") return "application/zip";
  if (ext === "mp3") return "audio/mpeg";
  if (ext === "mp4") return "video/mp4";
  if (ext === "webp") return "image/webp";
  if (ext === "png") return "image/png";
  if (ext === "gif") return "image/gif";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return "";
}

function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      const comma = result.indexOf(",");
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error("Не вдалося прочитати файл"));
    reader.readAsDataURL(blob);
  });
}
