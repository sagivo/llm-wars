/* LLM Wars — map renderer. A canvas island with animated effects, plus an HTML layer for speech bubbles.
 * The renderer never reads game rules; the controller feeds it a display state (owner + troops per territory)
 * and fires effects as the round plays out. All animation runs on the controller's game clock, so pause and
 * speed apply to everything.
 */
(function () {
  'use strict';
  const NEUTRAL = '#E6D9BC';
  const NEUTRAL_BADGE = '#8C8068';
  const TAU = Math.PI * 2;
  const ease = t => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));
  const easeIO = t => (t < 0 ? 0 : t > 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgba(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function mix(h1, h2, t) { const a = hexToRgb(h1), b = hexToRgb(h2); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; }

  class MapView {
    constructor(canvas, opts) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts || {};
      this.now = this.opts.now || (() => performance.now());
      this.layer = this.opts.bubbleLayer || null;
      this.fx = [];        // transient effects
      this.arrows = [];    // persistent until cleared
      this.planned = [];   // human-planned moves
      this.bubbles = new Map();
      this.thinking = new Set();
      this.wipes = new Map();
      this.pulses = new Map();
      this.hover = -1;
      this.hl = -1;
      this.spot = null;
      this.selected = -1;
      this.targets = new Set();
      this.shake = { t0: 0, amp: 0 };
      this.cam = { cx: 0, cy: 0, z: 1 }; // the "camera": zooms in on the action, eased every frame
      this.camT = null;                  // where the camera is heading (null = the whole island)
      this.marks = new Map();            // territories the current story beat is about: outlined and named
      this.allyFocus = new Set();        // whose alliances to draw right now (all of them when this.detail)
      this.lastFrame = 0;
      this.dpr = 1;
      this.hitCtx = document.createElement('canvas').getContext('2d');
      this.pad = Object.assign({ t: 30, r: 30, b: 70, l: 30 }, this.opts.pad || {});
      this._raf = null;
      this._bind();
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas.parentElement);
    }

    _bind() {
      if (!this.opts.interactive) return;
      const pos = e => { const r = this.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
      this.cv.addEventListener('mousemove', e => {
        const [x, y] = pos(e);
        const t = this.pick(x, y);
        if (t !== this.hover) { this.hover = t; if (this.opts.onHover) this.opts.onHover(t, x, y); }
        else if (this.opts.onHoverMove && t >= 0) this.opts.onHoverMove(t, x, y);
        this.cv.style.cursor = t >= 0 && this.opts.clickable && this.opts.clickable(t) ? 'pointer' : 'default';
      });
      this.cv.addEventListener('mouseleave', () => { this.hover = -1; if (this.opts.onHover) this.opts.onHover(-1); });
      this.cv.addEventListener('click', e => { const [x, y] = pos(e); const t = this.pick(x, y); if (this.opts.onClick) this.opts.onClick(t, x, y); });
    }

    setGame(s) {
      this.s = s;
      this.view = { own: s.own.slice(), troops: s.troops.slice(), fort: s.fort.slice() };
      this.shown = s.troops.slice();
      this.paths = s.map.terr.map(t => {
        const p = new Path2D();
        t.poly.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y)));
        p.closePath();
        return p;
      });
      this.island = new Path2D();
      this.paths.forEach(p => this.island.addPath(p));
      this.coast = new Path2D();
      for (const t of s.map.terr) for (const seg of t.coast) seg.forEach(([x, y], i) => (i ? this.coast.lineTo(x, y) : this.coast.moveTo(x, y)));
      this.borderPaths = s.map.borders.map(b => { const p = new Path2D(); b.pts.forEach(([x, y], i) => (i ? p.lineTo(x, y) : p.moveTo(x, y))); return p; });
      this.fx = []; this.arrows = []; this.planned = []; this.wipes.clear(); this.pulses.clear();
      this.clearBubbles();
      this.resize();
    }

    syncFromState() { if (!this.s) return; this.view = { own: this.s.own.slice(), troops: this.s.troops.slice(), fort: this.s.fort.slice() }; }
    setFort(t, lvl) { this.view.fort[t] = lvl; this.pulse(t, '#BFE0FF'); }

    resize() {
      const host = this.cv.parentElement;
      const w = host.clientWidth, h = host.clientHeight;
      if (!w || !h) return;
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.W = w; this.H = h;
      this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
      this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
      if (!this.s) return;
      const [x0, y0, x1, y1] = this.s.map.bbox;
      const p = this.pad;
      const aw = Math.max(50, w - p.l - p.r), ah = Math.max(50, h - p.t - p.b);
      const flat = Math.min(aw / (x1 - x0), ah / (y1 - y0));
      const turned = Math.min(aw / (y1 - y0), ah / (x1 - x0));
      // portrait screens: turn the island 90° when that makes it clearly bigger
      this.rot = this.opts.allowRotate !== false && turned > flat * 1.18 ? Math.PI / 2 : 0;
      const sc = this.rot ? turned : flat;
      this.baseScale = sc;
      if (!this.rot) {
        this.B = { a: sc, b: 0, c: 0, d: sc, e: p.l + (aw - (x1 - x0) * sc) / 2 - x0 * sc, f: p.t + (ah - (y1 - y0) * sc) / 2 - y0 * sc };
      } else {
        // screen x = -y·s + e, screen y = x·s + f
        this.B = { a: 0, b: sc, c: -sc, d: 0, e: p.l + (aw - (y1 - y0) * sc) / 2 + y1 * sc, f: p.t + (ah - (x1 - x0) * sc) / 2 - x0 * sc };
      }
      // the camera rests on the middle of the padded area; zooming keeps the view inside the drawn layers
      this.V = [p.l + aw / 2, p.t + ah / 2];
      this.cam = { cx: this.V[0], cy: this.V[1], z: 1 };
      this._applyCam();
      this._buildLayers();
      if (this.camT && this.camT.tids) this.focus(this.camT.tids, this.camT.opts);
    }
    // effective transform = camera ∘ base fit. Everything that draws or picks goes through this.M.
    _applyCam() {
      const B = this.B, c = this.cam, z = c.z;
      const tx = this.V[0] - z * c.cx, ty = this.V[1] - z * c.cy;
      this.M = { a: B.a * z, b: B.b * z, c: B.c * z, d: B.d * z, e: B.e * z + tx, f: B.f * z + ty };
      this.scale = this.baseScale * z;
      this.camX = { z, tx, ty };
    }
    // frame these territories (null: back to the whole island)
    focus(tids, opts) {
      opts = opts || {};
      if (!this.s || !tids || !tids.length || !this.B) { this.camT = null; return; }
      const B = this.B;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of tids) for (const [wx, wy] of this.s.map.terr[t].poly) {
        const X = B.a * wx + B.c * wy + B.e, Y = B.b * wx + B.d * wy + B.f;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
      const pad = opts.pad != null ? opts.pad : 40, maxZ = opts.maxZ || 2;
      const z = Math.max(1, Math.min(maxZ, (this.W - pad * 2) / Math.max(1, x1 - x0), (this.H - pad * 2) / Math.max(1, y1 - y0)));
      this.camT = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, z, tids: tids.slice(), opts };
      if (opts.instant) { Object.assign(this.cam, { cx: this.camT.cx, cy: this.camT.cy, z }); this._clampCam(); this._applyCam(); }
    }
    _clampCam() {
      const c = this.cam, V = this.V, z = c.z;
      c.cx = Math.max(V[0] / z, Math.min(this.W - (this.W - V[0]) / z, c.cx));
      c.cy = Math.max(V[1] / z, Math.min(this.H - (this.H - V[1]) / z, c.cy));
    }
    _stepCam(dt) {
      const t = this.camT || { cx: this.V[0], cy: this.V[1], z: 1 }, c = this.cam;
      const k = 1 - Math.exp(-dt / 330);
      c.z += (t.z - c.z) * k; c.cx += (t.cx - c.cx) * k; c.cy += (t.cy - c.cy) * k;
      if (Math.abs(t.z - c.z) < 0.001) c.z = t.z;
      this._clampCam();
      this._applyCam();
    }
    // outline and name the territories the story is about right now
    mark(tids, color) { this.marks.clear(); for (const t of tids || []) if (t >= 0) this.marks.set(t, color || '#FFE08A'); }
    clearMarks() { this.marks.clear(); }

    toScreen(x, y) { const m = this.M; return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f]; }
    toWorld(x, y) { const m = this.M, det = m.a * m.d - m.b * m.c, dx = x - m.e, dy = y - m.f; return [(m.d * dx - m.c * dy) / det, (-m.b * dx + m.a * dy) / det]; }
    _wt(ctx, sx, sy) { const m = this.M, d = this.dpr; ctx.setTransform(d * m.a, d * m.b, d * m.c, d * m.d, d * m.e + (sx || 0), d * m.f + (sy || 0)); }
    pick(x, y) {
      if (!this.s) return -1;
      const [wx, wy] = this.toWorld(x, y);
      for (let i = 0; i < this.paths.length; i++) if (this.hitCtx.isPointInPath(this.paths[i], wx, wy)) return i;
      return -1;
    }
    centerOf(t) { const c = this.s.map.terr[t].c; return this.toScreen(c[0], c[1]); }

    _worldCtx(ctx) { const m = this.B, d = this.dpr; ctx.setTransform(d * m.a, d * m.b, d * m.c, d * m.d, d * m.e, d * m.f); }

    _buildLayers() {
      const W = this.cv.width, H = this.cv.height;
      const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
      // background: sea, shallows, island shadow, beach
      const bg = mk(); const g = bg.getContext('2d');
      const grad = g.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      grad.addColorStop(0, '#15567a'); grad.addColorStop(0.55, '#0d3a57'); grad.addColorStop(1, '#071c2e');
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
      // faint sea texture
      const rng = mulberry(7);
      g.globalAlpha = 0.05; g.strokeStyle = '#bfe9ff'; g.lineWidth = 1 * this.dpr;
      for (let i = 0; i < 140; i++) {
        const x = rng() * W, y = rng() * H, l = (10 + rng() * 26) * this.dpr;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3 * this.dpr, x + l, y); g.stroke();
      }
      g.globalAlpha = 1;
      this._worldCtx(g);
      const px = 1 / this.baseScale;
      g.lineJoin = 'round'; g.lineCap = 'round';
      for (const [w, a] of [[46, 0.05], [30, 0.07], [18, 0.1], [10, 0.14]]) { g.strokeStyle = `rgba(120,220,235,${a})`; g.lineWidth = w * px; g.stroke(this.coast); }
      g.save(); if (this.rot) g.translate(9 * px, 0); else g.translate(0, 9 * px); g.fillStyle = 'rgba(2,10,20,0.45)'; g.fill(this.island); g.restore();
      g.strokeStyle = '#EAD9A8'; g.lineWidth = 7 * px; g.stroke(this.coast);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.4 * px;
      g.save(); g.translate(0, 0); g.stroke(this.coast); g.restore();
      this.bgLayer = bg;

      // overlay: inner shading, texture, decorations (owner-independent)
      const ov = mk(); const o = ov.getContext('2d');
      this._worldCtx(o);
      const opx = 1 / this.baseScale;
      o.lineJoin = 'round';
      const terr = this.s.map.terr;
      terr.forEach((t, i) => {
        o.save(); o.clip(this.paths[i]);
        o.strokeStyle = 'rgba(0,0,0,0.16)'; o.lineWidth = 10 * opx; o.stroke(this.paths[i]);
        o.strokeStyle = 'rgba(255,255,255,0.13)'; o.lineWidth = 3 * opx; o.stroke(this.paths[i]);
        // gold mines get a warm inner rim (plus a coin on top, drawn with the armies)
        if (t.rich) { o.strokeStyle = 'rgba(255,214,107,0.4)'; o.lineWidth = 6 * opx; o.stroke(this.paths[i]); }
        const lg = o.createLinearGradient(t.c[0] - 60, t.c[1] - 60, t.c[0] + 60, t.c[1] + 60);
        lg.addColorStop(0, 'rgba(255,255,255,0.10)'); lg.addColorStop(1, 'rgba(0,0,0,0.08)');
        o.fillStyle = lg; o.fill(this.paths[i]);
        o.restore();
      });
      const r2 = mulberry(11);
      for (const t of terr) for (const [x, y] of t.decor) this._decor(o, t.kind, x, y, r2);
      this.ovLayer = ov;
    }


    _decor(g, kind, x, y, rng) {
      const s = 1;
      g.save(); g.translate(x, y);
      if (kind === 'forest') {
        for (const [dx, dy, r] of [[-3.5, 1, 4], [3, 0, 4.6], [0, -3, 4.2]].slice(0, 2 + Math.floor(rng() * 2))) {
          g.fillStyle = 'rgba(0,0,0,0.20)'; g.beginPath(); g.arc(dx + 0.8, dy + 1.2, r * s, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.arc(dx - 0.6, dy - 0.8, r * 0.75 * s, 0, TAU); g.fill();
        }
      } else if (kind === 'hills') {
        g.strokeStyle = 'rgba(0,0,0,0.22)'; g.lineWidth = 1.6; g.lineCap = 'round';
        g.beginPath(); g.arc(-3, 2, 5, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
        g.beginPath(); g.arc(4, 3, 4, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
      } else if (kind === 'mountains') {
        g.fillStyle = 'rgba(0,0,0,0.22)';
        g.beginPath(); g.moveTo(-8, 5); g.lineTo(-1, -7); g.lineTo(6, 5); g.closePath(); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.5)';
        g.beginPath(); g.moveTo(-3.4, -3); g.lineTo(-1, -7); g.lineTo(1.4, -3); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.14)';
        g.beginPath(); g.moveTo(2, 5); g.lineTo(6, -2); g.lineTo(10, 5); g.closePath(); g.fill();
      } else {
        g.strokeStyle = 'rgba(0,0,0,0.16)'; g.lineWidth = 1.2; g.lineCap = 'round';
        for (const dx of [-3, 0, 3]) { g.beginPath(); g.moveTo(dx, 3); g.lineTo(dx + (dx > 0 ? 1.5 : dx < 0 ? -1.5 : 0), -2); g.stroke(); }
      }
      g.restore();
    }

    colorOf(p) { return p < 0 ? NEUTRAL : this.s.players[p].color; }
    darkOf(p) { return p < 0 ? NEUTRAL_BADGE : this.s.players[p].dark; }

    // ─────────── effects API ───────────
    setOwner(t, p, origin) {
      const prev = this.view.own[t];
      if (prev === p) return;
      this.view.own[t] = p;
      const c = this.s.map.terr[t].c;
      this.wipes.set(t, { from: prev, to: p, t0: this.now(), dur: 650, o: origin || c });
    }
    setTroops(t, n, flash) { this.view.troops[t] = n; if (flash) this.pulse(t, typeof flash === 'string' ? flash : '#ffffff'); }
    pulse(t, color) { this.pulses.set(t, { t0: this.now(), color: color || '#fff' }); }
    clearArrows() { this.arrows = []; }
    arrow(m, color, dur) { this.arrows.push({ from: m.from, to: m.to, troops: m.troops, attack: m.attack, color, t0: this.now(), dur: dur || 500, bend: m.bend || 0 }); }
    march(m, color, dur) { this.fx.push({ k: 'march', from: m.from, to: m.to, troops: m.troops, color, t0: this.now(), dur: dur || 1000, bend: m.bend || 0 }); }
    burst(t, color, big) {
      const c = this.s.map.terr[t].c;
      const parts = [];
      const n = big ? 34 : 18;
      for (let i = 0; i < n; i++) { const a = Math.random() * TAU, v = (big ? 70 : 45) * (0.4 + Math.random()); parts.push([Math.cos(a) * v, Math.sin(a) * v, Math.random()]); }
      this.fx.push({ k: 'burst', x: c[0], y: c[1], color, parts, t0: this.now(), dur: big ? 1100 : 750, big });
      if (big) this.shakeIt(7);
    }
    burstAt(x, y, color) {
      const parts = [];
      for (let i = 0; i < 14; i++) { const a = Math.random() * TAU, v = 35 * (0.4 + Math.random()); parts.push([Math.cos(a) * v, Math.sin(a) * v, Math.random()]); }
      this.fx.push({ k: 'burst', x, y, color, parts, t0: this.now(), dur: 650 });
    }
    floater(t, text, color, dy) { const c = this.s.map.terr[t].c; this.fx.push({ k: 'float', x: c[0], y: c[1], text, color: color || '#fff', t0: this.now(), dur: 1300 }); }
    envelope(fromT, toT, color, dur, priv) { this.fx.push({ k: 'env', from: fromT, to: toT, color, t0: this.now(), dur: dur || 1100, priv }); }
    ring(t, color) { const c = this.s.map.terr[t].c; this.fx.push({ k: 'ring', x: c[0], y: c[1], color, t0: this.now(), dur: 900 }); }
    shakeIt(a) { this.shake = { t0: this.now(), amp: a }; }
    setThinking(pid, on) { if (on) this.thinking.add(pid); else this.thinking.delete(pid); }
    // dim everyone but one ruler and draw its whisper lines for a moment
    spotlight(pid, to, dur) { this.spot = { pid, to: to || [], t0: this.now(), dur: dur || 2000 }; }
    // persistent highlight (hovering a player card)
    highlight(pid) { this.hl = pid; }

    // ─────────── speech bubbles (HTML) ───────────
    bubble(pid, text, opts) {
      if (!this.layer) return;
      opts = opts || {};
      const p = this.s.players[pid];
      let b = this.bubbles.get(pid);
      if (b) b.el.remove();
      const el = document.createElement('div');
      el.className = 'bubble' + (opts.kind ? ' bubble-' + opts.kind : '');
      el.style.setProperty('--pc', p.color);
      const who = document.createElement('div'); who.className = 'bubble-who'; who.textContent = p.name;
      const tx = document.createElement('div'); tx.className = 'bubble-text'; tx.textContent = text;
      el.append(who, tx);
      this.layer.appendChild(el);
      b = { el, pid, t0: this.now(), ttl: opts.ttl || 4200, tid: opts.tid != null ? opts.tid : p.capital };
      this.bubbles.set(pid, b);
      requestAnimationFrame(() => el.classList.add('in'));
    }
    clearBubbles() { for (const b of this.bubbles.values()) b.el.remove(); this.bubbles.clear(); }

    // ─────────── frame ───────────
    start() { if (this._raf) return; const loop = () => { this._raf = requestAnimationFrame(loop); this.draw(); }; loop(); }
    stop() { cancelAnimationFrame(this._raf); this._raf = null; }

    curve(a, b, bend) {
      const [x0, y0] = this.s.map.terr[a].c, [x1, y1] = this.s.map.terr[b].c;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
      const k = 0.18 + (bend || 0);
      return { x0, y0, x1, y1, cx: mx - dy / l * l * k, cy: my + dx / l * l * k };
    }
    curvePt(c, t) { const u = 1 - t; return [u * u * c.x0 + 2 * u * t * c.cx + t * t * c.x1, u * u * c.y0 + 2 * u * t * c.cy + t * t * c.y1]; }

    draw() {
      if (!this.s || !this.bgLayer) return;
      const ctx = this.ctx, now = this.now(), rnow = performance.now();
      this._stepCam(Math.min(100, rnow - (this.lastFrame || rnow)));
      this.lastFrame = rnow;
      const px = 1 / this.scale;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      let sx = 0, sy = 0;
      if (this.shake.amp) {
        const k = 1 - (now - this.shake.t0) / 500;
        if (k > 0) { sx = (Math.random() - 0.5) * this.shake.amp * k * this.dpr; sy = (Math.random() - 0.5) * this.shake.amp * k * this.dpr; } else this.shake.amp = 0;
      }
      const cz = this.camX, d = this.dpr;
      const layer = img => { ctx.setTransform(cz.z, 0, 0, cz.z, d * cz.tx + sx, d * cz.ty + sy); ctx.drawImage(img, 0, 0); };
      ctx.fillStyle = '#071c2e'; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
      layer(this.bgLayer);
      this._wt(ctx, sx, sy);
      // foam ripple
      const ph = (rnow / 2600) % 1;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = `rgba(220,248,255,${0.16 * (1 - ph)})`; ctx.lineWidth = (8 + ph * 22) * px; ctx.stroke(this.coast);

      const terr = this.s.map.terr;
      // fills
      for (let i = 0; i < terr.length; i++) {
        const w = this.wipes.get(i);
        const own = this.view.own[i];
        if (w) {
          const k = easeIO((now - w.t0) / w.dur);
          ctx.fillStyle = this.colorOf(w.from); ctx.fill(this.paths[i]);
          ctx.save(); ctx.clip(this.paths[i]);
          ctx.beginPath(); ctx.arc(w.o[0], w.o[1], 4 + k * 160, 0, TAU); ctx.fillStyle = this.colorOf(w.to); ctx.fill();
          ctx.restore();
          if (k >= 1) this.wipes.delete(i);
        } else { ctx.fillStyle = this.colorOf(own); ctx.fill(this.paths[i]); }
      }
      layer(this.ovLayer);
      this._wt(ctx, sx, sy);
      // borders
      ctx.lineCap = 'round';
      this.s.map.borders.forEach((b, i) => {
        const oa = this.view.own[b.a], ob = this.view.own[b.b];
        if (oa === ob) { ctx.strokeStyle = oa < 0 ? 'rgba(120,100,60,0.35)' : 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1 * px; ctx.setLineDash([3 * px, 3 * px]); }
        else { ctx.strokeStyle = 'rgba(25,20,35,0.55)'; ctx.lineWidth = 2.2 * px; ctx.setLineDash([]); }
        ctx.stroke(this.borderPaths[i]);
      });
      ctx.setLineDash([]);
      // hover / selection
      if (this.selected >= 0) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.5 * px; ctx.stroke(this.paths[this.selected]);
        ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fill(this.paths[this.selected]);
      }
      for (const t of this.targets) {
        const a = 0.35 + 0.25 * Math.sin(rnow / 180);
        ctx.fillStyle = `rgba(255,255,255,${a * 0.35})`; ctx.fill(this.paths[t]);
        ctx.strokeStyle = `rgba(255,255,255,${a + 0.2})`; ctx.lineWidth = 2 * px; ctx.setLineDash([6 * px, 4 * px]); ctx.lineDashOffset = -rnow / 40 * px; ctx.stroke(this.paths[t]); ctx.setLineDash([]);
      }
      if (this.hover >= 0) { ctx.fillStyle = 'rgba(255,255,255,0.16)'; ctx.fill(this.paths[this.hover]); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 2 * px; ctx.stroke(this.paths[this.hover]); }
      // pulses
      for (const [t, p] of this.pulses) {
        const k = (now - p.t0) / 700;
        if (k >= 1) { this.pulses.delete(t); continue; }
        ctx.fillStyle = rgba(p.color.startsWith('#') ? p.color : '#ffffff', 0.45 * (1 - k)); ctx.fill(this.paths[t]);
      }
      // the territories the current beat is about: a bright animated outline
      for (const [t, col] of this.marks) {
        const a = 0.65 + 0.35 * Math.sin(rnow / 220);
        ctx.strokeStyle = 'rgba(10,12,24,0.6)'; ctx.lineWidth = 6 * px; ctx.setLineDash([]); ctx.stroke(this.paths[t]);
        ctx.strokeStyle = rgba(col, a); ctx.lineWidth = 3 * px; ctx.setLineDash([9 * px, 6 * px]); ctx.lineDashOffset = -rnow / 35 * px; ctx.stroke(this.paths[t]);
        ctx.setLineDash([]);
      }
      // spotlight / highlight: dim the rest of the island, draw whisper lines
      const sp = this.spot && now - this.spot.t0 < this.spot.dur ? this.spot : null;
      const focus = sp ? sp.pid : this.hl;
      if (focus >= 0 && this.s.players[focus]) {
        const age = sp ? now - sp.t0 : 1e9;
        const a = sp ? Math.max(0, Math.min(1, age / 220, (sp.dur - age) / 350)) : 1;
        for (let i = 0; i < terr.length; i++) {
          const o = this.view.own[i];
          if (o === focus) continue;
          const dimmer = sp && sp.to.includes(o) ? 0.18 : 0.5;
          ctx.fillStyle = `rgba(6,12,26,${dimmer * a})`; ctx.fill(this.paths[i]);
        }
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * a})`; ctx.lineWidth = 2.2 * px;
        for (let i = 0; i < terr.length; i++) if (this.view.own[i] === focus) ctx.stroke(this.paths[i]);
        if (sp) {
          const fp = this.s.players[focus];
          for (const q of sp.to) {
            const qp = this.s.players[q]; if (!qp) continue;
            const c = this.curve(fp.capital, qp.capital, 0.12);
            const k = Math.min(1, age / 500);
            const pts = []; for (let j = 0; j <= 30; j++) pts.push(this.curvePt(c, 0.05 + 0.9 * (j / 30) * k));
            ctx.lineCap = 'round';
            ctx.strokeStyle = `rgba(10,12,24,${0.5 * a})`; ctx.lineWidth = 6 * px; ctx.setLineDash([]);
            ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
            ctx.strokeStyle = rgba(fp.color, a); ctx.lineWidth = 3 * px; ctx.setLineDash([7 * px, 6 * px]); ctx.lineDashOffset = -rnow / 40 * px;
            ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
            ctx.setLineDash([]);
            if (k >= 1) {
              const [mx, my] = this.curvePt(c, 0.5);
              ctx.globalAlpha = a;
              ctx.fillStyle = '#FFF6DD'; ctx.beginPath(); ctx.arc(mx, my, 9 * px, 0, TAU); ctx.fill();
              ctx.strokeStyle = fp.color; ctx.lineWidth = 2 * px; ctx.stroke();
              ctx.fillStyle = '#5b4300';
              ctx.fillRect(mx - 3.5 * px, my - 1 * px, 7 * px, 5.5 * px);
              ctx.strokeStyle = '#5b4300'; ctx.lineWidth = 1.5 * px;
              ctx.beginPath(); ctx.arc(mx, my - 1.5 * px, 2.4 * px, Math.PI, 0); ctx.stroke();
              ctx.globalAlpha = 1;
            }
          }
        }
      }
      // alliance links between capitals
      const P = this.s.players, allied = this.view.allied || this.s.allied, alive = this.view.alive;
      for (const a of P) for (const b of P) {
        if (a.id >= b.id || !(alive ? alive[a.id] : a.alive) || !(alive ? alive[b.id] : b.alive) || !allied[a.id][b.id]) continue;
        // watching, an alliance is drawn only while the story is about both of its members
        const af = this.detail ? null : this.allyFocus;
        if (af && !(af.has(a.id) && af.has(b.id))) continue;
        const ca = terr[a.capital].c, cb = terr[b.capital].c;
        const lg = ctx.createLinearGradient(ca[0], ca[1], cb[0], cb[1]);
        lg.addColorStop(0, a.color); lg.addColorStop(1, b.color);
        ctx.strokeStyle = 'rgba(10,10,20,0.35)'; ctx.lineWidth = 5 * px; ctx.setLineDash([]);
        const mx = (ca[0] + cb[0]) / 2, my = (ca[1] + cb[1]) / 2 - Math.hypot(cb[0] - ca[0], cb[1] - ca[1]) * 0.15;
        ctx.beginPath(); ctx.moveTo(ca[0], ca[1]); ctx.quadraticCurveTo(mx, my, cb[0], cb[1]); ctx.stroke();
        ctx.strokeStyle = lg; ctx.lineWidth = 2.5 * px; ctx.setLineDash([7 * px, 6 * px]); ctx.lineDashOffset = -rnow / 60 * px;
        ctx.beginPath(); ctx.moveTo(ca[0], ca[1]); ctx.quadraticCurveTo(mx, my, cb[0], cb[1]); ctx.stroke();
        ctx.setLineDash([]);
        this._chain(ctx, mx * 0.5 + (ca[0] + cb[0]) / 4, my * 0.5 + (ca[1] + cb[1]) / 4, px);
      }
      // arrows (persistent) and planned
      for (const a of this.arrows) this._arrow(ctx, a, now, px, false);
      for (const a of this.planned) this._arrow(ctx, Object.assign({ t0: 0, dur: 1 }, a), now, px, true);
      // badges
      ctx.setTransform(this.dpr, 0, 0, this.dpr, sx, sy);
      const R = Math.max(11, Math.min(19 + (this.cam.z - 1) * 7, this.scale * 17));
      for (let i = 0; i < terr.length; i++) {
        const target = this.view.troops[i];
        this.shown[i] += (target - this.shown[i]) * 0.18;
        if (Math.abs(target - this.shown[i]) < 0.05) this.shown[i] = target;
        this._badge(ctx, i, R, rnow);
      }
      // effects
      this._wt(ctx, sx, sy);
      this.fx = this.fx.filter(f => this._fx(ctx, f, now, px));
      // thinking dots above capitals
      ctx.setTransform(this.dpr, 0, 0, this.dpr, sx, sy);
      for (const pid of this.thinking) {
        const p = P[pid]; if (!p || !p.alive) continue;
        const [x, y] = this.centerOf(p.capital);
        const yy = y - R - 26;
        ctx.fillStyle = 'rgba(12,16,30,0.85)';
        roundRect(ctx, x - 20, yy - 10, 40, 20, 10); ctx.fill();
        ctx.strokeStyle = p.color; ctx.lineWidth = 1.5; ctx.stroke();
        for (let k = 0; k < 3; k++) {
          const a = 0.35 + 0.65 * Math.max(0, Math.sin(rnow / 160 - k * 0.9));
          ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(x - 9 + k * 9, yy, 2.6, 0, TAU); ctx.fill();
        }
      }
      // bubbles follow their anchor and stack instead of overlapping
      const placed = [];
      for (const [pid, b] of this.bubbles) {
        const age = now - b.t0;
        if (age > b.ttl) { b.el.classList.remove('in'); b.el.classList.add('out'); setTimeout(() => b.el.remove(), 300); this.bubbles.delete(pid); continue; }
        const [x, y] = this.centerOf(b.tid);
        const bw = b.el.offsetWidth, bh = b.el.offsetHeight;
        let left = x - bw / 2, top = y - R - 14 - bh;
        left = Math.max(8, Math.min(this.W - bw - 8, left));
        let below = false;
        if (top < 8) { top = y + R + 16; below = true; }
        for (let pass = 0; pass < 4; pass++) {
          const hit = placed.find(r => left < r.l + r.w + 6 && left + bw + 6 > r.l && top < r.t + r.h + 6 && top + bh + 6 > r.t);
          if (!hit) break;
          top = below ? hit.t + hit.h + 8 : hit.t - bh - 8;
          if (top < 8) { top = hit.t + hit.h + 8; below = true; }
        }
        placed.push({ l: left, t: top, w: bw, h: bh });
        b.el.style.transform = `translate(${left}px, ${top}px)`;
        b.el.classList.toggle('below', below);
        b.el.style.setProperty('--tail', (x - left) + 'px');
      }
    }

    _chain(ctx, x, y, px) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.2 * px;
      ctx.fillStyle = 'rgba(15,20,35,0.9)';
      ctx.beginPath(); ctx.arc(0, 0, 9 * px, 0, TAU); ctx.fill();
      ctx.lineWidth = 1.6 * px; ctx.strokeStyle = '#ffe9a8';
      ctx.beginPath(); ctx.ellipse(-2.6 * px, 0, 3.6 * px, 2.2 * px, 0, 0, TAU); ctx.stroke();
      ctx.beginPath(); ctx.ellipse(2.6 * px, 0, 3.6 * px, 2.2 * px, 0, 0, TAU); ctx.stroke();
      ctx.restore();
    }

    _arrow(ctx, a, now, px, planned) {
      const k = planned ? 1 : ease((now - a.t0) / a.dur);
      if (k <= 0) return;
      const c = this.curve(a.from, a.to, a.bend);
      const steps = 24, end = Math.max(1, Math.floor(steps * k * 0.86));
      const pts = [];
      for (let i = 0; i <= end; i++) pts.push(this.curvePt(c, (i / steps) * 0.86 + 0.07));
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      const trace = (w, col, dash) => {
        ctx.strokeStyle = col; ctx.lineWidth = w * px; ctx.setLineDash(dash || []);
        ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
      };
      trace(10, 'rgba(10,12,24,0.55)');
      if (planned) { ctx.lineDashOffset = -performance.now() / 30 * px; trace(4, '#fff', [8 * px, 6 * px]); }
      else trace(6, a.attack ? a.color : rgba(a.color, 0.8), a.attack ? null : [8 * px, 6 * px]);
      ctx.setLineDash([]);
      const [hx, hy] = pts[pts.length - 1], [bx, by] = pts[Math.max(0, pts.length - 3)];
      const ang = Math.atan2(hy - by, hx - bx);
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(ang);
      ctx.fillStyle = 'rgba(10,12,24,0.6)';
      ctx.beginPath(); ctx.moveTo(13 * px, 0); ctx.lineTo(-10 * px, -12 * px); ctx.lineTo(-10 * px, 12 * px); ctx.closePath(); ctx.fill();
      ctx.fillStyle = planned ? '#fff' : a.color;
      ctx.beginPath(); ctx.moveTo(10 * px, 0); ctx.lineTo(-8 * px, -9 * px); ctx.lineTo(-8 * px, 9 * px); ctx.closePath(); ctx.fill();
      ctx.restore();
      if (k > 0.6 && a.troops) {
        const [mx, my] = this.curvePt(c, 0.5);
        const label = String(a.troops);
        ctx.font = `800 ${12.5 * px}px Inter, system-ui, sans-serif`;
        const tw = ctx.measureText(label).width + 12 * px;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(-(this.rot || 0));
        ctx.fillStyle = planned ? '#fff' : a.color;
        roundRect(ctx, -tw / 2, -9.5 * px, tw, 19 * px, 9.5 * px); ctx.fill();
        ctx.strokeStyle = 'rgba(10,12,24,0.6)'; ctx.lineWidth = 1.5 * px; ctx.stroke();
        ctx.fillStyle = planned ? '#111' : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0.5 * px);
        ctx.restore();
      }
    }

    _badge(ctx, i, R, rnow) {
      const t = this.s.map.terr[i];
      const own = this.view.own[i];
      const [x, y] = this.centerOf(i);
      // a replay shows the capitals as they were in that round; live play uses the current ones
      const isCap = this.view.caps ? own >= 0 && this.view.caps[own] === i : t.capitalOf >= 0 && own === t.capitalOf;
      const n = Math.round(this.shown[i]);
      const pulse = this.pulses.get(i);
      const pk = pulse ? 1 + 0.25 * Math.sin(Math.min(1, (this.now() - pulse.t0) / 700) * Math.PI) : 1;
      ctx.save(); ctx.translate(x, y); ctx.scale(pk, pk);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      let r, top, bottom;
      // watching: only what tells the story. Rulers' armies, capitals and gold mines; no militia, no empty land, no forts.
      // A human player gets the full detail (neutral troops and forts decide where to attack).
      if (!this.detail && (own < 0 || n <= 0)) {
        if (isCap) this._crown(ctx, 0, 0, Math.max(7, R * 0.62));
        if (t.rich) this._coin(ctx, isCap ? R * 0.7 : 0, isCap ? -R * 0.3 : 0, Math.max(5.5, R * 0.42), false);
        ctx.restore();
        this._label(ctx, i, x, y + R * 0.5);
        return;
      }
      if (own < 0) {
        // neutral militia: a small muted chip, so the rulers' armies stand out
        r = R * 0.6;
        if (n > 0) {
          ctx.fillStyle = 'rgba(86,70,44,0.72)'; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
          ctx.lineWidth = 1.2; ctx.strokeStyle = 'rgba(255,244,214,0.5)'; ctx.stroke();
          ctx.fillStyle = '#F4E8CC'; ctx.font = `700 ${Math.round(r * 1.12)}px Inter, system-ui, sans-serif`;
          ctx.fillText(String(n), 0, 0.5);
        } else { ctx.fillStyle = 'rgba(86,70,44,0.45)'; ctx.beginPath(); ctx.arc(0, 0, 2.5, 0, TAU); ctx.fill(); }
        top = -r; bottom = r;
      } else {
        // a ruler's army: a shield in its colours, bigger for a bigger army; an empty one is a hollow outline
        const p = this.s.players[own];
        r = R * (n <= 0 ? 0.72 : Math.min(1.45, 0.86 + Math.sqrt(n) * 0.1)) * (isCap ? 1.08 : 1);
        this._shieldPath(ctx, r, 0, 2.2); ctx.fillStyle = 'rgba(5,8,18,0.42)'; ctx.fill();
        this._shieldPath(ctx, r);
        if (n > 0) {
          ctx.fillStyle = p.dark; ctx.fill();
          ctx.save(); ctx.clip(); ctx.fillStyle = p.color; ctx.fillRect(-r * 1.1, -r * 1.1, r * 2.2, r * 0.5); ctx.restore();
          this._shieldPath(ctx, r);
        } else { ctx.fillStyle = 'rgba(10,14,28,0.55)'; ctx.fill(); }
        ctx.lineWidth = isCap ? 3 : 2.2; ctx.strokeStyle = isCap ? '#FFD66B' : n > 0 ? '#ffffff' : p.color; ctx.stroke();
        ctx.font = `800 ${Math.round(r * (n >= 100 ? 0.8 : n >= 10 ? 0.98 : 1.12))}px Inter, system-ui, sans-serif`;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.strokeText(String(n), 0, r * 0.12);
        ctx.fillStyle = n > 0 ? '#fff' : 'rgba(255,255,255,0.6)'; ctx.fillText(String(n), 0, r * 0.12);
        top = -r * 1.02; bottom = r * 1.22;
      }
      if (isCap) this._crown(ctx, 0, top - 6, Math.max(6, r * 0.72));
      if (t.rich) this._coin(ctx, r * 0.95 + 3, top + 2, Math.max(5.5, R * 0.44), this.detail && R >= 14);
      const fort = this.detail ? (this.view.fort || [])[i] || 0 : 0;
      if (fort) this._fort(ctx, -r * 0.95 - 2, bottom - r * 0.45, Math.max(5, r * 0.48), fort);
      ctx.restore();
      this._label(ctx, i, x, y + bottom);
    }
    // names only where they help: the territories in the story right now (and everywhere, zoomed in, for a player)
    _label(ctx, i, x, yb) {
      const t = this.s.map.terr[i];
      const marked = this.marks.has(i);
      if (this.opts.labels !== false && (marked || (this.detail && this.scale > 0.92))) {
        const fs = marked ? 12 : Math.round(Math.max(9, Math.min(11.5, this.scale * 10)));
        ctx.font = `${marked ? 800 : 600} ${fs}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'top';
        const ly = yb + 5;
        if (marked) {
          const w = ctx.measureText(t.name).width + 12;
          // keep the name on screen even when the territory sits at the edge of the view
          const lx = Math.max(w / 2 + 4, Math.min(this.W - w / 2 - 4, x));
          const lyy = Math.min(ly, this.H - fs - 8);
          ctx.fillStyle = 'rgba(8,12,24,0.86)'; roundRect(ctx, lx - w / 2, lyy - 2, w, fs + 6, 6); ctx.fill();
          ctx.fillStyle = this.marks.get(i); ctx.fillText(t.name, lx, lyy + 1);
        } else {
          ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineJoin = 'round';
          ctx.strokeText(t.name, x, ly);
          ctx.fillStyle = 'rgba(25,22,32,0.82)'; ctx.fillText(t.name, x, ly);
        }
      }
    }
    _shieldPath(ctx, r, dx, dy) {
      dx = dx || 0; dy = dy || 0;
      const w = r * 0.98, top = -r * 1.02 + dy, mid = r * 0.28 + dy, bot = r * 1.22 + dy, c = r * 0.24;
      ctx.beginPath();
      ctx.moveTo(dx - w, top + c);
      ctx.quadraticCurveTo(dx - w, top, dx - w + c, top);
      ctx.lineTo(dx + w - c, top);
      ctx.quadraticCurveTo(dx + w, top, dx + w, top + c);
      ctx.lineTo(dx + w, mid);
      ctx.quadraticCurveTo(dx + w * 0.92, bot - r * 0.38, dx, bot);
      ctx.quadraticCurveTo(dx - w * 0.92, bot - r * 0.38, dx - w, mid);
      ctx.closePath();
    }
    // a gold coin: this land pays 3 gold a round
    _coin(ctx, x, y, s, label) {
      ctx.save(); ctx.translate(x, y);
      ctx.fillStyle = 'rgba(5,8,18,0.45)'; ctx.beginPath(); ctx.arc(0.6, 1.4, s + 0.8, 0, TAU); ctx.fill();
      const g = ctx.createRadialGradient(-s * 0.35, -s * 0.4, s * 0.1, 0, 0, s);
      g.addColorStop(0, '#FFF3B8'); g.addColorStop(0.55, '#FFD24D'); g.addColorStop(1, '#D9971A');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
      ctx.lineWidth = 1.2; ctx.strokeStyle = '#7A5200'; ctx.stroke();
      ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(122,82,0,0.55)'; ctx.beginPath(); ctx.arc(0, 0, s * 0.58, 0, TAU); ctx.stroke();
      if (label) {
        ctx.font = `800 ${Math.round(s * 1.3)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,12,24,0.85)'; ctx.strokeText('+3', s + 2, 0.5);
        ctx.fillStyle = '#FFD66B'; ctx.fillText('+3', s + 2, 0.5);
      }
      ctx.restore();
    }
    _crown(ctx, x, y, s) {
      ctx.save(); ctx.translate(x, y);
      ctx.beginPath();
      ctx.moveTo(-s, s * 0.45); ctx.lineTo(-s, -s * 0.35); ctx.lineTo(-s * 0.5, s * 0.05); ctx.lineTo(0, -s * 0.6);
      ctx.lineTo(s * 0.5, s * 0.05); ctx.lineTo(s, -s * 0.35); ctx.lineTo(s, s * 0.45); ctx.closePath();
      ctx.fillStyle = '#FFD66B'; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = '#6B4A00'; ctx.stroke();
      ctx.restore();
    }
    // a little tower with its level: defenders here fight at strength 2 + level
    _fort(ctx, x, y, s, lvl) {
      ctx.save(); ctx.translate(x, y);
      ctx.beginPath();
      ctx.moveTo(-s, s * 0.8); ctx.lineTo(-s, -s * 0.5); ctx.lineTo(-s * 0.55, -s * 0.5); ctx.lineTo(-s * 0.55, -s * 0.85); ctx.lineTo(-s * 0.18, -s * 0.85);
      ctx.lineTo(-s * 0.18, -s * 0.5); ctx.lineTo(s * 0.18, -s * 0.5); ctx.lineTo(s * 0.18, -s * 0.85); ctx.lineTo(s * 0.55, -s * 0.85); ctx.lineTo(s * 0.55, -s * 0.5);
      ctx.lineTo(s, -s * 0.5); ctx.lineTo(s, s * 0.8); ctx.closePath();
      ctx.fillStyle = '#DCE6F5'; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = '#243049'; ctx.stroke();
      ctx.fillStyle = '#243049'; ctx.font = `900 ${Math.round(s * 1.15)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(lvl), 0, s * 0.2);
      ctx.restore();
    }
    _fx(ctx, f, now, px) {
      const k = (now - f.t0) / f.dur;
      if (k >= 1) return false;
      if (k < 0) return true;
      if (f.k === 'march') {
        const c = this.curve(f.from, f.to, f.bend);
        const n = Math.min(5, 1 + Math.floor(f.troops / 3));
        for (let i = 0; i < n; i++) {
          const tt = easeIO(Math.max(0, Math.min(1, k * 1.25 - i * 0.06)));
          const [x, y] = this.curvePt(c, 0.07 + tt * 0.86);
          ctx.fillStyle = 'rgba(10,12,24,0.5)'; ctx.beginPath(); ctx.arc(x, y + 1.5 * px, 5.5 * px, 0, TAU); ctx.fill();
          ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(x, y, 4.5 * px, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * px; ctx.stroke();
        }
      } else if (f.k === 'burst') {
        const e = ease(k);
        ctx.strokeStyle = `rgba(255,240,200,${0.8 * (1 - k)})`; ctx.lineWidth = (f.big ? 5 : 3) * px * (1 - k) + px;
        ctx.beginPath(); ctx.arc(f.x, f.y, (f.big ? 60 : 34) * e * px * this.scale, 0, TAU); ctx.stroke();
        for (const [vx, vy, r] of f.parts) {
          const x = f.x + vx * e * px * this.scale * 0.9, y = f.y + vy * e * px * this.scale * 0.9 + k * k * 20 * px;
          ctx.fillStyle = r < 0.4 ? `rgba(255,236,170,${1 - k})` : rgba(f.color, 1 - k);
          ctx.beginPath(); ctx.arc(x, y, (2 + r * 2.5) * px * (1 - k * 0.6), 0, TAU); ctx.fill();
        }
        if (k < 0.25) { ctx.fillStyle = `rgba(255,255,230,${0.7 * (1 - k * 4)})`; ctx.beginPath(); ctx.arc(f.x, f.y, (f.big ? 26 : 16) * px, 0, TAU); ctx.fill(); }
      } else if (f.k === 'float') {
        const [fx, fy0] = this.toScreen(f.x, f.y);
        const fy = fy0 - 24 - ease(k) * 26;
        ctx.save();
        ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) * 4;
        ctx.font = `800 ${this.W < 500 ? 11.5 : 14}px Inter, system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(10,12,24,0.85)'; ctx.lineJoin = 'round';
        ctx.strokeText(f.text, fx, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, fx, fy);
        ctx.restore();
      } else if (f.k === 'ring') {
        ctx.strokeStyle = rgba(f.color, 1 - k); ctx.lineWidth = 3 * px;
        ctx.beginPath(); ctx.arc(f.x, f.y, (14 + ease(k) * 34) * px, 0, TAU); ctx.stroke();
      } else if (f.k === 'env') {
        const c = this.curve(f.from, f.to, 0.25);
        const tt = easeIO(k);
        for (let i = 1; i <= 6; i++) {
          const q = Math.max(0, tt - i * 0.035);
          const [x, y] = this.curvePt(c, q);
          ctx.fillStyle = rgba(f.color, 0.5 * (1 - i / 7)); ctx.beginPath(); ctx.arc(x, y, (3.2 - i * 0.35) * px, 0, TAU); ctx.fill();
        }
        const [x, y] = this.curvePt(c, tt);
        const s = 1 + 0.25 * Math.sin(k * Math.PI);
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = 'rgba(10,12,24,0.45)'; roundRect(ctx, -9 * px, -5 * px, 18 * px, 13 * px, 2 * px); ctx.fill();
        ctx.fillStyle = f.priv ? '#FFF6DD' : '#fff'; roundRect(ctx, -9 * px, -7 * px, 18 * px, 13 * px, 2 * px); ctx.fill();
        ctx.strokeStyle = f.color; ctx.lineWidth = 1.5 * px; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-9 * px, -6 * px); ctx.lineTo(0, 1 * px); ctx.lineTo(9 * px, -6 * px); ctx.stroke();
        if (f.priv) { ctx.fillStyle = '#C2332E'; ctx.beginPath(); ctx.arc(0, 1 * px, 2.6 * px, 0, TAU); ctx.fill(); }
        ctx.restore();
      }
      return true;
    }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

  window.MapView = MapView;
  window.MapColors = { NEUTRAL, NEUTRAL_BADGE, rgba, mix };
})();
