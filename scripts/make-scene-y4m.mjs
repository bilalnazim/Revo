// Fake camera frame: a printed page (centre cx,cy; size w x h; rotated deg) on a dark desk.
import { writeFileSync } from 'node:fs';
const [out, cx, cy, w, h, deg = '0'] = process.argv.slice(2);
const W = 1280, H = 720, a = (Number(deg) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
const y = new Uint8Array(W * H);
for (let r = 0; r < H; r++) for (let q = 0; q < W; q++) {
  const dx = q - cx, dy = r - cy, u = dx * c + dy * s, v = -dx * s + dy * c;   // page coords
  if (Math.abs(u) <= w / 2 && Math.abs(v) <= h / 2) {
    const line = Math.floor((v + h / 2) / (h / 26)), inText = Math.abs(u) < w / 2 - w * 0.1 && Math.abs(v) < h / 2 - h * 0.1;
    const mark = inText && line % 2 === 0 && Math.floor((u + w / 2) / 7) % 6 !== 0 && ((v + h / 2) % (h / 26)) < (h / 26) * 0.55;
    y[r * W + q] = mark ? 30 : 232;
  } else y[r * W + q] = 38;
}
const ch = new Uint8Array((W / 2) * (H / 2)).fill(128);
const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(y), Buffer.from(ch), Buffer.from(ch)]);
writeFileSync(out, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F15:1 Ip A1:1 C420jpeg\n`), ...Array(20).fill(frame)]));
