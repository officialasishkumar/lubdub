import type { CaseFile } from "../engine/types";

// Who sounds like whom. Each character gets a voice of their own from the male or female set,
// chosen by a number made from their case, so it is different between characters and the same
// every time you meet them. How they deliver a line follows the state they are in.

// The better-sounding voices of the model, by its own grading.
export const VOICE_SETS = { female: ["af_heart", "af_bella", "bf_emma", "af_nicole", "af_aoede", "af_kore", "af_sarah"], male: ["am_fenrir", "am_michael", "am_puck", "bm_george", "bm_fable"] } as const;
export type Sex = "male" | "female";
export interface Line { text: string; who: "patient" | "companion"; sex: Sex; voice: string; speed: number }

const SALT = 28; // chosen so that the six core patients, and the people with them, all sound different
const number = (s: string) => { let h = (2166136261 ^ SALT) >>> 0; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return h; };
export function companionSex(c: CaseFile): Sex {
  const l = (c.companion?.label ?? "").toLowerCase();
  return /daughter|mother|wife|sister|aunt|girlfriend/.test(l) ? "female" : /\bson\b|father|husband|brother|uncle|boyfriend/.test(l) ? "male" : /mate|friend/.test(l) ? c.sex : c.sex === "male" ? "female" : "male";
}
export function voiceOf(c: CaseFile, who: "patient" | "companion"): { voice: string; sex: Sex } {
  const sex = who === "patient" ? c.sex : companionSex(c), set = VOICE_SETS[sex];
  const mine = number(c.id) % set.length;
  if (who === "patient") return { voice: set[mine], sex };
  const theirs = number(`${c.id}:with`) % set.length;
  return { voice: set[sex === c.sex && theirs === mine ? (theirs + 1) % set.length : theirs], sex }; // never the patient's own voice
}

/** Break a sentence into short gasps, a few words at a time. */
const gasp = (text: string, words: number) => text.split(/\s+/).reduce((out, w, i) => out + (i && i % words === 0 && !/[.,!?…]$/.test(out) ? "... " : i ? " " : "") + w, "");

/** One line, shaped for who is saying it and how they are: pace and pauses carry the feeling. */
export function lineFor(c: CaseFile, who: "patient" | "companion", text: string, worse = false): Line {
  const v = voiceOf(c, who);
  if (who === "companion") return { text, who, ...v, speed: 1.08 }; // worried, a little quick
  let speed = 0.95, said = text;
  if (c.specialty === "Heart") { speed = 0.88; said = text.replace(/, /g, "... "); } // halting, through pain
  else if (c.specialty === "Lungs") { speed = 1.0; said = gasp(text, c.vitals.rr > 24 ? 3 : 5); } // a few words to each breath
  else if (c.specialty === "Abdomen") { speed = 0.9; }
  else if (c.specialty === "Hormones") { speed = 0.8; said = text.replace(/, /g, "... "); } // drowsy
  else if (c.specialty === "Nervous system") { speed = 0.76; } // slow, effortful speech
  return { text: said, who, ...v, speed: Math.max(0.7, speed - (worse ? 0.06 : 0)) };
}
