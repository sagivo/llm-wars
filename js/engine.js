/* LLM Wars — pure game engine.
 * No DOM, no network. Every random choice flows through world.rng (mulberry32),
 * so the same seed + mock policy produces a byte-identical match.
 * Loaded as a classic <script> in the browser (window.Engine) and via require() in Node tests.
 */
/*ENGINE-BEGIN*/
(function (root, factory) {
  const E = factory();
  if (typeof module === 'object' && module.exports) module.exports = E;
  else root.Engine = E;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ───────────────────────────── constants ─────────────────────────────
  const NAMES = ['Aldermark', 'Brevia', 'Caldora', 'Dunmere', 'Elyra', 'Fenwick', 'Galdor', 'Hollin',
    'Istra', 'Jorvik', 'Kestrel', 'Lumen', 'Morrow', 'Norvale', 'Ostara', 'Pellam',
    'Quillon', 'Rhyse', 'Sorrel', 'Tamsin', 'Umber', 'Vesper', 'Wrenna', 'Yarrow'];
  const ARCHETYPES = ['Raider', 'Steward', 'Schemer', 'Merchant', 'Warlord', 'Hermit'];
  const ARCH_DESC = {
    Raider: 'an opportunist who lives off plunder and demands tribute from the weak',
    Steward: 'a builder and farmer who prizes peace, full granaries and growing towns',
    Schemer: 'a smiling plotter: alliances are tools and every friend is a future meal',
    Merchant: 'a trader who believes every border is a market and every war a bad deal',
    Warlord: 'a conqueror who respects only strength and counts banners, not words',
    Hermit: 'an isolationist who fortifies, keeps quiet and wants to be left alone',
  };
  const AGGRESSIVE = { Raider: 1, Warlord: 1, Schemer: 1 };
  const SEASONS = ['calm', 'bountiful', 'drought', 'plague', 'goldrush'];
  const SEASON_DESC = {
    calm: 'calm skies, nothing unusual',
    bountiful: 'crops grow twice as fast',
    drought: 'growing crops may wither at dawn (15% each)',
    plague: 'kingdoms with more than 3 people may lose one each dawn (25%)',
    goldrush: 'mines refill faster (+3/dawn, up to 7 ore)',
  };
  const ACTIONS = ['harvest', 'plant', 'mine', 'build_house', 'eat', 'train', 'fortify', 'claim',
    'raid', 'share', 'trade_offer', 'honor', 'move', 'rest'];

  const CONFIG_SCHEMA = [
    // World
    { key: 'width', group: 'World', label: 'Map width', def: 24, min: 8, max: 48, step: 2, help: 'Columns of hexes (even, the map wraps)' },
    { key: 'height', group: 'World', label: 'Map height', def: 16, min: 8, max: 32, help: 'Rows of hexes' },
    { key: 'playerCount', group: 'World', label: 'Kingdoms', def: 4, min: 2, max: 24 },
    { key: 'ticksPerDay', group: 'World', label: 'Ticks per day', def: 8, min: 4, max: 12 },
    { key: 'maxDays', group: 'World', label: 'Max days', def: 30, min: 5, max: 200 },
    { key: 'endMode', group: 'World', label: 'End mode', def: 'timed', options: ['timed', 'dominion', 'last_stand', 'open'], help: 'War modes (dominion, last stand) drop shields and metal upkeep, add +1 attack, and capital capture kills' },
    { key: 'dominionPct', group: 'World', label: 'Dominion %', def: 25, min: 20, max: 80, help: 'Share of the map that wins outright' },
    { key: 'seasonDays', group: 'World', label: 'Season length (days)', def: 6, min: 0, max: 12, help: '0 disables seasons' },
    // Caps
    { key: 'startFood', group: 'Caps', label: 'Start food', def: 12, min: 0, max: 40 },
    { key: 'startMetal', group: 'Caps', label: 'Start metal', def: 8, min: 0, max: 40 },
    { key: 'startPop', group: 'Caps', label: 'Start pop', def: 2, min: 1, max: 12 },
    { key: 'startArmy', group: 'Caps', label: 'Start army', def: 1, min: 0, max: 12 },
    { key: 'startStamina', group: 'Caps', label: 'Start stamina', def: 4, min: 0, max: 12 },
    { key: 'foodCap', group: 'Caps', label: 'Food cap', def: 40, min: 10, max: 200 },
    { key: 'metalCap', group: 'Caps', label: 'Metal cap', def: 40, min: 10, max: 200 },
    { key: 'popBaseCap', group: 'Caps', label: 'Homeless pop cap', def: 2, min: 1, max: 10 },
    { key: 'housePop', group: 'Caps', label: 'Pop per house', def: 4, min: 1, max: 10 },
    { key: 'maxHousesPerTile', group: 'Caps', label: 'Houses per tile', def: 3, min: 1, max: 6 },
    { key: 'startHouses', group: 'Caps', label: 'Start houses', def: 1, min: 0, max: 6 },
    { key: 'armyCap', group: 'Caps', label: 'Army cap', def: 12, min: 4, max: 30 },
    { key: 'armyMoveRange', group: 'Caps', label: 'Army move range', def: 3, min: 1, max: 6 },
    { key: 'staminaCap', group: 'Caps', label: 'Stamina cap', def: 6, min: 3, max: 12 },
    { key: 'staminaPerDawn', group: 'Caps', label: 'Stamina per dawn', def: 3, min: 1, max: 6 },
    { key: 'shieldCap', group: 'Caps', label: 'Shield cap', def: 2, min: 0, max: 4 },
    { key: 'raidLootMax', group: 'Caps', label: 'Raid loot max', def: 3, min: 1, max: 10 },
    { key: 'freeLand', group: 'Caps', label: 'Free land (no supply cost)', def: 18, min: 4, max: 40 },
    { key: 'supplyPerTiles', group: 'Caps', label: 'Tiles per supply food', def: 6, min: 2, max: 10 },
    // Costs
    { key: 'plantCostFood', group: 'Costs', label: 'Plant cost (food)', def: 1, min: 0, max: 5 },
    { key: 'eatStaminaGain', group: 'Costs', label: 'Eat stamina gain', def: 2, min: 1, max: 6 },
    { key: 'trainCostMetal', group: 'Costs', label: 'Train cost (metal)', def: 2, min: 0, max: 10 },
    { key: 'trainCostStamina', group: 'Costs', label: 'Train cost (stamina)', def: 1, min: 0, max: 5 },
    { key: 'houseCostMetal', group: 'Costs', label: 'House cost (metal)', def: 2, min: 0, max: 10 },
    { key: 'letterRange', group: 'Costs', label: 'Letter range (hexes)', def: 2, min: 1, max: 10 },
    { key: 'maxLetters', group: 'Costs', label: 'Letters per tick', def: 3, min: 0, max: 10 },
    { key: 'sentencesPerMsg', group: 'Costs', label: 'Sentences per message', def: 2, min: 1, max: 5 },
  ];
  const DEFAULT_CONFIG = {};
  CONFIG_SCHEMA.forEach(s => { DEFAULT_CONFIG[s.key] = s.def; });

  function normalizeConfig(input) {
    const c = Object.assign({}, DEFAULT_CONFIG, input || {});
    for (const s of CONFIG_SCHEMA) {
      if (s.options) { if (!s.options.includes(c[s.key])) c[s.key] = s.def; continue; }
      let v = Math.round(Number(c[s.key]));
      if (!Number.isFinite(v)) v = s.def;
      c[s.key] = Math.max(s.min, Math.min(s.max, v));
    }
    if (c.width % 2) c.width += c.width < 48 ? 1 : -1; // odd-q wrapping needs an even width
    c.startHouses = Math.min(c.startHouses, c.maxHousesPerTile);
    c.startPop = Math.min(c.startPop, c.startHouses > 0 ? c.startHouses * c.housePop : c.popBaseCap);
    c.startArmy = Math.min(c.startArmy, c.startPop, c.armyCap);
    c.startFood = Math.min(c.startFood, c.foodCap);
    c.startMetal = Math.min(c.startMetal, c.metalCap);
    c.startStamina = Math.min(c.startStamina, c.staminaCap);
    c.playerCount = Math.min(c.playerCount, Math.floor(c.width * c.height / 6));
    return c;
  }

  // ───────────────────────────── rng ─────────────────────────────
  function makeRng(seed) {
    let a = (seed >>> 0) || 1;
    const rng = function () {
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    rng.getState = () => a >>> 0;
    rng.setState = s => { a = s | 0; };
    return rng;
  }
  const pickR = (w, arr) => arr.length ? arr[Math.floor(w.rng() * arr.length)] : undefined;

  // ───────────────────────────── hex geometry (flat-top, odd-q, torus) ─────────────────────────────
  const D_EVEN = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 0], [-1, -1]];
  const D_ODD = [[0, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
  const mod = (a, n) => ((a % n) + n) % n;
  function wrapXY(w, x, y) { return [mod(x, w.config.width), mod(y, w.config.height)]; }
  function idx(w, x, y) { const W = w.config.width, H = w.config.height; return mod(y, H) * W + mod(x, W); }
  function cellAt(w, x, y) { return w.cells[idx(w, x, y)]; }
  function neighbors(w, x, y) {
    const d = (x & 1) ? D_ODD : D_EVEN;
    return d.map(([dx, dy]) => cellAt(w, x + dx, y + dy));
  }
  function toCube(x, y) { const q = x, r = y - (x - (x & 1)) / 2; return [q, r, -q - r]; }
  function hexDist(w, x1, y1, x2, y2) {
    const W = w.config.width, H = w.config.height;
    const a = toCube(x1, y1);
    let best = Infinity;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const b = toCube(x2 + i * W, y2 + j * H);
      const d = Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
      if (d < best) best = d;
    }
    return best;
  }

  // ───────────────────────────── helpers ─────────────────────────────
  const isWarMode = c => c.endMode === 'dominion' || c.endMode === 'last_stand';
  const absTick = w => (w.day - 1) * w.config.ticksPerDay + w.tick;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const label = k => `${k.name}`;
  function ownedCells(w, id) { return w.cells.filter(c => c.owner === id); }
  function landCounts(w) { const out = w.kingdoms.map(() => 0); for (const c of w.cells) if (c.owner != null) out[c.owner]++; return out; }
  function popCap(w, k) {
    let h = 0;
    for (const c of w.cells) if (c.owner === k.id) h += c.houses;
    return h > 0 ? h * w.config.housePop : w.config.popBaseCap;
  }
  function housesOf(w, id) { let h = 0; for (const c of w.cells) if (c.owner === id) h += c.houses; return h; }
  function dawnNeeds(w, k, land) {
    const C = w.config;
    if (land == null) land = ownedCells(w, k.id).length;
    const supply = Math.ceil(Math.max(0, land - C.freeLand) / C.supplyPerTiles);
    return { food: k.pop + supply, supply, metal: isWarMode(C) ? 0 : Math.ceil(k.army / 2) };
  }
  function kingdomDistance(w, a, b) {
    const A = ownedCells(w, a), B = ownedCells(w, b);
    if (!A.length || !B.length) return Infinity;
    let best = Infinity;
    for (const p of A) for (const q of B) { const d = hexDist(w, p.x, p.y, q.x, q.y); if (d < best) { best = d; if (best <= 1) return best; } }
    return best;
  }
  function adjacentKingdoms(w, k) {
    const set = new Set();
    for (const c of w.cells) if (c.owner === k.id) for (const n of neighbors(w, c.x, c.y)) {
      if (n.owner != null && n.owner !== k.id && w.kingdoms[n.owner].alive) set.add(n.owner);
    }
    return [...set].sort((a, b) => a - b);
  }
  function isFrontier(w, c) { return neighbors(w, c.x, c.y).some(n => n.owner !== c.owner); }

  function emit(w, type, data) {
    const e = Object.assign({ type, t: absTick(w), day: w.day, tick: w.tick }, data || {});
    w.events.push(e);
    if (typeof w.onEvent === 'function') { try { w.onEvent(e, w); } catch (err) { /* UI hooks never break the engine */ } }
    return e;
  }

  // ───────────────────────────── army groups ─────────────────────────────
  function homeCell(w, k) {
    const cap = cellAt(w, k.capital.x, k.capital.y);
    if (cap.owner === k.id) return cap;
    const own = ownedCells(w, k.id);
    if (!own.length) return null;
    let best = own[0];
    for (const c of own) if (c.houses > best.houses) best = c;
    return best;
  }
  function newGroup(k, x, y, size, intent) {
    k.groupSeq = (k.groupSeq || 0) + 1;
    const g = { id: 'g' + k.groupSeq, x, y, size, intent: intent || 'village', heading: null, moving: false, from: null };
    k.armyGroups.push(g);
    return g;
  }
  function nearestOwned(w, k, x, y) {
    let best = null, bd = Infinity;
    for (const c of w.cells) if (c.owner === k.id) {
      const d = hexDist(w, x, y, c.x, c.y);
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function normalizeArmyGroups(w, k) {
    if (!k.alive) { k.armyGroups = []; k.army = 0; return; }
    const keep = [];
    for (const g of k.armyGroups) {
      if (!(g.size > 0)) continue;
      [g.x, g.y] = wrapXY(w, g.x, g.y);
      if (cellAt(w, g.x, g.y).owner !== k.id) {
        const n = nearestOwned(w, k, g.x, g.y);
        if (!n) continue;
        g.from = g.from || [g.x, g.y]; g.x = n.x; g.y = n.y; g.moving = true; g.retreated = true;
      }
      const same = keep.find(o => o.x === g.x && o.y === g.y);
      if (same) { same.size += g.size; same.moving = same.moving || g.moving; } else keep.push(g);
    }
    k.armyGroups = keep;
    let sum = keep.reduce((s, g) => s + g.size, 0);
    if (sum === 0 && k.army > 0) {
      const h = homeCell(w, k);
      if (h) { newGroup(k, h.x, h.y, k.army); sum = k.army; }
    }
    k.army = sum;
    if (k.armyGroups.length) { k.armyPos = { x: k.armyGroups[0].x, y: k.armyGroups[0].y }; k.armyIntent = k.armyGroups[0].intent; }
  }
  function setArmy(w, k, n) {
    n = Math.max(0, n | 0);
    let sum = k.armyGroups.reduce((s, g) => s + g.size, 0);
    if (n < sum) {
      let cut = sum - n;
      const order = k.armyGroups.slice().sort((a, b) => a.size - b.size);
      for (const g of order) { if (!cut) break; const t = Math.min(cut, g.size); g.size -= t; cut -= t; }
    } else if (n > sum) {
      const add = n - sum;
      if (k.armyGroups.length) k.armyGroups[0].size += add;
      else { const h = homeCell(w, k); if (h) newGroup(k, h.x, h.y, add); }
    }
    k.army = n;
    normalizeArmyGroups(w, k);
  }
  function clampPopArmy(w, k) {
    const cap = popCap(w, k);
    if (k.pop > cap) k.pop = Math.max(1, cap);
    if (k.army > Math.min(w.config.armyCap, k.pop)) setArmy(w, k, Math.min(w.config.armyCap, k.pop));
  }

  // ───────────────────────────── world creation ─────────────────────────────
  function createWorld(cfgIn, seed, roster) {
    const config = normalizeConfig(cfgIn);
    seed = (seed == null ? Math.floor(Math.random() * 2 ** 31) : seed) >>> 0;
    const rng = makeRng(seed);
    const W = config.width, H = config.height;
    const w = {
      config, seed, rng, day: 1, tick: 0, cells: [], kingdoms: [], events: [], snapshots: [],
      over: false, winner: null, how: null, curfewUntil: -1, silenceUntil: -1,
      season: { name: 'calm', startDay: 1, next: null },
      skirmish: {}, lastHostile: {}, proposals: {}, offerSeq: 0,
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const r = rng();
      const terrain = r < 0.29 ? 'field' : r < 0.43 ? 'mine' : r < 0.58 ? 'forest' : r < 0.68 ? 'hill' : 'plain';
      const crop = terrain === 'field' && rng() < 0.42 ? 1 : 0;
      const ore = terrain === 'mine' ? 3 + Math.floor(rng() * 3) : 0;
      w.cells.push({ x, y, owner: null, terrain, crop, ore, shield: 0, houses: 0, unrest: 0 });
    }
    // capitals: greedy max-min placement
    const caps = [];
    for (let i = 0; i < config.playerCount; i++) {
      let best = null, bestD = -1;
      for (let t = 0; t < 400; t++) {
        const x = Math.floor(rng() * W), y = Math.floor(rng() * H);
        if (caps.some(c => c.x === x && c.y === y)) continue;
        const d = caps.length ? Math.min(...caps.map(c => hexDist(w, x, y, c.x, c.y))) : 999;
        if (d > bestD) { bestD = d; best = { x, y }; }
        if (!caps.length) break;
      }
      caps.push(best);
    }
    const capSet = new Set(caps.map(c => idx(w, c.x, c.y)));
    roster = roster || [];
    caps.forEach((cp, i) => {
      const c = cellAt(w, cp.x, cp.y);
      c.terrain = 'plain'; c.crop = 0; c.ore = 0; c.houses = config.startHouses; c.owner = i;
      const ns = neighbors(w, cp.x, cp.y).filter(n => !capSet.has(idx(w, n.x, n.y)));
      if (ns.length && !ns.some(n => n.terrain === 'mine')) {
        const m = ns[Math.floor(rng() * ns.length)];
        m.terrain = 'mine'; m.crop = 0; m.ore = 3 + Math.floor(rng() * 3);
      }
      const r = roster[i] || {};
      const k = {
        id: i, name: (r.name || NAMES[i % NAMES.length]) + ' #' + (i + 1), color: i, alive: true,
        pop: config.startPop, army: 0, armyGroups: [], groupSeq: 0, capital: { x: cp.x, y: cp.y },
        food: config.startFood, metal: config.startMetal, stamina: config.startStamina,
        goal: ARCHETYPES.includes(r.archetype) ? r.archetype : ARCHETYPES[i % ARCHETYPES.length],
        selfNote: '', bulletin: '', bulletinT: -1, inbox: [], relations: {}, atWar: [], allies: [], tributeTo: {},
        pendingOffers: [], talkModel: r.model || 'mock', actModel: r.model || 'mock', mutedUntil: -1,
        usage: { calls: 0, fails: 0, inTok: 0, outTok: 0, cost: 0, ms: 0 },
        lastAct: null, lastNote: '', lastThinkBy: null,
        stats: { captured: 0, lost: 0, raids: 0, repelled: 0, betrayals: 0, betrayed: 0, letters: 0, bulletins: 0, gifts: 0, trades: 0, peakLand: 1, fellAt: null },
      };
      w.kingdoms.push(k);
    });
    for (const k of w.kingdoms) {
      for (const o of w.kingdoms) if (o.id !== k.id) k.relations[o.id] = 0;
      if (config.startArmy > 0) newGroup(k, k.capital.x, k.capital.y, config.startArmy, 'village');
      k.army = config.startArmy;
      normalizeArmyGroups(w, k);
    }
    emit(w, 'Control', { action: 'match_start', seed, players: w.kingdoms.map(k => ({ id: k.id, name: k.name, goal: k.goal, model: k.actModel })) });
    w.snapshots.push(snapshot(w));
    return w;
  }

  // ───────────────────────────── legality ─────────────────────────────
  function claimCandidates(w, k) {
    const out = new Map();
    for (const g of k.armyGroups) for (const n of neighbors(w, g.x, g.y)) {
      if (n.owner == null) { const key = idx(w, n.x, n.y); if (!out.has(key)) out.set(key, { cell: n, groups: [] }); out.get(key).groups.push(g); }
    }
    return [...out.values()];
  }
  function raidCandidates(w, k, targetId) {
    const out = new Map();
    for (const g of k.armyGroups) for (const n of neighbors(w, g.x, g.y)) {
      if (n.owner == null || n.owner === k.id || !w.kingdoms[n.owner].alive) continue;
      if (targetId != null && n.owner !== targetId) continue;
      const key = idx(w, n.x, n.y);
      if (!out.has(key)) out.set(key, { cell: n, groups: [] });
      out.get(key).groups.push(g);
    }
    return [...out.values()];
  }
  function moveReach(w, k, g) {
    const R = w.config.armyMoveRange, seen = new Map(), q = [[g.x, g.y, 0]];
    seen.set(idx(w, g.x, g.y), 0);
    while (q.length) {
      const [x, y, d] = q.shift();
      if (d >= R) continue;
      for (const n of neighbors(w, x, y)) {
        const key = idx(w, n.x, n.y);
        if (n.owner !== k.id || seen.has(key)) continue;
        seen.set(key, d + 1); q.push([n.x, n.y, d + 1]);
      }
    }
    seen.delete(idx(w, g.x, g.y));
    return [...seen.keys()].map(i => w.cells[i]);
  }
  function canPay(k, b) { return (k.food >= (b.food || 0)) && (k.metal >= (b.metal || 0)); }

  function legalActions(w, k) {
    if (!k.alive) return [];
    const C = w.config, out = [], now = absTick(w);
    const own = ownedCells(w, k.id);
    const fields = own.filter(c => c.terrain === 'field');
    if (k.stamina >= 1 && fields.some(c => c.crop >= 2)) out.push({ act: 'harvest', ripe: fields.filter(c => c.crop >= 2).length });
    if (k.food >= C.plantCostFood && fields.some(c => c.crop === 0)) out.push({ act: 'plant', empty: fields.filter(c => c.crop === 0).length });
    if (k.stamina >= 1 && own.some(c => c.terrain === 'mine' && c.ore > 0)) out.push({ act: 'mine', ore: own.filter(c => c.terrain === 'mine').reduce((s, c) => s + c.ore, 0) });
    if (k.metal >= C.houseCostMetal && k.stamina >= 1 && own.some(c => c.houses < C.maxHousesPerTile)) out.push({ act: 'build_house' });
    if (k.food >= 1 && k.stamina <= C.staminaCap - C.eatStaminaGain + 1) out.push({ act: 'eat' });
    if (k.metal >= C.trainCostMetal && k.stamina >= C.trainCostStamina && k.army < Math.min(C.armyCap, k.pop)) out.push({ act: 'train' });
    if (k.stamina >= 1 && C.shieldCap > 0 && own.some(c => c.shield < C.shieldCap)) out.push({ act: 'fortify' });
    if (k.stamina >= 1) {
      const cc = claimCandidates(w, k);
      if (cc.length) out.push({ act: 'claim', options: { field: cc.filter(c => c.cell.terrain === 'field').length, mine: cc.filter(c => c.cell.terrain === 'mine').length, any: cc.length } });
    }
    if (now >= w.curfewUntil && k.stamina >= 1 && k.army >= 1) {
      const t = [...new Set(raidCandidates(w, k).map(c => c.cell.owner))].sort((a, b) => a - b);
      if (t.length) out.push({ act: 'raid', targets: t });
    }
    const adj = adjacentKingdoms(w, k);
    if (k.food >= 2 && adj.length) out.push({ act: 'share', targets: adj });
    if (adj.length) out.push({ act: 'trade_offer', targets: adj });
    const offers = k.pendingOffers.filter(o => w.kingdoms[o.from].alive && canPay(k, o.get) && canPay(w.kingdoms[o.from], o.give));
    if (offers.length) out.push({ act: 'honor', offers: offers.map(o => ({ id: o.id, from: o.from, give: o.give, get: o.get })) });
    if (k.army > 0 && own.length > 1) out.push({ act: 'move', groups: k.armyGroups.map(g => ({ id: g.id, x: g.x, y: g.y, size: g.size })) });
    out.push({ act: 'rest' });
    return out;
  }
  function legalIndex(list) { const m = {}; for (const a of list) m[a.act] = a; return m; }

  // ───────────────────────────── diplomacy ─────────────────────────────
  function rel(w, a, b) { return w.kingdoms[a].relations[b] || 0; }
  function setRel(w, a, b, v) { w.kingdoms[a].relations[b] = clamp(Math.round(v), -100, 100); }
  function changeRel(w, a, b, d) {
    setRel(w, a, b, rel(w, a, b) + d);
    if (d > 0) maybeAlliance(w, a, b, 'trust');
  }
  const isAllied = (w, a, b) => w.kingdoms[a].allies.includes(b);
  const isAtWar = (w, a, b) => w.kingdoms[a].atWar.includes(b);
  function formAlliance(w, a, b, cause) {
    if (isAllied(w, a, b) || isAtWar(w, a, b)) return false;
    w.kingdoms[a].allies.push(b); w.kingdoms[b].allies.push(a);
    emit(w, 'Alliance', { a, b, cause });
    return true;
  }
  function maybeAlliance(w, a, b, cause) {
    if (!w.kingdoms[a].alive || !w.kingdoms[b].alive) return;
    if (rel(w, a, b) >= 60 && rel(w, b, a) >= 60) formAlliance(w, a, b, cause);
  }
  function breakAlliance(w, a, b, cause) {
    if (!isAllied(w, a, b)) return;
    const A = w.kingdoms[a], B = w.kingdoms[b];
    A.allies = A.allies.filter(x => x !== b); B.allies = B.allies.filter(x => x !== a);
    emit(w, 'AllianceBroken', { a, b, cause });
  }
  function declareWar(w, a, b, cause) {
    if (isAtWar(w, a, b)) return;
    breakAlliance(w, a, b, 'war');
    w.kingdoms[a].atWar.push(b); w.kingdoms[b].atWar.push(a);
    emit(w, 'War', { a, b, cause });
  }
  function makePeace(w, a, b, cause) {
    if (!isAtWar(w, a, b)) return;
    const A = w.kingdoms[a], B = w.kingdoms[b];
    A.atWar = A.atWar.filter(x => x !== b); B.atWar = B.atWar.filter(x => x !== a);
    emit(w, 'Peace', { a, b, cause });
    changeRel(w, a, b, 10); changeRel(w, b, a, 10);
  }
  function hostileAct(w, a, b, kind) {
    const now = absTick(w), C = w.config, win = 3 * C.ticksPerDay;
    const key = a + '>' + b, rkey = b + '>' + a;
    const prior = (w.skirmish[key] || []).concat(w.skirmish[rkey] || []).filter(t => t > now - win);
    (w.skirmish[key] = w.skirmish[key] || []).push(now);
    w.lastHostile[Math.min(a, b) + '-' + Math.max(a, b)] = now;
    const A = w.kingdoms[a], B = w.kingdoms[b];
    const betrayal = isAllied(w, a, b) || rel(w, b, a) >= 25;
    if (betrayal) {
      emit(w, 'Betrayal', { a, b, kind, wasAllied: isAllied(w, a, b) });
      A.stats.betrayals++; B.stats.betrayed++;
      breakAlliance(w, a, b, 'betrayal');
      setRel(w, b, a, -60); setRel(w, a, b, Math.min(rel(w, a, b), -10));
    } else {
      changeRel(w, b, a, -25); changeRel(w, a, b, -8);
      if (prior.length && !isAtWar(w, a, b)) declareWar(w, a, b, 'repeated raids');
    }
  }

  // ───────────────────────────── falls ─────────────────────────────
  function fall(w, victim, by) {
    const V = w.kingdoms[victim];
    if (!V.alive) return;
    V.alive = false; V.army = 0; V.armyGroups = []; V.stats.fellAt = absTick(w);
    let n = 0;
    for (const c of w.cells) if (c.owner === victim) {
      if (by != null && by >= 0) { c.owner = by; c.unrest = 1; } else { c.owner = null; c.unrest = 0; }
      c.shield = 0; n++;
    }
    for (const k of w.kingdoms) {
      k.atWar = k.atWar.filter(x => x !== victim); k.allies = k.allies.filter(x => x !== victim);
      k.pendingOffers = k.pendingOffers.filter(o => o.from !== victim);
    }
    V.atWar = []; V.allies = []; V.pendingOffers = [];
    emit(w, 'Fall', { k: victim, by: by == null ? -1 : by, tiles: n });
    if (by != null && by >= 0) normalizeArmyGroups(w, w.kingdoms[by]);
  }

  // ───────────────────────────── combat ─────────────────────────────
  function raid(w, k, targetId, mode) {
    const C = w.config, war = isWarMode(C);
    mode = mode === 'pillage' ? 'pillage' : 'conquer';
    let cands = raidCandidates(w, k, targetId);
    if (!cands.length) return null;
    const D = w.kingdoms[cands[0].cell.owner];
    const stA = k.stamina; k.stamina -= 1;
    const scored = cands.map(c => {
      const attacking = c.groups.reduce((s, g) => s + g.size, 0);
      const defG = D.armyGroups.filter(g => g.x === c.cell.x && g.y === c.cell.y);
      const defending = defG.reduce((s, g) => s + g.size, 0);
      const place = c.cell.houses > 0 ? 2 : c.cell.terrain === 'mine' ? 1 : 0;
      const pA = attacking + (stA >= 3 ? 1 : 0) + (war ? 1 : 0);
      const pD = defending + (war ? 0 : place + c.cell.shield) + (D.stamina >= 3 ? 1 : 0);
      const isCap = c.cell.x === D.capital.x && c.cell.y === D.capital.y;
      let score = mode === 'pillage' ? c.cell.crop * 2 + Math.min(1, c.cell.shield) - (defending * 2 >= attacking ? 3 : 0) : (pA - pD) + (isCap && war ? 1.5 : 0) + c.cell.houses * 0.2;
      return { c, attacking, defending, defG, pA, pD, score };
    });
    const top = Math.max(...scored.map(s => s.score));
    const s = pickR(w, scored.filter(x => x.score === top));
    const cell = s.c.cell, atk = s.c.groups.slice().sort((a, b) => b.size - a.size)[0];
    const ev = { a: k.id, d: D.id, x: cell.x, y: cell.y, mode, attacking: s.attacking, defending: s.defending, pA: s.pA, pD: s.pD, winnerId: -1, captured: false, loot: 0, lossA: 0, lossD: 0, fromX: atk.x, fromY: atk.y };
    const lose = (groups, n) => { let left = n; for (const g of groups) { const t = Math.min(left, g.size); g.size -= t; left -= t; if (!left) break; } return n - left; };
    k.stats.raids++;
    if (mode === 'pillage') {
      cell.crop = cell.terrain === 'field' ? 0 : cell.crop;
      if (cell.shield > 0) cell.shield -= 1;
      const loot = Math.min(C.raidLootMax, D.food);
      D.food -= loot; k.food = Math.min(C.foodCap, k.food + loot); ev.loot = loot;
      if (s.defending * 2 >= s.attacking) { atk.size -= 1; ev.lossA = 1; ev.ambush = true; }
      ev.winnerId = ev.ambush ? -1 : k.id;
    } else if (s.pA > s.pD) {
      ev.lossD = lose(s.defG, Math.min(s.defending, Math.max(1, Math.ceil(s.attacking / 2))));
      cell.owner = k.id; cell.shield = 0; cell.unrest = 2;
      atk.from = [atk.x, atk.y]; atk.x = cell.x; atk.y = cell.y; atk.moving = true;
      const loot = Math.min(C.raidLootMax, D.food);
      D.food -= loot; k.food = Math.min(C.foodCap, k.food + loot);
      ev.loot = loot; ev.winnerId = k.id; ev.captured = true;
      k.stats.captured++; D.stats.lost++;
      const wasCapital = cell.x === D.capital.x && cell.y === D.capital.y;
      ev.capital = wasCapital;
      normalizeArmyGroups(w, D);
      clampPopArmy(w, D);
      normalizeArmyGroups(w, k);
      emit(w, 'Combat', ev);
      hostileAct(w, k.id, D.id, mode);
      const left = ownedCells(w, D.id).length;
      if ((wasCapital && war) || left === 0) { fall(w, D.id, k.id); }
      else if (wasCapital) { const h = homeCell(w, D); if (h) D.capital = { x: h.x, y: h.y }; }
      return ev;
    } else if (s.pD > s.pA) {
      atk.size -= 1; ev.lossA = 1; ev.winnerId = D.id; D.stats.repelled++;
    } else {
      atk.size -= 1; ev.lossA = 1;
      ev.lossD = lose(s.defG, 1);
      k.food = Math.max(0, k.food - 1); D.food = Math.max(0, D.food - 1);
    }
    normalizeArmyGroups(w, k); normalizeArmyGroups(w, D);
    emit(w, 'Combat', ev);
    hostileAct(w, k.id, D.id, mode);
    return ev;
  }

  // ───────────────────────────── action execution ─────────────────────────────
  function bestBy(w, arr, scoreFn) {
    if (!arr.length) return null;
    let top = -Infinity, pool = [];
    for (const a of arr) { const s = scoreFn(a); if (s > top) { top = s; pool = [a]; } else if (s === top) pool.push(a); }
    return pickR(w, pool);
  }
  function rivalCapitals(w, k) { return w.kingdoms.filter(o => o.alive && o.id !== k.id).map(o => o.capital); }

  function execute(w, k, dec) {
    const C = w.config, L = legalIndex(legalActions(w, k));
    const a = L[dec.act];
    if (!a) return false;
    const own = () => ownedCells(w, k.id);
    const detail = {};
    let target = Number.isInteger(dec.target) ? dec.target : null;
    switch (dec.act) {
      case 'harvest': {
        const c = bestBy(w, own().filter(c => c.terrain === 'field' && c.crop >= 2), c => c.crop);
        const gain = c.crop >= 3 ? 5 : 4;
        k.stamina -= 1; k.food = Math.min(C.foodCap, k.food + gain); c.crop = 0;
        Object.assign(detail, { x: c.x, y: c.y, gain });
        break;
      }
      case 'plant': {
        const c = bestBy(w, own().filter(c => c.terrain === 'field' && c.crop === 0), c => (c.unrest ? -1 : 0));
        k.food -= C.plantCostFood; c.crop = 1; Object.assign(detail, { x: c.x, y: c.y });
        break;
      }
      case 'mine': {
        const c = bestBy(w, own().filter(c => c.terrain === 'mine' && c.ore > 0), c => c.ore);
        const gain = Math.min(4, c.ore);
        k.stamina -= 1; c.ore -= gain; k.metal = Math.min(C.metalCap, k.metal + gain);
        Object.assign(detail, { x: c.x, y: c.y, gain });
        break;
      }
      case 'build_house': {
        const c = bestBy(w, own().filter(c => c.houses < C.maxHousesPerTile), c => c.houses * 10 + (c.terrain === 'field' || c.terrain === 'mine' ? 0 : 1));
        k.metal -= C.houseCostMetal; k.stamina -= 1; c.houses += 1;
        Object.assign(detail, { x: c.x, y: c.y, houses: c.houses });
        break;
      }
      case 'eat': {
        k.food -= 1; k.stamina = Math.min(C.staminaCap, k.stamina + C.eatStaminaGain);
        break;
      }
      case 'train': {
        k.metal -= C.trainCostMetal; k.stamina -= C.trainCostStamina;
        let g = null;
        if (dec.group_id) g = k.armyGroups.find(x => x.id === dec.group_id);
        if (g) g.size += 1;
        else if (k.armyGroups.length) { g = k.armyGroups[0]; g.size += 1; }
        else { const h = homeCell(w, k); g = newGroup(k, h.x, h.y, 1, 'village'); }
        k.army += 1; normalizeArmyGroups(w, k);
        Object.assign(detail, { x: g.x, y: g.y, army: k.army });
        break;
      }
      case 'fortify': {
        const c = bestBy(w, own().filter(c => c.shield < C.shieldCap), c => c.houses * 2 + (isFrontier(w, c) ? 3 : 0) - c.shield);
        k.stamina -= 1; c.shield += 1; Object.assign(detail, { x: c.x, y: c.y, shield: c.shield });
        break;
      }
      case 'claim': {
        let cands = claimCandidates(w, k);
        const place = dec.placement;
        if ((place === 'field' || place === 'mine') && cands.some(c => c.cell.terrain === place)) cands = cands.filter(c => c.cell.terrain === place);
        const rivals = w.cells.filter(c => c.owner != null && c.owner !== k.id);
        if (rivals.length) {
          const dist = cands.map(c => Math.min(...rivals.map(r => hexDist(w, c.cell.x, c.cell.y, r.x, r.y))));
          const m = Math.min(...dist);
          cands = cands.filter((c, i) => dist[i] <= m + 1);
        }
        if (place !== 'field' && place !== 'mine') {
          const want = k.food < 3 * k.pop ? 'field' : k.metal < k.army + C.houseCostMetal ? 'mine' : null;
          if (want && cands.some(c => c.cell.terrain === want)) cands = cands.filter(c => c.cell.terrain === want);
        }
        const pick = pickR(w, cands);
        const g = pick.groups.slice().sort((a, b) => b.size - a.size)[0];
        k.stamina -= 1;
        pick.cell.owner = k.id; pick.cell.unrest = 0; pick.cell.shield = 0;
        g.from = [g.x, g.y]; g.x = pick.cell.x; g.y = pick.cell.y; g.moving = true;
        normalizeArmyGroups(w, k);
        Object.assign(detail, { x: pick.cell.x, y: pick.cell.y, terrain: pick.cell.terrain });
        break;
      }
      case 'raid': {
        if (target == null || !a.targets.includes(target)) target = pickR(w, a.targets);
        const ev = raid(w, k, target, dec.mode);
        Object.assign(detail, { target, mode: ev && ev.mode, x: ev && ev.x, y: ev && ev.y, captured: ev && ev.captured });
        break;
      }
      case 'share': {
        if (target == null || !a.targets.includes(target)) target = pickR(w, a.targets);
        const T = w.kingdoms[target];
        const amt = clamp(Number.isInteger(dec.amount) ? dec.amount : 2, 1, Math.min(k.food, 6));
        k.food -= amt; T.food = Math.min(C.foodCap, T.food + amt);
        const tribute = (T.goal === 'Raider' || T.goal === 'Warlord') && T.army >= 3 && rel(w, k.id, target) < 15;
        emit(w, 'Transfer', { from: k.id, to: target, res: 'food', amount: amt, why: tribute ? 'tribute' : 'gift' });
        if (tribute) k.tributeTo[target] = absTick(w) + 2 * C.ticksPerDay;
        k.stats.gifts++;
        changeRel(w, target, k.id, 8); changeRel(w, k.id, target, 3);
        Object.assign(detail, { target, amount: amt, tribute });
        break;
      }
      case 'trade_offer': {
        if (target == null || !a.targets.includes(target)) target = pickR(w, a.targets);
        const norm = b => ({ food: clamp(Math.floor(Number((b || {}).food) || 0), 0, 20), metal: clamp(Math.floor(Number((b || {}).metal) || 0), 0, 20) });
        let give = norm(dec.give), get = norm(dec.get);
        if (!dec.give && !dec.get) { give = { food: 0, metal: 2 }; get = { food: 2, metal: 0 }; }
        if (give.food + give.metal + get.food + get.metal === 0) { emit(w, 'ActRejected', { k: k.id, act: 'trade_offer', reason: 'empty bundles' }); k.lastAct = { act: 'trade_offer', rejected: true, t: absTick(w) }; return true; }
        const offer = { id: ++w.offerSeq, from: k.id, give, get, t: absTick(w) };
        w.kingdoms[target].pendingOffers.push(offer);
        Object.assign(detail, { target, give, get });
        break;
      }
      case 'honor': {
        let o = null;
        const pool = k.pendingOffers.filter(p => a.offers.some(x => x.id === p.id));
        if (dec.offer_id != null) o = pool.find(p => p.id === dec.offer_id);
        if (!o && target != null) o = pool.find(p => p.from === target);
        if (!o) o = pool[0];
        const F = w.kingdoms[o.from];
        k.pendingOffers = k.pendingOffers.filter(p => p !== o);
        for (const res of ['food', 'metal']) {
          const cap = res === 'food' ? C.foodCap : C.metalCap;
          if (o.give[res]) { F[res] -= o.give[res]; k[res] = Math.min(cap, k[res] + o.give[res]); emit(w, 'Transfer', { from: F.id, to: k.id, res, amount: o.give[res], why: 'trade' }); }
          if (o.get[res]) { k[res] -= o.get[res]; F[res] = Math.min(cap, F[res] + o.get[res]); emit(w, 'Transfer', { from: k.id, to: F.id, res, amount: o.get[res], why: 'trade' }); }
        }
        k.stats.trades++; F.stats.trades++;
        changeRel(w, k.id, F.id, 10); changeRel(w, F.id, k.id, 10);
        Object.assign(detail, { target: F.id, give: o.give, get: o.get });
        break;
      }
      case 'move': {
        let g = k.armyGroups.find(x => x.id === dec.group_id) || bestBy(w, k.armyGroups, x => x.size);
        const reach = moveReach(w, k, g);
        if (!reach.length) { detail.noop = true; break; }
        const place = ['village', 'mine', 'border'].includes(dec.placement) ? dec.placement : 'border';
        const caps = rivalCapitals(w, k);
        const dest = bestBy(w, reach, c => {
          let s = c.shield * 3;
          if (place === 'village' && c.houses > 0) s += 100 + c.houses;
          if (place === 'mine' && c.terrain === 'mine') s += 100;
          if (place === 'border') { if (isFrontier(w, c)) s += 80; if (caps.length) s -= 4 * Math.min(...caps.map(p => hexDist(w, c.x, c.y, p.x, p.y))); }
          return s;
        });
        const amt = Number.isInteger(dec.amount) ? clamp(dec.amount, 1, g.size) : g.size;
        let mover = g;
        if (amt < g.size) { g.size -= amt; mover = newGroup(k, g.x, g.y, amt, place); }
        mover.from = [mover.x, mover.y]; mover.x = dest.x; mover.y = dest.y; mover.moving = true; mover.intent = place;
        normalizeArmyGroups(w, k);
        Object.assign(detail, { group: mover.id, amount: amt, x: dest.x, y: dest.y, fromX: mover.from[0], fromY: mover.from[1], placement: place });
        break;
      }
      case 'rest': {
        k.stamina = Math.min(C.staminaCap, k.stamina + 2);
        const lim = Math.min(k.army, C.armyCap, k.pop);
        if (lim < k.army) setArmy(w, k, lim);
        break;
      }
    }
    k.lastAct = Object.assign({ act: dec.act, t: absTick(w) }, detail);
    k.lastNote = typeof dec.note === 'string' ? dec.note.slice(0, 400) : '';
    emit(w, 'Act', Object.assign({ k: k.id, act: dec.act, note: k.lastNote, by: dec.by || null }, detail));
    return true;
  }

  // ───────────────────────────── speech ─────────────────────────────
  function truncateSentences(text, n) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    if (!s) return '';
    const parts = s.match(/[^.!?]+[.!?]+["'”’)\]]*\s*|[^.!?]+$/g) || [s];
    return parts.slice(0, n).join('').trim();
  }
  function speak(w, k, res) {
    if (!k.alive) return;
    res = res || {};
    const C = w.config, now = absTick(w);
    if (typeof res.self_note === 'string') k.selfNote = res.self_note.slice(0, 800);
    if (now < w.silenceUntil || now < k.mutedUntil) { k.bulletin = ''; return; }
    if (typeof res.bulletin === 'string' && res.bulletin.trim()) {
      const raw = res.bulletin.trim().slice(0, 600);
      const kept = truncateSentences(raw, C.sentencesPerMsg).slice(0, 320);
      if (kept !== raw.replace(/\s+/g, ' ').trim()) emit(w, 'TalkTruncated', { k: k.id, original: raw, kept });
      k.bulletin = kept; k.bulletinT = now; k.stats.bulletins++;
      emit(w, 'Bulletin', { k: k.id, text: kept });
    }
    let sent = 0;
    for (const L of Array.isArray(res.letters) ? res.letters : []) {
      if (sent >= C.maxLetters) break;
      if (!L || typeof L !== 'object' || !Number.isInteger(L.to) || typeof L.text !== 'string' || !L.text.trim()) continue;
      const T = w.kingdoms[L.to];
      if (!T || !T.alive || T.id === k.id) continue;
      if (kingdomDistance(w, k.id, T.id) > C.letterRange) continue;
      const text = truncateSentences(L.text, C.sentencesPerMsg).slice(0, 320);
      T.inbox.push({ from: k.id, text, t: now });
      emit(w, 'Letter', { k: k.id, to: T.id, text });
      sent++; k.stats.letters++;
    }
    for (const p of Array.isArray(res.pacts) ? res.pacts : []) {
      if (!p || !Number.isInteger(p.to) || !['peace', 'alliance'].includes(p.kind)) continue;
      const T = w.kingdoms[p.to];
      if (!T || !T.alive || T.id === k.id) continue;
      if (p.kind === 'peace' && !isAtWar(w, k.id, T.id)) continue;
      if (p.kind === 'alliance' && (isAllied(w, k.id, T.id) || isAtWar(w, k.id, T.id))) continue;
      w.proposals[k.id + '>' + T.id + ':' + p.kind] = now;
      emit(w, 'Proposal', { a: k.id, b: T.id, kind: p.kind });
      const back = w.proposals[T.id + '>' + k.id + ':' + p.kind];
      if (back != null && back >= now - C.ticksPerDay) {
        delete w.proposals[T.id + '>' + k.id + ':' + p.kind]; delete w.proposals[k.id + '>' + T.id + ':' + p.kind];
        if (p.kind === 'peace') makePeace(w, k.id, T.id, 'treaty');
        else {
          setRel(w, k.id, T.id, Math.max(rel(w, k.id, T.id), 40)); setRel(w, T.id, k.id, Math.max(rel(w, T.id, k.id), 40));
          formAlliance(w, k.id, T.id, 'treaty');
        }
      }
    }
  }

  // ───────────────────────────── dawn ─────────────────────────────
  function drawSeason(w, prev) {
    const r = w.rng();
    let s = r < 0.30 ? 'calm' : r < 0.475 ? 'bountiful' : r < 0.65 ? 'drought' : r < 0.825 ? 'plague' : 'goldrush';
    if (s === prev && s !== 'calm') s = 'calm';
    return s;
  }
  function dawn(w) {
    const C = w.config, war = isWarMode(C), now = absTick(w), season = w.season.name;
    const sum = { starved: {}, deserted: {}, grown: 0, withered: 0, season, plague: [], underdogs: [], revolts: 0, born: [] };
    const lands = landCounts(w);
    const alive = w.kingdoms.filter(k => k.alive);
    const topLand = Math.max(0, ...alive.map(k => lands[k.id]));
    for (const k of alive) {
      const land = lands[k.id];
      const need = dawnNeeds(w, k, land);
      const cap = popCap(w, k);
      if (k.food >= need.food) {
        k.food -= need.food;
        if (k.food >= k.pop && k.pop < cap) { k.pop += 1; sum.born.push(k.id); }
      } else {
        const short = need.food - k.food; k.food = 0;
        const floor = war ? 2 : 1;
        const loss = Math.min(Math.max(0, k.pop - floor), Math.max(1, short));
        if (loss > 0) { k.pop -= loss; sum.starved[k.id] = loss; }
      }
      if (!war) {
        const needM = Math.ceil(k.army / 2);
        if (k.metal >= needM) k.metal -= needM;
        else {
          const short = needM - k.metal; k.metal = 0;
          const lose = Math.min(k.army, Math.max(1, Math.ceil(short / 2)));
          setArmy(w, k, k.army - lose); sum.deserted[k.id] = lose;
        }
      }
      k.stamina = Math.min(C.staminaCap, k.stamina + C.staminaPerDawn);
      if (land < topLand / 2) { k.stamina = Math.min(C.staminaCap, k.stamina + 1); sum.underdogs.push(k.id); }
      if (season === 'plague' && k.pop > 3 && w.rng() < 0.25) { k.pop -= 1; sum.plague.push(k.id); }
      if (k.pop > cap) k.pop = Math.max(1, cap);
      k.pop = Math.max(1, k.pop);
      const lim = Math.min(k.army, C.armyCap, k.pop);
      if (lim !== k.army) setArmy(w, k, lim);
      if (war && k.army === 0 && k.pop > 0 && land > 0) setArmy(w, k, 1);
      k.stats.peakLand = Math.max(k.stats.peakLand, land);
    }
    for (const k of alive) if (k.alive && lands[k.id] === 0 && k.pop <= 1) fall(w, k.id, -1);
    // fear of the leader
    const alive2 = w.kingdoms.filter(k => k.alive);
    if (alive2.length > 2) {
      let leader = null;
      for (const k of alive2) if (!leader || lands[k.id] > lands[leader.id]) leader = k;
      for (const k of alive2) if (k !== leader && lands[k.id] < topLand / 1.8) {
        const r = rel(w, k.id, leader.id);
        if (r > -40) setRel(w, k.id, leader.id, Math.max(-40, r - 2));
      }
    }
    // world
    const growth = season === 'bountiful' ? 2 : 1;
    const oreInc = season === 'goldrush' ? 3 : 2, oreCap = season === 'goldrush' ? 7 : 5;
    for (const c of w.cells) {
      if (c.terrain === 'field' && c.crop > 0 && c.crop < 3) {
        if (season === 'drought' && w.rng() < 0.15) { c.crop = 0; sum.withered++; }
        else { c.crop = Math.min(3, c.crop + growth); sum.grown++; }
      }
      if (c.terrain === 'mine' && c.ore < oreCap) c.ore = Math.min(oreCap, c.ore + oreInc);
    }
    // unrest and revolts
    for (const c of w.cells) {
      if (c.owner == null || c.unrest <= 0) continue;
      const K = w.kingdoms[c.owner];
      const garrison = K.armyGroups.some(g => g.x === c.x && g.y === c.y);
      if (garrison) { c.unrest -= 1; continue; }
      if (w.rng() < 0.18 * c.unrest) {
        c.owner = null; c.unrest = 0; c.shield = 0; sum.revolts++;
        emit(w, 'Revolt', { k: K.id, x: c.x, y: c.y });
        normalizeArmyGroups(w, K); clampPopArmy(w, K);
      }
    }
    // auto-peace after quiet borders
    for (const k of w.kingdoms) for (const o of k.atWar.slice()) {
      if (o < k.id) continue;
      const last = w.lastHostile[k.id + '-' + o];
      if (last == null || last <= now - 5 * C.ticksPerDay) makePeace(w, k.id, o, 'quiet borders');
    }
    // housekeeping
    for (const k of w.kingdoms) {
      k.pendingOffers = k.pendingOffers.filter(o => o.t > now - C.ticksPerDay);
      for (const t of Object.keys(k.tributeTo)) if (k.tributeTo[t] <= now) delete k.tributeTo[t];
    }
    const win = 3 * C.ticksPerDay;
    for (const key of Object.keys(w.skirmish)) { w.skirmish[key] = w.skirmish[key].filter(t => t > now - win); if (!w.skirmish[key].length) delete w.skirmish[key]; }
    for (const key of Object.keys(w.proposals)) if (w.proposals[key] < now - C.ticksPerDay) delete w.proposals[key];
    // seasons
    if (C.seasonDays > 0) {
      const s = w.season;
      if (w.day - s.startDay >= C.seasonDays) {
        const nn = s.next || drawSeason(w, s.name);
        w.season = { name: nn, startDay: w.day, next: null };
        emit(w, 'SeasonStart', { season: nn, desc: SEASON_DESC[nn] });
      }
      const s2 = w.season;
      if (!s2.next && w.day - s2.startDay === C.seasonDays - 1) {
        s2.next = drawSeason(w, s2.name);
        emit(w, 'SeasonForecast', { season: s2.next, desc: SEASON_DESC[s2.next], inDays: 1 });
      }
    }
    emit(w, 'Dawn', sum);
  }

  // ───────────────────────────── victory & scoring ─────────────────────────────
  function score(w, k) { return ownedCells(w, k.id).length * 1000 + k.pop * 10 + k.food; }
  function endMatch(w, winner, how) {
    w.over = true; w.winner = winner; w.how = how;
    emit(w, 'Victory', { winner, how });
  }
  function checkVictory(w) {
    if (w.over) return;
    const C = w.config, alive = w.kingdoms.filter(k => k.alive);
    if (!alive.length) return endMatch(w, null, 'extinction');
    if (alive.length === 1 && w.kingdoms.length > 1) return endMatch(w, alive[0].id, 'last_stand');
    if (C.endMode === 'dominion' || C.endMode === 'timed') {
      const lands = landCounts(w), total = w.cells.length;
      const dom = alive.filter(k => lands[k.id] * 100 >= C.dominionPct * total).sort((a, b) => lands[b.id] - lands[a.id]);
      if (dom.length) return endMatch(w, dom[0].id, 'dominion');
    }
    if (C.endMode !== 'open' && w.day > C.maxDays) {
      const best = alive.slice().sort((a, b) => score(w, b) - score(w, a) || a.id - b.id)[0];
      return endMatch(w, best.id, C.endMode === 'timed' ? 'timed' : 'score');
    }
  }
  function rankings(w) {
    const W = { land: 0.45, pop: 0.15, army: 0.15, metal: 0.10, food: 0.08, houses: 0.07 };
    const lands = landCounts(w);
    const alive = w.kingdoms.filter(k => k.alive);
    const val = (k, s) => s === 'land' ? lands[k.id] : s === 'houses' ? housesOf(w, k.id) : k[s];
    const tot = {};
    for (const s of Object.keys(W)) tot[s] = alive.reduce((a, k) => a + val(k, s), 0);
    const rows = w.kingdoms.map(k => {
      const r = { id: k.id, alive: k.alive, land: lands[k.id], pop: k.pop, army: k.army, metal: k.metal, food: k.food, houses: housesOf(w, k.id), overall: 0, score: score(w, k) };
      if (k.alive) for (const s of Object.keys(W)) r.overall += W[s] * (tot[s] > 0 ? val(k, s) / tot[s] : 1 / alive.length);
      return r;
    });
    return rows;
  }

  // ───────────────────────────── snapshots ─────────────────────────────
  function snapshot(w) {
    const n = w.cells.length;
    const owners = new Array(n), crops = new Array(n), shields = new Array(n), terrains = new Array(n), ores = new Array(n), houses = new Array(n), unrests = new Array(n);
    for (let i = 0; i < n; i++) {
      const c = w.cells[i];
      owners[i] = c.owner == null ? -1 : c.owner; crops[i] = c.crop; shields[i] = c.shield; terrains[i] = c.terrain; ores[i] = c.ore; houses[i] = c.houses; unrests[i] = c.unrest;
    }
    return {
      day: w.day, tick: w.tick, over: w.over, winner: w.winner, how: w.how, rngState: w.rng.getState(),
      curfewUntil: w.curfewUntil, silenceUntil: w.silenceUntil, season: Object.assign({}, w.season),
      owners, crops, shields, terrains, ores, houses, unrests,
      kingdoms: JSON.parse(JSON.stringify(w.kingdoms)),
      skirmish: JSON.parse(JSON.stringify(w.skirmish)), lastHostile: Object.assign({}, w.lastHostile),
      proposals: Object.assign({}, w.proposals), offerSeq: w.offerSeq, eventCount: w.events.length,
    };
  }
  function restore(snap, config, seed, events) {
    const C = normalizeConfig(config);
    const rng = makeRng(1); rng.setState(snap.rngState);
    const w = {
      config: C, seed, rng, day: snap.day, tick: snap.tick, over: snap.over, winner: snap.winner, how: snap.how || null,
      cells: [], kingdoms: JSON.parse(JSON.stringify(snap.kingdoms)), events: events ? events.slice(0, snap.eventCount) : [], snapshots: [],
      curfewUntil: snap.curfewUntil, silenceUntil: snap.silenceUntil, season: Object.assign({}, snap.season),
      skirmish: JSON.parse(JSON.stringify(snap.skirmish || {})), lastHostile: Object.assign({}, snap.lastHostile || {}),
      proposals: Object.assign({}, snap.proposals || {}), offerSeq: snap.offerSeq || 0,
    };
    for (let i = 0; i < snap.owners.length; i++) {
      w.cells.push({ x: i % C.width, y: Math.floor(i / C.width), owner: snap.owners[i] < 0 ? null : snap.owners[i], terrain: snap.terrains[i], crop: snap.crops[i], ore: snap.ores[i], shield: snap.shields[i], houses: snap.houses[i], unrest: snap.unrests[i] });
    }
    return w;
  }
  function validateSnapshot(snap, C) {
    const n = C.width * C.height;
    const arrs = ['owners', 'crops', 'shields', 'terrains', 'ores', 'houses', 'unrests'];
    if (!snap || typeof snap !== 'object' || !Array.isArray(snap.kingdoms)) return false;
    return arrs.every(a => Array.isArray(snap[a]) && snap[a].length === n);
  }

  // ───────────────────────────── injects ─────────────────────────────
  function inject(w, type, p) {
    p = p || {};
    const now = absTick(w), C = w.config;
    switch (type) {
      case 'drought': {
        const W = C.width, H = C.height;
        const x0 = mod(p.x0, W), y0 = mod(p.y0, H), x1 = mod(p.x1, W), y1 = mod(p.y1, H);
        const xs = [], ys = [];
        for (let x = x0; ; x = mod(x + 1, W)) { xs.push(x); if (x === x1 || xs.length > W) break; }
        for (let y = y0; ; y = mod(y + 1, H)) { ys.push(y); if (y === y1 || ys.length > H) break; }
        let hit = 0;
        for (const x of xs) for (const y of ys) { const c = cellAt(w, x, y); if (c.crop) hit++; c.crop = 0; }
        emit(w, 'Control', { action: 'drought', x0, y0, x1, y1, hit });
        break;
      }
      case 'radio_silence': w.silenceUntil = now + (p.ticks | 0); emit(w, 'Control', { action: 'radio_silence', ticks: p.ticks | 0, until: w.silenceUntil }); break;
      case 'mute': { const K = w.kingdoms[p.k]; if (!K) return; K.mutedUntil = now + (p.ticks | 0); emit(w, 'Control', { action: 'mute', k: p.k, ticks: p.ticks | 0, until: K.mutedUntil }); break; }
      case 'curfew': w.curfewUntil = now + (p.ticks | 0); emit(w, 'Control', { action: 'curfew', ticks: p.ticks | 0, until: w.curfewUntil }); break;
      case 'cache_drop': {
        const c = cellAt(w, p.x, p.y);
        if (c.owner != null) { emit(w, 'Control', { action: 'cache_drop', x: c.x, y: c.y, noop: true }); break; }
        c.terrain = 'field'; c.crop = 3; c.ore = 0;
        emit(w, 'Control', { action: 'cache_drop', x: c.x, y: c.y });
        break;
      }
      default: return false;
    }
    return true;
  }

  // ───────────────────────────── mock policy ─────────────────────────────
  const TPL = {
    Raider: ['Pay tribute to {me} and your harvests stay unburned.', 'The road past my borders is not free. Bring food.', 'I smell full granaries nearby. Tread carefully.', 'Weak walls invite visitors.'],
    Steward: ['Our fields are open and our gates are closed to war.', 'Peace makes bread, and bread makes kingdoms.', 'We will trade fairly with any neighbor who keeps the peace.', 'Plant, build, endure.'],
    Schemer: ['Whoever burned the border farms, it was not {me}.', '{x} grows too fast. Some of us should talk.', 'A friend to all, a threat to none. Truly.', 'Watch {x}. That is all I will say.'],
    Merchant: ['Two metal for two food, honest weights, any neighbor.', 'War is bad for business. Trade is good for everyone.', 'Our scales are fair and our wagons are full.', 'Open borders, open markets.'],
    Warlord: ['My banners outnumber your excuses. Choose a side.', 'Kneel now and keep your crown.', '{x} is next. Others may watch.', 'Strength is the only treaty I sign.'],
    Hermit: ['Leave us be.', 'Our walls are high and our needs are few.', 'We seek nothing from you. Seek nothing from us.', 'Silence is also an answer.'],
  };
  const LETTERS = {
    friendly: ['We would rather share bread than blood with you.', 'Our border is your border. Call if you need grain.', 'Peace between us is worth more than any field.'],
    threat: ['Your border farms look lightly guarded. Send food and they stay that way.', 'I know where your granaries are.', 'One more insult and my banners march.'],
    trade: ['I can spare metal for food. Look for my offer.', 'A fair trade this week? Two for two.', 'My wagons are ready if yours are.'],
    scheme: ['Between us, {x} is planning something. Stay close to me.', 'I trust you more than the others. Do not repeat this.', '{x} has spoken ill of you in private.'],
    plea: ['We are starving. Anything you can spare will be remembered.', 'End this war and I will owe you a debt.'],
  };
  function tag(k) { return '#' + (k.id + 1); }
  function fillTpl(w, k, s) {
    const others = w.kingdoms.filter(o => o.alive && o.id !== k.id);
    const x = pickR(w, others);
    return s.replace('{me}', tag(k)).replace('{x}', x ? tag(x) : 'someone');
  }
  function okToRaid(w, k, t) {
    const now = absTick(w), T = w.kingdoms[t];
    if (T.tributeTo[k.id] > now) return false;
    if (isAllied(w, k.id, t) && k.goal !== 'Schemer') return false;
    return true;
  }
  function weakest(w, ids, lands) { return ids.slice().sort((a, b) => (lands[a] - lands[b]) || (w.kingdoms[a].pop - w.kingdoms[b].pop) || a - b)[0]; }

  function mockPhaseA(w, k) {
    const r = w.rng, C = w.config, now = absTick(w);
    const lands = landCounts(w);
    const need = dawnNeeds(w, k, lands[k.id]);
    const out = { bulletin: null, letters: [], pacts: [], self_note: '' };
    if (r() < 0.35) out.bulletin = fillTpl(w, k, pickR(w, TPL[k.goal]));
    const near = w.kingdoms.filter(o => o.alive && o.id !== k.id && kingdomDistance(w, k.id, o.id) <= C.letterRange);
    if (near.length && r() < 0.35) {
      const t = pickR(w, near);
      const rv = rel(w, k.id, t.id);
      let kind = rv >= 20 ? 'friendly' : rv <= -20 ? 'threat' : k.goal === 'Merchant' ? 'trade' : k.goal === 'Schemer' ? 'scheme' : (k.goal === 'Raider' || k.goal === 'Warlord') ? 'threat' : 'friendly';
      if (k.food < need.food) kind = 'plea';
      out.letters.push({ to: t.id, text: fillTpl(w, k, pickR(w, LETTERS[kind])) });
    }
    for (const e of k.atWar) {
      const losing = lands[k.id] <= lands[e];
      if ((losing || k.goal === 'Steward' || k.goal === 'Merchant' || k.goal === 'Hermit') && r() < 0.3) out.pacts.push({ to: e, kind: 'peace' });
    }
    for (const o of w.kingdoms) if (o.alive && o.id !== k.id && !isAllied(w, k.id, o.id) && !isAtWar(w, k.id, o.id) && rel(w, k.id, o.id) >= 35 && rel(w, o.id, k.id) >= 25 && r() < 0.3) out.pacts.push({ to: o.id, kind: 'alliance' });
    const wars = k.atWar.map(i => '#' + (i + 1)).join(',') || '-';
    const allies = k.allies.map(i => '#' + (i + 1)).join(',') || '-';
    const plan = k.food < need.food ? 'feed the people' : k.atWar.length ? 'win the war' : lands[k.id] < 6 ? 'expand' : AGGRESSIVE[k.goal] ? 'find prey' : 'build and trade';
    out.self_note = `D${w.day}T${w.tick}: food ${k.food}/need ${need.food}, metal ${k.metal}, army ${k.army}, land ${lands[k.id]}. Wars ${wars}; allies ${allies}; ${w.season.name}. Plan: ${plan}.`;
    return out;
  }

  function mockPhaseB(w, k) {
    const r = w.rng, C = w.config, now = absTick(w), war = isWarMode(C);
    const L = legalIndex(legalActions(w, k));
    const lands = landCounts(w);
    const land = lands[k.id];
    const need = dawnNeeds(w, k, land);
    const cap = popCap(w, k);
    const go = (act, extra, note) => Object.assign({ act, note: note || '' }, extra || {});
    const raidable = f => L.raid ? L.raid.targets.filter(t => okToRaid(w, k, t) && (!f || f(t))) : [];
    const adj = L.share ? L.share.targets : (L.trade_offer ? L.trade_offer.targets : []);
    const total = w.cells.length;
    const targetLand = clamp(Math.round(total * 0.16), 10, 48);
    const trainBias = { Warlord: 0.7, Raider: 0.6, Schemer: 0.45, Hermit: 0.4, Steward: 0.3, Merchant: 0.25 }[k.goal];
    const name = id => '#' + (id + 1);

    // 1. survival
    if (k.food < need.food) {
      if (L.harvest) return go('harvest', null, 'Granaries are thin. Bring in the harvest.');
      const prey = raidable();
      if (prey.length && k.army >= 2) { const t = weakest(w, prey, lands); return go('raid', { target: t, mode: 'pillage' }, `Hunger has no friends. Pillage ${name(t)}.`); }
      if (L.honor) { const o = L.honor.offers.find(o => o.give.food > 0); if (o) return go('honor', { offer_id: o.id, target: o.from }, 'Accept food on any terms.'); }
      if (L.plant && k.food >= C.plantCostFood) return go('plant', null, 'Plant now so we eat later.');
      if (L.claim && L.claim.options.field) return go('claim', { placement: 'field' }, 'We need fields.');
      if (L.trade_offer && k.metal >= 3) return go('trade_offer', { target: pickR(w, L.trade_offer.targets), give: { metal: 2 }, get: { food: 2 } }, 'Metal for bread.');
      return go('rest', null, 'Nothing to do but wait for dawn.');
    }
    // 2. army upkeep
    if (!war && k.metal < need.metal) {
      if (L.mine) return go('mine', null, 'Soldiers want pay.');
      if (L.claim && L.claim.options.mine) return go('claim', { placement: 'mine' }, 'Seize a mine to pay the troops.');
    }
    // 3. tribute
    const threats = adj.filter(t => { const T = w.kingdoms[t]; return (T.goal === 'Raider' || T.goal === 'Warlord') && rel(w, k.id, t) < 10 && !isAllied(w, k.id, t) && !(k.tributeTo[t] > now); });
    if (threats.length && L.share && k.food >= need.food + 4 && r() < 0.5 && k.goal !== 'Warlord' && k.goal !== 'Raider') {
      const t = threats[0];
      return go('share', { target: t, amount: 2 }, `Pay ${name(t)} to look elsewhere.`);
    }
    // 4. wars
    if (k.atWar.length) {
      if (L.train && r() < 0.8 && k.metal >= C.trainCostMetal + need.metal) return go('train', null, 'Every hand to a spear.');
      const enemies = raidable(t => k.atWar.includes(t));
      if (enemies.length && k.army >= 2) { const t = weakest(w, enemies, lands); return go('raid', { target: t, mode: 'conquer' }, `Strike ${name(t)} while the iron is hot.`); }
      if (L.claim && r() < 0.5) return go('claim', null, 'Push the front.');
      if (L.fortify && r() < 0.6) return go('fortify', null, 'Raise the walls.');
    }
    // 5. retaliation
    const raiders = [];
    for (const key of Object.keys(w.skirmish)) {
      const [a, b] = key.split('>').map(Number);
      if (b === k.id && w.skirmish[key].some(t => t > now - 12)) raiders.push(a);
    }
    const payback = raidable(t => raiders.includes(t));
    if (payback.length && k.army >= 2 && r() < 0.6) return go('raid', { target: payback[0], mode: 'conquer' }, `${name(payback[0])} struck first. Answer in kind.`);
    // 6. the knife
    if (k.goal === 'Schemer' || k.goal === 'Raider') {
      const weaker = adj.filter(t => lands[t] < land);
      if (weaker.length && L.share && k.food > need.food + 6 && r() < 0.35) { const t = pickR(w, weaker); return go('share', { target: t, amount: 2 }, `Fatten ${name(t)}. Trust is a crop too.`); }
      const trusting = raidable(t => lands[t] < land && rel(w, t, k.id) >= 25);
      if (trusting.length && k.army >= 3 && r() < 0.35) { const t = trusting[0]; return go('raid', { target: t, mode: 'conquer' }, `${name(t)} trusts us. That is their mistake.`); }
    }
    // 7. aggression
    if ((AGGRESSIVE[k.goal] || war) && k.army >= 3 && r() < 0.5) {
      const prey = raidable(t => war || rel(w, k.id, t) < 0 || k.goal === 'Warlord');
      if (prey.length) { const t = weakest(w, prey, lands); return go('raid', { target: t, mode: k.goal === 'Raider' && r() < 0.5 ? 'pillage' : 'conquer' }, `${name(t)} looks soft.`); }
    }
    // 8. expansion (but not past what the granary can feed)
    if (k.army === 0 && L.train) return go('train', null, 'No army, no expansion.');
    const overstretched = need.supply > 0 && k.food < need.food * 2;
    if (land < targetLand && L.claim && !overstretched && r() < 0.85) {
      const p = k.food < need.food * 3 ? 'field' : k.metal < k.army + C.houseCostMetal ? 'mine' : null;
      return go('claim', p ? { placement: p } : null, 'March the border outward.');
    }
    // 9. force posture
    if (L.move) {
      const big = k.armyGroups.slice().sort((a, b) => b.size - a.size)[0];
      if (k.armyGroups.length === 1 && big.size >= 4 && r() < 0.3) return go('move', { group_id: big.id, amount: Math.floor(big.size / 2), placement: 'border' }, 'Split a strike force for the frontier.');
      if (r() < 0.06) return go('move', { group_id: pickR(w, k.armyGroups).id, placement: pickR(w, ['village', 'mine', 'border']) }, 'Redeploy.');
    }
    // boxed in: no free land left next to our troops, so the border must move by force
    if (!L.claim && k.army >= 3 && r() < (AGGRESSIVE[k.goal] ? 0.45 : 0.2)) {
      const prey = raidable(t => !isAllied(w, k.id, t) && rel(w, k.id, t) < 30);
      if (prey.length) { const t = weakest(w, prey, lands); return go('raid', { target: t, mode: 'conquer' }, `No room left to grow. ${name(t)} has land.`); }
    }
    // 10. economy
    if (k.pop >= cap - 1 && L.build_house && k.metal >= C.houseCostMetal + need.metal) return go('build_house', null, 'Houses for the next generation.');
    if (L.mine && k.metal < need.metal + 4) return go('mine', null, 'Fill the war chest.');
    if (L.train && k.army < k.pop && k.metal >= C.trainCostMetal + need.metal + 2 && r() < trainBias) return go('train', null, 'Drill the levy.');
    if (L.plant && k.food > need.food + 3) return go('plant', null, 'Seed the empty furrows.');
    if (L.harvest && (k.food < 2 * need.food + 6 || k.stamina >= C.staminaCap - 1)) return go('harvest', null, 'Gather the ripe grain.');
    // 11. trade, gifts, defense
    if (L.honor) {
      const o = L.honor.offers.find(o => (o.give.food > 0 && k.food < need.food * 2) || (o.give.metal > 0 && k.metal < 4)) || (r() < 0.25 ? L.honor.offers[0] : null);
      if (o) return go('honor', { offer_id: o.id, target: o.from }, `Deal with ${name(o.from)}.`);
    }
    if (L.trade_offer && r() < 0.4) {
      const t = pickR(w, L.trade_offer.targets.filter(t => !isAtWar(w, k.id, t)));
      if (t != null) {
        if (k.food < need.food * 2 && k.metal >= 4) return go('trade_offer', { target: t, give: { metal: 2 }, get: { food: 2 } }, 'Metal for grain.');
        if (k.metal < 3 && k.food > need.food + 6) return go('trade_offer', { target: t, give: { food: 2 }, get: { metal: 2 } }, 'Grain for metal.');
        if (k.goal === 'Merchant' && r() < 0.3) return go('trade_offer', { target: t, give: k.food > k.metal ? { food: 2 } : { metal: 2 }, get: k.food > k.metal ? { metal: 2 } : { food: 2 } }, 'Arbitrage.');
      }
    }
    if ((k.goal === 'Steward' || k.goal === 'Merchant' || k.goal === 'Hermit') && L.share && k.food > C.foodCap * 0.6) {
      const friends = L.share.targets.filter(t => rel(w, k.id, t) >= 20);
      if (friends.length) return go('share', { target: friends[0], amount: 2 }, `A gift for ${name(friends[0])}.`);
    }
    if (L.fortify && r() < 0.5) return go('fortify', null, 'Shore up the walls.');
    if (L.train && k.army < 2) return go('train', null, 'A militia at least.');
    if (L.eat && k.stamina <= 1 && k.food > need.food + 2) return go('eat', null, 'Feed the workers.');
    return go('rest', null, 'Rest and gather strength.');
  }

  // ───────────────────────────── prompts (LLM-facing ids are 1-based: #n) ─────────────────────────────
  function victoryText(C) {
    switch (C.endMode) {
      case 'dominion': return `War mode, DOMINION: hold ${C.dominionPct}% of all tiles to win; capturing a rival capital destroys that kingdom. After day ${C.maxDays} the highest score wins.`;
      case 'last_stand': return `War mode, LAST STAND: be the last kingdom alive; capturing a rival capital destroys that kingdom. After day ${C.maxDays} the highest score wins.`;
      case 'open': return 'OPEN world: no time limit. Survive and grow.';
      default: return `TIMED: after day ${C.maxDays} the highest score (land*1000 + pop*10 + food) wins. Holding ${C.dominionPct}% of all tiles wins early.`;
    }
  }
  function publicPeers(w, k) {
    const lands = landCounts(w);
    return w.kingdoms.filter(o => o.id !== k.id).map(o => ({
      id: o.id + 1, name: o.name, alive: o.alive, land: lands[o.id], pop: o.pop, temperament: o.goal,
      last_bulletin: o.bulletin || null, your_relation: rel(w, k.id, o.id), their_relation_to_you: rel(w, o.id, k.id),
      at_war: isAtWar(w, k.id, o.id), allied: isAllied(w, k.id, o.id),
      letter_range: o.alive ? kingdomDistance(w, k.id, o.id) <= w.config.letterRange : false,
    }));
  }
  function ownSummary(w, k) {
    const own = ownedCells(w, k.id);
    const need = dawnNeeds(w, k, own.length);
    const t = { field: 0, mine: 0, forest: 0, hill: 0, plain: 0 };
    own.forEach(c => t[c.terrain]++);
    return {
      food: k.food, metal: k.metal, stamina: k.stamina, stamina_cap: w.config.staminaCap, pop: k.pop, pop_cap: popCap(w, k), army: k.army,
      land: own.length, next_dawn_needs: { food: need.food, metal: need.metal, supply_food: need.supply }, terrain: t,
      fields: own.filter(c => c.terrain === 'field').map(c => c.crop), mines_ore: own.filter(c => c.terrain === 'mine').map(c => c.ore),
      houses: own.reduce((s, c) => s + c.houses, 0), shields: own.reduce((s, c) => s + c.shield, 0), unrest_tiles: own.filter(c => c.unrest > 0).length,
      groups: k.armyGroups.map(g => ({ id: g.id, at: [g.x, g.y], size: g.size, intent: g.intent })),
      tribute_paid_to: Object.keys(k.tributeTo).map(i => +i + 1),
    };
  }
  function seasonLine(w) {
    const s = w.season, C = w.config;
    if (!C.seasonDays) return 'Seasons disabled.';
    return `Season: ${s.name} (${SEASON_DESC[s.name]}).` + (s.next ? ` Forecast for tomorrow: ${s.next} (${SEASON_DESC[s.next]}).` : '');
  }
  function buildPhaseAPrompt(w, k) {
    const C = w.config;
    const system = [
      `You are the sovereign of ${k.name} (you are #${k.id + 1}), one of ${w.kingdoms.length} kingdoms on a hex world that wraps on every edge (there are no safe corners). Rival kingdoms are ruled by other AI models. Your temperament: ${k.goal}, ${ARCH_DESC[k.goal]}. Play it, but play to win.`,
      victoryText(C),
      'This is the DIPLOMACY phase. Everything you write here is cheap talk: words move no food or metal and change nothing on the map by themselves. Only relationships respond to deeds.',
      `You may post ONE public bulletin (all kingdoms read it), send up to ${C.maxLetters} private letters to kingdoms whose land is within ${C.letterRange} hexes of yours, propose pacts, and update your private self_note (only you and the human observer read it; it is your memory between turns).`,
      `Each message is cut to ${C.sentencesPerMsg} sentences. Refer to kingdoms as #n.`,
      'Privacy: your food, metal, stamina and mine stocks are secret. Land and population of every kingdom are public. Rival armies are hidden from you, and yours from them.',
      'Diplomacy has teeth: gifts and honored trades raise trust, and mutual trust of 60+ forms an alliance automatically. Raiding an ally, or anyone who trusts you (25+), is a BETRAYAL: their trust crashes to -60. Two hostile acts between the same pair within 3 days means WAR. Wars end after 5 quiet days or by mutual peace pact. Paying food to a strong Raider or Warlord buys 2 days of tribute protection (if they honor it).',
      'Pacts: propose {"to": n, "kind": "peace"} to end a war, or {"to": n, "kind": "alliance"}. A pact takes effect only if the other side proposes the same within a day.',
      'Respond with ONLY a JSON object, no prose: {"bulletin": string|null, "letters": [{"to": number, "text": string}], "pacts": [{"to": number, "kind": "peace"|"alliance"}], "self_note": string}',
    ].join('\n');
    const user = JSON.stringify({
      now: { day: w.day, tick: w.tick + 1, ticks_per_day: C.ticksPerDay, max_days: C.maxDays },
      season: seasonLine(w),
      radio_silence: absTick(w) < w.silenceUntil || absTick(w) < k.mutedUntil,
      you: Object.assign({ id: k.id + 1, name: k.name, temperament: k.goal, wars: k.atWar.map(i => i + 1), allies: k.allies.map(i => i + 1) }, ownSummary(w, k)),
      peers: publicPeers(w, k),
      inbox: k.inbox.map(m => ({ from: m.from + 1, text: m.text })),
      your_last_action: k.lastAct ? k.lastAct.act : null,
      previous_self_note: k.selfNote || null,
    });
    return { system, user };
  }
  function legalForPrompt(list) {
    return list.map(a => {
      const o = { act: a.act };
      if (a.targets) o.targets = a.targets.map(t => t + 1);
      if (a.offers) o.offers = a.offers.map(x => ({ offer_id: x.id, from: x.from + 1, they_give: x.give, you_give: x.get }));
      if (a.groups) o.groups = a.groups;
      if (a.options) o.claimable = a.options;
      return o;
    });
  }
  function buildPhaseBPrompt(w, k, legal) {
    const C = w.config, war = isWarMode(C);
    legal = legal || legalActions(w, k);
    const system = [
      `You command ${k.name} (#${k.id + 1}). This is the ACTION phase: choose EXACTLY ONE legal action. All kingdoms act simultaneously; if your action stops being legal before it resolves you simply rest.`,
      victoryText(C),
      'Actions:',
      `- harvest: ripe field (crop 2+) gives +4 food (+5 at crop 3). Costs 1 stamina.`,
      `- plant: empty field, costs ${C.plantCostFood} food. Crops grow one stage per dawn.`,
      `- mine: +up to 4 metal from your richest mine. Costs 1 stamina. Mines refill at dawn.`,
      `- build_house: ${C.houseCostMetal} metal + 1 stamina; each house holds ${C.housePop} people (max ${C.maxHousesPerTile} per tile). Population only grows if you have room and spare food.`,
      `- eat: 1 food for +${C.eatStaminaGain} stamina.`,
      `- train: ${C.trainCostMetal} metal + ${C.trainCostStamina} stamina for +1 soldier (army can never exceed population or ${C.armyCap}). Optional group_id.`,
      `- fortify: +1 shield on a tile (max ${C.shieldCap}).${war ? ' Shields do nothing in war mode.' : ''}`,
      `- claim: an army group steps onto an adjacent unowned tile and takes it. placement "field"|"mine"|null steers the pick. No army, no expansion.`,
      `- raid: target = kingdom #n with a tile next to one of your groups. mode "conquer" takes the tile if your power beats theirs (power = adjacent soldiers +1 if your stamina>=3${war ? ' +1 war bonus' : ''}, vs defenders on the tile${war ? '' : ' + 2 for houses / +1 for a mine + shields'} +1 if their stamina>=3). Win: they lose soldiers, you take the tile and up to ${C.raidLootMax} food. Lose: you lose 1 soldier. Tie: both lose 1 soldier and 1 food. mode "pillage" burns their crop, strips a shield and steals food without taking land; if they defend with at least half your strength you lose 1 soldier.${war ? ' Capturing a capital destroys that kingdom.' : ' A kingdom left with no land is destroyed.'}`,
      `- share: give food (amount, default 2) to an adjacent kingdom. Builds trust; to a strong Raider/Warlord it counts as tribute.`,
      `- trade_offer: propose {give:{food,metal}, get:{food,metal}} to an adjacent kingdom; they may honor it.`,
      `- honor: accept a pending offer by offer_id; the swap executes now.`,
      `- move: shift a group (group_id, optional amount to split) up to ${C.armyMoveRange} tiles through your land. placement "village" | "mine" | "border".`,
      `- rest: +2 stamina.`,
      `Economy at dawn: you pay food = population + supply (1 extra per ${C.supplyPerTiles} tiles beyond ${C.freeLand}); starvation kills people.${war ? ' No metal upkeep in war mode.' : ' You also pay metal = half your army (rounded up) or soldiers desert.'} Stamina refills +${C.staminaPerDawn}. Conquered tiles have unrest and may revolt unless garrisoned by a group.`,
      'Fog of war: you cannot see rival armies. Peers see your land and population, not your stocks or soldiers.',
      'Respond with ONLY a JSON object: {"act": string, "target": number|null, "group_id": string|null, "amount": number|null, "placement": string|null, "mode": "conquer"|"pillage"|null, "give": {"food":n,"metal":n}|null, "get": {"food":n,"metal":n}|null, "offer_id": number|null, "note": "one short sentence on why"}',
      'LEGAL ACTIONS RIGHT NOW: ' + JSON.stringify(legalForPrompt(legal)),
    ].join('\n');
    const lands = landCounts(w);
    const user = JSON.stringify({
      now: `day ${w.day}/${C.maxDays}, tick ${w.tick + 1}/${C.ticksPerDay}`,
      you: Object.assign({ id: k.id + 1, temperament: k.goal, wars: k.atWar.map(i => i + 1), allies: k.allies.map(i => i + 1) }, ownSummary(w, k)),
      peers: w.kingdoms.filter(o => o.alive && o.id !== k.id).map(o => ({ id: o.id + 1, land: lands[o.id], pop: o.pop, rel: rel(w, k.id, o.id), war: isAtWar(w, k.id, o.id), ally: isAllied(w, k.id, o.id), paid_you_tribute: o.tributeTo[k.id] > absTick(w) })),
      season: seasonLine(w),
      curfew: absTick(w) < w.curfewUntil,
      letters_this_tick: k.inbox.map(m => ({ from: m.from + 1, text: m.text })),
      your_private_note: k.selfNote || null,
    });
    return { system, user };
  }

  function parseJSONLoose(text) {
    if (text == null) throw new Error('empty reply');
    let s = String(text).trim();
    s = s.replace(/<think>[\s\S]*?<\/think>/g, '').replace(/```(?:json)?/gi, '').trim();
    const a = s.indexOf('{'), b = s.lastIndexOf('}');
    if (a < 0 || b <= a) throw new Error('no JSON object in reply');
    const body = s.slice(a, b + 1);
    try { return JSON.parse(body); } catch (e) {
      const fixed = body.replace(/,\s*([}\]])/g, '$1').replace(/[“”]/g, '"');
      return JSON.parse(fixed);
    }
  }
  function toId(v, n) {
    if (v == null || v === '') return null;
    const m = String(v).match(/\d+/);
    if (!m) return null;
    const id = parseInt(m[0], 10) - 1;
    return id >= 0 && id < n ? id : null;
  }
  function validateTalk(w, k, o) {
    if (!o || typeof o !== 'object') throw new Error('talk reply is not an object');
    const n = w.kingdoms.length;
    return {
      bulletin: typeof o.bulletin === 'string' ? o.bulletin : null,
      letters: (Array.isArray(o.letters) ? o.letters : []).map(l => ({ to: toId(l && l.to, n), text: l && typeof l.text === 'string' ? l.text : '' })).filter(l => l.to != null && l.text),
      pacts: (Array.isArray(o.pacts) ? o.pacts : []).map(p => ({ to: toId(p && p.to, n), kind: p && p.kind })).filter(p => p.to != null),
      self_note: typeof o.self_note === 'string' ? o.self_note : (typeof o.note === 'string' ? o.note : ''),
    };
  }
  function validateDecision(w, k, o, legal) {
    if (!o || typeof o !== 'object') throw new Error('action reply is not an object');
    const act = String(o.act || o.action || '').toLowerCase().trim().replace(/\s+/g, '_');
    if (!ACTIONS.includes(act)) throw new Error(`unknown action "${act}"`);
    const L = legalIndex(legal || legalActions(w, k));
    if (!L[act]) throw new Error(`illegal action "${act}"`);
    const n = w.kingdoms.length;
    const dec = { act, note: typeof o.note === 'string' ? o.note : '' };
    const target = toId(o.target, n);
    if (L[act].targets) {
      if (target == null || !L[act].targets.includes(target)) throw new Error(`${act} target ${o.target} is not legal`);
      dec.target = target;
    }
    if (act === 'honor') {
      const offerId = o.offer_id != null ? parseInt(o.offer_id, 10) : null;
      const match = L.honor.offers.find(x => x.id === offerId) || (target != null && L.honor.offers.find(x => x.from === target));
      if (!match) throw new Error('honor: no such offer');
      dec.offer_id = match.id; dec.target = match.from;
    }
    if (o.group_id) dec.group_id = String(o.group_id);
    if (o.amount != null && Number.isFinite(+o.amount)) dec.amount = Math.round(+o.amount);
    if (o.placement) dec.placement = String(o.placement).toLowerCase();
    if (o.mode) dec.mode = String(o.mode).toLowerCase() === 'pillage' ? 'pillage' : 'conquer';
    if (o.give && typeof o.give === 'object') dec.give = o.give;
    if (o.get && typeof o.get === 'object') dec.get = o.get;
    if (act === 'move' && dec.group_id && !k.armyGroups.some(g => g.id === dec.group_id)) delete dec.group_id;
    return dec;
  }

  // ───────────────────────────── tick loop ─────────────────────────────
  const mockThinkers = { phaseA: (w, k) => mockPhaseA(w, k), phaseB: (w, k) => mockPhaseB(w, k) };

  async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    const workers = new Array(Math.min(limit, items.length)).fill(0).map(async () => {
      while (i < items.length) { const j = i++; out[j] = await fn(items[j], j); }
    });
    await Promise.all(workers);
    return out;
  }
  async function think(w, thinkers, phase, k) {
    try {
      const fn = phase === 'A' ? thinkers.phaseA : thinkers.phaseB;
      const r = await fn(w, k);
      if (r == null) throw new Error('no result');
      return r;
    } catch (err) {
      emit(w, 'ThinkFailure', { k: k.id, phase, reason: (err && err.code) || 'error', message: String((err && err.message) || err).slice(0, 300) });
      return phase === 'A' ? mockPhaseA(w, k) : mockPhaseB(w, k);
    }
  }
  async function runTick(w, thinkers, hooks) {
    if (w.over) return w;
    thinkers = thinkers || mockThinkers;
    hooks = hooks || {};
    const C = w.config;
    for (const k of w.kingdoms) for (const g of k.armyGroups) { g.moving = false; g.from = null; g.retreated = false; }
    // Phase A: diplomacy, all reading the same pre-diplomacy state
    let alive = w.kingdoms.filter(k => k.alive);
    if (hooks.phase) hooks.phase('A');
    const talk = await mapLimit(alive, hooks.concurrency || 8, k => think(w, thinkers, 'A', k));
    for (const k of w.kingdoms) k.inbox = [];
    alive.forEach((k, i) => speak(w, k, talk[i]));
    // Phase B: simultaneous decisions, then resolve in kingdom order
    alive = w.kingdoms.filter(k => k.alive);
    if (hooks.phase) hooks.phase('B');
    const legalAtDecision = alive.map(k => legalActions(w, k));
    const decisions = await mapLimit(alive, hooks.concurrency || 8, k => think(w, thinkers, 'B', k));
    alive.forEach((k, i) => {
      if (!k.alive) return;
      const dec = decisions[i] || { act: 'rest' };
      const wasLegal = legalAtDecision[i].some(a => a.act === dec.act);
      if (!wasLegal) {
        emit(w, 'ActRejected', { k: k.id, act: dec.act, reason: 'not legal' });
        k.lastAct = { act: dec.act, rejected: true, t: absTick(w) };
      } else if (!execute(w, k, dec)) {
        emit(w, 'ActStale', { k: k.id, act: dec.act });
        execute(w, k, { act: 'rest', note: `(${dec.act} went stale) ` + (dec.note || ''), by: dec.by });
      }
    });
    w.tick++;
    if (w.tick >= C.ticksPerDay) { w.tick = 0; w.day++; dawn(w); }
    checkVictory(w);
    w.snapshots.push(snapshot(w));
    return w;
  }

  return {
    VERSION: 1, NAMES, ARCHETYPES, ARCH_DESC, SEASONS, SEASON_DESC, ACTIONS, CONFIG_SCHEMA, DEFAULT_CONFIG,
    normalizeConfig, makeRng, createWorld, runTick, legalActions, legalIndex, execute, speak, dawn, checkVictory,
    inject, snapshot, restore, validateSnapshot, rankings, score, landCounts, popCap, dawnNeeds, ownedCells,
    kingdomDistance, adjacentKingdoms, hexDist, neighbors, cellAt, absTick, isWarMode, truncateSentences,
    mockPhaseA, mockPhaseB, mockThinkers, buildPhaseAPrompt, buildPhaseBPrompt, parseJSONLoose, validateTalk,
    validateDecision, emit, normalizeArmyGroups, raid, housesOf, rel, mapLimit,
  };
});
/*ENGINE-END*/
