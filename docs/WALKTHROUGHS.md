# Walkthroughs

What each kind of person does with Revo, step by step, and what they hear
while doing it. Every quoted line is the product's own wording, taken from
`src/lib/i18n/messages/ko.ts` and `en.ts`, so this document is also a script
for the manual screen reader pass in [ACCESSIBILITY.md](ACCESSIBILITY.md).

Two voices run through every walkthrough, and telling them apart is the
product's most important rule:

- **The announcement** is Revo talking to the screen reader: state, never
  content. "재생합니다." "책갈피를 추가했습니다." These come through the live
  region and are read in the screen reader's voice.
- **The reading voice** is the document itself, produced by the device's own
  speech synthesiser in the passage's language. The screen reader never
  reads the document while Revo does; that would be every paragraph twice.

How far each walkthrough has been verified:

| Mark | Meaning |
| --- | --- |
| verified | Exercised by `npm run e2e` or `npm run e2e:arc` in a real browser, by keyboard alone, with every page audited by axe-core. |
| built, not yet run for real | Written and unit tested; the live service or device it needs has not been used yet. |
| needs a listener | Only a person with a screen reader can judge it. |

---

## 1. A reader's first day

**Who:** A blind adult in Korea, using NVDA with Chrome on a Windows laptop.
Reads Korean; reads some English. Has a PDF a friend sent.
**Goal:** Hear the PDF, stop halfway, come back tomorrow to the same place.
**Status:** verified, except the sound of it, which needs a listener.

1. **Arrives at the address.** The interface is in Korean because the browser
   is. Pressing Tab once: *"본문으로 건너뛰기, 링크"* -- the skip link, first in
   the tab order. Enter lands in the main region. The page title is
   *"로그인 — Revo"*.

2. **Creates an account.** The Create account link (*"계정 만들기"*). Two
   fields: *"이메일 주소"* and *"비밀번호"*, with the hint *"10자 이상. 기억하기
   쉬운 짧은 문구가 좋습니다."* A button *"비밀번호 보기"* turns the password
   into readable text and puts focus back in the field, so the screen reader
   reads it back -- the only way to find a typo you cannot see. A mistake is
   announced assertively and takes focus: *"계정이 만들어지지 않았습니다. 이
   이메일 주소로 만든 계정이 이미 있습니다. 로그인해 주세요."* The password is
   never cleared on failure.

3. **Lands on Reading.** Heading level 1, *"읽기"*. Then, on this laptop:
   *"아직 아무것도 없습니다. 책을 둘러보거나 문서를 추가할 수 있습니다."* Two
   links follow: *"책 둘러보기"*, *"문서 추가"*. Photographing pages is a phone
   feature (walkthrough 3), so a computer is neither offered it nor told about
   it. On a phone the sentence is *"아직 아무것도 없습니다. 책을 둘러보거나,
   문서를 추가하거나, 페이지를 촬영할 수 있습니다."* and a third link,
   *"페이지 촬영"*, follows.

4. **Adds the PDF.** *"문서 파일"* is a plain file input, announced with its
   hint: *"PDF 또는 페이지 사진. 스캔한 PDF도 읽을 수 있습니다. 최대
   25메가바이트."* A select, *"읽어 줄 언어"*, is left on *"쓰인 언어
   그대로"*. The button *"문서 추가"*. Then, in order:
   - announced at once: *"문서를 읽고 있습니다. 잠시 걸릴 수 있습니다."*
   - every twelve seconds while it works: *"아직 문서를 읽고 있습니다."*
   - on completion: *"소리로 읽는 한국어 준비가 끝났습니다. 문단 9개입니다.
     지금 엽니다."* -- the title is the document's own first heading.

5. **Meets the document.** Heading level 1 is the title, marked with the
   document's language so it is read in the right voice. Below it: *"1페이지,
   문단 9개."* The controls, each a real button: *"재생"*, *"이전 문단"*,
   *"다음 문단"*, *"이전 부분"*, *"다음 부분"*, and *"읽기 속도"*, a select from
   0.75배 to 3배. Then *"9개 문단 중 1번째, 1페이지."* -- the position, visible
   and available on demand but not a live region, because it changes every
   few seconds during playback and would talk over the reading. Once a
   heading has been reached it names the part too, as in *"9개 문단 중
   3번째, 1페이지, "첫째 장" 부분."*; the first passage comes before any
   heading, so it names none.

6. **Presses Play.** Announcement: *"재생합니다."* The button now reads
   *"일시정지"*. The reading voice starts on the first passage, in Korean. If
   this laptop has no Korean voice installed, one more announcement follows,
   once: *"이 기기에는 한국어 음성이 설치되어 있지 않아 한국어 문단이 이상하게
   읽힐 수 있습니다. 시스템 음성 설정에서 한국어 음성을 추가하면 해결됩니다."*
   The English paragraph in the middle of the document is read by an English
   voice, then Korean resumes.

7. **Skips.** *"다음 문단"* during playback: *"9개 문단 중 4번째."* and the
   reading continues from there without a gap. *"다음 부분"*: the heading is
   spoken, *"둘째 장."*, and reading resumes at it. Changing the speed:
   *"속도 1.25배."*, audible immediately because the current passage restarts.

8. **Marks the place.** *"여기에 책갈피 추가"*. Focus moves to a field named
   *"책갈피 이름"* already holding *"4번째 문단"*; the reader types over it,
   presses Enter. *"책갈피를 추가했습니다: 논의가 시작되는 곳."* Focus returns
   to the button that opened the form. The bookmark is a button whose spoken
   name includes the first words of the passage: *"논의가 시작되는 곳. 시작
   부분: 세 번째 문단은 둘째 장에…"*.

9. **Pauses and leaves.** *"일시정지"* -- *"일시정지했습니다."* Then the
   *"읽기"* link in the header. Nothing else needs doing; the position was
   saved as it moved.

10. **Comes back tomorrow.** The library lists the document: *"소리로 읽는
    한국어. 9개 문단. 9개 문단 중 6번째에서 멈췄습니다."* The link reads
    *"이어서 읽기, 소리로 읽는 한국어"*. Opening it: *"9개 문단 중 6번째…"*, and
    the page is scrolled to that passage, instantly, not animated. The
    bookmark from yesterday is still there.

11. **Deletes it, later.** *"삭제, 소리로 읽는 한국어"*. Focus moves to *"예,
    삭제합니다. 소리로 읽는 한국어을(를) 완전히 삭제합니다. 되돌릴 수 없습니다."*
    Enter. *"소리로 읽는 한국어이(가) 삭제되었습니다."* Focus lands on the
    main region, since the button it was on no longer exists.

**Needs a listener:** whether the reading voice and NVDA ever overlap
(they must not), whether *"4번째 문단"* is a good default bookmark name when
heard, and whether skipping while paused should also start reading.

---

## 2. A whole book

**Who:** The same reader, a week later.
**Goal:** Listen to *Pride and Prejudice* without an hour of front matter.
**Status:** verified against the live Project Gutenberg source.

1. *"책 둘러보기"*. Heading: *"책 둘러보기"*, then *"저작권이 만료되어 자유롭게
   읽을 수 있는 작품 40편입니다…"*. Each book is a level-3 heading (marked
   English, so the title is pronounced in English) with a one-line note in
   Korean: *"가장 널리 읽히는 영국 풍속 소설."*

2. The button *"내 읽기 목록에 추가: Jane Austen의 Pride and Prejudice…"*.
   Announced: *"Pride and Prejudice을(를) 가져오고 있습니다. 처음에는 잠시
   걸릴 수 있습니다."* -- and *"아직 책을 가져오고 있습니다."* every twelve
   seconds if the download is slow. Then: *"Pride and Prejudice을(를)
   추가했습니다. 지금 엽니다."*

3. The book introduces itself: *"Pride and Prejudice. 본문 앞에 2개 부분이
   있습니다: 지은이가 이 책에 관해 쓴 머리말, 책의 차례, 모두 합쳐 약 27분.
   본문은 67개 부분, 약 11.4시간입니다. 바로 가려면 "본문부터 시작"을
   고르세요."* Parts are described by what they are for and measured in
   minutes, because a listener plans in minutes.

4. *"본문부터 시작"*: *"본문부터 시작합니다."* and the position becomes
   *"2423개 문단 중 138번째, 16페이지, "Chapter I." 부분."* The list under *"이 문서의
   부분"* has one button per chapter, each with a spoken suffix: *"Chapter
   I.. 본문의 일부, 약 5분"*.

5. *"이 문서에 무엇이 있나요?"* repeats the introduction at any time.

---

## 3. Photographing a page with a phone

**Who:** A reader with an iPhone, VoiceOver and Safari, holding a printed
letter.
**Goal:** Hear the letter without anyone's help.
**Status:** built, not yet run for real. The framing logic, the tone and
the dialogue are unit tested and the camera-refused path is verified; no
phone has yet been held over a real page.

**Phones and tablets only.** A computer has no *"페이지 촬영"* link, and
opening the address directly says, instead of starting the camera:
*"페이지 촬영은 휴대전화 카메라를 사용하므로 휴대전화나 태블릿에서 이용할 수
있으며, 이 컴퓨터에서는 이용할 수 없습니다. 컴퓨터에서는 파일을 대신 추가할 수
있습니다."*, with the link *"대신 파일 추가하기"*. The camera is never started
on a computer, where it would only find a webcam.

1. *"페이지 촬영"*. The page explains itself before asking for anything:
   *"Revo가 페이지를 맞추는 방법을 말로 알려 주고, 카메라가 안정되면 스스로
   사진을 찍습니다. 버튼을 찾느라 카메라를 움직일 필요가 없습니다."*, then
   three bullets under *"어떻게 들리나요"*, including that voice commands are
   off until turned on because the browser sends that audio to its own
   speech service.

2. *"카메라 켜기"*. If the phone refuses: *"Revo가 카메라를 열 수 없습니다.
   카메라 접근을 허용한 뒤 다시 시도해 주세요."*, assertively. Otherwise Revo
   speaks, in the reading voice, in Korean: *"한 페이지만 저장할까요, 여러
   페이지를 문서 하나로 저장할까요? "페이지" 또는 "문서"라고 말해 주세요."*
   Two buttons say the same: *"한 페이지만"*, *"여러 페이지를 문서 하나로"*.

3. *"한 페이지만"*: *"한 페이지. 휴대전화를 페이지 위에 들어 주시면 맞추는
   방법을 알려 드리겠습니다."*

4. Holding the phone over the letter. One instruction at a time, the
   biggest problem first, never two at once, never repeated inside 2.6
   seconds: *"페이지가 보이지 않습니다. 휴대전화를 페이지 위 30센티미터쯤에
   평평하게 들어 주세요."* → *"네 모서리 중 2개가 보입니다. 휴대전화를 더 뒤로
   빼 주세요."* → *"휴대전화를 왼쪽으로 조금 옮겨 주세요."* → *"휴대전화를
   페이지 위에 더 평평하게 들어 주세요. 위쪽이 더 멀리 있습니다."* → *"좋습니다.
   그대로 멈춰 주세요."* Under the words, a soft tone beeps faster as the
   framing improves and holds one note when it is right. *"안내음 끄기"*
   silences it.

5. The shutter fires by itself once four consecutive frames hold steady;
   nobody has to reach for a button and move the camera. *"1페이지를
   촬영했습니다. 이제 글을 읽습니다."* Then the same narration as an upload:
   *"페이지의 글을 읽고 있습니다. 잠시 걸릴 수 있습니다."*, *"아직 페이지의 글을
   읽고 있습니다."*, and the document opens.

6. For several pages, *"여러 페이지를 문서 하나로"* leads to *"문서 하나. 지금
   몇 페이지인지 말해 주셔도 되고, 마지막 페이지를 찍은 뒤 "끝"이라고 말해 주셔도
   됩니다."* After each capture: *"1페이지를 저장했습니다. 2페이지 남았습니다.
   다음 페이지로 넘겨 주세요."* Saying *"끝"*, or pressing *"끝, 이 페이지들
   저장"*, ends it. *"다시 말해 주세요"* repeats whatever the session is
   waiting for.

**Needs a listener, and a phone:** whether the directions are *correct* --
"왼쪽으로" that makes the framing worse is the worst failure this feature
can have -- and whether the rhythm is followable with VoiceOver running.
Also needs the Vision key: without it every capture ends in *"사진에서 글을
읽는 기능이 켜져 있지 않아 이 페이지들을 읽을 수 없었습니다."*

---

## 4. Filing a contract

**Who:** A reader who has just signed a tenancy agreement and wants to keep
it somewhere findable.
**Goal:** Store the file; decide, deliberately, whether its contents leave
the server.
**Status:** verified, apart from the recognition itself.

1. *"서류함"* in the header. A second sign-in: *"서류함에는 안전하게 보관할
   문서가 있으므로 비밀번호를 한 번 더 묻습니다. 이 기기에서만 15분 동안 열려
   있습니다."* A wrong password: *"비밀번호가 맞지 않습니다. 서류함은 잠긴
   채로 있습니다."*, assertive, and the field keeps what was typed. Ten wrong
   guesses: *"연속으로 너무 많이 시도했습니다. 15분 뒤에 다시 시도해 주세요."*

2. Under *"새 서류 보관하기"*: *"어떤 서류인가요?"* with the hint *"들었을 때
   알아볼 수 있는 이름을 적으세요. 예: "임대차 계약서, 2026년 3월"."* The
   file. A folder. Then a fieldset, *"이 서류를 소리로 읽기"*, whose text is
   the privacy decision in plain words: *"서류는 파일로만 보관하며 기본적으로
   글을 읽지 않습니다. 소리로 들으려면 이름, 주소, 계좌번호를 포함한 서류의 글을
   Google에 보내 인식해야 합니다. 체크하지 않으면 이 서류에 관한 어떤 것도 이
   서버 밖으로 나가지 않습니다."* The checkbox is left unticked.

3. *"이 서류 보관하기"*: *"서류를 보관하고 있습니다."* then *"서류를
   보관했습니다."* The list now says *"임대차 계약서, 2026년 3월. 파일로 보관
   중입니다. 글을 읽지 않았으므로 소리로 들을 수 없습니다."* with a
   *"내려받기"* link that returns the file exactly as it was.

4. *"지금 서류함 잠그기"* closes it before the fifteen minutes run out.
   Walking away from the laptop is the case this exists for.

---

## 5. A translated copy

**Who:** A reader with an English article they would rather hear in Korean.
**Goal:** Korean, without losing the English.
**Status:** built, not yet run for real. The refusal path is verified; no
translation request has been made, because there is no key yet.

1. At the bottom of the article's page, a section headed *"번역"*: *"이 문서를
   다른 언어로 번역한 사본을 만들고, 이 문서는 그대로 둡니다. 기계 번역이므로
   완벽하지 않습니다."* A select, *"번역할 언어"*, offers only the languages
   this document can be translated into -- an English article is offered
   한국어 and 스페인어; a Korean one, 영어.

2. *"번역본 만들기"*: *"이 문서를 번역하고 있습니다. 긴 문서는 시간이 걸릴 수
   있습니다."*, then *"아직 번역하고 있습니다."* while it works. On success:
   *"The Article (한국어) 준비가 끝났습니다. 지금 엽니다."* The copy is a new
   document in the library, in the same folder, with its own position and
   bookmarks; its page says under *"이 문서에 관한 안내"*: *"이 문서는 영어에서
   한국어로 기계 번역되었습니다. 번역은 완벽하지 않으며, 원문은 보관되지
   않습니다."* The original is untouched, one link away.

3. Today, with no key configured, the same button says instead, assertively:
   *"번역 기능이 켜져 있지 않아 이 문서를 영어 그대로 두었습니다."* and nothing
   is created.

4. The other route: on upload, *"읽어 줄 언어"* set to 한국어 translates on
   the way in. That copy is the only copy; it is for a reader who never
   wanted the English.

---

## 6. When something goes wrong

**Who:** Everyone, eventually.
**Goal:** Never silence. Every failure is a sentence that says what happened
and what to do, announced assertively, with focus moved to it.
**Status:** verified, each one.

| What happened | What is said |
| --- | --- |
| A file that is not a PDF or a photograph | *"Revo는 PDF 파일과 페이지 사진을 읽을 수 있습니다. 이 파일은 둘 다 아닙니다."* |
| A file over 25 MB, refused before anything is sent | *"이 파일은 현재 한도인 25메가바이트보다 큽니다."* |
| A scanned PDF, with recognition not configured | *"이 PDF는 글이 아니라 스캔한 이미지로 되어 있는데, 이미지에서 글을 읽는 기능이 켜져 있지 않습니다. 실제 글이 들어 있는 PDF는 지금 읽을 수 있습니다."* |
| A password-protected PDF | *"이 PDF는 비밀번호로 보호되어 있어 글을 읽을 수 없습니다. 보호가 없는 사본이면 됩니다."* |
| A photograph with no readable text | *"이 사진에서 글을 찾지 못했습니다. 더 선명하거나 밝은 사진이면 될 수 있습니다."* |
| A document with no headings | said once on opening: *"제목을 찾지 못해 부분별 이동은 할 수 없습니다. 문단별로는 이동할 수 있습니다."* |
| The connection drops mid-request | *"서버에서 응답이 없어 처리되지 않았습니다. 연결 상태를 확인한 뒤 다시 시도해 주세요."* |
| The server itself cannot build the page | a page headed *"Revo가 이 페이지를 불러오지 못했습니다"*, focused, with *"다시 시도"* and *"읽기로 가기"* |
| A wrong address | *"이 주소에는 페이지가 없습니다"*, with links to Revo and to the survey, in both languages |
| A browser that cannot speak | *"이 브라우저는 글을 소리로 읽어 줄 수 없습니다. Chrome, Edge, Safari를 사용해 보세요."* |
| The device's speech engine fails partway | reading stops, and: *"읽기가 예기치 않게 멈췄습니다. 재생을 눌러 다시 시도해 주세요."* |
| The end of the document | not a failure, but easy to mistake for one: *"문서의 끝입니다."* |

---

## 7. A teacher answers the survey

**Who:** A high-school teacher, sent a link by the research team, on a
laptop between classes.
**Goal:** Ten minutes, no account, nothing that identifies them.
**Status:** verified.

1. The link opens *"교사와 교실 속 AI"* -- its own root layout, with none of
   the reading tool's navigation. The introduction promises what is not
   asked: *"…이름이나 학교는 묻지 않으며, 답변은 답변 그 자체로만 저장됩니다."*
   A language switch sits in the header for a teacher who prefers English.

2. Five sections, each a level-2 heading. Every question is a fieldset whose
   legend is the question, so moving into any option reads the question
   first; required ones say *"(필수)"* in words. Scales are five radio
   buttons whose ends carry their meaning: *"1, 걱정하지 않음"* … *"5, 매우
   걱정함"*.

3. Sending too early. Announced assertively: *"답변을 보내기 전에 12개 문항을
   확인해야 합니다."* Focus lands on a list headed *"확인이 필요한 문항이
   있습니다"*, one link per problem: *""주로 어느 학교급을 가르치시나요?"
   문항에서 답 하나를 골라 주세요"*. Each link jumps to its question, which is
   marked invalid and described by the same sentence. Nothing typed is lost.

4. Sending: *"답변을 보내고 있습니다."* then the page *"감사합니다"*: *"답변이
   기록되었습니다. 신원을 알 수 있는 정보는 수집하지 않았으므로 철회하거나 관리할
   것이 없습니다. 이 페이지를 닫으셔도 됩니다."*

5. A staff room sending many responses from one connection is fine; a script
   sending hundreds is not: after ten complete responses in an hour, *"지난
   한 시간 동안 이 연결에서 너무 많은 응답이 전송되어 이 응답은 기록되지
   않았습니다. 나중에 다시 시도해 주세요."*

---

## 8. The research team reads the results

**Who:** Someone on the ARC team with the results password.
**Goal:** Counts at a glance; a spreadsheet for the real analysis.
**Status:** verified.

1. `/arc/results` redirects to a password page: *"결과와 내보내기는 연구팀을
   위한 것입니다. 결과 비밀번호를 입력해 주세요. 이 기기에서 8시간 동안 열려
   있습니다."* Wrong: *"비밀번호가 맞지 않습니다."*, counted against the same
   guess limit as sign-in. Not configured at all: *"이 설치본에서는 결과 보기가
   켜져 있지 않습니다…"*

2. *"설문 결과"*: *"교사와 교실 속 AI에 대한 응답 48개."* Then, question by
   question, a real table with a caption -- *"주로 어느 학교급을 가르치시나요?
   48명 응답."* -- and columns *"답변"*, *"수"*, *"응답자 중 비율"*. Scales add
   the mean to the caption. Free text is listed as written.

3. *"모든 응답을 CSV로 내려받기"*: one row per response, one column per
   question id, values language-independent (`primary`, `weekly`) whichever
   language the teacher answered in, with a byte order mark so Excel reads
   the Korean correctly.

4. *"결과 닫기"* revokes access on this device.

---

## 9. The operator

**Who:** Whoever runs the server.
**Goal:** Keep it up; know when it is not; be able to restore it.
**Status:** verified on the live host, https://hai-revo.com (a Hostinger VPS).

1. `cp deploy/.env.example deploy/.env`, fill in the domain, two database
   passwords and any API keys, then `docker compose -f deploy/compose.yml up
   -d --build`. Caddy fetches the certificate. The app migrates its own
   schema on every start.

2. `https://DOMAIN/health` answers `{"ok":true}`; `503` with
   `{"ok":false,"reason":"database"}` when the database is unreachable, which
   is also when readers see walkthrough 6's error page.

3. `npm run e2e` with `BASE_URL=https://DOMAIN` runs walkthroughs 1, 5 and 6,
   the papers sign-in and the language switch against the live site, creates
   its own account, and removes it. Run it on the server itself, so
   `DATABASE_URL` can reach the database for that clean-up, and with
   `FAKE_SPEECH=1`: a server's headless browser has no speech engine, so every
   utterance would fail at once and playback could not be checked. Walkthrough
   2 needs the live Project Gutenberg download and is checked separately.

4. Back up one volume, `db-data`; the backup contains readers' documents and
   is treated with the same care as the live database. Deleting a document
   deletes its text, bookmarks and file in one statement; only an older
   backup outlives it.

---

## What no walkthrough can settle

- Whether the announcements and the reading voice ever talk over each other
  on NVDA, JAWS or VoiceOver.
- Whether the Korean reads naturally to a Korean ear. All of it was written
  by the developer.
- Whether these readers read English comfortably, which decides whether
  walkthrough 5 is a convenience or the core of the product.
