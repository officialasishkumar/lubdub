import { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
import { CASES, caseById } from "../cases";
import type { Level } from "../engine/types";
import { go, setSettings, useStore } from "../store";
import { Avatar, Mascot, Portrait, TopBar } from "../ui/chrome";
import type { Place, WorldHandle, Zone } from "../ui/World3D";
import { Clinic } from "./Front";

const World3D = lazy(() => import("../ui/World3D"));
const LEVELS: [Level, string][] = [["study", "Study"], ["exam", "Exam"], ["hard", "Hard"]];
let introSeen = false; // the click-to-start intro plays once per visit to the site

/** What standing in a zone offers. */
function offer(z: Zone, place: Place): { eyebrow: string; title: string; note: string; cta: string; to: string } {
  const c = z.caseId ? caseById(z.caseId) : undefined;
  if (c) return { eyebrow: `${place === "town" ? "House call" : "Nearest"} · ${z.where}`, title: `${c.name}, ${c.age}`, note: c.complaint, cta: place === "town" ? "Knock and go inside →" : "Go to this patient →", to: `brief/${c.id}` };
  if (z.kind === "inside") return { eyebrow: "Hospital", title: "The clinic", note: "The same six patients, in their rooms. Walk the corridor on foot.", cta: "Walk into the clinic →", to: "clinic" };
  if (z.kind === "town") return { eyebrow: "Front door", title: "Back to town", note: "Your ambulance is parked outside.", cta: "Drive back to town →", to: "town" };
  if (z.kind === "shift") return { eyebrow: "Emergency bay", title: "Emergency shift", note: "Six patients, one clock. You choose who to see first.", cta: "Start a shift →", to: "shift" };
  return { eyebrow: "Notice board", title: "The case list", note: "Every patient on one page, with your best scores.", cta: "Open the case list →", to: "cases" };
}

export function World({ place }: { place: Place }) {
  const settings = useStore((s) => s.settings);
  const [flat, setFlat] = useState(false);
  const [started, setStarted] = useState(introSeen);
  const [zone, setZone] = useState<Zone | null>(null);
  const [near, setNear] = useState<{ id: string; blocks: number } | null>(null);
  const [found, setFound] = useState<[number, number] | null>(null);
  const [open, setOpen] = useState(true);
  const world = useRef<WorldHandle>(null);
  const town = place === "town";
  const [lit, setLit] = useState(introSeen); // true once the reveal has finished and the cover can go
  const begin = () => { introSeen = true; setStarted(true); window.setTimeout(() => setLit(true), 1500); };
  const act = useCallback(() => { if (zone) go(offer(zone, place).to); }, [zone, place]);
  const onNearest = useCallback((z: Zone, blocks: number) => setNear((n) => (n && n.id === z.id && n.blocks === blocks ? n : { id: z.id, blocks })), []);
  const onFound = useCallback((n: number, of: number) => setFound([n, of]), []);
  useEffect(() => { setZone(null); setNear(null); setFound(null); }, [place]);
  const cta = useRef<HTMLButtonElement>(null);
  // Arriving here by a link leaves that link holding the keyboard; let go of it so keys reach the game.
  useEffect(() => { (document.activeElement as HTMLElement | null)?.blur?.(); }, [place]);
  // Enter or E takes the offer on screen, whatever happens to be focused, except while typing.
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== "Enter" && ev.key !== "e" && ev.key !== "E" && ev.key !== " ") return;
      const t = ev.target as HTMLElement | null, tag = t?.tagName ?? "";
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
      if (!started) { ev.preventDefault(); begin(); return; }
      if (!zone || ev.key === " ") return; // nothing on offer, or the space bar: leave the key to whatever is focused
      ev.preventDefault(); ev.stopPropagation(); // Enter and E always take the offer on screen
      act();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [started, zone, act]);

  if (flat) return <Clinic />;
  const o = zone ? offer(zone, place) : null;
  const oc = zone?.caseId ? caseById(zone.caseId) : undefined;
  const arrow = (label: string, area: string, d: string, x: number, z: number) => (
    <button aria-label={label} style={{ gridArea: area, width: 52, height: 52, border: 0, borderRadius: 14, background: "var(--card)", color: "var(--ink)", boxShadow: "0 4px 0 var(--lip)", display: "inline-flex", alignItems: "center", justifyContent: "center", touchAction: "none" }}
      onPointerDown={(ev) => { (ev.currentTarget as HTMLElement).setPointerCapture?.(ev.pointerId); world.current?.hold(x, z); }} onPointerUp={() => world.current?.hold(0, 0)} onPointerCancel={() => world.current?.hold(0, 0)}
      onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") world.current?.hold(x, z); }} onKeyUp={() => world.current?.hold(0, 0)} onBlur={() => world.current?.hold(0, 0)}>
      <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg>
    </button>
  );
  const verb = town ? "Drive" : "Walk";
  return (
    <div style={{ position: "fixed", inset: 0, overflow: "hidden", background: "var(--bg)" }}>
      <Suspense fallback={<div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}><span className="baloo" style={{ fontSize: 28, fontWeight: 800 }}>Opening the {town ? "town" : "clinic"}…</span></div>}>
        <World3D ref={world} place={place} day={settings.theme === "day"} cases={CASES} started={started} sound={settings.sound} onZone={setZone} onFound={onFound} onNearest={onNearest} onFail={() => setFlat(true)} />
      </Suspense>

      <div style={{ position: "absolute", top: 0, left: 0, right: 0, pointerEvents: "none" }}><div style={{ pointerEvents: "auto" }}><TopBar clear crumb={`${town ? "House calls" : "Clinic mode"} · ${LEVELS.find((l) => l[0] === settings.level)![1]}`} /></div></div>

      {started && (
        <>
          {/* who is waiting, and a way to get to each of them without driving */}
          <aside data-hud className="noprint" style={{ position: "absolute", top: 84, right: 20, width: "min(340px, calc(100vw - 40px))", maxHeight: "calc(100vh - 190px)", display: "flex", flexDirection: "column", gap: 12 }}>
            <section className="card col" style={{ padding: 16, gap: 8, minHeight: 0 }}>
              <button onClick={() => setOpen(!open)} aria-expanded={open} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", border: 0, background: "transparent", color: "var(--ink)", padding: 0, minHeight: 36 }}><h2 className="h2" style={{ fontSize: 20 }}>{town ? "House calls" : "Patients waiting"}</h2><span className="mut" style={{ fontWeight: 700 }}>{open ? "Hide" : "Show"}</span></button>
              {open && <div className="list" style={{ gap: 6 }}>
                {CASES.map((c) => { const on = near?.id === c.id; return (
                  <div key={c.id} className={`rowitem ${on ? "on" : ""}`} style={{ flexWrap: "nowrap", padding: "6px 10px", gap: 10 }}>
                    <Portrait c={c} size={40} />
                    <span className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}><span style={{ fontWeight: 700, lineHeight: 1.2 }}>{c.name}, {c.age}{c.urgency === "Critical" && <span aria-label="Critical" title="Critical" style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: "#FF5A36", marginLeft: 6 }} />}</span><span className="mut" style={{ fontSize: 13, lineHeight: 1.2 }}>{c.complaint}{on && near ? ` · ${near.blocks} block${near.blocks === 1 ? "" : "s"} away` : ""}</span></span>
                    <button className="btn btn-soft sm" aria-label={`${verb} to ${c.name}`} onClick={() => world.current?.goTo(c.id)}>{verb} there</button>
                  </div>
                ); })}
                <div role="group" aria-label="Level" className="seg light" style={{ marginTop: 4 }}>{LEVELS.map(([id, label]) => <button key={id} aria-pressed={settings.level === id} onClick={() => setSettings({ level: id })}>{label}</button>)}</div>
              </div>}
            </section>
            {found && <div className="pill pop" style={{ alignSelf: "flex-end", background: "#5BD6B3", color: "#1B1F4A", fontSize: 15, padding: "6px 14px" }} role="status">{found[0] === found[1] ? `All ${found[1]} found!` : `${found[0]} of ${found[1]} found`}</div>}
          </aside>

          {!settings.tourDone && (
            <section className="panel pop" style={{ position: "absolute", top: 84, left: 20, width: "min(320px, calc(100vw - 40px))", padding: 16, gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}><Mascot size={40} /><div className="col" style={{ gap: 0 }}><span className="eyebrow">Tour · 2 of 7</span><h2 className="h2" style={{ fontSize: 20 }}>{town ? "Drive to a house call" : "Walk up to a patient"}</h2></div></div>
              <span className="fgm" style={{ fontSize: 14 }}>{verb} with the arrow keys or W A S D, or click the ground to go there. Stop in a lit circle and press Enter. Drag to look around, scroll to zoom, and pop the floating icons on the way.</span>
              <button className="btn btn-dark" style={{ alignSelf: "flex-start", minHeight: 40 }} onClick={() => setSettings({ tourDone: true })}>Skip the tour</button>
            </section>
          )}

          <div className="noprint" style={{ position: "absolute", left: 20, bottom: 20, display: "grid", gridTemplateAreas: "'. u .' 'l d r'", gap: 6 }}>
            {arrow(`${verb} up`, "u", "M12 19V5M5 12l7-7 7 7", 0, -1)}{arrow(`${verb} left`, "l", "M19 12H5M12 5l-7 7 7 7", -1, 0)}{arrow(`${verb} down`, "d", "M12 5v14M5 12l7 7 7-7", 0, 1)}{arrow(`${verb} right`, "r", "M5 12h14M12 5l7 7-7 7", 1, 0)}
          </div>
          <div data-hud className="noprint row" style={{ position: "absolute", right: 20, bottom: 20, gap: 8, justifyContent: "flex-end" }}>
            <button className="btn btn-dark" style={{ minHeight: 44 }} aria-pressed={settings.sound} onClick={() => setSettings({ sound: !settings.sound })}>{settings.sound ? "Sound on" : "Sound off"}</button>
            <button className="btn btn-dark" style={{ minHeight: 44 }} onClick={() => world.current?.resetView()}>Reset the view</button>
            <button className="btn btn-dark" style={{ minHeight: 44 }} onClick={() => { introSeen = false; setLit(false); setStarted(false); }}>Replay the intro</button>
            <a className="btn btn-dark" style={{ minHeight: 44 }} href={town ? "#/clinic" : "#/town"}>{town ? "Go inside the clinic" : "Back to town"}</a>
          </div>

          {o && (
            <div style={{ position: "absolute", left: 0, right: 0, bottom: 92, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
            <section key={zone!.id} className="card pop" role="status" style={{ pointerEvents: "auto", width: "min(560px, calc(100vw - 40px))", display: "flex", gap: 14, alignItems: "center", padding: 16 }}>
              {oc ? <Avatar c={oc} size={78} bob /> : <Mascot size={52} />}
              <div className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
                <span className="eyebrow">{o.eyebrow}</span>
                <h1 className="h1" style={{ fontSize: 28 }}>{o.title}</h1>
                <div className="row" style={{ gap: 8 }}><span className="mut" style={{ fontWeight: 500 }}>{o.note}</span>{oc && <span className={`pill ${oc.urgency === "Critical" ? "abn" : "soft"}`}>{oc.urgency}</span>}</div>
              </div>
              <div className="col" style={{ gap: 4, alignItems: "center" }}><button ref={cta} className="btn btn-primary" onClick={act}>{o.cta}</button><span className="mut" style={{ fontSize: 12 }}>or press Enter</span></div>
            </section>
            </div>
          )}
        </>
      )}

      {/* the intro: a lit circle in the dark; one click lights the whole place up */}
      {!lit && (
        <div aria-hidden={started} style={{ position: "absolute", inset: 0, overflow: "hidden", pointerEvents: started ? "none" : "auto" }}>
          <div className={started ? undefined : "tw"} style={{ position: "absolute", left: "50%", top: "50%", width: started ? "260vmax" : 250, height: started ? "260vmax" : 250, transform: "translate(-50%, -50%)", borderRadius: "50%", boxShadow: "0 0 0 200vmax rgba(15, 18, 48, 0.96)", transition: "width 1.4s cubic-bezier(.6,0,.3,1), height 1.4s cubic-bezier(.6,0,.3,1)", outline: started ? "none" : "5px solid #FFC233", outlineOffset: 6 }} />
          {!started && (
            <>
              <button aria-label={`Start: light up the ${town ? "town" : "clinic"}`} onClick={begin} autoFocus style={{ position: "absolute", left: "50%", top: "50%", width: 250, height: 250, transform: "translate(-50%, -50%)", borderRadius: "50%", border: 0, background: "transparent" }} />
              <div className="bob" style={{ position: "absolute", left: 0, right: 0, top: "calc(50% + 150px)", color: "#FFF7E8", textAlign: "center", pointerEvents: "none" }}><span className="baloo" style={{ fontWeight: 800, fontSize: 44, lineHeight: 0.95 }}>Click to start</span><br /><span style={{ fontSize: 16, color: "#D5D8F5" }}>{town ? "Drive your ambulance to a house call" : "Walk the clinic and find your patient"}</span></div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
