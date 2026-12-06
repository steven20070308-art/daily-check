import { mkdir, writeFile } from 'node:fs/promises';
import { deflateSync } from 'node:zlib';

const colors = {
  background: [23, 54, 75, 255],
  star: [168, 227, 203, 255],
  center: [255, 255, 255, 255],
};

function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i, i += 1) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function pngChunk(type, data) {
  const name = Buffer.from(type);
  const body = Buffer.concat([name, data]);
  let crc = 0xffffffff;
  for (const byte of body) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE((crc ^ 0xffffffff) >>> 0);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, body, checksum]);
}

function createIcon(size) {
  const supersample = 3;
  const scale = size / 512;
  const pixels = Buffer.alloc(size * size * 4);
  const star = [
    [256, 50], [294, 207], [462, 256], [294, 305],
    [256, 462], [218, 305], [50, 256], [218, 207],
  ].map(([x, y]) => [x * scale, y * scale]);
  const center = 256 * scale;
  const centerRadius = 43 * scale;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const counts = [0, 0];
      for (let sy = 0; sy < supersample; sy += 1) {
        for (let sx = 0; sx < supersample; sx += 1) {
          const px = x + (sx + 0.5) / supersample;
          const py = y + (sy + 0.5) / supersample;
          counts[0] += insidePolygon(px, py, star) ? 1 : 0;
          counts[1] += (px - center) ** 2 + (py - center) ** 2 <= centerRadius ** 2 ? 1 : 0;
        }
      }
      const pixel = (y * size + x) * 4;
      const total = supersample * supersample;
      const starCoverage = counts[0] / total;
      const centerCoverage = counts[1] / total;
      for (let channel = 0; channel < 3; channel += 1) {
        const base = colors.background[channel] * (1 - starCoverage) + colors.star[channel] * starCoverage;
        pixels[pixel + channel] = Math.round(base * (1 - centerCoverage) + colors.center[channel] * centerCoverage);
      }
      pixels[pixel + 3] = 255;
    }
  }

  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y += 1) pixels.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(rows)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

await mkdir('icons', { recursive: true });
for (const size of [180, 192, 512]) await writeFile(`icons/app-icon-${size}.png`, createIcon(size));
