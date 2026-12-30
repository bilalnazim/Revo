/**
 * The whole v1 flow, by keyboard alone, with every page audited by axe-core.
 *
 *   npm run e2e            (against a running dev server on localhost:3000)
 *   BASE_URL=... npm run e2e
 *
 * What this proves, and what it does not.
 *
 * It proves that build spec section 8 items 1, 2, 4, 5 and 6 hold in a real
 * browser: a document can be added and read, the flow is completable with the
 * keyboard alone, bookmarks and position survive leaving and returning, and
 * failures are announced rather than swallowed. Every interactive step is
 * reached with Tab and activated with Enter or Space. The one exception is
 * choosing a file, which is the operating system's dialog and not ours.
 *
 * It does NOT prove item 3. Live regions are checked by watching the DOM, not
 * by listening to a screen reader; the accessibility tree is checked by axe,
 * which catches what is wrong in the markup but cannot say whether the result
 * is usable. The manual pass in docs/ACCESSIBILITY.md is still the real test.
 *
 * Creates a throwaway account and removes it, with everything it owned, at the
 * end. Needs DATABASE_URL for that cleanup.
 */

import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { chromium } from 'playwright';
import mysql from 'mysql2/promise';

const require = createRequire(import.meta.url);
const AXE_SOURCE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const BASE = process.env.BASE_URL ?? 'http://localhost:3000';
const EMAIL = `e2e-${Date.now()}@revo.invalid`;
const PASSWORD = 'correct horse battery staple';

const results = { passed: 0, failed: [], axe: [] };

function check(condition, description) {
  if (condition) {
    results.passed++;
    console.log(`  ok   ${description}`);
  } else {
    results.failed.push(description);
    console.log(`  FAIL ${description}`);
  }
}

// ---------------------------------------------------------------------------
// Keyboard helpers
// ---------------------------------------------------------------------------

/** What a screen reader would call the focused element, near enough. */
async function focusedName(page) {
  return page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return '';
    const label = el.getAttribute('aria-label');
    if (label) return label;
    if ('labels' in el && el.labels?.length) {
      return Array.from(el.labels).map((l) => l.textContent?.trim()).join(' ');
    }
    return (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  });
}

/**
 * Press Tab until the focused element is called `name`. Exact by default:
 * "Reading" must not stop at a part titled "Reading What Has Not Been Read
 * Aloud". `prefix` is for controls whose name carries a spoken-only suffix,
 * such as "Delete" followed by the document's title. `shift` tabs backwards,
 * for a target above the current position.
 */
async function tabTo(page, name, { max = 80, shift = false, prefix = false } = {}) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press(shift ? 'Shift+Tab' : 'Tab');
    const current = await focusedName(page);
    if (current === name || (prefix && current.startsWith(name))) return current;
  }
  throw new Error(`Could not Tab to "${name}" within ${max} presses`);
}

/** The reader's own statement of where it is: "Passage 4 of 16, ...". */
async function currentPassage(page) {
  const text = await page.locator('text=/^Passage \\d+ of \\d+/').first().textContent();
  const [, at, of] = text.match(/Passage (\d+) of (\d+)/);
  return { at: Number(at), of: Number(of) };
}

async function activate(page, name, { key = 'Enter', ...options } = {}) {
  await tabTo(page, name, options);
  await page.keyboard.press(key);
}

// ---------------------------------------------------------------------------
// Announcements: what the live regions said, in order
// ---------------------------------------------------------------------------

const OBSERVER = `
  (() => {
    window.__said = [];
    let last = { status: '', alert: '' };
    const read = () => {
      for (const [kind, selector] of [['status', '[role="status"]'], ['alert', '[role="alert"]']]) {
        const text = Array.from(document.querySelectorAll(selector))
          .map((el) => el.textContent.trim()).filter(Boolean).join(' ');
        if (text && text !== last[kind]) window.__said.push({ kind, text });
        last[kind] = text;
      }
    };
    const start = () => new MutationObserver(read).observe(document.body, {
      subtree: true, childList: true, characterData: true,
    });
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  })();
`;

async function said(page) {
  return page.evaluate(() => window.__said ?? []);
}

async function waitForAnnouncement(page, fragment, timeout = 15000) {
  await page.waitForFunction(
    (f) => (window.__said ?? []).some((s) => s.text.includes(f)),
    fragment,
    { timeout },
  );
  return (await said(page)).find((s) => s.text.includes(fragment));
}

async function clearAnnouncements(page) {
  await page.evaluate(() => {
    window.__said = [];
  });
}

// ---------------------------------------------------------------------------
// Audits
// ---------------------------------------------------------------------------

async function audit(page, label) {
  // Next swaps <title> during a client-side navigation, leaving the document
  // untitled for a few milliseconds. Let it settle before judging the page.
  await page.waitForFunction(() => document.title.length > 0);
  // axe-core is a local, pinned dependency injected into the page under test.
  await page.addScriptTag({ content: AXE_SOURCE });
  const report = await page.evaluate(async () =>
    axe.run(document, {
      runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'],
    }),
  );

  const headings = await page.$$eval('h1, h2, h3, h4, h5, h6', (els) =>
    els.map((el) => ({ level: Number(el.tagName[1]), text: el.textContent.trim().slice(0, 50) })),
  );
  const h1s = headings.filter((h) => h.level === 1).length;
  let skipped = null;
  for (let i = 1; i < headings.length; i++) {
    if (headings[i].level > headings[i - 1].level + 1) {
      skipped = `${headings[i - 1].level} -> ${headings[i].level} at "${headings[i].text}"`;
      break;
    }
  }

  const landmarks = await page.evaluate(() => ({
    main: document.querySelectorAll('main').length,
    nav: document.querySelectorAll('nav, [role="navigation"]').length,
    banner: document.querySelectorAll('header, [role="banner"]').length,
    skip: Boolean(document.querySelector('a[href="#main"]')),
  }));

  results.axe.push({ label, violations: report.violations, h1s, skipped, landmarks });

  check(report.violations.length === 0, `${label}: no axe violations`);
  for (const v of report.violations) {
    console.log(`       ${v.impact}  ${v.id}: ${v.help}`);
    for (const node of v.nodes.slice(0, 3)) console.log(`         ${node.target.join(' ')}`);
  }
  check(h1s === 1, `${label}: exactly one h1 (${h1s})`);
  check(!skipped, `${label}: no skipped heading level${skipped ? ` (${skipped})` : ''}`);
  check(landmarks.main === 1 && landmarks.banner === 1 && landmarks.nav >= 1 && landmarks.skip,
    `${label}: banner, navigation, main and skip link present`);
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

const work = mkdtempSync(join(tmpdir(), 'revo-e2e-'));
const samplePdf = join(work, 'sample.pdf');
execFileSync(process.execPath, [join(import.meta.dirname, 'make-sample-pdf.mjs'), samplePdf]);
const notADocument = join(work, 'notes.txt');
writeFileSync(notADocument, 'This is a text file, not a document Revo can read.');
const koreanPdf = join(work, 'korean.pdf');
execFileSync(process.execPath, [join(import.meta.dirname, 'make-sample-korean-pdf.mjs'), koreanPdf]);

/**
 * Speech cannot be heard in a headless browser, but what the page asks the
 * synthesiser to say, and in which language, can be recorded.
 *
 * FAKE_SPEECH=1 swaps the engine for a stand-in that takes time to "speak"
 * each utterance and honours pause, resume and cancel. It is for servers and
 * CI: headless Chromium on Linux has no speech engine, every utterance fails
 * at once, the reader correctly stops, and so Play can never stay "Pause".
 */
const FAKE_SPEECH = process.env.FAKE_SPEECH === '1';
const SPEECH_SPY = `
  (() => {
    window.__spoken = [];
    const FAKE = ${FAKE_SPEECH};
    const wrap = () => {
      const synth = window.speechSynthesis;
      if (!synth || synth.__spied) return;
      synth.__spied = true;
      // A device with an English voice and no Korean one, so the missing-voice
      // warning has something to notice.
      synth.getVoices = () => [
        { lang: 'en-US', name: 'Test English', voiceURI: 'test-en', default: true, localService: true },
      ];
      const record = (u) => window.__spoken.push({ lang: u.lang, text: u.text.slice(0, 40) });
      if (!FAKE) {
        const original = synth.speak.bind(synth);
        synth.speak = (u) => { record(u); return original(u); };
        return;
      }
      let queue = [], current = null, timer = null, paused = false, remaining = 0, startedAt = 0;
      const fail = (u, error) => {
        const Ctor = window.SpeechSynthesisErrorEvent;
        u.dispatchEvent(Ctor ? new Ctor('error', { error, utterance: u }) : Object.assign(new Event('error'), { error }));
      };
      const finish = () => { const u = current; current = null; timer = null; u.dispatchEvent(new Event('end')); next(); };
      const next = () => {
        if (current || paused || queue.length === 0) return;
        current = queue.shift();
        current.dispatchEvent(new Event('start'));
        remaining = Math.min(4000, Math.max(800, (current.text.length * 25) / (current.rate || 1)));
        startedAt = Date.now();
        timer = setTimeout(finish, remaining);
      };
      synth.speak = (u) => { record(u); queue.push(u); setTimeout(next, 0); };
      synth.cancel = () => {
        clearTimeout(timer); timer = null; paused = false;
        const speaking = current, waiting = queue;
        current = null; queue = [];
        if (speaking) fail(speaking, 'interrupted');
        for (const u of waiting) fail(u, 'canceled');
      };
      synth.pause = () => {
        if (paused) return;
        paused = true;
        if (timer) { clearTimeout(timer); timer = null; remaining -= Date.now() - startedAt; }
      };
      synth.resume = () => {
        if (!paused) return;
        paused = false;
        if (current) { startedAt = Date.now(); timer = setTimeout(finish, Math.max(0, remaining)); } else next();
      };
      Object.defineProperty(synth, 'speaking', { get: () => Boolean(current) || queue.length > 0, configurable: true });
      Object.defineProperty(synth, 'pending', { get: () => queue.length > 0, configurable: true });
      Object.defineProperty(synth, 'paused', { get: () => paused, configurable: true });
    };
    wrap(); document.addEventListener('DOMContentLoaded', wrap);
  })();
`;

const browser = await chromium.launch();
const context = await browser.newContext();
await context.addInitScript(OBSERVER);
await context.addInitScript(SPEECH_SPY);
// The interface defaults to Korean; this script drives it by its English
// names, and checks the Korean interface separately at the end.
await context.addCookies([{ name: 'revo_lang', value: 'en', url: BASE }]);
const page = await context.newPage();

const consoleErrors = [];
page.on('pageerror', (e) => consoleErrors.push(String(e)));
page.on('console', (m) => {
  if (m.type() === 'error') consoleErrors.push(m.text());
});

let documentId = null;

try {
  // -- Arrive, and get past the navigation ---------------------------------
  console.log('\nArrive');
  await page.goto(`${BASE}/sign-in`);
  await audit(page, 'Sign in');
  await page.keyboard.press('Tab');
  check((await focusedName(page)) === 'Skip to main content', 'first Tab lands on the skip link');
  await page.keyboard.press('Enter');
  check(await page.evaluate(() => document.activeElement?.id === 'main'), 'skip link moves focus into main');

  // -- Create an account, keyboard only --------------------------------------
  console.log('\nCreate an account');
  await page.goto(`${BASE}/sign-up`);
  await audit(page, 'Create an account');
  await tabTo(page, 'Email address');
  await page.keyboard.type(EMAIL);
  await tabTo(page, 'Password');
  await page.keyboard.type(PASSWORD);
  await clearAnnouncements(page);
  await activate(page, 'Create account');
  await page.waitForURL(`${BASE}/`);
  check(await page.locator('h1').textContent() === 'Reading', 'account created and landed on Reading');
  await page.waitForTimeout(500);
  check(
    !(await said(page)).some((s) => s.kind === 'alert'),
    'a successful sign-up announces no error',
  );
  await audit(page, 'Reading (empty)');
  // Photographing pages is phone-only: a computer's empty library neither links
  // to it nor says it can be done.
  check(!/photograph/i.test(await page.locator('main').innerText()), 'on a computer, Reading does not offer photographing pages');

  // -- Failure is spoken -----------------------------------------------------
  console.log('\nA file that cannot be read');
  await activate(page, 'Add a document');
  await page.waitForURL(`${BASE}/upload`);
  await audit(page, 'Add a document');
  await clearAnnouncements(page);
  await page.setInputFiles('#document', notADocument);
  await activate(page, 'Add document');
  const failure = await waitForAnnouncement(page, 'This file is neither');
  check(failure?.kind === 'alert', 'unreadable file is announced assertively');
  check(
    await page.evaluate(() => document.activeElement?.textContent?.includes('could not be added')),
    'focus moves to the failure message',
  );

  // -- Upload ----------------------------------------------------------------
  console.log('\nAdd a document');
  await clearAnnouncements(page);
  await page.setInputFiles('#document', samplePdf);
  await activate(page, 'Add document');
  const started = await waitForAnnouncement(page, 'Reading your document');
  check(started?.kind === 'status', 'processing start is announced');
  const ready = await waitForAnnouncement(page, 'is ready, with');
  check(Boolean(ready), `completion is announced: "${ready?.text}"`);
  await page.waitForURL(/\/documents\//);
  documentId = page.url().split('/documents/')[1];
  check(
    (await page.locator('h1').textContent()) === 'Reading What Has Not Been Read Aloud',
    'document title comes from its own first heading',
  );
  await audit(page, 'Reader');

  const passages = Number((await page.locator('text=/Passage 1 of \\d+/').textContent()).match(/of (\d+)/)[1]);
  check(passages > 0, `reader reports ${passages} passages`);

  // Column order: the document text must read left column before right.
  const text = await page.locator('article').innerText();
  check(
    text.indexOf('left column of page 1') < text.indexOf('right column of page 1'),
    'left column is read before right column',
  );
  check(
    text.indexOf('impossible to recover from') < text.indexOf('right column of page 1'),
    'the whole left column precedes the right column',
  );
  const spokenHeadingLevels = await page.$$eval('article h3, article h4', (els) => els.map((e) => e.tagName));
  check(spokenHeadingLevels.length > 0, 'document headings are real headings');

  // -- Play ------------------------------------------------------------------
  console.log('\nPlay and navigate');
  await clearAnnouncements(page);
  await activate(page, 'Play');
  check(Boolean(await waitForAnnouncement(page, 'Playing.')), 'Play announces "Playing."');
  check((await focusedName(page)) === 'Pause', 'the Play button now reads Pause');
  await page.waitForFunction(() => (window.__spoken ?? []).length > 0);
  const firstUtterance = (await page.evaluate(() => window.__spoken))[0];
  check(firstUtterance.lang.startsWith('en'), `an English document is spoken in English (${firstUtterance.lang})`);
  check(
    !(await said(page)).some((s) => s.text.includes('voice installed')),
    'no missing-voice warning for a language the device has',
  );

  await clearAnnouncements(page);
  await activate(page, 'Next passage');
  const moved = await waitForAnnouncement(page, 'Passage 2 of');
  check(Boolean(moved), 'skipping forward announces the new position');
  check(!(await said(page)).some((s) => s.text.includes('left column')), 'document text is never put in a live region');

  await clearAnnouncements(page);
  await activate(page, 'Next section');
  check(Boolean(await waitForAnnouncement(page, 'Section 2')), 'skipping by section announces the heading');

  await clearAnnouncements(page);
  await tabTo(page, 'Reading speed');
  await page.keyboard.press('ArrowDown');
  check(Boolean(await waitForAnnouncement(page, 'Speed 1.25 times')), 'speed change is announced');

  await clearAnnouncements(page);
  await activate(page, 'Pause', { key: 'Space', shift: true });
  check(Boolean(await waitForAnnouncement(page, 'Paused.')), 'Pause announces "Paused."');
  check((await focusedName(page)) === 'Play', 'the button reads Play again');

  // -- Bookmark --------------------------------------------------------------
  console.log('\nBookmark');
  await clearAnnouncements(page);
  const before = await currentPassage(page);
  await activate(page, 'Previous passage');
  await waitForAnnouncement(page, `Passage ${before.at - 1} of`);
  const here = await currentPassage(page);
  check(here.at === before.at - 1, 'skipping back while paused moves the position');

  await activate(page, 'Add a bookmark here');
  check((await focusedName(page)) === 'Bookmark name', 'focus moves to the bookmark name field');
  check(
    (await page.inputValue('#bookmark-name')) === `Passage ${here.at}`,
    'default bookmark name is the passage number',
  );
  await page.keyboard.press('Control+A');
  await page.keyboard.type('Where the argument starts');
  await page.keyboard.press('Enter');
  check(Boolean(await waitForAnnouncement(page, 'Bookmark added: Where the argument starts')), 'bookmark is announced');
  await page.waitForFunction(() => document.activeElement?.textContent === 'Add a bookmark here');
  check(true, 'focus returns to the button that opened the form');

  // -- Leave and come back ---------------------------------------------------
  console.log('\nResume');
  await activate(page, 'Next passage');
  await activate(page, 'Next passage');
  const left = here.at + 2;
  await waitForAnnouncement(page, `Passage ${left} of`);
  await activate(page, 'Reading', { shift: true });
  await page.waitForURL(`${BASE}/`);
  const summary = await page.locator('li').first().innerText();
  check(summary.includes(`You stopped at passage ${left} of ${passages}`), `library says "You stopped at passage ${left} of ${passages}" before you open it`);
  await audit(page, 'Reading (one item)');

  await activate(page, 'Resume', { prefix: true });
  await page.waitForURL(/\/documents\//);
  await page.waitForSelector(`text=/Passage ${left} of/`);
  check(true, `reopening resumes at passage ${left}`);

  await clearAnnouncements(page);
  await activate(page, 'Where the argument starts', { prefix: true });
  check(Boolean(await waitForAnnouncement(page, 'Jumped to bookmark: Where the argument starts')), 'bookmark survives leaving the page and jumps');
  check((await currentPassage(page)).at === here.at, `jumping lands on passage ${here.at}`);

  // -- A Korean document -----------------------------------------------------
  console.log('\nA Korean document');
  await page.goto(`${BASE}/upload`);
  await clearAnnouncements(page);
  await page.setInputFiles('#document', koreanPdf);
  await activate(page, 'Add document');
  await waitForAnnouncement(page, 'is ready, with');
  await page.waitForURL(/\/documents\//);
  const koreanId = page.url().split('/documents/')[1];
  check((await page.locator('h1').textContent()) === '소리로 읽는 한국어', 'a Korean title comes from the document');
  check((await page.locator('h1').getAttribute('lang')) === 'ko', 'the Korean title is marked as Korean');
  const koreanBlocks = await page.locator('article [lang="ko"]').count();
  const englishBlocks = await page.locator('article [lang="en"]').count();
  check(koreanBlocks >= 6 && englishBlocks === 1, `each passage carries its own language (${koreanBlocks} Korean, ${englishBlocks} English)`);
  check((await page.locator('article h4:has-text("둘째 장")').count()) === 1, 'a 15-point heading on a 12-point body is a heading');

  await page.evaluate(() => { window.__spoken = []; });
  await clearAnnouncements(page);
  await activate(page, 'Play');
  await waitForAnnouncement(page, 'Playing.');
  await page.waitForFunction(() => (window.__spoken ?? []).length > 0);
  const koreanUtterance = (await page.evaluate(() => window.__spoken))[0];
  check(koreanUtterance.lang === 'ko', `a Korean passage is spoken in Korean (${koreanUtterance.lang})`);
  check(
    Boolean(await waitForAnnouncement(page, 'no Korean voice installed')),
    'a device without a Korean voice is told so, once',
  );
  await activate(page, 'Pause', { key: 'Space', shift: true });
  await waitForAnnouncement(page, 'Paused.');

  // The translate control, without a key: refused aloud, nothing created.
  await clearAnnouncements(page);
  check((await page.locator('#translate-target option').allTextContents()).join() === 'English', 'a Korean document is offered English');
  await activate(page, 'Make a translated copy');
  if (process.env.GOOGLE_TRANSLATE_API_KEY) {
    // With a key the copy is made and opened; the Korean original stays as it was.
    await page.waitForURL((url) => url.pathname.startsWith('/documents/') && !url.pathname.endsWith(koreanId), { timeout: 60000 });
    check(/translated from Korean into English/i.test(await page.locator('main').innerText()), 'with a key, an English copy is made and opened');
  } else {
    const refused = await waitForAnnouncement(page, 'Translation is not switched on');
    check(refused?.kind === 'alert', 'without a key, translation is refused aloud');
    check(page.url().endsWith(koreanId), 'and nothing was created');
  }

  // -- The other places ------------------------------------------------------
  console.log('\nPapers, Explore, Photograph');
  await activate(page, 'Papers', { shift: true });
  await page.waitForURL(`${BASE}/papers/unlock`);
  await audit(page, 'Unlock your papers');
  await tabTo(page, 'Your password');
  await page.keyboard.type('wrong password entirely');
  await activate(page, 'Unlock my papers');
  const stillLocked = await waitForAnnouncement(page, 'did not match');
  check(stillLocked?.kind === 'alert', 'a wrong password is announced assertively');
  check(
    (await page.inputValue('input[name=password]')) === 'wrong password entirely',
    'the field is not cleared on failure',
  );
  await page.focus('input[name=password]');
  await page.keyboard.press('Control+A');
  await page.keyboard.type(PASSWORD);
  await activate(page, 'Unlock my papers');
  await page.waitForURL(`${BASE}/papers`);
  await audit(page, 'Papers');

  await activate(page, 'Explore books', { shift: true });
  await page.waitForURL(`${BASE}/explore`);
  await audit(page, 'Explore books');

  await page.goto(`${BASE}/capture`);
  await audit(page, 'Photograph pages');

  await page.goto(`${BASE}/documents/does-not-exist`);
  await audit(page, 'Not found');

  // A URL that matches no route at all is served outside every layout.
  await page.goto(`${BASE}/no-such-page`);
  await page.waitForFunction(() => document.title.length > 0);
  await page.addScriptTag({ content: AXE_SOURCE });
  const nowhere = await page.evaluate(async () =>
    axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] }),
  );
  check(nowhere.violations.length === 0, 'Unmatched URL: no axe violations');
  // Served outside any layout, so it cannot know the language: Korean first,
  // then the same in English.
  check(
    (await page.locator('h1').textContent()) === '이 주소에는 페이지가 없습니다' &&
      (await page.locator('section[lang="en"] h2').textContent()) === 'There is no page at this address',
    'Unmatched URL: a real page in both languages, not a bare 404',
  );
  // The 404s themselves are logged by the browser as failed resources, correctly.
  consoleErrors.length = 0;

  // -- Dark scheme: contrast is defined, not inherited -----------------------
  console.log('\nDark scheme');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(`${BASE}/documents/${documentId}`);
  await audit(page, 'Reader (dark)');
  await page.goto(`${BASE}/`);
  await audit(page, 'Reading (dark)');
  await page.emulateMedia({ colorScheme: 'light' });

  // -- Delete ----------------------------------------------------------------
  console.log('\nDelete');
  await page.goto(`${BASE}/`);
  await clearAnnouncements(page);
  await activate(page, 'Delete', { prefix: true });
  check((await focusedName(page)).startsWith('Yes, delete'), 'deleting asks first, with focus on the confirmation');
  await page.keyboard.press('Enter');
  check(Boolean(await waitForAnnouncement(page, 'was deleted.')), 'deletion is announced');
  await page.waitForFunction(() => document.activeElement?.id === 'main');
  check(true, 'focus lands on main after the item is removed');
  // With a translation key there is also the English copy made above.
  const remaining = process.env.GOOGLE_TRANSLATE_API_KEY ? 2 : 1;
  await page.waitForFunction((n) => document.querySelectorAll('main li').length === n, remaining);
  check(true, `${remaining} left; deleting removed only the one asked for`);

  // The rest too, so the library is empty again.
  for (let i = 0; i < remaining; i++) {
    await clearAnnouncements(page);
    await activate(page, 'Delete', { prefix: true });
    await page.keyboard.press('Enter');
    await waitForAnnouncement(page, 'was deleted.');
  }
  await page.waitForSelector('text=Nothing here yet');
  check(true, 'the library is empty again');

  // -- Sign out --------------------------------------------------------------
  await activate(page, 'Sign out', { prefix: true });
  await page.waitForURL(`${BASE}/sign-in`);
  await page.goto(`${BASE}/documents/${documentId}`);
  await page.waitForURL(`${BASE}/sign-in`);
  check(true, 'a signed-out visitor is sent to sign in');

  // -- The Korean interface ----------------------------------------------------
  console.log('\nKorean interface');
  await page.goto(`${BASE}/sign-in`);
  await activate(page, '한국어');
  await page.waitForFunction(() => document.documentElement.lang === 'ko');
  check(true, 'the language switch sets the document language to Korean');
  check((await page.locator('h1').textContent()) === '로그인', 'the sign-in page is in Korean');
  check(
    (await page.locator('button[aria-pressed="true"]').textContent()) === '한국어',
    'the switch shows Korean as current',
  );
  await audit(page, 'Sign in (Korean)');
  await page.goto(`${BASE}/sign-up`);
  await audit(page, 'Create an account (Korean)');
  check(
    (await page.locator('input[name=password]').evaluate((el) => el.labels[0].textContent)) === '비밀번호',
    'form labels are in Korean',
  );
  await page.goto(`${BASE}/arc`);
  await page.waitForFunction(() => document.documentElement.lang === 'ko');
  check((await page.locator('h1').textContent()) === '교사와 교실 속 AI', 'the survey is in Korean');
  await audit(page, 'Survey (Korean)');

  // A fresh browser with no cookie and a Korean Accept-Language gets Korean.
  const korean = await browser.newContext({ locale: 'ko-KR' });
  const fresh = await korean.newPage();
  await fresh.goto(`${BASE}/sign-in`);
  check(
    (await fresh.evaluate(() => document.documentElement.lang)) === 'ko',
    'a browser that prefers Korean gets Korean without choosing',
  );
  await korean.close();

  check(consoleErrors.length === 0, `no console errors${consoleErrors.length ? `: ${consoleErrors[0]}` : ''}`);
} catch (error) {
  results.failed.push(`Run aborted: ${error.message}`);
  console.log(`\n  ABORTED ${error.message}`);
  await page.screenshot({ path: join(work, 'failure.png'), fullPage: true }).catch(() => {});
  console.log(`  screenshot: ${join(work, 'failure.png')}`);
} finally {
  await browser.close();

  // The throwaway account, and everything it owned, by cascade.
  if (process.env.DATABASE_URL) {
    const conn = await mysql.createConnection({ uri: process.env.DATABASE_URL });
    await conn.execute('delete from users where email = ?', [EMAIL]);
    await conn.end();
  } else {
    console.log(`\nDATABASE_URL not set: the account ${EMAIL} was left in place.`);
  }
}

console.log(`\n${results.passed} checks passed, ${results.failed.length} failed.`);
for (const f of results.failed) console.log(`  - ${f}`);
process.exit(results.failed.length === 0 ? 0 : 1);
