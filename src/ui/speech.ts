import type { Line } from "./voices";

// Speech. With the server's natural voices each character speaks in their own voice; without
// them the browser's built-in voice is used. Either way the drawn characters are told who is
// talking, and how loud the voice is at this instant, so their mouths can follow it.

export type Talker = "patient" | "companion" | null;
let talker: Talker = null, quiet = 0, turn = 0, level = -1;
const heard = new Set<() => void>();
export const talkerNow = () => talker;
/** How open a mouth should be right now, 0 to 1, or -1 when there is no real sound to follow. */
export const talkLevel = () => level;
export const onTalker = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
function setTalker(t: Talker) { talker = t; if (!t) level = -1; heard.forEach((f) => f()); }

/** Show someone talking for about as long as the words would take to say, with no sound. */
export function mime(who: Exclude<Talker, null>, text: string): void {
  if (playing) return; // a real voice is already speaking
  window.clearTimeout(quiet); setTalker(who);
  quiet = window.setTimeout(() => { if (!playing) setTalker(null); }, Math.min(9000, 900 + text.length * 55));
}

// ---- natural voices from the server
let natural: Promise<boolean> | undefined;
export function naturalVoices(): Promise<boolean> {
  natural ??= fetch("/api/health").then((r) => (r.ok ? r.json() : {})).then((j: any) => !!j.voice).catch(() => false);
  return natural;
}
const clips = new Map<string, Promise<string>>();
function clip(l: Line): Promise<string> {
  const key = `${l.voice}|${l.speed}|${l.text}`;
  if (!clips.has(key)) {
    clips.set(key, fetch("/api/speak", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text: l.text, voice: l.voice, speed: l.speed }) })
      .then((r) => { if (!r.ok) throw new Error("no voice"); return r.blob(); }).then((b) => URL.createObjectURL(b)));
    clips.get(key)!.catch(() => clips.delete(key));
  }
  return clips.get(key)!;
}
/** Fetch a line's audio ahead of time so that it plays the moment it is asked for. */
export function prepare(l: Line): void { void naturalVoices().then((ok) => { if (ok) void clip(l).catch(() => undefined); }); }

let playing: HTMLAudioElement | undefined, ac: AudioContext | undefined, analyser: AnalyserNode | undefined, meter = 0;
function follow(el: HTMLAudioElement): void {
  try {
    const AC: typeof AudioContext | undefined = (window as any).AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) return;
    ac ??= new AC(); void ac.resume();
    analyser = ac.createAnalyser(); analyser.fftSize = 512;
    ac.createMediaElementSource(el).connect(analyser); analyser.connect(ac.destination);
    const data = new Float32Array(analyser.fftSize);
    cancelAnimationFrame(meter);
    const read = () => { if (playing !== el || !analyser) return; analyser.getFloatTimeDomainData(data); let sum = 0; for (const v of data) sum += v * v; level = Math.min(1, Math.sqrt(sum / data.length) * 7); meter = requestAnimationFrame(read); };
    read();
  } catch { /* the voice still plays; the mouth falls back to its own rhythm */ }
}
function playClip(url: string, who: Exclude<Talker, null>, mine: number): Promise<void> {
  return new Promise((done) => {
    if (mine !== turn) { done(); return; }
    const el = new Audio(url);
    playing = el;
    const end = () => { if (playing === el) { playing = undefined; setTalker(null); } done(); };
    el.onplaying = () => { if (mine === turn) setTalker(who); };
    el.onended = end; el.onerror = end;
    follow(el);
    el.play().catch(end);
  });
}
function hush(): void {
  turn += 1; window.clearTimeout(quiet);
  if (playing) { playing.pause(); playing = undefined; }
  if (typeof speechSynthesis !== "undefined") speechSynthesis.cancel();
  setTalker(null);
}

/** The browser's own voice, for when the natural ones are not there. */
function browserSay(lines: Line[], mine: number): void {
  if (typeof speechSynthesis === "undefined") { let at = 0; for (const l of lines) { window.setTimeout(() => { if (mine === turn) mime(l.who, l.text); }, at); at += 1200 + l.text.length * 55; } return; }
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  lines.forEach((l, i) => {
    const u = new SpeechSynthesisUtterance(l.text.replace(/\.\.\. /g, ", "));
    const want = l.sex === "female" ? /female|samantha|veena|karen|zira|susan|moira/i : /male|daniel|rishi|alex|david|aaron|fred/i;
    u.voice = voices.find((v) => /en-IN/i.test(v.lang) && want.test(v.name)) ?? voices.find((v) => want.test(v.name)) ?? voices[0] ?? null;
    u.rate = l.speed; u.pitch = l.sex === "female" ? 1.12 : 0.88;
    u.onstart = () => { if (mine === turn) setTalker(l.who); };
    u.onend = u.onerror = () => { if (mine === turn && i === lines.length - 1) setTalker(null); };
    speechSynthesis.speak(u);
  });
  quiet = window.setTimeout(() => { if (mine === turn) setTalker(null); }, 4000 + lines.reduce((n, l) => n + l.text.length * 95, 0));
}

/** Say one or more lines in turn, each in its own voice. Starting again cuts off whatever was being said. */
export async function say(lines: Line[]): Promise<void> {
  hush();
  const mine = turn;
  if (!(await naturalVoices())) { browserSay(lines, mine); return; }
  try {
    const urls = lines.map((l) => clip(l)); // made in order on the server; the second is ready by the time the first ends
    for (const [i, l] of lines.entries()) { const url = await urls[i]; if (mine !== turn) return; await playClip(url, l.who, mine); }
  } catch { if (mine === turn) browserSay(lines, mine); }
}
export const canListen = () => typeof window !== "undefined" && !!((window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition);

/** Listens for one spoken sentence. Returns a function that stops listening. */
export function listen(onText: (text: string) => void, onEnd: (error?: string) => void): () => void {
  const SR = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
  if (!SR) { onEnd("Spoken questions are not supported in this browser. They work in Chrome."); return () => {}; }
  const rec = new SR();
  rec.lang = "en-IN"; rec.interimResults = false; rec.maxAlternatives = 1;
  let got = false;
  rec.onresult = (ev: any) => { got = true; onText(String(ev.results[0][0].transcript)); };
  rec.onerror = (ev: any) => onEnd(ev.error === "not-allowed" ? "The microphone is blocked for this page." : ev.error === "no-speech" ? "I did not hear anything." : "Listening stopped.");
  rec.onend = () => { if (got) onEnd(); else onEnd(undefined); };
  try { rec.start(); } catch { onEnd("Listening could not start."); }
  return () => { try { rec.stop(); } catch { /* not running */ } };
}
