# Accessibility

Spec section 2.5 treats conformance as an acceptance criterion rather than a
polish pass. This is how that is held to.

## The rule that matters most

**Announcements carry state. Speech carries content. Never both.**

A user running NVDA or VoiceOver while Revo speaks would otherwise hear every
paragraph twice, in two voices, fractionally out of step — unusable, and hard to
diagnose from outside because each half works correctly on its own.

- `role="status"` / `role="alert"` say `Playing`, `Paused`, `Passage 4 of 52`,
  `Bookmark added`. See `src/components/a11y/Announcer.tsx`.
- The document's words go to the `SpeechProvider` and nowhere else.
- The current passage is marked with `aria-current` but is **never given focus**.
  Focusing it would make the screen reader read it at the same moment we do.

Polite announcements are queued with a little space between them. Two changes
to a live region a few milliseconds apart are heard as one -- the second
replaces the first before assistive technology reads it -- which is exactly
what happened when "Playing" was followed at once by a warning about a
missing voice. Assertive announcements are failures and interrupt regardless.

A corollary that is easy to get wrong: position is announced when the *user*
navigates, never when playback advances on its own. A live region firing between
every paragraph would talk over the reading voice.

The other silence that matters is the long one. Recognising a scanned document
or fetching a book can take most of a minute; a sighted user watches a disabled
button, a screen reader user hears "this can take a moment" once and then
nothing, and concludes it failed. Every slow form repeats a short "still
working" message politely every twelve seconds until it finishes
(`src/components/a11y/useStillWorking.ts`).

## What is built in

- **Semantic HTML first.** The document renders as real headings and paragraphs,
  so a screen reader user can navigate it with the commands they already know,
  independently of Revo's playback. No canvas, no custom text view.
- **Heading hierarchy.** Page `h1` → section `h2` → the document's own headings
  from `h3` down, so the outline is never broken.
- **Landmarks.** `banner`, `navigation` (named), `main`, plus named regions for
  controls, bookmarks, sections and text.
- **A missing voice is named.** A device with no Korean voice sounds Korean
  out letter by letter. On first play, and when the camera starts, Revo
  checks the installed voices against the languages it is about to speak and
  says once which one is missing and where to add it. Nothing is said when
  the browser lists no voices at all, since then nothing can be concluded.
- **Language marked where it changes.** The interface is Korean or English;
  the documents are mostly English. Every block of document text carries its
  own `lang`, and so do document titles in the library and the reader, part
  titles, and bookmark previews, so a Korean screen reader switches to an
  English voice for an English title rather than sounding it out in Korean.
- **Skip link** first in the tab order.
- **Focus visible** everywhere: a 3px outline with an offset, meeting the 3:1
  non-text contrast requirement on both light and dark grounds.
- **Focus management.** Opening the bookmark form moves focus to its input;
  closing it returns focus to the button that opened it. Deleting a document
  returns focus to `main`. Upload errors take focus.
- **No pointer dependency.** No hover, drag, or position-dependent control. File
  upload is a plain file input, not a drop zone.
- **Type and contrast** sized for residual vision, not only for speech: 18px
  base, high-contrast tokens, and a dark scheme that is defined, not inherited.
- **`prefers-reduced-motion`** honoured; the only scroll is instant on resume.

## Automated checks

```bash
npm run lint        # includes eslint-plugin-jsx-a11y
npm test            # extraction, layout, speech chunking
npm run e2e         # the whole flow by keyboard, every page through axe-core
```

The first two catch missing labels and bad ARIA in the source. The third
(`scripts/e2e-keyboard.mjs`) drives a real browser through the manual script
below with nothing but Tab, Shift+Tab, Enter, Space and the arrow keys: create
an account, fail an upload, add a document, play, skip, change speed, pause,
bookmark, leave, resume, jump to the bookmark, unlock papers with a wrong then
a right password, delete, sign out. At each step it reads what the live regions
said and where focus went, and audits the page against WCAG 2.1 AA, WCAG 2.2 AA
and axe's best-practice rules in both colour schemes. It also checks that no
document text ever reaches a live region, and that a two-column page is read
column by column.

It passes: 90 checks, 0 violations, as of 11 September 2026, both against the
dev server and against the production container.

`npm run e2e:arc` does the same for the teacher survey: submits with required
answers missing and checks that the problems are announced, focused, linked
and marked on the fields; completes it by keyboard; opens the results with a
wrong then a right password; and downloads the CSV. 27 checks, 0 violations.

The keyboard run also adds a Korean document and records what the page asks
the speech synthesiser to say: the English document's first utterance must
be in English and the Korean document's in Korean, each passage marked with
its own language in the page, and the translate control must refuse aloud
when no key is configured.

The keyboard run drives the English interface by its English names, then
switches to Korean and audits the sign-in, sign-up and survey pages again,
checking that the document language, the headings and the form labels change
and that a browser asking for Korean gets it without choosing.

Rendering failures are covered too. If the server cannot build a page, the
error boundaries in `src/app/(revo)/error.tsx`, `src/app/(arc)/error.tsx` and
`src/app/global-error.tsx` render an alert that takes focus and offers a
retry, instead of Next's silent default.

What that does and does not mean. The tab order, the names, the focus moves,
the announcements and the markup are right. Whether the result is *usable* --
whether the announcements arrive at the right moment, whether the reading
voice and the screen reader ever talk over each other, whether the default
bookmark name makes sense when heard -- can only be judged by listening. That
is why the manual pass below is not optional.

## Manual test script

Spec section 8 item 3 requires this on at least two screen readers. **It has not
been run yet.** Run it on NVDA with Firefox, and VoiceOver with Safari.

Do the whole thing without touching the mouse, and with the monitor off or eyes
closed. That last part is the test.

1. **Arrive.** Tab once from the top. Does "Skip to main content" announce, and
   does activating it land you in the main region?
2. **Navigate.** Use the screen reader's heading command (`H` in NVDA,
   `VO-Cmd-H`) to move through the page. Is the outline sensible? Is anything
   announced as a heading that is not one?
3. **Upload.** Reach the file input by Tab alone. Is it announced with its label
   and the hint about accepted formats? Choose a PDF and submit. Are you told
   that processing has started, and told when it finishes?
4. **Failure.** Upload something that is not a document. Is the failure spoken?
   Does focus land on the message? (Silent failure is the worst outcome in this
   product — spec section 2.1.)
5. **Play.** Find and activate Play. Does speech start? Does the button now
   announce as "Pause"?
6. **Talking over each other.** While it plays, listen for the screen reader
   speaking at the same time as the document. It should not happen at all.
7. **Skip.** Move by passage and by section during playback. Are you told where
   you are without losing the reading voice?
8. **Speed.** Change reading speed mid-playback. Is the change announced, and
   audible immediately?
9. **Bookmark.** Add one. Does focus reach the name field, does the default name
   make sense spoken aloud, and does focus return to where it started? Jump to it
   from elsewhere in the document.
10. **Resume.** Leave the document, return to it from the library. Are you where
    you left off, and does the library say so before you open it?
11. **Delete.** Delete a document. Are you asked first, told it happened, and
    left with focus somewhere sensible?

Record what actually happened, including the screen reader and browser versions.
A pass on one and a failure on the other is a real result worth writing down.

## Photographing pages: a separate test, on a real phone

This cannot be judged from a desktop. Do it on a phone, with a real book, with
your eyes closed, and note how long each page takes.

1. Open **Photograph pages** and start the camera. Are you asked whether this is
   one page or a document, and is the question answerable by button as well as
   by voice?
2. Choose a document, then say a number. Then try again choosing to say "done"
   at the end instead. Both routes must work.
3. Hold the phone over a page. Do the instructions arrive in a followable
   rhythm, or do they pile up? Is one instruction given at a time?
4. Does the tone help you home in, or is it a distraction? Turn it off and try
   without it. Which is faster?
5. Does the shutter fire on its own when you hold steady, and do you know it
   happened without looking?
6. Are the directions **correct**? "Move left" that makes the framing worse is
   the single worst failure this feature can have, and it is easy to miss on a
   desktop.
7. With voice commands on, does saying "done" end the session? Does reading the
   page aloud to yourself accidentally end it?

The screen reader is running during all of this. Listen for it talking over the
guidance.

## Not yet verified

Every item above, by ear. Nothing in this file has been confirmed against a
real screen reader — only against the accessibility tree, the keyboard tab
order, and the live regions, exercised by `npm run e2e` in a headless browser.
Treat it as a design intent and a test plan, not as a conformance claim.
