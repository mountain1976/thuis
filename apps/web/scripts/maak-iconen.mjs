// Genereert de PWA-iconen (PNG) zonder externe afhankelijkheden.
// Gebruik: node apps/web/scripts/maak-iconen.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const outDir = new URL('../public/icons/', import.meta.url);
mkdirSync(outDir, { recursive: true });

// Kleuren uit docs/design: donkere kaart en zon-amber.
const ACHTERGROND_ICOON = [20, 32, 26];
const HUIS = [247, 201, 72];
const ACHTERGROND = [244, 245, 241];

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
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
function png(size, pixel) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b, a] = pixel(x + 0.5, y + 0.5);
      const i = y * (size * 4 + 1) + 1 + x * 4;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b; raw[i + 3] = a;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Huisje in genormaliseerde coördinaten (0..1), binnen de veilige zone van maskable iconen.
function isHuis(u, v) {
  const dak = v >= 0.28 && v <= 0.5 && Math.abs(u - 0.5) <= (v - 0.28) * (0.24 / 0.22) + 0.0;
  const romp = v > 0.48 && v <= 0.74 && u >= 0.32 && u <= 0.68;
  const deur = v > 0.58 && v <= 0.74 && u >= 0.45 && u <= 0.55;
  return (dak || romp) && !deur;
}

function icoon(size, { maskable }) {
  const r = maskable ? 0 : size * 0.2; // afgeronde hoeken voor normale iconen
  return png(size, (x, y) => {
    const dx = Math.max(r - x, x - (size - r), 0);
    const dy = Math.max(r - y, y - (size - r), 0);
    if (!maskable && dx * dx + dy * dy > r * r) return [...ACHTERGROND, 0];
    return isHuis(x / size, y / size) ? [...HUIS, 255] : [...ACHTERGROND_ICOON, 255];
  });
}

const bestanden = {
  'icon-192.png': icoon(192, { maskable: false }),
  'icon-512.png': icoon(512, { maskable: false }),
  'maskable-512.png': icoon(512, { maskable: true }),
  'apple-touch-icon-180.png': icoon(180, { maskable: true }),
};
for (const [naam, data] of Object.entries(bestanden)) {
  writeFileSync(new URL(naam, outDir), data);
  console.log(`geschreven: public/icons/${naam} (${data.length} bytes)`);
}
