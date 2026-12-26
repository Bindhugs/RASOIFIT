import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { optimizeFoodImage } from "../../src/services/optimizeFoodImage.js";

function makeImage(type, size = 1200) {
  return new Blob([new Uint8Array(size)], { type });
}

test("oversized photos are inspected, resized, compressed and kept in their original supported format", async () => {
  const observations = [];
  let reads = 0;
  const file = makeImage("image/jpeg", 2_000_000);
  const result = await optimizeFoodImage(file, {
    now: (() => { let tick = 40; return () => tick += 6; })(),
    createImageBitmap: async () => ({ width: 4000, height: 3000, close() { observations.push("closed"); } }),
    createCanvas: () => ({
      set width(value) { observations.push(["width", value]); },
      set height(value) { observations.push(["height", value]); },
      getContext: () => ({ drawImage: (...args) => observations.push(["draw", ...args.slice(1)]) }),
      toBlob: (callback, mime, quality) => { observations.push(["encode", mime, quality]); callback(makeImage(mime, 240_000)); },
    }),
    readAsDataUrl: async blob => { reads += 1; return `data:${blob.type};base64,encoded-once`; },
  });
  assert.deepEqual(observations.find(entry => Array.isArray(entry) && entry[0] === "width"), ["width", 1600]);
  assert.deepEqual(observations.find(entry => Array.isArray(entry) && entry[0] === "height"), ["height", 1200]);
  assert.deepEqual(observations.find(entry => Array.isArray(entry) && entry[0] === "encode"), ["encode", "image/jpeg", 0.84]);
  assert.equal(observations.at(-1), "closed");
  assert.equal(result.originalBytes, 2_000_000);
  assert.equal(result.optimizedBytes, 240_000);
  assert.equal(result.preprocessingMs, 6);
  assert.equal(result.outputMimeType, "image/jpeg");
  assert.equal(reads, 1);
});

test("JPEG, PNG and WebP are accepted and an already small photo avoids canvas re-encoding", async () => {
  for (const type of ["image/jpeg", "image/png", "image/webp"]) {
    const file = makeImage(type, 80_000);
    let canvasCalls = 0;
    let readType;
    const result = await optimizeFoodImage(file, {
      createImageBitmap: async () => ({ width: 800, height: 600, close() {} }),
      createCanvas: () => { canvasCalls += 1; return {}; },
      readAsDataUrl: async blob => { readType = blob.type; return `data:${blob.type};base64,encoded`; },
    });
    assert.equal(result.outputMimeType, type);
    assert.equal(readType, type);
    assert.equal(canvasCalls, 0);
  }
});

test("invalid formats, zero-byte images and files over the existing 5 MB limit are rejected", async () => {
  for (const file of [makeImage("image/gif"), makeImage("image/png", 0), makeImage("image/png", 5 * 1024 * 1024 + 1)]) {
    await assert.rejects(optimizeFoodImage(file), /JPEG, PNG or WebP image up to 5 MB/);
  }
});

test("photo requests are guarded against overlap and cancelled when a replacement image is selected", async () => {
  const source = await readFile(new URL("../../src/App.jsx", import.meta.url), "utf8");
  const page = source.slice(source.indexOf("function NutritionPage"), source.indexOf("function formatUtcTimestamp"));
  assert.match(page, /if \(imageBusyRef\.current\) return/);
  assert.match(page, /imageAbortRef\.current\?\.abort\(\)/);
  assert.match(page, /optimizeFoodImage\(imageFile\)/);
  assert.match(page, /signal: controller\.signal/);
  assert.match(page, /optimizedImageCacheRef\.current\?\.file === imageFile/);
  const provider = await readFile(new URL("../services/foodImageAnalysis.js", import.meta.url), "utf8");
  assert.match(provider, /AbortSignal\.timeout\(20000\)/);
});
