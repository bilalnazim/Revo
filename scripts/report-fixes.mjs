// Regression checks for the client's 18 Dec 2026 test report, run against the
// live site from the Playwright container on the VM. Throwaway account, deleted
// at the end with everything it owned.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire('/work/package.json');
const { chromium, devices } = require('playwright');
const mysql = require('mysql2/promise');

const BASE = process.env.BASE_URL ?? 'https://hai-revo.com';
const EMAIL = `e2e-report-${Date.now()}@revo.invalid`;
const PASSWORD = 'correct horse battery staple';

const results = { passed: 0, failed: [] };
const check = (ok, what) => {
  if (ok) { results.passed++; console.log(`  ok   ${what}`); } else { results.failed.push(what); console.log(`  FAIL ${what}`); }
};
const note = (what) => console.log(`  note ${what}`);
const section = async (title, fn) => {
  console.log('\n' + title);
  try { await fn(); } catch (e) {
    const why = String(e.message).split('\n')[0];
    results.failed.push(`${title}: aborted: ${why}`);
    console.log(`  ABORTED ${why}`);
  }
};

const work = mkdtempSync(join(tmpdir(), 'revo-report-'));
const samplePdf = join(work, 'sample.pdf');
execFileSync(process.execPath, ['/work/scripts/make-sample-pdf.mjs', samplePdf]);

const browser = await chromium.launch({
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'],
});
const desktop = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await desktop.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
const page = await desktop.newPage();
const mainText = async (p = page) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const waitBody = (p, re, timeout = 60000) =>
  p.waitForFunction((src) => new RegExp(src).test(document.body.innerText), re.source, { timeout });

try {
  await section('BUG-04: signed out, Add a document and Photograph pages go to sign-in', async () => {
    const anon = await browser.newContext();
    const p = await anon.newPage();
    for (const path of ['/upload', '/capture']) {
      await p.goto(`${BASE}${path}`);
      check(new URL(p.url()).pathname === '/sign-in', `${path} → ${new URL(p.url()).pathname}`);
    }
    await anon.close();
  });

  await section('BUG-03: signing in before the page has loaded does not put the password in the address', async () => {
    const nojs = await browser.newContext({ javaScriptEnabled: false });
    await nojs.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
    const p = await nojs.newPage();
    await p.goto(`${BASE}/sign-in`);
    const method = await p.locator('form:has(input[type=password])').getAttribute('method');
    check(method === 'post', `sign-in form method is ${method}`);
    await p.getByLabel('Email address').fill('nobody@revo.invalid');
    await p.getByLabel('Password', { exact: true }).fill('secret-pass-123');
    const response = await Promise.all([
      p.waitForNavigation().catch(() => null),
      p.getByRole('button', { name: 'Sign in' }).click(),
    ]).then(([r]) => r);
    const url = p.url();
    check(!/secret-pass|password=/i.test(url), `address after native submit has no password (${url})`);
    check(!response || response.status() < 500, `native submit answered ${response?.status() ?? 'no navigation'}`);
    await nojs.close();
  });

  await page.goto(`${BASE}/sign-up`);
  await page.getByLabel('Email address').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL(`${BASE}/`);

  await section('BUG-09: the Reading tab title', async () => {
    // The title follows the URL by a moment on client-side navigation.
    await page.waitForFunction(() => document.title !== '', null, { timeout: 10000 }).catch(() => {});
    const title = await page.title();
    check(title === 'Reading — Revo', `title is "${title}"`);
  });

  await section('BUG-07 / BUG-08: an uploaded two-page PDF', async () => {
    await page.goto(`${BASE}/upload`);
    await page.setInputFiles('#document', samplePdf);
    await page.getByRole('button', { name: 'Add document', exact: true }).click();
    await page.waitForURL(/\/documents\//, { timeout: 60000 });
    // document opened
    const text = await mainText();
    check(!/written about the book/i.test(text), 'no part is called "written about the book"');
    check(!/start the book itself/i.test(text), 'no "start the book itself" for a plain document');
    check(/file you uploaded was not kept/i.test(text), 'the upload says the file was not kept');
    const summary = text.match(/This document has [^.]*\.|Before the book[^.]*\.|[^.]*\bparts?\b[^.]*\./i)?.[0];
    note(`outline: "${summary ?? '(no outline sentence)'}"`);
  });

  await section('BUG-06: Cancel on delete returns focus to Delete', async () => {
    await page.goto(`${BASE}/`);
    await page.getByRole('button', { name: /^Delete\b/ }).first().click();
    await page.getByRole('button', { name: /^Cancel\b/ }).click();
    await page.waitForTimeout(200);
    const focused = await page.evaluate(() => document.activeElement?.textContent?.trim() ?? '');
    check(/^Delete/.test(focused) && !/^Yes/.test(focused), `focus is on "${focused}"`);
  });

  await section('BUG-04: an upload sent after the session ended says so', async () => {
    await page.goto(`${BASE}/upload`);
    await page.setInputFiles('#document', samplePdf);
    const cookies = await desktop.cookies();
    await desktop.clearCookies();
    await desktop.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
    await page.getByRole('button', { name: 'Add document', exact: true }).click();
    await waitBody(page, /signed out|Sign in/, 30000);
    const text = (await page.locator('body').innerText()).replace(/\s+/g, ' ');
    check(!/something went wrong/i.test(text), 'not "something went wrong"');
    check(/You are signed out/.test(text) || new URL(page.url()).pathname === '/sign-in', `told to sign in (${new URL(page.url()).pathname})`);
    await desktop.addCookies(cookies);
  });

  await section('BUG-08: a library book does not say a file was uploaded', async () => {
    await page.goto(`${BASE}/explore`);
    await page.getByRole('button', { name: /Add to my reading.*Pride and Prejudice/ }).click();
    await page.waitForURL(/\/documents\//, { timeout: 120000 });
    const text = await mainText();
    check(/free library book/i.test(text), 'says it is a free library book');
    check(!/file you uploaded/i.test(text), 'does not mention an uploaded file');
  });

  await section('BUG-05: survey answers survive a language switch', async () => {
    const anon = await browser.newContext();
    await anon.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
    const p = await anon.newPage();
    await p.goto(`${BASE}/arc`);
    const textarea = p.locator('form textarea').first();
    await textarea.fill('Draft answer that must survive');
    const radio = p.locator('form input[type=radio]').nth(1);
    const radioName = await radio.getAttribute('name');
    const radioValue = await radio.getAttribute('value');
    await radio.check();
    await p.getByRole('button', { name: '한국어' }).click();
    await p.waitForFunction(() => document.documentElement.lang === 'ko', null, { timeout: 15000 });
    await p.waitForTimeout(500);
    check((await p.locator('form textarea').first().inputValue()) === 'Draft answer that must survive', 'written answer kept');
    check(
      await p.locator(`input[type=radio][name="${radioName}"][value="${radioValue}"]`).isChecked(),
      'chosen option kept',
    );
    await anon.close();
  });

  await section('Camera: the whole voice-guided flow, with a page in front of the camera', async () => {
    const description = async (p) => (await mainText(p));
    const cam = await chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/page.y4m'],
    });
    try {
      const phone = await cam.newContext({ ...devices['iPhone 13'], permissions: ['camera', 'microphone'] });
      await phone.addCookies(await desktop.cookies());
      const p = await phone.newPage();
      // Record what Revo says, and the chime (an oscillator figure).
      await p.addInitScript(() => {
        window.__said = [];
        const speak = speechSynthesis.speak.bind(speechSynthesis);
        speechSynthesis.speak = (u) => { window.__said.push(u.text); try { speak(u); } catch {} };
        window.__oscillators = 0;
        const make = AudioContext.prototype.createOscillator;
        AudioContext.prototype.createOscillator = function () { window.__oscillators++; return make.call(this); };
      });
      await p.goto(`${BASE}/capture`);
      const text = await description(p);
      check(/chime when a page is saved/i.test(text), 'the description mentions the saved chime');
      check(/say next, done or cancel/i.test(text), 'the description says voice commands come on with the camera');

      await p.getByRole('button', { name: 'Start the camera' }).click();
      await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2, null, { timeout: 15000 });
      check(true, 'the camera feed reaches the preview (it never did before)');

      await p.getByRole('button', { name: /several pages/i }).click();
      await p.getByRole('button', { name: 'I will say when I am done' }).click();
      await p.waitForFunction(() => /Page 1 is saved|page 1 is saved/i.test(document.body.innerText) || window.__said.some((t) => /page 1 is saved/i.test(t)), null, { timeout: 30000 });
      const said = await p.evaluate(() => window.__said);
      note(`said: ${JSON.stringify(said.slice(-4))}`);
      check(said.some((t) => /four corners/i.test(t)), 'framing asked for all four corners');
      check(said.some((t) => /Good, page 1 is saved\. Next page, or done\?/.test(t)), 'after the photo: "Good, page 1 is saved. Next page, or done?"');
      check(await p.getByRole('button', { name: 'Next page' }).isVisible(), 'a Next page button is offered');

      await p.waitForTimeout(3000);
      check(/1 page photographed/i.test(await description(p)), 'the same page is not photographed again while waiting');

      await p.getByRole('button', { name: 'Next page' }).click();
      await p.waitForFunction(() => /2 pages photographed/i.test(document.body.innerText), null, { timeout: 30000 });
      check(true, 'after Next page, the next page is photographed');

      check((await p.evaluate(() => window.__oscillators)) > 0, 'the tone and chime played');
      await p.getByRole('button', { name: /^Done/ }).click();
      await p.waitForTimeout(4000);
      const after = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
      note(`after Done: "${after.match(/[^.]*(Vision|photograph|could not|cannot read|not set up)[^.]*\./i)?.[0] ?? after.slice(-200)}"`);
      await phone.close();
    } finally {
      await cam.close();
    }
  });

  await section('Camera: a blurred page is not kept silently', async () => {
    const cam = await chromium.launch({
      args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/blurred.y4m'],
    });
    try {
      const phone = await cam.newContext({ ...devices['iPhone 13'], permissions: ['camera', 'microphone'] });
      await phone.addCookies(await desktop.cookies());
      const p = await phone.newPage();
      await p.addInitScript(() => {
        window.__said = [];
        const speak = speechSynthesis.speak.bind(speechSynthesis);
        speechSynthesis.speak = (u) => { window.__said.push(u.text); try { speak(u); } catch {} };
      });
      await p.goto(`${BASE}/capture`);
      await p.getByRole('button', { name: 'Start the camera' }).click();
      await p.getByRole('button', { name: /one page/i }).click();
      await p.waitForFunction(() => window.__said.some((t) => /blurry|hard to read/i.test(t)), null, { timeout: 40000 });
      const said = await p.evaluate(() => window.__said);
      note(`said: ${JSON.stringify(said.filter((t) => /blurry|hard to read|saved|photographed/i.test(t)))}`);
      check(said.some((t) => /The text is blurry/.test(t)), 'told "The text is blurry", not saved silently');
      await phone.close();
    } finally {
      await cam.close();
    }
  });
} finally {
  await browser.close();
  const conn = await mysql.createConnection(process.env.DATABASE_URL);
  await conn.execute('delete from users where email = ?', [EMAIL]);
  await conn.end();
  console.log(`\n(throwaway account ${EMAIL} deleted)`);
}

console.log(`\n${results.passed} checks passed, ${results.failed.length} failed.`);
for (const f of results.failed) console.log(`  - ${f}`);
process.exit(results.failed.length ? 1 : 0);
