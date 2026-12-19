import { useEffect, useMemo, useRef, useState } from "react";
import { caseById } from "../cases";
import { AREAS, KIND_LABEL, METHODS, TESTS, TREATMENTS, areaLabel, clockText, methodLabel, testDef, treatmentDef } from "../engine/catalogue";
import * as E from "../engine/encounter";
import type { AreaId, CaseFile, Disposition, Encounter, MethodId, TestKind, TreatmentKind } from "../engine/types";
import { composeStage } from "../openui/client";
import { readyTests } from "../openui/compose";
import { StageView, Thinking } from "../openui/StageView";
import { getState, go, setState, useStore } from "../store";
import { advance, worse } from "../engine/shift";
import { Empty, Mascot, PatientStrip, TopBar, TourCard } from "../ui/chrome";
import { canListen, listen } from "../ui/speech";

// Composed screens are kept while the student moves between steps, so coming back to a step
// shows what was there. They belong to one attempt and are dropped with it.
interface Kept { ask?: string; typed?: string; examine?: string; results?: string; resultsKey?: string; hint?: string }
const kept = new Map<string, Kept>();
const keep = (id: string): Kept => { if (!kept.has(id)) kept.set(id, {}); return kept.get(id)!; };

const LEVEL = { study: "Study", exam: "Exam", hard: "Hard" } as const;
const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function Play({ step }: { step: string }) {
  const e = useStore((s) => s.current);
  const c = e ? caseById(e.caseId) : undefined;
  if (!e || !c) return <><TopBar crumb="No patient" /><Empty title="No patient yet" text="Pick someone from the case list, or walk into the clinic and go up to a patient." to="cases" cta="Pick a patient" /></>;
  if (e.decision) return <><TopBar crumb={`Clinic mode · ${LEVEL[e.level]}`} clock={e.clock} /><Empty title="Your decision is confirmed" text="The case cannot be changed now. Close the consultation to see how you did." to="close" cta="Close the consultation" /></>;
  return <Consult key={e.id} c={c} e={e} step={["ask", "examine", "tests", "results", "notes", "decide"].includes(step) ? step : "ask"} />;
}

function Consult({ c, e, step }: { c: CaseFile; e: Encounter; step: string }) {
  const k = keep(e.id);
  const [, force] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<{ text: string; good?: boolean } | null>(null);
  const [who, setWho] = useState<"patient" | "companion">("patient");
  const live = useRef(e);
  live.current = e;
  const say = (text: string, good?: boolean) => { setToast({ text, good }); window.setTimeout(() => setToast((t) => (t?.text === text ? null : t)), 5200); };

  /** Save the attempt's new state, and tell the student about anything that changed on its own. */
  const update = (next: Encounter, quiet?: boolean) => {
    const before = live.current;
    if (next === before) return;
    live.current = next;
    const shift = getState().shift;
    const mine = shift?.patients.some((p) => p.encounter?.id === next.id) ? shift : undefined;
    const moved = mine ? advance(mine, next.clock, next) : undefined;
    setState(moved ? { current: next, shift: moved } : { current: next });
    const other = moved?.patients.find((p, i) => p.encounter?.id !== next.id && worse(p) && !worse(mine!.patients[i]));
    if (next.worsened && !before.worsened) say(c.worsens!.message);
    else if (other) say(`${caseById(other.caseId)!.name} is getting worse in the emergency bay.`);
    else {
      const fresh = E.unread(next).filter((o) => !E.unread(before).some((b) => b.test === o.test));
      const names = fresh.map((o) => testDef(o.test)!.name);
      if (names.length && !quiet && step !== "results") say(`${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]} are` : `${names[0]} is`} ready.`, true);
    }
  };
  const compose = async (slot: "ask" | "examine" | "results" | "hint", req: Parameters<typeof composeStage>[1]) => {
    setBusy(slot);
    try { const out = await composeStage(c, req); k[slot] = out.program; return out; }
    finally { setBusy(null); force((n) => n + 1); }
  };

  // The opening suggestions, once per attempt.
  useEffect(() => { if (!k.ask && !busy) void compose("ask", { kind: "ask", caseId: c.id, e, who }); /* eslint-disable-next-line */ }, [e.id]);

  const askFact = async (fact: string) => {
    const f = c.history.find((x) => x.id === fact);
    if (!f || busy) return;
    const next = E.ask(c, live.current, fact);
    update(next);
    k.typed = undefined;
    await compose("ask", { kind: "ask", caseId: c.id, e: next, fact, who: f.from ?? "patient" });
  };
  const askTyped = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    k.typed = t;
    const out = await compose("ask", { kind: "ask", caseId: c.id, e: live.current, typed: t, who });
    update(out.fact ? E.ask(c, live.current, out.fact) : E.askUnmatched(c, live.current));
  };
  const switchWho = (w: "patient" | "companion") => { setWho(w); k.typed = undefined; void compose("ask", { kind: "ask", caseId: c.id, e: live.current, who: w }); };
  const examine = async (area: AreaId, method: MethodId) => {
    if (busy) return;
    const next = E.examine(c, live.current, area, method);
    update(next);
    await compose("examine", { kind: "examine", caseId: c.id, e: next, area, method });
  };
  const hint = async () => { if (busy) return; const next = E.useHint(live.current); update(next); await compose("hint", { kind: "hint", caseId: c.id, e: next }); };
  const specialist = () => {
    const next = E.consult(c, live.current);
    update(next);
    const done = E.criticalAt(c, next) !== undefined;
    const need = Object.keys(c.tests).find((t) => c.tests[t].needed && !next.orders.some((o) => o.test === t));
    k.hint = `root = Stage([tip])\ntip = Tip("The specialist says", ${JSON.stringify(done ? (need ? `Good so far. I would also want: ${testDef(need)!.name.toLowerCase()}.` : "You have done the important things. Make your decision.") : `Do not wait. I would want ${c.criticalStep.label.replace(/^./, (x) => x.toLowerCase())}.`)})`;
    force((n) => n + 1);
  };
  const tag = (ref: string, dx: string | undefined) => { const i = live.current.notes.findIndex((n) => n.ref === ref); if (i >= 0) update(E.tagNote(live.current, i, dx)); };

  // Results are laid out again whenever the set of ready results changes, and count as read once shown.
  const readyKey = readyTests(c, e).join(",");
  useEffect(() => {
    if (step !== "results" || !readyKey) return;
    if (k.resultsKey !== readyKey && busy !== "results") { k.resultsKey = readyKey; void compose("results", { kind: "results", caseId: c.id, e: live.current }); }
    let next = live.current;
    for (const o of E.unread(next)) next = E.readResult(c, next, o.test);
    update(next);
    /* eslint-disable-next-line */
  }, [step, readyKey]);

  const badge = { results: E.unread(e).length };
  const inShift = useStore((x) => !!x.shift?.patients.some((p) => p.encounter?.id === e.id));
  return (
    <>
      <TopBar crumb={`${inShift ? "Emergency shift" : "Clinic mode"} · ${LEVEL[e.level]}`} clock={e.clock} />
      <div className="page">
        {inShift && <div className="row noprint"><a className="btn btn-dark" href="#/shift">← Back to the emergency bay</a><span className="fgm">One clock runs for everyone. Time you spend here passes for the others too.</span></div>}
        <PatientStrip c={c} e={e} step={step} badge={badge} onRecheck={() => update(E.recheck(c, live.current))} />
        {step === "ask" && <AskStep c={c} e={e} k={k} busy={busy} who={who} switchWho={switchWho} askFact={askFact} askTyped={askTyped} hint={hint} specialist={specialist} update={update} />}
        {step === "examine" && <ExamineStep c={c} e={e} k={k} busy={busy} examine={examine} />}
        {step === "tests" && <TestsStep c={c} e={e} update={update} />}
        {step === "results" && <ResultsStep c={c} e={e} k={k} busy={busy} tag={tag} update={update} />}
        {step === "notes" && <NotesStep c={c} e={e} update={update} />}
        {step === "decide" && <DecideStep c={c} e={e} update={update} />}
      </div>
      {toast && <div className={`toast pop ${toast.good ? "good" : ""}`} role="status">{toast.text}{toast.good && <> <a href="#/play/results" style={{ color: "#1B1F4A" }}>See results</a></>}</div>}
    </>
  );
}

type Upd = (e: Encounter, quiet?: boolean) => void;
const dxLabel = (c: CaseFile, id: string) => c.dxOptions.find((o) => o.id === id)?.label ?? id;

function Suspects({ c, e, update, compact }: { c: CaseFile; e: Encounter; update: Upd; compact?: boolean }) {
  const [adding, setAdding] = useState(false);
  const left = c.dxOptions.filter((o) => !e.suspects.includes(o.id));
  const move = (i: number, d: number) => { const s = [...e.suspects]; [s[i], s[i + d]] = [s[i + d], s[i]]; update(E.setSuspects(c, e, s)); };
  return (
    <>
      {e.suspects.length === 0 && !compact && <span className="mut" style={{ fontSize: 14 }}>Nothing yet. Add what you think this could be, most likely first.</span>}
      {e.suspects.map((s, i) => { const n = e.notes.filter((x) => x.tag === s).length; return (
        <div key={s} className={`rowitem ${i === 0 && !compact ? "on" : ""}`}>
          <span className="mono mut">{i + 1}</span><span style={{ fontWeight: 700, flex: 1 }}>{dxLabel(c, s)}</span>
          {!compact && <span className={`pill ${n ? "info" : "soft"}`} style={n ? undefined : { background: "#FFFFFF" }}>{n ? `${n} supports` : "No tags yet"}</span>}
          {!compact && i > 0 && <button aria-label={`Move ${dxLabel(c, s)} up`} className="btn btn-soft sm" style={{ padding: "0 10px" }} onClick={() => move(i, -1)}>↑</button>}
          {!compact && i < e.suspects.length - 1 && <button aria-label={`Move ${dxLabel(c, s)} down`} className="btn btn-soft sm" style={{ padding: "0 10px" }} onClick={() => move(i, 1)}>↓</button>}
          <button aria-label={`Remove ${dxLabel(c, s)}`} className="btn btn-soft sm" style={{ padding: "0 10px" }} onClick={() => update(E.setSuspects(c, e, e.suspects.filter((x) => x !== s)))}>×</button>
        </div>
      ); })}
      {adding ? <div className="row pop" style={{ gap: 8 }}>{left.map((o) => <button key={o.id} className="btn btn-soft sm" onClick={() => { update(E.setSuspects(c, e, [...e.suspects, o.id])); setAdding(false); }}>{o.label}</button>)}<button className="btn btn-soft sm inv" onClick={() => setAdding(false)}>Cancel</button></div>
        : left.length > 0 && <button className="btn-dash" onClick={() => setAdding(true)}>Add a suspicion</button>}
    </>
  );
}
const NOTE_HEAD: Record<string, string> = { vitals: "Vital signs", history: "History", exam: "Examination", test: "Test", own: "Your note", alert: "Change" };
function NoteLine({ n }: { n: Encounter["notes"][number] }) {
  return <div style={{ display: "flex", gap: 12 }}><span className="time">{clockText(n.at)}</span><div className="col" style={{ gap: 0, minWidth: 0 }}><span style={{ fontSize: 12, fontWeight: 700, color: n.abnormal ? "#B23A12" : "var(--mut)" }}>{n.abnormal ? "◆ " : ""}{NOTE_HEAD[n.kind]}{n.abnormal && n.kind !== "alert" ? " · abnormal" : ""}</span><span>{n.text}</span></div></div>;
}

function AskStep({ c, e, k, busy, who, switchWho, askFact, askTyped, hint, specialist, update }: { c: CaseFile; e: Encounter; k: Kept; busy: string | null; who: "patient" | "companion"; switchWho: (w: "patient" | "companion") => void; askFact: (f: string) => void; askTyped: (t: string) => void; hint: () => void; specialist: () => void; update: Upd }) {
  const speech = useStore((s) => s.settings.speech);
  const [text, setText] = useState("");
  const [hearing, setHearing] = useState(false);
  const [heardError, setHeardError] = useState("");
  const submit = () => { if (text.trim()) { askTyped(text); setText(""); } };
  const mic = () => { setHeardError(""); setHearing(true); listen((t) => askTyped(t), (err) => { setHearing(false); if (err) setHeardError(err); }); };
  return (
    <div className="cols">
      <main className="main col" style={{ gap: 22 }}>
        <TourCard step={4} />
        {busy === "ask" && !k.ask ? <Thinking who={c.name} /> : <StageView program={k.ask} c={c} e={e} typed={k.typed} onAsk={askFact} busy={busy === "ask"} />}
        <div className="col" style={{ gap: 8 }}>
          <form style={{ display: "flex", gap: 12, alignItems: "center" }} onSubmit={(ev) => { ev.preventDefault(); submit(); }}>
            {c.companion && (
              <div role="group" aria-label="Ask whom" className="seg" style={{ flex: "none" }}>
                <button type="button" aria-pressed={who === "patient"} onClick={() => switchWho("patient")}>{c.name}</button>
                <button type="button" aria-pressed={who === "companion"} onClick={() => switchWho("companion")}>{c.companion.short}</button>
              </div>
            )}
            <label htmlFor="own" className="sr">Ask in your own words</label>
            <input id="own" className="field dark" style={{ flex: 1 }} type="text" autoComplete="off" maxLength={200} value={text} onChange={(ev) => setText(ev.target.value)} placeholder={e.level === "study" ? "Or ask in your own words…" : `Ask ${who === "patient" ? c.name : c.companion?.label} in your own words…`} />
            {text.trim() ? <button className="btn btn-primary" style={{ minHeight: 56, borderRadius: 18 }} disabled={!!busy}>Ask</button>
              : speech && canListen() && <button type="button" aria-label="Speak a question" aria-pressed={hearing} onClick={mic} disabled={!!busy} className={hearing ? "beat" : undefined} style={{ flex: "none", width: 56, height: 56, border: 0, borderRadius: 18, background: hearing ? "#FF7A59" : "#FFC233", color: "#1B1F4A", display: "inline-flex", alignItems: "center", justifyContent: "center", boxShadow: "0 5px 0 #C98A00" }}><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0014 0M12 18v3" /></svg></button>}
          </form>
          {hearing && <span className="fgm" role="status">Listening. Ask your question out loud.</span>}
          {heardError && <span className="fgm" role="status">{heardError}</span>}
        </div>
      </main>
      <aside className="side col" style={{ gap: 22 }}>
        <section className="card col">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}><h2 className="h2">Clipboard</h2><a href="#/play/notes" style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontWeight: 700 }}>Open notes</a></div>
          {e.notes.slice(-3).map((n, i) => <NoteLine key={i} n={n} />)}
          <h3 className="h3" style={{ marginTop: 6 }}>What you suspect</h3>
          <Suspects c={c} e={e} update={update} compact />
        </section>
        {e.level === "study" && (
          <section className="panel">
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}><Mascot /><h2 className="h2" style={{ flex: 1 }}>Call a senior</h2><span className="fgm" style={{ fontSize: 14 }}>Hints used <b>{e.hints}</b></span></div>
            <button className="btn btn-dark" onClick={hint} disabled={!!busy}>Get a hint · costs 5 points</button>
            <button className="btn btn-dark" onClick={specialist}>Ask a specialist · costs 5 minutes</button>
            {(k.hint || busy === "hint") && <StageView program={k.hint} c={c} e={e} busy={busy === "hint"} />}
          </section>
        )}
      </aside>
    </div>
  );
}

const SPOT: Record<AreaId, [number, number, number]> = { general: [110, 190, 0], heart: [124, 138, 26], chest: [110, 150, 40], abdomen: [110, 206, 34], neuro: [110, 44, 34], limbs: [41, 170, 26], skin: [179, 170, 22], head: [110, 78, 26] };
function ExamineStep({ c, e, k, busy, examine }: { c: CaseFile; e: Encounter; k: Kept; busy: string | null; examine: (a: AreaId, m: MethodId) => void }) {
  const [area, setArea] = useState<AreaId>("general");
  const done = e.notes.filter((n) => n.kind === "exam");
  const [x, y, r] = SPOT[area];
  return (
    <div className="cols">
      <section className="panel" style={{ flex: "1 1 520px", minWidth: 0, flexDirection: "row", flexWrap: "wrap", gap: 20, alignItems: "center" }}>
        <svg role="img" aria-label={`Body outline with ${areaLabel(area).toLowerCase()} selected`} viewBox="0 0 220 400" style={{ flex: "0 0 200px", height: 360 }}>
          <circle cx="110" cy="48" r="36" fill={c.look.skin} /><path d="M76 44c0-22 14-34 34-34s34 12 34 34c-10-12-22-16-34-16s-24 4-34 16z" fill={c.look.hair} />
          <rect x="62" y="92" width="96" height="150" rx="34" fill={c.look.body} /><rect x="26" y="100" width="30" height="130" rx="15" fill={c.look.body} /><rect x="164" y="100" width="30" height="130" rx="15" fill={c.look.body} />
          <rect x="70" y="232" width="36" height="150" rx="18" fill="#262B63" stroke="var(--line)" strokeWidth="2" /><rect x="114" y="232" width="36" height="150" rx="18" fill="#262B63" stroke="var(--line)" strokeWidth="2" />
          {area === "general" ? <rect className="tw" x="14" y="4" width="192" height="390" rx="40" fill="none" stroke="#FFC233" strokeWidth="5" strokeDasharray="10 8" /> : <circle className="beat" cx={x} cy={y} r={r} fill="#FFC233" opacity=".9" />}
          {area === "heart" && <path d="M124 150c-14-9-16-18-10-23 4-3 8-1 10 3 2-4 6-6 10-3 6 5 4 14-10 23z" fill="#FF7A59" />}
        </svg>
        <div className="col" style={{ flex: "1 1 240px", minWidth: 0 }}>
          <h2 className="h2">Where do you want to check?</h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
            {AREAS.map((a) => <button key={a.id} className="btn btn-dark" aria-pressed={area === a.id} onClick={() => setArea(a.id)}>{a.label}</button>)}
          </div>
          <h3 className="h3" style={{ marginTop: 6 }}>How?</h3>
          <div className="row" style={{ gap: 8 }}>
            {METHODS.map((m) => { const was = e.examined.includes(E.examKey(area, m.id)); return <button key={m.id} className={`btn btn-dark ${was ? "on" : ""}`} disabled={!!busy} onClick={() => examine(area, m.id)} title={was ? "Already done. Tap to see it again; it costs no more time." : "Costs one minute"}>{m.label}{was ? " ✓" : ""}</button>; })}
          </div>
          <span className="fgm" style={{ fontSize: 13 }}>Percuss means knocking gently and listening to the sound. Each new check takes one minute.</span>
        </div>
      </section>
      <section className="col" style={{ flex: "1 1 420px", minWidth: 0, gap: 22 }}>
        {busy === "examine" && !k.examine ? <Thinking who="Examining" /> : <StageView program={k.examine} c={c} e={e} busy={busy === "examine"} empty={<article className="card col"><h2 className="h2">Nothing examined yet</h2><span className="mut">Pick a part of the body, then how you want to check it. What you find appears here and is saved to your notes.</span></article>} />}
        {done.length > 0 && (
          <article className="card col" style={{ gap: 0 }}>
            <h2 className="h2" style={{ marginBottom: 8 }}>Examined so far</h2>
            {done.map((n, i) => <div key={i} className="logrow"><span className="time">{clockText(n.at)}</span><div className="col" style={{ flex: 1, minWidth: 0, gap: 0 }}><span style={{ fontSize: 12, fontWeight: 700, color: n.abnormal ? "#B23A12" : "var(--mut)" }}>{n.abnormal ? "◆ Abnormal" : "As expected"}</span><span>{n.text}</span></div></div>)}
          </article>
        )}
      </section>
    </div>
  );
}

function TestsStep({ c, e, update }: { c: CaseFile; e: Encounter; update: Upd }) {
  const [kind, setKind] = useState<TestKind | "all">("all");
  const [basket, setBasket] = useState<string[]>([]);
  const ordered = (t: string) => e.orders.some((o) => o.test === t);
  const th = { padding: "12px 14px", textAlign: "left" as const, fontSize: 13, color: "var(--mut)" };
  const td = { padding: "12px 14px", textAlign: "left" as const, borderTop: "2px solid var(--card2)", fontWeight: 500 };
  const toggle = (t: string) => setBasket((b) => (b.includes(t) ? b.filter((x) => x !== t) : [...b, t]));
  const send = () => { update(E.order(c, e, basket), true); setBasket([]); go("play/results"); };
  return (
    <div className="cols">
      <main className="main col" style={{ gap: 16, flexBasis: 640 }}>
        <div className="row"><h1 className="h1" style={{ fontSize: 34 }}>Order tests</h1>
          <div role="group" aria-label="Kind" className="row" style={{ gap: 8, marginLeft: "auto" }}>
            <button className="btn btn-dark" aria-pressed={kind === "all"} onClick={() => setKind("all")}>All</button>
            {(Object.keys(KIND_LABEL) as TestKind[]).map((x) => <button key={x} className="btn btn-dark" aria-pressed={kind === x} onClick={() => setKind(x)}>{KIND_LABEL[x]}</button>)}
          </div>
        </div>
        <div className="card" style={{ padding: "10px 14px 14px", overflowX: "auto" }}>
          <table className="t" style={{ width: "100%", minWidth: 720 }}>
            <thead><tr><th scope="col" style={{ ...th, width: "26%" }}>Test</th><th scope="col" style={{ ...th, width: "36%" }}>What it is for</th><th scope="col" style={{ ...th, width: "12%" }}>Cost</th><th scope="col" style={{ ...th, width: "12%" }}>Wait</th><th scope="col" style={{ ...th, width: "14%" }}><span className="sr">Add</span></th></tr></thead>
            <tbody>{TESTS.filter((t) => kind === "all" || t.kind === kind).map((t) => (
              <tr key={t.id}><th scope="row" style={td}><span style={{ fontWeight: 700, fontSize: 16 }}>{t.name}</span></th><td style={td}>{t.purpose}</td><td style={td}><span className="mono">{money(t.cost)}</span></td><td style={td}><span className="mono">{t.wait} min</span></td>
                <td style={td}>{ordered(t.id) ? <span className="pill ok">Ordered</span> : <button className={`btn btn-soft ${basket.includes(t.id) ? "ok" : ""}`} aria-pressed={basket.includes(t.id)} aria-label={`${basket.includes(t.id) ? "Remove" : "Add"} ${t.name}`} onClick={() => toggle(t.id)}>{basket.includes(t.id) ? "Added" : "Add"}</button>}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <span className="fgm">A test the case does not need comes back normal. Ordering everything is possible, but it is wasteful and is marked down. Prices are practice prices.</span>
      </main>
      <aside className="side card col" style={{ flexBasis: 320 }}>
        <h2 className="h2">Your order</h2>
        {basket.length === 0 && <span className="mut">Nothing added yet.</span>}
        {basket.map((t) => <div key={t} className="rowitem" style={{ justifyContent: "space-between" }}><span style={{ fontWeight: 700 }}>{testDef(t)!.name}</span><span className="mono">{testDef(t)!.wait} min</span></div>)}
        <div className="row" style={{ justifyContent: "space-between" }}><span className="mut">Total cost</span><span className="mono" style={{ fontSize: 18 }}>{money(basket.reduce((s, t) => s + testDef(t)!.cost, 0))}</span></div>
        <div role="group" aria-label="When results arrive" className="seg light"><button aria-pressed={e.timing === "clock"} onClick={() => update(E.setTiming(e, "clock"))}>By the case clock</button><button aria-pressed={e.timing === "instant"} onClick={() => update(E.setTiming(e, "instant"))}>At once</button></div>
        <button className="btn btn-primary" disabled={!basket.length} onClick={send}>Order {basket.length || ""} test{basket.length === 1 ? "" : "s"} →</button>
        <span className="mut" style={{ fontSize: 13 }}>Carry on asking and examining while you wait. You are told when a result is ready.</span>
        {e.orders.length > 0 && <a href="#/play/results" style={{ fontWeight: 700, minHeight: 44, display: "inline-flex", alignItems: "center" }}>{e.orders.length} already ordered · see results</a>}
      </aside>
    </div>
  );
}

function ResultsStep({ c, e, k, busy, tag, update }: { c: CaseFile; e: Encounter; k: Kept; busy: string | null; tag: (ref: string, dx: string | undefined) => void; update: Upd }) {
  const wait = E.pending(e).sort((a, b) => a.ready - b.ready);
  if (!e.orders.length) return <article className="card col" style={{ alignItems: "flex-start", maxWidth: 640 }}><h1 className="h1" style={{ fontSize: 34 }}>No tests ordered yet</h1><span className="mut">Results appear here as they come back.</span><a className="btn btn-primary" href="#/play/tests">Order tests →</a></article>;
  return (
    <>
      <div className="row">
        {e.orders.map((o) => o.ready <= e.clock ? <span key={o.test} className="pill ok">{testDef(o.test)!.name} · ready {clockText(o.ready)}</span> : <span key={o.test} className="pill dark">{testDef(o.test)!.name} · {o.ready - e.clock} min to go</span>)}
        <a className="btn btn-dark" href="#/play/tests" style={{ marginLeft: "auto" }}>Order more</a>
      </div>
      {wait.length > 0 && (
        <div className="row panel" style={{ flexDirection: "row" }}>
          <div className="col" style={{ gap: 2, flex: "1 1 320px" }}><span className="baloo" style={{ fontWeight: 700, fontSize: 20 }}>{testDef(wait[0].test)!.name} is next, in {wait[0].ready - e.clock} minutes</span><span className="fgm">Keep asking and examining while it cooks, or let the clock run. Waiting is not free: a sick patient can get worse.</span></div>
          <button className="btn btn-dark" onClick={() => update(E.waitForNext(c, e))}>Wait for it · {wait[0].ready - e.clock} min</button>
        </div>
      )}
      {busy === "results" && !k.results ? <Thinking who="The results" /> : <StageView program={k.results} c={c} e={e} onTag={tag} busy={busy === "results"} />}
    </>
  );
}

function NotesStep({ c, e, update }: { c: CaseFile; e: Encounter; update: Upd }) {
  const [filter, setFilter] = useState<"all" | "history" | "exam" | "test">("all");
  const [mine, setMine] = useState("");
  const [tagging, setTagging] = useState<number | null>(null);
  const rows = e.notes.map((n, i) => ({ n, i })).filter(({ n }) => filter === "all" || n.kind === filter);
  return (
    <div className="cols">
      <main className="main card col" style={{ gap: 0 }}>
        <div className="row" style={{ marginBottom: 10 }}><h1 className="h1" style={{ fontSize: 34 }}>Notes</h1><span className="pill soft">{e.notes.length} entries</span><span className="pill abn">◆ {e.notes.filter((n) => n.abnormal).length} abnormal</span>
          <div className="row" style={{ gap: 6, marginLeft: "auto" }}>{([["all", "All"], ["history", "History"], ["exam", "Examination"], ["test", "Tests"]] as const).map(([id, label]) => <button key={id} className="btn btn-soft filter" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>)}</div>
        </div>
        {rows.map(({ n, i }) => (
          <div key={i} className="logrow" style={{ flexWrap: "wrap" }}>
            <span className="time">{clockText(n.at)}</span>
            <div className="col" style={{ flex: 1, minWidth: 0, gap: 0 }}><span style={{ fontSize: 12, fontWeight: 700, color: n.abnormal ? "#B23A12" : "var(--mut)" }}>{n.abnormal ? "◆ " : ""}{NOTE_HEAD[n.kind]}{n.abnormal && n.kind !== "alert" ? " · abnormal" : ""}</span><span>{n.text}</span></div>
            {n.ref && (n.tag ? <button className="pill info" style={{ alignSelf: "center", border: 0 }} onClick={() => update(E.tagNote(e, i, undefined))} title="Tap to remove this tag">Supports · {dxLabel(c, n.tag)} ×</button> : <button className="btn btn-soft sm" style={{ alignSelf: "center" }} aria-expanded={tagging === i} onClick={() => setTagging(tagging === i ? null : i)}>Tag</button>)}
            {tagging === i && !n.tag && <div className="row pop" style={{ flex: "1 1 100%", gap: 8, paddingLeft: 56 }}>{e.suspects.length === 0 ? <span className="mut" style={{ fontSize: 14 }}>Add something you suspect first, then tag this to it.</span> : e.suspects.map((s) => <button key={s} className="btn btn-soft sm" onClick={() => { update(E.tagNote(e, i, s)); setTagging(null); }}>Supports {dxLabel(c, s)}</button>)}</div>}
          </div>
        ))}
        <form style={{ display: "flex", gap: 10, paddingTop: 12, borderTop: "2px solid var(--card2)" }} onSubmit={(ev) => { ev.preventDefault(); update(E.addNote(e, mine)); setMine(""); }}>
          <label htmlFor="mynote" className="sr">Add a note of your own</label>
          <input id="mynote" className="field" style={{ flex: 1 }} type="text" maxLength={200} value={mine} onChange={(ev) => setMine(ev.target.value)} placeholder="Add a note of your own…" />
          <button className="btn btn-soft" style={{ minHeight: 48 }} disabled={!mine.trim()}>Add</button>
        </form>
      </main>
      <aside className="side col" style={{ gap: 22 }}>
        <section className="card col"><h2 className="h2">What you suspect</h2><span className="mut" style={{ fontSize: 14 }}>Rank them. Add, remove or reorder at any time.</span><Suspects c={c} e={e} update={update} /></section>
        <section className="panel"><h2 className="h2">Why keep a list?</h2><span className="fgm">Ranking what you suspect, and tagging the findings that support each one, is how a doctor keeps an open mind. Your supporting findings come from these notes when you decide.</span><a className="btn btn-primary" href="#/play/decide">Ready to decide →</a></section>
      </aside>
    </div>
  );
}

const KINDS: TreatmentKind[] = ["Medicine", "Procedure", "Fluid", "Oxygen", "Referral"];
function DecideStep({ c, e, update }: { c: CaseFile; e: Encounter; update: Upd }) {
  const [dx, setDx] = useState<string>(e.suspects[0] ?? "");
  const [findings, setFindings] = useState<string[]>([]);
  const [tx, setTx] = useState<string[]>([]);
  const [dp, setDp] = useState<Disposition | "">("");
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState<TreatmentKind | "">("");
  const [sure, setSure] = useState(false);
  const cites = E.citable(e);
  const given = e.given.map((g) => g.id);
  const all = useMemo(() => [...new Set([...given, ...tx])], [given.join(), tx]);
  const found = TREATMENTS.filter((t) => !all.includes(t.id) && (!kind || t.kind === kind) && (search.trim() ? `${t.name} ${t.purpose}`.toLowerCase().includes(search.trim().toLowerCase()) : !!kind));
  const pron = c.sex === "male" ? "he" : "she";
  const ready = !!dx && !!dp && all.length > 0;
  const head = (n: number, title: string, note: string) => <div className="row"><span className="num">{n}</span><h2 className="h2">{title}</h2><span className="mut" style={{ fontSize: 14 }}>{note}</span></div>;
  const sect = { flex: "1 1 420px", minWidth: 0, gap: 10 };
  const confirm = () => { update(E.decide(c, e, { dx, findings, treatments: all, disposition: dp as Disposition })); go("close"); };
  return (
    <>
      <TourCard step={5} />
      <div className="cols stretch">
        <section className="card col" style={sect}>{head(1, "Diagnosis", "Choose one")}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(180px, 100%), 1fr))", gap: 8 }}>
            {c.dxOptions.map((o) => <label key={o.id} className={`rowitem ${dx === o.id ? "on" : ""}`}><input type="radio" name="dx" checked={dx === o.id} onChange={() => setDx(o.id)} /><span style={{ fontWeight: 700 }}>{o.label}</span></label>)}
          </div>
        </section>
        <section className="card col" style={sect}>{head(2, "Supporting findings", "Up to three, from your notes")}
          {cites.length === 0 && <span className="mut">Your notes are empty. Ask, examine or test first, and what you find can be cited here.</span>}
          <div className="col" style={{ gap: 8, maxHeight: 330, overflowY: "auto" }}>
            {cites.map(({ note }) => { const on = findings.includes(note.ref!); return <label key={note.ref} className={`rowitem ${on ? "on" : ""}`} style={{ flexWrap: "nowrap" }}><input type="checkbox" checked={on} disabled={!on && findings.length >= 3} onChange={() => setFindings(on ? findings.filter((x) => x !== note.ref) : [...findings, note.ref!])} /><span style={{ fontWeight: on ? 700 : 500 }}>{note.text}</span></label>; })}
          </div>
        </section>
        <section className="card col" style={sect}>{head(3, "Treatment", "One or more · no doses here")}
          <label htmlFor="tx" className="sr">Search treatments</label>
          <input id="tx" className="field" type="search" value={search} onChange={(ev) => setSearch(ev.target.value)} placeholder="Search medicines and procedures…" />
          <div className="row" style={{ gap: 6 }}>{KINDS.map((x) => <button key={x} className="pill soft" style={{ border: 0, minHeight: 32, background: kind === x ? "#1B1F4A" : undefined, color: kind === x ? "#FFF7E8" : undefined }} aria-pressed={kind === x} onClick={() => setKind(kind === x ? "" : x)}>{x}</button>)}</div>
          {found.length > 0 && <div className="col" style={{ gap: 6, maxHeight: 190, overflowY: "auto" }}>{found.map((t) => <button key={t.id} className="rowitem" style={{ justifyContent: "space-between" }} onClick={() => { setTx([...tx, t.id]); setSearch(""); }}><span style={{ fontWeight: 700 }}>{t.name}</span><span className="mut" style={{ fontSize: 13 }}>{t.purpose}</span></button>)}</div>}
          {search.trim() && found.length === 0 && <span className="mut">Nothing in the catalogue matches “{search}”.</span>}
          {all.map((id) => { const t = treatmentDef(id)!; const g = e.given.find((x) => x.id === id); return (
            <div key={id} className="rowitem on" style={{ justifyContent: "space-between" }}><span style={{ fontWeight: 700, flex: "1 1 180px" }}>{t.name}</span><span className="mut" style={{ fontSize: 13 }}>{t.kind}</span>
              {g ? <span className="pill ok">Given at {clockText(g.at)}</span> : <><button className="btn btn-soft sm ok" title="Start it now, before you confirm. Takes one minute." onClick={() => update(E.giveNow(c, e, id))}>Give now</button><button aria-label={`Remove ${t.name}`} className="btn btn-soft sm" style={{ padding: "0 10px" }} onClick={() => setTx(tx.filter((x) => x !== id))}>×</button></>}</div>
          ); })}
          <span className="mut" style={{ fontSize: 13 }}>Something urgent? “Give now” starts it on the clock without waiting for the rest of your decision.</span>
        </section>
        <section className="card col" style={sect}>{head(4, `Where does ${pron} go?`, "Disposition")}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
            {([["admit", "Admit"], ["home", "Send home"], ["refer", "Refer"]] as const).map(([id, label]) => <label key={id} className={`rowitem ${dp === id ? "on" : ""}`}><input type="radio" name="dp" checked={dp === id} onChange={() => setDp(id)} /><span style={{ fontWeight: 700 }}>{label}</span></label>)}
          </div>
          <span className="mut" style={{ fontSize: 14 }}>Admitting means you hand over to the receiving team next.</span>
        </section>
      </div>
      <div className="row" style={{ padding: "18px 22px", borderRadius: 24, background: "var(--bg2)" }}>
        <div className="col" style={{ gap: 2, flex: "1 1 380px" }}>
          <span className="baloo" style={{ fontWeight: 700, fontSize: 22 }}>{dx ? dxLabel(c, dx) : "No diagnosis yet"} · {all.length ? all.map((t) => treatmentDef(t)!.name.toLowerCase()).join(", ") : "no treatment yet"} · {dp ? { admit: "admit", home: "send home", refer: "refer" }[dp] : "no destination yet"}</span>
          <span className="fgm">{ready ? "Check all four. After you confirm, the case cannot be changed." : "Choose a diagnosis, at least one treatment and where the patient goes."}</span>
        </div>
        {sure ? <><button className="btn btn-dark" onClick={() => setSure(false)}>Not yet</button><button className="btn btn-primary big" onClick={confirm}>Yes, confirm →</button></>
          : <button className="btn btn-primary big" disabled={!ready} onClick={() => setSure(true)}>Confirm my decision →</button>}
      </div>
    </>
  );
}
