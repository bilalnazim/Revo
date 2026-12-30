import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  initialState,
  interpret,
  parseCount,
  reduce,
  type SessionEvent,
  type SessionState,
} from './session.ts';

/** Play a sequence of events through the machine. */
function run(events: SessionEvent[], from: SessionState = initialState()): SessionState {
  return events.reduce(reduce, from);
}

const say = (text: string): SessionEvent => ({ type: 'said', text });

test('the session opens by asking what is being saved', () => {
  const state = initialState();
  assert.equal(state.phase, 'choosing-mode');
  assert.match(state.prompt, /one page on its own, or several pages as one document/i);
});

test('saying "page" goes straight to framing a single page', () => {
  const state = run([say('page')]);
  assert.equal(state.phase, 'framing');
  assert.equal(state.mode, 'single');
  assert.equal(state.expectedPages, 1);
});

test('saying "document" asks for a count, offering either way of finishing', () => {
  const state = run([say('document')]);
  assert.equal(state.phase, 'choosing-count');
  assert.match(state.prompt, /how many pages now, or just say done/i);
});

test('"several pages" is heard as a document, not as one page', () => {
  // The trap: "several pages" contains the word "page".
  const state = run([say('several pages')]);
  assert.equal(state.mode, 'document');
  assert.equal(state.phase, 'choosing-count');
});

test('a spoken page count ends the session on its own', () => {
  let state = run([say('document'), say('three pages')]);
  assert.equal(state.expectedPages, 3);
  assert.equal(state.phase, 'framing');

  state = reduce(state, { type: 'pageCaptured' });
  assert.match(state.prompt, /page 1 is saved, 2 to go/i);

  state = run([say('next'), { type: 'pageCaptured' }], state);
  assert.match(state.prompt, /1 to go/);

  // The third page finishes it: having said how many, the user should not also
  // have to say done.
  state = run([say('next'), { type: 'pageCaptured' }], state);
  assert.equal(state.phase, 'finished');
  assert.equal(state.pagesCaptured, 3);
});

test('saying done instead of a count leaves the session open-ended', () => {
  let state = run([say('document'), say('done')]);
  assert.equal(state.expectedPages, null);
  assert.equal(state.phase, 'framing');
  assert.match(state.prompt, /until you say done/i);

  state = reduce(state, { type: 'pageCaptured' });
  assert.match(state.prompt, /next page, or done\?/i);
  assert.equal(state.phase, 'between-pages');

  state = run([say('next page'), { type: 'pageCaptured' }, say('done')], state);
  assert.equal(state.phase, 'finished');
  assert.equal(state.pagesCaptured, 2);
});

test('saying done before photographing anything saves nothing', () => {
  const state = run([say('document'), say('done'), say('done')]);
  assert.equal(state.phase, 'cancelled');
  assert.match(state.prompt, /No pages were photographed/i);
});

test('a single page finishes itself after one capture', () => {
  const state = run([say('page'), { type: 'pageCaptured' }]);
  assert.equal(state.phase, 'finished');
  assert.equal(state.pagesCaptured, 1);
  assert.match(state.prompt, /1 page photographed/i);
});

test('something unintelligible re-asks rather than guessing', () => {
  const state = run([say('mmm hello there')]);
  assert.equal(state.phase, 'choosing-mode');
  assert.match(state.prompt, /did not catch that/i);
  assert.match(state.prompt, /Say page .* or say document/i);
});

test('asking for a repeat restates the question without changing anything', () => {
  const before = run([say('document')]);
  const after = reduce(before, say('say again'));
  assert.equal(after.phase, before.phase);
  assert.match(after.prompt, /how many pages/i);
});

test('cancel works at any point', () => {
  for (const state of [
    initialState(),
    run([say('document')]),
    run([say('page')]),
  ]) {
    assert.equal(reduce(state, say('cancel')).phase, 'cancelled');
  }
});

test('buttons produce the same result as speech', () => {
  // Every spoken step has a button equivalent; they must not diverge.
  const spoken = run([say('document'), say('four')]);
  const pressed = run([
    { type: 'chooseMode', mode: 'document' },
    { type: 'setCount', count: 4 },
  ]);

  assert.equal(spoken.phase, pressed.phase);
  assert.equal(spoken.expectedPages, pressed.expectedPages);
  assert.equal(spoken.mode, pressed.mode);
});

test('a wildly large count is clamped rather than accepted', () => {
  const state = run([say('document'), { type: 'setCount', count: 5000 }]);
  assert.equal(state.expectedPages, 60);
});

test('counts are understood as digits and as words', () => {
  assert.equal(parseCount('5'), 5);
  assert.equal(parseCount('five'), 5);
  assert.equal(parseCount('about five pages i think'), 5);
  assert.equal(parseCount('twelve'), 12);
  assert.equal(parseCount('twenty five'), 25);
  assert.equal(parseCount('twenty'), 20);
  assert.equal(parseCount('no idea'), null);
  assert.equal(parseCount('900'), null);
});

test('"done" while framing finishes, but while counting means open-ended', () => {
  assert.deepEqual(interpret('done', 'framing'), { type: 'finish' });
  assert.deepEqual(interpret('done', 'choosing-count'), { type: 'setCount', count: null });
});

test('framing ignores speech that is not an instruction', () => {
  // Someone reading the page aloud to themselves must not end the session.
  assert.equal(interpret('the quick brown fox', 'framing'), null);
});

test('after a page is saved, nothing more is photographed until the user says next', () => {
  // Regression: carrying straight on re-photographed the page still under the
  // camera before it could be turned.
  let state = run([say('document'), say('done'), { type: 'pageCaptured' }]);
  assert.equal(state.phase, 'between-pages');

  // A frame that arrives while waiting is ignored.
  state = reduce(state, { type: 'pageCaptured' });
  assert.equal(state.pagesCaptured, 1);

  state = reduce(state, say('next'));
  assert.equal(state.phase, 'framing');
  assert.match(state.prompt, /all four corners/i);
});

test('between pages, done finishes and the buttons do the same as speech', () => {
  const spoken = run([say('document'), say('done'), { type: 'pageCaptured' }, say("that's all")]);
  const pressed = run([say('document'), say('done'), { type: 'pageCaptured' }, { type: 'finish' }]);
  assert.equal(spoken.phase, 'finished');
  assert.deepEqual(spoken, pressed);
});

test('Korean: 다음 moves on and 끝 finishes', () => {
  let state = run([say('문서'), say('끝'), { type: 'pageCaptured' }], initialState('ko'));
  assert.equal(state.phase, 'between-pages');
  state = reduce(state, say('다음 장'));
  assert.equal(state.phase, 'framing');
  state = run([{ type: 'pageCaptured' }, say('끝')], state);
  assert.equal(state.phase, 'finished');
});

test('a page saved without sharp text says so', () => {
  const state = run([say('page'), { type: 'pageCaptured', unclear: true }]);
  assert.equal(state.phase, 'finished');
  assert.match(state.prompt, /may be hard to read/i);
});

test('the first framing instruction asks for all four corners', () => {
  assert.match(run([say('page')]).prompt, /all four corners/i);
  assert.match(run([say('document'), say('three')]).prompt, /all four corners/i);
});
