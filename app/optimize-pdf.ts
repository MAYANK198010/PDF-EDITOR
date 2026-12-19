import { compactResources } from "./compact-resources";
import { Jpeg2000Encoder, Jpeg2000UnavailableError } from "./jpeg2000";
import { PDFDocument, PDFName, PDFRawStream, PDFNumber, PDFArray, PDFRef, decodePDFRawStream } from "pdf-lib";

export type CompressionFormat = "jpeg" | "jpeg2000";

export type CompressionOptions = {
  format?: CompressionFormat;
  /** Decimal bytes, not KiB. When set, retain the original image dimensions. */
  target?: number;
  allowGrayscale?: boolean;
  onProgress?: (message: string) => void;
};

export type CompressionResult = {
  bytes: Uint8Array;
  changed: number;
  duplicates: number;
  quality: number | null;
  format: CompressionFormat | null;
  grayscaleImages: number;
};

const MIN_QUALITY = .01;
const COLOR_FLOOR = .40;
const MAX_IMAGE_PIXELS = 16_000_000;
const n = PDFName.of;

type ImageSource = {
  ref: PDFRef;
  stream: PDFRawStream;
  width: number;
  height: number;
  jpeg: boolean;
  gray: boolean;
  iccRGB: boolean;
};

function findImages(doc: PDFDocument): ImageSource[] {
  const objects = doc.context.enumerateIndirectObjects();
  const masks = new Set<PDFRef>();
  for (const [, obj] of objects) {
    if (!(obj instanceof PDFRawStream)) continue;
    for (const key of ["Mask", "SMask"]) {
      const mask = obj.dict.get(n(key));
      if (mask instanceof PDFRef) masks.add(mask);
    }
  }
  const sources: ImageSource[] = [];
  for (const [ref, obj] of objects) {
    if (!(obj instanceof PDFRawStream) || masks.has(ref)) continue;
    const d = obj.dict;
    if (d.get(n("Subtype")) !== n("Image")) continue;
    // Avoid changing transparency, decoding, alternate image or mask semantics.
    if (["Mask", "SMask", "SMaskInData", "Decode", "DecodeParms", "ImageMask", "Alternates", "OPI"].some(key => d.has(n(key)))) continue;
    const filter = d.get(n("Filter")), color = d.get(n("ColorSpace"));
    const jpeg = filter === n("DCTDecode"), flate = filter === n("FlateDecode");
    const gray = color === n("DeviceGray");
    const profile = color instanceof PDFArray && color.size() === 2 && color.get(0) === n("ICCBased") ? doc.context.lookup(color.get(1)) : undefined;
    const channels = profile instanceof PDFRawStream ? profile.dict.get(n("N")) : undefined;
    const iccRGB = flate && channels instanceof PDFNumber && channels.asNumber() === 3;
    if ((!jpeg && !flate) || (!gray && color !== n("DeviceRGB") && !iccRGB)) continue;
    const w = d.get(n("Width")), h = d.get(n("Height")), bits = d.get(n("BitsPerComponent"));
    if (!(w instanceof PDFNumber) || !(h instanceof PDFNumber) || !(bits instanceof PDFNumber) || bits.asNumber() !== 8) continue;
    const width = w.asNumber(), height = h.asNumber();
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 || width * height > MAX_IMAGE_PIXELS || obj.getContents().length < 8192) continue;
    sources.push({ ref, stream: obj, width, height, jpeg, gray, iccRGB });
  }
  return sources;
}

async function encodeImage(
  image: ImageSource,
  quality: number,
  preserveResolution: boolean,
  grayscale: boolean,
  doc: PDFDocument,
  wavelet?: { encoder: Jpeg2000Encoder; targetBytes: number },
): Promise<{ stream: PDFRawStream; grayscaled: boolean } | null> {
  const { stream, width, height, jpeg, gray, iccRGB } = image;
  const original = stream.getContents();
  let bitmap: ImageBitmap | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    if (jpeg) {
      bitmap = await createImageBitmap(new Blob([new Uint8Array(original)], { type: "image/jpeg" }), { imageOrientation: "none", colorSpaceConversion: "none" });
      if (bitmap.width !== width || bitmap.height !== height) return null;
      ctx.drawImage(bitmap, 0, 0);
    } else {
      const raw = decodePDFRawStream(stream).decode();
      const channels = gray ? 1 : 3;
      if (raw.length !== width * height * channels) return null;
      const pixels = ctx.createImageData(width, height);
      for (let i = 0, j = 0; i < raw.length; i += channels, j += 4) {
        pixels.data[j] = raw[i];
        pixels.data[j + 1] = gray ? raw[i] : raw[i + 1];
        pixels.data[j + 2] = gray ? raw[i] : raw[i + 2];
        pixels.data[j + 3] = 255;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    if (wavelet) {
      // The standard JP2 container uses DeviceRGB or DeviceGray. Do not
      // reinterpret profiled images, and never resample in this mode.
      const mono = gray || grayscale;
      const channels = mono ? 1 : 3;
      const rgba = ctx.getImageData(0, 0, width, height).data;
      const pixels = new Uint8Array(width * height * channels);
      for (let i = 0, j = 0; i < rgba.length; i += 4) {
        if (mono) {
          pixels[j++] = gray ? rgba[i] : Math.round(.299 * rgba[i] + .587 * rgba[i + 1] + .114 * rgba[i + 2]);
        } else {
          pixels[j++] = rgba[i];
          pixels[j++] = rgba[i + 1];
          pixels[j++] = rgba[i + 2];
        }
      }
      const bytes = await wavelet.encoder.encode(pixels, width, height, channels, wavelet.targetBytes);
      if (bytes.length >= original.length) return null;
      const dict = stream.dict.clone(doc.context);
      dict.set(n("Length"), PDFNumber.of(bytes.length));
      dict.set(n("Filter"), n("JPXDecode"));
      dict.set(n("ColorSpace"), n(mono ? "DeviceGray" : "DeviceRGB"));
      // Width, Height and BitsPerComponent remain as in the original dictionary.
      return { stream: PDFRawStream.of(dict, bytes), grayscaled: grayscale && !gray };
    }

    // Keep ICC-managed images in their original color space. The native canvas
    // JPEG encoder may store neutral RGB as three components, so do not tag it DeviceGray.
    const grayscaled = grayscale && !gray && !iccRGB;
    if (grayscaled) {
      const pixels = ctx.getImageData(0, 0, width, height);
      for (let i = 0; i < pixels.data.length; i += 4) {
        const luma = Math.round(.299 * pixels.data[i] + .587 * pixels.data[i + 1] + .114 * pixels.data[i + 2]);
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = luma;
      }
      ctx.putImageData(pixels, 0, 0);
    }
    const scale = preserveResolution || iccRGB ? 1 : Math.min(1, (quality <= .65 ? 1800 : quality <= .76 ? 2400 : quality <= .84 ? 3200 : Infinity) / Math.max(width, height));
    if (scale < 1) {
      const resized = document.createElement("canvas");
      resized.width = Math.max(1, Math.round(width * scale));
      resized.height = Math.max(1, Math.round(height * scale));
      const rc = resized.getContext("2d");
      if (!rc) return null;
      rc.imageSmoothingQuality = "high";
      rc.drawImage(canvas, 0, 0, resized.width, resized.height);
      canvas.width = canvas.height = 0;
      canvas = resized;
    }
    const blob = await new Promise<Blob | null>(resolve => canvas!.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.type !== "image/jpeg" || blob.size >= original.length) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dict = stream.dict.clone(doc.context);
    dict.set(n("Length"), PDFNumber.of(bytes.length));
    dict.set(n("Filter"), n("DCTDecode"));
    if (!iccRGB) dict.set(n("ColorSpace"), n("DeviceRGB"));
    dict.set(n("Width"), PDFNumber.of(canvas.width));
    dict.set(n("Height"), PDFNumber.of(canvas.height));
    return { stream: PDFRawStream.of(dict, bytes), grayscaled };
  } catch (error) {
    if (error instanceof Jpeg2000UnavailableError) throw error;
    // A browser decoder can reject individual images; leave those images untouched.
    return null;
  } finally {
    bitmap?.close();
    if (canvas) canvas.width = canvas.height = 0;
  }
}

/** Optimize embedded images, never rasterize the pages or rewrite their drawing instructions. */
export async function optimizePdf(original: Uint8Array, quality: number, options: CompressionOptions = {}): Promise<CompressionResult> {
  const { target, format = "jpeg", allowGrayscale = false, onProgress } = options;
  if (!Number.isFinite(quality) || quality < MIN_QUALITY || quality > 1) throw new Error("Invalid image compression quality.");
  if (target !== undefined && (!Number.isSafeInteger(target) || target < 1)) throw new Error("Enter a valid positive target size.");
  let best: CompressionResult = { bytes: original, changed: 0, duplicates: 0, quality: null, format: null, grayscaleImages: 0 };
  if (target !== undefined && original.length <= target) return best;

  const doc = await PDFDocument.load(original, { updateMetadata: false });
  const save = () => doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
  onProgress?.("Optimizing PDF structure…");
  const duplicates = await compactResources(doc);
  const compact = await save();
  if (compact.length < best.bytes.length) best = { ...best, bytes: compact, duplicates };
  if (target !== undefined && best.bytes.length <= target) return best;
  const images = findImages(doc).filter(image => format !== "jpeg2000" || (!image.iccRGB && image.width * image.height <= 8_000_000));
  if (!images.length) return best;

  if (format === "jpeg2000") {
    // Reserve space for page structure, unmodified resources and JP2 headers.
    // Allocate image bytes proportionally to the original streams' sizes,
    // with an equal minimum share so sparse pages still retain their detail.
    const originalImageBytes = images.reduce((total, image) => total + image.stream.getContents().length, 0);
    const fixedBytes = Math.max(0, compact.length - originalImageBytes);
    // Avoid tiny codestreams that can erase scanned text entirely. This
    // conservative byte-per-pixel floor is a safeguard, not a guarantee
    // of readability; the target may remain unmet.
    const imageFloor = (image: ImageSource) => Math.max(320, Math.min(
      Math.floor(image.stream.getContents().length * .9),
      Math.ceil(image.width * image.height * .01),
    ));
    const minimum = images.reduce((total, image) => total + imageFloor(image), 0);
    const maximum = originalImageBytes;
    const presetFraction = quality >= .90 ? .82 : quality >= .80 ? .60 : .42;
    const initialBudget = Math.max(minimum, Math.min(maximum,
      target === undefined ? Math.floor(maximum * presetFraction) : target - fixedBytes - Math.max(300, 100 * images.length)));
    const worker = new Jpeg2000Encoder();
    try {
      async function waveletTrial(budget: number, gray: boolean): Promise<CompressionResult> {
        let changed = 0, grayscaleImages = 0;
        try {
          for (let i = 0; i < images.length; i++) {
            const image = images[i];
            const weight = .30 / images.length + .70 * image.stream.getContents().length / originalImageBytes;
            const targetBytes = Math.max(imageFloor(image), Math.floor(budget * weight));
            onProgress?.(`JPEG 2000: encoding image ${i + 1} of ${images.length}${gray ? " (grayscale fallback)" : ""}…`);
            const encoded = await encodeImage(image, quality, true, gray, doc, { encoder: worker, targetBytes });
            if (encoded) {
              doc.context.assign(image.ref, encoded.stream);
              changed++;
              if (encoded.grayscaled) grayscaleImages++;
            }
          }
          const result: CompressionResult = {
            bytes: changed ? await save() : compact, changed, duplicates,
            quality: null, format: changed ? "jpeg2000" : null, grayscaleImages,
          };
          if (result.bytes.length < best.bytes.length) best = result;
          return result;
        } finally {
          // Re-encode original pixels on each retry, not previous lossy output.
          for (const image of images) doc.context.assign(image.ref, image.stream);
        }
      }

      if (target === undefined) {
        await waveletTrial(initialBudget, false);
        return best;
      }

      const limit = target;
      async function fitBudget(gray: boolean): Promise<CompressionResult | null> {
        let budget = initialBudget;
        let fitting: { budget: number; result: CompressionResult } | null = null;
        const tried = new Set<number>();
        for (let i = 0; i < 4; i++) {
          if (tried.has(budget)) break;
          tried.add(budget);
          const result = await waveletTrial(budget, gray);
          const delta = limit - result.bytes.length;
          if (delta >= 0) {
            if (!fitting || budget > fitting.budget) fitting = { budget, result };
            // Avoid needless retries once the actual output is close to its ceiling.
            if (delta <= Math.max(700, limit * .015) || !result.changed || budget >= maximum) break;
            budget = Math.min(maximum, budget + Math.max(1, Math.floor(delta * .85)));
          } else {
            if (fitting) break;
            if (budget <= minimum) break;
            budget = Math.max(minimum, budget - Math.max(512, Math.ceil(-delta * 1.1)));
          }
        }
        return fitting?.result ?? null;
      }

      const color = await fitBudget(false);
      if (color) return color;
      if (allowGrayscale && images.some(image => !image.gray)) {
        const mono = await fitBudget(true);
        if (mono) return mono;
      }
      return best;
    } finally {
      worker.close();
    }
  }

  // Every trial starts with the original streams (no cumulative JPEG damage).
  async function trial(q: number, grayscale: boolean): Promise<CompressionResult> {
    onProgress?.(`Testing ${Math.round(q * 100)}% JPEG quality${grayscale ? " with grayscale" : " in color"}…`);
    let changed = 0, grayscaleImages = 0;
    try {
      for (const image of images) {
        const encoded = await encodeImage(image, q, target !== undefined, grayscale, doc);
        if (encoded) {
          doc.context.assign(image.ref, encoded.stream);
          changed++;
          if (encoded.grayscaled) grayscaleImages++;
        }
      }
      const result: CompressionResult = {
        bytes: changed ? await save() : compact, changed, duplicates,
        quality: changed ? q : null, format: changed ? "jpeg" : null, grayscaleImages,
      };
      if (result.bytes.length < best.bytes.length) best = result;
      return result;
    } finally {
      for (const image of images) doc.context.assign(image.ref, image.stream);
    }
  }

  if (target === undefined) {
    await trial(quality, false);
    return best;
  }

  const limit = target;
  // Find a fitting lower bound, then refine toward the highest tested quality.
  // Native JPEG file sizes can be non-monotonic; only return actually measured fits.
  async function search(upper: number, lower: number, grayscale: boolean): Promise<CompressionResult | null> {
    const high = await trial(upper, grayscale);
    if (high.bytes.length <= limit) return high;
    if (upper === lower) return null;
    let fit = await trial(lower, grayscale);
    if (fit.bytes.length > limit) return null;
    let lo = lower, hi = upper;
    for (let i = 0; i < 6 && hi - lo > .01; i++) {
      const mid = (lo + hi) / 2;
      const candidate = await trial(mid, grayscale);
      if (candidate.bytes.length <= limit) {
        fit = candidate;
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return fit;
  }

  const colorFloor = Math.min(COLOR_FLOOR, quality);
  // Prefer color at reasonable quality. If authorized, try grayscale before
  // extreme color compression; otherwise continue in color only.
  const normal = await search(quality, colorFloor, false);
  if (normal) return normal;
  if (allowGrayscale && images.some(image => !image.gray && !image.iccRGB)) {
    const gray = await search(quality, MIN_QUALITY, true);
    if (gray) return gray;
  }
  if (colorFloor > MIN_QUALITY) {
    const strong = await search(colorFloor, MIN_QUALITY, false);
    if (strong) return strong;
  }
  return best;
}
