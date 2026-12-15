/* Classic: the original flat island. Solid owner colors, shield badges, simple decorations.
 * It is also the base every other theme inherits from, so it implements every hook.
 */
(function () {
  'use strict';
  const { TAU, rgba, roundRect, mulberry, crown, coin, chainLinks, easeIO, ease } = MapThemes.util;

  function shieldPath(ctx, r, dx, dy) {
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
  // a little tower with its level: defenders here fight at strength 2 + level
  function fortIcon(ctx, x, y, s, lvl) {
    ctx.save(); ctx.translate(x, y);
    ctx.beginPath();
    ctx.moveTo(-s, s * 0.8); ctx.lineTo(-s, -s * 0.5); ctx.lineTo(-s * 0.55, -s * 0.5); ctx.lineTo(-s * 0.55, -s * 0.85); ctx.lineTo(-s * 0.18, -s * 0.85);
    ctx.lineTo(-s * 0.18, -s * 0.5); ctx.lineTo(s * 0.18, -s * 0.5); ctx.lineTo(s * 0.18, -s * 0.85); ctx.lineTo(s * 0.55, -s * 0.85); ctx.lineTo(s * 0.55, -s * 0.5);
    ctx.lineTo(s, -s * 0.5); ctx.lineTo(s, s * 0.8); ctx.closePath();
    ctx.fillStyle = '#DCE6F5'; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = '#243049'; ctx.stroke();
    if (lvl != null) { ctx.fillStyle = '#243049'; ctx.font = `900 ${Math.round(s * 1.15)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(lvl), 0, s * 0.2); }
    ctx.restore();
  }
  function coinLabel(ctx, x, y, s) {
    ctx.font = `800 ${Math.round(s * 1.3)}px Inter, system-ui, sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(10,12,24,0.85)'; ctx.strokeText('+3', x + s + 2, y + 0.5);
    ctx.fillStyle = '#FFD66B'; ctx.fillText('+3', x + s + 2, y + 0.5);
  }

  MapThemes.register({
    id: 'classic',
    extends: null,
    name: 'Classic',
    blurb: 'The original flat island: solid colors and shield badges. Easiest to read at a glance.',
    swatch: ['#E6D9BC', '#3E8BFF', '#0d3a57'],
    layerScale: 1,
    backdrop: '#071c2e',
    palette: { neutral: '#E6D9BC', neutralDark: '#8C8068' },
    css: { '--map-bg': '#071c2e' },

    buildBase(g, v) {
      const W = g.canvas.width, H = g.canvas.height, d = v.dpr * v.ls;
      // sea, shallows, island shadow, beach
      const grad = g.createRadialGradient(W * 0.5, H * 0.45, 0, W * 0.5, H * 0.5, Math.max(W, H) * 0.75);
      grad.addColorStop(0, '#15567a'); grad.addColorStop(0.55, '#0d3a57'); grad.addColorStop(1, '#071c2e');
      g.fillStyle = grad; g.fillRect(0, 0, W, H);
      const rng = mulberry(7);
      g.globalAlpha = 0.05; g.strokeStyle = '#bfe9ff'; g.lineWidth = 1 * d;
      for (let i = 0; i < 140; i++) {
        const x = rng() * W, y = rng() * H, l = (10 + rng() * 26) * d;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3 * d, x + l, y); g.stroke();
      }
      g.globalAlpha = 1;
      v.lw(g);
      const px = 1 / v.baseScale;
      for (const [w, a] of [[46, 0.05], [30, 0.07], [18, 0.1], [10, 0.14]]) { g.strokeStyle = `rgba(120,220,235,${a})`; g.lineWidth = w * px; g.stroke(v.coast); }
      g.save(); if (v.rot) g.translate(9 * px, 0); else g.translate(0, 9 * px); g.fillStyle = 'rgba(2,10,20,0.45)'; g.fill(v.island); g.restore();
      g.strokeStyle = '#EAD9A8'; g.lineWidth = 7 * px; g.stroke(v.coast);
      g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.4 * px; g.stroke(v.coast);
    },
    // inner shading, texture and decorations, drawn over the owner colors
    buildTop(o, v) {
      v.lw(o);
      const opx = 1 / v.baseScale, terr = v.s.map.terr;
      terr.forEach((t, i) => {
        o.save(); o.clip(v.paths[i]);
        o.strokeStyle = 'rgba(0,0,0,0.16)'; o.lineWidth = 10 * opx; o.stroke(v.paths[i]);
        o.strokeStyle = 'rgba(255,255,255,0.13)'; o.lineWidth = 3 * opx; o.stroke(v.paths[i]);
        // gold mines get a warm inner rim (plus a coin on top, drawn with the armies)
        if (t.rich) { o.strokeStyle = 'rgba(255,214,107,0.4)'; o.lineWidth = 6 * opx; o.stroke(v.paths[i]); }
        const lg = o.createLinearGradient(t.c[0] - 60, t.c[1] - 60, t.c[0] + 60, t.c[1] + 60);
        lg.addColorStop(0, 'rgba(255,255,255,0.10)'); lg.addColorStop(1, 'rgba(0,0,0,0.08)');
        o.fillStyle = lg; o.fill(v.paths[i]);
        o.restore();
      });
      const r2 = mulberry(11);
      for (const t of terr) for (const [x, y] of t.decor) this.decor(o, t.kind, x, y, r2);
    },
    decor(g, kind, x, y, rng) {
      g.save(); g.translate(x, y);
      if (kind === 'forest') {
        for (const [dx, dy, r] of [[-3.5, 1, 4], [3, 0, 4.6], [0, -3, 4.2]].slice(0, 2 + Math.floor(rng() * 2))) {
          g.fillStyle = 'rgba(0,0,0,0.20)'; g.beginPath(); g.arc(dx + 0.8, dy + 1.2, r, 0, TAU); g.fill();
          g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.arc(dx - 0.6, dy - 0.8, r * 0.75, 0, TAU); g.fill();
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
    },

    drawWater(ctx, v) {
      // foam ripple
      const ph = (v.rt / 2600) % 1;
      ctx.strokeStyle = `rgba(220,248,255,${0.16 * (1 - ph)})`; ctx.lineWidth = (8 + ph * 22) * v.px; ctx.stroke(v.coast);
    },
    paintOwner(ctx, v, i, p) { ctx.fillStyle = v.colorOf(p); ctx.fill(v.paths[i]); },
    drawBorders(ctx, v) {
      const px = v.px;
      v.s.map.borders.forEach((b, i) => {
        if (!v.paints(b.a) && !v.paints(b.b)) return;
        const oa = v.view.own[b.a], ob = v.view.own[b.b];
        if (oa === ob) { ctx.strokeStyle = oa < 0 ? 'rgba(120,100,60,0.35)' : 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1 * px; ctx.setLineDash([3 * px, 3 * px]); }
        else { ctx.strokeStyle = 'rgba(25,20,35,0.55)'; ctx.lineWidth = 2.2 * px; ctx.setLineDash([]); }
        ctx.stroke(v.borderPaths[i]);
      });
      ctx.setLineDash([]);
    },

    drawSite(ctx, v, site) {
      const { x, y, R, own, n, isCap, t, pk } = site;
      ctx.save(); ctx.translate(x, y); ctx.scale(pk, pk);
      let r, top, bottom;
      // watching: only what tells the story. Rulers' armies, capitals and gold mines; no militia, no empty land, no forts.
      // A human player gets the full detail (neutral troops and forts decide where to attack).
      if (!v.detail && (own < 0 || n <= 0)) {
        if (isCap) crown(ctx, 0, 0, Math.max(7, R * 0.62));
        if (t.rich) coin(ctx, isCap ? R * 0.7 : 0, isCap ? -R * 0.3 : 0, Math.max(5.5, R * 0.42));
        ctx.restore();
        site.bottom = R * 0.5;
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
        const p = v.s.players[own];
        r = R * (n <= 0 ? 0.72 : Math.min(1.45, 0.86 + Math.sqrt(n) * 0.1)) * (isCap ? 1.08 : 1);
        shieldPath(ctx, r, 0, 2.2); ctx.fillStyle = 'rgba(5,8,18,0.42)'; ctx.fill();
        shieldPath(ctx, r);
        if (n > 0) {
          ctx.fillStyle = p.dark; ctx.fill();
          ctx.save(); ctx.clip(); ctx.fillStyle = p.color; ctx.fillRect(-r * 1.1, -r * 1.1, r * 2.2, r * 0.5); ctx.restore();
          shieldPath(ctx, r);
        } else { ctx.fillStyle = 'rgba(10,14,28,0.55)'; ctx.fill(); }
        ctx.lineWidth = isCap ? 3 : 2.2; ctx.strokeStyle = isCap ? '#FFD66B' : n > 0 ? '#ffffff' : p.color; ctx.stroke();
        ctx.font = `800 ${Math.round(r * (n >= 100 ? 0.8 : n >= 10 ? 0.98 : 1.12))}px Inter, system-ui, sans-serif`;
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.strokeText(String(n), 0, r * 0.12);
        ctx.fillStyle = n > 0 ? '#fff' : 'rgba(255,255,255,0.6)'; ctx.fillText(String(n), 0, r * 0.12);
        top = -r * 1.02; bottom = r * 1.22;
      }
      if (isCap) crown(ctx, 0, top - 6, Math.max(6, r * 0.72));
      if (t.rich) { const cs = Math.max(5.5, R * 0.44); coin(ctx, r * 0.95 + 3, top + 2, cs); if (v.detail && R >= 14) coinLabel(ctx, r * 0.95 + 3, top + 2, cs); }
      const fort = v.detail ? site.fort : 0;
      if (fort) fortIcon(ctx, -r * 0.95 - 2, bottom - r * 0.45, Math.max(5, r * 0.48), fort);
      ctx.restore();
      site.bottom = bottom;
    },
    // names only where they help: the territories in the story right now (and everywhere, zoomed in, for a player)
    labelFont: 'Inter, system-ui, sans-serif',
    drawLabel(ctx, v, site) {
      const t = site.t, marked = v.marks.has(site.i);
      if (!(marked || (v.detail && v.scale > 0.92))) return;
      const x = site.x, yb = site.y + site.bottom;
      const fs = marked ? 12 : Math.round(Math.max(9, Math.min(11.5, v.scale * 10)));
      ctx.font = `${marked ? 800 : 600} ${fs}px ${this.labelFont}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'top';
      const ly = yb + 5;
      if (marked) {
        const label = v.s.players.length === 2 ? `T${site.i + 1} · ${t.name}` : t.name;
        const w = ctx.measureText(label).width + 12;
        // keep the name on screen even when the territory sits at the edge of the view
        const lx = Math.max(w / 2 + 4, Math.min(v.W - w / 2 - 4, x));
        const lyy = Math.min(ly, v.H - fs - 8);
        ctx.fillStyle = 'rgba(8,12,24,0.86)'; roundRect(ctx, lx - w / 2, lyy - 2, w, fs + 6, 6); ctx.fill();
        ctx.fillStyle = v.marks.get(site.i); ctx.fillText(label, lx, lyy + 1);
      } else {
        ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineJoin = 'round';
        ctx.strokeText(t.name, x, ly);
        ctx.fillStyle = 'rgba(25,22,32,0.82)'; ctx.fillText(t.name, x, ly);
      }
    },

    drawArrow(ctx, v, a, k, planned) {
      const px = v.px, c = v.curve(a.from, a.to, a.bend);
      const steps = 24, end = Math.max(1, Math.floor(steps * k * 0.86));
      const pts = [];
      for (let i = 0; i <= end; i++) pts.push(v.curvePt(c, (i / steps) * 0.86 + 0.07));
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
        const [mx, my] = v.curvePt(c, 0.5);
        const label = String(a.troops);
        ctx.font = `800 ${12.5 * px}px Inter, system-ui, sans-serif`;
        const tw = ctx.measureText(label).width + 12 * px;
        ctx.save(); ctx.translate(mx, my); ctx.rotate(-(v.rot || 0));
        ctx.fillStyle = planned ? '#fff' : a.color;
        roundRect(ctx, -tw / 2, -9.5 * px, tw, 19 * px, 9.5 * px); ctx.fill();
        ctx.strokeStyle = 'rgba(10,12,24,0.6)'; ctx.lineWidth = 1.5 * px; ctx.stroke();
        ctx.fillStyle = planned ? '#111' : '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0.5 * px);
        ctx.restore();
      }
    },
    drawAlliance(ctx, v, a, b) {
      const px = v.px, terr = v.s.map.terr;
      const ca = terr[a.capital].c, cb = terr[b.capital].c;
      const lg = ctx.createLinearGradient(ca[0], ca[1], cb[0], cb[1]);
      lg.addColorStop(0, a.color); lg.addColorStop(1, b.color);
      ctx.strokeStyle = 'rgba(10,10,20,0.35)'; ctx.lineWidth = 5 * px; ctx.setLineDash([]);
      const mx = (ca[0] + cb[0]) / 2, my = (ca[1] + cb[1]) / 2 - Math.hypot(cb[0] - ca[0], cb[1] - ca[1]) * 0.15;
      ctx.beginPath(); ctx.moveTo(ca[0], ca[1]); ctx.quadraticCurveTo(mx, my, cb[0], cb[1]); ctx.stroke();
      ctx.strokeStyle = lg; ctx.lineWidth = 2.5 * px; ctx.setLineDash([7 * px, 6 * px]); ctx.lineDashOffset = -v.rt / 60 * px;
      ctx.beginPath(); ctx.moveTo(ca[0], ca[1]); ctx.quadraticCurveTo(mx, my, cb[0], cb[1]); ctx.stroke();
      ctx.setLineDash([]);
      const x = mx * 0.5 + (ca[0] + cb[0]) / 4, y = my * 0.5 + (ca[1] + cb[1]) / 4;
      ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5);
      ctx.fillStyle = 'rgba(15,20,35,0.9)';
      ctx.beginPath(); ctx.arc(0, 0, 9 * px, 0, TAU); ctx.fill();
      chainLinks(ctx, 9 * px, '#ffe9a8');
      ctx.restore();
    },
    drawLetter(ctx, v, mx, my, color, a) {
      const px = v.px;
      ctx.globalAlpha = a;
      ctx.fillStyle = '#FFF6DD'; ctx.beginPath(); ctx.arc(mx, my, 9 * px, 0, TAU); ctx.fill();
      ctx.strokeStyle = color; ctx.lineWidth = 2 * px; ctx.stroke();
      ctx.fillStyle = '#5b4300';
      ctx.fillRect(mx - 3.5 * px, my - 1 * px, 7 * px, 5.5 * px);
      ctx.strokeStyle = '#5b4300'; ctx.lineWidth = 1.5 * px;
      ctx.beginPath(); ctx.arc(mx, my - 1.5 * px, 2.4 * px, Math.PI, 0); ctx.stroke();
      ctx.globalAlpha = 1;
    },
    drawThinking(ctx, v, x, y, p, R) {
      const yy = y - R - 26;
      ctx.fillStyle = 'rgba(12,16,30,0.85)';
      roundRect(ctx, x - 20, yy - 10, 40, 20, 10); ctx.fill();
      ctx.strokeStyle = p.color; ctx.lineWidth = 1.5; ctx.stroke();
      for (let k = 0; k < 3; k++) {
        const a = 0.35 + 0.65 * Math.max(0, Math.sin(v.rt / 160 - k * 0.9));
        ctx.fillStyle = `rgba(255,255,255,${a})`; ctx.beginPath(); ctx.arc(x - 9 + k * 9, yy, 2.6, 0, TAU); ctx.fill();
      }
    },

    fx: {
      march(ctx, v, f, k) {
        const px = v.px, c = v.curve(f.from, f.to, f.bend);
        const n = Math.min(5, 1 + Math.floor(f.troops / 3));
        for (let i = 0; i < n; i++) {
          const tt = easeIO(Math.max(0, Math.min(1, k * 1.25 - i * 0.06)));
          const [x, y] = v.curvePt(c, 0.07 + tt * 0.86);
          ctx.fillStyle = 'rgba(10,12,24,0.5)'; ctx.beginPath(); ctx.arc(x, y + 1.5 * px, 5.5 * px, 0, TAU); ctx.fill();
          ctx.fillStyle = f.color; ctx.beginPath(); ctx.arc(x, y, 4.5 * px, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5 * px; ctx.stroke();
        }
      },
      burst(ctx, v, f, k) {
        const px = v.px, e = ease(k);
        ctx.strokeStyle = `rgba(255,240,200,${0.8 * (1 - k)})`; ctx.lineWidth = (f.big ? 5 : 3) * px * (1 - k) + px;
        ctx.beginPath(); ctx.arc(f.x, f.y, (f.big ? 60 : 34) * e * px * v.scale, 0, TAU); ctx.stroke();
        for (const [vx, vy, r] of f.parts) {
          const x = f.x + vx * e * px * v.scale * 0.9, y = f.y + vy * e * px * v.scale * 0.9 + k * k * 20 * px;
          ctx.fillStyle = r < 0.4 ? `rgba(255,236,170,${1 - k})` : rgba(f.color, 1 - k);
          ctx.beginPath(); ctx.arc(x, y, (2 + r * 2.5) * px * (1 - k * 0.6), 0, TAU); ctx.fill();
        }
        if (k < 0.25) { ctx.fillStyle = `rgba(255,255,230,${0.7 * (1 - k * 4)})`; ctx.beginPath(); ctx.arc(f.x, f.y, (f.big ? 26 : 16) * px, 0, TAU); ctx.fill(); }
      },
      float(ctx, v, f, k) {
        const [fx, fy0] = v.toScreen(f.x, f.y);
        const fy = fy0 - 24 - ease(k) * 26;
        v.st(ctx);
        ctx.globalAlpha = k < 0.75 ? 1 : 1 - (k - 0.75) * 4;
        ctx.font = `800 ${v.W < 500 ? 11.5 : 14}px ${this.labelFont}`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(10,12,24,0.85)'; ctx.lineJoin = 'round';
        ctx.strokeText(f.text, fx, fy); ctx.fillStyle = f.color; ctx.fillText(f.text, fx, fy);
        ctx.globalAlpha = 1;
      },
      ring(ctx, v, f, k) {
        ctx.strokeStyle = rgba(f.color, 1 - k); ctx.lineWidth = 3 * v.px;
        ctx.beginPath(); ctx.arc(f.x, f.y, (14 + ease(k) * 34) * v.px, 0, TAU); ctx.stroke();
      },
      env(ctx, v, f, k) {
        const px = v.px, c = v.curve(f.from, f.to, 0.25);
        const tt = easeIO(k);
        for (let i = 1; i <= 6; i++) {
          const q = Math.max(0, tt - i * 0.035);
          const [x, y] = v.curvePt(c, q);
          ctx.fillStyle = rgba(f.color, 0.5 * (1 - i / 7)); ctx.beginPath(); ctx.arc(x, y, (3.2 - i * 0.35) * px, 0, TAU); ctx.fill();
        }
        const [x, y] = v.curvePt(c, tt);
        const s = 1 + 0.25 * Math.sin(k * Math.PI);
        ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
        ctx.fillStyle = 'rgba(10,12,24,0.45)'; roundRect(ctx, -9 * px, -5 * px, 18 * px, 13 * px, 2 * px); ctx.fill();
        ctx.fillStyle = f.priv ? '#FFF6DD' : '#fff'; roundRect(ctx, -9 * px, -7 * px, 18 * px, 13 * px, 2 * px); ctx.fill();
        ctx.strokeStyle = f.color; ctx.lineWidth = 1.5 * px; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-9 * px, -6 * px); ctx.lineTo(0, 1 * px); ctx.lineTo(9 * px, -6 * px); ctx.stroke();
        if (f.priv) { ctx.fillStyle = '#C2332E'; ctx.beginPath(); ctx.arc(0, 1 * px, 2.6 * px, 0, TAU); ctx.fill(); }
        ctx.restore();
      },
    },

    legendIcon(ctx, kind, s) {
      const c = s / 2;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      if (kind === 'army') {
        ctx.save(); ctx.translate(c, c - s * 0.04);
        const r = s * 0.4;
        shieldPath(ctx, r); ctx.fillStyle = '#1F4FA8'; ctx.fill();
        ctx.save(); ctx.clip(); ctx.fillStyle = '#3E8BFF'; ctx.fillRect(-r * 1.1, -r * 1.1, r * 2.2, r * 0.5); ctx.restore();
        shieldPath(ctx, r); ctx.lineWidth = 1.4; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = `800 ${Math.round(s * 0.5)}px Inter, system-ui, sans-serif`; ctx.fillText('5', 0, r * 0.12);
        ctx.restore();
      } else if (kind === 'capital') crown(ctx, c, c, s * 0.42);
      else if (kind === 'mine') coin(ctx, c, c, s * 0.34);
      else if (kind === 'alliance') { ctx.save(); ctx.translate(c, c); ctx.rotate(-0.5); chainLinks(ctx, s * 0.5, '#ffe9a8'); ctx.restore(); }
      else if (kind === 'militia') {
        ctx.fillStyle = 'rgba(86,70,44,0.95)'; ctx.beginPath(); ctx.arc(c, c, s * 0.38, 0, TAU); ctx.fill();
        ctx.fillStyle = '#F4E8CC'; ctx.font = `700 ${Math.round(s * 0.46)}px Inter, system-ui, sans-serif`; ctx.fillText('2', c, c + 0.5);
      } else if (kind === 'fort') fortIcon(ctx, c, c + s * 0.04, s * 0.4, null);
    },
  });
  MapThemes.util.shieldPath = shieldPath;
  MapThemes.util.fortIcon = fortIcon;
})();
