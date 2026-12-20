import type { CaseFile } from "../engine/types";
import { clockText } from "../engine/catalogue";
import { matchQuestion } from "../engine/encounter";
import { getState, setState, type LogEntry } from "../store";
import { API, wake, waking } from "../api";
import { composeLocal, type StageRequest } from "./compose";

// Asks for one screen. A model writes it when one is configured; otherwise, or when the model's
// screen is rejected, the built-in composer does. Either way the result is OpenUI Lang, and
// every request is kept so "Behind the scenes" can show it.

/** The model the server writes with, once the server has answered; null when it has none. */
export const modelName = (): Promise<string | null> => wake().then((h) => h.model);

export interface Composed { program: string; source: "model" | "built-in"; fact?: string; note?: string }

const LABEL: Record<string, string> = { ask: "Patient answer and next questions", examine: "Examination finding", results: "Result presentation", debrief: "Debrief", hint: "Hint", consult: "Specialist opinion", reply: "Handover reply", review: "Weak-spot review" };
function describe(c: CaseFile, r: StageRequest): string {
  if (r.kind === "ask") return r.fact ? `${c.name}'s wording of a stored fact, and what to ask next` : r.typed ? `which stored fact “${r.typed.slice(0, 60)}” is asking about` : "opening questions";
  if (r.kind === "examine") return `how to show: ${r.area}, ${r.method}`;
  if (r.kind === "results") return "how to lay out the results that are ready";
  if (r.kind === "debrief") return "how to arrange the debrief and explain the case";
  if (r.kind === "consult") return "the specialist's opinion on what to do next";
  if (r.kind === "reply") return "what the listener says back to the closing words";
  if (r.kind === "review") return "a review question about something that was skipped";
  return "a nudge that does not give the answer away";
}
function summarise(program: string): string {
  const used = [...new Set([...program.matchAll(/=\s*([A-Z][A-Za-z]+)\(/g)].map((m) => m[1]))].filter((n) => n !== "Stage" && n !== "Row");
  return used.join(", ") || "an empty screen";
}

// The same screen asked for twice at the same moment is composed once and shared.
const underway = new Map<string, Promise<Composed>>();
export function composeStage(c: CaseFile, r: StageRequest): Promise<Composed> {
  const key = JSON.stringify(r);
  const running = underway.get(key);
  if (running) return running;
  const job = composeOnce(c, r).finally(() => underway.delete(key));
  underway.set(key, job);
  return job;
}
async function composeOnce(c: CaseFile, r: StageRequest): Promise<Composed> {
  const started = performance.now();
  let out: Composed | undefined;
  let note: string | undefined;
  let name: string | undefined;
  // A server that is still waking up is not waited for: the built-in composer writes this screen.
  const m = waking() ? null : await modelName();
  if (waking()) note = "The server was still waking up, so the built-in composer wrote this screen.";
  if (m) {
    try {
      const res = await fetch(`${API}/api/compose`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r), signal: AbortSignal.timeout(30_000) });
      const j = await res.json();
      if (res.ok && typeof j.program === "string") { out = { program: j.program, source: "model", fact: j.fact ?? undefined }; name = j.model; }
      else note = `The model was asked first. ${j.error ?? "It did not answer."} The built-in composer wrote this screen instead.`;
    } catch { note = "The model could not be reached. The built-in composer wrote this screen instead."; }
  }
  if (!out) {
    let req = r;
    let fact: string | undefined;
    if (r.kind === "ask" && r.typed && !r.fact) { fact = matchQuestion(c, r.typed, r.who ?? "patient"); req = { ...r, fact }; }
    out = { program: composeLocal(c, req), source: "built-in", fact, note };
  }
  const entry: LogEntry = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, at: r.e.clock, kind: LABEL[r.kind], asked: describe(c, r), came: summarise(out.program), source: out.source, model: name, ms: Math.round(performance.now() - started), program: out.program, note: out.note };
  setState((s) => ({ log: [...s.log, entry].slice(-80) }));
  return out;
}

export async function judgeClosing(caseId: string, parts: Record<string, string>): Promise<Record<string, boolean>> {
  if (!Object.keys(parts).length || waking() || !(await modelName())) return {};
  try {
    const res = await fetch(`${API}/api/judge`, { signal: AbortSignal.timeout(30_000), method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ caseId, parts }) });
    const j = await res.json();
    return res.ok && j.judged ? j.judged : {};
  } catch { return {}; }
}
export const logLine = (l: LogEntry) => `${clockText(l.at)} · ${l.kind}`;
export const currentLog = () => getState().log;
