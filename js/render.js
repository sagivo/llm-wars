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
 * is composed into a cached "ground" picture. That picture is its own canvas under the map canvas, and the camera
 * moves it with a CSS transform, so the browser's compositor pans and zooms it without the page repainting a pixel.
 * A capture paints the new owner once and reveals it in a growing circle. The animated sea (surf, ships) is another
 * canvas between the two, redrawn ~15 times a second. The map canvas itself only holds what moves (armies, towns,
 * effects), stamped from a sprite cache (MapThemes.util.stamp). Frames are capped at ~60 a second, drop to ~30 while
 * only marks pulse and ~15 while only the scenery moves, and stop while opts.isCovered() says something covers the map.
 * opts.layered = false draws everything into the one canvas instead (for a still picture, like the theme previews).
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
 *   while composing the ground: v.paints(i), false for a territory outside the boxes being repainted (keep what
 *     depends on territory i's owner within BORDER_REACH css px of it)
 *   every frame: v.wt(ctx) world transform, v.st(ctx) css-px transform, v.at(ctx, x, y, s) css px origin at x, y
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const { ease, rgba, mix } = MapThemes.util;
  // the ground has a copy for the whole-island view and one for a zoomed-in camera (see _buildLayers): past this
  // zoom the zoomed copy is shown, and its borders are drawn as thick as they should look at ZOOM_REF
  const ZOOM_SWAP = 1.15, ZOOM_REF = 1.7;
  // how far (css px) past a territory's edge a change of owner can show: its neighbors' realm edges along the border
  const BORDER_REACH = 9;
  // ms between frames: something moving the story (camera, effects, captures), only marks pulsing, only scenery
  const PACE_BUSY = 10.5, PACE_MARKS = 30, PACE_SCENERY = 62;
  // the animated sea is redrawn every SEA_REST ms, or after SEA_MOVING ms when the camera bares an edge of it; the
  // compositor keeps it in place in between
  const SEA_REST = 66, SEA_MOVING = 33;
  // new sprite bitmaps one frame may render
  const SPRITE_BUDGET = 4;

  class MapView {
    constructor(canvas, opts) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.opts = opts || {};
      this.layered = this.opts.layered !== false;
      this.sea = null;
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
      this.engagement = null; this.story = null; this.travel = null; this.camT = null; this.roadTarget = null;
      this.spot = null; this.hl = this.selected = this.hover = -1; this.targets.clear();
      this._dropGrounds();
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
      if (this.layered) {
        if (!this.sea) this.sea = { cv: this._layerCanvas(1, 1, this.cv), t: -1e9, tf: '' };
        const S = this.sea;
        S.cv.width = this.cv.width; S.cv.height = this.cv.height; S.ctx = S.cv.getContext('2d');
        this._placeLayer(S.cv); S.t = -1e9; S.drawn = false;
      }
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
      if (this.story) this.focus(this.story.tids, { ...this.story.opts, instant: true });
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
      this.story = tids?.length ? { tids, opts: { ...opts, instant:false } } : null;
      if (this.opts.reduced || this.wide) tids = null;
      if (!this.s || !tids || !tids.length || !this.B) { this.pan(null, opts.instant); return; }
      const B = this.B;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const t of tids) for (const [wx, wy] of (opts.front ? [this.s.map.terr[t].c] : this.s.map.terr[t].poly)) {
        const X = B.a * wx + B.c * wy + B.e, Y = B.b * wx + B.d * wy + B.f;
        x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y);
      }
      const pad = opts.pad ?? (opts.front ? Math.min(112, this.W*.22, this.H*.24) : 40), maxZ = opts.maxZ || (opts.front ? 2.38 : 1.65);
      const z = Math.max(1, Math.min(maxZ, (this.W - pad * 2) / Math.max(1, x1 - x0), (this.H - pad * 2) / Math.max(1, y1 - y0)));
      this.pan({ cx:(x0+x1)/2, cy:(y0+y1)/2, z },opts.instant);
    }
    pan(to,instant) {
      if (!this.V) return;
      const dest=to || { cx:this.V[0], cy:this.V[1], z:1 };
      const old=this.camT;
      if (!instant && old && Math.abs(dest.z-old.z)<.025 && Math.hypot(dest.cx-old.cx,dest.cy-old.cy)<4) return;
      this.camT=dest;
      const distance=Math.hypot(dest.cx-this.cam.cx,dest.cy-this.cam.cy);
      this.travel={ from:{...this.cam}, start:this.now(), duration:Math.min(1800,880+distance*.9+Math.abs(dest.z-this.cam.z)*310) };
      if (instant || this.opts.reduced) { this.cam={...dest}; this.travel=null; this._clampCam(); this._applyCam(); }
    }
    overview(on) {
      this.wide=on;
      this.focus(this.story?.tids, { ...this.story?.opts, instant:true });
    }
    engage(shot) {
      this.clearArrows(); this.spot=null;
      this.engagement = {shot, start:this.now()};
      this.focus(shot.ids,{front:true});
    }
    disengage() {
      this.engagement=null;
    }
    _clampCam() {
      const c = this.cam, V = this.V, z = c.z;
      c.cx = Math.max(V[0] / z, Math.min(this.W - (this.W - V[0]) / z, c.cx));
      c.cy = Math.max(V[1] / z, Math.min(this.H - (this.H - V[1]) / z, c.cy));
    }
    _stepCam(now) {
      if (!this.travel) return;
      const {from,start,duration}=this.travel, t=this.camT, c=this.cam;
      const u=Math.max(0,Math.min(1,(now-start)/duration));
      const k=u*u*u*(u*(u*6-15)+10);
      c.z=from.z+(t.z-from.z)*k; c.cx=from.cx+(t.cx-from.cx)*k; c.cy=from.cy+(t.cy-from.cy)*k;
      if (u>=1) this.travel=null;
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
        // whole-island view wants them, shown 1:1 while the camera rests there, and a sharp one at the layers'
        // resolution with thinner borders for a zoomed-in camera, made only once the camera zooms in
        this._dropGrounds();
        const copy = (w, h, ls, z, src) => ({ w, h, ls, z, src, c: null, to: null, stale: new Set(), own: null, wipes: new Map(), box: [], fix: null, tf: '', on: false });
        this.grounds = { flat: copy(W, H, 1, 1, null), zoom: copy(LW, LH, this.ls, ZOOM_REF, [base, top]) };
        if (this.sea) this.sea.t = -1e9;
      } catch (e) { this._themeFailed(e); return; }
      this.buildMs = performance.now() - t0;
    }
    // a canvas of the given size; layered, it also goes into the page under `above` (the map canvas or the sea), where
    // it covers the map's box and the camera moves it with a CSS transform
    _layerCanvas(w, h, above) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      if (!this.layered) return c;
      c.setAttribute('aria-hidden', 'true');
      Object.assign(c.style, { position: 'absolute', transformOrigin: '0 0', pointerEvents: 'none', willChange: 'transform', visibility: 'hidden' });
      this._placeLayer(c);
      this.cv.parentElement.insertBefore(c, above);
      return c;
    }
    _placeLayer(c) {
      Object.assign(c.style, { left: this.cv.offsetLeft + 'px', top: this.cv.offsetTop + 'px', width: this.W + 'px', height: this.H + 'px' });
    }
    _dropGrounds() {
      for (const L of Object.values(this.grounds || {})) if (L.c && L.c.parentNode) L.c.remove();
      this.grounds = null;
    }

    // The ground: sea, land, the rulers' colors, scenery and borders. All of it changes only when land changes hands,
    // so it is composed once into a picture the camera moves around (phones can't afford repainting every layer 60
    // times a second). When land changes hands, only the territories involved and their borders are repainted, once.
    // A capture shows the old owner at first, and the new owner spreads from where the attack came in a growing
    // circle, copied from a second picture of how things end (L.to). The circle is drawn on the map canvas, which is
    // redrawn every frame anyway (see _drawReveals); the ground itself is only written when the capture ends, since
    // changing a big canvas on screen makes the browser copy all of it.
    // budget: repaint at most this many territories now (the rest on the next calls); returns whether it painted any
    _ground(L, now, budget) {
      const own = this.view.own, n = own.length, wipes = this.wipes;
      let painted = false;
      const first = !L.c;
      if (first) {
        L.c = this._layerCanvas(L.w, L.h, this.sea ? this.sea.cv : this.cv);
        // the static layers at this copy's size, shrunk once here so composing is always a 1:1 copy
        if (!L.src) L.src = [this.baseLayer, this.topLayer].map(img => {
          if (!img) return null;
          const c = document.createElement('canvas'); c.width = L.w; c.height = L.h;
          const g = c.getContext('2d'); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
          g.drawImage(img, 0, 0, L.w, L.h);
          return c;
        });
      }
      // what changed hands since this copy was last painted (null: paint everything)
      let changed = null;
      if (!first && L.own && L.own.length === n) { changed = []; for (let i = 0; i < n; i++) if (own[i] !== L.own[i]) changed.push(i); }
      if (!changed || changed.length) {
        // a burst of captures is painted a territory or so a frame instead of all in one long frame; a capture's
        // circle starts out tiny, so a frame or two of delay doesn't show
        const batch = changed && budget ? changed.slice(0, budget) : changed;
        const R = batch ? this._regions(L, batch) : null;
        if (!L.to && wipes.size) {
          // the first capture this copy shows: until now the picture shown was also how things end
          L.to = document.createElement('canvas'); L.to.width = L.w; L.to.height = L.h;
          if (R) L.to.getContext('2d').drawImage(L.c, 0, 0);
        }
        if (L.to && R && !wipes.size && !L.wipes.size) {
          // nothing to reveal: paint the picture shown directly, which spares copying between two big canvases. The
          // end picture catches up when idle; until then nothing reads it there, since a capture repaints its own
          // boxes of it first and reads only those
          this._compose(L, L.c, R, true, now);
          for (const i of batch) L.stale.add(i);
        } else {
          if (L.to) {
            this._compose(L, L.to, R, false, now);
            if (!R) L.stale.clear();
          }
          // the picture shown takes the new borders from the end picture; a territory being captured keeps its old
          // look until the circle reaches it
          if (L.to && R) this._takeEnd(L, R);
          else this._compose(L, L.c, R, true, now);
        }
        if (R) for (const i of batch) L.own[i] = own[i]; else L.own = own.slice();
        painted = true;
      }
      if (!L.to) return painted;
      // captures this copy showed half done that have finished since (it was off screen): show them done
      for (const [i, w] of L.wipes) if (!wipes.has(i)) { this._reveal(L, i); L.wipes.delete(i); painted = true; }
      L.revealing = [];
      for (const [i, w] of wipes) {
        if (L.own[i] !== own[i]) continue; // not painted into the end picture yet
        const k = MapThemes.util.easeIO((now - w.t0) / w.dur);
        if (k >= 1) { this._reveal(L, i); wipes.delete(i); L.wipes.delete(i); painted = true; }
        else { L.revealing.push([i, w, k]); L.wipes.set(i, w); }
      }
      // all captures done: copy the end picture over each territory revealed, so no blended edge pixels stay behind
      if (!L.wipes.size && L.fix) {
        const g = L.c.getContext('2d');
        g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
        for (const i of L.fix) { const [x, y, w, h] = this._box(L, i); if (w && h) g.drawImage(L.to, x, y, w, h, x, y, w, h); }
        g.restore();
        L.fix = null;
        painted = true;
      }
      return painted;
    }
    // while nothing moves, one step at a time: compose the ground copy that isn't on screen, so the next zoom (often a
    // battle right after land changed hands) doesn't stall on it, and give each copy its end picture for captures
    _prepareGround() {
      if (!this.grounds || this.wipes.size || !this.s) return;
      const G = this.grounds, on = this.cam.z < ZOOM_SWAP ? G.flat : G.zoom, off = on === G.flat ? G.zoom : G.flat;
      try {
        const stale = L => !L.c || !L.own || L.own.some((p, i) => p !== this.view.own[i]);
        if (stale(off)) { this._ground(off, this.now()); return; }
        for (const L of [on, off]) {
          if (!L.c || L.wipes.size || stale(L)) continue;
          if (!L.to) {
            L.to = document.createElement('canvas'); L.to.width = L.w; L.to.height = L.h;
            L.to.getContext('2d').drawImage(L.c, 0, 0);
            L.stale.clear();
            return;
          }
          if (L.stale.size) { this._compose(L, L.to, this._regions(L, [...L.stale]), false, this.now()); L.stale.clear(); return; }
        }
      } catch (e) { this._themeFailed(e); }
    }
    // the boxes, in a ground copy's pixels, that repainting these territories touches: each territory's own box and a
    // margin, where its neighbors' realm edges along the shared border change too (themes keep what depends on an
    // owner within BORDER_REACH css px of the territory). null when that is most of the picture anyway.
    _regions(L, tids) {
      const pad = BORDER_REACH * this.dpr * L.ls, rects = [];
      let area = 0;
      for (const t of tids) {
        const b = this._box(L, t);
        const x0 = Math.max(0, Math.floor(b[0] - pad)), y0 = Math.max(0, Math.floor(b[1] - pad));
        const x1 = Math.min(L.w, Math.ceil(b[0] + b[2] + pad)), y1 = Math.min(L.h, Math.ceil(b[1] + b[3] + pad));
        if (x1 > x0 && y1 > y0) { rects.push([x0, y0, x1 - x0, y1 - y0]); area += (x1 - x0) * (y1 - y0); }
      }
      return area > L.w * L.h * 0.7 ? null : rects;
    }
    // copy boxes R of the end picture into the one shown, except inside territories still being captured
    _takeEnd(L, R) {
      const g = L.c.getContext('2d'), B = this.B, s = this.dpr * L.ls;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.beginPath(); for (const r of R) g.rect(r[0], r[1], r[2], r[3]); g.clip();
      if (this.wipes.size) {
        // everything around the map, minus the territories being captured (evenodd leaves them out)
        g.setTransform(s * B.a, s * B.b, s * B.c, s * B.d, s * B.e, s * B.f);
        const [x0, y0, x1, y1] = this.s.map.bbox, p = new Path2D();
        p.rect(x0 - 1e4, y0 - 1e4, x1 - x0 + 2e4, y1 - y0 + 2e4);
        for (const i of this.wipes.keys()) p.addPath(this.paths[i]);
        g.clip(p, 'evenodd');
        g.setTransform(1, 0, 0, 1, 0, 0);
      }
      for (const r of R) g.drawImage(L.to, r[0], r[1], r[2], r[3], r[0], r[1], r[2], r[3]);
      g.restore();
    }
    // a territory's bounding box in a ground copy's pixels
    _box(L, t) {
      if (L.box[t]) return L.box[t];
      const B = this.B, k = this.dpr * L.ls;
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const [wx, wy] of this.s.map.terr[t].poly) {
        const X = (B.a * wx + B.c * wy + B.e) * k, Y = (B.b * wx + B.d * wy + B.f) * k;
        if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y;
      }
      x0 = Math.max(0, Math.floor(x0) - 2); y0 = Math.max(0, Math.floor(y0) - 2);
      return (L.box[t] = [x0, y0, Math.max(0, Math.min(L.w, Math.ceil(x1) + 2) - x0), Math.max(0, Math.min(L.h, Math.ceil(y1) + 2) - y0)]);
    }
    // paint a ground copy into canvas c (L.c or L.to), all of it or just boxes R. shown: territories being captured
    // keep their old owner (the circle of the new one is revealed over it); otherwise everything as it ends.
    _compose(L, c, R, shown, now) {
      if (R && !R.length) return;
      const g = c.getContext('2d'), th = this.theme, B = this.B, ls = L.ls;
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.fillStyle = th.backdrop || '#071c2e';
      if (R) { g.beginPath(); for (const r of R) g.rect(r[0], r[1], r[2], r[3]); g.clip(); g.fill(); } else g.fillRect(0, 0, c.width, c.height);
      const [base, top] = L.src;
      g.drawImage(base, 0, 0);
      // theme hooks draw through v.wt / v.px: point them at this copy (the whole island, no camera) while composing,
      // with lines sized for the zoom the copy is shown at; v.paints(i) tells them which territories fall in R
      const keep = [this.M, this.scale, this.px, this._sx, this._sy, this.paints];
      this.M = { a: B.a * ls, b: B.b * ls, c: B.c * ls, d: B.d * ls, e: B.e * ls, f: B.f * ls };
      this.scale = this.baseScale * L.z; this.px = 1 / this.scale; this._sx = this._sy = 0;
      if (R) this.paints = i => { const b = this._box(L, i); return R.some(r => b[0] <= r[0] + r[2] && b[1] <= r[1] + r[3] && b[0] + b[2] >= r[0] && b[1] + b[3] >= r[1]); };
      try {
        g.lineJoin = 'round'; g.lineCap = 'round';
        this._paintOwners(g, th.paintOwner, shown);
        if (top) { g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(top, 0, 0); }
        if (th.paintOwnerOver) this._paintOwners(g, th.paintOwnerOver, shown);
        this.wt(g); g.lineJoin = 'round'; g.lineCap = 'round';
        th.drawBorders(g, this);
        g.setLineDash([]);
      } finally {
        [this.M, this.scale, this.px, this._sx, this._sy, this.paints] = keep;
        g.restore();
      }
    }
    // every territory being painted in its owner's look; shown: a territory being captured still in its old owner's
    _paintOwners(ctx, paint, shown) {
      const terr = this.s.map.terr, th = this.theme, own = this.view.own;
      this.wt(ctx);
      for (let i = 0; i < terr.length; i++) {
        if (!this.paints(i)) continue;
        const w = shown ? this.wipes.get(i) : null;
        paint.call(th, ctx, this, i, w ? w.from : own[i]);
      }
    }
    // outside a ground repaint, every territory counts as painted
    paints() { return true; }
    // a capture done: show territory i as it ends in the ground copy
    _reveal(L, i) {
      const g = L.c.getContext('2d'), B = this.B, s = this.dpr * L.ls, b = this._box(L, i);
      if (!b[2] || !b[3]) return;
      g.save();
      g.setTransform(s * B.a, s * B.b, s * B.c, s * B.d, s * B.e, s * B.f);
      g.clip(this.paths[i]);
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.drawImage(L.to, b[0], b[1], b[2], b[3], b[0], b[1], b[2], b[3]);
      g.restore();
      // remember what was revealed, to copy over cleanly once every capture is done
      (L.fix = L.fix || new Set()).add(i);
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
    shakeIt(a) { if (!this.opts.reduced) this.shake = { t0: this.now(), amp: a }; }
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
      const who = document.createElement('div'); who.className = 'bubble-who';
      who.textContent = opts.to >= 0 ? `${p.name} → ${this.s.players[opts.to].name} · Private`
        : opts.to === -1 ? `${p.name} → Everyone · Public` : p.name;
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
    // marks pulse, ~15 while only the scenery moves (surf, ships, banners: nothing the story depends on), and none
    // while something covers the map. Anything new (an effect, a capture, the camera setting off) draws at once.
    start() {
      if (this._raf) return;
      let last = -1e9;
      const loop = ts => {
        this._raf = requestAnimationFrame(loop);
        if (this.opts.isCovered && this.opts.isCovered()) return;
        if (ts - last < PACE_BUSY) return;
        if (ts - last < PACE_MARKS - 1 && this._pace(this.now()) > PACE_BUSY) {
          // a frame skipped while nothing moves: bring the ground copy that isn't on screen up to date, so the next
          // zoom (often a battle right after land changed hands) doesn't stall while it is composed
          this._prepareGround();
          return;
        }
        if (ts - last < PACE_SCENERY - 1 && this._pace(this.now()) > PACE_MARKS) return;
        last = ts;
        this.draw();
      };
      this._raf = requestAnimationFrame(loop);
    }
    stop() { cancelAnimationFrame(this._raf); this._raf = null; }
    destroy() {
      this.stop(); this.ro.disconnect(); this.clearBubbles(); this._dropGrounds();
      if (this.sea) { this.sea.cv.remove(); this.sea = null; }
      this.baseLayer = this.topLayer = null;
    }
    // how soon the next frame is needed (ms): see start()
    _pace(now) {
      if (this.camT !== this._camTSeen) return PACE_BUSY;
      const sp = this.spot && now - this.spot.t0 < this.spot.dur ? this.spot : null;
      if (this._busy(now, sp)) return PACE_BUSY;
      if (sp || this.marks.size || this.thinking.size) return PACE_MARKS;
      return PACE_SCENERY;
    }
    // is anything moving that should play smoothly? (camera, effects, captures, counts ticking, arrows, a player's input)
    _busy(now, sp) {
      if (this.travel || this.engagement || this._camMoving || this.fx.length || this.wipes.size || this.pulses.size || this.shake.amp) return true;
      for (const b of this.bubbles.values()) if (now - b.t0 < 600) return true; // a new speech bubble finds its place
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

    draw() {
      try { this._frame(); } catch (e) { this._themeFailed(e); } finally { const st = MapThemes.util.stamp; st.coarse = false; st.post = 1; st.budget = Infinity; }
    }
    _frame() {
      if (!this.s || !this.baseLayer || !this.grounds) return;
      const ctx = this.ctx, th = this.theme, now = this.now(), rnow = performance.now();
      const film=this.engagement;
      if (film && !film.close && !film.fixed && now-film.start>=1550 && !this.wide && !this.opts.reduced) {
        // Follow the advancing columns into the town. Never cut back to the
        // island between the approach, engagement and changing of the flag.
        film.close=true;
        const {border,event,ids}=film.shot;
        this.focus(border ? ids : [event.tid], {front:true,maxZ:this.W<540 ? 2.24 : 2.65});
      }
      const cam = this.cam, z0 = cam.z, x0 = cam.cx, y0 = cam.cy;
      this._stepCam(now);
      this._camMoving = Math.abs(cam.z - z0) > 1e-4 || Math.abs(cam.cx - x0) > 0.05 || Math.abs(cam.cy - y0) > 0.05;
      this._camTSeen = this.camT;
      // sprites (towns, soldiers) change size every frame of a zoom: cache them in coarse steps until it settles; and
      // a frame renders only a few new ones (the rest make do with a size already made, see MapThemes.util.stamp)
      MapThemes.util.stamp.coarse = this._camMoving;
      MapThemes.util.stamp.budget = SPRITE_BUDGET;
      this.lastFrame = rnow;
      this.t = now; this.rt = rnow;
      const px = this.px;
      if (this.opts.locator) Field.locator(this, this.opts.locator);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      this._sx = 0; this._sy = 0;
      if (this.shake.amp) {
        const k = 1 - (now - this.shake.t0) / 500;
        if (k > 0) { this._sx = (Math.random() - 0.5) * this.shake.amp * k * this.dpr; this._sy = (Math.random() - 0.5) * this.shake.amp * k * this.dpr; } else this.shake.amp = 0;
      }
      // sea, land, who owns what (a captured territory is wiped over in a growing circle), scenery, borders
      const zoomed = this.cam.z >= ZOOM_SWAP, ground = zoomed ? this.grounds.zoom : this.grounds.flat;
      const other = zoomed ? this.grounds.flat : this.grounds.zoom;
      // the copy on screen paints captures a territory a frame; in a frame where it paints nothing, the copy off screen
      // catches up the same way, so a zoom right after land changed hands doesn't stall on it
      if (!this._ground(ground, now, 1) && other.c && !this.wipes.size) this._ground(other, now, 1);
      if (this.layered) {
        // the ground and sea are canvases of their own under this one, moved by the compositor: this one only
        // holds what moves
        this._showGround(ground, other);
        ctx.clearRect(0, 0, this.cv.width, this.cv.height);
        this._drawReveals(ground);
        this._drawSea(rnow);
      } else {
        // the ground covers the whole view at any zoom; only a shake can show what lies past its edge
        if (this._sx || this._sy) { ctx.fillStyle = th.backdrop || '#071c2e'; ctx.fillRect(0, 0, this.cv.width, this.cv.height); }
        this._layer(ground.c, ground.ls);
        this._drawReveals(ground);
        ctx.lineJoin = 'round'; ctx.lineCap = 'round';
        if (th.drawWater) { this.wt(ctx); th.drawWater(ctx, this); }
      }
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';

      const terr = this.s.map.terr;
      this.wt(ctx);
      const beacon = this.view.beacon || this.s.beacon;
      if (beacon) {
        const path = this.paths[beacon.tid];
        ctx.strokeStyle = '#062338'; ctx.lineWidth = 5 * px; ctx.stroke(path);
        ctx.strokeStyle = '#60f0df'; ctx.lineWidth = 2.5 * px; ctx.stroke(path);
        ctx.fillStyle = 'rgba(96,240,223,0.14)'; ctx.fill(path);
      }
      if (this.broadcast && !film && !this.arrows.length && !this.spot && this.roadTarget != null) {
        Field.roads(ctx,this,this.roadTarget,now);
        this.wt(ctx);
      }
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
        const a = sp && !this.opts.reduced ? .55 + .45 * Math.min(1, age / 220, (sp.dur - age) / 350) : 1;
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
            const k = this.opts.reduced ? 1 : Math.min(1, .35 + age / 750);
            const pts = []; for (let j = 0; j <= 30; j++) pts.push(this.curvePt(c, 0.05 + 0.9 * (j / 30) * k));
            ctx.lineCap = 'round';
            ctx.strokeStyle = `rgba(10,12,24,${0.5 * a})`; ctx.lineWidth = 6 * px; ctx.setLineDash([]);
            ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
            ctx.strokeStyle = rgba(fp.color, a); ctx.lineWidth = 3 * px; ctx.setLineDash([7 * px, 6 * px]); ctx.lineDashOffset = this.opts.reduced ? 0 : -age / 34 * px;
            ctx.beginPath(); pts.forEach(([x, y], j) => (j ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
            ctx.setLineDash([]);
            if (k >= 1) {
              const [mx, my] = this.curvePt(c, 0.5);
              th.drawLetter(ctx, this, mx, my, fp.color, a); this.wt(ctx);
              // The point stays aimed at the recipient even on a rotated island.
              const [x,y] = this.curvePt(c,.74), [u,v] = this.curvePt(c,.70);
              ctx.save(); ctx.translate(x,y); ctx.rotate(Math.atan2(y-v,x-u));
              ctx.beginPath(); ctx.moveTo(-6*px,-7*px); ctx.lineTo(6*px,0); ctx.lineTo(-6*px,7*px);
              ctx.lineWidth=6*px; ctx.strokeStyle='#0b1527'; ctx.stroke();
              ctx.lineWidth=3*px; ctx.strokeStyle='#fff'; ctx.stroke(); ctx.restore();
            }
          }
        }
      }
      // alliance links between capitals
      const P = this.s.players, allied = this.view.allied || this.s.allied, alive = this.view.alive;
      for (const a of P) for (const b of P) {
        if (a.id >= b.id || !(alive ? alive[a.id] : a.alive) || !(alive ? alive[b.id] : b.alive) || !allied[a.id][b.id]) continue;
        // watching, an alliance is drawn only while the story is about both of its members
        if (this.engagement || this.arrows.length || sp) continue;
        const af = this.detail ? null : this.allyFocus;
        if (af && !(af.has(a.id) && af.has(b.id))) continue;
        this.wt(ctx); th.drawAlliance(ctx, this, a, b);
      }
      // arrows (persistent) and planned
      for (const a of this.arrows) { const k = ease((now - a.t0) / a.dur); if (k > 0) { this.wt(ctx); th.drawArrow(ctx, this, a, k, false); } }
      for (const a of this.planned) { this.wt(ctx); th.drawArrow(ctx, this, a, 1, true); }
      // what stands on each territory, back to front so nearer things overlap farther ones
      this.R = Math.max(11, Math.min(19 + (this.cam.z - 1) * 7, this.scale * 17));
      const sites = [], m = Math.max(140, this.R * 7); // a site this far off screen can't reach into it
      for (let i = 0; i < terr.length; i++) {
        const target = this.view.troops[i];
        this.shown[i] += (target - this.shown[i]) * 0.18;
        if (Math.abs(target - this.shown[i]) < 0.05) this.shown[i] = target;
        const own = this.view.own[i], t = terr[i];
        const [x, y] = this.centerOf(i);
        if (x < -m || y < -m || x > this.W + m || y > this.H + m) continue;
        const pulse = this.pulses.get(i);
        sites.push({
          i, t, x, y, own, n: this.engagement?.shot.event.tid === i ? 0 : Math.round(this.shown[i]), R: this.R,
          // a replay shows the capitals as they were in that round; live play uses the current ones
          isCap: this.view.caps ? own >= 0 && this.view.caps[own] === i : t.capitalOf >= 0 && own === t.capitalOf,
          rich: t.rich, fort: (this.view.fort || [])[i] || 0,
          pk: pulse ? 1 + 0.25 * Math.sin(Math.min(1, (now - pulse.t0) / 700) * Math.PI) : 1,
          bottom: 0,
        });
      }
      sites.sort((a, b) => a.y - b.y);
      const stamp = MapThemes.util.stamp;
      for (const site of sites) {
        // a site pulsing (just hit) changes size every frame: stamp its usual bitmaps, scaled
        stamp.post = site.pk;
        this.st(ctx); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round'; th.drawSite(ctx, this, site);
      }
      stamp.post = 1;
      const talking = s => sp && s.isCap && (sp.pid === s.own || sp.to.includes(s.own));
      if (!this.engagement && this.opts.labels !== false) for (const site of sites) {
        // On small maps the other town names can cover the route and the seal.
        // Keep their outlines, with the objective named in the strip above.
        if (talking(site) || (sp && (this.H < 230 || (this.W < 500 && site.i !== beacon?.tid)))) continue;
        this.st(ctx); th.drawLabel(ctx, this, site);
      }
      // Keep the rulers connected to the action even when the camera turns the island.
      if (this.broadcast && !sp && !this.engagement) {
        this.st(ctx); ctx.save();
        const small = this.W < 500;
        ctx.font = `800 ${small ? 10 : 12}px Inter, system-ui`;
        ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
        const pill = (x, y, label, color) => {
          const w = ctx.measureText(label).width + 16, h = small ? 18 : 21;
          if (x < 0 || x > this.W || y < 0 || y > this.H + 12) return;
          x = Math.max(w / 2 + 2, Math.min(this.W - w / 2 - 2, x));
          y = Math.min(this.H - h / 2 - 3, y);
          ctx.fillStyle = '#091427ee'; ctx.strokeStyle = color; ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 5); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#fff'; ctx.fillText(label, x, y);
        };
        for (const { i, t, own, isCap, x, y, n, bottom } of sites) {
          if (own < 0 || this.marks.has(i) || this.arrows.length || (!isCap && (small || this.cam.z < 1.25))) continue;
          const ruler = P[own];
          const siege = isCap && Engine.gateAt(this.s, i, this.view.gates || this.view.own)?.wall === 0;
          const name = ruler.name.length > 12 ? ruler.name.slice(0, 11) + '…' : ruler.name;
          pill(x, y + bottom + 14, `${isCap?name:t.name}  ${n}${siege?' · Siege':''}`, siege ? '#ffb867' : ruler.color);
        }
        if (this.arrows.length <= 6) for (const a of this.arrows) {
          if (now - a.t0 < a.dur * .8) continue;
          const [x,y] = this.toScreen(...this.curvePt(this.curve(a.from, a.to, a.bend), .43));
          pill(x, y - 23, String(a.troops), a.color);
        }
        ctx.restore();
      }
      if (this.engagement) {
        this.st(ctx); ctx.save();
        ctx.fillStyle='rgba(5,15,32,.45)';ctx.fillRect(0,0,this.W,this.H);
        this.wt(ctx);
        for (const t of this.engagement.shot.ids) {
          ctx.fillStyle='rgba(255,241,182,.16)';ctx.fill(this.paths[t]);
          ctx.strokeStyle='rgba(255,247,220,.65)';ctx.lineWidth=1.5*px;ctx.stroke(this.paths[t]);
        }
        const town = this.engagement.shot.event.tid;
        if (town!=null) {
          ctx.strokeStyle=town===beacon?.tid?'#55ffe7':'#ffdb70';ctx.lineWidth=3*px;ctx.stroke(this.paths[town]);
        }
        ctx.restore();
        Field.draw(ctx,this,this.engagement.shot,now-this.engagement.start);
      }
      if (beacon && !this.engagement) {
        // A fixed-size broadcast marker stays upright when the island turns on phones.
        const [x, y] = this.centerOf(beacon.tid);
        this.st(ctx); ctx.save();
        const beaconY=Math.max(14, y - this.R * 1.5 - 7 + (this.opts.reduced ? 0 : 2 * Math.sin(now / 300)));
        if (this.broadcast) Field.beacon(ctx,this,x,beaconY,now);
        ctx.translate(x, beaconY);
        const diamond = new Path2D('M0 -12 L10 0 L0 12 L-10 0 Z');
        ctx.strokeStyle = '#062338'; ctx.lineWidth = 4; ctx.stroke(diamond); ctx.fillStyle = '#60f0df'; ctx.fill(diamond);
        ctx.scale(0.57, 0.57); ctx.fillStyle = '#062338'; ctx.fill(diamond);
        ctx.scale(0.45, 0.45); ctx.fillStyle = '#fff'; ctx.fill(diamond); ctx.restore();
      }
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
      if (sp) this.drawSpeakers(ctx, sites.filter(talking), sp, now);
      else for (const pid of this.thinking) {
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
    }
    drawSpeakers(ctx, sites, spot, now) {
      this.st(ctx); ctx.save();
      const landscape = this.H < 230 && this.W > 500;
      const small = this.W < 500 || landscape, h = small ? 23 : 29, pad = small ? 8 : 10;
      const phase = this.opts.reduced ? 0 : (now - spot.t0) / 180;
      ctx.font = `800 ${small ? 11 : 14}px Inter, system-ui`;
      ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      let prior;
      for (const site of sites) {
        const p = this.s.players[site.own], sender = spot.pid === p.id;
        const name = p.name.length > 15 ? p.name.slice(0,14) + '…' : p.name;
        const label = sender ? `${name} · ${spot.to.length ? 'Speaking' : 'Public'}` : `To ${name}`;
        const bars = sender ? 19 : 0;
        const w = Math.ceil(ctx.measureText(label).width) + 2 * pad + bars;
        let x = Math.max(4, Math.min(this.W-w-4, site.x-w/2));
        // Place the names outside the line between capitals. Reserve the top
        // left for camera controls and flip the second tag if capitals are close.
        const above = site.y - site.R*2.3 - h - 8, below = site.y + site.bottom + 7;
        const top = this.broadcast && x < 220 ? 44 : 4;
        const overlaps = y => prior && Math.abs(y-prior.y)<h+4 && x<prior.x+prior.w+4 && x+w+4>prior.x;
        let y = above >= top && site.y < this.H/2 ? above : below;
        if (landscape) {
          // On a shallow island let the labels sit out at sea with leaders to the castles.
          const left = sites.length === 1 ? site.x < this.W/2 : site.x < sites.find(s => s !== site).x;
          x = left ? this.W/2 - this.H*.68 - w : this.W/2 + this.H*.68;
          x = Math.max(4, Math.min(this.W-w-4,x));
          y = Math.max(top, site.y - h/2);
          ctx.beginPath(); ctx.moveTo(site.x,site.y); ctx.lineTo(left ? x+w : x,y+h/2);
          ctx.lineWidth = 2; ctx.strokeStyle = p.color; ctx.stroke();
        } else if (overlaps(y)) {
          const beside = x < prior.x ? prior.x - w - 6 : prior.x + prior.w + 6;
          if (beside >= 4 && beside + w <= this.W-4 && site.x > beside && site.x < beside+w) x = beside;
          else y = y === below ? above : below;
        }
        y = Math.max(4,Math.min(this.H-h-4,y));
        prior = {x,y,w};
        ctx.beginPath(); ctx.roundRect(x,y,w,h,7);
        ctx.fillStyle = sender ? p.dark : '#081326'; ctx.fill();
        ctx.strokeStyle = sender ? '#fff' : p.color; ctx.lineWidth = 2; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillText(label,x+pad+bars,y+h/2);
        if (sender) for (let j=0; j<4; j++) {
          const size = 4 + Math.abs(Math.sin(phase + j*1.1))*10;
          ctx.fillRect(x+pad+j*4, y+(h-size)/2, 2.4, size);
        }
      }
      ctx.restore();
    }
    // captures under way: inside each one's circle, the territory as it ends, copied from the end picture where the
    // camera shows the ground (just above it, on the map canvas)
    _drawReveals(L) {
      if (!L.revealing || !L.revealing.length) return;
      const ctx = this.ctx, cz = this.camX, d = this.dpr, k = cz.z / L.ls;
      for (const [i, w, e] of L.revealing) {
        const b = this._box(L, i);
        if (!b[2] || !b[3]) continue;
        ctx.save();
        this.wt(ctx);
        ctx.clip(this.paths[i]);
        ctx.beginPath(); ctx.arc(w.o[0], w.o[1], 4 + e * 160, 0, TAU); ctx.clip();
        ctx.setTransform(k, 0, 0, k, d * cz.tx + this._sx, d * cz.ty + this._sy);
        ctx.drawImage(L.to, b[0], b[1], b[2], b[3], b[0], b[1], b[2], b[3]);
        ctx.restore();
      }
    }
    // where the camera puts the ground copy on screen: a CSS transform the compositor applies (plus a shake)
    _showGround(L, other) {
      const { z, tx, ty } = this.camX, d = this.dpr;
      const tf = `matrix(${z},0,0,${z},${tx + this._sx / d},${ty + this._sy / d})`;
      if (L.tf !== tf) { L.c.style.transform = tf; L.tf = tf; }
      if (!L.on) { L.c.style.visibility = 'visible'; L.on = true; }
      if (other.on && other.c) { other.c.style.visibility = 'hidden'; other.on = false; }
    }
    // the animated sea (theme.drawWater) on its own canvas, redrawn ~15 times a second; in between, a CSS transform
    // keeps the last drawing where the camera has moved it (a shake just shifts it)
    _drawSea(rnow) {
      const S = this.sea, th = this.theme;
      if (!S) return;
      const { z, tx, ty } = this.camX, d = this.dpr, X = tx + this._sx / d, Y = ty + this._sy / d;
      if (!th.drawWater) {
        if (S.drawn) { S.ctx.clearRect(0, 0, S.cv.width, S.cv.height); S.drawn = false; S.cv.style.visibility = 'hidden'; }
        return;
      }
      // redraw on schedule, or sooner when the camera has moved the last drawing far enough to bare an edge of the view
      // (zooming out or panning; zooming in only stretches it)
      let due = rnow - S.t >= SEA_REST - 1;
      if (!due && S.drawn && this._camMoving && rnow - S.t >= SEA_MOVING - 1) {
        const k = z / S.z, x0 = X - k * S.x, y0 = Y - k * S.y;
        due = x0 > 2 || y0 > 2 || x0 + k * this.W < this.W - 2 || y0 + k * this.H < this.H - 2;
      }
      if (due) {
        const g = S.ctx;
        g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S.cv.width, S.cv.height);
        g.lineJoin = 'round'; g.lineCap = 'round';
        this.wt(g); th.drawWater(g, this);
        S.t = rnow; S.z = z; S.x = X; S.y = Y;
        if (!S.drawn) { S.cv.style.visibility = 'visible'; S.drawn = true; }
      }
      const k = z / S.z, tf = `matrix(${k},0,0,${k},${X - k * S.x},${Y - k * S.y})`;
      if (S.tf !== tf) { S.cv.style.transform = tf; S.tf = tf; }
    }
  }

  window.MapView = MapView;
  window.MapColors = { NEUTRAL: '#E6D9BC', NEUTRAL_BADGE: '#8C8068', rgba, mix };
})();
