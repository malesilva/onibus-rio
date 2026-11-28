import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function insideRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false;
  const cx = Math.max(rx + radius, Math.min(x, rx + rw - radius));
  const cy = Math.max(ry + radius, Math.min(y, ry + rh - radius));
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function insideCircle(x, y, cx, cy, r) {
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= r * r;
}

function renderIcon(size, maskable = false) {
  const rgba = Buffer.alloc(size * size * 4);
  const pad = maskable ? 0.16 : 0.08;
  const scale = 1 - pad * 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;

      // Rich Rio ocean-blue vertical gradient background (fully opaque for iOS)
      const t = Math.min(1, Math.max(0, (nx * 0.35 + ny * 0.85)));
      let r = Math.round(2 + t * 10);
      let g = Math.round(132 - t * 58);
      let b = Math.round(199 - t * 89);

      // Map normalized coordinates into icon canvas
      const ux = (nx - pad) / scale;
      const uy = (ny - pad) / scale;

      // Stylized bus body (white rounded rectangle)
      const inBusBody = insideRoundedRect(ux, uy, 0.2, 0.17, 0.6, 0.56, 0.11);
      // Windshield (deep sky blue)
      const inWindshield = insideRoundedRect(ux, uy, 0.26, 0.27, 0.48, 0.23, 0.045);
      // Destination header strip
      const inHeader = insideRoundedRect(ux, uy, 0.36, 0.205, 0.28, 0.038, 0.018);
      // Headlights
      const inLeftLight = insideCircle(ux, uy, 0.31, 0.61, 0.045);
      const inRightLight = insideCircle(ux, uy, 0.69, 0.61, 0.045);
      // Wheels protruding below bus body
      const inLeftWheel = insideRoundedRect(ux, uy, 0.25, 0.70, 0.12, 0.10, 0.035);
      const inRightWheel = insideRoundedRect(ux, uy, 0.63, 0.70, 0.12, 0.10, 0.035);
      // Live GPS emerald beacon on top-right
      const inBeaconRing = insideCircle(ux, uy, 0.78, 0.22, 0.095);
      const inBeaconDot = insideCircle(ux, uy, 0.78, 0.22, 0.062);

      if (inLeftWheel || inRightWheel) {
        r = 226; g = 232; b = 240;
      }
      if (inBusBody) {
        r = 255; g = 255; b = 255;
      }
      if (inWindshield) {
        r = 14; g = 116; b = 174;
      }
      if (inHeader) {
        r = 56; g = 189; b = 248;
      }
      if (inLeftLight || inRightLight) {
        r = 251; g = 191; b = 36; // warm amber headlights
      }
      if (inBeaconRing) {
        r = 255; g = 255; b = 255;
      }
      if (inBeaconDot) {
        r = 16; g = 185; b = 129; // live emerald green dot
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = r;
      rgba[idx + 1] = g;
      rgba[idx + 2] = b;
      rgba[idx + 3] = 255;
    }
  }

  return encodePNG(size, size, rgba);
}

const outDir = path.resolve(process.cwd(), "public/icons");
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, "apple-touch-icon.png"), renderIcon(180, false));
fs.writeFileSync(path.join(outDir, "icon-192.png"), renderIcon(192, false));
fs.writeFileSync(path.join(outDir, "icon-512.png"), renderIcon(512, false));
fs.writeFileSync(path.join(outDir, "icon-512-maskable.png"), renderIcon(512, true));

console.log("Generated PWA icons in public/icons/");
