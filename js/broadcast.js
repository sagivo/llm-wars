/* The broadcast reads a delayed copy while the engine is already a round ahead.
   Keep the map, scores and tactical commentary on the same play. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./engine.js'));
  else root.Broadcast = factory(root.Engine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';

  function begin(s, view) {
    const chronicle = s.chronicle.slice(), current = chronicle.pop();
    chronicle.push({ ...current, events: [] });
    const players = s.players.map(p => ({ ...p, stats: { ...p.stats }, spent: { ...p.spent } }));
    view.caps = players.map(p => p.capital);
    view.alive = players.map(p => p.alive);
    view.allied = s.allied.map(row => row.slice());
    view.gates = current.before.own;
    return { ...s, ...view, players, chronicle, vaults: current.vaults?.slice(), history: s.history.slice(), messages: s.messages.map(m => ({ ...m })) };
  }

  // Territory changes, reinforcements and troop counts come directly from the map view.
  function reveal(board, e) {
    const p = board.players[e.pid];
    board.chronicle.at(-1).events.push(e);
    switch (e.type) {
      case 'spend':
        p.gold = e.gold;
        if (e.forge) p.weapons = e.forge;
        break;
      case 'double': p.double = false; break;
      case 'vault':
        board.vaults = board.vaults.filter(v => v.a !== e.a);
        board.allied[e.a][e.b] = board.allied[e.b][e.a] = false;
        for (const id of e.recipients) board.players[id].gold += e.gold / e.recipients.length;
        break;
      case 'twoFaced': for (const id of e.msgIds) board.messages[id].struck = true; break;
      case 'betrayal':
        p.stats.betrayals++;
        board.allied[e.pid][e.victim] = board.allied[e.victim][e.pid] = false;
        break;
      case 'clash':
        if (board.inFlight) for (const m of board.inFlight) {
          if (m.from === e.a.from && m.to === e.a.to || m.from === e.b.from && m.to === e.b.to) m.troops = e.winner===m.pid ? e.left : 0;
        }
        break;
      case 'reinforce':
      case 'battle':
        if (board.inFlight) board.inFlight = board.inFlight.filter(m => m.to !== e.tid);
        if (e.glory) board.players[e.winner].glory += e.glory;
        break;
      case 'relocated': board.caps[e.pid] = p.capital = e.to; break;
      case 'eliminated':
        board.alive[e.pid] = p.alive = false;
        p.out = { round: board.round, by: e.by };
        for (const q of board.players) board.allied[q.id][p.id] = board.allied[p.id][q.id] = false;
        if (e.heir >= 0) board.players[e.heir].gold += e.loot;
        p.gold = 0;
        break;
      case 'beacon': if (p) p.glory += e.glory; break;
    }
  }

  const sum = moves => moves.reduce((n, m) => n + m.troops, 0);

  // An edit picks *messages*, not a pair of conversation partners. Two successive
  // speakers may be talking to different people, or addressing everyone.
  function dialogue(events, voices, clips) {
    const messages = events.filter(e => e.type === 'say' || e.type === 'whisper');
    const selected = voices ? voices.map(([pid, n]) => n
      ? messages.filter(m => m.pid === pid && m.type === 'whisper')[n - 1]
      : messages.find(m => m.pid === pid && m.type === 'say'))
      : clips.map((clip, pid) => messages.find(m => m.pid === pid && m.text.includes(clip)));
    return selected.map((m, i) => ({ ...m, clip: clips?.[i] ?? m.text }));
  }

  // Preserve one orders-phase position for the analyst. No map generation, new model
  // decisions or time travel beyond that round: every other order is held constant.
  function fork(s) {
    return structuredClone({ ...s, rng: null, history: [], lastEvents: [],
      chronicle: [s.chronicle.at(-1)], map: { terr: s.map.terr.map(({ id, adj, name, rich, capitalOf, formerCapital }) =>
        ({ id, adj, name, rich, capitalOf, formerCapital })) } });
  }
  function turningMove(before, orders, actual) {
    const round = actual.chronicle.at(-1), site = before.beacon.tid;
    const candidates = new Set([site, ...round.events.filter(e => e.type === 'battle' && e.defender >= 0).map(e => e.tid)]);
    let best = null;
    for (const p of before.players) {
      if (!p.alive) continue;
      const id = p.id, order = orders[id], moves = order?.moves || [];
      for (const m of moves) {
        for (const to of [m.from, ...candidates]) {
          if (to === m.to || (to !== m.from && !E.isAdjacent(before, m.from, to))) continue;
          const changed = to === m.from ? moves.filter(x => x !== m) : moves.map(x => x === m ? { ...m, to } : x);
          const alt = structuredClone(before);
          const events = E.applyOrders(alt, { ...orders, [id]: { ...order, moves: changed } });
          const real = actual.players[id], other = alt.players[id];
          const delta = other.glory - real.glory;
          const swing = alt.players.reduce((n, q) => n + Math.abs(q.glory - actual.players[q.id].glory), 0);
          const survived = real.alive !== other.alive;
          const winnerChanged = alt.winner?.pid !== actual.winner?.pid;
          if (!survived && !swing && !winnerChanged) continue;
          const score = 100 * winnerChanged + 30 * survived + 3 * Math.abs(delta) + swing + (to === m.from ? 1 : 0);
          if (best && best.score >= score) continue;
          const place = t => before.map.terr[t].name;
          const question = to === m.from ? `What if ${p.name} kept ${m.troops} at ${place(m.from)}?`
            : `What if ${p.name} sent ${m.troops} to ${place(to)} instead of ${place(m.to)}?`;
          const leader = s => s.winner ? `${s.players[s.winner.pid].name} wins` : `${s.players[E.rankings(s)[0]].name} leads`;
          const who = !delta && !survived ? alt.players.find(q => q.glory !== actual.players[q.id].glory)?.id ?? id : id;
          const line = s => `${s.players[who].name}: ${s.players[who].alive ? s.players[who].glory + ' glory' : 'eliminated'} · ${leader(s)}`;
          const fight = events.find(e => e.type === 'battle' && e.tid === to);
          let detail = '';
          if (fight) {
            const [first, second] = fight.forces;
            const name = f => alt.players[f.pid]?.name || 'Militia';
            detail = first.pow === second.pow ? `A tie at ${place(to)} would leave the defender in control.`
              : `${name(first)} would beat ${name(second)} at ${place(to)} by ${first.pow - second.pow} power (${first.troops} × ${first.str} = ${first.pow} against ${second.pow}).`;
          }
          best = { score, id, from: m.from, to, move: m, question, detail, actual: line(actual), alternate: line(alt),
            after: alt.chronicle.at(-1).after, glory: E.gloryOf(alt), winner: alt.winner?.pid };
        }
      }
    }
    return best;
  }
  // One call worth following on camera. Choose using commitments, never their results.
  function matchup(s, c, follow) {
    const moves = c.events.find(e => e.type === 'march')?.moves || [];
    const { tid, due, value } = c.beacon;
    const name = t => s.map.terr[t].name;
    const doubles = c.events.filter(e => e.type === 'double').map(e => e.pid);
    const targets = [...new Set(moves.map(m => m.to).concat(doubles.length ? [tid] : []))];
    const plays = targets.map(t => {
      const incoming = moves.filter(m => m.to === t), owner = c.before.own[t];
      const attackers = incoming.filter(m => m.pid !== owner);
      const runners = [...new Set(incoming.map(m => m.pid))];
      const ids = [...new Set([...runners, owner, ...(t === tid ? doubles : [])])].filter(id => id >= 0);
      const capital = c.before.caps.includes(t) && attackers.length;
      const priority = (ids.includes(follow) ? 50 : 0) + (t === tid ? (due === c.round ? 12 : 6) : 0) + (capital ? 10 : 0) + runners.length + (owner >= 0 && attackers.length ? 3 : 0);
      return { t, incoming, ids, capital, priority, owner, runners };
    }).sort((a, b) => b.priority - a.priority);
    if (!plays.length) return null;
    const { t, incoming, ids, capital, owner, runners } = plays[0];
    const player = id => s.players[id].name;
    const main = runners.sort((a, b) => sum(incoming.filter(m => m.pid === b)) - sum(incoming.filter(m => m.pid === a)))[0] ?? doubles[0];
    const push = incoming.filter(m => m.pid === main);
    let label, title, detail;
    if (t === tid && doubles.length) {
      label = 'Double played';
      title = doubles.length > 2 ? `${doubles.length} rulers risk their Doubles` : `${doubles.map(player).join(' + ')} risk${doubles.length === 1 ? 's' : ''} a Double`;
      detail = `Hold ${name(t)} for +${value * 2} glory. Miss and the token is gone.`;
    } else if (capital) {
      label = 'Capital under pressure';
      title = `${player(owner)} could go out at ${name(t)}`;
      detail = `${sum(incoming.filter(m => m.pid !== owner))} incoming. A fallen capital costs the whole realm.`;
    } else if (runners.length > 1) {
      label = t === tid ? 'Beacon rush' : 'Collision course';
      title = `${runners.length} rulers converge on ${name(t)}`;
      detail = runners.map(id => `${player(id)} sends ${sum(incoming.filter(m => m.pid === id))}`).join(' · ');
    } else {
      label = push.length > 1 ? 'Pincer move' : t === tid ? owner === main ? 'Beacon defense' : 'Beacon run' : owner === main ? 'Reinforcement' : 'Orders revealed';
      title = `${player(main)} sends ${sum(push)} to ${name(t)}`;
      detail = push.length > 1 ? `Forces from ${push.map(m => name(m.from)).join(' and ')} combine on arrival.`
        : t === tid ? `No building here. ${due === c.round ? 'Only soldiers still standing at the bell score.' : 'They need to last through next round.'}`
        : owner >= 0 ? `${player(owner)} holds it with ${c.before.troops[t]} before orders.`
        : `Taking it adds ${s.map.terr[t].rich ? 3 : 1} gold per round.`;
    }
    const featured = ids.includes(follow) ? follow : (t === tid && doubles.length ? doubles[0] : main);
    return { label, title, detail, ids, t, incoming, featured };
  }

  function tactic(s, c, pid) {
    const events = c.events, march = events.find(e => e.type === 'march');
    if (!march) return null;
    const name = t => s.map.terr[t].name;
    const moves = march.moves.filter(m => m.pid === pid);
    const spend = events.find(e => e.type === 'spend' && e.pid === pid);
    const doubled = events.some(e => e.type === 'double' && e.pid === pid);
    const targets = [...new Set(moves.map(m => m.to))];
    const caps = targets.some(t => c.before.caps.includes(t) && c.before.own[t] !== pid);
    const parts = [];
    if (doubled) parts.push('Double played');
    if (spend?.forge) parts.push(`Attack level ${spend.forge}`);
    if (spend?.forts.length) parts.push(`Fortified ${spend.forts.map(([t]) => name(t)).join(', ')}`);
    if (spend?.recruits.length) parts.push(`Recruited ${spend.recruits.reduce((n, [, count]) => n + count, 0)}`);
    if (spend?.gold) parts.push(`Saved ${spend.gold} gold`);
    for (const t of targets) parts.push(`${sum(moves.filter(m => m.to === t))} → ${name(t)}`);
    const betray = events.find(e => e.type === 'betrayal' && e.pid === pid);
    const label = betray ? 'Betrayal' : caps ? 'Capital rush' : doubled ? 'Double down'
      : targets.includes(c.beacon.tid) ? c.before.own[c.beacon.tid] === pid ? 'Beacon defense' : 'Beacon run'
      : s.siege && targets.some(t=>c.before.own[t]!==pid && E.pincer(moves,pid,t)) ? 'Pincer attempt' : targets.length > 1 ? 'Split push'
      : moves.some(m => m.attack) ? moves[0].target < 0 ? 'Expansion' : 'Raid'
      : spend?.forts.length ? 'Digging in' : moves.length ? 'Regroup' : spend ? 'Building up' : 'Hold position';
    const results = [];
    for (const e of events) {
      if (e.type === 'clash' && [e.a.pid, e.b.pid].includes(pid) && e.winner !== pid) results.push('Stopped at the border');
      if (e.type === 'battle' && e.forces.some(f => f.pid === pid)) {
        const verb = e.winner === pid ? (e.captured ? 'Took' : 'Held') : e.defender === pid ? 'Lost' : 'Denied at';
        results.push(`${verb} ${name(e.tid)}${e.glory && e.winner === pid ? ` +${e.glory}` : ''}`);
      }
      if (e.type === 'beacon' && e.pid === pid) results.push(`Beacon +${e.glory}`);
      if (e.type === 'beacon' && e.pid !== pid && doubled) results.push('Double lost');
      if (e.type === 'vault' && e.recipients.includes(pid)) results.push(`Vault +${e.gold / e.recipients.length} gold`);
      if (e.type === 'eliminated' && e.pid === pid) results.push('Eliminated');
    }
    return { label, orders: parts.join(' · ') || 'No purchases or moves', result: results.join(' · ') };
  }

  function turningPoint(e) {
    const [first, second] = e.forces;
    if (first.pow === second.pow) return 'Tied on power. The defender keeps the land with nobody left.';
    if (!second.pow) return 'Unguarded. The entire force gets through.';
    if (first.flank && first.pow - first.troops <= second.pow) return `Two roads added ${first.troops} power. Without the pincer: ${first.pow - first.troops} against ${second.pow}. ${e.left === 1 ? 'One survivor.' : `${e.left} survived.`}`;
    if (e.gate && !e.gate.wall && !first.def) {
      const defender=e.forces.find(f=>f.def);
      if (defender.pow+defender.troops>=first.pow) return `Encirclement cost the defense ${defender.troops} power. With the wall, the capital holds.`;
    }
    if (first.def && e.gate?.wall && first.pow-first.troops < second.pow) return `The outer wall adds ${first.troops} power. Without it, the capital falls.`;
    if (first.flank) return `Two columns arrived together for +${first.troops} power. ${e.left} survived.`;
    if (first.pow - second.pow === 1 && !first.def && first.troops < second.troops) return `Outnumbered ${first.troops} to ${second.troops}, the attackers win by one power. Only one soldier survives.`;
    if (first.def && first.troops * 2 < second.pow && second.pow !== e.forces[2]?.pow) return `The defenses add ${first.pow - first.troops * 2} power. Without them, the town falls.`;
    if (!first.def && first.troops * 2 <= second.pow) return `The upgrade adds ${first.pow - first.troops * 2} power and flips the result.`;
    return `A margin of ${first.pow - second.pow} power. ${e.left === 1 ? 'Just one survivor.' : `${e.left} soldiers survive.`}`;
  }
  return { begin, reveal, dialogue, matchup, tactic, turningPoint, fork, turningMove };
});
