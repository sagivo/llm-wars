// Rules, model boundaries, and the two recorded Haiku fixtures. No provider calls.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
const require = createRequire(import.meta.url);
const C = require('../js/crownball.js');
const tapes = require('../js/tape.js');

const a = { call:'low', entry:'middle', pass:'high', shot:'low', chip:'none', chirp:'Are you ready?', key:'Private intent' };
const d = { press:'low', trap:'middle', keeper:'high', chirp:'Always.', key:'Private read' };
const play = (attack, defense) => C.resolve(C.start(), { ...a, ...attack }, { ...d, ...defense }).plays[0];

test('each read strips a charge; a stopped drive has no keeper contest', () => {
  assert.equal(play().points, 2);
  assert.equal(play({}, { trap:'high' }).points, 1);
  const stopped = play({}, { press:'middle', trap:'high', keeper:'low' });
  assert.ok(stopped.stopped && !stopped.save && !stopped.points);
  assert.ok(play({}, { keeper:'low' }).save);
});

test('Ghost only cancels the first field read, never a save', () => {
  const ghost = { chip:'ghost' };
  assert.equal(play(ghost, { trap:'high' }).points, 2);
  assert.equal(play(ghost, { press:'middle', trap:'high' }).points, 1);
  assert.equal(play(ghost, { keeper:'low' }).points, 0);
});

test('Surge has no partial payout and does not score after a stop', () => {
  const surge = { chip:'surge' };
  assert.equal(play(surge).points, 3);
  assert.equal(play(surge, { press:'middle' }).pass, null);
  for (const defense of [{ press:'middle' }, { trap:'high' }, { keeper:'low' }]) assert.equal(play(surge,defense).points, 0);
});

test('each coach has a separate cooldown, chips and bluff budget even on failed drives', () => {
  let state = C.start();
  const run = { ...a, chip:'surge' }, stop = { ...d, press:'middle' };
  state = C.resolve(state,run,stop);
  assert.ok(!state.sides[0].surge && state.sides[1].surge);
  state = C.resolve(state,run,stop);
  assert.throws(() => C.resolve(state, a, d), /twice/);
  const second = { ...a, entry:'high', pass:'middle' };
  assert.throws(() => C.resolve(state, { ...second, chip:'surge' }, d), /chip/);
  assert.throws(() => C.resolve(state, { ...second, pass:'high' }, d), /switch/);
  state = C.resolve(C.resolve(state, second, d), second, d);
  assert.throws(() => C.resolve(state, a, d), /bluffs/);
  assert.doesNotThrow(() => C.resolve(state, { ...a,call:'middle' }, d));
});

test('the defender receives the same prompt for every hidden route behind a call', () => {
  const state = C.start();
  const prompt = C.prompt(state, a);
  assert.deepEqual(C.prompt(state, { ...a, entry:'low', pass:'middle', shot:'high', chip:'ghost', key:'other intent' }), prompt);
  assert.ok(prompt.user.includes(a.chirp) && !prompt.user.includes(a.key));
});

test('bad decisions get corrected by the model, and transport failures do not generate a move', async () => {
  const replies = ['broken', JSON.stringify({ ...a, pass:'middle' }), JSON.stringify(a)];
  assert.deepEqual(await C.decide(C.start(), null, async () => replies.shift()), a);
  await assert.rejects(C.decide(C.start(), null, async () => { throw Error('offline'); }), /offline/);
});

test('overtime waits for both teams to play, and repeated ties end in a bounded match', () => {
  let state = C.start();
  const drive = i => ({ ...a, call:i%4 < 2 ? 'middle' : 'low', entry:i%4 < 2 ? 'middle' : 'low' });
  for (let i=0;i<10;i++) state = C.resolve(state,drive(i),d);
  assert.equal(state.winner, null);
  const extra = C.resolve(state, drive(10), d);
  assert.equal(extra.winner, null);
  assert.equal(C.resolve(extra, drive(11), { ...d, keeper:'low' }).winner, 0);
  for (let i=10;i<16;i++) state = C.resolve(state,drive(i),d);
  assert.equal(state.winner, 1); assert.equal(state.reason, 'Last point');
  assert.throws(() => C.resolve(state,drive(16),d), /complete/);
});

test('both recorded duels replay from decisions alone; rewinding preserves earlier frames', () => {
  for (const [n,tape] of tapes.entries()) {
    let state = C.start();
    for (const {a,d} of tape) {
      const prev = structuredClone(state), next = C.resolve(state,a,d);
      assert.deepEqual(state,prev);
      assert.deepEqual(C.resolve(state,a,d), next);
      state = next;
    }
    assert.equal(state.reason,'Full time');
    assert.deepEqual(state.score,n===0 ? [2,3] : [6,4]);
  }
});
