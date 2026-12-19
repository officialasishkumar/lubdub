// Speech uses what the browser already has: it reads answers aloud, and in Chrome it can listen
// to a spoken question. Nothing is sent anywhere by this file.

// Who is talking right now, so the drawn patient or companion can move their mouth.
export type Talker = "patient" | "companion" | null;
let talker: Talker = null, quiet = 0;
const heard = new Set<() => void>();
export const talkerNow = () => talker;
export const onTalker = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
function setTalker(t: Talker) { talker = t; heard.forEach((f) => f()); }
/** Show someone talking for about as long as the words would take to say, with no sound. */
export function mime(who: Exclude<Talker, null>, text: string): void {
  window.clearTimeout(quiet); setTalker(who);
  quiet = window.setTimeout(() => setTalker(null), Math.min(9000, 900 + text.length * 55));
}

export function speak(text: string, sex: "male" | "female" = "male", who: Exclude<Talker, null> = "patient"): void {
  if (typeof speechSynthesis === "undefined") { mime(who, text); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  window.clearTimeout(quiet);
  u.onstart = () => setTalker(who);
  u.onend = u.onerror = () => setTalker(null);
  quiet = window.setTimeout(() => setTalker(null), Math.min(20000, 2500 + text.length * 90)); // in case the browser never says it has finished
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  const want = sex === "female" ? /female|samantha|veena|karen|zira|susan|moira/i : /male|daniel|rishi|alex|david|aaron|fred/i;
  u.voice = voices.find((v) => /en-IN/i.test(v.lang) && want.test(v.name)) ?? voices.find((v) => want.test(v.name)) ?? voices.find((v) => /en-IN/i.test(v.lang)) ?? voices[0] ?? null;
  u.rate = 0.95; u.pitch = sex === "female" ? 1.1 : 0.9;
  speechSynthesis.speak(u);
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

/** Say several lines in turn, each in its own voice, moving the right mouth for each. */
export function narrate(lines: { text: string; who: Exclude<Talker, null>; sex: "male" | "female" }[]): void {
  window.clearTimeout(quiet);
  if (typeof speechSynthesis === "undefined") { let at = 0; for (const l of lines) { window.setTimeout(() => mime(l.who, l.text), at); at += 1200 + l.text.length * 55; } return; }
  speechSynthesis.cancel();
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
  lines.forEach((l, i) => {
    const u = new SpeechSynthesisUtterance(l.text);
    const want = l.sex === "female" ? /female|samantha|veena|karen|zira|susan|moira/i : /male|daniel|rishi|alex|david|aaron|fred/i;
    u.voice = voices.find((v) => /en-IN/i.test(v.lang) && want.test(v.name)) ?? voices.find((v) => want.test(v.name)) ?? voices[0] ?? null;
    u.rate = 0.95; u.pitch = l.sex === "female" ? 1.12 : 0.88;
    u.onstart = () => setTalker(l.who);
    u.onend = u.onerror = () => { if (i === lines.length - 1) setTalker(null); };
    speechSynthesis.speak(u);
  });
  quiet = window.setTimeout(() => setTalker(null), 4000 + lines.reduce((n, l) => n + l.text.length * 95, 0));
}
