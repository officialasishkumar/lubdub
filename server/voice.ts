// Natural voices, made on this server by Kokoro, an open speech model (Apache 2.0, 82M parameters).
// The model is fetched once from Hugging Face on first use (about 90 MB) and kept in memory.
// Set LUBDUB_NO_VOICE=1 to leave it out; the app then falls back to the browser's own voice.

export const VOICES = { female: ["af_heart", "af_bella", "bf_emma", "af_nicole", "af_aoede", "af_kore", "af_sarah", "bf_isabella"], male: ["am_fenrir", "am_michael", "am_puck", "bm_george", "bm_fable", "am_echo", "am_eric", "bm_lewis"] };
const ALLOWED = new Set([...VOICES.female, ...VOICES.male]);
export const voiceWanted = () => process.env.LUBDUB_NO_VOICE !== "1";

let model: Promise<any> | undefined, broken = false, queue: Promise<unknown> = Promise.resolve();
const cache = new Map<string, Buffer>();

function load(): Promise<any> {
  model ??= import("kokoro-js").then(({ KokoroTTS }) => KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "q8", device: "cpu" })).catch((err) => { broken = true; console.warn("[voice] could not load the speech model; the browser's voice will be used.", String(err).slice(0, 160)); throw err; });
  return model;
}
export const voiceReady = () => voiceWanted() && !broken;
/** Start loading in the background so the first line spoken does not wait for it. */
export function warmVoice(): void { if (voiceWanted()) void load().then(() => console.log("[voice] natural voices are ready")).catch(() => undefined); }

/** One line of speech as a WAV file. Lines are made one at a time, and repeated lines are remembered. */
export async function speakWav(text: string, voice: string, speed: number): Promise<Buffer> {
  if (!ALLOWED.has(voice)) throw new Error("that voice is not offered");
  const clean = text.replace(/\s+/g, " ").trim().slice(0, 320), pace = Math.max(0.7, Math.min(1.3, Number(speed) || 1));
  if (!clean) throw new Error("there is nothing to say");
  const key = `${voice}|${pace.toFixed(2)}|${clean}`, hit = cache.get(key);
  if (hit) return hit;
  const job = queue.then(async () => { const tts = await load(); const audio = await tts.generate(clean, { voice, speed: pace }); return Buffer.from(audio.toWav()); });
  queue = job.catch(() => undefined);
  const wav = await job;
  cache.set(key, wav);
  if (cache.size > 160) cache.delete(cache.keys().next().value!);
  return wav;
}
