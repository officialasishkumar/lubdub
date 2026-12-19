import { caseById } from "../cases";
import type { Encounter, Level } from "./types";
import * as E from "./encounter";

// An emergency shift: several patients, one clock. Whatever the student does for one patient
// takes time from all of them, tests keep cooking, and anyone left waiting too long gets worse.

export interface ShiftPatient {
  caseId: string;
  arriveAt: number;
  encounter?: Encounter;
  /** Set when the patient's case has been closed and marked. */
  attemptId?: string;
  total?: number;
  /** They got worse in the waiting area before being seen. */
  waitedWorse?: boolean;
}
export interface Shift { id: string; level: Level; timing: "clock" | "instant"; clock: number; patients: ShiftPatient[] }

/** Who comes in, and when. Four in the first minutes, then two more ambulances. */
export const ARRIVALS: [string, number][] = [["ramesh", 0], ["arjun", 1], ["meera", 3], ["kabir", 6], ["lakshmi", 14], ["savitri", 22]];

export function startShift(level: Level, timing: "clock" | "instant", id: string): Shift {
  return { id, level, timing, clock: 0, patients: ARRIVALS.map(([caseId, arriveAt]) => ({ caseId, arriveAt })) };
}
export const here = (s: Shift) => s.patients.filter((p) => p.arriveAt <= s.clock);
export const nextArrival = (s: Shift) => s.patients.filter((p) => p.arriveAt > s.clock).sort((a, b) => a.arriveAt - b.arriveAt)[0];
export const finished = (s: Shift) => s.patients.every((p) => p.attemptId !== undefined);

export type Status = "Not seen" | "In progress" | "Waiting for results" | "Results ready" | "Decided" | "Done";
export function status(p: ShiftPatient, clock: number): Status {
  if (p.attemptId) return "Done";
  const e = p.encounter;
  if (!e) return "Not seen";
  if (e.decision) return "Decided";
  if (e.orders.some((o) => o.ready <= clock && o.read === undefined)) return "Results ready";
  if (e.orders.some((o) => o.ready > clock)) return "Waiting for results";
  return "In progress";
}
/** Is this patient getting worse right now: in the waiting area, or under the student's care? */
export const worse = (p: ShiftPatient) => !p.attemptId && (p.encounter ? p.encounter.worsened : !!p.waitedWorse);

/** Move the shared clock on to `to`. The patient being seen keeps their own new state; everyone else just ages. */
export function advance(s: Shift, to: number, active?: Encounter): Shift {
  const clock = Math.max(s.clock, to);
  const patients = s.patients.map((p) => {
    if (p.attemptId) return p;
    if (active && p.encounter?.id === active.id) return { ...p, encounter: active };
    const c = caseById(p.caseId)!;
    if (p.encounter) return p.encounter.clock < clock ? { ...p, encounter: E.idle(c, p.encounter, clock - p.encounter.clock) } : p;
    return p.arriveAt <= clock && c.worsens && clock - p.arriveAt >= c.worsens.afterMin ? { ...p, waitedWorse: true } : p;
  });
  return { ...s, clock, patients };
}
/** Start seeing a patient, or go back to one. The time they have already waited counts against them. */
export function see(s: Shift, caseId: string, encounterId: string, now: number): { shift: Shift; encounter: Encounter } | undefined {
  const p = s.patients.find((x) => x.caseId === caseId);
  const c = caseById(caseId);
  if (!p || !c || p.attemptId || p.arriveAt > s.clock) return undefined;
  const encounter = p.encounter ?? E.start(c, s.level, s.timing, encounterId, now, s.clock, p.arriveAt);
  return { shift: { ...s, patients: s.patients.map((x) => (x === p ? { ...x, encounter } : x)) }, encounter };
}
export function finish(s: Shift, encounterId: string, attemptId: string, total: number): Shift {
  return { ...s, patients: s.patients.map((p) => (p.encounter?.id === encounterId ? { ...p, attemptId, total } : p)) };
}
/** The shift mark: the average of the patients' marks, less 5 for each one who got worse before being seen. */
export function shiftScore(s: Shift): { seen: number; average: number; lateFor: number; total: number } {
  const done = s.patients.filter((p) => p.total !== undefined);
  const average = done.length ? Math.round(done.reduce((n, p) => n + p.total!, 0) / done.length) : 0;
  const lateFor = s.patients.filter((p) => p.waitedWorse).length;
  return { seen: done.length, average, lateFor, total: Math.max(0, average - 5 * lateFor) };
}
