/* LLM Wars — canvas map renderer.
 * Flat-top hexes, odd-q offset, torus. The terrain/ownership layer is cached in an offscreen canvas exactly one
 * world period in size and tiled, so the camera can pan forever. Tokens, speech, letters and combat are drawn per frame.
 */
(function () {
  'use strict';
  const SQ3 = Math.sqrt(3);
  const R = 28; // hex radius in world units
  const EDGE_EVEN = [[1, 0], [0, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  const EDGE_ODD = [[1, 1], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, 0]];
  const now = () => performance.now();
  const ease = t => t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3);
  const easeInOut = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  function hash(i, salt) { let h = (i * 374761393 + salt * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16; return (h >>> 0) / 4294967296; }

  function readTheme() {
    const cs = getComputedStyle(document.documentElement);
    const v = n => cs.getPropertyValue(n).trim();
    const factions = [];
    for (let i = 0; i < 24; i++) factions.push(v('--f' + i) || '#ffffff');
    return {
      factions,
      bg0: v('--map-bg0'), bg1: v('--map-bg1'), grid: v('--map-grid'),
      plain: v('--t-plain'), plainInk: v('--t-plain-ink'), forest: v('--t-forest'), forestInk: v('--t-forest-ink'),
      hill: v('--t-hill'), hillInk: v('--t-hill-ink'), mine: v('--t-mine'), mineInk: v('--t-mine-ink'), crystal: v('--t-crystal'),
      soil: v('--t-soil'), crop1: v('--t-crop1'), crop2: v('--t-crop2'), crop3: v('--t-crop3'),
      fog: v('--t-fog'), fogInk: v('--t-fog-ink'), gold: v('--accent'), danger: v('--danger'), ink: v('--ink'),
    };
  }
  function hexToRgb(hex) {
    const m = hex.replace('#', '');
    const n = parseInt(m.length === 3 ? m.split('').map(c => c + c).join('') : m, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgba = (hex, a) => { const [r, g, b] = hexToRgb(hex); return `rgba(${r},${g},${b},${a})`; };

  class Renderer {
    constructor(canvas, opts) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = Object.assign({ interactive: true, bubbles: true, labels: true, diplomacy: false, director: false, ghosts: true, ambient: true }, opts || {});
      this.theme = readTheme();
      this.world = null;
      this.cam = { x: 0, y: 0, z: 1 };
      this.camTarget = null;
      this.base = document.createElement('canvas');
      this.baseCtx = this.base.getContext('2d');
      this.baseScale = 0; this.dirty = true;
      this.view = null; this.selectedK = null; this.selectedCell = null; this.hoverCell = null;
      this.thinking = new Map();
      this.effects = []; this.bubbles = new Map(); this.tokens = new Map();
      this.particles = []; this.speed = 1; this.flash = 0; this.shake = 0;
      this.dpr = Math.max(1, Math.min(3, window.devicePixelRatio || 1));
      this.running = false;
      this.toolCursor = null;
      this._bind();
      this.resize();
    }
    // ───── geometry
    center(x, y) { return [R + 1.5 * R * x, SQ3 * R * (y + 0.5 + (x & 1) * 0.5)]; }
    get PX() { return this.world ? 1.5 * R * this.world.config.width : 1; }
    get PY() { return this.world ? SQ3 * R * this.world.config.height : 1; }
    wrapDelta(d, P) { return d - P * Math.round(d / P); }
    screenToWorld(sx, sy) { const c = this.cam; return [c.x + (sx - this.w / 2) / c.z, c.y + (sy - this.h / 2) / c.z]; }
    worldToScreen(wx, wy) { const c = this.cam; return [(wx - c.x) * c.z + this.w / 2, (wy - c.y) * c.z + this.h / 2]; }
    cellAtScreen(sx, sy) {
      if (!this.world) return null;
      let [wx, wy] = this.screenToWorld(sx, sy);
      const PX = this.PX, PY = this.PY, C = this.world.config;
      wx = ((wx % PX) + PX) % PX; wy = ((wy % PY) + PY) % PY;
      const gx = Math.round((wx - R) / (1.5 * R));
      let best = null, bd = Infinity;
      for (let x = gx - 1; x <= gx + 1; x++) {
        const xm = ((x % C.width) + C.width) % C.width;
        const gy = Math.round(wy / (SQ3 * R) - 0.5 - (xm & 1) * 0.5);
        for (let y = gy - 1; y <= gy + 1; y++) {
          const [cx, cy] = this.center(x, y);
          const d = (cx - wx) ** 2 + (cy - wy) ** 2;
          if (d < bd) { bd = d; best = this.world.cells[(((y % C.height) + C.height) % C.height) * C.width + xm]; }
        }
      }
      return best;
    }
    // ───── lifecycle
    setWorld(w, keepCamera) {
      const dimsChanged = !this.world || !w || this.world.config.width !== w.config.width || this.world.config.height !== w.config.height;
      this.world = w;
      this.effects = []; this.bubbles.clear(); this.tokens.clear(); this.thinking.clear();
      this.dirty = true;
      if (dimsChanged || !keepCamera) this.fit();
      this.syncTokens(true);
    }
    update() { this.dirty = true; this.syncTokens(false); }
    setView(k) { this.view = k; this.dirty = true; }
    setSpeed(s) { this.speed = s; }
    resize() {
      const r = this.canvas.getBoundingClientRect();
      this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
      this.canvas.width = Math.round(this.w * this.dpr); this.canvas.height = Math.round(this.h * this.dpr);
      this.dirty = true;
    }
    fit(pad) {
      if (!this.world) return;
      pad = pad == null ? 24 : pad;
      const PX = this.PX, PY = this.PY + SQ3 * R * 0.5;
      this.cam.z = Math.min((this.w - pad * 2) / (PX + R * 0.5), (this.h - pad * 2) / PY);
      this.cam.x = PX / 2 + R * 0.25; this.cam.y = PY / 2;
      this.camTarget = null;
    }
    focusCell(x, y, zoom) {
      const [cx, cy] = this.center(x, y);
      const dx = this.wrapDelta(cx - this.cam.x, this.PX), dy = this.wrapDelta(cy - this.cam.y, this.PY);
      this.camTarget = { x: this.cam.x + dx, y: this.cam.y + dy, z: zoom || Math.max(this.cam.z, this.fitZoom() * 1.8), t0: now(), from: Object.assign({}, this.cam) };
    }
    fitZoom() { return Math.min((this.w - 48) / (this.PX + R * 0.5), (this.h - 48) / (this.PY + SQ3 * R * 0.5)); }
    start() { if (this.running) return; this.running = true; const loop = () => { if (!this.running) return; this.frame(); this.raf = requestAnimationFrame(loop); }; this.raf = requestAnimationFrame(loop); }
    stop() { this.running = false; cancelAnimationFrame(this.raf); }

    // ───── input
    _bind() {
      if (!this.opts.interactive) return;
      const cv = this.canvas, pts = new Map();
      let drag = null, pinch = null, moved = false;
      cv.addEventListener('pointerdown', e => {
        cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.offsetX, e.offsetY]); moved = false;
        if (pts.size === 1) drag = { x: e.offsetX, y: e.offsetY, cx: this.cam.x, cy: this.cam.y };
        if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), z: this.cam.z }; drag = null; }
        this.camTarget = null;
      });
      cv.addEventListener('pointermove', e => {
        if (pts.has(e.pointerId)) pts.set(e.pointerId, [e.offsetX, e.offsetY]);
        if (pinch && pts.size === 2) {
          const [a, b] = [...pts.values()];
          const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
          this.zoomAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (pinch.z * d / pinch.d) / this.cam.z); moved = true; return;
        }
        if (drag) {
          const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
          if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
          this.cam.x = drag.cx - dx / this.cam.z; this.cam.y = drag.cy - dy / this.cam.z;
          return;
        }
        const c = this.cellAtScreen(e.offsetX, e.offsetY);
        if (c !== this.hoverCell) { this.hoverCell = c; if (this.opts.onHover) this.opts.onHover(c, e); }
        else if (this.opts.onHoverMove) this.opts.onHoverMove(e);
      });
      const up = e => {
        pts.delete(e.pointerId);
        if (pts.size < 2) pinch = null;
        if (!pts.size) {
          if (drag && !moved && this.opts.onClick) { const c = this.cellAtScreen(e.offsetX, e.offsetY); if (c) this.opts.onClick(c, e); }
          drag = null;
        }
      };
      cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
      cv.addEventListener('pointerleave', () => { this.hoverCell = null; if (this.opts.onHover) this.opts.onHover(null); });
      cv.addEventListener('wheel', e => { e.preventDefault(); this.camTarget = null; this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
      cv.addEventListener('dblclick', e => { this.zoomAt(e.offsetX, e.offsetY, 1.6); });
    }
    zoomAt(sx, sy, f) {
      const [wx, wy] = this.screenToWorld(sx, sy);
      const fz = this.fitZoom();
      this.cam.z = Math.max(fz * 0.35, Math.min(fz * 8, this.cam.z * f));
      const [wx2, wy2] = this.screenToWorld(sx, sy);
      this.cam.x += wx - wx2; this.cam.y += wy - wy2;
    }

    // ───── tokens (animated army groups)
    syncTokens(snap) {
      const w = this.world; if (!w) return;
      const seen = new Set(), t = now();
      for (const k of w.kingdoms) for (const g of k.armyGroups) {
        const key = k.id + ':' + g.id; seen.add(key);
        const [tx, ty] = this.center(g.x, g.y);
        let tok = this.tokens.get(key);
        if (!tok) {
          let sx = tx, sy = ty;
          if (!snap && g.from) { const p = this.center(g.from[0], g.from[1]); sx = tx + this.wrapDelta(p[0] - tx, this.PX); sy = ty + this.wrapDelta(p[1] - ty, this.PY); }
          tok = { k: k.id, x: sx, y: sy, fx: sx, fy: sy, tx, ty, t0: t, size: g.size, moving: false };
          this.tokens.set(key, tok);
        }
        if (snap) { tok.x = tok.fx = tok.tx = tx; tok.y = tok.fy = tok.ty = ty; tok.t0 = t; }
        else if (tok.tx !== tx || tok.ty !== ty) {
          tok.fx = tok.x; tok.fy = tok.y; tok.tx = tx; tok.ty = ty; tok.t0 = t;
          tok.trail = { x: tok.x, y: tok.y, t0: t };
        }
        tok.size = g.size; tok.moving = g.moving; tok.retreated = g.retreated;
      }
      for (const key of [...this.tokens.keys()]) if (!seen.has(key)) {
        const tok = this.tokens.get(key);
        this.effects.push({ type: 'poof', x: tok.x, y: tok.y, k: tok.k, t0: t, dur: 500 });
        this.tokens.delete(key);
      }
    }

    // ───── events → effects
    capPos(kid) { const k = this.world.kingdoms[kid]; return this.center(k.capital.x, k.capital.y); }
    event(e) {
      if (!this.world) return;
      if (this.view != null && !this.eventVisible(e)) return; // fog of war: no effects from places this kingdom cannot see
      const t = now(), sp = Math.max(0.35, Math.min(1.6, 1 / Math.sqrt(this.speed)));
      const col = kid => this.theme.factions[this.world.kingdoms[kid].color % 24];
      switch (e.type) {
        case 'Combat': {
          const [x, y] = this.center(e.x, e.y);
          const [fx, fy] = this.center(e.fromX, e.fromY);
          const label = e.mode === 'pillage' ? (e.ambush ? 'AMBUSHED' : 'PILLAGED') : e.captured ? (e.capital ? 'CAPITAL TAKEN' : 'CAPTURED') : e.winnerId === -1 ? 'STALEMATE' : 'REPELLED';
          this.effects.push({ type: 'arrow', x0: x + this.wrapDelta(fx - x, this.PX), y0: y + this.wrapDelta(fy - y, this.PY), x, y, color: col(e.a), t0: t, dur: 700 * sp });
          this.effects.push({ type: 'burst', x, y, color: col(e.a), color2: col(e.d), big: e.captured, t0: t + 250 * sp, dur: 1100 * sp });
          this.effects.push({ type: 'text', x, y, text: label, color: e.captured ? col(e.a) : '#ffffff', t0: t + 250 * sp, dur: 1500 * sp, big: e.capital });
          this.spawnSparks(x, y, col(e.a), e.captured ? 26 : 14, t + 250 * sp);
          if (e.captured) this.effects.push({ type: 'tileflash', cx: e.x, cy: e.y, color: col(e.a), t0: t + 300 * sp, dur: 900 * sp });
          this.shake = Math.max(this.shake, e.capital ? 10 : e.captured ? 4 : 2);
          if (this.opts.director) this.focusCell(e.x, e.y);
          break;
        }
        case 'Letter': {
          const [x0, y0] = this.capPos(e.k), [x1, y1] = this.capPos(e.to);
          this.effects.push({ type: 'comet', x0, y0, x1: x0 + this.wrapDelta(x1 - x0, this.PX), y1: y0 + this.wrapDelta(y1 - y0, this.PY), color: col(e.k), t0: t + Math.random() * 300, dur: 1300 * sp });
          break;
        }
        case 'Transfer': {
          const [x0, y0] = this.capPos(e.from), [x1, y1] = this.capPos(e.to);
          this.effects.push({ type: 'parcel', x0, y0, x1: x0 + this.wrapDelta(x1 - x0, this.PX), y1: y0 + this.wrapDelta(y1 - y0, this.PY), color: e.res === 'food' ? '#f3c95b' : '#b8d4ff', t0: t, dur: 1000 * sp, n: Math.min(4, e.amount) });
          break;
        }
        case 'Bulletin': this.bubbles.set(e.k, { text: e.text, t0: t, dur: Math.max(2600, 4200 * sp) }); break;
        case 'Act': {
          if (e.x == null || !this.opts.labels) break;
          const [x, y] = this.center(e.x, e.y);
          const L = { harvest: `+${e.gain} food`, mine: `+${e.gain} metal`, build_house: 'house', fortify: 'shield', train: '+1 soldier', plant: 'sown' };
          if (e.act === 'claim') this.effects.push({ type: 'ripple', x, y, color: col(e.k), t0: t, dur: 900 * sp });
          if (L[e.act]) this.effects.push({ type: 'small', x, y, text: L[e.act], color: e.act === 'harvest' || e.act === 'plant' ? '#f3d27a' : e.act === 'mine' ? '#9fd8ff' : '#e7ecf7', t0: t, dur: 1100 * sp });
          break;
        }
        case 'Fall': {
          const [x, y] = this.capPos(e.k);
          this.effects.push({ type: 'shock', x, y, color: col(e.k), t0: t, dur: 1800 * sp });
          this.spawnSparks(x, y, col(e.k), 50, t);
          this.flash = 1; this.shake = 14;
          break;
        }
        case 'Revolt': { const [x, y] = this.center(e.x, e.y); this.effects.push({ type: 'burst', x, y, color: '#ff6a3d', color2: '#ffd36a', t0: t, dur: 900 * sp }); this.effects.push({ type: 'small', x, y, text: 'REVOLT', color: '#ff8a5c', t0: t, dur: 1300 * sp }); break; }
        case 'Alliance': case 'War': case 'Peace': case 'Betrayal': case 'AllianceBroken': {
          const a = e.a, b = e.b;
          const [x0, y0] = this.capPos(a), [x1, y1] = this.capPos(b);
          const color = e.type === 'Alliance' ? '#ffd76a' : e.type === 'Peace' ? '#8ff0c4' : e.type === 'Betrayal' ? '#ff4d8d' : '#ff4646';
          this.effects.push({ type: 'link', x0, y0, x1: x0 + this.wrapDelta(x1 - x0, this.PX), y1: y0 + this.wrapDelta(y1 - y0, this.PY), color, kind: e.type, t0: t, dur: 2200 * sp });
          break;
        }
        case 'Dawn': this.effects.push({ type: 'dawn', t0: t, dur: 1400 * sp }); break;
        case 'Control': {
          if (e.action === 'cache_drop' && !e.noop) { const [x, y] = this.center(e.x, e.y); this.effects.push({ type: 'shock', x, y, color: '#ffd76a', t0: t, dur: 1200 }); }
          if (e.action === 'drought') this.effects.push({ type: 'rect', x0: e.x0, y0: e.y0, x1: e.x1, y1: e.y1, color: '#ff8a3d', t0: t, dur: 1600 });
          break;
        }
      }
      if (this.effects.length > 400) this.effects.splice(0, this.effects.length - 400);
    }
    eventVisible(e) {
      const v = this.view, w = this.world;
      const capVis = id => { const k = w.kingdoms[id]; return !!k && this.isVisibleCell(k.capital.x, k.capital.y); };
      if (e.type === 'Letter') return e.k === v || e.to === v;
      if (e.type === 'Transfer') return e.from === v || e.to === v;
      if (['Alliance', 'War', 'Peace', 'Betrayal', 'AllianceBroken'].includes(e.type)) return e.a === v || e.b === v;
      if (e.type === 'Fall') return capVis(e.k);
      if (e.type === 'Bulletin' || e.type === 'Dawn') return true;
      if (e.x != null && e.y != null && e.type !== 'Control') return this.isVisibleCell(e.x, e.y);
      if (e.type === 'Control' && e.action === 'drought') return true;
      return e.type === 'Control' ? (e.x == null || this.isVisibleCell(e.x, e.y)) : true;
    }
    spawnSparks(x, y, color, n, t0) {
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = 20 + Math.random() * 60;
        this.effects.push({ type: 'spark', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, color, t0, dur: 600 + Math.random() * 600 });
      }
    }
    setThinking(kid, phase) { if (phase) this.thinking.set(kid, { phase, t0: now() }); else this.thinking.delete(kid); }

    // ───── base layer
    ensureBase() {
      const w = this.world; if (!w) return;
      let s = this.cam.z * this.dpr;
      s = Math.pow(2, Math.ceil(Math.log2(Math.max(0.25, s)) * 2) / 2);
      const maxS = 4096 / Math.max(this.PX, this.PY);
      s = Math.min(s, maxS, 4);
      if (!this.dirty && s === this.baseScale) return;
      this.baseScale = s; this.dirty = false;
      const PX = this.PX, PY = this.PY;
      this.base.width = Math.ceil(PX * s); this.base.height = Math.ceil(PY * s);
      const g = this.baseCtx;
      g.setTransform(s, 0, 0, s, 0, 0);
      g.fillStyle = this.theme.bg1; g.fillRect(0, 0, PX, PY);
      const C = w.config;
      const vis = this.visibleSet();
      const offs = [];
      for (const ox of [-PX, 0, PX]) for (const oy of [-PY, 0, PY]) offs.push([ox, oy]);
      const passes = [];
      for (const c of w.cells) {
        const [cx, cy] = this.center(c.x, c.y);
        for (const [ox, oy] of offs) {
          const X = cx + ox, Y = cy + oy;
          if (X + R < 0 || X - R > PX || Y + R < 0 || Y - R > PY) continue;
          passes.push([c, X, Y]);
        }
      }
      for (const [c, X, Y] of passes) this.drawTile(g, c, X, Y, vis);
      for (const [c, X, Y] of passes) this.drawBorders(g, c, X, Y, vis);
      for (const [c, X, Y] of passes) this.drawTileDetails(g, c, X, Y, vis);
    }
    visibleSet() {
      if (this.view == null || !this.world) return null;
      const w = this.world, set = new Set();
      for (const c of w.cells) if (c.owner === this.view) {
        set.add(c.y * w.config.width + c.x);
        for (const n of Engine.neighbors(w, c.x, c.y)) set.add(n.y * w.config.width + n.x);
      }
      return set;
    }
    hexPath(g, X, Y, r) {
      g.beginPath();
      for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i; const px = X + r * Math.cos(a), py = Y + r * Math.sin(a); i ? g.lineTo(px, py) : g.moveTo(px, py); }
      g.closePath();
    }
    drawTile(g, c, X, Y, vis) {
      const T = this.theme, i = c.y * this.world.config.width + c.x;
      if (vis && !vis.has(i)) {
        this.hexPath(g, X, Y, R + 0.6); g.fillStyle = T.fog; g.fill();
        g.strokeStyle = T.fogInk; g.lineWidth = 0.6;
        for (let k = 0; k < 3; k++) { const yy = Y - R * 0.4 + k * R * 0.4 + hash(i, k) * 4; g.beginPath(); g.moveTo(X - R * 0.5, yy); g.quadraticCurveTo(X, yy - 4, X + R * 0.5, yy); g.stroke(); }
        return;
      }
      const base = { plain: T.plain, forest: T.forest, hill: T.hill, mine: T.mine, field: [T.soil, T.crop1, T.crop2, T.crop3][c.crop] }[c.terrain];
      this.hexPath(g, X, Y, R + 0.6);
      const grd = g.createLinearGradient(X - R, Y - R, X + R, Y + R);
      grd.addColorStop(0, base); grd.addColorStop(1, rgba(base, 0.82));
      g.fillStyle = grd; g.fill();
      // terrain texture
      g.save(); this.hexPath(g, X, Y, R); g.clip();
      if (c.terrain === 'field') {
        g.strokeStyle = c.crop === 0 ? 'rgba(0,0,0,0.25)' : c.crop === 3 ? 'rgba(255,236,160,0.55)' : 'rgba(210,240,150,0.35)';
        g.lineWidth = c.crop === 3 ? 1.6 : 1.2;
        for (let k = -4; k <= 4; k++) { const off = k * 6; g.beginPath(); g.moveTo(X - R + off, Y + R); g.lineTo(X + R + off - R, Y - R); g.stroke(); }
        if (c.crop >= 2) { g.fillStyle = c.crop === 3 ? '#ffe9a6' : '#cfe78f'; for (let k = 0; k < 9; k++) { g.beginPath(); g.arc(X + (hash(i, k) - 0.5) * R * 1.3, Y + (hash(i, k + 20) - 0.5) * R * 1.1, c.crop === 3 ? 1.5 : 1, 0, 7); g.fill(); } }
      } else if (c.terrain === 'forest') {
        g.fillStyle = T.forestInk;
        for (let k = 0; k < 5; k++) {
          const tx = X + (hash(i, k) - 0.5) * R * 1.2, ty = Y + (hash(i, k + 9) - 0.5) * R * 1.0, s = 5 + hash(i, k + 3) * 4;
          g.beginPath(); g.moveTo(tx, ty - s); g.lineTo(tx + s * 0.7, ty + s * 0.6); g.lineTo(tx - s * 0.7, ty + s * 0.6); g.closePath(); g.fill();
        }
      } else if (c.terrain === 'hill') {
        g.strokeStyle = T.hillInk; g.lineWidth = 1.3;
        for (let k = 0; k < 3; k++) { const yy = Y + (k - 1) * 8 + 4; g.beginPath(); g.arc(X + (hash(i, k) - 0.5) * 8, yy + 8, 10 + k * 2, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); }
      } else if (c.terrain === 'mine') {
        g.fillStyle = T.mineInk;
        g.beginPath(); g.moveTo(X - 14, Y + 10); g.lineTo(X - 6, Y - 6); g.lineTo(X + 2, Y + 2); g.lineTo(X + 9, Y - 9); g.lineTo(X + 16, Y + 10); g.closePath(); g.fill();
        const n = Math.ceil(c.ore / 2);
        for (let k = 0; k < n; k++) {
          const cx = X - 8 + k * 6 + hash(i, k) * 3, cy = Y + 6 - hash(i, k + 5) * 6;
          g.fillStyle = T.crystal; g.beginPath(); g.moveTo(cx, cy - 6); g.lineTo(cx + 2.5, cy); g.lineTo(cx, cy + 3); g.lineTo(cx - 2.5, cy); g.closePath(); g.fill();
        }
      } else {
        g.strokeStyle = T.plainInk; g.lineWidth = 1;
        for (let k = 0; k < 6; k++) { const tx = X + (hash(i, k) - 0.5) * R * 1.3, ty = Y + (hash(i, k + 7) - 0.5) * R * 1.1; g.beginPath(); g.moveTo(tx, ty); g.lineTo(tx + 1.5, ty - 3.5); g.moveTo(tx + 2, ty); g.lineTo(tx + 3.5, ty - 3); g.stroke(); }
      }
      g.restore();
      if (c.owner != null) {
        const col = T.factions[this.world.kingdoms[c.owner].color % 24];
        this.hexPath(g, X, Y, R); g.fillStyle = rgba(col, 0.30); g.fill();
        if (c.unrest > 0) {
          g.save(); this.hexPath(g, X, Y, R); g.clip();
          g.strokeStyle = `rgba(255,80,50,${0.22 * c.unrest})`; g.lineWidth = 2.2;
          for (let k = -5; k <= 5; k++) { g.beginPath(); g.moveTo(X + k * 7 - R, Y - R); g.lineTo(X + k * 7 + R, Y + R); g.stroke(); }
          g.restore();
        }
      } else {
        this.hexPath(g, X, Y, R); g.fillStyle = 'rgba(4,6,14,0.22)'; g.fill();
      }
      this.hexPath(g, X, Y, R); g.strokeStyle = T.grid; g.lineWidth = 0.9; g.stroke();
    }
    drawBorders(g, c, X, Y, vis) {
      if (c.owner == null) return;
      const w = this.world, C = w.config, i = c.y * C.width + c.x;
      if (vis && !vis.has(i)) return;
      const col = this.theme.factions[w.kingdoms[c.owner].color % 24];
      const E = (c.x & 1) ? EDGE_ODD : EDGE_EVEN;
      const inset = R - 2.2;
      g.strokeStyle = col; g.lineWidth = 3; g.lineCap = 'round';
      g.shadowColor = col; g.shadowBlur = 6;
      for (let e = 0; e < 6; e++) {
        const n = Engine.cellAt(w, c.x + E[e][0], c.y + E[e][1]);
        if (n.owner === c.owner) continue;
        const a0 = Math.PI / 3 * e, a1 = Math.PI / 3 * (e + 1);
        g.beginPath(); g.moveTo(X + inset * Math.cos(a0), Y + inset * Math.sin(a0)); g.lineTo(X + inset * Math.cos(a1), Y + inset * Math.sin(a1)); g.stroke();
      }
      g.shadowBlur = 0;
    }
    drawTileDetails(g, c, X, Y, vis) {
      const w = this.world, i = c.y * w.config.width + c.x;
      if (vis && !vis.has(i)) return;
      if (c.houses > 0) {
        const n = c.houses, sp = 9;
        for (let k = 0; k < n; k++) {
          const hx = X - (n - 1) * sp / 2 + k * sp, hy = Y + R * 0.52;
          g.fillStyle = '#f4ead2'; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(hx - 3.5, hy + 3); g.lineTo(hx - 3.5, hy - 1); g.lineTo(hx, hy - 4.5); g.lineTo(hx + 3.5, hy - 1); g.lineTo(hx + 3.5, hy + 3); g.closePath(); g.fill(); g.stroke();
        }
      }
      if (c.shield > 0) {
        for (let k = 0; k < c.shield; k++) {
          const sx = X + R * 0.48 - k * 7, sy = Y - R * 0.55;
          g.fillStyle = '#cfe3ff'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1;
          g.beginPath(); g.moveTo(sx - 3, sy - 3); g.lineTo(sx + 3, sy - 3); g.lineTo(sx + 3, sy); g.quadraticCurveTo(sx + 3, sy + 3, sx, sy + 4.5); g.quadraticCurveTo(sx - 3, sy + 3, sx - 3, sy); g.closePath(); g.fill(); g.stroke();
        }
      }
    }

    // ───── per-frame
    frame() {
      const w = this.world, g = this.ctx, t = now(), dpr = this.dpr;
      if (this.canvas.width !== Math.round(this.canvas.getBoundingClientRect().width * dpr)) this.resize();
      g.setTransform(1, 0, 0, 1, 0, 0);
      const bgr = g.createRadialGradient(this.canvas.width / 2, this.canvas.height / 2, 0, this.canvas.width / 2, this.canvas.height / 2, Math.max(this.canvas.width, this.canvas.height) * 0.75);
      bgr.addColorStop(0, this.theme.bg1); bgr.addColorStop(1, this.theme.bg0);
      g.fillStyle = bgr; g.fillRect(0, 0, this.canvas.width, this.canvas.height);
      if (!w) return;
      // camera animation
      if (this.camTarget) {
        const ct = this.camTarget, p = easeInOut(Math.min(1, (t - ct.t0) / 900));
        this.cam.x = ct.from.x + (ct.x - ct.from.x) * p; this.cam.y = ct.from.y + (ct.y - ct.from.y) * p; this.cam.z = ct.from.z + (ct.z - ct.from.z) * p;
        if (p >= 1) this.camTarget = null;
      }
      if (this.opts.autopan) { this.cam.x += this.opts.autopan * 0.016; this.cam.y += this.opts.autopan * 0.006; }
      this.ensureBase();
      const z = this.cam.z * dpr;
      let shx = 0, shy = 0;
      if (this.shake > 0.1) { shx = (Math.random() - 0.5) * this.shake * dpr; shy = (Math.random() - 0.5) * this.shake * dpr; this.shake *= 0.88; } else this.shake = 0;
      const tx = this.canvas.width / 2 - this.cam.x * z + shx, ty = this.canvas.height / 2 - this.cam.y * z + shy;
      g.setTransform(z, 0, 0, z, tx, ty);
      const PX = this.PX, PY = this.PY;
      const [vx0, vy0] = this.screenToWorld(0, 0), [vx1, vy1] = this.screenToWorld(this.w, this.h);
      const copies = [];
      for (let ix = Math.floor(vx0 / PX) - 1; ix <= Math.floor(vx1 / PX) + 1; ix++)
        for (let iy = Math.floor(vy0 / PY) - 1; iy <= Math.floor(vy1 / PY) + 1; iy++) copies.push([ix, iy]);
      g.imageSmoothingEnabled = true;
      for (const [ix, iy] of copies) {
        const ox = ix * PX, oy = iy * PY;
        if (ox > vx1 || ox + PX < vx0 || oy > vy1 || oy + PY < vy0) continue;
        g.drawImage(this.base, ox, oy, PX, PY);
      }
      this.view0 = [vx0 - R * 2, vy0 - R * 2, vx1 + R * 2, vy1 + R * 2];
      this.copies = copies;
      this.drawDynamic(g, t);
      // wrap ghosts
      if (this.opts.ghosts) {
        g.fillStyle = 'rgba(3,5,11,0.5)';
        for (const [ix, iy] of copies) { if (ix === 0 && iy === 0) continue; g.fillRect(ix * PX, iy * PY, PX, PY); }
        g.strokeStyle = 'rgba(232,198,106,0.28)'; g.lineWidth = 1.2 / this.cam.z; g.setLineDash([6 / this.cam.z, 6 / this.cam.z]);
        g.strokeRect(0, 0, PX, PY); g.setLineDash([]);
      }
      // screen-space overlays
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawScreenOverlays(g, t);
    }
    each(x, y, fn) {
      const [a, b, c, d] = this.view0, PX = this.PX, PY = this.PY;
      const bx = ((x % PX) + PX) % PX, by = ((y % PY) + PY) % PY;
      for (let ix = Math.floor((a - bx) / PX); ix <= Math.ceil((c - bx) / PX); ix++)
        for (let iy = Math.floor((b - by) / PY); iy <= Math.ceil((d - by) / PY); iy++) {
          const X = bx + ix * PX, Y = by + iy * PY;
          if (X < a || X > c || Y < b || Y > d) continue;
          fn(X, Y, ix, iy);
        }
    }
    nearest(x, y) { return [x + this.PX * Math.round((this.cam.x - x) / this.PX), y + this.PY * Math.round((this.cam.y - y) / this.PY)]; }
    isVisibleCell(x, y) {
      if (this.view == null) return true;
      if (!this._vis || this._visT !== this.world.events.length) { this._vis = this.visibleSet(); this._visT = this.world.events.length; }
      return this._vis.has(y * this.world.config.width + x);
    }
    drawDynamic(g, t) {
      const w = this.world, T = this.theme, z = this.cam.z;
      const lands = Engine.landCounts(w);
      let leader = -1, best = 0; w.kingdoms.forEach(k => { if (k.alive && lands[k.id] > best) { best = lands[k.id]; leader = k.id; } });
      // selection + hover
      if (this.selectedK != null && w.kingdoms[this.selectedK]) {
        const pulse = 0.5 + 0.5 * Math.sin(t / 300);
        g.strokeStyle = rgba(T.factions[w.kingdoms[this.selectedK].color % 24], 0.45 + pulse * 0.4); g.lineWidth = 1.5;
        for (const c of w.cells) if (c.owner === this.selectedK) { const [cx, cy] = this.center(c.x, c.y); this.each(cx, cy, (X, Y) => { this.hexPath(g, X, Y, R * 0.86); g.stroke(); }); }
      }
      for (const [cell, color, lw] of [[this.hoverCell, 'rgba(255,255,255,0.75)', 2], [this.selectedCell, '#ffd76a', 2.5]]) {
        if (!cell) continue;
        const [cx, cy] = this.center(cell.x, cell.y);
        this.each(cx, cy, (X, Y) => { this.hexPath(g, X, Y, R - 1); g.strokeStyle = color; g.lineWidth = lw; g.stroke(); });
      }
      // unrest embers
      for (const c of w.cells) if (c.unrest > 0 && this.isVisibleCell(c.x, c.y)) {
        const [cx, cy] = this.center(c.x, c.y);
        const a = 0.25 + 0.25 * Math.sin(t / 250 + c.x * 3 + c.y);
        this.each(cx, cy, (X, Y) => { this.hexPath(g, X, Y, R - 3); g.strokeStyle = `rgba(255,90,60,${a})`; g.lineWidth = 2; g.stroke(); });
      }
      // persistent diplomacy lines
      if (this.opts.diplomacy) {
        for (const k of w.kingdoms) if (k.alive) {
          for (const o of k.allies.concat(k.atWar)) if (o > k.id) {
            const [x0, y0] = this.capPos(k.id), [x1r, y1r] = this.capPos(o);
            const x1 = x0 + this.wrapDelta(x1r - x0, this.PX), y1 = y0 + this.wrapDelta(y1r - y0, this.PY);
            const war = k.atWar.includes(o);
            this.each(x0, y0, (X, Y) => {
              g.strokeStyle = war ? 'rgba(255,70,70,0.75)' : 'rgba(255,215,106,0.75)'; g.lineWidth = war ? 2.5 : 2;
              g.setLineDash(war ? [10, 6] : [2, 5]); g.lineDashOffset = -t / (war ? 30 : 60);
              g.beginPath(); g.moveTo(X, Y); g.lineTo(X + x1 - x0, Y + y1 - y0); g.stroke(); g.setLineDash([]);
            });
          }
        }
      }
      // capitals
      for (const k of w.kingdoms) {
        const c = Engine.cellAt(w, k.capital.x, k.capital.y);
        if (!this.isVisibleCell(c.x, c.y)) continue;
        const [cx, cy] = this.center(k.capital.x, k.capital.y);
        const col = T.factions[k.color % 24];
        const think = this.thinking.get(k.id);
        this.each(cx, cy, (X, Y) => {
          if (!k.alive) { this.drawRuin(g, X, Y); return; }
          const glow = g.createRadialGradient(X, Y - 4, 2, X, Y - 4, R * 0.95);
          glow.addColorStop(0, rgba(col, 0.55)); glow.addColorStop(1, rgba(col, 0));
          g.fillStyle = glow; g.beginPath(); g.arc(X, Y - 4, R * 0.95, 0, 7); g.fill();
          this.drawCastle(g, X, Y - 5, col, c.owner === k.id);
          if (k.id === leader) this.drawCrown(g, X, Y - 21, t);
          if (think) {
            const a = (t - think.t0) / 220;
            g.strokeStyle = think.phase === 'A' ? 'rgba(160,220,255,0.95)' : 'rgba(255,215,106,0.95)'; g.lineWidth = 2.2; g.lineCap = 'round';
            g.beginPath(); g.arc(X, Y - 4, R * 0.72, a, a + Math.PI * 0.6); g.stroke();
            g.beginPath(); g.arc(X, Y - 4, R * 0.72, a + Math.PI, a + Math.PI * 1.6); g.stroke();
          }
        });
      }
      // army tokens
      const dur = 650 / Math.max(0.6, Math.sqrt(this.speed));
      for (const tok of this.tokens.values()) {
        const p = ease((t - tok.t0) / dur);
        const dx = this.wrapDelta(tok.tx - tok.fx, this.PX), dy = this.wrapDelta(tok.ty - tok.fy, this.PY);
        tok.x = tok.fx + dx * p; tok.y = tok.fy + dy * p;
        const k = w.kingdoms[tok.k];
        const gx = Math.round((tok.tx - R) / (1.5 * R)), gy = 0; // visibility by target tile
        if (this.view != null && tok.k !== this.view) {
          const cell = this.cellAtWorld(tok.tx, tok.ty);
          if (cell && !this.isVisibleCell(cell.x, cell.y)) continue;
        }
        const col = T.factions[k.color % 24];
        this.each(tok.x, tok.y, (X, Y) => {
          if (tok.trail && p < 1) {
            g.strokeStyle = rgba(col, 0.6 * (1 - p)); g.lineWidth = 3; g.setLineDash([4, 4]);
            g.beginPath(); g.moveTo(X - dx * p, Y - dy * p); g.lineTo(X, Y); g.stroke(); g.setLineDash([]);
          }
          this.drawToken(g, X + R * 0.42, Y + R * 0.1, tok.size, col, tok.retreated);
        });
      }
      // effects
      this.effects = this.effects.filter(e => t < e.t0 + e.dur);
      for (const e of this.effects) {
        const p = (t - e.t0) / e.dur;
        if (p < 0) continue;
        this.drawEffect(g, e, p, t);
      }
    }
    cellAtWorld(wx, wy) {
      const C = this.world.config, PX = this.PX, PY = this.PY;
      wx = ((wx % PX) + PX) % PX; wy = ((wy % PY) + PY) % PY;
      const x = Math.round((wx - R) / (1.5 * R)), xm = ((x % C.width) + C.width) % C.width;
      const y = Math.round(wy / (SQ3 * R) - 0.5 - (xm & 1) * 0.5), ym = ((y % C.height) + C.height) % C.height;
      return this.world.cells[ym * C.width + xm];
    }
    drawCastle(g, X, Y, col, held) {
      g.save(); g.translate(X, Y);
      g.fillStyle = held ? '#f6efe0' : '#8b8577'; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(-10, 8); g.lineTo(-10, -4); g.lineTo(-8, -4); g.lineTo(-8, -7); g.lineTo(-5.5, -7); g.lineTo(-5.5, -4);
      g.lineTo(-3, -4); g.lineTo(-3, -10); g.lineTo(-1.2, -10); g.lineTo(-1.2, -12.5); g.lineTo(1.2, -12.5); g.lineTo(1.2, -10); g.lineTo(3, -10); g.lineTo(3, -4);
      g.lineTo(5.5, -4); g.lineTo(5.5, -7); g.lineTo(8, -7); g.lineTo(8, -4); g.lineTo(10, -4); g.lineTo(10, 8); g.closePath();
      g.fill(); g.stroke();
      g.fillStyle = col; g.fillRect(-2.5, 2, 5, 6);
      g.strokeStyle = col; g.lineWidth = 1.2; g.beginPath(); g.moveTo(0, -12.5); g.lineTo(0, -19); g.stroke();
      g.fillStyle = col; g.beginPath(); g.moveTo(0, -19); g.lineTo(7, -17); g.lineTo(0, -15); g.closePath(); g.fill();
      g.restore();
    }
    drawCrown(g, X, Y, t) {
      const b = Math.sin(t / 400) * 1.2;
      g.save(); g.translate(X + 10, Y + b);
      g.fillStyle = '#ffd76a'; g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-5, 3); g.lineTo(-6, -3); g.lineTo(-2.5, 0); g.lineTo(0, -4.5); g.lineTo(2.5, 0); g.lineTo(6, -3); g.lineTo(5, 3); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    drawRuin(g, X, Y) {
      g.save(); g.translate(X, Y - 4);
      g.fillStyle = 'rgba(40,36,34,0.9)'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(-10, 8); g.lineTo(-10, -2); g.lineTo(-7, -5); g.lineTo(-4, 0); g.lineTo(-1, -8); g.lineTo(2, -3); g.lineTo(6, -6); g.lineTo(10, 1); g.lineTo(10, 8); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }
    drawToken(g, X, Y, size, col, retreated) {
      const r = 6.5 + Math.sqrt(size) * 2.2;
      g.save(); g.translate(X, Y);
      g.shadowColor = 'rgba(0,0,0,0.6)'; g.shadowBlur = 4; g.shadowOffsetY = 1.5;
      g.fillStyle = col; g.strokeStyle = retreated ? '#ff8a5c' : 'rgba(12,14,22,0.95)'; g.lineWidth = 1.8;
      g.beginPath(); g.moveTo(-r, -r * 0.85); g.lineTo(r, -r * 0.85); g.lineTo(r, r * 0.25); g.quadraticCurveTo(r * 0.9, r * 0.95, 0, r * 1.25); g.quadraticCurveTo(-r * 0.9, r * 0.95, -r, r * 0.25); g.closePath();
      g.fill(); g.shadowBlur = 0; g.shadowOffsetY = 0; g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(-r + 1.5, -r * 0.85 + 1.5, r * 2 - 3, r * 0.35);
      g.fillStyle = '#0b0e16'; g.font = `800 ${Math.round(r * 1.05)}px Inter, system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(size), 0, r * 0.12);
      g.restore();
    }
    drawEffect(g, e, p, t) {
      switch (e.type) {
        case 'burst': this.each(e.x, e.y, (X, Y) => {
          const r = R * (0.3 + (e.big ? 1.6 : 1.1) * ease(p));
          g.strokeStyle = rgba(e.color, 1 - p); g.lineWidth = 4 * (1 - p) + 1; g.beginPath(); g.arc(X, Y, r, 0, 7); g.stroke();
          g.strokeStyle = rgba(e.color2 || '#ffffff', 0.7 * (1 - p)); g.lineWidth = 2; g.beginPath(); g.arc(X, Y, r * 0.6, 0, 7); g.stroke();
          const fl = g.createRadialGradient(X, Y, 0, X, Y, R * 0.9); fl.addColorStop(0, `rgba(255,240,200,${0.8 * (1 - p)})`); fl.addColorStop(1, 'rgba(255,200,120,0)');
          g.fillStyle = fl; g.beginPath(); g.arc(X, Y, R * 0.9, 0, 7); g.fill();
        }); break;
        case 'spark': { const k = ease(p); this.each(e.x + e.vx * k, e.y + e.vy * k, (X, Y) => { g.fillStyle = rgba(e.color, 1 - p); g.beginPath(); g.arc(X, Y, 1.8 * (1 - p) + 0.4, 0, 7); g.fill(); }); break; }
        case 'arrow': this.each(e.x0, e.y0, (X0, Y0) => {
          const k = ease(Math.min(1, p * 1.6)), X1 = X0 + (e.x - e.x0) * k, Y1 = Y0 + (e.y - e.y0) * k;
          g.strokeStyle = rgba(e.color, 0.9 * (1 - p)); g.lineWidth = 4; g.lineCap = 'round';
          g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X1, Y1); g.stroke();
          const a = Math.atan2(Y1 - Y0, X1 - X0); g.fillStyle = rgba(e.color, 1 - p);
          g.beginPath(); g.moveTo(X1 + Math.cos(a) * 7, Y1 + Math.sin(a) * 7); g.lineTo(X1 + Math.cos(a + 2.4) * 7, Y1 + Math.sin(a + 2.4) * 7); g.lineTo(X1 + Math.cos(a - 2.4) * 7, Y1 + Math.sin(a - 2.4) * 7); g.closePath(); g.fill();
        }); break;
        case 'ripple': this.each(e.x, e.y, (X, Y) => { this.hexPath(g, X, Y, R * (0.5 + 0.6 * ease(p))); g.strokeStyle = rgba(e.color, 1 - p); g.lineWidth = 3; g.stroke(); }); break;
        case 'tileflash': { const [cx, cy] = this.center(e.cx, e.cy); this.each(cx, cy, (X, Y) => { this.hexPath(g, X, Y, R); g.fillStyle = rgba(e.color, 0.65 * (1 - p)); g.fill(); }); break; }
        case 'shock': this.each(e.x, e.y, (X, Y) => {
          for (let k = 0; k < 3; k++) { const q = Math.max(0, p - k * 0.12); g.strokeStyle = rgba(e.color, (1 - q) * 0.9); g.lineWidth = 6 * (1 - q); g.beginPath(); g.arc(X, Y, R * 4 * ease(q), 0, 7); g.stroke(); }
        }); break;
        case 'poof': this.each(e.x, e.y, (X, Y) => { g.fillStyle = `rgba(200,200,210,${0.5 * (1 - p)})`; g.beginPath(); g.arc(X + R * 0.42, Y, 6 + 10 * p, 0, 7); g.fill(); }); break;
        case 'comet': case 'parcel': this.each(e.x0, e.y0, (X0, Y0) => {
          const X1 = X0 + e.x1 - e.x0, Y1 = Y0 + e.y1 - e.y0;
          const mx = (X0 + X1) / 2, my = (Y0 + Y1) / 2 - Math.hypot(X1 - X0, Y1 - Y0) * 0.35;
          const pos = q => { const a = 1 - q; return [a * a * X0 + 2 * a * q * mx + q * q * X1, a * a * Y0 + 2 * a * q * my + q * q * Y1]; };
          const q = easeInOut(Math.min(1, p));
          if (e.type === 'comet') {
            for (let s = 0; s < 14; s++) { const qq = q - s * 0.018; if (qq < 0) break; const [px, py] = pos(qq); g.fillStyle = rgba(e.color, (1 - s / 14) * 0.85); g.beginPath(); g.arc(px, py, 3.2 * (1 - s / 14) + 0.6, 0, 7); g.fill(); }
            const [hx, hy] = pos(q); g.fillStyle = '#ffffff'; g.beginPath(); g.arc(hx, hy, 2.2, 0, 7); g.fill();
            if (p > 0.92) { g.strokeStyle = rgba(e.color, (1 - p) * 10); g.lineWidth = 1.5; g.beginPath(); g.arc(X1, Y1, 10 + (p - 0.92) * 120, 0, 7); g.stroke(); }
          } else {
            for (let s = 0; s < e.n; s++) { const [px, py] = pos(Math.max(0, q - s * 0.06)); g.fillStyle = e.color; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 1; g.beginPath(); g.arc(px, py, 2.8, 0, 7); g.fill(); g.stroke(); }
          }
        }); break;
        case 'link': this.each(e.x0, e.y0, (X0, Y0) => {
          const X1 = X0 + e.x1 - e.x0, Y1 = Y0 + e.y1 - e.y0, a = p < 0.15 ? p / 0.15 : 1 - (p - 0.15) / 0.85;
          g.strokeStyle = rgba(e.color, a); g.lineWidth = e.kind === 'War' || e.kind === 'Betrayal' ? 3.5 : 3;
          if (e.kind === 'War' || e.kind === 'Betrayal') {
            g.beginPath(); g.moveTo(X0, Y0);
            const n = 9; for (let s = 1; s < n; s++) { const q = s / n; g.lineTo(X0 + (X1 - X0) * q + (Math.random() - 0.5) * 10, Y0 + (Y1 - Y0) * q + (Math.random() - 0.5) * 10); }
            g.lineTo(X1, Y1); g.stroke();
          } else {
            g.setLineDash([6, 5]); g.lineDashOffset = -t / 20; g.beginPath(); g.moveTo(X0, Y0); g.lineTo(X1, Y1); g.stroke(); g.setLineDash([]);
          }
          for (const [X, Y] of [[X0, Y0], [X1, Y1]]) { g.fillStyle = rgba(e.color, a * 0.5); g.beginPath(); g.arc(X, Y, R * 0.9 * (1 + 0.3 * Math.sin(t / 120)), 0, 7); g.fill(); }
        }); break;
        case 'rect': {
          const C = this.world.config;
          for (let x = e.x0; ; x = (x + 1) % C.width) {
            for (let y = e.y0; ; y = (y + 1) % C.height) {
              const [cx, cy] = this.center(x, y);
              this.each(cx, cy, (X, Y) => { this.hexPath(g, X, Y, R); g.fillStyle = rgba(e.color, 0.45 * (1 - p)); g.fill(); });
              if (y === e.y1) break;
            }
            if (x === e.x1) break;
          }
          break;
        }
      }
    }
    drawScreenOverlays(g, t) {
      const w = this.world, T = this.theme;
      // day / night tint
      if (w && !this.opts.noDaylight) {
        const f = (w.tick + 0.5) / w.config.ticksPerDay;
        let col = null, a = 0;
        if (f < 0.2) { col = '255,180,90'; a = 0.10 * (1 - f / 0.2); }
        else if (f > 0.7) { col = '30,40,110'; a = 0.22 * ((f - 0.7) / 0.3); }
        if (col) { g.fillStyle = `rgba(${col},${a})`; g.fillRect(0, 0, this.w, this.h); }
      }
      // ambient season particles
      if (this.opts.ambient && w) this.drawAmbient(g, t, w.season ? w.season.name : 'calm');
      // floating texts
      for (const e of this.effects) {
        if (e.type !== 'text' && e.type !== 'small') continue;
        const p = (t - e.t0) / e.dur; if (p < 0) continue;
        { const [X, Y] = this.nearest(e.x, e.y);
          const [sx, sy] = this.worldToScreen(X, Y);
          const rise = (e.type === 'text' ? 34 : 22) * ease(p);
          g.globalAlpha = p < 0.75 ? 1 : (1 - p) / 0.25;
          g.font = e.type === 'text' ? `800 ${e.big ? 17 : 13}px Inter, system-ui, sans-serif` : '700 11px Inter, system-ui, sans-serif';
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.lineWidth = 3.5; g.strokeStyle = 'rgba(5,7,14,0.9)'; g.strokeText(e.text, sx, sy - 18 - rise);
          g.fillStyle = e.color; g.fillText(e.text, sx, sy - 18 - rise);
          g.globalAlpha = 1;
        }
      }
      // speech bubbles
      if (this.opts.bubbles && w) {
        for (const [kid, b] of this.bubbles) {
          const p = (t - b.t0) / b.dur;
          if (p >= 1) { this.bubbles.delete(kid); continue; }
          const k = w.kingdoms[kid];
          if (this.view != null && !this.isVisibleCell(k.capital.x, k.capital.y)) continue;
          const [cx, cy] = this.center(k.capital.x, k.capital.y);
          const [X, Y] = this.nearest(cx, cy);
          const [sx, sy] = this.worldToScreen(X, Y - R * 0.8);
          this.drawBubble(g, sx, sy, b.text, T.factions[k.color % 24], p < 0.08 ? p / 0.08 : p > 0.85 ? (1 - p) / 0.15 : 1, k.name.split(' #')[0]);
        }
      }
      if (this.flash > 0.01) { g.fillStyle = `rgba(255,240,220,${this.flash * 0.35})`; g.fillRect(0, 0, this.w, this.h); this.flash *= 0.9; }
      // dawn sweep
      for (const e of this.effects) if (e.type === 'dawn') {
        const p = (t - e.t0) / e.dur; if (p < 0 || p > 1) continue;
        const x = -this.w * 0.3 + this.w * 1.6 * easeInOut(p);
        const gr = g.createLinearGradient(x - 200, 0, x + 200, 0);
        gr.addColorStop(0, 'rgba(255,210,120,0)'); gr.addColorStop(0.5, `rgba(255,210,120,${0.16 * Math.sin(p * Math.PI)})`); gr.addColorStop(1, 'rgba(255,210,120,0)');
        g.fillStyle = gr; g.fillRect(0, 0, this.w, this.h);
      }
      // tool cursor
      if (this.toolCursor && this.hoverCell) {
        const [cx, cy] = this.center(this.hoverCell.x, this.hoverCell.y);
        const [sx, sy] = this.worldToScreen(cx, cy);
        g.strokeStyle = '#ffd76a'; g.setLineDash([4, 4]); g.lineWidth = 2;
        const rr = this.toolCursor === 'drought' ? R * 2.6 * this.cam.z : R * this.cam.z;
        g.beginPath(); g.arc(sx, sy, rr, 0, 7); g.stroke(); g.setLineDash([]);
      }
    }
    drawBubble(g, x, y, text, col, alpha, who) {
      g.save(); g.globalAlpha = alpha;
      const small = this.w < 640;
      g.font = small ? '500 11px Inter, system-ui, sans-serif' : '500 12px Inter, system-ui, sans-serif';
      const maxW = small ? 140 : 210, words = String(text).split(' '), lines = [];
      let line = '';
      for (const wd of words) { const tst = line ? line + ' ' + wd : wd; if (g.measureText(tst).width > maxW && line) { lines.push(line); line = wd; } else line = tst; }
      if (line) lines.push(line);
      if (lines.length > 4) { lines.length = 4; lines[3] = lines[3].replace(/\s*\S*$/, '') + '…'; }
      const lw = Math.max(...lines.map(l => g.measureText(l).width), g.measureText(who).width + 8);
      const pw = lw + 20, ph = lines.length * 16 + 26, bx = x - pw / 2, by = y - ph - 10;
      g.fillStyle = 'rgba(12,16,28,0.92)'; g.strokeStyle = col; g.lineWidth = 1.5;
      g.beginPath(); g.roundRect(bx, by, pw, ph, 9); g.fill(); g.stroke();
      g.beginPath(); g.moveTo(x - 6, by + ph); g.lineTo(x, by + ph + 9); g.lineTo(x + 6, by + ph); g.closePath(); g.fillStyle = 'rgba(12,16,28,0.92)'; g.fill(); g.stroke();
      g.fillRect(x - 5, by + ph - 2, 10, 3);
      g.fillStyle = col; g.font = '700 10px Inter, system-ui, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(who.toUpperCase(), bx + 10, by + 7);
      g.fillStyle = '#eef1f8'; g.font = small ? '500 11px Inter, system-ui, sans-serif' : '500 12px Inter, system-ui, sans-serif';
      lines.forEach((l, i) => g.fillText(l, bx + 10, by + 21 + i * 16));
      g.restore();
    }
    drawAmbient(g, t, season) {
      const conf = { drought: ['255,150,70', 0.5, -12], plague: ['170,255,160', 0.45, 4], goldrush: ['255,220,110', 0.9, -4], bountiful: ['170,240,140', 0.55, 8], calm: null }[season];
      if (!conf) { this.particles.length = 0; return; }
      while (this.particles.length < 46) this.particles.push({ x: Math.random() * this.w, y: Math.random() * this.h, s: 0.5 + Math.random() * 1.8, ph: Math.random() * 7, v: 0.4 + Math.random() });
      for (const q of this.particles) {
        q.y += conf[2] * 0.016 * q.v; q.x += Math.sin(t / 1400 + q.ph) * 0.25;
        if (q.y < -10) q.y = this.h + 10; if (q.y > this.h + 10) q.y = -10;
        const tw = season === 'goldrush' ? 0.5 + 0.5 * Math.sin(t / 200 + q.ph * 5) : 0.7;
        g.fillStyle = `rgba(${conf[0]},${conf[1] * tw})`;
        g.beginPath(); g.arc(q.x, q.y, q.s * (season === 'plague' ? 2 : 1.3), 0, 7); g.fill();
      }
    }
  }
  window.Renderer = Renderer;
})();
