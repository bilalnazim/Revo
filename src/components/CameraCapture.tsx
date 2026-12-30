'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

import { saveCapturedPages } from '@/app/actions';
import { useStillWorking } from '@/components/a11y/useStillWorking';
import { CropHandles } from '@/components/CropHandles';
import { attempt } from '@/lib/client/attempt';
import { useAnnouncer } from '@/components/a11y/Announcer';
import { useLocale } from '@/lib/i18n/client';
import { asksForCrop, parseCropCommand, type CropCommand } from '@/lib/capture/crop';
import { detectPageQuad } from '@/lib/capture/detect';
import type { Quad } from '@/lib/capture/geometry';
import { framingScore, guide, isSteady } from '@/lib/capture/guidance';
import { legibilityProblem, measureLegibility, type LegibilityProblem } from '@/lib/capture/legibility';
import { createListener, isEcho, isListeningSupported, type Listener } from '@/lib/capture/listen';
import { flatten, type RgbaImage } from '@/lib/capture/perspective';
import {
  initialState,
  reduce,
  type CaptureMode,
  type SessionState,
} from '@/lib/capture/session';
import { FramingTone } from '@/lib/capture/tone';
import { WebSpeechProvider } from '@/lib/tts/web-speech';

/** Detection runs on a small frame; big enough to find a page, cheap enough to repeat. */
const DETECT_WIDTH = 160;
const DETECT_HEIGHT = 120;
const FRAME_MS = 125;

/** Don't repeat the same instruction more often than this. */
const REPEAT_AFTER_MS = 2600;

/**
 * After "the text is blurry", time to hear it and hold still before the next
 * try. Without this the next attempt came half a second later, before the
 * sentence had even finished.
 */
const RETRY_AFTER_UNREADABLE_MS = 2800;

/** A page still unreadable after this many tries is kept, with a warning, rather than asked for forever. */
const UNREADABLE_TRIES = 3;

/** What became of one attempt to photograph the page. */
type Shot = 'saved' | 'unclear' | LegibilityProblem;

type Status = 'idle' | 'running' | 'saving' | 'failed';

export function CameraCapture() {
  const router = useRouter();
  const { announce } = useAnnouncer();
  const { locale, tag, m } = useLocale();

  const [session, setSession] = useState<SessionState>(() => initialState(locale));
  const [status, setStatus] = useState<Status>('idle');
  useStillWorking(status === 'saving', m.capture.stillWorking);
  const [guidance, setGuidance] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [sound, setSound] = useState(true);
  const [target, setTarget] = useState('');
  const [pageCount, setPageCount] = useState(0);
  /** The last page's whole photograph and corners, while its crop handles are open. */
  const [cropping, setCropping] = useState<LastShot | null>(null);

  const video = useRef<HTMLVideoElement>(null);
  const detectCanvas = useRef<HTMLCanvasElement>(null);
  const captureCanvas = useRef<HTMLCanvasElement>(null);

  const speech = useRef<WebSpeechProvider | null>(null);
  const tone = useRef<FramingTone | null>(null);
  const listener = useRef<Listener | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const pages = useRef<Blob[]>([]);
  /** The photograph the last page was cut from, kept so its corners can be moved. */
  const lastShot = useRef<LastShot | null>(null);
  /** While the crop handles are open, where spoken commands go instead of the capture conversation. */
  const cropCommands = useRef<((command: CropCommand) => void) | null>(null);
  const history = useRef<(Quad | null)[]>([]);
  const lastSpoken = useRef({ text: '', at: 0, endedAt: 0 });
  /** Utterances in progress; a count, because a new one can start before the last has ended. */
  const speaking = useRef(0);
  const unreadableTries = useRef(0);
  const retryAfter = useRef(0);
  const busy = useRef(false);
  const sessionRef = useRef(session);
  const soundRef = useRef(sound);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);
  useEffect(() => {
    soundRef.current = sound;
    if (!sound) tone.current?.update(0, false);
  }, [sound]);

  /**
   * Speak, without repeating. The guidance changes several times a second and
   * saying every change would produce an unfollowable stream; the same
   * instruction is repeated only after a pause, and a new one interrupts.
   *
   * Spoken in the interface language: a Korean interface gives Korean
   * directions in a Korean voice.
   */
  const say = useCallback(
    (text: string, force = false) => {
      const provider = (speech.current ??= new WebSpeechProvider());
      const now = Date.now();
      if (!force && text === lastSpoken.current.text && now - lastSpoken.current.at < REPEAT_AFTER_MS) {
        return;
      }

      lastSpoken.current = { text, at: now, endedAt: now };
      speaking.current += 1;
      tone.current?.setDucked(true);
      void provider
        .speak({ text, lang: tag, rate: 1.15 })
        .catch(() => undefined)
        .finally(() => {
          speaking.current = Math.max(0, speaking.current - 1);
          lastSpoken.current.endedAt = Date.now();
          tone.current?.setDucked(false);
        });
    },
    [tag],
  );

  const teardown = useCallback(() => {
    listener.current?.stop();
    listener.current = null;
    tone.current?.stop();
    tone.current = null;
    speech.current?.cancel();
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => teardown, [teardown]);

  const submit = useCallback(async () => {
    setStatus('saving');
    announce(m.capture.saving);

    const data = new FormData();
    pages.current.forEach((blob, i) => data.append(`page-${i}`, blob, `page-${i}.jpg`));
    if (target) data.append('targetLanguage', target);

    const result = await attempt(saveCapturedPages(data), m.common.noAnswer);

    if (!result.ok) {
      setStatus('failed');
      setError(result.message);
      announce(result.message, 'assertive');
      return;
    }

    const notes = result.warnings.length > 0 ? ` ${result.warnings.join(' ')}` : '';
    announce(m.upload.ready(result.title, result.blockCount, notes));
    teardown();
    router.push(`/documents/${result.id}`);
  }, [announce, m, router, target, teardown]);

  /**
   * Apply an event and act on where it leads.
   *
   * The end of a session is handled here rather than in an effect watching the
   * phase: submitting and tearing down are consequences of what the user just
   * did, not of a render, and an effect would fire them again on any unrelated
   * re-render that happened to arrive in the same phase.
   */
  const dispatch = useCallback(
    (event: Parameters<typeof reduce>[1]) => {
      const current = sessionRef.current;
      const next = reduce(current, event);

      sessionRef.current = next;
      setSession(next);
      // The handles belong to the pause after a page; moving on closes them.
      if (next.phase !== 'between-pages') setCropping(null);

      if (next.prompt && next.prompt !== current.prompt) say(next.prompt, true);

      // Between pages nothing is being framed, so the guide tone has nothing
      // to say; it resumes with the next frame once the user says next.
      if (next.phase === 'between-pages' || next.phase === 'finished') {
        tone.current?.silence();
        setGuidance(next.prompt);
      }

      if (next.phase === 'finished' && current.phase !== 'finished') {
        void submit();
      } else if (next.phase === 'cancelled' && current.phase !== 'cancelled') {
        teardown();
        setStatus('idle');
      }
    },
    [say, submit, teardown],
  );

  /**
   * Photograph the current frame, straightened onto the detected page, and
   * keep it only if its text looks readable. Null when nothing was taken.
   */
  const capture = useCallback(async (quad: Quad): Promise<Shot | null> => {
    const element = video.current;
    const canvas = captureCanvas.current;
    if (!element || !canvas) return null;

    const width = element.videoWidth;
    const height = element.videoHeight;
    if (!width || !height) return null;

    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;

    context.drawImage(element, 0, 0, width, height);
    const frame = context.getImageData(0, 0, width, height);

    // The quad was found on the small detection frame; scale it up to the real
    // photograph before straightening.
    const scaleX = width / DETECT_WIDTH;
    const scaleY = height / DETECT_HEIGHT;
    const scaled = quad.map((p) => ({ x: p.x * scaleX, y: p.y * scaleY })) as Quad;

    const flattened = flatten(frame, scaled) ?? frame;

    // The page is lined up; is its text readable? Someone who cannot see the
    // photograph would otherwise only find out when it read back as nothing.
    const problem = legibilityProblem(measureLegibility(flattened));
    let shot: Shot = 'saved';
    if (problem) {
      unreadableTries.current += 1;
      if (unreadableTries.current < UNREADABLE_TRIES) {
        history.current = [];
        return problem;
      }
      shot = 'unclear';
    }
    unreadableTries.current = 0;

    const blob = await encode(canvas, flattened);
    if (!blob) return null;

    pages.current.push(blob);
    lastShot.current = { image: frame, found: scaled, index: pages.current.length - 1 };
    setPageCount(pages.current.length);
    history.current = [];
    return shot;
  }, []);

  /** Cut the last page again with corners moved by hand, and keep it in place of the first cut. */
  const recrop = useCallback(
    async (quad: Quad) => {
      const shot = lastShot.current;
      const canvas = captureCanvas.current;
      setCropping(null);
      if (!shot || !canvas) return;
      const flattened = flatten(shot.image, quad);
      const blob = flattened ? await encode(canvas, flattened) : null;
      if (!flattened || !blob) {
        say(m.capture.crop.unchanged, true);
        return;
      }
      pages.current[shot.index] = blob;
      const unclear = legibilityProblem(measureLegibility(flattened)) !== null;
      if (!unclear) tone.current?.chime();
      say(unclear ? m.capture.crop.appliedUnclear : m.capture.crop.applied, true);
    },
    [m, say],
  );

  /** One pass: look, guide, and photograph when the framing has held. */
  const tick = useCallback(async () => {
    if (busy.current) return;
    if (sessionRef.current.phase !== 'framing') return;

    const element = video.current;
    const canvas = detectCanvas.current;
    if (!element || !canvas || element.readyState < 2) return;

    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return;

    context.drawImage(element, 0, 0, DETECT_WIDTH, DETECT_HEIGHT);
    const frame = context.getImageData(0, 0, DETECT_WIDTH, DETECT_HEIGHT);

    const quad = detectPageQuad(frame);
    const size = { width: DETECT_WIDTH, height: DETECT_HEIGHT };
    const advice = guide(quad, size, m);

    setGuidance(advice.message);
    if (soundRef.current) {
      tone.current?.update(framingScore(quad, size), advice.ready);
    }
    say(advice.message);

    history.current = [...history.current.slice(-5), quad];

    if (advice.ready && quad && isSteady(history.current, size) && Date.now() >= retryAfter.current) {
      busy.current = true;
      try {
        const shot = await capture(quad);
        if (shot === 'saved' || shot === 'unclear') {
          // The "OK" moment: a chime, then "Good" and the next question.
          tone.current?.chime();
          dispatch({ type: 'pageCaptured', unclear: shot === 'unclear' });
        } else if (shot === 'blurry' || shot === 'dark') {
          const reason = shot === 'dark' ? m.capture.tooDark : m.capture.blurry;
          retryAfter.current = Date.now() + RETRY_AFTER_UNREADABLE_MS;
          setGuidance(reason);
          say(reason, true);
        }
      } finally {
        busy.current = false;
      }
    }
  }, [capture, dispatch, m, say]);

  useEffect(() => {
    if (status !== 'running') return;
    const timer = setInterval(() => void tick(), FRAME_MS);
    return () => clearInterval(timer);
  }, [status, tick]);

  // The preview mounts with the running session, after begin() has the stream.
  // Attaching it in begin() found no element, so no frame was ever examined:
  // the camera light came on, and nothing was guided or photographed.
  useEffect(() => {
    const element = video.current;
    const media = stream.current;
    if (status === 'idle' || !element || !media || element.srcObject === media) return;
    element.srcObject = media;
    // Muted and inline, so play() needs no fresh gesture, iOS included.
    void element.play().catch(() => undefined);
  }, [status]);

  /** Everything that needs a user gesture: camera, audio, and speech. */
  async function begin() {
    setError(null);
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
        audio: false,
      });
      // Attached to the preview by the effect below: the <video> element only
      // exists once the session is running, which is not yet.
      stream.current = media;
    } catch {
      const message = m.capture.cameraRefused;
      setError(message);
      announce(message, 'assertive');
      return;
    }

    tone.current = new FramingTone();
    tone.current.start();

    // The directions are spoken in the interface language; a device with no
    // voice for it would give them in gibberish. Say so before the first one.
    const provider = (speech.current ??= new WebSpeechProvider());
    if ((await provider.missingVoices([tag])).length > 0) {
      announce(m.reader.noVoice(m.language.name));
    }

    pages.current = [];
    history.current = [];
    unreadableTries.current = 0;
    retryAfter.current = 0;
    setPageCount(0);
    setStatus('running');

    const fresh = initialState(locale);
    sessionRef.current = fresh;
    setSession(fresh);

    // Voice commands come on with the camera, so the whole session can be run
    // without finding a button: the questions are asked aloud and answered
    // aloud. Said before the first question, so it is known from the start.
    const voice = startListening();
    say(voice ? `${m.capture.voiceAutoOn} ${fresh.prompt}` : fresh.prompt, true);
  }

  /** What was heard, unless it was Revo's own voice coming back through the microphone. */
  const heard = useCallback(
    (text: string) => {
      if (speaking.current > 0) return;
      const { text: spoken, endedAt } = lastSpoken.current;
      if (isEcho(text, spoken, Date.now() - endedAt)) return;

      // The crop handles are open: everything said is about the corners.
      if (cropCommands.current) {
        const command = parseCropCommand(text, locale);
        if (command) cropCommands.current(command);
        else say(m.capture.crop.notUnderstood, true);
        return;
      }

      // Between pages, "adjust the corners" opens the handles for the last page.
      if (sessionRef.current.phase === 'between-pages' && lastShot.current && asksForCrop(text, locale)) {
        setCropping(lastShot.current);
        return;
      }

      dispatch({ type: 'said', text });
    },
    [dispatch, locale, m, say],
  );

  function startListening(): boolean {
    if (listener.current) return true;
    const created = createListener(heard, { lang: tag, onError: () => undefined });
    if (!created) return false;
    listener.current = created;
    created.start();
    setListening(true);
    return true;
  }

  function toggleListening() {
    if (listening) {
      listener.current?.stop();
      listener.current = null;
      setListening(false);
      announce(m.capture.voiceNowOff);
      return;
    }

    if (!startListening()) {
      announce(m.capture.voiceUnsupported, 'assertive');
      return;
    }
    announce(m.capture.voiceNowOn);
  }

  const answering = session.phase === 'choosing-mode' || session.phase === 'choosing-count';

  return (
    <div className="mt-6 flex flex-col gap-6">
      {error && (
        <div role="alert" className="rounded border-2 border-[var(--danger)] p-4">
          <h2 className="font-bold text-[var(--danger)]">{m.capture.problem}</h2>
          <p className="mt-1">{error}</p>
        </div>
      )}

      {status === 'idle' ? (
        <>
          <div className="flex flex-col gap-2">
            <label htmlFor="capture-language" className="text-lg font-semibold">
              {m.capture.languageLabel}
            </label>
            <select
              id="capture-language"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              className="max-w-sm rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-3"
            >
              <option value="">{m.capture.asWritten}</option>
              <option value="en">{m.languages.en}</option>
              <option value="ko">{m.languages.ko}</option>
              <option value="es">{m.languages.es}</option>
            </select>
          </div>

          <div>
            <button
              type="button"
              onClick={() => void begin()}
              className="rounded bg-[var(--accent)] px-6 py-4 text-xl font-semibold text-[var(--accent-ink)]"
            >
              {m.capture.start}
            </button>
          </div>
        </>
      ) : (
        <>
          {/*
            The preview is for anyone with usable vision or a sighted helper.
            Nothing depends on seeing it: the spoken guidance and the tone carry
            the same information, which is why it is marked as decorative.
          */}
          <video
            ref={video}
            muted
            playsInline
            aria-hidden="true"
            className="w-full max-w-md rounded border border-[var(--line)] bg-black"
          />

          <p className="text-xl font-semibold" aria-hidden="true">
            {status === 'saving' ? m.capture.savingText : guidance}
          </p>

          <p>{m.capture.photographed(pageCount)}</p>

          {cropping && session.phase === 'between-pages' && (
            <CropHandles
              image={cropping.image}
              found={cropping.found}
              say={say}
              chime={() => tone.current?.chime()}
              onApply={(quad) => void recrop(quad)}
              onCancel={() => setCropping(null)}
              voice={listening}
              commandsRef={cropCommands}
            />
          )}

          <div className="flex flex-wrap gap-3">
            {answering && session.phase === 'choosing-mode' && (
              <>
                <ModeButton mode="single" onChoose={dispatch}>
                  {m.capture.onePage}
                </ModeButton>
                <ModeButton mode="document" onChoose={dispatch}>
                  {m.capture.severalPages}
                </ModeButton>
              </>
            )}

            {session.phase === 'choosing-count' && (
              <CountForm onChoose={(count) => dispatch({ type: 'setCount', count })} />
            )}

            {session.phase === 'between-pages' && !cropping && pageCount > 0 && (
              <button
                type="button"
                onClick={() => setCropping(lastShot.current)}
                className={secondary}
              >
                {m.capture.crop.open}
              </button>
            )}

            {session.phase === 'between-pages' && !cropping && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'next' })}
                className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
              >
                {m.capture.nextButton}
              </button>
            )}

            {(session.phase === 'framing' || (session.phase === 'between-pages' && !cropping)) && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'finish' })}
                className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
              >
                {m.capture.done}
              </button>
            )}

            <button
              type="button"
              onClick={() => dispatch({ type: 'repeat' })}
              className={secondary}
            >
              {m.capture.sayAgain}
            </button>
            <button type="button" onClick={() => setSound((on) => !on)} className={secondary}>
              {sound ? m.capture.toneOff : m.capture.toneOn}
            </button>
            {isListeningSupported() && (
              <button type="button" onClick={toggleListening} className={secondary}>
                {listening ? m.capture.voiceOff : m.capture.voiceOn}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                teardown();
                setStatus('idle');
                setSession(initialState(locale));
              }}
              className={secondary}
            >
              {m.common.cancel}
            </button>
          </div>
        </>
      )}

      <canvas ref={detectCanvas} width={DETECT_WIDTH} height={DETECT_HEIGHT} className="hidden" />
      <canvas ref={captureCanvas} className="hidden" />
    </div>
  );
}

/** The whole photograph a page was cut from, and where. */
interface LastShot {
  image: ImageData;
  /** The page's corners as found, in photograph pixels. */
  found: Quad;
  /** Which saved page it became. */
  index: number;
}

/** A straightened page as a JPEG. */
async function encode(canvas: HTMLCanvasElement, image: RgbaImage): Promise<Blob | null> {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  canvas.width = image.width;
  canvas.height = image.height;
  // Built through createImageData rather than the ImageData constructor: the
  // constructor requires a buffer the canvas owns, and copying into one the
  // context made avoids depending on which backing buffer we happen to hold.
  const output = context.createImageData(image.width, image.height);
  output.data.set(image.data);
  context.putImageData(output, 0, 0);
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

function ModeButton({
  mode,
  onChoose,
  children,
}: {
  mode: CaptureMode;
  onChoose: (event: { type: 'chooseMode'; mode: CaptureMode }) => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={() => onChoose({ type: 'chooseMode', mode })}
      className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
    >
      {children}
    </button>
  );
}

function CountForm({ onChoose }: { onChoose: (count: number | null) => void }) {
  const { m } = useLocale();
  const [value, setValue] = useState('');

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const count = Number(value);
        onChoose(Number.isFinite(count) && count > 0 ? count : null);
      }}
      className="flex flex-wrap items-end gap-3"
    >
      <div className="flex flex-col gap-1">
        <label htmlFor="page-count" className="font-semibold">
          {m.capture.howMany}
        </label>
        <input
          id="page-count"
          type="number"
          min={1}
          max={60}
          inputMode="numeric"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          className="w-32 rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-3 py-2"
        />
      </div>
      <button
        type="submit"
        className="rounded bg-[var(--accent)] px-4 py-3 font-semibold text-[var(--accent-ink)]"
      >
        {m.capture.useNumber}
      </button>
      <button type="button" onClick={() => onChoose(null)} className={secondary}>
        {m.capture.sayWhenDone}
      </button>
    </form>
  );
}

const secondary =
  'rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-4 py-3 font-semibold';
