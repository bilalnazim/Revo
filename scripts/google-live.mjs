// Live check of the Google-backed features: scanned PDF, photo, camera capture, translation.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const require = createRequire('/work/package.json');
const { chromium, devices } = require('playwright');
const mysql = require('mysql2/promise');
const BASE = 'https://hai-revo.com', EMAIL = `e2e-google-${Date.now()}@revo.invalid`;
const results = { passed: 0, failed: [] };
const check = (ok, what) => { if (ok) { results.passed++; console.log(`  ok   ${what}`); } else { results.failed.push(what); console.log(`  FAIL ${what}`); } };
const note = (w) => console.log(`  note ${w}`);
const section = async (t, fn) => { console.log('\n' + t); try { await fn(); } catch (e) { results.failed.push(`${t}: ${String(e.message).split('\n')[0]}`); console.log(`  ABORTED ${String(e.message).split('\n')[0]}`); } };
const work = mkdtempSync(join(tmpdir(), 'g-'));
execFileSync(process.execPath, ['/work/scripts/make-sample-pdf.mjs', join(work, 'sample.pdf')]);
execFileSync(process.execPath, ['/work/scripts/make-sample-scan.mjs', work], { stdio: 'pipe' });
const files = readdirSync(work);
const scanPdf = join(work, files.find((f) => /\.pdf$/i.test(f) && f !== 'sample.pdf'));
const scanJpg = join(work, files.find((f) => /\.jpe?g$/i.test(f)));
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/page.y4m'] });
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
await ctx.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
const page = await ctx.newPage();
const main = async (p = page) => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const upload = async (file) => {
  await page.goto(`${BASE}/upload`); await page.setInputFiles('#document', file);
  await page.getByRole('button', { name: 'Add document', exact: true }).click();
  await page.waitForFunction(
    () => location.pathname.startsWith('/documents/') || /could not|No text|not switched on|refused/i.test(document.querySelector('main')?.innerText ?? ''),
    null, { timeout: 150000 });
  return page.url();
};
try {
  await page.goto(`${BASE}/sign-up`);
  await page.getByLabel('Email address').fill(EMAIL);
  await page.getByLabel('Password', { exact: true }).fill('correct horse battery staple');
  await page.getByRole('button', { name: 'Create account' }).click(); await page.waitForURL(`${BASE}/`);

  let docUrl;
  await section('BUG-01: a scanned PDF is read', async () => {
    docUrl = await upload(scanPdf);
    const ok = /\/documents\//.test(docUrl);
    check(ok, `scanned PDF accepted (${new URL(page.url()).pathname})`);
    if (ok) note(`text: "${(await main()).match(/Passage 1 of[^]*?$/)?.[0]?.slice(0, 160) ?? (await main()).slice(0, 160)}"`);
    else note((await main()).match(/[^.]*(could not|No text|not switched on|refused)[^.]*\./i)?.[0] ?? '');
  });

  await section('BUG-01: a photograph of a page is read', async () => {
    const url = await upload(scanJpg);
    check(/\/documents\//.test(url), `photo accepted (${new URL(url).pathname})`);
    if (!/\/documents\//.test(url)) note((await main()).match(/[^.]*(could not|No text|not switched on|refused)[^.]*\./i)?.[0] ?? '');
  });

  await section('BUG-02: a translated copy is made', async () => {
    await page.goto(docUrl);
    const select = page.locator('#translate-target');
    const options = await select.locator('option').allTextContents();
    note(`offered: ${JSON.stringify(options)}`);
    await select.selectOption({ label: options.includes('Korean') ? 'Korean' : options[0] });
    await page.getByRole('button', { name: 'Make a translated copy' }).click();
    await page.waitForURL((u) => u.href !== docUrl && /\/documents\//.test(u.href), { timeout: 180000 });
    const text = await main();
    check(/[\uac00-\ud7a3]/.test(text), 'the copy contains Korean text');
    note(`copy: "${text.slice(0, 200)}"`);
  });

  await section('Camera: photographed pages are read into a document', async () => {
    const phone = await browser.newContext({ ...devices['iPhone 13'], permissions: ['camera', 'microphone'] });
    await phone.addCookies(await ctx.cookies());
    const p = await phone.newPage();
    await p.goto(`${BASE}/capture`);
    await p.getByRole('button', { name: 'Start the camera' }).click();
    await p.getByRole('button', { name: /one page/i }).click();
    await p.waitForURL(/\/documents\//, { timeout: 120000 }).catch(() => {});
    const ok = /\/documents\//.test(p.url());
    check(ok, `the photographed page became a document (${new URL(p.url()).pathname})`);
    const text = (await p.locator('body').innerText()).replace(/\s+/g, ' ');
    note(ok ? `says: "${text.match(/Your photographs[^.]*\./)?.[0] ?? ''}"` : text.slice(-300));
    await phone.close();
  });
} finally {
  await browser.close();
  const c = await mysql.createConnection(process.env.DATABASE_URL); await c.execute('delete from users where email = ?', [EMAIL]); await c.end();
  console.log(`\n(throwaway account deleted)`);
}
console.log(`\n${results.passed} checks passed, ${results.failed.length} failed.`); for (const f of results.failed) console.log(`  - ${f}`);
