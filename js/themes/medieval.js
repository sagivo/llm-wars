/* Medieval: a painted kingdom. Relief-shaded land with meadows, forests, hills and snowy peaks, lakes, rivers,
 * roads and farmland around every town. Rulers' land is washed in their color with a bright border; their
 * armies stand under a banner with one soldier for every soldier they have; towns grow walls and towers with
 * each fort level, and capitals are castles.
 */
(function () {
  'use strict';
  const { TAU, rgba, mix, shade, roundRect, mulberry, smoothClosed, smoothOpen, grain, crown, coin, ease, easeIO, hexToRgb } = MapThemes.util;
  const SERIF = "'Cinzel', 'Trajan Pro', Georgia, 'Times New Roman', serif";
  const hex2 = h => hexToRgb(h);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function lerp3(a, b, t) { return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)]; }
  function ellipse(ctx, x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, TAU); }

  // ─────────── little sprites, all drawn upright with their base at the origin, sized in units u ───────────
  function soldier(ctx, u, col, dark, opt) {
    opt = opt || {};
    const ink = 'rgba(25,18,10,0.6)';
    ctx.fillStyle = 'rgba(15,20,8,0.38)'; ellipse(ctx, 0.4 * u, 0.2 * u, 2.9 * u, 1.05 * u); ctx.fill();
    if (!opt.noSpear) {
      ctx.strokeStyle = '#5C3F22'; ctx.lineWidth = 0.8 * u; ctx.beginPath(); ctx.moveTo(2.6 * u, 0.3 * u); ctx.lineTo(2.6 * u, -13.4 * u); ctx.stroke();
      ctx.fillStyle = '#D5DCE3'; ctx.beginPath(); ctx.moveTo(2.6 * u, -15.6 * u); ctx.lineTo(1.75 * u, -13.1 * u); ctx.lineTo(3.45 * u, -13.1 * u); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#33281F';
    ctx.fillRect(-1.55 * u, -3.7 * u, 1.25 * u, 3.7 * u); ctx.fillRect(0.3 * u, -3.7 * u, 1.25 * u, 3.7 * u);
    // tunic
    ctx.beginPath(); ctx.moveTo(-2.4 * u, -3.3 * u); ctx.lineTo(2.4 * u, -3.3 * u); ctx.lineTo(1.85 * u, -8.3 * u); ctx.lineTo(-1.85 * u, -8.3 * u); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 0.55 * u; ctx.strokeStyle = ink; ctx.stroke();
    ctx.fillStyle = rgba(dark, 0.55); ctx.beginPath(); ctx.moveTo(0.4 * u, -3.3 * u); ctx.lineTo(2.4 * u, -3.3 * u); ctx.lineTo(1.85 * u, -8.3 * u); ctx.lineTo(0.4 * u, -8.3 * u); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#4A3420'; ctx.fillRect(-2.2 * u, -4.6 * u, 4.4 * u, 0.7 * u);
    ctx.fillStyle = '#E3B98F'; ellipse(ctx, 2.6 * u, -6.6 * u, 0.85 * u, 0.85 * u); ctx.fill();
    // head and helmet
    ctx.fillStyle = '#E8C199'; ellipse(ctx, 0, -9.7 * u, 1.75 * u, 1.75 * u); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -10 * u, 2 * u, Math.PI, 0); ctx.closePath(); ctx.fillStyle = '#AEB6BE'; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 0.5 * u; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.55)'; ellipse(ctx, -0.7 * u, -11 * u, 0.6 * u, 0.4 * u); ctx.fill();
    ctx.fillStyle = '#7D868F'; ctx.fillRect(-0.25 * u, -10 * u, 0.5 * u, 1.7 * u);
    // kite shield in the ruler's colors
    ctx.beginPath(); ctx.moveTo(-4.4 * u, -8.7 * u); ctx.lineTo(-0.6 * u, -8.7 * u); ctx.lineTo(-0.6 * u, -5 * u); ctx.lineTo(-2.5 * u, -1.9 * u); ctx.lineTo(-4.4 * u, -5 * u); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 0.6 * u; ctx.strokeStyle = opt.rim || 'rgba(255,248,225,0.95)'; ctx.stroke();
    ctx.fillStyle = rgba(dark, 0.8); ctx.fillRect(-2.9 * u, -8.4 * u, 0.8 * u, 5.6 * u);
    ctx.fillStyle = '#F2D27A'; ellipse(ctx, -2.5 * u, -6.3 * u, 0.6 * u, 0.6 * u); ctx.fill();
  }
  // a banner on a pole: pole foot at the origin, h units tall, waving in time t
  function banner(ctx, u, col, dark, t, h, wv) {
    ctx.strokeStyle = '#4E3620'; ctx.lineWidth = 0.95 * u; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -h * u); ctx.stroke();
    ctx.fillStyle = '#F2C64B'; ellipse(ctx, 0, -h * u - 0.7 * u, 0.95 * u, 0.95 * u); ctx.fill();
    const fw = (wv || 10) * u, fh = 7 * u, top = -h * u + 0.4 * u, N = 8, wave = x => Math.sin(t / 240 + x * 0.55) * 0.75 * u * (x / N);
    ctx.beginPath(); ctx.moveTo(0.4 * u, top);
    for (let i = 1; i <= N; i++) ctx.lineTo(0.4 * u + fw * i / N, top + wave(i));
    ctx.lineTo(0.4 * u + fw * 0.7, top + fh * 0.5 + wave(N));
    ctx.lineTo(0.4 * u + fw, top + fh + wave(N));
    for (let i = N; i >= 0; i--) ctx.lineTo(0.4 * u + fw * i / N, top + fh + wave(i));
    ctx.closePath();
    ctx.fillStyle = col; ctx.fill();
    ctx.save(); ctx.clip(); ctx.fillStyle = rgba(dark, 0.75); ctx.fillRect(0, top + fh * 0.62, fw + u, fh); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(0, top - u, fw + u, fh * 0.3); ctx.restore();
    ctx.lineWidth = 0.55 * u; ctx.strokeStyle = 'rgba(25,15,5,0.65)'; ctx.stroke();
  }
  function house(ctx, x, y, u, w, roof, wall) {
    const hw = w / 2 * u, wh = 3 * u, rh = 2.6 * u, d = 1.7 * u, ink = 'rgba(30,20,10,0.45)';
    ctx.fillStyle = 'rgba(20,25,10,0.3)'; ellipse(ctx, x + 1 * u, y + 0.2 * u, hw + 1.6 * u, 1.1 * u); ctx.fill();
    ctx.lineWidth = 0.45 * u; ctx.strokeStyle = ink;
    ctx.beginPath(); ctx.moveTo(x + hw, y); ctx.lineTo(x + hw + d, y - d * 0.55); ctx.lineTo(x + hw + d, y - d * 0.55 - wh); ctx.lineTo(x + hw, y - wh); ctx.closePath();
    ctx.fillStyle = shade(wall, -0.25); ctx.fill(); ctx.stroke();
    ctx.fillStyle = wall; ctx.fillRect(x - hw, y - wh, hw * 2, wh); ctx.strokeRect(x - hw, y - wh, hw * 2, wh);
    ctx.fillStyle = '#4A3523'; ctx.fillRect(x - 0.5 * u, y - 1.7 * u, 1 * u, 1.7 * u);
    ctx.beginPath(); ctx.moveTo(x, y - wh - rh); ctx.lineTo(x + hw + 0.4 * u, y - wh); ctx.lineTo(x + hw + 0.4 * u + d, y - wh - d * 0.55); ctx.lineTo(x + d, y - wh - rh - d * 0.55); ctx.closePath();
    ctx.fillStyle = shade(roof, -0.22); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x - hw - 0.4 * u, y - wh); ctx.lineTo(x + hw + 0.4 * u, y - wh); ctx.lineTo(x, y - wh - rh); ctx.closePath();
    ctx.fillStyle = roof; ctx.fill(); ctx.stroke();
  }
  function stoneGrad(ctx, x0, x1) { const g = ctx.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, '#E2DBCB'); g.addColorStop(0.55, '#C3BBAA'); g.addColorStop(1, '#8F887A'); return g; }
  function merlons(ctx, x0, x1, y, u, fill) {
    const n = Math.max(2, Math.round((x1 - x0) / (2.2 * u))), w = (x1 - x0) / (n * 2 - 1);
    ctx.fillStyle = fill;
    for (let i = 0; i < n; i++) { ctx.fillRect(x0 + i * 2 * w, y - 1.3 * u, w, 1.3 * u); ctx.strokeRect(x0 + i * 2 * w, y - 1.3 * u, w, 1.3 * u); }
  }
  // a stone tower; roof: a color for a cone, or null for battlements
  function tower(ctx, x, y, u, w, h, roof) {
    const hw = w / 2 * u, top = y - h * u, ink = 'rgba(30,22,12,0.5)';
    ctx.fillStyle = 'rgba(20,25,10,0.32)'; ellipse(ctx, x + 1.2 * u, y + 0.2 * u, hw + 1.5 * u, 1.1 * u); ctx.fill();
    ctx.lineWidth = 0.45 * u; ctx.strokeStyle = ink;
    ctx.fillStyle = stoneGrad(ctx, x - hw, x + hw); ctx.fillRect(x - hw, top, hw * 2, h * u); ctx.strokeRect(x - hw, top, hw * 2, h * u);
    ctx.fillStyle = '#2E241A'; ctx.fillRect(x - 0.45 * u, top + h * u * 0.32, 0.9 * u, 1.5 * u);
    if (roof) {
      ctx.beginPath(); ctx.moveTo(x - hw - 0.6 * u, top); ctx.lineTo(x + hw + 0.6 * u, top); ctx.lineTo(x, top - w * 1.35 * u); ctx.closePath();
      ctx.fillStyle = roof; ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, top - w * 1.35 * u); ctx.lineTo(x + hw + 0.6 * u, top); ctx.lineTo(x + 0.2 * u, top); ctx.closePath();
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fill();
      return top - w * 1.35 * u;
    }
    merlons(ctx, x - hw, x + hw, top, u, '#D2CAB9');
    return top - 1.3 * u;
  }
  function wallRun(ctx, x0, x1, y, u, h, gate) {
    const top = y - h * u, ink = 'rgba(30,22,12,0.5)';
    ctx.fillStyle = 'rgba(20,25,10,0.3)'; ctx.fillRect(x0 + u, y - 0.2 * u, x1 - x0, 1.2 * u);
    ctx.lineWidth = 0.45 * u; ctx.strokeStyle = ink;
    const g = ctx.createLinearGradient(0, top, 0, y); g.addColorStop(0, '#D9D1C0'); g.addColorStop(1, '#A69E8E');
    ctx.fillStyle = g; ctx.fillRect(x0, top, x1 - x0, h * u); ctx.strokeRect(x0, top, x1 - x0, h * u);
    merlons(ctx, x0, x1, top, u, '#D9D1C0');
    if (gate) { ctx.fillStyle = '#2B2016'; ctx.beginPath(); ctx.moveTo(-1.3 * u, y); ctx.lineTo(-1.3 * u, y - h * u * 0.55); ctx.arc(0, y - h * u * 0.55, 1.3 * u, Math.PI, 0); ctx.lineTo(1.3 * u, y); ctx.closePath(); ctx.fill(); }
  }
  function pennant(ctx, x, y, u, col, t) {
    ctx.strokeStyle = '#4E3620'; ctx.lineWidth = 0.6 * u; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 4.5 * u); ctx.stroke();
    const w = Math.sin(t / 220 + x) * 0.5 * u;
    ctx.beginPath(); ctx.moveTo(x, y - 4.5 * u); ctx.lineTo(x + 4.2 * u, y - 3.6 * u + w); ctx.lineTo(x, y - 2.5 * u); ctx.closePath();
    ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 0.4 * u; ctx.strokeStyle = 'rgba(25,15,5,0.6)'; ctx.stroke();
  }
  function mine(ctx, x, y, u) {
    ctx.fillStyle = 'rgba(20,25,10,0.3)'; ellipse(ctx, x + u, y + 0.2 * u, 5.5 * u, 1.3 * u); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x - 5 * u, y); ctx.quadraticCurveTo(x - 3.5 * u, y - 6.5 * u, x + 0.5 * u, y - 6 * u); ctx.quadraticCurveTo(x + 4.5 * u, y - 5 * u, x + 5 * u, y); ctx.closePath();
    const g = ctx.createLinearGradient(x - 5 * u, 0, x + 5 * u, 0); g.addColorStop(0, '#A89A86'); g.addColorStop(1, '#6E6355');
    ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 0.45 * u; ctx.strokeStyle = 'rgba(30,22,12,0.5)'; ctx.stroke();
    ctx.fillStyle = '#1E1610'; ctx.beginPath(); ctx.moveTo(x - 1.6 * u, y); ctx.lineTo(x - 1.6 * u, y - 2.4 * u); ctx.arc(x, y - 2.4 * u, 1.6 * u, Math.PI, 0); ctx.lineTo(x + 1.6 * u, y); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#7A5530'; ctx.lineWidth = 0.7 * u; ctx.beginPath(); ctx.moveTo(x - 2 * u, y); ctx.lineTo(x - 2 * u, y - 4.2 * u); ctx.lineTo(x + 2 * u, y - 4.2 * u); ctx.lineTo(x + 2 * u, y); ctx.stroke();
    for (const [dx, dy] of [[3.2, -0.5], [4.2, -0.9], [3.7, -1.5], [2.6, -1.1]]) { ctx.fillStyle = '#F4C542'; ellipse(ctx, x + dx * u, y + dy * u, 0.75 * u, 0.6 * u); ctx.fill(); }
  }
  // a number on a plaque: the head count of an army or an order
  function plaque(ctx, x, y, txt, fs, fill, rim, ink) {
    ctx.font = `800 ${fs}px ${SERIF}`;
    const w = Math.max(fs * 1.3, ctx.measureText(txt).width + fs * 0.75), h = fs + 5;
    ctx.fillStyle = 'rgba(8,6,2,0.45)'; roundRect(ctx, x - w / 2, y - h / 2 + 1.6, w, h, 4); ctx.fill();
    ctx.fillStyle = fill; roundRect(ctx, x - w / 2, y - h / 2, w, h, 4); ctx.fill();
    ctx.lineWidth = 1.4; ctx.strokeStyle = rim; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; roundRect(ctx, x - w / 2 + 1.5, y - h / 2 + 1.5, w - 3, h * 0.38, 2.5); ctx.fill();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = ink || '#fff'; ctx.fillText(txt, x, y + fs * 0.06);
    return { w, h };
  }

  // An army is drawn one figure per soldier, so its size reads straight off the field: ranks of up to five abreast,
  // bigger armies in companies of five standing side by side (and smaller, to fit), the short rank at the back.
  // Positions are in figure units, the front rank on y = 0 and centered on x = 0, listed back to front for drawing.
  const GX = 5.2, GY = 3.4, CG = 2.6; // column pitch, rank depth, extra gap between companies
  const formations = new Map(); // every army of the same size stands the same way: work each one out once
  function formation(n) {
    n = Math.max(0, Math.floor(n || 0));
    let F = formations.get(n);
    if (!F) { if (formations.size > 400) formations.clear(); F = layOut(n); formations.set(n, F); }
    return F;
  }
  function layOut(n) {
    const cols = n <= 5 ? n : n <= 20 ? 5 : 5 * Math.ceil(n / 20);
    const rows = cols ? Math.ceil(n / cols) : 0;
    const sc = cols > 5 ? Math.pow(5.5 / cols, 0.8) : rows > 2 ? 0.86 : 1;
    const span = c => (c > 0 ? (c - 1) * GX + Math.floor((c - 1) / 5) * CG : 0), full = span(cols), pts = [];
    for (let r = rows - 1; r >= 0; r--) {
      const k = r < rows - 1 ? cols : n - cols * (rows - 1);
      const x0 = -full / 2 + (full - span(k)) / 2 + (rows > 1 ? (r % 2 ? GX / 4 : -GX / 4) : 0);
      for (let c = 0; c < k; c++) pts.push([x0 + c * GX + Math.floor(c / 5) * CG, -r * GY, r]);
    }
    return { pts, sc, rows, cols, half: full / 2 + (rows > 1 ? GX / 4 : 0), depth: Math.max(0, rows - 1) * GY };
  }
  // the box around formation F's figures (each figure inside box fb at u = 1, the back ranks a little smaller)
  function armyBox(F, fb) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y, r] of F.pts) {
      const k = 1 - 0.035 * r;
      x0 = Math.min(x0, x + fb[0] * k); y0 = Math.min(y0, y + fb[1] * k);
      x1 = Math.max(x1, x + (fb[0] + fb[2]) * k); y1 = Math.max(y1, y + (fb[1] + fb[3]) * k);
    }
    return [x0, y0, x1 - x0, y1 - y0];
  }
  // a gold coin for each piece of gold, in a short overlapping row centered on x
  function coins(ctx, x, y, s, k) {
    for (let j = 0; j < k; j++) coin(ctx, x + (j - (k - 1) / 2) * s * 1.25, y + (j % 2 ? -s * 0.12 : 0), s);
  }
  // a little stone turret: one per fort level
  function turret(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-s * 0.5, 0); ctx.lineTo(-s * 0.5, -s * 1.15); ctx.lineTo(-s * 0.28, -s * 1.15); ctx.lineTo(-s * 0.28, -s * 0.98); ctx.lineTo(-s * 0.1, -s * 0.98);
    ctx.lineTo(-s * 0.1, -s * 1.15); ctx.lineTo(s * 0.1, -s * 1.15); ctx.lineTo(s * 0.1, -s * 0.98); ctx.lineTo(s * 0.28, -s * 0.98); ctx.lineTo(s * 0.28, -s * 1.15);
    ctx.lineTo(s * 0.5, -s * 1.15); ctx.lineTo(s * 0.5, 0); ctx.closePath();
    ctx.fillStyle = '#D9CFB8'; ctx.fill(); ctx.lineWidth = Math.max(0.8, s * 0.11); ctx.strokeStyle = 'rgba(40,30,18,0.9)'; ctx.stroke();
    ctx.fillStyle = 'rgba(60,45,28,0.85)'; ctx.fillRect(-s * 0.1, -s * 0.62, s * 0.2, s * 0.3);
    ctx.restore();
  }
  function turrets(ctx, x, y, s, k) {
    for (let j = 0; j < k; j++) turret(ctx, x + (j - (k - 1) / 2) * s * 1.12, y, s);
  }

  // ─────────── cached sprites ───────────
  // Towns, soldiers, coins and crowns are drawn once into a bitmap and stamped every frame after that (see
  // MapThemes.util.stamp): a phone could not redraw every soldier's paths 60 times a second.
  const { stamp } = MapThemes.util;
  // a waving banner (see banner()), stamped too: one bitmap for each of 16 moments of the wave
  const WAVE = 16;
  function bannerS(ctx, u, col, dark, t, h, wv) {
    wv = wv || 10;
    const ph = Math.floor((((t / 240) / TAU) % 1 + 1) % 1 * WAVE) % WAVE, tq = ph / WAVE * TAU * 240;
    ctx.scale(u, u);
    stamp(ctx, 'banner|' + col + '|' + dark + '|' + h + '|' + wv + '|' + ph, [-1.6, -h - 2, wv + 3.6, h + 3], g => banner(g, 1, col, dark, tq, h, wv));
    ctx.scale(1 / u, 1 / u);
  }
  const at = (ctx, x, y, key, box, draw) => { ctx.translate(x, y); stamp(ctx, key, box, draw); ctx.translate(-x, -y); };
  // sizes in css px change smoothly as the camera zooms; snapping them keeps the number of sprites small
  const snap = s => Math.round(s * 4) / 4;
  function coinsS(ctx, x, y, s, k) {
    s = snap(s);
    const half = (k - 1) / 2 * s * 1.25 + s + 2;
    at(ctx, x, y, 'coins|' + k + '|' + s, [-half, -s * 1.15 - 1.5, half * 2 + 1, s * 2.15 + 4], g => coins(g, 0, 0, s, k));
  }
  function crownS(ctx, x, y, s, fill, line) {
    s = snap(s);
    const m = Math.max(1, s * 0.16) + 1.5;
    at(ctx, x, y, 'crown|' + s + '|' + (fill || '') + (line || ''), [-s - m, -s * 0.6 - m, s * 2 + m * 2, s * 1.05 + m * 2], g => crown(g, 0, 0, s, fill, line));
  }
  // a stable id per map, for sprites that depend on where a town stands (its houses are seeded per site)
  const mapIds = new WeakMap();
  let mapSeq = 0;
  const mapId = map => { let id = mapIds.get(map); if (!id) mapIds.set(map, (id = ++mapSeq)); return id; };

  MapThemes.register({
    id: 'medieval',
    extends: 'classic',
    name: 'Medieval',
    blurb: 'A painted kingdom: forests, snowy peaks, lakes and rivers, castles and marching armies.',
    swatch: ['#7F9A4A', '#B3AB9C', '#2C6E92'],
    layerScale: 0,
    backdrop: '#0E3A5A',
    fonts: ['700 12px Cinzel', '800 12px Cinzel'],
    labelFont: SERIF,
    palette: {
      neutral: '#C9B98A', neutralDark: '#6E6046',
      deep: '#0E3A5A', sea: '#1F6F94', shallow: '#3E9DB3', surf: '#77C9C6',
      sand: '#DCCB97', wetSand: '#B9A574',
      grass: '#8DAA4F', grassDry: '#B2B566', forestFloor: '#4F7031', forestFloor2: '#5E7D38',
      hill: '#93995A', hill2: '#A4996A', rock: '#8A8169', rock2: '#9C937B', snow: '#F1F4F7',
      lake: '#2F7598', lakeEdge: '#5DAFC2', river: '#3F86A8', road: '#CDB585',
      tree: '#3F6A2A', tree2: '#557F33', treeLight: '#79A24A', conifer: '#2E5A32', conifer2: '#3E6E3B',
      crops: ['#D8B65A', '#B9C46B', '#93A64E', '#A9845A', '#C9AE6E'],
    },
    css: { '--map-bg': '#0E3A5A' },
    ownerAlpha: 0.27,
    ownerAlphaOver: 0.12,
    layerBudget: 5.5e6,

    // ─────────── static art ───────────
    // the land and sea colors at grid resolution, cached per terrain and light direction
    terrainImages(v) {
      const T = v.terrain, [lx, ly] = v.lightDir(), key = this.id + ':' + lx.toFixed(2) + ',' + ly.toFixed(2);
      T._img = T._img || {};
      if (T._img[key]) return T._img[key];
      const pal = this.palette, { gw, gh, coast, height, tid } = T, wP = T.weights.plains, wF = T.weights.forest, wH = T.weights.hills, wM = T.weights.mountains;
      const sh = Terrain.hillshade(T, lx, ly, this.relief || 62);
      const mk = () => { const c = document.createElement('canvas'); c.width = gw; c.height = gh; return c; };
      const seaC = mk(), landC = mk();
      const si = seaC.getContext('2d').createImageData(gw, gh), li = landC.getContext('2d').createImageData(gw, gh);
      const C = {}; for (const k of ['deep', 'sea', 'shallow', 'surf', 'sand', 'wetSand', 'grass', 'grassDry', 'forestFloor', 'forestFloor2', 'hill', 'hill2', 'rock', 'rock2', 'snow']) C[k] = hex2(pal[k]);
      const N = T.noise;
      for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
        const k = j * gw + i, x = (i + 0.5) * T.cell, y = (j + 0.5) * T.cell, o = k * 4, c = coast[k];
        const nz = N.fbm(x / 34, y / 34, 3), nz2 = N.fbm(x / 11 + 40, y / 11, 2);
        // sea: surf by the shore, shallows, then deep water
        if (c <= 4) {
          const d = -c;
          let col = d < 3 ? lerp3(C.surf, C.shallow, clamp01(d / 3)) : d < 20 ? lerp3(C.shallow, C.sea, (d - 3) / 17) : d < 75 ? lerp3(C.sea, C.deep, smooth(20, 75, d)) : C.deep;
          const vary = 1 + nz * 0.06 * (1 - smooth(40, 90, d));
          si.data[o] = col[0] * vary; si.data[o + 1] = col[1] * vary; si.data[o + 2] = col[2] * vary; si.data[o + 3] = 255;
        } else { si.data[o] = C.shallow[0]; si.data[o + 1] = C.shallow[1]; si.data[o + 2] = C.shallow[2]; si.data[o + 3] = 255; }
        // land: blend the biomes, then light it
        const h = height[k];
        const grass = lerp3(C.grass, C.grassDry, clamp01(0.45 + nz * 1.4));
        const floor = lerp3(C.forestFloor, C.forestFloor2, clamp01(0.5 + nz * 1.6));
        const hill = lerp3(C.hill, C.hill2, clamp01(0.5 + nz * 1.5));
        let rock = lerp3(C.rock, C.rock2, clamp01(0.5 + nz2 * 1.5));
        rock = lerp3(lerp3(hill, rock, smooth(0.32, 0.7, h)), C.snow, 0.35 * smooth(1.0, 1.25, h + nz * 0.1));
        let col = [0, 1, 2].map(q => grass[q] * wP[k] + floor[q] * wF[k] + hill[q] * wH[k] + rock[q] * wM[k]);
        if (c < 5) col = lerp3(col, C.sand, 1 - smooth(1.5, 5, c));
        const light = 1 + (0.56 + 0.66 * sh[k] - 1) * (1 - 0.45 * wM[k]) + nz2 * 0.04;
        li.data[o] = Math.min(255, col[0] * light); li.data[o + 1] = Math.min(255, col[1] * light); li.data[o + 2] = Math.min(255, col[2] * light); li.data[o + 3] = 255;
      }
      seaC.getContext('2d').putImageData(si, 0, 0); landC.getContext('2d').putImageData(li, 0, 0);
      return (T._img[key] = { sea: seaC, land: landC });
    },

    buildBase(g, v) {
      const T = v.terrain, pal = this.palette, W = g.canvas.width, H = g.canvas.height, k = v.dpr * v.ls, px = 1 / v.baseScale;
      const img = this.terrainImages(v), GW = T.gw * T.cell, GH = T.gh * T.cell;
      g.fillStyle = pal.deep; g.fillRect(0, 0, W, H);
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      v.lw(g);
      g.drawImage(img.sea, 0, 0, GW, GH);
      // waves: faint crests on open water
      const rng = mulberry(17);
      g.save(); v.lsc(g);
      g.strokeStyle = 'rgba(210,240,255,0.07)'; g.lineWidth = 1;
      for (let i = 0; i < 220; i++) { const x = rng() * v.W, y = rng() * v.H, l = 6 + rng() * 14; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2.2, x + l, y); g.stroke(); }
      // vignette
      const vg = g.createRadialGradient(v.W / 2, v.H / 2, Math.min(v.W, v.H) * 0.35, v.W / 2, v.H / 2, Math.hypot(v.W, v.H) * 0.62);
      vg.addColorStop(0, 'rgba(4,16,28,0)'); vg.addColorStop(1, 'rgba(4,16,28,0.55)');
      g.fillStyle = vg; g.fillRect(0, 0, v.W, v.H);
      g.restore();
      v.lw(g);
      // surf on the shore
      g.strokeStyle = 'rgba(235,250,250,0.55)'; g.lineWidth = 4.5 * px; g.stroke(v.coast);
      g.strokeStyle = 'rgba(235,250,250,0.18)'; g.lineWidth = 10 * px; g.stroke(v.coast);
      // the land itself, clipped to a crisp coastline
      g.save(); g.clip(v.island);
      g.drawImage(img.land, 0, 0, GW, GH);
      g.save(); v.lsc(g); g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.16; g.fillStyle = g.createPattern(grain(160, 5, 0.9), 'repeat'); g.fillRect(0, 0, v.W, v.H); g.restore();
      v.lw(g);
      // beach
      g.strokeStyle = pal.sand; g.lineWidth = 5 * px; g.stroke(v.coast);
      g.strokeStyle = rgba(pal.wetSand, 0.8); g.lineWidth = 1.6 * px; g.stroke(v.coast);
      this.drawFields(g, v, T);
      this.drawRoads(g, v, T);
      this.drawRivers(g, v, T);
      this.drawLakes(g, v, T);
      g.restore();
    },
    // trees, hills and peaks stand above the owner colors, so a realm's mountains stay grey and its forests green
    buildTop(g, v) { this.drawSprites(g, v, v.terrain); },
    drawFields(g, v, T) {
      const crops = this.palette.crops;
      g.save(); g.globalAlpha = 0.86;
      for (const f of T.fields) {
        const p = f.pts;
        g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
        g.fillStyle = crops[f.crop]; g.fill();
        // furrows along the long side
        g.save(); g.clip();
        g.strokeStyle = f.crop === 3 ? 'rgba(70,45,20,0.35)' : 'rgba(60,70,20,0.18)'; g.lineWidth = 0.45;
        const [a, b, c, d] = p;
        for (let s = 1; s < 5; s++) { const t = s / 5; g.beginPath(); g.moveTo(a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t); g.lineTo(b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t); g.stroke(); }
        g.restore();
        g.strokeStyle = 'rgba(55,75,30,0.5)'; g.lineWidth = 0.7; g.stroke();
      }
      g.restore();
    },
    drawRoads(g, v, T) {
      for (const r of T.roads) {
        smoothOpen(g, r.pts); g.strokeStyle = 'rgba(95,75,40,0.35)'; g.lineWidth = 2.6; g.stroke();
        smoothOpen(g, r.pts); g.strokeStyle = rgba(this.palette.road, 0.85); g.lineWidth = 1.4; g.stroke();
      }
    },
    drawRivers(g, v, T) {
      for (const r of T.rivers) {
        const p = r.pts;
        for (const [extra, col] of [[1.6, 'rgba(60,80,40,0.45)'], [0, this.palette.river], [-0.55, 'rgba(160,215,230,0.55)']]) {
          g.strokeStyle = col;
          for (let i = 0; i + 1 < p.length; i++) {
            g.lineWidth = Math.max(0.3, extra < 0 ? p[i][2] * 0.35 : p[i][2] + extra);
            g.beginPath(); g.moveTo(p[i][0], p[i][1]); g.lineTo(p[i + 1][0], p[i + 1][1]); g.stroke();
          }
        }
      }
    },
    drawLakes(g, v, T) {
      const pal = this.palette;
      for (const l of T.lakes) {
        smoothClosed(g, l.pts); g.strokeStyle = 'rgba(70,90,45,0.7)'; g.lineWidth = 3.4; g.stroke();
        smoothClosed(g, l.pts); g.strokeStyle = rgba(pal.sand, 0.75); g.lineWidth = 1.6; g.stroke();
        const rg = g.createRadialGradient(l.x - l.r * 0.2, l.y - l.r * 0.2, l.r * 0.1, l.x, l.y, l.r * 1.25);
        rg.addColorStop(0, pal.lake); rg.addColorStop(0.7, mix(pal.lake, pal.lakeEdge, 0.45)); rg.addColorStop(1, pal.lakeEdge);
        smoothClosed(g, l.pts); g.fillStyle = rg; g.fill();
        g.save(); smoothClosed(g, l.pts); g.clip();
        g.strokeStyle = 'rgba(220,245,250,0.5)'; g.lineWidth = 0.9; smoothClosed(g, l.pts); g.stroke();
        const r = mulberry(Math.round(l.x * 7 + l.y));
        g.strokeStyle = 'rgba(230,248,255,0.35)'; g.lineWidth = 0.6;
        for (let i = 0; i < 5; i++) { const x = l.x + (r() - 0.5) * l.r * 1.2, y = l.y + (r() - 0.5) * l.r * 0.9, w = 2 + r() * 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + w, y); g.stroke(); }
        g.restore();
      }
    },
    // trees, hills and peaks, back to front
    drawSprites(g, v, T) {
      const items = [];
      for (const t of T.trees) items.push([v.lpt(t[0], t[1])[1], 0, t]);
      for (const h of T.hills) items.push([v.lpt(h[0], h[1])[1], 1, h]);
      for (const p of T.peaks) items.push([v.lpt(p[0], p[1])[1], 2, p]);
      items.sort((a, b) => a[0] - b[0]);
      const pal = this.palette;
      for (const [, kind, d] of items) {
        v.lat(g, d[0], d[1]);
        if (kind === 0) this.tree(g, d[2], d[3], d[4], pal);
        else if (kind === 1) this.hill(g, d[2], d[3]);
        else this.peak(g, d[2], d[3]);
      }
    },
    tree(g, r, conifer, s, pal) {
      g.fillStyle = 'rgba(18,30,8,0.32)'; ellipse(g, r * 0.55, r * 0.15, r * 1.05, r * 0.5); g.fill();
      if (conifer) {
        const h = r * 2.7, w = r * 0.95, c = mix(pal.conifer, pal.conifer2, s);
        g.fillStyle = c;
        g.beginPath(); g.moveTo(0, -h); g.lineTo(w, -h * 0.05); g.lineTo(-w, -h * 0.05); g.closePath(); g.fill();
        g.fillStyle = 'rgba(150,200,110,0.25)';
        g.beginPath(); g.moveTo(0, -h); g.lineTo(-w, -h * 0.05); g.lineTo(-w * 0.1, -h * 0.05); g.closePath(); g.fill();
        g.fillStyle = 'rgba(0,0,0,0.18)';
        g.beginPath(); g.moveTo(0, -h); g.lineTo(w, -h * 0.05); g.lineTo(w * 0.35, -h * 0.05); g.closePath(); g.fill();
      } else {
        const c = mix(pal.tree, pal.tree2, s);
        g.fillStyle = '#4A3520'; g.fillRect(-r * 0.12, -r * 0.6, r * 0.24, r * 0.6);
        g.fillStyle = shade(c, -0.25); ellipse(g, r * 0.12, -r * 0.95, r, r * 0.92); g.fill();
        g.fillStyle = c; ellipse(g, -r * 0.08, -r * 1.08, r * 0.86, r * 0.8); g.fill();
        g.fillStyle = rgba(pal.treeLight, 0.85); ellipse(g, -r * 0.32, -r * 1.36, r * 0.42, r * 0.36); g.fill();
      }
    },
    hill(g, h, s) {
      const w = h * (1.9 + s * 0.6);
      g.fillStyle = 'rgba(25,30,10,0.22)'; ellipse(g, w * 0.18, 0, w * 0.62, h * 0.22); g.fill();
      g.beginPath(); g.moveTo(-w / 2, 0); g.bezierCurveTo(-w * 0.32, -h * 1.05, w * 0.22, -h * 1.1, w / 2, 0); g.closePath();
      const gr = g.createLinearGradient(-w / 2, -h, w / 2, 0); gr.addColorStop(0, '#B4B878'); gr.addColorStop(0.5, '#93994F'); gr.addColorStop(1, '#6C7140');
      g.fillStyle = gr; g.fill();
      g.strokeStyle = 'rgba(60,55,25,0.35)'; g.lineWidth = 0.5; g.stroke();
    },
    peak(g, h, s) {
      const w = h * (1.05 + s * 0.45), ax = (s - 0.5) * w * 0.25, ay = -h;
      const L = [-w / 2, 0], Rt = [w / 2, 0], mid = [ax + w * 0.08, 0];
      // ridge line from the summit down the middle splits the lit face from the shadow face
      g.fillStyle = 'rgba(20,20,15,0.25)'; ellipse(g, w * 0.22, 0, w * 0.6, h * 0.12); g.fill();
      g.beginPath(); g.moveTo(L[0], 0); g.lineTo(ax - w * 0.2, ay + h * 0.42); g.lineTo(ax - w * 0.09, ay + h * 0.3); g.lineTo(ax, ay); g.lineTo(mid[0] + w * 0.04, h * -0.45); g.lineTo(mid[0], 0); g.closePath();
      g.fillStyle = '#B9B1A2'; g.fill();
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + w * 0.16, ay + h * 0.28); g.lineTo(ax + w * 0.26, ay + h * 0.36); g.lineTo(Rt[0], 0); g.lineTo(mid[0], 0); g.lineTo(mid[0] + w * 0.04, -h * 0.45); g.closePath();
      g.fillStyle = '#6F685E'; g.fill();
      // snow cap
      const sy = ay + h * (0.34 + s * 0.08);
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax - w * 0.15, sy - h * 0.02); g.lineTo(ax - w * 0.08, sy - h * 0.08); g.lineTo(ax - w * 0.02, sy + h * 0.02); g.lineTo(ax + w * 0.03, sy - h * 0.06); g.lineTo(ax + w * 0.0, ay + h * 0.12); g.closePath();
      g.fillStyle = '#F6F8FA'; g.fill();
      g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + w * 0.0, ay + h * 0.12); g.lineTo(ax + w * 0.05, sy - h * 0.04); g.lineTo(ax + w * 0.12, sy + h * 0.0); g.lineTo(ax + w * 0.17, ay + h * 0.28); g.closePath();
      g.fillStyle = '#C3CEDA'; g.fill();
      g.beginPath(); g.moveTo(L[0], 0); g.lineTo(ax - w * 0.2, ay + h * 0.42); g.lineTo(ax - w * 0.09, ay + h * 0.3); g.lineTo(ax, ay); g.lineTo(ax + w * 0.16, ay + h * 0.28); g.lineTo(ax + w * 0.26, ay + h * 0.36); g.lineTo(Rt[0], 0);
      g.strokeStyle = 'rgba(40,35,28,0.45)'; g.lineWidth = Math.max(0.35, h * 0.035); g.stroke();
    },

    // ─────────── every frame ───────────
    drawWater(ctx, v) {
      const ph = (v.rt / 3200) % 1;
      ctx.strokeStyle = `rgba(240,252,252,${0.22 * (1 - ph)})`; ctx.lineWidth = (5 + ph * 16) * v.px; ctx.stroke(v.coast);
      const T = v.terrain;
      for (const [x, y, dir, s] of T.ships) {
        const [X, Y] = v.toScreen(x, y);
        if (X < -30 || Y < -30 || X > v.W + 30 || Y > v.H + 30) continue;
        const bob = Math.sin(v.rt / 900 + s * 9) * 0.5;
        v.at(ctx, X, Y + bob, v.scale);
        ctx.scale(dir, 1);
        this.ship(ctx, v.rt, s);
      }
    },
    ship(ctx, t, s) {
      ctx.strokeStyle = 'rgba(235,250,255,0.45)'; ctx.lineWidth = 0.7;
      for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.moveTo(-6 - i * 3.2, 0.6 + i * 0.5); ctx.lineTo(-6 - i * 4.8, 0.6 + i * 1.1); ctx.stroke(); ctx.beginPath(); ctx.moveTo(-6 - i * 3.2, 0.6 - i * 0.2); ctx.lineTo(-6 - i * 4.8, 0.2 - i * 0.6); ctx.stroke(); }
      ctx.fillStyle = 'rgba(5,20,35,0.35)'; ellipse(ctx, 0, 1.2, 8, 1.6); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-7, -1.2); ctx.lineTo(7.5, -1.6); ctx.lineTo(5.5, 1.4); ctx.lineTo(-5.5, 1.4); ctx.closePath();
      ctx.fillStyle = '#6B4628'; ctx.fill(); ctx.strokeStyle = 'rgba(30,18,8,0.6)'; ctx.lineWidth = 0.4; ctx.stroke();
      ctx.strokeStyle = '#4A3018'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(0, -1.4); ctx.lineTo(0, -12); ctx.stroke();
      const w = Math.sin(t / 700 + s * 5) * 0.4;
      ctx.beginPath(); ctx.moveTo(-4.2, -11); ctx.quadraticCurveTo(0, -11.6, 4.2, -11); ctx.quadraticCurveTo(4.8 + w, -6.5, 4.2, -3); ctx.quadraticCurveTo(0, -2.4, -4.2, -3); ctx.quadraticCurveTo(-3.6 + w, -7, -4.2, -11); ctx.closePath();
      ctx.fillStyle = '#F1E7CF'; ctx.fill(); ctx.strokeStyle = 'rgba(60,45,25,0.5)'; ctx.stroke();
      ctx.fillStyle = s < 0.5 ? 'rgba(170,40,40,0.75)' : 'rgba(40,70,140,0.7)'; ctx.fillRect(-4.1, -8, 8.4, 1.6);
    },
    paintOwner(ctx, v, i, p) {
      if (p < 0) return;
      ctx.fillStyle = rgba(v.s.players[p].color, this.ownerAlpha); ctx.fill(v.paths[i]);
    },
    // a lighter wash over the trees and peaks too, so a forested realm still reads as owned
    paintOwnerOver(ctx, v, i, p) {
      if (p < 0) return;
      ctx.fillStyle = rgba(v.s.players[p].color, this.ownerAlphaOver); ctx.fill(v.paths[i]);
    },
    // each realm gets a bright band inside its outer edge, like a strategy map
    realmEdges(v) {
      const key = v.view.own.join(',');
      if (this._edgeKey === key && this._edgeMap === v.s.map) return this._edges;
      const map = v.s.map, own = v.view.own;
      const edges = map.terr.map(() => null);
      map.terr.forEach((t, i) => {
        if (own[i] < 0) return;
        const p = new Path2D();
        for (const seg of t.coast) seg.forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y)));
        map.borders.forEach(b => {
          if (b.a !== i && b.b !== i) return;
          if (own[b.a] === own[b.b]) return;
          b.pts.forEach(([x, y], k) => (k ? p.lineTo(x, y) : p.moveTo(x, y)));
        });
        edges[i] = p;
      });
      this._edgeKey = key; this._edgeMap = map; this._edges = edges;
      return edges;
    },
    drawBorders(ctx, v) {
      const px = v.px, own = v.view.own, edges = this.realmEdges(v);
      v.s.map.terr.forEach((t, i) => {
        if (own[i] < 0 || !edges[i] || !v.paints(i)) return;
        const c = v.s.players[own[i]].color;
        ctx.save(); ctx.clip(v.paths[i]);
        ctx.strokeStyle = rgba(c, 0.3); ctx.lineWidth = 15 * px; ctx.stroke(edges[i]);
        ctx.strokeStyle = rgba(c, 0.95); ctx.lineWidth = 5.5 * px; ctx.stroke(edges[i]);
        ctx.restore();
      });
      v.s.map.borders.forEach((b, i) => {
        if (!v.paints(b.a) && !v.paints(b.b)) return;
        const oa = own[b.a], ob = own[b.b];
        if (oa !== ob) { ctx.strokeStyle = 'rgba(28,20,10,0.75)'; ctx.lineWidth = 1.3 * px; ctx.setLineDash([]); }
        else if (oa >= 0) { ctx.strokeStyle = 'rgba(255,250,235,0.35)'; ctx.lineWidth = 1 * px; ctx.setLineDash([3 * px, 3 * px]); }
        else { ctx.strokeStyle = 'rgba(55,40,20,0.45)'; ctx.lineWidth = 1 * px; ctx.setLineDash([3.5 * px, 3 * px]); }
        ctx.stroke(v.borderPaths[i]);
      });
      ctx.setLineDash([]);
    },

    // a territory's town (walls and towers by fort level, a castle for a capital) and the army camped before it
    drawSite(ctx, v, site) {
      const { x, y, R, own, n, isCap, t, pk } = site;
      const ut = R / 11 * 0.82, ua = R / 11 * 1.1, P = own >= 0 ? v.s.players[own] : null;
      const showArmy = n > 0 && (own >= 0 || v.detail);
      ctx.save(); ctx.translate(x, y); ctx.scale(pk, pk);
      // the town stands behind; an army camps in front of it, rank behind rank, so a deep army pushes the town back
      const F = showArmy ? formation(n) : null, depth = F ? F.depth * ua * F.sc : 0;
      const feet = 0.6 * R + depth * 0.3, ty = showArmy ? -0.42 * R - depth * 0.62 : 0.15 * R;
      ctx.save(); ctx.translate(0, ty);
      const topY = this.town(ctx, v, site, ut, P, t.rich) + ty;
      ctx.restore();
      // a gold mine shows the three gold it pays
      if (t.rich) coinsS(ctx, 11.5 * ut, ty - 9.5 * ut, Math.max(3.4, R * 0.27), 3);
      if (isCap) { const cs = Math.max(5.5, R * 0.42); crownS(ctx, 0, topY - cs * 0.8, cs); }
      let bottom = ty + 3 * ut;
      if (showArmy) {
        const col = P ? P.color : '#8E8268', dark = P ? P.dark : '#5A4F3A';
        ctx.save(); ctx.translate(0, feet);
        this.drawArmy(ctx, v, n, ua, col, dark, { banner: !!P, rim: P ? undefined : 'rgba(240,230,205,0.7)', seed: site.i });
        ctx.restore();
        bottom = feet + 2.5 * ua;
      }
      // a player sees the fort level as that many turrets, drawn over the army so it is never hidden
      if (v.detail && site.fort) turrets(ctx, -12.5 * ut, ty - 1.5 * ut, Math.max(4, R * 0.32), Math.min(3, site.fort));
      ctx.restore();
      site.bottom = bottom;
    },
    // the town (drawTown) with its gold mine in front when it has one, stamped from the sprite cache when the theme
    // gives the town's box. Returns the y of the town's highest point, in px.
    town(ctx, v, site, u, P, withMine) {
      const draw = (g, uu, vv) => { const top = this.drawTown(g, vv, site, uu, P); if (withMine) mine(g, 11.5 * uu, -0.3 * uu, uu * 0.9); return top; };
      if (!this.townBox) return draw(ctx, u, v);
      const key = [this.id, 'town', mapId(v.s.map), site.i, Math.min(3, site.fort || 0), site.isCap ? 1 : 0, P ? P.color + P.dark : '-', site.n > 0 ? 1 : 0, withMine ? 1 : 0].join('|');
      ctx.scale(u, u);
      // drawn still: the pennants on a stamped town don't wave (the army's banner does)
      const top = stamp(ctx, key, this.townBox, g => draw(g, 1, Object.create(v, { rt: { value: 0 } })));
      ctx.scale(1 / u, 1 / u);
      return top * u;
    },
    // the box around a town and its mine drawn at u = 1 (towers, houses, pennant, mine and their shadows)
    townBox: [-18, -22, 38, 28],
    // one soldier, and the box around it at u = 1 (spear tip to shadow, shield to hand)
    figure(ctx, u, col, dark, opt) { soldier(ctx, u, col, dark, opt); },
    figureBox: [-5.2, -16.2, 9.6, 18],
    // n soldiers in formation (see formation()), the front rank's feet on the origin, figures u units large;
    // opt: banner (a standard-bearer at the left), rim (shield rim color), bob(i) (lift figure i, for marching).
    // Returns the half width and the y of the back rank, in px.
    drawArmy(ctx, v, n, u, col, dark, opt) {
      opt = opt || {};
      const F = formation(n), s = u * F.sc;
      let half = F.half * s + 3 * s;
      if (opt.banner && n > 0) {
        const bu = u * Math.max(0.75, F.sc), bx = -F.half * s - 3.4 * bu;
        ctx.save(); ctx.translate(bx, -1.2 * bu); bannerS(ctx, bu, col, dark, v.rt, 20, 10); ctx.restore();
        half = Math.max(half, -bx + 1);
      }
      // every figure of an army looks the same: draw it once, stamp it per soldier
      const fb = this.figureBox, key = fb && [this.id, 'fig', col, dark, opt.rim || '', opt.noSpear ? 1 : 0].join('|');
      const one = g => this.figure(g, 1, col, dark, opt);
      if (fb && !opt.bob && n > 0) {
        // standing still, the whole army is one bitmap too (its soldiers stamped into it): one copy a frame
        if (F.boxOf !== fb) { F.box = armyBox(F, fb); F.boxOf = fb; }
        ctx.scale(s, s);
        stamp(ctx, key + '|' + n, F.box, g => F.pts.forEach(([x, y, r]) => { const k = 1 - 0.035 * r; g.save(); g.translate(x, y); g.scale(k, k); stamp(g, key, fb, one); g.restore(); }));
        ctx.scale(1 / s, 1 / s);
        return { half, top: -F.depth * s - 13 * s };
      }
      F.pts.forEach(([x, y, r], i) => {
        ctx.save(); ctx.translate(x * s, y * s - (opt.bob ? opt.bob(i) : 0));
        const fu = s * (1 - 0.035 * r);
        if (fb) { ctx.scale(fu, fu); stamp(ctx, key, fb, one); } else this.figure(ctx, fu, col, dark, opt);
        ctx.restore();
      });
      return { half, top: -F.depth * s - 13 * s };
    },
    // returns the y of the town's highest point (for the capital's crown)
    drawTown(ctx, v, site, u, P) {
      const fort = Math.min(3, site.fort || 0), cap = site.isCap, rt = v.rt;
      const T = v.terrain, sd = T ? T.sites[site.i].seed : site.i * 7919;
      const r = mulberry(sd), roofs = ['#A65A3C', '#9A4E34', '#B9925A', '#8C5A3A'], walls = ['#E9DCBC', '#E2D1AC', '#D9C7A2'];
      const flagCol = P ? P.color : null;
      let topY = -6 * u;
      // houses behind and beside
      const spots = cap || fort >= 3 ? [[-7, -0.5], [7, -1]] : [[-4.6, -1.2], [4.4, -0.4], [0.2, -3.6]];
      const houses = spots.map(([hx, hy]) => [hx + (r() - 0.5) * 1.6, hy + (r() - 0.5), 4.6 + r() * 1.6, roofs[Math.floor(r() * roofs.length)], walls[Math.floor(r() * walls.length)]]).sort((a, b) => a[1] - b[1]);
      if (cap) {
        // the castle: a keep between two roofed towers in the ruler's colors
        const roof = P ? P.dark : '#6E5A44';
        tower(ctx, -5.2 * u, -1.6 * u, u, 3.6, 8, roof);
        tower(ctx, 5.2 * u, -1.6 * u, u, 3.6, 8, roof);
        const kt = tower(ctx, 0, -0.6 * u, u, 6.4, 10.5 + fort * 0.8, null);
        if (flagCol) pennant(ctx, 0, kt, u, flagCol, rt);
        topY = kt - 4.5 * u;
        for (const h of houses) house(ctx, h[0] * u * 1.25, h[1] * u + 1.2 * u, u, h[2] * 0.9, h[3], h[4]);
      } else {
        if (fort >= 3) { const kt = tower(ctx, 0, -1 * u, u, 5.6, 11, null); topY = kt; if (flagCol) { pennant(ctx, 0, kt, u, flagCol, rt); topY = kt - 4.5 * u; } }
        for (const h of houses) house(ctx, h[0] * u, h[1] * u, u, h[2], h[3], h[4]);
        if (fort < 3 && flagCol && site.n <= 0) { pennant(ctx, 0.2 * u, -9.6 * u, u, flagCol, rt); topY = -14 * u; }
      }
      // walls in front, higher with each fort level
      if (fort >= 1) {
        const wh = 2.4 + fort * 0.9, half = cap ? 9.5 : 8.5;
        if (fort === 1 && !cap) tower(ctx, -half * u, 2.2 * u, u, 3.2, 7.5, null);
        else wallRun(ctx, -half * u, half * u, 2.2 * u, u, wh, true);
        if (fort >= 2 || cap) { tower(ctx, -half * u, 2.6 * u, u, 3.4, wh + 3.2, null); tower(ctx, half * u, 2.6 * u, u, 3.4, wh + 3.2, null); }
      }
      return topY;
    },
    drawLetter(ctx, v, x, y, color, a) {
      const px = v.px;
      ctx.globalAlpha = a;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-(v.rot || 0));
      ctx.fillStyle = 'rgba(10,8,4,0.4)'; roundRect(ctx, -8 * px, -4.5 * px, 16 * px, 11 * px, 1.5 * px); ctx.fill();
      ctx.fillStyle = '#F2E4C2'; roundRect(ctx, -8 * px, -6 * px, 16 * px, 11 * px, 1.5 * px); ctx.fill();
      ctx.strokeStyle = 'rgba(90,65,30,0.8)'; ctx.lineWidth = 0.9 * px; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-8 * px, -6 * px); ctx.lineTo(0, 0.5 * px); ctx.lineTo(8 * px, -6 * px); ctx.stroke();
      ctx.fillStyle = '#A8231E'; ctx.beginPath(); ctx.arc(0, 0.5 * px, 3 * px, 0, TAU); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 1 * px; ctx.stroke();
      ctx.restore();
      ctx.globalAlpha = 1;
    },
    drawThinking(ctx, v, x, y, p, R) {
      const yy = y - R * 1.9 - 18;
      ctx.fillStyle = 'rgba(10,8,4,0.4)'; roundRect(ctx, x - 20, yy - 8, 40, 20, 5); ctx.fill();
      ctx.fillStyle = '#F2E4C2'; roundRect(ctx, x - 20, yy - 10, 40, 20, 5); ctx.fill();
      ctx.strokeStyle = p.color; ctx.lineWidth = 1.8; ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const a = 0.3 + 0.7 * Math.max(0, Math.sin(v.rt / 160 - k * 0.9));
        ctx.fillStyle = `rgba(60,40,20,${a})`; ctx.beginPath(); ctx.arc(x - 9 + k * 9, yy, 2.5, 0, TAU); ctx.fill();
      }
    },
    drawArrow(ctx, v, a, k, planned) {
      const px = v.px, c = v.curve(a.from, a.to, a.bend);
      const steps = 28, end = Math.max(2, Math.floor(steps * k * 0.84));
      const pts = [];
      for (let i = 0; i <= end; i++) pts.push(v.curvePt(c, (i / steps) * 0.84 + 0.08));
      const col = planned ? '#FFF6DD' : a.color;
      const trace = (w, s, dash) => { ctx.strokeStyle = s; ctx.lineWidth = w * px; ctx.setLineDash(dash || []); ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke(); };
      const dash = planned ? [9 * px, 6 * px] : a.attack ? null : [9 * px, 6 * px];
      if (planned) ctx.lineDashOffset = -performance.now() / 30 * px;
      trace(11, 'rgba(20,12,4,0.6)', dash);
      trace(7, col, dash);
      if (!dash) trace(2.2, 'rgba(255,255,255,0.35)');
      ctx.setLineDash([]);
      const [hx, hy] = pts[pts.length - 1], [bx, by] = pts[Math.max(0, pts.length - 3)];
      ctx.save(); ctx.translate(hx, hy); ctx.rotate(Math.atan2(hy - by, hx - bx));
      const head = s => { ctx.beginPath(); ctx.moveTo(14 * s * px, 0); ctx.lineTo(-9 * s * px, -12 * s * px); ctx.lineTo(-5 * s * px, 0); ctx.lineTo(-9 * s * px, 12 * s * px); ctx.closePath(); };
      head(1.12); ctx.fillStyle = 'rgba(20,12,4,0.65)'; ctx.fill();
      head(0.92); ctx.fillStyle = col; ctx.fill();
      ctx.restore();
      // the soldiers sent, standing on the arrow
      if (k > 0.6 && a.troops) {
        const [mx, my] = v.curvePt(c, 0.5), [X, Y] = v.toScreen(mx, my), u = (v.W < 500 ? 0.8 : 0.95) * Math.max(0.85, Math.min(1.3, v.R / 13));
        v.st(ctx);
        const F = formation(a.troops), hw = F.half * u * F.sc + 4 * u * F.sc;
        ctx.fillStyle = 'rgba(15,10,4,0.42)'; ellipse(ctx, X, Y + 5 * u, hw + 3, (F.depth * u * F.sc) * 0.5 + 4.5 * u); ctx.fill();
        ctx.save(); ctx.translate(X, Y + 5 * u);
        this.drawArmy(ctx, v, a.troops, u, a.color, shade(a.color, -0.4), { rim: planned ? '#FFF6DD' : undefined });
        ctx.restore();
      }
    },
    drawAlliance(ctx, v, a, b) {
      const px = v.px, terr = v.s.map.terr;
      const ca = terr[a.capital].c, cb = terr[b.capital].c;
      const mx = (ca[0] + cb[0]) / 2, my = (ca[1] + cb[1]) / 2 - Math.hypot(cb[0] - ca[0], cb[1] - ca[1]) * 0.15;
      const lg = ctx.createLinearGradient(ca[0], ca[1], cb[0], cb[1]); lg.addColorStop(0, a.color); lg.addColorStop(1, b.color);
      ctx.beginPath(); ctx.moveTo(ca[0], ca[1]); ctx.quadraticCurveTo(mx, my, cb[0], cb[1]);
      ctx.strokeStyle = 'rgba(20,12,4,0.5)'; ctx.lineWidth = 5.5 * px; ctx.stroke();
      ctx.strokeStyle = lg; ctx.lineWidth = 3 * px; ctx.setLineDash([6 * px, 4 * px]); ctx.lineDashOffset = -v.rt / 60 * px; ctx.stroke();
      ctx.setLineDash([]);
      const x = mx * 0.5 + (ca[0] + cb[0]) / 4, y = my * 0.5 + (ca[1] + cb[1]) / 4;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-(v.rot || 0));
      ctx.fillStyle = 'rgba(10,8,4,0.45)'; ctx.beginPath(); ctx.arc(0, 1.2 * px, 10 * px, 0, TAU); ctx.fill();
      ctx.fillStyle = '#3A2A18'; ctx.beginPath(); ctx.arc(0, 0, 10 * px, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#E8C46A'; ctx.lineWidth = 1.5 * px; ctx.stroke();
      ctx.rotate(-0.5); MapThemes.util.chainLinks(ctx, 10 * px, '#F2D58A');
      ctx.restore();
    },

    fx: {
      // soldiers marching along the order, under their banner, kicking up dust
      march(ctx, v, f, k) {
        const c = v.curve(f.from, f.to, f.bend), u = v.R / 11 * 0.85, dark = shade(f.color, -0.4);
        const tt = easeIO(Math.max(0, Math.min(1, k * 1.15)));
        const [wx, wy] = v.curvePt(c, 0.08 + tt * 0.84), [X, Y] = v.toScreen(wx, wy);
        if (tt > 0.02 && tt < 0.98) for (let d = 1; d <= 3; d++) {
          const [dx, dy] = v.toScreen(...v.curvePt(c, Math.max(0.05, 0.08 + tt * 0.84 - d * 0.035)));
          v.st(ctx); ctx.fillStyle = `rgba(190,165,120,${0.24 * (1 - d / 4) * (1 - k)})`; ellipse(ctx, dx, dy + 1, (4 + d * 2.2) * u, (2 + d * 1.2) * u); ctx.fill();
        }
        // every soldier sent marches, stepping out of time with its neighbors
        v.at(ctx, X, Y);
        this.drawArmy(ctx, v, f.troops, u, f.color, dark, { banner: true, bob: i => Math.abs(Math.sin(v.rt / 90 + i * 1.7)) * 1.1 * u });
      },
      // the clash: a burst of dust and sparks; a storming of a capital adds fire and smoke
      burst(ctx, v, f, k) {
        const [X, Y] = v.toScreen(f.x, f.y), s = Math.max(0.7, v.scale), e = ease(k);
        v.st(ctx);
        for (let i = 0; i < (f.big ? 10 : 6); i++) {
          const a = i / (f.big ? 10 : 6) * TAU + f.parts[i % f.parts.length][2] * 2, d = (12 + 26 * e) * s * (f.big ? 1.4 : 1);
          ctx.fillStyle = `rgba(150,130,100,${0.45 * (1 - k)})`; ellipse(ctx, X + Math.cos(a) * d * 0.6, Y + Math.sin(a) * d * 0.4 - e * 6, (7 + 12 * e) * s, (5 + 8 * e) * s); ctx.fill();
        }
        for (const [vx, vy, r] of f.parts) {
          const x = X + vx * e * s * 0.9, y = Y + vy * e * s * 0.7 + k * k * 18;
          ctx.strokeStyle = r < 0.5 ? `rgba(255,236,170,${1 - k})` : rgba(f.color, 1 - k); ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - vx * 0.08 * s, y - vy * 0.08 * s); ctx.stroke();
        }
        if (f.big) {
          for (let i = 0; i < 7; i++) {
            const q = (k * 1.4 + i / 7) % 1, x = X + Math.sin(i * 2.3) * 10 * s, y = Y - q * 60 * s;
            ctx.fillStyle = q < 0.35 ? `rgba(255,${140 + i * 12},40,${0.75 * (1 - q) * (1 - k)})` : `rgba(70,62,55,${0.5 * (1 - q) * (1 - k)})`;
            ellipse(ctx, x, y, (6 + q * 14) * s, (6 + q * 14) * s); ctx.fill();
          }
        }
        if (k < 0.45) {
          // crossed swords
          const a = k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.35, sz = (f.big ? 15 : 11) * Math.max(1, s * 0.9);
          ctx.globalAlpha = a; ctx.save(); ctx.translate(X, Y - 4);
          for (const dir of [-1, 1]) {
            ctx.save(); ctx.rotate(dir * 0.75);
            ctx.fillStyle = 'rgba(15,10,5,0.6)'; ctx.fillRect(-1.8, -sz - 1, 3.6, sz * 1.6 + 2);
            ctx.fillStyle = '#E9EEF2'; ctx.beginPath(); ctx.moveTo(0, -sz); ctx.lineTo(1.4, -sz + 2.5); ctx.lineTo(1.4, sz * 0.35); ctx.lineTo(-1.4, sz * 0.35); ctx.lineTo(-1.4, -sz + 2.5); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#C9A04A'; ctx.fillRect(-3.6, sz * 0.35, 7.2, 1.8); ctx.fillStyle = '#5A3A1E'; ctx.fillRect(-1, sz * 0.35 + 1.8, 2, sz * 0.3);
            ctx.restore();
          }
          ctx.restore(); ctx.globalAlpha = 1;
        }
      },
      // a raven carries the sealed letter
      env(ctx, v, f, k) {
        const c = v.curve(f.from, f.to, 0.25), tt = easeIO(k);
        for (let i = 1; i <= 7; i++) {
          const [x, y] = v.toScreen(...v.curvePt(c, Math.max(0, tt - i * 0.03)));
          v.st(ctx); ctx.fillStyle = rgba(f.color, 0.45 * (1 - i / 8)); ctx.beginPath(); ctx.arc(x, y, 2.2 - i * 0.2, 0, TAU); ctx.fill();
        }
        const [wx, wy] = v.curvePt(c, tt), [ax, ay] = v.curvePt(c, Math.min(1, tt + 0.02));
        const [X, Y] = v.toScreen(wx, wy), [X2] = v.toScreen(ax, ay);
        const s = (v.W < 500 ? 0.85 : 1.1) * (1 + 0.2 * Math.sin(k * Math.PI));
        v.at(ctx, X, Y, s);
        if (X2 < X) ctx.scale(-1, 1);
        const flap = Math.sin(v.rt / 55);
        ctx.fillStyle = 'rgba(10,8,4,0.25)'; ellipse(ctx, 0, 14, 7, 2); ctx.fill();
        ctx.fillStyle = '#1C1A20';
        ctx.beginPath(); ctx.moveTo(-1, -1); ctx.quadraticCurveTo(-5, -9 * flap - 2, -12, -7 * flap - 1); ctx.quadraticCurveTo(-6, -1, -1, 2); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ellipse(ctx, 0, 0, 7, 3.2); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(-11, -2); ctx.lineTo(-11, 2.5); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.arc(6, -1.6, 2.6, 0, TAU); ctx.fill();
        ctx.fillStyle = '#C9A04A'; ctx.beginPath(); ctx.moveTo(8.2, -2.2); ctx.lineTo(11.5, -1.2); ctx.lineTo(8.2, -0.4); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(1, -1); ctx.quadraticCurveTo(3, -9 * flap - 2, 9, -8 * flap - 1); ctx.quadraticCurveTo(5, -1, 1, 1.5); ctx.closePath(); ctx.fillStyle = '#2C2A33'; ctx.fill();
        ctx.fillStyle = '#F2E4C2'; ctx.fillRect(-2.5, 2.4, 5.5, 4); ctx.fillStyle = '#A8231E'; ctx.beginPath(); ctx.arc(0.3, 4.4, 1.4, 0, TAU); ctx.fill();
      },
    },

    legendIcon(ctx, kind, s) {
      const c = s / 2;
      if (kind === 'army') { ctx.save(); ctx.translate(c + s * 0.06, s * 0.9); this.drawArmy(ctx, { rt: 0 }, 3, s / 21, '#3E8BFF', '#1F4FA8'); ctx.restore(); }
      else if (kind === 'capital') crown(ctx, c, c, s * 0.42);
      else if (kind === 'mine') coins(ctx, c, c, s * 0.25, 3);
      else if (kind === 'militia') { ctx.save(); ctx.translate(c + s * 0.06, s * 0.9); this.drawArmy(ctx, { rt: 0 }, 2, s / 19, '#8E8268', '#5A4F3A', { rim: 'rgba(240,230,205,0.7)' }); ctx.restore(); }
      else if (kind === 'fort') turrets(ctx, c, s * 0.82, s * 0.36, 2);
      else MapThemes.get('classic').legendIcon.call(this, ctx, kind, s);
    },
  });
  MapThemes.util.medieval = { soldier, banner, bannerS, house, tower, wallRun, pennant, mine, plaque, formation, coins, coinsS, crownS, turrets, SERIF };
})();
