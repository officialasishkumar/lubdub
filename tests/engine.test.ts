import { describe, expect, it } from "vitest";
import { ramesh as c } from "../src/cases/ramesh";
import * as E from "../src/engine/encounter";
import { score } from "../src/engine/scoring";

const begin = () => E.start(c, "study", "clock", "t1", 0);

/** The run an experienced doctor would make. */
function expertRun() {
  let e = begin();
  for (const id of ["spread", "onset", "feel"]) e = E.ask(c, e, id);
  e = E.examine(c, e, "general", "look");
  e = E.order(c, e, ["ecg", "troponin"]);
  for (const id of ["sweaty", "smoke", "illness", "medicines", "family", "before", "breath", "food", "worry", "son-saw"]) e = E.ask(c, e, id);
  e = E.examine(c, e, "heart", "listen");
  e = E.examine(c, e, "heart", "feel");
  e = E.examine(c, e, "chest", "listen");
  while (E.pending(e).length) e = E.waitForNext(c, e);
  for (const o of e.orders) e = E.readResult(c, e, o.test);
  e = E.setSuspects(c, e, ["mi"]);
  e = E.decide(c, e, { dx: "mi", findings: ["ask:spread", "test:ecg", "test:troponin"], treatments: ["aspirin", "pci"], disposition: "admit" });
  e = E.close(c, e, { S: "strong", B: "strong", A: "strong", R: "strong" }, {});
  return e;
}

describe("the case clock", () => {
  it("moves one minute per question and does not charge twice for the same question", () => {
    let e = E.ask(c, begin(), "spread");
    expect(e.clock).toBe(1);
    expect(E.ask(c, e, "spread")).toBe(e);
  });
  it("delivers results after their wait, or at once when asked to", () => {
    let e = E.order(c, begin(), ["ecg", "troponin"]);
    expect(E.isReady(e, "ecg")).toBe(false);
    e = E.waitForNext(c, e);
    expect(e.clock).toBe(6);
    expect(E.isReady(e, "ecg")).toBe(true);
    expect(E.isReady(e, "troponin")).toBe(false);
    const quick = E.order(c, E.start(c, "study", "instant", "t2", 0), ["troponin"]);
    expect(E.isReady(quick, "troponin")).toBe(true);
  });
  it("makes the patient worse when the critical step is late, and not when it is on time", () => {
    let late = begin();
    for (const f of c.history) late = E.ask(c, late, f.id);
    for (let i = 0; i < 6; i++) late = E.recheck(c, late);
    expect(late.worsened).toBe(true);
    expect(E.currentVitals(c, late).sys).toBe(96);
    expect(expertRun().worsened).toBe(false);
  });
});

describe("marking", () => {
  it("gives the expert run full marks", () => {
    const d = score(c, expertRun());
    expect(d).toMatchObject({ total: 100, capped: false, dxRight: true, headline: "You caught it in time" });
    expect(d.missed).toEqual([]);
    expect(d.unneeded).toEqual([]);
  });
  it("is the same every time for the same actions", () => {
    expect(score(c, expertRun())).toEqual(score(c, expertRun()));
  });
  it("caps the mark when a treatment the patient cannot do without is missing", () => {
    let e = begin();
    e = E.order(c, e, ["ecg"]);
    e = E.decide(c, e, { dx: "mi", findings: [], treatments: ["painrelief"], disposition: "admit" });
    e = E.close(c, e, { S: "strong", B: "strong", A: "strong", R: "strong" }, {});
    const d = score(c, e);
    expect(d.total).toBeLessThanOrEqual(50);
    expect(d.capReason).toMatch(/could not do without/);
  });
  it("caps the mark for a harmful treatment or for sending a sick patient home", () => {
    const run = (treatments: string[], disposition: "admit" | "home") => {
      let e = expertRun();
      e = { ...e, decision: { ...e.decision!, treatments, disposition } };
      return score(c, e);
    };
    expect(run(["aspirin", "pci", "sedative"], "admit").capReason).toMatch(/harm/);
    expect(run(["aspirin", "pci"], "home").capReason).toMatch(/sent home/);
  });
  it("marks down a wrong diagnosis, wasted tests and hints", () => {
    let e = begin();
    e = E.order(c, e, ["ecg", "troponin", "cxr", "ctabdo"]);
    e = E.useHint(e);
    while (E.pending(e).length) e = E.waitForNext(c, e);
    e = E.decide(c, e, { dx: "reflux", findings: [], treatments: ["antacid"], disposition: "home" });
    e = E.close(c, e, {}, {});
    const d = score(c, e);
    expect(d.dxRight).toBe(false);
    expect(d.hintsLost).toBe(5);
    expect(d.unneeded.map((u) => u.text)).toContain("Chest X-ray");
    expect(d.total).toBeLessThan(40);
  });
  it("leaves out closing parts said in the student's own words when nothing judged them", () => {
    let e = expertRun();
    e = { ...e, closing: { S: "own", B: "own", A: "own", R: "own" } };
    expect(score(c, e).communication).toEqual({ got: 3, of: 3 });
    expect(score(c, e, { S: true, B: true, A: false, R: false }).communication).toEqual({ got: 9, of: 15 });
  });
});

describe("treatments given early", () => {
  it("are timed on the case clock and carried into the final decision", () => {
    let e = E.giveNow(c, begin(), "aspirin");
    expect(e.given).toEqual([{ id: "aspirin", at: 1 }]);
    expect(E.giveNow(c, e, "aspirin")).toBe(e);
    e = E.decide(c, e, { dx: "mi", findings: [], treatments: ["pci"], disposition: "admit" });
    expect(e.decision!.treatments).toEqual(["aspirin", "pci"]);
  });
});

describe("typed questions", () => {
  it("finds the stored fact a typed question means", () => {
    expect(E.matchQuestion(c, "does the pain spread to your arm?", "patient")).toBe("spread");
    expect(E.matchQuestion(c, "are you a smoker, any cigarettes?", "patient")).toBe("smoke");
    expect(E.matchQuestion(c, "what is your favourite colour", "patient")).toBeUndefined();
    expect(E.matchQuestion(c, "what did you notice happen", "companion")).toBe("son-saw");
  });
});
