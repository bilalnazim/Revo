/**
 * A tone that tracks how well the page is framed.
 *
 * Speech is too slow to steer by. An instruction takes a second or two to say,
 * by which time the phone has moved; what a fine adjustment needs is something
 * that responds immediately. So the words say what to do, and this says whether
 * it is working -- beeping faster as the framing improves, and settling into one
 * held note when it is good enough to photograph.
 *
 * The reference is a reversing sensor, but inverted: quickening means better,
 * not worse. And it is built to be pleasant rather than alarming, because
 * someone may sit with it for a minute at a time:
 *
 *   - A sine wave, gently enveloped. No clicks at the edges of a beep, which is
 *     what makes a tone read as an alert.
 *   - Pitches from a major pentatonic scale, so consecutive beeps are always
 *     consonant with each other and the rise sounds like progress rather than
 *     an alarm climbing.
 *   - A quiet, softly filtered voice that sits under speech rather than
 *     competing with it, and ducks further while anything is being said.
 */

/** C5, D5, E5, G5, A5, C6 -- a major pentatonic, so any two notes agree. */
const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];

/**
 * The "page saved" chime: a rising arpeggio from the same scale, so it agrees
 * with the beeps, but shaped as a figure rather than a pulse -- it should be
 * unmistakably the sound of success, not one more framing beep.
 */
export const CHIME_NOTES = [783.99, 1046.5, 1318.51];
const CHIME_STEP_S = 0.11;

const SLOWEST_MS = 620;
const FASTEST_MS = 110;

/** How often to beep at a given framing score, 0 to 1. */
export function beepIntervalMs(score: number): number {
  const clamped = Math.min(Math.max(score, 0), 1);
  // Eased so the quickening is most noticeable near the top, where the user is
  // making small adjustments and needs the finest feedback.
  const eased = clamped ** 1.5;
  return Math.round(SLOWEST_MS - (SLOWEST_MS - FASTEST_MS) * eased);
}

/** Pitch for a given framing score, stepped through the scale. */
export function pitchHz(score: number): number {
  const clamped = Math.min(Math.max(score, 0), 1);
  const step = Math.min(SCALE.length - 1, Math.floor(clamped * SCALE.length));
  return SCALE[step];
}

/**
 * Owns a single Web Audio graph for the life of a capture session. Created
 * lazily on a user gesture, because browsers refuse to start audio otherwise.
 */
export class FramingTone {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private held: { oscillator: OscillatorNode; gain: GainNode } | null = null;
  private ducked = false;

  /** Must be called from a click or tap, or the browser will not allow audio. */
  start(): void {
    if (this.context) return;

    type WithWebkit = typeof globalThis & { webkitAudioContext?: typeof AudioContext };
    const Ctor = window.AudioContext ?? (globalThis as WithWebkit).webkitAudioContext;
    if (!Ctor) return;

    this.context = new Ctor();
    this.master = this.context.createGain();
    this.master.gain.value = 0.12;

    // Rolls off the top so the sine never sounds thin or piercing.
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 2200;

    this.master.connect(filter);
    filter.connect(this.context.destination);
  }

  /** Quieten while speech is playing, so the words stay easy to follow. */
  setDucked(ducked: boolean): void {
    this.ducked = ducked;
    if (this.master && this.context) {
      this.master.gain.setTargetAtTime(ducked ? 0.04 : 0.12, this.context.currentTime, 0.05);
    }
  }

  /**
   * Report the current framing. Below `ready`, beeps at a rate set by `score`;
   * at `ready`, holds one note so the user knows to stop moving.
   */
  update(score: number, ready: boolean): void {
    if (!this.context) return;

    if (ready) {
      this.stopBeeping();
      this.hold();
      return;
    }

    this.release();
    this.scheduleBeeps(score);
  }

  /** Quiet, with no beeping, while nothing is being framed (between pages). */
  silence(): void {
    this.stopBeeping();
    this.release();
  }

  /** The page was photographed and its text looks readable. */
  chime(): void {
    this.silence();
    if (!this.context || !this.master) return;

    const start = this.context.currentTime + 0.02;
    CHIME_NOTES.forEach((frequency, i) => {
      if (!this.context || !this.master) return;
      const at = start + i * CHIME_STEP_S;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();

      oscillator.type = 'sine';
      oscillator.frequency.value = frequency;

      // The last note rings on a little, so the figure lands rather than stops.
      const length = i === CHIME_NOTES.length - 1 ? 0.6 : 0.22;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(1.2, at + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);

      oscillator.connect(gain);
      gain.connect(this.master);
      oscillator.start(at);
      oscillator.stop(at + length + 0.02);
    });
  }

  stop(): void {
    this.stopBeeping();
    this.release();
    void this.context?.close();
    this.context = null;
    this.master = null;
  }

  private scheduleBeeps(score: number): void {
    const interval = beepIntervalMs(score);
    if (this.timer) return; // Already running; the next tick picks up the new rate.

    const tick = () => {
      this.blip(pitchHz(score));
      this.timer = setTimeout(tick, beepIntervalMs(score));
    };

    this.timer = setTimeout(tick, interval);
  }

  private stopBeeping(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  /** One soft blip: quick fade in, slower fade out, never a hard edge. */
  private blip(frequency: number): void {
    if (!this.context || !this.master) return;

    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.value = frequency;

    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);

    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);
    oscillator.stop(now + 0.15);
  }

  /** The held note that means "stop moving". */
  private hold(): void {
    if (!this.context || !this.master || this.held) return;

    const now = this.context.currentTime;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();

    oscillator.type = 'sine';
    oscillator.frequency.value = SCALE[SCALE.length - 1];

    // Eased in rather than switched on, so the change from beeping to holding
    // sounds like arriving rather than like a fault.
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.8, now + 0.06);

    oscillator.connect(gain);
    gain.connect(this.master);
    oscillator.start(now);

    this.held = { oscillator, gain };
  }

  private release(): void {
    if (!this.context || !this.held) return;

    const { oscillator, gain } = this.held;
    const now = this.context.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0, now + 0.05);
    oscillator.stop(now + 0.07);

    this.held = null;
  }

  get isDucked(): boolean {
    return this.ducked;
  }
}
