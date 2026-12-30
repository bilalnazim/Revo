/**
 * The ARC survey, by keyboard alone, with every page audited by axe-core.
 *
 *   npm run e2e:arc          (against a running dev server on localhost:3000)
 *
 * Submits with required questions missing and checks the problems are listed,
 * focused and linked; then completes the survey; then opens the results with
 * a wrong and a right password, audits the aggregate view, and downloads the
 * CSV. Needs ARC_RESULTS_PASSWORD (from .env.local) and DATABASE_URL to remove
 * the response it created.
 */

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { chromium } from 'playwright';
import mysql from 'mysql2/promise';

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const PASSWORD = process.env.ARC_RESULTS_PASSWORD;
const MARKER = `e2e-${Date.now()}`;

if (!PASSWORD) {
  console.error('ARC_RESULTS_PASSWORD is not set; run with --env-file-if-exists=.env.local');
  process.exit(1);
}

const results = { passed: 0, failed: [] };
function check(condition, description) {
  if (condition) results.passed++;
  else results.failed.push(description);
  console.log(`  ${condition ? 'ok  ' : 'FAIL'} ${description}`);
}

async function focusedName(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return '';
    if (el.getAttribute('aria-label')) return el.getAttribute('aria-label');
    if ('labels' in el && el.labels?.length) {
      return Array.from(el.labels).map((l) => l.textContent?.trim()).join(' ');
    }
    return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
}

async function tabTo(page, name, { max = 120, prefix = false } = {}) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const current = await focusedName(page);
    if (current === name || (prefix && current.startsWith(name))) return current;
  }
  throw new Error(`Could not Tab to "${name}"`);
}

const OBSERVER = `
  (() => {
    window.__said = [];
    let last = { status: '', alert: '' };
    const read = () => {
      for (const [kind, selector] of [['status', '[role="status"]'], ['alert', '[role="alert"]']]) {
        const text = Array.from(document.querySelectorAll(selector)).map((el) => el.textContent.trim()).filter(Boolean).join(' ');
        if (text && text !== last[kind]) window.__said.push({ kind, text });
        last[kind] = text;
      }
    };
    const start = () => new MutationObserver(read).observe(document.body, { subtree: true, childList: true, characterData: true });
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  })();
`;
const said = (page) => page.evaluate(() => window.__said ?? []);
async function waitForAnnouncement(page, fragment, timeout = 15000) {
  await page.waitForFunction((f) => (window.__said ?? []).some((s) => s.text.includes(f)), fragment, { timeout });
  return (await said(page)).find((s) => s.text.includes(fragment));
}

async function audit(page, label) {
  await page.waitForFunction(() => document.title.length > 0);
  await page.addScriptTag({ content: AXE_SOURCE });
  const report = await page.evaluate(async () =>
    axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }),
  );
  check(report.violations.length === 0, `${label}: no axe violations`);
  for (const v of report.violations) {
    console.log(`       ${v.impact}  ${v.id}: ${v.help}`);
    for (const node of v.nodes.slice(0, 3)) console.log(`         ${node.target.join(' ')}`);
  }
  const h1s = await page.locator('h1').count();
  check(h1s === 1, `${label}: exactly one h1`);
}

const browser = await chromium.launch();
const context = await browser.newContext();
await context.addInitScript(OBSERVER);
// Driven by its English names; the Korean survey is audited in e2e-keyboard.
await context.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
const page = await context.newPage();
const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});

try {
  console.log('\nThe survey');
  await page.goto(`${BASE}/arc`);
  await audit(page, 'Survey');
  check(!(await page.content()).includes('Sign in'), 'the survey shows none of the reading tool');

  // Submit with nothing answered: every required question must be listed.
  await tabTo(page, 'Send my answers');
  await page.keyboard.press('Enter');
  const attention = await waitForAnnouncement(page, 'need attention');
  check(attention?.kind === 'alert', `missing answers are announced assertively: "${attention?.text}"`);
  check(
    await page.evaluate(() => document.activeElement?.textContent?.includes('Some answers need attention')),
    'focus moves to the list of problems',
  );
  const links = await page.locator('a[href^="#q-"]').count();
  const required = await page.locator('legend:has-text("(required)"), label:has-text("(required)")').count();
  check(links === required && links > 0, `one problem link per required question (${links})`);
  await audit(page, 'Survey with problems');

  // Follow the first problem link, then answer everything by keyboard.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  const invalid = await page.locator('[aria-invalid="true"]').count();
  check(invalid === required, 'each unanswered required question is marked invalid');

  // Radios: Tab reaches the group, arrows choose. Checkboxes: Space ticks.
  await page.focus('input[name="level"]');
  await page.keyboard.press('ArrowDown');
  await page.focus('input[name="subject"]');
  await page.keyboard.press('ArrowDown');
  await page.focus('input[name="years"]');
  await page.keyboard.press('Space');
  await page.focus('input[name="own_use"]');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.focus('input[name="own_purposes"]');
  await page.keyboard.press('Space');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Space');
  await page.focus('input[name="student_use"]');
  await page.keyboard.press('ArrowDown');
  await page.focus('input[name="policy"]');
  await page.keyboard.press('Space');
  for (const scale of ['integrity_concern', 'confidence_use', 'confidence_detect', 'confidence_teach']) {
    await page.focus(`input[name="${scale}"]`);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
  }
  await page.focus('input[name="suspected"]');
  await page.keyboard.press('Space');
  await page.focus('input[name="assessment_changed"]');
  await page.keyboard.press('Space');
  await page.focus('#field-comments');
  await page.keyboard.type(`Automated check ${MARKER}, with a comma, "quotes" and 한국어.`);

  await tabTo(page, 'Send my answers');
  await page.keyboard.press('Enter');
  await page.waitForURL(`${BASE}/arc/thanks`);
  check(true, 'a complete survey lands on the thank-you page');
  await audit(page, 'Thank you');

  console.log('\nResults');
  await page.goto(`${BASE}/arc/results`);
  await page.waitForURL(`${BASE}/arc/results/sign-in`);
  check(true, 'results redirect to the password page');
  await audit(page, 'Results sign-in');

  const forbidden = await page.request.get(`${BASE}/arc/results/export`);
  check(forbidden.status() === 403, 'the export refuses without the password');

  await tabTo(page, 'Results password');
  await page.keyboard.type('not it');
  await tabTo(page, 'Open results');
  await page.keyboard.press('Enter');
  const wrong = await waitForAnnouncement(page, 'did not match');
  check(wrong?.kind === 'alert', 'a wrong password is announced assertively');

  await page.focus('input[name="password"]');
  await page.keyboard.press('Control+A');
  await page.keyboard.type(PASSWORD);
  await tabTo(page, 'Open results');
  await page.keyboard.press('Enter');
  await page.waitForURL(`${BASE}/arc/results`);
  await audit(page, 'Results');

  const text = await page.locator('main').innerText();
  check(/\d+ responses? to /.test(text), 'the results page states the number of responses');
  check(text.includes(MARKER), 'the free-text answer appears as written');
  check((await page.locator('table caption').count()) > 0, 'counts are real tables with captions');

  const csv = await page.request.get(`${BASE}/arc/results/export`);
  const body = await csv.text();
  check(csv.status() === 200 && csv.headers()['content-type']?.includes('text/csv'), 'the export is a CSV');
  check(body.startsWith('﻿response,submitted_at,level,'), 'the CSV has a BOM and id-named columns');
  const row = body.split('\r\n').find((l) => l.includes(MARKER));
  check(Boolean(row) && row.includes('한국어') && row.includes('""quotes""'), 'the new response is in the CSV, quoted and in UTF-8');

  await tabTo(page, 'Close results');
  await page.keyboard.press('Enter');
  await page.waitForURL(`${BASE}/arc`);
  const after = await page.request.get(`${BASE}/arc/results/export`);
  check(after.status() === 403, 'closing results revokes the export');

  check(consoleErrors.length === 0, `no console errors${consoleErrors.length ? `: ${consoleErrors[0]}` : ''}`);
} catch (error) {
  results.failed.push(`Run aborted: ${error.message}`);
  console.log(`\n  ABORTED ${error.message}`);
  console.log(`  url: ${page.url()}`);
  console.log(`  focused: "${await focusedName(page).catch(() => '?')}"`);
  console.log(`  announced: ${JSON.stringify(await said(page).catch(() => []))}`);
  if (consoleErrors.length) console.log(`  console: ${consoleErrors[0]}`);
} finally {
  await browser.close();
  if (process.env.DATABASE_URL) {
    const conn = await mysql.createConnection({ uri: process.env.DATABASE_URL });
    await conn.execute("delete from arc_responses where json_extract(answers, '$.comments') like ?", [`%${MARKER}%`]);
    await conn.end();
  }
}

console.log(`\n${results.passed} checks passed, ${results.failed.length} failed.`);
for (const f of results.failed) console.log(`  - ${f}`);
process.exit(results.failed.length === 0 ? 0 : 1);
