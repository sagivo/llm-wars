/* Short calls from one local commentary track, synchronized to the pausable game
   clock. Jumping a round, skipping a beat or changing speed also moves the audio. */
(function () {
  'use strict';
  const track = new Audio();
  let source, cues, local;
  // A static host may reply to every range request with a full 200. Give the
  // player a seekable local copy so a chapter jump never restarts the opening call.
  track.preload = 'metadata';
  function select(siege) {
    const file = siege ? 'media/siege.mp3' : 'media/four-crowns.mp3';
    if (source === file) return;
    source = file;
    cues = siege ? SiegeCues : VoiceCues;
    if (local) URL.revokeObjectURL(local);
    track.removeAttribute('src'); track.load();
    if (location.protocol === 'file:') track.src = source;
    else fetch(file).then(r => {
      if (!r.ok) throw Error('No commentary track');
      return r.blob();
    }).then(blob => {
      if (source === file) { local = URL.createObjectURL(blob); track.src = local; }
    }).catch(() => { if (source === file) track.src = file; });
  }
  let enabled = false, current = null;
  function enable(on) {
    enabled = on;
    const b = document.getElementById('btn-volume');
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', `Turn ${on ? 'off' : 'on'} commentary and sound`);
    b.querySelector('use').setAttribute('href', on ? '#i-volume' : '#i-mute');
    if (window.AudioContext) Stadium.enable(on);
    if (!on) track.pause();
  }
  function stop() { track.pause(); current = null; }
  function sync(clock) {
    if (!current || !enabled || !track.readyState) return;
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
      track.play().catch(() => { cue.blocked = true; });
    }
  }
  function call(round, key, clock) {
    stop();
    const segment = round && key && cues[round - 1]?.[key];
    if (!segment) return 0;
    const [start, duration] = segment;
    current = { start, duration, time: clock.t, speed:clock.speed, elapsed:0 };
    sync(clock);
    return duration + 220;
  }
  function fx(name) { if (enabled) Stadium.sound(name); }
  window.MatchSound = { select, enable, toggle: () => enable(!enabled), sync, stop, call, fx };
})();
