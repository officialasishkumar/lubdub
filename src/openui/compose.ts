import type { AreaId, CaseFile, Debrief, Encounter, Fact, MethodId } from "../engine/types";
import { testDef } from "../engine/catalogue";
import { criticalAt, findingFor, pending, resultFor } from "../engine/encounter";

// The built-in composer. It writes the same OpenUI Lang a model would, from the case alone,
// so every screen works with no model at all. With a model configured the server composes
// instead and this is the fallback when its output is rejected.

export type StageKind = "ask" | "examine" | "results" | "debrief" | "hint" | "consult" | "reply" | "review";
export interface StageRequest {
  kind: StageKind;
  caseId: string;
  e: Encounter;
  /** ask: the fact just revealed, if a stored question was asked. */
  fact?: string;
  /** ask: the question as typed, when the student used their own words. */
  typed?: string;
  who?: "patient" | "companion";
  area?: AreaId;
  method?: MethodId;
  debrief?: Debrief;
  /** reply: what the student chose for each closing part, and anything said in their own words. */
  closing?: Record<string, "strong" | "weak" | "own">;
  ownWords?: Record<string, string>;
}

const q = (s: string) => JSON.stringify(s);
export const REGION: Record<string, "chest" | "head" | "abdomen"> = { cxr: "chest", cthead: "head", usabdo: "abdomen", ctabdo: "abdomen" };

/** The facts a student could still ask this speaker about. */
export function unasked(c: CaseFile, e: Encounter, who: "patient" | "companion"): Fact[] {
  return c.history.filter((f) => (f.from ?? "patient") === who && !e.asked.includes(f.id));
}
/** Up to four suggestions: the next questions in a sensible order, with one that turns out not to matter mixed in. */
export function suggest(c: CaseFile, e: Encounter, who: "patient" | "companion", skip?: string): Fact[] {
  const left = unasked(c, e, who).filter((f) => f.id !== skip);
  const rel = left.filter((f) => f.relevant), other = left.filter((f) => !f.relevant);
  const pick = rel.slice(0, other.length ? 3 : 4);
  if (other.length) pick.splice(Math.min(pick.length, 1 + (e.asked.length % 3)), 0, other[0]);
  return pick.slice(0, 4);
}

function askStage(c: CaseFile, r: StageRequest): string {
  const who = r.who ?? "patient";
  const f = r.fact ? c.history.find((x) => x.id === r.fact) : undefined;
  const lines: string[] = [];
  const parts: string[] = [];
  if (f) { parts.push("answer"); lines.push(`answer = AnswerCard(${q(f.id)}, ${q(f.answer)}${r.typed ? `, ${q(r.typed)}` : ""})`); }
  else if (r.typed) { parts.push("answer"); lines.push(`answer = AnswerCard("none", ${q(who === "companion" ? "I am not sure. You would have to ask them." : "I am not sure about that, doctor.")}, ${q(r.typed)})`); }
  if (r.e.level === "study") {
    const s = suggest(c, r.e, who, r.fact);
    if (s.length) {
      parts.push("next");
      lines.push(`next = AskNext(${q(r.e.asked.length || r.typed ? "Ask next" : "Start with")}, ${q(r.e.asked.length ? "Fresh suggestions after every answer" : "Or ask in your own words below")}, [${s.map((_, i) => `q${i + 1}`).join(", ")}])`);
      s.forEach((x, i) => lines.push(`q${i + 1} = Question(${q(x.ask)}, @Ask(${q(x.id)}))`));
    } else {
      parts.push("done");
      lines.push(`done = Tip("Nothing left to suggest", ${q(who === "companion" ? "You have asked everything there is to ask here. Try the patient, or move on to examining." : "You have asked every stored question. Examine, order tests, or decide.")})`);
    }
  }
  if (!parts.length) { parts.push("open"); lines.push(`open = Tip("Your own words", ${q(`At this level there are no suggested questions. Ask ${c.name} whatever you need, in your own words.`)})`); }
  return [`root = Stage([${parts.join(", ")}])`, ...lines].join("\n");
}

function examineStage(c: CaseFile, r: StageRequest): string {
  const f = findingFor(c, r.area!, r.method!);
  return `root = Stage([finding])\nfinding = FindingCard(${q(r.area!)}, ${q(r.method!)}, ${q(f.text)})`;
}

export function resultComponent(c: CaseFile, test: string): string {
  const r = resultFor(c, test);
  const rep = q(r.report);
  if (r.tracing) return `TracingResult(${q(test)}, ${rep})`;
  if (r.values?.length === 1) return `ValueResult(${q(test)}, ${rep})`;
  if ((r.values?.length ?? 0) > 1) return `PanelResult(${q(test)}, ${rep})`;
  if (testDef(test)?.kind === "imaging") return `ImageResult(${q(test)}, ${rep}, [], ${q(REGION[test] ?? "chest")})`;
  return `ReportResult(${q(test)}, ${rep})`;
}
/** Results that are ready, abnormal ones first, then newest first. */
export function readyTests(c: CaseFile, e: Encounter): string[] {
  return e.orders.filter((o) => o.ready <= e.clock).sort((a, b) => Number(resultFor(c, b.test).abnormal) - Number(resultFor(c, a.test).abnormal) || b.ready - a.ready).map((o) => o.test);
}
function resultsStage(c: CaseFile, r: StageRequest): string {
  const ready = readyTests(c, r.e);
  const wait = pending(r.e).length;
  const lines = [`head = Heading("Results", ${q(`${ready.length} ready${wait ? `, ${wait} still to come` : ""}`)})`];
  const parts = ["head"];
  const wide = (t: string) => !!resultFor(c, t).tracing;
  let i = 0, row = 0;
  while (i < ready.length) {
    if (wide(ready[i]) || i === ready.length - 1) { parts.push(`r${i}`); lines.push(`r${i} = ${resultComponent(c, ready[i])}`); i += 1; }
    else if (wide(ready[i + 1])) { parts.push(`r${i}`); lines.push(`r${i} = ${resultComponent(c, ready[i])}`); i += 1; }
    else { parts.push(`row${row}`); lines.push(`row${row} = Row([r${i}, r${i + 1}])`, `r${i} = ${resultComponent(c, ready[i])}`, `r${i + 1} = ${resultComponent(c, ready[i + 1])}`); i += 2; row += 1; }
  }
  return [`root = Stage([${parts.join(", ")}])`, ...lines].join("\n");
}

function debriefStage(c: CaseFile, r: StageRequest): string {
  const d = r.debrief!;
  const weakest = ([["gathering", d.gathering], ["decisions", d.decisions], ["efficiency", d.efficiency], ["communication", d.communication]] as const).filter(([, s]) => s.of > 0).sort((a, b) => a[1].got / a[1].of - b[1].got / b[1].of)[0];
  const next = d.missed[0] ? `Next time, try this first: ${d.missed[0].text.replace(/^./, (x) => x.toLowerCase())}.` : "A clean run. Try the next patient, or the same one at a harder level.";
  return [
    "root = Stage([top, mid, timeline, tip])",
    "top = Row([score, areas, side])",
    `score = ScoreCard()`,
    `areas = AreaBars(${weakest && weakest[1].got < weakest[1].of ? q(`Your ${weakest[0]} has the most room to grow.`) : q("Strong across all four areas.")})`,
    "side = Stage([critical, bill])",
    "critical = CriticalStep()",
    "bill = Bill()",
    "mid = Row([missed, why])",
    "missed = MissedList()",
    `why = Explanation(${q(c.explanation)})`,
    "timeline = Timeline()",
    `tip = Tip("One thing for next time", ${q(next)})`,
  ].join("\n");
}

function hintStage(c: CaseFile, r: StageRequest): string {
  const e = r.e;
  const step = c.criticalStep.do;
  let text: string;
  if (criticalAt(c, e) === undefined && !(step.kind === "treatment" && e.given.some((g) => g.id === step.ref))) {
    text = step.kind === "test" ? "One quick test would settle the most dangerous possibility here. Which is it, and why wait?"
      : step.kind === "treatment" ? "Something would help this patient right now, before any result comes back. You can give a treatment early from the Decide step."
      : step.kind === "exam" ? "You have not put a hand on the place that hurts. What would you find there?"
      : "There is a question you have not asked that changes how urgent this is.";
  } else {
    const f = c.history.find((x) => x.relevant && !e.asked.includes(x.id));
    const x = c.exam.find((y) => y.relevant && !e.examined.includes(`${y.area}:${y.method}`));
    const t = Object.keys(c.tests).find((id) => c.tests[id].needed && !e.orders.some((o) => o.test === id));
    text = f ? `A question still worth asking: “${f.ask}”` : x ? "There is an examination you have not done that a careful doctor would." : t ? "One more test would back up what you are thinking." : "You have what you need. Rank what you suspect, then decide.";
  }
  return `root = Stage([tip])\ntip = Tip("A nudge from your senior", ${q(text)})`;
}

/** The specialist names the single most useful next action. No marks are lost; five minutes are. */
export function consultText(c: CaseFile, e: Encounter): string {
  if (criticalAt(c, e) === undefined) return `Do not wait. I would want ${c.criticalStep.label.replace(/^./, (x) => x.toLowerCase())}.`;
  const need = Object.keys(c.tests).find((t) => c.tests[t].needed && !e.orders.some((o) => o.test === t));
  return need ? `Good so far. I would also want: ${testDef(need)!.name.toLowerCase()}.` : "You have done the important things. Make your decision.";
}
/** Did the closing give the listener what they need? At least half the parts must be strong. */
export function closingTone(c: CaseFile, r: StageRequest): "ready" | "needs" {
  const strong = c.closing.filter((p) => r.closing?.[p.key] === "strong").length;
  return strong * 2 >= c.closing.length ? "ready" : "needs";
}
export const closingSpeaker = (c: CaseFile) => (c.disposition === "admit" ? "Receiving team" : c.name);
/** The fact a review question is built round: something that mattered and was not asked. */
export function reviewFacts(c: CaseFile, e: Encounter): { right: Fact; decoys: Fact[] } | undefined {
  const right = c.history.find((f) => f.relevant && !f.worry && !e.asked.includes(f.id)), decoys = c.history.filter((f) => !f.relevant).slice(0, 2);
  return right && decoys.length === 2 ? { right, decoys } : undefined;
}
function reviewStage(c: CaseFile, r: StageRequest): string {
  const x = reviewFacts(c, r.e);
  if (!x) return `root = Stage([tip])\ntip = Tip("Nothing to review", "You asked every question that mattered in this case.")`;
  const order = [x.decoys[0], x.right, x.decoys[1]];
  return [`root = Stage([quiz])`, `quiz = Quiz(${q(`${c.name} came in with ${c.complaint.toLowerCase()}. Which of these questions mattered, and you skipped?`)}, [c1, c2, c3])`, ...order.map((f, i) => `c${i + 1} = Choice(${q(f.id)}, ${q(f.ask)}, ${q(f === x.right ? `It would have told you: ${f.note.replace(/^./, (y) => y.toLowerCase())}.` : "It changed nothing in this case.")})`)].join("\n");
}

export function composeLocal(c: CaseFile, r: StageRequest): string {
  switch (r.kind) {
    case "ask": return askStage(c, r);
    case "examine": return examineStage(c, r);
    case "results": return resultsStage(c, r);
    case "debrief": return debriefStage(c, r);
    case "hint": return hintStage(c, r);
    case "consult": return `root = Stage([tip])\ntip = Tip("The specialist says", ${q(consultText(c, r.e))})`;
    case "reply": { const tone = closingTone(c, r); return `root = Stage([reply])\nreply = ReplyCard(${q(closingSpeaker(c))}, ${q(tone === "ready" ? c.closingReply.strong : c.closingReply.weak)}, ${q(tone)})`; }
    case "review": return reviewStage(c, r);
  }
}
