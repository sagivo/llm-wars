/* One shot per front. The referee supplies the forces and survivors; the animation
   interpolates between them without changing the game, including on a replay. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Field = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const clamp = (x,a=0,b=1) => Math.min(b,Math.max(a,x));
  const smooth = value => { const k=clamp(value); return k*k*(3-2*k); };
  const lerp = (x,y,k) => x + (y-x)*k;
  const mix = (a,b,k) => [lerp(a[0],b[0],k),lerp(a[1],b[1],k)];
  const offset = (p,dir,r) => [p[0]+dir[0]*r,p[1]+dir[1]*r];

  // A column that met another column on a border is no longer the one in the
  // original orders. Only the actual survivors can be seen entering the town.
  function arrivals(moves, clashes) {
    return moves.map(m => {
      const clash = clashes.find(e => [e.a,e.b].some(f => f.from === m.from && f.to === m.to));
      if (!clash) return m;
      return { ...m, troops:clash.winner === m.pid ? clash.left : 0, crossed:true };
    }).filter(m => m.troops > 0);
  }

  function scene(event, moves) {
    const border = event.type === 'clash';
    const paths = border ? [event.a,event.b] : moves.filter(m=>m.to===event.tid);
    const ids = [...new Set(paths.flatMap(m=>[m.to,m.from]))];
    const forces = (border ? paths : event.forces).filter(f => f.troops>0).slice().sort((a,b)=>a.pid-b.pid);
    const approach = forces.length > 1 ? 3350 : 2450;
    const contact = forces.length < 2 ? 0 : event.capital || forces.length > 2 ? 3450 : 2900;
    return { event, border, paths, ids, forces, approach, contact, duration:approach+contact };
  }
  function progress(shot,elapsed) {
    const run = smooth((elapsed-700)/(shot.approach-700));
    const fight = shot.contact ? clamp((elapsed-shot.approach)/shot.contact) : 0;
    return { run, fight, finish:smooth((fight-.77)/.23), loss:smooth((fight-.12)/.74) };
  }
  function remaining(shot,f,k) {
    const left = f.pid === shot.event.winner ? shot.event.left : 0;
    return Math.round(lerp(f.troops,left,k));
  }

  function route(ctx, start, end, col, phase) {
    const angle = Math.atan2(end[1]-start[1],end[0]-start[0]);
    ctx.beginPath(); ctx.moveTo(...start); ctx.lineTo(...end);
    ctx.strokeStyle='#061424aa'; ctx.lineWidth=8; ctx.stroke();
    ctx.strokeStyle=col; ctx.lineWidth=4; ctx.stroke();
    ctx.setLineDash([5,22]); ctx.lineDashOffset=-phase; ctx.strokeStyle='#fffc'; ctx.lineWidth=2; ctx.stroke(); ctx.setLineDash([]);
    ctx.save(); ctx.translate(...end); ctx.rotate(angle);
    ctx.beginPath(); ctx.moveTo(-10,-9); ctx.lineTo(7,0); ctx.lineTo(-10,9); ctx.fillStyle=col; ctx.fill(); ctx.restore();
  }
  function dust(ctx, center, k, size) {
    if (!k || k>=1) return;
    ctx.save(); ctx.translate(...center);
    for (let i=0; i<36; i++) {
      const a=i*2.4, u=(k*3+i*.057)%1, r=size*(.1+u*(.38+(i%5)*.135));
      const x=Math.cos(a)*r, y=Math.sin(a)*r*.62-12*u;
      ctx.globalAlpha=Math.sin(k*Math.PI)*(1-u)*.76;
      if (i%3) {
        ctx.fillStyle=i%2?'#72553d':'#f4daaa'; ctx.beginPath();ctx.arc(x,y,5+u*16,0,Math.PI*2);ctx.fill();
      } else {
        ctx.strokeStyle='#fff4a0';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x*.48,y*.45);ctx.stroke();
      }
    }
    ctx.restore();
  }
  function badge(ctx,v,p,pt,n,ratio) {
    const small=v.W<540, fs=small?11:14;
    ctx.font=`800 ${fs}px Inter, system-ui`; ctx.textAlign='center'; ctx.textBaseline='middle';
    const str=`${p.name.length>12?p.name.slice(0,11)+'…':p.name}  ${n}`;
    const w=ctx.measureText(str).width+20, h=fs+13;
    const x=clamp(pt[0], w/2+5,v.W-w/2-5), y=clamp(pt[1],h/2+6,v.H-h/2-7);
    ctx.beginPath();ctx.roundRect(x-w/2,y-h/2,w,h,6);
    ctx.fillStyle='#081528f7';ctx.fill();ctx.strokeStyle=p.color;ctx.lineWidth=2;ctx.stroke();
    ctx.fillStyle='#fff';ctx.fillText(str,x,y-1);
    ctx.fillStyle=p.color;ctx.fillRect(x-w/2+5,y+h/2-3,(w-10)*ratio,3);
  }
  function squad(ctx,v,p,pt,n,k,scale) {
    if (!n) return;
    const th=v.theme, u=clamp(v.W/340,1.32,2.05)*scale;
    v.at(ctx,...pt);
    const width=(18+Math.min(n,9)*3)*u;
    ctx.fillStyle='#0005'; ctx.beginPath(); ctx.ellipse(0,2,width*.7,6*u,0,0,Math.PI*2); ctx.fill();
    if (th.drawArmy) {
      th.drawArmy(ctx,v,n,u,p.color,p.dark,{banner:true,bob:i=>Math.abs(Math.sin(k/97+i*1.13))*u*1.7});
    } else {
      ctx.fillStyle=p.color;ctx.beginPath();ctx.arc(0,0,17,0,Math.PI*2);ctx.fill();
      ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke();
    }
    v.st(ctx);
  }

  function draw(ctx,v,shot,elapsed) {
    const {event,paths,border,forces}=shot;
    const reduced=v.opts.reduced;
    const {run,fight,finish,loss}=progress(shot,elapsed);
    const point=t=>v.centerOf(t);
    const mid=border ? mix(point(event.a.from),point(event.a.to),.5) : point(event.tid);
    const compact=v.W<540;
    const center=[clamp(mid[0],Math.min(v.W*.26,112),v.W-Math.min(v.W*.26,112)),clamp(mid[1],88,Math.max(88,v.H-88))];
    const atHome = p=>p.def && !border;
    const groups=forces.map(f=>{
      const columns=paths.filter(m=>m.pid===f.pid).map(m=>({ n:m.troops, pos:m.crossed?mix(point(m.from),point(m.to),.5):point(m.from) }));
      const held=f.troops-columns.reduce((s,m)=>s+m.n,0);
      if (held>0) columns.push({n:held,pos:mid});
      const origin=columns[0].pos;
      const angle=Math.atan2(origin[1]-center[1],origin[0]-center[0]);
      return { f,columns,angle,p:v.s.players[f.pid]||{name:'Militia',color:'#e6d1a4',dark:'#856744'} };
    });
    // Assign defenders the free side of the town. Space multi-way arrivals around
    // the same ring, in approach order, to keep the formations and labels separate.
    const first=groups.find(g=>!atHome(g.f)) || groups[0];
    const base=first.angle;
    groups.sort((a,b)=>((a.angle-base+Math.PI*2)%(Math.PI*2))-((b.angle-base+Math.PI*2)%(Math.PI*2)));
    if (groups.length===2 && atHome(groups[0].f)) groups.reverse();
    const facing=groups.length>2 ? Math.round(base/(Math.PI/6))*Math.PI/6 : base;
    const bounce=reduced?0:Math.sin(Math.PI*fight)*Math.cos(fight*Math.PI*7);
    const radius=compact?51:74;
    v.st(ctx); ctx.save();
    const age = reduced ? 0 : elapsed;
    ctx.lineCap='round';ctx.lineJoin='round';
    if (run<1) {
      ctx.globalAlpha = .9*(1-run*.8);
      for (const g of groups) for (const col of g.columns) if (col.pos!==mid) {
        route(ctx,col.pos,mix(col.pos,mid,.87),g.p.color,age*.045);
      }
      ctx.globalAlpha=1;
    }
    const labels=[];
    for (const [index,{f,p,columns}] of groups.entries()) {
      const angle=facing+index*2*Math.PI/groups.length;
      const dir=[Math.cos(angle),Math.sin(angle)];
      const dist=shot.contact ? radius*(1-.45*smooth(fight*7)) + bounce*16 : 0;
      const slot=offset(center,dir,dist*(1-finish));
      const movement=reduced ? 1 : run;
      const remainingCount=remaining(shot,f,loss);
      if (run<.99 && !reduced) {
        for (const col of columns) squad(ctx,v,p,mix(col.pos,slot,movement),col.n,age,1+movement*.36);
      } else if (remainingCount) squad(ctx,v,p,slot,remainingCount,age,1.36+.08*bounce);
      if (remainingCount && finish<.93) {
        const anchor=offset(center,dir,radius+(compact?33:47));
        anchor[1]+=dir[1]>.25 ? 6 : -31;
        const source=columns[0].pos;
        const pos=mix([source[0],source[1]-45],anchor,atHome(f)?1:smooth(movement*1.25));
        labels.push({p,pos,n:remainingCount,ratio:remainingCount/f.troops});
      }
    }
    if (!reduced) dust(ctx,[center[0],center[1]-16],fight,radius*1.5);
    for (const l of labels) badge(ctx,v,l.p,l.pos,l.n,l.ratio);
    ctx.restore();
  }
  // A distinct vertical landmark for the scoring town. Leave the combatants
  // unobstructed once the director has pushed all the way into the action.
  function beacon(ctx,v,x,y,now) {
    const strength = v.roadTarget != null ? 1 : .62;
    const height = v.W < 540 ? 58 : 84;
    const tick = v.opts.reduced ? .4 : now / 2400;
    ctx.save(); ctx.translate(x, y);
    ctx.globalAlpha = strength;
    const light = ctx.createLinearGradient(0, -height, 0, 0);
    light.addColorStop(0, '#71fff400'); light.addColorStop(1, '#7cfff2b0');
    ctx.fillStyle = light;
    ctx.beginPath(); ctx.moveTo(-8,0); ctx.lineTo(-28,-height); ctx.lineTo(28,-height); ctx.lineTo(8,0);ctx.fill();
    for (let i=0; i<10; i++) {
      const t=(tick+i*.17)%1;
      ctx.globalAlpha=Math.sin(t*Math.PI)*strength;
      ctx.fillStyle=i%2?'#f0fff4':'#66fff2';
      ctx.fillRect(Math.sin(15*i+t*4)*17, -t*height, 2.4, 3.6);
    }
    for (const t of [tick%1,(tick+.5)%1]) {
      ctx.globalAlpha=(1-t)*strength;
      ctx.beginPath();ctx.ellipse(0,0,13+t*27,7+t*10,0,0,Math.PI*2);
      ctx.strokeStyle='#aafff7';ctx.lineWidth=2;ctx.stroke();
    }
    ctx.restore();
  }
  function roads(ctx,v,t,now) {
    const sites=v.s.map.terr, owner=v.view.own[t];
    const target=v.centerOf(t);
    v.st(ctx); ctx.save(); ctx.lineCap='round';
    for (const n of sites[t].adj) {
      const id=v.view.own[n];
      if (id<0 || id===owner) continue;
      const point=v.centerOf(n), col=v.s.players[id].color;
      const start=mix(point,target,.13), end=mix(point,target,.77);
      ctx.beginPath();ctx.moveTo(...start);ctx.lineTo(...end);
      ctx.strokeStyle='#0a1a2f99';ctx.lineWidth=5;ctx.stroke();
      ctx.setLineDash([6,8]);ctx.lineDashOffset=v.opts.reduced?0:-now/78;
      ctx.lineWidth=3;ctx.strokeStyle=col;ctx.stroke();ctx.setLineDash([]);
    }
    ctx.restore();
  }
  // A north-up (or phone-rotated) miniature of the *visible* board. The white
  // rectangle is the viewport, not a camera target or a future ownership state.
  function locator(v, el) {
    const visible = v.broadcast && v.cam.z>1.16 && !v.wide;
    if (el.hidden === visible) el.hidden = !visible;
    if (!visible) return;
    const canvas=el.firstElementChild, ctx=canvas.getContext('2d');
    const {width:w,height:h}=canvas, k=Math.min((w-10)/v.W,(h-10)/v.H);
    ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,w,h);
    ctx.translate((w-k*v.W)/2,(h-k*v.H)/2);ctx.scale(k,k);
    ctx.save();
    const b=v.B;
    ctx.transform(b.a,b.b,b.c,b.d,b.e,b.f);
    for (const [i,path] of v.paths.entries()) {
      ctx.fillStyle=v.s.players[v.view.own[i]]?.color || '#7a8e9b';ctx.fill(path);
      ctx.lineWidth=.9/k/v.baseScale;ctx.strokeStyle=ink;ctx.stroke(path);
    }
    const beacon = v.view.beacon || v.s.beacon;
    if (beacon) {
      const [x,y]=v.s.map.terr[beacon.tid].c;
      ctx.fillStyle='#fff09f';ctx.beginPath();ctx.arc(x,y,6/k/v.baseScale,0,7);ctx.fill();ctx.stroke();
    }
    ctx.restore();
    const {z,tx,ty}=v.camX;
    ctx.strokeStyle='white';ctx.lineWidth=2.8/k;ctx.strokeRect(-tx/z,-ty/z,v.W/z,v.H/z);
  }
  const ink = '#061425';
  return { scene, progress, remaining, arrivals, draw, locator, roads, beacon };
});
