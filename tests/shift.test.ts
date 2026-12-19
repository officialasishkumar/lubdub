import { describe, expect, it } from "vitest";
import { caseById } from "../src/cases";
import * as E from "../src/engine/encounter";
import { score } from "../src/engine/scoring";
import * as S from "../src/engine/shift";

const begin = () => S.startShift("study", "clock", "s1");

describe("an emergency shift runs on one clock", () => {
  it("brings patients in over time", () => {
    let s = begin();
    expect(S.here(s).map((p) => p.caseId)).toEqual(["ramesh"]);
    expect(S.nextArrival(s)?.caseId).toBe("arjun");
    s = S.advance(s, 6);
    expect(S.here(s).map((p) => p.caseId)).toEqual(["ramesh", "arjun", "meera", "kabir"]);
  });
  it("keeps one patient's tests cooking while the student is with another", () => {
    let s = begin();
    const ramesh = caseById("ramesh")!, arjun = caseById("arjun")!;
    let a = S.see(s, "ramesh", "e1", 0)!;
    s = a.shift;
    let e = E.order(ramesh, a.encounter, ["ecg"]); // ordered at minute 1, ready at minute 6
    s = S.advance(s, e.clock, e);
    expect(S.status(s.patients[0], s.clock)).toBe("Waiting for results");
    s = S.advance(s, 1);
    const b = S.see(s, "arjun", "e2", 0)!;
    s = b.shift;
    let f = b.encounter;
    for (const fact of arjun.history.slice(0, 6)) f = E.ask(arjun, f, fact.id);
    s = S.advance(s, f.clock, f);
    expect(s.clock).toBe(7);
    expect(s.patients[0].encounter!.clock).toBe(7); // Ramesh's own clock moved with the shift
    expect(S.status(s.patients[0], s.clock)).toBe("Results ready");
  });
  it("counts the wait against a patient who is seen late", () => {
    let s = S.advance(begin(), 25);
    const kabir = caseById("kabir")!;
    expect(s.patients.find((p) => p.caseId === "kabir")!.waitedWorse).toBe(false || undefined);
    s = S.advance(s, 6 + kabir.worsens!.afterMin);
    const p = s.patients.find((x) => x.caseId === "kabir")!;
    expect(p.waitedWorse).toBe(true);
    expect(S.worse(p)).toBe(true);
    const seen = S.see(s, "kabir", "e3", 0)!;
    expect(E.sinceArrival(seen.encounter)).toBe(kabir.worsens!.afterMin);
    const after = E.recheck(kabir, seen.encounter);
    expect(after.worsened).toBe(true); // too late: the first minute with him shows it
    expect(S.shiftScore(s).lateFor).toBeGreaterThanOrEqual(1);
  });
  it("times the critical step from arrival, not from the start of the shift", () => {
    let s = S.advance(begin(), 6);
    const kabir = caseById("kabir")!;
    const seen = S.see(s, "kabir", "e4", 0)!; // arrived at 6, seen at 6
    let e = E.order(kabir, seen.encounter, [kabir.criticalStep.do.ref]);
    e = E.decide(kabir, e, { dx: kabir.dx, findings: [], treatments: ["fluids", "insulin"], disposition: "admit" });
    e = E.close(kabir, e, {}, {});
    const d = score(kabir, e);
    expect(d.critical).toMatchObject({ done: true, atMin: 1, inTime: true });
  });
  it("marks the shift as the average, less 5 for each patient who worsened unseen", () => {
    let s = begin();
    s = S.finish({ ...s, patients: s.patients.map((p, i) => (i < 2 ? { ...p, encounter: { id: `x${i}` } as any } : i === 2 ? { ...p, waitedWorse: true } : p)) }, "x0", "a0", 80);
    s = S.finish(s, "x1", "a1", 60);
    expect(S.shiftScore(s)).toEqual({ seen: 2, average: 70, lateFor: 1, total: 65 });
    expect(S.finished(s)).toBe(false);
  });
});
