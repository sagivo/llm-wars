/* LLM Wars — map themes. A theme is everything you see on the map: sea, land, borders, armies, towns, effects.
 * The renderer (render.js) owns the camera, timing, picking and game state, and calls the active theme's hooks.
 *
 * Adding a theme: copy js/themes/parchment.js (or any theme), give it a new id, include the file in index.html
 * after this one, and override only the hooks you want. Anything you leave out is inherited from `extends`
 * (default: 'classic'), so a theme can be as small as a palette tweak. See the README section "Map themes".
 *
 *   MapThemes.register({
 *     id: 'winter', name: 'Winter', blurb: 'Snow and ice.', extends: 'medieval',
 *     swatch: ['#dfe9f2', '#7aa0c4', '#3c5a78'],   // three colors for the picker
 *     palette: { grass: '#e8eef4' },               // merged over the parent's palette
 *     drawSite(ctx, v, site) { MapThemes.get('medieval').drawSite.call(this, ctx, v, site); },  // the parent's version
 *   });
 * (Name the parent explicitly as above: a theme can itself be extended, so "this" may be a child theme.)
 *
 * Hooks (v is the MapView; see "theme-facing API" in render.js). All are optional except in 'classic'.
 *   buildBase(g, v)          static art under the owner colors, drawn once per map and screen size
 *   buildTop(g, v)           optional static art over the owner colors
 *   drawWater(ctx, v)        world transform: animated sea (foam, ships), on its own canvas over the ground, redrawn
 *                            about 15 times a second (the browser moves it in between). null: a still sea, no canvas.
 *   paintOwner(ctx, v, i, p) fill territory i with ruler p's look (p < 0: neutral). A clip may be active.
 *   paintOwnerOver(...)      optional, the same over the buildTop art
 *   drawBorders(ctx, v)      world transform: borders between territories and realms
 *     (paintOwner, paintOwnerOver and drawBorders are composed into the cached ground when land changes hands, not
 *     every frame: they must not animate. v.px there gives lines as thick as they should look at that ground's zoom.
 *     Only the land around the territories that changed hands is repainted: v.paints(i) is false for territories
 *     outside it, so drawBorders skips their borders, and whatever depends on territory i's owner must stay within
 *     9 css px of territory i.)
 *   drawSite(ctx, v, site)   every frame, screen pixels: what stands on a territory (army, town, capital, mine, fort)
 *   drawLabel(ctx, v, site)  every frame after all sites: the territory name, when it should show
 *   drawArrow(ctx, v, a, k, planned)   an order arrow, k = 0..1 drawn in
 *   drawAlliance(ctx, v, pa, pb)        a link between two allied capitals
 *   drawLetter(ctx, v, x, y, color, a) the sealed letter on a whisper line
 *   drawThinking(ctx, v, x, y, player, R)
 *   fx: { march, burst, float, ring, env } (ctx, v, f, k)  transient effects, k = 0..1
 *   legendIcon(ctx, kind, s) draw a legend icon ('army', 'capital', 'mine', 'alliance', 'militia', 'fort') in an s×s box
 * Sprites: drawing a detailed little picture every frame is what slows phones down. Stamp it instead with
 * MapThemes.util.stamp(ctx, key, box, draw), which draws it once into a bitmap and copies that afterwards. Medieval
 * stamps its towns and soldiers this way; a theme that extends it and redraws figure() or drawTown() gives the box
 * around its drawing at u = 1 as figureBox / townBox ([x, y, w, h]), or it is drawn directly every frame.
 * Settings: layerScale (1 = layers at screen resolution; omit for extra resolution when zoomed), backdrop (color behind
 * everything), palette.neutral, dim / dimAlpha (the wash over everyone but the ruler in the spotlight, default '#060C1A' at
 * 0.5), fonts (CSS font strings to preload), css (CSS variables set on <body>).
 */
(function () {
  'use strict';
  const TAU = Math.PI * 2;
  const defs = new Map();
  const resolved = new Map();

  function resolve(id, seen) {
    if (resolved.has(id)) return resolved.get(id);
    const def = defs.get(id);
    if (!def) return null;
    seen = seen || new Set();
    if (seen.has(id)) throw new Error('theme inheritance loop at ' + id);
    seen.add(id);
    const parentId = def.extends === undefined ? (id === 'classic' ? null : 'classic') : def.extends;
    const parent = parentId ? resolve(parentId, seen) : null;
    const th = Object.assign({}, parent || {}, def);
    th.parentId = parentId;
    th.palette = Object.assign({}, parent && parent.palette, def.palette);
    th.fx = Object.assign({}, parent && parent.fx, def.fx);
    th.css = Object.assign({}, parent && parent.css, def.css);
    th.fonts = def.fonts || (parent && parent.fonts) || [];
    // a sprite's box belongs to the drawing it bounds: a theme that redraws a figure or town without giving its
    // new box draws it directly every frame instead of stamping it from a cache with the parent's (wrong) box
    if (def.figure && !('figureBox' in def)) th.figureBox = null;
    if (def.drawTown && !('townBox' in def)) th.townBox = null;
    resolved.set(id, th);
    return th;
  }

  const MapThemes = {
    DEFAULT: 'medieval',
    register(def) {
      if (!def || !def.id) throw new Error('a theme needs an id');
      defs.set(def.id, def);
      resolved.clear();
      return def;
    },
    get(id) { return resolve(id) || resolve(MapThemes.DEFAULT) || resolve('classic'); },
    has(id) { return defs.has(id); },
    list() { return [...defs.values()].filter(d => !d.hidden).map(d => { const t = resolve(d.id); return { id: t.id, name: t.name || t.id, blurb: t.blurb || '', swatch: t.swatch || [] }; }); },
  };

  // ─────────── shared drawing helpers for themes ───────────
  const ease = t => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3));
  const easeIO = t => (t < 0 ? 0 : t > 1 ? 1 : t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
  function rgba(h, a) { if (!h || h[0] !== '#') return h; const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
  function mix(h1, h2, t) { const a = hexToRgb(h1), b = hexToRgb(h2); return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`; }
  // lighten (amt > 0) or darken (amt < 0) a hex color
  function shade(h, amt) { return amt >= 0 ? mix(h, '#ffffff', amt) : mix(h, '#000000', -amt); }
  function roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function mulberry(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function polyline(ctx, pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); }
  // a smooth closed shape through points (Catmull-Rom as quadratic midpoints)
  function smoothClosed(ctx, pts) {
    const n = pts.length;
    ctx.beginPath();
    ctx.moveTo((pts[n - 1][0] + pts[0][0]) / 2, (pts[n - 1][1] + pts[0][1]) / 2);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
    ctx.closePath();
  }
  function smoothOpen(ctx, pts) {
    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length - 1; i++) ctx.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
    const l = pts[pts.length - 1]; ctx.lineTo(l[0], l[1]);
  }
  // a tileable grain texture: a small canvas of soft noise, for createPattern
  const grainCache = new Map();
  function grain(size, seed, soft) {
    const key = size + ':' + seed + ':' + soft;
    if (grainCache.has(key)) return grainCache.get(key);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), img = g.createImageData(size, size), r = mulberry(seed);
    for (let i = 0; i < size * size; i++) { const v = Math.round(128 + (r() - 0.5) * 255 * (soft || 1)); img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v; img.data[i * 4 + 3] = 255; }
    g.putImageData(img, 0, 0);
    grainCache.set(key, c);
    return c;
  }
  // the gold crown that marks a capital (also on the scoreboard), centered on x, y
  function crown(ctx, x, y, s, fill, line) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-s, s * 0.45); ctx.lineTo(-s, -s * 0.35); ctx.lineTo(-s * 0.5, s * 0.05); ctx.lineTo(0, -s * 0.6);
    ctx.lineTo(s * 0.5, s * 0.05); ctx.lineTo(s, -s * 0.35); ctx.lineTo(s, s * 0.45); ctx.closePath();
    ctx.fillStyle = fill || '#FFD66B'; ctx.fill(); ctx.lineWidth = Math.max(1, s * 0.16); ctx.strokeStyle = line || '#6B4A00'; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.restore();
  }
  // a gold coin: this land pays 3 gold a round
  function coin(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(5,8,18,0.45)'; ctx.beginPath(); ctx.arc(0.6, 1.4, s + 0.8, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(-s * 0.35, -s * 0.4, s * 0.1, 0, 0, s);
    g.addColorStop(0, '#FFF3B8'); g.addColorStop(0.55, '#FFD24D'); g.addColorStop(1, '#D9971A');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = '#7A5200'; ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(122,82,0,0.55)'; ctx.beginPath(); ctx.arc(0, 0, s * 0.58, 0, TAU); ctx.stroke();
    ctx.restore();
  }
  function chainLinks(ctx, s, color) {
    ctx.lineWidth = s * 0.18; ctx.strokeStyle = color || '#ffe9a8';
    ctx.beginPath(); ctx.ellipse(-s * 0.29, 0, s * 0.4, s * 0.24, 0, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(s * 0.29, 0, s * 0.4, s * 0.24, 0, 0, TAU); ctx.stroke();
  }

  // Stamp a cached bitmap of a drawing instead of drawing its paths again. Detailed little pictures (a soldier, a
  // town, a coin) cost dozens of paths and gradients each; a phone can't redraw hundreds of them every frame, but
  // copying a bitmap is nearly free. draw(g) draws in local units inside box = [x0, y0, w, h] (anything outside
  // is cut off), and key must name everything the drawing depends on. The bitmap is rendered at the context's
  // current scale in steps of ~4% and copied pixel for pixel, its origin on a whole device pixel: a bitmap drawn at
  // any other size has to be resampled, which costs several times as much. Rotated or skewed contexts, and browsers
  // without getTransform, just draw directly. Returns what draw returned (kept with the bitmap).
  // While the camera zooms, stamp.coarse is on: sizes then go in steps of ~19%, drawn a little large and shrunk to
  // the exact size, so a zoom renders a few sprites instead of new ones every frame. stamp.post = k says the context
  // is scaled by a passing k (a pulse): the bitmap for the size without it is used, stretched by k.
  // stamp.budget caps how many new bitmaps one frame renders (the renderer sets it each frame): past it, or while the
  // camera moves and a size already made is close, that size is stretched instead, and the exact one comes later.
  const sprites = new Map();  // id (key @ size) → bitmap
  const variants = new Map(); // key → every size made of that drawing
  const FINE = 16, COARSE = 4, MAX = 1500; // scale steps per doubling; bitmaps kept
  const bucket = (s, coarse) => (coarse ? Math.pow(2, Math.ceil(Math.log2(s) * COARSE - 1e-9) / COARSE) : Math.pow(2, Math.round(Math.log2(s) * FINE) / FINE));
  function forget(id) {
    const c = sprites.get(id), v = c && variants.get(c.key);
    sprites.delete(id);
    if (v) { v.delete(c); if (!v.size) variants.delete(c.key); }
  }
  // the size made of this drawing that is closest to scale (sx, sy), within a ratio of lo..hi
  function nearest(key, sx, sy, lo, hi) {
    const v = variants.get(key);
    let best = null, bd = Infinity;
    if (v) for (const c of v) {
      const r = c.q / sx, d = Math.abs(Math.log(r)) + Math.abs(Math.log(c.qy / sy));
      if (r >= lo && r <= hi && d < bd) { bd = d; best = c; }
    }
    return best;
  }
  function stamp(ctx, key, box, draw) {
    const m = ctx.getTransform ? ctx.getTransform() : null;
    if (!m || m.b || m.c || m.a <= 0 || m.d <= 0 || typeof document === 'undefined') return draw(ctx);
    const [x0, y0, w, h] = box, coarse = stamp.coarse, post = stamp.post || 1, need = m.a / post, needY = m.d / post;
    const q = bucket(need, coarse), qy = bucket(needY, coarse);
    const id = key + '@' + q + ',' + qy;
    let c = sprites.get(id), stretch = coarse || post !== 1;
    if (!c) {
      if (coarse) c = nearest(key, need, needY, 0.7, 1.6);
      if (!c && stamp.budget <= 0) c = nearest(key, need, needY, 0, Infinity);
      if (c) stretch = true;
      else {
        // full: forget the oldest quarter
        if (sprites.size >= MAX) { let n = MAX >> 2; for (const k of [...sprites.keys()]) { forget(k); if (--n <= 0) break; } }
        c = document.createElement('canvas');
        c.key = key; c.q = q; c.qy = qy;
        // the drawing's origin on a whole pixel, with a pixel to spare around the box
        c.ox = Math.ceil(1 - x0 * q); c.oy = Math.ceil(1 - y0 * qy);
        c.width = Math.max(1, Math.ceil(c.ox + (x0 + w) * q) + 1); c.height = Math.max(1, Math.ceil(c.oy + (y0 + h) * qy) + 1);
        const g = c.getContext('2d');
        g.setTransform(q, 0, 0, qy, c.ox, c.oy);
        g.lineJoin = 'round'; g.lineCap = 'round';
        // sprites stamped inside this one are drawn at its scale, all of them now
        const budget = stamp.budget;
        stamp.post = 1; stamp.budget = Infinity;
        try { c.result = draw(g); } finally { stamp.post = post; stamp.budget = budget - 1; }
        sprites.set(id, c);
        if (!variants.has(key)) variants.set(key, new Set());
        variants.get(key).add(c);
      }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (stretch) { const sx = m.a / c.q, sy = m.d / c.qy; ctx.drawImage(c, m.e - c.ox * sx, m.f - c.oy * sy, c.width * sx, c.height * sy); }
    else ctx.drawImage(c, Math.round(m.e) - c.ox, Math.round(m.f) - c.oy);
    ctx.setTransform(m.a, m.b, m.c, m.d, m.e, m.f);
    return c.result;
  }
  stamp.coarse = false;
  stamp.post = 1;
  stamp.budget = Infinity;
  stamp.clear = () => { sprites.clear(); variants.clear(); };
  stamp.size = () => sprites.size;

  MapThemes.util = { TAU, ease, easeIO, hexToRgb, rgba, mix, shade, roundRect, mulberry, polyline, smoothClosed, smoothOpen, grain, crown, coin, chainLinks, stamp };
  window.MapThemes = MapThemes;
})();
