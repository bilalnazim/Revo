// Crop handles + voice guide, end to end on the live site, with a phone-sized
// browser and a simulated camera filming a printed page.
import { createRequire } from 'node:module';
const require = createRequire('/work/package.json');
const { chromium, devices } = require('playwright');
const mysql = require('mysql2/promise');
const BASE = 'https://hai-revo.com', EMAIL = `e2e-crop-${Date.now()}@revo.invalid`;
let pass = 0, fail = 0;
const check = (ok, what, detail = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `  -- ${detail}` : ''}`); };

const b0 = await chromium.launch();
const c0 = await b0.newContext(); await c0.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
const p0 = await c0.newPage();
await p0.goto(`${BASE}/sign-up`); await p0.getByLabel('Email address').fill(EMAIL);
await p0.getByLabel('Password', { exact: true }).fill('correct horse battery staple');
await p0.getByRole('button', { name: 'Create account' }).click(); await p0.waitForURL(`${BASE}/`);
const state = await c0.storageState(); await b0.close();

const cam = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/page.y4m'] });
try {
  const ctx = await cam.newContext({ ...devices['iPhone 13'], storageState: state, permissions: ['camera', 'microphone'] });
  const p = await ctx.newPage();
  await p.addInitScript(() => {
    window.__said = []; window.__osc = 0; window.__blobs = [];
    // Headless Chromium has no voice: every utterance fails at once, and a
    // long sentence split into parts stops after the first. A phone speaks
    // them all; so does this stand-in, which finishes each part shortly.
    speechSynthesis.speak = (u) => { window.__said.push(u.text); setTimeout(() => u.onend?.(new Event('end')), 20); };
    window.__whole = () => window.__said.join(' ');
    const mk = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.__osc++; return mk.call(this); };
    const tb = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) { window.__blobs.push([this.width, this.height]); return tb.call(this, cb, ...rest); };
  });
  const last = () => p.evaluate(() => window.__said.at(-1));
  const osc = () => p.evaluate(() => window.__osc);
  const handle = (c) => p.locator(`button[data-corner="${c}"]`);
  const centre = async (c) => { const b = await handle(c).boundingBox(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };

  await p.goto(`${BASE}/capture`);
  await p.getByRole('button', { name: 'Start the camera' }).click();
  await p.getByRole('button', { name: /several pages/i }).click();
  await p.getByRole('button', { name: 'I will say when I am done' }).click();
  await p.waitForFunction(() => window.__said.some((t) => /page 1 is saved/i.test(t)), null, { timeout: 30000 });
  const firstCut = await p.evaluate(() => window.__blobs.at(-1));
  check(true, `page 1 photographed automatically, cut to ${firstCut.join('x')}`);

  // 1. Opening the handles.
  await p.getByRole('button', { name: 'Adjust the corners' }).click();
  await p.waitForTimeout(400);
  check(await p.getByRole('heading', { name: 'Corners of the last page' }).isVisible(), 'the handles open under "Corners of the last page"');
  check((await p.locator('button[data-corner]').count()) === 4, 'four corner handles');
  const opening = await p.evaluate(() => window.__said.slice(-3).join(' '));
  check(/All four corners are on the page corners\..*Top-left corner\. On the page corner\./.test(opening), 'voice: summary, then the focused top-left corner', opening);
  check(await p.evaluate(() => document.activeElement?.dataset.corner === 'topLeft'), 'keyboard focus starts on the top-left handle');
  const sizes = await p.locator('button[data-corner]').evaluateAll((els) => els.map((e) => [e.offsetWidth, e.offsetHeight]));
  check(sizes.every(([w, h]) => w >= 44 && h >= 44), 'every handle is at least 44px (touch target)', JSON.stringify(sizes[0]));

  // 2. Arrow keys, with the voice steering back.
  for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  check(/^Top-left corner\. Move it left to reach the page corner\./.test(await last()), 'voice after 5x ArrowRight: "Move it left to reach the page corner"', await last());
  const label = await handle('topLeft').getAttribute('aria-label');
  check(/Move it left/.test(label), 'the handle\'s accessible name carries the same guidance');
  const before = await osc();
  await p.keyboard.press('Shift+ArrowLeft');
  await p.waitForTimeout(300);
  check(/^Top-left corner\. On the page corner\./.test(await last()), 'voice after Shift+ArrowLeft: "On the page corner"', await last());
  check((await osc()) > before, 'a chime plays when the corner reaches the page corner');

  // 3. Tab to the next handle: it introduces itself.
  await p.keyboard.press('Tab');
  await p.waitForTimeout(200);
  check(/^Top-right corner\./.test(await last()), 'Tab moves to the top-right handle, which is announced', await last());

  // 4. Edge of the photograph.
  for (let i = 0; i < 6; i++) await p.keyboard.press('Shift+ArrowUp');
  await p.waitForTimeout(200);
  check(/That is the edge of the photograph\./.test(await last()), 'pushing past the edge: "That is the edge of the photograph"', await last());
  await p.getByRole('button', { name: 'Put the corners back' }).click();
  await p.waitForTimeout(200);
  check(/back where the camera found them/.test(await last()), 'Put the corners back: said and done', await last());
  await p.locator('#crop-heading').scrollIntoViewIfNeeded();
  await p.screenshot({ path: '/out/crop-1-opened.png' });

  // 5. Real touch drag (finger) on the bottom-right handle, inward.
  const cdp = await ctx.newCDPSession(p);
  const br = await centre('bottomRight');
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  await touch('touchStart', br.x, br.y);
  for (let k = 1; k <= 10; k++) await touch('touchMove', br.x - 6 * k, br.y - 4 * k);
  await touch('touchEnd');
  await p.waitForTimeout(300);
  const brAfter = await centre('bottomRight');
  await p.screenshot({ path: '/out/crop-2-dragged.png' });
  check(brAfter.x < br.x - 30 && brAfter.y < br.y - 20, 'a finger drag moves the bottom-right handle', `${Math.round(br.x)},${Math.round(br.y)} -> ${Math.round(brAfter.x)},${Math.round(brAfter.y)}`);
  check(/^Bottom-right corner\. Move it right and down to reach the page corner\./.test(await last()), 'voice on release: "Move it right and down to reach the page corner"', await last());

  // 6. Dragging a corner across the page is refused.
  const tl = await centre('topLeft');
  await p.mouse.move(tl.x, tl.y); await p.mouse.down();
  await p.mouse.move(brAfter.x + 40, brAfter.y + 40, { steps: 12 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const tlAfter = await centre('topLeft');
  check(Math.abs(tlAfter.x - tl.x) < (brAfter.x - tl.x) * 0.9, 'the top-left handle never crosses the page', `${Math.round(tl.x)} -> ${Math.round(tlAfter.x)}`);
  check(/^A corner cannot cross another one, so it stopped here\. Top-left corner\./.test(await last()), 'voice on release past the page: "cannot cross another one, so it stopped here"', await last());

  // 7. Use these corners: the page is cut again, smaller.
  await p.getByRole('button', { name: 'Use these corners' }).click();
  await p.waitForFunction(() => /saved with the new corners/.test(window.__said.at(-1) ?? ''), null, { timeout: 10000 }).catch(() => {});
  check(/saved with the new corners/.test(await last()), 'voice: "The page is saved with the new corners"', await last());
  const secondCut = await p.evaluate(() => window.__blobs.at(-1));
  check(secondCut[0] < firstCut[0] && secondCut[1] < firstCut[1], 'the saved page was re-cut from the photograph with the new corners', `${firstCut.join('x')} -> ${secondCut.join('x')}`);
  check(!(await p.locator('button[data-corner]').count()), 'the handles close');
  check(await p.getByRole('button', { name: 'Next page' }).isVisible(), '"Next page" and "Done" are offered again');

  // 8. Done: the re-cut page is what gets read.
  await p.getByRole('button', { name: /^Done/ }).click();
  await p.waitForURL(/\/documents\//, { timeout: 60000 });
  const text = (await p.locator('main').innerText()).replace(/\s+/g, ' ');
  check(/Document text/.test(text), 'Done: the document is created from the adjusted page', text.match(/\d+ pages?, \d+ passages?\./)?.[0]);
} finally {
  await cam.close();
  const c = await mysql.createConnection(process.env.DATABASE_URL); await c.execute('delete from users where email = ?', [EMAIL]); await c.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
