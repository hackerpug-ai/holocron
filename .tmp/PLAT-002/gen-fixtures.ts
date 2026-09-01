/**
 * PLAT-002 fixture generator — writes the three committed PNG fixtures for
 * document 12 (share-e2e-figures):
 *   packages/platform/src/db/fixtures/e2e-chart-2400x1600.png   (2400x1600)
 *   packages/platform/src/db/fixtures/e2e-figure-a-1200x800.png (1200x800)
 *   packages/platform/src/db/fixtures/e2e-figure-b-1200x800.png (1200x800)
 *
 * Real RGB pixel data (gradients, grid, bars, rings — no transparency, no
 * one-pixel placeholders), encoded with a minimal PNG encoder (zlib IDAT,
 * CRC32 chunk framing). Deterministic: every pixel is a pure function of (x,y).
 *
 * Run: bun .tmp/PLAT-002/gen-fixtures.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { join, resolve } from 'node:path';

const OUT_DIR = resolve(import.meta.dirname, '../../packages/platform/src/db/fixtures');

// ── CRC32 (PNG chunk framing) ────────────────────────────────────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Uint8Array): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, Buffer.from(data)])), 0);
  return Buffer.concat([len, typeBuf, Buffer.from(data), crcBuf]);
}

function encodePng(
  width: number,
  height: number,
  pixel: (x: number, y: number) => [number, number, number]
): Buffer {
  const raw = Buffer.alloc(height * (1 + width * 3));
  let o = 0;
  for (let y = 0; y < height; y++) {
    raw[o++] = 0; // filter type: None
    for (let x = 0; x < width; x++) {
      const [r, g, b] = pixel(x, y);
      raw[o++] = r;
      raw[o++] = g;
      raw[o++] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: truecolor RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));

// ── e2e-chart-2400x1600: bar chart with grid, axes and title band ────────────
function chartPixel(x: number, y: number): [number, number, number] {
  const plotLeft = 200;
  const plotTop = 160;
  const plotRight = 2320;
  const plotBottom = 1440;
  // title band
  if (y >= 40 && y <= 110 && x >= 160 && x <= 1240) return [24, 52, 96];
  // subtle paper background with faint column banding
  let r = 244 + ((x >> 5) % 2) * 3;
  let g = 246 + ((x >> 5) % 2) * 3;
  let b = 249;
  // gridlines every 160px inside the plot area
  const inPlot = x >= plotLeft && x <= plotRight && y >= plotTop && y <= plotBottom;
  if (inPlot && (y - plotTop) % 160 === 0) return [205, 212, 222];
  if (inPlot && (x - plotLeft) % 240 === 0) return [214, 221, 230];
  // deterministic bars: 12 series columns
  if (inPlot) {
    const slot = Math.floor((x - plotLeft) / 160);
    const barStart = plotLeft + slot * 160 + 30;
    const barEnd = barStart + 100;
    if (x >= barStart && x < barEnd) {
      const height = Math.round(
        240 + Math.abs(Math.sin(slot * 1.7 + 0.6)) * 980 + ((slot * 137) % 90)
      );
      const barTop = plotBottom - height;
      if (y >= barTop && y <= plotBottom) {
        const alt = slot % 2 === 0;
        // darker cap strip on each bar
        if (y - barTop < 14) return alt ? [13, 71, 122] : [148, 84, 16];
        return alt ? [42, 122, 206] : [232, 158, 44];
      }
    }
  }
  // axes
  if (x === plotLeft && y >= plotTop && y <= plotBottom + 6) return [40, 44, 52];
  if (y === plotBottom && x >= plotLeft - 6 && x <= plotRight) return [40, 44, 52];
  return [clamp(r), clamp(g), clamp(b)];
}

// ── e2e-figure-a: diagonal gradient + concentric rings ───────────────────────
function figureAPixel(x: number, y: number): [number, number, number] {
  const t = (x + y) / (1200 + 800);
  const dx = x - 600;
  const dy = y - 400;
  const dist = Math.sqrt(dx * dx + dy * dy);
  const ring = Math.abs((dist % 96) - 48) < 7;
  if (ring) return [222, 236, 247];
  const stripe = (x - y * 2) % 72;
  if (stripe > 0 && stripe < 8) return [186, 214, 240];
  return [clamp(20 + t * 200), clamp(90 + t * 140), clamp(180 + t * 70)];
}

// ── e2e-figure-b: vertical gradient + wave bands + footer stripes ────────────
function figureBPixel(x: number, y: number): [number, number, number] {
  const t = y / 800;
  const wave = Math.sin(x / 64 + y / 120);
  if (wave > 0.86) return [238, 246, 250];
  if (y > 640 && y % 32 < 6) return [16, 66, 84];
  if (wave < -0.9) return [255, 214, 130];
  return [clamp(8 + t * 30), clamp(58 + t * 90), clamp(92 + t * 120)];
}

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  { file: 'e2e-chart-2400x1600.png', w: 2400, h: 1600, pixel: chartPixel },
  { file: 'e2e-figure-a-1200x800.png', w: 1200, h: 800, pixel: figureAPixel },
  { file: 'e2e-figure-b-1200x800.png', w: 1200, h: 800, pixel: figureBPixel },
] as const;

for (const t of targets) {
  const buf = encodePng(t.w, t.h, t.pixel);
  const out = join(OUT_DIR, t.file);
  writeFileSync(out, buf, { flag: 'wx' }); // refuse to overwrite existing fixtures
  console.log(`wrote ${out} bytes=${buf.length}`);
}
console.log('done');
