import { caseById } from "../cases";
import { clockText, testDef } from "../engine/catalogue";
import * as S from "../engine/shift";
import { ambulance } from "../art/raw";
import { getState, go, setState, useStore } from "../store";
import { Art } from "../ui/Art";
import { Mascot, Portrait, TopBar } from "../ui/chrome";

const LEVEL = { study: "Study", exam: "Exam", hard: "Hard" } as const;

function begin(): void {
  const s = getState().settings;
  setState({ shift: S.startShift(s.level, s.timing, `shift-${Date.now().toString(36)}`), current: undefined, log: [] });
}
function seePatient(caseId: string): void {
  const shift = getState().shift;
  const r = shift && S.see(shift, caseId, `${caseId}-${Date.now().toString(36)}`, Date.now());
  if (!r) return;
  setState({ shift: r.shift, current: r.encounter });
  go(r.encounter.decision ? "close" : "play/ask");
}
const pass = (min: number) => setState((s) => (s.shift ? { shift: S.advance(s.shift, s.shift.clock + min) } : {}));

const RULES: [string, string, string, string][] = [
  ["M12 6v6l4 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "One clock for everyone", "Every minute you spend with one patient passes for all of them.", "#FFC233"],
  ["M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8", "Tests keep cooking", "Order a test, walk away, and the result is waiting when you come back.", "#5BD6B3"],
  ["M12 3l10 18H2zM12 10v5M12 18v.500", "Waiting costs marks", "Leave someone too long and they get worse. You lose 5 marks for each.", "#FF9B80"],
];

/** Before a shift: what it is, who is coming and when, and how it is marked. */
function Intro() {
  const level = useStore((s) => s.settings.level);
  const open = useStore((s) => (s.current && !s.current.done ? caseById(s.current.caseId)?.name : undefined));
  const last = S.ARRIVALS[S.ARRIVALS.length - 1][1];
  return (
    <>
      <TopBar crumb="Emergency shift" />
      <div className="page">
        <div className="cols stretch">
          <section className="card col pop" style={{ flex: "999 1 560px", minWidth: 0, padding: 34, gap: 16, justifyContent: "center" }}>
            <span className="eyebrow">A whole emergency bay · {LEVEL[level]} level</span>
            <div style={{ display: "flex", gap: 16, alignItems: "center" }}><Mascot size={64} /><h1 className="h1" style={{ fontSize: "clamp(44px, 6vw, 76px)" }}>Emergency shift</h1></div>
            <p style={{ margin: 0, fontSize: 22, fontWeight: 500, maxWidth: 640 }}>Six patients, one clock. They arrive over the first {last} minutes, and you choose who to see and in what order.</p>
            <div className="row" style={{ marginTop: 6 }}>
              <button className="btn btn-primary big" style={{ minHeight: 72, fontSize: 28, padding: "0 40px" }} onClick={begin}>Start the shift →</button>
              <a className="btn btn-soft" href="#/settings" style={{ minHeight: 52 }}>Change level or test timing</a>
            </div>
            {open && <span className="pill abn" style={{ alignSelf: "flex-start" }}>Starting a shift ends your open consultation with {open}.</span>}
          </section>
          <section className="panel" style={{ flex: "1 1 380px", minWidth: 0, gap: 14 }}>
            <div className="row" style={{ justifyContent: "space-between" }}><h2 className="h2">Who is coming in</h2><span className="fgm" style={{ fontSize: 14 }}>by the shift clock</span></div>
            <div style={{ position: "relative", height: 10, borderRadius: 999, background: "var(--bg3)", margin: "34px 22px 6px" }} aria-hidden="true">
              {S.ARRIVALS.map(([id, at]) => { const c = caseById(id)!; return (
                <div key={id} style={{ position: "absolute", left: `${(at / last) * 100}%`, top: -40, transform: "translateX(-50%)", display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
                  <Portrait c={c} size={38} /><span style={{ width: 4, height: 14, borderRadius: 2, background: c.urgency === "Critical" ? "#FF7A59" : "#FFC233" }} />
                </div>
              ); })}
            </div>
            <div className="col" style={{ gap: 6 }}>
              {S.ARRIVALS.map(([id, at]) => { const c = caseById(id)!; return (
                <div key={id} className="row" style={{ gap: 10, padding: "6px 10px", borderRadius: 12, background: "var(--bg3)", color: "var(--fg3)" }}>
                  <span className="mono" style={{ fontSize: 14, minWidth: 46 }}>{clockText(at)}</span><Portrait c={c} size={34} />
                  <span style={{ fontWeight: 700, flex: 1 }}>{c.name}, {c.age}</span><span className={`pill ${c.urgency === "Critical" ? "abn" : "soft"}`}>{c.urgency}</span>
                </div>
              ); })}
            </div>
            <span className="fgm" style={{ fontSize: 13 }}>You are told how urgent each one looks at the door, and nothing else.</span>
          </section>
        </div>
        <div className="cols stretch">
          {RULES.map(([d, title, text, color]) => (
            <section key={title} className="panel" style={{ flex: "1 1 300px", minWidth: 0, flexDirection: "row", alignItems: "center", gap: 16 }}>
              <span style={{ flex: "none", width: 64, height: 64, borderRadius: 20, background: color, display: "inline-flex", alignItems: "center", justifyContent: "center", boxShadow: "0 4px 0 var(--lip)" }}><svg aria-hidden="true" width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#1B1F4A" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></span>
              <div className="col" style={{ gap: 4 }}><h2 className="h2" style={{ fontSize: 22 }}>{title}</h2><span className="fgm">{text}</span></div>
            </section>
          ))}
        </div>
        <section className="panel" style={{ position: "relative", overflow: "hidden", minHeight: 150, gap: 6 }}>
          <h2 className="h2">How a shift is marked</h2>
          <span className="fgm" style={{ maxWidth: 760 }}>Each patient is marked exactly as in a single case. Your shift mark is the average of the six, less 5 for every patient who got worse in the waiting area before you reached them. See the sickest first.</span>
          <Art html={ambulance.replace(/style="[^"]*"/, 'style="display:block;width:100%;height:100%"')} className="drive" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 56 }} />
        </section>
      </div>
    </>
  );
}

export function ShiftScreen() {
  const shift = useStore((s) => s.shift);
  if (!shift) return <Intro />;
  const here = S.here(shift), next = S.nextArrival(shift), mark = S.shiftScore(shift), over = S.finished(shift);
  const alert = here.find((p) => S.worse(p)) ?? here.find((p) => !p.encounter && !p.attemptId && caseById(p.caseId)!.urgency === "Critical" && shift.clock - p.arriveAt >= 5);
  const ac = alert ? caseById(alert.caseId)! : undefined;
  const cooking = here.flatMap((p) => (p.attemptId || !p.encounter ? [] : p.encounter.orders.filter((o) => o.read === undefined).map((o) => ({ p, o })))).sort((a, b) => a.o.ready - b.o.ready);
  return (
    <>
      <TopBar crumb={`Emergency shift · ${LEVEL[shift.level]}`} clock={shift.clock} />
      <div className="page">
        {over && (
          <section className="card pop col" style={{ gap: 10 }}>
            <span className="eyebrow">The shift is over</span>
            <div className="row" style={{ alignItems: "baseline" }}><span className="baloo" style={{ fontWeight: 800, fontSize: 72, lineHeight: 1 }}>{mark.total}</span><span className="mut">out of 100 · the average of your six marks ({mark.average}){mark.lateFor ? `, less ${5 * mark.lateFor} for ${mark.lateFor} patient${mark.lateFor > 1 ? "s" : ""} who got worse before you reached them` : ", with nobody left waiting too long"}</span></div>
            <div className="row"><button className="btn btn-primary" onClick={begin}>Start a new shift →</button><a className="btn btn-soft" href="#/profile">See your profile</a></div>
          </section>
        )}
        {!over && alert && ac && (
          <div className="pop row" role="alert" style={{ padding: "14px 20px", borderRadius: 20, background: "#FF7A59", color: "#1B1F4A", boxShadow: "0 6px 0 #A83C20" }}>
            <svg aria-hidden="true" className="beat" width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#1B1F4A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l10 18H2zM12 10v5M12 18v.5" /></svg>
            <span className="baloo" style={{ fontWeight: 800, fontSize: 24, lineHeight: 1.1 }}>{S.worse(alert) ? `${ac.name} is getting worse` : `${ac.name} is still waiting`}</span>
            <span style={{ fontWeight: 500 }}>{ac.urgency}{alert.encounter ? ", and the step that matters most has not been done." : `, and not seen for ${shift.clock - alert.arriveAt} minutes.`} Patients left waiting lose you marks.</span>
            <button className="btn btn-soft" style={{ marginLeft: "auto", background: "#1B1F4A", color: "#FFF7E8", boxShadow: "0 3px 0 #0F1230" }} onClick={() => seePatient(alert.caseId)}>See {ac.name} now</button>
          </div>
        )}
        <div className="cols">
          <main className="main col" style={{ gap: 16, flexBasis: 640 }}>
            <div className="row"><h1 className="h1">Emergency bay</h1><span className="pill dark">{here.length} here · {next ? "more arriving" : "everyone is in"}</span><span className="fgm" style={{ marginLeft: "auto" }}>You choose who to see, and in what order.</span></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(360px, 100%), 1fr))", gap: 16 }}>
              {here.map((p) => { const c = caseById(p.caseId)!; const st = S.status(p, shift.clock); const bad = S.worse(p); return (
                <article key={p.caseId} className="card col" style={{ padding: 18, gap: 10, outline: bad ? "4px solid #FF7A59" : undefined, opacity: p.attemptId ? 0.82 : 1 }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "center" }}><Portrait c={c} />
                    <div className="col" style={{ gap: 0, minWidth: 0 }}><span className="baloo" style={{ fontWeight: 700, fontSize: 22, lineHeight: 1.1 }}>{c.name}, {c.age}</span><span className="mut">{c.complaint}</span></div>
                    <span className={`pill ${c.urgency === "Critical" ? "abn" : "soft"}`} style={{ marginLeft: "auto" }}>{c.urgency}</span></div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, fontSize: 13 }}>
                    <div className="col" style={{ gap: 0 }}><span className="mut">Arrived</span><span className="mono" style={{ fontSize: 15 }}>{clockText(p.arriveAt)}</span></div>
                    <div className="col" style={{ gap: 0 }}><span className="mut">Waited</span><span className="mono" style={{ fontSize: 15 }}>{p.encounter ? "Seen" : `${shift.clock - p.arriveAt} min`}</span></div>
                    <div className="col" style={{ gap: 0 }}><span className="mut">State</span><span style={{ fontWeight: 700, fontSize: 15 }}>{p.attemptId ? `Marked ${p.total}` : bad ? "Worsening" : "Stable"}</span></div>
                  </div>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span className={`pill ${st === "Results ready" ? "ok" : "soft"}`}>{st}</span>
                    {p.attemptId ? <a className="btn btn-soft" href={`#/debrief/${p.attemptId}`}>Debrief</a>
                      : <button className="btn btn-soft" style={!p.encounter && c.urgency === "Critical" ? { background: "#FFC233", boxShadow: "0 3px 0 #C98A00" } : undefined} onClick={() => seePatient(p.caseId)}>{p.encounter ? (st === "Decided" ? "Hand over" : "Resume") : c.urgency === "Critical" ? "See now" : "See"}</button>}
                  </div>
                </article>
              ); })}
            </div>
          </main>
          <aside className="side col" style={{ gap: 22, flexBasis: 320 }}>
            <section className="panel">
              <h2 className="h2">Results coming back</h2>
              {cooking.length === 0 && <span className="fgm">Nothing on order.</span>}
              {cooking.map(({ p, o }) => { const c = caseById(p.caseId)!; const ready = o.ready <= shift.clock; return (
                <button key={p.caseId + o.test} className="btn btn-dark" style={{ justifyContent: "space-between", minHeight: 56, boxShadow: ready ? undefined : "none" }} onClick={() => seePatient(p.caseId)}><span style={{ textAlign: "left" }}>{testDef(o.test)!.name} · {c.name}</span>{ready ? <span className="pill ok">Ready</span> : <span className="mono">{o.ready - shift.clock} min</span>}</button>
              ); })}
              <span className="fgm" style={{ fontSize: 14 }}>One clock runs for everyone. Tests keep cooking while you are with another patient.</span>
            </section>
            {!over && (
              <section className="panel" style={{ position: "relative", overflow: "hidden", minHeight: 170, gap: 6 }}>
                <h2 className="h2">{next ? "Next ambulance" : "No more ambulances"}</h2>
                <span className="fgm">{next ? `Another patient arrives in ${next.arriveAt - shift.clock} minute${next.arriveAt - shift.clock === 1 ? "" : "s"}.` : "Everyone for this shift is here."}</span>
                <button className="btn btn-dark" style={{ alignSelf: "flex-start", position: "relative", zIndex: 1 }} onClick={() => pass(5)}>Let 5 minutes pass</button>
                {next && <Art html={ambulance.replace(/style="[^"]*"/, 'style="display:block;width:100%;height:100%"')} className="drive" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 56 }} />}
              </section>
            )}
            <section className="panel" style={{ gap: 6 }}><h2 className="h2">Shift so far</h2><span className="fgm">{mark.seen} of {shift.patients.length} patients marked{mark.seen ? ` · average ${mark.average}` : ""}{mark.lateFor ? ` · ${mark.lateFor} got worse while waiting` : ""}</span><button className="btn btn-dark" style={{ alignSelf: "flex-start" }} onClick={() => setState({ shift: undefined, current: undefined })}>End the shift</button></section>
          </aside>
        </div>
      </div>
    </>
  );
}
