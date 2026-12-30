/**
 * Speech output, behind a swappable interface.
 *
 * Build spec section 5 requires the provider be replaceable without touching
 * application code. A cloud neural voice returns audio to play, while the
 * browser's own synthesiser speaks directly; both fit this shape, because it
 * describes only what the caller needs -- start, stop, and know when a passage
 * has finished so the next one can begin.
 *
 * One rule this interface exists to protect, worth stating where it cannot be
 * missed: spoken content NEVER goes through an ARIA live region. A user running
 * NVDA or VoiceOver would hear the document twice, in two voices, slightly out
 * of step. Live regions carry state -- "Playing", "Paragraph 4 of 52" -- and
 * this interface carries content. See components/a11y/Announcer.tsx.
 */

import type { ProviderDisclosure } from '../documents/types.ts';

export type SpeechOutcome = 'completed' | 'cancelled';

export interface SpeechVoice {
  id: string;
  label: string;
  lang: string;
}

export interface SpeechRequest {
  text: string;
  /** BCP-47, taken from the block being read, so a Korean passage gets a Korean voice. */
  lang: string;
  /** 1 is the voice's natural pace. Practised screen reader users often sit far above it. */
  rate: number;
  voiceId?: string;
}

export interface SpeechProvider {
  readonly id: string;
  readonly disclosure: ProviderDisclosure;
  /** False when the environment cannot speak at all, so the UI can say so plainly. */
  isAvailable(): boolean;
  voicesFor(lang: string): Promise<SpeechVoice[]>;
  /**
   * Resolves once the passage has been spoken, or immediately with 'cancelled'
   * if interrupted. Rejects only on genuine failure, which the caller must
   * announce rather than swallow.
   */
  speak(request: SpeechRequest): Promise<SpeechOutcome>;
  pause(): void;
  resume(): void;
  cancel(): void;
}
