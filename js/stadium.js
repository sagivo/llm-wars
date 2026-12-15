/* Opt-in arena sound. Short synthesized calls; no external audio or autoplay. */
(function () {
  'use strict';
  let audio, master, crowd;
  function enable(on) {
    if (!on) { audio?.suspend(); return; }
    if (!audio) {
      audio = new AudioContext();
      master = audio.createGain(); master.gain.value = .24; master.connect(audio.destination);
      crowd = audio.createBuffer(1, audio.sampleRate * 3, audio.sampleRate);
      const channel = crowd.getChannelData(0);
      let last = 0;
      for (let i = 0; i < channel.length; i++) { last = .8 * last + .35 * (Math.random()*2-1); channel[i] = last; }
    }
    audio.resume();
  }
  function envelope(start, duration, volume, attack) {
    const g = audio.createGain(); g.connect(master);
    g.gain.setValueAtTime(0, start); g.gain.linearRampToValueAtTime(volume, start + attack);
    g.gain.exponentialRampToValueAtTime(.001, start + duration);
    return g;
  }
  function tone(hz, end, duration, delay=0, loud=.42) {
    const t = audio.currentTime+delay, osc = audio.createOscillator();
    osc.type='triangle'; osc.frequency.setValueAtTime(hz,t); osc.frequency.exponentialRampToValueAtTime(end,t+duration);
    osc.connect(envelope(t,duration,loud,.01)); osc.start(t); osc.stop(t+duration);
  }
  function sound(event) {
    if (!audio || audio.state !== 'running') return;
    if (event==='kick') { tone(900,1400,.22); tone(1160,1550,.21,.065,.21); }
    if (event==='lock') tone(570,880,.11);
    if (event==='pass') tone(200,740,.31);
    if (event==='shot') tone(175,1450,.65);
    if (event==='hit') { tone(210,42,.35,0,1); tone(125,40,.32,.06,.6); }
    if (event==='goal'||event==='save'||event==='final') {
      const source = audio.createBufferSource(); source.buffer=crowd;
      source.connect(envelope(audio.currentTime,2.8,.92,.33)); source.start();
      const chord = event==='save' ? [392,261,196] : event==='goal' ? [329,494,659] : [329,494,659,830,988];
      chord.forEach((f,i)=> { tone(f,f,.61,i*.106); tone(f/2,f/2,.87,i*.106,.5); });
    }
  }
  window.Stadium = { enable, sound };
})();
