import { test } from 'node:test';
import assert from 'node:assert/strict';

import { beepIntervalMs, pitchHz } from './tone.ts';

test('beeps quicken as the framing improves', () => {
  // Inverted from a reversing sensor: faster means better, not worse.
  const poor = beepIntervalMs(0);
  const middling = beepIntervalMs(0.5);
  const good = beepIntervalMs(0.95);

  assert.ok(poor > middling, `${poor} should be slower than ${middling}`);
  assert.ok(middling > good, `${middling} should be slower than ${good}`);
});

test('the beep rate stays within a usable range', () => {
  // Slow enough not to nag, fast enough to feel continuous as it locks on.
  assert.ok(beepIntervalMs(0) <= 700);
  assert.ok(beepIntervalMs(1) >= 90);
});

test('scores outside 0 to 1 are clamped rather than extrapolated', () => {
  assert.equal(beepIntervalMs(-5), beepIntervalMs(0));
  assert.equal(beepIntervalMs(5), beepIntervalMs(1));
  assert.equal(pitchHz(-5), pitchHz(0));
  assert.equal(pitchHz(5), pitchHz(1));
});

test('pitch rises with the score and never leaves the scale', () => {
  const low = pitchHz(0);
  const high = pitchHz(1);
  assert.ok(high > low);

  // Every pitch is a note of the pentatonic scale, so no two beeps clash.
  const scale = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5];
  for (let score = 0; score <= 1; score += 0.05) {
    assert.ok(scale.includes(pitchHz(score)), `${pitchHz(score)} is not in the scale`);
  }
});

test('pitch never falls as the score rises', () => {
  let previous = 0;
  for (let score = 0; score <= 1; score += 0.02) {
    const pitch = pitchHz(score);
    assert.ok(pitch >= previous, `pitch dropped at score ${score}`);
    previous = pitch;
  }
});

test('the saved chime rises, and stays in the same scale as the beeps', async () => {
  const { CHIME_NOTES, pitchHz } = await import('./tone.ts');
  assert.ok(CHIME_NOTES.every((note, i) => i === 0 || note > CHIME_NOTES[i - 1]));
  const scale = new Set([0, 0.2, 0.4, 0.6, 0.8, 1].map(pitchHz));
  // Each chime note is a scale note or that note an octave up.
  assert.ok(CHIME_NOTES.every((note) => [...scale].some((s) => Math.abs(note - s) < 1 || Math.abs(note - s * 2) < 1)));
});
