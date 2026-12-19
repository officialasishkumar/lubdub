import type { ActionRef, CaseFile } from "./types";
import { AREAS, METHODS, testDef, treatmentDef } from "./catalogue";

export interface Check { name: string; pass: boolean; detail?: string }

const splitAlt = (s: string) => s.split("|");

function refExists(c: CaseFile, r: ActionRef): boolean {
  if (r.kind === "ask") return c.history.some((f) => f.id === r.ref);
  if (r.kind === "test") return !!testDef(r.ref);
  if (r.kind === "treatment") return !!treatmentDef(r.ref);
  const [a, m] = r.ref.split(":");
  return AREAS.some((x) => x.id === a) && METHODS.some((x) => x.id === m);
}

/** The consistency checks every case must pass before a student can play it. */
export function checkCase(c: CaseFile): Check[] {
  const out: Check[] = [];
  const add = (name: string, bad: string[]) => out.push({ name, pass: bad.length === 0, detail: bad.join("; ") || undefined });

  add("The correct diagnosis is among the options offered", c.dxOptions.some((o) => o.id === c.dx) ? [] : [c.dx]);
  add("Five or six diagnosis options, all different", c.dxOptions.length >= 5 && c.dxOptions.length <= 6 && new Set(c.dxOptions.map((o) => o.id)).size === c.dxOptions.length ? [] : [`${c.dxOptions.length} options`]);

  const tr = [...c.treatments.critical.flatMap(splitAlt), ...c.treatments.acceptable, ...c.treatments.harmful];
  add("Every test and treatment named exists in the catalogue", [...Object.keys(c.tests).filter((t) => !testDef(t)), ...tr.filter((t) => !treatmentDef(t))]);
  add("There is at least one critical treatment", c.treatments.critical.length ? [] : ["none"]);
  const crit = new Set(c.treatments.critical.flatMap(splitAlt));
  add("No treatment is both required and harmful", c.treatments.harmful.filter((t) => crit.has(t) || c.treatments.acceptable.includes(t)));

  const ids = c.history.map((f) => f.id);
  add("Every history fact has its own id", ids.filter((id, i) => ids.indexOf(id) !== i));
  add("Companion facts only when someone came with the patient", c.companion ? [] : c.history.filter((f) => f.from === "companion").map((f) => f.id));
  add("Enough to find: at least six relevant history facts", c.history.filter((f) => f.relevant).length >= 6 ? [] : ["too few"]);
  add("At least two history facts that do not matter", c.history.filter((f) => !f.relevant).length >= 2 ? [] : ["too few"]);
  add("One question explores what the patient is worried about", c.history.filter((f) => f.worry).length === 1 ? [] : ["need exactly one"]);
  add("Answers are short enough to say aloud", c.history.filter((f) => f.answer.length > 140).map((f) => f.id));

  const ex = c.exam.map((f) => `${f.area}:${f.method}`);
  add("No examination finding is written twice", ex.filter((k, i) => ex.indexOf(k) !== i));
  const abnormal = c.history.filter((f) => f.abnormal && f.relevant).length + c.exam.filter((f) => f.abnormal && f.relevant).length + Object.values(c.tests).filter((t) => t.abnormal && t.needed).length;
  add("At least one abnormal finding supports the diagnosis", abnormal >= 1 ? [] : ["none"]);
  add("At least one test is needed, and it has a result", Object.values(c.tests).some((t) => t.needed) ? [] : ["none"]);
  add("Number values state their normal range", Object.entries(c.tests).flatMap(([id, t]) => (t.values ?? []).filter((v) => v.low === undefined && v.high === undefined).map((v) => `${id}/${v.name}`)));
  add("Abnormal number values are really outside their range", Object.entries(c.tests).flatMap(([id, t]) => {
    const vs = t.values ?? [];
    if (!vs.length) return [];
    const anyOut = vs.some((v) => (v.high !== undefined && v.value > v.high) || (v.low !== undefined && v.value < v.low));
    return anyOut === t.abnormal ? [] : [id];
  }));

  add("The critical step is something the student can do", refExists(c, c.criticalStep.do) && (c.criticalStep.do.kind !== "test" || !!c.tests[c.criticalStep.do.ref]) ? [] : [c.criticalStep.do.ref]);
  add("Every expert step points at a real action", c.expert.filter((s) => s.do && !refExists(c, s.do)).map((s) => s.label));
  add("If the patient can worsen, the later values are worse", !c.worsens || c.worsens.afterMin > c.criticalStep.withinMin ? [] : ["worsens before the critical step is due"]);

  const keys = c.closing.map((p) => p.key).join("");
  add("Closing matches where the patient goes", c.disposition === "admit" ? (keys === "SBAR" ? [] : [keys]) : c.closing.length === 3 ? [] : [keys]);
  add("The explanation marks the findings that fit", (c.explanation.match(/\*\*[^*]+\*\*/g) ?? []).length >= 2 ? [] : ["needs bold findings"]);
  add("The brief never names the diagnosis", [c.quote, c.complaint, c.arrival].some((t) => t.toLowerCase().includes(c.dxOptions.find((o) => o.id === c.dx)!.label.toLowerCase())) ? ["names it"] : []);
  return out;
}
export const failures = (c: CaseFile) => checkCase(c).filter((x) => !x.pass);
