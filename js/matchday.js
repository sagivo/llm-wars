/* Commentary and quoted messages use separate local audio tracks, but share a
   single playhead. Skipping a line or changing rounds always stops the old voice. */
(function () {
  'use strict';
  const commentary = new Audio(), dialogue = new Audio();
  let source, cues, lines, local, dialogueLoad, enabled = false, current = null;
  // A static host may reply to every range request with a full 200. Give the
  // player a seekable local copy so a chapter jump never restarts the opening call.
  async function load(file) {
    if (location.protocol === 'file:') return file;
    try {
      const r = await fetch(file);
      if (r.ok) return URL.createObjectURL(await r.blob());
    } catch { /* fall back to direct media playback */ }
    return file;
  }
  function select(recording) {
    stop();
    lines = recording === window.Siege ? DialogueCues.siege : recording === window.FourCrowns ? DialogueCues.crowns
      : recording === window.FeaturedMatch ? DialogueCues.duel : null;
    if (lines && !dialogueLoad) {
      dialogue.preload = 'metadata';
      dialogueLoad = load('media/dialogue.mp3').then(url => { dialogue.src = url; });
    }
    if (!lines || lines === DialogueCues.duel) { cues = null; return; }
    const siege = recording.siege;
    const file = siege ? 'media/siege.mp3' : 'media/four-crowns.mp3';
    cues = siege ? SiegeCues : VoiceCues;
    if (source === file) return;
    source = file;
    if (local) URL.revokeObjectURL(local);
    commentary.removeAttribute('src'); commentary.load();
    commentary.preload = 'metadata';
    load(file).then(url => {
      if (source !== file) { URL.revokeObjectURL(url); return; }
      local = url; commentary.src = url;
    });
  }
  function enable(on) {
    enabled = on;
    const b = document.getElementById('btn-volume');
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', `Turn ${on ? 'off' : 'on'} voices, commentary and sound`);
    b.querySelector('use').setAttribute('href', on ? '#i-volume' : '#i-mute');
    if (window.AudioContext) Stadium.enable(on);
    if (!on) current?.track.pause();
  }
  function stop() { current?.track.pause(); current = null; }
  // Audio keeps running when a slow or occluded tab throttles animation frames.
  // Enforce the cut on the media clock too, before the next speaker on the reel.
  function cutAtEnd() {
    if (current?.track === this && !this.paused && !this.seeking && this.currentTime * 1000 >= current.start + current.duration) stop();
  }
  commentary.addEventListener('timeupdate', cutAtEnd);
  dialogue.addEventListener('timeupdate', cutAtEnd);
  function sync(clock) {
    if (!current || !enabled || !current.track.readyState) return;
    const { track } = current;
    const rate = Math.max(.85,clock.speed);
    if (clock.speed !== current.speed) {
      track.pause(); current.time = clock.t - current.elapsed * clock.speed / rate; current.speed = clock.speed;
    }
    const elapsed = current.elapsed = (clock.t - current.time) * rate / clock.speed;
    if (elapsed >= current.duration) { stop(); return; }
    if (clock.paused || clock.speed > 1 || document.hidden) { track.pause(); return; }
    if (track.paused && !current.blocked) {
      const cue = current;
      track.playbackRate = rate;
      track.currentTime = (current.start + elapsed) / 1000;
      track.play().catch(err => { if (err.name !== 'AbortError') cue.blocked = true; });
    }
  }
  function call(round, key, clock, line) {
    stop();
    const segment = line != null ? lines?.[round - 1]?.[line] : key && cues?.[round - 1]?.[key];
    if (!segment) return 0;
    const [start, duration] = segment;
    current = { track: line != null ? dialogue : commentary, start, duration, time: clock.t, speed:clock.speed, elapsed:0 };
    sync(clock);
    return duration + 220;
  }
  function fx(name) { if (enabled) Stadium.sound(name); }
  window.MatchSound = { select, enable, toggle: () => enable(!enabled), sync, stop, call, fx };
})();
