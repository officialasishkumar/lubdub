import { describe, expect, it } from "vitest";
import { CASES } from "../src/cases";
import { checkCase } from "../src/engine/checks";

describe("every case passes every consistency check", () => {
  for (const c of CASES) {
    it(c.id, () => {
      const bad = checkCase(c).filter((x) => !x.pass);
      expect(bad, bad.map((b) => `${b.name}: ${b.detail}`).join("\n")).toEqual([]);
    });
  }
});
