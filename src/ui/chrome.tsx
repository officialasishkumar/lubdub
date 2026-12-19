import type { CSSProperties, ReactNode } from "react";
import type { CaseFile, Encounter } from "../engine/types";
import { VITAL_ROWS, clockText, vitalAbnormal, vitalText } from "../engine/catalogue";
import { currentVitals } from "../engine/encounter";
import { caseArt, mascot, scene } from "../art/raw";
import { go, setSettings, useStore } from "../store";
import { Art } from "./Art";

export const NAME = "LubDub";
export const Logo = ({ size = 36 }: { size?: number }) => (
  <svg aria-hidden="true" width={size} height={size} viewBox="0 0 36 36"><circle cx="18" cy="18" r="18" fill="#FFC233" /><path d="M5 20h6l2.5-7 4 12 2.5-5h11" fill="none" stroke="#1B1F4A" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /></svg>
);
const navLink: CSSProperties = { display: "inline-flex", alignItems: "center", minHeight: 44, padding: "0 12px", color: "var(--fg)", textDecoration: "none", fontWeight: 700 };

export function TopBar({ crumb, clock, clear }: { crumb: string; clock?: number; clear?: boolean }) {
  const inCase = useStore((s) => !!s.current);
  return (
    <header className="noprint" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "8px 20px", padding: "14px 28px", background: clear ? "transparent" : "var(--bg)", color: "var(--fg)" }}>
      <a href="#/" style={{ display: "inline-flex", alignItems: "center", gap: 10, minHeight: 44, color: "var(--fg)", textDecoration: "none", fontFamily: "var(--baloo)", fontWeight: 800, fontSize: 22 }}><Logo />{NAME}</a>
      <span className="pill dark">{crumb}</span>
      <nav aria-label="Main" style={{ marginLeft: "auto", display: "flex", flexWrap: "wrap", gap: 2 }}>
        {inCase && <a href="#/play/ask" style={navLink}>Your patient</a>}
        <a href="#/town" style={navLink}>Town</a>
        <a href="#/clinic" style={navLink}>Clinic</a>
        <a href="#/cases" style={navLink}>Cases</a>
        <a href="#/shift" style={navLink}>Shift</a>
        <a href="#/profile" style={navLink}>Profile</a>
        <a href="#/behind" style={navLink}>Behind the scenes</a>
        <a href="#/settings" style={navLink}>Settings</a>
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

const SCENE = scene
  .replace('<rect x="206" y="78" width="46" height="58" rx="19" fill="#3D7BE0"/>', '<rect x="206" y="78" width="46" height="58" rx="19" style="fill:var(--pbody)"/>')
  .replace('<circle cx="229" cy="60" r="19" fill="#C98B5E"/>', '<circle cx="229" cy="60" r="19" style="fill:var(--pskin)"/>')
  .replace('<circle cx="234" cy="102" r="8" fill="#C98B5E"/>', '<circle cx="234" cy="102" r="8" style="fill:var(--pskin)"/>')
  .replace('s-13 2-19 9z" fill="#E4E4EE"/>', 's-13 2-19 9z" style="fill:var(--phair)"/>')
  .replace('<rect x="320" y="72"', '<g style="display:var(--comp)"><rect x="320" y="72"')
  .replace('s-11 2-16 8z" fill="#1B1F4A"/>', 's-11 2-16 8z" fill="#1B1F4A"/></g>')
  .replace('<path class="beat" d="M196 88l-12-5 9-5-11-6"', '<path class="beat" style="display:var(--pain)" d="M196 88l-12-5 9-5-11-6"')
  .replace(/ role="img" aria-label="[^"]*"/, ' aria-hidden="true"')
  .replace('style="flex: 1 1 360px; max-width: 460px; min-height: 220px; display: block"', 'style="display:block;width:100%;height:100%"');

export const STEPS = [["ask", "Ask"], ["examine", "Examine"], ["tests", "Order tests"], ["results", "Results"], ["notes", "Notes"], ["decide", "Decide"]] as const;

/** The patient, what they said, the monitor, and the six steps of a consultation. */
export function PatientStrip({ c, e, step, onRecheck, badge }: { c: CaseFile; e?: Encounter; step?: string; onRecheck?: () => void; badge?: Record<string, number> }) {
  const v = e ? currentVitals(c, e) : c.vitals;
  const worse = !!e?.worsened;
  const vars = { "--pbody": c.look.body, "--pskin": c.look.skin, "--phair": c.look.hair, "--comp": c.companion ? "inline" : "none", "--pain": c.specialty === "Heart" || c.specialty === "Abdomen" ? "inline" : "none" } as CSSProperties;
  return (
    <section aria-label="Patient" style={{ display: "flex", flexWrap: "wrap", alignItems: "stretch", background: "var(--wall)", borderRadius: 28, overflow: "hidden", color: "var(--fg)", fontSize: 14, lineHeight: 1.4, boxShadow: "0 6px 0 var(--lip)" }}>
      <Art html={SCENE} label={`${c.name} on a clinic bed${c.companion ? `, with ${c.companion.label}` : ""}`} style={{ flex: "1 1 360px", maxWidth: 460, minHeight: 220, ...vars }} />
      <div className="col" style={{ flex: "1 1 300px", minWidth: 0, justifyContent: "center", gap: 10, padding: "20px 24px" }}>
        <div className="row"><span className="baloo" style={{ fontWeight: 800, fontSize: 30, lineHeight: 1 }}>{c.name}, {c.age}</span><span className={`pill ${c.urgency === "Critical" ? "coral" : "soft"}`}>{c.urgency}</span>{worse && <span className="pill abn">Getting worse</span>}</div>
        <div style={{ alignSelf: "flex-start", padding: "12px 16px", borderRadius: "4px 18px 18px 18px", background: "var(--card)", color: "var(--ink)", fontSize: 16, fontWeight: 500, boxShadow: "0 4px 0 var(--lip)" }}>“{c.quote}”</div>
        <span className="fgm">{c.arrival}</span>
      </div>
      <div className="col" style={{ flex: "1 1 380px", minWidth: 0, gap: 10, margin: 16, padding: "14px 16px", borderRadius: 20, background: "var(--mon)", boxShadow: "0 4px 0 var(--lip)" }}>
        <svg aria-hidden="true" viewBox="0 0 360 44" style={{ width: "100%", height: 44, display: "block" }}><path className="ecg" d="M0 26h40l8-5 8 5h20l6-20 8 34 6-14h30l8-5 8 5h20l6-20 8 34 6-14h30l8-5 8 5h20l6-20 8 34 6-14h46" fill="none" style={{ stroke: worse ? "var(--monabn)" : "var(--monline)", animationDuration: `${Math.max(0.9, 240 / v.hr)}s` }} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" /></svg>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: "8px 18px" }}>
          {VITAL_ROWS.map((r) => (
            <div key={r.key} className="col" style={{ gap: 0 }}><span style={{ fontSize: 11, color: "var(--monmut)" }}>{r.label}</span><span className="mono" style={{ fontSize: 20, color: vitalAbnormal(r.key, v) ? "var(--monabn)" : "var(--monok)" }}>{vitalText(r.key, v)}{r.key === "spo2" ? "%" : r.key === "temp" ? "°C" : ""}</span></div>
          ))}
          {onRecheck && <button onClick={onRecheck} title="Take the vital signs again. Costs one minute." style={{ marginLeft: "auto", minHeight: 44, padding: "0 14px", border: 0, borderRadius: 12, background: "var(--monbtn)", color: "var(--monfg)", fontWeight: 700 }}>Recheck</button>}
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
