// For each page position, start a phone capture with that camera feed and record what Revo says.
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
const require = createRequire('/work/package.json');
const { chromium, devices } = require('playwright');
const mysql = require('mysql2/promise');
const BASE = 'https://hai-revo.com', EMAIL = `e2e-voice-${Date.now()}@revo.invalid`;
const SCENES = [
  { name: 'page well placed',            args: [640, 360, 470, 600, 0],   expect: /all four corners are in view\. hold still/i, captures: true },
  { name: 'page off to the right',       args: [840, 360, 700, 440, 0],   expect: /move the phone right/i },
  { name: 'page off to the left',        args: [440, 360, 700, 440, 0],   expect: /move the phone left/i },
  { name: 'page high in the view',       args: [640, 262, 700, 440, 0],   expect: /move the phone up/i },
  { name: 'page low in the view',        args: [640, 458, 700, 440, 0],   expect: /move the phone down/i },
  { name: 'page a bit far',              args: [640, 360, 500, 330, 0],   expect: /a little closer/i },
  { name: 'page very far',               args: [640, 360, 330, 210, 0],   expect: /much closer/i },
  { name: 'corners cut off by the edge', args: [1140, 360, 470, 600, 0],  expect: /I can see 2 of the four corners/i },
  { name: 'page fills the whole view',   args: [640, 360, 1500, 900, 0],  expect: /back a little|further back|fills the (whole )?view/i },
  { name: 'page turned at an angle',     args: [640, 360, 640, 460, 14],  expect: /turn/i },
];
const browser0 = await chromium.launch();
const ctx0 = await browser0.newContext(); await ctx0.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
const p0 = await ctx0.newPage();
await p0.goto(`${BASE}/sign-up`); await p0.getByLabel('Email address').fill(EMAIL);
await p0.getByLabel('Password', { exact: true }).fill('correct horse battery staple');
await p0.getByRole('button', { name: 'Create account' }).click(); await p0.waitForURL(`${BASE}/`);
const state = await ctx0.storageState(); await browser0.close();
let pass = 0, fail = 0;
try {
  for (const scene of SCENES) {
    execFileSync(process.execPath, ['/e2e/make-scene-y4m.mjs', '/tmp/scene.y4m', ...scene.args.map(String)]);
    const b = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=/tmp/scene.y4m'] });
    try {
      const ctx = await b.newContext({ ...devices['iPhone 13'], storageState: state, permissions: ['camera', 'microphone'] });
      const p = await ctx.newPage();
      await p.addInitScript(() => { window.__said = []; const sp = speechSynthesis.speak.bind(speechSynthesis);
        speechSynthesis.speak = (u) => { window.__said.push(u.text); try { sp(u); } catch {} };
        const mk = AudioContext.prototype.createOscillator; AudioContext.prototype.createOscillator = function () { window.__osc = (window.__osc || 0) + 1; return mk.call(this); }; });
      await p.goto(`${BASE}/capture`);
      await p.getByRole('button', { name: 'Start the camera' }).click();
      await p.getByRole('button', { name: /one page/i }).click();
      await p.waitForTimeout(7000);
      const r = await p.evaluate(() => ({ said: window.__said, osc: window.__osc || 0, shown: document.querySelector('p.text-xl')?.textContent, url: location.pathname, body: document.body.innerText }));
      const guidance = r.said.filter((t) => !/^One page|^Voice commands|^How much/i.test(t));
      const ok = guidance.some((t) => scene.expect.test(t)) && (!scene.captures || /Good\.|photographed/i.test(r.said.join(' ') + r.body) || r.url.startsWith('/documents/'));
      const wrongCapture = !scene.captures && (r.said.some((t) => /saved|photographed/i.test(t)) || r.url.startsWith('/documents/'));
      if (ok && !wrongCapture) pass++; else fail++;
      console.log(`${ok && !wrongCapture ? 'ok  ' : 'FAIL'} ${scene.name.padEnd(28)} beeps:${r.osc > 0 ? 'yes' : 'no '} said: ${JSON.stringify([...new Set(guidance)].slice(0, 3))}${wrongCapture ? '  <-- photographed when it should not' : ''}`);
    } finally { await b.close(); }
  }
} finally {
  const c = await mysql.createConnection(process.env.DATABASE_URL); await c.execute('delete from users where email = ?', [EMAIL]); await c.end();
}
console.log(`\n${pass} passed, ${fail} failed`);
