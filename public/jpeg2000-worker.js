/* OpenJPEG runs in a dedicated worker. All image data remains on this device. */
let codecPromise;
function codec() {
  if (!codecPromise) {
    codecPromise = Promise.resolve().then(() => {
      importScripts("./openjpegwasm.js");
      return OpenJPEGWASM({
        locateFile: (file) => new URL(file, self.location.href).href,
      });
    });
  }
  return codecPromise;
}

function box(type, payload) {
  const bytes = new Uint8Array(8 + payload.length);
  new DataView(bytes.buffer).setUint32(0, bytes.length);
  for (let i = 0; i < 4; i++) bytes[4 + i] = type.charCodeAt(i);
  bytes.set(payload, 8);
  return bytes;
}
function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

// OpenJPEG emits a J2K codestream. Wrap it in a standard JP2 container so
// PDF viewers can identify the dimensions and color space without guessing.
function wrapJP2(codestream, width, height, channels) {
  const ihdr = new Uint8Array(14);
  const view = new DataView(ihdr.buffer);
  view.setUint32(0, height); view.setUint32(4, width);
  view.setUint16(8, channels);
  ihdr[10] = 7; // Eight bits per component, unsigned
  ihdr[11] = 7; // JPEG 2000 compression
  const colr = new Uint8Array(7);
  colr[0] = 1; // Enumerated color space
  new DataView(colr.buffer).setUint32(3, channels === 1 ? 17 : 16);
  return concat([
    box("jP  ", Uint8Array.of(13, 10, 135, 10)),
    box("ftyp", Uint8Array.of(106, 112, 50, 32, 0, 0, 0, 0, 106, 112, 50, 32)),
    box("jp2h", concat([box("ihdr", ihdr), box("colr", colr)])),
    box("jp2c", codestream),
  ]);
}

self.onmessage = async ({ data }) => {
  const { id, pixels, width, height, channels, targetBytes } = data;
  if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) ||
      width < 1 || height < 1 || width * height > 8_000_000 ||
      (channels !== 1 && channels !== 3) ||
      !(pixels instanceof Uint8Array) || pixels.length !== width * height * channels ||
      !Number.isFinite(targetBytes) || targetBytes < 1) {
    self.postMessage({ id, error: "Invalid image or compression budget." });
    return;
  }
  let lib;
  try {
    lib = await codec();
  } catch {
    self.postMessage({ id, fatal: true, error: "JPEG 2000 encoder could not initialize. Try Standard JPEG." });
    return;
  }
  let encoder;
  try {
    encoder = new lib.J2KEncoder();
    encoder.getDecodedBuffer({
      width, height, bitsPerSample: 8, componentCount: channels, isSigned: false,
    }).set(pixels);
    encoder.setDecompositions(Math.min(5, Math.floor(Math.log2(Math.min(width, height)))));
    encoder.setProgressionOrder(0); // LRCP: one quality layer, standard progression
    encoder.setQuality(false, 1); // Irreversible 9/7 wavelet; lossy single layer
    // Subtract container overhead before asking OpenJPEG for a codestream budget.
    encoder.setCompressionRatio(0, Math.max(1, pixels.length / Math.max(200, targetBytes - 85)));
    encoder.encode();
    const raw = encoder.getEncodedBuffer();
    if (raw.length < 4 || raw[0] !== 0xff || raw[1] !== 0x4f || raw[raw.length - 2] !== 0xff || raw[raw.length - 1] !== 0xd9) {
      throw new Error("Invalid codestream");
    }
    const bytes = wrapJP2(raw, width, height, channels);
    self.postMessage({ id, bytes }, [bytes.buffer]);
  } catch {
    self.postMessage({ id, error: "This image could not be encoded as JPEG 2000." });
  } finally {
    encoder?.delete();
  }
};
