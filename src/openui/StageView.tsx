import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import type { CaseFile, Debrief, Encounter } from "../engine/types";
import { playSound } from "../ui/sound";
import { mime, prepare, say } from "../ui/speech";
import { lineFor } from "../ui/voices";
import { useStore } from "../store";
import { StageContext, type StageData } from "./context";
import { library } from "./library";

/** Draws one composed screen. Taps on it come back as OpenUI actions. */
export function StageView({ program, c, e, debrief, typed, onAsk, onTag, busy, empty }: {
  program: string | undefined; c: CaseFile; e: Encounter; debrief?: Debrief; typed?: string;
  onAsk?: (fact: string) => void; onTag?: (ref: string, dx: string | undefined) => void; busy?: boolean; empty?: ReactNode;
}) {
  const settings = useStore((s) => s.settings);
  const data: StageData = useMemo(() => ({
    c, e, debrief, typed, speech: settings.speech,
    speak: (text, who = "patient") => void say([lineFor(c, who, text, e.worsened)]),
    talk: (who, text) => { mime(who, text); if (settings.speech) prepare(lineFor(c, who, text, e.worsened)); }, // the voice is fetched ahead, ready for "Read aloud"
    play: (sound, rate) => { if (settings.sound) playSound(sound, rate); },
    tag: (ref, dx) => onTag?.(ref, dx),
  }), [c, e, debrief, typed, settings.speech, settings.sound, onTag]);
  // A new screen is drawn the way OpenUI streams one: the frame first, then each part as its line arrives.
  // The program is already complete and checked by now; this only paces how it appears.
  const lines = useMemo(() => (program ?? "").split("\n"), [program]);
  const [shown, setShown] = useState(lines.length);
  useEffect(() => {
    if (lines.length < 3 || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setShown(lines.length); return; }
    setShown(1);
    const timer = window.setInterval(() => setShown((n) => { if (n >= lines.length) { window.clearInterval(timer); return n; } return n + 1; }), 55);
    return () => window.clearInterval(timer);
  }, [lines]);
  const drawing = shown < lines.length;
  const onAction = (ev: ActionEvent) => { if (ev.type === "Ask" && typeof ev.params.fact === "string") onAsk?.(ev.params.fact); };
  if (!program) return <>{busy ? <Thinking who={c.name} /> : empty ?? null}</>;
  return (
    <StageContext.Provider value={data}>
      <div style={{ opacity: busy ? 0.55 : 1, transition: "opacity .2s", pointerEvents: busy ? "none" : undefined }} aria-busy={busy}>
        <Renderer response={drawing ? lines.slice(0, shown).join("\n") : program} library={library} isStreaming={drawing} onAction={onAction} />
      </div>
    </StageContext.Provider>
  );
}
export function Thinking({ who }: { who: string }) {
  return <div className="card speech" role="status"><span className="mut" style={{ fontWeight: 700 }}>{who} is thinking</span> <span className="thinking mut"><i /><i /><i /></span></div>;
}
