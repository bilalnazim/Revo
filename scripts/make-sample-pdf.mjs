/**
 * Generates a sample PDF for manual and screen reader testing:
 * a title, two columns per page, section headings, a running head and page
 * numbers -- the layout that reads worst if reading order is wrong.
 *
 *   node scripts/make-sample-pdf.mjs [output.pdf]
 */

import { writeFileSync } from 'node:fs';

const PAGE = { width: 612, height: 792 };
const output = process.argv[2] ?? 'sample-two-column.pdf';

const text = (content, x, y, size = 11) =>
  `BT /F1 ${size} Tf ${x} ${y} Td (${content.replace(/([()\\])/g, '\\$1')}) Tj ET`;

/** Lay a paragraph into a column, wrapping at roughly the column width. */
function column(sentences, x, startY, width, size = 11) {
  const perLine = Math.floor(width / (size * 0.5));
  const operators = [];
  let y = startY;

  for (const sentence of sentences) {
    const words = sentence.split(' ');
    let line = '';
    for (const word of words) {
      if ((line + ' ' + word).trim().length > perLine) {
        operators.push(text(line.trim(), x, y, size));
        y -= size * 1.35;
        line = word;
      } else {
        line = `${line} ${word}`.trim();
      }
    }
    if (line) {
      operators.push(text(line, x, y, size));
      y -= size * 1.35;
    }
    y -= size * 0.8; // paragraph spacing
  }
  return operators;
}

const LEFT_X = 72;
const RIGHT_X = 322;
const COLUMN_WIDTH = 218;

function buildPage(pageNumber) {
  const operators = [
    // Running head and page number: both should be recognised as furniture and
    // stay out of the spoken text.
    text('Revo Sample Document', 72, 756, 9),
    text(String(pageNumber), 300, 40, 9),
  ];

  if (pageNumber === 1) {
    operators.push(text('Reading What Has Not Been Read Aloud', 100, 710, 17));
  }

  const top = pageNumber === 1 ? 670 : 720;

  operators.push(text(`Section ${pageNumber}`, LEFT_X, top, 13));
  operators.push(
    ...column(
      [
        `This is the left column of page ${pageNumber}. If reading order is handled correctly, everything in this column is spoken before anything in the column to its right.`,
        'A two column page read straight across produces sentences that are grammatical for a few words at a time and then collapse, which is difficult to notice by ear and impossible to recover from.',
      ],
      LEFT_X,
      top - 24,
      COLUMN_WIDTH,
    ),
  );

  operators.push(
    ...column(
      [
        `This is the right column of page ${pageNumber}. It should be read only after the left column has finished.`,
        'The paragraph you are hearing now was placed to the right of the previous one on the page, and below the section heading that spans both columns.',
      ],
      RIGHT_X,
      top - 24,
      COLUMN_WIDTH,
    ),
  );

  return operators.join('\n');
}

const PAGES = 3;
const streams = Array.from({ length: PAGES }, (_, i) => buildPage(i + 1));

// Object numbering: 1 catalog, 2 pages, 3 font, then a page and a content
// stream for each sheet.
const objects = {};
const pageIds = [];
let next = 4;

for (const stream of streams) {
  const contentId = next++;
  const pageId = next++;
  pageIds.push(pageId);
  objects[contentId] = `<</Length ${stream.length}>>\nstream\n${stream}\nendstream`;
  objects[pageId] =
    `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${PAGE.width} ${PAGE.height}]` +
    `/Resources<</Font<</F1 3 0 R>>>>/Contents ${contentId} 0 R>>`;
}

objects[1] = '<</Type/Catalog/Pages 2 0 R>>';
objects[2] = `<</Type/Pages/Kids[${pageIds.map((id) => `${id} 0 R`).join(' ')}]/Count ${PAGES}>>`;
objects[3] = '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>';

const total = next - 1;
let pdf = '%PDF-1.4\n';
const offsets = {};

for (let i = 1; i <= total; i++) {
  offsets[i] = pdf.length;
  pdf += `${i} 0 obj\n${objects[i]}\nendobj\n`;
}

const xref = pdf.length;
pdf += `xref\n0 ${total + 1}\n0000000000 65535 f \n`;
for (let i = 1; i <= total; i++) {
  pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
}
pdf += `trailer\n<</Size ${total + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`;

writeFileSync(output, Buffer.from(pdf, 'latin1'));
console.log(`Wrote ${output} (${PAGES} pages, two columns, running head and page numbers)`);
