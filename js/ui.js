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

  const App = { g: null, mv: null, token: 0, setup: null, usage: {}, human: null, homeOpen: true, thinking: new Set(), fumbled: {}, momKind: 'glory' };
  window.__app = App; App.clock = Clock; // debug handles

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
  const VERB = { takes: 'take', claims: 'claim', captures: 'capture', 'storms the capital': 'storm the capital', holds: 'hold', offers: 'offer', pushes: 'push', absorbs: 'absorb', attacks: 'attack', forges: 'forge', wins: 'win', 'is out': 'are out', 'openly ends its': 'openly end your', its: 'your' };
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
    stopReplay(true);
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
    App.usage = {}; App.fumbled = {}; App.analysis = null; App.lastPlan = {}; App.lastQuote = {}; App.thinking.clear();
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
    $('#share-goal').textContent = `First to ${g.gloryGoal} glory wins`;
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
    feedSys('flag', `The island of ${g.map.terr.length} territories awaits ${g.players.length} rulers. Land pays gold, gold buys soldiers, forts and weapons. Glory comes only from battle: take a ruler's land +${E.CAPTURE_GLORY}, beat back an attack +${E.HOLD_GLORY}, storm a capital +${E.CAPITAL_GLORY}. First to ${g.gloryGoal} glory wins.`, 'war');
    while (!g.winner) {
      await playRound(tk);
      guard(tk);
    }
    await finish(tk);
  }

  async function playRound(tk) {
    const g = App.g, mv = App.mv;
    const landBefore = E.landCounts(g);
    const income = E.beginRound(g);
    setPhase('talk');
    $('#round-label').textContent = 'Round ' + g.round;
    feedRound(g.round);
    renderPlayers();
    const left = g.maxRounds - g.round;
    const bloodless = left <= 3 && g.players.every(p => p.glory === 0);
    const roundBanner = banner('round', left === 0 ? 'Final round' : left === 1 ? 'Two rounds left' : `${g.maxRounds - g.round + 1} rounds left`, 'Round ' + g.round, bloodless ? 'No glory yet: if nobody attacks, nobody wins' : '', bloodless ? 1600 : 1100);
    if (income.length && income[0].gains.length) {
      await wait(350);
      for (const [pid, n] of income[0].gains) mv.floater(g.players[pid].capital, `+${n} gold`, '#FFD66B');
      renderPlayers();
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
    caption('Secret orders', 'Each ruler spends its gold and picks up to 3 moves. Everything happens at once.');
    const orders = {}, notes = {};
    const thoughts = [];
    await Promise.all(alive.map(p => getOrders(p.id, tk).then(o => {
      orders[p.id] = o;
      notes[p.id] = { thought: o.thought || '', auto: !!o.auto };
      if (o.thought && g.players[p.id].kind === 'llm') { if (hold) thoughts.push([p.id, o.thought]); else feedThought(p.id, o.thought, 'orders'); }
    })));
    guard(tk);
    for (const [pid, th] of thoughts) feedThought(pid, th, 'orders');
    await wait(250);

    // ── BATTLE ──
    setPhase('battle');
    mv.planned = [];
    const ev = E.applyOrders(g, orders, notes);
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
      if (out.adjusted.length) feedFumble(pid, `ordered more than it had (${out.adjusted.join(', ')}), so those orders were trimmed.`, true);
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

  // the treasuries open: new soldiers appear, forts go up, weapons are forged
  async function showSpending(spends, tk) {
    const g = App.g, mv = App.mv;
    if (!spends.length) return;
    for (const e of spends) {
      const p = g.players[e.pid];
      for (const [t, n] of e.recruits) { mv.setTroops(t, mv.view.troops[t] + n, '#9CF5C6'); mv.floater(t, '+' + n, '#9CF5C6'); }
      for (const [t, l] of e.forts) { mv.setFort(t, l); mv.floater(t, 'FORT ' + l, '#BFE0FF'); }
      if (e.forge) mv.floater(p.capital, 'WEAPONS ' + e.forge, '#FFB4A0');
    }
    const rows = spends.map(e => {
      const p = g.players[e.pid], parts = [];
      const n = e.recruits.reduce((a, [, k]) => a + k, 0);
      if (n) parts.push(`<span class="sp-sol">${icon('swords')}${n} soldier${n === 1 ? '' : 's'}</span>`);
      for (const [t, l] of e.forts) parts.push(`<span class="sp-fort">${icon('tower')}${esc(g.map.terr[t].name)} → fort ${l}</span>`);
      if (e.forge) parts.push(`<span class="sp-wpn">${icon('hammer')}weapons ${e.forge}</span>`);
      if (e.gold) parts.push(`<span class="sp-bank">${icon('coin')}${e.gold} saved</span>`);
      return `<div class="sp-row" style="--c:${p.color}">${pn(p)}<span class="sp-cost">${e.cost} gold</span><div class="sp-parts">${parts.join('')}</div></div>`;
    }).join('');
    feedAdd(`<div class="rc-k">${icon('coin')}War chests</div>${rows}`, 'f-spend', 'war');
    for (const e of spends.filter(x => x.forge)) {
      const p = g.players[e.pid];
      feedEv('arms', 'hammer', `${pn(p)} ${vb(p, 'forges')} weapons level ${e.forge}: ${vb(p, 'its')} soldiers now attack at strength ${E.BASE_STRENGTH + e.forge}`, 'war');
    }
    const forged = spends.filter(x => x.forge).map(x => g.players[x.pid].name);
    const total = spends.reduce((a, x) => a + x.cost, 0);
    caption('The treasuries open', forged.length ? `${forged.join(' and ')} forge${forged.length === 1 ? 's' : ''} new weapons · ${total} gold spent` : `${total} gold spent on soldiers and walls`);
    await wait(1000);
    guard(tk);
  }

  async function animateBattle(ev, tk) {
    const g = App.g, mv = App.mv;
    await showSpending(ev.filter(e => e.type === 'spend'), tk);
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
        ? `${pn(a)} <span class="vs">(${powHtml(e.a)})</span> and ${pn(b)} <span class="vs">(${powHtml(e.b)})</span> meet on the border and wipe each other out`
        : `${pn(a)} <span class="vs">(${powHtml(e.a)})</span> and ${pn(b)} <span class="vs">(${powHtml(e.b)})</span> clash on the border. ${pn(g.players[e.winner])} pushes on with ${e.left}`, 'war');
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
      feedBig('fall', 'skull', 'Capital falls', h ? `${pn(v)} ${vb(v, 'is out')}. ${pn(h)} ${vb(h, rest.split(' ')[0])} ${rest.split(' ').slice(1).join(' ')}${e.loot ? ` and loots ${e.loot} gold` : ''}.` : `${pn(v)} ${vb(v, 'is out')}. Its lands fall to rebels.`);
      renderPlayers();
      await banner('fall', 'Capital falls', `${esc(v.name)} is out`, h ? (e.tids.length ? `${esc(h.name)} takes the capital and absorbs ${e.tids.length} more territor${e.tids.length === 1 ? 'y' : 'ies'}.` : `${esc(h.name)} takes the last stronghold.`) : 'Its lands fall to rebels.', 2300);
    }
    mv.clearArrows();
    guard(tk);
  }

  // "10×3 = 30": soldiers × strength = power
  function powHtml(f) { return `${f.troops}<small>×${f.str}</small>=<b>${f.pow}</b>`; }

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
    const vs = e.forces.map(f => `${f.pid >= 0 ? pn(g.players[f.pid]) : 'neutral'} ${powHtml(f)}${f.def && e.fort ? `<small> fort ${e.fort}</small>` : ''}`).join(' vs ');
    if (quick) return;
    if (!e.captured && e.glory) mv.floater(t, `+${e.glory} GLORY`, '#FFD66B');
    if (e.captured) {
      feedEv('capture', e.capital ? 'crown' : 'flag', `${pn(win)} ${vb(win, e.capital ? 'storms the capital' : 'captures')} <b>${esc(T.name)}</b> from ${def ? pn(def) : 'neutral'} <span class="vs">(${vs})</span>${e.glory ? ` <span class="glory-chip">${icon('trophy')}+${e.glory} glory</span>` : ''}`, 'war');
      caption(`${win.name} takes ${T.name}`, def ? `from ${def.name}, ${e.left} soldiers left standing${e.glory ? ` · +${e.glory} glory (${win.glory}/${g.gloryGoal})` : ''}` : `${e.left} soldiers left`);
      if (e.glory) mv.floater(t, `+${e.glory} GLORY`, '#FFD66B');
    } else {
      feedEv('hold', 'swords', `${def ? pn(def) : 'Neutral'} ${vb(def, 'holds')} <b>${esc(T.name)}</b> <span class="vs">(${vs})</span>${e.glory ? ` <span class="glory-chip">${icon('trophy')}+${e.glory} glory</span>` : ''}`, 'war');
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
    if (!p) {
      // nobody took anything by force: no conqueror, no winner
      feedBig('win', 'skull', 'Stalemate', 'Nobody took a single territory from a rival, so nobody wins. Peace is a loss for everyone.');
      caption('Stalemate', 'Nobody conquered anything, so nobody wins');
      if (!App.background) startAnalysis(tk);
      await banner('fall', 'Stalemate', 'Nobody wins', 'Not one ruler took land by force', 2200);
      guard(tk);
      if (App.background) { await wait(2500); startMatch(demoSetup(), { background: true, speed: 2 }); return; }
      showVictory();
      return;
    }
    feedBig('win', 'crown', 'Victory', `${pn(p)} ${reasonText(g, w)}`);
    caption(`${p.name} wins`, reasonText(g, w));
    if (!App.background) startAnalysis(tk);
    await banner('fall', 'Victory', `${esc(p.name)} wins`, esc(reasonText(g, w)), 2200);
    guard(tk);
    if (App.background) { await wait(2500); startMatch(demoSetup(), { background: true, speed: 2 }); return; }
    showVictory();
  }
  function reasonText(g, w) {
    const p = g.players[w.pid];
    if (!p) return 'nobody took land by force, so nobody wins';
    if (w.reason === 'glory') return `conquers ${p.glory} glory and reaches the goal of ${g.gloryGoal}`;
    if (w.reason === 'last') return 'is the last ruler standing';
    return `has the most glory after ${g.maxRounds} rounds (${p.glory})`;
  }

  // ───────────── post-game analysis ─────────────
  // When a watched game ends you get a debrief built from the record (momentum, rivalries, key moves, a replay on the map),
  // plus an AI analyst's write-up when you have a key (settings.analystModel, else the first provider with a key).
  async function startAnalysis(tk) {
    const g = App.g, ref = LLM.analystRef();
    const a = App.analysis = { status: ref ? 'loading' : 'off', ref, data: null, error: '' };
    renderAnalysis();
    if (!ref) { feedBig('insight', 'spark', 'Game analysis', `See how the game turned: momentum, rivalries and a replay of the key moves. <button class="an-open" data-act="debrief">Open it</button>`); return; }
    try {
      const prompt = E.buildAnalysisPrompt(g);
      const opts = { maxTokens: 6000, timeoutSec: Math.max(150, LLM.settings().timeoutSec || 0) };
      const u = usageOf('analyst');
      const count = r => { u.calls++; u.inTok += r.inTok || 0; u.outTok += r.outTok || 0; u.cost += r.cost || 0; u.ms += r.ms || 0; };
      let res = await LLM.chat(ref, prompt.system, prompt.user, opts);
      count(res);
      if (tk !== App.token || App.analysis !== a) return;
      let obj;
      try { obj = E.parseJSONLoose(res.text); }
      catch {
        console.warn('[analyst] unparseable reply:', res.text);
        res = await LLM.chat(ref, prompt.system, prompt.user + '\n\nIMPORTANT: Reply with ONLY the JSON object described above. No other text.', opts);
        count(res);
        if (tk !== App.token || App.analysis !== a) return;
        obj = E.parseJSONLoose(res.text);
      }
      a.data = E.parseAnalysis(g, obj);
      a.status = 'done';
      $('#cost').hidden = false; updateCost();
      feedBig('insight', 'spark', 'Game analysis', `${esc(a.data.headline || 'The analyst has reviewed the game')} <button class="an-open" data-act="debrief">Read it</button>`);
    } catch (e) {
      if (tk !== App.token || App.analysis !== a) return;
      console.warn('[analyst] failed:', e);
      a.status = 'error';
      a.error = e.message || String(e);
      feedEv('fumble', 'alert', `The game analysis failed (${esc(a.error)}). <button class="an-open" data-act="debrief">Open the analysis</button>`, 'war');
    }
    renderAnalysis();
  }
  const anData = () => (App.analysis && App.analysis.status === 'done' ? App.analysis.data : null);
  const anLoading = () => !!App.analysis && App.analysis.status === 'loading';
  const skel = n => `<div class="skel">${Array.from({ length: n }, (_, i) => `<i style="width:${[96, 88, 70, 92, 60][i % 5]}%"></i>`).join('')}</div>`;
  const whoChip = pid => { const p = App.g.players[pid]; return `<span class="an-who" style="--c:${p.color}"><i></i>${esc(p.name)}</span>`; };
  function gameFacts(g) {
    const pub = g.messages.filter(m => m.to < 0).length, priv = g.messages.length - pub;
    const betrayals = g.players.reduce((a, p) => a + p.stats.betrayals, 0), falls = g.players.filter(p => !p.alive).length;
    return { pub, priv, betrayals, falls, rounds: g.chronicle.length };
  }
  function analystLine() {
    const a = App.analysis;
    if (!a || a.status === 'off') return 'from the match record';
    return `by ${esc(prettyModel(a.ref))}`;
  }

  // Key moves for the replay: the analyst's when it has them (with the players and territories it names), else from the record.
  function replayMoments() {
    const g = App.g, d = anData();
    let list;
    if (d && d.moments.some(m => m.round)) {
      list = d.moments.filter(m => m.round && m.round <= g.chronicle.length).map(m => {
        const txt = (m.title + ' ' + m.text);
        const tids = [...new Set([...txt.matchAll(/\bT(\d+)\b/g)].map(x => +x[1] - 1).filter(t => g.map.terr[t]))];
        g.map.terr.forEach(t => { if (txt.includes(t.name) && !tids.includes(t.id)) tids.push(t.id); });
        const pids = g.players.filter(p => txt.includes(p.name) || new RegExp(`\\bP${p.id + 1}\\b`).test(txt)).map(p => p.id);
        return { round: m.round, title: m.title || `Round ${m.round}`, text: m.text, pids, tids };
      });
    } else list = E.keyMoments(g);
    const quotes = d ? d.quotes : fallbackQuotes();
    return list.map(m => Object.assign({}, m, { quotes: quotes.filter(q => q.round === m.round) }));
  }
  // Without an analyst: the private messages that were followed by an attack on the same ruler.
  function fallbackQuotes() {
    const g = App.g;
    return g.messages.filter(m => m.struck).slice(0, 4).map(m => ({ pid: m.from, round: m.round, quote: m.text, context: `Sent privately to ${g.players[m.to].name}, then attacked them the same round.` }));
  }

  // teaser inside the victory card
  function analysisTeaser() {
    const g = App.g, a = App.analysis;
    if (!a) return '';
    const f = gameFacts(g), d = anData();
    let body;
    if (a.status === 'loading') body = `<div class="an-loading"><span class="dots"><i></i><i></i><i></i></span>${esc(prettyModel(a.ref))} is reading ${f.pub + f.priv} messages, every private plan and every order…</div>`;
    else if (a.status === 'error') body = `<div class="an-error">${icon('alert')}<span>The AI write-up failed: ${esc(a.error)}</span><button class="ghost-btn small" data-act="an-retry">${icon('refresh')}<span>Try again</span></button></div>`;
    else if (d) body = `${d.headline ? `<h3>${esc(d.headline)}</h3>` : ''}${d.summary ? `<p class="an-sum">${esc(d.summary)}</p>` : ''}`;
    else body = `<p class="an-sum dim">See how the game turned: who rose and fell each round, who fought whom, and a replay of the key moves. Add an API key in setup and an AI analyst will also explain each ruler's strategy.</p>`;
    return `<div class="an-head"><span class="an-k">${icon('spark')}Game analysis</span><span class="an-by">${analystLine()}</span></div>${body}
      <div class="an-cta"><button class="primary-btn" data-act="debrief">${icon('spark')}<span>Open the analysis</span></button><button class="ghost-btn" data-act="replay">${icon('play')}<span>Replay the key moves</span></button></div>`;
  }

  // ── momentum: a line per ruler per round. Glory (against the goal), army size, or gold income ──
  const MOM = {
    glory: { label: 'Glory', sub: 'glory won in battle after each round', at: c => c.glory, start: () => 0, aria: 'Glory won by each ruler, round by round' },
    army: { label: 'Army', sub: 'soldiers after each round', at: c => c.econ && c.econ.soldiers, start: () => 6, aria: 'Soldiers each ruler had, round by round' },
    income: { label: 'Income', sub: 'gold per round from land', at: c => c.econ && c.econ.income, start: () => E.RICH_INCOME, aria: 'Gold income of each ruler, round by round' },
  };
  function momentumSvg(kind) {
    const g = App.g, C = g.chronicle, R = C.length, K = MOM[kind] || MOM.glory;
    kind = MOM[kind] ? kind : 'glory';
    const series = g.players.map(p => {
      const pts = [[0, K.start(p)]];
      for (const c of C) {
        const v = K.at(c);
        if (!v) break;
        pts.push([c.round, v[p.id]]);
        if (p.out && p.out.round === c.round) break;
      }
      return { p, pts };
    });
    const maxY = Math.max(kind === 'glory' ? g.gloryGoal : 4, ...series.flatMap(s => s.pts.map(x => x[1]))) + 1;
    const narrow = isPhone(), W = narrow ? 390 : 560, H = narrow ? 230 : 250, L = 28, Rm = narrow ? 84 : 92, T = 16, B = 28;
    const x = r => L + (r / Math.max(1, R)) * (W - L - Rm), y = v => T + (1 - v / maxY) * (H - T - B);
    const step = maxY > 80 ? 20 : maxY > 40 ? 10 : maxY > 16 ? 5 : maxY > 8 ? 2 : 1;
    let grid = '';
    for (let v = 0; v <= maxY; v += step) grid += `<line x1="${L}" x2="${W - Rm}" y1="${y(v)}" y2="${y(v)}" class="mg"/><text x="${L - 8}" y="${y(v) + 4}" class="mt" text-anchor="end">${v}</text>`;
    const xEvery = R > (narrow ? 8 : 12) ? 2 : 1;
    for (let r = 0; r <= R; r += xEvery) grid += `<text x="${x(r)}" y="${H - 8}" class="mt" text-anchor="middle">${r === 0 ? 'start' : 'R' + r}</text>`;
    const win = kind !== 'glory' ? '' : `<line x1="${L}" x2="${W - Rm}" y1="${y(g.gloryGoal)}" y2="${y(g.gloryGoal)}" class="mwin"/><text x="${L + 6}" y="${y(g.gloryGoal) - 5}" class="mt">glory goal ${g.gloryGoal}</text>`;
    // moment markers along the bottom
    const moments = replayMoments();
    const marks = moments.map((m, i) => `<g class="mmark" data-act="replay" data-i="${i}" tabindex="0"><title>Replay round ${m.round}: ${esc(m.title)}</title><line x1="${x(m.round)}" x2="${x(m.round)}" y1="${T}" y2="${H - B}" /><circle cx="${x(m.round)}" cy="${H - B}" r="8"/><text x="${x(m.round)}" y="${H - B + 3.5}" text-anchor="middle">${i + 1}</text></g>`).join('');
    const lines = series.map(({ p, pts }) => `<polyline points="${pts.map(([r, v]) => `${x(r)},${y(v)}`).join(' ')}" style="stroke:${p.color}" class="ml${p.alive ? '' : ' out'}"/>`).join('');
    // betrayals: a red ring on the betrayer's line; eliminations: an x at the end
    let dots = '';
    for (const c of C) for (const e of c.events) {
      if (e.type === 'betrayal' && K.at(c)) dots += `<circle cx="${x(c.round)}" cy="${y(K.at(c)[e.pid])}" r="5" class="mbet"><title>Round ${c.round}: ${esc(g.players[e.pid].name)} betrays ${esc(g.players[e.victim].name)}</title></circle>`;
    }
    // end labels, pushed apart so they never overlap
    const ends = series.map(({ p, pts }) => ({ p, r: pts[pts.length - 1][0], v: pts[pts.length - 1][1], yy: y(pts[pts.length - 1][1]) }));
    const lab = ends.filter(e => e.r === R).sort((a, b) => a.yy - b.yy);
    for (let i = 1; i < lab.length; i++) if (lab[i].yy - lab[i - 1].yy < 13) lab[i].yy = lab[i - 1].yy + 13;
    const endMarks = ends.map(e => e.p.alive
      ? `<circle cx="${x(e.r)}" cy="${y(e.v)}" r="4.5" style="fill:${e.p.color}" class="mend"/>`
      : `<g class="mx" style="color:${e.p.color}"><title>${esc(e.p.name)} eliminated in round ${e.r}</title><circle cx="${x(e.r)}" cy="${y(e.v)}" r="6"/><path d="M${x(e.r) - 3} ${y(e.v) - 3}l6 6M${x(e.r) + 3} ${y(e.v) - 3}l-6 6"/></g>`).join('');
    const labels = lab.map(e => `<text x="${W - Rm + 10}" y="${e.yy + 4}" class="mlab"><tspan style="fill:${e.p.color}">●</tspan> ${esc(e.p.name.length > 13 ? e.p.name.slice(0, 12) + '…' : e.p.name)} ${e.v}</text>`).join('');
    return `<div class="mom" data-k="${kind}" data-r="${R}" data-l="${L}" data-w="${W}" data-rm="${Rm}"><svg viewBox="0 0 ${W} ${H}" class="momsvg" role="img" aria-label="${K.aria}">${grid}${win}${lines}<line class="mcross" y1="${T}" y2="${H - B}" x1="0" x2="0" visibility="hidden"/><rect class="mhit" x="${L}" y="${T}" width="${W - L - Rm}" height="${H - T - B}"/>${marks}${dots}${endMarks}${labels}</svg><div class="mtip" hidden></div></div>
      <div class="mlegend">${g.players.map(p => `<span><i style="--c:${p.color}"></i>${esc(p.name)}</span>`).join('')}<span><b class="lg-bet"></b>betrayal</span><span><b class="lg-out">×</b>eliminated</span><span><b class="lg-mark">1</b>key move (click to replay)</span></div>`;
  }
  function bindMomentum(root) {
    const box = $('.mom', root);
    if (!box) return;
    const g = App.g, svg = $('svg', box), tip = $('.mtip', box), cross = $('.mcross', box), hit = $('.mhit', box);
    const R = +box.dataset.r, L = +box.dataset.l, W = +box.dataset.w, Rm = +box.dataset.rm;
    hit.addEventListener('mousemove', ev => {
      const pt = svg.createSVGPoint(); pt.x = ev.clientX; pt.y = ev.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const r = Math.max(0, Math.min(R, Math.round((p.x - L) / (W - L - Rm) * R)));
      const cx = L + r / Math.max(1, R) * (W - L - Rm);
      cross.setAttribute('x1', cx); cross.setAttribute('x2', cx); cross.setAttribute('visibility', 'visible');
      const K = MOM[box.dataset.k] || MOM.glory;
      const vals = r === 0 ? g.players.map(q => K.start(q)) : (K.at(g.chronicle[r - 1]) || []);
      const rows = g.players.map(q => ({ q, v: vals[q.id], out: q.out && q.out.round < r })).filter(x => !x.out).sort((a, b) => b.v - a.v);
      tip.innerHTML = `<b>${r === 0 ? 'Start' : 'After round ' + r}</b>${rows.map(x => `<div><i style="--c:${x.q.color}"></i>${esc(x.q.name)}<span>${x.v}</span></div>`).join('')}`;
      tip.hidden = false;
      const bw = box.clientWidth, px = cx / W * bw;
      tip.style.left = (px > bw * 0.6 ? px - tip.offsetWidth - 12 : px + 12) + 'px';
    });
    hit.addEventListener('mouseleave', () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); });
  }

  // ── who fought whom: rulers on a circle, alliances, attacks (thicker = more soldiers), betrayals ──
  function relationsSvg() {
    const g = App.g, n = g.players.length, rel = E.relations(g);
    const W = 380, H = 290, cx = W / 2, cy = H / 2 + 2, rad = n === 2 ? 110 : 108, nr = 21;
    const pos = g.players.map((p, i) => { const a = -Math.PI / 2 + i * 2 * Math.PI / n + (n === 2 ? Math.PI / 2 : 0); return [cx + rad * Math.cos(a), cy + rad * Math.sin(a)]; });
    let back = '', mid = '', top = '';
    const curve = (a, b, bend) => {
      const [x0, y0] = pos[a], [x1, y1] = pos[b];
      const dx = x1 - x0, dy = y1 - y0, len = Math.hypot(dx, dy), nx = -dy / len, ny = dx / len;
      const qx = (x0 + x1) / 2 + nx * bend, qy = (y0 + y1) / 2 + ny * bend;
      // trim both ends to the node edge
      const t0 = (nr + 3) / len, t1 = 1 - (nr + 7) / len;
      const P = t => { const u = 1 - t; return [u * u * x0 + 2 * u * t * qx + t * t * x1, u * u * y0 + 2 * u * t * qy + t * t * y1]; };
      const D = t => { const u = 1 - t; return [2 * u * (qx - x0) + 2 * t * (x1 - qx), 2 * u * (qy - y0) + 2 * t * (y1 - qy)]; };
      return { P, D, t0, t1, q: [qx, qy] };
    };
    const maxTroops = Math.max(1, ...rel.flatMap(r => r.troops));
    for (const r of rel) {
      const A = g.players[r.a], Bp = g.players[r.b];
      const w = r.whispers[0] + r.whispers[1];
      if (w) back += `<line x1="${pos[r.a][0]}" x2="${pos[r.b][0]}" y1="${pos[r.a][1]}" y2="${pos[r.b][1]}" class="rw" style="stroke-width:${Math.min(4, 0.8 + w * 0.25)}"><title>${esc(A.name)} ↔ ${esc(Bp.name)}: ${w} private message${w > 1 ? 's' : ''} (${r.whispers[0]} / ${r.whispers[1]})</title></line>`;
      if (r.allied) back += `<line x1="${pos[r.a][0]}" x2="${pos[r.b][0]}" y1="${pos[r.a][1]}" y2="${pos[r.b][1]}" class="ra" style="stroke-width:${Math.min(7, 2 + r.allied * 0.5)}"><title>${esc(A.name)} + ${esc(Bp.name)}: allied for ${r.allied} round${r.allied > 1 ? 's' : ''}</title></line>`;
      for (const i of [0, 1]) {
        if (!r.troops[i]) continue;
        const from = i === 0 ? r.a : r.b, to = i === 0 ? r.b : r.a, P = g.players[from];
        const c = curve(from, to, 26);
        const [sx, sy] = c.P(c.t0), [ex, ey] = c.P(c.t1);
        const [dx, dy] = c.D(c.t1), dl = Math.hypot(dx, dy), ux = dx / dl, uy = dy / dl;
        const sw = 1.5 + 5.5 * Math.sqrt(r.troops[i] / maxTroops);
        const hl = 6 + sw * 1.2;
        const tip = `${esc(P.name)} → ${esc(g.players[to].name)}: ${r.attacks[i]} attack round${r.attacks[i] > 1 ? 's' : ''}, ${r.troops[i]} soldiers sent, ${r.captures[i]} territor${r.captures[i] === 1 ? 'y' : 'ies'} taken${r.betrayals[i] ? ', BETRAYAL' : ''}`;
        const [qx, qy] = c.q;
        mid += `<g class="rk"><title>${tip}</title><path class="rc" d="M${sx} ${sy} Q${qx} ${qy} ${ex - ux * hl * 0.6} ${ey - uy * hl * 0.6}" style="stroke:${P.color};stroke-width:${sw}"/><path d="M${ex + ux * 4} ${ey + uy * 4} L${ex - ux * hl - uy * hl * 0.55} ${ey - uy * hl + ux * hl * 0.55} L${ex - ux * hl + uy * hl * 0.55} ${ey - uy * hl - ux * hl * 0.55}z" style="fill:${P.color}"/></g>`;
        if (r.betrayals[i]) { const [bx, by] = c.P(0.5); top += `<g class="rb"><title>${esc(P.name)} betrayed ${esc(g.players[to].name)}</title><circle cx="${bx}" cy="${by}" r="10"/><use href="#i-dagger" x="${bx - 7}" y="${by - 7}" width="14" height="14"/></g>`; }
      }
    }
    const nodes = g.players.map((p, i) => {
      const [x, y] = pos[i];
      const below = y >= cy - 4;
      return `<g class="rn${p.alive ? '' : ' out'}"><circle cx="${x}" cy="${y}" r="${nr}" style="fill:${p.color}"/><text x="${x}" y="${y + 4.5}" text-anchor="middle" class="ri">${esc(initials(p))}</text><text x="${x}" y="${below ? y + nr + 15 : y - nr - 8}" text-anchor="middle" class="rl">${esc(p.name.length > 16 ? p.name.slice(0, 15) + '…' : p.name)}${p.alive ? '' : ' ✝'}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="relsvg" role="img" aria-label="Alliances, attacks and betrayals between rulers">${back}${mid}${nodes}${top}</svg>
      <div class="mlegend"><span><b class="lg-ally"></b>alliance</span><span><b class="lg-atk"></b>attacks (thicker = more soldiers)</span><span><b class="lg-dm"></b>private messages</span><span><b class="lg-dag">${icon('dagger')}</b>betrayal</span></div>`;
  }
  function rivalryFacts() {
    const rel = E.relations(App.g);
    const by = (f) => rel.slice().sort((a, b) => f(b) - f(a))[0];
    const facts = [];
    const fierce = by(r => r.troops[0] + r.troops[1]);
    if (fierce && fierce.troops[0] + fierce.troops[1] > 0) facts.push(`<div class="rf"><b>Fiercest rivalry</b>${whoChip(fierce.a)}<span class="vs">vs</span>${whoChip(fierce.b)}<small>${fierce.troops[0] + fierce.troops[1]} soldiers thrown at each other</small></div>`);
    const ally = by(r => r.allied);
    if (ally && ally.allied) facts.push(`<div class="rf"><b>Longest alliance</b>${whoChip(ally.a)}<span class="vs">+</span>${whoChip(ally.b)}<small>${ally.allied} round${ally.allied > 1 ? 's' : ''}${ally.betrayals[0] + ally.betrayals[1] ? ', ended in betrayal' : ''}</small></div>`);
    const talk = by(r => r.whispers[0] + r.whispers[1]);
    if (talk && talk.whispers[0] + talk.whispers[1] > 0) facts.push(`<div class="rf"><b>Most private talk</b>${whoChip(talk.a)}<span class="vs">↔</span>${whoChip(talk.b)}<small>${talk.whispers[0] + talk.whispers[1]} private messages</small></div>`);
    return facts.length ? `<div class="rfacts">${facts.join('')}</div>` : '';
  }

  // per ruler: gold spent on soldiers / forts / weapons / still banked, its doctrine, and enemy soldiers killed vs own lost
  function warChestHtml() {
    const g = App.g, order = E.rankings(g);
    const max = Math.max(1, ...g.players.map(p => p.spent.soldiers + p.spent.forts + p.spent.weapons + p.gold));
    return `<div class="wc">${order.map(id => {
      const p = g.players[id], sp = p.spent, d = E.doctrineOf(g, id), st = p.stats;
      const seg = (v, cls, label) => v ? `<i class="${cls}" style="width:${v / max * 100}%" title="${label}: ${v} gold"></i>` : '';
      return `<div class="wc-row"><div class="wc-who">${whoChip(id)}<span class="wc-doc" title="${esc(d.blurb)}">${esc(d.label)}</span></div>
        <div class="wc-bar">${seg(sp.soldiers, 's', 'Soldiers')}${seg(sp.forts, 'f', 'Forts')}${seg(sp.weapons, 'w', 'Weapons')}${seg(p.gold, 'b', 'Unspent')}</div>
        <div class="wc-num"><span title="Enemy soldiers destroyed">${icon('swords')}${st.killed}</span><span title="Own soldiers lost">${icon('skull')}${st.fallen}</span><span title="Weapons level / fort levels">${icon('hammer')}${p.weapons} ${icon('tower')}${E.fortCount(g, id)}</span></div></div>`;
    }).join('')}<div class="wc-key"><span><i class="s"></i>soldiers</span><span><i class="f"></i>forts</span><span><i class="w"></i>weapons</span><span><i class="b"></i>unspent</span></div></div>`;
  }

  function debriefHtml() {
    const g = App.g, a = App.analysis || { status: 'off' }, d = anData(), loading = anLoading();
    const w = g.players[g.winner.pid] || { name: 'Nobody', color: '#8a93a8' };
    const f = gameFacts(g), moments = replayMoments();
    const lc = E.landCounts(g), order = E.rankings(g);
    const quotes = d ? d.quotes : fallbackQuotes();
    const card = pid => {
      const p = g.players[pid], x = d && d.players.find(q => q.pid === pid), st = p.stats, rank = order.indexOf(pid) + 1;
      return `<div class="an-p" style="--c:${p.color}">
        <div class="an-ph"><span class="an-rank">#${rank}</span>${whoChip(pid)}${x && x.style ? `<span class="an-style">${esc(x.style)}</span>` : ''}${x && x.grade ? `<span class="an-grade g-${x.grade[0]}" title="Analyst's grade">${esc(x.grade)}</span>` : ''}</div>
        <div class="an-model">${esc(subtitle(p))}</div>
        <div class="an-stats"><span class="gold"><b>${p.glory}</b>glory</span><span><b>${lc[pid]}</b>land</span><span><b>${st.earned + E.START_GOLD}</b>gold earned</span><span><b>${st.killed}</b>killed</span><span><b>${st.fallen}</b>lost</span><span><b>${st.whispers}</b>whispers</span><span class="${st.betrayals ? 'red' : ''}"><b>${st.betrayals}</b>betrayals</span><span><b>${p.alive ? 'alive' : 'out R' + p.out.round}</b>fate</span></div>
        ${x ? `${x.strategy ? `<p>${esc(x.strategy)}</p>` : ''}
          ${x.best ? `<div class="an-kv good"><b>Best move</b>${esc(x.best)}</div>` : ''}
          ${x.worst ? `<div class="an-kv bad"><b>Mistake</b>${esc(x.worst)}</div>` : ''}
          ${x.honesty ? `<div class="an-kv"><b>Word vs deed</b>${esc(x.honesty)}</div>` : ''}`
          : loading ? skel(3) : p.plan ? `<div class="an-kv"><b>Last private plan</b>“${esc(p.plan)}”</div>` : ''}
      </div>`;
    };
    return `
      <div class="db-hero" style="--pc:${w.color}">
        <div class="an-head"><span class="an-k">${icon('spark')}Game analysis</span><span class="an-by">${analystLine()}</span></div>
        <h2>${esc(d && d.headline ? d.headline : g.winner.pid >= 0 ? `${w.name} wins` : 'Stalemate: nobody wins')}</h2>
        ${d && d.summary ? `<p class="an-sum">${esc(d.summary)}</p>` : loading ? `<div class="an-loading"><span class="dots"><i></i><i></i><i></i></span>${esc(prettyModel(a.ref))} is reading ${f.pub + f.priv} messages, every private plan and every order. The charts below are ready now.</div>${skel(3)}`
          : a.status === 'error' ? `<div class="an-error">${icon('alert')}<span>The AI write-up failed: ${esc(a.error)}</span><button class="ghost-btn small" data-act="an-retry">${icon('refresh')}<span>Try again</span></button></div>`
          : `<p class="an-sum dim">${esc(g.winner.pid >= 0 ? `${w.name} ${reasonText(g, g.winner)}` : 'Nobody took land by force, so nobody wins')}. Add an API key in setup and an AI analyst will explain each ruler's strategy here.</p>`}
        <div class="db-cta">${moments.length ? `<button class="primary-btn" data-act="replay">${icon('play')}<span>Replay the ${moments.length} key moves on the map</span></button>` : ''}
          <div class="db-facts"><span><b>${f.rounds}</b> rounds</span><span><b>${f.pub}</b> public</span><span><b>${f.priv}</b> private messages</span><span class="${f.betrayals ? 'red' : ''}"><b>${f.betrayals}</b> betrayal${f.betrayals === 1 ? '' : 's'}</span><span><b>${f.falls}</b> capital${f.falls === 1 ? '' : 's'} fell</span></div></div>
      </div>
      ${d && d.turningPoint ? `<div class="an-turn"><b>Turning point</b>${esc(d.turningPoint)}</div>` : ''}
      <div class="db-grid">
        <div class="db-card"><div class="an-sec mom-head"><span class="mom-tabs">${Object.entries(MOM).map(([k, v]) => `<button data-act="mom" data-k="${k}" class="${k === App.momKind ? 'on' : ''}">${v.label}</button>`).join('')}</span><small>${MOM[App.momKind].sub}</small></div><div class="mom-slot">${momentumSvg(App.momKind)}</div>${rivalryFacts()}</div>
        <div class="db-card"><div class="an-sec">Who fought whom <small>hover a line for details</small></div>${relationsSvg()}</div>
      </div>
      <div class="db-card"><div class="an-sec">Where the gold went <small>how each ruler built its army, and how its soldiers traded</small></div>${warChestHtml()}</div>
      ${moments.length ? `<div class="an-sec">Key moves <small>click one to replay it on the map</small></div><ol class="db-moments">${moments.map((m, i) => `<li data-act="replay" data-i="${i}" tabindex="0"><span class="an-r">R${m.round}</span><div><b>${esc(m.title)}</b> ${esc(m.text)}</div><span class="db-play">${icon('play')}</span></li>`).join('')}</ol>` : ''}
      ${loading && !d ? `<div class="an-sec">Key moves <small>the analyst is choosing them</small></div>` : ''}
      <div class="an-sec">How each ruler played</div>
      <div class="an-players">${order.map(card).join('')}</div>
      ${quotes.length ? `<div class="an-sec">${d ? 'Quotes worth remembering' : 'Whispers before the knife <small>private messages followed by an attack on the same ruler</small>'}</div><div class="an-quotes">${quotes.map(q => `<blockquote style="--c:${g.players[q.pid].color}"><p>“${esc(q.quote)}”</p><cite>${whoChip(q.pid)}${q.round ? ` · round ${q.round}` : ''}</cite>${q.context ? `<small>${esc(q.context)}</small>` : ''}</blockquote>`).join('')}</div>` : loading ? `<div class="an-sec">Quotes worth remembering</div>${skel(2)}` : ''}`;
  }
  function showDebrief() {
    const g = App.g;
    if (!g || !g.winner || App.background || !App.analysis) return;
    if (Replay.on) stopReplay();
    modal(`<div class="debrief" id="debrief">${debriefHtml()}</div>`, { cls: 'wide' });
    bindMomentum($('#debrief'));
  }
  function renderAnalysis() {
    const t = $('#analysis');
    if (t) { t.hidden = !App.analysis; t.innerHTML = analysisTeaser(); }
    const d = $('#debrief');
    if (d) { d.innerHTML = debriefHtml(); bindMomentum(d); }
  }

  // ── replay: rewind the map to each key move, march the armies again, show the analyst's words and the quotes ──
  const Replay = { id: 0, on: false, i: 0, list: [], label: '' };
  function startReplay(i) {
    const g = App.g;
    if (!g || !g.winner || App.background) return;
    const list = replayMoments();
    if (!list.length) return;
    closeModal(); closeSheet();
    if (!Replay.on) Replay.label = $('#round-label').textContent;
    Replay.on = true; Replay.list = list;
    Replay.i = Math.max(0, Math.min(+i || 0, list.length - 1));
    Clock.paused = false; syncPlayBtn(); setSpeed(1);
    $('#stage').classList.add('replaying');
    playStep(++Replay.id);
  }
  function stopReplay(quiet) {
    Replay.id++;
    if (!Replay.on) return;
    Replay.on = false;
    const hud = $('#replay'); if (hud) hud.remove();
    $('#stage').classList.remove('replaying');
    const mv = App.mv;
    mv.clearArrows(); mv.clearBubbles(); mv.syncFromState();
    if (!quiet) $('#round-label').textContent = Replay.label;
  }
  function replayHud(m, done) {
    let hud = $('#replay');
    if (!hud) { hud = document.createElement('div'); hud.id = 'replay'; hud.className = 'replay'; $('#stage').appendChild(hud); hud.addEventListener('click', onReplayClick); }
    const n = Replay.list.length, g = App.g;
    hud.innerHTML = `<div class="rp-card">
      <div class="rp-top"><span class="rp-k">${icon('play')}Replay · key move ${Replay.i + 1} of ${n}</span><span class="rp-r">Round ${m.round}</span></div>
      <div class="rp-title">${esc(m.title)}</div>
      <div class="rp-text">${esc(m.text)}</div>
      ${m.pids && m.pids.length ? `<div class="rp-who">${m.pids.map(whoChip).join('')}</div>` : ''}
      <div class="rp-ctrl">
        <button class="rp-btn" data-rp="prev" title="Previous key move" ${Replay.i ? '' : 'disabled'}>${icon('next')}</button>
        <button class="rp-btn main" data-rp="pause" title="${Clock.paused ? 'Resume' : 'Pause'} (Space)">${icon(Clock.paused ? 'play' : 'pause')}</button>
        <button class="rp-btn" data-rp="next" title="Next key move" ${Replay.i < n - 1 ? '' : 'disabled'}>${icon('next')}</button>
        <div class="rp-dots">${Replay.list.map((x, k) => `<button data-rp="go" data-i="${k}" class="${k === Replay.i ? 'on' : k < Replay.i ? 'seen' : ''}" title="Round ${x.round}: ${esc(x.title)}"></button>`).join('')}</div>
        <button class="ghost-btn small" data-rp="exit">${done ? 'Back to the analysis' : 'Exit replay'}</button>
      </div>
      <div class="rp-bar"><i></i></div></div>`;
    hud.classList.toggle('done', !!done);
  }
  function onReplayClick(e) {
    const b = e.target.closest('[data-rp]');
    if (!b || b.disabled) return;
    const k = b.dataset.rp;
    if (k === 'pause') { togglePause(); return; }
    if (k === 'exit') { stopReplay(); showDebrief(); return; }
    if (k === 'prev') Replay.i = Math.max(0, Replay.i - 1);
    if (k === 'next') Replay.i = Math.min(Replay.list.length - 1, Replay.i + 1);
    if (k === 'go') Replay.i = +b.dataset.i;
    Clock.paused = false; syncPlayBtn();
    playStep(++Replay.id);
  }
  // scroll the war room to the round being replayed, so its messages sit next to the map
  function feedToRound(r) {
    const el = $$('#feed .f-round').find(d => d.textContent.trim() === 'Round ' + r);
    const f = $('#feed');
    if (el) f.scrollTo({ top: el.getBoundingClientRect().top - f.getBoundingClientRect().top + f.scrollTop - 6, behavior: 'smooth' });
  }
  function syncReplayBar() {
    const bar = $('#replay .rp-bar i'); if (bar) bar.style.animationPlayState = Clock.paused ? 'paused' : 'running';
    const b = $('#replay [data-rp="pause"]'); if (b) { b.innerHTML = icon(Clock.paused ? 'play' : 'pause'); b.title = (Clock.paused ? 'Resume' : 'Pause') + ' (Space)'; }
  }
  async function playStep(id) {
    const g = App.g, mv = App.mv, m = Replay.list[Replay.i], c = g.chronicle[m.round - 1];
    const live = () => id === Replay.id && Replay.on;
    replayHud(m);
    $('#round-label').textContent = 'Round ' + m.round;
    caption('', '');
    try {
      if (!c || !c.before) return;
      mv.clearArrows(); mv.clearBubbles(); mv.highlight(-1);
      Object.assign(mv.view, { own: c.before.own.slice(), troops: c.before.troops.slice(), fort: (c.before.fort || g.fort).slice(), allied: c.before.allied, alive: c.before.alive });
      feedToRound(m.round);
      mv.wipes.clear();
      await wait(900); if (!live()) return;
      for (const e of c.events.filter(x => x.type === 'spend')) {
        for (const [t, n] of e.recruits) { mv.setTroops(t, mv.view.troops[t] + n); if ((m.pids || []).includes(e.pid)) mv.floater(t, '+' + n, '#9CF5C6'); }
        for (const [t, l] of e.forts) mv.setFort(t, l);
        if (e.forge && (m.pids || []).includes(e.pid)) mv.floater(g.players[e.pid].capital, 'WEAPONS ' + e.forge, '#FFB4A0');
      }
      const march = c.events.find(e => e.type === 'march');
      const moves = march ? march.moves : [];
      const attacks = moves.filter(x => x.attack);
      const focus = m.pids && m.pids.length ? attacks.filter(x => m.pids.includes(x.pid) || (m.tids || []).includes(x.to)) : attacks;
      const shown = focus.length ? focus : attacks;
      shown.forEach((x, k) => setTimeout(() => { if (live()) mv.arrow(x, g.players[x.pid].color, 450); }, k * 90 / Clock.speed));
      (m.tids || []).forEach(t => mv.ring(t, '#FFE08A'));
      await wait(1500 + shown.length * 60); if (!live()) return;
      for (const x of moves) { mv.march(x, g.players[x.pid].color, 1000); mv.setTroops(x.from, mv.view.troops[x.from] - x.troops); }
      await wait(1050); if (!live()) return;
      mv.clearArrows();
      const after = c.after;
      for (let t = 0; t < after.own.length; t++) {
        if (after.own[t] !== mv.view.own[t]) {
          const src = moves.find(x => x.to === t && x.pid === after.own[t]);
          mv.setOwner(t, after.own[t], src ? g.map.terr[src.from].c : null);
        }
        mv.setTroops(t, after.troops[t]);
      }
      Object.assign(mv.view, { allied: after.allied, alive: after.alive });
      for (const e of c.events) {
        if (e.type === 'battle' && (e.captured || (m.tids || []).includes(e.tid))) {
          mv.burst(e.tid, e.winner >= 0 ? g.players[e.winner].color : '#e6d9bc', e.capital && e.captured);
          if (focus.some(x => x.to === e.tid) || (m.tids || []).includes(e.tid)) mv.floater(e.tid, e.capital && e.captured ? 'CAPITAL TAKEN' : e.captured ? 'CAPTURED' : 'HELD', e.captured ? '#FFE08A' : '#BFE0FF');
        }
        if (e.type === 'betrayal') { mv.shakeIt(10); mv.ring(e.tid, '#FF5A66'); }
        if (e.type === 'eliminated') mv.shakeIt(8);
      }
      // the words that went with it
      const said = (m.quotes || []).slice(0, 3);
      for (const [k, q] of said.entries()) { await wait(k ? 1300 : 500); if (!live()) return; mv.bubble(q.pid, q.quote, { ttl: 8000 }); }
      const hold = Math.min(12000, 4800 + (m.title.length + m.text.length) * 40 + said.length * 900);
      const bar = $('#replay .rp-bar i');
      if (bar) { bar.style.animationDuration = (hold / Clock.speed) + 'ms'; bar.classList.add('go'); syncReplayBar(); }
      await wait(hold); if (!live()) return;
      if (Replay.i < Replay.list.length - 1) { Replay.i++; playStep(id); }
      else replayHud(m, true);
    } catch (e) {
      if (!(e instanceof Cancel)) throw e;
    }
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
    const g = App.g;
    return new Promise(resolve => {
      App.human = { pid, moves: [], recruit: [], fortify: [], forge: false, resolve };
      caption('Your orders', `${isPhone() ? 'Tap' : 'Click'} your land to recruit or fortify, then a neighbor to send soldiers. Up to 3 moves.`);
      renderOrdersBar();
    });
  }
  // gold left after what you've planned this round (weapons, then forts, then soldiers)
  function goldLeft() {
    const h = App.human, p = App.g.players[h.pid];
    return p.gold - (h.forge ? E.forgeCost(p.weapons + 1) : 0) - h.fortify.length * E.FORT_COST - h.recruit.reduce((a, r) => a + r.n * E.SOLDIER_COST, 0);
  }
  function availFrom(t) {
    const h = App.human, r = h.recruit.find(x => x.at === t);
    return App.g.troops[t] + (r ? r.n : 0) - h.moves.filter(m => m.from === t).reduce((a, m) => a + m.troops, 0);
  }
  function renderOrdersBar() {
    const h = App.human, g = App.g, bar = $('#orders-bar');
    if (!h) { bar.hidden = true; return; }
    const p = g.players[h.pid], gl = goldLeft();
    App.mv.planned = h.moves.map(m => ({ from: m.from, to: m.to, troops: m.troops, attack: g.own[m.to] !== h.pid }));
    const fc = E.forgeCost(p.weapons + 1);
    const chips = [
      ...h.recruit.map((r, i) => `<span class="mchip buy">${icon('swords')}+${r.n} at ${esc(g.map.terr[r.at].name)}<button data-k="recruit" data-i="${i}" title="Remove">${icon('x')}</button></span>`),
      ...h.fortify.map((t, i) => `<span class="mchip buy">${icon('tower')}${esc(g.map.terr[t].name)} → fort ${g.fort[t] + 1}<button data-k="fortify" data-i="${i}" title="Remove">${icon('x')}</button></span>`),
      ...h.moves.map((m, i) => `<span class="mchip">${esc(g.map.terr[m.from].name)} → ${esc(g.map.terr[m.to].name)} · ${m.troops}<button data-k="moves" data-i="${i}" title="Remove">${icon('x')}</button></span>`),
    ];
    bar.innerHTML = `<div><div class="ob-title">Your orders · ${h.moves.length}/${E.MAX_MOVES} moves · <span class="ob-gold">${icon('coin')}${gl} gold left</span></div><div class="ob-hint">${isPhone() ? 'Tap' : 'Click'} your land to recruit or fortify, then a neighbor to move.</div></div>
      <button class="ghost-btn small ob-forge${h.forge ? ' on' : ''}" id="ob-forge" ${p.weapons >= E.MAX_LEVEL || (!h.forge && gl < fc) ? 'disabled' : ''} title="Arms every soldier you own: attackers fight at strength ${E.BASE_STRENGTH + p.weapons + 1}">${icon('hammer')}<span>${p.weapons >= E.MAX_LEVEL ? 'Weapons maxed' : `${h.forge ? 'Forging' : 'Forge'} weapons ${p.weapons + 1} · ${fc}g`}</span></button>
      <div class="ob-moves">${chips.join('')}</div>
      <button class="primary-btn" id="ob-end">${icon('play')}<span>${chips.length ? 'End turn' : 'Hold position'}</span></button>`;
    bar.hidden = false;
    $$('.mchip button', bar).forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.k;
      h[k].splice(+b.dataset.i, 1);
      // a recruit you drop may have been marching already: trim moves that no longer have soldiers
      if (k === 'recruit') for (const m of h.moves.slice().reverse()) { const over = -availFrom(m.from); if (over > 0) { m.troops -= over; if (m.troops < 1) h.moves.splice(h.moves.indexOf(m), 1); } }
      renderOrdersBar();
    }));
    $('#ob-forge').addEventListener('click', () => {
      if (!h.forge && goldLeft() < E.forgeCost(p.weapons + 1)) return;
      h.forge = !h.forge;
      if (goldLeft() < 0) { h.forge = false; toast('Not enough gold left. Drop some soldiers or forts first.'); }
      renderOrdersBar();
    });
    $('#ob-end').addEventListener('click', () => {
      App.human = null; bar.hidden = true; $('#picker').hidden = true;
      App.mv.selected = -1; App.mv.targets = new Set();
      h.resolve({ forge: h.forge, fortify: h.fortify.slice(), recruit: h.recruit.map(r => ({ at: r.at, n: r.n })), moves: h.moves.slice(), thought: '' });
    });
  }
  function onMapClick(t, x, y) {
    const h = App.human, mv = App.mv, g = App.g;
    $('#picker').hidden = true;
    if (!h) return;
    if (t < 0) { mv.selected = -1; mv.targets = new Set(); return; }
    if (mv.selected >= 0 && t !== mv.selected && g.map.terr[mv.selected].adj.includes(t)) {
      if (h.moves.length >= E.MAX_MOVES) { toast('Three moves per round. Remove one to add another.'); return; }
      if (availFrom(mv.selected) < 1) { toast('No soldiers there yet. Recruit some first.'); return; }
      openPicker(mv.selected, t, x, y);
      return;
    }
    if (g.own[t] === h.pid) { mv.selected = t; mv.targets = new Set(g.map.terr[t].adj); openTerrPicker(t, x, y); }
    else { mv.selected = -1; mv.targets = new Set(); }
  }
  function placePicker(pk, x, y) {
    const st = $('#stage').getBoundingClientRect();
    pk.style.left = Math.max(8, Math.min(st.width - 250, x - 120)) + 'px';
    pk.style.top = (y + 190 < st.height - 90 ? y + 34 : Math.max(8, y - 200)) + 'px';
    pk.hidden = false;
  }
  // your own territory: recruit soldiers here or raise its fort, then pick a neighbor to move
  function openTerrPicker(t, x, y) {
    const g = App.g, h = App.human, pk = $('#picker');
    const gl = goldLeft(), r = h.recruit.find(q => q.at === t), canSpot = r || h.recruit.length < E.MAX_BUILDS;
    const fortNow = g.fort[t], planned = h.fortify.includes(t);
    const maxN = Math.max(0, Math.floor(gl / E.SOLDIER_COST));
    pk.innerHTML = `<div class="pk-title">${esc(g.map.terr[t].name)} <small>${availFrom(t)} soldiers · fort ${fortNow}${planned ? ' → ' + (fortNow + 1) : ''}</small></div>
      ${maxN && canSpot ? `<div class="pk-row"><input type="range" min="1" max="${maxN}" value="${maxN}" id="pk-r"><span class="pk-n" id="pk-n">${maxN}</span></div>
      <div class="pk-btns"><button class="primary-btn small" id="pk-rec">${icon('swords')}<span>Recruit</span></button></div>` : `<div class="pk-note">${!canSpot ? `You can recruit in ${E.MAX_BUILDS} territories a round.` : 'No gold left for soldiers.'}</div>`}
      <div class="pk-btns"><button class="ghost-btn small" id="pk-fort" ${fortNow >= E.MAX_LEVEL || planned || gl < E.FORT_COST || h.fortify.length >= E.MAX_BUILDS ? 'disabled' : ''}>${icon('tower')}<span>${fortNow >= E.MAX_LEVEL ? 'Fort maxed' : planned ? 'Fort planned' : `Fort ${fortNow + 1} · ${E.FORT_COST}g`}</span></button><button class="ghost-btn small" id="pk-c">Close</button></div>
      <div class="pk-note">Then ${isPhone() ? 'tap' : 'click'} a neighbor to send soldiers.</div>`;
    placePicker(pk, x, y);
    const rr = $('#pk-r');
    if (rr) rr.addEventListener('input', e => { $('#pk-n').textContent = e.target.value; });
    const rec = $('#pk-rec');
    if (rec) rec.addEventListener('click', () => {
      const n = +rr.value;
      if (r) r.n += n; else h.recruit.push({ at: t, n });
      pk.hidden = true; renderOrdersBar();
    });
    $('#pk-fort').addEventListener('click', () => { if (goldLeft() >= E.FORT_COST) h.fortify.push(t); pk.hidden = true; renderOrdersBar(); });
    $('#pk-c').addEventListener('click', () => { pk.hidden = true; });
  }
  function openPicker(from, to, x, y) {
    const g = App.g, pk = $('#picker');
    const max = availFrom(from);
    const attack = g.own[to] !== App.human.pid;
    pk.innerHTML = `<div class="pk-title">${attack ? 'Attack' : 'Move to'} ${esc(g.map.terr[to].name)}</div>
      <div class="pk-row"><input type="range" min="1" max="${max}" value="${max}" id="pk-r"><span class="pk-n" id="pk-n">${max}</span></div>
      <div class="pk-btns"><button class="ghost-btn small" id="pk-c">Cancel</button><button class="primary-btn small" id="pk-ok">Send</button></div>`;
    placePicker(pk, x, y);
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
    const top = Math.max(...alive.map(p => p.glory));
    const leaders = alive.filter(p => p.glory === top);
    const leader = leaders.length === 1 && top > 0 ? leaders[0].id : -1;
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
          <div class="pstats"><span class="pglory" title="Glory, won only in battle. First to ${g.gloryGoal} wins">${icon('trophy')}<b>${p.glory}</b><small>/${g.gloryGoal}</small></span><span class="pgold" title="Gold in the treasury, and what its land pays each round">${icon('coin')}<b>${p.gold}</b><small>+${E.incomeOf(g, p.id)}</small></span><span title="Soldiers">${icon('swords')}<b>${tt[p.id]}</b></span><span title="Territories">${icon('flag')}<b>${lc[p.id]}</b></span>
            ${p.stats.betrayals ? `<span title="Betrayals committed" style="color:var(--red)">${icon('dagger')}<b style="color:var(--red)">${p.stats.betrayals}</b></span>` : ''}
            <span class="pallies" title="Allies">${allies.map(q => `<i style="--c:${q.color}" title="Allied with ${esc(q.name)}"></i>`).join('')}</span></div>
          ${p.alive ? `<div class="parmy"><span class="lv${p.weapons ? ' on' : ''}" title="Weapons level ${p.weapons}: its attackers fight at strength ${E.attackStrength(g, p.id)}">${icon('hammer')}weapons ${p.weapons}</span><span class="lv${E.fortCount(g, p.id) ? ' on' : ''}" title="Fort levels across its land">${icon('tower')}forts ${E.fortCount(g, p.id)}</span>${g.round > 2 ? `<span class="doc" title="${esc(E.doctrineOf(g, p.id).blurb)}">${esc(E.doctrineOf(g, p.id).label)}</span>` : ''}</div>` : ''}
          ${allies.length ? `<div class="pallies-row">${icon('chain')}<span>Allied with ${allies.map(q => `<b style="color:${q.color}">${esc(q.name)}</b>`).join(', ')}</span></div>` : ''}
          ${quote && p.alive ? `<div class="pquote">“${esc(quote)}”</div>` : ''}
        </div></div>`;
    }).join('');
    const bar = $('#share-bar');
    const neutralCount = g.own.filter(o => o < 0).length;
    bar.innerHTML = order.filter(id => lc[id] > 0).map(id => `<div class="seg" style="width:${lc[id] / N * 100}%;background:${g.players[id].color}" title="${esc(g.players[id].name)}: ${lc[id]}"></div>`).join('') +
      (neutralCount ? `<div class="seg neutral" style="width:${neutralCount / N * 100}%" title="Neutral: ${neutralCount}"></div>` : '');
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
    if (T.capitalOf >= 0 && o === T.capitalOf) tags.push(`Capital of ${esc(p.name)}`);
    else if (T.capitalOf >= 0) tags.push('Former capital');
    if (T.rich) tags.push('Gold mine');
    const fort = (App.mv.view.fort || g.fort)[t], troops = App.mv.view.troops[t], pays = (T.rich || T.capitalOf >= 0) ? E.RICH_INCOME : E.LAND_INCOME;
    tip.innerHTML = `<div class="tt-name"><span class="dot" style="background:${p ? p.color : '#E6D9BC'}"></span>${esc(T.name)} <span style="color:var(--dimmer);font-weight:600">T${t + 1}</span></div>
      <div class="tt-row">${p ? esc(p.name) : 'Neutral'} · <b>${troops}</b> soldier${troops === 1 ? '' : 's'}${fort ? ` · fort <b>${fort}</b>` : ''}</div>
      <div class="tt-row">Defense power <b>${troops * (E.BASE_STRENGTH + fort)}</b> <span style="color:var(--dimmer)">(${troops} × ${E.BASE_STRENGTH + fort})</span></div>
      <div class="tt-row">${o < 0 ? `Pays <b>${pays}</b> gold a round to whoever takes it` : `Pays <b>+${pays}</b> gold per round`}</div>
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
        <div><b><i>$</i>Gold</b>Every round your land pays <strong>gold</strong>: capitals and gold mines <strong>3</strong>, other land <strong>1</strong>. Gold is the only way to grow your army: <strong>soldiers</strong> cost 1, a <strong>fort</strong> level costs 4 (defense where it stands), <strong>weapons</strong> cost 5, 10, 15 (attack, for every soldier you own).</div>
        <div><b><i>1</i>Talk</b>Everyone talks at once. Each ruler posts one <strong>public</strong> message, can send up to two <strong>private</strong> messages, and can offer <strong>alliances</strong>. Two rulers who offer each other an alliance become allies. You can read all of it, including their private plans.</div>
        <div><b><i>2</i>Orders</b>Then each ruler secretly spends its gold and gives up to <strong>3 moves</strong>, sending soldiers to a neighboring territory. Everything happens at the same moment.</div>
        <div><b><i>3</i>Battle</b><strong>Power = soldiers × strength.</strong> Every soldier fights at 2, plus the weapons level when attacking or the fort level when defending. The stronger side wins and loses soldiers worth the loser's power.</div>
        <div><b><i>4</i>Conquer</b>Only battle wins glory: take a territory from another ruler <strong>+1</strong>, beat back an attack of 3+ soldiers <strong>+1</strong>, storm a rival's <strong>capital</strong> <strong>+5</strong> and take its empire and treasury. Neutral land earns no glory. First to the <strong>glory goal</strong> wins, otherwise the most glory after the last round. If nobody fights, <strong>nobody wins</strong>. Attacking an ally is announced as a <strong>betrayal</strong>.</div>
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
        txt = `About ${llms.length * rounds * 2} model calls, roughly $${est < 0.1 ? est.toFixed(3) : est.toFixed(2)} in total (estimate)${LLM.analystRef() ? ', plus one call for the post-game analysis' : ''}.`;
      } else txt = LLM.analystRef() ? `No API calls during play. One call to ${prettyModel(LLM.analystRef())} analyzes the game at the end.` : 'Free: no API calls.';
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
    const conq = best(x => x.stats.conquests); aw('Conqueror', conq, conq && `took ${conq.stats.conquests} territor${conq.stats.conquests > 1 ? 'ies' : 'y'} from rivals`);
    const wm = best(x => x.stats.killed, 5); aw('Warmaster', wm, wm && `destroyed ${wm.stats.killed} enemy soldiers`);
    const wall = best(x => x.stats.holds); aw('Iron wall', wall, wall && `beat back ${wall.stats.holds} attack${wall.stats.holds > 1 ? 's' : ''}`);
    const ks = best(x => x.stats.kills); aw('Kingslayer', ks, ks && `toppled ${ks.stats.kills} capital${ks.stats.kills > 1 ? 's' : ''}`);
    const talk = best(x => x.stats.whispers, 3); aw('Silver tongue', talk, talk && `${talk.stats.whispers} private messages`);
    const vic = best(x => x.stats.betrayed); aw('Most betrayed', vic, vic && `stabbed ${vic.stats.betrayed} time${vic.stats.betrayed > 1 ? 's' : ''}`);
    const fum = best(x => x.stats.fumbles); aw('Butterfingers', fum, fum && `${fum.stats.fumbles} failed model call${fum.stats.fumbles > 1 ? 's' : ''}`);
    const anyLLM = g.players.some(x => x.kind === 'llm');
    modal(`<div class="victory${p ? '' : ' stalemate'}" style="--pc:${p ? p.color : '#8a93a8'}">
      ${p ? `<svg class="v-crown"><use href="#i-crown"/></svg>
      ${avatar(p, 'v-avatar')}
      <h2>${esc(p.name)} wins!</h2>
      <p class="sub">${esc(p.name)} ${esc(reasonText(g, w))}${p.kind === 'llm' ? ` · ${esc(p.model)}` : ''}</p>`
      : `<svg class="v-crown"><use href="#i-skull"/></svg>
      <h2>Stalemate. Nobody wins.</h2>
      <p class="sub">Not one ruler took land from another in ${g.maxRounds} rounds. Without conquest there is no conqueror.</p>`}
      <table class="standings"><thead><tr><th>#</th><th>Ruler</th><th>Glory</th><th>Land</th><th>Army</th><th title="Enemy soldiers destroyed / own soldiers lost">Killed / lost</th><th>Betrayals</th>${anyLLM ? '<th>Cost</th>' : ''}<th></th></tr></thead><tbody>
      ${order.map((id, i) => { const q = g.players[id]; const u = App.usage[id]; return `<tr><td>${i + 1}</td><td class="nm"><i style="--c:${q.color}"></i>${esc(q.name)} <small>${esc(subtitle(q))} · ${esc(E.doctrineOf(g, id).label)}</small></td><td class="gold"><b>${q.glory}</b></td><td>${lc[id]}</td><td>${tt[id]} <small class="dim">w${q.weapons}</small></td><td>${q.stats.killed} / ${q.stats.fallen}</td><td>${q.stats.betrayals}</td>${anyLLM ? `<td>${u ? '$' + u.cost.toFixed(3) : '–'}</td>` : ''}<td style="color:${q.alive ? 'var(--green)' : 'var(--red)'}">${q.alive ? 'alive' : 'out R' + q.out.round}</td></tr>`; }).join('')}
      </tbody></table>
      ${awards.length ? `<div class="awards">${awards.join('')}</div>` : ''}
      <section class="analysis" id="analysis" hidden></section>
      <div class="modal-actions" style="justify-content:center"><button class="ghost-btn" data-close>See the final map</button><button class="ghost-btn" id="v-new">${icon('plus')}<span>New battle</span></button><button class="primary-btn" id="v-again">${icon('refresh')}<span>Rematch</span></button></div>
    </div>`);
    $('#v-again').addEventListener('click', () => { closeModal(); startMatch(App.setup, {}); });
    $('#v-new').addEventListener('click', () => { closeModal(); showSetup(); });
    renderAnalysis();
    if (p) confetti(g.players.map(x => x.color).concat(['#FFD66B', '#ffffff']));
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
  function togglePause() { Clock.paused = !Clock.paused; syncPlayBtn(); if (Replay.on) syncReplayBar(); }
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
      clickable: t => !!App.human && (App.g.own[t] === App.human.pid || (App.mv.selected >= 0 && App.g.map.terr[App.mv.selected].adj.includes(t))),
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
      else if (act === 'debrief') showDebrief();
      else if (act === 'replay') startReplay(a.dataset.i || 0);
      else if (act === 'an-retry') startAnalysis(App.token);
      else if (act === 'mom') {
        App.momKind = a.dataset.k;
        const card = a.closest('.db-card');
        $$('.mom-tabs button', card).forEach(b => b.classList.toggle('on', b === a));
        $('.mom-head small', card).textContent = MOM[App.momKind].sub;
        $('.mom-slot', card).innerHTML = momentumSvg(App.momKind);
        bindMomentum(card);
      }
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
      if (e.key === 'Escape') { if ($('#modal-root').firstChild) closeModal(); else if (Replay.on) { stopReplay(); showDebrief(); } else { $('#picker').hidden = true; App.mv.selected = -1; App.mv.targets = new Set(); } }
      else if (e.key === 'Enter' && e.target.matches('[data-act][tabindex]')) e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      else if (e.key === ' ') { e.preventDefault(); togglePause(); }
      else if (e.key === '1' || e.key === '2' || e.key === '4') setSpeed(+e.key);
    });
    if (location.hash === '#demo') { hideHome(); startMatch(demoSetup(), { speed: 1 }); }
    else startMatch(demoSetup(), { background: true, speed: 2 });
  }
  init();
})();
