import { caseById } from "../cases";
import { clockText, testDef } from "../engine/catalogue";
import * as S from "../engine/shift";
import { ambulance, caseArt } from "../art/raw";
import { useEffect } from "react";
import { getState, go, setSettings, setState, useStore } from "../store";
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
  ["M12 6v6l4 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z", "One clock for everyone", "In the bay it runs by itself, a minute every few seconds. With a patient, each thing you do costs a minute for all of them.", "#FFC233"],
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

/** In the bay the clock runs by itself: one shift minute every few seconds. Inside a consultation it only moves when you act. */
const TICK = 4000;

export function ShiftScreen() {
  const shift = useStore((s) => s.shift);
  const live = useStore((s) => s.settings.shiftLive);
  const running = !!shift && !S.finished(shift) && live;
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => { if (!document.hidden) pass(1); }, TICK);
    return () => window.clearInterval(id);
  }, [running]);
  if (!shift) return <Intro />;
  const here = S.here(shift), next = S.nextArrival(shift), mark = S.shiftScore(shift), over = S.finished(shift);
  const coming = shift.patients.filter((p) => p.arriveAt > shift.clock).sort((a, b) => a.arriveAt - b.arriveAt);
  const alert = here.find((p) => S.worse(p)) ?? here.find((p) => !p.encounter && !p.attemptId && caseById(p.caseId)!.urgency === "Critical" && shift.clock - p.arriveAt >= 5);
  const ac = alert ? caseById(alert.caseId)! : undefined;
  const cooking = here.flatMap((p) => (p.attemptId || !p.encounter ? [] : p.encounter.orders.filter((o) => o.read === undefined).map((o) => ({ p, o })))).sort((a, b) => a.o.ready - b.o.ready);
  const before = Math.max(0, ...shift.patients.filter((p) => p.arriveAt <= shift.clock).map((p) => p.arriveAt));
  const onRoad = next ? Math.min(1, Math.max(0.04, (shift.clock - before) / Math.max(1, next.arriveAt - before))) : 1;
  const seen = here.filter((p) => p.encounter || p.attemptId).length;
  const tile = (label: string, value: string, tone = "var(--bg3)", ink = "var(--fg3)") => <div className="col" style={{ gap: 0, padding: "10px 16px", borderRadius: 16, background: tone, color: ink, minWidth: 96 }}><span style={{ fontSize: 12, fontWeight: 700, opacity: 0.8 }}>{label}</span><span className="baloo" style={{ fontWeight: 800, fontSize: 28, lineHeight: 1.1 }}>{value}</span></div>;
  return (
    <>
      <TopBar crumb={`Emergency shift · ${LEVEL[shift.level]}`} />
      <div className="page">
        {/* the state of the whole shift at a glance */}
        <section className="panel" style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 14 }}>
          <div className="col" style={{ gap: 0, padding: "10px 20px", borderRadius: 18, background: "var(--card)", color: "var(--ink)", boxShadow: "0 5px 0 var(--lip)" }}><span className="mono" style={{ fontSize: 11, letterSpacing: ".06em", color: "var(--mut)", display: "flex", alignItems: "center", gap: 6 }}>{running && <span className="tw" aria-hidden="true" style={{ width: 8, height: 8, borderRadius: "50%", background: "#FF5A36", animationDuration: ".7s" }} />}SHIFT CLOCK · {over ? "OVER" : running ? "LIVE" : "PAUSED"}</span><span className="mono" data-testid="clock" style={{ fontSize: 40, lineHeight: 1 }}>{clockText(shift.clock)}</span>
            <span aria-hidden="true" style={{ display: "block", height: 5, marginTop: 6, borderRadius: 999, background: "var(--card2)", overflow: "hidden" }}>{running && <span key={shift.clock} style={{ display: "block", height: "100%", borderRadius: 999, background: "#FF7A59", animation: `tickfill ${TICK}ms linear` }} />}</span></div>
          {tile("In the bay", `${here.length} of ${shift.patients.length}`)}{tile("Seen", String(seen))}{tile("Marked", mark.seen ? `${mark.seen} · avg ${mark.average}` : "0")}
          {mark.lateFor > 0 && tile("Got worse waiting", String(mark.lateFor), "#FF7A59", "#1B1F4A")}
          <div className="col" style={{ flex: "1 1 260px", minWidth: 0, gap: 6 }}>
            <div className="row" style={{ justifyContent: "space-between", gap: 8 }}><span style={{ fontWeight: 700 }}>{over ? "The shift is over" : next ? "Next ambulance" : "No more ambulances"}</span>{next && <span className="mono" style={{ fontSize: 14 }}>{next.arriveAt - shift.clock} min away</span>}</div>
            <div aria-hidden="true" style={{ position: "relative", height: 34, borderRadius: 999, background: "var(--bg3)", overflow: "hidden" }}>
              <div style={{ position: "absolute", inset: "15px 12px auto", borderTop: "3px dashed var(--line)" }} />
              {next && <svg width="46" height="30" viewBox="0 0 46 30" style={{ position: "absolute", top: 2, left: `calc(${onRoad * 100}% - ${onRoad * 46}px)`, transition: "left .6s ease-out" }}><rect x="1" y="6" width="30" height="17" rx="4" fill="#FFFFFF" /><path d="M31 11h8l5 6v6H31z" fill="#FFFFFF" /><rect x="1" y="16" width="43" height="4" fill="#FF7A59" /><rect x="33" y="12" width="6" height="5" rx="1" fill="#9AD7FF" /><rect className="tw" x="12" y="2" width="8" height="5" rx="2" fill="#FF5A36" style={{ animationDuration: ".4s" }} /><path d="M13 9h4v3h3v4h-3v3h-4v-3h-3v-4h3z" fill="#FF5A36" transform="scale(.55) translate(14 8)" /><circle cx="10" cy="24" r="4.500" fill="#1B1F4A" /><circle cx="35" cy="24" r="4.500" fill="#1B1F4A" /></svg>}
            </div>
          </div>
          <div className="row" style={{ gap: 8 }}>{!over && <button className="btn btn-dark" aria-pressed={!live} onClick={() => setSettings({ shiftLive: !live })}>{live ? "Pause the clock" : "Resume the clock"}</button>}{!over && <button className="btn btn-dark" onClick={() => pass(5)}>Let 5 minutes pass</button>}<button className="btn btn-dark" onClick={() => setState({ shift: undefined, current: undefined })}>End the shift</button></div>
        </section>

        {over && (
          <section className="card pop" style={{ display: "flex", flexWrap: "wrap", gap: 20, alignItems: "center", padding: 28 }}>
            <span className="num" style={{ width: 120, height: 120, fontSize: 60 }}>{mark.total}</span>
            <div className="col" style={{ flex: "1 1 320px", gap: 4 }}><span className="eyebrow">The shift is over</span><h1 className="h1">{mark.total >= 75 ? "A strong shift" : mark.total >= 50 ? "A fair shift" : "A hard shift"}</h1><span className="mut" style={{ fontSize: 16 }}>Out of 100: the average of your six marks ({mark.average}){mark.lateFor ? `, less ${5 * mark.lateFor} for ${mark.lateFor} patient${mark.lateFor > 1 ? "s" : ""} who got worse before you reached them` : ", with nobody left waiting too long"}.</span></div>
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
          <main className="main col" style={{ gap: 18, flexBasis: 640 }}>
            <div className="row"><h1 className="h1">Emergency bay</h1><span className="pill dark">{here.length} here · {next ? "more arriving" : "everyone is in"}</span><span className="fgm" style={{ marginLeft: "auto" }}>You choose who to see, and in what order.</span></div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(330px, 100%), 1fr))", gap: "30px 22px", padding: "10px 4px" }}>
              {here.map((p, i) => { const c = caseById(p.caseId)!, art = caseArt[c.id], st = S.status(p, shift.clock), bad = S.worse(p), waited = shift.clock - p.arriveAt, fill = Math.min(1, waited / 30), ringLen = 2 * Math.PI * 30; return (
                <article key={p.caseId} className="pop" style={{ position: "relative", padding: "20px 18px 18px", borderRadius: 28, background: art.bg, color: "#1B1F4A", boxShadow: `0 8px 0 ${art.lip}${bad ? ", 0 0 0 5px #FF5A36" : ""}`, transform: `rotate(${i % 2 ? 0.8 : -0.8}deg)`, display: "flex", flexDirection: "column", gap: 12, opacity: p.attemptId ? 0.9 : 1 }}>
                  {/* top right: the mark once done, or how long they have waited */}
                  {p.attemptId ? <span style={{ position: "absolute", top: -14, right: 14, transform: "rotate(8deg)", display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 76, height: 76, borderRadius: "50%", background: "#1B1F4A", color: "#FFC233", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 30, lineHeight: 0.9, boxShadow: "0 5px 0 #0F1230" }}>{p.total}<span style={{ fontFamily: "var(--dm)", fontSize: 10, color: "#FFF7E8" }}>marked</span></span>
                    : !p.encounter ? <span title={`Waited ${waited} minutes`} style={{ position: "absolute", top: -14, right: 14, width: 76, height: 76, borderRadius: "50%", background: "#FFFFFF", boxShadow: `0 5px 0 ${art.lip}`, display: "grid", placeItems: "center" }}><svg aria-hidden="true" width="76" height="76" viewBox="0 0 76 76" style={{ position: "absolute", inset: 0 }}><circle cx="38" cy="38" r="30" fill="none" stroke="#F1E6CF" strokeWidth="7" /><circle cx="38" cy="38" r="30" fill="none" stroke={fill > 0.6 || bad ? "#FF5A36" : fill > 0.3 ? "#FFC233" : "#5BD6B3"} strokeWidth="7" strokeLinecap="round" strokeDasharray={`${ringLen * fill} ${ringLen}`} transform="rotate(-90 38 38)" /></svg><span className="col" style={{ gap: 0, alignItems: "center", position: "relative" }}><span className="baloo" style={{ fontWeight: 800, fontSize: 22, lineHeight: 1 }}>{waited}</span><span style={{ fontSize: 10, fontWeight: 700 }}>min wait</span></span></span>
                    : null}
                  <div style={{ display: "flex", gap: 12, alignItems: "flex-end" }}>
                    <Art html={art.svg} className={p.attemptId ? undefined : "bob"} style={{ flex: "none", width: 104, height: 116, animationDelay: `${i * 0.2}s` }} />
                    <div className="col" style={{ flex: 1, minWidth: 0, gap: 8, paddingBottom: 6 }}>
                      <div style={{ alignSelf: "flex-start", padding: "8px 12px", borderRadius: "16px 16px 16px 4px", background: "#FFFFFF", fontWeight: 700, fontSize: 15, lineHeight: 1.2, boxShadow: `0 3px 0 ${art.lip}`, marginRight: p.encounter && !p.attemptId ? 0 : 64 }}>{c.complaint}</div>
                      <h2 style={{ margin: 0, fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 32, lineHeight: 0.95 }}>{c.name}<span style={{ fontSize: 20, fontWeight: 700 }}>, {c.age}</span></h2>
                    </div>
                  </div>
                  <div className="row" style={{ gap: 6 }}>
                    <span className="pill" style={{ padding: "4px 11px", background: c.urgency === "Critical" ? "#1B1F4A" : "rgba(255,255,255,.75)", color: c.urgency === "Critical" ? "#FFF7E8" : "#1B1F4A" }}>{c.urgency === "Critical" && <span className="tw" aria-hidden="true" style={{ width: 9, height: 9, borderRadius: "50%", background: "#FF5A36", animationDuration: ".45s" }} />}{c.urgency}</span>
                    <span className="pill" style={{ padding: "4px 11px", background: st === "Results ready" ? "#D5F5EA" : "rgba(255,255,255,.75)", color: st === "Results ready" ? "#0F6B57" : "#1B1F4A" }}>{st}</span>
                    <span className="pill" style={{ padding: "4px 11px", background: bad ? "#FF5A36" : "rgba(255,255,255,.75)", color: "#1B1F4A" }}>{p.attemptId ? `Marked ${p.total}` : bad ? "Worsening" : "Stable"}</span>
                  </div>
                  <div className="row" style={{ gap: 14, fontSize: 13 }}><span>Arrived <b className="mono">{clockText(p.arriveAt)}</b></span><span>{p.encounter ? "Seen" : <>Waited <b className="mono">{waited} min</b></>}</span></div>
                  {p.attemptId ? <a href={`#/debrief/${p.attemptId}`} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 50, borderRadius: 16, background: "rgba(255,255,255,.8)", color: "#1B1F4A", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 20, textDecoration: "none", boxShadow: `0 4px 0 ${art.lip}` }}>Debrief</a>
                    : <button onClick={() => seePatient(p.caseId)} style={{ minHeight: 52, border: 0, borderRadius: 16, background: !p.encounter && c.urgency === "Critical" ? "#FFC233" : "#1B1F4A", color: !p.encounter && c.urgency === "Critical" ? "#1B1F4A" : "#FFF7E8", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 22, boxShadow: `0 5px 0 ${!p.encounter && c.urgency === "Critical" ? "#C98A00" : "#0F1230"}` }}>{p.encounter ? (st === "Decided" ? "Hand over" : "Resume") : c.urgency === "Critical" ? "See now" : "See"}</button>}
                </article>
              ); })}
              {coming.map((p) => (
                <article key={p.caseId} style={{ padding: 18, borderRadius: 28, border: "3px dashed var(--line)", color: "var(--fgm)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 200, textAlign: "center" }}>
                  <svg aria-hidden="true" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="24" r="13" fill="var(--bg3)" /><path d="M8 62c1-16 11-24 24-24s23 8 24 24z" fill="var(--bg3)" /></svg>
                  <span className="baloo" style={{ fontWeight: 700, fontSize: 20, color: "var(--fg)" }}>On the way</span>
                  <span>Arrives at <b className="mono">{clockText(p.arriveAt)}</b>, in {p.arriveAt - shift.clock} min</span>
                </article>
              ))}
            </div>
          </main>
          <aside className="side col" style={{ gap: 22, flexBasis: 320 }}>
            <section className="panel">
              <h2 className="h2">Results coming back</h2>
              {cooking.length === 0 && <span className="fgm">Nothing on order yet. Tests you order for one patient keep cooking while you see another.</span>}
              {cooking.map(({ p, o }) => { const c = caseById(p.caseId)!; const ready = o.ready <= shift.clock, done = ready ? 1 : (shift.clock - o.at) / Math.max(1, o.ready - o.at); return (
                <button key={p.caseId + o.test} onClick={() => seePatient(p.caseId)} style={{ display: "flex", flexDirection: "column", gap: 8, padding: "12px 14px", border: 0, borderRadius: 16, textAlign: "left", background: ready ? "#5BD6B3" : "var(--bg3)", color: ready ? "#1B1F4A" : "var(--fg3)", boxShadow: `0 4px 0 ${ready ? "#2B9C7C" : "var(--bg3lip)"}` }}>
                  <span style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", fontWeight: 700 }}><span>{testDef(o.test)!.name} · {c.name}</span>{ready ? <span className="pill ok">Ready</span> : <span className="mono" style={{ whiteSpace: "nowrap" }}>{o.ready - shift.clock} min</span>}</span>
                  <span aria-hidden="true" style={{ height: 8, borderRadius: 999, background: ready ? "rgba(27,31,74,.2)" : "var(--bg2)" }}><span style={{ display: "block", height: "100%", width: `${Math.round(done * 100)}%`, borderRadius: 999, background: ready ? "#1B1F4A" : "#FFC233", transition: "width .5s" }} /></span>
                </button>
              ); })}
            </section>
            <section className="panel" style={{ gap: 6 }}><h2 className="h2">Shift so far</h2><span className="fgm">{mark.seen} of {shift.patients.length} patients marked{mark.seen ? ` · average ${mark.average}` : ""}{mark.lateFor ? ` · ${mark.lateFor} got worse while waiting` : ""}</span><span className="fgm" style={{ fontSize: 13 }}>See the sickest first. Each patient who gets worse before you reach them costs 5 marks.</span></section>
          </aside>
        </div>
      </div>
    </>
  );
}
