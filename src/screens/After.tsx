import { useEffect, useState } from "react";
import { caseById } from "../cases";
import { clockText } from "../engine/catalogue";
import * as E from "../engine/encounter";
import { score } from "../engine/scoring";
import type { ActionRef, Attempt, CaseFile, Decision, Encounter } from "../engine/types";
import { composeStage, judgeClosing } from "../openui/client";
import { StageView, Thinking } from "../openui/StageView";
import { go, saveAttempt, setSettings, useStore } from "../store";
import { Empty, PatientStrip, TopBar, TourCard } from "../ui/chrome";
import { beginCase } from "./Front";

const LEVEL = { study: "Study", exam: "Exam", hard: "Hard" } as const;
/** Whether the strong line is offered first. Fixed per case and part, so it is not always on top. */
const strongFirst = (seed: string) => [...seed].reduce((n, ch) => n + ch.charCodeAt(0), 0) % 2 === 0;

export function Close() {
  const e = useStore((s) => s.current);
  const c = e ? caseById(e.caseId) : undefined;
  if (!e || !c) return <><TopBar crumb="No patient" /><Empty title="No consultation to close" text="Pick a patient first." to="cases" cta="Pick a patient" /></>;
  if (!e.decision) return <><TopBar crumb={`Clinic mode · ${LEVEL[e.level]}`} clock={e.clock} /><Empty title="Decide first" text="You close a consultation after you have confirmed a diagnosis, a treatment and where the patient goes." to="play/decide" cta="Go to Decide" /></>;
  return <Closing key={e.id} c={c} e={e} decision={e.decision} />;
}

function Closing({ c, e, decision }: { c: CaseFile; e: Encounter; decision: Decision }) {
  const [pick, setPick] = useState<Record<string, "strong" | "weak" | "own">>({});
  const [own, setOwn] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<string | undefined>();
  const [replying, setReplying] = useState(false);
  const admit = decision.disposition === "admit";
  const parts = admit === (c.disposition === "admit") ? c.closing : [];
  const said = parts.filter((p) => pick[p.key] && (pick[p.key] !== "own" || (own[p.key] ?? "").trim().length > 3));
  const him = c.sex === "male" ? "him" : "her", he = c.sex === "male" ? "He" : "She";
  // Once every part has been said, the listener's reply is composed as its own screen.
  const complete = parts.length > 0 && said.length === parts.length;
  const sayKey = complete ? parts.map((p) => `${p.key}:${pick[p.key]}:${pick[p.key] === "own" ? (own[p.key] ?? "").trim() : ""}`).join("|") : "";
  useEffect(() => {
    if (!sayKey) { setReply(undefined); return; }
    let live = true;
    const t = window.setTimeout(() => {
      setReplying(true);
      void composeStage(c, { kind: "reply", caseId: c.id, e, closing: Object.fromEntries(parts.map((p) => [p.key, pick[p.key]])), ownWords: Object.fromEntries(parts.filter((p) => pick[p.key] === "own").map((p) => [p.key, (own[p.key] ?? "").trim()])) })
        .then((out) => { if (live) setReply(out.program); }).finally(() => { if (live) setReplying(false); });
    }, pick && Object.values(pick).includes("own") ? 900 : 150); // wait for typing to settle
    return () => { live = false; window.clearTimeout(t); };
  }, [sayKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const finish = async () => {
    setBusy(true);
    const done = E.close(c, e, Object.fromEntries(said.map((p) => [p.key, pick[p.key]])), Object.fromEntries(said.filter((p) => pick[p.key] === "own").map((p) => [p.key, own[p.key].trim()])));
    const judged = await judgeClosing(c.id, done.ownWords);
    const attempt: Attempt = { id: done.id, caseId: c.id, at: Date.now(), encounter: done, debrief: score(c, done, judged) };
    saveAttempt(attempt);
    go(`debrief/${attempt.id}`);
  };
  return (
    <>
      <TopBar crumb={`Closing · ${LEVEL[e.level]}`} clock={e.clock} />
      <div className="page">
        <PatientStrip c={c} e={e} />
        <TourCard step={6} />
        <div className="row"><h1 className="h1" style={{ fontSize: 34 }}>{admit ? "Hand over to the receiving team" : `Say goodbye to ${c.name}`}</h1><span className="pill dark">{admit ? `${he} is being admitted` : decision.disposition === "home" ? `${he} is going home` : `${he} is being referred`}</span></div>
        {parts.length === 0 && <section className="panel"><span className="fgm" style={{ fontSize: 16 }}>You chose to {decision.disposition === "home" ? `send ${him} home` : decision.disposition === "refer" ? `refer ${him}` : `admit ${him}`}. There is no closing conversation written for that choice in this case, so nothing here is marked.</span></section>}
        <div className="cols stretch">
          {parts.map((p) => { const first = strongFirst(c.id + p.key); const opts = (first ? ["strong", "weak"] : ["weak", "strong"]) as ("strong" | "weak")[]; return (
            <section key={p.key} className="card col" style={{ flex: "1 1 420px", minWidth: 0, gap: 10 }}>
              <div className="row"><span className="letter">{p.key.length === 1 ? p.key : p.title[0]}</span><h2 className="h2">{p.title}</h2></div>
              {opts.map((o) => <button key={o} className={`rowitem ${pick[p.key] === o ? "on" : ""}`} aria-pressed={pick[p.key] === o} style={{ fontWeight: pick[p.key] === o ? 700 : 500 }} onClick={() => setPick({ ...pick, [p.key]: o })}>“{p[o]}”</button>)}
              {pick[p.key] === "own"
                ? <><label htmlFor={`own-${p.key}`} className="sr">{p.title} in your own words</label><textarea id={`own-${p.key}`} className="field" style={{ padding: "10px 16px", minHeight: 84 }} maxLength={400} value={own[p.key] ?? ""} onChange={(ev) => setOwn({ ...own, [p.key]: ev.target.value })} placeholder="Say it the way you would say it aloud…" /></>
                : <button className="btn-dash" onClick={() => setPick({ ...pick, [p.key]: "own" })}>Say it in my own words</button>}
            </section>
          ); })}
        </div>
        <div className="row" style={{ padding: "18px 22px", borderRadius: 24, background: "var(--bg2)" }}>
          {parts.length > 0 && <div style={{ flex: "1 1 420px", minWidth: 0 }}>
            {reply || replying ? <StageView program={reply} c={c} e={e} busy={replying} />
              : <span className="fgm" style={{ fontSize: 16 }}>{admit ? "The receiving team is" : `${c.name} is`} listening. {parts.length - said.length} part{parts.length - said.length === 1 ? "" : "s"} still to say.</span>}
          </div>}
          <button className="btn btn-primary big" style={{ marginLeft: "auto" }} disabled={busy || said.length < parts.length} onClick={finish}>{busy ? "Marking…" : "Finish · see how you did →"}</button>
        </div>
      </div>
    </>
  );
}

const debriefs = new Map<string, string>();
export function DebriefScreen({ id }: { id: string }) {
  const a = useStore((s) => s.attempts.find((x) => x.id === id));
  const count = useStore((s) => (a ? s.attempts.filter((x) => x.caseId === a.caseId && x.at <= a.at).length : 0));
  const [, force] = useState(0);
  const [copied, setCopied] = useState(false);
  const inShift = useStore((s) => !!a && !!s.shift?.patients.some((p) => p.attemptId === a.id));
  const c = a ? caseById(a.caseId) : undefined;
  useEffect(() => {
    if (!a || !c || debriefs.has(a.id)) return;
    debriefs.set(a.id, "");
    void composeStage(c, { kind: "debrief", caseId: c.id, e: a.encounter, debrief: a.debrief }).then((out) => { debriefs.set(a.id, out.program); force((n) => n + 1); });
  }, [a?.id]);
  if (!a || !c) return <><TopBar crumb="Debrief" /><Empty title="No debrief here" text="That attempt is not saved on this device." to="profile" cta="See your profile" /></>;
  const program = debriefs.get(a.id);
  const share = `LubDub · ${c.name}, ${c.complaint.toLowerCase()} · ${a.debrief.total} out of 100 · ${a.debrief.headline}`;
  return (
    <>
      <TopBar crumb="Debrief" clock={a.encounter.clock} />
      <div className="page">
        <div className="row noprint"><span className="pill dark">{c.name} · {c.complaint} · attempt {count} · {LEVEL[a.encounter.level]} level</span></div>
        <TourCard step={7} />
        {program ? <StageView program={program} c={c} e={a.encounter} debrief={a.debrief} /> : <Thinking who="Your debrief" />}
        <div className="row noprint">
          {inShift && <a className="btn btn-primary" href="#/shift">← Back to the emergency bay</a>}
          <a className={inShift ? "btn btn-dark" : "btn btn-primary"} href={`#/replay/${a.id}`} onClick={() => setSettings({ tourDone: true })}>Watch how an expert ran it →</a>
          {!inShift && <button className="btn btn-dark" onClick={() => beginCase(c)}>Retry this case</button>}
          {!inShift && <a className="btn btn-dark" href="#/cases">Next patient</a>}
          <button className="btn btn-dark" style={{ marginLeft: "auto" }} onClick={() => window.print()}>Save as a document</button>
          <button className="btn btn-dark" onClick={() => { void navigator.clipboard?.writeText(share).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2500); }); }}>{copied ? "Copied" : "Copy result to share"}</button>
        </div>
      </div>
    </>
  );
}

const same = (a?: ActionRef, b?: ActionRef) => !!a && !!b && a.kind === b.kind && a.ref === b.ref;
export function Replay({ id }: { id: string }) {
  const a = useStore((s) => s.attempts.find((x) => x.id === id));
  const c = a ? caseById(a.caseId) : undefined;
  const key = c ? Math.max(0, c.expert.findIndex((s) => same(s.do, c.criticalStep.do))) : 0;
  const [at, setAt] = useState(key);
  if (!a || !c) return <><TopBar crumb="Expert replay" /><Empty title="No replay here" text="That attempt is not saved on this device." to="profile" cta="See your profile" /></>;
  const did = (ref?: ActionRef) => (ref ? a.encounter.steps.find((s) => same(s.do, ref))?.at : undefined);
  const extras = a.debrief.unneeded;
  const step = c.expert[at];
  const critAt = did(c.criticalStep.do);
  return (
    <>
      <TopBar crumb="Expert replay" />
      <div className="page">
        <div className="row"><div className="col" style={{ gap: 4 }}><h1 className="h1">How an experienced doctor ran it</h1><span className="fgm">Same patient, same facts. Step through each action and the reason for it.</span></div><a className="btn btn-dark" href={`#/debrief/${a.id}`} style={{ marginLeft: "auto" }}>Back to debrief</a></div>
        <div className="cols">
          <main className="main card col" style={{ gap: 10, flexBasis: 640 }}>
            {c.expert.map((s, i) => { const on = i === at; const t = did(s.do); return (
              <button key={i} onClick={() => setAt(i)} aria-current={on ? "step" : undefined} style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center", padding: "14px 16px", borderRadius: 18, border: 0, textAlign: "left", color: "var(--ink)", background: on ? "#FFE9A8" : "var(--card2)", boxShadow: on ? "0 5px 0 #C98A00" : undefined }}>
                <span className="num" style={{ width: 44, height: 44 }}>{i + 1}</span>
                <span className="col" style={{ flex: "1 1 320px", minWidth: 0, gap: 0 }}><span className="baloo" style={{ fontWeight: 700, fontSize: on ? 24 : 19, lineHeight: 1.15 }}>{s.label}</span><span className="mut">{s.why}</span></span>
                {s.do && (t !== undefined ? <span className="pill ok">You did this at {clockText(t)}</span> : <span className="pill abn">You missed this</span>)}
              </button>
            ); })}
          </main>
          <aside className="side col" style={{ gap: 22, flexBasis: 300 }}>
            <section className="panel"><span className="eyebrow">Step {at + 1} of {c.expert.length}</span><h2 className="h2">{same(step.do, c.criticalStep.do) ? "The critical step" : step.label}</h2><span className="fgm">{same(step.do, c.criticalStep.do) ? `Everything else in this case matters less than this. ${critAt !== undefined ? `You did it at minute ${critAt}.` : "You did not do it."}` : step.why}</span>
              <div className="row"><button className="btn btn-dark" disabled={at === 0} onClick={() => setAt(at - 1)}>← Previous</button><button className="btn btn-primary" disabled={at === c.expert.length - 1} onClick={() => setAt(at + 1)}>Next step →</button></div></section>
            <section className="panel"><h2 className="h2">{extras.length ? "What you added" : "Nothing extra"}</h2><span className="fgm">{extras.length ? `You also chose: ${extras.map((x) => x.text.toLowerCase()).join(", ")}. The expert did not need ${extras.length > 1 ? "them" : "it"}.` : "You did nothing the expert would have left out."}</span></section>
          </aside>
        </div>
      </div>
    </>
  );
}
