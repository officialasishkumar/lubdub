import { Suspense, lazy, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import type { CaseFile, Encounter } from "../engine/types";
import { VITAL_ROWS, clockText, vitalFlag, vitalText } from "../engine/catalogue";
import { currentVitals } from "../engine/encounter";
import { caseArt, mascot } from "../art/raw";
import { go, setSettings, useRoute, useStore } from "../store";
import { Art } from "./Art";
import { narrate, onTalker, talkerNow } from "./speech";

const Scene3D = lazy(() => import("./Scene3D"));

export const NAME = "LubDub";
export const Logo = ({ size = 36 }: { size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 36 36"><circle cx="18" cy="18" r="18" fill="#FFC233" /><path d="M5 20h6l2.5-7 4 12 2.5-5h11" fill="none" stroke="#1B1F4A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const NAV: [string, string][] = [["town", "Town"], ["clinic", "Clinic"], ["cases", "Cases"], ["shift", "Shift"], ["profile", "Profile"], ["behind", "Behind the scenes"], ["settings", "Settings"]];

export function TopBar({ crumb, clock, clear }: { crumb: string; clock?: number; clear?: boolean }) {
  const inCase = useStore((s) => !!s.current);
  const here = useRoute()[0] ?? "";
  return (
    <header className="noprint" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 20px", padding: "14px 28px", background: clear ? "transparent" : "var(--bg)", color: "var(--fg)" }}>
      <a href="#/" className="brand" style={{ display: "inline-flex", alignItems: "center", gap: 10, minHeight: 44, color: "var(--fg)", textDecoration: "none", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 22, borderRadius: 999, padding: clear ? "0 14px 0 4px" : undefined, background: clear ? "var(--bg)" : undefined }}><Logo />{NAME}</a>
      <span className="pill dark">{crumb}</span>
      <nav aria-label="Main" className={clear ? "nav over" : "nav"} style={{ marginLeft: "auto" }}>
        {inCase && <a href="#/play/ask" className="navlink" aria-current={here === "play" || here === "close" ? "page" : undefined}>Your patient</a>}
        {NAV.map(([id, label]) => <a key={id} href={`#/${id}`} className="navlink" aria-current={here === id ? "page" : undefined}>{label}</a>)}
      </nav>
      {clock !== undefined && (
        <span title="The case clock, in hours and minutes of clinic time" style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 44, padding: "0 16px", borderRadius: 999, background: "var(--card)", color: "var(--ink)", fontWeight: 700, boxShadow: "0 4px 0 var(--lip)" }}>
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#1B1F4A" strokeWidth="2.6" strokeLinecap="round"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></svg>
          <span className="sr">Case clock</span><span className="mono" style={{ fontSize: 17 }} data-testid="clock">{clockText(clock)}</span>
        </span>
      )}
    </header>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const theme = useStore((s) => s.settings.theme);
  return <div className={`app ${theme === "day" ? "th-day" : ""}`}>{children}</div>;
}
export const Mascot = ({ size = 52 }: { size?: number }) => <Art html={mascot} style={{ flex: "none", width: size, height: (size * 73) / 52 }} className="mascot" />;

/** The drawn patient. Colours come from the case; each core patient has their own details. */
export function Avatar({ c, size = 104, bob }: { c: CaseFile; size?: number; bob?: boolean }) {
  return <Art html={caseArt[c.id]?.svg ?? caseArt.ramesh.svg} className={bob ? "bob" : undefined} style={{ flex: "none", width: size, height: (size * 134) / 120 }} />;
}
export const Portrait = ({ c, size = 56 }: { c: CaseFile; size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 64 64" style={{ flex: "none", borderRadius: 18 }}><rect width="64" height="64" fill={caseArt[c.id]?.bg ?? "#FFC233"} /><path d="M10 66c1-15 10-23 22-23s21 8 22 23z" fill={c.look.body} /><circle cx="32" cy="28" r="12" fill={c.look.skin} /><path d="M20 26c0-8 5-13 12-13s12 5 12 13c-3-5-7-7-12-7s-9 2-12 7z" fill={c.look.hair} /></svg>
);

/** The patient on the bed and whoever came with them. They breathe and blink, and whoever is talking moves their mouth. */
function PatientScene({ c, breaths, worse }: { c: CaseFile; breaths: number; worse: boolean }) {
  const talking = useSyncExternalStore(onTalker, talkerNow);
  const pt = talking === "patient", co = talking === "companion" && !!c.companion;
  const pain = c.specialty === "Heart" || c.specialty === "Abdomen";
  const waves = (x: number, y: number, flip: number) => [0, 1, 2].map((k) => <path key={k} className="wave" d={`M${x + flip * (6 + k * 6)} ${y - 6 - k * 3}q${flip * (4 + k * 2)} ${6 + k * 3} 0 ${12 + k * 6}`} fill="none" stroke="#FFC233" strokeWidth="2.6" strokeLinecap="round" style={{ animationDelay: `${k * 0.18}s` }} />);
  return (
    <svg role="img" aria-label={`${c.name} on a clinic bed${c.companion ? `, with ${c.companion.label}` : ""}${pt ? `. ${c.name} is speaking` : co ? `. ${c.companion!.short} is speaking` : ""}`} viewBox="0 0 420 220" style={{ display: "block", width: "100%", height: "100%" }}>
      <rect width="420" height="220" style={{ fill: "var(--wall)" }} /><rect y="172" width="420" height="48" style={{ fill: "var(--floor)" }} />
      <rect x="24" y="22" width="112" height="92" rx="14" style={{ fill: "var(--sky)" }} /><circle cx="102" cy="52" r="15" style={{ fill: "var(--orb)" }} /><circle cx="109" cy="47" r="13" style={{ fill: "var(--sky)", opacity: "var(--cres)" }} />
      <g style={{ opacity: "var(--cres)" }}><circle className="tw" cx="48" cy="44" r="2.5" fill="#FFF7E8" /><circle className="tw" cx="70" cy="82" r="2" fill="#FFF7E8" style={{ animationDelay: ".6s" }} /><circle className="tw" cx="118" cy="92" r="2.5" fill="#FFF7E8" style={{ animationDelay: "1s" }} /></g>
      <path d="M80 22v92M24 68h112" style={{ stroke: "var(--line)" }} strokeWidth="4" />
      <g className="sway"><path d="M392 0v34" style={{ stroke: "var(--line)" }} strokeWidth="3" /><circle cx="392" cy="46" r="28" fill="#FFC233" style={{ opacity: "var(--glow)" }} /><path d="M378 44a14 14 0 0128 0z" fill="#FFC233" /></g>
      {c.companion && (
        <g className="lean" style={{ transform: pt ? "translateX(-5px)" : "none" }}>
          <g className={co ? undefined : "shift"}>
            <rect className="breathe" x="320" y="72" width="40" height="70" rx="17" fill="#FF7A59" />
            <g className={co ? "nod" : undefined}>
              <circle cx="340" cy="54" r="16" fill="#B97A4E" /><path d="M324 52c0-10 7-16 16-16s16 6 16 16c-5-6-10-8-16-8s-11 2-16 8z" fill="#1B1F4A" />
              <g className="blink"><circle cx="333" cy="56" r="1.7" fill="#3A2415" /><circle cx="344" cy="56" r="1.7" fill="#3A2415" /></g>
              {co ? <ellipse className="mouth" cx="338.5" cy="63.5" rx="3.6" ry="3.2" fill="#5A2E1A" /> : <path d="M334 63q4.5 2.5 9 0" fill="none" stroke="#5A2E1A" strokeWidth="1.8" strokeLinecap="round" />}
            </g>
          </g>
          {co && waves(322, 62, -1)}
        </g>
      )}
      <rect x="150" y="150" width="236" height="12" rx="4" fill="#8E93D8" /><rect x="160" y="160" width="9" height="24" fill="#8E93D8" /><rect x="368" y="160" width="9" height="24" fill="#8E93D8" />
      <rect x="150" y="128" width="236" height="24" rx="10" fill="#FFFFFF" /><rect x="156" y="108" width="52" height="24" rx="11" fill="#E4E4EE" /><rect x="262" y="120" width="124" height="32" rx="12" fill="#5BD6B3" />
      <g className="lean" style={{ transform: co ? "rotate(3deg)" : "none", transformOrigin: "229px 136px" }}>
        <rect className="breathe" x="206" y="78" width="46" height="58" rx="19" style={{ fill: c.look.body, animationDuration: `${Math.max(0.7, 30 / breaths)}s` }} />
        <g className={pt ? "nod" : undefined}>
          <circle cx="229" cy="60" r="19" style={{ fill: c.look.skin }} /><path d="M210 58c0-11 8-18 19-18s19 7 19 18c-6-7-12-9-19-9s-13 2-19 9z" style={{ fill: c.look.hair }} />
          <g className="blink" style={{ animationDelay: "1.3s" }}><circle cx="222" cy="60" r="1.9" fill="#3A2415" /><circle cx="236" cy="60" r="1.9" fill="#3A2415" /></g>
          <path d="M218 55.500q4-2.500 7 0M233 55.500q3-2.500 7 0" fill="none" stroke="#3A2415" strokeWidth="1.5" strokeLinecap="round" transform={worse ? "translate(0 1)" : undefined} />
          {pt ? <ellipse className="mouth" cx="229" cy="69" rx="4.4" ry="3.8" fill="#5A2E1A" /> : <path d="M222 69q7-4 14 0" fill="none" stroke="#7A4A2A" strokeWidth="2" strokeLinecap="round" />}
          <path className="tw" d="M249 52c3 4 3 7 0 8-3-1-3-4 0-8z" fill="#9AD7FF" />
        </g>
        <circle cx="234" cy="102" r="8" style={{ fill: c.look.skin }} />
        {pain && <path className="beat" d="M196 88l-12-5 9-5-11-6" fill="none" stroke="#FF7A59" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}
      </g>
      {pt && waves(252, 68, 1)}
    </svg>
  );
}

/** A heart trace that repeats exactly, so it can scroll for ever: twice 600 wide, with rate / 20 beats in each 600. */
function beats(rate: number): string {
  const n = Math.max(2, Math.min(9, Math.round(rate / 20))), w = 600 / n;
  let d = "M0 40";
  for (let i = 0; i < n * 2; i++) { const u = w / 100; d += `l${22 * u} 0l${5 * u}-5l${5 * u} 5l${10 * u} 0l${4 * u} 6l${6 * u}-38l${7 * u} 50l${5 * u}-18l${10 * u} 0q${6 * u}-9 ${12 * u} 0l${14 * u} 0`; }
  return d;
}
/** A breathing wave that repeats exactly: rate / 10 breaths in each 600, scrolled once every six seconds. */
function breathsPath(rate: number): string {
  const n = Math.max(1, Math.min(6, Math.round(rate / 10))), w = 600 / n;
  let d = "M0 26";
  for (let i = 0; i < n * 2; i++) d += `q${w * 0.25}-28 ${w * 0.5} 0t${w * 0.5} 0`;
  return d;
}

export const STEPS = [["ask", "Ask"], ["examine", "Examine"], ["tests", "Order tests"], ["results", "Results"], ["notes", "Notes"], ["decide", "Decide"]] as const;

/** The patient, what they said, the monitor, and the six steps of a consultation. */
export function PatientStrip({ c, e, step, onRecheck, badge }: { c: CaseFile; e?: Encounter; step?: string; onRecheck?: () => void; badge?: Record<string, number> }) {
  const v = e ? currentVitals(c, e) : c.vitals;
  const worse = !!e?.worsened;
  const speech = useStore((s) => s.settings.speech);
  const theme = useStore((s) => s.settings.theme);
  const [flat, setFlat] = useState(false); // true on a device that cannot draw 3D
  const him = c.sex === "male" ? "him" : "her";
  const other = /daughter|mother|wife|sister|aunt/i.test(c.companion?.label ?? "") ? "female" : /son|father|husband|brother|uncle/i.test(c.companion?.label ?? "") ? "male" : c.sex === "male" ? "female" : "male";
  /** The patient says what brought them in, then whoever came with them asks for help. No facts are given away. */
  const hear = () => narrate([{ text: c.quote, who: "patient", sex: c.sex }, ...(c.companion ? [{ text: `Please help ${him}, doctor.`, who: "companion" as const, sex: other as "male" | "female" }] : [])]);
  return (
    <section aria-label="Patient" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "var(--wall)", borderRadius: 28, overflow: "hidden", color: "var(--fg)", fontSize: 14, lineHeight: 1.4, boxShadow: "0 6px 0 var(--lip)" }}>
      <div style={{ flex: "1 1 400px", maxWidth: 560, minHeight: 250, display: "flex" }}>
        {flat ? <PatientScene c={c} breaths={v.rr} worse={worse} /> : <Suspense fallback={<PatientScene c={c} breaths={v.rr} worse={worse} />}><Scene3D c={c} breaths={v.rr} worse={worse} day={theme === "day"} onFail={() => setFlat(true)} /></Suspense>}
      </div>
      <div className="col" style={{ flex: "1 1 300px", minWidth: 0, justifyContent: "center", gap: 10, padding: "20px 24px" }}>
        <div className="row"><span className="baloo" style={{ fontWeight: 800, fontSize: 30, lineHeight: 1 }}>{c.name}, {c.age}</span><span className={`pill ${c.urgency === "Critical" ? "coral" : "soft"}`}>{c.urgency}</span>{worse && <span className="pill abn">Getting worse</span>}</div>
        <div style={{ alignSelf: "flex-start", display: "flex", alignItems: "center", gap: 10, padding: "8px 8px 8px 16px", borderRadius: "4px 18px 18px 18px", background: "var(--card)", color: "var(--ink)", fontSize: 16, fontWeight: 500, boxShadow: "0 4px 0 var(--lip)" }}><span>“{c.quote}”</span>{speech && <button aria-label={`Hear ${c.name} say it`} title="Hear them speak" onClick={hear} style={{ flex: "none", width: 40, height: 40, border: 0, borderRadius: 12, background: "#FFC233", color: "#1B1F4A", display: "inline-flex", alignItems: "center", justifyContent: "center", boxShadow: "0 3px 0 #C98A00" }}><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9zM16.500 8.500a5 5 0 0 1 0 7M19 6a8.500 8.500 0 0 1 0 12" /></svg></button>}</div>
        <span className="fgm">{c.arrival}</span>
      </div>
      <div className="monitor" aria-label="Bedside monitor">
        <div className="row" style={{ gap: 10 }}>
          <svg aria-hidden="true" className="beat" width="18" height="18" viewBox="0 0 24 24" style={{ animationDuration: `${Math.max(0.2, 30 / v.hr)}s` }}><path d="M12 21C5 15 2 11.500 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 3.500-3 7-10 13z" fill={worse ? "#FF7A59" : "#5BD6B3"} /></svg>
          <span className="mono" style={{ fontSize: 12, letterSpacing: ".06em", color: "var(--monmut)" }}>BEDSIDE MONITOR</span>
          <span className={`pill ${worse ? "abn" : "ok"}`} style={{ padding: "2px 10px", fontSize: 12 }}>{worse ? "Alarm" : e ? "Live" : "On arrival"}</span>
          {onRecheck && <button onClick={onRecheck} title="Take the vital signs again. Costs one minute." style={{ marginLeft: "auto", minHeight: 36, padding: "0 14px", border: 0, borderRadius: 10, background: "var(--monbtn)", color: "var(--monfg)", fontWeight: 700, fontSize: 14 }}>Recheck</button>}
        </div>
        <div className="trace" aria-hidden="true">
          <span className="tag">HEART</span>
          <svg viewBox="0 0 600 70" preserveAspectRatio="none"><g className="scroll"><path d={beats(v.hr)} fill="none" style={{ stroke: worse ? "var(--monabn)" : "var(--monline)" }} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g></svg>
        </div>
        <div className="trace" aria-hidden="true" style={{ minHeight: 40, flex: "0 0 40px" }}>
          <span className="tag">BREATHING</span>
          <svg viewBox="0 0 600 40" preserveAspectRatio="none"><g className="scroll" style={{ animationDuration: "6s" }}><path d={breathsPath(v.rr)} fill="none" stroke="#9AD7FF" strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></g></svg>
        </div>
        <div className="vitals">
          {VITAL_ROWS.map((r) => { const flag = vitalFlag(r.key, v); return (
            <div key={r.key} className={`vital ${flag ? "off" : ""}`}>
              <span style={{ fontSize: 11, color: "var(--monmut)" }}>{r.label}</span>
              <span className="mono" style={{ fontSize: 22, lineHeight: 1.1, color: flag ? "var(--monabn)" : "var(--monok)" }}>{vitalText(r.key, v)}<span style={{ fontSize: 12 }}>{r.key === "spo2" ? "%" : r.key === "temp" ? "°C" : ""}</span></span>
              <span style={{ fontSize: 11, fontWeight: 700, color: flag ? "var(--monabn)" : "var(--monmut)" }}>{flag ? `${flag === "High" ? "▲" : "▼"} ${flag}` : "In range"}</span>
            </div>
          ); })}
        </div>
      </div>
      {step !== undefined && (
        <nav aria-label="Steps" style={{ flex: "1 1 100%", display: "flex", flexWrap: "wrap", gap: 8, padding: "12px 16px", background: "var(--bg2)" }}>
          {STEPS.map(([id, label], i) => { const on = id === step; return (
            <a key={id} href={`#/play/${id}`} aria-current={on ? "step" : undefined} style={{ display: "inline-flex", alignItems: "center", gap: 8, minHeight: 46, padding: "0 18px", borderRadius: 14, textDecoration: "none", fontFamily: "var(--baloo)", fontWeight: 700, fontSize: 18, background: on ? "#FFC233" : "var(--bg3)", color: on ? "#1B1F4A" : "var(--fg3)", boxShadow: `0 4px 0 ${on ? "#C98A00" : "var(--bg3lip)"}` }}>
              <span className="mono" style={{ fontSize: 13 }}>{i + 1}</span>{label}{badge?.[id] ? <span className="pill coral" style={{ padding: "1px 9px" }}>{badge[id]}</span> : null}
            </a>
          ); })}
        </nav>
      )}
    </section>
  );
}

const TOUR: Record<number, [string, string]> = {
  2: ["Go to a patient", "Drive with the arrow keys or W A S D, or click the ground to go there. Stop in a lit circle and press Enter. Drag to look around."],
  3: ["Read the brief", "It is what a doctor would know walking in. It never hints at what is wrong; finding that out is your job."],
  4: ["Ask, examine, test", "Tap a question, or ask in your own words. Every action moves the case clock on by a minute, so choose what matters first."],
  5: ["Decide", "Commit to a diagnosis, the findings that support it, a treatment and where the patient goes. After you confirm, it cannot be changed."],
  6: ["Close", "Say what the next person needs to hear. A strong handover is specific; a weak one makes them ask again."],
  7: ["Debrief", "Your mark, what you missed, and what was really going on. The same actions always earn the same mark."],
};
/** One stop of the first-run tour. It disappears for good once skipped or finished. */
export function TourCard({ step }: { step: number }) {
  const done = useStore((s) => s.settings.tourDone);
  if (done) return null;
  const [title, text] = TOUR[step];
  return (
    <section className="panel pop">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}><Mascot /><div className="col" style={{ gap: 2, flex: 1 }}><span className="eyebrow">Tour · {step} of 7</span><h2 className="h2">{title}</h2></div></div>
      <span className="fgm">{text}</span>
      <button className="btn btn-dark" style={{ alignSelf: "flex-start" }} onClick={() => setSettings({ tourDone: true })}>{step === 7 ? "Finish the tour" : "Skip the tour"}</button>
    </section>
  );
}

export function Empty({ title, text, to, cta }: { title: string; text: string; to: string; cta: string }) {
  return <div className="page"><section className="card col" style={{ alignItems: "flex-start", maxWidth: 640 }}><h1 className="h1" style={{ fontSize: 34 }}>{title}</h1><span className="mut">{text}</span><button className="btn btn-primary" onClick={() => go(to)}>{cta}</button></section></div>;
}
