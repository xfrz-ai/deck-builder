import { importPptx, type PptxDrawing, type PptxImageRequest, type PptxImportEnv, type PptxImportOptions, type PptxImportResult } from "@/lib/import/pptx-import";
import { estimateComponentText } from "@/lib/text/component-text";
import { getCanvasFont, measureTextWidth } from "@/lib/text/measure-text";
import { TEXT_FONT_FAMILIES } from "@/lib/text/text-utils";

// The PowerPoint import in the browser: fonts measured on a canvas, pictures
// cropped and scaled on a canvas, other shapes drawn with Path2D.

const MAX_FILE_BYTES = 300_000_000;
// Pictures keep at most twice the pixels they show at (sharp on a 2x screen)
// and never more than this on a side.
const MAX_IMAGE_SIDE = 3840;
// Pictures this small that need no change are kept byte for byte.
const KEEP_BYTES = 1_500_000;
const KEEP_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);

async function loadFonts() {
  const loads = TEXT_FONT_FAMILIES.flatMap((family) =>
    [400, 700].flatMap((weight) => ["", "italic "].map((style) => document.fonts.load(`${style}${getCanvasFont(family, 32, weight)}`))),
  );
  await Promise.allSettled(loads);
}

function toDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => (typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("The picture could not be read.")));
    reader.onerror = () => reject(new Error("The picture could not be read."));
    reader.readAsDataURL(blob);
  });
}

interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

async function decode(blob: Blob, fallbackWidth: number, fallbackHeight: number): Promise<Decoded | null> {
  if (blob.type !== "image/svg+xml") {
    try {
      const bitmap = await createImageBitmap(blob);
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
    } catch {
      // Some formats only decode through an <img>.
    }
  }
  const url = URL.createObjectURL(blob);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    // An SVG without a size draws at the size it shows at.
    const width = image.naturalWidth || fallbackWidth;
    const height = image.naturalHeight || fallbackHeight;
    return { source: image, width, height, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    return null;
  }
}

function hasTransparency(context: CanvasRenderingContext2D, width: number, height: number) {
  const data = context.getImageData(0, 0, width, height).data;
  for (let index = 3; index < data.length; index += 16) if (data[index] < 255) return true;
  return false;
}

// "Set Transparent Color" (a few levels of slack for compression noise) and
// grayscale, pixel by pixel.
const TRANSPARENT_TOLERANCE = 4;

function recolor(context: CanvasRenderingContext2D, width: number, height: number, transparentColor: string | undefined, grayscale: boolean) {
  const image = context.getImageData(0, 0, width, height);
  const data = image.data;
  const target = transparentColor ? [1, 3, 5].map((start) => parseInt(transparentColor.slice(start, start + 2), 16)) : null;
  for (let index = 0; index < data.length; index += 4) {
    if (target && Math.abs(data[index] - target[0]) <= TRANSPARENT_TOLERANCE && Math.abs(data[index + 1] - target[1]) <= TRANSPARENT_TOLERANCE && Math.abs(data[index + 2] - target[2]) <= TRANSPARENT_TOLERANCE) {
      data[index + 3] = 0;
    } else if (grayscale) {
      const gray = Math.round(data[index] * 0.299 + data[index + 1] * 0.587 + data[index + 2] * 0.114);
      data[index] = gray;
      data[index + 1] = gray;
      data[index + 2] = gray;
    }
  }
  context.putImageData(image, 0, 0);
}

async function prepareImage(request: PptxImageRequest): Promise<string | null> {
  const blob = new Blob([request.bytes as Uint8Array<ArrayBuffer>], { type: request.mime });
  const vector = request.mime === "image/svg+xml";
  const decoded = await decode(blob, Math.round(request.width * 2), Math.round(request.height * 2));
  if (!decoded) return null;
  try {
    const { crop } = request;
    const sourceX = decoded.width * crop.left;
    const sourceY = decoded.height * crop.top;
    const sourceWidth = decoded.width * (1 - crop.left - crop.right);
    const sourceHeight = decoded.height * (1 - crop.top - crop.bottom);
    if (sourceWidth <= 0 || sourceHeight <= 0) return null;

    const scale = Math.min(
      vector ? Infinity : 1,
      (request.width * 2) / sourceWidth,
      (request.height * 2) / sourceHeight,
      MAX_IMAGE_SIDE / sourceWidth,
      MAX_IMAGE_SIDE / sourceHeight,
    );
    const cropped = crop.left !== 0 || crop.top !== 0 || crop.right !== 0 || crop.bottom !== 0;
    const recolored = Boolean(request.transparentColor) || Boolean(request.grayscale);
    if (!cropped && !recolored && !request.flipH && !request.flipV && !request.ellipse && !vector && scale >= 1 && KEEP_TYPES.has(request.mime) && blob.size <= KEEP_BYTES) {
      return toDataUrl(blob);
    }

    const width = Math.max(1, Math.round(sourceWidth * scale));
    const height = Math.max(1, Math.round(sourceHeight * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.imageSmoothingQuality = "high";
    if (request.ellipse) {
      context.beginPath();
      context.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, Math.PI * 2);
      context.clip();
    }
    context.translate(request.flipH ? width : 0, request.flipV ? height : 0);
    context.scale(request.flipH ? -1 : 1, request.flipV ? -1 : 1);
    // A crop past the picture's edge (negative) leaves that part empty; the
    // canvas clips the source rectangle the same way.
    context.drawImage(decoded.source, sourceX, sourceY, sourceWidth, sourceHeight, 0, 0, width, height);
    if (recolored) recolor(context, width, height, request.transparentColor, Boolean(request.grayscale));
    const opaque = request.mime === "image/jpeg" && !request.ellipse && !request.transparentColor && crop.left >= 0 && crop.top >= 0 && crop.right >= 0 && crop.bottom >= 0;
    return opaque || !hasTransparency(context, width, height)
      ? canvas.toDataURL("image/jpeg", 0.9)
      : canvas.toDataURL("image/png");
  } finally {
    decoded.close();
  }
}

async function drawShape(drawing: PptxDrawing): Promise<string | null> {
  const scale = Math.min(2, 4096 / Math.max(1, drawing.width, drawing.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(drawing.width * scale));
  canvas.height = Math.max(1, Math.ceil(drawing.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.scale(scale, scale);
  context.translate(drawing.flipH ? drawing.width : 0, drawing.flipV ? drawing.height : 0);
  context.scale(drawing.flipH ? -1 : 1, drawing.flipV ? -1 : 1);
  context.translate(drawing.inset, drawing.inset);
  context.lineJoin = "round";
  for (const path of drawing.paths) {
    const shape = new Path2D(path.d);
    if (path.fill) {
      context.fillStyle = path.fill;
      context.fill(shape, "evenodd");
    }
    if (path.stroke && path.strokeWidth > 0) {
      context.strokeStyle = path.stroke;
      context.lineWidth = path.strokeWidth;
      context.setLineDash(path.dashed ? [path.strokeWidth * 4, path.strokeWidth * 3] : []);
      context.stroke(shape);
    }
  }
  return canvas.toDataURL("image/png");
}

function parseXml(source: string) {
  const document = new DOMParser().parseFromString(source, "application/xml");
  if (document.getElementsByTagName("parsererror").length > 0) throw new Error("A part of the PowerPoint file is damaged.");
  return document;
}

export async function importPptxFile(
  file: File,
  options: PptxImportOptions & { onProgress?: (slide: number, total: number) => void } = {},
): Promise<PptxImportResult> {
  if (file.size > MAX_FILE_BYTES) throw new Error("That PowerPoint file is too large to import (over 300 MB).");
  await loadFonts();
  const env: PptxImportEnv = {
    parseXml,
    measureText: (text, fontFamily, fontSize, fontWeight, italic) =>
      measureTextWidth(text, fontFamily, fontSize, fontWeight >= 600 ? 700 : 400, italic) ?? estimateComponentText(text, fontSize, fontWeight),
    prepareImage,
    drawShape,
    onProgress: options.onProgress,
  };
  return importPptx(await file.arrayBuffer(), file.name, env, options);
}
