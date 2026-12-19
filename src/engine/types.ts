// The shape of a case, and of one attempt at it. Everything a patient "knows" is stored here;
// the model may reword these facts and arrange how they are shown, but never invent new ones.

export type Urgency = "Critical" | "Urgent" | "Stable";
export type Difficulty = "Starter" | "Easy" | "Medium" | "Hard";
export type Specialty = "Heart" | "Lungs" | "Abdomen" | "Hormones" | "Nervous system";
export type AreaId = "general" | "heart" | "chest" | "abdomen" | "neuro" | "limbs" | "skin" | "head";
export type MethodId = "look" | "feel" | "percuss" | "listen";
export type TestKind = "blood" | "urine" | "tracing" | "imaging" | "bedside";
export type TreatmentKind = "Medicine" | "Procedure" | "Fluid" | "Oxygen" | "Referral";
export type Disposition = "admit" | "home" | "refer";
export type SoundId = "heart-normal" | "heart-fast" | "heart-slow" | "lungs-clear" | "lungs-wheeze" | "lungs-crackles" | "bowel-normal" | "bowel-quiet";

export interface Vitals { hr: number; sys: number; dia: number; spo2: number; temp: number; rr: number }

/** One thing the patient (or the person with them) can tell you. */
export interface Fact {
  id: string;
  /** The question a student would tap, in plain words. */
  ask: string;
  /** What is said back, in the speaker's own voice, without quote marks. */
  answer: string;
  /** How it is written on the clipboard. */
  note: string;
  /** Does it matter for working out this case? Relevant facts earn gathering marks. */
  relevant: boolean;
  /** Is it a worrying or positive finding? */
  abnormal: boolean;
  /** Who can answer. Default: the patient. */
  from?: "patient" | "companion";
  /** True for the question that explores what the patient is worried about. */
  worry?: boolean;
  /** Extra words a student might type that mean this question. */
  keys?: string[];
}

export interface Finding {
  area: AreaId;
  method: MethodId;
  /** What you find, as a clinician would say it. */
  text: string;
  abnormal: boolean;
  relevant: boolean;
  sound?: SoundId;
}

export interface TestValue { name: string; value: number; unit: string; low?: number; high?: number; note?: string }
export type TracingKind = "normal" | "fast" | "st-elevation" | "slow" | "irregular";

export interface TestResult {
  /** One plain sentence: the report or the reading. */
  report: string;
  abnormal: boolean;
  /** Does this case need this test? Needed tests earn marks; unneeded ones cost efficiency. */
  needed: boolean;
  /** Reasonable but not required: earns nothing and costs nothing. */
  fair?: boolean;
  values?: TestValue[];
  tracing?: { kind: TracingKind; rate: number; rhythm: string };
  /** A word in the report worth explaining, and its plain meaning. */
  term?: { word: string; meaning: string };
}

export interface ActionRef { kind: "ask" | "exam" | "test" | "treatment"; ref: string }

export interface CaseFile {
  id: string;
  name: string;
  age: number;
  sex: "male" | "female";
  complaint: string;
  /** The first thing the patient says. */
  quote: string;
  urgency: Urgency;
  specialty: Specialty;
  difficulty: Difficulty;
  arrival: string;
  companion?: { label: string; short: string };
  /** How the patient talks, for the model. */
  manner: string;
  look: { body: string; skin: string; hair: string };
  vitals: Vitals;
  /** If the critical step is late, the patient gets worse. */
  worsens?: { afterMin: number; vitals: Vitals; message: string };
  history: Fact[];
  exam: Finding[];
  /** Results for tests this case defines. Any other test in the catalogue comes back normal. */
  tests: Record<string, TestResult>;
  dxOptions: { id: string; label: string }[];
  dx: string;
  /** critical: every entry must be given; "a|b" means either will do. harmful: giving one caps the mark. */
  treatments: { critical: string[]; acceptable: string[]; harmful: string[] };
  disposition: Disposition;
  criticalStep: { label: string; do: ActionRef; withinMin: number; why: string };
  /** Plain explanation. **Bold** marks the findings that fit. */
  explanation: string;
  expert: { label: string; why: string; do?: ActionRef }[];
  /** Closing talk: each part offers a strong and a weak thing to say. */
  closing: { key: string; title: string; strong: string; weak: string }[];
  closingReply: { strong: string; weak: string };
  terms: Record<string, string>;
  generated?: boolean;
}

// ---- one attempt -----------------------------------------------------------

export type NoteKind = "vitals" | "history" | "exam" | "test" | "own" | "alert";
export interface Note { at: number; kind: NoteKind; text: string; abnormal: boolean; ref?: string; tag?: string }
export interface Order { test: string; at: number; ready: number; read?: number }
export interface Step { at: number; label: string; key?: boolean; do?: ActionRef }
export type Level = "study" | "exam" | "hard";

export interface Decision { dx: string; findings: string[]; treatments: string[]; disposition: Disposition }

export interface Encounter {
  id: string;
  caseId: string;
  level: Level;
  timing: "clock" | "instant";
  startedAt: number;
  /** Case clock, in simulated minutes. */
  clock: number;
  /** The minute the patient arrived. 0 for a single case; later for patients in an emergency shift, who share one clock. */
  t0?: number;
  asked: string[];
  /** Questions typed in the student's own words that matched nothing stored. */
  unmatched: number;
  examined: string[];
  orders: Order[];
  /** Treatments started before the final decision, with the minute they were given. */
  given: { id: string; at: number }[];
  notes: Note[];
  suspects: string[];
  /** Clock minute the right diagnosis first appeared on the list, if it did. */
  firstRight?: number;
  hints: number;
  worsened: boolean;
  decision?: Decision;
  closing: Record<string, "strong" | "weak" | "own">;
  ownWords: Record<string, string>;
  steps: Step[];
  done: boolean;
}

export interface AreaScore { got: number; of: number }
export interface Debrief {
  total: number;
  capped: boolean;
  capReason?: string;
  gathering: AreaScore;
  decisions: AreaScore;
  efficiency: AreaScore;
  communication: AreaScore;
  hintsLost: number;
  critical: { label: string; done: boolean; atMin?: number; inTime: boolean };
  missed: { text: string; kind: string }[];
  unneeded: { text: string; kind: string }[];
  dxRight: boolean;
  headline: string;
  billOrdered: number;
  billNeeded: number;
}

export interface Attempt { id: string; caseId: string; at: number; encounter: Encounter; debrief: Debrief }
