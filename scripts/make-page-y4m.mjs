// A fake camera feed: a white printed page, lines of text-like marks, on a dark desk.
// Written as Y4M (I420), the format Chromium's --use-file-for-fake-video-capture reads.
import { writeFileSync } from 'node:fs';
const [out = '/tmp/page.y4m', blurArg = '0'] = process.argv.slice(2);
const W = 1280, H = 720, FRAMES = 30;
const y = new Uint8Array(W * H).fill(35);           // desk
const px = 380, py = 40, pw = 520, ph = 640;          // page, portrait, centred
for (let r = py; r < py + ph; r++) for (let c = px; c < px + pw; c++) y[r * W + c] = 235;
for (let line = py + 50; line < py + ph - 50; line += 22) {
  for (let x = px + 40; x < px + pw - 40; x += 9) {
    if (((x - px) / 9 + line / 22) % 6 < 1) continue;   // word gaps
    for (let dy = 0; dy < 11; dy++) for (let dx = 0; dx < 6; dx++) y[(line + dy) * W + x + dx] = 25;
  }
}
let luma = y;
const blur = Number(blurArg);
if (blur > 0) {                                        // box blur, to simulate a shaky hand
  const pass = (src, horiz) => { const o = new Uint8Array(src.length);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) { let t = 0, n = 0;
      for (let k = -blur; k <= blur; k++) { const rr = horiz ? r : r + k, cc = horiz ? c + k : c;
        if (rr < 0 || cc < 0 || rr >= H || cc >= W) continue; t += src[rr * W + cc]; n++; }
      o[r * W + c] = t / n; } return o; };
  luma = pass(pass(y, true), false);
}
const chroma = new Uint8Array((W / 2) * (H / 2)).fill(128);
const header = Buffer.from(`YUV4MPEG2 W${W} H${H} F15:1 Ip A1:1 C420jpeg\n`);
const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(luma), Buffer.from(chroma), Buffer.from(chroma)]);
writeFileSync(out, Buffer.concat([header, ...Array(FRAMES).fill(frame)]));
console.log('wrote', out);
