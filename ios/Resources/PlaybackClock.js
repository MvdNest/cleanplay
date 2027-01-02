// Runs in an isolated WebKit world. The SDK owns the metadata and the controls.
// No communication with the Spotify page or access to the audio stream is needed.
(() => {
  'use strict';
  if (window === top || parent !== top) return;
  const sdk = location.origin === 'https://sdk.scdn.co' && location.pathname === '/embedded/index.html';
  const smoke = typeof cleanPlaySmoke !== 'undefined' && cleanPlaySmoke && location.href === 'about:srcdoc';
  if (!sdk && !smoke) return;
  const session = navigator.mediaSession;
  if (!session || typeof session.setPositionState !== 'function') return;

  let sequence = 0, pending = [], ownedTitle = null;
  const currentTitle = () => session.metadata?.title?.trim().normalize();
  globalThis.cleanPlayPosition = sample => {
    if (!sample || !Number.isSafeInteger(sample.sequence) || sample.sequence <= sequence) return;
    sequence = sample.sequence;
    for (const timer of pending) clearTimeout(timer);
    pending = [];
    if (sample.clear) {
      if (ownedTitle && currentTitle() === ownedTitle) {
        try { session.setPositionState(); } catch {}
      }
      ownedTitle = null;
      return;
    }
    const {title, duration, position, playing, timestamp} = sample;
    if (!title || typeof title !== 'string' || typeof playing !== 'boolean' ||
        !Number.isFinite(duration) || duration <= 0 || !Number.isFinite(position) ||
        !Number.isFinite(timestamp)) return;
    const key = title.trim().normalize();
    const apply = () => {
      if (sample.sequence !== sequence || !key || currentTitle() !== key) return;
      const age = Math.max(0, Date.now() - timestamp);
      if (age > 5000) return;
      try {
        // WebKit advances the position from the last sample when state is playing.
        // Keep the rate non-zero even while paused, as required by Media Session.
        session.playbackState = playing ? 'playing' : 'paused';
        const timing = {duration:duration/1000, playbackRate:1,
          position:Math.min(duration,Math.max(0,position + (playing ? age : 0)))/1000};
        session.setPositionState(timing);
        // Only the simulator's local srcdoc fixture can report the applied values.
        if (smoke) document.documentElement.dataset.appliedDuration = String(timing.duration);
        ownedTitle = key;
      } catch {}
    };
    apply();
    // A track change can deliver its SDK event before WebKit has the new title.
    // Give the same sample a short window to settle. Never poll in the background.
    pending = [120, 650, 1600].map(delay => setTimeout(apply, delay));
  };
  window.webkit.messageHandlers.cleanPlayClock.postMessage('ready');
})();
