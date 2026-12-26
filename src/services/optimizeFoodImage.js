const SUPPORTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const MAX_INPUT_BYTES = 5 * 1024 * 1024;
const MAX_OUTPUT_EDGE = 1600;
const REENCODE_THRESHOLD_BYTES = 1024 * 1024;
const LOSSY_QUALITY = 0.84;

function readBlobAsDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("Could not encode the optimized photo."));
    reader.onerror = () => reject(new Error("Could not read the optimized photo."));
    reader.readAsDataURL(blob);
  });
}

function canvasBlob(canvas, mimeType) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("Could not compress the selected photo.")), mimeType, mimeType === "image/png" ? undefined : LOSSY_QUALITY);
  });
}

export async function optimizeFoodImage(file, options = {}) {
  const now = options.now || (() => performance.now());
  const startedAt = now();
  if (!file || !SUPPORTED_IMAGE_TYPES.has(file.type) || !Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_INPUT_BYTES) {
    throw new Error("Choose a non-empty JPEG, PNG or WebP image up to 5 MB.");
  }

  const createBitmap = options.createImageBitmap || globalThis.createImageBitmap;
  const createCanvas = options.createCanvas || (() => document.createElement("canvas"));
  const readAsDataUrl = options.readAsDataUrl || readBlobAsDataUrl;
  let output = file;
  let width = null;
  let height = null;
  let bitmap;
  try {
    if (createBitmap) {
      bitmap = await createBitmap(file);
      width = bitmap.width;
      height = bitmap.height;
      if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) throw new Error("The selected image has invalid dimensions.");
      const longestEdge = Math.max(width, height);
      if (longestEdge > MAX_OUTPUT_EDGE || file.size > REENCODE_THRESHOLD_BYTES) {
        const scale = Math.min(1, MAX_OUTPUT_EDGE / longestEdge);
        const outputWidth = Math.max(1, Math.round(width * scale));
        const outputHeight = Math.max(1, Math.round(height * scale));
        const canvas = createCanvas();
        canvas.width = outputWidth;
        canvas.height = outputHeight;
        const context = canvas.getContext("2d");
        if (!context) throw new Error("Photo preprocessing is unavailable in this browser.");
        context.drawImage(bitmap, 0, 0, outputWidth, outputHeight);
        const compressed = await canvasBlob(canvas, file.type);
        if (compressed.type === file.type && compressed.size > 0 && compressed.size <= MAX_INPUT_BYTES) output = compressed;
      }
    }
  } finally {
    bitmap?.close?.();
  }

  const dataUrl = await readAsDataUrl(output);
  return {
    dataUrl,
    originalBytes: file.size,
    optimizedBytes: output.size,
    preprocessingMs: Math.max(0, Math.round(now() - startedAt)),
    width,
    height,
    outputMimeType: output.type,
  };
}
