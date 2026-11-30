import test from 'node:test';
import assert from 'node:assert/strict';
import { TRANSITIONS, canTransition, assertTransition } from '../src/domain/bookingStateMachine.js';

const STATES = ['pending', 'paid', 'cancelled', 'refunded', 'checked_in'];

const ALLOWED = [
  ['pending', 'paid'],
  ['pending', 'cancelled'],
  ['paid', 'checked_in'],
  ['paid', 'refunded'],
  ['paid', 'cancelled'],
];

function code(fn) {
  try { fn(); } catch (e) { return e.code; }
  return null;
}

test('every allowed move is accepted', () => {
  for (const [from, to] of ALLOWED) {
    assert.equal(canTransition(from, to), true, `${from} -> ${to}`);
    assert.equal(code(() => assertTransition(from, to)), null);
  }
});

test('every other move is refused with INVALID_TRANSITION', () => {
  for (const from of STATES) {
    for (const to of STATES) {
      const isAllowed = ALLOWED.some(([a, b]) => a === from && b === to);
      if (isAllowed) continue;
      assert.equal(canTransition(from, to), false, `${from} -> ${to}`);
      assert.equal(code(() => assertTransition(from, to)), 'INVALID_TRANSITION', `${from} -> ${to}`);
    }
  }
});

test('cancelled, refunded and checked_in are final: nothing leaves them', () => {
  for (const state of ['cancelled', 'refunded', 'checked_in']) {
    assert.deepEqual(TRANSITIONS[state], []);
  }
});

test('paying a cancelled booking is refused', () => {
  assert.equal(code(() => assertTransition('cancelled', 'paid')), 'INVALID_TRANSITION');
});

test('an unknown state gives INVALID_STATE', () => {
  assert.equal(code(() => assertTransition('banana', 'paid')), 'INVALID_STATE');
  assert.equal(canTransition('banana', 'paid'), false);
});
