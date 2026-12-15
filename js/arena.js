/* Field coordinates always run from the attacking end (x = 0) toward goal (x = 1200).
   Only the x axis flips on a possession change. High stays high for both coaches. */
(function () {
  'use strict';
  const { lanes, teams } = Crownball;
  const colors = ['#ff6048', '#39d6ff'], dark = ['#801a2a', '#0a447c'];
  const gold = '#ffe264', white = '#f4fcff', ink = '#070f22';
  const clamp = x => Math.min(1, Math.max(0, x));
  const pct = (t, a, b) => clamp((t - a) / (b - a));
  const ease = x => x * x * (3 - 2 * x);
  const at = (t, a, b) => ease(pct(t, a, b));
  const mix = (a, b, f) => a + (b - a) * f;
  const lane = l => [158, 300, 442][lanes.indexOf(l)];
  const goal = l => [208, 300, 392][lanes.indexOf(l)];
  const time = { reveal: 5.4, press: 7.25, pass: 9.8, shot: 11.25, net: 12.3 };
  const resultAt = p => p.afterEntry === 0 ? time.press : p.stopped ? time.pass : time.net;
  const field = new Path2D('M150 76 H1050 Q1120 76 1120 146 V454 Q1120 524 1050 524 H150 Q80 524 80 454 V146 Q80 76 150 76 Z');
  const crown = new Path2D('M-41 -19 L-18 -7 L0 -34 L18 -7 L41 -19 L31 20 H-31 Z M-29 26 H29 V33 H-29 Z');
  const visor = new Path2D('M-6 -25 Q5 -30 20 -25 L21 -16 Q10 -8 -5 -14 Z');
  function line(c, pts, color, width = 1) {
    c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y));
    c.lineWidth = width; c.strokeStyle = color; c.stroke();
  }
  function oval(c, x, y, w, h, color) {
    c.beginPath(); c.ellipse(x, y, w, h, 0, 0, Math.PI * 2); c.fillStyle = color; c.fill();
  }
  function rect(c, x, y, w, h, r, color) {
    c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = color; c.fill();
  }
  function glow(c, x, y, r, color) {
    const grad = c.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, color); grad.addColorStop(1, color.slice(0, 7) + '00');
    c.fillStyle = grad; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  function text(c, str, x, y, size, color, weight = 800) {
    c.fillStyle = color; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `${weight} ${size}px "Barlow Condensed", sans-serif`; c.fillText(str, x, y);
  }
  // The crowd, painted turf, goal nets and advertising boards are baked once per resize.
  function ground(c) {
    let seed = 31;
    const rand = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    c.fillStyle = '#071021'; c.fillRect(0, 0, 1200, 600);
    glow(c, 120, 300, 480, '#a6304277'); glow(c, 1080, 300, 480, '#1469ad77');
    for (let r = 0; r < 4; r++) {
      c.save();
      if (r === 1) { c.translate(1200, 600); c.rotate(Math.PI); }
      if (r === 2) { c.translate(1200, 0); c.rotate(Math.PI / 2); }
      if (r === 3) { c.translate(0, 600); c.rotate(-Math.PI / 2); }
      const w = r > 1 ? 600 : 1200;
      for (let y = 1; y < 58; y += 9) {
        for (let x = 0; x < w; x += 7) {
          if (x % 140 < 13) continue;
          const u = x + rand() * 4, v = y + rand() * 3;
          const team = r === 2 ? 1 : r === 3 ? 0 : (r === 0 ? x > 600 : x < 600) ? 1 : 0;
          c.globalAlpha = 0.18 + rand() * .67;
          oval(c, u, v, 3.6, 3.4, rand() > .28 ? colors[team] : white);
          oval(c, u, v - 2, 2.6, 2.6, rand() < .65 ? '#0e1a33' : dark[team]);
        }
      }
      c.globalAlpha = 1;
      rect(c, 0, 49, w, 23, 0, ink);
      for (let x = 18; x < w; x += 146) {
        for (let i = 0; i < 7; i++) rect(c, x + i * 7, 53, 5, 5, 2, '#d7faff');
        glow(c, x + 20, 56, 54, '#cafbff88');
      }
      c.restore();
    }
    c.save(); c.clip(field);
    const pitch = c.createLinearGradient(0, 76, 0, 530);
    pitch.addColorStop(0, '#12394b'); pitch.addColorStop(.48, '#165362'); pitch.addColorStop(1, '#122e48');
    c.fillStyle = pitch; c.fill(field);
    for (let i = 0; i < 15; i++) {
      c.fillStyle = i % 2 ? '#ffffff07' : '#05182a0c'; c.fillRect(80 + i * 69.34, 70, 69.34, 470);
    }
    for (let i = 0; i < 31000; i++) {
      c.fillStyle = rand() < .5 ? '#ffffff0a' : '#03162712'; c.fillRect(rand() * 1200, rand() * 600, 2, 2);
    }
    glow(c, 60, 300, 425, '#ff38423f'); glow(c, 1140, 300, 425, '#00b5ff50');
    c.strokeStyle = '#c9ffff40'; c.lineWidth = 3; c.beginPath(); c.arc(600, 300, 91, 0, Math.PI * 2); c.stroke();
    line(c, [[600, 77], [600, 523]], '#cffaff40', 3);
    c.save(); c.translate(600, 300); c.fillStyle = '#b1e7ef22'; c.fill(crown); c.restore();
    for (const y of [229, 371]) {
      c.setLineDash([15, 12]); line(c, [[70, y], [1130, y]], '#bcebf455', 2); c.setLineDash([]);
    }
    for (let side = 0; side < 2; side++) {
      c.save(); if (side) { c.translate(1200, 0); c.scale(-1, 1); }
      c.beginPath(); c.arc(80, 300, 173, -Math.PI / 2, Math.PI / 2); c.strokeStyle = '#cffaff50'; c.lineWidth = 3; c.stroke();
      for (let x = 136; x < 567; x += 24) {
        for (const y of [100, 500]) line(c, [[x, y], [x, y + (y < 300 ? 1 : -1) * (x % 96 === 16 ? 14 : 7)]], '#a9eeff55', 2);
      }
      for (const y of [158, 300, 442]) {
        for (let x = 373; x <= 393; x += 20) line(c, [[x, y - 16], [x + 12, y], [x, y + 16]], '#d6ffff24', 7);
      }
      c.restore();
    }
    c.restore();
    c.lineWidth = 12; c.strokeStyle = '#081826'; c.stroke(field);
    c.lineWidth = 3; c.strokeStyle = '#9cdeea'; c.stroke(field);
    for (let side = 0; side < 2; side++) {
      c.save(); if (side) { c.translate(1200, 0); c.scale(-1, 1); }
      const col = colors[side];
      glow(c, 75, 300, 190, col + '48');
      rect(c, 18, 158, 66, 284, 10, '#061428');
      for (let y = 166; y <= 436; y += 12) line(c, [[21, y], [80, y]], col + '6f');
      for (let x = 25; x < 80; x += 11) line(c, [[x, 163], [x, 437]], col + '6f');
      for (let i = 0; i < 3; i++) {
        c.shadowColor = col; c.shadowBlur = 12;
        rect(c, 74, 164 + i * 92, 8, 86, 4, col); c.shadowBlur = 0;
        rect(c, 76, 168 + i * 92, 3, 78, 2, white);
      }
      for (const y of [76, 524]) line(c, [[168, y], [540, y]], col, 5);
      c.restore();
    }
    for (const y of [61, 540]) {
      for (const x of [232, 600, 968]) {
        rect(c, x - 77, y - 10, 154, 20, 5, '#091324');
        text(c, x === 600 ? 'C R O W N B A L L' : 'L L M   W A R S', x, y, 15, x === 600 ? '#cce1ed' : '#728fa9');
      }
    }
  }

  function athlete(c, id, x, y, dir, num, motion, clock, size, carrying) {
    const col = colors[id], accent = dark[id], gait = Math.sin(clock * 19 + num) * motion;
    c.save(); c.translate(x, y); c.scale(size, size);
    oval(c, 0, 10, 31, 12, '#06122577');
    c.strokeStyle = carrying ? gold : col; c.lineWidth = carrying ? 4 : 2;
    c.beginPath(); c.ellipse(0, 9, 31, 13, 0, 0, Math.PI*2); c.stroke();
    c.save(); c.scale(dir, 1);
    if (motion > .5) for (let i = 0; i < 3; i++) line(c, [[-18, -21 + i*9], [-20 - (30 + 16 * Math.sin(i + clock * 10)) * motion, -21 + i*9]], col + '90', 3);
    c.translate(0, -Math.abs(gait)*4 + Math.sin(clock*3 + num)*1.6);
    for (const side of [-1, 1]) {
      const foot = side * (10 + gait * 12);
      line(c, [[side*8,-8],[foot, 5]], ink, 11);
      rect(c, foot-5, 1, 15, 8, 4, accent); rect(c, foot-3, 5, 14, 4, 2, white);
      const hand = side*(19 - gait*8);
      line(c, [[side*12,-18],[hand,-7 + side*gait*4]], ink, 12);
      oval(c, hand, -7 + side*gait*4, 6, 6, col);
    }
    rect(c, -17, -28, 33, 30, 9, ink); rect(c, -14, -26, 27, 25, 6, accent);
    rect(c, -16, -25, 32, 14, 6, col);
    line(c, [[-19,-18],[-11,-15],[10,-15],[17,-18]], white, 3);
    c.translate(3, -16); c.rotate(motion*.14);
    oval(c, 0,-21,23,21, ink); oval(c,-1,-22,20,18, col);
    oval(c,-4,-26,16,12, accent); oval(c, -4, -32, 12, 6, col);
    line(c,[[-9,-37],[3,-38],[10,-35]],white,3);
    c.fillStyle = '#07162a'; c.fill(visor);
    line(c, [[-2,-21],[9,-20],[17,-22]], '#aaffff', 3);
    oval(c,-14,-19,6,7, ink); oval(c,-14,-19,4,4,white);
    c.restore();
    c.lineJoin = 'round'; c.font = 'bold 16px Inter, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.strokeStyle = ink; c.lineWidth = 4; c.strokeText(num, 0, -9); c.fillStyle = white; c.fillText(num, 0, -9);
    c.restore();
  }
  function burst(c, x, y, age, color, power, reduced) {
    if (age < 0 || age > 1.45) return;
    const k = age / 1.45;
    c.save(); c.globalAlpha = (1 - k)**2;
    glow(c, x, y, 140 * power, color + 'bb');
    if (!reduced) {
      c.strokeStyle = color; c.lineWidth = 5 * (1-k); c.beginPath(); c.arc(x,y, 16 + 116*power*Math.sqrt(k), 0, 7); c.stroke();
      for (let i=0; i<44*power; i++) {
        const theta = i * 2.4, v = (80 + (i*43)%240)*power, r = (1 - (1-k)**3)*v;
        const u = x + r*Math.cos(theta), w = y + r*Math.sin(theta)*.7 + 88*k*k;
        line(c, [[u, w], [u + 11*Math.cos(theta), w + 11*Math.sin(theta)]], i%3 ? color : white, i%4+2);
      }
    }
    c.restore();
  }

  // On the freeze frame the solid route is the play, the broken rings the defense's
  // guesses. Draw only contests that actually happened, never an unplayed shot.
  function film(c, p, X, small) {
    c.fillStyle = '#040e21ad'; c.fillRect(0,0,1200,600);
    const stages = [['ENTRY',440,lane(p.a.entry),lane(p.d.press),p.entry]];
    if (p.pass) stages.push(['PASS',748,lane(p.a.pass),lane(p.d.trap),p.pass]);
    if (!p.stopped) stages.push(['SHOT',1040,goal(p.a.shot),goal(p.d.keeper),p.save?'save':'goal']);
    const route = [[X(156),300], ...stages.map(([,x,y])=>[X(x),y])];
    line(c,route,ink,16); line(c,route,gold,7);
    for (let i=1;i<route.length;i++) {
      const [u,v]=route[i-1], [x,y]=route[i];
      c.save(); c.translate(mix(u,x,.55),mix(v,y,.55)); c.rotate(Math.atan2(y-v,x-u));
      line(c,[[-11,-12],[5,0],[-11,12]],gold,7);c.restore();
    }
    const def=colors[p.def];
    for (const [name,x,y,guess,read] of stages) {
      const cx=X(x), r=small?32:25;
      c.strokeStyle=def; c.lineWidth=5; c.setLineDash([8,6]);
      c.beginPath(); c.arc(cx,guess,r+7,0,Math.PI*2); c.stroke(); c.setLineDash([]);
      if (guess!==y) {
        line(c,[[cx-10,guess-10],[cx+10,guess+10]],def,5);
        line(c,[[cx-10,guess+10],[cx+10,guess-10]],def,5);
      }
      oval(c,cx,y,r,r,gold); oval(c,cx,y,r-4,r-4,ink);
      const value = read==='hit'?'−1':read==='ghost'?'G':read==='save'?'0':read==='goal'?`+${p.points}`:'✓';
      text(c,value,cx,y,small?34:27,gold);
      const w = small?232:195;
      rect(c,cx-w/2,499,w,54,7,ink);
      text(c,`${name} · ${read.toUpperCase()}`,cx,525,small?29:24,read==='hit'||read==='save'?def:white);
    }
    rect(c,352,13,496,55,8,ink);
    text(c,`${teams[p.off].toUpperCase()} ROUTE`,485,40,small?32:27,gold);
    text(c,`${teams[p.def].toUpperCase()} READS`,717,40,small?32:27,def);
  }

  class Arena {
    constructor(canvas) {
      this.el = canvas;
      this.ctx = canvas.getContext('2d');
      this.base = document.createElement('canvas');
      this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      new ResizeObserver(() => this.resize()).observe(canvas);
      document.fonts.ready.then(() => this.resize());
      this.resize();
    }
    resize() {
      const scale = Math.min(2, devicePixelRatio || 1);
      this.el.width = Math.round(this.el.clientWidth * scale); this.el.height = Math.round(this.el.clientHeight * scale);
      this.base.width = Math.max(1200, this.el.width); this.base.height = Math.max(600, this.el.height);
      const b = this.base.getContext('2d'); b.scale(this.base.width/1200, this.base.height/600); ground(b);
      if (this.last) this.draw(...this.last);
    }
    draw(p, t) {
      this.last = [p,t];
      const c = this.ctx, {off, def, a, d} = p;
      const result = resultAt(p), small = this.el.clientWidth < 610, reduced = this.reduced;
      const X = x => off ? 1200-x : x, dir = off ? -1 : 1;
      const speed = reduced ? 0 : 1, now = Math.min(t, result), clock = t * speed;
      const press = at(now, time.reveal, time.press), pass = at(now, 7.75, time.pass), fire = pct(now, time.shot, time.net);
      const size = small ? 1.35 : 1.04;
      const run = t < time.reveal, col = colors[off], fieldY = lane(a.entry), passY = lane(a.pass);
      const catchId = a.pass === 'low' || (a.pass === 'middle' && a.entry === 'high') ? 11 : 7;
      const fly = at(now, 8.07, time.pass);
      const runnerX = mix(194,421,press) + pass*133, runnerY = mix(300,fieldY,press);
      const cutX = mix(262, 522, press) + pass*211 + at(now, 9.8, 11.25)*135;
      const cutY = mix(catchId === 7 ? 132 : 468, passY, pass);
      const receiver = fly >= 1;
      let bx = mix(runnerX+27, cutX+23, fly), by = mix(runnerY, cutY, fly) - Math.sin(fly*Math.PI)*69;
      const gy = goal(a.shot);
      bx = mix(bx, p.save ? 1064 : 1140, fire);
      by = mix(by, gy, fire) - 32*Math.sin(Math.PI*fire);
      const hitAt = p.pass === 'hit' && t >= time.pass ? time.pass : p.entry === 'hit' ? time.press : -4;
      const shake = speed * (Math.max(0, .38 - Math.abs(t - hitAt)) * 9 + Math.max(0, .43 - Math.abs(t-result))*14);
      const zoom = 1 + speed * (.1*at(now,5.5,7.4)+.06*at(now,9.8,11.4)) * (1-at(t,result,result+1.9));
      c.setTransform(this.el.width/1200, 0, 0, this.el.height/600, 0, 0);
      c.lineCap='round'; c.lineJoin='round';
      if (t >= result+1.45) {
        c.drawImage(this.base,0,0,1200,600);
        film(c,p,X,small); return;
      }
      c.save(); c.translate((1-zoom)*X(bx)+shake*Math.sin(t*76), (1-zoom)*by+shake*Math.cos(t*91)); c.scale(zoom,zoom);
      c.drawImage(this.base,0,0,1200,600);
      for (let i=0;i<60;i++) {
        const x = (i*79+18)%1190, y = i%2 ? 18 + i%26 : 584 - i%29;
        if (Math.sin(clock*6+i*87)>.95) glow(c,x,y,13,'#ffffffb0');
      }
      // Lit running lane, and a dashed *claim* before the true route becomes public.
      const aim = run ? lane(a.call) : now < 7.75 ? fieldY : now < time.shot ? passY : gy;
      c.save(); c.clip(field);
      const strip = c.createLinearGradient(X(60),0,X(1130),0);
      strip.addColorStop(0,col+'06'); strip.addColorStop(.45,col+'27'); strip.addColorStop(1,col+'06');
      c.fillStyle = strip; c.fillRect(76,aim-69,1048,138);
      c.restore();
      if (run) {
        c.setLineDash([13,13]); c.lineDashOffset = -clock*44;
        line(c,[[X(238),300],[X(416),aim],[X(551),aim]],gold,4); c.setLineDash([]);
        const w = small ? 230 : 163;
        rect(c,X(576)-w/2,aim-24,w,48,8,ink);
        text(c, `CALL: ${a.call.toUpperCase()}`, X(576),aim-1,small?33:26,gold);
        rect(c,X(576)-w/2,aim+21, w*(1-t/time.reveal),3,1,gold);
      } else {
        const trail = [[X(194),300],[X(runnerX),runnerY]];
        if (pass) trail.push([X(cutX),cutY]);
        if (fire) trail.push([X(bx),by]);
        line(c,trail,ink+'70',12); line(c,trail,col+'c9',5);
        if (fire) line(c,[[X(cutX),cutY],[X(bx),by]],gold,4);
      }
      const idle = Math.sin(clock*3.4)*7;
      const players = [
        [off,runnerX,runnerY,9,run?.18:press<1?1:.25,!receiver],
        [off,cutX,cutY,catchId,run?.3:.96,receiver && !fire],
        [off,mix(242,590,press)+pass*56, mix(catchId === 7 ? 465 : 135, passY>300 ? 144 : 450,pass),catchId===7?11:7,run?.25:.85],
        [def,mix(552,463,press)-pass*35,mix(300,lane(d.press),press),4,press>0&&press<1?1:.28],
        [def,mix(833,777,pass),mix(303,lane(d.trap),pass),6,pass>0&&pass<1?1:.2],
        [def,1065, mix(300+idle*3,goal(d.keeper),at(now,11.3,12.18)),1,fire?.94:.25],
      ];
      if (run) {
        // Hold the formation clear of the lane callout until kickoff.
        players[3][1]=672; players[3][2]=aim === 300 ? 210 : 302;
        players[4][2]=400;
      } else {
        players[3][1]+=120*(1-press); players[3][2]-=(a.call==='middle'?90:0)*(1-press);
        players[4][2]+=97*(1-pass);
      }
      players.sort((a,b)=>a[2]-b[2]);
      for (const [id,x,y,n,m,carrying] of players) {
        const dx = run ? 10*Math.sin(clock*1.9+n) : 0;
        athlete(c,id,X(x+dx),y+(run?12*Math.sin(clock*2+n):0),id===off?dir:-dir,n,m*speed,clock,size,carrying && t<result);
      }
      if (t < result || p.points || p.save) {
        const ballX = X(bx), ballY = by - 18;
        glow(c,ballX,ballY,50,gold+'c9');
        oval(c,ballX,ballY,14,14,ink); oval(c,ballX,ballY,11,11,gold); oval(c,ballX-3,ballY-3,5,5,white);
        if (!fire) {
          const power = now<time.press?p.startCharge:now<time.pass?p.afterEntry:p.charge;
          for (let i=0;i<power;i++) rect(c,ballX-7-(power-1)*9+i*18,ballY-26,14,6,3,gold);
        }
      }
      for (const [when,x,y,read] of [[time.press,442,fieldY,p.entry],[time.pass,755,passY,p.pass]]) {
        if (!read || read==='clear'||t<when) continue;
        burst(c,X(x),y,t-when,read==='ghost'?'#cfb0ff':colors[def],.8,reduced);
        if (t<when+1 && t<result) {
          const label = read==='ghost'?'GHOST':'−1 CHARGE';
          rect(c,X(x)-80,y-109,160,42,7,ink); text(c,label,X(x),y-89,26,read==='ghost'?'#cfb0ff':gold);
        }
      }
      if (t >= result && !p.stopped) burst(c,X(bx),gy,t-result,p.save?colors[def]:gold,1.9,reduced);
      c.restore();
      if (p.points && t>=result && !reduced) {
        const age = t - result;
        for (let i=0;i<115;i++) {
          const x = (i*167)%1200 + 60*Math.sin(i+age*4), y = (age*1.45 - .5)*(270+i%13*22) - (i*53)%185;
          rect(c,x,y,5+5*Math.cos(i+age*15),12,1,[col,white,gold][i%3]);
        }
      }
    }
  }
  window.Court = { Arena, resultAt, time, colors };
})();
