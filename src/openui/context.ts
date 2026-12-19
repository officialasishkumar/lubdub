import { createContext, useContext } from "react";
import type { CaseFile, Debrief, Encounter, SoundId } from "../engine/types";

/** What the composed screen may read and do. Facts and marks come from here, never from the model. */
export interface StageData {
  c: CaseFile;
  e: Encounter;
  debrief?: Debrief;
  /** The question last typed in the student's own words, if any. */
  typed?: string;
  speech: boolean;
  speak: (text: string) => void;
  play: (sound: SoundId, rate: number) => void;
  tag: (ref: string, dx: string | undefined) => void;
}
export const StageContext = createContext<StageData | null>(null);
export function useStage(): StageData {
  const v = useContext(StageContext);
  if (!v) throw new Error("A stage component was rendered outside a case.");
  return v;
}
