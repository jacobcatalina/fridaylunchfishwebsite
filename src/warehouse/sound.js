/** Tiny synthesized sound effects (Web Audio, no files). */
let ac = null;
let muted = localStorage.getItem('warehousego_muted') === '1';

function ctx() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ac = new AC();
  }
  if (ac.state === 'suspended') ac.resume();
  return ac;
}

/** Call from a user gesture so iOS allows audio. */
export function unlockAudio() { ctx(); }

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  localStorage.setItem('warehousego_muted', muted ? '1' : '0');
  return muted;
}

function tone(freq, dur, { type = 'sine', vol = 0.15, at = 0, slide = 0 } = {}) {
  if (muted) return;
  const a = ctx();
  if (!a) return;
  const t0 = a.currentTime + at;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  step(i) { tone(520 + (i % 8) * 30, 0.05, { type: 'triangle', vol: 0.05 }); },
  undo() { tone(300, 0.05, { type: 'triangle', vol: 0.04 }); },
  blocked() { tone(140, 0.08, { type: 'square', vol: 0.04 }); },
  ready() { tone(660, 0.08, { vol: 0.1 }); tone(990, 0.12, { vol: 0.1, at: 0.08 }); },
  go() { tone(440, 0.1, { type: 'square', vol: 0.06 }); tone(880, 0.16, { type: 'square', vol: 0.06, at: 0.1 }); },
  move() { tone(220, 0.04, { type: 'sine', vol: 0.03 }); },
  crash() {
    tone(180, 0.35, { type: 'sawtooth', vol: 0.18, slide: -140 });
    tone(90, 0.4, { type: 'square', vol: 0.1, at: 0.05, slide: -50 });
  },
  deliver() {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, { type: 'triangle', vol: 0.12, at: i * 0.09 }));
  },
  deadline() { tone(330, 0.15, { type: 'square', vol: 0.08 }); tone(247, 0.25, { type: 'square', vol: 0.08, at: 0.16 }); },
  tick() { tone(1200, 0.03, { type: 'square', vol: 0.03 }); },
};
