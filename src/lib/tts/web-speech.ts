/**
 * Speech via the browser's own synthesiser.
 *
 * Chosen as the v1 default deliberately, not as a placeholder. For this
 * audience it beats a cloud neural voice on every criterion in build spec
 * section 5 and on section 6 besides:
 *
 *   - Quality: it is the voice the user already has configured, at the pace
 *     they already read at. Practised screen reader users listen far faster
 *     than a neural voice's natural pace, and value predictability over warmth.
 *   - Cost: nothing, at any volume.
 *   - Latency: speech starts immediately, with no network round trip.
 *   - Privacy: document text never leaves the device.
 *
 * The tradeoff is real and belongs in the record: voice quality and Korean
 * availability depend on the user's operating system, and a partner
 * organisation may prefer a consistent neural voice. That is a provider swap,
 * not a rewrite -- see tts/types.ts.
 */

import type { ProviderDisclosure } from '../documents/types.ts';
import type {
  SpeechOutcome,
  SpeechProvider,
  SpeechRequest,
  SpeechVoice,
} from './types.ts';

/** Chrome truncates utterances longer than roughly fifteen seconds of speech. */
const MAX_CHUNK_CHARS = 180;

/** Chrome also stalls mid-passage; nudging resume() keeps long paragraphs going. */
const WATCHDOG_MS = 5000;

export class WebSpeechProvider implements SpeechProvider {
  readonly id = 'web-speech';

  readonly disclosure: ProviderDisclosure = {
    id: 'web-speech',
    displayName: "Your device's built-in speech",
    receivesDocumentContent: true,
    processingLocation: 'device',
  };

  /** Incremented by cancel(), so utterances already in flight resolve as cancelled. */
  private generation = 0;
  private intentionallyPaused = false;
  private watchdog: ReturnType<typeof setInterval> | null = null;

  isAvailable(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  async voicesFor(lang: string): Promise<SpeechVoice[]> {
    const voices = await this.allVoices();
    const prefix = lang.split('-')[0].toLowerCase();
    return voices
      .filter((v) => v.lang.toLowerCase().startsWith(prefix))
      .map((v) => ({ id: v.voiceURI, label: v.name, lang: v.lang }));
  }

  async speak(request: SpeechRequest): Promise<SpeechOutcome> {
    if (!this.isAvailable()) {
      throw new Error('This browser cannot speak text.');
    }

    // A previous passage may still be winding down; start from a clean state
    // without bumping the generation, which would cancel this call too.
    window.speechSynthesis.cancel();
    this.intentionallyPaused = false;

    const generation = ++this.generation;
    const voice = request.voiceId
      ? (await this.allVoices()).find((v) => v.voiceURI === request.voiceId)
      : undefined;

    this.startWatchdog();
    try {
      for (const chunk of chunkForSpeech(request.text)) {
        const outcome = await this.speakChunk(chunk, request, voice, generation);
        if (outcome === 'cancelled') return 'cancelled';
      }
      return generation === this.generation ? 'completed' : 'cancelled';
    } finally {
      this.stopWatchdog();
    }
  }

  pause(): void {
    if (!this.isAvailable()) return;
    this.intentionallyPaused = true;
    window.speechSynthesis.pause();
  }

  resume(): void {
    if (!this.isAvailable()) return;
    this.intentionallyPaused = false;
    window.speechSynthesis.resume();
  }

  cancel(): void {
    if (!this.isAvailable()) return;
    this.generation++;
    this.intentionallyPaused = false;
    window.speechSynthesis.cancel();
    this.stopWatchdog();
  }

  private speakChunk(
    chunk: string,
    request: SpeechRequest,
    voice: SpeechSynthesisVoice | undefined,
    generation: number,
  ): Promise<SpeechOutcome> {
    return new Promise<SpeechOutcome>((resolve, reject) => {
      if (generation !== this.generation) return resolve('cancelled');

      const utterance = new SpeechSynthesisUtterance(chunk);
      utterance.lang = request.lang;
      utterance.rate = Math.min(Math.max(request.rate, 0.5), 4);
      if (voice) utterance.voice = voice;

      utterance.onend = () =>
        resolve(generation === this.generation ? 'completed' : 'cancelled');

      utterance.onerror = (event) => {
        const interrupted =
          event.error === 'interrupted' || event.error === 'canceled';
        if (interrupted || generation !== this.generation) resolve('cancelled');
        else reject(new Error(`Speech failed: ${event.error}`));
      };

      window.speechSynthesis.speak(utterance);
    });
  }

  /**
   * Which of these languages this device cannot speak: the languages for which
   * no voice is installed, as base codes ("ko"). Empty when the browser lists
   * no voices at all, because then nothing can be concluded -- some browsers
   * report none until the first utterance -- and a warning would be noise.
   */
  async missingVoices(langs: string[]): Promise<string[]> {
    const voices = await this.allVoices();
    if (voices.length === 0) return [];

    const installed = new Set(voices.map((v) => v.lang.split('-')[0].toLowerCase()));
    const wanted = new Set(langs.map((l) => l.split('-')[0].toLowerCase()).filter(Boolean));
    return [...wanted].filter((l) => !installed.has(l));
  }

  /**
   * Voices load asynchronously in most browsers and getVoices() is empty until
   * they do, so wait for the event rather than returning an empty list.
   */
  private allVoices(): Promise<SpeechSynthesisVoice[]> {
    if (!this.isAvailable()) return Promise.resolve([]);

    const immediate = window.speechSynthesis.getVoices();
    if (immediate.length > 0) return Promise.resolve(immediate);

    return new Promise((resolve) => {
      const timeout = setTimeout(() => finish(), 1500);
      const finish = () => {
        clearTimeout(timeout);
        window.speechSynthesis.removeEventListener('voiceschanged', finish);
        resolve(window.speechSynthesis.getVoices());
      };
      window.speechSynthesis.addEventListener('voiceschanged', finish);
    });
  }

  private startWatchdog(): void {
    this.stopWatchdog();
    this.watchdog = setInterval(() => {
      const synth = window.speechSynthesis;
      if (synth.speaking && !this.intentionallyPaused && synth.paused) {
        synth.resume();
      }
    }, WATCHDOG_MS);
  }

  private stopWatchdog(): void {
    if (this.watchdog !== null) {
      clearInterval(this.watchdog);
      this.watchdog = null;
    }
  }
}

/**
 * Split a passage at sentence boundaries, keeping chunks short enough to avoid
 * the truncation bug. Splitting on sentences rather than a character count
 * keeps the pauses where a listener expects them.
 */
export function chunkForSpeech(text: string, limit = MAX_CHUNK_CHARS): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  if (trimmed.length <= limit) return [trimmed];

  // Keep the terminator with the sentence it ends. Covers full-width stops used
  // in Korean and Japanese alongside ASCII punctuation.
  const sentences = trimmed.match(/[^.!?。！？]+[.!?。！？]+\s*|[^.!?。！？]+$/g) ?? [trimmed];

  const chunks: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    for (const piece of sentence.length > limit ? splitLongRun(sentence, limit) : [sentence]) {
      if (current.length + piece.length > limit && current.length > 0) {
        chunks.push(current.trim());
        current = piece;
      } else {
        current += piece;
      }
    }
  }

  if (current.trim().length > 0) chunks.push(current.trim());
  return chunks;
}

/** A sentence longer than the limit is broken at word gaps, then hard if need be. */
function splitLongRun(text: string, limit: number): string[] {
  const words = text.split(/(\s+)/);
  const out: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > limit) {
      if (current) out.push(current);
      for (let i = 0; i < word.length; i += limit) out.push(word.slice(i, i + limit));
      current = '';
    } else if (current.length + word.length > limit) {
      out.push(current);
      current = word;
    } else {
      current += word;
    }
  }

  if (current) out.push(current);
  return out;
}
