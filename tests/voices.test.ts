import { describe, expect, it } from "vitest";
import { CASES } from "../src/cases";
import { VOICE_SETS, companionSex, lineFor, voiceOf } from "../src/ui/voices";

describe("each character has a voice of their own", () => {
  it("gives every patient a voice from the set for their sex, the same every time", () => {
    for (const c of CASES) {
      const v = voiceOf(c, "patient");
      expect(v.sex).toBe(c.sex);
      expect(VOICE_SETS[c.sex] as readonly string[]).toContain(v.voice);
      expect(voiceOf(c, "patient")).toEqual(v);
    }
  });
  it("never gives the companion the patient's own voice", () => {
    for (const c of CASES) if (c.companion) expect(voiceOf(c, "companion").voice).not.toBe(voiceOf(c, "patient").voice);
  });
  it("works out whether the companion is a man or a woman from who they are", () => {
    const by = Object.fromEntries(CASES.map((c) => [c.id, companionSex(c)]));
    expect(by).toMatchObject({ ramesh: "male", meera: "female", arjun: "male", lakshmi: "female", kabir: "male", savitri: "female" });
  });
  it("gives each of the six patients a different voice", () => {
    expect(new Set(CASES.map((c) => voiceOf(c, "patient").voice)).size).toBe(CASES.length);
  });
  it("shapes the delivery to the patient's state without changing the words", () => {
    const words = (s: string) => s.replace(/\.\.\./g, "").replace(/[^a-z']+/gi, " ").trim().toLowerCase();
    for (const c of CASES) {
      const l = lineFor(c, "patient", c.quote);
      expect(words(l.text)).toBe(words(c.quote));
      expect(l.speed).toBeGreaterThanOrEqual(0.7);
      expect(lineFor(c, "patient", c.quote, true).speed).toBeLessThanOrEqual(l.speed);
    }
    const meera = CASES.find((c) => c.id === "meera")!;
    expect(lineFor(meera, "patient", "I cannot get my breath and my inhaler is not helping").text).toContain("... "); // gasps between words
    expect(lineFor(meera, "companion", "Please help her, doctor.").speed).toBeGreaterThan(1);
  });
});
