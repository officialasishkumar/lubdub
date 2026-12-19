import { useEffect, useState, type ReactNode } from "react";
import { action, createLibrary, defineAction, defineComponent, useTriggerAction } from "@openuidev/react-lang";
import { z } from "zod/v4";
import { AREAS, METHODS, areaLabel, clockText, methodLabel, testDef } from "../engine/catalogue";
import { findingFor, resultFor } from "../engine/encounter";
import type { AreaId, MethodId, TestResult, TestValue } from "../engine/types";
import { mascot } from "../art/raw";
import { Art } from "../ui/Art";
import { SOUND_LABEL } from "../ui/sound";
import { tracingPath } from "../ui/tracing";
import { useStage } from "./context";

// The components a composed screen is built from. The model chooses which to use, in what order,
// and writes the words. Numbers, findings and marks are looked up from the case by id, so a
// composed screen can never show a fact the case does not contain.

const terms = () => z.array(z.object({ word: z.string(), meaning: z.string() })).optional().describe("Up to two hard words from the text, each with a plain meaning of under 12 words");
type Term = { word: string; meaning: string };

function useTerms(extra: Term[] | undefined, text: string): Term[] {
  const { c } = useStage();
  const out: Term[] = [...(extra ?? [])].filter((t) => t && t.word && t.meaning && text.toLowerCase().includes(t.word.toLowerCase()));
  for (const [word, meaning] of Object.entries(c.terms)) if (text.toLowerCase().includes(word.toLowerCase()) && !out.some((t) => t.word.toLowerCase() === word.toLowerCase())) out.push({ word, meaning });
  return out.slice(0, 3);
}
function Bubbles({ terms }: { terms: Term[] }) {
  return <>{terms.map((t) => <div key={t.word} className="bubble pop"><b style={{ textTransform: "capitalize" }}>{t.word}</b> · {t.meaning}. Explanations cost no marks.</div>)}</>;
}
/** Text with its hard words turned into buttons that explain them. */
function Marked({ text, terms, open, toggle }: { text: string; terms: Term[]; open: boolean; toggle: () => void }) {
  if (!terms.length) return <>{text}</>;
  const re = new RegExp(`(${terms.map((t) => t.word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "ig");
  return <>{text.split(re).map((piece, i) => (terms.some((t) => t.word.toLowerCase() === piece.toLowerCase()) ? <button key={i} className="mark" aria-expanded={open} onClick={toggle}>{piece}</button> : <span key={i}>{piece}</span>))}</>;
}
const bold = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/g).map((piece, i) => (i % 2 ? <b key={i}>{piece}</b> : <span key={i}>{piece}</span>));

// ---- layout ------------------------------------------------------------------

const Stage = defineComponent({
  name: "Stage",
  description: "The screen. A vertical stack of its children, most important first.",
  props: z.object({ children: z.array(z.any()).describe("Components, top to bottom") }),
  component: ({ props, renderNode }) => <div className="stage">{renderNode(props.children)}</div>,
});
const Row = defineComponent({
  name: "Row",
  description: "Places two or three components side by side. They wrap on a narrow screen.",
  props: z.object({ children: z.array(z.any()) }),
  component: ({ props, renderNode }) => <div className="stage-row">{renderNode(props.children)}</div>,
});
const Heading = defineComponent({
  name: "Heading",
  description: "A section heading with an optional short note beside it.",
  props: z.object({ text: z.string(), note: z.string().optional() }),
  component: ({ props }) => <div className="row"><h2 className="h2" style={{ fontSize: 28 }}>{props.text}</h2>{props.note && <span className="fgm" style={{ fontSize: 14 }}>{props.note}</span>}</div>,
});
const Tip = defineComponent({
  name: "Tip",
  description: "A short piece of coaching from the clinic's lantern mascot: a hint, a nudge, or one thing to try next time. Never names the diagnosis before the student has decided.",
  props: z.object({ title: z.string(), text: z.string() }),
  component: ({ props }) => (
    <section className="panel pop">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}><Art html={mascot} /><h2 className="h2" style={{ flex: 1 }}>{props.title}</h2></div>
      <span className="fgm" style={{ fontSize: 16 }}>{props.text}</span>
    </section>
  ),
});

// ---- asking ------------------------------------------------------------------

const AnswerCard = defineComponent({
  name: "AnswerCard",
  description: "What the patient, or the person with them, says back. Use one, first, right after a question is asked.",
  props: z.object({
    fact: z.string().describe('The id of the stored fact being answered, or "none" when the question matched nothing stored'),
    quote: z.string().describe("The answer in the speaker's own voice. Reword the stored answer to fit their manner; add no new facts. No quote marks."),
    asked: z.string().optional().describe("The question as the student put it, when they typed it themselves"),
    terms: terms(),
  }),
  component: ({ props }) => {
    const { c, typed, speak, talk, speech } = useStage();
    const [open, setOpen] = useState(false);
    const f = c.history.find((x) => x.id === props.fact);
    const who = f?.from === "companion" && c.companion ? "companion" : "patient";
    const speaker = who === "companion" ? c.companion!.short : c.name;
    useEffect(() => { talk(who, props.quote); }, [props.quote, who]); // eslint-disable-line react-hooks/exhaustive-deps
    const terms = useTerms(props.terms, props.quote);
    return (
      <article className="card speech pop col">
        <span className="mut" style={{ fontSize: 14, fontWeight: 500 }}>You asked · “{props.asked ?? typed ?? f?.ask ?? "…"}” · {speaker} says</span>
        <h1 className="h1">“{props.quote}”</h1>
        <div className="row">
          {f ? (f.abnormal ? <span className="pill abn">◆ Abnormal · saved to notes</span> : <span className="pill ok">Saved to notes</span>) : <span className="pill soft">Nothing new for your notes</span>}
          {speech && <button className="btn btn-soft" onClick={() => speak(props.quote, who)}>Read aloud</button>}
          {terms.length > 0 && <button className="btn btn-soft" aria-expanded={open} onClick={() => setOpen(!open)}>Explain a word</button>}
        </div>
        {open && <Bubbles terms={terms} />}
      </article>
    );
  },
});

const Question = defineComponent({
  name: "Question",
  description: "One question the student can tap to ask. The label is the question in plain words; the action names the stored fact it asks about.",
  props: z.object({ label: z.string().describe("The question, under 9 words, as a student would say it aloud"), onAsk: action().describe("Always @Ask(factId)") }),
  component: ({ props }) => {
    const trigger = useTriggerAction();
    return <button className="q" onClick={() => trigger(props.label, undefined, props.onAsk as any)}>{props.label}</button>;
  },
});
const AskNext = defineComponent({
  name: "AskNext",
  description: "A grid of two to four suggested questions to ask next. Pick what a good doctor would ask now, given what is already known.",
  props: z.object({ title: z.string().describe('For example "Ask next" or "Start with"'), note: z.string().optional().describe("A few words on why these, without giving the diagnosis away"), questions: z.array(Question.ref) }),
  component: ({ props, renderNode }) => (
    <section className="col" style={{ gap: 14 }}>
      <div className="row"><h2 className="h2" style={{ fontSize: 28 }}>{props.title}</h2>{props.note && <span className="fgm" style={{ fontSize: 14 }}>{props.note}</span>}</div>
      <div className="qgrid">{renderNode(props.questions)}</div>
    </section>
  ),
});

// ---- examining ---------------------------------------------------------------

function SoundBar({ sound, rate }: { sound: keyof typeof SOUND_LABEL; rate: number }) {
  const { play } = useStage();
  return (
    <div className="row" style={{ padding: "12px 14px", borderRadius: 16, background: "var(--mon)", color: "var(--monfg)", boxShadow: "0 4px 0 var(--lip)" }}>
      <button aria-label={`Play ${SOUND_LABEL[sound].toLowerCase()}`} onClick={() => play(sound, rate)} style={{ flex: "none", width: 52, height: 52, border: 0, borderRadius: "50%", background: "#FFC233", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
        <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"><path d="M7 4l14 8-14 8z" fill="#1B1F4A" /></svg>
      </button>
      <svg aria-hidden="true" viewBox="0 0 300 40" style={{ flex: 1, minWidth: 0, height: 40 }}>
        {Array.from({ length: 50 }, (_, i) => { const h = 6 + Math.abs(Math.sin(i * 1.7) * 26) * (i % 5 === 0 ? 1.2 : 0.7); return <rect key={i} className="tw" x={i * 6} y={20 - h / 2} width="3" height={h} rx="1.5" style={{ fill: "var(--monline)", animationDelay: `${(i % 7) * 0.12}s` }} />; })}
      </svg>
      <span style={{ fontSize: 12, color: "var(--monmut)" }}>{SOUND_LABEL[sound]} · synthesised, not a recording</span>
    </div>
  );
}

const FindingCard = defineComponent({
  name: "FindingCard",
  description: "What an examination found. Use one, first, right after the student examines an area.",
  props: z.object({
    area: z.enum(AREAS.map((a) => a.id) as [AreaId, ...AreaId[]]),
    method: z.enum(METHODS.map((m) => m.id) as [MethodId, ...MethodId[]]),
    text: z.string().describe("The finding as a clinician would say it aloud, short. Same meaning as the stored finding."),
    terms: terms(),
  }),
  component: ({ props }) => {
    const { c, e } = useStage();
    const [open, setOpen] = useState(false);
    const f = findingFor(c, props.area, props.method);
    const at = e.notes.find((n) => n.ref === `exam:${props.area}:${props.method}`)?.at;
    const terms = useTerms(props.terms, props.text);
    const v = e.worsened && c.worsens ? c.worsens.vitals : c.vitals;
    return (
      <article className="card pop col">
        <span className="eyebrow">{areaLabel(props.area)} · {methodLabel(props.method)}{at !== undefined ? ` · ${clockText(at)}` : ""}</span>
        <h1 className="h1" style={{ fontSize: 38 }}>“<Marked text={props.text} terms={terms} open={open} toggle={() => setOpen(!open)} />”</h1>
        {open && <Bubbles terms={terms} />}
        {f.sound && <SoundBar sound={f.sound} rate={f.sound.startsWith("heart") ? v.hr : v.rr} />}
        <div className="row">{f.abnormal ? <span className="pill abn">◆ Abnormal</span> : <span className="pill ok">Nothing abnormal here</span>}<span className="mut" style={{ fontSize: 14 }}>Saved to notes</span></div>
      </article>
    );
  },
});

// ---- results -----------------------------------------------------------------

// Each component needs its own schema object: the library tells components apart by their schema.
const resultProps = () => z.object({
  test: z.string().describe("The id of a test whose result is ready"),
  reading: z.string().describe("The result in one plain sentence. Same meaning as the stored report."),
  terms: z.array(z.object({ word: z.string(), meaning: z.string() })).optional().describe("Up to two hard words from the text, each with a plain meaning of under 12 words"),
});

function useResult(test: string): { r: TestResult; name: string; ready?: number } | undefined {
  const { c, e } = useStage();
  const o = e.orders.find((x) => x.test === test);
  const def = testDef(test);
  if (!o || !def || o.ready > e.clock) return undefined;
  return { r: resultFor(c, test), name: def.name, ready: o.ready };
}
function ResultHead({ name, ready }: { name: string; ready?: number }) {
  return <div className="row"><h2 className="h2">{name}</h2>{ready !== undefined && <span className="eyebrow">Ready {clockText(ready)}</span>}</div>;
}
/** Abnormal or normal, and the buttons that tie a result to something the student suspects. */
function ResultFoot({ test, r }: { test: string; r: TestResult }) {
  const { c, e, tag } = useStage();
  const [open, setOpen] = useState(false);
  const ref = `test:${test}`;
  const note = e.notes.find((n) => n.ref === ref);
  const label = (id: string) => c.dxOptions.find((o) => o.id === id)?.label ?? id;
  return (
    <>
      <div className="row">
        {r.abnormal ? <span className="pill abn">◆ Abnormal</span> : <span className="pill ok">Conclusion · normal</span>}
        {note?.tag && <span className="pill info">Supports · {label(note.tag)}</span>}
        {!e.decision && (note?.tag ? <button className="btn btn-soft sm" onClick={() => tag(ref, undefined)}>Remove tag</button> : <button className="btn btn-soft" aria-expanded={open} onClick={() => setOpen(!open)}>Tag as supporting</button>)}
      </div>
      {open && !note?.tag && (
        <div className="row pop" style={{ gap: 8 }}>
          {e.suspects.length === 0 && <span className="mut" style={{ fontSize: 14 }}>Add something you suspect on the clipboard first, then tag this to it.</span>}
          {e.suspects.map((s) => <button key={s} className="btn btn-soft sm" onClick={() => { tag(ref, s); setOpen(false); }}>{label(s)}</button>)}
        </div>
      )}
    </>
  );
}
function Reading({ text, extra }: { text: string; extra?: Term[] }) {
  const [open, setOpen] = useState(false);
  const terms = useTerms(extra, text);
  return <><p style={{ margin: 0, fontSize: 18, fontWeight: 500 }}>“<Marked text={text} terms={terms} open={open} toggle={() => setOpen(!open)} />”</p>{open && <Bubbles terms={terms} />}</>;
}
const termOf = (r: TestResult, extra?: Term[]) => [...(extra ?? []), ...(r.term ? [r.term] : [])];
const outside = (v: TestValue) => (v.high !== undefined && v.value > v.high) || (v.low !== undefined && v.value < v.low);
const rangeText = (v: TestValue) => (v.low !== undefined && v.high !== undefined ? `normal is ${v.low} to ${v.high}` : v.high !== undefined ? `normal is below ${v.high}` : v.low !== undefined ? `normal is above ${v.low}` : "");

function Plain({ test, reading, terms }: { test: string; reading: string; terms?: Term[] }) {
  const x = useResult(test);
  if (!x) return null;
  return <article className="card pop col"><ResultHead name={x.name} ready={x.ready} /><span className="mut" style={{ fontSize: 13 }}>Report</span><Reading text={reading} extra={termOf(x.r, terms)} /><ResultFoot test={test} r={x.r} /></article>;
}

const TracingResult = defineComponent({
  name: "TracingResult",
  description: "A heart tracing: the trace itself, the rate and rhythm, and the reading. Only for the heart tracing test.",
  props: resultProps(),
  component: ({ props }) => {
    const x = useResult(props.test);
    if (!x) return null;
    if (!x.r.tracing) return <Plain {...props} />;
    return (
      <article className="card pop" style={{ display: "flex", flexWrap: "wrap", gap: 22 }}>
        <div className="col" style={{ flex: "2 1 480px", minWidth: 0, gap: 8 }}>
          <ResultHead name={x.name} ready={x.ready} />
          <svg role="img" aria-label={`Heart tracing, ${x.r.tracing.rhythm.toLowerCase()}, ${x.r.tracing.rate} a minute`} viewBox="0 0 600 120" style={{ width: "100%", borderRadius: 14, background: "#FFE9E3" }}>
            {Array.from({ length: 30 }, (_, i) => <path key={i} d={`M${i * 20} 0v120`} stroke="#FFC9BC" strokeWidth={i % 5 ? 0.6 : 1.4} />)}
            {Array.from({ length: 6 }, (_, i) => <path key={i} d={`M0 ${i * 20}h600`} stroke="#FFC9BC" strokeWidth="0.6" />)}
            <path d={tracingPath(x.r.tracing.kind, x.r.tracing.rate)} fill="none" stroke="#1B1F4A" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
          </svg>
          <span className="mut" style={{ fontSize: 12 }}>Illustrative tracing drawn from the case, not a real recording</span>
        </div>
        <div className="col" style={{ flex: "1 1 300px", minWidth: 0 }}>
          <div className="row" style={{ gap: 20 }}>
            <div className="col" style={{ gap: 0 }}><span className="mut" style={{ fontSize: 13 }}>Heart rate</span><span className="mono" style={{ fontSize: 30 }}>{x.r.tracing.rate}</span></div>
            <div className="col" style={{ gap: 0 }}><span className="mut" style={{ fontSize: 13 }}>Rhythm</span><span className="baloo" style={{ fontWeight: 700, fontSize: 26 }}>{x.r.tracing.rhythm}</span></div>
          </div>
          <Reading text={props.reading} extra={termOf(x.r, props.terms)} />
          <ResultFoot test={props.test} r={x.r} />
        </div>
      </article>
    );
  },
});

const ValueResult = defineComponent({
  name: "ValueResult",
  description: "One number against its normal range, with a gauge. For a test that reports a single value.",
  props: resultProps(),
  component: ({ props }) => {
    const x = useResult(props.test);
    if (!x) return null;
    const v = x.r.values?.[0];
    if (!v) return <Plain {...props} />;
    const out = outside(v);
    const hi = v.high ?? (v.low ?? 1) * 2, lo = v.low ?? 0;
    const span = Math.max(hi - lo, 1e-6);
    const normalFrom = v.low !== undefined ? 22 : 0, normalTo = v.high !== undefined ? (v.low !== undefined ? 62 : 30) : 100;
    const pos = v.value > hi ? Math.min(94, normalTo + 12 + Math.min(1, (v.value - hi) / (hi * 2 || 1)) * (88 - normalTo)) : v.value < lo ? Math.max(2, normalFrom - 6 - Math.min(1, (lo - v.value) / (lo || 1)) * 14) : normalFrom + ((v.value - lo) / span) * (normalTo - normalFrom);
    return (
      <article className="card pop col">
        <ResultHead name={x.name} ready={x.ready} />
        <div className="row" style={{ alignItems: "baseline" }}><span className="mono" style={{ fontSize: 44, color: out ? "#B23A12" : "#0F6B57" }}>{v.value}</span><span className="mut">{v.unit} · {rangeText(v)}</span></div>
        <div aria-hidden="true" style={{ position: "relative", height: 22, borderRadius: 999, background: "#FFE1D6" }}>
          <div style={{ position: "absolute", left: `${normalFrom}%`, width: `${normalTo - normalFrom}%`, top: 0, bottom: 0, borderRadius: 999, background: "#5BD6B3" }} />
          <div className={out ? "beat" : undefined} style={{ position: "absolute", left: `calc(${pos}% - 18px)`, top: -7, width: 36, height: 36, borderRadius: "50%", background: out ? "#FF7A59" : "#FFFFFF", border: "4px solid #1B1F4A" }} />
        </div>
        <div className="mut" style={{ display: "flex", justifyContent: "space-between", fontSize: 13 }}><span>{v.name}</span><span>{out ? (v.high !== undefined && v.value > v.high ? "Above the normal range" : "Below the normal range") : "Inside the normal range"}</span></div>
        <Reading text={props.reading} extra={termOf(x.r, props.terms)} />
        <ResultFoot test={props.test} r={x.r} />
      </article>
    );
  },
});

const PanelResult = defineComponent({
  name: "PanelResult",
  description: "A table of several numbers, each against its normal range, with the abnormal ones marked. For a test that reports more than one value.",
  props: resultProps(),
  component: ({ props }) => {
    const x = useResult(props.test);
    if (!x) return null;
    if (!x.r.values?.length) return <Plain {...props} />;
    const th = { padding: "8px 12px", textAlign: "left" as const, fontSize: 13, color: "var(--mut)" };
    const td = { padding: "10px 12px", textAlign: "left" as const, borderTop: "2px solid var(--card2)", fontWeight: 500 };
    return (
      <article className="card pop col">
        <ResultHead name={x.name} ready={x.ready} />
        <div style={{ overflowX: "auto" }}>
          <table className="t" style={{ width: "100%" }}>
            <thead><tr><th scope="col" style={th}>Measure</th><th scope="col" style={th}>Value</th><th scope="col" style={th}>Normal</th><th scope="col" style={th}><span className="sr">Flag</span></th></tr></thead>
            <tbody>{x.r.values.map((v) => (
              <tr key={v.name}><th scope="row" style={{ ...td, fontWeight: 700 }}>{v.name}</th><td style={td}><span className="mono" style={{ fontSize: 17, color: outside(v) ? "#B23A12" : "inherit" }}>{v.value}</span> <span className="mut" style={{ fontSize: 13 }}>{v.unit}</span></td><td style={td}><span className="mono" style={{ fontSize: 13 }}>{rangeText(v).replace("normal is ", "")}</span></td><td style={td}>{outside(v) ? <span className="pill abn">◆ {v.high !== undefined && v.value > v.high ? "High" : "Low"}</span> : <span className="pill ok">Normal</span>}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <Reading text={props.reading} extra={termOf(x.r, props.terms)} />
        <ResultFoot test={props.test} r={x.r} />
      </article>
    );
  },
});

const PICTURE: Record<string, ReactNode> = {
  chest: <><rect x="28" y="20" width="114" height="164" rx="40" fill="#3B4290" /><ellipse cx="60" cy="100" rx="26" ry="58" fill="#8E93D8" /><ellipse cx="110" cy="100" rx="26" ry="58" fill="#8E93D8" /><path d="M85 30v150" stroke="#D5D8F5" strokeWidth="7" strokeLinecap="round" /><ellipse cx="96" cy="124" rx="22" ry="26" fill="#D5D8F5" opacity=".75" />{[52, 76, 100, 124, 148].map((y) => <path key={y} d={`M34 ${y}q51-16 102 0`} fill="none" stroke="#D5D8F5" strokeWidth="3" opacity=".5" />)}</>,
  head: <><ellipse cx="85" cy="100" rx="60" ry="72" fill="#D5D8F5" /><ellipse cx="85" cy="100" rx="50" ry="62" fill="#3B4290" /><path d="M85 40v120" stroke="#D5D8F5" strokeWidth="3" /><path d="M48 80q16 10 30-2M52 112q14 8 26-4M122 80q-16 10-30-2M118 112q-14 8-26-4" fill="none" stroke="#8E93D8" strokeWidth="5" strokeLinecap="round" /></>,
  abdomen: <><rect x="26" y="24" width="118" height="156" rx="46" fill="#3B4290" /><path d="M46 70q20-22 44-6t34-4" fill="none" stroke="#D5D8F5" strokeWidth="14" strokeLinecap="round" opacity=".7" /><path d="M52 106q10 18 32 8t30 12-26 22-34-6" fill="none" stroke="#8E93D8" strokeWidth="12" strokeLinecap="round" /></>,
};
const ImageResult = defineComponent({
  name: "ImageResult",
  description: "A picture slot beside the written report, for an X-ray or a scan.",
  props: resultProps().extend({ region: z.enum(["chest", "head", "abdomen"]).describe("Which part of the body the picture shows") }),
  component: ({ props }) => {
    const x = useResult(props.test);
    if (!x) return null;
    return (
      <article className="card pop" style={{ display: "flex", flexWrap: "wrap", gap: 18 }}>
        <div className="col" style={{ flex: "0 0 170px", gap: 6 }}>
          <svg role="img" aria-label={`Drawing of the ${props.region}`} viewBox="0 0 170 200" style={{ width: 170, height: 200, borderRadius: 14, background: "#141838" }}>{PICTURE[props.region] ?? PICTURE.chest}</svg>
          <span className="mut" style={{ fontSize: 12 }}>A drawing, not the real picture. The finding is in the report.</span>
        </div>
        <div className="col" style={{ flex: "1 1 200px", minWidth: 0 }}>
          <ResultHead name={x.name} ready={x.ready} />
          <span className="mut" style={{ fontSize: 13 }}>Report</span>
          <Reading text={props.reading} extra={termOf(x.r, props.terms)} />
          <ResultFoot test={props.test} r={x.r} />
        </div>
      </article>
    );
  },
});
const ReportResult = defineComponent({
  name: "ReportResult",
  description: "A short written report with no numbers or picture. For a dipstick, a culture, or any result that is only words.",
  props: resultProps(),
  component: ({ props }) => <Plain {...props} />,
});

// ---- debrief -----------------------------------------------------------------

const useDebrief = () => { const s = useStage(); return s.debrief ? { ...s, d: s.debrief } : undefined; };

const ScoreCard = defineComponent({
  name: "ScoreCard",
  description: "The overall mark out of 100 on a dial, with the verdict. Use once, first, on a debrief.",
  props: z.object({ caption: z.string().optional().describe("One warm, honest sentence about this attempt") }),
  component: ({ props }) => {
    const x = useDebrief();
    if (!x) return null;
    const { c, e, d } = x;
    const len = 2 * Math.PI * 82;
    return (
      <section className="card pop col" style={{ alignItems: "center", gap: 6, textAlign: "center" }}>
        <span className="eyebrow">{c.name} · {c.complaint}</span>
        <svg role="img" aria-label={`${d.total} out of 100`} viewBox="0 0 200 200" style={{ width: 220, height: 220 }}>
          <circle cx="100" cy="100" r="82" fill="none" style={{ stroke: "var(--card2)" }} strokeWidth="20" />
          <circle cx="100" cy="100" r="82" fill="none" stroke={d.total >= 70 ? "#FFC233" : d.total >= 50 ? "#FFB8A3" : "#FF7A59"} strokeWidth="20" strokeLinecap="round" strokeDasharray={`${(len * d.total) / 100} ${len}`} transform="rotate(-90 100 100)" />
          <text x="100" y="112" textAnchor="middle" fontFamily="Baloo 2, sans-serif" fontWeight="800" fontSize="72" fill="#1B1F4A">{d.total}</text>
          <text x="100" y="140" textAnchor="middle" fontFamily="DM Sans, sans-serif" fontWeight="700" fontSize="15" fill="#4B5078">out of 100</text>
          <circle className="tw" cx="24" cy="30" r="5" fill="#FF7A59" /><circle className="tw" cx="180" cy="40" r="4" fill="#5BD6B3" style={{ animationDelay: ".5s" }} /><circle className="tw" cx="176" cy="172" r="5" fill="#9AD7FF" style={{ animationDelay: "1s" }} />
        </svg>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}><Art html={mascot} /><h1 className="h1" style={{ fontSize: 34, textAlign: "left" }}>{d.headline}</h1></div>
        {props.caption && props.caption.trim().toLowerCase().replace(/[.!]$/, "") !== d.headline.toLowerCase() && <span style={{ fontSize: 16 }}>{props.caption}</span>}
        {d.capReason && <span className="pill abn">Capped at 50 · {d.capReason}</span>}
        <span className="mut">Hints used {e.hints} · {d.hintsLost ? `${d.hintsLost} points lost` : "no points lost"}</span>
      </section>
    );
  },
});

const AreaBars = defineComponent({
  name: "AreaBars",
  description: "The four marked areas as bars: gathering, decisions, efficiency, communication.",
  props: z.object({ note: z.string().optional().describe("One sentence on the strongest or weakest area") }),
  component: ({ props }) => {
    const x = useDebrief();
    if (!x) return null;
    const rows = [["Gathering", x.d.gathering], ["Decisions", x.d.decisions], ["Efficiency", x.d.efficiency], ["Communication", x.d.communication]] as const;
    return (
      <section className="card col" style={{ gap: 14 }}>
        <h2 className="h2">Four areas</h2>
        {rows.map(([name, s]) => { const pct = s.of ? Math.round((100 * s.got) / s.of) : 0; return (
          <div key={name} className="col" style={{ gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>{name}</span><span className="mono">{s.got} of {s.of}</span></div>
            <div aria-hidden="true" className={`bar ${pct >= 75 ? "" : pct >= 45 ? "mid" : "low"}`}><div style={{ width: `${pct}%` }} /></div>
          </div>
        ); })}
        {props.note && <span style={{ fontWeight: 500 }}>{props.note}</span>}
        <span className="mut" style={{ fontSize: 13 }}>Every mark here is calculated by fixed rules, so the same actions always score the same.{x.d.communication.of < 15 ? " Closing words you wrote yourself were not judged, so they are left out." : ""}</span>
      </section>
    );
  },
});

const CriticalStep = defineComponent({
  name: "CriticalStep",
  description: "The one step that mattered most in this case, and whether and when the student did it.",
  props: z.object({ note: z.string().optional().describe("One sentence on why it matters") }),
  component: ({ props }) => {
    const x = useDebrief();
    if (!x) return null;
    const k = x.d.critical;
    const good = k.done && k.inTime;
    return (
      <div className="col" style={{ padding: 22, borderRadius: 24, background: good ? "#5BD6B3" : k.done ? "#FFC233" : "#FF7A59", color: "#1B1F4A", boxShadow: `0 6px 0 ${good ? "#2B9C7C" : k.done ? "#C98A00" : "#A83C20"}`, gap: 4 }}>
        <span className="mono" style={{ fontSize: 12, textTransform: "uppercase" }}>The critical step · {k.done ? `done at minute ${k.atMin}${k.inTime ? "" : ", later than it should be"}` : "not done"}</span>
        <span className="baloo" style={{ fontWeight: 800, fontSize: 26, lineHeight: 1.1 }}>{k.label}</span>
        <span style={{ fontWeight: 500 }}>{props.note ?? x.c.criticalStep.why}</span>
      </div>
    );
  },
});

const Bill = defineComponent({
  name: "Bill",
  description: "What the tests the student ordered cost, beside what the case needed.",
  props: z.object({}),
  component: () => {
    const x = useDebrief();
    if (!x) return null;
    const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;
    return (
      <div className="card col" style={{ gap: 6 }}>
        <h2 className="h2">The bill</h2>
        <div className="row" style={{ justifyContent: "space-between" }}><span>Tests you ordered</span><span className="mono" style={{ fontSize: 18 }}>{money(x.d.billOrdered)}</span></div>
        <div className="row" style={{ justifyContent: "space-between" }}><span>Tests the case needed</span><span className="mono" style={{ fontSize: 18 }}>{money(x.d.billNeeded)}</span></div>
        <span className="mut" style={{ fontSize: 12 }}>Practice prices, invented for this clinic.</span>
      </div>
    );
  },
});

const MissedList = defineComponent({
  name: "MissedList",
  description: "What the student missed, and what they did that was not needed.",
  props: z.object({}),
  component: () => {
    const x = useDebrief();
    const [all, setAll] = useState(false);
    if (!x) return null;
    const item = (m: { text: string; kind: string }, i: number) => <div key={i} className="rowitem"><span style={{ fontWeight: 700, flex: "1 1 200px" }}>{m.text}</span><span className="mut" style={{ fontSize: 13 }}>{m.kind}</span></div>;
    const missed = all ? x.d.missed : x.d.missed.slice(0, 5);
    return (
      <section className="card col" style={{ gap: 8 }}>
        <h2 className="h2">What you missed</h2>
        {x.d.missed.length ? missed.map(item) : <span className="pill ok" style={{ alignSelf: "flex-start" }}>Nothing that mattered</span>}
        {x.d.missed.length > 5 && <button className="btn-dash" aria-expanded={all} onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${x.d.missed.length}`}</button>}
        <h2 className="h2" style={{ marginTop: 8 }}>What was not needed</h2>
        {x.d.unneeded.length ? x.d.unneeded.map(item) : <span className="pill ok" style={{ alignSelf: "flex-start" }}>Nothing wasted</span>}
      </section>
    );
  },
});

const Explanation = defineComponent({
  name: "Explanation",
  description: "What was going on in this patient, in plain words, tying the cause to the findings. Use once on a debrief.",
  props: z.object({ text: z.string().describe("Two to four plain sentences. Wrap each finding that fits in **double asterisks**. Use only what the stored explanation says."), terms: terms() }),
  component: ({ props }) => {
    const x = useDebrief();
    const [open, setOpen] = useState(false);
    const terms = useTerms(props.terms, props.text);
    if (!x) return null;
    const right = x.c.dxOptions.find((o) => o.id === x.c.dx)!.label;
    const chose = x.e.decision ? x.c.dxOptions.find((o) => o.id === x.e.decision!.dx)?.label : undefined;
    return (
      <section className="card col">
        <h2 className="h2">What was going on</h2>
        <div className="row"><span className="pill info">The diagnosis · {right}</span>{chose && !x.d.dxRight && <span className="pill abn">You chose · {chose}</span>}</div>
        <p style={{ margin: 0, fontSize: 17 }}>{bold(props.text)}</p>
        {terms.length > 0 && <button className="btn btn-soft" style={{ alignSelf: "flex-start" }} aria-expanded={open} onClick={() => setOpen(!open)}>Explain a word</button>}
        {open && <Bubbles terms={terms} />}
      </section>
    );
  },
});

const Timeline = defineComponent({
  name: "Timeline",
  description: "Every action of the attempt against the case clock.",
  props: z.object({ note: z.string().optional() }),
  component: ({ props }) => {
    const x = useDebrief();
    if (!x) return null;
    return (
      <section className="panel">
        <div className="row"><h2 className="h2">Timeline</h2><span className="fgm">{props.note ?? `${x.e.steps.length} actions against the case clock`}</span></div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 8 }}>
          {x.e.steps.map((s, i) => <div key={i} className="col" style={{ padding: 10, borderRadius: 14, background: s.key ? "#5BD6B3" : "var(--bg3)", color: s.key ? "#1B1F4A" : "var(--fg3)", gap: 2 }}><span className="mono" style={{ fontSize: 13 }}>{clockText(s.at)}</span><span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.25 }}>{s.label}</span></div>)}
        </div>
      </section>
    );
  },
});

// ---- closing, and looking back -------------------------------------------------

const ReplyCard = defineComponent({
  name: "ReplyCard",
  description: "What the listener says back after a handover or a closing conversation. Use once.",
  props: z.object({
    speaker: z.string().describe('Who is replying, for example "Receiving team"'),
    text: z.string().describe("Their reply, as they would say it aloud. If parts were thin, they ask for exactly what was missing."),
    tone: z.enum(["ready", "needs"]).describe('"ready" when they have what they need, "needs" when they have to ask again'),
  }),
  component: ({ props }) => (
    <section className="pop" style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
      <svg aria-hidden="true" width="56" height="56" viewBox="0 0 64 64" style={{ flex: "none", borderRadius: 18 }}><rect width="64" height="64" fill={props.tone === "ready" ? "#5BD6B3" : "#FFC233"} /><path d="M10 66c1-15 10-23 22-23s21 8 22 23z" fill="#FFFFFF" /><circle cx="32" cy="28" r="12" fill="#E0A77A" /><path d="M20 26c0-8 5-13 12-13s12 5 12 13c-3-5-7-7-12-7s-9 2-12 7z" fill="#3A2415" /></svg>
      <div style={{ flex: "1 1 320px", padding: "12px 16px", borderRadius: "4px 18px 18px 18px", background: "var(--card)", color: "var(--ink)", fontSize: 17, fontWeight: 500, boxShadow: "0 4px 0 var(--lip)" }}>
        <span className="mut" style={{ fontSize: 12, fontWeight: 700 }}>{props.speaker} · replies to what you said</span><br />“{props.text}”
      </div>
      <span className={`pill ${props.tone === "ready" ? "ok" : "abn"}`}>{props.tone === "ready" ? "They have what they need" : "They had to ask again"}</span>
    </section>
  ),
});

const Choice = defineComponent({
  name: "Choice",
  description: "One option in a Quiz: a question the student could have asked this patient.",
  props: z.object({ fact: z.string().describe("The id of the stored fact this option is about"), label: z.string().describe("The question, in plain words"), why: z.string().describe("One sentence: why it mattered in this case, or why it changed nothing") }),
  component: () => null, // drawn by its Quiz, which knows which one has been picked
});
const Quiz = defineComponent({
  name: "Quiz",
  description: "A one-question review of something the student skipped: which of these questions mattered? Whether an option is right is worked out from the case, not from you.",
  props: z.object({ question: z.string().describe("Sets the scene in one sentence without naming the diagnosis, then asks which question mattered"), choices: z.array(Choice.ref).describe("Three options: one that mattered and was skipped, two that did not matter") }),
  component: ({ props }) => {
    const { c, e } = useStage();
    const [picked, setPicked] = useState<string | null>(null);
    const options = (props.choices as any[]).map((x) => x?.props ?? x).filter((o) => o && typeof o.fact === "string");
    const right = (id: string) => { const f = c.history.find((x) => x.id === id); return !!f && f.relevant && !e.asked.includes(id); };
    return (
      <section className="panel">
        <span className="eyebrow">Weak-spot review · from your last attempt</span>
        <h2 className="h2">{props.question}</h2>
        <div className="row" style={{ alignItems: "stretch" }}>
          {options.map((o) => { const ok = right(o.fact), mine = picked === o.fact, shown = picked !== null && (ok || mine); return (
            <button key={o.fact} className="btn btn-dark" aria-pressed={mine} onClick={() => setPicked(o.fact)} style={{ flex: "1 1 260px", minHeight: 64, padding: "10px 16px", whiteSpace: "normal", textAlign: "left", flexDirection: "column", alignItems: "flex-start", justifyContent: "center", gap: 2, background: shown ? (ok ? "#5BD6B3" : "#FF7A59") : undefined, color: shown ? "#1B1F4A" : undefined, boxShadow: shown ? `0 4px 0 ${ok ? "#2B9C7C" : "#A83C20"}` : undefined }}>
              <span>{o.label}</span>{shown && <span style={{ fontWeight: 500, fontSize: 14 }}>{ok ? "Yes. " : "Not this one. "}{o.why}</span>}
            </button>
          ); })}
        </div>
      </section>
    );
  },
});

// ---- the library -------------------------------------------------------------

export const Ask = defineAction({ name: "Ask", description: "Ask the patient, or the person with them, about one stored fact", params: z.object({ fact: z.string().describe("The fact id") }) });

export const library = createLibrary({
  root: "Stage",
  components: [Stage, Row, Heading, Tip, AnswerCard, AskNext, Question, FindingCard, TracingResult, ValueResult, PanelResult, ImageResult, ReportResult, ScoreCard, AreaBars, CriticalStep, Bill, MissedList, Explanation, Timeline, ReplyCard, Quiz, Choice],
  actions: [Ask],
});
