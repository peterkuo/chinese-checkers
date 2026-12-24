// Six-pointed hexagram star & marbles emblem icon for Chinese Checkers 1v1.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

function inTriangle(px, py, ax, ay, bx, by, cx, cy) {
  const d1 = (px - bx) * (ay - by) - (ax - bx) * (py - by);
  const d2 = (px - cx) * (by - cy) - (bx - cx) * (py - cy);
  const d3 = (px - ax) * (cy - ay) - (cx - ax) * (py - ay);
  const hasNeg = (d1 < 0) || (d2 < 0) || (d3 < 0);
  const hasPos = (d1 > 0) || (d2 > 0) || (d3 > 0);
  return !(hasNeg && hasPos);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const cx = n / 2, cy = n / 2;
  const R = n * 0.42;
  const rMarble = n * 0.068;
  // Two equilateral triangles forming a hexagram
  const up = [
    [cx, cy - R],
    [cx - R * 0.866, cy + R * 0.5],
    [cx + R * 0.866, cy + R * 0.5]
  ];
  const dn = [
    [cx, cy + R],
    [cx - R * 0.866, cy - R * 0.5],
    [cx + R * 0.866, cy - R * 0.5]
  ];
  // 3 red marbles near bottom tip, 3 green marbles near top tip, 1 center hole
  const redDots = [[cx, cy + R * 0.62], [cx - R * 0.16, cy + R * 0.35], [cx + R * 0.16, cy + R * 0.35]];
  const greenDots = [[cx, cy - R * 0.62], [cx - R * 0.16, cy - R * 0.35], [cx + R * 0.16, cy - R * 0.35]];

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const px = x + 0.5, py = y + 0.5;
      let color = 0x38574a; // deep pine green backdrop
      const inStar = inTriangle(px, py, ...up[0], ...up[1], ...up[2]) ||
                     inTriangle(px, py, ...dn[0], ...dn[1], ...dn[2]);
      if (inStar) color = 0xf4ebd6; // warm maple hexagram
      for (const [mx, my] of redDots) {
        if (Math.hypot(px - mx, py - my) <= rMarble) color = 0xb83a2d;
      }
      for (const [mx, my] of greenDots) {
        if (Math.hypot(px - mx, py - my) <= rMarble) color = 0x2f5d4b;
      }
      if (Math.hypot(px - cx, py - cy) <= rMarble * 0.55) color = 0xc3a168;
      data.writeUIntBE(color, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
