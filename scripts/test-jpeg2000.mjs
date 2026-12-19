import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import assert from "node:assert/strict";
import test from "node:test";

const require = createRequire(import.meta.url);
const factory = require("@cornerstonejs/codec-openjpeg/wasmjs");
const wasmPath = require.resolve("@cornerstonejs/codec-openjpeg/wasm");
const workerSource = await readFile(new URL("../public/jpeg2000-worker.js", import.meta.url), "utf8");

// Exercise the actual production worker with the real, pinned WASM encoder.
// Node substitutes the worker message transport; no codec behavior is mocked.
function workerHarness() {
  let reply;
  const self = { location: { href: "http://localhost/jpeg2000-worker.js" }, postMessage: (message) => reply(message) };
  runInNewContext(workerSource, {
    self, URL, Uint8Array, DataView, Promise, Number, Math, Error,
    importScripts: () => {},
    OpenJPEGWASM: () => factory({ locateFile: () => wasmPath }),
  });
  return (data) => new Promise((resolve, reject) => {
    reply = resolve;
    self.onmessage({ data }).catch(reject);
  });
}

const invoke = workerHarness();
const decode = await factory({ locateFile: () => wasmPath });

for (const channels of [3, 1]) {
  test(`real JPEG 2000 ${channels === 3 ? "RGB" : "grayscale"} JP2 encodes and round-trips`, async () => {
    const width = 256, height = 192, targetBytes = 9000;
    const pixels = new Uint8Array(width * height * channels);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * channels;
        const detail = y % 16 < 2 ? 35 : 0;
        pixels[i] = 150 + x % 70 - detail;
        if (channels === 3) {
          pixels[i + 1] = 105 + y % 30 - detail;
          pixels[i + 2] = 45 + x % 30 - detail;
        }
      }
    }
    const result = await invoke({ id: channels, pixels, width, height, channels, targetBytes });
    assert.equal(result.error, undefined);
    assert.ok(result.bytes.length > 100 && result.bytes.length < targetBytes * 1.12);
    assert.deepEqual(Array.from(result.bytes.subarray(0, 12)), [0,0,0,12,106,80,32,32,13,10,135,10]);
    const decoder = new decode.J2KDecoder();
    try {
      decoder.getEncodedBuffer(result.bytes.length).set(result.bytes);
      decoder.decode();
      const info = decoder.getFrameInfo();
      assert.equal(info.width, width);
      assert.equal(info.height, height);
      assert.equal(info.componentCount, channels);
      assert.equal(info.bitsPerSample, 8);
      const out = decoder.getDecodedBuffer();
      assert.equal(out.length, pixels.length);
      let mse = 0;
      for (let i = 0; i < pixels.length; i++) mse += (pixels[i] - out[i]) ** 2;
      assert.ok(mse / pixels.length < 120, "round-trip distortion should be limited for test data");
    } finally {
      decoder.delete();
    }
  });
}
test("worker rejects inconsistent dimensions and unsafe allocations", async () => {
  const result = await invoke({ id: 4, width: 9000, height: 9000, channels: 3, pixels: new Uint8Array(2), targetBytes: 9000 });
  assert.ok(result.error);
  assert.equal(result.bytes, undefined);
});
