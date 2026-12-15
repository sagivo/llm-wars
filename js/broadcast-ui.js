/* A continuous program clock. Scores, coaching quotes, spectator picks, commentary and
   the arena all cut at the same instants, including when a viewer seeks mid-drive. */
(function () {
  'use strict';
  const C = Crownball, { lanes, teams } = C, { colors, time, resultAt } = Court;
  const $ = id => document.getElementById(id);
  const esc = str => String(str).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const icon = id => `<svg aria-hidden="true"><use href="#${id}"/></svg>`;
  const side = id => `style="--team:${colors[id]}"`;
  const mark = id => icon(teams[id].toLowerCase());
  const arena = new Court.Arena($('pitch'));
  const panel = $('panel');
  let match, index, t, rate = 1, paused, sound = false, frameTime, lastStage, paintedAt;
  const current = () => match.states[index + 1]?.plays[index];
  const cap = text => text[0].toUpperCase() + text.slice(1);
  // When the call becomes binding, guess the receiver instead. A turnover
  // at the press voids the pick: neither the viewer nor the coach gets a point.
  function prediction(i) {
    const p = match.states[i+1].plays[i], side = match.states[i].sides[p.off];
    if (side.bluffs) return { key:'entry', deadline:time.reveal, result:time.press, locked:side.last, actual:p.a.entry, read:p.d.press };
    return { key:'pass', deadline:time.press, result:p.pass ? time.pass : time.press, locked:p.a.call, actual:p.pass ? p.a.pass : null, read:p.d.trap };
  }
  function start(tape, key) {
    match = { tape, states: [C.start()], locked: new Set(), seen: new Set(), picks: new Map(), completed: 0, cost: 0, key };
    if (tape) for (const { a, d } of tape) match.states.push(C.resolve(match.states.at(-1), a, d));
    paused = false;
    $('source').textContent = tape ? `Replay 0${CrownTapes.indexOf(tape)+1} · Haiku 5.5` : 'Haiku 5.5 · Live';
    go(0);
  }
  function go(i) {
    index = i; t = 0; lastStage = null; frameTime = performance.now();
    $('end').hidden = true;
    $('impact').hidden = true;
    $('next-btn').disabled = false;
    if (!current()) waiting();
    else render(false);
    if (!match.tape) produce(match);
  }
  // A one-drive buffer means the next two provider calls normally fit under the action.
  // Only the attacker's announcement is public. The defender never gets their actual route.
  async function produce(m) {
    if (m.busy || m.error) return;
    m.busy = true;
    try {
      while (m === match && m.states.length <= index + 2 && !m.states.at(-1).reason) {
        const state = m.states.at(-1);
        const ask = async (system, user) => {
          if (m !== match) throw Error('Switched matches');
          const res = await LLM.chat(C.model, system, user, { apiKey: m.key, timeoutSec: 65, maxTokens: 1800 });
          m.cost += res.cost;
          return res.text;
        };
        m.attack ??= await C.decide(state, null, ask);
        if (m !== match) return;
        const defense = await C.decide(state, m.attack, ask);
        if (m !== match) return;
        m.states.push(C.resolve(state, m.attack, defense));
        m.attack = null;
        if (m.states.at(-1).reason) m.key = null;
        if (m.states.length === index + 2) {
          $('end').hidden = true;
          $('next-btn').disabled = false;
          frameTime = performance.now(); render(false);
        }
      }
    } catch (e) {
      if (match !== m) return;
      m.error = e.message;
      if (!current()) waiting();
    } finally { m.busy = false; }
  }
  function waiting() {
    const off = index % 2;
    board(match.states[index], off, false);
    $('end').hidden = false;
    $('end').innerHTML = match.error ? `<h2>Timeout</h2><p>${esc(match.error)}</p><div class="controls"><button class="primary" data-do="retry">Retry play</button><button class="secondary" data-do="recorded">Free replay</button></div>`
      : `<div class="result-label" ${side(off)}>Possession ${index+1}</div><h2>Coaches huddling</h2><p>${teams[off]} calls the play. ${teams[1-off]} sets the defense.</p>`;
    $('stage-name').textContent = 'Live';
    $('call').innerHTML = `<b>Waiting for Haiku 5.5</b><p>Match cost so far: ~$${match.cost.toFixed(4)}</p>`;
    $('question').textContent = 'Waiting for the call';
    $('picks').innerHTML = $('mics').innerHTML = $('booth-title').innerHTML = $('feedback').innerHTML = '';
    $('next-btn').disabled = true;
    document.querySelector('.deadline i').style.transform = 'scaleX(0)';
    log(); rail(); sync();
  }
  function board(state, off, scored) {
    function club(id) {
      const s = state.sides[id];
      return `<div class="club ${id ? 'away' : ''}" ${side(id)}>${mark(id)}<div><div class="team-name">${teams[id]}</div><small>Haiku 5.5</small>
        <div class="tools"><span title="Bluffs remaining">${icon('eye')}${s.bluffs}</span><span class="${s.ghost ? '' : 'used'}" title="Ghost ${s.ghost?'ready':'spent'}">${icon('ghost')}</span><span class="${s.surge ? '' : 'used'}" title="Surge ${s.surge?'ready':'spent'}">${icon('bolt')}</span></div></div>
        <div class="score ${scored && off===id?'scored':''}">${state.score[id]}</div></div>`;
    }
    $('scores').innerHTML = `${club(0)}<div class="vs" ${side(off)}><small>${index >= C.drives ? 'Overtime' : 'Drive'}</small>
      <b>${index >= C.drives ? index+1-C.drives : `${index+1}<span> / ${C.drives}</span>`}</b><em>${off?'◀ ':''}${teams[off]}${off?'':' ▶'}</em></div>${club(1)}`;
  }
  function rail() {
    const n = Math.max(C.drives, index+1+(index%2===0 ? 1 : 0), match.completed);
    $('rail').innerHTML = Array.from({ length: n }, (_,i) => `<button ${side(i%2)} data-drive="${i}" class="${i===index?'here':''}" aria-label="Replay drive ${i+1}" title="Drive ${i+1}" ${i>match.completed || !match.states[i+1]?'disabled':''}><i style="transform:scaleX(${i<index?1:0})"></i></button>`).join('');
  }
  function log() {
    const history = match.states[match.completed].plays;
    $('plays').innerHTML = history.map((p,i) => {
      const state = match.states[i+1];
      return `<button class="play" data-drive="${i}" aria-current="${index===i}" title="Replay ${teams[p.off]}’s possession" ${side(p.off)}><span>${String(i+1).padStart(2,'0')}</span><b>${teams[p.off]}</b>${p.points ? `Goal +${p.points}` : p.save ? 'Saved' : 'Turnover'}<strong>${state.score.join(' – ')}</strong></button>`;
    }).reverse().join('') || `<p>${icon('ghost')}<b>Ghost</b> skips one hit.</p><p>${icon('bolt')}<b>Surge</b> risks it all for three.</p>`;
    const total = [...match.picks].filter(([i]) => match.seen.has(i) && prediction(i).actual);
    const correct = total.filter(([i,l]) => prediction(i).actual === l).length;
    const coaches = total.filter(([i]) => prediction(i).actual === prediction(i).read).length;
    $('pick-count').textContent = `You ${correct} : ${coaches} AI`;
  }
  function booth(p, post) {
    $('booth-title').innerHTML = `${icon('mic')}${post ? 'Inside the play' : 'Hot mics'}${post ? '<button class="film" data-do="film"></button>' : '<span>Before kickoff</span>'}`;
    $('mics').innerHTML = [p.off,p.def].map((id,i) => `<div class="mic" ${side(id)}><div class="mic-head">${mark(id)}${teams[id]}<small>${i?'Defense':'Attack'}</small></div><p>“${esc((i?p.d:p.a)[post?'key':'chirp'])}”</p></div>`).join('');
  }
  function pickPanel(p) {
    const pred = prediction(index), pass = pred.key === 'pass';
    const chosen = match.picks.get(index), closed = match.locked.has(index), reveal = t >= pred.result;
    const s = match.states[index].sides[p.off];
    $('question').textContent = reveal ? pred.actual ? `${teams[p.off]} ${pass?'passed':'went'} ${pred.actual}` : 'No pass · pick void' : `Where will ${teams[p.off]} ${pass?'pass':'enter'}?`;
    $('picks').innerHTML = lanes.map((l,i) => {
      const locked = l === pred.locked;
      const cl = reveal && l===pred.actual ? 'right' : locked ? 'locked' : chosen===l ? (reveal && pred.actual?'wrong':'picked') : '';
      const title = locked ? pass ? 'The pass must change lanes' : 'Cannot repeat the last entry' : `Pick ${l} (${i+1})`;
      return `<button class="${cl}${cl==='right' && chosen===l?' picked':''}" data-pick="${l}" ${closed || chosen || locked ? 'disabled' : ''} title="${title}">${cap(l)}${cl==='right'?' ✓':cl==='wrong'?' ×':''}</button>`;
    }).join('');
    $('feedback').textContent = reveal ? !pred.actual ? 'Stopped at the press. No points either way.' : `${chosen ? chosen===pred.actual?'You read it! ':'Missed it. ':''}${teams[p.def]} picked ${pred.read}.`
      : closed ? match.seen.has(index) ? 'Replay · predictions closed' : 'Picks locked. Watch the defense.'
      : chosen ? `${cap(chosen)} locked in. Watch the run.` : pass ? `No bluffs. Pass must leave ${p.a.call}.` : `${cap(p.a.call)} called · ${s.bluffs} bluff${s.bluffs===1?'':'s'} left`;
  }
  function choose(l) {
    if (!current() || match.locked.has(index) || match.picks.has(index) || prediction(index).locked===l) return;
    match.picks.set(index,l); Stadium.sound('lock'); pickPanel(current());
  }

  function stage(p) {
    if (t >= resultAt(p)+1.45) return 'recap';
    if (t >= resultAt(p)) return 'result';
    if (t >= time.shot) return 'shot';
    if (t >= time.pass) return 'receive';
    if (t >= time.press) return 'pass';
    if (t >= time.reveal) return 'break';
    return 'call';
  }
  // Only the prior drives inform the scouting report. No win odds or inferred motives.
  function scouting(state, off) {
    const prior = state.plays.filter(p => p.off===off), last=prior.at(-1), team=teams[off];
    if (!last) return 'The defense hears the call too. Truth or bluff?';
    const lastTwo = prior.slice(-2);
    if (prior.length >= 2 && lastTwo.every(p => p.save)) return `${teams[1-off]} saved both of ${team}’s last two shots.`;
    if (prior.length >= 2 && lastTwo.every(p => !p.points)) return `${team} has gone two drives without scoring. Last time: ${last.stopped?'turnover':'keeper save'}.`;
    if (!state.sides[off].bluffs) {
      const passes = prior.filter(p => p.pass).map(p => p.a.pass);
      return passes.length ? `${team}’s last passes: ${passes.slice(-3).join(' → ')}. The receiver has to switch lanes.` : 'Both bluffs are gone. The defense knows the entry.';
    }
    const lies=prior.filter(p=>p.a.call!==p.a.entry).length;
    return `${team} ${lies ? `bluffed ${lies} of ${prior.length} calls` : 'has played it straight so far'}. Last entry: ${last.a.entry}. That lane is locked.`;
  }
  function commentary(p, k) {
    const {a, d, off, def} = p, striker = teams[off], rival = teams[def], lie = a.call !== a.entry;
    const state = match.states[index], after = match.states[index+1];
    const margin = state.score[def]-state.score[off];
    const chip = a.chip==='ghost' ? 'Ghost dodges the first correct field read.' : a.chip==='surge' ? 'Surge! Three points or nothing. One hit ends it.' : 'Two charges. Each field hit takes one away.';
    const read = (what,loc,r) => r==='ghost' ? `${rival} reads ${loc}, but Ghost absorbs the hit.` : r==='hit' ? `${rival} calls it. One charge lost.` : `${rival} covers ${loc}. The ${what} gets through.`;
    if (k==='call') {
      const tip = !index ? 'Guess the entry lane. Two hits stop the run. Beat the keeper to score.'
        : index >= C.drives ? `Overtime. ${margin>0?`${margin} to stay alive.`:'The higher score after this pair wins.'}`
        : index===C.drives-1 && margin>0 ? `${striker} needs ${margin} to tie. This is the last regular drive.`
        : scouting(state,off);
      if (index >= C.drives-1 && index%2 && margin===0) return ['Match point', `Tied ${state.score.join(' – ')}. One goal wins it.`, `${striker} calls ${a.call}. ${rival} needs a stop to force overtime.`];
      return ['Kickoff', state.sides[off].bluffs ? `${striker} calls ${a.call}. Do you buy it?` : `${striker} must go ${a.call}. Who gets the pass?`,tip];
    }
    if (k==='break') return [lie?'Bluff':'Honest', `${striker} breaks ${a.entry}${lie?' instead!':''}`,chip];
    if (k==='pass') return ['Press',p.entry==='clear'?'Past the first line':p.entry==='ghost'?'Ghost through the press':'Contact on the entry',read('run',d.press,p.entry)];
    if (k==='receive'||k==='shot') return [k==='shot'?'Shot':'Pass', `${cap(a.pass)} lane · ${a.chip==='surge'?3:p.charge} on the line`,read('pass',d.trap,p.pass)];
    const title = p.points ? `${striker} scores ${p.points} · ${after.score.join(' – ')}` : p.save ? `${rival} saves ${a.shot}!` : `${rival} shuts down the run`;
    const detail = p.stopped ? `${striker} ran out of charge at the ${p.afterEntry ? 'pass' : 'press'}. The keeper never had to move.`
      : p.save ? `${rival} read the ${a.shot} shot${a.chip==='surge'?' and wiped out a three-point Surge':''}.` : `${striker} shoots ${a.shot}. ${rival} dives ${d.keeper}.${a.chip==='surge'?' A perfect Surge.':''}`;
    const flip = margin>0 && p.points>margin;
    if (k==='recap') {
      const context = after.winner!=null ? `${teams[after.winner]} takes the match.` : after.score[0]===after.score[1] ? 'All square.' : '';
      const reason = p.stopped ? a.chip==='surge' ? 'One read was enough to kill the Surge.' : 'Both field reads landed. No shot.'
        : p.save ? `The keeper was waiting ${a.shot}.` : `${p.charge===2?'Both charges intact.':a.chip==='surge'?'Three-point gamble pays off.':'One charge left.'} The keeper went ${d.keeper}.`;
      return ['Breakdown',title,`${context} ${reason}`.trim()];
    }
    return [flip?'Lead change':p.points?'Goal':p.save?'Save':'Turnover',title,detail];
  }
  function render(playAudio) {
    const p = current(); if (!p) return;
    const k = stage(p), changed = k!==lastStage;
    if (changed) {
      const done = k==='result'||k==='recap';
      const revealed = k!=='call';
      if (t >= prediction(index).deadline) match.locked.add(index);
      if (t >= prediction(index).result) match.seen.add(index);
      if (done) match.completed = Math.max(index+1, match.completed);
      const [label, headline, detail] = commentary(p,k);
      $('stage-name').textContent = label;
      $('call').innerHTML = `<b>${esc(headline)}</b><p>${esc(detail)}</p>`;
      if (k!=='recap') {
        const boardState = done ? match.states[index+1] : { ...match.states[index], sides: revealed ? match.states[index+1].sides : match.states[index].sides };
        board(boardState,p.off,done && p.points);
        booth(p,done); pickPanel(p); log(); rail(); sync();
      }
      $('impact').hidden = k!=='result';
      if (k==='result') {
        const id = p.points ? p.off : p.def;
        $('impact').innerHTML = `<span ${side(id)}>${teams[id]}${p.points?' +'+p.points:''}</span><b>${p.points ? p.points===3?'Surge goal!':'Goal!' : p.save?'Saved!':'Stuffed!'}</b>`;
      }
      if (playAudio) {
        const cue = { break:'kick', pass:p.entry==='hit'?'hit':'pass', receive:p.pass==='hit'?'hit':'pass', shot:'shot', result:p.points?'goal':'save' }[k];
        if (cue) Stadium.sound(cue);
      }
      lastStage=k;
    }
    document.querySelector('.deadline i').style.transform = `scaleX(${Math.max(0,1-t/prediction(index).deadline)})`;
    document.querySelector('#rail .here i').style.transform = `scaleX(${Math.min(1,t/(resultAt(p)+4.5))})`;
    if (k!=='recap' || changed) arena.draw(p,t);
  }
  function finish() {
    paused = true; sync();
    const state = match.states[index+1], {winner, score, reason} = state;
    $('end').hidden = false;
    $('end').innerHTML = `<div class="result-label" ${side(winner??0)}>${reason} · ${score.join(' – ')}</div><h2>${winner==null?'Draw':teams[winner]+' wins'}</h2>
      <p>${$('pick-count').textContent} reads · ${state.plays.filter(p=>p.save).length} saves · ${state.plays.filter(p=>p.a.call!==p.a.entry).length} bluffs</p>
      <div class="controls"><button class="secondary" data-do="again">Watch again</button><button class="primary" data-do="recorded">Another match</button></div>`;
    $('next-btn').disabled = true;
    document.querySelector('.film')?.remove();
    Stadium.sound('final');
  }
  function clock(n) {
    const dt = Math.max(0, Math.min(.1, (n-frameTime)/1000)); frameTime = n;
    const p = current();
    if (!panel.open && !document.hidden && !paused && p) {
      t += dt*rate;
      if (t >= resultAt(p)+4.5) {
        if (match.states[index+1].reason) finish(); else go(index+1);
      } else if (!paintedAt || n-paintedAt>=1000/60-1) { render(true); paintedAt=n; }
    }
    requestAnimationFrame(clock);
  }
  function sync() {
    $('toggle').innerHTML = icon(paused?'play':'pause'); $('toggle').setAttribute('aria-label',paused?'Play':'Pause');
    $('rate').textContent = `${rate}×`;
    const film = document.querySelector('.film');
    if (film) film.innerHTML = paused ? `${icon('play')}Resume` : `${icon('pause')}Hold breakdown`;
  }
  function toggle() {
    if (!$('end').hidden && current()) { paused=false; go(0); return; }
    paused=!paused; sync();
  }
  function next() {
    const p=current(); if (!p || !$('end').hidden) return;
    const cut=[...Object.values(time),resultAt(p)+1.45].find(x=>x>t+.01 && x<=resultAt(p)+1.45);
    if (cut) { t=cut; render(true); }
    else if (match.states[index+1].reason) finish(); else go(index+1);
  }
  function modal(html) { $('content').innerHTML=html; panel.showModal(); }
  function setup() {
    const saved = !!LLM.settings().keys.anthropic;
    modal(`<h2>New duel</h2><p>Two independent Claude Haiku 5.5 coaches. Each gets the same rules, the public history and its own private strategy.</p>
      <button class="secondary" data-do="tape0">Match 01 · Replay</button><button class="secondary" data-do="tape1">Match 02 · Replay</button>
      <p><b>Play a fresh match</b><br>20 Anthropic calls in regulation, more for overtime or invalid replies. Charges go to your API account.</p>
      <label>Anthropic API key<input id="api" type="password" autocomplete="off" placeholder="${saved?'Use the key saved in Beacon Cup':'Key for this match only'}"></label>
      <button class="primary" data-do="live">Start live duel</button><p id="setup-error"></p><p><a href="island.html">Switch to Beacon Cup ↗</a></p>`);
  }
  $('new-match').onclick=setup;
  panel.addEventListener('close', () => { if ($('api')) $('api').value=''; });
  $('rules').onclick=()=>modal(`<h2>How to watch</h2><p><b>Five drives each, highest score wins.</b> Each team has three players. The bright ball carries two points of charge.</p>
    <ol><li><b>Read the run.</b> Pick the real entry lane before kickoff. Coaches must call a lane but can lie twice. They can’t repeat their own last entry.</li>
    <li><b>Press & pass.</b> The defense guesses the entry and the pass. The pass must change lanes. Every correct read strips one point. At zero, the run ends.</li>
    <li><b>Beat the keeper.</b> Shoot anywhere. If the keeper guesses right, no goal. Otherwise, score the remaining charge.</li></ol>
    <p><b>One-use chips.</b> Ghost ignores one field hit. Surge scores three but one hit ends the run. Neither beats a keeper save.</p>
    <p>Ties go to paired overtime drives. After three extra pairs, saves, field reads and finally the last scorer break a tie.</p><p><b>You vs AI:</b> Your lane pick competes against the defending coach’s guess. Only drives you pick count. Once bluffs run out, predict the pass instead.</p><p>Both replays use real Claude Haiku 5.5 decisions. The quotes are the coaches’ own words.</p>
    <p>Space pauses · 1/2/3 pick lanes · R replays · → skips ahead</p><button class="primary" data-do="close">Back to the field</button>`);
  $('sound-btn').onclick=()=>{
    sound=!sound; Stadium.enable(sound); const label=sound?'Sound on':'Sound off';
    $('sound-btn').innerHTML=`${icon(sound?'sound':'mute')}<span>${label}</span>`;
    $('sound-btn').setAttribute('aria-pressed',sound); $('sound-btn').setAttribute('aria-label',sound?'Turn sound off':'Turn sound on');
    if (sound) Stadium.sound('lock');
  };
  $('toggle').onclick=toggle; $('next-btn').onclick=next;
  $('restart').onclick=()=>{ paused=false; go(index); };
  $('rate').onclick=()=>{rate=rate===1?1.5:rate===1.5?2:rate===2?.5:1;sync();};
  $('wide').onclick=()=>document.body.classList.toggle('focus');
  document.addEventListener('click',e=>{
    const b=e.target.closest('button'); if (!b||b.disabled) return;
    const {pick,drive,do:action}=b.dataset;
    if (pick) choose(pick);
    if (drive!=null) { paused=false; go(+drive); }
    if (!action) return;
    if (action==='live') {
      const key=$('api').value.trim()||LLM.settings().keys.anthropic;
      if (!key) { $('setup-error').textContent='Enter an Anthropic API key to start.'; return; }
      $('api').value='';panel.close();start(null,key);return;
    }
    panel.close();
    if (action==='film') { if (!paused) { t=resultAt(current())+1.46; render(false); } toggle(); }
    if (action==='retry') { match.error=null;waiting();produce(match); }
    if (action==='again') { paused=false;go(0); }
    if (action==='recorded') start(CrownTapes[match.tape===CrownTapes[0]?1:0]);
    if (action.startsWith('tape')) start(CrownTapes[+action.slice(-1)]);
  });
  document.addEventListener('keydown',e=>{
    if (panel.open || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    if (e.key===' ') {e.preventDefault();toggle();}
    else if (e.key==='ArrowRight') next();
    else if (e.key==='r') $('restart').click();
    else if (e.key==='f' && innerWidth>600) $('wide').click();
    else if (['1','2','3'].includes(e.key)) choose(lanes[Number(e.key)-1]);
  });
  start(CrownTapes[0]); requestAnimationFrame(clock);
})();
