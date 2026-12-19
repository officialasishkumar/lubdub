import type { CaseFile } from "../engine/types";
import { ramesh } from "./ramesh";
import { meera } from "./meera";
import { arjun } from "./arjun";
import { lakshmi } from "./lakshmi";
import { kabir } from "./kabir";
import { savitri } from "./savitri";

/** The six core cases, in the order the case list shows them. */
export const CASES: CaseFile[] = [ramesh, meera, arjun, lakshmi, kabir, savitri];
export const caseById = (id: string) => CASES.find((c) => c.id === id);
