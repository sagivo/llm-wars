/* LLM Wars — the pure game engine. No DOM, no network, fully deterministic for a given seed.
 *
 * The game in one breath: rulers share an island. Every round they first TALK (one public message,
 * up to two private messages, alliance offers) and then MOVE (up to three troop moves). All moves resolve
 * at once: the biggest army in a territory wins and loses as many troops as the runner-up had.
 * Take a rival's capital and you absorb their whole empire. Only force scores: GLORY comes from taking land
 * from other rulers (+1) and storming their capitals (+5). Neutral land earns nothing, and if nobody fights, nobody wins.
 */
(function (root, factory) {
  const E = factory();
  if (typeof module === 'object' && module.exports) module.exports = E;
  else root.Engine = E;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  /*ENGINE-BEGIN*/

  // ───────────────────────────── constants ─────────────────────────────
  const MAX_MOVES = 3;
  const CAPITAL_DEFENSE = 3;
  const CAPITAL_GROWTH = 3;
  const RICH_GROWTH = 2;
  const CAPTURE_GLORY = 1;
  const CAPITAL_GLORY = 5;
  const gloryGoalFor = players => players + 4; // 2 rulers: 6, 4 rulers: 8, 6 rulers: 10
  const MSG_LEN = 220;

  const COLORS = [
    { name: 'Red', hex: '#F25260', dark: '#A8283A' },
    { name: 'Blue', hex: '#3E8BFF', dark: '#1F4FA8' },
    { name: 'Green', hex: '#25B871', dark: '#11734A' },
    { name: 'Gold', hex: '#F7AE2B', dark: '#A86A08' },
    { name: 'Purple', hex: '#A06CF7', dark: '#5E37A8' },
    { name: 'Teal', hex: '#1CB9C8', dark: '#0C6E7A' },
  ];

  const PERSONAS = {
    diplomat: { label: 'Diplomat', blurb: 'Builds alliances and keeps its word.', aggr: 0.35, loyal: 0.95, deceit: 0.05 },
    warlord: { label: 'Warlord', blurb: 'Attacks early, attacks often.', aggr: 0.92, loyal: 0.55, deceit: 0.15 },
    schemer: { label: 'Schemer', blurb: 'Smiles, promises, then stabs.', aggr: 0.62, loyal: 0.15, deceit: 0.95 },
    opportunist: { label: 'Opportunist', blurb: 'Goes wherever the weakness is.', aggr: 0.68, loyal: 0.45, deceit: 0.5 },
    turtle: { label: 'Turtle', blurb: 'Walls up and waits for others to bleed.', aggr: 0.28, loyal: 0.85, deceit: 0.1 },
    wildcard: { label: 'Wildcard', blurb: 'Unpredictable. Possibly unhinged.', aggr: 0.75, loyal: 0.4, deceit: 0.6 },
  };
  const BOT_NAMES = ['Aurora', 'Basilisk', 'Cipher', 'Dynamo', 'Echo', 'Flux'];
  const BOT_PERSONAS = ['diplomat', 'warlord', 'schemer', 'opportunist', 'turtle', 'wildcard'];

  const NAME_A = ['Ash', 'Iron', 'Raven', 'Gold', 'Storm', 'Wolf', 'Thorn', 'Mist', 'Frost', 'Ember', 'Stone', 'Silver', 'Black', 'High', 'Red', 'Elder', 'Moon', 'Sun', 'Salt', 'Oak', 'Glass', 'Bright', 'Dusk', 'Crow', 'Amber', 'Briar', 'Copper', 'Fern'];
  const NAME_B = ['ford', 'hold', 'mere', 'wood', 'fall', 'reach', 'gate', 'haven', 'crest', 'moor', 'vale', 'watch', 'peak', 'shore', 'field', 'march', 'helm', 'rock', 'wick', 'den'];

  // ───────────────────────────── utilities ─────────────────────────────
  function makeRng(seed) {
    let s = seed >>> 0;
    const f = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    f.int = (a, b) => a + Math.floor(f() * (b - a + 1));
    f.pick = arr => arr[Math.floor(f() * arr.length)];
    f.getState = () => s;
    f.setState = v => { s = v >>> 0; };
    return f;
  }
  function hashStr(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
    return h >>> 0;
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const r1 = v => Math.round(v * 10) / 10;

  function clipPoly(poly, f) {
    const out = [];
    for (let k = 0; k < poly.length; k++) {
      const a = poly[k], b = poly[(k + 1) % poly.length];
      const fa = f(a), fb = f(b);
      if (fa <= 0) out.push(a);
      if ((fa <= 0) !== (fb <= 0)) {
        const t = fa / (fa - fb);
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
      }
    }
    return out;
  }
  function voronoiCell(sites, i, W, H) {
    let poly = [[0, 0], [W, 0], [W, H], [0, H]];
    const [xi, yi] = sites[i];
    for (let j = 0; j < sites.length && poly.length; j++) {
      if (j === i) continue;
      const [xj, yj] = sites[j];
      const mx = (xi + xj) / 2, my = (yi + yj) / 2, dx = xj - xi, dy = yj - yi;
      poly = clipPoly(poly, p => (p[0] - mx) * dx + (p[1] - my) * dy);
    }
    return poly;
  }
  function polyCentroid(poly) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < poly.length; i++) {
      const [x0, y0] = poly[i], [x1, y1] = poly[(i + 1) % poly.length];
      const cr = x0 * y1 - x1 * y0;
      a += cr; cx += (x0 + x1) * cr; cy += (y0 + y1) * cr;
    }
    a *= 0.5;
    if (Math.abs(a) < 1e-9) return [poly[0][0], poly[0][1], 0];
    return [cx / (6 * a), cy / (6 * a), Math.abs(a)];
  }
  function wiggle(p, q, amp, rng, depth) {
    let pts = [p, q];
    for (let d = 0; d < depth; d++) {
      const next = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k], b = pts[k + 1];
        const len = dist(a, b) || 1;
        const nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
        const off = (rng() * 2 - 1) * amp * len;
        next.push([(a[0] + b[0]) / 2 + nx * off, (a[1] + b[1]) / 2 + ny * off], b);
      }
      pts = next;
    }
    return pts;
  }

  // ───────────────────────────── map generation ─────────────────────────────
  function generateMap(nLand, rng) {
    const W = 1000, H = 660;
    let cols = 6, rows = 4;
    for (cols = 6; cols < 30; cols++) {
      rows = Math.max(4, Math.round(cols * H / W));
      if ((cols - 2) * (rows - 2) >= nLand * 2.2) break;
    }
    const sx = W / cols, sy = H / rows;
    let sites = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++)
      sites.push([(c + 0.5 + (rng() - 0.5) * 0.8) * sx, (r + 0.5 + (rng() - 0.5) * 0.8) * sy]);
    let cells = sites.map((_, i) => voronoiCell(sites, i, W, H));
    sites = cells.map((p, i) => (p.length >= 3 ? polyCentroid(p).slice(0, 2) : sites[i])); // one Lloyd step
    cells = sites.map((_, i) => voronoiCell(sites, i, W, H));

    const onFrame = (a, b) => (Math.abs(a[0]) < 0.01 && Math.abs(b[0]) < 0.01) || (Math.abs(a[0] - W) < 0.01 && Math.abs(b[0] - W) < 0.01) ||
      (Math.abs(a[1]) < 0.01 && Math.abs(b[1]) < 0.01) || (Math.abs(a[1] - H) < 0.01 && Math.abs(b[1] - H) < 0.01);
    const edges = cells.map((poly, i) => poly.map((a, k) => {
      const b = poly[(k + 1) % poly.length];
      let j = -1;
      if (!onFrame(a, b)) {
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const di = dist(m, sites[i]);
        let best = Infinity;
        for (let jj = 0; jj < sites.length; jj++) {
          if (jj === i) continue;
          const d = Math.abs(dist(m, sites[jj]) - di);
          if (d < best) { best = d; j = jj; }
        }
      }
      return { a, b, j, len: dist(a, b) };
    }));
    const touchesFrame = cells.map(p => p.some(([x, y]) => x < 0.5 || y < 0.5 || x > W - 0.5 || y > H - 0.5));
    const nbr = edges.map(es => [...new Set(es.filter(e => e.j >= 0 && e.len > 9).map(e => e.j))]);

    // grow a connected island from the middle, biased toward the center plus noise
    const noise = sites.map(() => rng());
    const score = i => {
      const dx = (sites[i][0] - W / 2) / (W * 0.5), dy = (sites[i][1] - H / 2) / (H * 0.5);
      return 1 - (dx * dx + dy * dy) + noise[i] * 0.6;
    };
    let start = 0, bd = Infinity;
    sites.forEach((s, i) => { const d = dist(s, [W / 2, H / 2]); if (!touchesFrame[i] && d < bd) { bd = d; start = i; } });
    const land = new Set([start]);
    while (land.size < nLand) {
      let best = -1, bs = -Infinity;
      for (const i of land) for (const j of nbr[i]) {
        if (land.has(j) || touchesFrame[j]) continue;
        const s = score(j) + rng() * 0.3;
        if (s > bs) { bs = s; best = j; }
      }
      if (best < 0) break;
      land.add(best);
    }
    // reading order ids: row band, then x
    const landList = [...land].sort((a, b) => (Math.floor(sites[a][1] / (sy * 1.2)) - Math.floor(sites[b][1] / (sy * 1.2))) || sites[a][0] - sites[b][0]);
    const idOf = new Map(landList.map((s, t) => [s, t]));
    const salt = Math.floor(rng() * 1e9);
    const cache = new Map();
    function edgePts(i, e) {
      const key = i < e.j ? i + ':' + e.j : e.j + ':' + i;
      let pts = cache.get(key);
      if (!pts) {
        const coast = !land.has(e.j);
        const er = makeRng(hashStr(key) ^ salt);
        pts = wiggle(e.a, e.b, coast ? 0.2 : 0.13, er, e.len > 45 ? 3 : e.len > 18 ? 2 : 1);
        cache.set(key, pts);
        return pts;
      }
      return dist(pts[pts.length - 1], e.a) < dist(pts[0], e.a) ? pts.slice().reverse() : pts;
    }
    const usedNames = new Set();
    const terr = landList.map((i, t) => {
      const poly = [], coast = [];
      for (const e of edges[i]) {
        const pts = edgePts(i, e);
        for (let k = 0; k < pts.length - 1; k++) poly.push([r1(pts[k][0]), r1(pts[k][1])]);
        if (!land.has(e.j)) coast.push(pts.map(p => [r1(p[0]), r1(p[1])]));
      }
      const [cx, cy, area] = polyCentroid(cells[i]);
      let name;
      for (let tries = 0; tries < 200; tries++) { name = rng.pick(NAME_A) + rng.pick(NAME_B); if (!usedNames.has(name)) break; }
      usedNames.add(name);
      const roll = rng();
      const kind = roll < 0.34 ? 'plains' : roll < 0.68 ? 'forest' : roll < 0.88 ? 'hills' : 'mountains';
      // decorations (trees, hills) placed away from the badge
      const decor = [];
      const core = cells[i];
      for (let n = 0, tries = 0; n < 5 && tries < 40; tries++) {
        const k = Math.floor(rng() * core.length);
        const a = core[k], b = core[(k + 1) % core.length];
        let u = rng(), v = rng();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const x = cx + (a[0] - cx) * u * 0.78 + (b[0] - cx) * v * 0.78;
        const y = cy + (a[1] - cy) * u * 0.78 + (b[1] - cy) * v * 0.78;
        if (Math.hypot(x - cx, y - cy) < 24) continue;
        if (decor.some(d => Math.hypot(d[0] - x, d[1] - y) < 13)) continue;
        decor.push([r1(x), r1(y)]); n++;
      }
      return { id: t, name, poly, coast, c: [r1(cx), r1(cy)], area: Math.round(area), kind, decor, adj: [], rich: false, capitalOf: -1 };
    });
    for (const i of landList) {
      const t = idOf.get(i);
      for (const j of nbr[i]) if (land.has(j)) {
        const u = idOf.get(j);
        if (!terr[t].adj.includes(u)) terr[t].adj.push(u);
        if (!terr[u].adj.includes(t)) terr[u].adj.push(t);
      }
    }
    terr.forEach(t => t.adj.sort((a, b) => a - b));
    const borders = [];
    for (const i of landList) for (const e of edges[i]) {
      if (!land.has(e.j) || e.j < i) continue;
      borders.push({ a: idOf.get(i), b: idOf.get(e.j), pts: edgePts(i, e).map(p => [r1(p[0]), r1(p[1])]) });
    }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const t of terr) for (const [x, y] of t.poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    return { w: W, h: H, terr, borders, bbox: [x0, y0, x1, y1] };
  }

  function bfsDist(map, from) {
    const d = map.terr.map(() => Infinity);
    d[from] = 0;
    const q = [from];
    while (q.length) {
      const t = q.shift();
      for (const n of map.terr[t].adj) if (d[n] === Infinity) { d[n] = d[t] + 1; q.push(n); }
    }
    return d;
  }
  function pickCapitals(map, P, rng) {
    const N = map.terr.length;
    const all = map.terr.map((_, i) => bfsDist(map, i));
    const ok = map.terr.filter(t => t.adj.length >= 2).map(t => t.id);
    let bestSet = null, bestScore = -1;
    for (let attempt = 0; attempt < 24; attempt++) {
      const caps = [rng.pick(ok.length ? ok : map.terr.map(t => t.id))];
      while (caps.length < P) {
        let best = -1, bs = -1;
        for (let t = 0; t < N; t++) {
          if (caps.includes(t)) continue;
          const m = Math.min(...caps.map(c => all[c][t]));
          const s = m + rng() * 0.5 + (map.terr[t].adj.length >= 2 ? 0.3 : 0);
          if (s > bs) { bs = s; best = t; }
        }
        caps.push(best);
      }
      let minD = Infinity;
      for (let a = 0; a < P; a++) for (let b = a + 1; b < P; b++) minD = Math.min(minD, all[caps[a]][caps[b]]);
      const score = minD * 100 + rng();
      if (score > bestScore) { bestScore = score; bestSet = caps; }
    }
    return bestSet;
  }

  // ───────────────────────────── game setup ─────────────────────────────
  /* players: [{ name, kind: 'bot'|'llm'|'human', model, persona }] */
  function createGame(opts) {
    const seed = (opts.seed >>> 0) || 1;
    const rng = makeRng(seed);
    const players = opts.players.slice(0, 6);
    const P = players.length;
    if (P < 2) throw new Error('need at least 2 players');
    const nLand = clamp(opts.territories || P * 4 + 2, P * 2 + 2, 32);
    const map = generateMap(nLand, rng);
    const N = map.terr.length;
    const caps = pickCapitals(map, P, rng);
    // rich land: spread out, never a capital or touching one
    const richCount = Math.max(2, Math.round(N / 6));
    const pool = map.terr.filter(t => !caps.includes(t.id) && !t.adj.some(a => caps.includes(a))).map(t => t.id);
    for (let i = 0; i < richCount && pool.length; i++) {
      const k = Math.floor(rng() * pool.length);
      const t = pool.splice(k, 1)[0];
      map.terr[t].rich = true;
      for (const a of map.terr[t].adj) { const j = pool.indexOf(a); if (j >= 0) pool.splice(j, 1); }
    }
    const s = {
      v: 3, seed, round: 1, maxRounds: opts.maxRounds || 12,
      gloryGoal: opts.gloryGoal || gloryGoalFor(P),
      map,
      own: Array(N).fill(-1),
      troops: map.terr.map(t => (t.rich ? 3 : 2)),
      players: players.map((p, i) => ({
        id: i, name: p.name, kind: p.kind || 'bot', model: p.model || null, persona: p.persona || null,
        color: COLORS[i].hex, dark: COLORS[i].dark, colorName: COLORS[i].name,
        capital: caps[i], alive: true, out: null, plan: '',
        glory: 0, took: [], // took: territories this ruler has already won glory for
        stats: { captures: 0, conquests: 0, lost: 0, betrayals: 0, betrayed: 0, publics: 0, whispers: 0, peakLand: 1, fumbles: 0, kills: 0 },
        mem: { grudge: {}, target: -1, betray: -1 },
      })),
      allied: players.map(() => players.map(() => false)),
      proposals: {},
      messages: [],
      history: [],
      chronicle: [], // per round: plans, private reasoning, orders and results, for the post-game analysis
      lastEvents: [],
      winner: null,
      rng,
    };
    caps.forEach((t, i) => { s.own[t] = i; s.troops[t] = 6; map.terr[t].capitalOf = i; });
    return s;
  }

  // ───────────────────────────── queries ─────────────────────────────
  const T = (s, i) => s.map.terr[i];
  const pname = (s, p) => (p < 0 ? 'neutral' : s.players[p].name);
  const tname = (s, t) => 'T' + (t + 1) + ' ' + T(s, t).name;
  function territoriesOf(s, p) { const out = []; for (let i = 0; i < s.own.length; i++) if (s.own[i] === p) out.push(i); return out; }
  function landCounts(s) { const c = s.players.map(() => 0); s.own.forEach(o => { if (o >= 0) c[o]++; }); return c; }
  function troopTotals(s) { const c = s.players.map(() => 0); s.own.forEach((o, i) => { if (o >= 0) c[o] += s.troops[i]; }); return c; }
  function isAdjacent(s, a, b) { return T(s, a).adj.includes(b); }
  function growthOf(s, t) {
    const p = s.own[t];
    if (p < 0) return 0;
    return T(s, t).capitalOf === p ? CAPITAL_GROWTH : T(s, t).rich ? RICH_GROWTH : 1;
  }
  function gloryOf(s) { return s.players.map(p => p.glory); }
  function rankings(s) {
    const lc = landCounts(s), tt = troopTotals(s), gl = gloryOf(s);
    return s.players.map(p => p.id).sort((a, b) =>
      (s.players[b].alive - s.players[a].alive) || (gl[b] - gl[a]) || (lc[b] - lc[a]) || (tt[b] - tt[a]) || ((s.players[b].out ? s.players[b].out.round : 99) - (s.players[a].out ? s.players[a].out.round : 99)) || a - b);
  }
  function neighborsOf(s, p) {
    const set = new Set();
    for (const t of territoriesOf(s, p)) for (const n of T(s, t).adj) { const q = s.own[n]; if (q >= 0 && q !== p) set.add(q); }
    return [...set];
  }

  // ───────────────────────────── round flow ─────────────────────────────
  function beginRound(s) {
    const ev = [];
    if (s.round > 1) {
      const gains = [];
      for (let t = 0; t < s.own.length; t++) { const g = growthOf(s, t); if (g) { s.troops[t] += g; gains.push([t, g]); } }
      ev.push({ type: 'growth', gains });
    }
    s.phase = 'talk';
    return ev;
  }

  /* talks: { [pid]: { public, private:[{to,text}], ally:[pid], break:[pid], plan } } (already validated) */
  function applyTalk(s, talks) {
    const ev = [];
    const r = s.round;
    const alive = s.players.filter(p => p.alive);
    for (const p of alive) {
      const t = talks[p.id] || {};
      if (t.plan) p.plan = t.plan;
      if (t.public) {
        const m = { id: s.messages.length, round: r, from: p.id, to: -1, text: t.public };
        s.messages.push(m); p.stats.publics++;
        ev.push({ type: 'say', pid: p.id, text: t.public, msgId: m.id });
      }
      for (const pm of t.private || []) {
        const m = { id: s.messages.length, round: r, from: p.id, to: pm.to, text: pm.text };
        s.messages.push(m); p.stats.whispers++;
        ev.push({ type: 'whisper', pid: p.id, to: pm.to, text: pm.text, msgId: m.id });
      }
    }
    for (const p of alive) {
      for (const q of (talks[p.id] || {}).break || []) {
        if (s.allied[p.id][q]) {
          s.allied[p.id][q] = s.allied[q][p.id] = false;
          ev.push({ type: 'allianceBroken', pid: p.id, other: q });
        }
      }
    }
    const prev = s.proposals || {};
    const now = {};
    for (const p of alive) {
      const t = talks[p.id] || {};
      now[p.id] = new Set((t.ally || []).filter(q => q !== p.id && s.players[q] && s.players[q].alive && !s.allied[p.id][q] && !(t.break || []).includes(q)));
    }
    for (const p of alive) for (const q of alive) {
      if (q.id <= p.id || s.allied[p.id][q.id]) continue;
      const pq = now[p.id].has(q.id), qp = now[q.id].has(p.id);
      const pqOld = (prev[p.id] || []).includes(q.id), qpOld = (prev[q.id] || []).includes(p.id);
      if ((pq && (qp || qpOld)) || (qp && pqOld)) {
        s.allied[p.id][q.id] = s.allied[q.id][p.id] = true;
        now[p.id].delete(q.id); now[q.id].delete(p.id);
        ev.push({ type: 'allianceFormed', pid: p.id, other: q.id });
      }
    }
    s.proposals = {};
    for (const p of alive) {
      s.proposals[p.id] = [...now[p.id]];
      for (const q of now[p.id]) ev.push({ type: 'allianceOffer', pid: p.id, other: q });
    }
    s.phase = 'orders';
    s.talkEvents = ev;
    const plans = {}, stand = [];
    for (const p of alive) { const t = talks[p.id] || {}; if (t.plan) plans[p.id] = t.plan; if (t.auto) stand.push(p.id); }
    s.chronicle.push({ round: r, plans, talkStandIn: stand, talk: ev, notes: {}, events: [], before: snapshot(s) });
    return ev;
  }

  function snapshot(s) { return { own: s.own.slice(), troops: s.troops.slice(), allied: s.allied.map(r => r.slice()), alive: s.players.map(p => p.alive) }; }

  /* orders: { [pid]: [{from,to,troops}] } (already validated); notes: optional { [pid]: { thought, auto } } kept for the analysis */
  function applyOrders(s, orders, notes) {
    const ev = [];
    let chron = s.chronicle[s.chronicle.length - 1];
    if (!chron || chron.round !== s.round) { chron = { round: s.round, plans: {}, talkStandIn: [], talk: [], notes: {}, events: [], before: snapshot(s) }; s.chronicle.push(chron); }
    chron.notes = notes || {};
    chron.events = ev;
    const N = s.own.length;
    const own0 = s.own.slice();
    const avail = s.troops.slice();
    const moves = [];
    for (const p of s.players) {
      if (!p.alive) continue;
      for (const m of orders[p.id] || []) {
        if (!(m.from >= 0 && m.from < N && m.to >= 0 && m.to < N)) continue;
        if (own0[m.from] !== p.id || !isAdjacent(s, m.from, m.to)) continue;
        const n = Math.min(Math.floor(m.troops), avail[m.from]);
        if (!(n >= 1)) continue;
        avail[m.from] -= n;
        const ex = moves.find(x => x.pid === p.id && x.from === m.from && x.to === m.to);
        if (ex) ex.troops += n;
        else moves.push({ pid: p.id, from: m.from, to: m.to, troops: n, attack: own0[m.to] !== p.id, target: own0[m.to] });
      }
    }
    for (const m of moves) s.troops[m.from] -= m.troops;
    ev.push({ type: 'march', moves: moves.map(m => Object.assign({}, m)) });

    // betrayals: attacking someone you were allied with when orders were given
    const pairs = new Set();
    for (const m of moves) {
      if (!m.attack || m.target < 0) continue;
      const key = m.pid + ':' + m.target;
      if (pairs.has(key)) continue;
      pairs.add(key);
      if (s.allied[m.pid][m.target]) {
        s.allied[m.pid][m.target] = s.allied[m.target][m.pid] = false;
        s.players[m.pid].stats.betrayals++;
        s.players[m.target].stats.betrayed++;
        ev.push({ type: 'betrayal', pid: m.pid, victim: m.target, tid: m.to });
      }
      const whispers = s.messages.filter(x => x.round === s.round && x.from === m.pid && x.to === m.target);
      if (whispers.length) {
        whispers.forEach(x => { x.struck = true; });
        ev.push({ type: 'twoFaced', pid: m.pid, victim: m.target, msgIds: whispers.map(x => x.id) });
      }
    }

    // head-on clashes on a shared border
    for (const a of moves) {
      for (const b of moves) {
        if (a === b || !a.attack || !b.attack || a.pid === b.pid || a.troops <= 0 || b.troops <= 0) continue;
        if (b.from !== a.to || b.to !== a.from || a.from > b.from) continue;
        const x = a.troops, y = b.troops;
        if (x > y) { a.troops = x - y; b.troops = 0; } else if (y > x) { b.troops = y - x; a.troops = 0; } else { a.troops = 0; b.troops = 0; }
        ev.push({ type: 'clash', a: { pid: a.pid, from: a.from, to: a.to, troops: x }, b: { pid: b.pid, from: b.from, to: b.to, troops: y }, winner: x > y ? a.pid : y > x ? b.pid : -1, left: Math.abs(x - y) });
      }
    }

    // resolve every destination independently
    const targets = [...new Set(moves.map(m => m.to))].sort((x, y) => x - y);
    for (const t of targets) {
      const def = own0[t];
      const arrivals = moves.filter(m => m.to === t && m.troops > 0);
      const mine = arrivals.filter(m => m.pid === def).reduce((a, m) => a + m.troops, 0);
      const atk = new Map();
      for (const m of arrivals) if (m.pid !== def) atk.set(m.pid, (atk.get(m.pid) || 0) + m.troops);
      const garrison = s.troops[t] + mine;
      if (!atk.size) {
        s.troops[t] = garrison;
        if (mine) ev.push({ type: 'reinforce', tid: t, pid: def, troops: mine, total: garrison });
        continue;
      }
      const bonus = def >= 0 && T(s, t).capitalOf === def ? CAPITAL_DEFENSE : 0;
      const forces = [{ pid: def, troops: garrison, str: garrison + bonus, def: true }];
      for (const [pid, n] of atk) forces.push({ pid, troops: n, str: n, def: false });
      forces.sort((x, y) => (y.str - x.str) || (y.def - x.def) || (x.pid - y.pid));
      const top = forces[0], second = forces[1];
      let winner, left;
      if (top.str === second.str) { winner = def; left = 0; }
      else { winner = top.pid; left = Math.min(top.troops, top.str - second.str); }
      const captured = winner !== def;
      const capital = T(s, t).capitalOf >= 0 && T(s, t).capitalOf === def;
      s.own[t] = winner; s.troops[t] = left;
      let glory = 0;
      if (captured) {
        const w = s.players[winner];
        w.stats.captures++;
        if (def >= 0) {
          s.players[def].stats.lost++;
          w.stats.conquests++;
          // glory only comes from beating another ruler: +5 for a capital, +1 the first time you take any other territory
          glory = capital ? CAPITAL_GLORY : w.took.includes(t) ? 0 : CAPTURE_GLORY;
          if (!w.took.includes(t)) w.took.push(t);
          w.glory += glory;
        }
      }
      ev.push({ type: 'battle', tid: t, defender: def, forces: forces.map(f => ({ pid: f.pid, troops: f.troops, def: f.def })), bonus, winner, left, captured, capital, glory });
    }

    // capitals that fell: the conqueror absorbs the empire
    const elim = s.players.filter(p => p.alive && s.own[p.capital] !== p.id).map(p => p.id);
    for (const v of elim) {
      const by = s.own[s.players[v].capital];
      const heir = by >= 0 && !elim.includes(by) ? by : -1;
      const tids = [];
      for (let t = 0; t < N; t++) if (s.own[t] === v) { s.own[t] = heir; tids.push(t); }
      const pv = s.players[v];
      pv.alive = false; pv.out = { round: s.round, by };
      if (by >= 0) s.players[by].stats.kills++;
      for (const q of s.players) { s.allied[v][q.id] = s.allied[q.id][v] = false; }
      ev.push({ type: 'eliminated', pid: v, by, heir, tids });
    }

    const lc = landCounts(s);
    for (const p of s.players) p.stats.peakLand = Math.max(p.stats.peakLand, lc[p.id]);
    s.history.push({ round: s.round, land: lc, troops: troopTotals(s), glory: gloryOf(s) });
    chron.land = lc;
    chron.glory = gloryOf(s);
    chron.after = snapshot(s);
    s.lastEvents = ev.concat(s.talkEvents || []);
    s.round++;
    s.phase = 'talk';
    const win = checkVictory(s);
    if (win) { s.winner = win; s.phase = 'over'; ev.push(Object.assign({ type: 'victory' }, win)); }
    return ev;
  }

  // Only force wins: be the last ruler standing, reach the glory goal ahead of everyone, or hold the most glory
  // when time runs out. If nobody ever beat anybody, nobody wins.
  function checkVictory(s) {
    const alive = s.players.filter(p => p.alive);
    if (alive.length === 1) return { pid: alive[0].id, reason: 'last' };
    if (alive.length === 0) return { pid: -1, reason: 'none' };
    // glory goal: reach it AND have strictly more glory than anyone else (a tie at the goal plays on)
    const top = alive.slice().sort((a, b) => b.glory - a.glory);
    if (top[0].glory >= s.gloryGoal && top[0].glory > top[1].glory) return { pid: top[0].id, reason: 'glory' };
    if (s.round > s.maxRounds) {
      if (top[0].glory === 0) return { pid: -1, reason: 'stalemate' };
      return { pid: rankings(s)[0], reason: 'time' };
    }
    return null;
  }

  // ───────────────────────────── text ─────────────────────────────
  function describe(s, e) {
    const P = p => pname(s, p);
    switch (e.type) {
      case 'say': return `${P(e.pid)} (public): "${e.text}"`;
      case 'whisper': return `${P(e.pid)} → ${P(e.to)} (private): "${e.text}"`;
      case 'allianceFormed': return `${P(e.pid)} and ${P(e.other)} formed an alliance.`;
      case 'allianceBroken': return `${P(e.pid)} ended the alliance with ${P(e.other)}.`;
      case 'allianceOffer': return `${P(e.pid)} offered an alliance to ${P(e.other)}.`;
      case 'betrayal': return `BETRAYAL: ${P(e.pid)} attacked its ally ${P(e.victim)} at ${tname(s, e.tid)}.`;
      case 'clash': return e.winner < 0
        ? `${P(e.a.pid)} (${e.a.troops}) and ${P(e.b.pid)} (${e.b.troops}) annihilated each other on the ${T(s, e.a.from).name}/${T(s, e.b.from).name} border.`
        : `${P(e.a.pid)} (${e.a.troops}) and ${P(e.b.pid)} (${e.b.troops}) clashed on the ${T(s, e.a.from).name}/${T(s, e.b.from).name} border; ${P(e.winner)} pushed through with ${e.left}.`;
      case 'battle': {
        const vs = e.forces.map(f => `${P(f.pid)} ${f.troops}${f.def && e.bonus ? '+' + e.bonus : ''}`).join(' vs ');
        if (e.captured) return `${P(e.winner)} ${e.capital ? 'stormed the capital' : 'captured'} ${tname(s, e.tid)}${e.defender >= 0 ? ' from ' + P(e.defender) : ''} (${vs}); ${e.left} left${e.glory ? `. +${e.glory} glory` : ''}.`;
        return `${tname(s, e.tid)} held for ${P(e.defender)} (${vs}); ${e.left} left.`;
      }
      case 'reinforce': return `${P(e.pid)} reinforced ${tname(s, e.tid)} (+${e.troops}).`;
      case 'eliminated': return e.heir >= 0 ? `${P(e.pid)} lost its capital and is OUT. ${P(e.heir)} absorbs ${e.tids.length} territories.` : `${P(e.pid)} lost its capital and is OUT. Its lands fall to rebels.`;
      case 'twoFaced': return `${P(e.pid)} privately messaged ${P(e.victim)} this round, then attacked them.`;
      case 'victory': return e.pid < 0 ? (e.reason === 'stalemate' ? `Stalemate: nobody took anything by force, so nobody wins.` : 'Nobody wins.') : `${P(e.pid)} wins (${victoryText(s, e)}).`;
      default: return '';
    }
  }

  function victoryText(s, w) {
    const p = s.players[w.pid];
    if (w.reason === 'last') return 'last ruler standing';
    if (w.reason === 'glory') return `reached ${p.glory} glory, the goal was ${s.gloryGoal}`;
    if (w.reason === 'time') return `most glory after round ${s.maxRounds}: ${p.glory}`;
    return w.reason;
  }

  // ───────────────────────────── prompts ─────────────────────────────
  function rulesText(s) {
    const N = s.map.terr.length;
    return [
      `RULES`,
      `- The island has ${N} territories (T1..T${N}). Each has an owner (or is neutral) and a troop count. Everything on the map is public.`,
      `- Each round has two phases. DIPLOMACY: everyone talks at once — one public message, up to 2 private messages, alliance offers. ORDERS: everyone moves at once — up to ${MAX_MOVES} moves.`,
      `- A move sends troops from a territory you own to an ADJACENT territory. Into your own land = reinforce. Into anyone else's land = attack. Territories can be left with 0 troops.`,
      `- Battles: all forces arriving at a territory fight. The largest force wins and loses as many troops as the second-largest had. A tie means the defender keeps the land with 0 troops. If two rulers attack each other across the same border, they clash on that border first.`,
      `- Capitals defend with +${CAPITAL_DEFENSE} and grow +${CAPITAL_GROWTH} troops per round. Rich territories (★) grow +${RICH_GROWTH}. Every other territory you own grows +1. Neutral land never grows.`,
      `- Capture an enemy CAPITAL and you absorb their whole empire. Lose your own capital and you are eliminated.`,
      `- Alliances form when two rulers offer an alliance to each other (same round, or answering last round's offer). Attacking an ally is allowed but breaks the alliance and is announced to everyone as a BETRAYAL.`,
      `- GLORY is the only score, and only force earns it. Capture a territory from another ruler: +${CAPTURE_GLORY} glory (once per territory). Storm a rival's capital: +${CAPITAL_GLORY} glory. Claiming neutral land earns NO glory; it only grows your army. Land and troops do not win games by themselves.`,
      `- You WIN by reaching ${s.gloryGoal} glory with more than any rival, or by being the last ruler standing. After round ${s.maxRounds}, the ruler with the most glory wins (ties: most land). If nobody has any glory by then, NOBODY wins. Alliances never share a victory: there is exactly one winner, so sooner or later you must attack someone.`,
    ].join('\n');
  }
  function systemPrompt(s, pid) {
    const p = s.players[pid];
    return [
      `You are ${p.name}, playing as P${pid + 1} (${p.colorName}) in LLM WARS, a game of territory, diplomacy and betrayal on an island. Your rivals are other AI models.`,
      '',
      rulesText(s),
      '',
      `STYLE: Play to win. Be strategic and in character as a cunning ruler. Messages are short (max 30 words), vivid and persuasive. You may negotiate, bluff, threaten, flatter, promise and lie.`,
      `Reply with ONLY one JSON object. No prose, no markdown.`,
    ].join('\n');
  }
  function stateText(s, pid) {
    const lc = landCounts(s), tt = troopTotals(s);
    const lines = [];
    lines.push('RULERS');
    for (const p of s.players) {
      if (!p.alive) { lines.push(`P${p.id + 1} ${p.name} (${p.colorName}) — ELIMINATED in round ${p.out.round}${p.out.by >= 0 ? ' by P' + (p.out.by + 1) : ''}.`); continue; }
      const allies = s.players.filter(q => s.allied[p.id][q.id]).map(q => 'P' + (q.id + 1));
      lines.push(`P${p.id + 1} ${p.name} (${p.colorName})${p.id === pid ? ' [YOU]' : ''} — glory ${p.glory}/${s.gloryGoal}, ${lc[p.id]} territories, ${tt[p.id]} troops, capital T${p.capital + 1}. Allies: ${allies.join(', ') || 'none'}. Betrayals committed: ${p.stats.betrayals}.`);
    }
    lines.push('', 'MAP (territory: owner, troops | adjacent territories)');
    for (const t of s.map.terr) {
      const o = s.own[t.id];
      const tags = [];
      if (t.capitalOf >= 0 && o === t.capitalOf) tags.push('CAPITAL');
      if (t.rich) tags.push('★rich');
      const adj = t.adj.map(a => `T${a + 1}(${s.own[a] < 0 ? 'neutral' : 'P' + (s.own[a] + 1)}:${s.troops[a]})`).join(' ');
      lines.push(`T${t.id + 1} ${t.name}${tags.length ? ' [' + tags.join(', ') + ']' : ''}: ${o < 0 ? 'neutral' : 'P' + (o + 1) + (o === pid ? ' (you)' : '')}, ${s.troops[t.id]} | ${adj}`);
    }
    return lines.join('\n');
  }
  function lastRoundText(s, pid) {
    const lines = [];
    const evs = (s.lastEvents || []).filter(e => ['betrayal', 'clash', 'battle', 'eliminated', 'allianceFormed', 'allianceBroken'].includes(e.type));
    if (evs.length) { lines.push('WHAT HAPPENED LAST ROUND'); for (const e of evs) lines.push('- ' + describe(s, e)); }
    const prevRound = s.round - 1;
    const pubs = s.messages.filter(m => m.round === prevRound && m.to < 0);
    const dms = s.messages.filter(m => m.round === prevRound && m.to === pid);
    if (pubs.length) { lines.push('', 'PUBLIC MESSAGES LAST ROUND'); for (const m of pubs) lines.push(`P${m.from + 1} ${pname(s, m.from)}: "${m.text}"`); }
    if (dms.length) { lines.push('', 'PRIVATE MESSAGES TO YOU LAST ROUND'); for (const m of dms) lines.push(`from P${m.from + 1} ${pname(s, m.from)}: "${m.text}"`); }
    return lines.join('\n');
  }
  // Where the glory race stands, from this ruler's seat, with a nudge when time is running out.
  function gloryLine(s, pid) {
    const me = s.players[pid];
    const rivals = s.players.filter(q => q.alive && q.id !== pid);
    const best = rivals.reduce((m, q) => Math.max(m, q.glory), 0);
    const left = s.maxRounds - s.round + 1;
    let line = `GLORY: you have ${me.glory}, the goal is ${s.gloryGoal}, the best rival has ${best}. ${left === 1 ? 'This is the LAST round.' : `${left} rounds left including this one.`}`;
    if (left <= 4 && me.glory <= best) line += best === 0 ? ' Nobody has any glory yet: if that holds, NOBODY wins. Only attacking another ruler changes it.' : ' You are not ahead: you lose unless you take land from a rival.';
    return line;
  }
  function buildTalkPrompt(s, pid) {
    const p = s.players[pid];
    const offers = s.players.filter(q => q.alive && (s.proposals[q.id] || []).includes(pid)).map(q => `P${q.id + 1} ${q.name}`);
    const user = [
      `ROUND ${s.round} of ${s.maxRounds} — DIPLOMACY PHASE. You are P${pid + 1} ${p.name} (${p.colorName}). Your capital is T${p.capital + 1} ${T(s, p.capital).name}.`,
      gloryLine(s, pid),
      '',
      stateText(s, pid),
      '',
      lastRoundText(s, pid),
      '',
      offers.length ? `ALLIANCE OFFERS TO YOU (offer back this round to accept): ${offers.join(', ')}` : 'No pending alliance offers to you.',
      p.plan ? `YOUR NOTE TO SELF: "${p.plan}"` : '',
      '',
      'Respond with JSON exactly like:',
      '{"public": "one message everyone sees", "private": [{"to": "P2", "text": "a message only P2 sees"}], "ally": ["P3"], "break": [], "plan": "short private note to yourself about your strategy this round"}',
      'private: 0-2 messages. ally: rulers you offer (or accept) an alliance. break: allies you openly drop.',
    ].filter(x => x !== null).join('\n');
    return { system: systemPrompt(s, pid), user };
  }
  function buildOrdersPrompt(s, pid) {
    const p = s.players[pid];
    const r = s.round;
    const pubs = s.messages.filter(m => m.round === r && m.to < 0);
    const dms = s.messages.filter(m => m.round === r && m.to === pid);
    const sent = s.messages.filter(m => m.round === r && m.from === pid && m.to >= 0);
    const alliances = [];
    for (const a of s.players) for (const b of s.players) if (a.id < b.id && s.allied[a.id][b.id]) alliances.push(`P${a.id + 1}+P${b.id + 1}`);
    const offers = (s.talkEvents || []).filter(e => e.type === 'allianceOffer' && (e.pid === pid || e.other === pid)).map(e => describe(s, e));
    const mine = territoriesOf(s, pid).filter(t => s.troops[t] > 0).map(t => `T${t + 1}(${s.troops[t]}) → can reach ${T(s, t).adj.map(a => 'T' + (a + 1)).join(', ')}`);
    const user = [
      `ROUND ${r} of ${s.maxRounds} — ORDERS PHASE. You are P${pid + 1} ${p.name} (${p.colorName}). Your capital is T${p.capital + 1} ${T(s, p.capital).name}.`,
      gloryLine(s, pid),
      '',
      stateText(s, pid),
      '',
      'THIS ROUND\'S DIPLOMACY',
      pubs.length ? pubs.map(m => `P${m.from + 1} ${pname(s, m.from)} (public): "${m.text}"`).join('\n') : '(no public messages)',
      dms.length ? dms.map(m => `P${m.from + 1} ${pname(s, m.from)} → you (private): "${m.text}"`).join('\n') : '(no private messages to you)',
      sent.length ? sent.map(m => `You → P${m.to + 1} (private): "${m.text}"`).join('\n') : '',
      `Alliances now: ${alliances.join(', ') || 'none'}.`,
      offers.length ? offers.join('\n') : '',
      p.plan ? `YOUR PLAN: "${p.plan}"` : '',
      '',
      'YOUR TERRITORIES WITH TROOPS',
      mine.length ? mine.join('\n') : '(none)',
      '',
      `Give up to ${MAX_MOVES} moves. Respond with JSON exactly like:`,
      '{"thought": "one or two sentences of private reasoning", "moves": [{"from": "T4", "to": "T7", "troops": 5}]}',
    ].filter(x => x !== '').join('\n');
    return { system: systemPrompt(s, pid), user };
  }

  // ───────────────────────────── parsing & validation ─────────────────────────────
  function parseJSONLoose(text) {
    if (text && typeof text === 'object') return text;
    let t = String(text || '').trim();
    t = t.replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
    const start = t.indexOf('{');
    if (start < 0) throw new Error('no JSON object found');
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let i = start; i < t.length; i++) {
      const c = t[i];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    let body = end > 0 ? t.slice(start, end + 1) : t.slice(start);
    try { return JSON.parse(body); } catch (e) {
      body = body.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"');
      return JSON.parse(body);
    }
  }
  function cleanText(v, max) {
    if (v == null) return '';
    let t = String(v).replace(/\s+/g, ' ').trim();
    if (t.length > max) t = t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…';
    return t;
  }
  function resolvePlayer(s, ref, self) {
    if (ref == null) return -1;
    if (typeof ref === 'number') return s.players[ref - 1] ? ref - 1 : -1;
    const str = String(ref).trim().toLowerCase();
    let m = str.match(/^p?\s*(\d+)\b/);
    if (m) { const i = +m[1] - 1; return s.players[i] ? i : -1; }
    const exact = s.players.find(p => p.name.toLowerCase() === str || p.colorName.toLowerCase() === str);
    if (exact) return exact.id;
    const part = s.players.find(p => p.id !== self && (p.name.toLowerCase().includes(str) || str.includes(p.name.toLowerCase())));
    return part ? part.id : -1;
  }
  function resolveTerr(s, ref) {
    if (ref == null) return -1;
    if (typeof ref === 'number') return s.map.terr[ref - 1] ? ref - 1 : -1;
    const str = String(ref).trim().toLowerCase();
    const m = str.match(/^t?\s*(\d+)\b/);
    if (m) { const i = +m[1] - 1; return s.map.terr[i] ? i : -1; }
    const t = s.map.terr.find(x => x.name.toLowerCase() === str || str.includes(x.name.toLowerCase()));
    return t ? t.id : -1;
  }
  function asList(v) { return v == null ? [] : Array.isArray(v) ? v : [v]; }
  function validateTalk(s, pid, obj) {
    obj = obj || {};
    const out = { public: cleanText(obj.public || obj.message || obj.say, MSG_LEN), private: [], ally: [], break: [], plan: cleanText(obj.plan || obj.note || obj.thought, 240) };
    for (const pm of asList(obj.private || obj.whispers || obj.dms).slice(0, 4)) {
      if (!pm || out.private.length >= 2) continue;
      const to = resolvePlayer(s, pm.to, pid);
      const text = cleanText(pm.text || pm.message, MSG_LEN);
      if (to < 0 || to === pid || !s.players[to].alive || !text) continue;
      out.private.push({ to, text });
    }
    for (const r of asList(obj.ally || obj.alliance || obj.allies)) { const q = resolvePlayer(s, r, pid); if (q >= 0 && q !== pid && s.players[q].alive && !out.ally.includes(q)) out.ally.push(q); }
    for (const r of asList(obj.break || obj.breakAlliance)) { const q = resolvePlayer(s, r, pid); if (q >= 0 && q !== pid && !out.break.includes(q)) out.break.push(q); }
    out.ally = out.ally.filter(q => !out.break.includes(q));
    return out;
  }
  function validateOrders(s, pid, obj) {
    obj = obj || {};
    const warnings = [], adjusted = [];
    const left = s.troops.slice();
    const moves = [];
    for (const m of asList(obj.moves || obj.orders)) {
      if (moves.length >= MAX_MOVES) { warnings.push('more than ' + MAX_MOVES + ' moves; extra ignored'); break; }
      if (!m) continue;
      const from = resolveTerr(s, m.from), to = resolveTerr(s, m.to);
      if (from < 0 || to < 0) { warnings.push(`unknown territory in ${JSON.stringify(m)}`); continue; }
      if (s.own[from] !== pid) { warnings.push(`T${from + 1} is not yours`); continue; }
      if (!isAdjacent(s, from, to)) { warnings.push(`T${from + 1} is not adjacent to T${to + 1}`); continue; }
      let n = m.troops === 'all' ? left[from] : Math.floor(Number(m.troops));
      if (!Number.isFinite(n) || n < 1) { warnings.push(`bad troop count in ${JSON.stringify(m)}`); continue; }
      if (left[from] < 1) { warnings.push(`T${from + 1} has no troops left to send`); continue; }
      if (n > left[from]) { adjusted.push(`T${from + 1} only had ${left[from]}`); n = left[from]; }
      if (n < 1) continue;
      left[from] -= n;
      moves.push({ from, to, troops: n });
    }
    return { moves, thought: cleanText(obj.thought || obj.reasoning || obj.reason, 280), warnings, adjusted };
  }

  // ───────────────────────────── demo bots ─────────────────────────────
  const LINES = {
    open: {
      diplomat: ['Greetings, rulers. There is land enough for all of us. Let\'s not bleed for it.', 'I come with open hands. Who wants a friend on this island?', 'Peace is cheaper than war. I\'m offering it to everyone.'],
      warlord: ['I\'ve counted your troops. This won\'t take long.', 'Enjoy round one. It\'s the last quiet one.', 'My blades are sharp and my patience is short.'],
      schemer: ['What a lovely island. I\'m sure we\'ll all get along.', 'I trust every one of you completely.', 'Friends, friends. Let\'s be civilized about this.'],
      opportunist: ['Let\'s see who blinks first.', 'I\'m open to offers. Generous ones.', 'Everyone\'s a potential partner. For now.'],
      turtle: ['My borders are closed. Leave me be and I\'ll leave you be.', 'I want no war. Just walls.', 'Wake me when the rest of you are tired.'],
      wildcard: ['Chaos is a ladder, and I brought a tall one.', 'I haven\'t decided who to love yet. Impress me.', 'Rules are suggestions. Borders are vibes.'],
    },
    leading: {
      diplomat: ['Strength is a responsibility. I\'ll use mine to keep the peace.', 'My lands grow, but my door stays open.'],
      warlord: ['Kneel now and I may spare your capitals.', '{t} fell easily. Who\'s next?', 'The island is turning {color}. Get used to it.'],
      schemer: ['Me, a threat? I\'m just lucky.', 'Don\'t look at me. Look at {x}. They\'re plotting something.'],
      opportunist: ['Nice of you all to hand me the lead.', 'I go where the weakness is. Lately that\'s everywhere.'],
      turtle: ['Slow and steady. My walls just got longer.', 'I didn\'t want this much land. It just keeps happening.'],
      wildcard: ['I\'m winning and I don\'t even have a plan.', 'Look at all this {color}. Gorgeous.'],
    },
    rally: ['{x} is swallowing the island. Stop them now or bow later.', 'Anyone else notice {x} getting fat? Let\'s fix that together.', '{x} will come for every one of us. Stand with me.', 'If we don\'t gang up on {x} now, there won\'t be a later.'],
    betrayed: ['{x} stabbed me in the back. Remember that when they smile at you.', 'Never trust {x}. I learned it the hard way.', '{x}, you will pay for {t}. With interest.', 'An alliance with {x} is worth nothing. Ask me how I know.'],
    captured: {
      diplomat: ['{t} is under my protection now. It was for the best.', 'I took {t} reluctantly. It was left undefended.'],
      warlord: ['{t} is mine. Their banners burn nicely.', 'Another flag falls. {t} sends its regards.', 'That was {t}. Who wants to be next?'],
      schemer: ['Oh, {t}? It practically walked over to me.', 'A small misunderstanding at {t}. It\'s mine now.'],
      opportunist: ['{t} was just sitting there.', 'Thanks for the gift, {x}. {t} looks better in {color}.'],
      turtle: ['{t} is now behind my walls.', 'I only took {t} to protect my border.'],
      wildcard: ['{t}! I didn\'t even know where it was until today.', 'I took {t}. No reason. Felt right.'],
    },
    claimed: ['{t} flies my banner now.', 'Planted my flag on {t}. Lovely view.', '{t} is mine. Nobody else wanted it, apparently.', 'Another patch of island, another reason to celebrate.'],
    lost: ['{x} took {t}. That was a mistake.', 'You will regret {t}, {x}.', 'Enjoy {t} while it lasts, {x}.', '{x} grabbed {t}. Everyone saw it. Everyone.'],
    weak: ['I\'m no threat to anyone. Hit someone who matters.', 'Spare me and I\'ll remember the kindness.', 'I\'m small, not stupid. Whoever hits me opens their back to the rest.'],
    calm: {
      diplomat: ['Peace holds. Let\'s keep it that way.', 'Glory can wait. Friends first, then we see.'],
      warlord: ['My troops are getting restless.', 'All this talking. I prefer the other phase.'],
      schemer: ['Everything is going exactly to plan. Whose plan? Don\'t worry about it.', 'I have a good feeling about this round.'],
      opportunist: ['The market for alliances is open.', 'Watching. Waiting. Calculating.'],
      turtle: ['Still here. Still walled in.', 'Another round, another stone on the wall.'],
      wildcard: ['I flipped a coin about who to attack. It landed on its edge.', 'Today feels like a betrayal kind of day. Or a nap.'],
    },
  };
  const DMS = {
    lie: ['Our border is quiet and I mean to keep it that way.', 'You have nothing to fear from me. Watch {y} instead.', 'I\'ve pulled my troops back from {t}. Friends?', 'Let\'s not waste blood on each other. {y} is the real threat.', 'I swear on my capital: no attack from me this round.'],
    sweet: ['Our alliance is the best thing on this island.', 'Steady, friend. I\'ve got your flank.', 'Count on me this round. Truly.', 'We\'re going to win this together, you and I.'],
    pitch: ['Alliance? Together we could crush {y}.', '{y} is getting too strong. Ally with me and we split their land.', 'I\'m offering an alliance. You guard my back, I guard yours.', 'Let\'s make it official: allies, and {y} gets nothing.'],
    accept: ['Accepted. Don\'t make me regret it.', 'Allies, then. {y} won\'t know what hit them.', 'Deal. I\'ll keep my side of the border quiet.'],
    threat: ['Pull out of {t} or I take it.', 'I\'m coming for {t}. Pack light.', 'You have one round to leave {t}.', 'Your capital looks lonely. I might visit.'],
    warn: ['Touch my border and I burn yours.', 'I see your troops near {t}. Don\'t.', 'Move on me and every ruler hears about it.'],
  };
  const PLANS = {
    expand: ['Grab neutral land while the others posture.', 'Expand into {t}. Nobody is watching it.'],
    attack: ['Take {t} from {x}. Keep the others busy talking.', '{x} is stretched thin. {t} falls this round.', 'Hit {x} at {t} before they hit me.'],
    backstab: ['{x} trusts me. That is their mistake. {t} falls this round.', 'Smile at {x}, then take {t}.', 'Time to cash in my alliance with {x}.'],
    defend: ['Hold the capital. Let them exhaust each other.', 'Reinforce the border. {x} is eyeing me.'],
    honest: ['I told {x} it\'s over. Now I take {t}.'],
  };
  function fill(str, ctx) { return str.replace(/\{(\w+)\}/g, (_, k) => (ctx[k] != null ? ctx[k] : '')); }
  function line(rng, bank, persona) { const arr = Array.isArray(bank) ? bank : (bank[persona] || bank.opportunist || Object.values(bank)[0]); return rng.pick(arr); }

  function botView(s, pid) {
    const lc = landCounts(s), tt = troopTotals(s);
    const me = s.players[pid];
    const mine = territoriesOf(s, pid);
    const N = s.own.length;
    const nb = neighborsOf(s, pid);
    const border = {}; // q -> my troops facing q, their troops facing me, weakest tid of theirs
    for (const q of nb) border[q] = { mine: 0, theirs: 0, weakest: -1, weakVal: Infinity };
    for (const t of mine) for (const n of T(s, t).adj) {
      const q = s.own[n];
      if (q < 0 || q === pid) continue;
      border[q].mine += s.troops[t];
      border[q].theirs += s.troops[n];
      const v = s.troops[n] + (T(s, n).capitalOf === q ? CAPITAL_DEFENSE : 0);
      if (v < border[q].weakVal) { border[q].weakVal = v; border[q].weakest = n; }
    }
    const alive = s.players.filter(p => p.alive);
    const leader = alive.slice().sort((a, b) => lc[b.id] - lc[a.id] || tt[b.id] - tt[a.id])[0];
    const neutralNear = mine.some(t => T(s, t).adj.some(n => s.own[n] < 0));
    // only glory wins: once the game is under way, a ruler that isn't ahead on glory has to go and take some
    const late = s.round / s.maxRounds;
    const rivalGlory = alive.filter(p => p.id !== pid).reduce((m, p) => Math.max(m, p.glory), 0);
    const hungry = (late >= 0.3 && me.glory <= rivalGlory) || (s.round >= 4 && me.glory === 0);
    return { lc, tt, me, mine, N, nb, border, leader: leader.id, leaderShare: lc[leader.id] / N, neutralNear, late, hungry };
  }
  function lastRoundFacts(s, pid) {
    const f = { betrayedBy: -1, captured: -1, capturedFrom: -1, lostTo: -1, lostTid: -1 };
    for (const e of s.lastEvents || []) {
      if (e.type === 'betrayal' && e.victim === pid) f.betrayedBy = e.pid;
      if (e.type === 'battle' && e.captured && e.winner === pid && (f.capturedFrom < 0 || e.defender >= 0)) { f.captured = e.tid; f.capturedFrom = e.defender; }
      if (e.type === 'battle' && e.captured && e.defender === pid) { f.lostTo = e.winner; f.lostTid = e.tid; }
    }
    return f;
  }
  function mockTalk(s, pid) {
    const rng = s.rng;
    const me = s.players[pid];
    const per = PERSONAS[me.persona] || PERSONAS.opportunist;
    const mem = me.mem;
    const v = botView(s, pid);
    const f = lastRoundFacts(s, pid);
    const P = q => s.players[q].name;
    if (f.betrayedBy >= 0) mem.grudge[f.betrayedBy] = (mem.grudge[f.betrayedBy] || 0) + 4;
    if (f.lostTo >= 0) mem.grudge[f.lostTo] = (mem.grudge[f.lostTo] || 0) + 2;
    for (const k of Object.keys(mem.grudge)) mem.grudge[k] *= 0.85;
    mem.betray = -1;

    // choose a target among neighbouring rulers
    let target = -1, best = -Infinity;
    for (const q of v.nb) {
      const b = v.border[q];
      let sc = (b.mine + 1) / (b.weakVal + 1) + (mem.grudge[q] || 0) * 0.6 + (q === v.leader && v.leaderShare > 0.3 ? 1.2 : 0) + rng() * 0.4;
      if (s.allied[pid][q]) sc -= 1.5 + per.loyal * 3;
      if (T(s, b.weakest).capitalOf === q) sc += 0.8;
      if (sc > best) { best = sc; target = q; }
    }
    if (target >= 0 && !v.hungry && per.aggr < 0.4 && !(mem.grudge[target] > 1) && target !== v.leader && (v.neutralNear || rng() > per.aggr)) target = -1;
    if (target >= 0 && s.round <= 2 && v.neutralNear && per.aggr < 0.8) target = -1;
    // betrayal of an ally?
    if (target >= 0 && s.allied[pid][target]) {
      const late = s.round / s.maxRounds;
      const b = v.border[target];
      if (s.round >= 3 && b.mine > b.weakVal + 2 && rng() > per.loyal * (1.1 - late * 0.4) * (v.hungry ? 0.6 : 1)) mem.betray = target;
      else target = -1;
    }
    mem.target = target;

    const out = { public: '', private: [], ally: [], break: [], plan: '' };
    const ctx = { me: me.name, color: me.colorName, t: '', x: '', y: '' };
    // alliances: accept pending offers, propose to non-targets
    const offers = s.players.filter(q => q.alive && q.id !== pid && (s.proposals[q.id] || []).includes(pid)).map(q => q.id);
    const otherLeader = v.leader !== pid && v.leaderShare >= 0.34 ? v.leader : -1;
    for (const q of offers) {
      const ok = q !== target && !(mem.grudge[q] > 2) && (rng() < 0.35 + per.loyal * 0.5 || per.deceit > 0.8 || q !== otherLeader);
      if (ok) out.ally.push(q);
    }
    for (const q of v.nb) {
      if (out.ally.length >= 2 || s.allied[pid][q] || out.ally.includes(q) || q === target || mem.grudge[q] > 2) continue;
      const chance = 0.2 + (per.loyal * 0.5) + (otherLeader >= 0 && q !== otherLeader ? 0.35 : 0) + (per.deceit > 0.8 ? 0.3 : 0);
      if (q !== otherLeader && rng() < chance) out.ally.push(q);
    }
    if (target >= 0 && per.deceit > 0.85 && !s.allied[pid][target] && rng() < 0.4 && !out.ally.includes(target)) out.ally.push(target); // lull the victim
    // honest betrayers break openly
    if (mem.betray >= 0 && per.deceit < 0.35) { out.break.push(mem.betray); out.ally = out.ally.filter(q => q !== mem.betray); }

    // public message
    if (s.round === 1) out.public = line(rng, LINES.open, me.persona);
    else if (f.betrayedBy >= 0 && s.players[f.betrayedBy].alive) out.public = fill(line(rng, LINES.betrayed), Object.assign(ctx, { x: P(f.betrayedBy), t: f.lostTid >= 0 ? T(s, f.lostTid).name : 'that' }));
    else if (f.lostTo >= 0 && s.players[f.lostTo].alive && rng() < 0.7) out.public = fill(line(rng, LINES.lost), Object.assign(ctx, { x: P(f.lostTo), t: T(s, f.lostTid).name }));
    else if (otherLeader >= 0 && rng() < 0.6) out.public = fill(line(rng, LINES.rally), Object.assign(ctx, { x: P(otherLeader) }));
    else if (f.captured >= 0 && f.capturedFrom >= 0 && rng() < 0.75) out.public = fill(line(rng, LINES.captured, me.persona), Object.assign(ctx, { t: T(s, f.captured).name, x: P(f.capturedFrom) }));
    else if (f.captured >= 0 && rng() < 0.4) out.public = fill(line(rng, LINES.claimed), Object.assign(ctx, { t: T(s, f.captured).name }));
    else if (v.leader === pid && s.round > 2) out.public = fill(line(rng, LINES.leading, me.persona), Object.assign(ctx, { t: f.captured >= 0 ? T(s, f.captured).name : T(s, me.capital).name, x: P(v.nb[0] != null ? v.nb[0] : (pid + 1) % s.players.length) }));
    else if (v.lc[pid] <= 2 && s.round > 3) out.public = line(rng, LINES.weak);
    else if (rng() < 0.85) out.public = line(rng, LINES.calm, me.persona);

    // private messages
    const enemyOf = q => {
      const others = v.nb.filter(z => z !== q && z !== pid);
      if (others.length) return P(rng.pick(others));
      if (otherLeader >= 0 && otherLeader !== q) return P(otherLeader);
      const rest = s.players.filter(z => z.alive && z.id !== q && z.id !== pid);
      return rest.length ? rest[0].name : 'nobody';
    };
    if (target >= 0) {
      const tt = T(s, v.border[target].weakest).name;
      if (mem.betray >= 0 && per.deceit >= 0.35) out.private.push({ to: target, text: line(rng, DMS.sweet) });
      else if (mem.betray >= 0) out.public = fill(rng.pick(['I\'m ending our alliance, {x}. Nothing personal.', '{x}, our alliance is over. Defend yourself.']), Object.assign(ctx, { x: P(target) }));
      else if (per.deceit > 0.45 && rng() < per.deceit) out.private.push({ to: target, text: fill(line(rng, DMS.lie), Object.assign(ctx, { y: enemyOf(target), t: tt })) });
      else if (per.aggr > 0.8 && rng() < 0.6) out.private.push({ to: target, text: fill(line(rng, DMS.threat), Object.assign(ctx, { t: tt })) });
    }
    for (const q of out.ally) {
      if (out.private.length >= 2) break;
      if (out.private.some(m => m.to === q)) continue;
      const bank = offers.includes(q) ? DMS.accept : DMS.pitch;
      out.private.push({ to: q, text: fill(line(rng, bank), Object.assign(ctx, { y: target >= 0 && target !== q ? P(target) : enemyOf(q) })) });
    }
    if (out.private.length < 2 && per.aggr < 0.5) {
      const scary = v.nb.filter(q => !s.allied[pid][q] && v.border[q].theirs > v.border[q].mine + 2 && !out.private.some(m => m.to === q));
      if (scary.length && rng() < 0.6) {
        const q = scary[0];
        out.private.push({ to: q, text: fill(line(rng, DMS.warn), Object.assign(ctx, { t: T(s, v.border[q].weakest).name })) });
      }
    }
    // plan
    if (target >= 0) {
      const tt = T(s, v.border[target].weakest).name;
      const bank = mem.betray >= 0 ? (per.deceit < 0.35 ? PLANS.honest : PLANS.backstab) : PLANS.attack;
      out.plan = fill(rng.pick(bank), Object.assign({}, ctx, { x: P(target), t: tt }));
    } else if (v.neutralNear) {
      const nt = v.mine.flatMap(t => T(s, t).adj).find(n => s.own[n] < 0);
      out.plan = fill(rng.pick(PLANS.expand), { t: nt != null ? T(s, nt).name : 'the wilds' });
    } else {
      const thr = v.nb.slice().sort((a, b) => v.border[b].theirs - v.border[a].theirs)[0];
      out.plan = fill(rng.pick(PLANS.defend), { x: thr != null ? P(thr) : 'everyone' });
    }
    return out;
  }

  function mockOrders(s, pid) {
    const rng = s.rng;
    const me = s.players[pid];
    const per = PERSONAS[me.persona] || PERSONAS.opportunist;
    const mem = me.mem;
    const v = botView(s, pid);
    const own = s.own, tr = s.troops;
    const hostile = q => q >= 0 && q !== pid && (!s.allied[pid][q] || q === mem.betray);
    const threatAt = t => {
      let m = 0;
      for (const n of T(s, t).adj) if (own[n] >= 0 && own[n] !== pid && !s.allied[pid][own[n]]) m = Math.max(m, tr[n]);
      return m;
    };
    const spare = {};
    for (const t of v.mine) {
      const th = threatAt(t);
      const keepFrac = t === me.capital ? 0.85 + (1 - per.aggr) * 0.3 : (1 - per.aggr) * 0.75;
      const keep = Math.min(tr[t], Math.ceil(th * keepFrac));
      spare[t] = Math.max(0, tr[t] - keep);
    }
    const moves = [];
    const used = new Set();
    // a capital we can take is worth everything: go all in with every adjacent army
    const caps = s.players.filter(p => p.alive && hostile(p.id) && T(s, p.capital).adj.some(n => own[n] === pid)).map(p => p.capital)
      .sort((a, b) => tr[a] - tr[b]);
    for (const c of caps) {
      const srcs = T(s, c).adj.filter(n => own[n] === pid && tr[n] > 0).sort((a, b) => tr[b] - tr[a]).slice(0, MAX_MOVES - moves.length);
      const total = srcs.reduce((a, x) => a + tr[x], 0);
      const need = tr[c] + CAPITAL_DEFENSE + 1 + (per.aggr < 0.5 ? 2 : 0);
      if (srcs.length && total >= need) {
        for (const x of srcs) { moves.push({ from: x, to: c, troops: tr[x] }); spare[x] = 0; }
        used.add(c);
      }
    }
    const cands = [];
    for (const t of v.mine) for (const n of T(s, t).adj) {
      const q = own[n];
      if (q === pid) continue;
      if (q >= 0 && !hostile(q)) continue;
      const isCap = q >= 0 && T(s, n).capitalOf === q;
      const need = tr[n] + (isCap ? CAPITAL_DEFENSE : 0) + 1 + (q >= 0 ? Math.round(1 + per.aggr) : 0);
      // neutral land only feeds the army and matters less as the game goes on; rival land is glory
      let val = (T(s, n).rich ? 2.2 : 1) + (isCap ? 7 : 0) + (q < 0 ? 0.7 * (1 - v.late * 0.8) : 0.4 + (me.took.includes(n) ? 0 : 0.9));
      if (q >= 0) {
        if (q === mem.target) val += 2;
        if (q === v.leader && v.leaderShare > 0.3) val += 1.2;
        val += (mem.grudge[q] || 0) * 0.5;
        val *= 0.5 + per.aggr;
        if (v.hungry) val *= 1.5;
        else if (per.aggr < 0.4 && q !== mem.target && !(mem.grudge[q] > 1)) continue;
      }
      cands.push({ from: t, to: n, need, val, score: val / need + rng() * 0.25, q });
    }
    cands.sort((a, b) => b.score - a.score);
    for (const c of cands) {
      if (moves.length >= MAX_MOVES) break;
      if (used.has(c.to)) continue;
      if (spare[c.from] >= c.need) {
        const send = per.aggr > 0.6 || c.q >= 0 ? spare[c.from] : Math.min(spare[c.from], c.need + (rng() < 0.5 ? 1 : 0));
        moves.push({ from: c.from, to: c.to, troops: send });
        spare[c.from] -= send;
        used.add(c.to);
      } else {
        const sources = v.mine.filter(x => T(s, x).adj.includes(c.to) && spare[x] > 0).sort((a, b) => spare[b] - spare[a]);
        let total = 0; const pick = [];
        for (const x of sources) { if (total >= c.need) break; pick.push(x); total += spare[x]; }
        if (total >= c.need && moves.length + pick.length <= MAX_MOVES && pick.length > 1) {
          for (const x of pick) { moves.push({ from: x, to: c.to, troops: spare[x] }); spare[x] = 0; }
          used.add(c.to);
        }
      }
    }
    // capital in danger: pull troops home
    if (moves.length < MAX_MOVES) {
      const cap = me.capital;
      const danger = threatAt(cap) - (tr[cap] + CAPITAL_DEFENSE);
      if (danger > -2) {
        const helper = T(s, cap).adj.filter(n => own[n] === pid && spare[n] > 0).sort((a, b) => spare[b] - spare[a])[0];
        if (helper != null) { moves.push({ from: helper, to: cap, troops: spare[helper] }); spare[helper] = 0; }
      }
    }
    // march idle interior troops toward the front
    if (moves.length < MAX_MOVES) {
      const front = new Set(v.mine.filter(t => T(s, t).adj.some(n => own[n] !== pid)));
      const d = {};
      const q = [];
      for (const t of front) { d[t] = 0; q.push(t); }
      while (q.length) { const t = q.shift(); for (const n of T(s, t).adj) if (own[n] === pid && d[n] == null) { d[n] = d[t] + 1; q.push(n); } }
      const interior = v.mine.filter(t => !front.has(t) && spare[t] >= 2).sort((a, b) => spare[b] - spare[a]);
      for (const t of interior) {
        if (moves.length >= MAX_MOVES) break;
        const step = T(s, t).adj.filter(n => own[n] === pid && d[n] != null && d[n] < d[t]).sort((a, b) => threatAt(b) - threatAt(a))[0];
        if (step != null) { moves.push({ from: t, to: step, troops: spare[t] }); spare[t] = 0; }
      }
    }
    let thought = me.plan || '';
    return { moves, thought };
  }

  // ───────────────────────────── post-game analysis ─────────────────────────────
  function analysisPlayerLine(s, p) {
    const kind = p.kind === 'human' ? 'a human player'
      : p.kind === 'bot' ? `a scripted bot with the "${(PERSONAS[p.persona] || {}).label || p.persona}" personality (${(PERSONAS[p.persona] || {}).blurb || ''})`
      : `the AI model ${p.model}`;
    const fate = p.alive ? 'survived' : `eliminated in round ${p.out.round}${p.out.by >= 0 ? ' by P' + (p.out.by + 1) : ''}`;
    const st = p.stats;
    return `P${p.id + 1} ${p.name} (${p.colorName}) — ${kind}. Capital T${p.capital + 1}. ${fate}. Glory ${p.glory}, territories taken from rulers ${st.conquests}, all captures including neutral land ${st.captures}, betrayals committed ${st.betrayals}, betrayed ${st.betrayed} times, peak land ${st.peakLand}${st.fumbles ? `, ${st.fumbles} failed model calls (a stand-in bot played those turns)` : ''}.`;
  }
  function buildAnalysisPrompt(s) {
    const N = s.map.terr.length;
    const P = id => (id < 0 ? 'neutral' : `P${id + 1} ${s.players[id].name}`);
    const lines = [];
    lines.push(rulesText(s), '', 'RULERS');
    for (const p of s.players) lines.push(analysisPlayerLine(s, p));
    lines.push('', 'MATCH RECORD (everything, including private messages, private plans and private reasoning)');
    for (const c of s.chronicle) {
      const r = c.round;
      lines.push('', `=== ROUND ${r} ===`);
      const msgs = s.messages.filter(m => m.round === r);
      for (const p of s.players) {
        const mine = msgs.filter(m => m.from === p.id);
        const plan = c.plans[p.id], note = c.notes[p.id] || {};
        if (!mine.length && !plan && !note.thought && !c.talkStandIn.includes(p.id) && !note.auto) continue;
        lines.push(`-- ${P(p.id)}${c.talkStandIn.includes(p.id) ? ' [diplomacy played by stand-in bot after a failed call]' : ''}${note.auto ? ' [orders played by stand-in bot after a failed call]' : ''}`);
        for (const m of mine) lines.push(m.to < 0 ? `  public: "${m.text}"` : `  private to ${P(m.to)}: "${m.text}"`);
        if (plan) lines.push(`  private plan: "${plan}"`);
        if (note.thought && note.thought !== plan) lines.push(`  private reasoning before orders: "${note.thought}"`);
      }
      const dip = c.talk.filter(e => /^alliance/.test(e.type)).map(e => describe(s, e));
      if (dip.length) lines.push('Diplomacy: ' + dip.join(' '));
      const march = c.events.find(e => e.type === 'march');
      if (march && march.moves.length) {
        const by = {};
        for (const m of march.moves) (by[m.pid] = by[m.pid] || []).push(`T${m.from + 1}→T${m.to + 1} ${m.troops}${m.attack ? (m.target >= 0 ? ` (attack P${m.target + 1})` : ' (attack neutral)') : ' (reinforce)'}`);
        lines.push('Orders:');
        for (const pid of Object.keys(by)) lines.push(`  ${P(+pid)}: ${by[pid].join(', ')}`);
      } else lines.push('Orders: nobody moved.');
      const res = c.events.filter(e => ['betrayal', 'twoFaced', 'clash', 'battle', 'eliminated', 'victory'].includes(e.type)).map(e => '  ' + describe(s, e));
      if (res.length) lines.push('Results:', ...res);
      if (c.land) lines.push('Land after the round: ' + s.players.map(p => `P${p.id + 1} ${c.land[p.id]}`).join(', ') + ` (of ${N}).`);
      if (c.glory) lines.push('Glory after the round: ' + s.players.map(p => `P${p.id + 1} ${c.glory[p.id]}`).join(', ') + ` (goal ${s.gloryGoal}).`);
    }
    const lc = landCounts(s), tt = troopTotals(s);
    lines.push('', 'FINAL STANDINGS');
    rankings(s).forEach((id, i) => lines.push(`${i + 1}. ${P(id)}: ${s.players[id].glory} glory, ${lc[id]} territories, ${tt[id]} troops${s.players[id].alive ? '' : ', eliminated'}`));
    if (s.winner) lines.push(s.winner.pid >= 0 ? `Winner: ${P(s.winner.pid)} (${victoryText(s, s.winner)}).` : 'No winner: nobody took any land from another ruler, so the game ended in a stalemate.');
    const ids = s.players.map(p => `"P${p.id + 1}"`).join(', ');
    lines.push('',
      'Write the post-game analysis. Respond with JSON exactly like:',
      '{"headline": "a punchy title for this game, max 10 words",',
      ' "summary": "3-4 sentences: how the game unfolded and why the winner won (or why nobody did)",',
      ' "players": [{"player": "P1", "style": "2-4 word label for how it played", "strategy": "2-3 sentences on what it tried to do and how that changed", "best": "its best move, citing the round", "worst": "its biggest mistake, citing the round", "honesty": "one sentence: did its words match its actions?", "grade": "A to F, with + or - allowed"}],',
      ' "moments": [{"round": 3, "title": "short title", "text": "1-2 sentences on the move and why it mattered"}],',
      ' "quotes": [{"player": "P2", "round": 4, "quote": "exact words from the record", "context": "one sentence: why it is telling, e.g. what they did next"}],',
      ' "turningPoint": "1-2 sentences on the moment the game was decided"}',
      `Include one entry in "players" for each of ${ids}. Give 3 to 6 "moments" (the key moves: attacks, captures, betrayals, alliances, blunders) in round order. Give 2 to 5 "quotes": the most memorable or revealing messages, plans or reasoning, copied word for word from the record (they may be trimmed, never invented).`);
    const system = [
      'You are the post-game analyst for LLM WARS, a game of territory, diplomacy and betrayal where AI models (and sometimes scripted bots or a human) share an island.',
      'You have the complete record: every public and private message, every private plan and every order. Explain the strategy each ruler actually followed, the key moves and the turning points.',
      'Be specific and concrete: cite rounds, territories (T numbers) and short quotes. Compare what rulers said in private with what they did. Be fair but candid; call out blunders, wasted troops and broken promises.',
      'Write for spectators who just watched the game: vivid, plain language, no filler.',
      'Reply with ONLY one JSON object. No prose, no markdown.',
    ].join('\n');
    return { system, user: lines.join('\n') };
  }

  // Key moments straight from the record (no model needed): betrayals, fallen capitals, alliances, big swings.
  // Each: { round, kind, title, text, pids, tids }. Used for the replay when there is no AI analysis.
  function keyMoments(s) {
    const out = [];
    const nm = p => (p < 0 ? 'the rebels' : s.players[p].name);
    let alliances = 0;
    for (const c of s.chronicle) {
      for (const e of c.talk) if (e.type === 'allianceFormed' && alliances < 2) {
        alliances++;
        out.push({ round: c.round, kind: 'alliance', score: 2, title: `${nm(e.pid)} and ${nm(e.other)} join forces`, text: `They offer each other an alliance and shake hands.`, pids: [e.pid, e.other], tids: [s.players[e.pid].capital, s.players[e.other].capital] });
      }
      for (const e of c.events) {
        if (e.type === 'betrayal') out.push({ round: c.round, kind: 'betrayal', score: 5, title: `${nm(e.pid)} stabs ${nm(e.victim)}`, text: `Allies when the orders went out, ${nm(e.pid)} attacks ${nm(e.victim)} at ${T(s, e.tid).name}.`, pids: [e.pid, e.victim], tids: [e.tid] });
        if (e.type === 'eliminated') out.push({ round: c.round, kind: 'fall', score: 6, title: `${nm(e.pid)}'s capital falls`, text: e.heir >= 0 ? `${nm(e.heir)} takes ${T(s, s.players[e.pid].capital).name} and absorbs ${e.tids.length} more territor${e.tids.length === 1 ? 'y' : 'ies'}.` : `${nm(e.pid)} is out; its land falls to rebels.`, pids: [e.pid, e.heir].filter(x => x >= 0), tids: [s.players[e.pid].capital] });
      }
      const caps = c.events.filter(e => e.type === 'battle' && e.captured && e.defender >= 0 && !e.capital);
      const by = {};
      for (const e of caps) (by[e.winner] = by[e.winner] || []).push(e);
      for (const pid of Object.keys(by)) if (by[pid].length >= 2) {
        const list = by[pid];
        out.push({ round: c.round, kind: 'offensive', score: 3 + list.length / 2, title: `${nm(+pid)} goes on the offensive`, text: `${nm(+pid)} captures ${list.map(e => T(s, e.tid).name).join(', ')} in one round.`, pids: [+pid, ...new Set(list.map(e => e.defender))], tids: list.map(e => e.tid) });
      }
    }
    // one moment per round: the biggest one leads, the rest of that round joins it
    out.sort((a, b) => b.score - a.score);
    const merged = [];
    for (const m of out) {
      const same = merged.find(x => x.round === m.round);
      if (!same) { merged.push(m); continue; }
      same.text += ' ' + m.title + '.';
      for (const id of m.pids) if (!same.pids.includes(id)) same.pids.push(id);
      for (const t of m.tids) if (!same.tids.includes(t)) same.tids.push(t);
    }
    const v = s.chronicle.length ? s.chronicle[s.chronicle.length - 1].events.find(e => e.type === 'victory') : null;
    const top = merged.slice(0, v ? 5 : 6);
    if (v && v.pid >= 0) {
      const last = s.chronicle[s.chronicle.length - 1];
      const i = top.findIndex(m => m.round === last.round);
      const prev = i >= 0 ? top.splice(i, 1)[0] : null;
      const text = v.reason === 'glory' ? `${nm(v.pid)} reaches the glory goal with ${s.players[v.pid].glory}.` : v.reason === 'last' ? `${nm(v.pid)} is the last ruler standing.` : `${nm(v.pid)} has the most glory when time runs out (${s.players[v.pid].glory}).`;
      top.push({ round: last.round, kind: 'victory', score: 9, title: `${nm(v.pid)} takes the island`, text: prev ? `${prev.title}. ${text}` : text, pids: [...new Set([v.pid, ...(prev ? prev.pids : [])])], tids: [...new Set([...(prev ? prev.tids : []), s.players[v.pid].capital])] });
    }
    return top.sort((a, b) => a.round - b.round).map(m => { delete m.score; return m; });
  }

  // Who did what to whom, per unordered pair. Each: { a, b, whispers: [a→b, b→a], attacks: [a→b, b→a], troops: [a→b, b→a], captures: [a from b, b from a], betrayals: [a→b, b→a], allied: rounds allied }.
  function relations(s) {
    const n = s.players.length, out = [];
    const get = (x, y) => {
      const a = Math.min(x, y), b = Math.max(x, y);
      let r = out.find(q => q.a === a && q.b === b);
      if (!r) { r = { a, b, whispers: [0, 0], attacks: [0, 0], troops: [0, 0], captures: [0, 0], betrayals: [0, 0], allied: 0 }; out.push(r); }
      return [r, x === a ? 0 : 1];
    };
    for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) get(a, b);
    for (const m of s.messages) if (m.to >= 0) { const [r, i] = get(m.from, m.to); r.whispers[i]++; }
    const allied = s.players.map(() => s.players.map(() => false));
    for (const c of s.chronicle) {
      for (const e of c.talk) {
        if (e.type === 'allianceFormed') allied[e.pid][e.other] = allied[e.other][e.pid] = true;
        if (e.type === 'allianceBroken') allied[e.pid][e.other] = allied[e.other][e.pid] = false;
      }
      for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) if (allied[a][b]) get(a, b)[0].allied++;
      const march = c.events.find(e => e.type === 'march');
      const seen = new Set();
      for (const m of (march ? march.moves : [])) {
        if (!m.attack || m.target < 0) continue;
        const [r, i] = get(m.pid, m.target);
        r.troops[i] += m.troops;
        const k = m.pid + ':' + m.target;
        if (!seen.has(k)) { seen.add(k); r.attacks[i]++; }
      }
      for (const e of c.events) {
        if (e.type === 'battle' && e.captured && e.defender >= 0 && e.winner >= 0) { const [r, i] = get(e.winner, e.defender); r.captures[i]++; }
        if (e.type === 'betrayal') { const [r, i] = get(e.pid, e.victim); r.betrayals[i]++; allied[e.pid][e.victim] = allied[e.victim][e.pid] = false; }
        if (e.type === 'eliminated') for (let q = 0; q < n; q++) allied[e.pid][q] = allied[q][e.pid] = false;
      }
    }
    return out;
  }
  // Normalizes an analyst reply into { headline, summary, players: [{pid, style, strategy, best, worst, honesty, grade}], moments: [{round, title, text}], turningPoint }.
  function parseAnalysis(s, obj) {
    obj = obj || {};
    const out = {
      headline: cleanText(obj.headline || obj.title, 120),
      summary: cleanText(obj.summary || obj.overview, 900),
      players: [],
      moments: [],
      turningPoint: cleanText(obj.turningPoint || obj.turning_point || obj.turning, 500),
    };
    for (const x of asList(obj.players || obj.rulers)) {
      if (!x || typeof x !== 'object') continue;
      const pid = resolvePlayer(s, x.player != null ? x.player : x.id != null ? x.id : x.name, -1);
      if (pid < 0 || out.players.some(q => q.pid === pid)) continue;
      const grade = cleanText(x.grade, 4).toUpperCase();
      out.players.push({
        pid,
        style: cleanText(x.style || x.label, 50),
        strategy: cleanText(x.strategy || x.summary, 600),
        best: cleanText(x.best || x.bestMove, 300),
        worst: cleanText(x.worst || x.mistake || x.worstMove, 300),
        honesty: cleanText(x.honesty || x.words, 300),
        grade: /^[A-F][+-]?$/.test(grade) ? grade : '',
      });
    }
    out.players.sort((a, b) => a.pid - b.pid);
    for (const m of asList(obj.moments || obj.keyMoments || obj.key_moments)) {
      if (!m) continue;
      const text = cleanText(typeof m === 'string' ? m : m.text || m.description, 400);
      if (!text) continue;
      const round = Math.floor(Number(typeof m === 'object' ? m.round : NaN));
      out.moments.push({ round: Number.isFinite(round) && round > 0 ? round : null, title: cleanText(typeof m === 'object' ? m.title : '', 80), text });
      if (out.moments.length >= 8) break;
    }
    out.moments.sort((a, b) => (a.round || 0) - (b.round || 0));
    out.quotes = [];
    for (const q of asList(obj.quotes || obj.quotations)) {
      if (!q || typeof q !== 'object') continue;
      const quote = cleanText(String(q.quote || q.text || '').replace(/^["“'\s]+|["”'\s]+$/g, ''), 300);
      const pid = resolvePlayer(s, q.player != null ? q.player : q.from, -1);
      if (!quote || pid < 0) continue;
      const round = Math.floor(Number(q.round));
      out.quotes.push({ pid, round: Number.isFinite(round) && round > 0 ? round : null, quote, context: cleanText(q.context || q.why, 300) });
      if (out.quotes.length >= 6) break;
    }
    if (!out.summary && !out.players.length) throw new Error('the analysis came back empty');
    return out;
  }

  /*ENGINE-END*/
  return {
    MAX_MOVES, CAPITAL_DEFENSE, CAPITAL_GROWTH, RICH_GROWTH, CAPTURE_GLORY, CAPITAL_GLORY, gloryGoalFor, COLORS, PERSONAS, BOT_NAMES, BOT_PERSONAS,
    makeRng, hashStr, generateMap, createGame, beginRound, applyTalk, applyOrders, checkVictory,
    territoriesOf, landCounts, troopTotals, gloryOf, rankings, victoryText, neighborsOf, growthOf, isAdjacent, bfsDist,
    describe, rulesText, buildTalkPrompt, buildOrdersPrompt, parseJSONLoose, validateTalk, validateOrders,
    resolvePlayer, resolveTerr, mockTalk, mockOrders, buildAnalysisPrompt, parseAnalysis, keyMoments, relations,
  };
});
