// Speech uses what the browser already has: it reads answers aloud, and in Chrome it can listen
// to a spoken question. Nothing is sent anywhere by this file.

export function speak(text: string, sex: "male" | "female" = "male"): void {
  if (typeof speechSynthesis === "undefined") return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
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
