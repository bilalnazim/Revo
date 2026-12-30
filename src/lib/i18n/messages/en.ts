/**
 * Every string a user can see or hear, in English. The shape of this object
 * is the contract; ko.ts must match it key for key.
 *
 * Strings with a number or a name in them are functions, so each language
 * can order its own sentence. Plurals are handled inside those functions.
 */

const n = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export const en = {
  language: { name: 'English', switchTo: 'Switch to English', chooser: 'Language' },

  nav: {
    skip: 'Skip to main content',
    brand: 'Revo',
    reading: 'Reading',
    papers: 'Papers',
    explore: 'Explore books',
    signIn: 'Sign in',
    createAccount: 'Create an account',
    signOut: 'Sign out',
    signingOut: 'Signing out',
    signedInAs: (email: string) => ` of ${email}`,
    survey: 'ARC teacher survey',
  },

  titles: {
    reading: 'Reading',
    upload: 'Add a document',
    capture: 'Photograph pages',
    explore: 'Explore books',
    papers: 'Papers',
    unlock: 'Unlock your papers',
    signIn: 'Sign in',
    signUp: 'Create an account',
    notFound: 'Document not found',
    pageNotFound: 'Page not found',
    survey: 'Teachers and AI in the classroom',
    thanks: 'Thank you',
    results: 'Results',
  },

  common: {
    noAnswer:
      'Revo did not get an answer from the server, so that did not happen. Please check your connection and try again.',
    tooLarge: 'That file is larger than 25 megabytes, which is the current limit.',
    cancel: 'Cancel',
    signedOut: 'You are signed out, so nothing was added. Please sign in again, then try once more.',
    untitled: 'Untitled document',
    page: (count: number) => n(count, 'page', 'pages'),
    passage: (count: number) => n(count, 'passage', 'passages'),
    item: (count: number) => n(count, 'item', 'items'),
    minutes: (count: number) => n(count, 'minute', 'minutes'),
  },

  auth: {
    email: 'Email address',
    password: 'Password',
    yourPassword: 'Your password',
    passwordHint: 'At least 10 characters. A short phrase you will remember works well.',
    showPassword: 'Show password',
    hidePassword: 'Hide password',
    showPasswordHint: '. Shows the password so it can be read back to you or checked.',
    hidePasswordHint: '. Your password is currently readable on screen.',
    signIn: 'Sign in',
    signingIn: 'Signing in',
    createAccount: 'Create account',
    creatingAccount: 'Creating account',
    notCreated: 'Account not created',
    couldNotSignIn: 'Could not sign in',
    noAccount: 'No account yet?',
    createOne: 'Create one',
    haveAccount: 'Already have an account?',
    signUpIntro:
      'Your documents are yours alone. Revo stores your email address so you can sign in, and the text of the documents you add. Nothing else.',
    emailEmpty: 'Please enter your email address.',
    emailTooLong: 'That email address is too long.',
    emailInvalid: 'That does not look like an email address. Please check it and try again.',
    exists: 'An account already exists for that email address. Please sign in instead.',
    noMatch: 'That email address and password did not match an account.',
    tooManyAttempts: (minutes: number) =>
      `Too many attempts in a row. Please wait ${n(minutes, 'minute', 'minutes')} before trying again.`,
    passwordTooShort: 'Please use a password of at least 10 characters.',
    passwordTooLong: 'That password is too long. Please use fewer than 200 characters.',
  },

  library: {
    count: (count: number) => `${n(count, 'item', 'items')}.`,
    countIn: (count: number, folder: string) => `${count} in ${folder}.`,
    folders: 'Folders',
    everything: 'Everything',
    items: 'Items',
    empty: 'Nothing here yet. You can explore books, add a document, or photograph pages.',
    // A computer is not offered photographing pages (a phone feature), so its
    // empty library does not mention it either.
    emptyNoCapture: 'Nothing here yet. You can explore books or add a document.',
    addDocument: 'Add a document',
    photographPages: 'Photograph pages',
    resume: 'Resume',
    open: 'Open',
    download: 'Download',
    fromCatalogue: 'From the catalogue',
    photographed: 'Photographed',
    keptReadable: 'Kept as a file, and readable aloud',
    keptNotRead: 'Kept as a file. Its text has not been read, so it cannot be spoken',
    passages: (count: number) => n(count, 'passage', 'passages'),
    stoppedAt: (at: number, of: number) => `You stopped at passage ${at} of ${of}`,
    notStarted: 'Not started',
    inFolder: (folder: string) => `In ${folder}`,
    putInFolder: 'Put in a folder',
    changeFolder: 'Change folder',
    forTitle: (title: string) => ` for ${title}`,
    folderFor: (title: string) => `Folder for ${title}`,
    folderPlaceholder: 'Leave empty for none',
    saveFolder: 'Save folder',
    saving: 'Saving',
    movedTo: (title: string, folder: string) => `${title} moved to ${folder}.`,
    takenOut: (title: string) => `${title} taken out of its folder.`,
    delete: 'Delete',
    deletePermanently: 'Delete permanently?',
    yesDelete: 'Yes, delete',
    deleting: 'Deleting',
    yesDeleteHint: (title: string) => ` ${title} permanently. This cannot be undone.`,
    cancelDeleting: (title: string) => ` deleting ${title}`,
    deleted: (title: string) => `${title} was deleted.`,
  },

  upload: {
    intro:
      'Choose a PDF, or a photograph of a page. Revo reads the text and keeps it so you can listen to it. The file itself is not kept.',
    fileLabel: 'Document file',
    fileHelp: 'PDF, or a photograph of a page. PDFs made of scans are read too. Up to 25 megabytes.',
    languageLabel: 'Read it to me in',
    languageHelp:
      'Revo can translate between English and Korean, and between English and Spanish. A machine translation is never perfect, and the original wording is not kept.',
    asWritten: 'The language it is written in',
    submit: 'Add document',
    working: 'Reading document',
    started: 'Reading your document. This can take a moment.',
    stillWorking: 'Still reading your document.',
    ready: (title: string, count: number, notes: string) =>
      `${title} is ready, with ${n(count, 'passage', 'passages')}.${notes} Opening it now.`,
    failed: 'This document could not be added',
    noFile: 'No file was received. Please choose a file and try again.',
    unexpected: 'Something went wrong while reading this document. Please try again.',
  },

  reader: {
    pagesAndPassages: (pages: number, passages: number) =>
      `${n(pages, 'page', 'pages')}, ${n(passages, 'passage', 'passages')}.`,
    notes: 'Notes about this document',
    controls: 'Playback controls',
    play: 'Play',
    pause: 'Pause',
    previousPassage: 'Previous passage',
    nextPassage: 'Next passage',
    previousSection: 'Previous section',
    nextSection: 'Next section',
    speed: 'Reading speed',
    times: (speed: number) => `${speed} times`,
    speedAnnounce: (speed: number) => `Speed ${speed} times.`,
    position: (at: number, of: number, page: number | null, heading: string | null) =>
      `Passage ${at} of ${of}${page !== null ? `, page ${page}` : ''}${heading ? `, in "${heading}"` : ''}.`,
    passageOf: (at: number, of: number) => `Passage ${at} of ${of}.`,
    playing: 'Playing.',
    paused: 'Paused.',
    endOfDocument: 'End of document.',
    noFurther: 'No further sections.',
    noEarlier: 'No earlier sections.',
    cannotSpeak: 'This browser cannot speak text. Please try Chrome, Edge, or Safari.',
    noVoice: (language: string) =>
      `This device has no ${language} voice installed, so ${language} passages may be read badly. Adding a ${language} voice in the system's speech settings fixes this.`,
    speechStopped: 'Speech stopped unexpectedly. Press Play to try again.',
    speechNotWorking: 'Speech is not working',
    parts: 'Parts of this document',
    startBook: 'Start the book itself',
    startingBook: 'Starting the book itself.',
    whatIsIn: 'What is in this document?',
    jumpedTo: (title: string) => `Jumped to ${title}.`,
    partDescription: (description: string, minutes: number) =>
      `. ${description}, about ${n(minutes, 'minute', 'minutes')}`,
    text: 'Document text',
    howRead: 'How this document was read',
    sentTo: (operator: string) => `. The text was sent to ${operator} to be read.`,
    aThirdParty: 'a third party',
    onServer: '. The text was read on the Revo server and not sent anywhere else.',
    onDevice: '. This happened on your own device.',
    speechLocal:
      'Speech is produced by your own device, so the text of this document is not sent anywhere in order to be read aloud.',
    fileNotKept:
      'The file you uploaded was not kept. Only the text above is stored, and deleting this document removes it.',
    photosNotKept:
      'Your photographs were not kept. Only the text read from them is stored, and deleting this document removes it.',
    libraryBookNote:
      'This is a free library book, so nothing of yours was uploaded. Deleting it takes it off your reading list, along with your place and bookmarks.',
  },

  bookmarks: {
    heading: 'Bookmarks',
    add: 'Add a bookmark here',
    name: 'Bookmark name',
    defaultName: (passage: number) => `Passage ${passage}`,
    save: 'Save bookmark',
    saving: 'Saving',
    none: 'No bookmarks yet.',
    begins: (preview: string) => `. Begins: ${preview}`,
    remove: 'Remove',
    removeHint: (name: string) => ` bookmark ${name}`,
    added: (name: string) => `Bookmark added: ${name}.`,
    removed: (name: string) => `Bookmark removed: ${name}.`,
    jumped: (name: string) => `Jumped to bookmark: ${name}.`,
  },

  papers: {
    intro: 'Certificates, contracts and anything else worth keeping. Kept as files, and not read aloud unless you ask.',
    count: (count: number, folder: string | null) =>
      ` ${n(count, 'paper', 'papers')}${folder ? ` in ${folder}` : ''}.`,
    lockNow: 'Lock my papers now',
    locking: 'Locking',
    yours: 'Your papers',
    empty: 'No papers filed yet.',
    fileNew: 'File a new paper',
    notFiled: 'This paper was not filed',
    whatIs: 'What is this paper?',
    whatIsHelp: 'A name you will recognise when you hear it, such as “Tenancy agreement, March 2026”.',
    theFile: 'The file',
    folder: 'Folder',
    readAloud: 'Reading this paper aloud',
    readAloudHelp:
      'Papers are kept as files and are not read by default. To have this one read aloud, its text must be sent to Google to be recognised — including any names, addresses or account numbers on it. Left unticked, nothing about this paper leaves this server.',
    readAloudLabel: 'Read this paper aloud, and send its text to Google to do so',
    submit: 'File this paper',
    filing: 'Filing',
    started: 'Filing your paper.',
    stillWorking: 'Still filing your paper.',
    filed: 'Paper filed.',
    textNotRead: 'The text of this paper could not be read.',
    unlockIntro:
      'Papers holds documents worth keeping safe, so it asks for your password again. It stays open for fifteen minutes, on this device only.',
    stillLocked: 'Still locked',
    unlock: 'Unlock my papers',
    unlocking: 'Unlocking',
    wrongPassword: 'That password did not match. Your papers stay locked.',
  },

  explore: {
    intro: (count: number) =>
      `${count} works, free to read because their copyright has expired. Each one has been checked so that you can move through it by chapter and skip straight past the title page and the introduction to the book itself.`,
    theBooks: 'The books',
    add: 'Add to my reading',
    getting: 'Getting the book',
    stillWorking: 'Still getting the book.',
    gettingTitle: (title: string) => `Getting ${title}. This can take a moment the first time.`,
    added: (title: string) => `${title} added. Opening it now.`,
    notAdded: 'That book could not be added',
    byAuthor: (title: string, author: string, note: string) => `: ${title} by ${author}. ${note}`,
    notInCatalogue: 'That book is not in the catalogue.',
    downloadFailed: 'That book could not be downloaded just now. Please try again in a moment.',
    unreadable: 'That book could not be read.',
  },

  capture: {
    intro:
      'Revo will tell you how to line up the page, and take the photograph itself once it is steady — so you never have to reach for a button and move the camera.',
    howItSounds: 'How it sounds',
    bullets: [
      'Spoken directions: move closer, move left, hold the phone flatter.',
      'A soft tone that beeps faster as the framing improves, holds one note when the page is lined up, and plays a short chime when a page is saved. It turns off if you prefer only speech.',
      'Every question can be answered by voice or by button. Voice commands come on with the camera where your browser supports them: say next, done or cancel. Your browser sends that audio to its own speech service, and you can turn them off.',
    ],
    addFileInstead: 'Add a file instead',
    desktopOnly:
      'Photographing a page uses a phone camera, so it is available on a phone or tablet, not on this computer. On a computer you can add a file instead.',
    problem: 'Capture problem',
    languageLabel: 'Read the pages in',
    asWritten: 'The language they are written in',
    start: 'Start the camera',
    cameraRefused: 'Revo could not open the camera. Please allow camera access, then try again.',
    savingText: 'Reading the text from your pages…',
    saving: 'Reading the text from your pages. This can take a moment.',
    stillWorking: 'Still reading the text from your pages.',
    photographed: (count: number) => `${n(count, 'page', 'pages')} photographed.`,
    onePage: 'One page on its own',
    severalPages: 'Several pages, one document',
    howMany: 'How many pages?',
    useNumber: 'Use this number',
    sayWhenDone: 'I will say when I am done',
    done: 'Done, save these pages',
    sayAgain: 'Say that again',
    toneOff: 'Turn guide tone off',
    toneOn: 'Turn guide tone on',
    voiceOff: 'Turn voice commands off',
    voiceOn: 'Turn voice commands on',
    voiceNowOff: 'Voice commands off.',
    voiceNowOn: 'Voice commands on.',
    voiceUnsupported: 'This browser cannot listen for voice commands. The buttons do the same thing.',
    voiceAutoOn: 'Voice commands are on. You can say next, done, or cancel.',
    nextButton: 'Next page',
    noPhotos: 'No photographs were received, so nothing was saved.',
    unexpected: 'Something went wrong while reading these pages. Please try again.',
    defaultTitle: (count: number): string => (count === 1 ? 'Photographed page' : 'Photographed pages'),

    // Framing guidance. Spoken verbatim, one instruction at a time.
    noPage: 'I cannot see the page yet. Hold the phone flat above it, about a foot away, so all four corners are in view.',
    fillsView: 'The page fills the whole view. Move the phone further back.',
    cornersSeen: (seen: number) => `I can see ${seen} of the four corners. Move the phone further back.`,
    backALittle: 'Move the phone back a little.',
    muchCloser: 'The page looks small. Move the phone much closer.',
    closerALittle: 'Move the phone a little closer.',
    moveDirection: (direction: 'left' | 'right' | 'up' | 'down', aLittle: boolean) =>
      `Move the phone ${direction}${aLittle ? ' a little' : ''}.`,
    flatter: 'Hold the phone flatter over the page.',
    furtherAway: (side: 'top' | 'bottom' | 'left' | 'right') =>
      ({
        top: ' The top of the page is further away.',
        bottom: ' The bottom of the page is further away.',
        left: ' The left side is further away.',
        right: ' The right side is further away.',
      })[side],
    rotate: (clockwise: boolean) => `Turn the phone slightly ${clockwise ? 'clockwise' : 'anticlockwise'}.`,
    holdStill: 'All four corners are in view. Hold still.',
    blurry: 'The text is blurry. Hold the phone still for a moment.',
    tooDark: 'It is too dark to read the text. Move somewhere brighter, or turn on a light.',
    mayBeUnclear: 'The text on that page may be hard to read.',

    // Crop handles: moving the corners of the last photograph by hand.
    crop: {
      open: 'Adjust the corners',
      heading: 'Corners of the last page',
      help: 'Choose a corner, then move it with the arrow keys, or drag it. Hold Shift to move further.',
      opened: (onPage: number) =>
        onPage === 4
          ? 'All four corners are on the page corners. Choose a corner to move it, or use these corners.'
          : `${onPage} of the four corners are on the page corners. Choose a corner to move it.`,
      noReference: 'Choose a corner to move it.',
      corner: {
        topLeft: 'Top-left corner',
        topRight: 'Top-right corner',
        bottomRight: 'Bottom-right corner',
        bottomLeft: 'Bottom-left corner',
      },
      position: (left: number, top: number) => `${left}% from the left, ${top}% from the top.`,
      onCorner: 'On the page corner.',
      towardCorner: (horizontal: 'left' | 'right' | null, vertical: 'up' | 'down' | null) =>
        `Move it ${[horizontal, vertical].filter(Boolean).join(' and ')} to reach the page corner.`,
      atEdge: 'That is the edge of the photograph.',
      crossed: 'A corner cannot cross another one. The corners were not moved.',
      stopped: 'A corner cannot cross another one, so it stopped here.',
      apply: 'Use these corners',
      reset: 'Put the corners back',
      resetDone: 'The corners are back where the camera found them.',
      cancel: 'Keep the photograph as it was',
      applied: 'Good. The page is saved with the new corners.',
      appliedUnclear: 'The page is saved with the new corners, but the text may be hard to read.',
      unchanged: 'The photograph is unchanged.',
      voiceHint:
        'You can say a corner and a direction, like top left, up. Say snap to put it on the page corner, or say use these corners.',
      notUnderstood:
        'Sorry, I did not catch that. Say a corner, like bottom right, then up, down, left or right. Or say snap, use these corners, or keep the photograph.',
      chosen: (name: string) => `${name} chosen.`,
    },

    // The capture conversation.
    askMode: 'Are you saving one page on its own, or several pages as one document? Say page, or say document.',
    cancelled: 'Capture cancelled.',
    notCaught: (prompt: string) => `Sorry, I did not catch that. ${prompt}`,
    singleChosen:
      'One page. Hold your phone flat above the page so all four corners are in view, and I will tell you which way to move.',
    documentChosen:
      'One document. You can either tell me how many pages now, or just say done when you have photographed the last page.',
    openEnded: 'I will keep going until you say done. Hold your phone above the first page so all four corners are in view.',
    countChosen: (count: number) =>
      `${n(count, 'page', 'pages')}. Hold your phone above the first page so all four corners are in view.`,
    pageSavedToGo: (saved: number, remaining: number) =>
      `Good, page ${saved} is saved, ${remaining} to go. Turn the page, then say next.`,
    pageSavedOpen: (saved: number) => `Good, page ${saved} is saved. Next page, or done?`,
    nextPage: 'Hold your phone above the next page so all four corners are in view.',
    nothingSaved: 'No pages were photographed, so nothing was saved.',
    finished: (count: number) => `Good. ${n(count, 'page', 'pages')} photographed. Reading the text now.`,
    repeatMode: 'Say page to save one page on its own, or say document to save several pages together.',
    repeatCount: 'Say how many pages, or say done when you have photographed the last one.',
    repeatFramingToGo: (remaining: number) =>
      `Hold your phone over the page. ${n(remaining, 'page', 'pages')} to go.`,
    repeatFramingOpen: 'Hold your phone over the page. Say done when you have finished.',
    repeatBetweenToGo: (remaining: number) =>
      `Turn the page, then say next. ${n(remaining, 'page', 'pages')} to go.`,
    repeatBetweenOpen: 'Turn the page and say next, or say done if that was the last one.',
  },

  languages: { en: 'English', ko: 'Korean', es: 'Spanish' },

  translate: {
    heading: 'Translation',
    intro:
      'Makes a copy of this document in another language and keeps this one as it is. The translation is done by machine and is never perfect.',
    into: 'Translate into',
    button: 'Make a translated copy',
    working: 'Translating',
    started: 'Translating this document. A long document can take a while.',
    stillWorking: 'Still translating.',
    done: (title: string) => `${title} is ready. Opening it now.`,
    sameLanguage: 'This document is already in that language.',
    failed: 'This document could not be translated',
    copyTitle: (title: string, language: string) => `${title} (${language})`,
  },

  extraction: {
    'unsupported-type': 'Revo can read PDF files and photographs of pages. This file is neither.',
    encrypted: 'This PDF is password protected, so its text cannot be read. An unprotected copy would work.',
    corrupt: 'This file could not be opened as a PDF. It may be damaged or incomplete.',
    'no-text-found': 'No text could be found in this image. A sharper or better lit photograph may work.',
    'no-text-in-document':
      'No text could be found in this document. If it is a photocopy or a photograph, a clearer scan may work.',
    'no-text-in-pages':
      'No text could be found on any of the pages. Better light, or holding the phone steadier, usually helps.',
    'no-pages': 'No pages were photographed.',
    'ocr-unavailable-pdf':
      'This PDF is made of scanned images rather than text, and reading text from images is not switched on. A PDF containing real text can be read now.',
    'ocr-unavailable-image': 'Reading text from pictures is not switched on. A PDF containing text can be read now.',
    'ocr-unavailable-capture': 'Reading text from photographs is not switched on, so these pages could not be read.',
    'provider-unreachable':
      'The text recognition service could not be reached, so this page could not be read. Please try again.',
    'provider-refused': 'The text recognition service could not process this page.',
    'page-unrenderable': (page: number) =>
      `Page ${page} of this document could not be turned into an image, so it could not be read.`,
    'image-unopenable': 'This photograph is in a format that could not be opened. Sending it as a JPEG usually works.',
  },

  translation: {
    incomplete: 'The translation came back incomplete, so this document was not translated.',
    unreachable: 'The translation service could not be reached, so this document was not translated.',
    refused: 'The translation service could not translate this document.',
  },

  warnings: {
    'page-no-text': (page: number) => `Page ${page} contained no readable text.`,
    'no-text': 'No text could be read from this document.',
    'no-headings': 'No headings were detected, so section navigation is unavailable. You can still move by paragraph.',
    'pages-truncated': (total: number, limit: number) =>
      `This document has ${total} pages and the first ${limit} were read. Splitting it into smaller files will let you read the rest.`,
    'photo-page-no-text': (page: number) =>
      `No text was found on page ${page}. You may want to photograph it again.`,
    'translation-unsupported': (from: string, to: string) =>
      `This document appears to be in ${from}, and translating from ${from} into ${to} is not available. It has been kept in ${from}.`,
    'translation-off': (from: string) =>
      `Translation is not switched on, so this document has been kept in ${from}.`,
    translated: (from: string, to: string) =>
      `This document was translated from ${from} into ${to} by machine. Translation is not perfect, and the original wording is not kept.`,
  },

  outline: {
    kind: {
      cover: 'the title page',
      legal: 'publishing information',
      contents: 'a list of what is in the book',
      dedication: 'a dedication',
      epigraph: 'a short quotation opening the book',
      foreword: 'a foreword, written about the book by someone else',
      preface: "the author's own note about the book",
      introduction: 'an introduction, written about the book rather than part of it',
      prologue: 'a prologue, the opening of the story itself',
      body: 'part of the book itself',
      part: 'a part of this document',
      epilogue: 'an epilogue, closing the story',
      afterword: 'an afterword, written about the book afterwards',
      appendix: 'extra material at the end',
      notes: 'notes on the text',
      glossary: 'an explanation of terms used',
      index: 'an index, which is not useful to listen through',
    },
    plural: {
      cover: 'title pages',
      legal: 'pages of publishing information',
      contents: 'lists of contents',
      dedication: 'dedications',
      epigraph: 'opening quotations',
      foreword: 'forewords',
      preface: 'prefaces',
      introduction: 'introductions',
      prologue: 'prologues',
      body: 'parts',
      part: 'parts',
      epilogue: 'epilogues',
      afterword: 'afterwords',
      appendix: 'appendices',
      notes: 'sets of notes',
      glossary: 'glossaries',
      index: 'indexes',
    },
    // "two prefaces" reads better aloud than "2 prefaces" for small counts.
    repeated: (count: number, plural: string) =>
      `${['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][count] ?? count} ${plural}`,
    noSections: (title: string) =>
      `${title}. This book has no marked sections, so you can move through it a passage at a time.`,
    before: (count: number, list: string, minutes: string) =>
      `Before the book itself there ${count === 1 ? 'is' : 'are'} ${n(count, 'part', 'parts')}: ${list}, about ${minutes} in all.`,
    main: (count: number, minutes: string) =>
      `The book itself is ${n(count, 'part', 'parts')}, about ${minutes}.`,
    goStraight: 'To go straight there, choose "start the book itself".',
    documentParts: (count: number, minutes: string) =>
      `This document has ${n(count, 'part', 'parts')}, about ${minutes}.`,
    duration: (minutes: number) => {
      if (minutes < 60) return n(minutes, 'minute', 'minutes');
      const hours = Math.round((minutes / 60) * 10) / 10;
      return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    },
    listJoin: (items: string[]) =>
      items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`,
  },

  errorPage: {
    heading: 'Revo could not load this page',
    body: 'Something went wrong on the server. Your documents and bookmarks are safe; nothing has been lost. Trying again usually works. If it keeps happening, the service may be down for a moment.',
    retry: 'Try again',
    goHome: 'Go to Reading',
    surveyHeading: 'The survey could not load',
    surveyBody:
      'Something went wrong on the server. If you had started answering, those answers were not sent. Trying again usually works.',
  },

  survey: {
    sending: 'Sending your answers.',
    submit: 'Send my answers',
    submitting: 'Sending',
    needAttention: (count: number) =>
      `${count} ${count === 1 ? 'answer needs' : 'answers need'} attention before your answers can be sent.`,
    someNeedAttention: 'Some answers need attention',
    notSent: 'Your answers were not sent',
    required: '(required)',
    scaleEnds: (low: string, high: string) => `1 is ${low.toLowerCase()}, 5 is ${high.toLowerCase()}.`,
    chooseOne: (question: string) => `Please choose one answer for "${question}"`,
    chooseAtLeastOne: (question: string) => `Please choose at least one answer for "${question}"`,
    choosePoint: (question: string) => `Please choose a point on the scale for "${question}"`,
    writeSomething: (question: string) => `Please write something for "${question}"`,
    notAChoice: (question: string) => `"${question}" has an answer that is not one of the choices`,
    notOnScale: (question: string) => `"${question}" has an answer that is not on the scale`,
    tooLong: (question: string, limit: number) =>
      `The answer to "${question}" is longer than ${limit} characters. Please shorten it.`,
    tooMany:
      'Too many responses have been sent from this connection in the last hour, so this one was not recorded. Please try again later.',
    thanksBody:
      'Your answers have been recorded. Nothing that identifies you was collected, so there is nothing to withdraw and nothing to keep track of. You can close this page.',
    resultsHeading: 'Survey results',
    resultsIntro:
      'The results and the export are for the research team. Enter the results password to continue. Access lasts eight hours on this device.',
    resultsOff:
      'Results are not switched on for this installation. Set a results password in the server configuration to enable them.',
    resultsPassword: 'Results password',
    openResults: 'Open results',
    opening: 'Opening',
    stayClosed: 'Results stay closed',
    wrongPassword: 'That password did not match.',
    responsesTo: (count: number, title: string) => `${n(count, 'response', 'responses')} to ${title}.`,
    download: 'Download all responses as CSV',
    close: 'Close results',
    answers: (count: number) => `${n(count, 'answer', 'answers')}.`,
    answered: (count: number) => `${count} answered`,
    average: (mean: number, low: string, high: string) =>
      `, average ${mean} where 1 is "${low}" and 5 is "${high}"`,
    colAnswer: 'Answer',
    colCount: 'Count',
    colShare: 'Share of those who answered',
  },
};

export type Messages = typeof en;
