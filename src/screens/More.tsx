import { useEffect, useMemo, useState } from "react";
import { CASES, caseById } from "../cases";
import { modelName } from "../openui/client";
import { StageView } from "../openui/StageView";
import { getState, resetAll, setSettings, useStore, type LogEntry } from "../store";
import { Avatar, Empty, Mascot, TopBar } from "../ui/chrome";
import { clockText } from "../engine/catalogue";
import { canListen } from "../ui/speech";
import { caseOfTheDay } from "./Front";

const AREAS = [["gathering", "Gathering"], ["decisions", "Decisions"], ["efficiency", "Efficiency"], ["communication", "Communication"]] as const;

export function Profile() {
  const attempts = useStore((s) => s.attempts);
  const streak = useStore((s) => s.streak);
  const [answer, setAnswer] = useState<string | null>(null);
  const day = caseOfTheDay();
  const avg = (k: (typeof AREAS)[number][0]) => { const of = attempts.reduce((n, a) => n + a.debrief[k].of, 0); return { got: attempts.reduce((n, a) => n + a.debrief[k].got, 0), of }; };
  const missed = useMemo(() => { const m = new Map<string, { n: number; kind: string }>(); for (const a of attempts) for (const x of a.debrief.missed) m.set(x.text, { n: (m.get(x.text)?.n ?? 0) + 1, kind: x.kind }); return [...m].sort((a, b) => b[1].n - a[1].n).slice(0, 4); }, [attempts]);
  // Weak-spot review: a question the student skipped in their latest attempt, among two that did not matter.
  const quiz = useMemo(() => {
    for (const a of [...attempts].reverse()) {
      const c = caseById(a.caseId)!;
      const skipped = c.history.find((f) => f.relevant && !f.worry && !a.encounter.asked.includes(f.id));
      const decoys = c.history.filter((f) => !f.relevant).slice(0, 2);
      if (skipped && decoys.length === 2) return { c, right: skipped, options: [decoys[0], skipped, decoys[1]] };
    }
    return undefined;
  }, [attempts]);
  const bySpec = new Map<string, number[]>();
  for (const a of attempts) { const s = caseById(a.caseId)!.specialty; bySpec.set(s, [...(bySpec.get(s) ?? []), a.debrief.total]); }
  const weakest = bySpec.size > 1 ? [...bySpec].map(([s, v]) => [s, v.reduce((x, y) => x + y, 0) / v.length] as const).sort((a, b) => a[1] - b[1])[0] : undefined;
  return (
    <>
      <TopBar crumb="Profile" />
      <div className="page">
        <div className="row"><h1 className="h1">Your skill profile</h1><span className="pill dark">{attempts.length} attempt{attempts.length === 1 ? "" : "s"} so far · kept on this device</span></div>
        {attempts.length === 0 && <section className="panel" style={{ flexDirection: "row", alignItems: "center" }}><Mascot /><span className="fgm" style={{ fontSize: 17, flex: 1 }}>Nothing to show yet. Finish a case and your marks, your streak and what you tend to miss appear here.</span><a className="btn btn-primary" href="#/cases">Pick a patient →</a></section>}
        <div className="cols stretch">
          <section className="card col" style={{ flex: "1 1 360px", minWidth: 0, gap: 14 }}>
            <h2 className="h2">Average in each area</h2>
            {AREAS.map(([k, label]) => { const s = avg(k); const pct = s.of ? Math.round((100 * s.got) / s.of) : 0; return (
              <div key={k} className="col" style={{ gap: 4 }}><div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700 }}><span>{label}</span><span className="mono">{s.of ? `${pct}%` : "no marks yet"}</span></div><div aria-hidden="true" className={`bar ${pct >= 75 ? "" : pct >= 45 ? "mid" : "low"}`}><div style={{ width: `${pct}%` }} /></div></div>
            ); })}
            {attempts.length > 1 ? <div className="row" style={{ alignItems: "flex-end", gap: 6, minHeight: 70 }} role="img" aria-label={`Your last ${Math.min(12, attempts.length)} marks: ${attempts.slice(-12).map((a) => a.debrief.total).join(", ")}`}>{attempts.slice(-12).map((a) => <div key={a.id} title={`${caseById(a.caseId)!.name}: ${a.debrief.total}`} style={{ flex: "1 1 0", maxWidth: 34, height: Math.max(6, (a.debrief.total * 64) / 100), borderRadius: 8, background: a.debrief.total >= 70 ? "#5BD6B3" : a.debrief.total >= 50 ? "#FFC233" : "#FF7A59" }} />)}</div>
              : <span className="mut" style={{ fontSize: 13 }}>The trend over time appears after your second attempt.</span>}
          </section>
          <section className="col" style={{ flex: "1 1 320px", minWidth: 0, gap: 22 }}>
            <div className="card col" style={{ gap: 4 }}><h2 className="h2">Streak</h2><div className="row"><span className="baloo" style={{ fontWeight: 800, fontSize: 64, lineHeight: 1.2, padding: "0 6px", color: "#C98A00" }}>{streak.run}</span><span>{streak.run === 1 ? "day" : "days"} in a row · longest run {streak.best}</span></div></div>
            <div className="panel"><span className="eyebrow">Case of the day</span><div style={{ display: "flex", gap: 12, alignItems: "flex-end" }}><Avatar c={day} size={72} /><h2 className="h2">{day.name}, {day.age} · {day.complaint}</h2></div><div className="row"><span className="pill dark">{day.specialty}</span><span className="pill dark">{day.difficulty}</span></div><a className="btn btn-primary" href={`#/brief/${day.id}`}>Play today's case →</a></div>
          </section>
          <section className="card col" style={{ flex: "1 1 320px", minWidth: 0, gap: 8 }}>
            <h2 className="h2">What you miss most</h2>
            {missed.length === 0 && <span className="mut">Nothing yet.</span>}
            {missed.map(([text, v]) => <div key={text} className="rowitem"><span style={{ fontWeight: 700, flex: "1 1 180px" }}>{text}</span><span className="mut" style={{ fontSize: 13 }}>{v.kind}{v.n > 1 ? ` · ${v.n} times` : ""}</span></div>)}
            <span className="mut" style={{ fontSize: 13 }}>{weakest ? `Your weakest specialty so far: ${weakest[0]}, averaging ${Math.round(weakest[1])}.` : "Your weakest specialty shows once you have played more than one."}</span>
          </section>
        </div>
        {quiz && (
          <section className="panel">
            <span className="eyebrow">Weak-spot review · from your last attempt</span>
            <h2 className="h2">{quiz.c.name} came in with {quiz.c.complaint.toLowerCase()}. Which of these questions mattered, and you skipped?</h2>
            <div className="row" style={{ alignItems: "stretch" }}>{quiz.options.map((f) => { const picked = answer === f.id, right = f.id === quiz.right.id; return (
              <button key={f.id} className="btn btn-dark" style={{ flex: "1 1 260px", minHeight: 64, whiteSpace: "normal", textAlign: "left", background: answer && right ? "#5BD6B3" : picked ? "#FF7A59" : undefined, color: answer && (right || picked) ? "#1B1F4A" : undefined }} onClick={() => setAnswer(f.id)}>{f.ask}{answer && right ? ` · Yes: ${quiz.right.note.replace(/^./, (x) => x.toLowerCase())}` : picked ? " · This one did not change anything" : ""}</button>
            ); })}</div>
          </section>
        )}
        {attempts.length > 0 && (
          <section className="card col" style={{ gap: 0 }}>
            <h2 className="h2" style={{ marginBottom: 8 }}>Past attempts</h2>
            {[...attempts].reverse().slice(0, 12).map((a) => { const c = caseById(a.caseId)!; return (
              <a key={a.id} href={`#/debrief/${a.id}`} className="logrow" style={{ textDecoration: "none", color: "var(--ink)", alignItems: "center" }}><span className="time">{new Date(a.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span><span style={{ flex: 1, fontWeight: 700 }}>{c.name} · {c.complaint}</span><span className="mut" style={{ fontSize: 13 }}>{a.debrief.headline}</span><span className="num" style={{ width: 44, height: 44, fontSize: 18 }}>{a.debrief.total}</span></a>
            ); })}
          </section>
        )}
      </div>
    </>
  );
}

export function Behind() {
  const log = useStore((s) => s.log);
  const current = useStore((s) => s.current);
  const attempts = useStore((s) => s.attempts);
  const [model, setModel] = useState<string | null | undefined>(undefined);
  const [pick, setPick] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { void modelName().then(setModel); }, []);
  const e = current ?? attempts[attempts.length - 1]?.encounter;
  const debrief = current ? undefined : attempts[attempts.length - 1]?.debrief;
  const c = e ? caseById(e.caseId) : undefined;
  const entry: LogEntry | undefined = log.find((l) => l.id === pick) ?? log[log.length - 1];
  return (
    <>
      <TopBar crumb="Behind the scenes" />
      <div className="page">
        <div className="col" style={{ gap: 4 }}><h1 className="h1">Behind the scenes</h1><span className="fgm" style={{ fontSize: 17 }}>Every screen in a case is written as OpenUI code, then checked, then drawn. Here is each one from your latest case, exactly as it was written.</span></div>
        <div className="row"><span className="pill dark">{model === undefined ? "Checking for a model…" : model ? `Composed by · ${model}` : "No model configured · the built-in composer is writing the screens"}</span><span className="pill dark">Facts and marks never come from the model</span></div>
        {!entry || !c || !e ? <section className="panel" style={{ flexDirection: "row", alignItems: "center" }}><Mascot /><span className="fgm" style={{ fontSize: 17, flex: 1 }}>Nothing has been composed yet. Start a case and come back.</span><a className="btn btn-primary" href="#/cases">Pick a patient →</a></section> : (
          <>
            <div className="cols stretch">
              <section className="col" style={{ flex: "1 1 480px", minWidth: 0 }}><span className="eyebrow" style={{ color: "var(--fgm)" }}>What you saw</span><div style={{ pointerEvents: "none" }} aria-hidden="true"><StageView program={entry.program} c={c} e={e} debrief={debrief} /></div></section>
              <section className="col" style={{ flex: "1 1 420px", minWidth: 0 }}>
                <span className="eyebrow" style={{ color: "var(--fgm)" }}>The OpenUI code behind it · {entry.source === "model" ? `written by ${entry.model ?? "the model"}` : "written by the built-in composer"} · {entry.ms} ms</span>
                <pre className="code" tabIndex={0}>{entry.program}</pre>
                {entry.note && <span className="pill abn" style={{ alignSelf: "flex-start", whiteSpace: "normal", borderRadius: 14 }}>{entry.note}</span>}
                <button className="btn btn-dark" style={{ alignSelf: "flex-start" }} onClick={() => { void navigator.clipboard?.writeText(entry.program).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 2000); }); }}>{copied ? "Copied" : "Copy code"}</button>
              </section>
            </div>
            <section className="card col" style={{ gap: 0 }}>
              <h2 className="h2" style={{ marginBottom: 8 }}>Every request in this case</h2>
              {log.map((l) => (
                <button key={l.id} onClick={() => { setPick(l.id); window.scrollTo({ top: 0, behavior: "smooth" }); }} className="logrow" style={{ background: l.id === entry.id ? "#FFE9A8" : "transparent", border: 0, borderTop: "2px solid var(--card2)", textAlign: "left", color: "var(--ink)", padding: "10px 8px", borderRadius: l.id === entry.id ? 12 : 0, flexWrap: "wrap" }}>
                  <span className="time" style={{ flex: "0 0 330px" }}>{clockText(l.at)} · {l.kind.toUpperCase()}</span>
                  <span className="col" style={{ flex: "1 1 320px", gap: 0 }}><span><b>Asked for</b> · {l.asked}</span><span><b>Came back</b> · {l.came}</span></span>
                  <span className={`pill ${l.source === "model" ? "info" : "soft"}`} style={{ alignSelf: "center" }}>{l.source === "model" ? "Model" : "Built-in"}</span>
                </button>
              ))}
            </section>
          </>
        )}
      </div>
    </>
  );
}

function Switch({ on, set, label }: { on: boolean; set: (v: boolean) => void; label: string }) {
  return <button role="switch" aria-checked={on} aria-label={label} onClick={() => set(!on)} style={{ flex: "none", width: 64, height: 36, border: 0, borderRadius: 999, background: on ? "#5BD6B3" : "#C9C2B0", position: "relative", transition: "background .2s" }}><span style={{ position: "absolute", top: 4, left: on ? 32 : 4, width: 28, height: 28, borderRadius: "50%", background: "#FFFFFF", boxShadow: "0 2px 0 rgba(0,0,0,.2)", transition: "left .2s" }} /></button>;
}
export function Settings() {
  const s = useStore((x) => x.settings);
  const [sure, setSure] = useState(false);
  const row = (title: string, text: string, control: React.ReactNode) => <div className="row" style={{ padding: "12px 0", borderTop: "2px solid var(--card2)", justifyContent: "space-between" }}><div className="col" style={{ gap: 0, flex: "1 1 260px" }}><span style={{ fontWeight: 700, fontSize: 16 }}>{title}</span><span className="mut" style={{ fontSize: 14 }}>{text}</span></div>{control}</div>;
  const theme = (id: "night" | "day", label: string, bg: string, fg: string) => <button aria-pressed={s.theme === id} onClick={() => setSettings({ theme: id })} style={{ flex: "1 1 200px", minHeight: 96, border: s.theme === id ? "4px solid #FFC233" : "4px solid transparent", borderRadius: 20, background: bg, color: fg, fontFamily: "var(--baloo)", fontWeight: 700, fontSize: 20, boxShadow: "0 4px 0 var(--card2lip)" }}>{label}</button>;
  return (
    <>
      <TopBar crumb="Settings" />
      <div className="page">
        <h1 className="h1">Settings</h1>
        <div className="cols stretch">
          <section className="card col" style={{ flex: "1 1 420px", minWidth: 0, gap: 0 }}>
            <h2 className="h2" style={{ marginBottom: 12 }}>Sound and speech</h2>
            {row("Sounds", "Sound and music in the town and clinic, and heart, breath and bowel sounds when you examine", <Switch on={s.sound} set={(v) => setSettings({ sound: v })} label="Sounds" />)}
            {row("Speech", `Hear answers read aloud${canListen() ? ", and speak your questions" : ". Spoken questions need Chrome"}.`, <Switch on={s.speech} set={(v) => setSettings({ speech: v })} label="Speech" />)}
            {row("Test results", "By the case clock, each test takes its real waiting time. At once is quicker for a first try.", <div role="group" aria-label="Test results" className="seg light" style={{ minWidth: 300 }}><button aria-pressed={s.timing === "clock"} onClick={() => setSettings({ timing: "clock" })}>By the case clock</button><button aria-pressed={s.timing === "instant"} onClick={() => setSettings({ timing: "instant" })}>At once</button></div>)}
            {row("Level", "Study suggests questions and offers hints. Exam and Hard do neither.", <div role="group" aria-label="Level" className="seg light" style={{ minWidth: 260 }}>{(["study", "exam", "hard"] as const).map((l) => <button key={l} aria-pressed={s.level === l} onClick={() => setSettings({ level: l })}>{l[0].toUpperCase() + l.slice(1)}</button>)}</div>)}
            {row("First-run tour", "The seven short notes that explain each step", <button className="btn btn-soft" onClick={() => setSettings({ tourDone: !s.tourDone })}>{s.tourDone ? "Show it again" : "Hide it"}</button>)}
          </section>
          <section className="col" style={{ flex: "1 1 360px", minWidth: 0, gap: 22 }}>
            <div className="card col"><h2 className="h2">Look</h2><div className="row" style={{ alignItems: "stretch" }}>{theme("night", "Night shift · dark", "#1B1F4A", "#FFF7E8")}{theme("day", "Day clinic · light", "#CFEAF5", "#1B1F4A")}</div></div>
            <div className="card col"><h2 className="h2">Reset all saved progress</h2><span className="mut">Attempts, scores and your streak are kept only on this device. Resetting removes them for good.</span>
              {sure ? <div className="row"><button className="btn btn-soft" onClick={() => setSure(false)}>Keep everything</button><button className="btn btn-soft" style={{ background: "#FF7A59", boxShadow: "0 3px 0 #A83C20" }} onClick={() => { resetAll(); setSure(false); }}>Yes, remove it all</button></div> : <button className="btn btn-soft" style={{ alignSelf: "flex-start" }} onClick={() => setSure(true)}>Reset everything</button>}
            </div>
            <div className="panel"><h2 className="h2">About</h2><span className="fgm">A practice clinic with invented patients. It teaches the order of thinking, not medicine to act on, and it makes no clinical claims. {CASES.length} cases, all checked by the same rules. Nothing you do leaves this device, apart from the questions sent to a model when one is configured.</span><span className="fgm" style={{ fontSize: 13 }}>{getState().attempts.length} attempt{getState().attempts.length === 1 ? "" : "s"} saved here.</span></div>
          </section>
        </div>
      </div>
    </>
  );
}
