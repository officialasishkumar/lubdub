import type { SoundId } from "../engine/types";

// Heart, breath and bowel sounds made in the browser from simple tones and noise.
// They are synthesised teaching sounds, not recordings of a patient, and are labelled as such.

let ctx: AudioContext | undefined;
let stopCurrent: (() => void) | undefined;

function noise(ac: AudioContext, seconds: number): AudioBuffer {
  const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * seconds), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}
function thump(ac: AudioContext, out: AudioNode, at: number, freq: number, gain: number) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = "sine"; o.frequency.setValueAtTime(freq, at); o.frequency.exponentialRampToValueAtTime(freq * 0.55, at + 0.09);
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
  o.connect(g).connect(out); o.start(at); o.stop(at + 0.16);
}
function breath(ac: AudioContext, out: AudioNode, at: number, len: number, gain: number, freq: number) {
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = noise(ac, len); f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.7;
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain, at + len * 0.45); g.gain.linearRampToValueAtTime(0.0001, at + len);
  src.connect(f).connect(g).connect(out); src.start(at); src.stop(at + len);
}
function wheeze(ac: AudioContext, out: AudioNode, at: number, len: number) {
  for (const hz of [410, 520, 660]) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sawtooth"; o.frequency.setValueAtTime(hz, at); o.frequency.linearRampToValueAtTime(hz * 0.86, at + len);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(0.035, at + len * 0.3); g.gain.linearRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(out); o.start(at); o.stop(at + len);
  }
}
function crackle(ac: AudioContext, out: AudioNode, at: number) {
  const src = ac.createBufferSource(), g = ac.createGain(), f = ac.createBiquadFilter();
  src.buffer = noise(ac, 0.012); f.type = "highpass"; f.frequency.value = 900;
  g.gain.setValueAtTime(0.22, at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.012);
  src.connect(f).connect(g).connect(out); src.start(at);
}

export const SOUND_LABEL: Record<SoundId, string> = {
  "heart-normal": "Heart sounds", "heart-fast": "Fast heart sounds", "heart-slow": "Slow heart sounds",
  "lungs-clear": "Clear breath sounds", "lungs-wheeze": "Wheeze", "lungs-crackles": "Crackles",
  "bowel-normal": "Bowel sounds", "bowel-quiet": "Quiet bowel sounds",
};

/** Plays about six seconds. `rate` is beats or breaths a minute. Returns a function that stops it. */
export function playSound(id: SoundId, rate: number): () => void {
  stopCurrent?.();
  const AC: typeof AudioContext | undefined = (window as any).AudioContext ?? (window as any).webkitAudioContext;
  if (!AC) return () => {};
  ctx ??= new AC();
  const ac = ctx;
  void ac.resume();
  const master = ac.createGain();
  master.gain.value = 0.9;
  master.connect(ac.destination);
  const t0 = ac.currentTime + 0.05, total = 6;
  if (id.startsWith("heart")) {
    const period = 60 / Math.max(35, Math.min(180, rate));
    for (let t = 0; t < total; t += period) { thump(ac, master, t0 + t, 62, 0.9); thump(ac, master, t0 + t + Math.min(0.32, period * 0.38), 88, 0.6); }
  } else if (id.startsWith("lungs")) {
    const period = 60 / Math.max(8, Math.min(40, rate));
    for (let t = 0; t < total; t += period) {
      const inLen = period * 0.42, outLen = period * 0.5;
      breath(ac, master, t0 + t, inLen, 0.16, 520);
      breath(ac, master, t0 + t + inLen, outLen, 0.09, 380);
      if (id === "lungs-wheeze") wheeze(ac, master, t0 + t + inLen, outLen);
      if (id === "lungs-crackles") for (let k = 0; k < 9; k++) crackle(ac, master, t0 + t + inLen * (0.45 + 0.06 * k));
    }
  } else {
    const n = id === "bowel-quiet" ? 2 : 9;
    for (let k = 0; k < n; k++) { const at = t0 + (k * total) / n + Math.random() * 0.3; thump(ac, master, at, 150 + Math.random() * 120, 0.25); thump(ac, master, at + 0.09, 210 + Math.random() * 90, 0.18); }
  }
  const stop = () => { try { master.gain.setTargetAtTime(0, ac.currentTime, 0.03); setTimeout(() => master.disconnect(), 200); } catch { /* already stopped */ } };
  stopCurrent = stop;
  setTimeout(() => { if (stopCurrent === stop) stopCurrent = undefined; }, total * 1000 + 300);
  return stop;
}
