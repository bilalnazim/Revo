# Revo

Upload a document, get navigable spoken text.

Built for blind and visually impaired readers in Korea, reached through welfare
organisations. Accessibility is the product, not a feature of it: if a screen
reader cannot operate it, it is not done.

## Running it

```bash
npm install
docker compose up -d          # MySQL on port 3310
cp .env.example .env.local
npm run db:migrate
npm run dev
```

Then open http://localhost:3000 and create an account.

If you already have a MySQL or MariaDB you would rather use, skip the Docker
step and point `DATABASE_URL` at it; `npm run db:migrate` only creates tables if
they are missing.

To make a test document with the layout that reads worst if reading order is
wrong — two columns, headings, a running head and page numbers:

```bash
node scripts/make-sample-pdf.mjs sample.pdf
```

For a Korean document with a real text layer, two chapters and one English
paragraph, printed through Chromium so the Korean font is embedded properly:

```bash
node scripts/make-sample-korean-pdf.mjs korean.pdf
```

To turn that into what a scanner would produce — skewed, grey, noisy JPEG
pages and an image-only PDF — and to run any file through extraction from the
command line:

```bash
node scripts/make-sample-scan.mjs some-directory        # expects sample.pdf there
node --env-file=.env.local scripts/extract.mjs some-directory/scan-page-1.jpg
```

## Checks

```bash
npm test        # extraction, layout, speech chunking, isolation, throttling
npm run typecheck
npm run lint    # includes eslint-plugin-jsx-a11y
npm run build
npm run e2e     # the whole flow by keyboard alone, every page through axe-core
npm run e2e:arc # the same for the teacher survey
```

The last one needs the dev server running. It creates a throwaway account,
adds a document, plays, skips, bookmarks, leaves, resumes, deletes and signs
out using only Tab, Enter, Space and the arrow keys, checking what the live
regions said and where focus went at each step, and audits every page in both
colour schemes. Point it at a deployment with `BASE_URL=https://...`.

Automated checks cannot tell you whether this is usable. The manual screen reader
pass in [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md) is the real test, and it
has not been run yet.

## How it fits together

```
 file upload ─┐
              ├─ extract ─→ Block[] ─→ translate ─→ store ─→ speak
 photograph ──┘
```

Extraction takes one of three routes — a PDF's own text layer, a scanned PDF
rendered and recognised page by page, or a photograph — and all three end in the
same layout analysis, so reading order behaves identically whichever was used.

`Block[]` is the contract (`src/lib/documents/types.ts`): an ordered list of
passages with a role, a page, and a language. Playback, navigation, bookmarks and
resume all address content by block index.

| Where | What |
| --- | --- |
| `src/lib/extraction/layout.ts` | Reading order. XY-cut column detection, paragraph and line assembly. The most important code here. |
| `src/lib/extraction/blocks.ts` | Headings, running heads, page numbers. |
| `src/lib/extraction/providers/` | PDF text layer; Google Vision OCR. |
| `src/lib/books/` | The catalogue, the Gutenberg parser, and the outline that finds where a book actually begins. |
| `src/lib/capture/` | Photographing pages: detection, spoken framing guidance, the guide tone, and the capture dialogue. |
| `src/lib/translation/` | English ↔ Korean, English ↔ Spanish. |
| `src/lib/tts/` | `SpeechProvider`, and the browser-synthesiser implementation. |
| `src/lib/store/mysql-store.ts` | Every statement scoped by owner. The file to read carefully in review — see below. |
| `src/lib/auth/` | scrypt passwords, database-backed sessions. |
| `src/components/a11y/Announcer.tsx` | Live regions. Read the rule at the top before touching it. |

Providers sit behind thin interfaces so any of them can be swapped without
touching application code. Each declares what it does with a user's document, so
a new provider cannot be added without stating whether content leaves the device.

## State

Working end to end and verified in a browser: accounts and sign-in, PDF upload,
extraction with column-correct reading order, playback with pause and speed,
navigation by passage and section, named bookmarks, and resume — all keyboard
operable, all stored in MySQL and scoped to the signed-in user.

Written and unit tested, but never run against the real thing:

- **Scanned PDFs and photographs.** Rasterisation is verified; the recognition
  call has never been made with a real API key.
- **Translation.** The refusal path is verified end to end; no translation
  request has been made.
- **Photographing pages.** Detection, framing guidance, the guide tone and the
  capture dialogue are all unit tested, and the camera-refused path is verified,
  but no camera has been pointed at a real page.

Not done:

- **Deployment.** Nothing is hosted yet. The container and the single-machine
  stack in [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) are built and verified
  locally; what remains is a host and a domain.
- **Screen reader verification.** Nothing here has been confirmed against NVDA or
  VoiceOver. The keyboard flow and the markup are verified by `npm run e2e`;
  how it sounds is not.

## Two languages

The interface is Korean by default, English on request, and switchable in
every header. The choice lives in a cookie, works before signing in, and sets
the document language, the screen reader's voice, and the language the camera
speaks and listens in. Every user-facing sentence is in
`src/lib/i18n/messages/en.ts` and `ko.ts`, which must match key for key; the
pipeline's own errors and warnings carry keys and are worded at the edge, so
nothing stored in the database is tied to one language.

This is the interface only. A document is read in whatever language each of
its passages is in: a Korean document gets a Korean voice, an English one an
English voice, and a mixed one switches passage by passage. Translation
between English and Korean, and English and Spanish, is offered on upload and
again on every document's page, where it makes a translated copy and keeps
the original. It needs `GOOGLE_TRANSLATE_API_KEY` and has not yet been run
against the real service.

## The library, in three places

Split by purpose, not by how a document arrived:

- **Reading** — books, articles, anything you are working through. Uploaded,
  photographed and catalogue items live together; where each came from is said
  on the item and can be grouped into folders, but it is not a separate list.
  Having to remember which of four places a document went is a real cost when
  navigating by ear.
- **Papers** — the file cabinet. Behind a second sign-in, and the only place
  Revo keeps the file itself. Nothing here is sent for text recognition unless
  the owner asks for it per document: a contract carries names and account
  numbers, and having it read aloud means sending all of that to Google, which
  is a very different act from doing the same to a novel.
- **Explore books** — forty public domain works, each verified to parse into an
  outline a listener can navigate.

Folders are user-named and flat. Nesting was left out deliberately: a tree means
remembering a path rather than a name.

## Finding where a book begins

A Gutenberg text can open with an hour of title page, contents and translator's
preface. On opening, a book says what is in it, how long each part lasts, and
offers one control that skips straight to the work itself. Parts are described
by what they are for -- "written about the book rather than part of it" -- rather
than by publishing jargon, and measured in minutes, because a listener plans in
minutes.

`node scripts/verify-catalogue.mjs` re-checks that every catalogue title still
parses. Two known-unparseable titles are recorded in `src/lib/books/catalogue.ts`
with the reason.

## A note on isolation

MySQL has no row level security, so "documents belong to the uploading user
only" is enforced in `src/lib/store/mysql-store.ts`: the store cannot be built
without a user, and every statement filters on `owner_id`. If you change that
file, `npm test` includes cross-user tests that run against a real database.

## The ARC survey

The second workstream in the build spec: a survey of teachers on classroom AI
use, academic integrity and confidence. It lives at `/arc` in the same app
under its own root layout, so a teacher never sees the reading tool and a
reader never sees the survey.

- **The questions are a draft.** They are in `src/lib/arc/questions.ts` and
  nothing else knows what they say. Edit the wording, add or remove questions,
  keep the shapes. Question ids become CSV column names, so keep those stable
  once responses exist.
- **No accounts, no names, no schools.** There is no question type that could
  hold a name, and a response is stored as its answers and a time, in a table
  that references nothing else in the database.
- **Results and export are behind one shared password**, `ARC_RESULTS_PASSWORD`.
  Unset, the survey still works and the results page says they are off.
- `npm run e2e:arc` completes the survey by keyboard, checks the problem list
  when required answers are missing, opens the results and downloads the CSV.

Decisions, provider choices, and the open questions — including the blocking one
about whether users read English — are in [`docs/DECISIONS.md`](docs/DECISIONS.md).
What each kind of person does with Revo, step by step, with every line they
hear, is in [`docs/WALKTHROUGHS.md`](docs/WALKTHROUGHS.md); it doubles as
the script for the screen reader session. A developer taking this to a live
address starts at [`docs/HANDOFF.md`](docs/HANDOFF.md), which lists every
credential needed and the order to do things in.

## Configuration

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL` | Required. MySQL 8 or MariaDB, e.g. `mysql://revo:revo-dev@127.0.0.1:3310/revo`. |
| `GOOGLE_VISION_API_KEY` | Optional. Reads text from photographs and scanned PDFs. Without it, those fail with a spoken explanation. |
| `GOOGLE_TRANSLATE_API_KEY` | Optional. English ↔ Korean and English ↔ Spanish. Falls back to the Vision key. |
| `ARC_RESULTS_PASSWORD` | Optional. Guards the ARC survey's results page and CSV export. |
