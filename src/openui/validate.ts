import { createParser } from "@openuidev/react-lang";
import type { CaseFile } from "../engine/types";
import { closingTone, readyTests, reviewFacts, unasked, type StageRequest } from "./compose";
import { library } from "./library";

// A composed screen is checked before it is shown, whoever wrote it. The check is what lets a
// model arrange the screen freely while the facts on it stay the case's own.

const parser = createParser(library.toJSONSchema(), library.root);
const RESULT = ["TracingResult", "ValueResult", "PanelResult", "ImageResult", "ReportResult"];
const ALLOWED: Record<StageRequest["kind"], string[]> = {
  ask: ["Stage", "AnswerCard", "AskNext", "Question", "Tip"],
  examine: ["Stage", "FindingCard", "Tip"],
  results: ["Stage", "Row", "Heading", "Tip", ...RESULT],
  debrief: ["Stage", "Row", "Heading", "Tip", "ScoreCard", "AreaBars", "CriticalStep", "Bill", "MissedList", "Explanation", "Timeline"],
  hint: ["Stage", "Tip"],
  consult: ["Stage", "Tip"],
  reply: ["Stage", "ReplyCard", "Tip"],
  review: ["Stage", "Quiz", "Choice", "Tip"],
};
interface Node { typeName: string; props: Record<string, any> }

/** Every component in the screen, and for each one the component directly round it. */
function walk(v: unknown, out: Node[], parent = "", inside: Map<Node, string> = new Map()): Map<Node, string> {
  if (Array.isArray(v)) { for (const x of v) walk(x, out, parent, inside); return inside; }
  if (!v || typeof v !== "object") return inside;
  const o = v as any;
  if (o.type === "element" && typeof o.typeName === "string") { out.push(o); inside.set(o, parent); walk(o.props, out, o.typeName, inside); return inside; }
  if (o.k) return inside; // an action expression, not a component
  for (const x of Object.values(o)) walk(x, out, parent, inside);
  return inside;
}
export const askedFact = (n: Node): string | undefined => { const a = n.props.onAsk; return a?.name === "Ask" ? a.mappedProps?.fact?.v ?? a.args?.[0]?.v : undefined; };

export interface Verdict { ok: boolean; reason?: string; /** ask, typed question: the stored fact the answer is about, if any. */ fact?: string }

export function validateStage(c: CaseFile, r: StageRequest, program: string): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason });
  let parsed;
  try { parsed = parser.parse(program); } catch (err) { return no(`could not be parsed: ${String(err).slice(0, 120)}`); }
  if (!parsed.root) return no("has no root");
  if (parsed.meta.errors.length) return no(parsed.meta.errors[0].message.slice(0, 160));
  if (parsed.meta.unresolved.length) return no(`refers to ${parsed.meta.unresolved[0]}, which is never defined`);
  const nodes: Node[] = [];
  const inside = walk(parsed.root, nodes);
  if (nodes[0]?.typeName !== "Stage") return no("root is not a Stage");
  const stray = nodes.find((n) => !ALLOWED[r.kind].includes(n.typeName));
  if (stray) return no(`${stray.typeName} does not belong on this kind of screen`);
  const of = (name: string) => nodes.filter((n) => n.typeName === name);
  const texts = nodes.flatMap((n) => Object.values(n.props).filter((x): x is string => typeof x === "string"));
  if (texts.some((t) => t.length > 600)) return no("a piece of text is too long");
  const dx = c.dxOptions.find((o) => o.id === c.dx)!.label.toLowerCase();
  const who = r.who ?? "patient";

  if (r.kind === "ask") {
    const answers = of("AnswerCard");
    const speakerFacts = c.history.filter((f) => (f.from ?? "patient") === who).map((f) => f.id);
    let fact: string | undefined;
    if (r.fact) {
      if (answers.length !== 1 || answers[0].props.fact !== r.fact) return no("does not answer the question that was asked");
    } else if (r.typed) {
      if (answers.length !== 1) return no("a typed question needs exactly one answer");
      const id = answers[0].props.fact;
      if (id !== "none" && !speakerFacts.includes(id)) return no(`answers from a fact this speaker does not have: ${id}`);
      fact = id === "none" ? undefined : id;
    } else if (answers.length) return no("answers a question nobody asked");
    if (answers[0] && (answers[0].props.quote as string).length > 240) return no("the answer is too long to say aloud");
    const open = unasked(c, r.e, who).map((f) => f.id).filter((id) => id !== fact);
    const asks = of("Question").map(askedFact);
    if (r.e.level !== "study" && asks.length) return no("suggests questions at a level that has none");
    if (asks.length > 4) return no("suggests more than four questions");
    const closed = asks.find((id) => !id || !open.includes(id));
    if (asks.length && closed !== undefined) return no(`suggests a question that is not open to ask ("${closed ?? "no @Ask"}"); use only these fact ids: ${open.join(", ") || "none are left"}`);
    if (of("Question").length !== asks.filter(Boolean).length) return no("has a Question without @Ask(factId)");
    if (new Set(asks).size !== asks.length) return no("suggests the same question twice");
    if (of("Tip").some((t) => `${t.props.title} ${t.props.text}`.toLowerCase().includes(dx))) return no("gives the diagnosis away");
    return { ok: true, fact };
  }
  if (r.kind === "examine") {
    const f = of("FindingCard");
    if (f.length !== 1 || f[0].props.area !== r.area || f[0].props.method !== r.method) return no("does not show the examination that was done");
    return { ok: true };
  }
  if (r.kind === "results") {
    const shown = nodes.filter((n) => RESULT.includes(n.typeName)).map((n) => n.props.test as string);
    const ready = readyTests(c, r.e);
    const odd = shown.find((t) => !ready.includes(t));
    if (odd !== undefined) return no(`names a result "${odd}" that is not one of the ready test ids (${ready.join(", ")}); the first argument must be the id`);
    if (new Set(shown).size !== shown.length) return no("shows a result twice");
    if (ready.some((t) => !shown.includes(t))) return no("leaves out a result that is ready");
    return { ok: true };
  }
  if (r.kind === "debrief") {
    for (const need of ["ScoreCard", "AreaBars", "CriticalStep", "MissedList", "Explanation"]) if (of(need).length !== 1) return no(`needs exactly one ${need}`);
    // A debrief is read side by side, not as one long column.
    for (const need of ["ScoreCard", "AreaBars", "MissedList", "Explanation"]) if (inside.get(of(need)[0]) !== "Row") return no(`must put ${need} inside a Row, beside another component, not on a line of its own`);
    const caption = of("ScoreCard")[0].props.caption;
    if (typeof caption === "string" && r.debrief && caption.trim().toLowerCase().replace(/[.!]$/, "") === r.debrief.headline.toLowerCase()) return no("repeats the headline as the ScoreCard caption; say something new or leave it out");
    return { ok: true };
  }
  if (r.kind === "reply") {
    const rep = of("ReplyCard");
    if (rep.length !== 1) return no("needs exactly one ReplyCard");
    if (rep[0].props.tone !== closingTone(c, r)) return no(`has the wrong tone; from what the student chose it must be "${closingTone(c, r)}"`);
    if ((rep[0].props.text as string).length > 320) return no("the reply is too long to say aloud");
    return { ok: true };
  }
  if (r.kind === "review") {
    const x = reviewFacts(c, r.e);
    if (!x) return of("Quiz").length ? no("asks a review question when there is nothing to review") : { ok: true };
    const quiz = of("Quiz"), picks = of("Choice").map((n) => n.props.fact as string);
    if (quiz.length !== 1) return no("needs exactly one Quiz");
    if (picks.length !== 3 || new Set(picks).size !== 3) return no("a Quiz needs three different choices");
    const facts = picks.map((id) => c.history.find((f) => f.id === id));
    if (facts.some((f) => !f)) return no(`uses a fact id that is not in the case; choose from: ${[x.right, ...x.decoys].map((f) => f.id).join(", ")}`);
    const rights = facts.filter((f) => f!.relevant && !r.e.asked.includes(f!.id));
    if (rights.length !== 1 || facts.some((f) => f!.relevant && r.e.asked.includes(f!.id))) return no(`needs exactly one choice that mattered and was skipped, and two that did not matter; use: ${[x.right, ...x.decoys].map((f) => f.id).join(", ")}`);
    if (`${quiz[0].props.question}`.toLowerCase().includes(dx)) return no("names the diagnosis in the question");
    return { ok: true };
  }
  const tips = of("Tip");
  if (tips.length !== 1) return no("a hint is exactly one tip");
  if (`${tips[0].props.title} ${tips[0].props.text}`.toLowerCase().includes(dx)) return no("gives the diagnosis away");
  return { ok: true };
}

/** What is said back to a question that matches nothing stored. The app's own words, never the model's. */
export const DEFLECT = { patient: "I am not sure about that, doctor.", companion: "I am not sure. You would have to ask them." };
/** When a typed question matched no stored fact, put the app's own line in place of whatever the model had the speaker say, so that nothing can be made up. */
export function deflect(program: string, who: "patient" | "companion"): string {
  return program.replace(/AnswerCard\(\s*"none"\s*,\s*"(?:[^"\\]|\\.)*"/, `AnswerCard("none", ${JSON.stringify(DEFLECT[who])}`);
}
