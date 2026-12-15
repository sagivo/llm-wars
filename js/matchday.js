/* Short calls from one local commentary track, synchronized to the pausable game
   clock. Jumping a round, skipping a beat or changing speed also moves the audio. */
(function () {
  'use strict';
  const track = new Audio();
  const source = 'media/four-crowns.mp3';
  // A static host may reply to every range request with a full 200. Give the
  // player a seekable local copy so a chapter jump never restarts the opening call.
  track.preload = 'metadata';
  if (location.protocol === 'file:') track.src = source;
  else fetch(source).then(r => {
    if (!r.ok) throw Error('No commentary track');
    return r.blob();
  }).then(blob => { track.src = URL.createObjectURL(blob); }).catch(() => { track.src = source; });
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
    const elapsed = clock.t - current.time;
    if (elapsed >= current.duration) { stop(); return; }
    if (clock.paused || clock.speed !== 1 || document.hidden) { track.pause(); return; }
    if (track.paused && !current.blocked) {
      const cue = current;
      track.currentTime = (current.start + elapsed) / 1000;
      track.play().catch(() => { cue.blocked = true; });
    }
  }
  function call(round, key, clock) {
    stop();
    const segment = round && key && VoiceCues[round - 1]?.[key];
    if (!segment) return 0;
    const [start, duration] = segment;
    current = { start, duration, time: clock.t };
    sync(clock);
    return duration + 220;
  }
  function fx(name) { if (enabled) Stadium.sound(name); }
  window.MatchSound = { enable, toggle: () => enable(!enabled), sync, stop, call, fx };
})();
