/**
 * A Korean test document with a real text layer.
 *
 *   node scripts/make-sample-korean-pdf.mjs [output.pdf]
 *
 * Hand-writing a PDF with Korean text means embedding a CJK font as a CID
 * font, which is a project in itself. Chromium already knows how: it lays out
 * HTML with the system's Korean font and prints it to a PDF whose text layer
 * is exactly what was typed. Playwright is a dev dependency, so this costs
 * nothing extra. Two chapters of prose, one English paragraph in the middle so
 * mixed-language documents are exercised too, and a running head.
 */

import { writeFileSync } from 'node:fs';

import { chromium } from 'playwright';

const output = process.argv[2] ?? 'sample-korean.pdf';

const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<style>
  @page { size: A4; margin: 22mm 20mm; }
  body { font-family: "Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", sans-serif; font-size: 12pt; line-height: 1.7; }
  header { font-size: 9pt; color: #555; margin-bottom: 14mm; }
  h1 { font-size: 20pt; margin: 0 0 8mm; }
  h2 { font-size: 15pt; margin: 10mm 0 3mm; }
  p { margin: 0 0 4mm; }
</style></head>
<body>
<header>Revo 한국어 시험 문서</header>
<h1>소리로 읽는 한국어</h1>
<h2>첫째 장</h2>
<p>이 문서는 Revo가 한국어로 된 글을 제대로 읽어 주는지 확인하기 위해 만든 것입니다. 문단마다 언어를 알아내어, 화면 읽기 프로그램과 음성 합성이 한국어 목소리로 읽어야 합니다.</p>
<p>두 번째 문단입니다. 마침표와 물음표는 문장의 끝을 나타내며, 긴 문단은 문장 단위로 나누어 읽습니다. 이렇게 하면 브라우저가 중간에 읽기를 멈추는 일이 줄어듭니다.</p>
<p>This paragraph is in English, placed here on purpose. A document is allowed to change language partway through, and each passage should be read in its own voice.</p>
<h2>둘째 장</h2>
<p>세 번째 문단은 둘째 장에 속합니다. 부분별 이동을 누르면 이 장의 제목이 안내되고, 이어서 이 문단부터 읽기 시작해야 합니다.</p>
<p>마지막 문단입니다. 문서의 끝에 이르면 "문서의 끝입니다"라고 안내해야 합니다.</p>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(html, { waitUntil: 'load' });
const pdf = await page.pdf({ format: 'A4', printBackground: false });
await browser.close();

writeFileSync(output, pdf);
console.log(`Wrote ${output} (${pdf.length} bytes: two Korean chapters, one English paragraph)`);
