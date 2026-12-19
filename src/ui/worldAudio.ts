// Sound for the 3D world, made in the browser from tones and noise: no audio files.
// An engine that rises with speed, footsteps indoors, a pop for each icon collected,
// a chime on reaching a lit circle, a soft thud on bumping into something, and quiet music.

export interface WorldAudio { wake: () => void; mute: (m: boolean) => void; move: (speed: number, max: number, dt: number) => void; pop: (n: number, of: number) => void; chime: () => void; bump: () => void; stop: () => void }

const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25]; // C major pentatonic, two octaves

export function makeWorldAudio(town: boolean, night: boolean): WorldAudio | null {
  const AC: typeof AudioContext | undefined = (window as any).AudioContext ?? (window as any).webkitAudioContext;
  if (!AC) return null;
  let ac: AudioContext | undefined, master: GainNode, engine: OscillatorNode | undefined, engineGain: GainNode, engineFilter: BiquadFilterNode;
  let muted = false, music = 0, stepAt = 0, bumpAt = 0, noiseBuf: AudioBuffer;

  const note = (freq: number, at: number, len: number, gain: number, type: OscillatorType = "sine") => {
    if (!ac) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, at);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    o.connect(g).connect(master); o.start(at); o.stop(at + len + 0.05);
  };
  const thud = (at: number, freq: number, gain: number, len = 0.09) => {
    if (!ac) return;
    const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = noiseBuf; f.type = "lowpass"; f.frequency.value = freq;
    g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
    src.connect(f).connect(g).connect(master); src.start(at); src.stop(at + len + 0.02);
  };
  /** A slow, sparse tune over a held chord, so the world is never silent. */
  const tune = () => {
    if (!ac || muted || document.hidden) return;
    const t = ac.currentTime + 0.05, root = night ? 0 : 2;
    for (const [i, f] of [SCALE[root] / 2, SCALE[root + 2] / 2, SCALE[root + 4] / 2].entries()) note(f, t + i * 0.02, 3.6, 0.018, "triangle");
    let at = t;
    for (let k = 0; k < 4; k++) { if (Math.random() < 0.75) note(SCALE[Math.floor(Math.random() * SCALE.length)], at, 0.9, 0.03, "sine"); at += 0.45 + (k % 2) * 0.45; }
  };

  const wake = () => {
    if (!ac) {
      try { ac = new AC(); } catch { return; }
      master = ac.createGain(); master.gain.value = muted ? 0 : 1.8; master.connect(ac.destination);
      noiseBuf = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.3), ac.sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      if (town) {
        engine = ac.createOscillator(); engineFilter = ac.createBiquadFilter(); engineGain = ac.createGain();
        engine.type = "sawtooth"; engine.frequency.value = 48; engineFilter.type = "lowpass"; engineFilter.frequency.value = 260; engineGain.gain.value = 0;
        engine.connect(engineFilter).connect(engineGain).connect(master); engine.start();
      }
      tune(); music = window.setInterval(tune, 3600);
    }
    if (ac.state === "suspended" && !document.hidden) void ac.resume();
  };
  // Silence when the tab is not the one being looked at; pick up again when it is.
  const onHide = () => { if (!ac) return; if (document.hidden) void ac.suspend(); else void ac.resume(); };
  document.addEventListener("visibilitychange", onHide);
  return {
    wake,
    mute: (m) => { muted = m; if (ac) master.gain.setTargetAtTime(m ? 0 : 1.8, ac.currentTime, 0.05); },
    move: (speed, max, dt) => {
      if (!ac || muted) return;
      const k = Math.min(1, speed / max), now = ac.currentTime;
      if (engine) { engine.frequency.setTargetAtTime(46 + k * 78, now, 0.08); engineFilter.frequency.setTargetAtTime(240 + k * 700, now, 0.08); engineGain.gain.setTargetAtTime(0.012 + k * 0.05, now, 0.1); }
      else if (k > 0.25) { stepAt -= dt; if (stepAt <= 0) { stepAt = 0.3; thud(now, 900, 0.07, 0.05); } }
    },
    pop: (n, of) => {
      if (!ac || muted) return;
      const t = ac.currentTime, i = (n - 1) % SCALE.length;
      note(SCALE[i], t, 0.16, 0.12, "triangle"); note(SCALE[Math.min(SCALE.length - 1, i + 2)] * 2, t + 0.07, 0.3, 0.1, "sine");
      if (n === of) [0, 2, 4, 5, 7].forEach((s, j) => note(SCALE[s] * 2, t + 0.25 + j * 0.09, 0.4, 0.09, "triangle"));
    },
    chime: () => { if (!ac || muted) return; const t = ac.currentTime; note(659.25, t, 0.25, 0.07); note(880, t + 0.1, 0.45, 0.07); },
    bump: () => { if (!ac || muted) return; const t = ac.currentTime; if (t - bumpAt < 0.35) return; bumpAt = t; thud(t, 220, 0.3, 0.14); },
    stop: () => { document.removeEventListener("visibilitychange", onHide); window.clearInterval(music); try { engine?.stop(); } catch { /* never started */ } void ac?.close().catch(() => undefined); ac = undefined; },
  };
}
