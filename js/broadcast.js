/* The broadcast reads a delayed copy while the engine is already a round ahead.
   Keep the map, scores and tactical commentary on the same play. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Broadcast = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function begin(s, view) {
    const chronicle = s.chronicle.slice(), current = chronicle.pop();
    chronicle.push({ ...current, events: [] });
    const players = s.players.map(p => ({ ...p, stats: { ...p.stats }, spent: { ...p.spent } }));
    view.caps = players.map(p => p.capital);
    view.alive = players.map(p => p.alive);
    view.allied = s.allied.map(row => row.slice());
    return { ...s, ...view, players, chronicle, history: s.history.slice(), messages: s.messages.map(m => ({ ...m })) };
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
      case 'twoFaced': for (const id of e.msgIds) board.messages[id].struck = true; break;
      case 'betrayal':
        p.stats.betrayals++;
        board.allied[e.pid][e.victim] = board.allied[e.victim][e.pid] = false;
        break;
      case 'battle': if (e.glory) board.players[e.winner].glory += e.glory; break;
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
      : moves.length > targets.length ? 'Pincer move' : targets.length > 1 ? 'Split push'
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
      if (e.type === 'eliminated' && e.pid === pid) results.push('Eliminated');
    }
    return { label, orders: parts.join(' · ') || 'No purchases or moves', result: results.join(' · ') };
  }

  function turningPoint(e) {
    const [first, second] = e.forces;
    if (first.pow === second.pow) return 'Tied on power. The defender keeps the land with nobody left.';
    if (!second.pow) return 'Unguarded. The entire force gets through.';
    if (first.def && first.troops * 2 < second.pow && second.pow !== e.forces[2]?.pow) return `The fort adds ${first.pow - first.troops * 2} power. Without it, the defense falls.`;
    if (!first.def && first.troops * 2 <= second.pow) return `The upgrade adds ${first.pow - first.troops * 2} power and flips the result.`;
    return `A margin of ${first.pow - second.pow} power. ${e.left === 1 ? 'Just one survivor.' : `${e.left} soldiers survive.`}`;
  }
  return { begin, reveal, matchup, tactic, turningPoint };
});
