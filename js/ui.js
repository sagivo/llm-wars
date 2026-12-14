/* LLM Wars — controller: match flow, pacing, panels, human play, setup and victory. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = id => `<svg><use href="#i-${id}"/></svg>`;
  const E = window.Engine;

  // ───────────── game clock: pause and speed apply to every wait and animation ─────────────
  const Clock = { t: 0, last: performance.now(), speed: 1, paused: false, waiters: [] };
  function frame() {
    const n = performance.now();
    const dt = Math.min(100, n - Clock.last);
    Clock.last = n;
    if (!Clock.paused) Clock.t += dt * Clock.speed;
    if (Clock.waiters.length) {
      const due = Clock.waiters.filter(w => Clock.t >= w.t);
      if (due.length) { Clock.waiters = Clock.waiters.filter(w => Clock.t < w.t); due.forEach(w => w.res()); }
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  class Cancel extends Error {}
  function wait(ms) {
    const tk = App.token;
    return new Promise(res => Clock.waiters.push({ t: Clock.t + ms, res })).then(() => { if (tk !== App.token) throw new Cancel(); });
  }
  function guard(tk) { if (tk !== App.token) throw new Cancel(); }
  function serial() { let chain = Promise.resolve(); return { push(fn) { chain = chain.then(fn); return chain; }, get done() { return chain; } }; }

  const App = { g: null, mv: null, token: 0, setup: null, usage: {}, human: null, homeOpen: true, thinking: new Set(), fumbled: {} };
  window.__app = App;

  // ───────────── names ─────────────
  function prettyModel(ref) {
    const { model } = LLM.parseRef(ref);
    let m = model.split('/').pop().replace(/[:@].*$/, '');
    let parts = m.split(/[-_ ]+/).filter(Boolean).filter(x => !/^(\d{8}|\d{4}|latest|preview|instruct|versatile|a\d+b)$/i.test(x));
    const out = [];
    for (let i = 0; i < parts.length; i++) {
      let p = parts[i];
      if (/^gpt$/i.test(p) && parts[i + 1] && /^[\d.o]+$/i.test(parts[i + 1])) { out.push('GPT-' + parts[++i]); continue; }
      if (/^\d$/.test(p) && out.length && /^\d+$/.test(out[out.length - 1].split(' ').pop()) && /\d$/.test(out[out.length - 1])) { out[out.length - 1] += '.' + p; continue; }
      if (/^\d+b$/i.test(p)) p = p.toUpperCase();
      else if (/^(gpt|oss|glm|ai)$/i.test(p)) p = p.toUpperCase();
      else p = p.charAt(0).toUpperCase() + p.slice(1);
      out.push(p);
    }
    return out.join(' ') || model;
  }
  function initials(p) {
    if (p.kind === 'human') return 'YOU';
    const t = p.name.split(/\s+/);
    return (t[0][0] + (t[1] ? t[1][0] : t[0][1] || '')).toUpperCase();
  }
  function subtitle(p) {
    if (p.kind === 'human') return 'Human player';
    if (p.kind === 'bot') return (E.PERSONAS[p.persona] || {}).label + ' bot';
    return p.model;
  }
  const avatar = (p, cls, crown) => `<div class="avatar ${cls || ''}" data-pid="${p.id}" style="--pc:${p.color}">${crown ? `<svg class="crown"><use href="#i-crown"/></svg>` : ''}${esc(initials(p))}</div>`;
  const pn = p => `<span class="pn" data-pid="${p.id}" style="--c:${p.color}">${esc(p.name)}</span>`;
  const VERB = { takes: 'take', claims: 'claim', captures: 'capture', 'storms the capital': 'storm the capital', holds: 'hold', offers: 'offer', pushes: 'push', absorbs: 'absorb', attacks: 'attack', wins: 'win', 'is out': 'are out', 'openly ends its': 'openly end your', its: 'your' };
  const vb = (p, v) => (p && p.kind === 'human' ? (VERB[v] || v) : v);

  // ───────────── setup ─────────────
  function demoSetup() {
    const order = E.BOT_PERSONAS.slice();
    const seats = [0, 1, 2, 3, 4].map(i => ({ kind: 'bot', persona: order[i] }));
    return { seats, rounds: 12, size: 'normal' };
  }
  function savedSetup() { return LLM.store.get('setup', null); }

  function startMatch(setup, opts) {
    opts = opts || {};
    App.token++;
    const tk = App.token;
    const old = Clock.waiters; Clock.waiters = []; old.forEach(w => w.res());
    Clock.paused = false; syncPlayBtn();
    if (opts.speed) setSpeed(opts.speed);
    App.setup = setup;
    App.background = !!opts.background;
    const used = {};
    const players = setup.seats.map((s, i) => {
      let name = s.kind === 'human' ? 'You' : s.kind === 'bot' ? E.BOT_NAMES[i] : prettyModel(s.model);
      used[name] = (used[name] || 0) + 1;
      if (used[name] > 1) name += ' ' + ['', '', 'II', 'III', 'IV', 'V', 'VI'][used[name]];
      return { name, kind: s.kind, model: s.kind === 'llm' ? s.model : null, persona: s.kind === 'bot' ? s.persona : s.kind === 'llm' ? 'opportunist' : null };
    });
    const P = players.length;
    const per = setup.size === 'small' ? 3 : setup.size === 'large' ? 5 : 4;
    const seed = opts.seed || (Math.random() * 2 ** 31) >>> 0;
    const g = E.createGame({ seed, players, maxRounds: setup.rounds || 12, territories: P * per + (P === 2 ? 6 : 2) });
    App.g = g;
    App.usage = {}; App.fumbled = {}; App.lastPlan = {}; App.lastQuote = {}; App.thinking.clear();
    setFollow(-1); closeSheet(); $('.side.right').classList.remove('composing');
    App.humanPid = g.players.findIndex(p => p.kind === 'human');
    App.human = null;
    App.lastMoves = [];
    App.mv.setGame(g);
    App.mv.thinking.clear();
    $('#feed').innerHTML = '';
    $('#feed').classList.toggle('fair', App.humanPid >= 0);
    $('.feed-sub').textContent = App.humanPid >= 0 ? 'Rivals\' private messages and plans stay hidden until the end' : 'You see everything, including private messages';
    $('#composer').hidden = true; $('#orders-bar').hidden = true; $('#picker').hidden = true;
    $('#round-of').textContent = '/ ' + g.maxRounds;
    $('#share-goal').textContent = `First to ${g.winCount} of ${g.map.terr.length} wins`;
    $('#cost').hidden = !g.players.some(p => p.kind === 'llm');
    updateCost();
    setPhase('talk');
    renderPlayers();
    caption('', '');
    runMatch(tk).catch(e => {
      if (e instanceof Cancel) return;
      console.error(e);
      toast('Something went wrong: ' + e.message, true);
    });
  }

  // ───────────── the match loop ─────────────
  async function runMatch(tk) {
    const g = App.g;
    await wait(App.background ? 300 : 600);
    feedSys('flag', `The island of ${g.map.terr.length} territories awaits ${g.players.length} rulers. First to ${g.winCount} wins.`, 'war');
    while (!g.winner) {
      await playRound(tk);
      guard(tk);
    }
    await finish(tk);
  }

  async function playRound(tk) {
    const g = App.g, mv = App.mv;
    const landBefore = E.landCounts(g);
    const growth = E.beginRound(g);
    setPhase('talk');
    $('#round-label').textContent = 'Round ' + g.round;
    feedRound(g.round);
    renderPlayers();
    const left = g.maxRounds - g.round;
    const roundBanner = banner('round', left === 0 ? 'Final round' : left === 1 ? 'Two rounds left' : `${g.maxRounds - g.round + 1} rounds left`, 'Round ' + g.round, '', 1100);
    if (growth.length) {
      await wait(350);
      for (const [t, n] of growth[0].gains) { mv.setTroops(t, g.troops[t]); mv.floater(t, '+' + n, '#9CF5C6'); }
    }
    await roundBanner;
    guard(tk);

    // ── TALK ──
    caption(`Round ${g.round}: diplomacy`, 'Everyone is writing at the same time');
    const alive = g.players.filter(p => p.alive);
    const hold = App.humanPid >= 0 && g.players[App.humanPid].alive;
    const talks = {};
    const q = serial();
    const arrived = [];
    await Promise.all(alive.map(p => getTalk(p.id, tk).then(t => {
      talks[p.id] = t;
      if (hold) arrived.push(p.id); else q.push(() => revealTalk(p.id, t, tk));
    })));
    guard(tk);
    for (const pid of arrived) q.push(() => revealTalk(pid, talks[pid], tk));
    await q.done;
    guard(tk);
    const tev = E.applyTalk(g, talks);
    await revealDiplomacy(tev, tk);
    renderPlayers();

    // ── ORDERS ──
    setPhase('orders');
    caption('Secret orders', 'Each ruler picks up to 3 moves. All armies move at the same moment.');
    const orders = {};
    const thoughts = [];
    await Promise.all(alive.map(p => getOrders(p.id, tk).then(o => {
      orders[p.id] = o.moves;
      if (o.thought && g.players[p.id].kind === 'llm') { if (hold) thoughts.push([p.id, o.thought]); else feedThought(p.id, o.thought, 'orders'); }
    })));
    guard(tk);
    for (const [pid, th] of thoughts) feedThought(pid, th, 'orders');
    await wait(250);

    // ── BATTLE ──
    setPhase('battle');
    mv.planned = [];
    const ev = E.applyOrders(g, orders);
    await animateBattle(ev, tk);
    mv.syncFromState();
    renderPlayers();
    feedRecap(g.round - 1, landBefore, E.landCounts(g));
    await wait(500);
  }

  // ───────────── thinkers ─────────────
  function usageOf(pid) { return App.usage[pid] || (App.usage[pid] = { calls: 0, fails: 0, inTok: 0, outTok: 0, cost: 0, ms: 0 }); }
  function setThinking(pid, on) {
    if (on) App.thinking.add(pid); else App.thinking.delete(pid);
    App.mv.setThinking(pid, on);
    renderTyping();
    renderPlayers();
  }
  async function getTalk(pid, tk) {
    const g = App.g, p = g.players[pid];
    if (p.kind === 'human') return humanTalk(pid, tk);
    if (p.kind === 'bot') {
      setThinking(pid, true);
      await wait(250 + Math.random() * 900);
      setThinking(pid, false);
      return E.validateTalk(g, pid, E.mockTalk(g, pid));
    }
    return callModel(pid, 'talk', tk);
  }
  async function getOrders(pid, tk) {
    const g = App.g, p = g.players[pid];
    if (p.kind === 'human') return humanOrders(pid, tk);
    if (p.kind === 'bot') {
      setThinking(pid, true);
      await wait(200 + Math.random() * 600);
      setThinking(pid, false);
      return E.mockOrders(g, pid);
    }
    return callModel(pid, 'orders', tk);
  }
  async function callModel(pid, phase, tk) {
    const g = App.g, p = g.players[pid];
    const prompt = phase === 'talk' ? E.buildTalkPrompt(g, pid) : E.buildOrdersPrompt(g, pid);
    const u = usageOf(pid);
    setThinking(pid, true);
    let res = null;
    try {
      res = await LLM.chat(p.model, prompt.system, prompt.user, { maxTokens: phase === 'talk' ? 4000 : 3000, timeoutSec: Math.max(60, LLM.settings().timeoutSec || 0) });
      u.calls++; u.inTok += res.inTok || 0; u.outTok += res.outTok || 0; u.cost += res.cost || 0; u.ms += res.ms || 0;
      updateCost();
      guard(tk);
      let obj;
      try { obj = E.parseJSONLoose(res.text); }
      catch (e) {
        // one retry: remind the model of the format
        console.warn(`[${p.name}] unparseable reply (stop: ${res.finish}):`, res.text);
        res = await LLM.chat(p.model, prompt.system, prompt.user + '\n\nIMPORTANT: Reply with ONLY the JSON object described above. No other text.', { maxTokens: phase === 'talk' ? 4000 : 3000, timeoutSec: Math.max(60, LLM.settings().timeoutSec || 0) });
        u.calls++; u.inTok += res.inTok || 0; u.outTok += res.outTok || 0; u.cost += res.cost || 0; u.ms += res.ms || 0;
        updateCost();
        guard(tk);
        try { obj = E.parseJSONLoose(res.text); } catch (e2) { console.warn(`[${p.name}] unparseable reply (retry, stop: ${res.finish}):`, res.text); throw new Error(res.finish === 'refusal' ? 'the provider\'s safety filter stopped the reply' : 'reply was not valid JSON, twice'); }
      }
      if (phase === 'talk') return E.validateTalk(g, pid, obj);
      const out = E.validateOrders(g, pid, obj);
      if (out.warnings.length) feedFumble(pid, `gave ${out.warnings.length} illegal order${out.warnings.length > 1 ? 's' : ''} (${out.warnings[0]}); ${out.warnings.length > 1 ? 'they were' : 'it was'} skipped.`, true);
      if (out.adjusted.length) feedFumble(pid, `ordered more troops than it had (${out.adjusted.join(', ')}), so it sent everything there.`, true);
      return out;
    } catch (e) {
      if (e instanceof Cancel || tk !== App.token) throw new Cancel();
      if (!res) u.calls++;
      u.fails++; p.stats.fumbles++;
      App.fumbled[pid] = (App.fumbled[pid] || 0) + 1;
      feedFumble(pid, `fumbled its ${phase === 'talk' ? 'diplomacy' : 'orders'} (${e.message}). A stand-in bot played this turn.`);
      const fb = phase === 'talk' ? E.validateTalk(g, pid, E.mockTalk(g, pid)) : E.mockOrders(g, pid);
      fb.auto = true;
      if (phase === 'orders') fb.thought = '';
      return fb;
    } finally {
      setThinking(pid, false);
    }
  }

  // ───────────── reveals ─────────────
  async function revealTalk(pid, t, tk) {
    const g = App.g, mv = App.mv, p = g.players[pid];
    const to = t.private.map(m => m.to);
    const busy = t.public || to.length;
    if (busy) mv.spotlight(pid, to, 1700 + to.length * 350);
    if (t.public) { mv.bubble(pid, t.public, { ttl: 4200 }); App.lastQuote[pid] = t.public; }
    t.private.forEach((pm, i) => setTimeout(() => mv.envelope(p.capital, g.players[pm.to].capital, p.color, 950, true), (250 + i * 220) / Clock.speed));
    const showPlan = !!t.plan && t.plan !== App.lastPlan[pid];
    if (showPlan) App.lastPlan[pid] = t.plan;
    feedTurn(pid, t, showPlan);
    const names = to.map(q => g.players[q].name);
    caption(p.name, to.length ? `${t.public ? 'speaks up, then whispers' : 'whispers'} to ${names.join(' and ')}` : t.public ? 'speaks to everyone' : 'stays silent');
    renderPlayers();
    await wait(busy ? 1500 + to.length * 350 : 350);
    guard(tk);
  }
  async function revealDiplomacy(tev, tk) {
    const g = App.g, mv = App.mv;
    for (const e of tev) {
      const a = g.players[e.pid], b = g.players[e.other];
      if (e.type === 'allianceOffer') feedEv('offer', 'chain', `${pn(a)} ${vb(a, 'offers')} an alliance to ${pn(b)}`, 'talk');
    }
    for (const e of tev) {
      const a = g.players[e.pid], b = g.players[e.other];
      if (e.type === 'allianceFormed') {
        feedEv('ally', 'chain', `${pn(a)} and ${pn(b)} are now <b>allies</b>`, 'talk');
        mv.ring(a.capital, a.color); mv.ring(b.capital, b.color);
        renderPlayers();
        caption('New alliance', `${a.name} and ${b.name} shake hands`);
        await banner('alliance mini', 'New alliance', `${esc(a.name)} + ${esc(b.name)}`, '', 1200);
      } else if (e.type === 'allianceBroken') {
        feedEv('broken', 'broken', `${pn(a)} ${vb(a, 'openly ends its')} alliance with ${pn(b)}`, 'talk');
        caption('Alliance over', `${a.name} breaks with ${b.name}`);
        renderPlayers();
        await wait(900);
      }
    }
    guard(tk);
  }

  async function animateBattle(ev, tk) {
    const g = App.g, mv = App.mv;
    const march = ev.find(e => e.type === 'march');
    const moves = march ? march.moves : [];
    App.lastMoves = moves;
    if (!moves.length) {
      caption('A quiet round', 'Nobody moved a single soldier');
      await wait(900);
    } else {
      const attacks = moves.filter(m => m.attack).length;
      caption('Orders revealed', `${moves.length} moves, ${attacks} attack${attacks === 1 ? '' : 's'}`);
      moves.forEach((m, i) => setTimeout(() => mv.arrow(m, g.players[m.pid].color, 450), i * 60 / Clock.speed));
      await wait(700 + moves.length * 50);
    }
    // betrayals are announced before the armies land
    for (const e of ev.filter(x => x.type === 'twoFaced')) stampMessages(e);
    for (const e of ev.filter(x => x.type === 'betrayal')) {
      const a = g.players[e.pid], b = g.players[e.victim];
      feedBig('betrayal', 'dagger', 'Betrayal', `${pn(a)} ${vb(a, 'attacks')} ${vb(a, 'its')} own ally ${pn(b)} at ${esc(g.map.terr[e.tid].name)}`);
      mv.shakeIt(10);
      mv.ring(e.tid, '#FF5A66');
      await banner('betrayal', 'Betrayal', `${esc(a.name)} stabs ${esc(b.name)}`, `They were allies when the orders went out. The attack lands on ${esc(g.map.terr[e.tid].name)}.`, 2000);
      renderPlayers();
    }
    if (moves.length) {
      for (const m of moves) {
        mv.march(m, g.players[m.pid].color, 1100);
        mv.setTroops(m.from, mv.view.troops[m.from] - m.troops);
      }
      await wait(1150);
    }
    for (const e of ev.filter(x => x.type === 'clash')) {
      const a = g.players[e.a.pid], b = g.players[e.b.pid];
      const c = mv.curve(e.a.from, e.a.to, 0);
      const [x, y] = mv.curvePt(c, 0.5);
      mv.burstAt(x, y, e.winner >= 0 ? g.players[e.winner].color : '#fff');
      feedEv('hold', 'swords', e.winner < 0
        ? `${pn(a)} (${e.a.troops}) and ${pn(b)} (${e.b.troops}) meet on the border and wipe each other out`
        : `${pn(a)} (${e.a.troops}) and ${pn(b)} (${e.b.troops}) clash on the border. ${pn(g.players[e.winner])} pushes on with ${e.left}`, 'war');
      await wait(550);
    }
    // reinforcements land quietly
    for (const e of ev.filter(x => x.type === 'reinforce')) mv.setTroops(e.tid, e.total);
    const battles = ev.filter(x => x.type === 'battle');
    const neutral = battles.filter(b => b.defender < 0);
    const rest = battles.filter(b => b.defender >= 0).sort((a, b) => (a.capital - b.capital) || (a.captured - b.captured));
    if (neutral.length) {
      for (const e of neutral) showBattle(e, moves, true);
      const claimed = neutral.filter(e => e.captured);
      if (claimed.length) {
        const by = {};
        claimed.forEach(e => { (by[e.winner] = by[e.winner] || []).push(g.map.terr[e.tid].name); });
        feedEv('capture', 'flag', `<b>Land grab:</b> ${Object.entries(by).map(([pid, ts]) => `${pn(g.players[pid])} ${vb(g.players[pid], 'claims')} ${esc(ts.join(', '))}`).join(' · ')}`, 'war');
      }
      const caps = neutral.filter(e => e.captured);
      if (caps.length) {
        const by = {};
        caps.forEach(e => { (by[e.winner] = by[e.winner] || []).push(g.map.terr[e.tid].name); });
        caption('Land grab', Object.entries(by).map(([pid, ts]) => `${g.players[pid].name} claims ${ts.join(', ')}`).join(' · '));
      }
      await wait(850);
    }
    for (const e of rest) { await showBattle(e, moves, false); guard(tk); }
    for (const e of ev.filter(x => x.type === 'eliminated')) {
      const v = g.players[e.pid], h = e.heir >= 0 ? g.players[e.heir] : null;
      const capC = g.map.terr[v.capital].c;
      mv.burst(v.capital, h ? h.color : '#ddd', true);
      e.tids.forEach((t, i) => setTimeout(() => mv.setOwner(t, e.heir, capC), (150 + i * 90) / Clock.speed));
      const rest = e.tids.length ? `absorbs ${e.tids.length} more territor${e.tids.length === 1 ? 'y' : 'ies'}` : 'takes the last stronghold';
      feedBig('fall', 'skull', 'Capital falls', h ? `${pn(v)} ${vb(v, 'is out')}. ${pn(h)} ${vb(h, rest.split(' ')[0])} ${rest.split(' ').slice(1).join(' ')}.` : `${pn(v)} ${vb(v, 'is out')}. Its lands fall to rebels.`);
      renderPlayers();
      await banner('fall', 'Capital falls', `${esc(v.name)} is out`, h ? (e.tids.length ? `${esc(h.name)} takes the capital and absorbs ${e.tids.length} more territor${e.tids.length === 1 ? 'y' : 'ies'}.` : `${esc(h.name)} takes the last stronghold.`) : 'Its lands fall to rebels.', 2300);
    }
    mv.clearArrows();
    guard(tk);
  }

  async function showBattle(e, moves, quick) {
    const g = App.g, mv = App.mv;
    const t = e.tid, T = g.map.terr[t];
    const win = e.winner >= 0 ? g.players[e.winner] : null;
    const def = e.defender >= 0 ? g.players[e.defender] : null;
    mv.burst(t, win ? win.color : '#e6d9bc', e.capital && e.captured);
    if (!quick) await wait(230);
    if (e.captured) {
      const src = moves.find(m => m.pid === e.winner && m.to === t);
      mv.setOwner(t, e.winner, src ? g.map.terr[src.from].c : T.c);
      mv.floater(t, e.capital ? 'CAPITAL TAKEN' : quick ? 'CLAIMED' : 'CAPTURED', '#FFE08A');
    } else mv.floater(t, 'HELD', '#BFE0FF');
    mv.setTroops(t, e.left, true);
    const vs = e.forces.map(f => `${f.pid >= 0 ? pn(g.players[f.pid]) : 'neutral'} ${f.troops}${f.def && e.bonus ? `<small>+${e.bonus}</small>` : ''}`).join(' vs ');
    if (quick) return;
    if (e.captured) {
      feedEv('capture', e.capital ? 'crown' : 'flag', `${pn(win)} ${vb(win, e.capital ? 'storms the capital' : 'captures')} <b>${esc(T.name)}</b> from ${def ? pn(def) : 'neutral'} <span class="vs">(${vs})</span>`, 'war');
      caption(`${win.name} takes ${T.name}`, def ? `from ${def.name}, ${e.left} troops left standing` : `${e.left} troops left`);
    } else {
      feedEv('hold', 'swords', `${def ? pn(def) : 'Neutral'} ${vb(def, 'holds')} <b>${esc(T.name)}</b> <span class="vs">(${vs})</span>`, 'war');
      caption(`${T.name} holds`, `${def ? def.name : 'The locals'} beat${def ? 's' : ''} back the attack`);
    }
    await wait(e.capital ? 950 : 700);
  }

  async function finish(tk) {
    const g = App.g;
    setPhase('over');
    renderPlayers();
    $('#feed').classList.remove('fair');
    const w = g.winner;
    const p = g.players[w.pid];
    if (!p) return;
    feedBig('win', 'crown', 'Victory', `${pn(p)} ${reasonText(g, w)}`);
    caption(`${p.name} wins`, reasonText(g, w));
    await banner('fall', 'Victory', `${esc(p.name)} wins`, esc(reasonText(g, w)), 2200);
    guard(tk);
    if (App.background) { await wait(2500); startMatch(demoSetup(), { background: true, speed: 2 }); return; }
    showVictory();
  }
  function reasonText(g, w) {
    const lc = E.landCounts(g);
    if (w.reason === 'dominion') return `holds ${lc[w.pid]} of ${g.map.terr.length} territories`;
    if (w.reason === 'last') return 'is the last ruler standing';
    return `holds the most land after ${g.maxRounds} rounds (${lc[w.pid]} territories)`;
  }

  // ───────────── human player ─────────────
  function humanTalk(pid, tk) {
    const g = App.g;
    return new Promise(resolve => {
      const box = $('#composer');
      const others = g.players.filter(p => p.alive && p.id !== pid);
      const offers = others.filter(q => (g.proposals[q.id] || []).includes(pid)).map(q => q.id);
      const opts = others.map(q => `<option value="${q.id}">${esc(q.name)}</option>`).join('');
      box.innerHTML = `
        <div class="c-title">Your move: diplomacy <small>Everyone talks at once</small></div>
        <input class="field" id="c-pub" maxlength="220" placeholder="Public message to everyone (optional)">
        <label>Private messages</label>
        <div class="c-row"><select class="field" id="c-to1"><option value="">To…</option>${opts}</select><input class="field" id="c-msg1" maxlength="220" placeholder="Only they will see this"></div>
        <div class="c-row"><select class="field" id="c-to2"><option value="">To…</option>${opts}</select><input class="field" id="c-msg2" maxlength="220" placeholder="Only they will see this"></div>
        <label>Alliances ${offers.length ? `<span style="color:var(--gold);text-transform:none;letter-spacing:0">· ${offers.map(o => esc(g.players[o].name)).join(', ')} offered you one</span>` : ''}</label>
        <div class="c-allies">${others.map(q => {
          const allied = g.allied[pid][q.id];
          return `<button data-q="${q.id}" data-st="${allied ? 'allied' : offers.includes(q.id) ? 'none' : 'none'}" style="--c:${q.color}"><i></i>${esc(q.name)}<span class="st">${allied ? ' · allied' : offers.includes(q.id) ? ' · accept?' : ''}</span></button>`;
        }).join('')}</div>
        <button class="primary-btn" id="c-send">${icon('send')}<span>Send and continue</span></button>`;
      box.hidden = false;
      if (isPhone()) $('.side.right').classList.add('composing');
      $$('.c-allies button', box).forEach(b => b.addEventListener('click', () => {
        const q = +b.dataset.q;
        const allied = g.allied[pid][q];
        if (allied) { b.classList.toggle('brk'); b.querySelector('.st').textContent = b.classList.contains('brk') ? ' · break!' : ' · allied'; }
        else { b.classList.toggle('on'); b.querySelector('.st').textContent = b.classList.contains('on') ? (offers.includes(q) ? ' · accepted' : ' · offer') : (offers.includes(q) ? ' · accept?' : ''); }
      }));
      setTimeout(() => $('#c-pub').focus(), 50);
      caption('Your turn', 'Write to the other rulers, then send. The AIs are writing too.');
      const send = () => {
        const priv = [];
        for (const k of [1, 2]) {
          const to = $('#c-to' + k).value, text = $('#c-msg' + k).value.trim();
          if (to !== '' && text) priv.push({ to: 'P' + (+to + 1), text });
        }
        const ally = $$('.c-allies button.on', box).map(b => 'P' + (+b.dataset.q + 1));
        const brk = $$('.c-allies button.brk', box).map(b => 'P' + (+b.dataset.q + 1));
        box.hidden = true;
        $('.side.right').classList.remove('composing');
        resolve(E.validateTalk(g, pid, { public: $('#c-pub').value, private: priv, ally, break: brk }));
      };
      $('#c-send').addEventListener('click', send);
      box.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey || e.target.id === 'c-pub')) { e.preventDefault(); send(); } });
    });
  }

  function humanOrders(pid, tk) {
    const g = App.g, mv = App.mv;
    return new Promise(resolve => {
      App.human = { pid, moves: [], resolve };
      caption('Your orders', `${isPhone() ? 'Tap' : 'Click'} one of your territories, then a neighbor to send troops. Up to 3 moves.`);
      renderOrdersBar();
    });
  }
  function availFrom(t) { const h = App.human; return App.g.troops[t] - h.moves.filter(m => m.from === t).reduce((a, m) => a + m.troops, 0); }
  function renderOrdersBar() {
    const h = App.human, g = App.g, bar = $('#orders-bar');
    if (!h) { bar.hidden = true; return; }
    App.mv.planned = h.moves.map(m => ({ from: m.from, to: m.to, troops: m.troops, attack: g.own[m.to] !== h.pid }));
    bar.innerHTML = `<div><div class="ob-title">Your orders · ${h.moves.length}/${E.MAX_MOVES}</div><div class="ob-hint">${h.moves.length >= E.MAX_MOVES ? 'That is the limit. End your turn.' : (isPhone() ? 'Tap your land, then a neighbor.' : 'Click your land, then a neighbor.')}</div></div>
      <div class="ob-moves">${h.moves.map((m, i) => `<span class="mchip">${esc(g.map.terr[m.from].name)} → ${esc(g.map.terr[m.to].name)} · ${m.troops}<button data-i="${i}" title="Remove">${icon('x')}</button></span>`).join('')}</div>
      <button class="primary-btn" id="ob-end">${icon('play')}<span>${h.moves.length ? 'End turn' : 'Hold position'}</span></button>`;
    bar.hidden = false;
    $$('.mchip button', bar).forEach(b => b.addEventListener('click', () => { h.moves.splice(+b.dataset.i, 1); renderOrdersBar(); }));
    $('#ob-end').addEventListener('click', () => {
      const moves = h.moves.slice();
      App.human = null; bar.hidden = true; $('#picker').hidden = true;
      App.mv.selected = -1; App.mv.targets = new Set();
      h.resolve({ moves, thought: '' });
    });
  }
  function onMapClick(t, x, y) {
    const h = App.human, mv = App.mv, g = App.g;
    $('#picker').hidden = true;
    if (!h) return;
    if (t < 0) { mv.selected = -1; mv.targets = new Set(); return; }
    if (mv.selected >= 0 && t !== mv.selected && g.map.terr[mv.selected].adj.includes(t)) {
      if (h.moves.length >= E.MAX_MOVES) { toast('Three moves per round. Remove one to add another.'); return; }
      openPicker(mv.selected, t, x, y);
      return;
    }
    if (g.own[t] === h.pid && availFrom(t) > 0) { mv.selected = t; mv.targets = new Set(g.map.terr[t].adj); }
    else { mv.selected = -1; mv.targets = new Set(); if (g.own[t] === h.pid) toast('No troops left to send from there.'); }
  }
  function openPicker(from, to, x, y) {
    const g = App.g, pk = $('#picker');
    const max = availFrom(from);
    const attack = g.own[to] !== App.human.pid;
    pk.innerHTML = `<div class="pk-title">${attack ? 'Attack' : 'Move to'} ${esc(g.map.terr[to].name)}</div>
      <div class="pk-row"><input type="range" min="1" max="${max}" value="${max}" id="pk-r"><span class="pk-n" id="pk-n">${max}</span></div>
      <div class="pk-btns"><button class="ghost-btn small" id="pk-c">Cancel</button><button class="primary-btn small" id="pk-ok">Send</button></div>`;
    const st = $('#stage').getBoundingClientRect();
    pk.style.left = Math.max(8, Math.min(st.width - 240, x - 115)) + 'px';
    pk.style.top = (y + 150 < st.height - 90 ? y + 34 : Math.max(8, y - 150)) + 'px';
    pk.hidden = false;
    $('#pk-r').addEventListener('input', e => { $('#pk-n').textContent = e.target.value; });
    $('#pk-c').addEventListener('click', () => { pk.hidden = true; });
    $('#pk-ok').addEventListener('click', () => {
      const n = +$('#pk-r').value;
      const h = App.human;
      const ex = h.moves.find(m => m.from === from && m.to === to);
      if (ex) ex.troops += n; else h.moves.push({ from, to, troops: n });
      pk.hidden = true;
      App.mv.selected = -1; App.mv.targets = new Set();
      renderOrdersBar();
    });
  }

  // ───────────── panels ─────────────
  function setPhase(ph) {
    App.phase = ph;
    const order = ['talk', 'orders', 'battle'];
    $$('#phases span').forEach(s => {
      const i = order.indexOf(s.dataset.ph), cur = order.indexOf(ph);
      s.classList.toggle('on', s.dataset.ph === ph);
      s.classList.toggle('done', ph === 'over' || i < cur);
    });
  }
  function renderPlayers() {
    const g = App.g;
    if (!g) return;
    const lc = E.landCounts(g), tt = E.troopTotals(g);
    const N = g.map.terr.length;
    const alive = g.players.filter(p => p.alive);
    const top = Math.max(...alive.map(p => lc[p.id]));
    const leaders = alive.filter(p => lc[p.id] === top);
    const leader = leaders.length === 1 && g.round > 1 ? leaders[0].id : -1;
    const order = E.rankings(g);
    $('#players').innerHTML = order.map(id => {
      const p = g.players[id];
      const allies = g.players.filter(q => g.allied[p.id][q.id]);
      let status = '';
      if (!p.alive) status = `<span class="pstatus out">OUT · R${p.out.round}</span>`;
      else if (App.thinking.has(p.id)) status = `<span class="pstatus think"><span class="dots"><i></i><i></i><i></i></span></span>`;
      else if (App.fumbled[p.id]) status = `<span class="pstatus fumble" title="Failed model calls (a stand-in bot played those turns)">${App.fumbled[p.id]} fumble${App.fumbled[p.id] > 1 ? 's' : ''}</span>`;
      const quote = App.lastQuote && App.lastQuote[p.id];
      return `<div class="pcard ${!p.alive ? 'out' : ''} ${p.id === leader ? 'leader' : ''} ${App.follow === p.id ? 'following' : ''}" style="--pc:${p.color}" data-pid="${p.id}" title="Click to follow ${esc(p.name)} in the war room">
        ${avatar(p, '', p.id === leader)}
        <div style="min-width:0">
          <div class="pname"><span class="nm">${esc(p.name)}</span>${p.kind === 'human' ? '<span class="pbadge-you">YOU</span>' : ''}${status}</div>
          <div class="pmodel" title="${esc(subtitle(p))}">${esc(subtitle(p))}</div>
          <div class="pstats"><span title="Territories">${icon('flag')}<b>${lc[p.id]}</b></span><span title="Troops">${icon('swords')}<b>${tt[p.id]}</b></span>
            ${p.stats.betrayals ? `<span title="Betrayals committed" style="color:var(--red)">${icon('dagger')}<b style="color:var(--red)">${p.stats.betrayals}</b></span>` : ''}
            <span class="pallies" title="Allies">${allies.map(q => `<i style="--c:${q.color}" title="Allied with ${esc(q.name)}"></i>`).join('')}</span></div>
          ${allies.length ? `<div class="pallies-row">${icon('chain')}<span>Allied with ${allies.map(q => `<b style="color:${q.color}">${esc(q.name)}</b>`).join(', ')}</span></div>` : ''}
          ${quote && p.alive ? `<div class="pquote">“${esc(quote)}”</div>` : ''}
        </div></div>`;
    }).join('');
    const bar = $('#share-bar');
    const neutralCount = g.own.filter(o => o < 0).length;
    bar.innerHTML = order.filter(id => lc[id] > 0).map(id => `<div class="seg" style="width:${lc[id] / N * 100}%;background:${g.players[id].color}" title="${esc(g.players[id].name)}: ${lc[id]}"></div>`).join('') +
      (neutralCount ? `<div class="seg neutral" style="width:${neutralCount / N * 100}%" title="Neutral: ${neutralCount}"></div>` : '') +
      `<div class="goal" style="left:${g.winCount / N * 100}%" title="Win line: ${g.winCount}"></div>`;
  }
  function renderTyping() {
    const g = App.g, el = $('#typing');
    const ids = [...App.thinking].filter(id => g.players[id] && g.players[id].kind !== 'human');
    if (!ids.length) { el.innerHTML = ''; return; }
    const names = ids.map(id => g.players[id].name);
    const label = names.length <= 2 ? names.join(' and ') : names.slice(0, 2).join(', ') + ` and ${names.length - 2} more`;
    el.innerHTML = `<span class="tav">${ids.map(id => `<i style="--c:${g.players[id].color}"></i>`).join('')}</span><span>${esc(label)} ${ids.length > 1 ? 'are' : 'is'} ${App.phase === 'orders' ? 'planning moves' : 'writing'}</span><span class="dots"><i></i><i></i><i></i></span>`;
  }
  function updateCost() {
    const total = Object.values(App.usage).reduce((a, u) => a + u.cost, 0);
    const calls = Object.values(App.usage).reduce((a, u) => a + u.calls, 0);
    $('#cost').textContent = `$${total.toFixed(total < 1 ? 4 : 2)} · ${calls} calls`;
  }
  let capTimer = null;
  function caption(title, sub) {
    const c = $('#caption');
    $('.cap-title', c).textContent = title || '';
    $('.cap-sub', c).textContent = sub || '';
    c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop');
  }
  function banner(kind, kicker, title, sub, ms) {
    const b = $('#banner');
    b.className = 'banner ' + kind;
    b.innerHTML = `<div class="b-card"><div class="b-kicker">${kicker}</div><div class="b-title">${title}</div>${sub ? `<div class="b-sub">${sub}</div>` : ''}</div>`;
    requestAnimationFrame(() => b.classList.add('show'));
    return wait(ms).finally(() => b.classList.remove('show'));
  }

  // ───────────── feed ─────────────
  function feedAdd(html, cls, kind, secret) {
    const feed = $('#feed');
    const near = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
    const d = document.createElement('div');
    d.className = 'f ' + cls + (secret ? ' secret' : '');
    if (kind) d.dataset.k = kind;
    d.innerHTML = html;
    const pids = [...new Set([...d.querySelectorAll('[data-pid]')].map(x => x.dataset.pid))];
    if (pids.length) d.dataset.pids = pids.join(' ');
    feed.appendChild(d);
    updateSheetPeek(d);
    while (feed.children.length > 700) feed.firstChild.remove();
    if (near) feed.scrollTop = feed.scrollHeight;
    return d;
  }
  function feedRound(r) { feedAdd(`Round ${r}`, 'f-round'); }
  function isSecret(from, to) { const h = App.humanPid; return h >= 0 && from !== h && to !== h; }
  function feedMsg(from, to, text, auto) {
    const g = App.g, p = g.players[from];
    const priv = to >= 0;
    const d = feedAdd(`${avatar(p, 'sm')}<div><div class="f-who">${pn(p)}${priv ? `<span class="to"><span class="lock">${icon('lock')}</span>to ${pn(g.players[to])}</span>` : ''}${auto ? '<span class="to" title="The model failed; a stand-in bot wrote this">· stand-in</span>' : ''}</div><div class="f-text">${esc(text)}</div></div>`,
      'f-msg' + (priv ? ' f-private' : ''), priv ? 'private' : 'talk', priv && isSecret(from, to));
    if (priv) d.dataset.key = `${g.round}|${from}|${to}`;
  }
  function feedTurn(pid, t, showPlan) {
    const g = App.g, p = g.players[pid];
    const rows = [];
    if (t.public) rows.push(`<div class="t-pub">${esc(t.public)}</div>`);
    for (const m of t.private) rows.push(`<div class="t-dm${isSecret(pid, m.to) ? ' secret' : ''}" data-key="${g.round}|${pid}|${m.to}"><div class="t-to">${icon('lock')}<span>private to</span> ${pn(g.players[m.to])}</div><div class="t-txt">${esc(m.text)}</div></div>`);
    if (showPlan) rows.push(`<div class="t-plan${isSecret(pid, -2) ? ' secret' : ''}">${icon('brain')}<div><span class="t-plan-k">Secret plan</span> ${esc(t.plan)}</div></div>`);
    if (!rows.length) rows.push(`<div class="t-quiet">Says nothing this round.</div>`);
    const secret = t.private.length || showPlan;
    const d = feedAdd(`<div class="t-head">${avatar(p, 'sm')}${pn(p)}${t.auto ? '<span class="t-tag" title="The model failed; a stand-in bot wrote this">stand-in</span>' : ''}</div><div class="t-body">${rows.join('')}</div>`,
      'f-turn' + (secret ? ' has-secret' : ''), 'talk');
    d.style.setProperty('--pc', p.color);
  }
  function feedRecap(round, before, after) {
    const g = App.g;
    const chips = E.rankings(g).map(id => {
      const p = g.players[id], d = after[id] - before[id];
      if (!p.alive && !(p.out && p.out.round === round)) return '';
      const delta = !p.alive ? '<em class="out">out</em>' : d > 0 ? `<em class="up">+${d}</em>` : d < 0 ? `<em class="down">${d}</em>` : '<em>±0</em>';
      return `<span class="rc" data-pid="${id}" style="--c:${p.color}"><i></i>${esc(p.name)} <b>${after[id]}</b>${delta}</span>`;
    }).join('');
    feedAdd(`<div class="rc-k">End of round ${round} · territories</div><div class="rc-row">${chips}</div>`, 'f-recap', 'war');
  }
  function feedThought(pid, text, phase) {
    const p = App.g.players[pid];
    feedAdd(`${avatar(p, 'sm')}<div><div class="f-who">${icon('brain')}${esc(p.name)} ${phase === 'orders' ? 'thinks' : 'plans'} privately</div><div class="f-text">${esc(text)}</div></div>`, 'f-thought', 'thought', isSecret(pid, -2));
  }
  function feedEv(cls, ic, html, kind) { feedAdd(`${icon(ic)}<div>${html}</div>`, 'f-ev ' + cls, kind); }
  function feedSys(ic, text, kind) { feedEv('sys', ic, esc(text), kind); }
  function feedBig(cls, ic, k, html) { feedAdd(`<div class="k">${icon(ic)}${esc(k.toUpperCase())}</div><div class="t">${html}</div>`, 'f-big ' + cls, 'war'); }
  function feedFumble(pid, text, soft) { const p = App.g.players[pid]; feedEv('fumble', 'alert', `${pn(p)} ${esc(text)}`, 'war'); if (!soft) renderPlayers(); }
  function stampMessages(e) {
    const g = App.g;
    $$(`#feed [data-key="${g.round - 1}|${e.pid}|${e.victim}"], #feed [data-key="${g.round}|${e.pid}|${e.victim}"]`).forEach(d => {
      if (d.querySelector('.f-stamp')) return;
      const s = document.createElement('div');
      s.className = 'f-stamp';
      s.innerHTML = `${icon('dagger')}then attacked them`;
      (d.querySelector('.t-txt') || d.querySelector('.f-text')).after(s);
    });
  }

  function setFollow(pid) {
    App.follow = pid;
    const feed = $('#feed');
    let st = $('#follow-style');
    if (!st) { st = document.createElement('style'); st.id = 'follow-style'; document.head.appendChild(st); }
    st.textContent = pid >= 0 ? `#feed .f:not(.f-round):not([data-pids~="${pid}"]) { display: none; }` : '';
    const chip = $('#follow-chip');
    if (pid >= 0 && App.g) {
      const p = App.g.players[pid];
      chip.innerHTML = `<span class="dot" style="background:${p.color}"></span>Following ${esc(p.name)}<button title="Show everyone">${icon('x')}</button>`;
      chip.hidden = false;
      $('button', chip).onclick = () => setFollow(-1);
    } else chip.hidden = true;
    feed.scrollTop = feed.scrollHeight;
    renderPlayers();
  }
  // phone layout: the war room is a bottom sheet
  const isPhone = () => matchMedia('(max-width: 900px)').matches;
  function openSheet() { if (isPhone()) { $('.side.right').classList.add('open'); const f = $('#feed'); f.scrollTop = f.scrollHeight; } }
  function closeSheet() { $('.side.right').classList.remove('open'); }
  function updateSheetPeek(d) {
    const el = $('#sheet-peek'); if (!el) return;
    if (d.classList.contains('f-round') || d.classList.contains('secret')) return;
    const txt = d.querySelector('.t-pub') || d.querySelector('.t-dm:not(.secret) .t-txt') || d.querySelector('.f-text') || d.querySelector('.t') || d.querySelector('.rc-row') || d.lastElementChild;
    const who = d.querySelector('.pn');
    el.innerHTML = (who ? who.outerHTML + ' ' : '') + esc((txt ? txt.textContent : d.textContent).trim().slice(0, 140));
  }

  // ───────────── tooltip ─────────────
  function onHover(t, x, y) {
    const tip = $('#tooltip');
    if (t < 0 || !App.g) { tip.hidden = true; return; }
    const g = App.g, T = g.map.terr[t], o = App.mv.view.own[t];
    const p = o >= 0 ? g.players[o] : null;
    const tags = [];
    if (T.capitalOf >= 0 && o === T.capitalOf) tags.push(`Capital of ${esc(p.name)} (+${E.CAPITAL_DEFENSE} defense)`);
    if (T.rich) tags.push('Rich land');
    const grow = o < 0 ? 0 : (T.capitalOf === o ? E.CAPITAL_GROWTH : T.rich ? E.RICH_GROWTH : 1);
    tip.innerHTML = `<div class="tt-name"><span class="dot" style="background:${p ? p.color : '#E6D9BC'}"></span>${esc(T.name)} <span style="color:var(--dimmer);font-weight:600">T${t + 1}</span></div>
      <div class="tt-row">${p ? esc(p.name) : 'Neutral'} · <b>${App.mv.view.troops[t]}</b> troops</div>
      <div class="tt-row">${o < 0 ? 'Neutral land never grows' : `Grows <b>+${grow}</b> per round`}</div>
      ${tags.map(x => `<div class="tt-row" style="color:var(--gold)">${x}</div>`).join('')}`;
    tip.hidden = false;
    moveTip(x, y);
  }
  function moveTip(x, y) {
    const tip = $('#tooltip'), st = $('#stage');
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.left = Math.min(st.clientWidth - w - 8, x + 16) + 'px';
    tip.style.top = Math.min(st.clientHeight - h - 8, y + 16) + 'px';
  }

  // ───────────── modals ─────────────
  function modal(html, opts) {
    opts = opts || {};
    closeModal();
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal ${opts.cls || ''}">${opts.noClose ? '' : `<button class="close" data-close>${icon('x')}</button>`}${html}</div>`;
    back.addEventListener('mousedown', e => { if (e.target === back && !opts.sticky) closeModal(); });
    $$('[data-close]', back).forEach(b => b.addEventListener('click', closeModal));
    $('#modal-root').appendChild(back);
    App.modalOnClose = opts.onClose || null;
    return back;
  }
  function closeModal() {
    const r = $('#modal-root');
    if (r.firstChild) { r.innerHTML = ''; const f = App.modalOnClose; App.modalOnClose = null; if (f) f(); }
  }

  function showHelp() {
    modal(`<h2>How LLM Wars works</h2><p class="sub">AI rulers share one island. Every round has the same three beats, so you can follow everything that happens.</p>
      <div class="howto">
        <div><b><i>1</i>Talk</b>Everyone talks at once. Each ruler posts one <strong>public</strong> message, can send up to two <strong>private</strong> messages, and can offer <strong>alliances</strong>. Two rulers who offer each other an alliance become allies. You can read all of it, including their private plans.</div>
        <div><b><i>2</i>Orders</b>Then each ruler secretly gives up to <strong>3 orders</strong>, sending troops from its land to a neighboring territory. Every army moves at the same moment.</div>
        <div><b><i>3</i>Battle</b>The <strong>biggest army wins</strong> a territory and loses as many troops as the runner-up had. Land grows troops every round: <strong>+1</strong>, rich land <strong>+2</strong>, capitals <strong>+3</strong>.</div>
        <div><b><i>4</i>Win</b>Capture a rival's <strong>capital</strong> and you absorb its whole empire. First to hold <strong>half the island</strong> wins, otherwise the most land after the last round. Attacking an ally is announced as a <strong>betrayal</strong>.</div>
      </div>
      <div class="modal-actions"><button class="primary-btn" data-close>Got it</button></div>`);
  }

  // Each lab's seat as [direct ref, OpenRouter ref]. Presets use your direct key for a lab when you have one,
  // otherwise OpenRouter, so either kind of key works.
  const LAB_SEATS = {
    claude: ['anthropic:claude-sonnet-5-5', 'openrouter:anthropic/claude-sonnet-4.5'],
    gpt: ['openai:gpt-5-mini', 'openrouter:openai/gpt-5-mini'],
    gemini: ['google:gemini-2.5-flash', 'openrouter:google/gemini-2.5-flash'],
    grok: ['xai:grok-4-fast', 'openrouter:x-ai/grok-4-fast'],
  };
  const hasKey = p => !!((LLM.settings().keys[p] || '').trim());
  function labRef(lab) {
    const [direct, routed] = LAB_SEATS[lab];
    return hasKey(LLM.parseRef(direct).provider) || !hasKey('openrouter') ? direct : routed;
  }
  // Provider for a fresh model seat: OpenRouter if you have that key, else the first direct key you have.
  function defaultProvider() {
    if (hasKey('openrouter')) return 'openrouter';
    return Object.keys(LLM.PROVIDERS).find(p => p !== 'custom' && hasKey(p)) || 'openrouter';
  }
  const PRESETS = {
    bots: () => ({ seats: E.BOT_PERSONAS.slice(0, 5).map(p => ({ kind: 'bot', persona: p })) }),
    frontier: () => ({ seats: ['claude', 'gpt', 'gemini', 'grok'].map(l => ({ kind: 'llm', model: labRef(l) })) }),
    duel: () => ({ seats: ['anthropic:claude-sonnet-5-5', 'openai:gpt-5-mini', 'anthropic:claude-haiku-5-5', 'openai:gpt-5-nano'].map(m => ({ kind: 'llm', model: m })) }),
    open: () => ({ seats: ['openrouter:deepseek/deepseek-chat-v3.1', 'openrouter:meta-llama/llama-4-maverick', 'openrouter:qwen/qwen3-235b-a22b-2507', 'openrouter:moonshotai/kimi-k2'].map(m => ({ kind: 'llm', model: m })) }),
    me: () => ({ seats: [{ kind: 'human' }, { kind: 'bot', persona: 'schemer' }, { kind: 'bot', persona: 'warlord' }, { kind: 'bot', persona: 'diplomat' }] }),
  };
  function showSetup(start) {
    const saved = savedSetup();
    // With only Anthropic and/or OpenAI keys, open on the match you can actually start.
    const onlyDirect = !['openrouter', 'google', 'xai'].some(hasKey) && (hasKey('anthropic') || hasKey('openai'));
    if (onlyDirect && (start === 'frontier' || (!start && !saved))) start = 'duel';
    let st = JSON.parse(JSON.stringify(start ? Object.assign({ rounds: 12, size: 'normal' }, PRESETS[start]()) : saved || Object.assign({ rounds: 12, size: 'normal' }, PRESETS.frontier())));
    const S = LLM.settings();
    const provOptions = sel => Object.entries(LLM.PROVIDERS).map(([k, v]) => `<option value="${k}" ${k === sel ? 'selected' : ''}>${esc(v.label)}${k !== 'custom' && hasKey(k) ? ' ✓' : ''}</option>`).join('');
    // A model seat: where to call it (OpenRouter or a lab's own API) plus the model id, suggestions scoped to that provider.
    const llmPick = s => {
      const r = LLM.parseRef(s.model), known = !!LLM.PROVIDERS[r.provider];
      return `<div class="llm-pick"><select class="field" data-prov title="Call the model through OpenRouter or the lab's own API">${provOptions(known ? r.provider : '')}${known ? '' : '<option value="" selected>Unknown provider</option>'}</select>`
        + `<input class="field" data-model list="models-${known ? r.provider : ''}" value="${esc(known ? r.model : s.model || '')}" placeholder="model id" spellcheck="false" autocomplete="off"></div>`;
    };
    const back = modal(`<h2>Set up a battle</h2><p class="sub">Choose who rules the island: free bots, real AI models, or you.</p>
      <div class="sec"><div class="sec-title">Quick start</div><div class="presets">
        <button class="preset" data-p="frontier"><b>Frontier showdown</b><span>Claude vs GPT vs Gemini vs Grok</span></button>
        <button class="preset" data-p="duel"><b>Claude vs GPT</b><span>Direct Anthropic + OpenAI keys</span></button>
        <button class="preset" data-p="open"><b>Open-weights brawl</b><span>DeepSeek, Llama, Qwen, Kimi</span></button>
        <button class="preset" data-p="me"><b>You vs 3 bots</b><span>Free, play it yourself</span></button>
        <button class="preset" data-p="bots"><b>Bots only</b><span>Free, five personalities</span></button>
      </div></div>
      <div class="sec"><div class="sec-title">Rulers <span id="seat-count"></span></div><div class="seats" id="seats"></div>
        <button class="ghost-btn small add-seat" id="add-seat">${icon('plus')}<span>Add ruler</span></button></div>
      <div class="sec grid2">
        <div><span class="lbl">Rounds</span><select class="field" id="opt-rounds">${[8, 10, 12, 15].map(r => `<option value="${r}">${r} rounds</option>`).join('')}</select></div>
        <div><span class="lbl">Island size</span><select class="field" id="opt-size"><option value="small">Small: fast and brutal</option><option value="normal">Normal</option><option value="large">Large: room to expand</option></select></div>
      </div>
      <div class="sec" id="keys-sec"><div class="sec-title">API keys <span style="text-transform:none;letter-spacing:0;font-weight:500;color:var(--dimmer)">Stored only in this browser</span></div><div id="keys"></div></div>
      ${Object.entries(LLM.PROVIDERS).map(([k, v]) => `<datalist id="models-${k}">${v.models.map(m => `<option value="${esc(m)}">`).join('')}</datalist>`).join('')}
      <div class="modal-actions"><span class="note" id="setup-note"></span><button class="ghost-btn" data-close>Cancel</button><button class="primary-btn" id="go">${icon('play')}<span>Start the battle</span></button></div>`);
    const draw = () => {
      const seats = $('#seats', back);
      seats.innerHTML = st.seats.map((s, i) => `<div class="seat" data-i="${i}">
        <span class="sw" style="--c:${E.COLORS[i].hex}"></span>
        <div class="seg">${[['bot', 'bot', 'Bot'], ['llm', 'spark', 'Model'], ['human', 'user', 'You']].map(([k, ic, l]) => `<button data-kind="${k}" class="${s.kind === k ? 'on' : ''}">${icon(ic)}${l}</button>`).join('')}</div>
        <div>${s.kind === 'bot' ? `<select class="field" data-f="persona">${Object.entries(E.PERSONAS).map(([k, v]) => `<option value="${k}" ${s.persona === k ? 'selected' : ''}>${v.label}: ${v.blurb}</option>`).join('')}</select>`
          : s.kind === 'llm' ? llmPick(s)
          : `<div style="color:var(--dim);font-size:12.5px;padding:0 4px">You write messages and give orders. Other rulers' secrets stay hidden until the end.</div>`}</div>
        <button class="rm" title="Remove" ${st.seats.length <= 2 ? 'disabled style="opacity:.3"' : ''}>${icon('x')}</button></div>`).join('');
      $('#add-seat', back).style.display = st.seats.length >= 6 ? 'none' : '';
      $('#seat-count', back).textContent = `${st.seats.length} of 6`;
      $$('.seat', back).forEach(row => {
        const i = +row.dataset.i;
        $$('.seg button', row).forEach(b => b.addEventListener('click', () => {
          const k = b.dataset.kind;
          if (k === 'human') st.seats.forEach(x => { if (x.kind === 'human') { x.kind = 'bot'; x.persona = x.persona || 'opportunist'; } });
          st.seats[i].kind = k;
          if (k === 'bot' && !st.seats[i].persona) st.seats[i].persona = E.BOT_PERSONAS[i % 6];
          if (k === 'llm' && !st.seats[i].model) { const p = defaultProvider(); st.seats[i].model = `${p}:${LLM.PROVIDERS[p].models[0]}`; }
          draw();
        }));
        const f = $('[data-f]', row);
        if (f) f.addEventListener('input', () => { st.seats[i][f.dataset.f] = f.value.trim(); drawKeys(); });
        const pv = $('[data-prov]', row), mi = $('[data-model]', row);
        if (pv) pv.addEventListener('change', () => {
          const p = pv.value, P = LLM.PROVIDERS[p];
          // Keep the model when the new provider lists it (also across "anthropic/x" vs "x" naming), else its first suggestion.
          const cur = mi.value.trim(), bare = cur.split('/').pop();
          const m = P.models.find(x => x === cur || x.split('/').pop() === bare) || P.models[0];
          st.seats[i].model = `${p}:${m}`;
          draw();
        });
        if (mi) mi.addEventListener('input', () => {
          const v = mi.value.trim(), c = v.indexOf(':');
          if (c > 0 && LLM.PROVIDERS[v.slice(0, c)]) { // a pasted "provider:model" ref switches the provider too
            st.seats[i].model = v;
            draw();
            const n = $(`.seat[data-i="${i}"] [data-model]`, back);
            if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
            return;
          }
          st.seats[i].model = pv.value ? `${pv.value}:${v}` : v;
          drawKeys();
        });
        $('.rm', row).addEventListener('click', () => { if (st.seats.length > 2) { st.seats.splice(i, 1); draw(); } });
      });
      $('#opt-rounds', back).value = String(st.rounds || 12);
      $('#opt-size', back).value = st.size || 'normal';
      drawKeys();
    };
    const drawKeys = () => {
      const used = [...new Set(st.seats.filter(s => s.kind === 'llm').map(s => LLM.parseRef(s.model).provider))].filter(p => LLM.PROVIDERS[p]);
      const sec = $('#keys-sec', back);
      sec.style.display = used.length ? '' : 'none';
      const show = used.length ? used : [];
      $('#keys', back).innerHTML = show.map(p => {
        const pv = LLM.PROVIDERS[p];
        if (p === 'custom') return `<div class="keyrow"><div class="kname">${esc(pv.label)}<small>OpenAI-compatible base URL</small></div><input class="field" data-base value="${esc(S.customBase || '')}" placeholder="http://localhost:11434/v1"><span></span></div>`;
        return `<div class="keyrow"><div class="kname">${esc(pv.label)}<small>${esc(pv.blurb.split('.')[0])}</small></div><input class="field" type="password" data-key="${p}" value="${esc(S.keys[p] || '')}" placeholder="Paste your ${esc(pv.label)} key" autocomplete="off"><a href="${pv.keys}" target="_blank" rel="noopener">Get a key</a></div>`;
      }).join('');
      $$('[data-key]', back).forEach(inp => inp.addEventListener('input', () => { S.keys[inp.dataset.key] = inp.value.trim(); LLM.saveSettings(S); note(); }));
      // Refresh the ✓ marks in the provider menus once a key is entered.
      $$('[data-key]', back).forEach(inp => inp.addEventListener('change', () => $$('[data-prov]', back).forEach(sel => { const v = sel.value; if (v) sel.innerHTML = provOptions(v); })));
      $$('[data-base]', back).forEach(inp => inp.addEventListener('input', () => { S.customBase = inp.value.trim(); LLM.saveSettings(S); }));
      note();
    };
    const note = () => {
      const llms = st.seats.filter(s => s.kind === 'llm');
      const missing = [...new Set(llms.map(s => LLM.parseRef(s.model).provider).filter(p => p !== 'custom' && LLM.PROVIDERS[p] && !(S.keys[p] || '').trim()))];
      const bad = llms.filter(s => !LLM.PROVIDERS[LLM.parseRef(s.model).provider]);
      let txt = '';
      if (bad.length) txt = `Unknown provider in "${bad[0].model}". Use provider:model.`;
      else if (missing.length) txt = `Add a key for ${missing.map(p => LLM.PROVIDERS[p].label).join(', ')} to start.`;
      else if (llms.length) {
        const rounds = st.rounds || 12;
        const est = llms.reduce((a, s) => { const [pi, po] = LLM.priceOf(LLM.parseRef(s.model).model); return a + rounds * (6000 * pi + 700 * po) / 1e6; }, 0);
        txt = `About ${llms.length * rounds * 2} model calls, roughly $${est < 0.1 ? est.toFixed(3) : est.toFixed(2)} in total (estimate).`;
      } else txt = 'Free: no API calls.';
      $('#setup-note', back).textContent = txt;
      $('#go', back).disabled = !!(bad.length || missing.length);
    };
    $$('.preset', back).forEach(b => b.addEventListener('click', () => { const p = PRESETS[b.dataset.p](); st.seats = p.seats; draw(); }));
    $('#add-seat', back).addEventListener('click', () => { if (st.seats.length < 6) { const i = st.seats.length; const last = st.seats[i - 1]; st.seats.push(last && last.kind === 'llm' ? { kind: 'llm', model: last.model } : { kind: 'bot', persona: E.BOT_PERSONAS[i % 6] }); draw(); } });
    $('#opt-rounds', back).addEventListener('change', e => { st.rounds = +e.target.value; note(); });
    $('#opt-size', back).addEventListener('change', e => { st.size = e.target.value; });
    $('#go', back).addEventListener('click', () => {
      LLM.store.set('setup', st);
      closeModal();
      hideHome();
      startMatch(st, { speed: 1 });
      if (!LLM.store.get('seenHelp', false)) { LLM.store.set('seenHelp', true); }
    });
    draw();
  }

  function showVictory() {
    const g = App.g, w = g.winner, p = g.players[w.pid];
    const lc = E.landCounts(g), tt = E.troopTotals(g);
    const order = E.rankings(g);
    const awards = [];
    const best = (f, min) => { const s = g.players.slice().sort((a, b) => f(b) - f(a)); return f(s[0]) >= (min || 1) && (s.length < 2 || f(s[0]) > f(s[1])) ? s[0] : null; };
    const aw = (k, pl, d) => pl && awards.push(`<div class="award"><div class="a-k">${k}</div><div class="a-n" ><i style="--c:${pl.color}"></i>${esc(pl.name)}</div><div class="a-d">${d}</div></div>`);
    const stab = best(x => x.stats.betrayals); aw('Backstabber', stab, stab && `${stab.stats.betrayals} betrayal${stab.stats.betrayals > 1 ? 's' : ''}`);
    const conq = best(x => x.stats.captures); aw('Conqueror', conq, conq && `${conq.stats.captures} territories captured`);
    const ks = best(x => x.stats.kills); aw('Kingslayer', ks, ks && `toppled ${ks.stats.kills} capital${ks.stats.kills > 1 ? 's' : ''}`);
    const talk = best(x => x.stats.whispers, 3); aw('Silver tongue', talk, talk && `${talk.stats.whispers} private messages`);
    const vic = best(x => x.stats.betrayed); aw('Most betrayed', vic, vic && `stabbed ${vic.stats.betrayed} time${vic.stats.betrayed > 1 ? 's' : ''}`);
    const fum = best(x => x.stats.fumbles); aw('Butterfingers', fum, fum && `${fum.stats.fumbles} failed model call${fum.stats.fumbles > 1 ? 's' : ''}`);
    const anyLLM = g.players.some(x => x.kind === 'llm');
    modal(`<div class="victory" style="--pc:${p.color}">
      <svg class="v-crown"><use href="#i-crown"/></svg>
      ${avatar(p, 'v-avatar')}
      <h2>${esc(p.name)} wins!</h2>
      <p class="sub">${esc(p.name)} ${esc(reasonText(g, w))}${p.kind === 'llm' ? ` · ${esc(p.model)}` : ''}</p>
      <table class="standings"><thead><tr><th>#</th><th>Ruler</th><th>Land</th><th>Troops</th><th>Captured</th><th>Betrayals</th>${anyLLM ? '<th>Cost</th>' : ''}<th></th></tr></thead><tbody>
      ${order.map((id, i) => { const q = g.players[id]; const u = App.usage[id]; return `<tr><td>${i + 1}</td><td class="nm"><i style="--c:${q.color}"></i>${esc(q.name)} <small>${esc(subtitle(q))}</small></td><td>${lc[id]}</td><td>${tt[id]}</td><td>${q.stats.captures}</td><td>${q.stats.betrayals}</td>${anyLLM ? `<td>${u ? '$' + u.cost.toFixed(3) : '–'}</td>` : ''}<td style="color:${q.alive ? 'var(--green)' : 'var(--red)'}">${q.alive ? 'alive' : 'out R' + q.out.round}</td></tr>`; }).join('')}
      </tbody></table>
      ${awards.length ? `<div class="awards">${awards.join('')}</div>` : ''}
      <div class="modal-actions" style="justify-content:center"><button class="ghost-btn" data-close>See the final map</button><button class="ghost-btn" id="v-new">${icon('plus')}<span>New battle</span></button><button class="primary-btn" id="v-again">${icon('refresh')}<span>Rematch</span></button></div>
    </div>`);
    $('#v-again').addEventListener('click', () => { closeModal(); startMatch(App.setup, {}); });
    $('#v-new').addEventListener('click', () => { closeModal(); showSetup(); });
    confetti(g.players.map(x => x.color).concat(['#FFD66B', '#ffffff']));
  }

  function confetti(colors) {
    const cv = document.createElement('canvas');
    cv.id = 'confetti';
    document.body.appendChild(cv);
    const ctx = cv.getContext('2d');
    const W = cv.width = innerWidth, H = cv.height = innerHeight;
    const parts = Array.from({ length: 160 }, () => ({ x: W / 2 + (Math.random() - 0.5) * 200, y: H * 0.35, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 16 - 4, r: Math.random() * TAU(), vr: (Math.random() - 0.5) * 0.4, s: 5 + Math.random() * 6, c: colors[Math.floor(Math.random() * colors.length)] }));
    const t0 = performance.now();
    (function step() {
      const k = (performance.now() - t0) / 3800;
      ctx.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.38; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r); ctx.globalAlpha = Math.max(0, 1 - k);
        ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      }
      if (k < 1) requestAnimationFrame(step); else cv.remove();
    })();
  }
  function TAU() { return Math.PI * 2; }

  function toast(msg, err) {
    const d = document.createElement('div');
    d.className = 'toast' + (err ? ' err' : '');
    d.textContent = msg;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), 4200);
  }

  // ───────────── controls ─────────────
  function setSpeed(s) { Clock.speed = s; $$('#speed button').forEach(b => b.classList.toggle('on', +b.dataset.speed === s)); }
  function syncPlayBtn() {
    const b = $('#btn-play');
    b.innerHTML = Clock.paused ? icon('play') : icon('pause');
    b.classList.toggle('paused', Clock.paused);
    b.title = Clock.paused ? 'Resume (Space)' : 'Pause (Space)';
  }
  function togglePause() { Clock.paused = !Clock.paused; syncPlayBtn(); }
  function hideHome() { $('#home').classList.add('gone'); App.homeOpen = false; App.mv.opts.interactive = true; }
  function showHome() {
    closeModal();
    $('#home').classList.remove('gone'); App.homeOpen = true;
    startMatch(demoSetup(), { background: true, speed: 2 });
  }

  function init() {
    App.mv = new MapView($('#map'), {
      now: () => Clock.t,
      bubbleLayer: $('#bubbles'),
      interactive: true,
      pad: innerWidth <= 900 ? { t: 12, r: 8, b: 58, l: 8 } : { t: 58, r: 26, b: 84, l: 26 },
      onHover, onHoverMove: (t, x, y) => moveTip(x, y),
      onClick: onMapClick,
      clickable: t => !!App.human && ((App.g.own[t] === App.human.pid && availFrom(t) > 0) || (App.mv.selected >= 0 && App.g.map.terr[App.mv.selected].adj.includes(t))),
    });
    App.mv.start();
    document.addEventListener('click', e => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'demo') { hideHome(); startMatch(demoSetup(), { speed: 1 }); }
      else if (act === 'setup') showSetup();
      else if (act === 'setup-ai') showSetup('frontier');
      else if (act === 'setup-me') showSetup('me');
      else if (act === 'help') showHelp();
      else if (act === 'home') showHome();
    });
    $('#btn-play').addEventListener('click', togglePause);
    const pl = $('#players');
    pl.addEventListener('mouseover', e => { const c = e.target.closest('.pcard'); App.mv.highlight(c ? +c.dataset.pid : -1); });
    pl.addEventListener('mouseleave', () => App.mv.highlight(-1));
    pl.addEventListener('click', e => { const c = e.target.closest('.pcard'); if (!c) return; const pid = +c.dataset.pid; setFollow(App.follow === pid ? -1 : pid); if (isPhone()) openSheet(); });
    $('#sheet-handle').addEventListener('click', () => { const r = $('.side.right'); if (r.classList.contains('open')) closeSheet(); else openSheet(); });
    $$('#speed button').forEach(b => b.addEventListener('click', () => setSpeed(+b.dataset.speed)));
    $$('#filters button').forEach(b => b.addEventListener('click', () => {
      $$('#filters button').forEach(x => x.classList.toggle('on', x === b));
      $('#feed').dataset.f = b.dataset.f;
      $('#feed').scrollTop = $('#feed').scrollHeight;
    }));
    document.addEventListener('keydown', e => {
      if (e.target.matches('input, textarea, select')) return;
      if (e.key === 'Escape') { if ($('#modal-root').firstChild) closeModal(); else { $('#picker').hidden = true; App.mv.selected = -1; App.mv.targets = new Set(); } }
      else if (e.key === ' ') { e.preventDefault(); togglePause(); }
      else if (e.key === '1' || e.key === '2' || e.key === '4') setSpeed(+e.key);
    });
    if (location.hash === '#demo') { hideHome(); startMatch(demoSetup(), { speed: 1 }); }
    else startMatch(demoSetup(), { background: true, speed: 2 });
  }
  init();
})();
