/* Parchment: an old cartographer's chart. Ink coastlines with water-lines, hatched peaks, ink forests,
 * realms washed in watercolor, and armies as wax seals stamped with their head count.
 *
 * It extends 'medieval' and only overrides the art: the march, battle and messenger effects, arrows and
 * alliance links all come from the parent theme. A good starting point for a theme of your own.
 */
(function () {
  'use strict';
  const { TAU, rgba, mix, shade, mulberry, smoothClosed, smoothOpen, grain, crown, coin, hexToRgb } = MapThemes.util;
  const M = MapThemes.util.medieval;
  const INK = '#4A3420';
  const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  const smooth = (a, b, x) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  function ellipse(ctx, x, y, rx, ry) { ctx.beginPath(); ctx.ellipse(x, y, Math.max(0.01, rx), Math.max(0.01, ry), 0, 0, TAU); }

  // a wax seal: a blobby disc in the ruler's color with the number pressed into it
  function seal(ctx, r, col, dark, txt, fs, seed, rim) {
    const rnd = mulberry(seed), pts = [];
    for (let i = 0; i < 14; i++) { const a = i / 14 * TAU, k = 1 + (rnd() - 0.5) * 0.16; pts.push([Math.cos(a) * r * k, Math.sin(a) * r * k]); }
    ctx.fillStyle = 'rgba(40,25,10,0.35)'; ctx.save(); ctx.translate(1, 1.8); smoothClosed(ctx, pts); ctx.fill(); ctx.restore();
    smoothClosed(ctx, pts);
    const g = ctx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r * 1.1);
    g.addColorStop(0, shade(col, 0.25)); g.addColorStop(0.6, col); g.addColorStop(1, dark);
    ctx.fillStyle = g; ctx.fill();
    ctx.lineWidth = 1; ctx.strokeStyle = rim || rgba(dark, 0.9); ctx.stroke();
    ctx.lineWidth = Math.max(1, r * 0.09); ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ellipse(ctx, 0, 0, r * 0.74, r * 0.74); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)'; ctx.beginPath(); ctx.arc(0, 0, r * 0.74, Math.PI * 1.05, Math.PI * 1.6); ctx.stroke();
    if (txt != null) {
      ctx.font = `800 ${fs}px ${M.SERIF}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillText(txt, 0.6, fs * 0.08 + 1);
      ctx.fillStyle = 'rgba(255,248,232,0.96)'; ctx.fillText(txt, 0, fs * 0.08);
    }
  }

  MapThemes.register({
    id: 'parchment',
    extends: 'medieval',
    name: 'Parchment',
    blurb: "An old cartographer's chart: inked coasts and peaks, watercolor realms, wax-seal armies.",
    swatch: ['#EADBB4', '#4A3420', '#B5654A'],
    backdrop: '#CDBB8E',
    dim: '#3B2A16', dimAlpha: 0.34,
    palette: { neutral: '#E8D9B0', neutralDark: '#7A6648', paper: '#EEDFB8', paperSea: '#D9CDA6', land: '#F3E7C6' },
    css: { '--map-bg': '#CDBB8E' },
    ownerAlpha: 0.42,
    ownerAlphaOver: 0.16,

    buildBase(g, v) {
      const T = v.terrain, pal = this.palette, px = 1 / v.baseScale;
      // the sheet: paper, stains, darker toward the edges
      g.save(); v.lsc(g);
      g.fillStyle = pal.paperSea; g.fillRect(0, 0, v.W, v.H);
      const r = mulberry(23);
      for (let i = 0; i < 14; i++) {
        const x = r() * v.W, y = r() * v.H, rad = 40 + r() * 160, st = g.createRadialGradient(x, y, 0, x, y, rad);
        st.addColorStop(0, `rgba(150,110,50,${0.05 + r() * 0.06})`); st.addColorStop(1, 'rgba(150,110,50,0)');
        g.fillStyle = st; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      g.globalCompositeOperation = 'multiply'; g.globalAlpha = 0.18; g.fillStyle = g.createPattern(grain(200, 9, 0.8), 'repeat'); g.fillRect(0, 0, v.W, v.H);
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
      const vg = g.createRadialGradient(v.W / 2, v.H / 2, Math.min(v.W, v.H) * 0.3, v.W / 2, v.H / 2, Math.hypot(v.W, v.H) * 0.6);
      vg.addColorStop(0, 'rgba(120,80,30,0)'); vg.addColorStop(1, 'rgba(110,70,25,0.4)');
      g.fillStyle = vg; g.fillRect(0, 0, v.W, v.H);
      // a compass rose in a free corner
      const cs = Math.min(30, v.W * 0.06);
      this.compass(g, v.W - cs - 14, cs + 26, cs);
      g.restore();
      // water-lines around the coast, outermost first: each ring is a wide stroke with its inside cut away,
      // drawn on a scratch canvas so only the ink lands on the paper
      const wl = document.createElement('canvas'); wl.width = g.canvas.width; wl.height = g.canvas.height;
      const w = wl.getContext('2d'); w.lineJoin = 'round'; v.lw(w);
      for (let d = 26; d >= 5; d -= 5.2) {
        w.globalCompositeOperation = 'source-over'; w.strokeStyle = rgba(INK, 0.24 * (1 - d / 32)); w.lineWidth = (d * 2 + 1.1) * px; w.stroke(v.coast);
        w.globalCompositeOperation = 'destination-out'; w.strokeStyle = '#000'; w.lineWidth = (d * 2 - 1.1) * px; w.stroke(v.coast);
      }
      g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(wl, 0, 0);
      v.lw(g);
      // the land: paper with a hint of the biome and a soft relief
      g.save(); g.clip(v.island);
      g.imageSmoothingEnabled = true;
      g.drawImage(this.landImage(v, T), 0, 0, T.gw * T.cell, T.gh * T.cell);
      for (const f of T.fields) {
        g.beginPath(); f.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
        g.fillStyle = f.crop % 2 ? 'rgba(190,160,80,0.18)' : 'rgba(150,150,70,0.14)'; g.fill();
        g.save(); g.clip(); g.strokeStyle = rgba(INK, 0.22); g.lineWidth = 0.4;
        const [a, b, c, d] = f.pts;
        for (let s = 1; s < 4; s++) { const t = s / 4; g.beginPath(); g.moveTo(a[0] + (d[0] - a[0]) * t, a[1] + (d[1] - a[1]) * t); g.lineTo(b[0] + (c[0] - b[0]) * t, b[1] + (c[1] - b[1]) * t); g.stroke(); }
        g.restore();
        g.strokeStyle = rgba(INK, 0.3); g.lineWidth = 0.5; g.stroke();
      }
      g.setLineDash([1.6, 1.8]);
      for (const rd of T.roads) { smoothOpen(g, rd.pts); g.strokeStyle = rgba(INK, 0.55); g.lineWidth = 0.9; g.stroke(); }
      g.setLineDash([]);
      for (const rv of T.rivers) {
        const p = rv.pts;
        for (const [k, col] of [[1.1, rgba(INK, 0.75)], [0.55, 'rgba(120,160,170,0.9)']]) {
          g.strokeStyle = col;
          for (let i = 0; i + 1 < p.length; i++) { g.lineWidth = Math.max(0.4, p[i][2] * k); g.beginPath(); g.moveTo(p[i][0], p[i][1]); g.lineTo(p[i + 1][0], p[i + 1][1]); g.stroke(); }
        }
      }
      for (const l of T.lakes) {
        smoothClosed(g, l.pts); g.fillStyle = 'rgba(140,175,180,0.55)'; g.fill();
        g.save(); smoothClosed(g, l.pts); g.clip();
        for (let d = 2.4; d < l.r; d += 3) { g.strokeStyle = rgba(INK, 0.22 * (1 - d / l.r)); g.lineWidth = d * 2 + 0.5; smoothClosed(g, l.pts); g.stroke(); g.strokeStyle = 'rgba(165,190,190,1)'; g.lineWidth = d * 2 - 0.5; smoothClosed(g, l.pts); g.stroke(); }
        g.restore();
        smoothClosed(g, l.pts); g.strokeStyle = rgba(INK, 0.85); g.lineWidth = 0.9; g.stroke();
      }
      g.restore();
      g.strokeStyle = INK; g.lineWidth = 1.6 * px; g.stroke(v.coast);
      g.strokeStyle = rgba(INK, 0.35); g.lineWidth = 0.6 * px; g.save(); g.clip(v.island); g.lineWidth = 4 * px; g.stroke(v.coast); g.restore();
      // ships, inked
      for (const [x, y, dir, s] of T.ships) { v.lat(g, x, y); g.scale(dir, 1); this.inkShip(g, s); }
    },
    landImage(v, T) {
      const [lx, ly] = v.lightDir(), key = this.id + ':paper:' + lx.toFixed(2) + ',' + ly.toFixed(2);
      T._img = T._img || {};
      if (T._img[key]) return T._img[key];
      const { gw, gh } = T, sh = Terrain.hillshade(T, lx, ly, 55), c = document.createElement('canvas');
      c.width = gw; c.height = gh;
      const img = c.getContext('2d').createImageData(gw, gh), base = hexToRgb(this.palette.land);
      const tint = { plains: [0, 0, 0], forest: [-14, -6, -22], hills: [-6, -10, -22], mountains: [-12, -18, -26] };
      const W = T.weights;
      for (let k = 0; k < gw * gh; k++) {
        const nz = T.noise.n2((k % gw) / 23, Math.floor(k / gw) / 23) * 6;
        const light = 0.86 + 0.24 * sh[k];
        for (let q = 0; q < 3; q++) {
          const tn = tint.plains[q] * W.plains[k] + tint.forest[q] * W.forest[k] + tint.hills[q] * W.hills[k] + tint.mountains[q] * W.mountains[k];
          img.data[k * 4 + q] = Math.max(0, Math.min(255, (base[q] + tn + nz) * light));
        }
        img.data[k * 4 + 3] = 255;
      }
      c.getContext('2d').putImageData(img, 0, 0);
      return (T._img[key] = c);
    },
    compass(g, x, y, s) {
      g.save(); g.translate(x, y);
      g.strokeStyle = rgba(INK, 0.6); g.lineWidth = 1;
      g.beginPath(); g.arc(0, 0, s * 0.62, 0, TAU); g.stroke();
      g.beginPath(); g.arc(0, 0, s * 0.68, 0, TAU); g.stroke();
      for (let i = 0; i < 8; i++) {
        const a = i / 8 * TAU - Math.PI / 2, L = i % 2 ? s * 0.55 : s, w = i % 2 ? s * 0.09 : s * 0.15;
        for (const side of [-1, 1]) {
          g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * L, Math.sin(a) * L); g.lineTo(Math.cos(a + side * Math.PI / 2) * w, Math.sin(a + side * Math.PI / 2) * w); g.closePath();
          g.fillStyle = side > 0 ? rgba(INK, 0.75) : 'rgba(245,232,200,0.9)'; g.fill(); g.stroke();
        }
      }
      g.fillStyle = rgba(INK, 0.85); g.font = `800 ${Math.round(s * 0.36)}px ${M.SERIF}`; g.textAlign = 'center'; g.textBaseline = 'bottom'; g.fillText('N', 0, -s - 2);
      g.restore();
    },
    inkShip(g, s) {
      g.strokeStyle = INK; g.lineWidth = 0.6; g.fillStyle = 'rgba(245,232,200,0.95)';
      g.beginPath(); g.moveTo(-7, -1.2); g.lineTo(7.5, -1.6); g.lineTo(5.5, 1.4); g.lineTo(-5.5, 1.4); g.closePath(); g.fillStyle = 'rgba(150,100,60,0.6)'; g.fill(); g.stroke();
      g.beginPath(); g.moveTo(0, -1.4); g.lineTo(0, -12); g.stroke();
      g.beginPath(); g.moveTo(-4.2, -11); g.quadraticCurveTo(0, -11.6, 4.2, -11); g.quadraticCurveTo(4.8, -6.5, 4.2, -3); g.quadraticCurveTo(0, -2.4, -4.2, -3); g.quadraticCurveTo(-3.6, -7, -4.2, -11); g.closePath();
      g.fillStyle = 'rgba(250,240,215,0.95)'; g.fill(); g.stroke();
      g.strokeStyle = rgba(INK, 0.5); for (let i = 1; i <= 3; i++) { g.beginPath(); g.moveTo(-7 - i * 3, 1 + i * 0.5); g.lineTo(-9 - i * 3.5, 1 + i * 0.5); g.stroke(); }
    },
    // ink drawings of trees, hills and peaks, back to front
    buildTop(g, v) {
      const T = v.terrain, items = [];
      for (const t of T.trees) items.push([v.lpt(t[0], t[1])[1], 0, t]);
      for (const h of T.hills) items.push([v.lpt(h[0], h[1])[1], 1, h]);
      for (const p of T.peaks) items.push([v.lpt(p[0], p[1])[1], 2, p]);
      items.sort((a, b) => a[0] - b[0]);
      g.strokeStyle = INK;
      for (const [, kind, d] of items) {
        v.lat(g, d[0], d[1]);
        if (kind === 0) this.inkTree(g, d[2] * 0.95, d[3], d[4]);
        else if (kind === 1) this.inkHill(g, d[2], d[3]);
        else this.inkPeak(g, d[2], d[3]);
      }
    },
    inkTree(g, r, conifer, s) {
      g.lineWidth = Math.max(0.35, r * 0.13); g.strokeStyle = rgba(INK, 0.85);
      if (conifer) {
        const h = r * 2.6;
        g.beginPath(); g.moveTo(0, -h); g.lineTo(r * 0.85, -r * 0.35); g.lineTo(-r * 0.85, -r * 0.35); g.closePath();
        g.fillStyle = s < 0.5 ? 'rgba(120,140,90,0.75)' : 'rgba(140,150,95,0.75)'; g.fill(); g.stroke();
        g.beginPath(); g.moveTo(0, -r * 0.35); g.lineTo(0, 0); g.stroke();
      } else {
        g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -r * 0.7); g.stroke();
        ellipse(g, 0, -r * 1.2, r * 0.8, r * 0.75); g.fillStyle = s < 0.5 ? 'rgba(150,160,95,0.8)' : 'rgba(165,165,100,0.8)'; g.fill(); g.stroke();
        g.beginPath(); g.arc(r * 0.1, -r * 1.15, r * 0.5, 0.1, 1.4); g.strokeStyle = rgba(INK, 0.45); g.stroke();
      }
    },
    inkHill(g, h, s) {
      const w = h * (2 + s * 0.5);
      g.lineWidth = 0.7; g.strokeStyle = rgba(INK, 0.8);
      g.beginPath(); g.moveTo(-w / 2, 0); g.bezierCurveTo(-w * 0.3, -h, w * 0.2, -h * 1.05, w / 2, 0); g.fillStyle = 'rgba(243,231,198,0.9)'; g.fill(); g.stroke();
      g.strokeStyle = rgba(INK, 0.35); g.lineWidth = 0.5;
      for (let i = 1; i <= 3; i++) { const x = w * (0.08 + i * 0.1); g.beginPath(); g.moveTo(x, -h * (0.62 - i * 0.12)); g.lineTo(x + w * 0.06, -h * 0.05); g.stroke(); }
    },
    inkPeak(g, h, s) {
      const w = h * (1.05 + s * 0.4), ax = (s - 0.5) * w * 0.2;
      g.lineWidth = Math.max(0.5, h * 0.045); g.strokeStyle = INK;
      g.beginPath(); g.moveTo(-w / 2, 0); g.lineTo(ax - w * 0.15, -h * 0.55); g.lineTo(ax, -h); g.lineTo(ax + w * 0.2, -h * 0.62); g.lineTo(w / 2, 0);
      g.fillStyle = 'rgba(243,231,198,0.95)'; g.fill(); g.stroke();
      // hatching on the shadow side
      g.save(); g.clip();
      g.strokeStyle = rgba(INK, 0.5); g.lineWidth = Math.max(0.3, h * 0.028);
      for (let i = 0; i < 7; i++) { const x = ax + w * 0.03 + i * w * 0.075; g.beginPath(); g.moveTo(x, -h * 0.98 + i * h * 0.06); g.lineTo(x + w * 0.18, 0); g.stroke(); }
      g.restore();
      g.beginPath(); g.moveTo(ax, -h); g.lineTo(ax + w * 0.05, -h * 0.5); g.lineTo(ax + w * 0.02, 0); g.strokeStyle = rgba(INK, 0.6); g.lineWidth = Math.max(0.3, h * 0.03); g.stroke();
    },
    drawWater() {},
    paintOwner(ctx, v, i, p) {
      if (p < 0) return;
      const c = v.s.players[p].color;
      ctx.save(); ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = rgba(c, this.ownerAlpha); ctx.fill(v.paths[i]);
      ctx.restore();
    },
    paintOwnerOver(ctx, v, i, p) {
      if (p < 0) return;
      ctx.save(); ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = rgba(v.s.players[p].color, this.ownerAlphaOver); ctx.fill(v.paths[i]); ctx.restore();
    },
    drawBorders(ctx, v) {
      const px = v.px, own = v.view.own, edges = this.realmEdges(v);
      v.s.map.terr.forEach((t, i) => {
        if (own[i] < 0 || !edges[i]) return;
        const c = v.s.players[own[i]].color;
        ctx.save(); ctx.clip(v.paths[i]); ctx.globalCompositeOperation = 'multiply';
        ctx.strokeStyle = rgba(c, 0.45); ctx.lineWidth = 12 * px; ctx.stroke(edges[i]);
        ctx.strokeStyle = rgba(c, 0.9); ctx.lineWidth = 4.5 * px; ctx.stroke(edges[i]);
        ctx.restore();
      });
      v.s.map.borders.forEach((b, i) => {
        const oa = own[b.a], ob = own[b.b];
        ctx.strokeStyle = rgba(INK, oa !== ob ? 0.85 : 0.5); ctx.lineWidth = (oa !== ob ? 1.3 : 0.9) * px;
        ctx.setLineDash(oa !== ob ? [5 * px, 2.5 * px, 1 * px, 2.5 * px] : [2 * px, 2.5 * px]);
        ctx.stroke(v.borderPaths[i]);
      });
      ctx.setLineDash([]);
    },
    // the town as a little drawing, the army as a wax seal with its head count
    drawSite(ctx, v, site) {
      const { x, y, R, own, n, isCap, t, pk } = site;
      const u = R / 11 * 0.8, P = own >= 0 ? v.s.players[own] : null;
      const showArmy = n > 0 && (own >= 0 || v.detail);
      ctx.save(); ctx.translate(x, y); ctx.scale(pk, pk);
      const ty = showArmy ? -0.5 * R : 0.15 * R;
      ctx.save(); ctx.translate(0, ty);
      const topY = this.drawTown(ctx, v, site, u, P) + ty;
      ctx.restore();
      if (t.rich) coin(ctx, 11 * u, ty - 4 * u, Math.max(4.5, R * 0.36));
      if (isCap) { const cs = Math.max(5.5, R * 0.42); crown(ctx, 0, topY - cs * 0.8, cs, '#E9B949', INK); }
      if (v.detail && site.fort) MapThemes.util.fortIcon(ctx, -12 * u, ty - 2 * u, Math.max(4.5, R * 0.36), site.fort);
      let bottom = ty + 3 * u;
      if (showArmy) {
        const fs = Math.round(Math.max(11, R * 0.88) * (n >= 100 ? 0.8 : 1)), r = Math.max(fs * 0.95, R * (0.85 + Math.min(0.4, Math.sqrt(n) * 0.06)));
        const sy = 0.42 * R;
        ctx.save(); ctx.translate(0, sy);
        if (P) seal(ctx, r, P.color, P.dark, String(n), fs, site.i * 31 + 7, isCap ? '#C99A2E' : null);
        else seal(ctx, r * 0.85, '#9C8A68', '#5E5038', String(n), Math.round(fs * 0.9), site.i * 31 + 7);
        ctx.restore();
        bottom = sy + r + 2;
      } else if (v.detail && own >= 0) {
        ctx.save(); ctx.translate(0, 0.42 * R); seal(ctx, R * 0.6, shade(P.color, 0.35), P.color, '0', Math.round(R * 0.65), site.i); ctx.restore();
        bottom = 0.42 * R + R * 0.6 + 2;
      }
      ctx.restore();
      site.bottom = bottom;
    },
    legendIcon(ctx, kind, s) {
      if (kind === 'army') { ctx.save(); ctx.translate(s / 2, s / 2); seal(ctx, s * 0.44, '#3E8BFF', '#1F4FA8', '5', Math.round(s * 0.5), 3); ctx.restore(); }
      else if (kind === 'militia') { ctx.save(); ctx.translate(s / 2, s / 2); seal(ctx, s * 0.38, '#9C8A68', '#5E5038', '2', Math.round(s * 0.42), 5); ctx.restore(); }
      else MapThemes.get('medieval').legendIcon.call(this, ctx, kind, s);
    },
  });
})();
