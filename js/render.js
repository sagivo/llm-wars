/* LLM Wars — map renderer core. A canvas island with animated effects, plus an HTML layer for speech bubbles.
 * The renderer never reads game rules; the controller feeds it a display state (owner + troops per territory)
 * and fires effects as the round plays out. All animation runs on the controller's game clock, so pause and
 * speed apply to everything.
 *
 * This file owns the camera, picking, timing and state. Every pixel of art comes from the active map theme
 * (js/themes/*.js), so the same match can be shown as a painted medieval kingdom, a parchment chart or the
 * classic flat map.
 *
 * Built for phones: everything that only changes when land changes hands (sea, land, owner colors, scenery, borders)
 * is composed into a cached "ground" picture, so a frame is one bitmap copy plus what moves. Themes stamp their
 * detailed sprites from a cache (MapThemes.util.stamp). Frames are capped at ~60 a second, drop to ~30 while only the
 * scenery moves, and stop while opts.isCovered() says something covers the map.
 *
 * Theme-facing API (what a theme hook may read or call on `v`):
 *   v.s, v.view {own, troops, fort, allied?, alive?, caps?}, v.detail (a human is playing: show militia and forts)
 *   v.terrain     the world's features (lakes, rivers, trees, peaks, fields...), see js/terrain.js
 *   v.paths[i], v.island, v.coast, v.borderPaths[j]   Path2D in world units
 *   v.W, v.H (css px), v.dpr, v.rot (0 or π/2), v.baseScale, v.scale (css px per world unit, with zoom), v.px (= 1/scale)
 *   v.R           base size of a territory's marker in css px (grows when zoomed)
 *   v.t (game clock ms), v.rt (real ms), v.marks (Map tid → color), v.hl / v.spot
 *   v.colorOf(p), v.darkOf(p), v.toScreen(x, y), v.curve(a, b, bend), v.curvePt(c, t), v.lightDir()
 *   while building layers: v.lw(g) world transform, v.lsc(g) css-px transform, v.lat(g, wx, wy, s) upright sprite
 *     at a world point (1 unit = s css px, default one world unit), v.lpt(wx, wy) → css px, v.ls (layer scale)
 *   every frame: v.wt(ctx) world transform, v.st(ctx) css-px transform, v.at(ctx, x, y, s) css px origin at x, y
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const { ease, rgba, mix } = MapThemes.util;
  // the ground has a copy for the whole-island view and one for a zoomed-in camera (see _buildLayers): past this
  // zoom the zoomed copy is shown, and its borders are drawn as thick as they should look at ZOOM_REF
  const ZOOM_SWAP = 1.15, ZOOM_REF = 1.7;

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
      this.ls = 1;
      this._sx = 0; this._sy = 0;
      this.hitCtx = document.createElement('canvas').getContext('2d');
      this.pad = Object.assign({ t: 30, r: 30, b: 70, l: 30 }, this.opts.pad || {});
      this._raf = null;
      this.setTheme(this.opts.theme || MapThemes.DEFAULT);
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

    // ─────────── themes ───────────
    setTheme(id) {
      const th = MapThemes.get(id);
      this.theme = th; this.themeId = th.id;
      if (this.opts.applyCss !== false) {
        const b = document.body;
        b.dataset.mapTheme = th.id;
        for (const k of this._cssKeys || []) b.style.removeProperty(k);
        this._cssKeys = Object.keys(th.css || {});
        for (const [k, val] of Object.entries(th.css || {})) b.style.setProperty(k, val);
      }
      if (this.s && this.W) this._buildLayers();
      // labels and numbers use the theme's fonts: redraw the static art once they arrive
      const fonts = th.fonts || [];
      if (fonts.length && document.fonts && document.fonts.load) {
        Promise.all(fonts.map(f => document.fonts.load(f).catch(() => null))).then(() => {
          if (this.theme !== th) return;
          if (this.s && this.W) this._buildLayers();
          if (this.opts.onThemeReady) this.opts.onThemeReady(th);
        });
      } else if (this.opts.onThemeReady) setTimeout(() => this.opts.onThemeReady(th), 0);
      return th;
    }
    // the world's terrain features, computed once per map and shared by every theme
    get terrain() { return this.s && window.Terrain ? Terrain.build(this.s.map, this.s.seed) : null; }
    // a theme's legend icon as a data URL, for the HTML map key
    legendIcon(kind, size) {
      const s = size || 18, d = 2, c = document.createElement('canvas');
      c.width = c.height = s * d;
      const g = c.getContext('2d'); g.scale(d, d);
      try { if (this.theme.legendIcon) this.theme.legendIcon(g, kind, s); } catch (e) { console.warn('map theme legend icon failed:', kind, e); }
      return c.toDataURL();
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
      this.grounds = null;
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
      this.px = 1 / this.scale;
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
      // settle exactly once close: a camera at rest copies the ground 1:1 instead of resampling it every frame
      if (Math.abs(t.z - c.z) < 0.001) c.z = t.z;
      if (Math.abs(t.cx - c.cx) < 0.05) c.cx = t.cx;
      if (Math.abs(t.cy - c.cy) < 0.05) c.cy = t.cy;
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

    // ─────────── transforms for themes ───────────
    wt(ctx) { this._wt(ctx, this._sx, this._sy); }
    st(ctx) { ctx.setTransform(this.dpr, 0, 0, this.dpr, this._sx, this._sy); }
    at(ctx, x, y, s) { const d = this.dpr * (s || 1); ctx.setTransform(d, 0, 0, d, this.dpr * x + this._sx, this.dpr * y + this._sy); }
    lw(g) { const m = this.B, k = this.dpr * this.ls; g.setTransform(k * m.a, k * m.b, k * m.c, k * m.d, k * m.e, k * m.f); }
    lsc(g) { const k = this.dpr * this.ls; g.setTransform(k, 0, 0, k, 0, 0); }
    lpt(wx, wy) { const m = this.B; return [m.a * wx + m.c * wy + m.e, m.b * wx + m.d * wy + m.f]; }
    lat(g, wx, wy, s) {
      const k = this.dpr * this.ls, [X, Y] = this.lpt(wx, wy), sc = k * (s == null ? this.baseScale : s);
      g.setTransform(sc, 0, 0, sc, X * k, Y * k);
    }
    // the direction light comes from (screen top-left), in world units: hillshading stays right when the island is turned
    lightDir() { const B = this.B, det = B.a * B.d - B.b * B.c, sx = -0.62, sy = -0.78; return [(B.d * sx - B.c * sy) / det * this.baseScale, (-B.b * sx + B.a * sy) / det * this.baseScale]; }

    _buildLayers() {
      const th = this.theme;
      const W = this.cv.width, H = this.cv.height;
      if (!W || !H) return;
      // static art gets extra resolution so it stays crisp when the camera zooms in (within a memory budget)
      this.ls = th.layerScale ? th.layerScale : Math.max(1, Math.min(th.maxLayerScale || 1.6, Math.sqrt((th.layerBudget || 7e6) / (W * H))));
      const LW = Math.round(W * this.ls), LH = Math.round(H * this.ls);
      const mk = () => { const c = document.createElement('canvas'); c.width = LW; c.height = LH; return c; };
      const t0 = performance.now();
      try {
        const base = mk(), g = base.getContext('2d');
        g.lineJoin = 'round'; g.lineCap = 'round';
        th.buildBase(g, this);
        let top = null;
        if (th.buildTop) { top = mk(); const o = top.getContext('2d'); o.lineJoin = 'round'; o.lineCap = 'round'; th.buildTop(o, this); }
        this.baseLayer = base; this.topLayer = top;
        // the ground (see _ground), composed in two copies: one at screen resolution with borders as thick as the
        // whole-island view wants them, copied 1:1 while the camera rests there, and a sharp one at the layers'
        // resolution with thinner borders for a zoomed-in camera, made only once the camera zooms in
        this.grounds = {
          flat: { w: W, h: H, ls: 1, z: 1, c: null, own: null, wipes: [], src: null },
          zoom: { w: LW, h: LH, ls: this.ls, z: ZOOM_REF, c: null, own: null, wipes: [], src: [base, top] },
        };
      } catch (e) { this._themeFailed(e); return; }
      this.buildMs = performance.now() - t0;
    }

    // The ground: sea, land, the rulers' colors, scenery and borders. All of it changes only when land changes hands,
    // so it is composed into one picture and a frame copies that one bitmap instead of repainting every layer
    // (phones can't afford the repaint 60 times a second). While a capture wipes across a territory, only that
    // territory and its neighbors (whose realm edges move with it) are repainted, and only until the wipe is done.
    _ground(L, now) {
      const own = this.view.own, prev = L.own, active = [...this.wipes.keys()];
      let tids = null; // null: repaint everything
      if (prev && prev.length === own.length) {
        const dirty = new Set(active.concat(L.wipes));
        let other = false;
        for (let i = 0; i < own.length && !other; i++) if (own[i] !== prev[i] && !dirty.has(i)) other = true;
        if (!other) { if (!dirty.size) return; tids = dirty; }
      }
      if (!L.c) {
        L.c = document.createElement('canvas'); L.c.width = L.w; L.c.height = L.h;
        // the static layers at this copy's size, shrunk once here so composing is always a 1:1 copy
        if (!L.src) L.src = [this.baseLayer, this.topLayer].map(img => {
          if (!img) return null;
          const c = document.createElement('canvas'); c.width = L.w; c.height = L.h;
          const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
          g.drawImage(img, 0, 0, L.w, L.h);
          return c;
        });
      }
      this._composeGround(L, now, tids);
      L.own = own.slice();
      // a wipe painted now gets one more repaint after it ends, to settle on the new owner
      L.wipes = active;
    }
    _prepareGround() {
      if (!this.grounds || this.wipes.size || !this.s) return;
      try { this._ground(this.cam.z < ZOOM_SWAP ? this.grounds.zoom : this.grounds.flat, this.now()); } catch (e) { this._themeFailed(e); }
    }
    // repaint a ground copy (tids: just those territories and their neighbors)
    _composeGround(L, now, tids) {
      const c = L.c, g = c.getContext('2d'), th = this.theme, B = this.B, ls = L.ls, k = this.dpr * ls;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      if (tids) {
        const terr = this.s.map.terr, all = new Set(tids);
        for (const t of tids) for (const a of terr[t].adj) all.add(a);
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const t of all) for (const [wx, wy] of terr[t].poly) {
          const X = (B.a * wx + B.c * wy + B.e) * k, Y = (B.b * wx + B.d * wy + B.f) * k;
          if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
        }
        const pad = 8 * k;
        g.beginPath(); g.rect(Math.floor(x0 - pad), Math.floor(y0 - pad), Math.ceil(x1 - x0 + pad * 2), Math.ceil(y1 - y0 + pad * 2)); g.clip();
      }
      const [base, top] = L.src;
      g.fillStyle = th.backdrop || '#071c2e'; g.fillRect(0, 0, c.width, c.height);
      g.drawImage(base, 0, 0);
      // theme hooks draw through v.wt / v.px: point them at this copy (the whole island, no camera) while composing,
      // with lines sized for the zoom the copy is shown at
      const keep = [this.M, this.scale, this.px, this._sx, this._sy];
      this.M = { a: B.a * ls, b: B.b * ls, c: B.c * ls, d: B.d * ls, e: B.e * ls, f: B.f * ls };
      this.scale = this.baseScale * L.z; this.px = 1 / this.scale; this._sx = this._sy = 0;
      try {
        g.lineJoin = 'round'; g.lineCap = 'round';
        this._paintOwners(g, th.paintOwner, now, !th.paintOwnerOver);
        if (top) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(top, 0, 0); }
        if (th.paintOwnerOver) this._paintOwners(g, th.paintOwnerOver, now, true);
        this.wt(g); g.lineJoin = 'round'; g.lineCap = 'round';
        th.drawBorders(g, this);
        g.setLineDash([]);
      } finally {
        [this.M, this.scale, this.px, this._sx, this._sy] = keep;
        g.restore();
      }
    }
    // a theme that throws (say, one you are writing) falls back to the classic look instead of breaking the map
    _themeFailed(e) {
      if (this.themeId === 'classic') throw e;
      console.error(`Map theme "${this.themeId}" failed, falling back to classic:`, e);
      this.setTheme('classic');
    }

    colorOf(p) { return p < 0 ? this.theme.palette.neutral : this.s.players[p].color; }
    darkOf(p) { return p < 0 ? this.theme.palette.neutralDark : this.s.players[p].dark; }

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
    floater(t, text, color) { const c = this.s.map.terr[t].c; this.fx.push({ k: 'float', x: c[0], y: c[1], text, color: color || '#fff', t0: this.now(), dur: 1300 }); }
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
    // At most ~60 frames a second (a 120 Hz phone would otherwise draw twice as often for nothing), ~30 while only
    // the scenery moves (surf, ships, banners: nothing the story depends on), and none while something covers the map.
    start() {
      if (this._raf) return;
      let last = -1e9;
      const loop = ts => {
        this._raf = requestAnimationFrame(loop);
        if (this.opts.isCovered && this.opts.isCovered()) return;
        if (ts - last < (this._idle ? 30 : 10.5)) {
          // a frame skipped while nothing moves: bring the ground copy that isn't on screen up to date, so the next
          // zoom (often a battle right after land changed hands) doesn't stall while it is composed
          if (this._idle) this._prepareGround();
          return;
        }
        last = ts;
        this.draw();
      };
      this._raf = requestAnimationFrame(loop);
    }
    stop() { cancelAnimationFrame(this._raf); this._raf = null; }
    destroy() { this.stop(); this.ro.disconnect(); this.clearBubbles(); this.baseLayer = this.topLayer = this.grounds = null; }
    // is anything moving that should play smoothly? (camera, effects, captures, counts ticking, arrows, a player's input)
    _busy(now, sp) {
      if (this._camMoving || this.fx.length || this.wipes.size || this.pulses.size || this.shake.amp || this.bubbles.size) return true;
      if (this.planned.length || this.targets.size || this.hover >= 0 || this.selected >= 0) return true;
      if (sp && (now - sp.t0 < 600 || sp.dur - (now - sp.t0) < 450)) return true;
      for (const a of this.arrows) if (now - a.t0 < a.dur) return true;
      for (let i = 0; i < this.shown.length; i++) if (this.shown[i] !== this.view.troops[i]) return true;
      return false;
    }

    curve(a, b, bend) {
      const [x0, y0] = this.s.map.terr[a].c, [x1, y1] = this.s.map.terr[b].c;
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1;
      const k = 0.18 + (bend || 0);
      return { x0, y0, x1, y1, cx: mx - dy / l * l * k, cy: my + dx / l * l * k };
    }
    curvePt(c, t) { const u = 1 - t; return [u * u * c.x0 + 2 * u * t * c.cx + t * t * c.x1, u * u * c.y0 + 2 * u * t * c.cy + t * t * c.y1]; }

    _layer(img, ls) {
      const cz = this.camX, d = this.dpr, k = cz.z / (ls || this.ls);
      this.ctx.setTransform(k, 0, 0, k, d * cz.tx + this._sx, d * cz.ty + this._sy);
      this.ctx.drawImage(img, 0, 0);
    }

    // paint every territory's owner look; last: this is the final pass, so finished capture wipes can go
    _paintOwners(ctx, paint, now, last) {
      const terr = this.s.map.terr, th = this.theme;
      this.wt(ctx);
      for (let i = 0; i < terr.length; i++) {
        const w = this.wipes.get(i);
        if (w) {
          const k = MapThemes.util.easeIO((now - w.t0) / w.dur);
          const disc = new Path2D(); disc.arc(w.o[0], w.o[1], 4 + k * 160, 0, TAU);
          ctx.save(); ctx.clip(this.paths[i]);
          ctx.save(); const outside = new Path2D(this.paths[i]); outside.addPath(disc); ctx.clip(outside, 'evenodd'); paint.call(th, ctx, this, i, w.from); ctx.restore();
          ctx.clip(disc); paint.call(th, ctx, this, i, w.to);
          ctx.restore();
          if (k >= 1 && last) this.wipes.delete(i);
        } else paint.call(th, ctx, this, i, this.view.own[i]);
      }
    }

    draw() {
      try { this._frame(); } catch (e) { this._themeFailed(e); } finally { MapThemes.util.stamp.coarse = false; }
    }
    _frame() {
      if (!this.s || !this.baseLayer || !this.grounds) return;
      const ctx = this.ctx, th = this.theme, now = this.now(), rnow = performance.now();
      const cam = this.cam, z0 = cam.z, x0 = cam.cx, y0 = cam.cy;
      this._stepCam(Math.min(100, rnow - (this.lastFrame || rnow)));
      this._camMoving = Math.abs(cam.z - z0) > 1e-4 || Math.abs(cam.cx - x0) > 0.05 || Math.abs(cam.cy - y0) > 0.05;
      // sprites (towns, soldiers) change size every frame of a zoom: cache them in coarse steps until it settles
      MapThemes.util.stamp.coarse = this._camMoving;
      this.lastFrame = rnow;
      this.t = now; this.rt = rnow;
      const px = this.px;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this._sx = 0; this._sy = 0;
      if (this.shake.amp) {
        const k = 1 - (now - this.shake.t0) / 500;
        if (k > 0) { this._sx = (Math.random() - 0.5) * this.shake.amp * k * this.dpr; this._sy = (Math.random() - 0.5) * this.shake.amp * k * this.dpr; } else this.shake.amp = 0;
      }
      // the ground layer covers the whole view at any zoom; only a shake can show what lies past its edge
      if (this._sx || this._sy) { ctx.fillStyle = th.backdrop || '#071c2e'; ctx.fillRect(0, 0, this.cv.width, this.cv.height); }
      // sea, land, who owns what (a captured territory is wiped over in a growing circle), scenery, borders
      const ground = this.cam.z < ZOOM_SWAP ? this.grounds.flat : this.grounds.zoom;
      this._ground(ground, now);
      this._layer(ground.c, ground.ls);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (th.drawWater) { this.wt(ctx); th.drawWater(ctx, this); }

      const terr = this.s.map.terr;
      this.wt(ctx);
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
        // one fill per shade (the rest, the ones it whispers to) and one outline, not one per territory
        const rest = new Path2D(), told = new Path2D(), mine = new Path2D();
        for (let i = 0; i < terr.length; i++) {
          const o = this.view.own[i];
          (o === focus ? mine : sp && sp.to.includes(o) ? told : rest).addPath(this.paths[i]);
        }
        const dimA = th.dimAlpha != null ? th.dimAlpha : 0.5;
        ctx.fillStyle = rgba(th.dim || '#060C1A', dimA * a); ctx.fill(rest);
        if (sp && sp.to.length) { ctx.fillStyle = rgba(th.dim || '#060C1A', 0.36 * dimA * a); ctx.fill(told); }
        ctx.strokeStyle = `rgba(255,255,255,${0.85 * a})`; ctx.lineWidth = 2.2 * px; ctx.stroke(mine);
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
            if (k >= 1) { const [mx, my] = this.curvePt(c, 0.5); th.drawLetter(ctx, this, mx, my, fp.color, a); this.wt(ctx); }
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
        this.wt(ctx); th.drawAlliance(ctx, this, a, b);
      }
      // arrows (persistent) and planned
      for (const a of this.arrows) { const k = ease((now - a.t0) / a.dur); if (k > 0) { this.wt(ctx); th.drawArrow(ctx, this, a, k, false); } }
      for (const a of this.planned) { this.wt(ctx); th.drawArrow(ctx, this, a, 1, true); }
      // what stands on each territory, back to front so nearer things overlap farther ones
      this.R = Math.max(11, Math.min(19 + (this.cam.z - 1) * 7, this.scale * 17));
      const sites = [];
      for (let i = 0; i < terr.length; i++) {
        const target = this.view.troops[i];
        this.shown[i] += (target - this.shown[i]) * 0.18;
        if (Math.abs(target - this.shown[i]) < 0.05) this.shown[i] = target;
        const own = this.view.own[i], t = terr[i];
        const [x, y] = this.centerOf(i);
        const pulse = this.pulses.get(i);
        sites.push({
          i, t, x, y, own, n: Math.round(this.shown[i]), R: this.R,
          // a replay shows the capitals as they were in that round; live play uses the current ones
          isCap: this.view.caps ? own >= 0 && this.view.caps[own] === i : t.capitalOf >= 0 && own === t.capitalOf,
          rich: t.rich, fort: (this.view.fort || [])[i] || 0,
          pk: pulse ? 1 + 0.25 * Math.sin(Math.min(1, (now - pulse.t0) / 700) * Math.PI) : 1,
          bottom: 0,
        });
      }
      sites.sort((a, b) => a.y - b.y);
      for (const site of sites) { this.st(ctx); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; th.drawSite(ctx, this, site); }
      if (this.opts.labels !== false) for (const site of sites) { this.st(ctx); th.drawLabel(ctx, this, site); }
      // effects
      this.fx = this.fx.filter(f => {
        const k = (now - f.t0) / f.dur;
        if (k >= 1) return false;
        if (k < 0) return true;
        const fn = th.fx[f.k];
        if (fn) { this.wt(ctx); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; fn.call(th, ctx, this, f, k); }
        return true;
      });
      // thinking marks above capitals
      for (const pid of this.thinking) {
        const p = P[pid]; if (!p || !p.alive) continue;
        const [x, y] = this.centerOf(p.capital);
        this.st(ctx); th.drawThinking(ctx, this, x, y, p, this.R);
      }
      // bubbles follow their anchor and stack instead of overlapping
      const R = this.R, placed = [];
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
      this._idle = !this._busy(now, sp);
    }
  }

  window.MapView = MapView;
  window.MapColors = { NEUTRAL: '#E6D9BC', NEUTRAL_BADGE: '#8C8068', rgba, mix };
})();
