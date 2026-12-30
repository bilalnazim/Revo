
import { useEffect, useRef, useState } from 'react';

import { useLocale } from '@/lib/i18n/client';
import {
  BIG_STEP,
  CORNERS,
  STEP,
  VOICE_STEPS,
  adviseCorner,
  cornersOnPage,
  describeCorner,
  moveCorner,
  placeCorner,
  type CropCommand,
  type MoveResult,
} from '@/lib/capture/crop';
import type { FrameSize, Quad } from '@/lib/capture/geometry';

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/**
 * The last photograph with its four corners as handles.
 *
 * Every handle is a real button: reachable by Tab, moved with the arrow keys,
 * named with where it is and which way the page corner lies, so the whole
 * thing works by ear. Dragging works too, for anyone who can see it. Each move
 * is said aloud once the corner settles, and a chime marks a corner arriving
 * on the page corner, as it marks a page being lined up in the camera.
 */
export function CropHandles({
  image,
  found,
  say,
  chime,
  onApply,
  onCancel,
  voice,
  commandsRef,
}: {
  /** The whole photograph the page was cut from. */
  image: ImageData;
  /** The page's corners as the camera found them, in photograph pixels. */
  found: Quad;
  say: (text: string, force?: boolean) => void;
  chime: () => void;
  onApply: (quad: Quad) => void;
  onCancel: () => void;
  /** Whether voice commands are listening, so the opening says they can be used here. */
  voice: boolean;
  /** Filled in with the handler for spoken crop commands, for the listener to call. */
  commandsRef: React.RefObject<((command: CropCommand) => void) | null>;
}) {
  const { m } = useLocale();
  const words = m.capture.crop;
  const frame: FrameSize = { width: image.width, height: image.height };

  const [quad, setQuad] = useState<Quad>(found);
  const canvas = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const dragging = useRef<number | null>(null);
  const firstHandle = useRef<HTMLButtonElement>(null);
  const handles = useRef<(HTMLButtonElement | null)[]>([]);
  /** The corner spoken commands move: the one last chosen by voice, focus or touch. */
  const selected = useRef(0);
  /** Set while focus is put on the first handle, so its own announcement does not cut the summary off. */
  const quietFocus = useRef(false);

  useEffect(() => {
    const context = canvas.current?.getContext('2d');
    if (context) context.putImageData(image, 0, 0);
  }, [image]);

  // Opening: say how many corners are on the page, and put the keyboard on the
  // first handle so the arrow keys work at once.
  useEffect(() => {
    quietFocus.current = true;
    firstHandle.current?.focus();
    quietFocus.current = false;
    // One sentence: the summary, then the corner the keyboard is now on.
    const hint = voice ? ` ${words.voiceHint}` : '';
    say(`${words.opened(cornersOnPage(found, found, frame))}${hint} ${describeCorner(found, 0, found, frame, m)}`, true);
    // Once, when the handles open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Apply a move, and say what came of it. */
  function settle(index: number, result: MoveResult, before: Quad) {
    if (!result.ok) {
      say(`${words.crossed} ${describeCorner(before, index, found, frame, m)}`, true);
      return;
    }
    setQuad(result.quad);
    const wasOn = adviseCorner(before[index], found[index], frame).kind === 'on-corner';
    const isOn = adviseCorner(result.quad[index], found[index], frame).kind === 'on-corner';
    if (isOn && !wasOn) chime();
    const edge = result.clamped ? ` ${words.atEdge}` : '';
    say(describeCorner(result.quad, index, found, frame, m) + edge, true);
  }

  function onKey(index: number, event: React.KeyboardEvent) {
    const arrow = ARROWS[event.key];
    if (!arrow) return;
    event.preventDefault();
    const step = event.shiftKey ? BIG_STEP : STEP;
    settle(
      index,
      moveCorner(quad, index, arrow[0] * step * frame.width, arrow[1] * step * frame.height, frame),
      quad,
    );
  }

  function reset() {
    setQuad(found);
    say(words.resetDone, true);
  }

  function cancel() {
    say(words.unchanged, true);
    onCancel();
  }

  /** Focus a handle without its own announcement, so the sentence said next is the only one. */
  function choose(index: number) {
    selected.current = index;
    quietFocus.current = true;
    handles.current[index]?.focus();
    quietFocus.current = false;
  }

  /**
   * A spoken command. Everything the keyboard and a finger can do, by voice:
   * pick a corner, move it, put it on the page corner, hear where it is, and
   * the three buttons. Each answer is the same sentence the keyboard gets.
   */
  function run(command: CropCommand) {
    switch (command.type) {
      case 'select':
        choose(command.corner);
        say(`${words.chosen(words.corner[CORNERS[command.corner]])} ${describeCorner(quad, command.corner, found, frame, m)}`, true);
        return;
      case 'move': {
        const index = command.corner ?? selected.current;
        choose(index);
        const step = VOICE_STEPS[command.size];
        settle(index, moveCorner(quad, index, command.dx * step * frame.width, command.dy * step * frame.height, frame), quad);
        return;
      }
      case 'snap': {
        const index = command.corner ?? selected.current;
        choose(index);
        settle(index, placeCorner(quad, index, found[index], frame), quad);
        return;
      }
      case 'where': {
        const index = command.corner ?? selected.current;
        choose(index);
        say(describeCorner(quad, index, found, frame, m), true);
        return;
      }
      case 'apply':
        onApply(quad);
        return;
      case 'reset':
        reset();
        return;
      case 'cancel':
        cancel();
        return;
    }
  }

  // The listener lives in the capture screen; it reaches this screen's latest
  // corners through the handler left here after every render.
  useEffect(() => {
    commandsRef.current = run;
    return () => {
      commandsRef.current = null;
    };
  });

  /** A pointer position as photograph pixels. */
  function toFrame(event: React.PointerEvent) {
    const box = area.current!.getBoundingClientRect();
    return {
      x: ((event.clientX - box.left) / box.width) * frame.width,
      y: ((event.clientY - box.top) / box.height) * frame.height,
    };
  }

  const dragStart = useRef<Quad>(found);

  function onPointerDown(index: number, event: React.PointerEvent<HTMLButtonElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = index;
    selected.current = index;
    dragStart.current = quad;
  }

  function onPointerMove(index: number, event: React.PointerEvent) {
    if (dragging.current !== index) return;
    const result = placeCorner(quad, index, toFrame(event), frame);
    // Silent while moving: a sentence per pixel would be noise. Said on release.
    if (result.ok) setQuad(result.quad);
  }

  function onPointerUp(index: number, event: React.PointerEvent) {
    if (dragging.current !== index) return;
    dragging.current = null;
    const result = placeCorner(quad, index, toFrame(event), frame);
    // Released past another corner: the handle stayed at the last place it
    // could be, and that is said, with why it stopped.
    if (!result.ok) {
      say(`${words.stopped} ${describeCorner(quad, index, found, frame, m)}`, true);
      return;
    }
    settle(index, result, dragStart.current);
  }

  const points = quad.map((p) => `${p.x},${p.y}`).join(' ');

  return (
    <section aria-labelledby="crop-heading" className="flex flex-col gap-4">
      <h2 id="crop-heading" className="text-xl font-semibold">
        {words.heading}
      </h2>
      <p id="crop-help">{words.help}</p>

      <div
        ref={area}
        className="relative w-full max-w-md touch-none select-none"
        style={{ aspectRatio: `${frame.width} / ${frame.height}` }}
      >
        <canvas
          ref={canvas}
          width={frame.width}
          height={frame.height}
          aria-hidden="true"
          className="absolute inset-0 h-full w-full rounded border border-[var(--line)] bg-black"
        />
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${frame.width} ${frame.height}`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 h-full w-full"
        >
          <polygon
            points={points}
            fill="none"
            stroke="var(--accent)"
            strokeWidth={Math.max(2, frame.width / 200)}
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {quad.map((p, index) => (
          <button
            key={CORNERS[index]}
            ref={(element) => {
              handles.current[index] = element;
              if (index === 0) firstHandle.current = element;
            }}
            type="button"
            data-corner={CORNERS[index]}
            aria-label={describeCorner(quad, index, found, frame, m)}
            aria-describedby="crop-help"
            onKeyDown={(event) => onKey(index, event)}
            onFocus={() => {
              selected.current = index;
              if (!quietFocus.current) say(describeCorner(quad, index, found, frame, m), true);
            }}
            onPointerDown={(event) => onPointerDown(index, event)}
            onPointerMove={(event) => onPointerMove(index, event)}
            onPointerUp={(event) => onPointerUp(index, event)}
            className="absolute flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 cursor-grab items-center justify-center rounded-full border-4 border-[var(--accent)] bg-transparent shadow-[0_0_0_2px_var(--paper)] focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] active:cursor-grabbing"
            style={{ left: `${(p.x / frame.width) * 100}%`, top: `${(p.y / frame.height) * 100}%` }}
          >
            {/* A hollow ring, so the corner being placed stays visible; the dot marks the exact point. */}
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[var(--accent)] shadow-[0_0_0_2px_var(--paper)]" />
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => onApply(quad)}
          className="rounded bg-[var(--accent)] px-5 py-3 font-semibold text-[var(--accent-ink)]"
        >
          {words.apply}
        </button>
        <button
          type="button"
          onClick={reset}
          className={secondary}
        >
          {words.reset}
        </button>
        <button
          type="button"
          onClick={cancel}
          className={secondary}
        >
          {words.cancel}
        </button>
      </div>
    </section>
  );
}

const secondary =
  'rounded border border-[var(--line)] bg-[var(--paper-sunk)] px-4 py-3 font-semibold';
