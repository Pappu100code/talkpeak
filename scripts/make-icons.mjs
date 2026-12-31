// node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function encodePng(width, height, rgba) {
  const stride = width * 4 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) rgba.copy(raw, y * stride + 1, y * width * 4, (y + 1) * width * 4);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// matches website/assets/logo.svg
const WAVE = [[12, 42], [19, 35], [24, 40], [32, 21], [40, 40], [45, 35], [52, 42]];
const CLAY = [0xc9, 0x64, 0x42];
const IVORY = [0xfa, 0xf9, 0xf5];

function inRoundRect(x, y, w, h, r) {
  if (x < 0 || y < 0 || x > w || y > h) return false;
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function distToSegment(px, py, [ax, ay], [bx, by]) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function onWave(x, y, halfWidth) {
  for (let i = 0; i < WAVE.length - 1; i++) if (distToSegment(x, y, WAVE[i], WAVE[i + 1]) <= halfWidth) return true;
  return false;
}

function draw(size, mode) {
  const ss = 4;
  const out = Buffer.alloc(size * size * 4);
  const view = mode === 'app' || mode === 'square' ? { x0: 0, y0: 0, span: 64, half: 2.5 }
    : mode === 'foreground' ? { x0: -16, y0: -16, span: 96, half: 2.5 }
      : { x0: 8, y0: 8, span: 48, half: 3.4 };
  const scale = view.span / size;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const x = view.x0 + (px + (sx + 0.5) / ss) * scale;
          const y = view.y0 + (py + (sy + 0.5) / ss) * scale;
          let c = null;
          if (mode === 'app' || mode === 'square') {
            // iOS rounds the corners itself and rejects transparent icons
            if (inRoundRect(x, y, 64, 64, mode === 'square' ? 0 : 15)) c = onWave(x, y, view.half) ? IVORY : CLAY;
          } else if (onWave(x, y, view.half)) {
            c = mode === 'template' ? [0, 0, 0] : mode === 'foreground' ? IVORY : CLAY;
          }
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 255; }
        }
      }
      const i = (py * size + px) * 4;
      const n = ss * ss;
      out[i + 3] = Math.round(a / n);
      if (a) {
        const k = 255 / a;
        out[i] = Math.round(r * k);
        out[i + 1] = Math.round(g * k);
        out[i + 2] = Math.round(b * k);
      }
    }
  }
  return out;
}

const render = (size, mode) => encodePng(size, size, draw(size, mode));

// the wide Store tile: the icon in the middle, the rest left clear so the tile colour shows
function wide(width, height, iconSize) {
  const icon = draw(iconSize, 'app');
  const out = Buffer.alloc(width * height * 4);
  const left = Math.round((width - iconSize) / 2);
  const top = Math.round((height - iconSize) / 2);
  for (let y = 0; y < iconSize; y++) icon.copy(out, ((top + y) * width + left) * 4, y * iconSize * 4, (y + 1) * iconSize * 4);
  return encodePng(width, height, out);
}

const write = (rel, buf) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, buf);
  console.log(`${rel}  ${buf.length} bytes`);
};

write('desktop/build/icon.png', render(1024, 'app'));
write('desktop/assets/icon.png', render(256, 'app'));
write('desktop/assets/trayTemplate.png', render(16, 'template'));
write('desktop/assets/trayTemplate@2x.png', render(32, 'template'));
write('desktop/assets/tray.png', render(32, 'tray'));
write('website/assets/icon-512.png', render(512, 'app'));
write('website/assets/apple-touch-icon.png', render(180, 'app'));
write('mobile/assets/icon.png', render(1024, 'square'));
write('mobile/assets/splash-icon.png', render(400, 'app'));
write('mobile/assets/adaptive-icon.png', render(1024, 'foreground'));
// Microsoft Store tiles; the targetsize ones keep the taskbar and Start icons sharp and without a coloured plate
write('desktop/build/appx/StoreLogo.png', render(50, 'app'));
write('desktop/build/appx/Square44x44Logo.png', render(44, 'app'));
write('desktop/build/appx/Square150x150Logo.png', render(150, 'app'));
write('desktop/build/appx/Wide310x150Logo.png', wide(310, 150, 96));
for (const size of [16, 24, 32, 48, 256]) {
  write(`desktop/build/appx/Square44x44Logo.targetsize-${size}_altform-unplated.png`, render(size, 'app'));
}
