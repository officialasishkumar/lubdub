import { useSyncExternalStore } from "react";
import type { Attempt, Encounter, Level } from "./engine/types";
import { advance, finish, type Shift } from "./engine/shift";

// Everything a student does is kept on their own device, in the browser's storage. There are no accounts.

export interface Settings { theme: "night" | "day"; sound: boolean; speech: boolean; timing: "clock" | "instant"; level: Level; tourDone: boolean; /** Does the shift clock run by itself while you are in the emergency bay? */ shiftLive: boolean }
/** One screen that was composed, with the OpenUI Lang behind it. */
export interface LogEntry { id: string; at: number; kind: string; asked: string; came: string; source: "model" | "built-in"; model?: string; ms: number; program: string; note?: string }
export interface State {
  settings: Settings;
  attempts: Attempt[];
  current?: Encounter;
  /** An emergency shift in progress, if there is one. */
  shift?: Shift;
  log: LogEntry[];
  streak: { last: string; run: number; best: number };
}

const KEY = "lubdub:v1";
const fresh = (): State => ({
  settings: { theme: "night", sound: true, speech: true, timing: "clock", level: "study", tourDone: false, shiftLive: true },
  attempts: [], log: [], streak: { last: "", run: 0, best: 0 },
});
function load(): State {
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (!raw) return fresh();
    const s = JSON.parse(raw);
    return { ...fresh(), ...s, settings: { ...fresh().settings, ...s.settings } };
  } catch { return fresh(); }
}

let state = load();
const listeners = new Set<() => void>();
export const getState = () => state;
export function setState(patch: Partial<State> | ((s: State) => Partial<State>)): void {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or blocked: carry on in memory */ }
  listeners.forEach((l) => l());
}
export function useStore<T>(pick: (s: State) => T): T {
  return useSyncExternalStore((l) => { listeners.add(l); return () => listeners.delete(l); }, () => pick(state));
}
export const setSettings = (p: Partial<Settings>) => setState((s) => ({ settings: { ...s.settings, ...p } }));
export function resetAll(): void { state = fresh(); try { localStorage.removeItem(KEY); } catch { /* nothing to remove */ } listeners.forEach((l) => l()); }

export const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
/** Save a finished attempt and move the daily streak on. */
export function saveAttempt(a: Attempt): void {
  setState((s) => {
    const t = today();
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, "0")}-${String(y.getDate()).padStart(2, "0")}`;
    const run = s.streak.last === t ? s.streak.run : s.streak.last === yesterday ? s.streak.run + 1 : 1;
    const shift = s.shift?.patients.some((p) => p.encounter?.id === a.id) ? advance(finish(s.shift, a.id, a.id, a.debrief.total), a.encounter.clock) : s.shift;
    return { attempts: [...s.attempts, a].slice(-60), current: undefined, shift, streak: { last: t, run, best: Math.max(s.streak.best, run) } };
  });
}
export const bestScore = (attempts: Attempt[], caseId: string) => attempts.filter((a) => a.caseId === caseId).reduce<number | undefined>((m, a) => (m === undefined || a.debrief.total > m ? a.debrief.total : m), undefined);

// ---- routing: the address after the # decides the screen ---------------------

const hashListeners = new Set<() => void>();
if (typeof window !== "undefined") window.addEventListener("hashchange", () => hashListeners.forEach((l) => l()));
export function useRoute(): string[] {
  const h = useSyncExternalStore((l) => { hashListeners.add(l); return () => hashListeners.delete(l); }, () => window.location.hash);
  return h.replace(/^#\/?/, "").split("/").filter(Boolean);
}
export function go(path: string): void { window.location.hash = path; window.scrollTo(0, 0); }
