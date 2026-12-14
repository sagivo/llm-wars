// Headless acceptance tests for the pure engine. Run: node test/engine.test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const E = require('../js/engine.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; console.log('  \x1b[31m✗\x1b[0m ' + name + (extra ? '  — ' + extra : '')); }
}
const count = (w, type) => w.events.filter(e => e.type === type).length;
async function run(w, n) { for (let i = 0; i < n && !w.over; i++) await E.runTick(w); return w; }
const base = { width: 8, height: 8, playerCount: 4, endMode: 'open' };

console.log('LLM Wars engine acceptance');

// purity: engine block is marker-delimited and touches no DOM/network
const src = readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('/*ENGINE-BEGIN*/'), src.indexOf('/*ENGINE-END*/'));
check('engine is marker-delimited and pure (no document/window/fetch)', block.length > 1000 && !/\b(document|window|fetch|localStorage|XMLHttpRequest)\b/.test(block));

// 1
const w = E.createWorld(base, 42);
check('1. 4-player 8x8 match spawns 4 kingdoms with 1 cell each', w.kingdoms.length === 4 && w.kingdoms.every(k => E.ownedCells(w, k.id).length === 1));
// 2
await run(w, 100);
check('2. 100 ticks produce 101 snapshots', w.snapshots.length === 101, `got ${w.snapshots.length}`);
// 3
const acts = w.events.filter(e => e.type === 'Act');
check('3a. at least one harvest and one claim', acts.some(e => e.act === 'harvest') && acts.some(e => e.act === 'claim'));
check('3b. at most 10 ActRejected', count(w, 'ActRejected') <= 10, `got ${count(w, 'ActRejected')}`);
check('3c. at least 10 Dawn events', count(w, 'Dawn') >= 10, `got ${count(w, 'Dawn')}`);
// 4
const C = w.config;
let bad = null;
for (const s of w.snapshots) for (const k of s.kingdoms) {
  if (k.food < 0 || k.food > C.foodCap) bad = `food ${k.food}`;
  if (k.army < 0 || k.army > Math.min(C.armyCap, Math.max(k.pop, 1))) bad = `army ${k.army} pop ${k.pop}`;
  if (k.stamina < 0 || k.stamina > C.staminaCap) bad = `stamina ${k.stamina}`;
  const gsum = k.armyGroups.reduce((a, g) => a + g.size, 0);
  if (gsum !== k.army) bad = `groups ${gsum} != army ${k.army}`;
}
check('4. invariants hold in every snapshot (food, army, stamina, groups)', !bad, bad);
// 5
check('5. at least one Bulletin and one Letter', count(w, 'Bulletin') > 0 && count(w, 'Letter') > 0);
// 6
const w2 = await run(E.createWorld(base, 42), 100);
const sig = x => JSON.stringify(x.kingdoms.map(k => [k.food, k.pop, k.army]));
check('6. determinism: same seed, same outcome and event count', sig(w) === sig(w2) && w.events.length === w2.events.length);
check('6b. determinism: byte-identical final snapshot', JSON.stringify(w.snapshots.at(-1)) === JSON.stringify(w2.snapshots.at(-1)));

// 7 forced raid
{
  const f = E.createWorld({ width: 8, height: 8, playerCount: 2, endMode: 'open' }, 5);
  const A = f.kingdoms[0], B = f.kingdoms[1];
  const n = E.neighbors(f, A.capital.x, A.capital.y)[0];
  n.owner = B.id; n.houses = 0; n.shield = 0;
  A.stamina = 5;
  E.normalizeArmyGroups(f, A);
  A.armyGroups[0].size = 3; A.army = 3; A.pop = 4;
  const ok = E.execute(f, A, { act: 'raid', target: B.id, mode: 'conquer' });
  check('7. forced raid emits a Combat event', ok && count(f, 'Combat') === 1);
}
// 8 drought
{
  const f = E.createWorld(base, 9);
  for (const c of f.cells) if (c.terrain === 'field') c.crop = 2;
  E.inject(f, 'drought', { x0: 6, y0: 6, x1: 1, y1: 1 }); // wraps
  const inRect = c => (c.x >= 6 || c.x <= 1) && (c.y >= 6 || c.y <= 1);
  check('8. drought zeroes every crop in its (wrapped) rectangle', f.cells.filter(inRect).every(c => c.crop === 0) && f.cells.some(c => !inRect(c) && c.crop === 2));
}
// 9 curfew
{
  const f = E.createWorld({ width: 8, height: 8, playerCount: 2, endMode: 'open' }, 5);
  const A = f.kingdoms[0], B = f.kingdoms[1];
  E.neighbors(f, A.capital.x, A.capital.y)[0].owner = B.id;
  const before = E.legalActions(f, A).some(a => a.act === 'raid');
  E.inject(f, 'curfew', { ticks: 10 });
  const after = E.legalActions(f, A).some(a => a.act === 'raid');
  check('9. curfew removes raid from legal actions', before && !after);
}
// 10 radio silence
{
  const f = E.createWorld(base, 11);
  E.inject(f, 'radio_silence', { ticks: 20 });
  const n0 = count(f, 'Bulletin');
  await run(f, 20);
  const n1 = count(f, 'Bulletin');
  await run(f, 20);
  check('10. radio silence suppresses all Bulletins while active', n1 === n0 && count(f, 'Bulletin') > n1);
}
// 11 selective mute
{
  const f = E.createWorld(base, 11);
  E.inject(f, 'mute', { k: 1, ticks: 40 });
  await run(f, 40);
  const b = f.events.filter(e => e.type === 'Bulletin');
  check('11. mute suppresses only that kingdom\'s Bulletins', !b.some(e => e.k === 1) && b.some(e => e.k !== 1));
}
// 12 cache drop
{
  const f = E.createWorld(base, 13);
  const c = f.cells.find(c => c.owner == null && c.terrain !== 'field');
  E.inject(f, 'cache_drop', { x: c.x, y: c.y });
  const ev = f.events.at(-1);
  check('12. cache drop makes a ripe field and emits Control/cache_drop', c.terrain === 'field' && c.crop === 3 && ev.type === 'Control' && ev.action === 'cache_drop');
}
// 13 trade + honor
{
  const f = E.createWorld({ width: 8, height: 8, playerCount: 2, endMode: 'open' }, 5);
  const A = f.kingdoms[0], B = f.kingdoms[1];
  E.neighbors(f, A.capital.x, A.capital.y)[0].owner = B.id;
  A.metal = 6; A.food = 6; B.food = 6; B.metal = 6;
  E.execute(f, A, { act: 'trade_offer', target: B.id, give: { metal: 2 }, get: { food: 2 } });
  const t0 = count(f, 'Transfer');
  E.execute(f, B, { act: 'honor', target: A.id });
  check('13. trade offer + honor moves resources both ways', count(f, 'Transfer') - t0 === 2 && A.metal === 4 && A.food === 8 && B.metal === 8 && B.food === 4);
}
// 14 truncation
check('14. sentence truncation', E.truncateSentences('One. Two! Three? Four.', 2) === 'One. Two!');
// 15 dominion
{
  const f = E.createWorld({ width: 8, height: 8, playerCount: 4, endMode: 'dominion', dominionPct: 25 }, 3);
  f.cells.slice(0, 16).forEach(c => { c.owner = 2; });
  E.checkVictory(f);
  check('15. dominion victory triggers at dominionPct', f.over && f.winner === 2 && f.how === 'dominion');
}
// extra A: serialization round trip
{
  const f = await run(E.createWorld({ width: 12, height: 10, playerCount: 4, endMode: 'timed' }, 77), 60);
  const payload = JSON.parse(JSON.stringify({ format: 'llmwars.match', config: f.config, seed: f.seed, events: f.events, snapshots: f.snapshots }));
  const last = payload.snapshots.at(-1);
  const r = E.restore(last, payload.config, payload.seed, payload.events);
  const ok1 = E.validateSnapshot(last, E.normalizeConfig(payload.config)) && JSON.stringify(E.snapshot(r)) === JSON.stringify(last);
  // continuing a restored world must match continuing the original
  await run(f, 20); await run(r, 20);
  check('A. export → reload → replay restores identical state and continues identically', ok1 && JSON.stringify(f.snapshots.at(-1)) === JSON.stringify(r.snapshots.at(-1)));
}
// extra B: supply line at freeLand boundary
{
  const f = E.createWorld({ width: 16, height: 16, playerCount: 2, endMode: 'open', freeLand: 18, supplyPerTiles: 6 }, 4);
  const k = f.kingdoms[0];
  check('B. supply-line food formula at the freeLand boundary', E.dawnNeeds(f, k, 18).supply === 0 && E.dawnNeeds(f, k, 19).supply === 1 && E.dawnNeeds(f, k, 24).supply === 1 && E.dawnNeeds(f, k, 25).supply === 2);
}
// extra C: LLM output parsing is forgiving but strict on legality
{
  const f = E.createWorld(base, 42);
  const k = f.kingdoms[0];
  const legal = E.legalActions(f, k);
  const parsed = E.parseJSONLoose('Sure!\n```json\n{"act":"rest","note":"wait",}\n```');
  let threw = false; try { E.validateDecision(f, k, { act: 'raid', target: 3 }, legal.filter(a => a.act !== 'raid')); } catch { threw = true; }
  const talk = E.validateTalk(f, k, { bulletin: 'Hi.', letters: [{ to: '#2', text: 'yo' }], pacts: [{ to: 3, kind: 'peace' }] });
  check('C. parser strips fences/trailing commas; illegal acts throw; #n ids map to 0-based', parsed.act === 'rest' && threw && talk.letters[0].to === 1 && talk.pacts[0].to === 2);
}
// extra D: every mode terminates by maxDays
{
  let ok = true;
  for (const endMode of ['timed', 'dominion', 'last_stand']) {
    const f = E.createWorld({ width: 16, height: 12, playerCount: 5, endMode, maxDays: 10 }, 21);
    await run(f, 10 * f.config.ticksPerDay + 1);
    ok = ok && f.over;
  }
  check('D. timed/dominion/last_stand all end by maxDays', ok);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
