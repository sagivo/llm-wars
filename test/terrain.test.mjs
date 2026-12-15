// Headless tests for the landscape (js/terrain.js) and the map theme registry (js/themes/*.js).
// Run: node test/terrain.test.mjs
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const E = require('../js/engine.js');
const Terrain = require('../js/terrain.js');

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  \x1b[32m✓\x1b[0m ' + name); }
  else { fail++; console.log('  \x1b[31m✗\x1b[0m ' + name + (extra ? '  — ' + extra : '')); }
}
const bots = n => Array.from({ length: n }, (_, i) => ({ name: E.BOT_NAMES[i], kind: 'bot', persona: E.BOT_PERSONAS[i % 6] }));
const game = (seed, n, per) => E.createGame({ seed, players: bots(n), territories: n * (per || 4) + (n === 2 ? 6 : 2) });

console.log('terrain');
{
  const g = game(11, 5);
  const a = Terrain.compute(g.map, g.seed), b = Terrain.compute(g.map, g.seed);
  check('the same map grows the same landscape', JSON.stringify([a.lakes, a.rivers, a.roads, a.trees, a.peaks]) === JSON.stringify([b.lakes, b.rivers, b.roads, b.trees, b.peaks]));
  check('build() caches per map', Terrain.build(g.map, g.seed) === Terrain.build(g.map, g.seed));
  const g2 = game(12, 5);
  check('a different map grows a different landscape', JSON.stringify(Terrain.compute(g2.map, g2.seed).trees) !== JSON.stringify(a.trees));
}

let all = 0, bad = { lakeSite: 0, lakeSea: 0, treeSea: 0, treeSite: 0, peakSea: 0, river: 0, road: 0, field: 0 }, slow = 0, features = { lakes: 0, rivers: 0, trees: 0, peaks: 0, fields: 0 };
for (let seed = 1; seed <= 24; seed++) {
  for (const [n, per] of [[2, 6], [4, 3], [5, 4], [6, 5]]) {
    const g = game(seed * 7 + n, n, per), t0 = Date.now();
    const T = Terrain.compute(g.map, g.seed);
    if (Date.now() - t0 > 2000) slow++;
    all++;
    const land = (x, y) => { const k = T.idx(x, y); return k >= 0 && T.tid[k] >= 0; };
    const sites = g.map.terr.map(t => t.c);
    for (const l of T.lakes) {
      if (sites.some(([x, y]) => Math.hypot(x - l.x, y - l.y) < l.r * 1.25 + 4)) bad.lakeSite++;
      if (l.pts.some(([x, y]) => !land(x, y))) bad.lakeSea++;
    }
    for (const [x, y] of T.trees) {
      if (!land(x, y)) bad.treeSea++;
      if (sites.some(([sx, sy]) => Math.hypot(sx - x, sy - y) < T.siteClear * 0.7)) bad.treeSite++;
    }
    for (const [x, y] of T.peaks) if (!land(x, y)) bad.peakSea++;
    for (const r of T.rivers) {
      const end = r.pts[r.pts.length - 1];
      const reachesSea = !land(end[0], end[1]);
      const merges = T.rivers.some(o => o !== r && o.pts.some(p => Math.hypot(p[0] - end[0], p[1] - end[1]) < 9));
      if (!reachesSea && !merges) bad.river++;
      if (r.pts.some(p => !(p[2] > 0))) bad.river++;
    }
    for (const r of T.roads) if (r.pts.some(([x, y]) => !land(x, y) || T.water[T.idx(x, y)])) bad.road++;
    for (const f of T.fields) if (f.pts.some(([x, y]) => !land(x, y))) bad.field++;
    features.lakes += T.lakes.length; features.rivers += T.rivers.length; features.trees += T.trees.length; features.peaks += T.peaks.length; features.fields += T.fields.length;
  }
}
check(`${all} islands of every size build without errors`, all === 96);
check('no lake drowns a town (the spot where an army stands)', bad.lakeSite === 0, bad.lakeSite + ' lakes');
check('lakes lie entirely on land', bad.lakeSea === 0, bad.lakeSea + ' lakes');
check('trees grow on land', bad.treeSea === 0, bad.treeSea + ' trees');
check('every town stands in a clearing', bad.treeSite === 0, bad.treeSite + ' trees');
check('peaks rise on land', bad.peakSea === 0, bad.peakSea + ' peaks');
check('every river reaches the sea or joins another river', bad.river === 0, bad.river + ' rivers');
check('roads stay on dry land', bad.road === 0, bad.road + ' roads');
check('fields stay on land', bad.field === 0, bad.field + ' fields');
check('islands have lakes, rivers, forests, farmland and mountains', Object.values(features).every(v => v > 0), JSON.stringify(features));
check('the landscape builds quickly', slow === 0, slow + ' slow builds');
{
  const g = game(3, 4), T = Terrain.compute(g.map, g.seed);
  const sh = Terrain.hillshade(T, -0.6, -0.8, 60);
  let lo = 1, hi = 0; for (const v of sh) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
  check('hillshade stays in [0, 1] and has relief', lo >= 0 && hi <= 1 && hi - lo > 0.2, `${lo.toFixed(2)}..${hi.toFixed(2)}`);
}

console.log('map themes');
{
  // load the theme files the way a browser would, with a bare-bones window
  const ctx = { console, Math, Object, Array, Map, Set, Promise, setTimeout, Terrain };
  ctx.window = ctx; ctx.self = ctx;
  vm.createContext(ctx);
  for (const f of ['themes/index.js', 'themes/classic.js', 'themes/medieval.js', 'themes/parchment.js']) vm.runInContext(readFileSync(new URL('../js/' + f, import.meta.url), 'utf8'), ctx, { filename: f });
  const MT = ctx.MapThemes;
  const ids = MT.list().map(t => t.id);
  check('classic, medieval and parchment are registered', ['classic', 'medieval', 'parchment'].every(id => ids.includes(id)), ids.join(', '));
  check('the default theme is registered', MT.has(MT.DEFAULT));
  check('an unknown theme falls back to the default', MT.get('no-such-theme').id === MT.DEFAULT);
  const HOOKS = ['buildBase', 'paintOwner', 'drawBorders', 'drawSite', 'drawLabel', 'drawArrow', 'drawAlliance', 'drawLetter', 'drawThinking', 'legendIcon'];
  const FX = ['march', 'burst', 'float', 'ring', 'env'];
  for (const id of ids) {
    const th = MT.get(id);
    const missing = HOOKS.filter(h => typeof th[h] !== 'function').concat(FX.filter(k => typeof th.fx[k] !== 'function').map(k => 'fx.' + k));
    check(`${id}: every hook resolves (own or inherited)`, missing.length === 0, missing.join(', '));
    check(`${id}: has a name, a blurb and a neutral color`, !!th.name && !!th.blurb && /^#/.test(th.palette.neutral || ''));
  }
  const med = MT.get('medieval'), par = MT.get('parchment');
  check('a theme inherits what it does not override (parchment marches like medieval)', par.fx.march === med.fx.march && par.drawArrow === med.drawArrow);
  check('a theme overrides what it defines (parchment has its own sites)', par.drawSite !== med.drawSite);
  check('palettes merge over the parent', par.palette.paper && par.palette.crops === med.palette.crops);
  MT.register({ id: 'test-tiny', extends: 'parchment', name: 'Tiny', blurb: 'x', palette: { neutral: '#123456' } });
  const tiny = MT.get('test-tiny');
  check('a three-level theme resolves through its whole chain', tiny.drawSite === par.drawSite && tiny.fx.env === med.fx.env && tiny.palette.neutral === '#123456' && tiny.palette.paper === par.palette.paper);
  // armies are drawn one figure per soldier: count the figures a theme actually draws
  const noop = new Proxy(function () {}, { get: (_, k) => (k === 'measureText' ? () => ({ width: 10 }) : noop), set: () => true, apply: () => noop });
  const F = ctx.MapThemes.util.medieval.formation;
  let drawn = [], shape = [];
  for (let n = 0; n <= 80; n++) {
    let count = 0;
    MT.register({ id: 'test-count', extends: 'parchment', name: 'Count', blurb: 'x', figure() { count++; } });
    MT.get('test-count').drawArmy(noop, { rt: 0 }, n, 1, '#336699', '#112233', { banner: true, bob: i => i % 2 });
    if (count !== n) drawn.push(`${n}→${count}`);
    const f = F(n), ranks = new Set(f.pts.map(p => p[2])).size;
    if (f.pts.length !== n || (n <= 20 && f.cols > 5) || ranks > 4 || f.cols % 5 && n > 5) shape.push(`${n}: ${f.cols}×${f.rows}`);
  }
  check('an army of n soldiers is drawn as exactly n figures (0 to 80)', drawn.length === 0, drawn.slice(0, 6).join(', '));
  // standing still, an army is stamped as one bitmap with its soldiers stamped into it: still one figure per soldier
  const still = [];
  for (let n = 0; n <= 80; n += 7) {
    let count = 0;
    MT.register({ id: 'test-count', extends: 'medieval', name: 'Count', blurb: 'x', figure() { count++; }, figureBox: [-5, -16, 10, 18] });
    MT.get('test-count').drawArmy(noop, { rt: 0 }, n, 1, '#336699', '#112233', { banner: true });
    if (count !== n) still.push(`${n}→${count}`);
  }
  check('a standing army (one stamped bitmap) is still n figures', still.length === 0, still.join(', '));
  check('formations stay countable: ranks of 5 up to 20 soldiers, companies of 5, at most 4 ranks deep', shape.length === 0, shape.slice(0, 6).join(', '));
  const four = F(4), seven = F(7);
  check('a small army stands in one rank; the short rank is at the back', four.rows === 1 && seven.pts.filter(p => p[2] === 0).length === 5 && seven.pts.filter(p => p[2] === 1).length === 2);
  // towns and soldiers are stamped from a sprite cache, cut to a box that belongs to the drawing it bounds
  check('medieval and parchment give boxes for their own figures and towns', Array.isArray(med.figureBox) && Array.isArray(med.townBox) && Array.isArray(par.figureBox) && par.figureBox !== med.figureBox && par.townBox === med.townBox);
  check('a theme that only changes colors keeps its parent\'s sprite boxes', tiny.figureBox === par.figureBox && tiny.townBox === med.townBox);
  MT.register({ id: 'test-redraw', extends: 'medieval', name: 'Redraw', blurb: 'x', figure() {}, drawTown() { return 0; } });
  const rd = MT.get('test-redraw');
  check('a theme that redraws a figure or town without its box draws it directly (no cache cut to the wrong box)', rd.figureBox === null && rd.townBox === null);
  MT.register({ id: 'test-boxed', extends: 'medieval', name: 'Boxed', blurb: 'x', figure() {}, figureBox: [-1, -2, 3, 4] });
  check('a theme that redraws a figure with its box is stamped with that box', MT.get('test-boxed').figureBox.join() === '-1,-2,3,4' && MT.get('test-boxed').townBox === med.townBox);
  let direct = 0; const r = ctx.MapThemes.util.stamp(noop, 'k', [0, 0, 1, 1], () => { direct++; return 7; });
  check('without a canvas to cache into, a stamp just draws (and passes on what the drawing returns)', direct === 1 && r === 7);
  check('a formation is worked out once per army size', F(13) === F(13) && F(13).pts.length === 13);
  // the animated sea gets a canvas of its own only in themes that have one
  check('parchment has no animated sea; medieval and classic do', par.drawWater === null && typeof med.drawWater === 'function' && typeof MT.get('classic').drawWater === 'function');
  // when land changes hands only the territories around it are repainted: borders skip the rest (v.paints)
  ctx.Path2D = class { moveTo() {} lineTo() {} closePath() {} addPath() {} };
  const bg = game(11, 5), strokes = (th, paints) => {
    let k = 0;
    const rec = new Proxy({}, { get: (_, p) => (p === 'stroke' ? () => { k++; } : typeof p === 'string' && /^(save|restore|clip|setLineDash|fill|beginPath)$/.test(p) ? () => {} : undefined), set: () => true });
    const v = { px: 1, view: { own: bg.own }, s: { map: bg.map, players: bg.players }, paths: bg.map.terr.map(() => ({})), borderPaths: bg.map.borders.map(() => ({})), paints };
    th.drawBorders(rec, v);
    return k;
  };
  const skipBad = ids.filter(id => { const th = MT.get(id), all = strokes(th, () => true), one = strokes(th, i => i === 0); return !(strokes(th, () => false) === 0 && all > one && one > 0); });
  check('every theme\'s borders skip territories outside a repaint', skipBad.length === 0, skipBad.join(', '));
  let loop = false; MT.register({ id: 'loop-a', extends: 'loop-b' }); MT.register({ id: 'loop-b', extends: 'loop-a' });
  try { MT.get('loop-a'); } catch { loop = true; }
  check('an inheritance loop is reported instead of hanging', loop);
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
