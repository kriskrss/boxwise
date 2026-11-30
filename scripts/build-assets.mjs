import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const SRC_DIR = path.join(ROOT, "assets-source");
const OUT_DIR = path.join(ROOT, "assets");
const FFMPEG = fs.existsSync("/opt/homebrew/bin/ffmpeg") ? "/opt/homebrew/bin/ffmpeg" : "ffmpeg";

fs.mkdirSync(OUT_DIR, { recursive: true });

// Minimal CRC32 + PNG encoder so border flood-fill alpha processing needs zero npm deps.
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBytes = Buffer.from(type, "ascii");
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBytes, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBytes, data, crcBuf]);
}

function encodeRgbaPng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * stride;
    raw[rowStart] = 0; // filter type None
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
}

function decodeRawRgba(inputPath, width, height) {
  return execFileSync(
    FFMPEG,
    [
      "-v",
      "error",
      "-i",
      inputPath,
      "-vf",
      `scale=${width}:${height}:flags=lanczos`,
      "-f",
      "rawvideo",
      "-pix_fmt",
      "rgba",
      "-",
    ],
    { maxBuffer: width * height * 4 + 1024 },
  );
}

/**
 * Flood-fills connected border pixels matching the top-left corner within `threshold`
 * color distance to transparent (alpha 0), with 1-step anti-alias feathering on the boundary.
 */
function floodFillBorderAlpha(rgba, width, height, threshold, featherThreshold) {
  const bgR = rgba[0];
  const bgG = rgba[1];
  const bgB = rgba[2];
  const total = width * height;
  const visited = new Uint8Array(total);
  const removed = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const colorDist = (idx) => {
    const o = idx * 4;
    const dr = rgba[o] - bgR;
    const dg = rgba[o + 1] - bgG;
    const db = rgba[o + 2] - bgB;
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };

  const pushIfBg = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const idx = y * width + x;
    if (visited[idx]) return;
    visited[idx] = 1;
    if (colorDist(idx) <= threshold) {
      removed[idx] = 1;
      rgba[idx * 4 + 3] = 0;
      queue[tail++] = idx;
    }
  };

  for (let x = 0; x < width; x++) {
    pushIfBg(x, 0);
    pushIfBg(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    pushIfBg(0, y);
    pushIfBg(width - 1, y);
  }

  while (head < tail) {
    const idx = queue[head++];
    const x = idx % width;
    const y = (idx - x) / width;
    pushIfBg(x - 1, y);
    pushIfBg(x + 1, y);
    pushIfBg(x, y - 1);
    pushIfBg(x, y + 1);
  }

  // Soft 1-pixel boundary feathering for pixels adjacent to removed background
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = y * width + x;
      if (removed[idx]) continue;
      if (
        removed[idx - 1] ||
        removed[idx + 1] ||
        removed[idx - width] ||
        removed[idx + width]
      ) {
        const d = colorDist(idx);
        if (d < featherThreshold) {
          const ratio = Math.max(0, Math.min(1, (d - threshold) / (featherThreshold - threshold)));
          rgba[idx * 4 + 3] = Math.round(ratio * 255);
        }
      }
    }
  }
}

function buildOpaquePng(inputPath, outputPath, size) {
  execFileSync(FFMPEG, [
    "-y",
    "-v",
    "error",
    "-i",
    inputPath,
    "-vf",
    `scale=${size}:${size}:flags=lanczos`,
    "-pix_fmt",
    "rgb24",
    outputPath,
  ]);
}

function buildAdaptiveIcon(inputPath, outputPath) {
  // Decode at 660x660 (within Android 66% safe zone), flood-fill dark slate backdrop to transparent,
  // and center inside a 1024x1024 transparent RGBA canvas (paired with #16222E backgroundColor).
  const innerSize = 660;
  const fullSize = 1024;
  const offset = Math.floor((fullSize - innerSize) / 2);
  const innerRgba = decodeRawRgba(inputPath, innerSize, innerSize);
  floodFillBorderAlpha(innerRgba, innerSize, innerSize, 42, 60);

  const canvas = Buffer.alloc(fullSize * fullSize * 4, 0);
  for (let y = 0; y < innerSize; y++) {
    const srcStart = y * innerSize * 4;
    const dstStart = ((y + offset) * fullSize + offset) * 4;
    innerRgba.copy(canvas, dstStart, srcStart, srcStart + innerSize * 4);
  }
  fs.writeFileSync(outputPath, encodeRgbaPng(fullSize, fullSize, canvas));
}

function buildFloodFilledPng(inputPath, outputPath, size, threshold, featherThreshold) {
  const rgba = decodeRawRgba(inputPath, size, size);
  floodFillBorderAlpha(rgba, size, size, threshold, featherThreshold);
  const png = encodeRgbaPng(size, size, rgba);
  fs.writeFileSync(outputPath, png);
}

console.log("Generating Boxwise PNG icon assets from assets-source/...");
buildOpaquePng(path.join(SRC_DIR, "icon-main.webp"), path.join(OUT_DIR, "icon.png"), 1024);
buildAdaptiveIcon(path.join(SRC_DIR, "icon-main.webp"), path.join(OUT_DIR, "adaptive-icon.png"));
buildFloodFilledPng(path.join(SRC_DIR, "splash.webp"), path.join(OUT_DIR, "splash-icon.png"), 1024, 10, 22);
buildFloodFilledPng(path.join(SRC_DIR, "favicon.webp"), path.join(OUT_DIR, "favicon.png"), 512, 32, 68);
buildOpaquePng(
  path.join(SRC_DIR, "icon-light-theme.webp"),
  path.join(OUT_DIR, "icon-light-theme.png"),
  256,
);
buildOpaquePng(
  path.join(SRC_DIR, "icon-dark-theme.webp"),
  path.join(OUT_DIR, "icon-dark-theme.png"),
  256,
);
console.log("Generated PNG assets in assets/.");
