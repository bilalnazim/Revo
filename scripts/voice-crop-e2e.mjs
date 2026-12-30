// Crop handles driven ONLY by voice, on the live site. After "Start the camera"
// (browsers require a tap to turn a camera on), every step is a spoken phrase,
// delivered through a stand-in speech recogniser: the phone's speech-to-text
// is replaced by the words a person would say. Everything after that is Revo.
import { createRequire } from 'node:module';
const require = createRequire('/work/package.json');
const { chromium, devices } = require('playwright');
const mysql = require('mysql2/promise');
const BASE = 'https://hai-revo.com', EMAIL = `e2e-vcrop-${Date.now()}@revo.invalid`;
let pass = 0, fail = 0;
const check = (ok, what, detail = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `\n       Revo: "${detail}"` : ''}`); };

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
    window.__said = []; window.__osc = 0; window.__blobs = []; window.__heard = [];
    const speak = speechSynthesis.speak.bind(speechSynthesis);
    speechSynthesis.speak = (u) => { window.__said.push(u.text); try { speak(u); } catch {} };
    const mk = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.__osc++; return mk.call(this); };
    const tb = HTMLCanvasElement.prototype.toBlob;
    HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) { window.__blobs.push([this.width, this.height]); return tb.call(this, cb, ...rest); };
    // Stand-in recogniser: same shape as the browser's, fed by __hear("...").
    class Recogniser {
      constructor() { this.continuous = false; this.interimResults = false; }
      start() { window.__recogniser = this; this.listening = true; }
      stop() { this.listening = false; }
      abort() { this.listening = false; }
    }
    window.SpeechRecognition = Recogniser; window.webkitSpeechRecognition = Recogniser;
    window.__hear = (text) => {
      const r = window.__recogniser;
      if (!r || !r.listening) return false;
      window.__heard.push(text);
      r.onresult?.({ results: [[{ transcript: text }]] });
      r.onend?.();
      return true;
    };
  });
  const last = () => p.evaluate(() => window.__said.at(-1));
  /** Say something to Revo, wait for its answer, return it. */
  const hear = async (text) => {
    const before = await p.evaluate(() => window.__said.length);
    const ok = await p.evaluate((t) => window.__hear(t), text);
    if (!ok) return '(microphone was not listening)';
    await p.waitForFunction((n) => window.__said.length > n, before, { timeout: 5000 }).catch(() => {});
    await p.waitForTimeout(250);
    return last();
  };
  const at = (c) => p.locator(`button[data-corner="${c}"]`).evaluate((e) => [Math.round(e.offsetLeft), Math.round(e.offsetTop)]);

  await p.goto(`${BASE}/capture`);
  await p.getByRole('button', { name: 'Start the camera' }).click();   // the one tap
  await p.waitForFunction(() => window.__said.length > 0, null, { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(500);
  console.log('USER TAPS "Start the camera"; from here on, only speech.\n');
  check(/Voice commands are on/i.test(await p.evaluate(() => window.__said.join(' '))), 'voice commands come on with the camera', await p.evaluate(() => window.__said.at(-1)));

  const say = async (text) => { const answer = await hear(text); console.log(`  USER SAYS: "${text}"`); return answer; };

  let a = await say('document');
  check(/how many pages|say done/i.test(a), '"document" -> asks how many pages', a);
  a = await say("I'll say when I'm done");
  check(/until you say done|four corners/i.test(a), '"I\'ll say when I\'m done" -> framing starts', a);
  await p.waitForFunction(() => window.__said.some((t) => /page 1 is saved/i.test(t)), null, { timeout: 30000 });
  const firstCut = await p.evaluate(() => window.__blobs.at(-1));
  check(true, 'page 1 photographed hands-free', await last());

  a = await say('adjust the corners');
  check((await p.locator('button[data-corner]').count()) === 4 && /You can say a corner and a direction/.test(a), '"adjust the corners" -> handles open and Revo explains the voice commands', a);

  let br0 = await at('bottomRight');
  a = await say('bottom right');
  check(/^Bottom-right corner chosen\. Bottom-right corner\. On the page corner\./.test(a), '"bottom right" -> that corner is chosen and described', a);

  a = await say('up a lot');
  let br1 = await at('bottomRight');
  check(br1[1] < br0[1] && br1[0] === br0[0] && /^Bottom-right corner\. Move it down to reach the page corner\./.test(a), '"up a lot" -> the corner moves up, Revo says to go back down', a);

  a = await say('left a little');
  let br2 = await at('bottomRight');
  check(br2[0] < br1[0] && /69% from the left/.test(a), '"left a little" -> a 1% nudge left (too small to change the advice)', a);

  a = await say('left');
  br2 = await at('bottomRight');
  check(/Move it right and down/.test(a), '"left" -> a normal step; Revo now says right and down', a);

  a = await say('where is it');
  check(/^Bottom-right corner\. Move it right and down/.test(a), '"where is it" -> position repeated', a);

  const chimes = await p.evaluate(() => window.__osc);
  a = await say('snap it to the corner');
  check(/^Bottom-right corner\. On the page corner\./.test(a) && (await p.evaluate(() => window.__osc)) > chimes, '"snap it to the corner" -> back on the page corner, with the chime', a);

  a = await say('banana');
  check(/^Sorry, I did not catch that\. Say a corner/.test(a), 'nonsense -> Revo says what it can understand', a);

  const tl0 = await at('topLeft');
  a = await say('top left, right a lot');
  const tl1 = await at('topLeft');
  check(tl1[0] > tl0[0] && /^Top-left corner\. Move it left/.test(a), '"top left, right a lot" -> picks and moves in one breath', a);

  a = await say('down a lot');
  check(/^Top-left corner\. Move it left and up/.test(a), '"down a lot" -> keeps moving the chosen corner', a);

  a = await say('put them back');
  check(/back where the camera found them/.test(a) && (await at('topLeft'))[0] === tl0[0], '"put them back" -> all corners reset', a);

  // A modest trim, inside the page margin, so the page still has its text.
  await say('top left'); await say('right'); await say('down');
  await say('bottom right'); await say('up'); await say('left');
  a = await say('use these corners');
  const secondCut = await p.evaluate(() => window.__blobs.at(-1));
  check(/saved with the new corners/.test(a) && secondCut[0] < firstCut[0] && secondCut[1] < firstCut[1], '"use these corners" -> page re-cut and saved', `${a}  [${firstCut.join('x')} -> ${secondCut.join('x')}]`);
  check(!(await p.locator('button[data-corner]').count()), 'the handles close');

  a = await say('adjust');
  check((await p.locator('button[data-corner]').count()) === 4, '"adjust" -> handles open again', a);
  a = await say('keep the photograph');
  check(/unchanged/.test(a) && !(await p.locator('button[data-corner]').count()), '"keep the photograph" -> closes, photograph untouched, capture NOT cancelled', a);

  a = await say('done');
  await p.waitForURL(/\/documents\//, { timeout: 60000 }).catch(() => {});
  const outcome = /\/documents\//.test(p.url()) ? 'opened ' + p.url() : (await p.locator('[role=alert]').allInnerTexts()).join(' | ') || (await p.locator('main').innerText()).slice(0, 300);
  check(/\/documents\//.test(p.url()), '"done" -> the document is saved and opened', `${a}  [${outcome}]`);
  console.log(`\n  Everything the user said: ${JSON.stringify(await p.evaluate(() => window.__heard)).slice(0, 0)}`);
} finally {
  await cam.close();
  const c = await mysql.createConnection(process.env.DATABASE_URL); await c.execute('delete from users where email = ?', [EMAIL]); await c.end();
}
console.log(`${pass} passed, ${fail} failed`);
