import { Suspense, lazy, useMemo, useRef, useState, type CSSProperties } from "react";
import { CASES, caseById } from "../cases";
import { VITAL_ROWS, vitalAbnormal, vitalText } from "../engine/catalogue";
import { start } from "../engine/encounter";
import type { CaseFile, Level, Specialty } from "../engine/types";
import { caseArt, casesScene, clinicMap, startBg } from "../art/raw";
import { bestScore, getState, go, setSettings, setState, useStore } from "../store";
import { Art } from "../ui/Art";
import { Avatar, Empty, NAME, PatientStrip, TopBar, TourCard } from "../ui/chrome";

const Clinic3D = lazy(() => import("../ui/Clinic3D"));

export function beginCase(c: CaseFile): void {
  const s = getState().settings;
  setState({ current: start(c, s.level, s.timing, `${c.id}-${Date.now().toString(36)}`, Date.now()), shift: undefined, log: [] });
  go("play/ask");
}
export const caseOfTheDay = () => CASES[Math.floor(Date.now() / 86_400_000) % CASES.length];
const DOTS: Record<string, number> = { Starter: 1, Easy: 2, Medium: 3, Hard: 3 };
const pill: CSSProperties = { padding: "6px 16px", fontSize: 14 };

export function Start() {
  const tourDone = useStore((s) => s.settings.tourDone);
  const link: CSSProperties = { display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 14px", fontWeight: 700, textDecoration: "none", color: "var(--fg)" };
  return (
    <div style={{ position: "relative", minHeight: "100vh", overflow: "hidden", display: "flex", flexDirection: "column", fontSize: 16 }}>
      <Art html={startBg} style={{ position: "absolute", inset: 0 }} />
      <div style={{ position: "relative", display: "flex", justifyContent: "flex-end", gap: 4, padding: "16px 28px" }}>
        <a href="#/cases" style={link}>Case list</a><a href="#/profile" style={link}>Profile</a><a href="#/settings" style={link}>Settings</a>
      </div>
      <div style={{ position: "relative", display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 18, padding: "24px 24px 0" }}>
        <span className="pill dark" style={pill}>A clinic you can walk around · every patient is invented</span>
        <h1 style={{ margin: 0, fontFamily: "var(--baloo)", fontWeight: 800, fontSize: "clamp(64px, 12vw, 112px)", lineHeight: 0.95, color: "var(--fg)", textShadow: "0 8px 0 var(--lip)" }}>{NAME}</h1>
        <p style={{ margin: 0, maxWidth: 640, fontSize: 22, fontWeight: 500, textWrap: "balance" }}>You play the doctor. Meet a patient, find out what is wrong, decide what to do, and get marked on how you did.</p>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 16, paddingTop: 8 }}>
          <a className="btn btn-primary bob" href="#/clinic" style={{ minHeight: 68, padding: "0 36px", borderRadius: 22, fontWeight: 800, fontSize: 28, boxShadow: "0 7px 0 #C98A00" }}>Walk into the clinic →</a>
          <a className="btn btn-primary" href={`#/brief/${CASES[0].id}`} style={{ minHeight: 68, padding: "0 28px", borderRadius: 22, fontSize: 24, background: "var(--card)", color: "var(--ink)", boxShadow: "0 7px 0 var(--lip)" }}>Go straight to the first patient</a>
        </div>
        <span className="fgm" style={{ fontSize: 14 }}>This is practice. It makes no clinical claims.</span>
      </div>
      {!tourDone && (
        <div style={{ position: "relative", marginTop: "auto", padding: "14px 28px 18px", display: "flex", flexWrap: "wrap", gap: 12, alignItems: "center", background: "var(--bg2)" }}>
          <span className="baloo" style={{ fontWeight: 700, fontSize: 18 }}>First time? The tour explains each step once</span>
          {["Enter the clinic", "Go to a patient", "Read the brief", "Ask, examine, test", "Decide", "Close", "Debrief"].map((t, i) => <span key={t} className="pill dark" style={{ fontSize: 14 }}>{i + 1} {t}</span>)}
          <button className="btn btn-dark" style={{ marginLeft: "auto" }} onClick={() => setSettings({ tourDone: true })}>Skip the tour</button>
        </div>
      )}
    </div>
  );
}

// Where each patient waits on the clinic floor, in floor squares.
const SPOTS: [string, number, number, string][] = [["ramesh", 2.2, 1.9, "Heart room"], ["meera", 5.6, 2.2, "Lungs room"], ["lakshmi", 7.2, 2.2, "Lungs room"], ["arjun", 10.2, 2.0, "Abdomen room"], ["kabir", 14.2, 2.0, "Hormones room"], ["savitri", 8.2, 10.2, "Nerves room"]];
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const LEVELS: [Level, string][] = [["study", "Study"], ["exam", "Exam"], ["hard", "Hard"]];

export function Clinic() {
  const level = useStore((s) => s.settings.level);
  const [pos, setPos] = useState({ gx: 3.2, gy: 5.4 });
  const [drag, setDrag] = useState(false);
  const [no3d, setNo3d] = useState(false);
  const theme = useStore((s) => s.settings.theme);
  const spots = useMemo(() => SPOTS.map(([id, gx, gy]) => ({ c: caseById(id)!, gx, gy })), []);
  const box = useRef<HTMLDivElement>(null);
  const at = (ev: React.PointerEvent) => {
    const r = box.current!.querySelector("svg")!.getBoundingClientRect();
    const sx = -580 + ((ev.clientX - r.left) / r.width) * 1320, sy = -150 + ((ev.clientY - r.top) / r.height) * 850;
    setPos({ gx: clamp((sx / 44 + sy / 22) / 2, 0.4, 15.6), gy: clamp((sy / 22 - sx / 44) / 2, 0.6, 11.6) });
  };
  const move = (ax: number, ay: number) => setPos((p) => ({ gx: clamp(p.gx + ax, 0.4, 15.6), gy: clamp(p.gy + ay, 0.6, 11.6) }));
  const near = [...SPOTS].sort((a, b) => (a[1] - pos.gx) ** 2 + (a[2] - pos.gy) ** 2 - ((b[1] - pos.gx) ** 2 + (b[2] - pos.gy) ** 2))[0];
  const c = caseById(near[0])!;
  const fx = clamp(pos.gx - 1.1, 0.4, 15.6), fy = clamp(pos.gy + 0.9, 0.6, 11.6);
  const vars = { "--dx": `${(pos.gx - pos.gy) * 44}px`, "--dy": `${(pos.gx + pos.gy) * 22}px`, "--mx": `${(fx - fy) * 44}px`, "--my": `${(fx + fy) * 22}px`, "--tr": drag ? "none" : "transform .3s ease-out" } as CSSProperties;
  // The flat drawing is what shows while the 3D clinic loads, and on a device that cannot draw 3D.
  const flat = (
            <div ref={box} style={{ ...vars, touchAction: "none", cursor: drag ? "grabbing" : "grab" }}
              onPointerDown={(ev) => { (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId); setDrag(true); at(ev); }}
              onPointerMove={(ev) => { if (drag) at(ev); }} onPointerUp={() => setDrag(false)} onPointerCancel={() => setDrag(false)}>
              <Art html={clinicMap.replace('style="display: block; width: 100%; height: auto; touch-action: none; cursor: grab"', 'style="display:block;width:100%;height:auto"')} style={{ display: "block", width: "100%" }} label="The clinic seen from above at an angle: consulting rooms, a corridor, reception and the emergency bay, with patients waiting" />
            </div>
  );
  const arrow = (label: string, area: string, d: string, ax: number, ay: number) => <button aria-label={label} onClick={() => move(ax, ay)} style={{ gridArea: area, width: 52, height: 52, border: 0, borderRadius: 14, background: "var(--card)", color: "var(--ink)", boxShadow: "0 4px 0 var(--lip)", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></button>;
  return (
    <>
      <TopBar crumb={`Clinic mode · ${LEVELS.find((l) => l[0] === level)![1]}`} />
      <div className="page">
        <div className="cols">
          <div style={{ position: "relative", flex: "999 1 700px", minWidth: 0 }}>
            {no3d ? flat : <Suspense fallback={flat}><Clinic3D spots={spots} pos={pos} near={c.id} day={theme === "day"} onMove={(gx, gy) => setPos({ gx: clamp(gx, 0.4, 15.6), gy: clamp(gy, 0.6, 11.6) })} onFail={() => setNo3d(true)} /></Suspense>}
            <div style={{ position: "absolute", left: 0, top: 0, maxWidth: 300 }}><TourCard step={2} /></div>
            <div style={{ position: "absolute", left: 0, bottom: 0, display: "grid", gridTemplateAreas: "'. u .' 'l d r'", gap: 6 }}>
              {arrow("Walk up", "u", "M12 19V5M5 12l7-7 7 7", 0, -1)}{arrow("Walk left", "l", "M19 12H5M12 5l-7 7 7 7", -1, 0)}{arrow("Walk down", "d", "M12 5v14M5 12l7 7 7-7", 0, 1)}{arrow("Walk right", "r", "M5 12h14M12 5l7 7-7 7", 1, 0)}
            </div>
            <a className="btn btn-dark" href="#/cases" style={{ position: "absolute", right: 0, bottom: 0 }}>Open the case list</a>
          </div>
          <aside className="side col" style={{ gap: 22, flexBasis: 320 }}>
            <section className="card col pop" key={c.id}>
              <div style={{ display: "flex", gap: 14, alignItems: "flex-end" }}><Avatar c={c} bob />
                <div className="col" style={{ gap: 4, minWidth: 0 }}><span className="eyebrow">Nearest · {near[3]}</span><h1 className="h1" style={{ fontSize: 30 }}>{c.name}, {c.age}</h1></div></div>
              <div className="row"><span className="pill soft">{c.complaint}</span><span className={`pill ${c.urgency === "Critical" ? "abn" : "soft"}`}>{c.urgency}</span></div>
              <a className="btn btn-primary" href={`#/brief/${c.id}`}>Go to this patient →</a>
              <span className="mut" style={{ fontSize: 13 }}>Drag to turn the clinic and scroll to zoom. Click the floor or a patient to walk there, or use the arrows. Everyone here is also in the case list.</span>
            </section>
            <section className="panel">
              <h2 className="h2">How do you want to play?</h2>
              <div role="group" aria-label="Mode" className="row" style={{ gap: 8 }}><button className="btn btn-dark" aria-pressed="true">Clinic · one patient</button><a className="btn btn-dark" href="#/shift">Emergency shift</a></div>
              <div role="group" aria-label="Level" className="row" style={{ gap: 8 }}>{LEVELS.map(([id, label]) => <button key={id} className="btn btn-dark" aria-pressed={level === id} onClick={() => setSettings({ level: id })}>{label}</button>)}</div>
              <span className="fgm" style={{ fontSize: 14 }}>Study gives suggested questions, hints and explanations. Exam has no suggestions or hints. Hard is the same, and the patient is not in a hurry to help.</span>
            </section>
          </aside>
        </div>
      </div>
    </>
  );
}

const SPECIALTIES: Specialty[] = ["Heart", "Lungs", "Abdomen", "Hormones", "Nervous system"];
export function Cases() {
  const attempts = useStore((s) => s.attempts);
  const [spec, setSpec] = useState<Specialty | "All">("All");
  const [fresh, setFresh] = useState(false);
  const [easy, setEasy] = useState(false);
  let list = CASES.filter((c) => (spec === "All" || c.specialty === spec) && (!fresh || bestScore(attempts, c.id) === undefined));
  if (easy) list = [...list].sort((a, b) => DOTS[a.difficulty] - DOTS[b.difficulty]);
  const day = caseOfTheDay();
  return (
    <>
      <TopBar crumb="Case list" />
      <div className="page">
        <div style={{ display: "flex", flexWrap: "wrap", gap: "12px 28px", alignItems: "center" }}>
          <div className="col" style={{ flex: "1 1 380px", minWidth: 0 }}>
            <h1 className="h1" style={{ fontSize: 56 }}>Pick a patient</h1>
            <span className="fgm" style={{ fontSize: 17 }}>The same six patients as in the clinic. You never see the diagnosis here.</span>
            <div className="row"><a className="btn btn-primary" href={`#/brief/${day.id}`}>Case of the day →</a><a className="btn btn-dark" href="#/clinic">Walk there instead</a></div>
          </div>
          <Art html={casesScene.replace(/style="[^"]*"/, 'style="display:block;width:100%;height:100%"')} label="Six patients waiting on beds in a row, with the clinic mascot walking past them" style={{ flex: "1 1 520px", minWidth: 0, maxWidth: 760, maxHeight: 430 }} />
        </div>
        <div className="row">
          <span className="fgm" style={{ fontWeight: 700 }}>Specialty</span>
          {(["All", ...SPECIALTIES] as const).map((s) => <button key={s} className="btn btn-dark" aria-pressed={spec === s} onClick={() => setSpec(s)}>{s}</button>)}
          <span className="fgm" style={{ fontWeight: 700, marginLeft: 12 }}>Show</span>
          <button className="btn btn-dark" aria-pressed={fresh} onClick={() => setFresh(!fresh)}>Not attempted</button>
          <button className="btn btn-dark" aria-pressed={easy} onClick={() => setEasy(!easy)}>Easy first</button>
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "34px 26px", padding: "14px 6px 6px" }}>
          {list.length === 0 && <span className="fgm">No patient matches those filters.</span>}
          {list.map((c, i) => { const art = caseArt[c.id]; const best = bestScore(attempts, c.id); return (
            <article key={c.id} style={{ position: "relative", flex: "1 1 380px", minWidth: 0, maxWidth: 560, padding: "24px 22px 22px", borderRadius: 30, background: art.bg, color: "#1B1F4A", boxShadow: `0 9px 0 ${art.lip}`, transform: `rotate(${art.tilt}deg)`, display: "flex", flexDirection: "column", gap: 14 }}>
              {best !== undefined
                ? <span style={{ position: "absolute", top: -14, right: 18, transform: "rotate(9deg)", display: "inline-flex", flexDirection: "column", alignItems: "center", justifyContent: "center", width: 84, height: 84, borderRadius: "50%", background: "#1B1F4A", color: "#FFC233", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 34, lineHeight: 0.9, boxShadow: "0 5px 0 #0F1230" }}>{best}<span style={{ fontFamily: "var(--dm)", fontSize: 11, color: "#FFF7E8" }}>best score</span></span>
                : <span style={{ position: "absolute", top: -12, right: 18, transform: "rotate(9deg)", padding: "6px 16px", borderRadius: 999, background: "#FFFFFF", color: "#1B1F4A", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 18, boxShadow: `0 4px 0 ${art.lip}` }}>NEW</span>}
              <div style={{ display: "flex", gap: 14, alignItems: "flex-end" }}>
                <Art html={art.svg} className="bob" style={{ flex: "none", width: 150, height: 168, animationDelay: `${i * 0.17}s` }} />
                <div className="col" style={{ flex: 1, minWidth: 0, gap: 10, paddingBottom: 8 }}>
                  <div style={{ alignSelf: "flex-start", padding: "10px 14px", borderRadius: "18px 18px 18px 4px", background: "#FFFFFF", fontWeight: 700, fontSize: 17, lineHeight: 1.2, boxShadow: `0 4px 0 ${art.lip}` }}>{c.complaint}</div>
                  <h2 style={{ margin: 0, fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 40, lineHeight: 0.95 }}>{c.name}<span style={{ fontSize: 24, fontWeight: 700 }}>, {c.age}</span></h2>
                </div>
              </div>
              <div className="row" style={{ gap: 8 }}>
                <span className="pill" style={{ padding: "5px 12px", background: c.urgency === "Critical" ? "#1B1F4A" : "rgba(255,255,255,.7)", color: c.urgency === "Critical" ? "#FFF7E8" : "#1B1F4A" }}>{c.urgency === "Critical" && <span className="tw" aria-hidden="true" style={{ width: 10, height: 10, borderRadius: "50%", background: "#FF5A36", animationDuration: ".45s" }} />}{c.urgency}</span>
                <span className="pill" style={{ padding: "5px 12px", background: "rgba(255,255,255,.7)" }}>{c.specialty}</span>
                <span className="pill" style={{ padding: "5px 12px", background: "rgba(255,255,255,.7)", gap: 5 }}>{c.difficulty} {[1, 2, 3].map((n) => <span key={n} aria-hidden="true" style={{ width: 12, height: 12, borderRadius: "50%", background: n <= DOTS[c.difficulty] ? "#1B1F4A" : "rgba(27,31,74,.2)" }} />)}</span>
              </div>
              <a href={`#/brief/${c.id}`} style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: 56, borderRadius: 18, background: "#1B1F4A", color: "#FFF7E8", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 24, textDecoration: "none", boxShadow: "0 5px 0 #0F1230" }}>{best !== undefined ? "Play again →" : `See ${c.name} →`}</a>
            </article>
          ); })}
        </div>
        <div className="row" style={{ alignItems: "stretch" }}>
          <div className="panel" style={{ flex: "1 1 320px", gap: 6 }}><h2 className="h2">Six core cases</h2><span className="fgm">Textbook presentations, written by hand and checked by the same rules a new case must pass. They have not been reviewed by a doctor.</span></div>
          <div className="panel" style={{ flex: "1 1 320px", gap: 6 }}><h2 className="h2">Every patient is invented</h2><span className="fgm">Names, stories and results are made up for practice. Nothing here is advice about a real person.</span></div>
        </div>
      </div>
    </>
  );
}

export function Brief({ id }: { id: string }) {
  const c = caseById(id);
  const current = useStore((s) => s.current);
  const level = useStore((s) => s.settings.level);
  if (!c) return <><TopBar crumb="Case list" /><Empty title="That patient is not here" text="The link does not match any case." to="cases" cta="See the case list" /></>;
  const other = current && !current.done ? caseById(current.caseId) : undefined;
  return (
    <>
      <TopBar crumb={`Clinic mode · ${LEVELS.find((l) => l[0] === level)![1]}`} clock={0} />
      <div className="page">
        <PatientStrip c={c} />
        <div className="cols">
          <main className="main card col pop" style={{ flexBasis: 640, padding: 30, gap: 18 }}>
            <span className="eyebrow" style={{ fontSize: 13 }}>Opening brief · what you know on arrival</span>
            <h1 className="h1" style={{ fontSize: 52 }}>{c.name}, {c.age}, {c.sex}</h1>
            <div className="row"><span className={`pill ${c.urgency === "Critical" ? "abn" : "soft"}`} style={{ fontSize: 15 }}>Urgency · {c.urgency}</span><span className="pill soft" style={{ fontSize: 15 }}>{c.arrival}</span></div>
            <p style={{ margin: 0, fontFamily: "var(--baloo)", fontWeight: 700, fontSize: 34, lineHeight: 1.15 }}>“{c.quote}”</p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              {VITAL_ROWS.map((r) => <div key={r.key} className="col" style={{ flex: "1 1 150px", padding: 16, borderRadius: 18, background: "var(--mon)", color: "var(--monfg)", boxShadow: "0 4px 0 var(--lip)", gap: 2 }}><span style={{ fontSize: 13, color: "var(--monmut)" }}>{r.long}</span><span className="mono" style={{ fontSize: 34, lineHeight: 1.1, color: vitalAbnormal(r.key, c.vitals) ? "var(--monabn)" : "var(--monok)" }}>{vitalText(r.key, c.vitals)}</span><span style={{ fontSize: 13, color: "var(--monmut)" }}>{r.unit}</span></div>)}
            </div>
            <div className="row"><button className="btn btn-primary" style={{ minHeight: 64, fontSize: 26, padding: "0 34px" }} onClick={() => beginCase(c)}>Start the consultation →</button><span className="mut">The case clock starts when you do.</span></div>
            {other && <span className="pill abn" style={{ alignSelf: "flex-start" }}>Starting here ends your unfinished consultation with {other.name}. <a href="#/play/ask">Go back to {other.name}</a></span>}
          </main>
          <aside className="side col" style={{ gap: 22, flexBasis: 300 }}>
            <TourCard step={3} />
            <section className="panel"><h2 className="h2">What happens next</h2><span className="fgm">Ask questions, examine {c.sex === "male" ? "him" : "her"} and order tests, in any order and as often as you need. Then commit to a diagnosis, a treatment and where {c.sex === "male" ? "he" : "she"} goes.</span></section>
          </aside>
        </div>
      </div>
    </>
  );
}
