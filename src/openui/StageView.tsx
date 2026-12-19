import { useMemo, type ReactNode } from "react";
import { Renderer, type ActionEvent } from "@openuidev/react-lang";
import type { CaseFile, Debrief, Encounter } from "../engine/types";
import { playSound } from "../ui/sound";
import { mime, speak } from "../ui/speech";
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
    speak: (text, who = "patient") => speak(text, c.sex, who),
    talk: (who, text) => mime(who, text),
    play: (sound, rate) => { if (settings.sound) playSound(sound, rate); },
    tag: (ref, dx) => onTag?.(ref, dx),
  }), [c, e, debrief, typed, settings.speech, settings.sound, onTag]);
  const onAction = (ev: ActionEvent) => { if (ev.type === "Ask" && typeof ev.params.fact === "string") onAsk?.(ev.params.fact); };
  if (!program) return <>{busy ? <Thinking who={c.name} /> : empty ?? null}</>;
  return (
    <StageContext.Provider value={data}>
      <div style={{ opacity: busy ? 0.55 : 1, transition: "opacity .2s", pointerEvents: busy ? "none" : undefined }} aria-busy={busy}>
        <Renderer response={program} library={library} isStreaming={false} onAction={onAction} />
      </div>
    </StageContext.Provider>
  );
}
export function Thinking({ who }: { who: string }) {
  return <div className="card speech" role="status"><span className="mut" style={{ fontWeight: 700 }}>{who} is thinking</span> <span className="thinking mut"><i /><i /><i /></span></div>;
}
