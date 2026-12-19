import type { AreaScore, CaseFile, Debrief, Encounter } from "./types";
import { areaLabel, methodLabel, testDef, treatmentDef } from "./catalogue";
import { criticalAt } from "./encounter";
import type { AreaId, MethodId } from "./types";

// Marking is arithmetic on the answer key. The same actions always earn the same mark.
// Gathering 30, Decisions 40, Efficiency 15, Communication 15.

const part = (got: number, total: number, marks: number) => (total === 0 ? marks : Math.round((marks * got) / total));
const groupMet = (group: string, given: string[]) => group.split("|").some((t) => given.includes(t));

export interface Judged { [closingKey: string]: boolean }

/** `judged` holds the model's verdict on closing parts said in the student's own words, when there is one. */
export function score(c: CaseFile, e: Encounter, judged: Judged = {}): Debrief {
  const d = e.decision;
  const given = [...new Set([...e.given.map((g) => g.id), ...(d?.treatments ?? [])])];
  const missed: Debrief["missed"] = [];
  const unneeded: Debrief["unneeded"] = [];

  // Gathering
  const relFacts = c.history.filter((f) => f.relevant);
  const gotFacts = relFacts.filter((f) => e.asked.includes(f.id));
  for (const f of relFacts) if (!e.asked.includes(f.id) && !f.worry) missed.push({ text: `Asking “${f.ask}”`, kind: "History" });
  const relExam = c.exam.filter((f) => f.relevant);
  const gotExam = relExam.filter((f) => e.examined.includes(`${f.area}:${f.method}`));
  for (const f of relExam) if (!e.examined.includes(`${f.area}:${f.method}`)) missed.push({ text: `${methodLabel(f.method as MethodId)}: ${areaLabel(f.area as AreaId).toLowerCase()}`, kind: "Examination" });
  const needed = Object.keys(c.tests).filter((t) => c.tests[t].needed);
  const ordered = e.orders.map((o) => o.test);
  const gotTests = needed.filter((t) => ordered.includes(t));
  for (const t of needed) if (!ordered.includes(t)) missed.push({ text: `Ordering: ${testDef(t)!.name}`, kind: "Test" });
  const gathering: AreaScore = { got: part(gotFacts.length, relFacts.length, 14) + part(gotExam.length, relExam.length, 8) + part(gotTests.length, needed.length, 8), of: 30 };

  // Decisions
  const dxRight = d?.dx === c.dx;
  const groups = c.treatments.critical;
  const metGroups = groups.filter((g) => groupMet(g, given));
  for (const g of groups) if (!groupMet(g, given)) missed.push({ text: `Giving: ${g.split("|").map((t) => treatmentDef(t)!.name).join(", or ")}`, kind: "Treatment" });
  const harmful = given.filter((t) => c.treatments.harmful.includes(t));
  const extra = given.filter((t) => !c.treatments.acceptable.includes(t) && !harmful.includes(t) && !groups.some((g) => g.split("|").includes(t)));
  for (const t of harmful) unneeded.push({ text: `${treatmentDef(t)!.name} (harmful here)`, kind: "Treatment" });
  for (const t of extra) unneeded.push({ text: treatmentDef(t)!.name, kind: "Treatment" });
  const cited = (d?.findings ?? []).map((ref) => e.notes.find((n) => n.ref === ref)).filter(Boolean);
  const goodCites = cited.filter((n) => isSupporting(c, n!.ref!));
  const available = Math.min(3, e.notes.filter((n) => n.ref && isSupporting(c, n.ref)).length);
  const dispoRight = d?.disposition === c.disposition;
  const decisions: AreaScore = {
    got: (dxRight ? 20 : 0) + Math.max(0, part(metGroups.length, groups.length, 10) - 2 * extra.length) + (dispoRight ? 5 : 0) + (d ? part(goodCites.length, Math.max(available, 1), 5) : 0),
    of: 40,
  };
  if (!d) decisions.got = 0;

  // Efficiency
  const wasted = ordered.filter((t) => !c.tests[t]?.needed && !c.tests[t]?.fair);
  for (const t of wasted) unneeded.push({ text: testDef(t)!.name, kind: "Test" });
  const critAbs = criticalAt(c, e);
  const critMin = critAbs === undefined ? undefined : critAbs - (e.t0 ?? 0); // minutes after the patient arrived
  const inTime = critMin !== undefined && critMin <= c.criticalStep.withinMin;
  const efficiency: AreaScore = { got: Math.max(0, 6 - 3 * wasted.length) + (inTime ? 6 : critMin !== undefined ? 3 : 0) + (e.worsened ? 0 : 3), of: 15 };

  // Communication: 3 for exploring the patient's worry, 12 across the closing parts.
  const worryFact = c.history.find((f) => f.worry);
  const askedWorry = !!worryFact && e.asked.includes(worryFact.id);
  if (worryFact && !askedWorry) missed.push({ text: `Asking “${worryFact.ask}”`, kind: "Communication" });
  let closeGot = 0, closeOf = 0;
  for (const p of c.closing) {
    const choice = e.closing[p.key];
    if (choice === "own" && judged[p.key] === undefined) continue; // said in own words and not judged: left out, not guessed
    closeOf += 1;
    if (choice === "strong" || (choice === "own" && judged[p.key])) closeGot += 1;
    else if (choice === "weak") missed.push({ text: `A fuller ${p.title.toLowerCase()}`, kind: "Communication" });
  }
  const communication: AreaScore = { got: (askedWorry ? 3 : 0) + (closeOf === 0 ? 0 : part(closeGot, closeOf, 12)), of: closeOf === 0 ? 3 : 15 };

  // Total, hints and the safety cap
  const hintsLost = 5 * e.hints;
  const of = gathering.of + decisions.of + efficiency.of + communication.of;
  let total = Math.round(((gathering.got + decisions.got + efficiency.got + communication.got) * 100) / of) - hintsLost;
  let capReason: string | undefined;
  if (d && metGroups.length < groups.length) capReason = "A treatment this patient could not do without was missing.";
  if (harmful.length) capReason = "A treatment that would harm this patient was given.";
  if (d && d.disposition === "home" && c.disposition === "admit") capReason = `${c.name} was sent home and needed to stay.`;
  const capped = !!capReason && total > 50;
  if (capped) total = 50;
  total = Math.max(0, Math.min(100, total));

  const headline = !d ? "No decision was made"
    : capReason ? (dxRight ? "Right diagnosis, unsafe plan" : "Not safe this time")
    : !dxRight ? "Not the right diagnosis this time"
    : inTime && !e.worsened ? "You caught it in time"
    : "Right answer, but slow to the key step";

  const cost = (ts: string[]) => ts.reduce((s, t) => s + (testDef(t)?.cost ?? 0), 0);
  return {
    total, capped, capReason, gathering, decisions, efficiency, communication, hintsLost,
    critical: { label: c.criticalStep.label, done: critMin !== undefined, atMin: critMin, inTime },
    missed, unneeded, dxRight, headline, billOrdered: cost(ordered), billNeeded: cost(needed),
  };
}

/** A note supports the diagnosis when it is a relevant abnormal finding, or a needed abnormal test. */
export function isSupporting(c: CaseFile, ref: string): boolean {
  const [kind, ...rest] = ref.split(":");
  const id = rest.join(":");
  if (kind === "ask") { const f = c.history.find((x) => x.id === id); return !!f && f.relevant && f.abnormal; }
  if (kind === "exam") { const f = c.exam.find((x) => `${x.area}:${x.method}` === id); return !!f && f.relevant && f.abnormal; }
  if (kind === "test") { const t = c.tests[id]; return !!t && t.needed && t.abnormal; }
  return false;
}
