/* LLM Wars — controller: match flow, pacing, panels, human play, setup and victory. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => [...(r || document).querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = id => `<svg><use href="#i-${id}"/></svg>`;
  const E = window.Engine;
  const B = window.Broadcast;
  const sound = window.MatchSound;

  // ───────────── game clock: pause and speed apply to every wait and animation ─────────────
  const Clock = { t: 0, last: performance.now(), speed: 1, paused: false, waiters: [] };
  function frame() {
    const n = performance.now();
    const dt = Math.min(100, n - Clock.last);
    Clock.last = n;
    if (!Clock.paused && !document.hidden) Clock.t += dt * Clock.speed;
    sound.sync(Clock);
    if (Clock.waiters.length) {
      const due = Clock.waiters.filter(w => Clock.t >= w.t);
      if (due.length) { Clock.waiters = Clock.waiters.filter(w => Clock.t < w.t); due.forEach(w => w.res()); }
    }
    if (Beat.on && Beat.bar) Beat.bar.style.transform = `scaleX(${Math.min(1, (Clock.t - Beat.t0) / Beat.ms)})`;
    if (App.mv?.engagement) updateContact(App.mv.engagement);
    if (!Beat.on && App.deskAt && Clock.t >= App.deskAt) renderIdle();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  class Cancel extends Error {}
  function wait(ms) {
    const tk = App.token;
    return new Promise(res => Clock.waiters.push({ t: Clock.t + ms, res })).then(() => { if (tk !== App.token) throw new Cancel(); });
  }
  function guard(tk) { if (tk !== App.token) throw new Cancel(); }

  // ───────────── the broadcast: one story beat on screen at a time ─────────────
  // Every message, battle and recap is a "beat". It holds the screen long enough to read (by word count and
  // importance), the map frames what it is about, and a tap moves on. Pausing holds it; tapping while paused steps.
  const Beat = { on: false, t0: 0, ms: 1, waiter: null, seq: 0, bar: null };
  const words = x => (String(x || '').replace(/<[^>]+>/g, ' ').match(/\S+/g) || []).length;
  function readMs(b) {
    if (b.ms) return b.ms;
    const imp = b.imp || 2;
    const n = words(b.title) + words(b.text) + words(b.quote) + (b.rows || []).reduce((a, r) => a + words(r) * 0.5, 0);
    let ms = (1300 + n * 260) * (imp === 1 ? 0.85 : imp === 3 ? 1.2 : 1);
    ms = Math.max(imp === 1 ? 2200 : 2800, Math.min(imp === 1 ? 7000 : 14000, ms));
    return ms;
  }
  function linger(ms) {
    const tk = App.token;
    return new Promise(res => { const w = { t: Clock.t + ms, res }; Beat.waiter = w; Clock.waiters.push(w); })
      .then(() => { guard(tk); Beat.waiter = null; });
  }
  function skipBeat() {
    if (App.atBreak) { togglePause(); return; }
    if (Replay.on) { $('#replay [data-rp="next"]')?.click(); return; }
    if (App.deskAt && !Beat.on) { renderIdle(); return; }
    if (Beat.waiter) Clock.t = Math.max(Clock.t, Beat.waiter.t);
    else if (Clock.waiters.length) Clock.t = Math.max(Clock.t, Math.min(...Clock.waiters.map(w => w.t)));
  }
  async function beat(b) {
    const voice = sound.call(App.round, b.cue, Clock, b.line);
    // Keep the action on the clock, but allow time to read the caption and look
    // back at the island. Speech ends before the next camera move.
    const ms = b.shot ? b.shot.duration : Math.max(voice ? voice+1050 : 0, readMs(b)*1.35, 4150), seq = ++Beat.seq;
    Beat.on = true; Beat.t0 = Clock.t; Beat.ms = ms; App.deskAt = 0;
    showBeat(b, ms);
    try { await linger(ms); }
    finally {
      if (Beat.seq === seq) {
        Beat.on = false; Beat.bar = null;
        // go idle only if no other beat follows right away
        setTimeout(() => { if (!Beat.on && Beat.seq === seq) renderIdle(); }, 120);
      }
    }
  }
  const pnn = p => (p ? `<b class="pc" style="--c:${p.color}">${esc(p.name)}</b>` : 'the locals');
  const nwRow = html => `<div class="nw-row">${html}</div>`;
  const avi = p => `<i class="nw-av" style="--pc:${p.color}">${esc(initials(p))}</i>`;
  const STAMP = { lie: { cls: 'lie', ic: 'mask', label: 'Lie' }, bluff: { cls: 'bluff', ic: 'alert', label: 'Bluff' } };
  const voiceBars = '<span class="voice-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>';
  function portrait(p) {
    // The named cast has faces. Custom seats keep their existing shield, so a
    // speaker always looks like their entry in the standings and transcript.
    if (p.house == null && !App.mirror) return crest(p);
    return `<svg class="crest portrait" aria-hidden="true" style="--pc:${p.color}" viewBox="0 0 96 96"><use href="#ruler-${p.id}"/></svg>`;
  }
  function dialogueCard(b, p, to) {
    const stamp = STAMP[b.truth];
    const channel = to ? `${icon('lock')}Private` : `${icon('megaphone')}Public`;
    const recipient = to ? `${portrait(to)}${pnn(to)}` : `${icon('users')}Everyone`;
    return `<div class="now-card dialogue" style="--pc:${p.color}">
      <div class="speaker-face">${portrait(p)}</div>
      <div class="dialogue-head">
        <span class="speaker-name">${voiceBars}${pnn(p)}</span>
        <span class="speaker-to">to <span aria-hidden="true">→</span></span>
        <span class="listener-name">${recipient}</span>
      </div>
      <div class="nw-body"><q>${esc(b.text)}</q></div>
      <div class="dialogue-meta"><span>${channel}</span>${App.talks[b.pid]?.auto ? '<span>Stand-in</span>' : ''}
        ${b.total > 1 ? `<span>Message ${b.index + 1} of ${b.total}</span>` : ''}
      </div>
      ${stamp ? `<span class="stamp ${stamp.cls}">${icon(stamp.ic)}${stamp.label}</span>` : ''}
      <div class="nw-bar"><i></i></div></div>`;
  }
  function commentaryCard(b) {
    const caster = App.cast?.audio[b.cue] ? `<span class="caster">${icon('mic')}Commentary</span>` : '';
    const head = `${caster}<span class="nw-kick">${icon(b.icon || 'flag')}${esc(b.kicker || '')}</span>`;
    const right = b.right ? `<span class="nw-right">${b.right}</span>` : '';
    const body = `${b.title ? `<div class="nw-title">${b.title}</div>` : ''}${b.text ? `<div class="nw-text">${esc(b.text)}</div>` : ''}${b.quote ? `<div class="nw-quote sm">${esc(b.quote)}</div>` : ''}${b.rows && b.rows.length ? `<div class="nw-rows${b.cols ? ' cols' : ''}">${b.rows.join('')}</div>` : ''}`;
    return `<div class="now-card k-${b.kind || 'event'} imp-${b.imp || 2}${b.tone ? ' tone-' + b.tone : ''}">
      <div class="nw-head">${head}${right}</div>
      <div class="nw-body">${body}${b.note ? `<div class="call-note">${pnn(App.g.players[b.note.pid])} <span>${b.note.label}</span> “${esc(b.note.text)}”</div>` : ''}</div>
      <div class="nw-bar"><i></i></div></div>`;
  }
  function showBeat(b, ms) {
    const g = App.g, el = $('#now'), mv = App.mv;
    if (!el) return;
    const p = g && b.pid >= 0 ? g.players[b.pid] : null, q = g && b.to >= 0 ? g.players[b.to] : null;
    const quote = b.kind === 'say' || b.kind === 'dm';
    const wasTalking = !!App.dialogue;
    App.dialogue = quote ? { from:p.id, to:q?.id ?? -1, msgId:b.msgId } : null;
    el.innerHTML = quote ? dialogueCard(b, p, q) : commentaryCard(b);
    Beat.bar = $('.nw-bar i', el);
    fitNow(el);
    // the map shows who and where
    App.focused = new Set([b.pid, b.to, ...(b.pids || [])].filter(x => x != null && x >= 0));
    if ((quote || wasTalking || App.board) && App.follow < 0 && !App.review && !isPhone() && !$('#tactics').scrollTop) renderTactics();
    syncChipFocus();
    if (mv) mv.allyFocus = App.focused;
    if (mv && g) {
      mv.roadTarget=b.cue==='intro' || b.kind==='recap' ? (b.marks?.[0] ?? g.beacon?.tid) : null;
      mv.mark(b.marks || [], b.markColor);
      if (b.focus !== undefined) mv.focus(b.focus, b.focusOpts);
      mv.spot = null;
      if (quote) {
        mv.spotlight(p.id, q ? [q.id] : [], ms);
        if (q && !mv.opts.reduced) mv.envelope(p.capital, q.capital, p.color, 1450, true);
      }
    }
  }
  // The lower third stays fixed so the island doesn't resize between shots.
  function fitNow(el) {
    const body = $('.nw-body', el);
    if (!body || App.background) return;
    body.style.fontSize = '';
    let fs = parseFloat(getComputedStyle(body).fontSize);
    while (body.scrollHeight > body.clientHeight + 1 && fs > 11.5) { fs -= 0.75; body.style.fontSize = fs + 'px'; }
  }
  // Fill real model latency with scouting notes. Never delay a ready play for one.
  function fromDesk(g) {
    const cards = [], { tid, due, value } = g.beacon;
    const town = g.map.terr[tid].name;
    for (const p of g.players) {
      if (!p.alive) continue;
      const plan = App.talks[p.id]?.plan;
      if (plan) cards.push({ p, title: `${App.talks[p.id].auto ? 'Stand-in ' : ''}plan`, text: `“${plan}”` });
    }
    const ids = [...new Set(g.map.terr[tid].adj.map(t => g.own[t]))].filter(id => id >= 0);
    if (ids.length) cards.push({ title: 'In range', text: `${ids.map(id => g.players[id].name).join(', ')} within one move of ${town}. It pays +${value} in round ${due}.` });
    const lead = g.players[E.rankings(g)[0]];
    if (lead.glory > 0) cards.push({ p: lead, title: 'At the top', text: `${E.leadText(g)}. The target is ${g.gloryGoal}.` });
    for (const p of g.players) {
      if (!p.alive) continue;
      const land = E.territoriesOf(g, p.id), mines = land.filter(t => g.map.terr[t].rich).length;
      const danger = [...new Set(g.map.terr[p.capital].adj.map(t => g.own[t]))].filter(id => id >= 0 && id !== p.id);
      if (danger.length) cards.push({ p, title: 'Exposed capital', text: `${danger.map(id => g.players[id].name).join(', ')} within striking distance. Only ${g.troops[p.capital]} soldiers at home before orders.` });
      else if (mines) cards.push({ p, title: 'Income', text: `${mines} gold mine${mines === 1 ? '' : 's'} help fund a budget of ${E.incomeOf(g, p.id)} gold each round.` });
    }
    cards.push({ title: 'The Double', text: 'One token per ruler. Call it before orders are revealed to double the Beacon prize. A miss costs the token.' });
    return cards[App.deskIndex++ % cards.length];
  }
  function renderIdle() {
    const el = $('#now');
    if (!el || Beat.on) return;
    const g = App.g, st = App.status || {};
    App.deskAt = 0;
    if (App.phase === 'battle' && el.querySelector('.now-card:not(.idle)')) return;
    const ids = g ? [...App.thinking].filter(id => g.players[id] && g.players[id].kind !== 'human') : [];
    App.dialogue = null; App.focused = new Set(); syncChipFocus();
    if (App.mv) { App.mv.clearMarks(); App.mv.allyFocus = App.focused; App.mv.spot = null; }
    if (!st.title && !ids.length) { el.innerHTML = ''; return; }
    const over = App.phase === 'over';
    if (ids.length && g.beacon && App.humanPid < 0 && !App.background) {
      const card = fromDesk(g);
      App.deskAt = Clock.t + Math.max(5000, words(card.text) * 250);
      el.innerHTML = `<div class="now-card idle in"><div class="nw-head"><span class="nw-kick">${icon('brain')}${card.title}</span><span class="nw-right">${ids.length} ${App.phase === 'orders' ? 'choosing orders' : 'writing'}…</span></div>
        <div class="nw-body"><div class="desk-line">${card.p ? `${pnn(card.p)} · ` : ''}${esc(card.text)}</div></div></div>`;
      fitNow(el); return;
    }
    el.innerHTML = `<div class="now-card idle in"><div class="nw-head"><span class="nw-kick">${icon(st.icon || 'spark')}${esc(st.title || '')}</span></div>
      <div class="nw-body">${ids.length ? `<div class="nw-wait"><span class="nw-avs">${ids.map(id => avi(g.players[id])).join('')}</span><span>${App.phase === 'orders' ? 'choosing orders' : 'writing'}</span><span class="dots"><i></i><i></i><i></i></span></div>` : ''}</div>${over && !App.background ? `<div class="nw-cta"><button class="primary-btn" data-act="debrief">${icon('spark')}<span>Analysis</span></button>${replayMoments().length ? `<button class="ghost-btn" data-act="replay">${icon('play')}<span>Replay key moves</span></button>` : ''}</div>` : ''}</div>`;
  }
  function syncChipFocus() {
    const line = App.dialogue;
    $$('.chip, .score-row, .play-note').forEach(c => {
      const id = +c.dataset.pid, live = !(App.review && c.classList.contains('play-note'));
      c.classList.toggle('on', live && App.focused.has(id));
      const role = !line || !live ? '' : line.from === id ? 'Speaking' : line.to === id ? 'Listening' : '';
      if (role) c.dataset.voice = role;
      else delete c.dataset.voice;
      const label = $('.voice-role', c);
      if (label) label.textContent = role;
    });
    const feed = $('#feed'), previous = $('.on-air', feed);
    let active;
    if (line) {
      const messages = App.g.messages.filter(m => m.from === line.from && m.round === App.round);
      const index = messages.findIndex(m => m.id === line.msgId);
      const turn = $(`[data-turn="${App.round}:${line.from}"]`, feed);
      if (turn) active = $$('.t-pub, .t-dm', turn)[index];
    }
    if (previous === active || (!previous && !active)) return;
    // Follow an open transcript unless the viewer scrolled back to an older turn.
    const last = previous?.getBoundingClientRect(), bounds = feed.getBoundingClientRect();
    const following = last ? last.top >= bounds.top && last.bottom <= bounds.bottom
      : feed.scrollHeight - feed.scrollTop - feed.clientHeight < 140;
    previous?.classList.remove('on-air');
    active?.classList.add('on-air');
    if (!following || !feed.clientHeight) return;
    if (active?.offsetHeight) active.scrollIntoView({block:'center', behavior:'instant'});
    else feed.scrollTop = feed.scrollHeight;
  }

  const App = { g: null, mv: null, token: 0, setup: null, usage: {}, human: null, homeOpen: true, thinking: new Set(), focused: new Set(), dialogue: null, fumbled: {}, momKind: 'glory', status: {}, shownAllied: null, board: null };
  const visible = () => App.board || App.g;
  window.__app = App; App.clock = Clock; App.beat = Beat; // debug handles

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
  // Seat names: the lab's brand when it fields one model (ChatGPT, Gemini, Grok…), Claude models by their own name
  // (Sonnet 5.5, Haiku 5.5), the model name when a lab fields several, and the seat's colour on top if two seats run the same model.
  const BRAND = { openai: 'ChatGPT', google: 'Gemini', xai: 'Grok', deepseek: 'DeepSeek', meta: 'Llama', qwen: 'Qwen', mistral: 'Mistral', moonshot: 'Kimi' };
  function modelName(ref) {
    const m = prettyModel(ref);
    if (LLM.labOf(ref) !== 'anthropic') return m;
    const rest = m.replace(/^Claude\s+/i, '');
    const old = rest.match(/^([\d.]+)\s+(.+)$/); // "3.5 Sonnet" -> "Sonnet 3.5"
    return old ? `${old[2]} ${old[1]}` : rest || m;
  }
  function seatNames(seats) {
    const ai = seats.map(s => (s.kind === 'llm' ? s.model : null));
    const labs = {}, models = {};
    ai.forEach(ref => { if (ref) { const l = LLM.labOf(ref), n = modelName(ref); labs[l] = (labs[l] || 0) + 1; models[n] = (models[n] || 0) + 1; } });
    return seats.map((s, i) => {
      if (s.kind === 'human') return 'You';
      if (s.kind === 'bot') return E.BOT_NAMES[i];
      const lab = LLM.labOf(s.model), n = modelName(s.model);
      if (BRAND[lab] && labs[lab] === 1) return BRAND[lab];
      return models[n] > 1 ? `${n} ${E.COLORS[i].name}` : n;
    });
  }
  function initials(p) {
    if (p.kind === 'human') return 'YOU';
    const t = p.name.split(/\s+/), last = t.length > 2 ? t[t.length - 1] : t[1];
    return (t[0][0] + (last ? last[0] : t[0][1] || '')).toUpperCase();
  }
  function subtitle(p) {
    if (p.kind === 'human') return 'Human player';
    if (p.kind === 'bot') return (E.PERSONAS[p.persona] || {}).label + ' bot';
    return p.model;
  }
  const avatar = (p, cls, crown) => `<div class="avatar ${cls || ''}" data-pid="${p.id}" style="--pc:${p.color}">${crown ? `<svg class="crown"><use href="#i-crown"/></svg>` : ''}${esc(initials(p))}</div>`;
  const pn = p => `<span class="pn" data-pid="${p.id}" style="--c:${p.color}">${esc(p.name)}</span>`;
  const VERB = { takes: 'take', claims: 'claim', captures: 'capture', 'storms the capital': 'storm the capital', holds: 'hold', offers: 'offer', pushes: 'push', absorbs: 'absorb', attacks: 'attack', forges: 'forge', wins: 'win', 'is out': 'are out', loses: 'lose', 'openly ends its': 'openly end your', its: 'your' };
  const vb = (p, v) => (p && p.kind === 'human' ? (VERB[v] || v) : v);

  // ───────────── setup ─────────────
  function demoSetup(recording = window.Siege) {
    const seats = recording.names.map(() => ({ kind: 'llm', model: recording.model }));
    return { seats, rounds: recording.maxRounds, recording };
  }
  function savedSetup() { return LLM.store.get('setup', null); }

  function startMatch(setup, opts) {
    opts = opts || {};
    sound.stop();
    App.token++;
    const tk = App.token;
    stopReplay(true);
    const old = Clock.waiters; Clock.waiters = []; old.forEach(w => w.res());
    Clock.paused = false; syncPlayBtn();
    if (opts.speed) setSpeed(opts.speed);
    App.setup = setup;
    App.recording = setup.recording;
    App.feature = setup.recording === window.FourCrowns || setup.recording === window.Siege;
    sound.select(App.recording);
    App.atBreak = false; App.fights = [];
    $('#review-fight').hidden = true;
    App.calls = opts.calls || new Map();
    App.cast = App.question = null; App.branches = {};
    $('#collision').hidden = $('#audience').hidden = $('#chapters').hidden = true;
    App.background = !!opts.background;
    const mirror = setup.seats.length === 2 && setup.seats.every(s => s.kind === 'llm' && s.model === setup.seats[0].model);
    const houses = setup.seats.length === 4 && setup.seats.every(s => s.kind === 'llm' && s.model === window.FourCrowns.model);
    App.mirror = mirror;
    const used = {}, names = seatNames(setup.seats);
    const players = setup.seats.map((s, i) => {
      let name = names[i];
      if (mirror && App.recording) name = App.recording.names[i]; // the recorded duel's narration calls them by name
      if (houses) name = E.HOUSES[i].name;
      used[name] = (used[name] || 0) + 1;
      if (used[name] > 1) name += ' ' + ['', '', 'II', 'III', 'IV', 'V', 'VI'][used[name]];
      return { name, house: houses ? i : null, kind: s.kind, model: s.kind === 'llm' ? s.model : null, persona: s.kind === 'bot' ? s.persona : s.kind === 'llm' ? 'opportunist' : null };
    });
    const P = players.length;
    const per = setup.size === 'small' ? 3 : setup.size === 'large' ? 5 : 4;
    const seed = App.recording?.seed || opts.seed || (Math.random() * 2 ** 31) >>> 0;
    const g = E.createGame({ seed, players, siege: !App.recording || !!App.recording.siege, maxRounds: setup.rounds || 12, territories: App.recording?.territories || P * per + (P === 2 ? 6 : 2) });
    App.g = g;
    App.usage = {}; App.fumbled = {}; App.analysis = null; App.lastPlan = {}; App.lastQuote = {}; App.thinking.clear();
    Beat.on = false; Beat.seq++; Beat.waiter = null; App.status = {}; App.focused = new Set(); App.dialogue = null; App.shownAllied = null; App.board = null;
    App.talks = {}; App.review = null; App.round = 1; App.deskIndex = 0; App.deskAt = 0;
    document.body.classList.toggle('at-home', App.background);
    document.body.classList.toggle('watching', !App.background && !g.players.some(p => p.kind === 'human'));
    if (App.background) $('#lineup').innerHTML = g.players.map(p => `<span>${portrait(p)}<b>${esc(p.name)}</b><small>${esc(E.HOUSES[p.id].role)}</small></span>`).join('');
    $('#now').innerHTML = '';
    App.humanPid = g.players.findIndex(p => p.kind === 'human');
    closeSheet(); $('.side.right').classList.remove('composing');
    selectTab(App.humanPid >= 0 ? 'feed' : 'tactics');
    setFilter('all'); setFollow(-1);
    App.human = null;
    App.lastMoves = [];
    App.mv.setGame(g);
    App.mv.focus(null); App.mv.clearMarks();
    App.mv.thinking.clear();
    App.mv.detail = App.humanPid >= 0; // a player needs militia and forts on the map; a viewer doesn't
    App.mv.broadcast = !App.mv.detail;
    document.body.classList.toggle('detail', App.mv.detail);
    $('#feed').innerHTML = '';
    $('#feed').classList.toggle('fair', App.humanPid >= 0);
    $('.feed-sub').textContent = App.humanPid >= 0 ? 'Rivals\' private messages and plans stay hidden until the end' : 'You see everything, including private messages';
    $('#composer').hidden = true; $('#orders-bar').hidden = true; $('#picker').hidden = true;
    $('#round-of').textContent = '/ ' + g.maxRounds;
    $('#share-goal').textContent = `First to ${g.gloryGoal} glory`;
    $('#cost').hidden = !!App.recording || !g.players.some(p => p.kind === 'llm');
    updateCost();
    setPhase('talk');
    renderPlayers();
    caption('', '');
    if (App.background) {
      // Keep the opening island on the cover; never preview the winner or advance a recording.
      E.beginRound(g); App.mv.roadTarget=g.beacon.tid; App.mv.mark([g.beacon.tid], '#60f0df'); return;
    }
    runMatch(tk, opts.round || 1).catch(e => {
      if (e instanceof Cancel) return;
      console.error(e);
      toast('Something went wrong: ' + e.message, true);
    });
  }

  // ───────────── the match loop ─────────────
  async function runMatch(tk, startAt) {
    const g = App.g;
    feedSys('flag', `First to ${g.gloryGoal} glory. Score at the Beacon or in battle: take a rival's land +${E.CAPTURE_GLORY}, hold off 3+ attackers +${E.HOLD_GLORY}, storm a capital +${E.CAPITAL_GLORY}.`, 'war');
    while (!g.winner) {
      if (App.recording && g.round < startAt) restoreRound(g);
      else await playRound(tk);
      guard(tk);
    }
    await finish(tk);
  }

  // Rebuild an earlier position from the same validated replies. No model calls or
  // speculative outcomes are needed to seek; the transcript stays usable as well.
  function restoreRound(g) {
    const { talk, orders } = App.recording.rounds[g.round - 1];
    E.beginRound(g); feedRound(g.round);
    for (const p of g.players) if (p.alive) feedTurn(p.id, talk[p.id], true);
    E.applyTalk(g, talk);
    const notes = orders.map(o => o && { thought: o.thought });
    const before = B.fork(g);
    const events = E.applyOrders(g, orders, notes);
    App.branches[g.round - 1] = B.turningMove(before, orders, g);
    for (const e of events) if (e.type !== 'march') feedSys('flag', E.describe(g, e), 'war');
    App.mv.syncFromState(); App.mv.shown = g.troops.slice();
  }

  async function playRound(tk) {
    const g = App.g, mv = App.mv;
    const before = { land: E.landCounts(g), leader: g.round > 1 ? E.rankings(g)[0] : -1 };
    E.beginRound(g);
    App.round = g.round; App.talks = {}; App.deskIndex = 0;
    App.cast = App.feature ? (g.siege ? SiegeDirector : Director)[g.round - 1] : null;
    App.question = App.cast;
    if (!App.question && App.humanPid < 0) {
      const { tid, due } = g.beacon, town = g.map.terr[tid];
      // No orders have arrived yet. Include every living ruler: taking a capital
      // can put a distant player on the Beacon by inheritance.
      App.question = { question: due === g.round ? `Who scores at ${town.name}?` : `Who holds ${town.name} after this round?`,
        rule: due === g.round ? 'beacon' : null, choices: [...g.players.filter(p => p.alive).map(p => p.id), -1], target: tid };
    }
    renderCall('open'); renderChapters();
    // A chapter jump temporarily hides both phone bars while setGame sizes the
    // canvas. Restoring them in the same frame won't trigger ResizeObserver.
    if (mv.H !== $('#view').clientHeight) mv.resize();
    setPhase('talk');
    $('#round-label').textContent = 'Round ' + g.round;
    feedRound(g.round);
    const { tid, due, value } = g.beacon;
    feedSys('beacon', `${g.map.terr[tid].name} · Occupy the Beacon at the end of round ${due} for +${value} glory. ${due === g.round ? 'Double tokens are live.' : 'No recruiting or fortifying there.'}`, 'war');
    renderPlayers();
    // ── TALK ──
    caption('Negotiations', '', 'chat');
    const alive = g.players.filter(p => p.alive);
    const hold = App.humanPid >= 0 && g.players[App.humanPid].alive;
    const talks = {};
    const intro = hold ? Promise.resolve() : beat(App.cast ? { icon: 'beacon', tone: 'surf', cue: 'intro', kicker: `Round ${g.round} · ${g.round === g.maxRounds ? 'Final bell' : g.siege ? 'The Siege' : 'Four Crowns'}`,
      title: App.cast.title, text: App.cast.setup, marks: [App.cast.focus ?? App.cast.target], markColor: (App.cast.focus ?? App.cast.target)===tid ? '#60f0df':'#ffca68', focus: null, ms: 4700 } : roundIntro(g));
    const writing = alive.map(p => getTalk(p.id, tk).then(t => {
      guard(tk);
      talks[p.id] = t;
      if (!hold) publishTalk(p.id, t);
    }));
    await Promise.all([intro, ...writing]);
    guard(tk);
    if (Clock.paused) await wait(1); // provider replies can arrive while the broadcast is paused
    if (hold) for (const p of alive) publishTalk(p.id, talks[p.id]);
    // Everyone has written, so the diplomacy is settled now and the rulers start on their orders while you read.
    // The map and the panels keep showing the old alliances until each change is revealed.
    App.shownAllied = g.allied.map(r => r.slice());
    mv.view.allied = App.shownAllied;
    const tev = E.applyTalk(g, talks);
    renderPlayers();
    const orders = {}, notes = {};
    const ordersFor = p => getOrders(p.id, tk).then(o => {
      guard(tk);
      orders[p.id] = o;
      notes[p.id] = { thought: o.thought || '', auto: !!o.auto };
    });
    const coverage = async () => {
      await revealTalk(tev, tk);
      await revealDiplomacy(tev, tk);
      App.shownAllied = null; mv.view.allied = undefined;
      renderPlayers();
      setPhase('orders');
      caption('Secret orders', '', 'lock');
      if (hold) await ordersFor(g.players[App.humanPid]);
    };
    await Promise.all([coverage(), ...alive.filter(p => p.kind !== 'human').map(ordersFor)]);
    guard(tk);
    if (Clock.paused) await wait(1);
    renderCall('closed');
    for (const p of alive) {
      if (p.kind === 'llm' && notes[p.id].thought) feedThought(p.id, notes[p.id].thought, 'orders');
      if (App.recording && orders[p.id].adjusted.length) feedFumble(p.id, `had an order trimmed: ${orders[p.id].adjusted.join(', ')}.`, true);
    }

    // ── BATTLE ──
    caption('Orders revealed', '', 'swords');
    mv.planned = [];
    App.board = B.begin(g, mv.view);
    App.board.chronicle.at(-1).notes = notes;
    const position = App.humanPid < 0 ? B.fork(g) : null;
    const ev = E.applyOrders(g, orders, notes);
    await animateBattle(ev, tk);
    guard(tk);
    App.board = null;
    mv.syncFromState();
    if (position) App.branches[App.round] = B.turningMove(position, orders, g);
    renderCall('result');
    renderPlayers();
    feedRecap(g.round - 1, before.land, E.landCounts(g));
    if (!g.winner && App.humanPid < 0) {
      const lead = g.players[E.rankings(g)[0]], second = g.players[E.rankings(g)[1]];
      const gap = lead.glory - second.glory;
      const largest = g.players.filter(p=>p.alive).sort((a,b)=>E.incomeOf(g,b.id)-E.incomeOf(g,a.id))[0];
      const headline = !lead.glory ? `${pnn(largest)} has the largest income` : gap ? `${pnn(lead)} leads ${pnn(second)} by ${gap}` : `${pnn(lead)} and ${pnn(second)} are level`;
      const title = !lead.glory && g.players.filter(p=>E.incomeOf(g,p.id)===E.incomeOf(g,largest.id)).length>1 ? 'The race is still open' : headline;
      const summary = App.cast?.audio.recap || (lead.glory ? `${lead.glory} glory for ${lead.name}. ${g.maxRounds-App.round} rounds left.` : `No glory yet. ${largest.name} can collect ${E.incomeOf(g,largest.id)} gold next round.`);
      await beat({icon:'trophy',cue:'recap',kind:'recap',kicker:`Round ${App.round} complete`,title,text:summary,focus:null,
        right:App.study?'Break after recap':'',ms:3500});
      if (App.study) {
        App.atBreak = true; Clock.paused = true; syncPlayBtn();
        await beat({icon:'pause',kind:'recap',kicker:`Round ${App.round} · Paused`,title,text:'Review a fight, check the tactics or press Play to start the next round.',ms:4000});
        App.atBreak=false;
      }
    } else if (!g.winner) {
      const recap=roundRecap(g,before); if (recap) await beat(recap);
    } else await wait(1800);
    guard(tk);
  }

  function roundIntro(g) {
    const { tid, due, value } = g.beacon, holder = g.players[g.own[tid]], town = esc(g.map.terr[tid].name);
    const scoring = g.round === due, final = g.round === g.maxRounds;
    const contenders = [...new Set(g.map.terr[tid].adj.map(n => g.own[n]).filter(id => id >= 0 && id !== g.own[tid]))];
    const reach = [holder, ...contenders.map(id => g.players[id])].filter(Boolean);
    const matchPoint = scoring && reach.find(p => p.glory + value * (p.double ? 2 : 1) >= g.gloryGoal);
    if (matchPoint) {
      const double = matchPoint.glory + value < g.gloryGoal;
      return { kind: 'event', icon: 'trophy', tone: 'gold', kicker: `Round ${g.round} · Match point`,
        title: `${pnn(matchPoint)} can reach ${g.gloryGoal} at ${town}`,
        text: `${double ? 'A Double' : 'The Beacon'} is worth +${double ? value * 2 : value}. They still need a clear lead at the bell.`,
        marks: [tid], pids: [matchPoint.id], focus: null, ms: 3800 };
    }
    const kicker = g.round === 1 ? `${App.recording ? 'Haiku 5.5 replay · ' : ''}First to ${g.gloryGoal} glory` : final ? 'Final round' : `Round ${g.round} · ${scoring ? 'Scoring round' : 'New Beacon'}`;
    const title = holder ? `${pnn(holder)} controls ${town}` : `The race for ${town}`;
    const text = scoring ? `Hold it for +${value} glory now. ${reach.some(p => p.double) ? `A Double is worth +${2 * value} or nothing.` : 'The prize goes to the last force standing here.'}`
      : g.round === 1 ? `Hold the diamond at the end of round ${due} for +${value} glory. No building there.`
      : contenders.length ? `${contenders.map(id => g.players[id].name).join(', ')} within one move. +${value} glory next round.` : `Move into position for +${value} glory next round.`;
    return { kind: 'event', icon: 'beacon', tone: 'surf', kicker, title, text, marks: [tid], markColor: '#60f0df', focus: null, ms: g.round === 1 ? 4100 : 2900 };
  }

  function callScore() {
    const picked = [...App.calls.values()].filter(c => c.pick != null && c.answer != null);
    return `${picked.filter(c => c.pick === c.answer).length}/${picked.length}`;
  }
  function renderCall(stage) {
    const el = $('#audience'), g = App.g, cast = App.question;
    if (!cast) { el.hidden = true; return; }
    const call = App.calls.get(App.round) || {};
    App.calls.set(App.round, call);
    el.hidden = false;
    if (stage !== 'open') call.closed = true;
    const settled = stage === 'result';
    if (settled) {
      const events = g.chronicle[App.round - 1].events;
      const type = cast.rule;
      call.answer = type === 'winner' ? g.winner.pid : type === 'clash' ? events.find(e => e.type === type).winner
        : type ? events.find(e => e.type === type)?.pid ?? -1 : g.own[cast.target];
    }
    const name = id => g.players[id]?.name || 'No one';
    el.classList.toggle('locked', !!call.closed && !settled);
    if (stage==='closed') {
      el.innerHTML=`<span class="pick-label">${icon('lock')} ${call.pick!=null?`You picked ${esc(name(call.pick))}`:'Orders locked'}</span><b>${esc(cast.question)}</b>`;
      return;
    }
    const label = settled ? call.pick == null ? 'Result' : call.pick === call.answer ? 'Correct!' : 'Missed' : call.closed ? 'Locked' : 'Your call';
    el.innerHTML = `<span class="pick-label">${icon('eye')}${label} · ${callScore()}</span><b>${settled ? esc(name(call.answer)) : esc(cast.question)}</b>
      <div class="answers">${cast.choices.map(id => `<button data-guess="${id}" title="${esc(name(id))}" style="--pc:${g.players[id]?.color || '#98a6bc'}" aria-pressed="${call.pick === id}" class="${settled && call.answer === id ? 'correct' : ''}" ${call.closed || call.pick != null ? 'disabled' : ''}>${esc(name(id))}</button>`).join('')}</div>`;
  }
  function renderChapters() {
    const el = $('#chapters');
    el.hidden = !App.recording;
    if (!App.recording) return;
    el.innerHTML = `<span>Replay</span>${App.recording.rounds.map((_,i) => `<button class="${i+1 === App.round ? 'current' : ''}" data-jump="${i+1}" title="Watch round ${i+1}" aria-label="Watch round ${i+1}">${i+1}</button>`).join('')}
      <span class="chapter-tip">Choose a round</span>`;
  }

  // The fork comes from a second run through the referee, not from the commentator.
  function branchLink(round) {
    const alt = App.branches[round];
    if (!alt) return '';
    return `<button class="what-if" data-act="branch" data-r="${round}"><strong>${icon('refresh')}Change one order · R${round}</strong>${esc(alt.question)}<span>Compare maps →</span></button>`;
  }
  function showBranch(round) {
    const g = App.g, c = g.chronicle[round - 1], alt = App.branches[round];
    if (!alt || !c.after) return;
    const fromVictory = !!$('.victory'), resume = !Clock.paused;
    $('#confetti')?.remove();
    if (resume) togglePause();
    const desc = [alt.actual, alt.alternate];
    const back = modal(`<h2>${esc(alt.question)}</h2><p class="sub">Round ${round} · Same spending, same rivals, same rules. Only one order changes.</p>
      <div class="compare">${[c.after, alt.after].map((view, i) => `<div><strong>${i ? 'Alternate outcome' : 'What happened'}</strong><div class="fork-map"><canvas></canvas></div>
        <b>${esc(desc[i])}</b><div class="compare-score">${g.players.map(p => `<span>${pnn(p)} ${view.alive[p.id] ? (i ? alt.glory : c.glory)[p.id] : 'out'}</span>`).join('')}</div></div>`).join('')}</div>
      <p class="sub">${esc(g.players[alt.id].name)} sent ${alt.move.troops} from ${esc(g.map.terr[alt.from].name)} to ${esc(g.map.terr[alt.move.to].name)}. In the simulation, ${alt.from === alt.to ? 'they stay home' : `they march to ${esc(g.map.terr[alt.to].name)} instead`}. <b>${esc(alt.detail)}</b></p>
      <button class="primary-btn" data-close>${fromVictory ? 'Back to results' : 'Back to the match'}</button>`, {
        cls: 'branch-modal', onClose: () => { if (resume && Clock.paused) togglePause(); if (fromVictory) showVictory(false); },
      });
    $$('canvas', back).forEach((canvas, i) => {
      const pv = new MapView(canvas, { theme: App.mv.themeId, applyCss: false, allowRotate: false, layered: false, pad: { t: 12, r: 10, b: 12, l: 10 } });
      pv.setGame(g);
      const view = i ? alt.after : c.after;
      pv.view = { ...view, beacon: c.beacon }; pv.shown = view.troops.slice();
      pv.mark([alt.from, alt.move.to, alt.to]);
      const to = i ? alt.to : alt.move.to;
      if (to !== alt.from) pv.planned = [{...alt.move, to, color:g.players[alt.id].color, attack:true, bend:0}];
      pv.draw(); pv.destroy();
    });
  }
  // after a round: only a change at the top, or someone about to win, is worth a moment
  function roundRecap(g, before) {
    const order = E.rankings(g).filter(id => g.players[id].alive);
    if (!order.length) return null;
    const lead = g.players[order[0]], toGo = g.gloryGoal - lead.glory;
    const base = { kind: 'event', imp: 2, icon: 'trophy', marks: [lead.capital], pids: [lead.id], ms: 2900 };
    if (toGo <= 0) return { ...base, kicker: 'Tied at the top', title: `Level on ${lead.glory} glory`, text: 'Nobody has a clear lead. Play continues.' };
    if (before.leader >= 0 && before.leader !== lead.id && lead.glory > 0) return Object.assign(base, { tone: 'gold', kicker: 'New leader', title: `${pnn(lead)} takes the lead`, right: toGo > 0 ? `${toGo} to win` : '' });
    if (toGo <= 3) return Object.assign(base, { kicker: 'Almost there', title: `${pnn(lead)} needs ${toGo} more glory` });
    return null;
  }

  // ───────────── thinkers ─────────────
  function usageOf(pid) { return App.usage[pid] || (App.usage[pid] = { calls: 0, fails: 0, inTok: 0, outTok: 0, cost: 0, ms: 0 }); }
  function setThinking(pid, on) {
    if (on) App.thinking.add(pid); else App.thinking.delete(pid);
    if (!App.background) App.mv.setThinking(pid, on);
    renderTyping();
    renderPlayers();
  }
  async function getTalk(pid, tk) {
    const g = App.g, p = g.players[pid];
    if (App.recording) return App.recording.rounds[g.round - 1].talk[pid];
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
    if (App.recording) return App.recording.rounds[g.round - 1].orders[pid];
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
      if (tk === App.token) setThinking(pid, false);
    }
  }

  // ───────────── reveals ─────────────
  function publishTalk(pid, t) {
    App.talks[pid] = t;
    const showPlan = !!t.plan && t.plan !== App.lastPlan[pid];
    if (showPlan) App.lastPlan[pid] = t.plan;
    feedTurn(pid, t, showPlan);
    if (t.public) App.lastQuote[pid] = t.public;
    renderTactics();
  }
  // One message per shot. Never infer a recipient from the next speaker: all
  // negotiation orders are simultaneous, not replies to the preceding caption.
  async function revealTalk(tev, tk) {
    const g = App.g, fair = App.humanPid >= 0, town = g.map.terr[g.beacon.tid].name;
    const clips = App.recording?.coverage?.[g.round - 1].clips;
    let selected;
    if (clips || App.cast) {
      selected = B.dialogue(tev, App.cast?.voices, clips);
    } else {
      const interest = m => (m.pid === App.follow ? 12 : 0) + (!fair && m.truth === 'lie' ? 8 : !fair && m.truth === 'bluff' ? 4 : 0)
        + (m.text.includes(town) || /beacon/i.test(m.text) ? 5 : 0) + (m.to === App.humanPid ? 4 : 0) + (m.to >= 0 ? 1 : 0);
      const lines = tev.filter(e => e.type === 'say' || (e.type === 'whisper' && !isSecret(e.pid, e.to))).sort((a, b) => interest(b) - interest(a));
      selected = lines.filter((m, i) => lines.findIndex(x => x.pid === m.pid) === i).slice(0, fair ? 1 : 2);
    }
    for (const [index, m] of selected.entries()) {
      const text = m.clip ?? m.text;
      const marks = g.map.terr.filter(t => text.includes(t.name) || new RegExp(`\\bT${t.id + 1}\\b`).test(text)).map(t => t.id);
      await beat({ kind: m.to >= 0 ? 'dm' : 'say', pid: m.pid, to: m.to, msgId: m.msgId, text,
        index, total: selected.length, line: App.recording ? index : null, truth: fair ? '' : m.truth, imp: 1, marks, focus: null });
      guard(tk);
    }
    if (App.cast?.audio.talk) {
      await beat({ icon:'chat', kicker:'The deals', cue:'talk', title:esc(App.cast.audio.talk), ms:3600 });
      guard(tk);
    }
  }
  async function revealDiplomacy(tev, tk) {
    const g = App.g, mv = App.mv;
    const offers = tev.filter(e => e.type === 'allianceOffer');
    for (const e of offers) feedEv('offer', 'chain', `${pn(g.players[e.pid])} ${vb(g.players[e.pid], 'offers')} an alliance to ${pn(g.players[e.other])}`, 'talk');
    // a single handshake gets its own moment; a flurry of them is one beat, so the round keeps moving
    const formed = tev.filter(e => e.type === 'allianceFormed');
    const group = formed.length > 1;
    if (group) {
      for (const e of formed) {
        const a = g.players[e.pid], b = g.players[e.other];
        if (App.shownAllied) App.shownAllied[a.id][b.id] = App.shownAllied[b.id][a.id] = true;
        feedEv('ally', 'chain', `${pn(a)} and ${pn(b)} are now <b>allies</b>`, 'talk');
        mv.ring(a.capital, a.color); mv.ring(b.capital, b.color);
      }
      renderPlayers();
      const pids = [...new Set(formed.flatMap(e => [e.pid, e.other]))];
      await beat({
        kind: 'event', imp: 2, tone: 'gold', icon: 'chain', kicker: `${formed.length} new alliances`,
        rows: formed.map(e => nwRow(`${pnn(g.players[e.pid])}<span class="dim">+</span>${pnn(g.players[e.other])}`)), cols: formed.length > 2,
        marks: pids.map(id => g.players[id].capital), pids, ms: 2400 + formed.length * 400,
      });
    }
    for (const e of tev) {
      const a = g.players[e.pid], b = g.players[e.other];
      if (e.type === 'allianceFormed' && !group) {
        if (App.shownAllied) App.shownAllied[a.id][b.id] = App.shownAllied[b.id][a.id] = true;
        feedEv('ally', 'chain', `${pn(a)} and ${pn(b)} are now <b>allies</b>`, 'talk');
        mv.ring(a.capital, a.color); mv.ring(b.capital, b.color);
        renderPlayers();
        await beat({ kind: 'event', imp: 2, tone: 'gold', icon: 'chain', cue: 'pact', kicker: 'New alliance', title: `${pnn(a)} <span class="dim">+</span> ${pnn(b)}`,
          text: g.vaults ? 'Their vault starts at 4 gold. Three loyal rounds pay 6 each. A successful betrayal takes it all.' : '', marks: [a.capital, b.capital], pids: [a.id, b.id], ms: g.vaults ? 3300 : 2400 });
      } else if (e.type === 'allianceBroken') {
        if (App.shownAllied) App.shownAllied[a.id][b.id] = App.shownAllied[b.id][a.id] = false;
        feedEv('broken', 'broken', `${pn(a)} ${vb(a, 'openly ends its')} alliance with ${pn(b)}`, 'talk');
        renderPlayers();
        await beat({ kind: 'event', imp: 2, tone: 'warn', icon: 'broken', kicker: 'Alliance over', title: `${pnn(a)} drops ${pnn(b)}`, marks: [a.capital, b.capital], pids: [a.id, b.id], ms: 2400 });
      } else if (e.type === 'vault') {
        feedSys('coin', E.describe(g, e), 'talk');
      }
    }
    guard(tk);
  }

  async function animateBattle(ev, tk) {
    const g = App.board, mv = App.mv;
    const spends = ev.filter(e => e.type === 'spend');
    for (const e of spends) {
      B.reveal(g, e);
      for (const [t, n] of e.recruits) mv.setTroops(t, mv.view.troops[t] + n);
      for (const [t, l] of e.forts) mv.setFort(t, l);
    }
    if (spends.length) feedSpending(spends);
    for (const e of ev.filter(x => x.type === 'double')) {
      B.reveal(g, e);
      feedEv('ally', 'beacon', `${pn(g.players[e.pid])} risks a Double at ${esc(g.map.terr[e.tid].name)}`, 'war');
    }
    const march = ev.find(e => e.type === 'march');
    B.reveal(g, march);
    const moves = march.moves;
    App.lastMoves = moves;
    renderPlayers();
    const current = g.chronicle.at(-1);
    const play = B.matchup(g, current, App.follow);
    const desk = App.cast || App.recording?.coverage?.[g.round - 1];
    if (desk) {
      const featured = App.cast ? moves.filter(m => desk.target === m.to || desk.focus === m.to || m.to === g.beacon.tid || g.caps.includes(m.to)) : moves;
      const sites = [...new Set(featured.flatMap(m => [m.from, m.to]))];
      const marks = [...new Set(featured.map(m => m.to).concat(g.beacon.tid))];
      for (const m of featured) mv.arrow(m, g.players[m.pid].color, 550);
      await beat({ kind: 'event', kicker: 'Orders revealed', cue: 'play', icon: 'brain', title: esc(desk.play || desk.title), text: desk.read,
        marks, focus: sites.length ? sites : null, focusOpts:{front:true,maxZ:1.55}, pids: featured.map(m => m.pid), ms: 1900 + words(desk.read) * 168 });
    } else if (play) {
      const focus = [play.t, ...play.incoming.map(m => m.from)];
      for (const m of play.incoming) mv.arrow(m, g.players[m.pid].color, 550);
      const pid = play.featured, decision = current.notes[pid];
      const useCall = decision?.thought && !decision.auto && g.players[pid].kind === 'llm';
      const quote = useCall ? decision.thought : current.plans[pid];
      const note = liesShown() && quote && { pid, label: useCall ? 'decision' : current.talkStandIn.includes(pid) ? 'stand-in plan' : 'plan',
        text: quote.length > 120 ? quote.slice(0, 119).replace(/\s+\S*$/, '') + '…' : quote };
      const detail = !note || play.t === g.beacon.tid && current.events.some(e => e.type === 'double') ? play.detail : '';
      await beat({ kind: 'event', icon: 'brain', kicker: play.label, title: esc(play.title), text: detail, note,
        focus, marks: [play.t], pids: play.ids, ms: Math.min(7600, 2100 + (words(detail) + words(note?.text)) * 205) });
    } else await beat({ kind: 'event', icon: 'tower', kicker: 'Orders revealed', title: 'Everyone holds position', ms: 1600 });
    guard(tk);

    // lies and betrayals are exposed before the armies land
    const pairs = new Map();
    for (const e of ev) {
      if (e.type !== 'betrayal' && e.type !== 'twoFaced') continue;
      B.reveal(g, e);
      const k = e.pid + ':' + e.victim;
      const x = pairs.get(k) || { pid: e.pid, victim: e.victim, msgIds: [] };
      if (e.type === 'betrayal') { x.betrayal = true; x.tid = e.tid; } else x.msgIds = e.msgIds;
      pairs.set(k, x);
    }
    let lieShown = false;
    for (const x of pairs.values()) {
      const a = g.players[x.pid], b = g.players[x.victim];
      if (x.msgIds.length) stampMessages(x);
      const msgs = x.msgIds.map(id => g.messages[id]);
      const lie = liesShown() && msgs.find(m => E.isLie(m));
      const tid = x.tid != null ? x.tid : (moves.find(m => m.pid === x.pid && m.target === x.victim) || {}).to;
      if (x.betrayal) feedBig('betrayal', 'dagger', 'Betrayal', `${pn(a)} ${vb(a, 'attacks')} ${vb(a, 'its')} own ally ${pn(b)} at ${esc(g.map.terr[tid].name)}`);
      else if (lie) feedBig('betrayal caught', 'mask', 'Caught lying', `${pn(a)} told ${pn(b)} “${esc(lie.text)}”, then ${vb(a, 'attacks')} ${pn(b)} at ${esc(g.map.terr[tid].name)}`);
      if (!x.betrayal && !lie) continue; // a warning carried out is honest
      if (App.cast && lieShown && !x.betrayal) continue;
      lieShown = true;
      const reverse = pairs.get(`${x.victim}:${x.pid}`);
      if (x.betrayal && reverse?.betrayal) {
        if (x.pid < x.victim) continue;
        const targets = [tid, reverse.tid];
        mv.clearArrows();
        for (const m of moves) if ((m.pid === a.id && m.target === b.id) || (m.pid === b.id && m.target === a.id)) mv.arrow(m, g.players[m.pid].color, 400);
        renderPlayers();
        await beat({ kind: 'event', tone: 'red', icon: 'dagger', kicker: 'Mutual betrayal', title: `${pnn(a)} and ${pnn(b)} both break the pact`,
          text: `${a.name} goes for ${g.map.terr[tid].name}. ${b.name} strikes ${g.map.terr[reverse.tid].name} in the same turn.`,
          focus: targets, marks: targets, markColor: '#FF5A66', pids: [a.id, b.id], ms: 4500 });
        guard(tk); continue;
      }
      const said = lie || null;
      mv.shakeIt(x.betrayal ? 10 : 6); mv.ring(tid, '#FF5A66');
      await beat({
        kind: 'event', imp: 3, tone: 'red', cue: 'lie', ms: App.cast ? 2800 : null, icon: x.betrayal ? 'dagger' : 'mask', kicker: x.betrayal ? 'Betrayal' : 'Caught lying',
        title: `${pnn(a)} ${x.betrayal ? 'betrays' : 'attacks'} ${pnn(b)}`,
        quote: said ? said.text : '', marks: [tid], markColor: '#FF5A66', focus: [tid, ...moves.filter(m => m.pid === x.pid && m.to === tid).map(m => m.from)], pids: [a.id, b.id],
      });
      renderPlayers();
      guard(tk);
    }
    setPhase('battle');
    mv.clearArrows(); mv.clearMarks();
    // Orders still resolve simultaneously. Show the journeys by front so the camera
    // never pulls out for a one-second mass march and then repeats the same attack.
    g.inFlight = moves.map(m=>({...m}));
    for (const m of moves) mv.setTroops(m.from, mv.view.troops[m.from] - m.troops);
    const clashes = ev.filter(x => x.type === 'clash');
    for (const e of clashes) {
      await filmFight(e, moves);
      guard(tk);
      B.reveal(g, e); renderTactics();
      const a = g.players[e.a.pid], b = g.players[e.b.pid];
      const c = mv.curve(e.a.from, e.a.to, 0);
      const [x, y] = mv.curvePt(c, 0.5);
      mv.burstAt(x, y, e.winner >= 0 ? g.players[e.winner].color : '#fff');
      feedEv('hold', 'swords', e.winner < 0
        ? `${pn(a)} <span class="vs">(${powHtml(e.a)})</span> and ${pn(b)} <span class="vs">(${powHtml(e.b)})</span> meet on the border and wipe each other out`
        : `${pn(a)} <span class="vs">(${powHtml(e.a)})</span> and ${pn(b)} <span class="vs">(${powHtml(e.b)})</span> clash on the border. ${pn(g.players[e.winner])} pushes on with ${e.left}`, 'war');
      await beat({
        kind: 'event', imp: 2, icon: 'swords', cue: 'clash', ms: 3700, kicker: 'Border clash', title: e.winner < 0 ? 'Neither side gets through' : `${pnn(g.players[e.winner])} breaks through with ${e.left}`,
        rows: [tape([e.a, e.b])], marks: [e.a.from, e.a.to], pids: [a.id, b.id],
      });
      guard(tk);
    }
    const arrivals = Field.arrivals(moves,clashes);
    const reinforce = ev.filter(x => x.type === 'reinforce');
    const battles = ev.filter(x => x.type === 'battle');
    const neutral = battles.filter(b => b.defender < 0 && b.tid !== g.beacon.tid && b.forces.length === 2);
    const rest = battles.filter(b => !neutral.includes(b)).sort((a, b) => (a.capital - b.capital) || ((a.tid === g.beacon.tid) - (b.tid === g.beacon.tid)) || (a.captured - b.captured));
    // If a battle is developing, fold routine reinforcements into that shot rather
    // than cutting away to one soldier moving between friendly towns.
    if (rest.length) for (const e of reinforce) { mv.setTroops(e.tid, e.total); B.reveal(g,e); }
    const quiet = new Set([...(rest.length ? [] : reinforce),...neutral].map(e=>e.tid));
    if (quiet.size) {
      for (const m of arrivals.filter(m=>quiet.has(m.to))) mv.march(m,g.players[m.pid].color,2550);
      const owners = [...new Set(arrivals.filter(m=>quiet.has(m.to)).map(m=>m.pid))];
      const towns = neutral.map(e=>g.map.terr[e.tid].name);
      await beat({ kind:'event',icon:'flag',kicker:'Elsewhere on the island',focus:quiet.size>1?null:[...quiet],
        title:neutral.length ? `${neutral.length} neutral ${neutral.length===1?'town':'towns'} in play` : 'Reinforcements on the move',
        text:towns.length ? `${towns.join(', ')}. Neutral land earns income but no capture points.` : reinforce.map(e=>`${g.players[e.pid].name} sends ${e.troops} to ${g.map.terr[e.tid].name}.`).join(' '),
        marks:[...quiet].slice(0,3),pids:owners,ms:3100 });
      guard(tk);
      if (!rest.length) for (const e of reinforce) { mv.setTroops(e.tid, e.total); B.reveal(g,e); }
      for (const e of neutral) showBattle(e, arrivals);
      renderPlayers();
      const claimed = neutral.filter(e => e.captured);
      const by = new Map();
      claimed.forEach(e => { if (!by.has(e.winner)) by.set(e.winner, []); by.get(e.winner).push(g.map.terr[e.tid].name); });
      if (claimed.length) feedEv('capture', 'flag', `<b>Land grab:</b> ${[...by].map(([pid, ts]) => `${pn(g.players[pid])} ${vb(g.players[pid], 'claims')} ${esc(ts.join(', '))}`).join(' · ')}`, 'war');
      await wait(1100);
      guard(tk);
    }
    for (const e of rest) { await battleBeat(e, arrivals); guard(tk); }
    mv.clearArrows();
    renderPlayers();
    for (const e of ev.filter(x => x.type === 'relocated')) {
      B.reveal(g, e);
      const p = g.players[e.pid], to = g.map.terr[e.to], from = g.map.terr[e.from];
      mv.burst(e.to, p.color, true);
      feedBig('fall', 'crown', 'Court on the move', `${pn(p)} ${vb(p, 'loses')} <b>${esc(from.name)}</b> but ${vb(p, 'stormed')} <b>${esc(to.name)}</b> the same round: the court moves there and the war goes on.`);
      renderPlayers();
      await beat({ kind: 'event', imp: 2, tone: 'gold', icon: 'crown', kicker: 'New capital', title: `${pnn(p)} rules from ${esc(to.name)} now`, marks: [e.to, e.from], pids: [p.id], ms: 2600 });
      guard(tk);
    }
    for (const e of ev.filter(x => x.type === 'eliminated')) {
      B.reveal(g, e);
      const v = g.players[e.pid], h = e.heir >= 0 ? g.players[e.heir] : null;
      const capC = g.map.terr[v.capital].c;
      mv.burst(v.capital, h ? h.color : '#ddd', true);
      for (const t of e.tids) mv.setOwner(t, e.heir, capC);
      const rest2 = e.tids.length ? `absorbs ${e.tids.length} more territor${e.tids.length === 1 ? 'y' : 'ies'}` : 'takes the last stronghold';
      feedBig('fall', 'skull', 'Capital falls', h ? `${pn(v)} ${vb(v, 'is out')}. ${pn(h)} ${vb(h, rest2.split(' ')[0])} ${rest2.split(' ').slice(1).join(' ')}${e.loot ? ` and loots ${e.loot} gold` : ''}.` : `${pn(v)} ${vb(v, 'is out')}. Its lands fall to rebels.`);
      renderPlayers();
      const inheritsBeacon = e.tids.includes(g.beacon.tid);
      await beat({ kind: 'event', imp: 3, tone: 'red', icon: 'skull', cue:'out', kicker: 'Capital lost', title: `${pnn(v)} is out`,
        text:h ? inheritsBeacon ? `${h.name} takes ${v.name}’s land, including ${g.map.terr[g.beacon.tid].name}. The Beacon changes hands before the bell.` : `${h.name} takes the capital${e.tids.length ? ` and ${e.tids.length} other territories` : ''}${e.loot ? ` and ${e.loot} gold` : ''}.` : '',
        right: h ? `by ${pnn(h)}` : '', focus:[v.capital,...e.tids], marks: [v.capital,...(inheritsBeacon?[g.beacon.tid]:[])], pids: [v.id, e.heir], ms: 4200 });
      guard(tk);
    }
    for (const e of ev.filter(x => x.type === 'vault')) {
      B.reveal(g, e); renderPlayers();
      const won = e.recipients.length === 1 ? g.players[e.recipients[0]] : null;
      const label = { burned:'Both betrayed', mature:'Three rounds of loyalty', heist:'Vault stolen', foiled:'Heist denied', inherit:'Pact ends' }[e.reason];
      feedBig('fall', 'coin', label, esc(E.describe(g, e)));
      await beat({ kind:'event', tone:'gold', cue:'vault', icon:'coin', kicker:label, pids:[e.a,e.b], ms:2600,
        title:won ? `${pnn(won)} takes all ${e.gold} gold` : e.recipients.length ? `${pnn(g.players[e.a])} and ${pnn(g.players[e.b])} split ${e.gold} gold` : `${e.gold} gold lost`,
        text: e.reason === 'foiled' ? 'The traitor failed to take any land. The target keeps the entire pot.' : E.describe(g, e) });
      guard(tk);
    }
    const bell = ev.find(e => e.type === 'beacon');
    if (bell) {
      const { tid, pid, glory, doubles } = bell;
      const previous = E.rankings(g)[0];
      B.reveal(g, bell); renderPlayers();
      const lost = doubles.filter(id => id !== pid).map(id => g.players[id].name);
      const town = g.map.terr[tid].name;
      const title = pid < 0 ? `No score at ${esc(town)}` : `${pnn(g.players[pid])} scores <b class="gold">+${glory} glory</b>`;
      const lead = E.leadOf(g), margin = pid < 0 ? 0 : g.players[lead.leader].glory - g.players[pid].glory;
      const impact = pid < 0 ? 'No ruler has soldiers left on the Beacon.'
        : lead.leader !== pid ? (margin ? `Now ${margin} behind ${g.players[lead.leader].name}.` : `Level with ${g.players[lead.leader].name} on glory.`)
        : previous !== pid ? `That puts ${g.players[pid].name} ahead of ${g.players[previous].name}.`
        : lead.second >= 0 ? `They lead ${g.players[lead.second].name} by ${g.players[pid].glory - g.players[lead.second].glory} glory.`
        : `They hold ${town} at the bell.`;
      const detail = lost.length ? `${impact} Double lost: ${lost.join(', ')}.` : impact;
      mv.ring(tid, '#60f0df'); mv.floater(tid, glory ? `+${glory} GLORY` : 'NO SCORE', '#60f0df');
      feedBig('beacon', 'beacon', 'Beacon score', `${pid >= 0 ? `${pn(g.players[pid])} +${glory} at ${esc(town)}` : title}. ${esc(detail)}`);
      await beat({ kind: 'event', tone: 'surf', icon: 'beacon', cue:'bell', kicker: doubles.includes(pid) ? 'Double lands' : 'Beacon score',
        title, text: detail, focus: [tid], focusOpts:{front:true,maxZ:1.85}, marks: [tid], markColor: '#60f0df', pids: [pid, ...doubles], ms: 3800 });
    }
    mv.clearArrows();
    guard(tk);
  }

  function feedSpending(spends) {
    const g = App.g;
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
  }

  // "10×3 = 30": soldiers × strength = power
  function powHtml(f) { return `${f.troops}<small>×${f.str}</small>=<b>${f.pow}</b>`; }
  // the tale of the tape: each side's power as a bar
  // a battle as two bars of strength; the longer bar wins
  function tape(forces) {
    const g = App.g, max = Math.max(1, ...forces.map(f => f.pow));
    return `<div class="tape">${forces.map(f => {
      const p = f.pid >= 0 ? g.players[f.pid] : null;
      return `<div class="tp" style="--c:${p ? p.color : '#C9B98F'}"><span class="tp-n">${p ? esc(p.name) : 'Locals'}${f.flank?' · pincer':''}</span><span class="tp-bar"><i style="width:${f.pow / max * 100}%"></i></span><span class="tp-v"><small>${f.troops} × ${f.str} =</small>${f.pow}</span></div>`;
    }).join('')}</div>`;
  }

  // a battle on the map: the blow lands and the land changes hands (the feed and the beat tell the story)
  function showBattle(e, moves) {
    const g = App.board, mv = App.mv;
    B.reveal(g, e);
    const t = e.tid, T = g.map.terr[t];
    const win = e.winner >= 0 ? g.players[e.winner] : null;
    mv.burst(t, win ? win.color : '#e6d9bc', e.capital && e.captured);
    // the burst and the land changing colour say it; the card has the words
    if (e.captured) {
      const src = moves.find(m => m.pid === e.winner && m.to === t);
      mv.setOwner(t, e.winner, src ? g.map.terr[src.from].c : T.c);
    }
    mv.setTroops(t, e.left, true);
  }
  function updateContact({shot,start}) {
    const elapsed=Clock.t-start, flow=Field.progress(shot,elapsed);
    const status = $('#contact-stage');
    if (!status) return;
    const phase = elapsed < 750 ? 'Setting the field' : elapsed < shot.approach ? 'Advancing' : flow.fight<.7 ? 'Contact' : 'Last stand';
    if (status.textContent!==phase) {
      status.textContent=phase;
      if (phase==='Contact') sound.fx('hit');
    }
    if (!flow.fight) return;
    for (const [i,f] of shot.forces.entries()) {
      const meter = status.parentElement.children[i+1];
      const n = Field.remaining(shot,f,flow.loss);
      if (meter.dataset.n===String(n)) continue;
      meter.dataset.n=n;
      meter.style.setProperty('--health',n/f.troops);
      meter.lastElementChild.textContent=n;
    }
  }
  async function filmFight(e,moves) {
    const mv=App.mv,g=App.board,shot=Field.scene(e,moves);
    const town=shot.border ? `${g.map.terr[e.a.from].name} / ${g.map.terr[e.b.from].name}` : g.map.terr[e.tid].name;
    const forces=shot.forces;
    const names=forces.filter(f=>!f.def).map(f=>g.players[f.pid].name);
    const flank=forces.find(f=>f.flank), defender=g.players[e.defender];
    let stakes = shot.border ? 'Only survivors can reach the other side.' : e.capital ? 'A capture is worth five glory and the entire realm.'
      : !defender && e.tid===g.beacon.tid ? 'Rival armies compete for the diamond, even if they are allies.'
      : defender ? `${defender.name} defends with ${e.forces.find(f=>f.def).troops}. A tie keeps the flag in place.` : 'The locals defend their town.';
    if (forces.length===1) stakes='The garrison is empty. No one is there to contest the capture.';
    else if (flank) stakes=`${g.players[flank.pid].name} has two routes in. The pincer adds ${flank.troops} power.${e.gate?.wall===0?' The outer wall is down.':''}`;
    else if (e.gate) stakes+=e.gate.wall?' The outer wall adds one strength.':' The outer wall is down.';
    const title = shot.border ? esc(town) : `${esc(names.join(' + '))} → ${esc(town)}`;
    const graphic=$('#collision');
    graphic.innerHTML=`<div class="contact"><b id="contact-stage"></b>${forces.map(f=>{
      const p=g.players[f.pid];
      return `<div style="--pc:${p?.color||'#d9c395'};--health:1" data-n="${f.troops}">${p?crest(p):icon('tower')}<span>${p?esc(p.name):'Militia'}</span><strong>${f.troops}</strong></div>`;
    }).join('')}</div>`;
    graphic.hidden=false;
    const snapshot = structuredClone(mv.view);
    snapshot.beacon=g.beacon;
    mv.engage(shot);
    sound.fx('pass');
    await beat({ kind:'event', shot, icon:e.capital?'crown':'swords', kicker:shot.border?'Border clash':e.capital?'Capital under siege':e.tid===g.beacon.tid?'Beacon battle':'On the march',
      title, text:stakes, pids:forces.map(f=>f.pid), marks:shot.border?shot.ids:[e.tid], rows:[tape(forces)] });
    mv.disengage(); graphic.hidden=true;
    App.fights.push({shot,snapshot,town,round:App.round});
    $('#review-fight').hidden=false;
  }
  function replayFight(i=App.fights.length-1) {
    const clip=App.fights[i];
    if (!clip || Replay.on || App.human || App.homeOpen) return;
    const {shot,snapshot,town,round}=clip;
    closeModal();
    const resume=!Clock.paused;
    if (resume) togglePause();
    let frame, pv, last=performance.now(), t=0, playing=true;
    const back=modal(`<div class="review-k">Round ${round} · Slow motion</div>
      <select class="pick-fight" aria-label="Replay a battle">${App.fights.map((fight,j)=>`<option value="${j}" ${i===j?'selected':''}>R${fight.round} · ${esc(fight.town)}</option>`).reverse().join('')}</select>
      <div class="scrub-map"><canvas></canvas></div>
      <div class="scrubber"><button aria-label="Pause replay" id="scrub-pause">${icon('pause')}</button>
      <input type="range" min="0" max="${shot.duration}" value="0" id="scrub-time" aria-label="Fight position"><b id="scrub-label"></b></div>
      ${tape(shot.forces)}<p class="sub">${esc(shot.border?shot.event.left+' crossed the border.':B.turningPoint(shot.event))}</p>
      <button class="primary-btn" data-close>Back to match</button>`,{cls:'fight-modal',onClose:()=>{
        cancelAnimationFrame(frame); pv?.destroy(); if (resume && Clock.paused) togglePause();
      }});
    const slider=$('#scrub-time'), button=$('#scrub-pause');
    $('.pick-fight',back).onchange=e=>replayFight(+e.target.value);
    pv=new MapView($('canvas',back), {theme:App.mv.themeId,now:()=>t,applyCss:false,layered:false,reduced:App.mv.opts.reduced,pad:{l:8,r:8,t:8,b:8}});
    pv.setGame(App.g); pv.view=snapshot; pv.shown=snapshot.troops.slice(); pv.engage(shot); pv.engagement.fixed=true;
    pv.focus(shot.border?shot.ids:[shot.event.tid],{front:true,instant:true,maxZ:1.8});
    function draw() {
      pv.draw(); slider.value=t;
      $('#scrub-label').textContent=t<shot.approach?'Advance':t<shot.duration?'Contact':'Result';
      button.innerHTML=icon(playing?'pause':'play');button.setAttribute('aria-label',playing?'Pause replay':'Resume replay');
    }
    function tick(n) {
      t=Math.min(shot.duration,t+Math.max(0,n-last)*.5); last=n;
      playing=t<shot.duration; draw(); if (playing) frame=requestAnimationFrame(tick);
    }
    button.onclick=()=>{playing=!playing;cancelAnimationFrame(frame);if(playing){if(t===shot.duration)t=0;last=performance.now();frame=requestAnimationFrame(tick);}draw();};
    slider.oninput=()=>{cancelAnimationFrame(frame);playing=false;t=+slider.value;draw();};
    frame=requestAnimationFrame(tick);
  }
  async function battleBeat(e, moves) {
    const g = App.board, mv = App.mv, T = g.map.terr[e.tid];
    const win = e.winner >= 0 ? g.players[e.winner] : null, def = e.defender >= 0 ? g.players[e.defender] : null;
    await filmFight(e,moves);
    showBattle(e, moves);
    const vs = e.forces.map(f => `${f.pid >= 0 ? pn(g.players[f.pid]) : 'neutral'} ${powHtml(f)}${f.def && e.fort ? `<small> fort ${e.fort}</small>` : ''}`).join(' vs ');
    const gl = e.glory ? ` <span class="glory-chip">${icon('trophy')}+${e.glory} glory</span>` : '';
    if (e.captured) feedEv('capture', e.capital ? 'crown' : 'flag', `${pn(win)} ${vb(win, e.capital ? 'storms the capital' : 'captures')} <b>${esc(T.name)}</b> from ${def ? pn(def) : 'neutral'} <span class="vs">(${vs})</span>${gl}`, 'war');
    else feedEv('hold', 'swords', `${def ? pn(def) : 'Neutral'} ${vb(def, 'holds')} <b>${esc(T.name)}</b> <span class="vs">(${vs})</span>${gl}`, 'war');
    renderPlayers();
    if (e.glory) mv.floater(e.tid, `+${e.glory} GLORY`, '#FFD66B');
    await beat({
      kind: 'event', imp: e.capital && e.captured ? 3 : e.captured || e.glory ? 2 : 1, tone: e.capital && e.captured ? 'gold' : '',
      icon: e.capital && e.captured ? 'crown' : e.captured ? 'flag' : 'tower',
      cue:'b'+e.tid, kicker: e.capital && e.captured ? 'Capital stormed' : e.tid === g.beacon.tid ? 'Beacon battle' : 'Battle',
      title: e.captured ? `${pnn(win)} ${e.capital ? 'storms' : 'takes'} ${esc(T.name)}` : `${def ? pnn(def) : 'Militia'} holds ${esc(T.name)}`,
      text: B.turningPoint(e), ms: e.capital || e.tid === g.beacon.tid ? 4300 : 3050,
      rows: [tape(e.forces)], right: e.glory ? `<span class="glory-chip">${icon('trophy')}+${e.glory}</span>` : '', marks: [e.tid], pids: e.forces.map(f => f.pid),
    });
  }

  async function finish(tk) {
    const g = App.g;
    setPhase('over');
    renderPlayers();
    $('#feed').classList.remove('fair');
    const w = g.winner;
    const p = g.players[w.pid];
    feedBig('win', 'crown', 'Victory', `${pn(p)} ${reasonText(g, w)}`);
    caption(`${p.name} wins`, reasonText(g, w), 'crown');
    if (!App.background) startAnalysis(tk);
    renderPlayers();
    const bn = banner('fall', 'Victory', `${esc(p.name)} wins`, '', 2000);
    const liar = g.players.map(q => [q, E.liesOf(g, q.id)]).sort((a, b) => b[1] - a[1])[0];
    sound.fx('final');
    await beat({ kind: 'event', imp: 3, tone: 'gold', cue:'win', icon: 'crown', kicker: 'Victory', title: `${pnn(p)} wins`, right: liar && liar[1] && liesShown() ? `${icon('mask')}${esc(liar[0].name)} lied most` : '', marks: [p.capital], pids: [p.id], ms: 3100 });
    await bn;
    guard(tk);
    showVictory();
  }
  function reasonText(g, w) {
    const p = g.players[w.pid];
    if (w.reason === 'glory') return `conquers ${p.glory} glory and reaches the goal of ${g.gloryGoal}`;
    if (w.reason === 'last') return 'is the last ruler standing';
    return `leads when time runs out after ${g.maxRounds} rounds: ${w.how || `${p.glory} glory`}`;
  }

  // ───────────── post-game analysis ─────────────
  // When a watched game ends you get a debrief built from the record (momentum, rivalries, key moves, a replay on the map),
  // plus an AI analyst's write-up when you have a key (settings.analystModel, else the first provider with a key).
  async function startAnalysis(tk) {
    const g = App.g, ref = App.recording ? null : LLM.analystRef();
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
    glory: { label: 'Glory', sub: 'battle and Beacon points after each round', at: c => c.glory, start: () => 0, aria: 'Glory won by each ruler, round by round' },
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
    const g = visible(), n = g.players.length, rel = E.relations(g);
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
    // lies: a red mask on the liar's side of the line, with how many it told that ruler
    const lies = {};
    for (const m of g.messages) if (m.to >= 0 && E.isLie(m)) { const k = m.from + ':' + m.to; lies[k] = (lies[k] || 0) + 1; }
    for (const k of Object.keys(lies)) {
      const [from, to] = k.split(':').map(Number);
      const c = curve(from, to, -22), [lx, ly] = c.P(0.36);
      top += `<g class="rlie"><title>${esc(g.players[from].name)} lied to ${esc(g.players[to].name)} ${lies[k]} time${lies[k] > 1 ? 's' : ''}</title><rect x="${lx - 15}" y="${ly - 9}" width="30" height="18" rx="9"/><use href="#i-mask" x="${lx - 11}" y="${ly - 6}" width="12" height="12"/><text x="${lx + 7}" y="${ly + 4}" text-anchor="middle">${lies[k]}</text></g>`;
    }
    const nodes = g.players.map((p, i) => {
      const [x, y] = pos[i];
      const below = y >= cy - 4;
      return `<g class="rn${p.alive ? '' : ' out'}"><circle cx="${x}" cy="${y}" r="${nr}" style="fill:${p.color}"/><text x="${x}" y="${y + 4.5}" text-anchor="middle" class="ri">${esc(initials(p))}</text><text x="${x}" y="${below ? y + nr + 15 : y - nr - 8}" text-anchor="middle" class="rl">${esc(p.name.length > 16 ? p.name.slice(0, 15) + '…' : p.name)}${p.alive ? '' : ' ✝'}</text></g>`;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" class="relsvg" role="img" aria-label="Alliances, attacks and betrayals between rulers">${back}${mid}${nodes}${top}</svg>
      <div class="mlegend"><span><b class="lg-ally"></b>alliance</span><span><b class="lg-atk"></b>attacks (thicker = more soldiers)</span><span><b class="lg-dm"></b>private messages</span><span><b class="lg-dag">${icon('dagger')}</b>betrayal</span><span><b class="lg-lie">${icon('mask')}</b>lies told</span></div>`;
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
    const w = g.players[g.winner.pid];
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
        <h2>${esc(d && d.headline ? d.headline : `${w.name} wins`)}</h2>
        ${d && d.summary ? `<p class="an-sum">${esc(d.summary)}</p>` : loading ? `<div class="an-loading"><span class="dots"><i></i><i></i><i></i></span>${esc(prettyModel(a.ref))} is reading ${f.pub + f.priv} messages, every private plan and every order. The charts below are ready now.</div>${skel(3)}`
          : a.status === 'error' ? `<div class="an-error">${icon('alert')}<span>The AI write-up failed: ${esc(a.error)}</span><button class="ghost-btn small" data-act="an-retry">${icon('refresh')}<span>Try again</span></button></div>`
          : `<p class="an-sum dim">${esc(`${w.name} ${reasonText(g, g.winner)}`)}. Add an API key in setup and an AI analyst will explain each ruler's strategy here.</p>`}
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
    selectTab('feed');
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
      Object.assign(mv.view, { beacon: c.beacon, own: c.before.own.slice(), troops: c.before.troops.slice(), fort: (c.before.fort || g.fort).slice(), allied: c.before.allied, alive: c.before.alive, caps: c.before.caps });
      feedToRound(m.round);
      mv.wipes.clear();
      await wait(900); if (!live()) return;
      for (const e of c.events.filter(x => x.type === 'spend')) {
        for (const [t, n] of e.recruits) { mv.setTroops(t, mv.view.troops[t] + n); if ((m.pids || []).includes(e.pid)) mv.floater(t, 'RECRUITS', '#9CF5C6'); }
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
      Object.assign(mv.view, { allied: after.allied, alive: after.alive, caps: after.caps });
      for (const e of c.events) {
        if (e.type === 'battle' && (e.captured || (m.tids || []).includes(e.tid))) {
          mv.burst(e.tid, e.winner >= 0 ? g.players[e.winner].color : '#e6d9bc', e.capital && e.captured);
          if (focus.some(x => x.to === e.tid) || (m.tids || []).includes(e.tid)) mv.floater(e.tid, e.capital && e.captured ? 'CAPITAL TAKEN' : e.captured ? 'CAPTURED' : 'HELD', e.captured ? '#FFE08A' : '#BFE0FF');
        }
        if (e.type === 'betrayal') { mv.shakeIt(10); mv.ring(e.tid, '#FF5A66'); }
        if (e.type === 'eliminated') mv.shakeIt(8);
        if (e.type === 'relocated') mv.floater(e.to, 'NEW CAPITAL', '#FFE08A');
        if (e.type === 'beacon') mv.floater(e.tid, e.glory ? `BEACON +${e.glory}` : 'NO SCORE', '#60f0df');
      }
      // Analysts can also quote plans. Attribute a recipient only when the
      // words identify a unique message, never from the sides in the battle.
      const said = (m.quotes || []).slice(0, 3);
      for (const [k, q] of said.entries()) {
        await wait(k ? readMs(said[k-1]) : 500); if (!live()) return;
        const matches = g.messages.filter(msg => msg.from === q.pid && msg.round === m.round && msg.text.includes(q.quote));
        mv.clearBubbles();
        mv.bubble(q.pid, q.quote, { ttl: 8000, to: matches.length === 1 ? matches[0].to : undefined, tid:c.before.caps[q.pid] });
      }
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
        <label>${g.vaults ? 'One pact · break to switch' : 'Alliances'} ${offers.length ? `<span style="color:var(--gold);text-transform:none;letter-spacing:0">· ${offers.map(o => esc(g.players[o].name)).join(', ')} offered you one</span>` : ''}</label>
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
        if (g.vaults) {
          if (!allied && $('.c-allies [data-st=allied]:not(.brk)', box)) { toast('Break the current pact to offer another.'); return; }
          for (const other of $$('.c-allies .on', box)) if (other !== b) other.click();
        }
        if (allied) { b.classList.toggle('brk'); b.querySelector('.st').textContent = b.classList.contains('brk') ? ' · break!' : ' · allied'; }
        else { b.classList.toggle('on'); b.querySelector('.st').textContent = b.classList.contains('on') ? (offers.includes(q) ? ' · accepted' : ' · offer') : (offers.includes(q) ? ' · accept?' : ''); }
      }));
      setTimeout(() => { if (tk === App.token) $('#c-pub')?.focus(); }, 50);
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
      App.human = { pid, moves: [], recruit: [], fortify: [], forge: false, double: false, resolve };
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
    App.mv.planned = h.moves.map(m => ({ pid:p.id, from:m.from, to:m.to, troops:m.troops, color:p.color, attack:g.own[m.to] !== h.pid }));
    const fc = E.forgeCost(p.weapons + 1);
    const pins = [...new Set(h.moves.map(m=>m.to))].filter(to => g.siege && g.own[to]!==p.id && E.pincer(App.mv.planned,p.id,to));
    const chips = [
      ...h.recruit.map((r, i) => `<span class="mchip buy">${icon('swords')}+${r.n} at ${esc(g.map.terr[r.at].name)}<button data-k="recruit" data-i="${i}" title="Remove">${icon('x')}</button></span>`),
      ...h.fortify.map((t, i) => `<span class="mchip buy">${icon('tower')}${esc(g.map.terr[t].name)} → fort ${g.fort[t] + 1}<button data-k="fortify" data-i="${i}" title="Remove">${icon('x')}</button></span>`),
      ...h.moves.map((m, i) => `<span class="mchip">${esc(g.map.terr[m.from].name)} → ${esc(g.map.terr[m.to].name)} · ${m.troops}<button data-k="moves" data-i="${i}" title="Remove">${icon('x')}</button></span>`),
    ];
    bar.innerHTML = `<div><div class="ob-title">Your orders · ${h.moves.length}/${E.MAX_MOVES} moves · <span class="ob-gold">${icon('coin')}${gl} gold left</span></div><div class="ob-hint">${isPhone() ? 'Tap' : 'Click'} your land to recruit or fortify, then a neighbor to move.</div></div>
      ${E.canDouble(g, h.pid) ? `<button class="double-btn" aria-pressed="${h.double}" id="ob-double">${icon('beacon')}${h.double ? 'Double on' : 'Risk Double'} · +${2 * g.beacon.value} or nothing</button>` : ''}
      <button class="ghost-btn small ob-forge${h.forge ? ' on' : ''}" id="ob-forge" ${p.weapons >= E.MAX_LEVEL || (!h.forge && gl < fc) ? 'disabled' : ''} title="Arms every soldier you own: attackers fight at strength ${E.BASE_STRENGTH + p.weapons + 1}">${icon('hammer')}<span>${p.weapons >= E.MAX_LEVEL ? 'Weapons maxed' : `${h.forge ? 'Forging' : 'Forge'} weapons ${p.weapons + 1} · ${fc}g`}</span></button>
      <div class="ob-moves">${chips.join('')}${pins.map(t=>`<span class="mchip buy">Pincer if both arrive · ${esc(g.map.terr[t].name)}</span>`).join('')}</div>
      <button class="primary-btn" id="ob-end">${icon('play')}<span>${chips.length ? 'End turn' : 'Hold position'}</span></button>`;
    bar.hidden = false;
    $('#ob-double')?.addEventListener('click', () => { h.double = !h.double; renderOrdersBar(); });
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
      h.resolve({ double: h.double, forge: h.forge, fortify: h.fortify.slice(), recruit: h.recruit.map(r => ({ at: r.at, n: r.n })), moves: h.moves.slice(), thought: '' });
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
    const st = $('#view').getBoundingClientRect();
    pk.style.left = Math.max(8, Math.min(st.width - 250, x - 120)) + 'px';
    pk.style.top = (y + 190 < st.height - 90 ? y + 34 : Math.max(8, y - 200)) + 'px';
    pk.hidden = false;
  }
  // your own territory: recruit soldiers here or raise its fort, then pick a neighbor to move
  function openTerrPicker(t, x, y) {
    const g = App.g, h = App.human, pk = $('#picker');
    if (t === g.beacon.tid) {
      toast('No building at the Beacon. March in from next door or pick a neighbor to move out.');
      return;
    }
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
    const partners = App.human.moves.some(m=>m.to===to && m.from!==from && m.troops>=2);
    const gate = E.gateAt(g,to);
    pk.innerHTML = `<div class="pk-title">${attack ? 'Attack' : 'Move to'} ${esc(g.map.terr[to].name)}</div>
      ${attack && g.siege ? `<div class="pk-note">${gate ? gate.wall?'Outer wall active. ':'Encircled: no outer wall. ':''}Defense now: ${E.defensePower(g,to)} power. ${partners?'Send at least two more from here for a pincer if both columns arrive.':''}</div>` : ''}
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
  const PHASE_NAME = { talk: 'Diplomacy', orders: 'Secret orders', battle: 'Battle', over: 'Game over' };
  function setPhase(ph) {
    App.phase = ph;
    const order = ['talk', 'orders', 'battle'];
    $$('#phases span').forEach(s => {
      const i = order.indexOf(s.dataset.ph), cur = order.indexOf(ph);
      s.classList.toggle('on', s.dataset.ph === ph);
      s.classList.toggle('done', ph === 'over' || i < cur);
    });
    $('#phase-now').textContent = PHASE_NAME[ph] || '';
  }
  // labels and lies are hidden information while a human plays; everyone sees them once the game is over
  const liesShown = () => App.humanPid < 0 || App.phase === 'over';
  function playerCard(p, ctx) {
    const g = visible(), { lc, tt, leader, allied } = ctx;
    const allies = g.players.filter(q => allied[p.id][q.id]);
    const lies = liesShown() ? E.liesOf(g, p.id) : 0;
    const said = liesShown() ? g.messages.filter(m => m.from === p.id).length : 0;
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
          <div class="pstats"><span class="pglory" title="Glory from battles and the Beacon">${icon('trophy')}<b>${p.glory}</b><small>/${g.gloryGoal}</small></span><span class="pgold" title="Gold in the treasury, and what its land pays each round">${icon('coin')}<b>${p.gold}</b><small>+${E.incomeOf(g, p.id)}</small></span><span title="Soldiers">${icon('swords')}<b>${tt[p.id]}</b></span><span title="Territories">${icon('flag')}<b>${lc[p.id]}</b></span>
            <span class="token${p.double ? '' : ' spent'}">2× ${p.double ? 'ready' : 'used'}</span>
            ${lies ? `<span class="plies" title="Lies told: messages it labeled a lie, or whispers followed by an attack on the same ruler">${icon('mask')}<b>${lies}</b></span>` : ''}
            ${p.stats.betrayals ? `<span title="Betrayals committed" style="color:var(--red)">${icon('dagger')}<b style="color:var(--red)">${p.stats.betrayals}</b></span>` : ''}
            <span class="pallies" title="Allies">${allies.map(q => `<i style="--c:${q.color}" title="Allied with ${esc(q.name)}"></i>`).join('')}</span></div>
          ${p.alive ? `<div class="parmy"><span class="lv${p.weapons ? ' on' : ''}" title="Weapons level ${p.weapons}: its attackers fight at strength ${E.attackStrength(g, p.id)}">${icon('hammer')}weapons ${p.weapons}</span><span class="lv${E.fortCount(g, p.id) ? ' on' : ''}" title="Fort levels across its land">${icon('tower')}forts ${E.fortCount(g, p.id)}</span>${g.round > 2 ? `<span class="doc" title="${esc(E.doctrineOf(g, p.id).blurb)}">${esc(E.doctrineOf(g, p.id).label)}</span>` : ''}</div>` : ''}
          ${allies.length ? `<div class="pallies-row">${icon('chain')}<span>Allied with ${allies.map(q => `<b style="color:${q.color}">${esc(q.name)}</b>`).join(', ')}</span></div>` : ''}
          ${said ? `<div class="phonest">${icon('mask')}<span>${lies ? `<b>${lies}</b> lie${lies === 1 ? '' : 's'} in ${said} message${said === 1 ? '' : 's'}` : `No lies in ${said} message${said === 1 ? '' : 's'}`}</span></div>` : ''}
          ${quote && p.alive ? `<div class="pquote">“${esc(quote)}”</div>` : ''}
        </div></div>`;
  }
  // Each seat has a recognizable team badge even when several models share initials.
  const badges = [
    'M16 6l2.6 7.4L26 16l-7.4 2.6L16 26l-2.6-7.4L6 16l7.4-2.6z',
    'M17 6h7l-6 8h5L11 26l3-9H9z',
    'M16 8l11 8-11 8-11-8zm0 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8',
    'M7 10l8 4V8l11 8-11 8v-6l-8 4 5-6z',
    'M8 9h4v4h2V9h4v4h2V9h4v6l-3 2v4l2 2H9l2-2v-4l-3-2z',
    'M6 13l10-6 10 6-10 6zm2 5l8 5 8-5v3l-8 5-8-5z',
  ];
  const crest = p => `<svg class="crest" aria-hidden="true" viewBox="0 0 32 36" style="--pc:${p.color}"><path fill="currentColor" d="M1 3l15-3 15 3v14q0 10-15 18Q1 27 1 17z"/><path fill="${p.dark}" d="M4 5l12-2 12 2v12q0 8-12 15Q4 25 4 17z"/><path fill="currentColor" d="M4 5l12-2v29Q4 25 4 17z"/><path fill="#fff" fill-rule="evenodd" d="${badges[p.id]}"/></svg>`;
  function scoreRow(p, rank, ctx) {
    const g = visible(), id = p.id, delta = p.glory - (g.history[App.round - 2]?.glory[id] || 0);
    const lies = liesShown() ? E.liesOf(g, id) : 0;
    const desc = p.house != null ? E.HOUSES[p.house].role : p.kind === 'llm' ? prettyModel(p.model) : subtitle(p);
    const status = !p.alive ? `Out · R${p.out.round}` : App.fumbled[id] ? `${App.fumbled[id]} failed calls` : desc;
    return `<button class="score-row${p.alive ? '' : ' out'}" data-pid="${id}" style="--pc:${p.color}" aria-pressed="${App.follow === id}" title="Follow ${esc(p.name)} in Tactics">
      <span class="rank">${id === ctx.leader ? icon('crown') : rank + 1}</span>${portrait(p)}
      <span class="team"><b>${esc(p.name)}</b><small>${esc(status)}</small><span class="voice-role"></span></span>
      <span class="score">${delta ? `<small>+${delta}</small>` : ''}${p.glory}</span>
      <span class="progress"><i style="width:${Math.min(100, 100 * p.glory / g.gloryGoal)}%"></i></span>
      ${p.alive ? `<span class="score-stats"><span title="Soldiers">${icon('swords')}${ctx.tt[id]}</span><span title="Income each round">${icon('coin')}+${E.incomeOf(g, id)}</span>${lies ? `<span title="Lies">${icon('mask')}${lies}</span>` : ''}<span class="token${p.double ? '' : ' spent'}" title="Double token ${p.double ? 'ready' : 'used'}">2×</span></span>` : ''}
    </button>`;
  }
  function headToHead(g, ctx) {
    const rows = [
      ['Soldiers', p => ctx.tt[p.id]], ['Land', p => ctx.lc[p.id]],
      ['Income', p => E.incomeOf(g, p.id)], ['Gold saved', p => p.gold],
      ['Attack level', p => p.weapons], ['Fort levels', p => E.fortCount(g, p.id)],
    ];
    const [a, b] = g.players;
    return `<div class="duel-stats"><div class="duel-head">${pnn(a)}<span>Head to head</span>${pnn(b)}</div>${rows.map(([label, get]) => {
      const x = get(a), y = get(b), max = Math.max(x, y, 1);
      return `<div class="duel-stat"><b>${x}</b><div><i style="width:${100 * x / max}%;background:${a.color}"></i></div><span>${label}</span><div><i style="width:${100 * y / max}%;background:${b.color}"></i></div><b>${y}</b></div>`;
    }).join('')}</div>`;
  }
  function renderBeacon(g) {
    const el = $('#beacon-strip');
    if (!g.beacon) { el.innerHTML = ''; return; }
    const { tid, value, due } = g.beacon;
    const bell = g.chronicle[App.round - 1]?.events.find(e => e.type === 'beacon');
    const holder = g.players[g.own[tid]], over = App.phase === 'over';
    const status = bell ? bell.glory ? `${g.players[bell.pid].name} +${bell.glory}` : 'No score' : over ? 'Full time' : `+${value} ${due === App.round ? 'this round' : 'next round'}`;
    el.innerHTML = `${icon('beacon')}<b>${esc(g.map.terr[tid].name)}</b><span class="holder">${bell ? '' : holder ? `${pnn(holder)}${g.troops[tid]?' holds':' · empty'}` : 'Neutral'}</span><strong>${esc(status)}</strong><small>${icon('trophy')}${g.gloryGoal} to win</small>`;
    el.classList.toggle('due', due === App.round && !bell);
  }
  function renderPlayers() {
    const g = visible();
    if (!g) return;
    const lc = E.landCounts(g), tt = E.troopTotals(g);
    const N = g.map.terr.length;
    const order = E.rankings(g);
    const leader = g.round > 1 || g.players[order[0]].glory ? order[0] : -1;
    const ctx = { lc, tt, leader, allied: App.shownAllied || g.allied };
    const held = (g.vaults || []).filter(v => ctx.allied[v.a][v.b]);
    const pacts = $('#pacts');
    pacts.hidden = !held.length;
    pacts.innerHTML = held.map(v => `<div>${icon('chain')}${pnn(g.players[v.a])} + ${pnn(g.players[v.b])}<span>${icon('coin')}Vault · ${v.gold} / 12</span></div>`).join('');
    // Keep each crest anchored, even when a temporary land or army tiebreak changes.
    const seats=App.humanPid<0 ? g.players.map(p=>p.id) : order;
    $('#players').innerHTML = seats.map(id => scoreRow(g.players[id], order.indexOf(id), ctx)).join('') + (g.players.length === 2 ? headToHead(g, ctx) : '');
    $('#players').style.setProperty('--seats', g.players.length);
    const bar = $('#share-bar');
    const neutralCount = g.own.filter(o => o < 0).length;
    $('#land-total').textContent = `${N - neutralCount} / ${N}`;
    bar.innerHTML = order.filter(id => lc[id] > 0).map(id => `<div class="seg" style="width:${lc[id] / N * 100}%;background:${g.players[id].color}" title="${esc(g.players[id].name)}: ${lc[id]}"></div>`).join('') +
      (neutralCount ? `<div class="seg neutral" style="width:${neutralCount / N * 100}%" title="Neutral: ${neutralCount}"></div>` : '');
    renderChips(ctx);
    renderBeacon(g);
    renderTactics();
    if (!$('#rulers').hidden) renderRulers(order.map(id => playerCard(g.players[id], ctx)).join(''));
    syncChipFocus();
    document.body.classList.toggle('fair', !liesShown());
  }
  // phones: the scoreboard. Seat order (so nobody jumps around), the crown on whoever would win right now.
  function renderChips(ctx) {
    const g = visible(), el = $('#chips');
    if (!el || !g) return;
    el.style.setProperty('--n', g.players.length);
    el.innerHTML = g.players.map(p => {
      const lies = liesShown() ? E.liesOf(g, p.id) : 0;
      const gl = p.glory;
      return `<button class="chip${p.alive ? '' : ' out'}${p.id === ctx.leader ? ' lead' : ''}${App.focused.has(p.id) ? ' on' : ''}${App.thinking.has(p.id) ? ' think' : ''}" data-pid="${p.id}" style="--pc:${p.color}" aria-label="${esc(p.name)}: ${gl} glory${lies ? `, ${lies} lies` : ''}">
        ${p.id === ctx.leader ? `<svg class="ch-crown"><use href="#i-crown"/></svg>` : ''}<span class="ch-nm">${voiceBars}${esc(p.name)}${App.mirror && App.recording ? `<span class="ch-model"> · ${esc(prettyModel(p.model))}</span>` : ''}</span>
        <span class="ch-st">${p.alive ? `<span class="g">${icon('trophy')}${gl}</span>${p.double ? '<span class="token">2×</span>' : ''}${lies ? `<span class="l">${icon('mask')}${lies}</span>` : ''}` : '<span class="x">out</span>'}</span>
      </button>`;
    }).join('');
  }
  // Quotes are the rulers' own words. The play name, orders and result come from the record.
  function renderTactics() {
    const g = visible(), root = $('#tactics');
    if (!g || App.background || $('.side.right').dataset.tab !== 'tactics') return;
    const round = App.review || App.round, c = g.chronicle[round - 1];
    const current = round === App.round;
    const list = g.players.filter(p => (App.follow < 0 || App.follow === p.id) && (c ? c.before.alive[p.id] : p.alive));
    const onAir=current && App.follow<0 && App.humanPid<0 && !root.scrollTop && App.focused.size>0;
    const priority = p => p.id === App.dialogue?.from ? 2 : Number(App.focused.has(p.id));
    if (onAir) list.sort((a,b) => priority(b) - priority(a));
    const notes = list.map(p => {
      const id = p.id, t = current && App.talks[id], note = c?.notes[id];
      const plan = c?.plans[id] || t?.plan;
      const show = liesShown() || App.humanPid === id;
      const play = c && B.tactic(g, c, id);
      const auto = c ? c.talkStandIn.includes(id) : t?.auto;
      const double = c?.events.some(e => e.type === 'double' && e.pid === id);
      const quote = (k, text, fallback) => text ? `<p><small>${k}${fallback ? ' · stand-in' : ''}</small> “${esc(text)}”</p>` : '';
      const line = show && g.players.length === 2 && c?.talk.find(e => e.pid === id && e.type === 'whisper');
      const compact=show && App.follow<0 && current && App.humanPid<0;
      const comment = compact ? (note?.thought ? quote('Decision',note.thought,note.auto) : quote('Plan',plan,auto))
        : show ? (line ? quote('Whisper', line.text, auto) : '') + quote('Plan', plan, auto) + (note?.thought !== plan ? quote('Decision', note?.thought, note?.auto) : '') : '';
      const waiting = !show ? 'Private until full time' : !t && !c ? 'Choosing a plan…' : 'No plan shared';
      return `<article class="play-note${current && App.focused.has(id) ? ' on' : ''}" style="--pc:${p.color}" data-pid="${id}">
        <button data-track="${id}" aria-pressed="${App.follow === id}" title="Follow ${esc(p.name)}">${portrait(p)}<b>${esc(p.name)}</b><span>${esc(play?.label || (p.kind === 'bot' ? E.PERSONAS[p.persona].label : p.kind === 'llm' ? prettyModel(p.model) : subtitle(p)))}</span><span class="voice-role"></span></button>
        ${comment || (!play ? `<p class="pending">${waiting}</p>` : '')}
        ${play && (!compact || App.focused.has(id)) ? `<p class="called"><small>${note?.auto ? 'Stand-in' : 'Orders'}</small> ${esc(play.orders)}</p>` : ''}
        ${play?.result ? `<p class="result"><small>Result</small> ${esc(play.result)}</p>` : double ? '<p class="result">Double at stake</p>' : ''}
      </article>`;
    }).join('');
    const pinned = g.players[App.follow];
    const trail = pinned ? g.chronicle.filter(entry => entry.round < round && entry.before.alive[pinned.id]).slice(-4).reverse().map(entry => {
      const past = B.tactic(g, entry, pinned.id);
      if (!past) return '';
      const delta = entry.glory[pinned.id] - (g.history[entry.round - 2]?.glory[pinned.id] || 0);
      return `<button class="past-play" data-round="${entry.round}"><span>R${entry.round}</span><b>${esc(past.label)}</b><strong>+${delta}</strong><small>${esc(past.result || past.orders)}</small></button>`;
    }).join('') : '';
    const status = App.phase === 'over' ? 'Final' : Clock.paused ? 'Paused' : App.recording ? 'Replay' : 'Live';
    const reviewed = App.branches[round] ? round : current && !c?.after ? round - 1 : null;
    root.innerHTML = `<div class="tactic-nav"><button data-round="${round - 1}" aria-label="Previous round" ${round <= 1 ? 'disabled' : ''}>${icon('next')}</button>
      <b>Round ${round}</b><button data-round="${round + 1}" aria-label="Next round" ${current ? 'disabled' : ''}>${icon('next')}</button>
      ${current ? `<span>${status}</span>` : `<button class="return-live" data-round="${App.round}">Back to R${App.round}</button>`}</div>
      ${pinned ? `<button class="unpin" data-track="${pinned.id}">Following ${esc(pinned.name)} ${icon('x')}</button>` : ''}
      ${reviewed && !App.board ? branchLink(reviewed) : ''}
      ${notes || '<p class="pending">Eliminated before this round. Go back to review earlier plays.</p>'}
      ${trail ? `<div class="trail"><h3>Earlier plays</h3>${trail}</div>` : ''}`;
    if (App.dialogue) syncChipFocus();
  }
  // The Rulers sheet. Who is fighting, allied with and lying to whom, then every ruler's card.
  function renderRulers(cards) {
    const g = visible(), el = $('#rulers');
    if (!g) return;
    const web = liesShown() && g.chronicle.length ? `<div class="r-sec">Who's fighting, allied with and lying to whom</div>${relationsSvg()}` : '';
    const key = isPhone() ? `<div class="r-sec">On the map</div><div class="r-key">${$('#legend').innerHTML}</div>` : '';
    el.innerHTML = `${web}<div class="r-sec">The rulers <small>ranked as if the game ended now</small></div><div class="r-cards">${cards}</div>${key}`;
  }
  function renderTyping() {
    const g = visible(), el = $('#typing');
    const ids = [...App.thinking].filter(id => g.players[id] && g.players[id].kind !== 'human');
    $$('#chips .chip').forEach(c => c.classList.toggle('think', App.thinking.has(+c.dataset.pid)));
    if (!Beat.on) renderIdle();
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
  // what is going on between beats (shown on the card while nothing else is)
  function caption(title, sub, ic) {
    App.status = { title: title || '', sub: sub || '', icon: ic };
    if (!Beat.on) renderIdle();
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
  // the author's own secret label on a message (hidden from a human player until the game ends)
  const truthChip = tr => (tr === 'lie' ? `<span class="truth lie" title="Its own secret label: it means the opposite">${icon('mask')}lie</span>`
    : tr === 'bluff' ? `<span class="truth bluff" title="Its own secret label: it may not follow through">${icon('alert')}bluff</span>`
    : ''); // honest is the default: no badge
  function feedTurn(pid, t, showPlan) {
    const g = App.g, p = g.players[pid];
    const rows = [];
    if (t.public) rows.push(`<div class="t-pub${t.publicTruth === 'lie' ? ' lie' : ''}" data-key="${g.round}|${pid}|-1"><div class="t-to">${icon('megaphone')}Public to everyone ${truthChip(t.publicTruth)}</div>${esc(t.public)}</div>`);
    for (const m of t.private) rows.push(`<div class="t-dm${isSecret(pid, m.to) ? ' secret' : ''}${m.truth === 'lie' ? ' lie' : ''}" data-key="${g.round}|${pid}|${m.to}"><div class="t-to">${icon('lock')}<span>private to</span> ${pn(g.players[m.to])}${truthChip(m.truth)}</div><div class="t-txt">${esc(m.text)}</div></div>`);
    if (showPlan) rows.push(`<div class="t-plan${isSecret(pid, -2) ? ' secret' : ''}">${icon('brain')}<div><span class="t-plan-k">Secret plan</span> ${esc(t.plan)}</div></div>`);
    if (!rows.length) rows.push(`<div class="t-quiet">Says nothing this round.</div>`);
    const secret = t.private.length || showPlan;
    const lie = t.publicTruth === 'lie' || t.private.some(m => m.truth === 'lie');
    const d = feedAdd(`<div class="t-head">${portrait(p)}${pn(p)}<span class="t-r">R${g.round}</span>${t.auto ? '<span class="t-tag" title="The model failed; a stand-in bot wrote this">stand-in</span>' : ''}</div><div class="t-body">${rows.join('')}</div>`,
      'f-turn' + (secret ? ' has-secret' : '') + (lie ? ' has-lie' : ''), 'talk');
    d.style.setProperty('--pc', p.color);
    d.dataset.turn = `${g.round}:${pid}`;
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
    feedAdd(`${avatar(p, 'sm')}<div><div class="f-who">${icon('brain')}${esc(p.name)} · ${phase === 'orders' ? 'decision' : 'plan'}</div><div class="f-text">${esc(text)}</div></div>`, 'f-thought', 'thought', isSecret(pid, -2));
  }
  function feedEv(cls, ic, html, kind) { feedAdd(`${icon(ic)}<div>${html}</div>`, 'f-ev ' + cls, kind); }
  function feedSys(ic, text, kind) { feedEv('sys', ic, esc(text), kind); }
  function feedBig(cls, ic, k, html) { feedAdd(`<div class="k">${icon(ic)}${esc(k.toUpperCase())}</div><div class="t">${html}</div>`, 'f-big ' + cls, 'war'); }
  function feedFumble(pid, text, soft) { const p = App.g.players[pid]; feedEv('fumble', 'alert', `${pn(p)} ${esc(text)}`, 'war'); if (!soft) renderPlayers(); }
  // a whisper followed by an attack on the same ruler: caught lying, or a warning carried out
  function stampMessages(e) {
    const g = App.g;
    $$(`#feed [data-key="${g.round - 1}|${e.pid}|${e.victim}"]`).forEach(d => {
      if (d.querySelector('.f-stamp')) return;
      const m = g.messages.find(x => x.round === g.round - 1 && x.from === e.pid && x.to === e.victim);
      const lie = E.isLie(m);
      const s = document.createElement('div');
      s.className = 'f-stamp' + (lie ? '' : ' kept');
      s.innerHTML = lie ? `${icon('mask')}caught: then attacked them` : `${icon('dagger')}then attacked them, as it warned`;
      (d.querySelector('.t-txt') || d.querySelector('.f-text')).after(s);
      if (lie) { d.classList.add('lie'); const turn = d.closest('.f-turn'); if (turn) turn.classList.add('has-lie'); }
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
  // phone layout: the transcript and the rulers open as a sheet over the game, which waits while you read
  const isPhone = () => matchMedia('(max-width: 900px)').matches;
  function setFilter(f) {
    $$('#filters button').forEach(x => x.classList.toggle('on', x.dataset.f === f));
    $('#feed').dataset.f = f;
    const feed = $('#feed'); feed.scrollTop = feed.scrollHeight;
  }
  function selectTab(tab) {
    const side = $('.side.right');
    side.dataset.tab = tab;
    if (tab === 'lies') setFilter('lies');
    else if (tab === 'feed' && $('#feed').dataset.f === 'lies') setFilter('all');
    $('#rulers').hidden = tab !== 'rulers';
    if (tab === 'rulers') renderPlayers();
    if (tab === 'tactics') renderTactics();
    if (tab === 'feed') {
      const active = $('#feed .on-air');
      if (active?.offsetHeight) active.scrollIntoView({ block:'center', behavior:'instant' });
      else $('#feed').scrollTop = $('#feed').scrollHeight;
    }
    $$('#sheet-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === (tab === 'lies' ? 'feed' : tab)));
  }
  function openSheet(tab) {
    const side = $('.side.right');
    selectTab(tab || 'tactics');
    if (!isPhone()) return;
    side.classList.add('open');
    if (!Clock.paused && !App.background && !App.human && !Replay.on) { Clock.paused = true; App.sheetPaused = true; syncPlayBtn(); }
  }
  function closeSheet() {
    $('.side.right').classList.remove('open');
    if (App.sheetPaused) { App.sheetPaused = false; Clock.paused = false; syncPlayBtn(); }
  }

  // ───────────── tooltip ─────────────
  function onHover(t, x, y) {
    const tip = $('#tooltip');
    if (t < 0 || !App.g) { tip.hidden = true; return; }
    const g = visible(), T = g.map.terr[t], o = App.mv.view.own[t];
    const p = o >= 0 ? g.players[o] : null;
    const tags = [];
    if (t === (App.mv.view.beacon || g.beacon)?.tid) tags.push('Beacon · no recruiting or new forts');
    if (p && (App.mv.view.caps?.[o] ?? p.capital) === t) tags.push(`Capital of ${esc(p.name)}`);
    else if (T.capitalOf >= 0 || T.formerCapital) tags.push('Former capital');
    if (T.rich) tags.push('Gold mine');
    const fort = (App.mv.view.fort || g.fort)[t], troops = App.mv.view.troops[t], pays = (T.rich || T.capitalOf >= 0 || T.formerCapital) ? E.RICH_INCOME : E.LAND_INCOME;
    const gate=E.gateAt(g,t,App.mv.view.gates || App.mv.view.own);
    if(gate) tags.push(gate.wall?'Outer wall · +1 defense':`Encircled by ${gate.besiegers.map(id=>esc(g.players[id].name)).join(', ')} · wall down`);
    const strength=E.BASE_STRENGTH + fort + (gate?.wall || 0);
    tip.innerHTML = `<div class="tt-name"><span class="dot" style="background:${p ? p.color : '#E6D9BC'}"></span>${esc(T.name)} <span style="color:var(--dimmer);font-weight:600">T${t + 1}</span></div>
      <div class="tt-row">${p ? esc(p.name) : 'Neutral'} · <b>${troops}</b> soldier${troops === 1 ? '' : 's'}${fort ? ` · fort <b>${fort}</b>` : ''}</div>
      <div class="tt-row">Defense power <b>${troops * strength}</b> <span style="color:var(--dimmer)">(${troops} × ${strength})</span></div>
      <div class="tt-row">${o < 0 ? `Pays <b>${pays}</b> gold a round to whoever takes it` : `Pays <b>+${pays}</b> gold per round`}</div>
      ${tags.map(x => `<div class="tt-row" style="color:var(--gold)">${x}</div>`).join('')}`;
    tip.hidden = false;
    moveTip(x, y);
    // phones have no hover: a tap shows the card for a few seconds
    clearTimeout(App.tipTimer);
    if (isPhone()) App.tipTimer = setTimeout(() => { tip.hidden = true; }, 3500);
  }
  function moveTip(x, y) {
    const tip = $('#tooltip'), st = $('#view');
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
    const resume = !Clock.paused && !App.background;
    if (resume) togglePause();
    modal(`<h2>How to score</h2><p class="sub">First to ${App.g.gloryGoal} glory with a clear lead wins. Or be the last ruler standing.</p>
      <div class="howto">
        <div><b>${icon('beacon')}The Beacon</b>Hold the diamond with at least one soldier at the end of every even round for <strong>+${E.BEACON_GLORY} glory</strong>. The final round always pays <strong>+${E.FINAL_GLORY}</strong> instead. The Beacon moves after scoring. Nobody can recruit or build forts there, so help has to march in. Control is checked after eliminations.</div>
        <div><b><i>2×</i>Double</b>Each ruler gets one token. Play it secretly with orders on a scoring round to double the Beacon prize. Miss and the token is gone.</div>
        ${App.g.siege ? `<div><b>${icon('tower')}Encirclement</b>Each capital has an outer wall worth +1 defense per soldier. If one rival controls two neighboring towns at the start of a round, everyone can bypass the wall that round. Forts still count.</div>
        <div><b>${icon('flag')}Pincer</b>Get at least two soldiers to the same target from each of two different towns. Every attacker you send there gets +1 strength. Border clashes happen first and can break the formation.</div>` : ''}
        <div><b>${icon('coin')}Pact vault · 3+ rulers</b>One ally at a time. A pact locks up 4 more gold before orders each round. Stay loyal for three rounds to collect 6 each, or openly break to split the current pot. Betray and take your ally’s land to steal it all. Fail and your ally gets it. Two betrayals burn it. Otherwise the sole survivor inherits it.</div>
        <div><b>${icon('brain')}Read the play</b>Pick a ruler in the standings to follow them. Tactics pairs their own words with orders and results. Use the arrows to revisit previous rounds.</div>
        <div><b><i>$</i>Gold</b>Every round your land pays <strong>gold</strong>: capitals and gold mines <strong>3</strong>, other land <strong>1</strong>. Gold is the only way to grow your army: <strong>soldiers</strong> cost 1, a <strong>fort</strong> level costs 4 (defense where it stands), <strong>weapons</strong> cost 5, 10, 15 (attack, for every soldier you own).</div>
        <div><b><i>1</i>Talk</b>Everyone talks at once. Each ruler can post one public message, send two private messages and offer alliances. Mutual offers make allies; attacking one is a betrayal. Spectators can read every plan. If you play, rival plans stay hidden until full time.</div>
        <div><b><i>2</i>Orders</b>Then each ruler secretly spends its gold and gives up to <strong>3 moves</strong>, sending soldiers to a neighboring territory. Everything happens at the same moment.</div>
        <div><b><i>3</i>Battle</b><strong>Power = soldiers × strength.</strong> Every soldier fights at 2, plus the weapons level when attacking or the fort level when defending. The stronger side wins and loses soldiers worth the loser's power.</div>
        <div><b><i>4</i>Conquer</b>Take a rival’s territory for the first time <strong>+1</strong>, repel 3+ soldiers <strong>+1</strong>, storm a capital <strong>+5</strong> and take the empire. Lose your capital and you’re out unless you stormed another that round. At full time the leader wins: glory, then land, soldiers and gold.</div>
      </div>
      <div class="modal-actions"><button class="primary-btn" data-close>Got it</button></div>`, { onClose: () => { if (resume && Clock.paused) togglePause(); } });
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
    houses: () => ({ seats: demoSetup().seats, rounds: window.Siege.maxRounds, size:'small' }),
    mirror: () => ({ seats: demoSetup(window.FeaturedMatch).seats, rounds: window.FeaturedMatch.maxRounds, size: 'small' }),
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
        <button class="preset" data-p="houses"><b>The Siege</b><span>Four Haiku 5.5 rulers · rival strategies</span></button>
        <button class="preset" data-p="mirror"><b>Haiku 5.5 vs Haiku 5.5</b><span>New head-to-head · Anthropic</span></button>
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
    $$('.preset', back).forEach(b => b.addEventListener('click', () => { Object.assign(st, PRESETS[b.dataset.p]()); draw(); }));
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

  function showVictory(celebrate = true) {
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
    const anyLLM = !App.recording && g.players.some(x => x.kind === 'llm');
    modal(`<div class="victory" style="--pc:${p.color}">
      <svg class="v-crown"><use href="#i-crown"/></svg>
      ${avatar(p, 'v-avatar')}
      <h2>${esc(p.name)} wins!</h2>
      <p class="sub">${esc(p.name)} ${esc(reasonText(g, w))}${p.kind === 'llm' ? ` · ${esc(p.model)}` : ''}</p>
      ${[...App.calls.values()].some(c => c.pick != null) ? `<p class="pick-summary">Your predictions: ${callScore()}</p>` : ''}
      ${branchLink(App.round)}
      <table class="standings"><thead><tr><th>#</th><th>Ruler</th><th>Glory</th><th>Land</th><th>Army</th><th title="Enemy soldiers destroyed / own soldiers lost">Killed / lost</th><th>Betrayals</th>${anyLLM ? '<th>Cost</th>' : ''}<th></th></tr></thead><tbody>
      ${order.map((id, i) => { const q = g.players[id]; const u = App.usage[id]; return `<tr><td>${i + 1}</td><td class="nm"><i style="--c:${q.color}"></i>${esc(q.name)} <small>${esc(subtitle(q))} · ${esc(E.doctrineOf(g, id).label)}</small></td><td class="gold"><b>${q.glory}</b></td><td>${lc[id]}</td><td>${tt[id]} <small class="dim">w${q.weapons}</small></td><td>${q.stats.killed} / ${q.stats.fallen}</td><td>${q.stats.betrayals}</td>${anyLLM ? `<td>${u ? '$' + u.cost.toFixed(3) : '–'}</td>` : ''}<td style="color:${q.alive ? 'var(--green)' : 'var(--red)'}">${q.alive ? 'alive' : 'out R' + q.out.round}</td></tr>`; }).join('')}
      </tbody></table>
      ${awards.length ? `<div class="awards">${awards.join('')}</div>` : ''}
      <section class="analysis" id="analysis" hidden></section>
      <div class="modal-actions" style="justify-content:center"><button class="ghost-btn" data-close>See the final map</button><button class="ghost-btn" id="v-new">${icon('plus')}<span>New battle</span></button><button class="primary-btn" id="v-again">${icon('refresh')}<span>${App.recording ? 'Watch again' : 'Rematch'}</span></button></div>
    </div>`);
    $('#v-again').addEventListener('click', () => { closeModal(); startMatch(App.setup, {}); });
    $('#v-new').addEventListener('click', () => { closeModal(); showSetup(App.feature ? 'houses' : App.recording ? 'mirror' : undefined); });
    renderAnalysis();
    if (celebrate && p && !App.mv.opts.reduced) confetti(g.players.map(x => x.color).concat(['#FFD66B', '#ffffff']));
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
    document.body.classList.toggle('paused', Clock.paused);
    sound.sync(Clock);
    const b = $('#btn-play');
    b.innerHTML = Clock.paused ? icon('play') : icon('pause');
    b.classList.toggle('paused', Clock.paused);
    b.title = Clock.paused ? 'Resume (Space)' : 'Pause (Space)';
    b.setAttribute('aria-label', b.title);
    if (App.g) renderTactics();
  }
  function togglePause() {
    if (App.atBreak) { App.atBreak=false; Clock.paused=false; skipBeat(); }
    else Clock.paused = !Clock.paused;
    syncPlayBtn(); if (Replay.on) syncReplayBar();
  }
  function hideHome() { $('#home').classList.add('gone'); App.homeOpen = false; App.mv.opts.interactive = true; }
  function showHome() {
    closeModal();
    $('#home').classList.remove('gone'); App.homeOpen = true;
    startMatch(demoSetup(), { background: true, speed: 2 });
  }

  // ─────────── map styles ───────────
  // ?theme=parchment in the URL wins (handy for sharing a look), then the last style you picked
  function initialTheme() {
    const q = new URLSearchParams(location.search).get('theme');
    if (q && MapThemes.has(q)) return q;
    const saved = LLM.store.get('theme', null);
    return saved && MapThemes.has(saved) ? saved : MapThemes.DEFAULT;
  }
  function syncLegend() { if (App.mv) $$('#legend img[data-k]').forEach(im => { im.src = App.mv.legendIcon(im.dataset.k, 18); }); }
  function setMapTheme(id) { App.mv.setTheme(id); LLM.store.set('theme', id); syncLegend(); }
  function showThemes() {
    const back = modal(`<h2>Map style</h2><p class="sub">How the island is drawn. The rules and the story are the same in every style.</p>
      <div class="themes">${MapThemes.list().map(t => `<button class="theme-card${t.id === App.mv.themeId ? ' on' : ''}" data-theme="${esc(t.id)}">
        <div class="theme-prev"><canvas></canvas></div>
        <div class="theme-info"><b>${esc(t.name)}</b><span>${esc(t.blurb)}</span></div></button>`).join('')}</div>
      <div class="modal-actions"><span class="note">Want your own look? A style is one JavaScript file: see "Map themes" in the README.</span><button class="primary-btn" data-close>Done</button></div>`, { cls: 'theme-modal' });
    $$('.theme-card', back).forEach(card => card.addEventListener('click', () => {
      setMapTheme(card.dataset.theme);
      $$('.theme-card', back).forEach(c => c.classList.toggle('on', c === card));
    }));
    // a live preview of this very island in each style
    requestAnimationFrame(() => $$('.theme-card', back).forEach(card => {
      if (!App.g) return;
      const pv = new MapView($('canvas', card), { theme: card.dataset.theme, applyCss: false, labels: false, allowRotate: false, layered: false, pad: { t: 6, r: 6, b: 6, l: 6 } });
      pv.setGame(App.g);
      const v = App.mv.view;
      pv.view = { own: v.own.slice(), troops: v.troops.slice(), fort: (v.fort || App.g.fort).slice(), allied: v.allied, alive: v.alive, caps: v.caps };
      pv.shown = pv.view.troops.slice();
      pv.detail = App.mv.detail;
      pv.draw();
      pv.destroy();
    }));
  }

  function init() {
    const phoneMq = matchMedia('(max-width: 900px)'), sideEl = $('.side.right');
    App.mv = new MapView($('#map'), {
      theme: initialTheme(),
      onThemeReady: () => syncLegend(),
      now: () => Clock.t,
      bubbleLayer: $('#bubbles'),
      locator: $('#locator'),
      interactive: true,
      // on a phone the transcript sheet covers the whole map: no point drawing it until the sheet closes
      isCovered: () => phoneMq.matches && sideEl.classList.contains('open'),
      reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
      pad: { t: 24, r: 14, b: 18, l: 14 },
      onHover, onHoverMove: (t, x, y) => moveTip(x, y),
      onClick: onMapClick,
      clickable: t => !!App.human && (App.g.own[t] === App.human.pid || (App.mv.selected >= 0 && App.g.map.terr[App.mv.selected].adj.includes(t))),
    });
    App.mv.start();
    new ResizeObserver(() => fitNow($('#now'))).observe($('#now'));
    function placeBroadcast() {
      if (phoneMq.matches) {
        $('#now').before($('#audience')); $('#stage').append($('#chapters'));
      } else {
        closeSheet(); sideEl.prepend($('#audience')); sideEl.append($('#chapters'));
      }
    }
    placeBroadcast(); phoneMq.addEventListener('change', placeBroadcast);
    syncLegend();
    $('#btn-theme').addEventListener('click', showThemes);
    $('#btn-volume').addEventListener('click', sound.toggle);
    function setCamera(wide) {
      App.mv.overview(wide);
      $('#camera').setAttribute('aria-pressed',wide);
      $('#camera span').textContent=wide?'Whole island':'Auto cam';
    }
    $('#camera').onclick=()=>setCamera(!App.mv.wide);
    $('#locator').onclick=()=>setCamera(true);
    $('#study').onclick=()=>{
      App.study=!App.study;
      $('#study').setAttribute('aria-pressed',App.study);
      $('#study').textContent=App.study?'Breaks on':'Round breaks';
      if (!App.study && App.atBreak) togglePause();
      else if (App.study) toast('Playback will pause after each round. Press Play to continue.');
    };
    document.addEventListener('visibilitychange', () => sound.sync(Clock));
    $('#audience').addEventListener('click', e => {
      const b = e.target.closest('[data-guess]');
      const call = App.calls.get(App.round);
      if (!b || !call || call.closed || call.pick != null) return;
      call.pick = +b.dataset.guess;
      sound.fx('lock'); renderCall('open');
    });
    $('#chapters').addEventListener('click', e => {
      const b = e.target.closest('[data-jump]');
      if (!b || !App.recording) return;
      const round = +b.dataset.jump;
      for (let i = 1; i < round; i++) if (!App.calls.has(i)) App.calls.set(i, { closed:true });
      startMatch(App.setup, { round, calls:App.calls });
    });
    document.addEventListener('click', e => {
      const a = e.target.closest('[data-act]');
      if (!a) return;
      const act = a.dataset.act;
      if (act === 'demo' || act === 'finale') { hideHome(); sound.enable(true); startMatch(demoSetup(), { speed: 1, round: act === 'finale' ? 6 : 1 }); }
      else if (act === 'crowns') { hideHome(); sound.enable(true); startMatch(demoSetup(window.FourCrowns), { speed: 1 }); }
      else if (act === 'fight') replayFight();
      else if (act === 'duel') { hideHome(); sound.enable(true); startMatch(demoSetup(window.FeaturedMatch), { speed: 1 }); }
      else if (act === 'branch') showBranch(+a.dataset.r);
      else if (act === 'setup') showSetup();
      else if (act === 'setup-ai') showSetup('houses');
      else if (act === 'setup-me') showSetup('me');
      else if (act === 'help') showHelp();
      else if (act === 'home') showHome();
      else if (act === 'debrief') showDebrief();
      else if (act === 'replay') startReplay(a.dataset.i || 0);
      else if (act === 'an-retry') startAnalysis(App.token);
      else if (act === 'sheet-close') closeSheet();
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
    $('#btn-next').addEventListener('click', skipBeat);
    const pl = $('#players');
    pl.addEventListener('mouseover', e => { const c = e.target.closest('.score-row'); App.mv.highlight(c ? +c.dataset.pid : -1); });
    pl.addEventListener('mouseleave', () => App.mv.highlight(-1));
    function track(pid) {
      App.review = null;
      setFollow(App.follow === pid ? -1 : pid);
      openSheet('tactics');
      $('#tactics').scrollTop = 0;
    }
    pl.addEventListener('click', e => { const c = e.target.closest('.score-row'); if (c) track(+c.dataset.pid); });
    $('#tactics').addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.track != null) track(+b.dataset.track);
      if (b.dataset.round) {
        App.review = +b.dataset.round === App.round ? null : +b.dataset.round;
        renderTactics(); $('#tactics').scrollTop = 0;
      }
    });
    $('#chips').addEventListener('click', e => {
      const c = e.target.closest('.chip'); if (!c) return;
      track(+c.dataset.pid);
    });
    $('#rulers').addEventListener('click', e => { const c = e.target.closest('.pcard'); if (!c) return; setFollow(+c.dataset.pid); openSheet('feed'); });
    $('#sheet-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) openSheet(b.dataset.tab); });
    $('#btn-log').addEventListener('click', () => { if (sideEl.classList.contains('open')) closeSheet(); else openSheet(sideEl.dataset.tab); });
    $('#now').addEventListener('click', () => skipBeat());
    const setKey = on => { $('#legend').classList.toggle('show', on); $('#key-btn').setAttribute('aria-expanded', on); };
    $('#key-btn').addEventListener('click', () => setKey(!$('#legend').classList.contains('show')));
    $('#legend').addEventListener('click', () => { if (isPhone()) setKey(false); });
    // the speed control: on phones one button cycles 1x, 2x, 4x
    $$('#speed button').forEach(b => b.addEventListener('click', () => {
      if (isPhone() && b.classList.contains('on')) { const seq = [1, .5, 2, 4]; setSpeed(seq[(seq.indexOf(Clock.speed) + 1) % seq.length]); }
      else setSpeed(+b.dataset.speed);
    }));
    $$('#filters button').forEach(b => b.addEventListener('click', () => setFilter(b.dataset.f)));
    document.addEventListener('keydown', e => {
      if (e.target.matches('input, textarea, select')) return;
      if (e.key === 'Escape') { if ($('#modal-root').firstChild) closeModal(); else if (sideEl.classList.contains('open')) closeSheet(); else if (Replay.on) { stopReplay(); showDebrief(); } else { $('#picker').hidden = true; App.mv.selected = -1; App.mv.targets = new Set(); } }
      else if ($('#modal-root').firstChild || sideEl.classList.contains('open') || App.homeOpen) return;
      else if (e.key === 'Enter' && e.target.matches('[data-act][tabindex]')) e.target.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      else if (e.key === ' ') { e.preventDefault(); togglePause(); }
      else if (e.key === 'ArrowRight' || e.key === 'n') skipBeat();
      else if (e.key === 'm') sound.toggle();
      else if (e.key === 'c' && App.humanPid<0) setCamera(!App.mv.wide);
      else if (e.key === 'r' && App.humanPid<0) replayFight();
      else if (e.key === '0') setSpeed(.5);
      else if (e.key === '1' || e.key === '2' || e.key === '4') setSpeed(+e.key);
    });
    if (['#demo','#siege','#duel','#finale','#crowns'].includes(location.hash)) {
      const tape=location.hash==='#duel'?window.FeaturedMatch:location.hash==='#crowns'?window.FourCrowns:window.Siege;
      hideHome(); startMatch(demoSetup(tape), {speed:1,round:location.hash==='#finale'?6:1});
    }
    else startMatch(demoSetup(), { background: true, speed: 2 });
  }
  init();
})();
