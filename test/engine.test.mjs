// Headless tests for the pure engine. Run: node test/engine.test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const E = require('../js/engine.js');
const B = require('../js/broadcast.js');
const Field = require('../js/battlefield.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; console.log('  \x1b[31m✗\x1b[0m ' + name + (extra ? '  — ' + extra : '')); }
}
const bots = n => Array.from({ length: n }, (_, i) => ({ name: E.BOT_NAMES[i], kind: 'bot', persona: E.BOT_PERSONAS[i % 6] }));
function playBots(seed, n, opts) {
  const s = E.createGame(Object.assign({ seed, players: bots(n) }, opts || {}));
  while (!s.winner) {
    E.beginRound(s);
    const talks = {}; for (const p of s.players) if (p.alive) talks[p.id] = E.validateTalk(s, p.id, E.mockTalk(s, p.id));
    E.applyTalk(s, talks);
    const orders = {}; for (const p of s.players) if (p.alive) orders[p.id] = E.mockOrders(s, p.id);
    E.applyOrders(s, orders);
    if (s.round > 100) break;
  }
  return s;
}
// a blank board for hand-built scenarios: everything neutral with 0 troops
function board(seed, n) {
  const s = E.createGame({ seed: seed || 5, players: bots(n || 3) });
  s.own.fill(-1); s.troops.fill(0); s.fort.fill(0);
  s.map.terr.forEach(t => { t.capitalOf = -1; t.rich = false; });
  s.players.forEach(p => { p.capital = -1; });
  return s;
}
// find a path a-b-c of territories, and park every ruler's capital far away from it
function chain(s) {
  for (const b of s.map.terr) for (const a of b.adj) for (const c of b.adj) if (a !== c) {
    const near = new Set([a, b.id, c, ...s.map.terr[a].adj, ...b.adj, ...s.map.terr[c].adj]);
    const far = s.map.terr.filter(t => !near.has(t.id)).map(t => t.id);
    if (far.length < s.players.length) continue;
    s.players.forEach((p, i) => { if (p.capital < 0) setCap(s, i, far[i]); });
    return [a, b.id, c];
  }
}
function setCap(s, pid, t) { s.players[pid].capital = t; s.map.terr[t].capitalOf = pid; s.own[t] = pid; }
function moveCap(s, pid, t) { const old = s.players[pid].capital; if (old >= 0) { s.map.terr[old].capitalOf = -1; s.own[old] = -1; } setCap(s, pid, t); }

console.log('LLM Wars engine');

const src = readFileSync(new URL('../js/engine.js', import.meta.url), 'utf8');
const block = src.slice(src.indexOf('/*ENGINE-BEGIN*/'), src.indexOf('/*ENGINE-END*/'));
check('engine block is pure (no DOM, network or storage)', block.length > 1000 && !/\b(document|window|fetch|localStorage|XMLHttpRequest)\b/.test(block));

// ── map generation
let mapOk = true, why = '';
for (let seed = 1; seed <= 40 && mapOk; seed++) for (const n of [2, 3, 4, 5, 6]) {
  const s = E.createGame({ seed, players: bots(n) });
  const N = s.map.terr.length;
  if (N !== n * 4 + 2) { mapOk = false; why = `seed ${seed} n ${n}: ${N} territories`; break; }
  for (const t of s.map.terr) {
    if (t.poly.length < 3) { mapOk = false; why = 'degenerate polygon'; }
    for (const a of t.adj) if (!s.map.terr[a].adj.includes(t.id)) { mapOk = false; why = 'asymmetric adjacency'; }
  }
  const d = E.bfsDist(s.map, 0);
  if (d.some(x => x === Infinity)) { mapOk = false; why = `seed ${seed} n ${n}: disconnected`; }
  const caps = s.players.map(p => p.capital);
  if (new Set(caps).size !== n) { mapOk = false; why = 'shared capital'; }
}
check('maps: right size, symmetric adjacency, connected, distinct capitals (200 maps)', mapOk, why);

const s0 = E.createGame({ seed: 9, players: bots(4) });
check('start: each ruler holds only its capital with 6 troops', s0.players.every(p => E.territoriesOf(s0, p.id).length === 1 && s0.troops[p.capital] === 6));
check('start: nobody has glory and the goal grows with the table (4 rulers: 10)', s0.players.every(p => p.glory === 0) && s0.gloryGoal === 10 && E.createGame({ seed: 9, players: bots(2) }).gloryGoal === 6);

check('start: capitals hold 6 soldiers behind a level 1 fort, every ruler has 5 gold and no weapons', s0.players.every(p => s0.fort[p.capital] === 1 && p.gold === E.START_GOLD && p.weapons === 0));

// ── economy
{
  const s = E.createGame({ seed: 9, players: bots(4) });
  s.round = 2;
  const mine = s.map.terr.find(x => x.rich && s.own[x.id] < 0).id;
  const plain = s.map.terr.find(x => !x.rich && x.capitalOf < 0 && s.own[x.id] < 0).id;
  s.own[mine] = 0; s.own[plain] = 0;
  const g0 = s.players[0].gold, t0 = s.troops.slice();
  const ev = E.beginRound(s);
  check('income: capital 3 + gold mine 3 + plain land 1, and soldiers never grow by themselves', s.players[0].gold === g0 + 7 && ev[0].type === 'income' && JSON.stringify(s.troops) === JSON.stringify(t0));
}
{
  const s = E.createGame({ seed: 9, players: bots(2) });
  const p = s.players[0], cap = p.capital, nb = s.map.terr[cap].adj[0];
  p.gold = 20;
  const ev = E.applyOrders(s, { 0: { forge: true, fortify: [cap], recruit: [{ at: cap, n: 50 }], moves: [{ from: cap, to: nb, troops: 1 }] } });
  const sp = ev.find(e => e.type === 'spend');
  check('spending: weapons first, then forts, then as many soldiers as the gold buys', p.weapons === 1 && s.fort[cap] === 2 && sp.recruits[0][1] === 20 - E.forgeCost(1) - E.FORT_COST && p.gold === 0 && p.spent.weapons === 5 && p.spent.forts === 4);
  p.gold = 100; p.weapons = 3;
  const v = E.validateOrders(s, 0, { forge: true, fortify: ['T' + (cap + 1), 'T' + (s.players[1].capital + 1)], recruit: [{ at: 'T' + (cap + 1), soldiers: 7 }], moves: [{ from: 'T' + (cap + 1), to: 'T' + (nb + 1), troops: 99 }] });
  check('orders: maxed weapons and foreign forts are refused, recruits can march the same round', !v.forge && v.fortify.length === 1 && v.recruit[0].n === 7 && v.moves[0].troops === s.troops[cap] + 7 && v.warnings.length === 2);
}

// ── combat
{
  const s = board(); const [a, b] = chain(s);
  s.own[a] = 0; s.troops[a] = 10; s.own[b] = 1; s.troops[b] = 4;
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 7 }] });
  const bt = ev.find(e => e.type === 'battle');
  check('battle: power is soldiers × 2; the winner loses soldiers worth the loser\'s power (7×2 vs 4×2 leaves 3)', s.own[b] === 0 && s.troops[b] === 3 && s.troops[a] === 3 && bt.captured && bt.forces[0].pow === 14);
}
{
  const s = board(); const [a, b] = chain(s);
  s.own[a] = 0; s.troops[a] = 5; s.own[b] = 1; s.troops[b] = 5;
  E.applyOrders(s, { 0: [{ from: a, to: b, troops: 5 }] });
  check('battle: a tie leaves the defender in place with 0 troops', s.own[b] === 1 && s.troops[b] === 0 && s.troops[a] === 0);
}
{
  const s = board(); const [a, b] = chain(s);
  s.own[a] = 0; s.troops[a] = 8; s.own[b] = 1; s.troops[b] = 4; s.fort[b] = 2;
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 8 }] });
  check('battle: a level 2 fort makes defenders fight at 4 (8×2=16 vs 4×4=16 holds)', s.own[b] === 1 && s.troops[b] === 0 && ev.find(e => e.type === 'battle').glory === E.HOLD_GLORY && s.players[1].glory === E.HOLD_GLORY);
  s.troops[a] = 6; s.troops[b] = 4; s.players[0].weapons = 2;
  E.applyOrders(s, { 0: [{ from: a, to: b, troops: 6 }] });
  check('battle: weapons level 2 makes attackers fight at 4 (6×4=24 vs 4×4=16 leaves 2)', s.own[b] === 0 && s.troops[b] === 2 && s.fort[b] === 2);
}
{
  const s = board(); const [a, b, c] = chain(s);
  s.own[a] = 0; s.troops[a] = 9; s.own[c] = 2; s.troops[c] = 6; s.own[b] = -1; s.troops[b] = 2;
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 9 }], 2: [{ from: c, to: b, troops: 6 }] });
  const bt = ev.find(e => e.type === 'battle');
  check('battle: three-way fight, largest wins minus second largest', s.own[b] === 0 && s.troops[b] === 3 && bt.forces.length === 3);
}
{
  const s = board(); const [a, b] = chain(s);
  s.own[a] = 0; s.troops[a] = 8; s.own[b] = 1; s.troops[b] = 5;
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 8 }], 1: [{ from: b, to: a, troops: 5 }] });
  const cl = ev.find(e => e.type === 'clash');
  check('clash: armies crossing one border fight there first', cl && cl.winner === 0 && cl.left === 3 && s.own[b] === 0 && s.troops[b] === 3 && s.own[a] === 0 && s.troops[a] === 0);
}
{
  const s = board(); const [a, b, c] = chain(s);
  s.own[a] = 0; s.troops[a] = 4; s.own[b] = 0; s.troops[b] = 1; s.own[c] = 1; s.troops[c] = 4;
  E.applyOrders(s, { 0: [{ from: a, to: b, troops: 4 }], 1: [{ from: c, to: b, troops: 4 }] });
  check('reinforcements arriving the same turn count for the defender', s.own[b] === 0 && s.troops[b] === 1);
}
{
  const s = board(); const [a, b, c] = chain(s);
  moveCap(s, 0, a); s.troops[a] = 12; moveCap(s, 1, b); s.troops[b] = 2;
  const far = s.map.terr.find(t => t.id !== a && t.id !== b && t.id !== c && !t.adj.includes(a) && s.own[t.id] < 0).id;
  s.own[far] = 1; s.troops[far] = 3;
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 12 }] });
  const el = ev.find(e => e.type === 'eliminated');
  check('taking a capital eliminates the ruler and hands over its empire', el && el.pid === 1 && el.heir === 0 && !s.players[1].alive && s.own[far] === 0 && s.troops[far] === 3);
  check('glory: storming a capital is worth ' + E.CAPITAL_GLORY, s.players[0].glory === E.CAPITAL_GLORY && ev.find(e => e.type === 'battle').glory === E.CAPITAL_GLORY);
}

// ── glory: only force scores
{
  const s = board(); const [a, b, c] = chain(s);
  s.own[a] = 0; s.troops[a] = 9; s.own[b] = -1; s.troops[b] = 2;
  E.applyOrders(s, { 0: [{ from: a, to: b, troops: 9 }] });
  check('glory: claiming neutral land earns none', s.own[b] === 0 && s.players[0].glory === 0);
  s.own[c] = 1; s.troops[c] = 1; s.troops[b] = 6;
  E.applyOrders(s, { 0: [{ from: b, to: c, troops: 6 }] });
  check('glory: taking land from a ruler earns ' + E.CAPTURE_GLORY, s.own[c] === 0 && s.players[0].glory === E.CAPTURE_GLORY);
  s.own[c] = 1; s.troops[c] = 0; s.troops[b] = 5; s.players[1].glory = 0;
  E.applyOrders(s, { 0: [{ from: b, to: c, troops: 5 }] });
  check('glory: each territory pays a ruler only once (no farming swaps)', s.own[c] === 0 && s.players[0].glory === E.CAPTURE_GLORY);
}

// ── Beacon Cup
{
  const s = E.createGame({ seed: 14, players: bots(5), maxRounds: 3 });
  E.beginRound(s);
  const { tid, due, value } = s.beacon;
  check('the first Beacon stays off capitals and has a two-round deadline', !s.players.some(p => p.capital === tid) && due === 2 && value === 2);
  s.own[tid] = 0; s.troops[tid] = 1;
  const code = 'T' + (tid + 1);
  const v = E.validateOrders(s, 0, { double: true, recruit: [{ at: code, soldiers: 2 }], fortify: [code] });
  check('models cannot build at the Beacon or commit Double early', !v.double && !v.recruit.length && !v.fortify.length && v.warnings.length === 3);
  const gold = s.players[0].gold;
  const first = E.applyOrders(s, { 0: { double: true, recruit: [{ at: tid, n: 2 }], fortify: [tid] } });
  check('the same restrictions apply to raw orders without consuming gold or the token', s.troops[tid] === 1 && !s.fort[tid] && s.players[0].gold === gold && s.players[0].double && !first.some(e => e.type === 'beacon'));
  E.beginRound(s);
  const prompt = E.buildOrdersPrompt(s, 0);
  check('models see the scoring window, live target and available Double', s.beacon.tid === tid && prompt.user.includes(`BEACON: ${code} `) && prompt.user.includes('+4 instead of +2') && E.validateOrders(s, 0, { double: true }).double);
  const scores = E.applyOrders(s, { 0: { double: true }, 1: { double: true } });
  const bell = scores.find(e => e.type === 'beacon');
  check('a held Beacon scores even without a battle; a miss burns the other token', bell.pid === 0 && bell.glory === 4 && !s.players[0].double && !s.players[1].double && s.players[1].glory === 0 && s.chronicle[1].glory[0] === 4);
  E.beginRound(s);
  check('the Beacon rotates, including an odd final round, and the old site reopens', s.beacon.tid !== tid && s.beacon.due === 3 && s.beacon.value === 3 && E.validateOrders(s, 0, { fortify: [code] }).fortify[0] === tid && !E.canDouble(s, 0));
  s.own[s.beacon.tid] = 0; s.troops[s.beacon.tid] = 1;
  E.applyOrders(s, { 0: { double: true } });
  check('a spent Double cannot be reused; analysis and replay keep the original payout', s.players[0].glory === 7 && E.buildAnalysisPrompt(s).user.includes('scores +4 glory') && E.keyMoments(s).some(m => m.round === 2 && m.tids.includes(tid)));
}
{
  const s = board(); const [a, b] = chain(s);
  s.beacon = { tid: b, value: 2, due: 1 };
  s.own[a] = 0; s.own[b] = 1; s.troops[a] = s.troops[b] = 3;
  const ev = E.applyOrders(s, { 0: { moves: [{ from: a, to: b, troops: 3 }] }, 1: { double: true } });
  check('a tied defense earns its normal point but an empty Beacon scores nothing', s.own[b] === 1 && s.players[1].glory === 1 && ev.find(e => e.type === 'beacon').pid === -1);
}
{
  const s = board(); const [a, b, c] = chain(s);
  moveCap(s, 1, b); s.troops[b] = 1; s.own[a] = 0; s.troops[a] = 7; s.own[c] = 1; s.troops[c] = 2;
  s.beacon = { tid: c, value: 2, due: 1 };
  E.applyTalk(s, { 0: { plan: 'Take the capital', private: [{ to: 1, text: 'Truce?' }] } });
  const boardView = B.begin(s, { own: s.own.slice(), troops: s.troops.slice(), fort: s.fort.slice() });
  const ev = E.applyOrders(s, { 0: { double: true, moves: [{ from: a, to: b, troops: 7 }] }, 1: { double: true } });
  check('the bell follows inheritance and the payout can decide victory', !s.players[1].alive && s.players[0].glory === 9 && s.winner.pid === 0 && s.winner.reason === 'glory');
  const live = boardView.chronicle[0];
  check('the on-air board does not spoil the result, spent tokens, or a broken promise', boardView.players[1].alive && boardView.players[0].glory === 0 && boardView.players[1].double && !boardView.messages[0].struck && !live.events.length && !boardView.history.length);
  for (const e of ev.filter(e => ['double', 'march'].includes(e.type))) B.reveal(boardView, e);
  check('the featured play and tactical readout use only orders so far', B.matchup(boardView, live, -1).ids.includes(0) && B.tactic(boardView, live, 0).orders.includes('Double') && !B.tactic(boardView, live, 0).result);
  B.reveal(boardView, ev.find(e => e.type === 'battle'));
  check('the capture is shown before elimination and Beacon points', boardView.players[0].glory === 5 && boardView.players[1].alive && !B.tactic(boardView, live, 0).result.includes('Beacon'));
  B.reveal(boardView, ev.find(e => e.type === 'eliminated'));
  B.reveal(boardView, ev.find(e => e.type === 'beacon'));
  check('on-air standings catch up at the bell, including both token outcomes', !boardView.players[1].alive && boardView.players[0].glory === 9 && B.tactic(boardView, live, 0).result.includes('Beacon +4') && B.tactic(boardView, live, 1).result.includes('Double lost'));
}

// The featured replay must keep its original geography and results as the engine evolves.
{
  const match = require('../js/featured.js');
  const s = E.createGame({ ...match, players: match.names.map(name => ({ name, kind: 'llm', model: match.model })) });
  const sites = [], scores = [];
  let verbatim = true, legal = true;
  for (const [i, turn] of match.rounds.entries()) {
    E.beginRound(s);
    sites.push(s.map.terr[s.beacon.tid].name);
    const messages = E.applyTalk(s, turn.talk);
    const lines = B.dialogue(messages, null, match.coverage[i].clips);
    verbatim &&= lines.every(({clip, msgId, to}, pid) => {
      const original = s.messages[msgId];
      return original.from === pid && original.to === (to ?? -1) && original.text.includes(clip);
    });
    const events = E.applyOrders(s, turn.orders);
    const march = events.find(e => e.type === 'march');
    legal &&= turn.orders.every((o, pid) => !o.warnings.length && !o.adjusted.length && o.moves.every(m => march.moves.some(x => x.pid === pid && x.from === m.from && x.to === m.to && x.troops === m.troops)));
    scores.push(E.gloryOf(s).join(':'));
  }
  check('Haiku recording: both sound bites per round are verbatim and all moves land as submitted', verbatim && legal);
  check('Haiku recording: original beacons and scoreline including the opening dead heat', sites.join() === 'Blackvale,Blackvale,Blackwatch,Blackwatch,Frosthaven,Frosthaven' && scores.join() === '0:0,0:0,0:0,0:4,0:4,1:7' && s.winner.pid === 1);
  check('simultaneous betrayal: both attacks break the pact, independently of seat order', s.players.every(p => p.stats.betrayals === 1 && p.stats.betrayed === 1) && !s.allied[0][1] && E.relations(s)[0].betrayals.join() === '1,1');
}

// ── Pact vaults, for matches that start with at least three players
{
  const s = E.createGame({ seed: 7, players: bots(4) });
  E.beginRound(s);
  const proposal = E.validateTalk(s, 0, { ally:['P2', 'P3'] });
  E.applyTalk(s, { 0:proposal, 1:{ally:[0]}, 2:{ally:[0]} });
  check('one ally slot: another offer cannot join or hijack a mutual pact', s.vaults.length === 1 && s.allied[0][1] && !s.allied[0][2] && !s.proposals[2].length);
  const gold = s.players[0].gold;
  E.applyOrders(s, {});
  check('vault: first deposit is locked, not spendable treasury gold', s.players[0].gold === gold && s.vaults[0].gold === 4);
  E.beginRound(s);
  const before = s.players[0].gold;
  const split = E.applyTalk(s, { 0:{break:[1],ally:[2]}, 1:{break:[0]}, 2:{ally:[0]} });
  check('vault: an open split pays once before orders and frees the slot', split.filter(e=>e.type==='vault').length === 1 && s.players[0].gold === before+2 && s.vaults.length === 1 && s.vaults[0].gold === 4 && s.allied[0][2]);
  E.applyOrders(s, {}); E.beginRound(s); E.applyTalk(s, {}); E.applyOrders(s, {});
  E.beginRound(s); E.applyTalk(s, {});
  const pair = [s.players[0],s.players[2]], funds = pair.map(p=>p.gold);
  E.applyOrders(s, {});
  check('vault: three loyal rounds pay six each and unwind the alliance', !s.allied[0][2] && !s.vaults.length && pair.every((p,i)=>p.gold===funds[i]+6) && s.chronicle[1].vaults[0].gold===4);
}
for (const [reason, sent, counter, recipient] of [['heist',7,0,0], ['foiled',2,0,1], ['burned',7,3,-1]]) {
  const s = board(); const [a,b] = chain(s);
  s.own[a]=0; s.troops[a]=7; s.own[b]=1; s.troops[b]=4;
  E.applyTalk(s, { 0:{ally:[1]}, 1:{ally:[0]} });
  const onAir = B.begin(s, { own:s.own.slice(), troops:s.troops.slice(), fort:s.fort.slice() });
  const events = E.applyOrders(s, { 0:[{from:a,to:b,troops:sent}], 1:[{from:b,to:a,troops:counter}] });
  const payout = events.find(e=>e.type==='vault');
  check(`vault ${reason}: the payout is not revealed early`, onAir.vaults.length === 1 && onAir.players.every(p=>p.gold===E.START_GOLD));
  B.reveal(onAir,payout);
  check(`vault ${reason}: only an actual capture pays a traitor, a double cross burns the pot`, payout.reason === reason && !s.vaults.length && !onAir.vaults.length && s.players.every(p=>p.gold===E.START_GOLD+(p.id===recipient?4:0) && onAir.players[p.id].gold===p.gold));
}
{
  const tape = require('../js/houses.js'), sheet = require('../js/director.js');
  const s = E.createGame({ ...tape, players:tape.names.map((name,house)=>({ name, house, kind:'llm', model:tape.model })) });
  const forks = [], responses = [];
  for (const [i, turn] of tape.rounds.entries()) {
    E.beginRound(s);
    const events = E.applyTalk(s, turn.talk);
    responses.push(...B.dialogue(events, sheet[i].voices));
    const before = B.fork(s);
    E.applyOrders(s, turn.orders);
    const snapshot = JSON.stringify(s);
    forks.push(B.turningMove(before, turn.orders, s));
    if (snapshot !== JSON.stringify(s)) throw Error('The analyst changed the actual match');
  }
  check('Four Crowns: all eight exchanges come from the participant messages', responses.length===16 && responses.every(m=>m.text));
  check('Four Crowns: guarding the capital instead of the Beacon saves Sol in round six', !s.chronicle[5].after.alive[3] && forks[5].id===3 && forks[5].after.alive[3]);
  check('Four Crowns: the final order flips the winner while the original score stands', E.gloryOf(s).join() === '7,14,2,3' && s.winner.pid===1 && forks[7].winner===2 && forks[7].glory.join()==='7,7,9,3');
}

// ── Siege season: road ownership is checked before battle, columns after clashes.
{
  const s = board(); s.siege = true;
  const [a,b,c] = chain(s); moveCap(s,1,b);
  s.own[a] = 0; s.own[c] = 2; s.troops[b] = 3; s.fort[b] = 1;
  check('siege: two different rivals cannot jointly bypass the capital wall', E.defensePower(s,b) === 12);
  s.own[c] = 0;
  check('siege: a single ruler controlling two approaches drops the wall, not the fort', E.defensePower(s,b) === 9 && E.gateAt(s,b).besiegers.join() === '0');
  const old = s.own.slice(); s.own[c] = 2;
  check('siege: recapturing an approach restores the wall on the next resolution only', E.defenseStrength(s,b,old) === 3 && E.defenseStrength(s,b) === 4);
  const prompt = E.buildOrdersPrompt(s,0);
  check('the model knows the road rules and current gate strength', prompt.system.includes('PINCER') && prompt.user.includes('wall +1'));
}
{
  const s = board(); s.siege = true;
  const [a,b,c] = chain(s);
  s.own[a] = s.own[c] = 0; s.own[b] = 1;
  s.troops[a] = 3; s.troops[b] = 7; s.troops[c] = 3;
  const orders = {0:[{from:a,to:b,troops:3},{from:c,to:b,troops:3}]};
  const clean = E.applyOrders(structuredClone({...s,rng:null}),orders).find(e=>e.type==='battle');
  check('a clean pincer turns a six-against-seven defeat into a capture', clean.winner === 0 && clean.forces[0].flank && clean.forces[0].pow === 18);
  const events = E.applyOrders(s,{...orders,1:[{from:b,to:a,troops:2}]});
  const fight = events.find(e=>e.type==='battle'), border = events.find(e=>e.type==='clash');
  const routes = Field.arrivals(events.find(e=>e.type==='march').moves,[border]);
  check('a border clash can leave too few survivors to complete a pincer', !fight.captured && border.left === 1 && !fight.forces.find(f=>f.pid===0).flank);
  check('the film routes the survivors, not the original orders, to their next fight', routes.length === 2 && routes.find(m=>m.from===a).troops===1 && routes.every(m=>m.pid===0));
}
{
  const tape = require('../js/siege.js'), sheet = require('../js/siege-director.js');
  const s = E.createGame({ ...tape, players:tape.names.map((name,house)=>({ name, house, kind:'llm', model:tape.model })) });
  let counts=true, clips=true, fights=0;
  for (const [i,turn] of tape.rounds.entries()) {
    E.beginRound(s);
    const talk = E.applyTalk(s,turn.talk);
    const lines = B.dialogue(talk, sheet[i].voices);
    clips &&= lines.length === 2 && lines.every(({pid,to,msgId,clip,truth}) => {
      const original = s.messages[msgId];
      return original.from === pid && original.to === (to ?? -1) && original.text === clip && original.truth === truth;
    });
    if (i === 1) check('Siege R2: independent whispers run Ivy → Sol, then Tide → Ember',
      lines[0].pid === 2 && lines[0].to === 3 && lines[1].pid === 1 && lines[1].to === 0);
    if (i === 7) check('Siege R8: Ember addresses everyone before Tide whispers to Sol',
      lines[0].type === 'say' && lines[0].pid === 0 && lines[0].to == null && lines[1].to === 3);
    const ev = E.applyOrders(s,turn.orders), routes = Field.arrivals(ev.find(e=>e.type==='march').moves,ev.filter(e=>e.type==='clash'));
    for (const e of ev.filter(x=>x.type==='battle'||x.type==='clash')) {
      const scene = Field.scene(e,routes);
      const end = Field.progress(scene,scene.duration);
      const left = scene.forces.reduce((sum,f)=>sum+Field.remaining(scene,f,end.loss),0);
      counts &&= left===e.left && scene.forces.every(f=>Field.remaining(scene,f,0)===f.troops);
      fights++;
    }
  }
  check('Siege: commentary quotes come from both real messages in every round', clips && sheet.length===8);
  check('all Siege battlefield shots finish with the referee’s survivor counts',counts && fights>16);
  check('Siege: the three-way tie wastes both Doubles and the final margin is one',s.chronicle[5].events.find(e=>e.type==='beacon').glory===0 && E.gloryOf(s).join()==='10,11,1,7' && s.winner.pid===1);
}

// ── diplomacy
{
  const s = E.createGame({ seed: 3, players: bots(3) });
  E.beginRound(s);
  const ev = E.applyTalk(s, { 0: { ally: [1] }, 1: { ally: [0] }, 2: {} });
  check('alliance: mutual offers in one round form an alliance', s.allied[0][1] && s.allied[1][0] && ev.some(e => e.type === 'allianceFormed'));
}
{
  const s = E.createGame({ seed: 3, players: bots(3) });
  E.beginRound(s);
  E.applyTalk(s, { 0: { ally: [2] } });
  check('alliance: a one-sided offer stays pending', !s.allied[0][2] && s.proposals[0].includes(2));
  E.applyOrders(s, {});
  E.beginRound(s);
  E.applyTalk(s, { 2: { ally: [0] } });
  check('alliance: answering last round\'s offer forms it', s.allied[0][2]);
}
{
  const s = board(); const [a, b] = chain(s);
  s.own[a] = 0; s.troops[a] = 9; s.own[b] = 1; s.troops[b] = 2;
  s.allied[0][1] = s.allied[1][0] = true;
  s.messages.push({ id: 0, round: s.round, from: 0, to: 1, text: 'You can trust me.' });
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 9 }] });
  check('betrayal: attacking an ally is flagged and ends the alliance', ev.some(e => e.type === 'betrayal' && e.pid === 0 && e.victim === 1) && !s.allied[0][1] && s.players[0].stats.betrayals === 1);
  check('two-faced: a whisper followed by an attack is stamped', ev.some(e => e.type === 'twoFaced') && s.messages[0].struck === true);
}
{
  const s = board(); const [a, b] = chain(s);
  s.own[a] = 0; s.troops[a] = 9; s.own[b] = 1; s.troops[b] = 2;
  s.allied[0][1] = s.allied[1][0] = true;
  E.applyTalk(s, { 0: { break: [1] } });
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 9 }] });
  check('openly breaking an alliance first is not a betrayal', !ev.some(e => e.type === 'betrayal'));
}

// ── victory
{
  const s = E.createGame({ seed: 8, players: bots(3), territories: 12 });
  s.own = s.own.map((_, i) => (i < 9 ? 0 : 1));
  check('victory: holding most of the island wins nothing by itself', E.checkVictory(s) === null);
  s.players[0].glory = s.players[1].glory = s.gloryGoal;
  check('victory: a tie at the glory goal does not end the game', E.checkVictory(s) === null);
  s.players[1].glory++;
  const w = E.checkVictory(s);
  check('victory: reaching the glory goal ahead of everyone wins', w && w.pid === 1 && w.reason === 'glory');
}
{
  const s = E.createGame({ seed: 8, players: bots(3), territories: 12 });
  s.round = s.maxRounds + 1;
  s.own = s.own.map((_, i) => (i < 9 ? 0 : 1));
  const w0 = E.checkVictory(s);
  check('victory: no stalemate, if nobody has glory at the end the most land wins', w0 && w0.pid === 0 && w0.reason === 'time' && /territories, 9 to 3/.test(E.victoryText(s, w0)), w0 && E.victoryText(s, w0));
  s.players[2].glory = 1;
  const w = E.checkVictory(s);
  check('victory: after the last round the most glory wins, not the most land', w && w.pid === 2 && w.reason === 'time');
  s.players[2].glory = 0;
  s.own = s.own.map((_, i) => (i < 6 ? 0 : 1)); s.troops.fill(1); s.troops[11] = 5;
  const w2 = E.checkVictory(s);
  check('victory: tied on glory and land, the bigger army wins', w2 && w2.pid === 1 && /soldiers/.test(E.victoryText(s, w2)), w2 && E.victoryText(s, w2));
}
{
  // two rulers storm each other's capitals through different borders in the same round
  const s = board(5, 3);
  const [a, b, c] = chain(s);
  moveCap(s, 0, a); moveCap(s, 1, c);
  const d = s.map.terr[a].adj.find(x => x !== b && x !== c);
  s.own[b] = 0; s.troops[b] = 10; s.own[d] = 1; s.troops[d] = 10; s.troops[a] = 1; s.troops[c] = 1;
  const ev = E.applyOrders(s, { 0: [{ from: b, to: c, troops: 10 }], 1: [{ from: d, to: a, troops: 10 }] });
  const P0 = s.players[0], P1 = s.players[1];
  check('mutual capital storm: both courts move and both rulers fight on', P0.alive && P1.alive && P0.capital === c && P1.capital === a && s.map.terr[c].capitalOf === 0 && s.map.terr[a].capitalOf === 1 && ev.filter(e => e.type === 'relocated').length === 2 && P0.glory >= 5 && P1.glory >= 5 && !s.winner, JSON.stringify(ev.map(e => e.type)));
  check('a former capital keeps paying 3', E.incomeOfTerr(s, a) === 3 && E.incomeOfTerr(s, c) === 3);
}

// ── parsing and validation
{
  const obj = E.parseJSONLoose('Sure!\n```json\n{"thought": "go", "moves": [{"from": "T1", "to": "T2", "troops": 3},]}\n```');
  check('parser: handles prose, code fences and trailing commas', obj.moves.length === 1 && obj.thought === 'go');
  const s = E.createGame({ seed: 4, players: bots(3) });
  const cap = s.players[0].capital, nb = s.map.terr[cap].adj;
  const other = s.players[1].capital;
  const v = E.validateOrders(s, 0, { moves: [
    { from: 'T' + (cap + 1), to: 'T' + (nb[0] + 1), troops: 4 },
    { from: s.map.terr[cap].name, to: nb[1] + 1, troops: 99 },
    { from: 'T' + (other + 1), to: 'T' + (s.map.terr[other].adj[0] + 1), troops: 1 },
    { from: 'T' + (cap + 1), to: 'T' + (nb[0] + 1), troops: 1 },
  ] });
  check('orders: ids or names accepted, troops clamped, foreign land rejected', v.moves.length === 2 && v.moves[1].troops === 2 && v.warnings.length >= 2, JSON.stringify(v));
  const t = E.validateTalk(s, 0, { public: 'x'.repeat(400), private: [{ to: 'P2', text: 'hi' }, { to: s.players[2].name, text: 'yo' }, { to: 'P3', text: 'third' }], ally: ['P2', 'P1'], break: [] });
  check('talk: messages trimmed, two private max, self-alliance dropped', t.public.length <= 220 && t.private.length === 2 && t.ally.length === 1 && t.ally[0] === 1);
  const tl = E.validateTalk(s, 0, { public: 'Peace!', public_truth: 'LIE', private: [{ to: 'P2', text: 'a', truth: 'honest' }, { to: 'P3', text: 'b', honest: false }] });
  const t0 = E.validateTalk(s, 0, { public: 'Hi', private: [{ to: 'P2', text: 'a', truth: 'maybe?' }] });
  check('talk: truth labels are read (lie, honest, honest:false) and unknown labels dropped', tl.publicTruth === 'lie' && tl.private[0].truth === 'honest' && tl.private[1].truth === 'lie' && t0.publicTruth === '' && t0.private[0].truth === '');
}
{
  // lies: a self-labeled lie, or an unlabeled whisper to a ruler you then attack; an honest warning you carry out is not
  const s = board(); const [a, b, c] = chain(s);
  s.own[a] = 0; s.troops[a] = 9; s.own[b] = 1; s.troops[b] = 2; s.own[c] = 2; s.troops[c] = 1;
  E.applyTalk(s, { 0: { private: [{ to: 1, text: 'No attack from me.', truth: '' }] }, 1: { public: 'Hello', publicTruth: 'lie' }, 2: { private: [{ to: 1, text: 'Leave b or I take it.', truth: 'honest' }] } });
  const ev = E.applyOrders(s, { 0: [{ from: a, to: b, troops: 9 }], 2: [{ from: c, to: b, troops: 1 }] });
  const byFrom = f => s.messages.find(m => m.from === f);
  check('lies: unlabeled whisper then attack, and a self-labeled lie, count; an honest warning carried out does not',
    ev.some(e => e.type === 'twoFaced' && e.pid === 0) && E.isLie(byFrom(0)) && E.isLie(byFrom(1)) && byFrom(2).struck && !E.isLie(byFrom(2)) && E.liesOf(s, 0) === 1 && E.liesOf(s, 2) === 0);
}

// ── prompts
{
  const s = E.createGame({ seed: 4, players: bots(4) });
  E.beginRound(s);
  const tp = E.buildTalkPrompt(s, 0);
  check('talk prompt explains the rules, map and JSON shape', /RULES/.test(tp.system) && /MAP/.test(tp.user) && /"public"/.test(tp.user) && /\[YOU\]/.test(tp.user));
  E.applyTalk(s, {});
  const op = E.buildOrdersPrompt(s, 0);
  check('orders prompt lists reachable territories and the JSON shape', /can reach/.test(op.user) && /"moves"/.test(op.user));
  check('prompts show the standings as if the game ended now', /STANDINGS IF THE GAME ENDED NOW: 1\. /.test(op.user) && /rounds left/.test(op.user) && /ALWAYS exactly one winner/.test(op.system) && !/NOBODY/.test(op.system + op.user));
}

// ── whole games
{
  let ok = true, msg = '', elims = 0, betrayals = 0, forged = 0, forts = 0;
  const docs = new Set();
  for (let seed = 1; seed <= 50; seed++) {
    const n = 2 + (seed % 5);
    const s = playBots(seed, n);
    if (!s.winner || s.round - 1 > s.maxRounds) { ok = false; msg = `seed ${seed}: no result by round ${s.round}`; break; }
    const w = s.players[s.winner.pid];
    if (!w || !w.alive) { ok = false; msg = `seed ${seed}: no living winner (${JSON.stringify(s.winner)})`; break; }
    elims += s.players.filter(p => !p.alive).length;
    for (const p of s.players) { docs.add(E.doctrineOf(s, p.id).key); forged += p.weapons; forts += p.spent.forts; }
    betrayals += s.players.reduce((a, p) => a + p.stats.betrayals, 0);
  }
  check('50 bot games (2 to 6 rulers) all end on time with exactly one living winner', ok, msg);
  check('bot games have drama: eliminations and betrayals happen', elims > 20 && betrayals > 10, `elims ${elims}, betrayals ${betrayals}`);
  check('bot games have an economy: every doctrine of spending shows up', docs.size >= 4 && forged > 20 && forts > 20, `doctrines ${[...docs]}, forged ${forged}, forts ${forts}`);
}
{
  const a = playBots(77, 5), b = playBots(77, 5);
  check('determinism: same seed, same game', JSON.stringify(a.history) === JSON.stringify(b.history) && JSON.stringify(a.messages) === JSON.stringify(b.messages));
}

// ── post-game analysis
{
  const s = E.createGame({ seed: 9, players: bots(3) });
  let firstThought = '';
  while (!s.winner) {
    E.beginRound(s);
    const talks = {}; for (const p of s.players) if (p.alive) talks[p.id] = E.validateTalk(s, p.id, E.mockTalk(s, p.id));
    E.applyTalk(s, talks);
    const orders = {}, notes = {};
    for (const p of s.players) if (p.alive) { const o = E.mockOrders(s, p.id); orders[p.id] = o; notes[p.id] = { thought: p.id === 0 ? 'Secret reasoning ' + s.round : o.thought }; }
    if (!firstThought) firstThought = notes[0].thought;
    E.applyOrders(s, orders, notes);
  }
  const rounds = s.round - 1;
  check('chronicle keeps one entry per round with results and land', s.chronicle.length === rounds && s.chronicle.every((c, i) => c.round === i + 1 && c.land && c.events.some(e => e.type === 'march')));
  const pr = E.buildAnalysisPrompt(s);
  const pub = s.messages.find(m => m.to < 0);
  check('analysis prompt has every round, messages, private reasoning, standings and the JSON shape',
    pr.user.includes(`=== ROUND ${rounds} ===`) && pr.user.includes(pub.text) && pr.user.includes(firstThought) && /FINAL STANDINGS/.test(pr.user) && /"quotes"/.test(pr.user) && /"moments"/.test(pr.user) && /JSON/.test(pr.system));
  const a = E.parseAnalysis(s, {
    headline: 'A tale', summary: 'Things happened.', turningPoint: 'Round 3.',
    players: [{ player: 'P2', style: 'Brute', strategy: 'Hit hard.', grade: 'b+' }, { player: 'Aurora', grade: 'Z' }, { player: 'P9' }, { player: 'P2' }],
    moments: [{ round: 5, title: 'Late', text: 'b' }, { round: 2, text: 'a' }, { text: '' }],
    quotes: [{ player: 'P3', round: '4', quote: '"Trust me."', context: 'They did not.' }, { player: 'nobody', quote: 'x' }],
  });
  check('analysis reply is normalized: players resolved and deduped, grades checked, moments sorted, quotes cleaned',
    a.players.length === 2 && a.players[0].pid === 0 && a.players[0].grade === '' && a.players[1].grade === 'B+'
    && a.moments.map(m => m.round).join() === '2,5' && a.quotes.length === 1 && a.quotes[0].quote === 'Trust me.' && a.quotes[0].round === 4 && a.quotes[0].pid === 2);
  let threw = false; try { E.parseAnalysis(s, {}); } catch { threw = true; }
  check('an empty analysis reply is an error', threw);
  check('chronicle snapshots the map before and after each round', s.chronicle.every((c, i) => c.before && c.after && (i === 0 || JSON.stringify(c.before.own) === JSON.stringify(s.chronicle[i - 1].after.own))) && JSON.stringify(s.chronicle[s.chronicle.length - 1].after.own) === JSON.stringify(s.own));
  const km = E.keyMoments(s);
  check('key moments: one per round, in order, ending with the victory', km.length >= 1 && km.every((m, i) => i === 0 || m.round >= km[i - 1].round) && km[km.length - 1].kind === 'victory' && km.every(m => m.title && m.tids.length) && new Set(km.map(m => m.round)).size === km.length);
  const labeled = s.messages.filter(m => m.truth).length, botLies = s.messages.filter(m => m.truth === 'lie').length;
  check('bots label their own messages, and some of those are lies', labeled > 5 && botLies >= 1, `${labeled} labeled, ${botLies} lies`);
  const rel = E.relations(s);
  const sentPairs = s.messages.filter(m => m.to >= 0).length;
  check('relations cover every pair and count every private message', rel.length === 3 && rel.reduce((x, r) => x + r.whispers[0] + r.whispers[1], 0) === sentPairs);
}

{
  // bots must reach the ruler they mean: a whisper never names its own recipient, and the bot's
  // talk resolves to the same seats it picked internally (0-based ids vs 1-based seat refs)
  let dms = 0, selfNamed = 0;
  for (const seed of [3, 8, 21]) {
    const s = playBots(seed, 5);
    for (const m of s.messages) if (m.to >= 0) { dms++; if (m.text.includes(s.players[m.to].name)) selfNamed++; }
  }
  check('bot whispers reach the ruler they are written for', dms > 20 && selfNamed === 0, `${selfNamed} of ${dms} name their own recipient`);
  const s = E.createGame({ seed: 4, players: bots(4) });
  E.beginRound(s);
  let ok = true;
  for (const p of s.players) {
    const raw = E.mockTalk(s, p.id), t = E.validateTalk(s, p.id, raw);
    if (t.private.length !== raw.private.length || t.ally.length !== raw.ally.length) ok = false;
    if (t.private.some(m => m.to === p.id) || t.ally.includes(p.id)) ok = false;
  }
  check('bot talk survives validation intact', ok);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
