import { readFileSync, writeFileSync } from 'node:fs';
import { renderPageAsImage } from 'unpdf';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const dir = process.argv[2];
const pdf = readFileSync(`${dir}/sample.pdf`);
const jpegs = [];

for (let page = 1; page <= 3; page++) {
  const png = await renderPageAsImage(new Uint8Array(pdf), page, { canvasImport: () => import('@napi-rs/canvas'), scale: 2.8 });
  const img = await loadImage(Buffer.from(png));
  const c = createCanvas(img.width, img.height);
  const ctx = c.getContext('2d');
  // Grey, slightly uneven paper.
  ctx.fillStyle = '#e9e6df';
  ctx.fillRect(0, 0, c.width, c.height);
  const grad = ctx.createLinearGradient(0, 0, c.width, 0);
  grad.addColorStop(0, 'rgba(0,0,0,0.10)'); grad.addColorStop(0.5, 'rgba(0,0,0,0)'); grad.addColorStop(1, 'rgba(0,0,0,0.08)');
  ctx.fillStyle = grad; ctx.fillRect(0, 0, c.width, c.height);
  // Skew like a page fed in crooked.
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((1.4 * Math.PI) / 180);
  ctx.globalCompositeOperation = 'multiply';
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  // Speckle noise.
  const d = ctx.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 36;
    d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n;
  }
  ctx.putImageData(d, 0, 0);
  const jpeg = c.toBuffer('image/jpeg', 55);
  jpegs.push({ jpeg, width: c.width, height: c.height });
  writeFileSync(`${dir}/scan-page-${page}.jpg`, jpeg);
  console.log(`page ${page}: ${c.width}x${c.height}, ${jpeg.length} bytes`);
}

// Image-only PDF: each page is one DCTDecode XObject drawn to fill the page.
const objs = [];
const add = (body) => { objs.push(body); return objs.length; };
const pagesId = 2; add('<</Type/Catalog/Pages 2 0 R>>'); add('PLACEHOLDER');
const kids = [];
for (const { jpeg, width, height } of jpegs) {
  const imgId = add({ dict: `<</Type/XObject/Subtype/Image/Width ${width}/Height ${height}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${jpeg.length}>>`, stream: jpeg });
  const content = Buffer.from(`q 612 0 0 792 0 0 cm /Im0 Do Q`);
  const cId = add({ dict: `<</Length ${content.length}>>`, stream: content });
  const pId = add(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</XObject<</Im0 ${imgId} 0 R>>>>/Contents ${cId} 0 R>>`);
  kids.push(`${pId} 0 R`);
}
objs[pagesId - 1] = `<</Type/Pages/Kids[${kids.join(' ')}]/Count ${kids.length}>>`;
const parts = [Buffer.from('%PDF-1.4\n')]; const offsets = []; let pos = parts[0].length;
objs.forEach((o, i) => {
  offsets.push(pos);
  const chunks = typeof o === 'string'
    ? [Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`)]
    : [Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`), o.stream, Buffer.from('\nendstream\nendobj\n')];
  for (const ch of chunks) { parts.push(ch); pos += ch.length; }
});
const xref = pos;
let tail = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
tail += `trailer\n<</Size ${objs.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;
parts.push(Buffer.from(tail));
writeFileSync(`${dir}/scanned.pdf`, Buffer.concat(parts));
console.log('wrote scanned.pdf');
