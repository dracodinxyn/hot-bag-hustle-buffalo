/**
 * Synthesized WebAudio SFX — no audio files. Every sound is a short recipe of
 * oscillator/noise "notes". Mute state lives in the save (S.audio.muted).
 * Safe in node (no AudioContext): play() just returns false.
 */
export const SFX_V = 1;

// [delaySec, freqHz, durSec, wave, gain, slideToHz?]
export const SFX = Object.freeze({
  cash: [[0, 988, 0.07, 'square', 0.05], [0.07, 1319, 0.16, 'square', 0.05]],
  bigCash: [[0, 784, 0.06, 'square', 0.05], [0.06, 988, 0.06, 'square', 0.05], [0.12, 1319, 0.06, 'square', 0.05], [0.18, 1568, 0.22, 'triangle', 0.06]],
  upgrade: [[0, 220, 0.25, 'sawtooth', 0.04, 880], [0.22, 1046, 0.12, 'triangle', 0.05]],
  callin: [[0, 440, 0.09, 'sine', 0.06], [0.1, 480, 0.09, 'sine', 0.06], [0.28, 440, 0.09, 'sine', 0.06], [0.38, 480, 0.09, 'sine', 0.06]],
  robot: [[0, 660, 0.06, 'square', 0.04], [0.09, 990, 0.06, 'square', 0.04], [0.18, 520, 0.1, 'square', 0.04, 260]],
  tierUp: [[0, 523, 0.12, 'triangle', 0.06], [0.12, 659, 0.12, 'triangle', 0.06], [0.24, 784, 0.12, 'triangle', 0.06], [0.36, 1046, 0.35, 'square', 0.04], [0.36, 523, 0.35, 'triangle', 0.04]],
  event: [[0, 330, 0.12, 'sawtooth', 0.04], [0.14, 262, 0.12, 'sawtooth', 0.04], [0.28, 392, 0.22, 'sawtooth', 0.04, 523]],
  error: [[0, 140, 0.18, 'sawtooth', 0.05, 90]],
  tap: [[0, 1200, 0.025, 'square', 0.025]],
  horn: [[0, 349, 0.22, 'sawtooth', 0.045], [0, 440, 0.22, 'sawtooth', 0.035]],
  goal: [[0, 659, 0.1, 'square', 0.045], [0.1, 880, 0.1, 'square', 0.045], [0.2, 1175, 0.28, 'triangle', 0.06]],
  turbo: [[0, 0, 0.35, 'noise', 0.09], [0, 90, 0.6, 'sawtooth', 0.06, 1400], [0.15, 180, 0.5, 'square', 0.03, 2000], [0.55, 1568, 0.18, 'triangle', 0.05]],
  wrench: [[0, 0, 0.06, 'noise', 0.08], [0.09, 0, 0.05, 'noise', 0.06], [0.16, 1800, 0.05, 'square', 0.02]],
  squeak: [[0, 900, 0.08, 'square', 0.03, 400], [0.06, 600, 0.12, 'sawtooth', 0.025, 200]],
  bump: [[0, 0, 0.08, 'noise', 0.07], [0, 90, 0.12, 'sine', 0.05, 40]],
});

let ctx = null, master = null, noiseBuf = null;
function audio() {
  if (ctx) return ctx;
  const AC = typeof globalThis !== 'undefined' && (globalThis.AudioContext || globalThis.webkitAudioContext);
  if (!AC) return null;
  try {
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9;
    // Gentle compressor so stacked SFX don't clip on phone speakers.
    const comp = ctx.createDynamicsCompressor?.();
    if (comp) { master.connect(comp).connect(ctx.destination); } else master.connect(ctx.destination);
  } catch { ctx = null; }
  return ctx;
}
function noise(ac) {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.2, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

export function isMuted(S) { return !!S?.audio?.muted; }
export function ensureAudio(S) {
  if (!S.audio || typeof S.audio !== 'object') S.audio = { v: SFX_V, muted: false };
  S.audio.muted = !!S.audio.muted;
  S.sound = !S.audio.muted; // legacy mirror for old code paths
  return S.audio;
}
export function toggleMute(S) { ensureAudio(S); S.audio.muted = !S.audio.muted; S.sound = !S.audio.muted; return S.audio.muted; }

/** Play a named SFX. Returns true when scheduled. Never throws. */
export function play(S, name) {
  if (isMuted(S)) return false;
  const recipe = SFX[name];
  if (!recipe) return false;
  const ac = audio();
  if (!ac) return false;
  try {
    if (ac.state === 'suspended') ac.resume?.();
    const t0 = ac.currentTime + 0.01;
    for (const [delay, f, dur, wave, gain, slide] of recipe) {
      const g = ac.createGain();
      const t = t0 + delay;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      g.connect(master);
      if (wave === 'noise') {
        const src = ac.createBufferSource(); src.buffer = noise(ac);
        const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2400;
        src.connect(bp).connect(g); src.start(t); src.stop(t + dur + 0.02);
      } else {
        const o = ac.createOscillator(); o.type = wave; o.frequency.setValueAtTime(f, t);
        if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
        o.connect(g); o.start(t); o.stop(t + dur + 0.02);
      }
    }
    return true;
  } catch { return false; }
}

/** Robot beeps with explicit tones (used by the AI driver's beep pattern). */
export function playTones(S, tones = [], gap = 0.14) {
  if (isMuted(S) || !tones.length) return false;
  const ac = audio();
  if (!ac) return false;
  try {
    const t0 = ac.currentTime + 0.01;
    tones.forEach((f, i) => {
      const o = ac.createOscillator(), g = ac.createGain(), t = t0 + i * gap;
      o.type = 'square'; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.035, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.12);
    });
    return true;
  } catch { return false; }
}
