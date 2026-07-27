// Generates public/icons/icon{16,32,48,128}.png: a rounded-square badge in
// the extension's accent color with a white "pause" glyph (two bars) —
// standing in for "pause and consider". No image-editing deps; encodes raw
// PNG bytes directly (zlib for IDAT compression is Node built-in).
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const ACCENT = [117, 224, 124]; // theme.ts THEMES.dark.acc, oklch(0.82 0.17 145) converted to sRGB
const WHITE = [0xff, 0xff, 0xff];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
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

function chunk(type, data) {
  const typeBuf = Buffer.from(type, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function roundedRectAlpha(x, y, size, radius) {
  const cx = Math.min(Math.max(x, radius), size - 1 - radius);
  const cy = Math.min(Math.max(y, radius), size - 1 - radius);
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius ? 1 : 0;
}

function pauseGlyphAlpha(x, y, size) {
  const barW = size * 0.14;
  const barH = size * 0.5;
  const gap = size * 0.12;
  const top = (size - barH) / 2;
  const bottom = top + barH;
  const leftBarStart = size / 2 - gap / 2 - barW;
  const leftBarEnd = size / 2 - gap / 2;
  const rightBarStart = size / 2 + gap / 2;
  const rightBarEnd = size / 2 + gap / 2 + barW;
  const inBar =
    (x >= leftBarStart && x < leftBarEnd) || (x >= rightBarStart && x < rightBarEnd);
  return inBar && y >= top && y < bottom ? 1 : 0;
}

function renderIcon(size) {
  const radius = size * 0.22;
  const raw = Buffer.alloc(size * (1 + size * 4));

  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const px = x + 0.5;
      const py = y + 0.5;
      const bg = roundedRectAlpha(px, py, size, radius);
      const glyph = pauseGlyphAlpha(px, py, size);

      const [r, g, b] = glyph ? WHITE : ACCENT;
      const a = glyph ? bg : bg;
      const offset = rowStart + 1 + x * 4;
      raw[offset] = r;
      raw[offset + 1] = g;
      raw[offset + 2] = b;
      raw[offset + 3] = a ? 255 : 0;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  return Buffer.concat([
    signature,
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const outDir = path.join(__dirname, "..", "public", "icons");
for (const size of [16, 32, 48, 128]) {
  const png = renderIcon(size);
  fs.writeFileSync(path.join(outDir, `icon${size}.png`), png);
  console.log(`wrote icon${size}.png (${png.length} bytes)`);
}
