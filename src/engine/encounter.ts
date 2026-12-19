import type { ActionRef, AreaId, CaseFile, Decision, Encounter, Finding, Level, MethodId, Note, TestResult, Vitals } from "./types";
import { NORMAL_FINDING, areaLabel, methodLabel, testDef, treatmentDef, vitalText } from "./catalogue";

// Every function here is pure: it takes an attempt and returns a new one. One minute on the
// case clock passes for each question, examination or order, so time is a cost the student controls.

const copy = (e: Encounter): Encounter => JSON.parse(JSON.stringify(e));
export const examKey = (a: AreaId, m: MethodId) => `${a}:${m}`;
const sameRef = (a?: ActionRef, b?: ActionRef) => !!a && !!b && a.kind === b.kind && a.ref === b.ref;

export function currentVitals(c: CaseFile, e: Encounter): Vitals {
  return e.worsened && c.worsens ? c.worsens.vitals : c.vitals;
}
export function vitalsLine(v: Vitals): string {
  return `Heart rate ${v.hr}, blood pressure ${vitalText("bp", v)}, oxygen ${v.spo2}%`;
}

/** `at` is the minute on the clock when the student first sees the patient; `arrived` is when the patient came in. */
export function start(c: CaseFile, level: Level, timing: "clock" | "instant", id: string, now: number, at = 0, arrived = at): Encounter {
  return {
    id, caseId: c.id, level, timing, startedAt: now, clock: at, t0: arrived,
    asked: [], unmatched: 0, examined: [], orders: [], given: [],
    notes: [{ at, kind: "vitals", text: vitalsLine(c.vitals), abnormal: false }],
    suspects: [], hints: 0, worsened: false, closing: {}, ownWords: {}, steps: [], done: false,
  };
}

/** Minutes since the patient arrived. */
export const sinceArrival = (e: Encounter, at = e.clock) => at - (e.t0 ?? 0);
/** Time passing with nothing done for this patient, as when the student is with someone else. */
export function idle(c: CaseFile, e0: Encounter, min: number): Encounter {
  if (min <= 0 || e0.done) return e0;
  const e = copy(e0);
  tick(c, e, min);
  return e;
}

/** The minute the critical step was done, if it has been. */
export function criticalAt(c: CaseFile, e: Encounter): number | undefined {
  return e.steps.find((s) => sameRef(s.do, c.criticalStep.do))?.at;
}

function tick(c: CaseFile, e: Encounter, min: number): void {
  e.clock += min;
  if (c.worsens && !e.worsened && !e.decision && e.clock - (e.t0 ?? 0) >= c.worsens.afterMin && criticalAt(c, e) === undefined) {
    e.worsened = true;
    e.notes.push({ at: e.clock, kind: "alert", text: c.worsens.message, abnormal: true });
    e.steps.push({ at: e.clock, label: `${c.name} got worse` });
  }
}

export function findingFor(c: CaseFile, area: AreaId, method: MethodId): Finding {
  return c.exam.find((f) => f.area === area && f.method === method) ?? { area, method, text: NORMAL_FINDING[area][method], abnormal: false, relevant: false };
}
export function resultFor(c: CaseFile, test: string): TestResult {
  return c.tests[test] ?? { report: testDef(test)?.normal ?? "Normal.", abnormal: false, needed: false };
}

export function ask(c: CaseFile, e0: Encounter, factId: string): Encounter {
  const f = c.history.find((x) => x.id === factId);
  if (!f || e0.asked.includes(factId) || e0.decision) return e0;
  const e = copy(e0);
  e.asked.push(factId);
  tick(c, e, 1);
  e.notes.push({ at: e.clock, kind: "history", text: f.note, abnormal: f.abnormal, ref: `ask:${f.id}` });
  e.steps.push({ at: e.clock, label: `Asked: ${f.ask}`, do: { kind: "ask", ref: f.id } });
  return e;
}
export function askUnmatched(c: CaseFile, e0: Encounter): Encounter {
  const e = copy(e0);
  e.unmatched += 1;
  tick(c, e, 1);
  return e;
}

export function examine(c: CaseFile, e0: Encounter, area: AreaId, method: MethodId): Encounter {
  const key = examKey(area, method);
  if (e0.examined.includes(key) || e0.decision) return e0;
  const e = copy(e0);
  const f = findingFor(c, area, method);
  e.examined.push(key);
  tick(c, e, 1);
  e.notes.push({ at: e.clock, kind: "exam", text: `${areaLabel(area)}, ${methodLabel(method).toLowerCase()}: ${f.text.replace(/\.$/, "").replace(/^./, (x) => x.toLowerCase())}`, abnormal: f.abnormal, ref: `exam:${key}` });
  e.steps.push({ at: e.clock, label: `${methodLabel(method)}: ${areaLabel(area).toLowerCase()}`, do: { kind: "exam", ref: key } });
  return e;
}

export function order(c: CaseFile, e0: Encounter, tests: string[]): Encounter {
  const fresh = tests.filter((t) => testDef(t) && !e0.orders.some((o) => o.test === t));
  if (!fresh.length || e0.decision) return e0;
  const e = copy(e0);
  tick(c, e, 1);
  for (const t of fresh) {
    e.orders.push({ test: t, at: e.clock, ready: e.timing === "instant" ? e.clock : e.clock + testDef(t)!.wait });
    e.steps.push({ at: e.clock, label: `Ordered: ${testDef(t)!.name}`, key: sameRef({ kind: "test", ref: t }, c.criticalStep.do), do: { kind: "test", ref: t } });
  }
  return e;
}
export const isReady = (e: Encounter, test: string) => { const o = e.orders.find((x) => x.test === test); return !!o && o.ready <= e.clock; };
export const pending = (e: Encounter) => e.orders.filter((o) => o.ready > e.clock);
export const unread = (e: Encounter) => e.orders.filter((o) => o.ready <= e.clock && o.read === undefined);

/** Let the clock run on to the next result. */
export function waitForNext(c: CaseFile, e0: Encounter): Encounter {
  const next = pending(e0).map((o) => o.ready).sort((a, b) => a - b)[0];
  if (next === undefined) return e0;
  const e = copy(e0);
  tick(c, e, next - e.clock);
  return e;
}
export function readResult(c: CaseFile, e0: Encounter, test: string): Encounter {
  const o0 = e0.orders.find((x) => x.test === test);
  if (!o0 || o0.read !== undefined || o0.ready > e0.clock) return e0;
  const e = copy(e0);
  const r = resultFor(c, test);
  e.orders.find((x) => x.test === test)!.read = e.clock;
  e.notes.push({ at: e.clock, kind: "test", text: `${testDef(test)!.name}: ${r.report.replace(/\.$/, "").replace(/^./, (x) => x.toLowerCase())}`, abnormal: r.abnormal, ref: `test:${test}` });
  e.steps.push({ at: e.clock, label: `Read: ${testDef(test)!.name}` });
  return e;
}

export function recheck(c: CaseFile, e0: Encounter): Encounter {
  const e = copy(e0);
  tick(c, e, 1);
  e.notes.push({ at: e.clock, kind: "vitals", text: vitalsLine(currentVitals(c, e)), abnormal: e.worsened });
  return e;
}
export function addNote(e0: Encounter, text: string): Encounter {
  const t = text.trim();
  if (!t) return e0;
  const e = copy(e0);
  e.notes.push({ at: e.clock, kind: "own", text: t.slice(0, 200), abnormal: false });
  return e;
}
/** Tag a note as supporting one of the suspected diagnoses, or clear the tag. */
export function tagNote(e0: Encounter, index: number, dx: string | undefined): Encounter {
  if (!e0.notes[index]) return e0;
  const e = copy(e0);
  e.notes[index].tag = dx;
  return e;
}

export function setSuspects(c: CaseFile, e0: Encounter, suspects: string[]): Encounter {
  const e = copy(e0);
  e.suspects = suspects.filter((s, i) => c.dxOptions.some((o) => o.id === s) && suspects.indexOf(s) === i);
  if (e.firstRight === undefined && e.suspects.includes(c.dx)) e.firstRight = e.clock;
  for (const n of e.notes) if (n.tag && !e.suspects.includes(n.tag)) n.tag = undefined;
  return e;
}
export function useHint(e0: Encounter): Encounter {
  const e = copy(e0);
  e.hints += 1;
  return e;
}

/** Start a treatment now, before the final decision. Urgent treatments should not wait for the paperwork. */
export function giveNow(c: CaseFile, e0: Encounter, treatment: string): Encounter {
  if (!treatmentDef(treatment) || e0.given.some((g) => g.id === treatment) || e0.decision) return e0;
  const e = copy(e0);
  tick(c, e, 1);
  e.given.push({ id: treatment, at: e.clock });
  e.steps.push({ at: e.clock, label: `Gave: ${treatmentDef(treatment)!.name}`, key: sameRef({ kind: "treatment", ref: treatment }, c.criticalStep.do), do: { kind: "treatment", ref: treatment } });
  return e;
}

/** A specialist's opinion costs five minutes on the clock and no marks. */
export function consult(c: CaseFile, e0: Encounter): Encounter {
  if (e0.decision) return e0;
  const e = copy(e0);
  tick(c, e, 5);
  e.steps.push({ at: e.clock, label: "Asked a specialist" });
  return e;
}
export function setTiming(e0: Encounter, timing: "clock" | "instant"): Encounter {
  return { ...e0, timing };
}

export function decide(c: CaseFile, e0: Encounter, d: Decision): Encounter {
  if (e0.decision) return e0;
  const e = copy(e0);
  tick(c, e, 1);
  const already = e.given.map((g) => g.id);
  e.decision = { dx: d.dx, findings: d.findings.slice(0, 3), treatments: [...new Set([...already, ...d.treatments.filter((t) => treatmentDef(t))])], disposition: d.disposition };
  for (const t of e.decision.treatments) if (!already.includes(t)) e.steps.push({ at: e.clock, label: `Gave: ${treatmentDef(t)!.name}`, do: { kind: "treatment", ref: t } });
  e.steps.push({ at: e.clock, label: "Confirmed decision", key: true });
  return e;
}
export function close(c: CaseFile, e0: Encounter, choices: Record<string, "strong" | "weak" | "own">, ownWords: Record<string, string>): Encounter {
  if (!e0.decision || e0.done) return e0;
  const e = copy(e0);
  tick(c, e, 1);
  e.closing = choices;
  e.ownWords = ownWords;
  e.done = true;
  e.steps.push({ at: e.clock, label: c.disposition === "admit" && e.decision!.disposition === "admit" ? "Handed over" : "Closed the consultation" });
  return e;
}

/** Notes a student may cite as supporting findings: anything they found, newest first. */
export function citable(e: Encounter): { index: number; note: Note }[] {
  return e.notes.map((note, index) => ({ index, note })).filter((x) => x.note.ref !== undefined);
}

/** Match a question typed in the student's own words to a stored fact, without a model. */
export function matchQuestion(c: CaseFile, text: string, who: "patient" | "companion"): string | undefined {
  const stem = (w: string) => w.slice(0, 4); // "smoker", "smoking" and "smoke" all meet at "smok"
  const words = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 3 && !STOP.has(w)).map(stem);
  const q = new Set(words(text));
  const lower = text.toLowerCase();
  let best: { id: string; score: number } | undefined;
  for (const f of c.history) {
    if ((f.from ?? "patient") !== who) continue;
    let score = 0;
    for (const k of f.keys ?? []) if (lower.includes(k.toLowerCase())) score += 2;
    for (const w of new Set(words(f.ask))) if (q.has(w)) score += 1;
    if (score > 0 && (!best || score > best.score)) best = { id: f.id, score };
  }
  return best?.id;
}
const STOP = new Set(["the", "you", "your", "have", "has", "had", "any", "are", "does", "did", "was", "and", "for", "with", "what", "this", "that", "been", "ever", "about", "anything", "feel", "there", "tell", "can", "how", "when", "where", "who", "why", "anyone", "like", "get", "got", "its", "his", "her", "your", "from", "some", "much", "many", "most", "more", "very", "just", "they", "them", "will", "would", "could", "should", "please", "being", "into", "does", "doing", "having", "which", "were", "then", "than", "also", "ever", "anywhere", "else", "something", "thing", "things"]);
