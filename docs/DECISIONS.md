# Decisions and open questions

Recorded against the build spec, so the reasoning survives the people who were
in the room.

## Why this is a fresh build

The directory this project started from held a commercial Flutter ebook-store
template (`ebook_app`, package `com.example.ebookproject`, Firebase project
`ebook-project-f7fc3`). It met none of the seven acceptance criteria in spec
section 8, and contradicted the spec on most axes: it was a mobile app (deferred
in section 3), served ads from the reading screen, shipped an admin panel inside
the user app, and contained zero `Semantics` annotations across 91 Dart files.
Its text-to-speech read only text the user had dragged to select in a PDF
viewer — a sighted-reader workflow.

Flutter Web was rejected as a route to spec section 8 item 7 (a stable URL):
it renders text to canvas and exposes a synthesised parallel accessibility tree,
which is precisely what spec section 5 rules out.

The Flutter code is kept, untouched, one directory up as a record of what the
earlier prototype attempted.

## Extraction

**PDF text layer first, always.** Tried before OCR for every PDF. A born-digital
PDF already holds exact characters; OCR would replace certainty with a guess. It
is also faster, free, and keeps the document on our own server rather than
sending it to a third party (spec section 6).

**Reading order is our own, not a provider's.** Recursive XY-cut over positioned
text (`src/lib/extraction/layout.ts`), then paragraph and heading detection
(`blocks.ts`). This is the highest-value code in the product: a two-column paper
read straight across still sounds like language, so a listener cannot recognise
the error by ear or recover from it. It is covered by unit tests and by an
integration test against a generated two-column PDF.

**OCR: Google Cloud Vision** (`DOCUMENT_TEXT_DETECTION`), against the criteria in
spec section 5, in their stated order:

| Criterion | Why Vision |
| --- | --- |
| Korean and English quality | Strong in both. Decisively, it returns a bounding box per word, so OCR output flows through the *same* layout analysis as a native PDF. One reading-order implementation, one set of tests, identical column behaviour either way. |
| Cost at low volume | First 1,000 pages per month free, then about $1.50 per 1,000. Negligible at pilot scale. |
| Latency | Synchronous, a second or two per page. |

Providers that return pre-assembled paragraphs (Azure Document Intelligence,
Mistral OCR) were rejected for one reason: adopting one would mean a second
reading-order path to keep correct, and the two would drift.

Set `GOOGLE_VISION_API_KEY` to enable it. Without the key, image upload fails
with a spoken explanation rather than silently.

## Speech

**The browser's own synthesiser** (`src/lib/tts/web-speech.ts`), as the v1
default and not as a placeholder. Against the same criteria:

- **Quality** — it is the voice the user already has configured, at the pace they
  already read at. Practised screen reader users listen far faster than a neural
  voice's natural pace and value predictability over warmth.
- **Cost** — nothing, at any volume.
- **Latency** — speech starts immediately, no network round trip.
- **Privacy** — document text never leaves the device, which no cloud voice can
  match.

The tradeoff, stated plainly: voice quality and Korean voice availability depend
on the user's operating system, and a partner organisation may prefer a
consistent neural voice across users. That is a provider swap behind
`SpeechProvider`, not a rewrite.

## Storage

**MySQL, with the backend inside Next.js.** Supabase was ruled out in favour of
a self-hosted database. Keeping the API in Next.js route handlers and server
actions rather than behind a separate Laravel service means one runtime, one
deploy, and no cross-service authentication to build and secure — which matters
against a 30 September deadline. `DocumentStore` remains the seam, so moving the
data layer behind a Laravel API later would not touch a single page or component.

**Ownership is enforced in the store, not the database.** This is the one place
where MySQL costs us something real: it has no row level security, so the
guarantee in spec section 6 cannot live in the schema the way it would in
Postgres. It lives in `src/lib/store/mysql-store.ts` instead, under two rules —
the store cannot be constructed without a user id, and every statement filters on
`owner_id`, including updates and deletes where a missing filter fails silently.
`mysql-store.test.ts` exercises cross-user access against a real database for
exactly this reason.

**Passwords use scrypt from Node's standard library.** No native module to build
or keep patched. Cost parameters are stored with each hash so they can be raised
later without invalidating existing passwords.

**Sessions are opaque database rows, not signed tokens**, so signing out actually
revokes access. Only a SHA-256 of the cookie value is stored, so a leaked backup
contains no usable sessions.

The uploaded file itself is never retained — only extracted text. Spec section 6
asks for the minimum necessary, and the minimum here is small.

## Failure that cannot be silent

Every server action returns its failures as a spoken message. The gap was
actions that *throw* -- a dropped connection, a restarting server, or a
request the framework rejects before the action runs. Next caps server action
bodies at 1 MB by default, so a 1.2 MB PDF produced a 500, an unhandled
rejection in the console, and a page that said nothing at all: the exact
failure spec section 2.1 names as the worst outcome, on a file well inside the
limit the form promised.

Two changes. The body limit is raised to 26 MB in `next.config.ts` (25 MB plus
multipart overhead), and every call into a server action from the browser goes
through `attempt()` in `src/lib/client/attempt.ts`, which turns a thrown error
into the same shape as a returned failure, with a message saying what to do.
Files over the limit are refused on the client before anything is sent, since
the framework's own refusal carries no message a user would hear.

## Deployment (spec section 8, item 7)

**A container, on a machine, behind Caddy.** The host is not chosen; the
shape is. `Dockerfile` builds the standalone Next output into one image that
needs only `DATABASE_URL`; `deploy/compose.yml` runs it with MySQL and Caddy,
which obtains the certificate for `DOMAIN` itself. Details and what to back up
are in `DEPLOYMENT.md`.

Why not Vercel, which the spec suggested: the database would still need a
home, and the image and PDF work runs on the server, so function limits on
request size and duration would have to be checked against 25 MB uploads and
twenty-page recognition runs. A plain machine has neither question, and the
whole product is one process and one database.

HTTPS is treated as a requirement rather than a nicety because three things
fail on plain HTTP without saying why: the camera, the speech synthesiser, and
the secure session cookie.

## Rendering failures are heard

Forms catch their own failures. A page that fails while the server builds it
-- the database unreachable, say -- used to fall through to Next's default
error screen, which has no live region and focuses nothing. `error.tsx` in
each root layout, and `global-error.tsx` above them, now render an alert that
takes focus, says nothing was lost, and offers a retry. Likewise a URL that
matches nothing gets a real page (`global-not-found.tsx`) rather than a bare
"404" heading.

## The ARC survey (spec section 7)

**Same app, own root layout, own table.** Built after Revo v1 was working
end to end, as the spec orders it. It runs in the same container because a
second deployment for a form, a table and a CSV is more to keep alive than
the survey is worth; it has its own root layout so neither audience sees the
other's interface; and its one table references nothing in Revo's, which is
how spec section 6's "separate at the database level" is honoured.

**The questions are a draft and the code does not know them.** The spec names
three topics and no instrument. Rather than wait, the engine was built over a
question file with four shapes -- one choice, several choices, a five-point
scale, free text -- and a draft set written from those topics, clearly marked.
Replacing the wording is a data change. There is deliberately no shape that
could hold a name or a school.

**Results behind one shared password, not accounts.** The spec asks for no
account system, but free-text answers cannot be public. One password in the
environment, a signed cookie for a working day, and the same guess throttle as
sign-in. Changing the password is changing the environment.

**No CAPTCHA; a cap per address instead.** A CAPTCHA is its own accessibility
failure. Ten complete responses an hour from one address lets a staff room on
one connection all answer and stops a script filling the table. Incomplete
submissions are not counted, so fixing missed questions is free.

**Validation is server-side and complete.** A response is stored only when
every answer is one the question offers; a refused submission comes back with
one problem per question, linked and focused, and keeps everything typed. The
browser's own validation bubbles are switched off because they are not
reliably announced.

## Korean documents

**Each passage is spoken in its own language.** Language is detected per
block -- Hangul settles Korean by script -- and the speech synthesiser is
asked for that language passage by passage, so a Korean document is read in
a Korean voice and an English paragraph inside it in an English one. This was
built early but first proved on 11 September 2026 against a Korean PDF with a
real text layer (`scripts/make-sample-korean-pdf.mjs`, which prints HTML
through Chromium, since hand-embedding a CJK font in a PDF is a project in
itself). That proof found two extraction bugs, both fixed and both now in the
keyboard run: a 15 point heading on a 12 point body sat exactly on the
size-break threshold and merged into its paragraph, and Korean words split
into separate items on one line were joined without their space.

**Line breaks inside Korean paragraphs are joined without a space.** Korean
is set with breaks allowed between any two syllables, so a line end falls
inside a word as often as between words, and the PDF cannot say which. Either
choice is wrong about half the time. A missing space between words is
something every Korean speech engine handles daily, because everyday Korean
writing omits them; a false space inside a word splits it in the listener's
ear. So the lesser harm is chosen. Korean recognised from a photograph does
not have this problem: OCR returns words with their own spacing.

**Translation makes a copy.** The upload form's "read it to me in" option
translates on the way in and discards the original, which is right for a
reader who never wanted the English. The reader page now also offers to make
a translated copy of any document, keeping the original with its bookmarks
and position, because machine translation sometimes reads oddly and the way
back to the source wording should be one link, not a re-upload. Both routes
use the same `translateDocument` step and the same key; neither has yet been
run against the real service.

## The translation seam (spec section 4)

Unresolved by design, and the pipeline does not depend on the answer. Translation
is a `Block[] -> Block[]` transform preserving `index` and replacing
`text`/`lang`, inserted where `extractDocument` returns. Nothing downstream —
playback, navigation, bookmarks, resume — distinguishes translated blocks from
original ones. The English path is built and working.

## The library

**Three places, split by purpose.** Reading, Papers, Explore. The alternative
considered was splitting by origin -- scanned documents, uploaded documents,
books -- and it was rejected because "my scanned documents" and "my documents"
describe how a thing arrived rather than what it is. A reader would have to
remember which of two lists a document went into, which costs more when you
cannot glance at both.

**Papers keeps the file; Reading never does.** A locker that discards what you
put in it is not a locker. The file is a blob on its own row rather than a path
on a disk, so deleting the document deletes the file in the same statement --
no orphaned bytes in a bucket nobody remembers to clear (spec section 6).

**Papers are not recognised by default.** This is the one place the privacy
question changes shape. Reading material is a novel; a paper is a contract with
a name and an account number on it, and having it read aloud means sending all
of that to Google. So recognition is opt-in per document, the reason is stated
on the form rather than buried, and a paper filed without it never leaves the
server.

**The lock is a second sign-in, held on the session for fifteen minutes.** On the
session rather than the account, so it does not follow the user to another
device or survive signing out. Encryption at rest with a separate passphrase was
considered and rejected for v1: it is stronger, but losing the passphrase would
mean losing the documents permanently, which is a hard thing to explain and a
worse failure for this audience than the risk it removes.

**A fetched book is re-parsed when the parser changes, and only then.** The
text is downloaded once and its blocks kept; `PARSER_VERSION` in
`gutenberg.ts` is stored beside them, and a mismatch on next open fetches and
parses again. Because the blocks are shared and their indices are what
positions and bookmarks point at, that is the one moment a reader's place in
a book can shift by a paragraph or two -- so the version is bumped for real
fixes, not cosmetic ones.

**Catalogue books are shared, one copy.** War and Peace is three megabytes; a
copy per reader is a great deal of storage for no benefit. Position and
bookmarks stay on the reader's own row, where section 6 requires them. A
catalogue book carries nothing personal, so sharing its text reveals nothing
about anyone.

## Open questions

**Blocking, from spec section 4: do users read English comfortably?** Still the
question that decides what this product is. Being asked of partner organisations.

**The interface is in Korean.** Decided on 11 September 2026, separately from
the reading-path question above: whatever language a document is read in, a
Korean reader meeting English buttons is stopped at the door. Korean is the
default when nothing says otherwise; a browser that asks for English gets
English; and a switch in every header sets a cookie that wins over both. The
document language and the speech synthesiser follow it, so a Korean interface
is announced in a Korean voice and the camera gives directions in Korean --
and listens for "끝" as well as "done".

Every sentence a user can see or hear lives in `src/lib/i18n/messages/`, one
file per language with an identical shape the type checker enforces. Errors
and warnings from the pipeline carry a language-independent key and are put
into words only at the edge, so a warning stored in the database is spoken in
whichever language the reader has today. The Korean was written by the
developer and needs a native reader before a partner sees it.

**What should skipping do while paused?** Today, moving passage while paused
moves the position and announces it, but does not speak. Continuing playback
would match how audiobook and DAISY players behave — you hear where you land.
Predictability was chosen for now; this is a good question for the first user
session rather than something to settle by argument.

**Keyboard shortcuts were deliberately not added.** Single-key shortcuts are
intercepted by NVDA and JAWS in browse mode, so they would work for sighted
keyboard users and silently fail for the actual audience. Every control is a real
button, reachable by Tab. If shortcuts are wanted later they need a modifier and
testing against each screen reader.

## Known gaps

- **No camera has been pointed at a real page.** The framing logic, detection,
  tone and dialogue are all unit tested, and the failure path when the camera
  cannot be opened is verified, but the live loop has never run against a real
  camera. Everything about how it *feels* is therefore unproven.
- **Neither Google API has been called.** Recognition and translation are
  written and typed against their documented responses, and every failure path
  returns a spoken message, but no request has been made with a real key.
  `scripts/make-sample-scan.mjs` produces skewed, noisy, compressed page
  images and an image-only PDF from the two-column sample, and
  `scripts/extract.mjs` runs any file through the pipeline and prints the
  result, so the first real call is one command once a key exists.
- **Not deployed anywhere.** The container builds, migrates its database on
  start, and passes the full keyboard flow (`npm run e2e` against it), but
  only on this machine against the local MySQL. Spec section 8 item 7 needs a
  host chosen and a domain pointed at it; `DEPLOYMENT.md` is the whole of
  what happens after that.
- **Guess throttling is in memory.** Ten failed sign-ins per account, or fifty
  per address, in fifteen minutes, then a spoken wait. It resets when the
  process restarts and is not shared between processes, which is fine for one
  container and would need a table for more.
- **The survey questions are a draft.** `src/lib/arc/questions.ts` was written
  from the three topics the spec names, not from an instrument. The engine
  around it is real and tested; the wording is a placeholder until the
  research team supplies theirs. Ids become CSV columns, so settle them before
  collecting real responses.
- **No screen reader has been run against this yet.** See `ACCESSIBILITY.md`.
