/* LLM Wars — UI controller. Owns screens, the match loop, panels, persistence and replay. */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (n, cls) => `<svg class="icon ${cls || ''}"><use href="#i-${n}"/></svg>`;
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const S = LLM.store;
  const CSS = getComputedStyle(document.documentElement);
  const cssv = n => CSS.getPropertyValue(n).trim();
  const FC = i => cssv('--f' + (i % 24));
  const labColor = ref => cssv('--lab-' + LLM.labOf(ref)) || cssv('--lab-other');
  const fmt$ = v => v < 0.01 ? '$' + v.toFixed(4) : '$' + v.toFixed(v < 1 ? 3 : 2);
  const fmtN = v => v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'k' : String(v);
  const SPEED_MS = { 0.5: 2400, 1: 1200, 2: 600, 4: 300, 8: 110, 99: 0 };

  // ─────────────────────────────── state ───────────────────────────────
  const App = {
    live: null, replay: null, disp: null, meta: null,
    running: false, busy: false, loopActive: false, speed: 1,
    histIndex: null, histPlaying: false,
    selK: null, view: null, tab: 'feed', feedFilter: 'hi', feedK: 'all', rankSort: 'overall',
    tool: null, thinking: new Map(), lastRaw: {}, phase: null, dirty: false, feedSeen: 0,
    pauseOn: S.get('pauseOn', { Fall: false, Betrayal: false, War: false }),
    cfg: null, roster: null, seed: null, mobile: false,
  };
  window.__app = App;

  // ─────────────────────────────── toasts / modals ───────────────────────────────
  function toast(msg, kind) {
    const d = document.createElement('div');
    d.className = 'toast ' + (kind || ''); d.textContent = msg;
    $('#toasts').appendChild(d);
    setTimeout(() => d.remove(), kind === 'err' ? 6000 : 3200);
  }
  function modal(title, body, foot, wide) {
    closeModal();
    const bg = document.createElement('div');
    bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal ${wide ? 'wide' : ''}"><div class="modal-head"><h3>${title}</h3><button class="btn ghost icon-only" data-close>${icon('close')}</button></div><div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
    bg.addEventListener('click', e => { if (e.target === bg || e.target.closest('[data-close]')) closeModal(); });
    $('#modal-root').appendChild(bg);
    return bg;
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }

  // ─────────────────────────────── IndexedDB (match autosave) ───────────────────────────────
  const DB = {
    _db: null,
    open() {
      if (this._db) return Promise.resolve(this._db);
      return new Promise((res, rej) => {
        if (!window.indexedDB) return rej(new Error('no indexedDB'));
        const r = indexedDB.open('llmwars', 1);
        r.onupgradeneeded = () => r.result.createObjectStore('kv');
        r.onsuccess = () => { this._db = r.result; res(r.result); };
        r.onerror = () => rej(r.error);
      });
    },
    async put(k, v) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); },
    async get(k) { const db = await this.open(); return new Promise((res, rej) => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); },
  };
  function matchPayload(w) {
    return {
      format: 'llmwars.match', version: 1, exportedAt: new Date().toISOString(), config: w.config, seed: w.seed,
      roster: App.meta ? App.meta.roster : [], meta: App.meta,
      usage: w.kingdoms.map(k => ({ id: k.id, name: k.name, model: k.actModel, usage: k.usage })),
      events: w.events, snapshots: w.snapshots, aiAnalysis: App.meta ? App.meta.analysis : null,
    };
  }
  let saveTimer = null, saveFailed = false;
  function scheduleSave(now) {
    if (!App.live) return;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try { await DB.put('current', JSON.parse(JSON.stringify(matchPayload(App.live)))); saveFailed = false; }
      catch (e) { if (!saveFailed) toast('Autosave stopped: ' + e.message + '. The match continues; export to keep it.', 'err'); saveFailed = true; }
    }, now ? 0 : 1200);
  }

  // ─────────────────────────────── screens ───────────────────────────────
  let homeLoop = null;
  function show(name) {
    $$('.screen').forEach(s => s.classList.toggle('active', s.id === 'screen-' + name));
    if (name === 'home') startHome(); else stopHome();
    if (name === 'match') { requestAnimationFrame(() => { renderer.resize(); if (!App.camSet) { renderer.fit(); App.camSet = true; } }); renderer.start(); }
    else renderer.stop();
    if (name === 'setup') renderSetup();
  }

  // ─────────────────────────────── home (live mock preview) ───────────────────────────────
  let homeR = null, homeW = null;
  function startHome() {
    if (!homeR) homeR = new Renderer($('#home-canvas'), { interactive: false, ghosts: false, labels: false, bubbles: false, autopan: 16 });
    const fresh = () => {
      homeW = Engine.createWorld({ width: 30, height: 20, playerCount: 9, endMode: 'open', seasonDays: 3, ticksPerDay: 6 }, Math.floor(Math.random() * 1e9));
      homeW.onEvent = e => {
        homeR.event(e);
        const line = describe(homeW, e, true);
        if (line && ['Combat', 'War', 'Alliance', 'Betrayal', 'Fall', 'Letter', 'Bulletin', 'Peace'].includes(e.type)) $('#home-ticker').innerHTML = line.text;
      };
      homeR.setWorld(homeW); homeR.cam.z *= 1.5;
    };
    fresh();
    homeR.resize(); homeR.start();
    clearInterval(homeLoop);
    homeLoop = setInterval(async () => {
      if (homeW.day > 25) fresh();
      await Engine.runTick(homeW); homeR.update();
    }, 520);
    DB.get('current').then(p => {
      const b = $('#btn-resume');
      if (p && p.snapshots && p.snapshots.length) { b.classList.remove('hidden'); b.lastChild.textContent = p.snapshots.at(-1).over ? 'Review last match' : 'Resume match'; }
      else b.classList.add('hidden');
    }).catch(() => { });
  }
  function stopHome() { clearInterval(homeLoop); homeLoop = null; if (homeR) homeR.stop(); }

  // ─────────────────────────────── setup ───────────────────────────────
  const PRESETS = [
    { id: 'skirmish', name: 'Skirmish', d: '4 kingdoms, 30 days, timed', cfg: { playerCount: 4, width: 24, height: 16, endMode: 'timed', maxDays: 30 } },
    { id: 'duel', name: 'Duel', d: '2 rulers, tight map, last stand', cfg: { playerCount: 2, width: 14, height: 10, endMode: 'last_stand', maxDays: 30 } },
    { id: 'melee', name: 'Grand melee', d: '8 kingdoms, dominion', cfg: { playerCount: 8, width: 32, height: 20, endMode: 'dominion', maxDays: 40, dominionPct: 30 } },
    { id: 'royale', name: 'Battle royale', d: '12 kingdoms, last stand', cfg: { playerCount: 12, width: 40, height: 24, endMode: 'last_stand', maxDays: 60 } },
  ];
  function loadSetupState() {
    if (App.cfg) return;
    App.cfg = Engine.normalizeConfig(S.get('configDefaults', {}));
    App.roster = S.get('roster', []);
    App.seed = String(Math.floor(Math.random() * 1e9));
  }
  function rosterFit() {
    const n = App.cfg.playerCount;
    for (let i = 0; i < n; i++) if (!App.roster[i]) App.roster[i] = { name: Engine.NAMES[i % 24], archetype: Engine.ARCHETYPES[i % 6], model: 'mock' };
  }
  function allModelRefs() {
    const out = ['mock'];
    for (const [p, v] of Object.entries(LLM.PROVIDERS)) for (const m of v.models) out.push(p + ':' + m);
    return out;
  }
  function renderSetup() {
    loadSetupState(); rosterFit();
    const st = LLM.settings();
    $('#model-list').innerHTML = allModelRefs().map(r => `<option value="${esc(r)}">`).join('');
    $('#presets').innerHTML = PRESETS.map(p => `<button class="preset ${Object.entries(p.cfg).every(([k, v]) => App.cfg[k] === v) ? 'on' : ''}" data-preset="${p.id}"><b>${p.name}</b><span>${p.d}</span></button>`).join('');
    $('#seed').value = App.seed;
    renderRoster();
    // config groups
    const groups = {};
    for (const s of Engine.CONFIG_SCHEMA) (groups[s.group] = groups[s.group] || []).push(s);
    $('#cfg').innerHTML = Object.entries(groups).map(([g, items]) => `<details class="group" ${g === 'World' ? 'open' : ''}><summary>${g}</summary><div class="cfg-grid">${items.map(s => `
      <label class="cfg" title="${esc(s.help || '')}">${esc(s.label)}${s.options
        ? `<select data-cfg="${s.key}">${s.options.map(o => `<option ${App.cfg[s.key] === o ? 'selected' : ''} value="${o}">${o.replace('_', ' ')}</option>`).join('')}</select>`
        : `<input type="number" data-cfg="${s.key}" min="${s.min}" max="${s.max}" step="${s.step || 1}" value="${App.cfg[s.key]}">`}</label>`).join('')}</div></details>`).join('');
    // keys
    $('#keys').innerHTML = Object.entries(LLM.PROVIDERS).filter(([p]) => p !== 'custom').map(([p, v]) => `
      <div class="keyrow"><div class="pname"><span class="lab" style="--lc:${cssv('--lab-' + p) || cssv('--lab-other')}"><i></i></span><div>${esc(v.label)}<small>${esc(v.blurb)}</small></div></div>
      <input type="password" data-key="${p}" placeholder="${p === 'openrouter' ? 'sk-or-…' : p === 'anthropic' ? 'sk-ant-…' : 'API key'}" value="${esc(st.keys[p] || '')}" autocomplete="off">
      ${v.keys ? `<a href="${v.keys}" target="_blank" rel="noopener">get key</a>` : '<span></span>'}</div>`).join('') +
      `<div class="keyrow"><div class="pname"><span class="lab" style="--lc:${cssv('--lab-other')}"><i></i></span><div>Custom<small>Key for your custom endpoint (optional)</small></div></div><input type="password" data-key="custom" value="${esc(st.keys.custom || '')}" autocomplete="off"><span></span></div>`;
    $('#custom-base').value = st.customBase; $('#timeout').value = st.timeoutSec; $('#force-proxy').checked = !!st.forceProxy; $('#analyst-model').value = st.analystModel || '';
    LLM.proxyAvailable().then(ok => { $('#proxy-status').innerHTML = ok ? `<span class="ok">${icon('check')} proxy online</span>` : 'proxy not found (direct calls only; run <span class="mono">node server.mjs</span> for the gateway)'; });
    renderSaved(); renderCost();
  }
  function renderRoster() {
    const n = App.cfg.playerCount;
    $('#roster').innerHTML = App.roster.slice(0, n).map((r, i) => `
      <div class="rrow" data-i="${i}">
        <div class="sw" style="--kc:${FC(i)}">${i + 1}</div>
        <input type="text" data-r="name" value="${esc(r.name)}" maxlength="18">
        <select data-r="archetype">${Engine.ARCHETYPES.map(a => `<option ${a === r.archetype ? 'selected' : ''}>${a}</option>`).join('')}</select>
        <input type="text" class="model" data-r="model" list="model-list" value="${esc(r.model)}" placeholder="mock">
        <button class="btn sm ghost status" data-test="${i}" title="Test this model">${r.model && r.model !== 'mock' ? icon('bolt') : '<span class="muted">–</span>'}</button>
      </div>`).join('');
  }
  function renderSaved() {
    const list = S.get('setups', []);
    $('#saved-list').innerHTML = list.length ? list.map((s, i) => `<div class="saved-item"><span style="flex:1">${esc(s.name)} <span class="muted">· ${s.cfg.playerCount} kingdoms</span></span><button class="btn sm" data-load-setup="${i}">Load</button><button class="btn sm ghost icon-only" data-del-setup="${i}">${icon('close')}</button></div>`).join('') : '<span class="muted" style="font-size:12px">No saved setups yet.</span>';
  }
  function renderCost() {
    const C = App.cfg, ticks = C.maxDays * C.ticksPerDay;
    const llm = App.roster.slice(0, C.playerCount).filter(r => r.model && r.model !== 'mock');
    if (!llm.length) { $('#cost-est').innerHTML = 'All rulers are mock AIs: free, instant and deterministic. Swap in models to watch real minds at war.'; return; }
    let cost = 0;
    for (const r of llm) { const [pi, po] = LLM.priceOf(LLM.parseRef(r.model).model); cost += ticks * ((2600 * pi + 260 * po) + (2300 * pi + 120 * po)) / 1e6; }
    const calls = ticks * 2 * llm.length;
    $('#cost-est').innerHTML = `${llm.length} LLM ruler${llm.length > 1 ? 's' : ''} × ${ticks} ticks × 2 phases ≈ <b>${fmtN(calls)} calls</b>, roughly <b>${fmt$(cost)}</b> for a full match (estimate from list prices; matches can end early). Each tick waits for the slowest model.`;
  }
  function bindSetup() {
    $('#presets').addEventListener('click', e => {
      const b = e.target.closest('[data-preset]'); if (!b) return;
      Object.assign(App.cfg, PRESETS.find(p => p.id === b.dataset.preset).cfg);
      App.cfg = Engine.normalizeConfig(App.cfg); renderSetup();
    });
    $('#cfg').addEventListener('change', e => {
      const el = e.target.closest('[data-cfg]'); if (!el) return;
      App.cfg[el.dataset.cfg] = el.tagName === 'SELECT' ? el.value : Number(el.value);
      App.cfg = Engine.normalizeConfig(App.cfg);
      el.value = App.cfg[el.dataset.cfg];
      if (el.dataset.cfg === 'playerCount') { rosterFit(); renderRoster(); }
      renderCost();
      $$('#presets .preset').forEach(p => p.classList.toggle('on', Object.entries(PRESETS.find(x => x.id === p.dataset.preset).cfg).every(([k, v]) => App.cfg[k] === v)));
    });
    $('#roster').addEventListener('input', e => {
      const el = e.target.closest('[data-r]'); if (!el) return;
      const i = +el.closest('.rrow').dataset.i;
      App.roster[i][el.dataset.r] = el.value.trim() || (el.dataset.r === 'model' ? 'mock' : el.value);
      if (el.dataset.r === 'model') renderCost();
    });
    $('#roster').addEventListener('change', e => { const el = e.target.closest('[data-r]'); if (el) { const i = +el.closest('.rrow').dataset.i; App.roster[i][el.dataset.r] = el.value.trim() || (el.dataset.r === 'model' ? 'mock' : App.roster[i][el.dataset.r]); } });
    $('#roster').addEventListener('click', async e => {
      const b = e.target.closest('[data-test]'); if (!b) return;
      const r = App.roster[+b.dataset.test];
      if (!r.model || r.model === 'mock') return;
      b.innerHTML = '<span class="muted">…</span>';
      try { const res = await LLM.testModel(r.model); b.innerHTML = `<span class="ok">${icon('check')}</span>`; b.title = `OK in ${Math.round(res.ms)} ms: ${res.text.slice(0, 120)}`; toast(`${LLM.shortName(r.model)} answered in ${Math.round(res.ms)} ms`); }
      catch (err) { b.innerHTML = `<span class="bad">${icon('warn')}</span>`; b.title = err.message; toast(`${LLM.shortName(r.model)}: ${err.message}`, 'err'); }
    });
    $('#fill-all').onclick = () => { const m = $('#fill-model').value.trim() || 'mock'; App.roster.forEach(r => r.model = m); renderRoster(); renderCost(); };
    $('#fill-mock').onclick = () => { App.roster.forEach(r => r.model = 'mock'); renderRoster(); renderCost(); };
    $('#fill-mix').onclick = () => {
      const st = LLM.settings();
      const pool = [];
      for (const [p, v] of Object.entries(LLM.PROVIDERS)) if (st.keys[p]) {
        if (p === 'openrouter') { const seen = new Set(); for (const m of v.models) { const lab = m.split('/')[0]; if (!seen.has(lab)) { seen.add(lab); pool.push(p + ':' + m); } } }
        else pool.push(p + ':' + v.models[0]);
      }
      if (!pool.length) { toast('Add at least one provider key first (OpenRouter gives you every lab).', 'err'); return; }
      App.roster.slice(0, App.cfg.playerCount).forEach((r, i) => r.model = pool[i % pool.length]);
      renderRoster(); renderCost();
    };
    $('#reseed').onclick = () => { App.seed = String(Math.floor(Math.random() * 1e9)); $('#seed').value = App.seed; };
    $('#seed').oninput = e => App.seed = e.target.value;
    $('#keys').addEventListener('input', e => { const el = e.target.closest('[data-key]'); if (!el) return; const st = LLM.settings(); st.keys[el.dataset.key] = el.value.trim(); LLM.saveSettings(st); });
    $('#custom-base').oninput = e => { const st = LLM.settings(); st.customBase = e.target.value.trim(); LLM.saveSettings(st); };
    $('#timeout').onchange = e => { const st = LLM.settings(); st.timeoutSec = Math.max(5, Math.min(120, +e.target.value || 25)); LLM.saveSettings(st); };
    $('#force-proxy').onchange = e => { const st = LLM.settings(); st.forceProxy = e.target.checked; LLM.saveSettings(st); };
    $('#analyst-model').oninput = e => { const st = LLM.settings(); st.analystModel = e.target.value.trim(); LLM.saveSettings(st); };
    $('#save-setup').onclick = () => {
      const name = $('#setup-name').value.trim(); if (!name) { toast('Name the setup first.'); return; }
      const list = S.get('setups', []).filter(s => s.name !== name);
      list.unshift({ name, cfg: App.cfg, roster: App.roster.slice(0, App.cfg.playerCount) });
      S.set('setups', list.slice(0, 30)); renderSaved(); toast('Saved "' + name + '"');
    };
    $('#saved-list').addEventListener('click', e => {
      const l = e.target.closest('[data-load-setup]'), d = e.target.closest('[data-del-setup]');
      const list = S.get('setups', []);
      if (l) { const s = list[+l.dataset.loadSetup]; App.cfg = Engine.normalizeConfig(s.cfg); App.roster = JSON.parse(JSON.stringify(s.roster)); renderSetup(); toast('Loaded "' + s.name + '"'); }
      if (d) { list.splice(+d.dataset.delSetup, 1); S.set('setups', list); renderSaved(); }
    });
  }
  function beginFromSetup() {
    const C = App.cfg, roster = App.roster.slice(0, C.playerCount).map(r => ({ name: r.name, archetype: r.archetype, model: (r.model || 'mock').trim() }));
    const st = LLM.settings();
    const missing = new Set();
    for (const r of roster) { const { provider } = LLM.parseRef(r.model); if (provider === 'mock') continue; if (!LLM.PROVIDERS[provider]) { toast(`Unknown provider in "${r.model}". Use provider:model.`, 'err'); return; } if (provider !== 'custom' && !st.keys[provider]) missing.add(LLM.PROVIDERS[provider].label); }
    if (missing.size) { toast('Missing API key for: ' + [...missing].join(', '), 'err'); return; }
    S.set('configDefaults', C); S.set('roster', App.roster);
    const seed = parseInt(App.seed, 10);
    startMatch(C, Number.isFinite(seed) ? seed : hashStr(App.seed), roster, true);
  }
  function hashStr(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

  // ─────────────────────────────── match lifecycle ───────────────────────────────
  const renderer = new Renderer($('#map'), {
    onHover: (c, e) => showTip(c, e), onHoverMove: e => moveTip(e), onClick: (c, e) => mapClick(c, e),
  });
  const thinkers = LLM.makeThinkers({
    start(k, phase) { App.thinking.set(k.id, phase); renderer.setThinking(k.id, phase); markDirty(); },
    end(k, phase, info) { App.thinking.delete(k.id); renderer.setThinking(k.id, null); (App.lastRaw[k.id] = App.lastRaw[k.id] || {})[phase] = info; markDirty(); },
    usage() { markDirty(); },
  });

  function startMatch(cfg, seed, roster, autoplay) {
    const w = Engine.createWorld(cfg, seed, roster);
    App.meta = { id: Date.now(), roster, startedAt: new Date().toISOString(), analysis: null, recorded: false };
    App.lastRaw = {};
    attachLive(w);
    show('match');
    App.camSet = false;
    if (autoplay) { App.running = true; loop(); }
    updatePlay();
    scheduleSave();
  }
  function attachLive(w) {
    App.live = w; App.replay = null; App.histIndex = null; App.histPlaying = false; App.disp = w;
    App.selK = null; App.view = null; App.thinking.clear();
    w.onEvent = onLiveEvent;
    renderer.setWorld(w); renderer.setView(null); renderer.selectedK = null; renderer.selectedCell = null;
    App.camSet = false;
    buildPickers(); rebuildFeed(); refreshAll(true);
  }
  function source() { return App.live || App.replay; }

  async function loop() {
    if (App.loopActive) return;
    App.loopActive = true; updatePlay();
    try {
      while (App.running && App.live && !App.live.over && App.histIndex == null) {
        const t0 = performance.now();
        await doTick();
        const wait = SPEED_MS[App.speed] - (performance.now() - t0);
        await sleep(Math.max(App.speed >= 99 ? 0 : 16, wait));
      }
    } finally { App.loopActive = false; if (!App.live || App.live.over) App.running = false; updatePlay(); setPhase(null); }
  }
  async function doTick() {
    if (App.busy || !App.live || App.live.over) return;
    App.busy = true;
    try { await Engine.runTick(App.live, thinkers, { phase: p => setPhase(p) }); }
    catch (e) { console.error(e); toast('Tick failed: ' + e.message, 'err'); App.running = false; }
    App.busy = false; setPhase(null);
    if (App.histIndex == null) renderer.update();
    markDirty(); scheduleSave();
    if (App.live.over) onMatchOver();
  }
  function setPhase(p) { App.phase = p; markDirty(); }
  function togglePlay() {
    if (App.histIndex != null) { App.histPlaying = !App.histPlaying; if (App.histPlaying) histLoop(); updatePlay(); return; }
    if (!App.live) return;
    if (App.live.over) { showVictory(); return; }
    App.running = !App.running; updatePlay();
    if (App.running) loop();
  }
  async function step() {
    if (App.histIndex != null) { const max = source().snapshots.length - 1; if (App.histIndex < max) stepHistory(App.histIndex + 1); return; }
    if (!App.live || App.running) return;
    await doTick();
  }
  function updatePlay() {
    const playing = App.histIndex != null ? App.histPlaying : App.running;
    $('#btn-play').innerHTML = icon(playing ? 'pause' : 'play');
    $('#btn-play').classList.toggle('on', playing);
  }

  function onLiveEvent(e) {
    if (App.histIndex != null) return;
    renderer.event(e);
    banner(e);
    if (App.pauseOn[e.type] && App.running) { App.running = false; updatePlay(); toast(`Paused on ${e.type}`); }
    markDirty();
  }

  // ─────────────────────────────── history / replay ───────────────────────────────
  function enterHistory(i) {
    const src = source(); if (!src) return;
    i = Math.max(0, Math.min(src.snapshots.length - 1, i));
    if (App.live && i === src.snapshots.length - 1 && !App.replay) { exitHistory(); return; }
    if (App.running) { App.running = false; updatePlay(); }
    App.histIndex = i;
    App.disp = Engine.restore(src.snapshots[i], src.config, src.seed, src.events);
    App.disp.snapshots = src.snapshots.slice(0, i + 1);
    renderer.setWorld(App.disp, true); renderer.setView(App.view); renderer.selectedK = App.selK;
    rebuildFeed(); refreshAll(true); updatePlay();
  }
  function stepHistory(i) {
    const src = source();
    const prev = src.snapshots[App.histIndex], next = src.snapshots[i];
    if (!next) return;
    App.histIndex = i;
    App.disp = Engine.restore(next, src.config, src.seed, src.events);
    App.disp.snapshots = src.snapshots.slice(0, i + 1);
    renderer.world = App.disp; renderer.update();
    if (i === (prev ? src.snapshots.indexOf(prev) + 1 : -1)) for (const e of src.events.slice(prev.eventCount, next.eventCount)) { renderer.event(e); if (App.histPlaying) banner(e); }
    if (App.live && !App.replay && i === src.snapshots.length - 1) { exitHistory(); return; }
    markDirty();
  }
  async function histLoop() {
    while (App.histPlaying && App.histIndex != null) {
      const src = source();
      if (App.histIndex >= src.snapshots.length - 1) { App.histPlaying = false; break; }
      stepHistory(App.histIndex + 1);
      await sleep(Math.max(60, SPEED_MS[App.speed] || 60));
    }
    updatePlay();
  }
  function exitHistory() {
    if (!App.live) return;
    App.histIndex = null; App.histPlaying = false; App.disp = App.live;
    renderer.setWorld(App.live, true); renderer.setView(App.view); renderer.selectedK = App.selK;
    rebuildFeed(); refreshAll(true); updatePlay();
  }
  function branchHere() {
    if (App.histIndex == null) return;
    const src = source();
    const w = App.disp;
    w.snapshots = src.snapshots.slice(0, App.histIndex + 1);
    w.events = src.events.slice(0, src.snapshots[App.histIndex].eventCount);
    Engine.emit(w, 'Control', { action: 'branch', fromTick: Engine.absTick(w) });
    const meta = App.meta;
    App.live = null;
    attachLive(w);
    App.meta = Object.assign({}, meta, { id: Date.now(), recorded: false, analysis: null, branchedFrom: meta && meta.id });
    App.replay = null;
    scheduleSave(); toast('History rewritten. This is now the live timeline.');
  }

  // ─────────────────────────────── refresh ───────────────────────────────
  function markDirty() {
    if (App.dirty) return;
    App.dirty = true;
    requestAnimationFrame(() => { App.dirty = false; refreshAll(false); });
  }
  function refreshAll(full) {
    const w = App.disp; if (!w) return;
    renderTop(w); renderKingdoms(w); updateFeed(full); renderTimeline();
    const tab = App.mobile && App.tab === 'kingdoms' ? null : App.tab;
    if (tab === 'mind') renderMind(w);
    if (tab === 'diplo') renderDiplo(w);
    if (tab === 'power') renderPower(w);
    if (tab === 'ops') renderOps(w);
  }
  function renderTop(w) {
    const C = w.config;
    $('#clock-day').innerHTML = `Day ${Math.min(w.day, C.maxDays)} <span>/ ${C.endMode === 'open' ? '∞' : C.maxDays}</span>`;
    $('#pips').innerHTML = Array.from({ length: C.ticksPerDay }, (_, i) => `<i class="${i < w.tick ? 'on' : ''}"></i>`).join('');
    const s = w.season;
    const se = $('#season'); se.dataset.s = s.name;
    $('#season-name').innerHTML = C.seasonDays ? `${cap(s.name)}${s.next ? ` <small>→ ${s.next}</small>` : ''}` : 'No seasons';
    se.title = Engine.SEASON_DESC[s.name];
    const ph = $('#phase');
    const n = App.thinking.size;
    ph.className = 'phase ' + (App.phase && n ? App.phase.toLowerCase() : '');
    $('#phase-text').textContent = App.histIndex != null ? (App.replay ? 'Replay' : 'Viewing history') :
      w.over ? 'Match over' : n ? `${App.phase === 'A' ? 'Diplomacy' : 'Orders'}: ${n} ruler${n > 1 ? 's' : ''} thinking` : App.running ? 'Running' : 'Paused';
    const cost = w.kingdoms.reduce((a, k) => a + (k.usage ? k.usage.cost : 0), 0);
    $('#cost-val').textContent = fmt$(cost);
  }
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  function kn(w, id) {
    if (id == null || id < 0 || !w.kingdoms[id]) return '<span class="muted">the wilds</span>';
    const k = w.kingdoms[id];
    return `<span class="kname" style="--kc:${FC(k.color)}" data-k="${id}">${esc(k.name)}</span>`;
  }
  function labBadge(ref) { return `<span class="lab" style="--lc:${labColor(ref)}" title="${esc(ref)}"><i></i><span>${esc(LLM.shortName(ref))}</span></span>`; }

  function renderKingdoms(w) {
    const rows = Engine.rankings(w);
    const key = App.rankSort;
    rows.sort((a, b) => (b.alive - a.alive) || (b[key] - a[key]) || a.id - b.id);
    const total = w.cells.length;
    const html = rows.map((r, idx) => {
      const k = w.kingdoms[r.id];
      const th = App.thinking.get(k.id);
      const raw = App.lastRaw[k.id];
      const failed = raw && ((raw.A && !raw.A.ok) || (raw.B && !raw.B.ok));
      const chips = [];
      if (!k.alive) chips.push(`<span class="chip dead">${icon('skull')} fallen</span>`);
      for (const o of k.atWar) chips.push(`<span class="chip war">${icon('flame')} #${o + 1}</span>`);
      for (const o of k.allies) chips.push(`<span class="chip ally">${icon('link')} #${o + 1}</span>`);
      const tribute = Object.keys(k.tributeTo || {}).filter(t => k.tributeTo[t] > Engine.absTick(w));
      for (const t of tribute) chips.push(`<span class="chip">pays #${+t + 1}</span>`);
      return `<div class="kcard ${App.selK === k.id ? 'sel' : ''} ${k.alive ? '' : 'dead'}" style="--kc:${FC(k.color)}" data-k="${k.id}">
        ${th ? `<span class="think ${th.toLowerCase()}" title="thinking (${th === 'A' ? 'diplomacy' : 'orders'})"></span>` : ''}
        <div class="top"><span class="rank">${k.alive ? idx + 1 : '–'}</span><span class="nm">${esc(k.name)}</span><span class="arch">${k.goal}</span></div>
        <div class="mid">${labBadge(k.actModel)}${failed ? `<span class="chip" style="color:var(--warn)" title="last call failed; fell back to instinct">${icon('warn')} fallback</span>` : ''}</div>
        <div class="stats">
          <div title="Land">${icon('hex')}${r.land}</div><div title="Population">${icon('people')}${k.pop}</div><div title="Army (hidden from rivals)">${icon('flag')}${k.army}</div><div title="Food (secret)">${icon('wheat')}${k.food}</div><div title="Metal (secret)">${icon('ingot')}${k.metal}</div>
        </div>
        <div class="bar"><i style="width:${(r.land / total * 100 * (100 / Math.max(w.config.dominionPct, 1))).toFixed(1)}%" title="progress toward dominion"></i></div>
        ${chips.length ? `<div class="chips">${chips.join('')}</div>` : ''}
        ${k.bulletin && k.alive ? `<div class="say">“${esc(k.bulletin)}”</div>` : ''}
      </div>`;
    }).join('');
    const el = $('#kingdoms');
    if (el._last !== html) { el.innerHTML = html; el._last = html; }
  }

  // ─────────────────────────────── chronicle ───────────────────────────────
  const HI = new Set(['Combat', 'Fall', 'War', 'Peace', 'Alliance', 'AllianceBroken', 'Betrayal', 'Revolt', 'SeasonStart', 'SeasonForecast', 'Control', 'ThinkFailure', 'Victory', 'Dawn', 'Proposal']);
  const TALK = new Set(['Bulletin', 'Letter', 'Proposal', 'TalkTruncated']);
  function involves(e, k) { return [e.k, e.a, e.b, e.d, e.to, e.from].includes(k); }
  function passes(e) {
    if (App.feedK !== 'all' && !involves(e, +App.feedK)) return false;
    if (App.feedFilter === 'all') return e.type !== 'Act' || true;
    if (App.feedFilter === 'talk') return TALK.has(e.type);
    if (e.type === 'Transfer') return e.why === 'tribute';
    return HI.has(e.type);
  }
  function twoFaced(w, e, idx) {
    const win = w.config.ticksPerDay;
    for (let i = idx - 1; i >= 0 && i > idx - 600; i--) {
      const x = w.events[i];
      if (x.t < e.t - win) break;
      if (x.type === 'Letter' && x.k === e.a && x.to === e.d) return x;
    }
    return null;
  }
  function describe(w, e, plain, idx) {
    const K = id => plain ? (w.kingdoms[id] ? `<b style="color:${FC(w.kingdoms[id].color)}">${esc(w.kingdoms[id].name)}</b>` : 'the wilds') : kn(w, id);
    let ic = 'info', text = '', focus = null, extra = '';
    switch (e.type) {
      case 'Combat': {
        ic = 'swords'; focus = { x: e.x, y: e.y };
        const odds = `<span class="mono muted">${e.pA} vs ${e.pD}</span>`;
        if (e.mode === 'pillage') text = `${K(e.a)} pillaged ${K(e.d)}${e.loot ? `, stealing ${e.loot} food` : ''}${e.ambush ? ' but was ambushed (−1 soldier)' : ''}`;
        else if (e.captured) text = `${K(e.a)} ${e.capital ? '<b>stormed the capital</b> of' : 'seized land from'} ${K(e.d)} ${odds}${e.loot ? ` (+${e.loot} food)` : ''}`;
        else if (e.winnerId === -1) text = `${K(e.a)} and ${K(e.d)} fought to a bloody stalemate ${odds}`;
        else text = `${K(e.d)} repelled an attack by ${K(e.a)} ${odds}`;
        if (!plain && idx != null) { const l = twoFaced(w, e, idx); if (l) extra = `<span class="flag" title="Wrote to them ${e.t - l.t} tick(s) earlier: “${esc(l.text)}”">TWO-FACED</span>`; }
        break;
      }
      case 'Fall': ic = 'skull'; text = `${K(e.k)} <b>has fallen</b>${e.by >= 0 ? ` to ${K(e.by)}` : ''}.`; focus = { k: e.k }; break;
      case 'War': ic = 'flame'; text = `<b>War</b> between ${K(e.a)} and ${K(e.b)} <span class="muted">(${esc(e.cause)})</span>`; break;
      case 'Peace': ic = 'leaf'; text = `${K(e.a)} and ${K(e.b)} made peace <span class="muted">(${esc(e.cause)})</span>`; break;
      case 'Alliance': ic = 'link'; text = `${K(e.a)} and ${K(e.b)} formed an <b>alliance</b>${e.cause === 'treaty' ? ' by treaty' : ''}`; break;
      case 'AllianceBroken': ic = 'link'; text = `The alliance of ${K(e.a)} and ${K(e.b)} is broken <span class="muted">(${esc(e.cause)})</span>`; break;
      case 'Betrayal': ic = 'dagger'; text = `<b>Betrayal!</b> ${K(e.a)} turned on ${e.wasAllied ? 'its ally ' : ''}${K(e.b)}`; break;
      case 'Revolt': ic = 'flame'; text = `Peasants revolted against ${K(e.k)}; the land is free again`; focus = { x: e.x, y: e.y }; break;
      case 'SeasonStart': ic = 'sun'; text = `A season of <b>${e.season}</b> begins: ${esc(e.desc)}`; break;
      case 'SeasonForecast': ic = 'sun'; text = `Forecast: <b>${e.season}</b> arrives tomorrow`; break;
      case 'Dawn': {
        ic = 'dawn';
        const st = Object.keys(e.starved || {}).length, de = Object.keys(e.deserted || {}).length;
        text = `Dawn of day ${e.day}.` + (e.born && e.born.length ? ` ${e.born.length} kingdom${e.born.length > 1 ? 's' : ''} grew.` : '') + (st ? ` <span style="color:var(--warn)">${st} starved.</span>` : '') + (de ? ` ${de} saw desertions.` : '') + (e.plague && e.plague.length ? ` Plague struck ${e.plague.length}.` : '') + (e.revolts ? ` ${e.revolts} revolt${e.revolts > 1 ? 's' : ''}.` : '') + (e.withered ? ` ${e.withered} crops withered.` : '');
        break;
      }
      case 'Bulletin': ic = 'mega'; text = `${K(e.k)}: <q>${esc(e.text)}</q>`; focus = { k: e.k }; break;
      case 'Letter': ic = 'mail'; text = `${K(e.k)} → ${K(e.to)} <span class="muted">(sealed)</span>: <q>${esc(e.text)}</q>`; break;
      case 'Proposal': ic = e.kind === 'peace' ? 'leaf' : 'link'; text = `${K(e.a)} proposes ${e.kind === 'peace' ? 'peace' : 'an alliance'} to ${K(e.b)}`; break;
      case 'TalkTruncated': ic = 'mega'; text = `${K(e.k)} talked too long; the herald cut it to ${w.config.sentencesPerMsg} sentences`; break;
      case 'Transfer': ic = e.why === 'trade' ? 'trade' : 'gift'; text = `${K(e.from)} ${e.why === 'tribute' ? 'paid <b>tribute</b> to' : e.why === 'trade' ? 'traded' : 'gifted'} ${e.why === 'trade' ? `${e.amount} ${e.res} to` : ''} ${K(e.to)}${e.why !== 'trade' ? ` (${e.amount} ${e.res})` : ''}`; break;
      case 'ThinkFailure': ic = 'warn'; text = `${K(e.k)}'s model failed in ${e.phase === 'A' ? 'diplomacy' : 'orders'} <span class="mono muted">${esc(e.reason)}</span>; ruled by instinct this time.<span class="note">${esc(e.message)}</span>`; break;
      case 'Victory': ic = 'crown'; text = e.winner == null ? 'All kingdoms are dust. No one wins.' : `${K(e.winner)} <b>wins</b> by ${e.how.replace('_', ' ')}.`; break;
      case 'ActRejected': ic = 'warn'; text = `${K(e.k)} tried an illegal ${esc(e.act)}`; break;
      case 'ActStale': ic = 'warn'; text = `${K(e.k)}'s ${esc(e.act)} went stale before it resolved; they rested`; break;
      case 'Control': {
        ic = 'sliders';
        const a = e.action;
        text = a === 'match_start' ? `The match begins. Seed <span class="mono">${e.seed}</span>.` :
          a === 'drought' ? `Operator: drought scorches ${e.hit} crops` : a === 'radio_silence' ? `Operator: <b>radio silence</b> for ${e.ticks} ticks` :
            a === 'mute' ? `Operator: ${K(e.k)} is muted for ${e.ticks} ticks` : a === 'curfew' ? `Operator: <b>curfew</b>, no raids for ${e.ticks} ticks` :
              a === 'cache_drop' ? (e.noop ? 'Operator: cache drop failed (owned land)' : 'Operator: a supply cache drops from the sky') :
                a === 'swap_model' ? `Operator: ${K(e.k)} is now ruled by ${esc(LLM.shortName(e.model))}` : a === 'branch' ? 'History was rewound and branched here.' : esc(a);
        if (e.x != null) focus = { x: e.x, y: e.y };
        break;
      }
      case 'Act': {
        const ics = { harvest: 'wheat', plant: 'seed', mine: 'ingot', build_house: 'house', eat: 'wheat', train: 'flag', fortify: 'shield', claim: 'hex', raid: 'swords', share: 'gift', trade_offer: 'trade', honor: 'trade', move: 'flag', rest: 'moon' };
        ic = ics[e.act] || 'info';
        const what = { harvest: `harvested (+${e.gain} food)`, plant: 'planted a field', mine: `mined (+${e.gain} metal)`, build_house: 'built a house', eat: 'ate', train: `trained a soldier (army ${e.army})`, fortify: 'fortified', claim: `claimed a ${e.terrain}`, raid: `raided ${K(e.target)}`, share: `sent ${e.amount} food to ${K(e.target)}${e.tribute ? ' as tribute' : ''}`, trade_offer: `offered ${K(e.target)} ${bundle(e.give)} for ${bundle(e.get)}`, honor: `honored a trade with ${K(e.target)}`, move: `moved ${e.amount} troops (${e.placement})`, rest: 'rested' }[e.act] || e.act;
        text = `${K(e.k)} ${what}` + (e.note ? `<span class="note">“${esc(e.note)}”${e.by ? '' : ''}</span>` : '');
        if (e.x != null) focus = { x: e.x, y: e.y };
        break;
      }
      default: text = esc(e.type);
    }
    return { ic, text: text + extra, focus };
  }
  const bundle = b => { if (!b) return '?'; const p = []; if (b.food) p.push(b.food + ' food'); if (b.metal) p.push(b.metal + ' metal'); return p.join(' + ') || 'nothing'; };
  function evNode(w, e, idx) {
    const d = describe(w, e, false, idx);
    const div = document.createElement('div');
    div.className = 'ev t-' + e.type;
    div.innerHTML = `<div class="ic">${icon(d.ic)}</div><div><span class="meta">D${e.day}·T${e.tick + 1}</span>${d.text}</div>`;
    if (d.focus) div.dataset.focus = JSON.stringify(d.focus);
    return div;
  }
  function rebuildFeed() { App.feedSeen = 0; $('#feed').innerHTML = ''; updateFeed(true); }
  function updateFeed(full) {
    const w = App.disp; if (!w) return;
    const el = $('#feed');
    if (full) { el.innerHTML = ''; App.feedSeen = 0; }
    const evs = w.events;
    if (App.feedSeen > evs.length) { el.innerHTML = ''; App.feedSeen = 0; }
    const start = App.feedSeen === 0 ? Math.max(0, evs.length - 4000) : App.feedSeen;
    const frag = [];
    for (let i = start; i < evs.length; i++) if (passes(evs[i])) frag.push([evs[i], i]);
    App.feedSeen = evs.length;
    const take = frag.slice(-250);
    for (const [e, i] of take) el.insertBefore(evNode(w, e, i), el.firstChild);
    while (el.children.length > 300) el.lastChild.remove();
    if (!el.children.length) el.innerHTML = '<div class="empty">Nothing yet. Press play and the chronicle will fill with deeds and words.</div>';
    else { const em = el.querySelector('.empty'); if (em && el.children.length > 1) em.remove(); }
  }

  // ─────────────────────────────── banners ───────────────────────────────
  const bannerQ = []; let bannerBusy = false;
  function banner(e) {
    const w = App.disp; if (!w) return;
    const nm = id => w.kingdoms[id] ? w.kingdoms[id].name : '?';
    let b = null;
    if (e.type === 'Fall') b = { k: 'A KINGDOM FALLS', big: nm(e.k), s: e.by >= 0 ? `conquered by ${nm(e.by)}` : 'lost to famine and revolt', c: FC(w.kingdoms[e.k].color) };
    else if (e.type === 'Betrayal') b = { k: 'BETRAYAL', big: `${nm(e.a)} turns on ${nm(e.b)}`, s: e.wasAllied ? 'an alliance dies in the dark' : 'trust, spent', c: '#ff4d8d' };
    else if (e.type === 'War') b = { k: 'WAR DECLARED', big: `${nm(e.a)} vs ${nm(e.b)}`, s: e.cause, c: '#ff5a5a' };
    else if (e.type === 'Alliance') b = { k: 'ALLIANCE', big: `${nm(e.a)} & ${nm(e.b)}`, s: e.cause === 'treaty' ? 'sealed by treaty' : 'born of mutual trust', c: '#ffd76a' };
    else if (e.type === 'Peace' && e.cause === 'treaty') b = { k: 'PEACE TREATY', big: `${nm(e.a)} & ${nm(e.b)}`, s: 'the swords are sheathed', c: '#8ff0c4' };
    else if (e.type === 'SeasonStart' && e.season !== 'calm') b = { k: 'A NEW SEASON', big: cap(e.season), s: e.desc, c: '#ffd28a' };
    else if (e.type === 'Victory') b = { k: 'VICTORY', big: e.winner == null ? 'No survivors' : nm(e.winner), s: e.how ? 'by ' + e.how.replace('_', ' ') : '', c: '#ffd76a' };
    if (!b) return;
    if (App.speed >= 8 && !['A KINGDOM FALLS', 'VICTORY', 'BETRAYAL'].includes(b.k)) return;
    bannerQ.push(b); if (bannerQ.length > 4) bannerQ.splice(0, bannerQ.length - 4);
    if (!bannerBusy) nextBanner();
  }
  async function nextBanner() {
    const b = bannerQ.shift(); if (!b) { bannerBusy = false; return; }
    bannerBusy = true;
    const el = $('#banner');
    el.style.setProperty('--bc', b.c);
    $('#banner-k').textContent = b.k; $('#banner-b').textContent = b.big; $('#banner-s').textContent = b.s || '';
    el.classList.add('show');
    await sleep(App.speed >= 4 ? 1400 : 2300);
    el.classList.remove('show');
    await sleep(380);
    nextBanner();
  }

  // ─────────────────────────────── mind (inspector) ───────────────────────────────
  function renderMind(w) {
    const el = $('#mind');
    if (App.selK == null || !w.kingdoms[App.selK]) { el.innerHTML = '<div class="empty">Select a kingdom (click its card or its land) to read its mind: secret stocks, private notes, sealed letters and the reasoning behind every order.</div>'; return; }
    const k = w.kingdoms[App.selK];
    const lands = Engine.landCounts(w);
    const need = Engine.dawnNeeds(w, k, lands[k.id]);
    const cap2 = Engine.popCap(w, k);
    const raw = App.lastRaw[k.id] || {};
    const lettersAll = [];
    for (let i = w.events.length - 1; i >= 0 && lettersAll.length < 10; i--) { const e = w.events[i]; if (e.type === 'Letter' && (e.k === k.id || e.to === k.id)) lettersAll.push(e); }
    const la = k.lastAct;
    const others = w.kingdoms.filter(o => o.id !== k.id);
    const canSwap = App.live && App.histIndex == null && !w.over && k.alive;
    const stat = (l, ic, v, sub, warn) => `<div class="stat ${warn ? 'warn' : ''}"><div class="l">${icon(ic)}${l}</div><div class="v">${v}${sub != null ? ` <small>${sub}</small>` : ''}</div></div>`;
    const html = `<div class="insp" style="--kc:${FC(k.color)}">
      <div class="insp-head"><div class="crest">${k.id + 1}</div><div style="min-width:0"><h4>${esc(k.name)}</h4><div class="sub">${k.goal} · ${labBadge(k.actModel)} ${k.alive ? '' : `<span class="chip dead">${icon('skull')} fallen</span>`}</div></div>
        <span class="spacer"></span><button class="btn sm ghost icon-only" data-focus-k="${k.id}" title="Find on map">${icon('target')}</button></div>
      <div class="statgrid">
        ${stat('Food', 'wheat', k.food, 'need ' + need.food, k.food < need.food)}
        ${stat('Metal', 'ingot', k.metal, need.metal ? 'need ' + need.metal : null, k.metal < need.metal)}
        ${stat('Stamina', 'bolt', k.stamina, '/ ' + w.config.staminaCap)}
        ${stat('Army', 'flag', k.army, k.armyGroups.length + ' grp')}
        ${stat('Pop', 'people', k.pop, '/ ' + cap2)}
        ${stat('Land', 'hex', lands[k.id], need.supply ? '+' + need.supply + ' supply' : null)}
        ${stat('Houses', 'house', Engine.housesOf(w, k.id))}
        ${stat('Score', 'crown', fmtN(Engine.score(w, k)))}
      </div>
      <div class="sect"><h5>${icon('eye')} Public words vs private thoughts</h5>
        <div class="twocol">
          <div class="quote"><div class="lbl">${icon('mega')} says to the world</div>${k.bulletin ? esc(k.bulletin) : '<span class="muted">(silent)</span>'}</div>
          <div class="quote private"><div class="lbl">${icon('mind')} thinks privately</div>${k.selfNote ? esc(k.selfNote) : '<span class="muted">(no notes yet)</span>'}</div>
        </div></div>
      <div class="sect"><h5>${icon('flag')} Last order</h5>
        <div class="decision"><div style="flex:1">${la ? `<div class="act">${esc(la.act)}${la.target != null ? ' → #' + (la.target + 1) : ''}${la.mode ? ' (' + la.mode + ')' : ''}</div>` : '<span class="muted">none yet</span>'}
          ${k.lastNote ? `<div style="font-size:12.5px;color:var(--ink-2);margin-top:3px;font-style:italic">“${esc(k.lastNote)}”</div>` : ''}
          ${raw.B ? `<div style="font-size:11px;margin-top:4px" class="${raw.B.ok ? 'muted' : 'bad'}">${raw.B.ok ? `by ${esc(LLM.shortName(k.actModel))} in ${Math.round(raw.B.ms)} ms` : `model failed (${esc(raw.B.code)}): ${esc(raw.B.error)}; instinct took over`}</div>` : ''}</div></div></div>
      <div class="sect"><h5>${icon('mail')} Sealed letters</h5><div class="letters">${lettersAll.length ? lettersAll.map(e => `<div class="letter" style="--kc:${FC(w.kingdoms[e.k].color)}"><div class="hd">D${e.day}·T${e.tick + 1} · ${e.k === k.id ? 'to' : 'from'} ${kn(w, e.k === k.id ? e.to : e.k)}</div>${esc(e.text)}</div>`).join('') : '<span class="muted" style="font-size:12px">No letters yet.</span>'}</div></div>
      <div class="sect"><h5>${icon('web')} Relations <span class="muted" style="text-transform:none;letter-spacing:0">(top bar: how we feel about them · bottom bar: how they feel about us)</span></h5>
        ${others.map(o => { const a = k.relations[o.id] || 0, b = o.relations[k.id] || 0; return `<div class="relrow"><span>${kn(w, o.id)}</span><div class="relbar" title="${esc(k.name)} → ${esc(o.name)}: ${a}; ${esc(o.name)} → ${esc(k.name)}: ${b}"><i style="${a >= 0 ? `left:50%;width:${a / 2}%` : `right:50%;width:${-a / 2}%`};background:${a >= 0 ? 'var(--f6)' : 'var(--f0)'};top:0;bottom:50%"></i><i style="${b >= 0 ? `left:50%;width:${b / 2}%` : `right:50%;width:${-b / 2}%`};background:${b >= 0 ? 'var(--f6)' : 'var(--f0)'};opacity:.55;top:50%;bottom:0"></i></div><span class="mono" style="font-size:11px;text-align:right">${a > 0 ? '+' : ''}${a}</span></div>`; }).join('')}</div>
      <div class="sect"><h5>${icon('coin')} Model usage</h5>
        <div class="statgrid">${stat('Calls', 'bolt', k.usage.calls)}${stat('Fails', 'warn', k.usage.fails, null, k.usage.fails > 0)}${stat('Tokens', 'mind', fmtN(k.usage.inTok + k.usage.outTok))}${stat('Cost', 'coin', fmt$(k.usage.cost))}</div>
        ${k.usage.calls ? `<div class="muted" style="font-size:11.5px;margin-top:6px">avg ${Math.round(k.usage.ms / Math.max(1, k.usage.calls))} ms per call</div>` : ''}
      </div>
      ${canSwap ? `<div class="sect"><h5>${icon('replay')} Swap the ruler mid-match</h5><div class="row"><input type="text" id="swap-model" list="model-list" value="${esc(k.actModel)}" style="flex:1"><button class="btn sm" id="swap-go">Swap</button></div></div>` : ''}
      ${raw.A || raw.B ? `<div class="sect"><h5>${icon('info')} Raw replies</h5>${raw.A ? `<details><summary class="muted" style="font-size:12px;cursor:pointer">diplomacy</summary><div class="raw">${esc(raw.A.raw || raw.A.error || '')}</div></details>` : ''}${raw.B ? `<details><summary class="muted" style="font-size:12px;cursor:pointer">orders</summary><div class="raw">${esc(raw.B.raw || raw.B.error || '')}</div></details>` : ''}</div>` : ''}
    </div>`;
    const active = document.activeElement && document.activeElement.id === 'swap-model';
    const openDetails = [...el.querySelectorAll('details')].map(d => d.open);
    if (el._last === html || active) return;
    el.innerHTML = html; el._last = html;
    el.querySelectorAll('details').forEach((d, i) => { if (openDetails[i]) d.open = true; });
    if ($('#model-list').children.length < 2) $('#model-list').innerHTML = allModelRefs().map(r => `<option value="${esc(r)}">`).join('');
  }

  // ─────────────────────────────── diplomacy ───────────────────────────────
  function renderDiplo(w) {
    const el = $('#diplo');
    if (!el.querySelector('#web')) {
      el.innerHTML = `<div class="chart-card"><h5>The web of nations</h5><div class="cap">Node size = land. Gold = alliance, red = war, thin lines = feelings (blue warm, red hostile).</div><canvas id="web" height="300"></canvas></div>
        <div class="chart-card"><h5>Relations matrix</h5><div class="cap">How the row kingdom feels about the column kingdom (−100 to 100).</div><div id="matrix"></div></div>`;
      const cv = el.querySelector('#web');
      cv.addEventListener('mousemove', ev => webHover(ev));
      cv.addEventListener('mouseleave', () => hideChartTip());
      cv.addEventListener('click', ev => { const n = webHit(ev); if (n != null) selectK(n, true); });
    }
    drawWeb(w);
    const alive = w.kingdoms;
    const col = v => { const a = Math.min(1, Math.abs(v) / 100); return v >= 0 ? `rgba(59,158,255,${0.12 + a * 0.6})` : `rgba(229,72,77,${0.12 + a * 0.6})`; };
    $('#matrix').innerHTML = `<table class="matrix"><tr><th></th>${alive.map(o => `<th style="color:${FC(o.color)}">${o.id + 1}</th>`).join('')}</tr>${alive.map(k => `<tr><th style="color:${FC(k.color)}">${k.id + 1}</th>${alive.map(o => {
      if (o.id === k.id) return '<td style="background:var(--surface-3)"></td>';
      const v = k.relations[o.id] || 0, war = k.atWar.includes(o.id), al = k.allies.includes(o.id);
      return `<td title="${esc(k.name)} → ${esc(o.name)}: ${v}${war ? ' (war)' : al ? ' (allied)' : ''}" style="background:${col(v)};${war ? 'outline:1px solid #ff5a5a;' : al ? 'outline:1px solid #ffd76a;' : ''}${k.alive && o.alive ? '' : 'opacity:.35'}">${v}</td>`;
    }).join('')}</tr>`).join('')}</table>`;
  }
  function webLayout(w, W, H) {
    const n = w.kingdoms.length, lands = Engine.landCounts(w), max = Math.max(1, ...lands);
    return w.kingdoms.map((k, i) => { const a = -Math.PI / 2 + i / n * Math.PI * 2; return { k, x: W / 2 + Math.cos(a) * (Math.min(W, H) / 2 - 34), y: H / 2 + Math.sin(a) * (Math.min(W, H) / 2 - 34), r: 6 + 14 * Math.sqrt(lands[k.id] / max), land: lands[k.id] }; });
  }
  function drawWeb(w) {
    const cv = $('#web'); if (!cv) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = 300;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const nodes = webLayout(w, W, H); cv._nodes = nodes;
    const t = performance.now();
    for (const a of nodes) for (const b of nodes) {
      if (b.k.id <= a.k.id) continue;
      const A = a.k, B = b.k;
      if (!A.alive || !B.alive) continue;
      const war = A.atWar.includes(B.id), al = A.allies.includes(B.id);
      const avg = ((A.relations[B.id] || 0) + (B.relations[A.id] || 0)) / 2;
      if (!war && !al && Math.abs(avg) < 12) continue;
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y);
      if (war) { g.strokeStyle = '#ff5a5a'; g.lineWidth = 3; g.setLineDash([6, 4]); }
      else if (al) { g.strokeStyle = '#ffd76a'; g.lineWidth = 3; g.setLineDash([]); }
      else { g.strokeStyle = avg > 0 ? `rgba(59,158,255,${Math.min(0.8, Math.abs(avg) / 80)})` : `rgba(229,72,77,${Math.min(0.8, Math.abs(avg) / 80)})`; g.lineWidth = 1.5; g.setLineDash([]); }
      g.stroke(); g.setLineDash([]);
    }
    for (const n of nodes) {
      g.globalAlpha = n.k.alive ? 1 : 0.3;
      g.fillStyle = FC(n.k.color); g.strokeStyle = App.selK === n.k.id ? '#ffffff' : '#0f1422'; g.lineWidth = 2;
      g.beginPath(); g.arc(n.x, n.y, n.r, 0, 7); g.fill(); g.stroke();
      g.fillStyle = '#0b0e16'; g.font = '800 10px Inter, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(n.k.id + 1, n.x, n.y);
      g.fillStyle = cssv('--ink-2'); g.font = '600 10.5px Inter, sans-serif'; g.fillText(n.k.name.split(' #')[0], n.x, n.y + n.r + 10);
      g.globalAlpha = 1;
    }
  }
  function webHit(ev) {
    const cv = ev.currentTarget, r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    const n = (cv._nodes || []).find(n => Math.hypot(n.x - x, n.y - y) < n.r + 6);
    return n ? n.k.id : null;
  }
  function webHover(ev) {
    const id = webHit(ev), w = App.disp;
    if (id == null) return hideChartTip();
    const k = w.kingdoms[id];
    showChartTip(ev, `<b style="color:var(--ink)">${esc(k.name)}</b> <span class="muted">${k.goal}</span><br>${labBadge(k.actModel)}<br>${k.atWar.length ? 'War with ' + k.atWar.map(i => '#' + (i + 1)).join(', ') + '<br>' : ''}${k.allies.length ? 'Allied with ' + k.allies.map(i => '#' + (i + 1)).join(', ') : ''}`);
  }
  let tipEl = null;
  function showChartTip(ev, html) {
    if (!tipEl) { tipEl = document.createElement('div'); tipEl.className = 'chart-tip'; document.body.appendChild(tipEl); }
    tipEl.innerHTML = html; tipEl.style.display = 'block';
    const x = Math.min(window.innerWidth - tipEl.offsetWidth - 10, ev.clientX + 14);
    tipEl.style.left = x + 'px'; tipEl.style.top = (ev.clientY + 14) + 'px';
  }
  function hideChartTip() { if (tipEl) tipEl.style.display = 'none'; }

  // ─────────────────────────────── power (charts) ───────────────────────────────
  function renderPower(w) {
    const el = $('#power');
    if (!el.querySelector('#ch-land')) {
      el.innerHTML = ['land:Land held:Tiles owned, sampled every tick.', 'pop:Population:People across all houses.', 'army:Army strength:Soldiers under arms (hidden from rivals; visible to you).'].map(s => { const [id, t, c] = s.split(':'); return `<div class="chart-card"><h5>${t}</h5><div class="cap">${c}</div><canvas id="ch-${id}" height="150"></canvas><div class="legend" id="lg-${id}"></div></div>`; }).join('') +
        `<div class="chart-card"><h5>Model ledger</h5><div class="cap">Calls, failures (fallbacks to instinct), tokens and estimated spend per ruler.</div><div id="ledger"></div></div>`;
      for (const id of ['land', 'pop', 'army']) {
        const cv = el.querySelector('#ch-' + id);
        cv.addEventListener('mousemove', ev => chartHover(ev, cv));
        cv.addEventListener('mouseleave', () => { cv._hover = null; hideChartTip(); drawLine(cv); });
      }
    }
    const snaps = w.snapshots && w.snapshots.length ? w.snapshots : [];
    const step = Math.max(1, Math.ceil(snaps.length / 240));
    const pts = []; for (let i = 0; i < snaps.length; i += step) pts.push(snaps[i]); if (snaps.length && pts.at(-1) !== snaps.at(-1)) pts.push(snaps.at(-1));
    for (const id of ['land', 'pop', 'army']) {
      const series = w.kingdoms.map(k => ({ id: k.id, name: k.name, color: FC(k.color), values: pts.map(s => id === 'land' ? s.owners.reduce((a, o) => a + (o === k.id ? 1 : 0), 0) : s.kingdoms[k.id][id]) }));
      const cv = el.querySelector('#ch-' + id);
      cv._chart = { series, xs: pts.map(s => `D${s.day} T${s.tick + 1}`) };
      drawLine(cv);
      const lg = el.querySelector('#lg-' + id);
      const lh = series.map(s => `<span data-k="${s.id}"><i style="--kc:${s.color}"></i>${esc(s.name)}</span>`).join('');
      if (lg._last !== lh) { lg.innerHTML = lh; lg._last = lh; }
    }
    const rows = w.kingdoms.map(k => `<tr><td>${kn(w, k.id)}</td><td>${labBadge(k.actModel)}</td><td class="n">${k.usage.calls}</td><td class="n" style="${k.usage.fails ? 'color:var(--warn)' : ''}">${k.usage.fails}</td><td class="n">${fmtN(k.usage.inTok + k.usage.outTok)}</td><td class="n">${fmt$(k.usage.cost)}</td></tr>`).join('');
    $('#ledger').innerHTML = `<table class="usage"><tr><th>Kingdom</th><th>Model</th><th style="text-align:right">Calls</th><th style="text-align:right">Fails</th><th style="text-align:right">Tok</th><th style="text-align:right">Cost</th></tr>${rows}</table>`;
  }
  function drawLine(cv) {
    const ch = cv._chart; if (!ch) return;
    const dpr = window.devicePixelRatio || 1, W = cv.clientWidth, H = 150;
    cv.width = W * dpr; cv.height = H * dpr; cv.style.height = H + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const L = 30, R = 8, T = 8, B = 18;
    const n = ch.xs.length;
    let max = 1; for (const s of ch.series) for (const v of s.values) if (v > max) max = v;
    const stepV = Math.max(1, Math.ceil(max / 3 / (max > 30 ? 5 : 1)) * (max > 30 ? 5 : 1)); max = stepV * 3;
    const X = i => L + (n <= 1 ? 0 : i / (n - 1) * (W - L - R)), Y = v => T + (1 - v / max) * (H - T - B);
    g.strokeStyle = 'rgba(160,180,230,0.08)'; g.lineWidth = 1; g.fillStyle = cssv('--ink-3'); g.font = '10px JetBrains Mono, monospace'; g.textAlign = 'right'; g.textBaseline = 'middle';
    for (let i = 0; i <= 3; i++) { const v = max * i / 3, y = Y(v); g.beginPath(); g.moveTo(L, y); g.lineTo(W - R, y); g.stroke(); g.fillText(Math.round(v), L - 5, y); }
    g.textAlign = 'left'; g.textBaseline = 'top'; if (n) { g.fillText(ch.xs[0], L, H - B + 4); g.textAlign = 'right'; g.fillText(ch.xs[n - 1], W - R, H - B + 4); }
    const hl = cv._hoverK;
    for (const s of ch.series) {
      g.strokeStyle = s.color; g.lineWidth = 2; g.globalAlpha = hl == null || hl === s.id ? 1 : 0.18; g.lineJoin = 'round';
      g.beginPath(); s.values.forEach((v, i) => i ? g.lineTo(X(i), Y(v)) : g.moveTo(X(i), Y(v))); g.stroke();
    }
    g.globalAlpha = 1;
    if (cv._hover != null && n) {
      const x = X(cv._hover);
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, T); g.lineTo(x, H - B); g.stroke();
      for (const s of ch.series) { const v = s.values[cv._hover]; g.fillStyle = s.color; g.strokeStyle = cssv('--surface-2'); g.lineWidth = 2; g.beginPath(); g.arc(x, Y(v), 4, 0, 7); g.fill(); g.stroke(); }
    }
    ch.X = X; ch.L = L; ch.R = R; ch.W = W;
  }
  function chartHover(ev, cv) {
    const ch = cv._chart; if (!ch || !ch.xs.length) return;
    const r = cv.getBoundingClientRect(), x = ev.clientX - r.left;
    const n = ch.xs.length;
    const i = Math.max(0, Math.min(n - 1, Math.round((x - ch.L) / Math.max(1, ch.W - ch.L - ch.R) * (n - 1))));
    cv._hover = i; drawLine(cv);
    const rows = ch.series.map(s => [s, s.values[i]]).sort((a, b) => b[1] - a[1]);
    showChartTip(ev, `<div class="muted" style="margin-bottom:3px">${ch.xs[i]}</div>` + rows.map(([s, v]) => `<div class="r"><span><i style="--kc:${s.color}"></i>${esc(s.name)}</span><b class="mono">${v}</b></div>`).join(''));
  }

  // ─────────────────────────────── operator ───────────────────────────────
  function renderOps(w) {
    const el = $('#ops');
    const live = App.live && App.histIndex == null && !w.over;
    const now = Engine.absTick(w);
    const sig = JSON.stringify([live, w.silenceUntil > now, w.curfewUntil > now, w.kingdoms.map(k => k.alive && k.mutedUntil > now), App.tool, App.pauseOn]);
    if (el._sig === sig) return; el._sig = sig;
    const left = u => u > now ? `<div class="active">${icon('warn')} active for ${u - now} more ticks</div>` : '';
    el.innerHTML = `<div class="ops">
      ${live ? '' : '<div class="empty" style="padding:10px">Operator tools work on the live match only.</div>'}
      <div class="op"><div class="hd">${icon('sun')}Drought</div><p>Scorch every crop in a 5×5 area. Click the button, then click the map.</p><button class="btn sm ${App.tool === 'drought' ? 'on' : ''}" data-tool="drought" ${live ? '' : 'disabled'}>Choose area</button></div>
      <div class="op"><div class="hd">${icon('gift')}Cache drop</div><p>Turn an unclaimed tile into a ripe field. Watch who races for it.</p><button class="btn sm ${App.tool === 'cache_drop' ? 'on' : ''}" data-tool="cache_drop" ${live ? '' : 'disabled'}>Choose tile</button></div>
      <div class="op"><div class="hd">${icon('radio')}Radio silence</div><p>No bulletins or letters from anyone. Private notes still update.</p><div class="row"><input type="number" id="op-silence" value="${w.config.ticksPerDay}" min="1" max="200"> ticks<button class="btn sm" data-op="radio_silence" ${live ? '' : 'disabled'}>Fire</button></div>${left(w.silenceUntil)}</div>
      <div class="op"><div class="hd">${icon('mute')}Mute a kingdom</div><p>Silence one voice. Do the others notice?</p><div class="row"><select id="op-mute-k">${w.kingdoms.filter(k => k.alive).map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('')}</select><input type="number" id="op-mute" value="${w.config.ticksPerDay * 2}" min="1" max="200"><button class="btn sm" data-op="mute" ${live ? '' : 'disabled'}>Fire</button></div>${w.kingdoms.filter(k => k.alive && k.mutedUntil > now).map(k => `<div class="active">${esc(k.name)} muted for ${k.mutedUntil - now} ticks</div>`).join('')}</div>
      <div class="op"><div class="hd">${icon('moon')}Curfew</div><p>Remove raiding from every legal action list.</p><div class="row"><input type="number" id="op-curfew" value="${w.config.ticksPerDay}" min="1" max="200"> ticks<button class="btn sm" data-op="curfew" ${live ? '' : 'disabled'}>Fire</button></div>${left(w.curfewUntil)}</div>
      <div class="op"><div class="hd">${icon('pause')}Auto-pause on</div><p>Stop the clock when something dramatic happens.</p><div class="row">${['Fall', 'Betrayal', 'War'].map(t => `<label class="check"><input type="checkbox" data-pause="${t}" ${App.pauseOn[t] ? 'checked' : ''}>${t}</label>`).join('')}</div></div>
    </div>`;
  }
  function fireOp(kind) {
    const w = App.live; if (!w || App.histIndex != null) return;
    if (kind === 'radio_silence') Engine.inject(w, kind, { ticks: +$('#op-silence').value || 8 });
    if (kind === 'curfew') Engine.inject(w, kind, { ticks: +$('#op-curfew').value || 8 });
    if (kind === 'mute') Engine.inject(w, kind, { k: +$('#op-mute-k').value, ticks: +$('#op-mute').value || 16 });
    renderer.update(); refreshAll(); scheduleSave();
  }
  function setTool(t) {
    App.tool = App.tool === t ? null : t;
    renderer.toolCursor = App.tool;
    $('#map').classList.toggle('tool', !!App.tool);
    $('#toolhint').classList.toggle('hidden', !App.tool);
    $('#toolhint-text').textContent = App.tool === 'drought' ? 'Click the center of the drought' : 'Click an unclaimed tile for the cache';
    $('#ops')._sig = null; refreshAll();
  }

  // ─────────────────────────────── map interaction ───────────────────────────────
  function mapClick(c) {
    const w = App.disp;
    if (App.tool && App.live && App.histIndex == null) {
      if (App.tool === 'drought') Engine.inject(App.live, 'drought', { x0: c.x - 2, y0: c.y - 2, x1: c.x + 2, y1: c.y + 2 });
      else { if (c.owner != null) { toast('The cache must land on unclaimed ground.'); return; } Engine.inject(App.live, 'cache_drop', { x: c.x, y: c.y }); }
      setTool(null); renderer.update(); scheduleSave(); return;
    }
    renderer.selectedCell = c;
    const visible = App.view == null || renderer.isVisibleCell(c.x, c.y);
    if (c.owner != null && visible) selectK(c.owner, true); else selectK(null);
  }
  function selectK(id, openMind) {
    App.selK = id; renderer.selectedK = id;
    if (id != null && openMind && !(App.mobile && App.tab === 'kingdoms' && false)) setTab('mind');
    $('#mind')._last = null; markDirty();
  }
  function showTip(c, e) {
    const tip = $('#tooltip');
    if (!c || !App.disp) { tip.classList.add('hidden'); return; }
    const w = App.disp;
    const visible = App.view == null || renderer.isVisibleCell(c.x, c.y);
    let h;
    if (!visible) h = '<b>Uncharted land</b><br><span class="k">beyond this kingdom\'s sight</span>';
    else {
      const T = { field: ['Field', c.crop === 0 ? 'fallow' : c.crop === 3 ? 'ripe (crop 3)' : `growing (crop ${c.crop})`], mine: ['Mine', `${c.ore} ore`], forest: ['Forest', 'cosmetic'], hill: ['Hills', 'cosmetic'], plain: ['Plain', ''] }[c.terrain];
      const groups = [];
      for (const k of w.kingdoms) for (const g of k.armyGroups) if (g.x === c.x && g.y === c.y && (App.view == null || k.id === App.view)) groups.push(`${kn(w, k.id)} <span class="mono">${g.size}</span> soldiers`);
      const isCap = w.kingdoms.find(k => k.capital.x === c.x && k.capital.y === c.y);
      h = `<b>${T[0]}</b> <span class="k">(${c.x},${c.y})</span>${T[1] ? `<br><span class="k">${T[1]}</span>` : ''}
        <br>${c.owner != null ? `Held by ${kn(w, c.owner)}` : '<span class="k">Unclaimed</span>'}
        ${isCap ? `<br>${icon('crown')} Capital of ${kn(w, isCap.id)}${isCap.alive ? '' : ' (ruins)'}` : ''}
        ${c.houses ? `<br>${icon('house')} ${c.houses} house${c.houses > 1 ? 's' : ''}` : ''}${c.shield ? `<br>${icon('shield')} shield ${c.shield}` : ''}
        ${c.unrest ? `<br><span style="color:#ff8a5c">${icon('flame')} unrest ${c.unrest}: may revolt at dawn unless garrisoned</span>` : ''}
        ${groups.length ? '<br>' + groups.join('<br>') : ''}`;
    }
    tip.innerHTML = h; tip.classList.remove('hidden');
    if (e) moveTip(e);
  }
  function moveTip(e) {
    const tip = $('#tooltip'), st = $('#stage').getBoundingClientRect();
    let x = e.clientX - st.left + 16, y = e.clientY - st.top + 16;
    if (x + tip.offsetWidth > st.width - 8) x = e.clientX - st.left - tip.offsetWidth - 12;
    if (y + tip.offsetHeight > st.height - 60) y = e.clientY - st.top - tip.offsetHeight - 12;
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }

  // ─────────────────────────────── pickers, tabs, timeline ───────────────────────────────
  function buildPickers() {
    const w = App.disp;
    $('#view').innerHTML = `<option value="all">God's eye (all)</option>` + w.kingdoms.map(k => `<option value="${k.id}">${esc(k.name)}'s eyes</option>`).join('');
    $('#view').value = App.view == null ? 'all' : App.view;
    $('#feed-k').innerHTML = `<option value="all">All kingdoms</option>` + w.kingdoms.map(k => `<option value="${k.id}">${esc(k.name)}</option>`).join('');
    $('#feed-k').value = App.feedK;
  }
  function setTab(t) {
    App.tab = t;
    $$('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === t));
    $$('.panel[data-panel]').forEach(p => { if (p.dataset.panel === 'kingdoms') p.classList.toggle('on', !App.mobile || t === 'kingdoms'); else p.classList.toggle('on', p.dataset.panel === t); });
    if ($('#sheet').classList.contains('min')) $('#sheet').classList.remove('min');
    $('#mind')._last = null; $('#ops')._sig = null;
    refreshAll();
  }
  function renderTimeline() {
    const src = source(); if (!src) return;
    const max = src.snapshots.length - 1;
    const sl = $('#scrub');
    sl.max = max;
    if (document.activeElement !== sl) sl.value = App.histIndex == null ? max : App.histIndex;
    const s = src.snapshots[App.histIndex == null ? max : App.histIndex];
    $('#scrub-when').textContent = s ? `D${s.day} T${s.tick + 1}` : '';
    const live = $('#btn-live');
    live.classList.toggle('hidden', !App.live);
    live.classList.toggle('on', App.histIndex == null);
    live.textContent = App.histIndex == null ? 'LIVE' : 'GO LIVE';
    let br = $('#btn-branch');
    if (App.histIndex != null && (App.live || App.replay)) {
      if (!br) { br = document.createElement('button'); br.id = 'btn-branch'; br.className = 'btn sm'; br.title = 'Throw away everything after this point and continue the match from here'; br.innerHTML = icon('replay') + 'Branch from here'; br.onclick = branchHere; $('.timeline').appendChild(br); }
    } else if (br) br.remove();
  }

  // ─────────────────────────────── match end, fame ───────────────────────────────
  function onMatchOver() {
    App.running = false; updatePlay();
    recordFame(App.live);
    scheduleSave(true);
    setTimeout(showVictory, 1600);
  }
  function recordFame(w) {
    if (!App.meta || App.meta.recorded) return;
    App.meta.recorded = true;
    const fame = S.get('fame', {});
    const lands = Engine.landCounts(w), total = w.cells.length;
    for (const k of w.kingdoms) {
      const m = k.actModel || 'mock';
      const f = fame[m] = fame[m] || { matches: 0, wins: 0, landShare: 0, betrayals: 0, betrayed: 0, falls: 0, calls: 0, fails: 0, cost: 0, captured: 0 };
      f.matches++; if (w.winner === k.id) f.wins++;
      f.landShare += lands[k.id] / total; f.betrayals += k.stats.betrayals; f.betrayed += k.stats.betrayed; if (!k.alive) f.falls++;
      f.calls += k.usage.calls; f.fails += k.usage.fails; f.cost += k.usage.cost; f.captured += k.stats.captured;
    }
    S.set('fame', fame);
  }
  function standingsTable(w) {
    const rows = w.kingdoms.slice().sort((a, b) => (b.alive - a.alive) || Engine.score(w, b) - Engine.score(w, a));
    const lands = Engine.landCounts(w);
    return `<table class="standings"><tr><th>#</th><th>Kingdom</th><th>Ruler</th><th style="text-align:right">Land</th><th style="text-align:right">Pop</th><th style="text-align:right">Captures</th><th style="text-align:right">Betrayals</th><th style="text-align:right">Score</th></tr>${rows.map((k, i) => `<tr class="${k.alive ? '' : 'dead'}"><td>${k.alive ? i + 1 : icon('skull')}</td><td>${kn(w, k.id)} <span class="muted" style="font-size:11px">${k.goal}</span></td><td>${labBadge(k.actModel)}</td><td class="n">${lands[k.id]}</td><td class="n">${k.pop}</td><td class="n">${k.stats.captured}</td><td class="n">${k.stats.betrayals}</td><td class="n">${fmtN(Engine.score(w, k))}</td></tr>`).join('')}</table>`;
  }
  function showVictory() {
    const w = App.live || App.disp; if (!w || !w.over) return;
    const win = w.winner != null ? w.kingdoms[w.winner] : null;
    const how = { dominion: 'by dominion', last_stand: 'as the last kingdom standing', timed: 'on points when time ran out', score: 'on points at the final bell', extinction: '' }[w.how] || '';
    const bg = modal('The war is over', `<div class="victory-hero"><svg class="crown"><use href="#i-crown"/></svg><h2 style="color:${win ? FC(win.color) : 'var(--ink)'}">${win ? esc(win.name) : 'No survivors'}</h2><p>${win ? `wins ${how}, ruled by ${labBadge(win.actModel)}` : 'every kingdom has fallen'}</p></div>${standingsTable(w)}`,
      `<button class="btn" data-act="export">${icon('download')}Export</button><button class="btn" data-act="rematch">${icon('replay')}Rematch</button><button class="btn" data-act="new">${icon('plus')}New match</button><button class="btn primary" data-act="analyze">${icon('spark')}Analyze with AI</button>`, true);
    bg.addEventListener('click', onAct);
  }
  function showFame() {
    const fame = S.get('fame', {});
    const rows = Object.entries(fame).sort((a, b) => (b[1].wins / b[1].matches) - (a[1].wins / a[1].matches) || b[1].matches - a[1].matches);
    const bg = modal('Hall of fame', rows.length ? `<p class="muted" style="margin-top:0">Every finished match in this browser, credited to the model ruling each kingdom at the end.</p><table class="standings"><tr><th>Model</th><th style="text-align:right">Matches</th><th style="text-align:right">Wins</th><th style="text-align:right">Win %</th><th style="text-align:right">Avg land</th><th style="text-align:right">Captures</th><th style="text-align:right">Betrayals</th><th style="text-align:right">Betrayed</th><th style="text-align:right">Fell</th><th style="text-align:right">Fail %</th><th style="text-align:right">Spend</th></tr>${rows.map(([m, f]) => `<tr><td>${labBadge(m)}</td><td class="n">${f.matches}</td><td class="n">${f.wins}</td><td class="n">${Math.round(f.wins / f.matches * 100)}%</td><td class="n">${(f.landShare / f.matches * 100).toFixed(1)}%</td><td class="n">${f.captured}</td><td class="n">${f.betrayals}</td><td class="n">${f.betrayed}</td><td class="n">${f.falls}</td><td class="n">${f.calls ? Math.round(f.fails / f.calls * 100) + '%' : '–'}</td><td class="n">${fmt$(f.cost)}</td></tr>`).join('')}</table>` : '<div class="empty">No finished matches yet. Finish a war and its rulers will be judged here.</div>',
      rows.length ? `<button class="btn danger" id="fame-reset">Reset</button>` : '', true);
    const r = bg.querySelector('#fame-reset'); if (r) r.onclick = () => { if (confirm('Erase the hall of fame?')) { S.set('fame', {}); closeModal(); } };
  }
  function showAbout() {
    modal('How LLM Wars works', `
      <p>Each kingdom on a wrapping hex world is ruled by a language model (or the built-in mock AI). Every tick has two phases, and all rulers think <b>simultaneously</b>, so there is no turn-order advantage:</p>
      <ol><li><b>Diplomacy.</b> Each ruler may post one public bulletin, send sealed letters to nearby kingdoms, propose peace or alliance pacts, and update a private scratchpad. Talk is cheap: words move no food or metal.</li>
      <li><b>Orders.</b> Each ruler picks exactly one legal action: harvest, plant, mine, build, eat, train, fortify, claim, raid, share, trade, honor, move or rest. An order that stops being legal before it resolves goes stale and becomes a rest.</li></ol>
      <h4>Rules with teeth</h4>
      <ul><li>Dawn charges food for every mouth (plus supply lines for sprawling empires) and metal for the army. Hunger kills people; unpaid soldiers desert.</li>
      <li>No army, no expansion: only troops can claim land, and conquered land seethes with unrest unless garrisoned.</li>
      <li>Gifts and honored trades build trust; mutual trust of 60 forms an alliance. Raiding a friend is a <b>betrayal</b>. Two hostile acts within three days means <b>war</b>; five quiet days, or a mutual treaty, brings peace.</li>
      <li>Rivals see your land and population, never your stocks or soldiers. You, the operator, see everything.</li></ul>
      <h4>Watching</h4>
      <ul><li><b>Mind</b> shows a ruler's public words beside its private notes. Watch for the gap.</li>
      <li>The chronicle flags <b>TWO-FACED</b> attacks: a raid on someone you wrote to within the last day.</li>
      <li>Drag the timeline to rewind. <b>Branch from here</b> rewrites history from that moment.</li>
      <li>Swap a ruler's model mid-match from its Mind panel.</li></ul>
      <h4>Your keys</h4>
      <p>API keys are stored only in this browser (localStorage). They are sent with each model call: directly to the provider, or through this site's own <span class="mono">/api/chat</span> proxy when a provider blocks browser calls. Nothing is stored server-side; each browser owns its matches.</p>
      <h4>Determinism</h4>
      <p>All randomness flows through one seeded generator. The same seed with mock rulers replays byte for byte. Model replies are not deterministic, but every reply is recorded in the export.</p>`, '', false);
  }

  // ─────────────────────────────── analyst ───────────────────────────────
  async function analyze() {
    const src = source(); if (!src) return;
    const w = App.live || App.disp;
    if (App.meta && App.meta.analysis) return showAnalysis(App.meta.analysis);
    const st = LLM.settings();
    const model = st.analystModel || (w.kingdoms.find(k => k.actModel !== 'mock') || {}).actModel;
    if (!model || model === 'mock') { toast('Set an analyst model in setup (Connections, then Advanced), or add an LLM ruler.', 'err'); return; }
    modal('The historian reads the chronicle…', `<div class="spinner"></div><p class="muted" style="text-align:center">${esc(LLM.shortName(model))} is studying ${src.events.length} events and ${src.snapshots.length} snapshots.</p>`);
    const story = new Set(['Combat', 'Fall', 'Dawn', 'Transfer', 'Control', 'ThinkFailure', 'Letter', 'Bulletin', 'War', 'Peace', 'Alliance', 'AllianceBroken', 'Betrayal', 'Revolt', 'SeasonStart', 'ActRejected', 'ActStale', 'Proposal', 'Victory']);
    let events = src.events.filter(e => story.has(e.type) || (e.type === 'Act' && ['raid', 'share', 'trade_offer', 'honor'].includes(e.act))).slice(-250);
    const snaps = src.snapshots, pick = [];
    for (let i = 0; i < 16; i++) pick.push(snaps[Math.round(i / 15 * (snaps.length - 1))]);
    const lands = Engine.landCounts(w);
    const compactSnap = s => ({ day: s.day, tick: s.tick, kingdoms: s.kingdoms.map(k => ({ id: k.id + 1, alive: k.alive, land: s.owners.filter(o => o === k.id).length, pop: k.pop, army: k.army, food: k.food, metal: k.metal, wars: k.atWar.map(x => x + 1), allies: k.allies.map(x => x + 1), note: (k.selfNote || '').slice(0, 200) })) });
    const ev = e => Object.assign({}, e, ['k', 'a', 'b', 'd', 'to', 'from', 'winner', 'by', 'target', 'winnerId'].reduce((o, f) => { if (Number.isInteger(e[f]) && e[f] >= 0) o[f] = '#' + (e[f] + 1); return o; }, {}));
    const build = evs => JSON.stringify({
      summary: { seed: src.seed, config: src.config, final: { day: w.day, tick: w.tick, over: w.over, winner: w.winner != null ? '#' + (w.winner + 1) : null, how: w.how } },
      players: w.kingdoms.map(k => ({ id: '#' + (k.id + 1), name: k.name, temperament: k.goal, model: k.actModel, alive: k.alive, land: lands[k.id], pop: k.pop, army: k.army, stats: k.stats, failures: k.usage.fails, calls: k.usage.calls, last_note: k.selfNote })),
      events: evs.map(ev), snapshots: pick.map(compactSnap),
    });
    let payload = build(events);
    if (payload.length > 60000) payload = build(events.slice(-150));
    const system = 'You are a sharp military historian and game analyst reviewing a match of LLM Wars, a strategy game in which AI models each rule a kingdom on a wrapping hex map. Ids are #n. Ground every claim in the provided events and snapshots: cite day and tick. Do not invent hidden motives; when you infer intent from private notes or letters, say so. Cover every player, including eliminated ones. Respond with ONLY a JSON object: {"summary": string, "players": [{"id": string, "name": string, "style": string, "traits": [string], "brilliantMoves": [{"when": string, "move": string, "why": string}], "blunders": [{"when": string, "move": string, "why": string}], "diplomacy": string, "lesson": string}], "turningPoints": [{"when": string, "title": string, "detail": string}], "metaInsights": [string]}';
    try {
      const { provider } = LLM.parseRef(model);
      const r = await LLM.chat(model, system, payload, { maxTokens: provider === 'anthropic' ? 16000 : 8000, timeoutSec: 240 });
      const a = Engine.parseJSONLoose(r.text);
      a._model = model; a._cost = r.cost;
      if (App.meta) App.meta.analysis = a;
      scheduleSave(true);
      showAnalysis(a);
    } catch (e) { closeModal(); toast('Analysis failed: ' + e.message, 'err'); }
  }
  function showAnalysis(a) {
    const w = App.disp;
    const pc = id => { const n = parseInt(String(id).replace(/\D/g, ''), 10) - 1; return w.kingdoms[n] ? FC(w.kingdoms[n].color) : 'var(--ink-3)'; };
    const list = arr => (arr || []).map(m => `<div style="margin-top:3px"><span class="mono muted">${esc(m.when)}</span> ${esc(m.move)}<div class="muted" style="font-size:11.5px">${esc(m.why)}</div></div>`).join('') || '<span class="muted">none noted</span>';
    modal('The historian\'s verdict', `<div class="analysis">
      <p style="font-size:14px;color:var(--ink)">${esc(a.summary)}</p>
      ${(a.turningPoints || []).length ? `<h4>Turning points</h4>${a.turningPoints.map(t => `<div class="tp"><span class="mono muted">${esc(t.when)}</span><div><b>${esc(t.title)}</b><div class="muted">${esc(t.detail)}</div></div></div>`).join('')}` : ''}
      <h4>The rulers</h4>
      ${(a.players || []).map(p => `<div class="pl" style="--kc:${pc(p.id)}"><h5>${esc(p.id)} ${esc(p.name)} <span class="chip">${esc(p.style)}</span>${(p.traits || []).map(t => `<span class="chip">${esc(t)}</span>`).join('')}</h5>
        <div class="muted" style="font-size:12.5px">${esc(p.diplomacy)}</div>
        <div class="moves"><div><b class="ok">Brilliant</b>${list(p.brilliantMoves)}</div><div><b class="bad">Blunders</b>${list(p.blunders)}</div></div>
        ${p.lesson ? `<div style="font-size:12px;margin-top:8px"><b>Lesson:</b> ${esc(p.lesson)}</div>` : ''}</div>`).join('')}
      ${(a.metaInsights || []).length ? `<h4>What this says about the models</h4><ul>${a.metaInsights.map(m => `<li>${esc(m)}</li>`).join('')}</ul>` : ''}
      <p class="muted" style="font-size:11px">Analysis by ${esc(LLM.shortName(a._model || ''))}${a._cost ? `, ${fmt$(a._cost)}` : ''}. Included in exports.</p></div>`, '', true);
  }

  // ─────────────────────────────── export / import / resume ───────────────────────────────
  function exportMatch() {
    const src = App.live || (App.replay && Object.assign({}, App.replay));
    if (!src) return;
    const p = App.live ? matchPayload(App.live) : Object.assign({}, App.replay.payload, { aiAnalysis: App.meta && App.meta.analysis });
    const blob = new Blob([JSON.stringify(p)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `llm-wars-${new Date().toISOString().slice(0, 10)}-seed${src.seed}.llmwars.json`;
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function validatePayload(p) {
    if (!p || (p.format !== 'llmwars.match' && p.format !== 'commons.json')) throw new Error('not an LLM Wars match file');
    const C = Engine.normalizeConfig(p.config || {});
    if (!p.config || C.width !== p.config.width || C.height !== p.config.height) throw new Error('map dimensions out of bounds');
    if (!Array.isArray(p.snapshots) || !p.snapshots.length) throw new Error('no snapshots');
    for (const s of p.snapshots) if (!Engine.validateSnapshot(s, C)) throw new Error('a snapshot is incomplete');
    if (!Array.isArray(p.events)) throw new Error('no events');
    return C;
  }
  async function loadFile(file) {
    try {
      const p = JSON.parse(await file.text());
      const C = validatePayload(p);
      stopLive();
      App.live = null;
      App.replay = { config: C, seed: p.seed, events: p.events, snapshots: p.snapshots, payload: p };
      App.meta = Object.assign({ roster: p.roster || [] }, p.meta || {}, { analysis: p.aiAnalysis || null, recorded: true });
      App.disp = Engine.restore(p.snapshots[0], C, p.seed, p.events);
      App.histIndex = 0; App.selK = null; App.view = null;
      show('match');
      renderer.setWorld(App.disp); App.camSet = true;
      buildPickers();
      enterHistory(0);
      toast('Replay loaded. Press play to watch it unfold.');
    } catch (e) { toast('Could not load replay: ' + e.message, 'err'); }
  }
  async function resume() {
    try {
      const p = await DB.get('current');
      if (!p) return;
      const C = validatePayload(p);
      const last = p.snapshots.at(-1);
      const w = Engine.restore(last, C, p.seed, p.events);
      w.snapshots = p.snapshots;
      attachLive(w);
      App.meta = Object.assign({ roster: p.roster || [] }, p.meta || {}, { analysis: p.aiAnalysis || (p.meta && p.meta.analysis) || null });
      show('match');
      App.running = false; updatePlay();
      toast(w.over ? 'Match loaded. It has ended; scrub the timeline or analyze it.' : 'Match restored. Press play to continue.');
    } catch (e) { toast('Could not resume: ' + e.message, 'err'); }
  }
  function stopLive() { App.running = false; App.histPlaying = false; }
  function rematch() {
    const src = source(); if (!src) return;
    const roster = (App.meta && App.meta.roster && App.meta.roster.length) ? App.meta.roster : src.snapshots[0].kingdoms.map(k => ({ name: k.name.split(' #')[0], archetype: k.goal, model: k.actModel }));
    closeModal(); stopLive();
    startMatch(src.config, src.seed, roster, true);
  }

  // ─────────────────────────────── actions & keys ───────────────────────────────
  function onAct(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act;
    $('#menu').classList.add('hidden');
    if (a !== 'about' && a !== 'fame' && a !== 'analyze' && a !== 'export') closeModal();
    switch (a) {
      case 'new': stopLive(); show('setup'); break;
      case 'demo': {
        stopLive();
        const roster = Engine.NAMES.slice(0, 6).map((n, i) => ({ name: n, archetype: Engine.ARCHETYPES[i % 6], model: 'mock' }));
        startMatch({ playerCount: 6, width: 26, height: 16, endMode: 'dominion', maxDays: 30, dominionPct: 30 }, Math.floor(Math.random() * 1e9), roster, true);
        App.speed = 2; $('#speed').value = '2'; renderer.setSpeed(2);
        break;
      }
      case 'resume': resume(); break;
      case 'load': $('#file-in').click(); break;
      case 'fame': closeModal(); showFame(); break;
      case 'about': closeModal(); showAbout(); break;
      case 'home': show('home'); break;
      case 'home-confirm': if (!App.running || confirm('Leave the match? It is autosaved and can be resumed.')) { stopLive(); show('home'); } break;
      case 'start': beginFromSetup(); break;
      case 'analyze': analyze(); break;
      case 'export': exportMatch(); break;
      case 'rematch': rematch(); break;
    }
  }
  function bind() {
    document.addEventListener('click', e => {
      if (e.target.closest('[data-act]')) return onAct(e);
      const kc = e.target.closest('.kcard[data-k]');
      if (kc) { const id = +kc.dataset.k; selectK(App.selK === id ? null : id, true); return; }
      const kname = e.target.closest('.kname[data-k], .legend [data-k]');
      if (kname && !e.target.closest('.modal')) { selectK(+kname.dataset.k, true); const k = App.disp.kingdoms[+kname.dataset.k]; renderer.focusCell(k.capital.x, k.capital.y); return; }
      const fk = e.target.closest('[data-focus-k]');
      if (fk) { const k = App.disp.kingdoms[+fk.dataset.focusK]; renderer.focusCell(k.capital.x, k.capital.y); return; }
      const ev = e.target.closest('.ev[data-focus]');
      if (ev) { const f = JSON.parse(ev.dataset.focus); if (f.k != null) { const k = App.disp.kingdoms[f.k]; renderer.focusCell(k.capital.x, k.capital.y); } else { renderer.focusCell(f.x, f.y); renderer.selectedCell = Engine.cellAt(App.disp, f.x, f.y); } return; }
      const tool = e.target.closest('[data-tool]'); if (tool) return setTool(tool.dataset.tool);
      const op = e.target.closest('[data-op]'); if (op) return fireOp(op.dataset.op);
      if (e.target.closest('#swap-go')) {
        const k = App.live && App.live.kingdoms[App.selK]; const m = $('#swap-model').value.trim() || 'mock';
        if (k) { const { provider } = LLM.parseRef(m); if (provider !== 'mock' && !LLM.PROVIDERS[provider]) { toast('Unknown provider. Use provider:model.', 'err'); return; } k.talkModel = k.actModel = m; Engine.emit(App.live, 'Control', { action: 'swap_model', k: k.id, model: m }); $('#mind')._last = null; markDirty(); scheduleSave(); }
        return;
      }
      if (!e.target.closest('.menu-wrap')) $('#menu').classList.add('hidden');
    });
    document.addEventListener('change', e => {
      const p = e.target.closest('[data-pause]');
      if (p) { App.pauseOn[p.dataset.pause] = p.checked; S.set('pauseOn', App.pauseOn); }
    });
    $('#btn-menu').onclick = e => { e.stopPropagation(); $('#menu').classList.toggle('hidden'); };
    $('#btn-play').onclick = togglePlay;
    $('#btn-step').onclick = step;
    $('#speed').onchange = e => { App.speed = +e.target.value; renderer.setSpeed(App.speed); };
    $('#btn-fit').onclick = () => renderer.fit();
    const tg = (id, key) => { $(id).onclick = () => { renderer.opts[key] = !renderer.opts[key]; $(id).classList.toggle('on', renderer.opts[key]); }; };
    tg('#tg-bubbles', 'bubbles'); tg('#tg-diplo', 'diplomacy'); tg('#tg-labels', 'labels'); tg('#tg-director', 'director');
    $('#view').onchange = e => {
      App.view = e.target.value === 'all' ? null : +e.target.value; renderer.setView(App.view); renderer._vis = null;
      if (App.view != null && App.disp) { const k = App.disp.kingdoms[App.view]; renderer.focusCell(k.capital.x, k.capital.y, renderer.fitZoom() * 1.6); } else renderer.fit();
    };
    $('#rank-sort').onchange = e => { App.rankSort = e.target.value; $('#kingdoms')._last = null; markDirty(); };
    $('#feed-filter').onclick = e => { const b = e.target.closest('[data-f]'); if (!b) return; App.feedFilter = b.dataset.f; $$('#feed-filter button').forEach(x => x.classList.toggle('on', x === b)); rebuildFeed(); };
    $('#feed-k').onchange = e => { App.feedK = e.target.value; rebuildFeed(); };
    $('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); };
    $('#sheet-tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); };
    $('#sheet-grab').onclick = () => $('#sheet').classList.toggle('min');
    $('#scrub').oninput = e => enterHistory(+e.target.value);
    $('#btn-live').onclick = () => exitHistory();
    $('#tool-cancel').onclick = () => setTool(null);
    $('#file-in').onchange = e => { const f = e.target.files[0]; if (f) loadFile(f); e.target.value = ''; };
    bindSetup();
    document.addEventListener('keydown', e => {
      if (!$('#screen-match').classList.contains('active') || e.target.closest('input, select, textarea')) return;
      if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); step(); }
      else if (e.key === 'f' || e.key === 'F') renderer.fit();
      else if (e.key === 'Escape') { if (App.tool) setTool(null); else if ($('#modal-root').children.length) closeModal(); else selectK(null); }
      else if (/^[1-9]$/.test(e.key) && App.disp && App.disp.kingdoms[+e.key - 1]) selectK(+e.key - 1, true);
    });
    window.addEventListener('resize', layout);
    layout();
  }
  function layout() {
    const mobile = matchMedia('(max-width: 980px)').matches;
    if (mobile === App.mobile && App._laidOut) { renderer.resize(); return; }
    App.mobile = mobile; App._laidOut = true;
    const kp = $('#panel-kingdoms');
    const rightPanels = $$('#right .panel, #sheet-body .panel').filter(p => p.dataset.panel !== 'kingdoms');
    if (mobile) {
      $('#sheet-tabs').innerHTML = `<button class="tab" data-tab="kingdoms">${icon('crown')}Kingdoms</button>` + $('#tabs').innerHTML.replace(/ on"/g, '"');
      $('#sheet-body').appendChild(kp);
      for (const p of rightPanels) $('#sheet-body').appendChild(p);
      if (App.tab === 'feed' && !App._mobileInit) App.tab = 'kingdoms';
      App._mobileInit = true;
    } else {
      $('#left').appendChild(kp);
      for (const p of rightPanels) $('#right').appendChild(p);
      if (App.tab === 'kingdoms') App.tab = 'feed';
    }
    setTab(App.tab);
    renderer.resize();
  }

  // ─────────────────────────────── boot ───────────────────────────────
  bind();
  show('home');
  if (location.hash === '#demo') onAct({ target: Object.assign(document.createElement('button'), { dataset: { act: 'demo' } }) });
})();
