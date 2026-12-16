/**
 * Increase the stored byte length without recompressing pixels, rasterizing PDF pages,
 * or modifying existing text/image streams. The added data has no visible meaning.
 *
 * PDF: whitespace immediately before the final %%EOF marker.
 * PNG: valid, CRC-protected private ancillary chunks before IEND.
 * JPEG: valid COM segments after leading metadata segments.
 * WebP: valid, ignored RIFF JUNK chunks with an updated container length.
 *
 * This modifies the file binary. Existing digital signatures/checksums may be invalidated.
 */
export type SizeFileKind = "pdf" | "png" | "jpeg" | "webp";
export const MAX_SIZE_INCREASE_BYTES = 128 * 1024 * 1024;
const MAX_CHUNK_PAYLOAD = 1024 * 1024;

export function detectSizeFileKind(bytes: Uint8Array): SizeFileKind {
  if (bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d) return "pdf";
  if (bytes.length >= 8 && [137,80,78,71,13,10,26,10].every((value,index) => bytes[index] === value)) return "png";
  if (bytes.length >= 4 && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return "jpeg";
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return "webp";
  throw new Error("Unsupported file. Choose a valid PDF, PNG, JPG or WebP image.");
}

function ascii(data: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...data.subarray(offset, offset + length));
}
function readU32BE(b: Uint8Array, i: number) {
  return ((b[i] * 0x1000000) + (b[i+1] << 16) + (b[i+2] << 8) + b[i+3]) >>> 0;
}
function writeU32BE(b: Uint8Array, i: number, value: number) {
  b[i] = (value >>> 24) & 255; b[i+1] = (value >>> 16) & 255; b[i+2] = (value >>> 8) & 255; b[i+3] = value & 255;
}
function readU32LE(b: Uint8Array, i: number) {
  return (b[i] + (b[i+1] << 8) + (b[i+2] << 16) + b[i+3] * 0x1000000) >>> 0;
}
function writeU32LE(b: Uint8Array, i: number, value: number) {
  b[i] = value & 255; b[i+1] = (value >>> 8) & 255; b[i+2] = (value >>> 16) & 255; b[i+3] = (value >>> 24) & 255;
}

function crc32(buffer: Uint8Array, start: number, end: number): number {
  let crc = 0xffffffff;
  for (let i = start; i < end; i++) {
    crc ^= buffer[i];
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngIendOffset(bytes: Uint8Array): number {
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const len = readU32BE(bytes, offset);
    if (len > bytes.length - offset - 12) break;
    if (ascii(bytes, offset + 4, 4) === "IEND") {
      if (len !== 0) break;
      return offset;
    }
    offset += len + 12;
  }
  throw new Error("This PNG has an invalid or missing IEND chunk.");
}

function jpegInsertionOffset(bytes: Uint8Array): number {
  let offset = 2;
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1];
    // Keep the JFIF/Exif/ICC/MPF APP segments in their original relative order.
    if (!((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe)) break;
    const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
    if (length < 2 || offset + 2 + length > bytes.length) throw new Error("Invalid JPEG metadata segment.");
    offset += 2 + length;
  }
  return offset;
}

function appendPngChunks(bytes: Uint8Array, increase: number): Uint8Array {
  if (increase < 12) throw new Error("PNG needs at least 12 additional bytes for a valid metadata chunk. Choose a slightly larger target.");
  const iend = pngIendOffset(bytes);
  const out = new Uint8Array(bytes.length + increase);
  out.set(bytes.subarray(0, iend), 0);
  let cursor = iend;
  let remaining = increase;
  while (remaining > 0) {
    const length = remaining <= MAX_CHUNK_PAYLOAD + 12 ? remaining - 12 : Math.min(MAX_CHUNK_PAYLOAD, remaining - 24);
    const total = length + 12;
    // PNG private ancillary, safe-to-copy chunk: raNd.
    writeU32BE(out, cursor, length);
    out.set([0x72, 0x61, 0x4e, 0x64], cursor + 4);
    writeU32BE(out, cursor + 8 + length, crc32(out, cursor + 4, cursor + 8 + length));
    cursor += total;
    remaining -= total;
  }
  out.set(bytes.subarray(iend), cursor);
  return out;
}

function appendJpegComments(bytes: Uint8Array, increase: number): Uint8Array {
  if (increase < 4) throw new Error("JPEG needs at least 4 additional bytes for a valid comment segment. Choose a slightly larger target.");
  const at = jpegInsertionOffset(bytes);
  const out = new Uint8Array(bytes.length + increase);
  out.set(bytes.subarray(0, at));
  let cursor = at, remaining = increase;
  while (remaining > 0) {
    const total = remaining <= 65537 ? remaining : Math.min(65537, remaining - 4);
    if (total < 4) throw new Error("JPEG cannot represent this exact target size with comment segments.");
    out[cursor] = 0xff; out[cursor + 1] = 0xfe;
    const declared = total - 2;
    out[cursor + 2] = declared >>> 8;
    out[cursor + 3] = declared & 255;
    cursor += total; remaining -= total;
  }
  out.set(bytes.subarray(at), cursor);
  return out;
}

function appendWebpChunks(bytes: Uint8Array, increase: number): Uint8Array {
  if (increase < 8 || increase % 2 !== 0)
    throw new Error("WebP requires an even size increase of at least 8 bytes. Adjust the target by 1 byte if necessary.");
  const oldLength = readU32LE(bytes, 4);
  if (oldLength !== bytes.length - 8) throw new Error("Invalid WebP RIFF container size.");
  if (bytes.length + increase - 8 > 0xffffffff) throw new Error("Target exceeds the WebP RIFF format size limit.");
  const out = new Uint8Array(bytes.length + increase);
  out.set(bytes);
  writeU32LE(out, 4, out.length - 8);
  let cursor = bytes.length, remaining = increase;
  while (remaining > 0) {
    const total = remaining <= MAX_CHUNK_PAYLOAD + 8 ? remaining : Math.min(MAX_CHUNK_PAYLOAD + 8, remaining - 8);
    const payload = total - 8; // always even, so no RIFF alignment byte is needed
    out.set([0x4a, 0x55, 0x4e, 0x4b], cursor); // JUNK
    writeU32LE(out, cursor + 4, payload);
    cursor += total; remaining -= total;
  }
  return out;
}

function appendPdfWhitespace(bytes: Uint8Array, increase: number): Uint8Array {
  // Keep the final EOF marker at the physical end of the file; PDF readers look
  // for it near the end. Inserting only whitespace before it preserves xref offsets.
  let at = -1;
  for (let i = bytes.length - 5; i >= Math.max(0, bytes.length - 2048); i--) {
    if (bytes[i] === 37 && ascii(bytes, i, 5) === "%%EOF") { at = i; break; }
  }
  if (at < 0) throw new Error("The PDF has no final %%EOF marker.");
  for (let i = at + 5; i < bytes.length; i++)
    if (![0, 9, 10, 12, 13, 32].includes(bytes[i])) throw new Error("Unexpected data after the final PDF EOF marker.");
  const out = new Uint8Array(bytes.length + increase);
  out.set(bytes.subarray(0, at));
  // A whitespace-only line followed by a newline keeps %%EOF at the start of a line.
  out.fill(32, at, at + increase);
  out[at + increase - 1] = 10;
  out.set(bytes.subarray(at), at + increase);
  return out;
}

/** targetBytes is the absolute desired size, not the amount to add. */
export function increaseFileSize(bytes: Uint8Array, targetBytes: number): { bytes: Uint8Array; kind: SizeFileKind; addedBytes: number } {
  if (!Number.isSafeInteger(targetBytes) || targetBytes < 1) throw new Error("Enter a valid positive target size in bytes.");
  const kind = detectSizeFileKind(bytes);
  if (targetBytes <= bytes.length) throw new Error("The target must be larger than the original file. This tool only increases file size.");
  const increase = targetBytes - bytes.length;
  if (increase > MAX_SIZE_INCREASE_BYTES) throw new Error("Increase is limited to 128 MiB per file to protect browser memory.");
  const result = kind === "pdf" ? appendPdfWhitespace(bytes, increase)
    : kind === "png" ? appendPngChunks(bytes, increase)
    : kind === "jpeg" ? appendJpegComments(bytes, increase)
    : appendWebpChunks(bytes, increase);
  if (result.length !== targetBytes) throw new Error("Could not reach the requested exact byte size.");
  return { bytes: result, kind, addedBytes: increase };
}
