// Tiny synthesised sounds (WebAudio oscillators, no audio files and no network).
// Everything is guarded: if audio is unavailable or the tab has had no gesture yet,
// the game stays silent and nothing breaks.

export function createSound() {
  let context = null;

  function ensure() {
    if (context !== null) return context;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return null;
      context = new AudioContext();
    } catch {
      return null;
    }
    return context;
  }

  /** A short beep: frequency in Hz, length in seconds, kind of wave, quiet gain. */
  function beep(frequency, seconds, kind, gainValue) {
    const ctx = ensure();
    if (ctx === null || ctx.state === 'suspended') return;
    try {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = kind;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(gainValue, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + seconds);
      oscillator.connect(gain);
      gain.connect(ctx.destination);
      oscillator.start();
      oscillator.stop(ctx.currentTime + seconds);
    } catch {
      // Sound is garnish: never let it break the game.
    }
  }

  return {
    flipper() {
      beep(220, 0.05, 'square', 0.03);
    },
    bumper() {
      beep(660, 0.08, 'triangle', 0.06);
    },
    sling() {
      beep(330, 0.06, 'square', 0.04);
    },
    lane() {
      beep(880, 0.07, 'sine', 0.05);
    },
    ramp() {
      beep(523, 0.09, 'sine', 0.05);
      setTimeout(() => beep(784, 0.12, 'sine', 0.05), 70);
    },
    target() {
      beep(440, 0.06, 'triangle', 0.05);
    },
    drain() {
      beep(196, 0.25, 'sawtooth', 0.05);
    },
    launch() {
      beep(392, 0.1, 'sine', 0.05);
    },
    multiball() {
      [523, 659, 784, 1047].forEach((freq, i) => {
        setTimeout(() => beep(freq, 0.12, 'triangle', 0.06), i * 80);
      });
    },
  };
}
