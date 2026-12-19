import { describe, expect, it } from "vitest";
import { createParser } from "@openuidev/react-lang";
import { CASES } from "../src/cases";
import * as E from "../src/engine/encounter";
import { score } from "../src/engine/scoring";
import { AREAS, METHODS } from "../src/engine/catalogue";
import { composeLocal, suggest } from "../src/openui/compose";
import { library } from "../src/openui/library";

const parser = createParser(library.toJSONSchema(), library.root);
function clean(program: string) {
  const r = parser.parse(program);
  expect(r.meta.errors, program).toEqual([]);
  expect(r.meta.unresolved, program).toEqual([]);
  expect(r.root, program).toBeTruthy();
  return r;
}

describe("the built-in composer writes valid OpenUI Lang for every case", () => {
  for (const c of CASES) {
    it(c.id, () => {
      let e = E.start(c, "study", "instant", "t", 0);
      clean(composeLocal(c, { kind: "ask", caseId: c.id, e }));
      for (const f of c.history) { e = E.ask(c, e, f.id); clean(composeLocal(c, { kind: "ask", caseId: c.id, e, fact: f.id, who: f.from ?? "patient" })); }
      clean(composeLocal(c, { kind: "ask", caseId: c.id, e, typed: 'What is your "favourite" colour?' }));
      for (const a of AREAS) for (const m of METHODS) { e = E.examine(c, e, a.id, m.id); clean(composeLocal(c, { kind: "examine", caseId: c.id, e, area: a.id, method: m.id })); }
      e = E.order(c, e, [...Object.keys(c.tests), "lft"]);
      clean(composeLocal(c, { kind: "results", caseId: c.id, e }));
      clean(composeLocal(c, { kind: "hint", caseId: c.id, e }));
      e = E.decide(c, e, { dx: c.dx, findings: [], treatments: [], disposition: "admit" });
      e = E.close(c, e, {}, {});
      clean(composeLocal(c, { kind: "debrief", caseId: c.id, e, debrief: score(c, e) }));
    });
  }
  it("suggests only questions that have not been asked, and none at exam level", () => {
    const c = CASES[0];
    let e = E.start(c, "study", "clock", "t", 0);
    e = E.ask(c, e, "spread");
    expect(suggest(c, e, "patient").map((f) => f.id)).not.toContain("spread");
    expect(suggest(c, e, "patient")).toHaveLength(4);
    const exam = E.start(c, "exam", "clock", "t", 0);
    expect(composeLocal(c, { kind: "ask", caseId: c.id, e: exam })).not.toContain("AskNext");
  });
});

import { DEFLECT, deflect, validateStage } from "../src/openui/validate";
describe("a composed screen is checked before it is shown", () => {
  const c = CASES[0];
  const base = () => E.ask(c, E.start(c, "study", "instant", "t", 0), "spread");
  it("accepts what the built-in composer writes, for every kind and every case", () => {
    for (const k of CASES) {
      let e = E.start(k, "study", "instant", "t", 0);
      expect(validateStage(k, { kind: "ask", caseId: k.id, e }, composeLocal(k, { kind: "ask", caseId: k.id, e }))).toEqual({ ok: true, fact: undefined });
      const f = k.history[0];
      e = E.ask(k, e, f.id);
      const r = { kind: "ask" as const, caseId: k.id, e, fact: f.id };
      expect(validateStage(k, r, composeLocal(k, r)).ok).toBe(true);
      e = E.order(k, e, Object.keys(k.tests));
      expect(validateStage(k, { kind: "results", caseId: k.id, e }, composeLocal(k, { kind: "results", caseId: k.id, e })).ok).toBe(true);
      expect(validateStage(k, { kind: "hint", caseId: k.id, e }, composeLocal(k, { kind: "hint", caseId: k.id, e })).ok).toBe(true);
    }
  });
  it("names the stored fact a typed question was matched to", () => {
    const e = base();
    const v = validateStage(c, { kind: "ask", caseId: c.id, e, typed: "do you smoke" }, `root = Stage([a])\na = AnswerCard("smoke", "A packet a day.", "do you smoke")`);
    expect(v).toEqual({ ok: true, fact: "smoke" });
  });
  it("never lets a made-up answer through when a typed question matched nothing", () => {
    const made = `root = Stage([answer, next])\nanswer = AnswerCard("none", "I have not eaten today, the pain started before I could.", "what did you have for breakfast?")\nnext = AskNext("Ask next", "x", [q1])\nq1 = Question("Do you smoke?", @Ask("smoke"))`;
    const safe = deflect(made, "patient");
    expect(safe).toContain(`AnswerCard("none", "${DEFLECT.patient}", "what did you have for breakfast?")`);
    expect(safe).not.toContain("eaten");
    expect(safe).toContain(`@Ask("smoke")`);
    expect(deflect(`root = Stage([a])\na = AnswerCard("smoke", "A packet a day.")`, "patient")).toContain("A packet a day."); // a real answer is left alone
  });
  it("rejects a screen that breaks the rules", () => {
    const e = base();
    const bad = (program: string, r: any = { kind: "ask", caseId: c.id, e, fact: "spread" }) => validateStage(c, r, program);
    expect(bad(`root = Stage([a])\na = AnswerCard("smoke", "Yes.")`).reason).toMatch(/does not answer/);
    expect(bad(`root = Stage([a, n])\na = AnswerCard("spread", "Down my arm.")\nn = AskNext("Ask next", "x", [q1])\nq1 = Question("Where does it go?", @Ask("spread"))`).reason).toMatch(/not open/);
    expect(bad(`root = Stage([a, n])\na = AnswerCard("spread", "Down my arm.")\nn = AskNext("Ask next", "x", [q1])\nq1 = Question("Made up?", @Ask("invented"))`).reason).toMatch(/not open/);
    expect(bad(`root = Stage([a, t])\na = AnswerCard("spread", "Down my arm.")\nt = Tip("Think", "This looks like a heart attack.")`).reason).toMatch(/diagnosis/);
    expect(bad(`root = Stage([a])\na = AnswerCard("spread", "Down my arm.")\nb = ScoreCard()`).ok).toBe(true); // an unused line is dropped by the language itself
    expect(bad(`root = Stage([a, s])\na = AnswerCard("spread", "Down my arm.")\ns = ScoreCard()`).reason).toMatch(/does not belong/);
    expect(bad(`root = Stage([r])\nr = ValueResult("troponin", "High.")`, { kind: "results", caseId: c.id, e }).reason).toMatch(/not one of the ready test ids/);
    const ordered = E.order(c, e, ["ecg", "troponin"]);
    expect(bad(`root = Stage([r])\nr = TracingResult("ecg", "A heart attack.")`, { kind: "results", caseId: c.id, e: ordered }).reason).toMatch(/leaves out/);
    expect(bad(`root = Stage([t])\nt = Tip("A nudge", "Could this be a Heart Attack?")`, { kind: "hint", caseId: c.id, e }).reason).toMatch(/diagnosis/);
    expect(bad(`this is not a program`).ok).toBe(false);
  });
});

describe("a debrief has to be laid out, not stacked", () => {
  const c = CASES[0];
  let e = E.start(c, "study", "instant", "t", 0);
  e = E.decide(c, e, { dx: c.dx, findings: [], treatments: ["aspirin", "pci"], disposition: "admit" });
  e = E.close(c, e, {}, {});
  const r = { kind: "debrief" as const, caseId: c.id, e, debrief: score(c, e) };
  it("accepts the built-in layout", () => { expect(validateStage(c, r, composeLocal(c, r)).ok).toBe(true); });
  it("rejects one long column, and a caption that only repeats the headline", () => {
    expect(validateStage(c, r, `root = Stage([s, a, k, m, x])\ns = ScoreCard()\na = AreaBars()\nk = CriticalStep()\nm = MissedList()\nx = Explanation("It was **this**.")`).reason).toMatch(/inside a Row/);
    const good = `root = Stage([top, mid])\ntop = Row([s, a, k])\ns = ScoreCard(${JSON.stringify(r.debrief.headline)})\na = AreaBars()\nk = CriticalStep()\nmid = Row([m, x])\nm = MissedList()\nx = Explanation("It was **this**.")`;
    expect(validateStage(c, r, good).reason).toMatch(/repeats the headline/);
    expect(validateStage(c, r, good.replace(JSON.stringify(r.debrief.headline), '"A careful first attempt."')).ok).toBe(true);
  });
});

describe("the three later answers are composed screens too", () => {
  const done = (k: (typeof CASES)[number], asked: string[]) => { let e = E.start(k, "study", "instant", "t", 0); for (const id of asked) e = E.ask(k, e, id); e = E.decide(k, e, { dx: k.dx, findings: [], treatments: [], disposition: k.disposition }); return e; };
  it("the built-in composer writes a valid specialist opinion, handover reply and review question for every case", () => {
    for (const k of CASES) {
      const e = done(k, [k.history[0].id]);
      for (const r of [{ kind: "consult" as const, caseId: k.id, e }, { kind: "reply" as const, caseId: k.id, e, closing: Object.fromEntries(k.closing.map((p) => [p.key, "strong" as const])) }, { kind: "reply" as const, caseId: k.id, e, closing: Object.fromEntries(k.closing.map((p) => [p.key, "weak" as const])) }, { kind: "review" as const, caseId: k.id, e }]) {
        const program = composeLocal(k, r);
        clean(program);
        expect(validateStage(k, r, program), `${k.id} ${r.kind}`).toMatchObject({ ok: true });
      }
    }
  });
  it("holds a handover reply to the tone the student earned", () => {
    const k = CASES[0], e = done(k, []);
    const weak = { kind: "reply" as const, caseId: k.id, e, closing: { S: "weak" as const, B: "weak" as const, A: "strong" as const, R: "weak" as const } };
    expect(validateStage(k, weak, `root = Stage([r])\nr = ReplyCard("Receiving team", "Understood, we are ready.", "ready")`).reason).toMatch(/wrong tone/);
    expect(validateStage(k, weak, `root = Stage([r])\nr = ReplyCard("Receiving team", "What is wrong with him, and what has he had?", "needs")`).ok).toBe(true);
  });
  it("only accepts a review question built from one skipped fact that mattered and two that did not", () => {
    const k = CASES[0], e = done(k, ["spread"]);
    const r = { kind: "review" as const, caseId: k.id, e };
    const quiz = (a: string, b: string, c3: string) => `root = Stage([q])\nq = Quiz("A man has chest pain. Which question mattered?", [c1, c2, c3])\nc1 = Choice("${a}", "One?", "Why.")\nc2 = Choice("${b}", "Two?", "Why.")\nc3 = Choice("${c3}", "Three?", "Why.")`;
    expect(validateStage(k, r, quiz("travel", "onset", "allergy")).ok).toBe(true);
    expect(validateStage(k, r, quiz("onset", "smoke", "travel")).reason).toMatch(/exactly one choice/); // two that mattered
    expect(validateStage(k, r, quiz("travel", "spread", "allergy")).reason).toMatch(/exactly one choice/); // "spread" was asked, so nothing here was skipped
    expect(validateStage(k, r, quiz("travel", "invented", "allergy")).reason).toMatch(/not in the case/);
    expect(validateStage(k, r, quiz("travel", "onset", "allergy").replace("A man has chest pain", "This heart attack")).reason).toMatch(/diagnosis/);
  });
});
