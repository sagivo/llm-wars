/* LLM Wars — terrain. Turns the engine's island (territory polygons and their kind: plains, forest, hills,
 * mountains) into a believable landscape that any map theme can draw: a height field, coast distance,
 * smooth biome weights, lakes, rivers, roads, farmland, trees, hills and mountain peaks.
 *
 * Purely visual and deterministic: the same map always grows the same landscape, the engine never sees it,
 * and it runs without a DOM (test/terrain.test.mjs). Everything is in world units (the island is ~1000×660).
 */
(function (root, factory) {
  const T = factory();
  if (typeof module === 'object' && module.exports) module.exports = T;
  else root.Terrain = T;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const KINDS = ['plains', 'forest', 'hills', 'mountains'];
  const ELEV = { plains: 0.1, forest: 0.2, hills: 0.42, mountains: 0.86 };
  const CELL = 2;          // grid resolution in world units
  const SITE_CLEAR = 24;   // keep this much open ground around the spot where a territory's town and army stand

  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hashStr(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

  // seeded 2D gradient noise, roughly in [-1, 1]
  function makeNoise(seed) {
    const r = rng(seed), p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t; }
    const perm = new Uint8Array(512); for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const gx = new Float32Array(256), gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = r() * TAU; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const fade = t => t * t * t * (t * (t * 6 - 15) + 10);
    function n2(x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, X = xi & 255, Y = yi & 255;
      const h00 = perm[X + perm[Y]], h10 = perm[X + 1 + perm[Y]], h01 = perm[X + perm[Y + 1]], h11 = perm[X + 1 + perm[Y + 1]];
      const a = gx[h00] * xf + gy[h00] * yf, b = gx[h10] * (xf - 1) + gy[h10] * yf;
      const c = gx[h01] * xf + gy[h01] * (yf - 1), d = gx[h11] * (xf - 1) + gy[h11] * (yf - 1);
      const u = fade(xf), v = fade(yf);
      return (a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v) * 1.414;
    }
    function fbm(x, y, oct) { let s = 0, a = 0.5, f = 1, norm = 0; for (let o = 0; o < oct; o++) { s += a * n2(x * f, y * f); norm += a; a *= 0.5; f *= 2.03; } return s / norm; }
    // sharp crests for mountain ranges, in [0, 1]
    function ridge(x, y, oct) { let s = 0, a = 0.5, f = 1, norm = 0, w = 1; for (let o = 0; o < oct; o++) { let v = 1 - Math.abs(n2(x * f, y * f)); v *= v; v *= w; w = clamp01(v * 1.6); s += a * v; norm += a; a *= 0.5; f *= 2.07; } return s / norm; }
    return { n2, fbm, ridge };
  }

  // fill a polygon on the grid (cell centers inside it)
  function rasterPoly(pts, gw, gh, fn) {
    let y0 = Infinity, y1 = -Infinity;
    for (const p of pts) { if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1]; }
    const j0 = Math.max(0, Math.floor(y0 / CELL)), j1 = Math.min(gh - 1, Math.ceil(y1 / CELL));
    const xs = [];
    for (let j = j0; j <= j1; j++) {
      const y = (j + 0.5) * CELL;
      xs.length = 0;
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        if ((a[1] <= y) !== (b[1] <= y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil(xs[k] / CELL - 0.5)), i1 = Math.min(gw - 1, Math.floor(xs[k + 1] / CELL - 0.5));
        for (let i = i0; i <= i1; i++) fn(j * gw + i);
      }
    }
  }
  // exact Euclidean distance (in cells) from every cell to the nearest marked cell (Felzenszwalb & Huttenlocher)
  function edt(mask, w, h) {
    const INF = 1e20, n = Math.max(w, h), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
    const out = new Float32Array(w * h);
    for (let k = 0; k < w * h; k++) out[k] = mask[k] ? 0 : INF;
    const pass = (len, get, set) => {
      for (let q = 0; q < len; q++) f[q] = get(q);
      let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
      for (let q = 1; q < len; q++) {
        let s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
        while (s <= z[k]) { k--; s = ((f[q] + q * q) - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]); }
        k++; v[k] = q; z[k] = s; z[k + 1] = INF;
      }
      k = 0;
      for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; }
      for (let q = 0; q < len; q++) set(q, d[q]);
    };
    for (let i = 0; i < w; i++) pass(h, q => out[q * w + i], (q, val) => { out[q * w + i] = val; });
    for (let j = 0; j < h; j++) pass(w, q => out[j * w + q], (q, val) => { out[j * w + q] = val; });
    for (let k = 0; k < w * h; k++) out[k] = Math.sqrt(out[k]);
    return out;
  }
  // separable box blur, repeated: a cheap gaussian
  function blur(src, w, h, r, passes) {
    let a = Float32Array.from(src), b = new Float32Array(w * h);
    const norm = 1 / (2 * r + 1);
    for (let p = 0; p < passes; p++) {
      for (let j = 0; j < h; j++) {
        const o = j * w; let s = 0;
        for (let i = -r; i <= r; i++) s += a[o + Math.min(w - 1, Math.max(0, i))];
        for (let i = 0; i < w; i++) { b[o + i] = s * norm; s += a[o + Math.min(w - 1, i + r + 1)] - a[o + Math.max(0, i - r)]; }
      }
      for (let i = 0; i < w; i++) {
        let s = 0;
        for (let j = -r; j <= r; j++) s += b[Math.min(h - 1, Math.max(0, j)) * w + i];
        for (let j = 0; j < h; j++) { a[j * w + i] = s * norm; s += b[Math.min(h - 1, j + r + 1) * w + i] - b[Math.max(0, j - r) * w + i]; }
      }
    }
    return a;
  }
  // mark grid cells within rad of a polyline
  function stampLine(mask, gw, gh, pts, rad) {
    for (let k = 0; k + 1 < pts.length; k++) {
      const [x0, y0] = pts[k], [x1, y1] = pts[k + 1], len = Math.hypot(x1 - x0, y1 - y0), steps = Math.max(1, Math.ceil(len / 1));
      for (let s = 0; s <= steps; s++) {
        const x = x0 + (x1 - x0) * s / steps, y = y0 + (y1 - y0) * s / steps, rr = Math.ceil(rad / CELL);
        const ci = Math.floor(x / CELL), cj = Math.floor(y / CELL);
        for (let dj = -rr; dj <= rr; dj++) for (let di = -rr; di <= rr; di++) {
          const i = ci + di, j = cj + dj;
          if (i < 0 || j < 0 || i >= gw || j >= gh) continue;
          if (Math.hypot((i + 0.5) * CELL - x, (j + 0.5) * CELL - y) <= rad + CELL * 0.5) mask[j * gw + i] = 1;
        }
      }
    }
  }
  function chaikin(pts, iters) {
    for (let it = 0; it < iters; it++) {
      const out = [pts[0]];
      for (let k = 0; k + 1 < pts.length; k++) {
        const a = pts[k], b = pts[k + 1];
        out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
      }
      out.push(pts[pts.length - 1]);
      pts = out;
    }
    return pts;
  }

  function compute(map, seed) {
    const W = map.w || 1000, H = map.h || 660, terr = map.terr, N = terr.length;
    const gw = Math.ceil(W / CELL), gh = Math.ceil(H / CELL), n = gw * gh;
    const R = rng((seed >>> 0) ^ hashStr(terr.map(t => t.name).join('|')));
    const noise = makeNoise(Math.floor(R() * 4294967296));
    const idx = (x, y) => { const i = Math.floor(x / CELL), j = Math.floor(y / CELL); return i < 0 || j < 0 || i >= gw || j >= gh ? -1 : j * gw + i; };

    // which territory each cell belongs to (-1: sea)
    const tid = new Int16Array(n).fill(-1);
    terr.forEach((t, i) => rasterPoly(t.poly, gw, gh, k => { tid[k] = i; }));
    const land = new Uint8Array(n), sea = new Uint8Array(n), bnd = new Uint8Array(n), siteM = new Uint8Array(n);
    for (let k = 0; k < n; k++) { land[k] = tid[k] >= 0 ? 1 : 0; sea[k] = 1 - land[k]; }
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i, t = tid[k];
      if ((i > 0 && tid[k - 1] !== t) || (i < gw - 1 && tid[k + 1] !== t) || (j > 0 && tid[k - gw] !== t) || (j < gh - 1 && tid[k + gw] !== t)) bnd[k] = 1;
    }
    const sites = terr.map((t, i) => ({ t: i, x: t.c[0], y: t.c[1], seed: Math.floor(R() * 1e9) }));
    for (const s of sites) { const k = idx(s.x, s.y); if (k >= 0) siteM[k] = 1; }
    const toSea = edt(sea, gw, gh), toLand = edt(land, gw, gh), toEdge = edt(bnd, gw, gh), toSite = edt(siteM, gw, gh);
    const coast = new Float32Array(n), edge = new Float32Array(n), siteD = new Float32Array(n);
    for (let k = 0; k < n; k++) { coast[k] = land[k] ? toSea[k] * CELL : -toLand[k] * CELL; edge[k] = toEdge[k] * CELL; siteD[k] = toSite[k] * CELL; }

    // smooth biome weights (so forests fade into meadows instead of stopping at a border) and base elevation
    const weights = KINDS.map(kind => { const f = new Float32Array(n); for (let k = 0; k < n; k++) if (tid[k] >= 0 && terr[tid[k]].kind === kind) f[k] = 1; return blur(f, gw, gh, 5, 2); });
    for (let k = 0; k < n; k++) {
      let s = 0; for (const w of weights) s += w[k];
      if (s > 0.001) for (const w of weights) w[k] /= s; else weights[0][k] = 1;
    }
    const e0 = new Float32Array(n);
    for (let k = 0; k < n; k++) if (tid[k] >= 0) e0[k] = ELEV[terr[tid[k]].kind] || 0.15;
    const elev = blur(e0, gw, gh, 8, 3);
    const [wP, wF, wH, wM] = weights;
    const height = new Float32Array(n);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i, x = (i + 0.5) * CELL, y = (j + 0.5) * CELL, c = coast[k];
      if (c <= 0) { height[k] = Math.max(-1, c / 80); continue; }
      const ramp = smooth(0, 34, c);
      let h = elev[k] * (0.3 + 0.7 * ramp);
      h += noise.fbm(x / 95, y / 95, 4) * 0.07;
      h += wM[k] * Math.max(0, noise.ridge(x / 58, y / 58, 4) - 0.2) * 0.75 * ramp;
      h += wH[k] * (noise.fbm(x / 24 + 7, y / 24, 3) + 0.4) * 0.09 * ramp;
      h += noise.fbm(x / 8 + 3, y / 8, 2) * 0.012;
      height[k] = Math.max(0.004, h);
    }

    // lakes: where territories meet (the points farthest from every town), away from the coast. A border may run
    // through a lake, as real borders do.
    const water = new Uint8Array(n), lakes = [];
    const want = Math.max(1, Math.round(N / 6));
    const cand = [];
    for (let k = 0; k < n; k += 2) {
      if (tid[k] < 0 || coast[k] < 20) continue;
      const rr = Math.min(siteD[k] - SITE_CLEAR * 0.8, coast[k] - 9) / 1.25 * (1 - 0.35 * wM[k]);
      if (rr >= 9) cand.push([k, rr + R() * 2.5]);
    }
    cand.sort((a, b) => b[1] - a[1]);
    for (const [best, br] of cand) {
      if (lakes.length >= want) break;
      const cx = (best % gw + 0.5) * CELL, cy = (Math.floor(best / gw) + 0.5) * CELL;
      const r = Math.min(br, 13 + R() * 9);
      if (lakes.some(l => Math.hypot(l.x - cx, l.y - cy) < l.r + r + 70)) continue;
      const i = tid[best];
      const rot = R() * Math.PI, stretch = 0.72 + R() * 0.28, off = R() * 100, pts = [];
      for (let a = 0; a < 26; a++) {
        const ang = a / 26 * TAU, f = 1 + 0.2 * noise.n2(Math.cos(ang) * 1.4 + off, Math.sin(ang) * 1.4 + off);
        const lx = Math.cos(ang) * r * f, ly = Math.sin(ang) * r * f * stretch;
        pts.push([cx + lx * Math.cos(rot) - ly * Math.sin(rot), cy + lx * Math.sin(rot) + ly * Math.cos(rot)]);
      }
      let lvl = Infinity;
      rasterPoly(pts, gw, gh, k => { lvl = Math.min(lvl, height[k]); });
      rasterPoly(pts, gw, gh, k => { water[k] = 1; height[k] = Math.max(0.004, lvl - 0.01); });
      lakes.push({ t: i, x: cx, y: cy, r, pts });
    }

    // rivers: least-cost paths to the sea that avoid towns and high ground, from lakes and mountain springs
    const cg = 2, cw = Math.ceil(gw / cg), ch = Math.ceil(gh / cg), cn = cw * ch, CC = CELL * cg;
    const cost = new Float32Array(cn), dist = new Float32Array(cn).fill(Infinity), pred = new Int32Array(cn).fill(-1), cSea = new Uint8Array(cn);
    for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) {
      const c = j * cw + i, k = Math.min(gh - 1, j * cg + (cg >> 1)) * gw + Math.min(gw - 1, i * cg + (cg >> 1)), x = (i + 0.5) * CC, y = (j + 0.5) * CC;
      cSea[c] = tid[k] < 0 ? 1 : 0;
      cost[c] = 1 + 7 * Math.pow(clamp01(1 - siteD[k] / 42), 2) + 1.4 * (noise.fbm(x / 55, y / 55, 2) + 1) + height[k] * 3 + (edge[k] < 3 ? 0.6 : 0);
    }
    { // Dijkstra from the whole sea at once
      const heap = new Int32Array(cn * 8), hd = new Float32Array(cn * 8); let hn = 0;
      const push = (c, d) => { let i = hn++; heap[i] = c; hd[i] = d; while (i > 0) { const p = (i - 1) >> 1; if (hd[p] <= hd[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [hd[p], hd[i]] = [hd[i], hd[p]]; i = p; } };
      const pop = () => { const c = heap[0], d = hd[0]; hn--; heap[0] = heap[hn]; hd[0] = hd[hn]; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < hn && hd[l] < hd[m]) m = l; if (r < hn && hd[r] < hd[m]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; [hd[m], hd[i]] = [hd[i], hd[m]]; i = m; } return [c, d]; };
      for (let c = 0; c < cn; c++) if (cSea[c]) { const i = c % cw, j = (c - i) / cw; const coastal = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([di, dj]) => { const a = i + di, b = j + dj; return a >= 0 && b >= 0 && a < cw && b < ch && !cSea[b * cw + a]; }); if (coastal) { dist[c] = 0; push(c, 0); } }
      while (hn && hn < heap.length - 8) {
        const [c, d] = pop();
        if (d > dist[c]) continue;
        const i = c % cw, j = (c - i) / cw;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= cw || b >= ch) continue;
          const e = b * cw + a; if (cSea[e]) continue;
          const nd = d + cost[e] * (di && dj ? 1.414 : 1);
          if (nd < dist[e]) { dist[e] = nd; pred[e] = c; push(e, nd); }
        }
      }
    }
    const riverC = new Uint16Array(cn), rivers = []; // coarse cell -> 1 + index of the river running through it
    const sources = lakes.map(l => [l.x, l.y, true]);
    const springs = [];
    for (let k = 0; k < n; k += 3) if (tid[k] >= 0 && wM[k] > 0.6 && coast[k] > 40 && siteD[k] > 40) springs.push([k, height[k]]);
    springs.sort((a, b) => b[1] - a[1]);
    const wantRivers = Math.max(1, Math.min(3, Math.round(N / 9)));
    for (const [k] of springs) {
      if (sources.length >= wantRivers + lakes.length) break;
      const x = (k % gw + 0.5) * CELL, y = (Math.floor(k / gw) + 0.5) * CELL;
      if (sources.every(s => Math.hypot(s[0] - x, s[1] - y) > 140)) sources.push([x, y, false]);
    }
    const riverMask = new Uint8Array(n);
    for (const [sx, sy, fromLake] of sources) {
      if (rivers.length >= wantRivers + 1) break;
      let c = Math.min(ch - 1, Math.floor(sy / CC)) * cw + Math.min(cw - 1, Math.floor(sx / CC));
      if (dist[c] === Infinity) continue;
      const path = [];
      let joins = -1;
      while (c >= 0) {
        const i = c % cw, j = (c - i) / cw;
        path.push([(i + 0.5) * CC, (j + 0.5) * CC]);
        if (cSea[c]) break;
        if (riverC[c] && path.length > 1) { joins = riverC[c] - 1; break; }
        c = pred[c];
      }
      if (path.length < (fromLake ? 5 : 9)) continue;
      if (joins >= 0) {
        // a tributary ends exactly on the river it flows into
        let best = null, bd = Infinity;
        const L = path[path.length - 1];
        for (const q of rivers[joins].pts) { const d = (q[0] - L[0]) ** 2 + (q[1] - L[1]) ** 2; if (d < bd) { bd = d; best = q; } }
        path[path.length - 1] = [best[0], best[1]];
      } else {
        // run the mouth out to sea so it meets the coast cleanly; a river that can't reach open water is dropped
        const L = path[path.length - 1], P = path[path.length - 2], dx = L[0] - P[0], dy = L[1] - P[1], l = Math.hypot(dx, dy) || 1;
        let s = 1.5;
        const wet = q => { const k = idx(L[0] + dx / l * q, L[1] + dy / l * q); return k < 0 || tid[k] < 0; };
        while (s < 14 && !(wet(s * CC) && wet(s * CC - CC))) s += 0.5;
        if (!wet(s * CC)) continue;
        path.push([L[0] + dx / l * s * CC, L[1] + dy / l * s * CC]);
      }
      let pts = chaikin(path, 3);
      const off = R() * 100;
      let along = 0;
      pts = pts.map((p, k) => {
        if (k) along += Math.hypot(p[0] - pts[k - 1][0], p[1] - pts[k - 1][1]);
        const q = pts[Math.min(pts.length - 1, k + 1)], o = pts[Math.max(0, k - 1)], dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
        const m = noise.n2(along / 22 + off, off) * 3.2 * Math.min(1, k / 6, (pts.length - 1 - k) / 6);
        return [p[0] - dy / l * m, p[1] + dx / l * m];
      });
      const total = pts.length - 1;
      const out = pts.map((p, k) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10, Math.round((0.9 + 2 * (k / total)) * 100) / 100]);
      for (const p of path) { const cc = Math.min(ch - 1, Math.floor(p[1] / CC)) * cw + Math.min(cw - 1, Math.floor(p[0] / CC)); if (!riverC[cc]) riverC[cc] = rivers.length + 1; }
      stampLine(riverMask, gw, gh, pts, 2.2);
      rivers.push({ pts: out, lake: fromLake });
    }

    // roads: a network between neighboring towns (a spanning tree plus a few loops), crossing borders where they touch
    const links = map.borders.map(b => {
      const mid = b.pts[Math.floor(b.pts.length / 2)], A = terr[b.a].c, B = terr[b.b].c;
      return { a: b.a, b: b.b, mid, len: Math.hypot(A[0] - mid[0], A[1] - mid[1]) + Math.hypot(B[0] - mid[0], B[1] - mid[1]) };
    }).sort((x, y) => x.len - y.len);
    const parent = terr.map((_, i) => i), find = i => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    const roads = [], roadMask = new Uint8Array(n);
    for (const l of links) {
      const tree = find(l.a) !== find(l.b);
      if (!tree && R() > 0.22) continue;
      if ((terr[l.a].kind === 'mountains' || terr[l.b].kind === 'mountains') && !tree && R() < 0.7) continue;
      const A = terr[l.a].c, B = terr[l.b].c;
      let pts = chaikin([A, [(A[0] + l.mid[0]) / 2, (A[1] + l.mid[1]) / 2], l.mid, [(B[0] + l.mid[0]) / 2, (B[1] + l.mid[1]) / 2], B], 2);
      const off = R() * 100;
      pts = pts.map((p, k) => { const w = Math.sin(k / (pts.length - 1) * Math.PI) * 4; return [p[0] + noise.n2(k / 5 + off, 1) * w, p[1] + noise.n2(1, k / 5 + off) * w]; });
      if (pts.some(p => { const k = idx(p[0], p[1]); return k < 0 || water[k] || tid[k] < 0; })) continue;
      parent[find(l.a)] = find(l.b);
      stampLine(roadMask, gw, gh, pts, 1.2);
      roads.push({ a: l.a, b: l.b, pts: pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]) });
    }

    // farmland: a patchwork of strip fields around towns on open land
    const fields = [], fieldMask = new Uint8Array(n);
    for (const s of sites) {
      const k0 = idx(s.x, s.y); if (k0 < 0) continue;
      const open = wP[k0] + wH[k0] * 0.45 + wF[k0] * 0.12;
      if (open < 0.3) continue;
      const ang = R() * Math.PI, ca = Math.cos(ang), sa = Math.sin(ang), fw = 11 + R() * 4, fh = 6.5 + R() * 2.5;
      for (let v = -6; v <= 6; v++) for (let u = -4; u <= 4; u++) {
        const lx = u * fw, ly = v * fh, x = s.x + lx * ca - ly * sa, y = s.y + lx * sa + ly * ca, d = Math.hypot(x - s.x, y - s.y);
        if (d < 15 || d > 54) continue;
        const k = idx(x, y);
        if (k < 0 || tid[k] !== s.t || edge[k] < 4 || coast[k] < 5 || water[k] || riverMask[k]) continue;
        const local = wP[k] + wH[k] * 0.45 + wF[k] * 0.12;
        if (R() > open * local * (1.25 - d / 60)) continue;
        const half = (a, b) => [x + a * ca - b * sa, y + a * sa + b * ca];
        const j = () => (R() - 0.5) * 1.4, gx = fw / 2 - 0.7, gy = fh / 2 - 0.7;
        const pts = [half(-gx + j(), -gy + j()), half(gx + j(), -gy + j()), half(gx + j(), gy + j()), half(-gx + j(), gy + j())];
        if (pts.some(p => { const q = idx(p[0], p[1]); return q < 0 || tid[q] !== s.t || water[q] || edge[q] < 2.5; })) continue;
        rasterPoly(pts, gw, gh, q => { fieldMask[q] = 1; });
        fields.push({ t: s.t, pts: pts.map(p => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]), crop: Math.floor(R() * 5), ang });
      }
    }

    // what trees and peaks must keep clear of
    const obst = new Uint8Array(n);
    for (let k = 0; k < n; k++) obst[k] = water[k] | riverMask[k] | roadMask[k] | fieldMask[k];
    const obstD = edt(obst, gw, gh);
    for (let k = 0; k < n; k++) obstD[k] *= CELL;

    const trees = [];
    const TS = 4.6;
    for (let y = TS / 2; y < H; y += TS) for (let x = TS / 2; x < W; x += TS) {
      const px = x + (R() - 0.5) * TS * 0.9, py = y + (R() - 0.5) * TS * 0.9, k = idx(px, py);
      if (k < 0 || tid[k] < 0 || coast[k] < 3.5 || obstD[k] < 2.2) continue;
      const clear = smooth(SITE_CLEAR * 0.7 + CELL * 1.5, SITE_CLEAR * 1.35, siteD[k]);
      if (clear <= 0) continue;
      const clump = smooth(-0.3, 0.35, noise.fbm(px / 38, py / 38, 3));
      let d = wF[k] * (0.55 + 0.45 * clump) + wH[k] * 0.22 * clump + wP[k] * 0.07 * clump * clump + wM[k] * (height[k] < 0.5 ? 0.3 : 0.02) * clump;
      d *= clear * smooth(1, 6, edge[k] + 3);
      if (R() > d) continue;
      const conifer = wM[k] + wH[k] * 0.7 > 0.5 ? R() < 0.85 : R() < 0.12;
      trees.push([Math.round(px * 10) / 10, Math.round(py * 10) / 10, Math.round((conifer ? 2.6 + R() * 1.4 : 2.7 + R() * 1.9) * 10) / 10, conifer ? 1 : 0, Math.round(R() * 100) / 100]);
    }
    const peaks = [], hills = [];
    const PS = 14;
    for (let y = PS / 2; y < H; y += PS * 0.8) for (let x = PS / 2; x < W; x += PS) {
      const px = x + (R() - 0.5) * PS * 0.8, py = y + (R() - 0.5) * PS * 0.6, k = idx(px, py);
      if (k < 0 || tid[k] < 0 || coast[k] < 7 || obstD[k] < 5 || siteD[k] < SITE_CLEAR + 2) continue;
      if (wM[k] > 0.55 && height[k] > 0.32 && R() < 0.92) peaks.push([Math.round(px * 10) / 10, Math.round(py * 10) / 10, Math.round((9 + 13 * clamp01((height[k] - 0.32) / 0.55) + R() * 4) * 10) / 10, Math.round(R() * 100) / 100]);
      else if ((wH[k] > 0.5 || (wM[k] > 0.3 && wM[k] <= 0.55)) && R() < 0.6) hills.push([Math.round(px * 10) / 10, Math.round(py * 10) / 10, Math.round((5.5 + R() * 4 + wM[k] * 3) * 10) / 10, Math.round(R() * 100) / 100]);
    }

    // a few ships at sea, near enough to the island to be seen
    const ships = [];
    const [bx0, by0, bx1, by1] = map.bbox || [0, 0, W, H];
    for (let tries = 0; tries < 400 && ships.length < 3; tries++) {
      const x = bx0 - 40 + R() * (bx1 - bx0 + 80), y = by0 - 40 + R() * (by1 - by0 + 80), k = idx(x, y);
      if (k < 0 || coast[k] > -26 || coast[k] < -95) continue;
      if (ships.some(s => Math.hypot(s[0] - x, s[1] - y) < 220)) continue;
      ships.push([Math.round(x), Math.round(y), R() < 0.5 ? -1 : 1, Math.round(R() * 100) / 100]);
    }

    return {
      W, H, cell: CELL, gw, gh, idx, siteClear: SITE_CLEAR,
      tid, coast, edge, siteD, height, water, river: riverMask, road: roadMask, field: fieldMask,
      weights: { plains: wP, forest: wF, hills: wH, mountains: wM },
      noise, sites, lakes, rivers, roads, fields, trees, peaks, hills, ships,
    };
  }

  // light on the height field: 0 (in shadow) .. 1 (facing the light). lx, ly point toward the light in world units.
  function hillshade(T, lx, ly, relief) {
    const { gw, gh, height } = T, out = new Float32Array(gw * gh), l = Math.hypot(lx, ly, 0.9);
    const Lx = lx / l, Ly = ly / l, Lz = 0.9 / l, s = (relief || 70) / (2 * CELL);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const k = j * gw + i;
      const hx = (height[i < gw - 1 ? k + 1 : k] - height[i > 0 ? k - 1 : k]) * s, hy = (height[j < gh - 1 ? k + gw : k] - height[j > 0 ? k - gw : k]) * s;
      const nl = Math.hypot(hx, hy, 1);
      out[k] = Math.max(0, (-hx * Lx - hy * Ly + Lz) / nl);
    }
    return out;
  }

  const cache = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
  function build(map, seed) {
    if (cache && cache.has(map)) return cache.get(map);
    const T = compute(map, seed || 1);
    if (cache) cache.set(map, T);
    return T;
  }

  return { build, compute, hillshade, makeNoise, KINDS, CELL };
});
