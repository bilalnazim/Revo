/**
 * The simple aggregate view spec section 7 asks for: how many chose each
 * option, the average on each scale, and the free text as written.
 *
 * Counts are keyed by option value, which is language-independent; the page
 * that shows them turns values into labels in whichever language it is in.
 */

import { SCALE_POINTS, type Question } from './questions.ts';
import type { StoredResponse } from './csv.ts';

export interface OptionCount {
  option: string;
  count: number;
}

export type QuestionSummary =
  | { id: string; kind: 'choice' | 'multi'; answered: number; counts: OptionCount[] }
  | { id: string; kind: 'scale'; answered: number; counts: OptionCount[]; mean: number | null }
  | { id: string; kind: 'text'; answered: number; texts: string[] };

export function summarise(questions: Question[], responses: StoredResponse[]): QuestionSummary[] {
  return questions.map((q) => {
    const given = responses.map((r) => r.answers[q.id]).filter((a) => a !== undefined);

    switch (q.kind) {
      case 'choice':
      case 'multi': {
        const tally = new Map(q.options.map((o) => [o.value, 0]));
        for (const a of given) {
          for (const v of Array.isArray(a) ? a : [a]) tally.set(v, (tally.get(v) ?? 0) + 1);
        }
        return {
          id: q.id,
          kind: q.kind,
          answered: given.length,
          counts: q.options.map((o) => ({ option: o.value, count: tally.get(o.value) ?? 0 })),
        };
      }

      case 'scale': {
        const points = given.map(Number);
        const counts = SCALE_POINTS.map((p) => ({
          option: String(p),
          count: points.filter((x) => x === p).length,
        }));
        const mean =
          points.length === 0
            ? null
            : Math.round((points.reduce((s, x) => s + x, 0) / points.length) * 100) / 100;
        return { id: q.id, kind: 'scale', answered: given.length, counts, mean };
      }

      case 'text':
        return {
          id: q.id,
          kind: 'text',
          answered: given.length,
          texts: given.map((a) => (Array.isArray(a) ? a.join('\n') : a)),
        };
    }
  });
}
