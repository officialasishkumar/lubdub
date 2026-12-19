// Asks a running server (npm run dev, or npm start) to compose one screen of each kind with the
// configured model, and reports whether each passed the checks. Usage: npx tsx scripts/live-check.ts [url] [kinds]
import { CASES } from "../src/cases";
import * as E from "../src/engine/encounter";
import { score } from "../src/engine/scoring";
import type { StageRequest } from "../src/openui/compose";

const base = process.argv[2] ?? "http://localhost:8787";
const only = process.argv[3]?.split(",");
const c = CASES[0];
let e = E.start(c, "study", "clock", "live", 0);
const reqs: [string, StageRequest][] = [];
reqs.push(["opening", { kind: "ask", caseId: c.id, e }]);
e = E.ask(c, e, "spread");
reqs.push(["answer", { kind: "ask", caseId: c.id, e, fact: "spread" }]);
reqs.push(["typed", { kind: "ask", caseId: c.id, e, typed: "have you been puffing on cigarettes?" }]);
reqs.push(["typed-none", { kind: "ask", caseId: c.id, e, typed: "which cricket team do you support?" }]);
e = E.examine(c, e, "heart", "listen");
reqs.push(["examine", { kind: "examine", caseId: c.id, e, area: "heart", method: "listen" }]);
reqs.push(["hint", { kind: "hint", caseId: c.id, e }]);
e = E.order(c, e, ["ecg", "troponin", "cxr", "fbc"]);
while (E.pending(e).length) e = E.waitForNext(c, e);
reqs.push(["results", { kind: "results", caseId: c.id, e }]);
e = E.decide(c, e, { dx: "mi", findings: ["ask:spread", "test:ecg"], treatments: ["aspirin", "pci"], disposition: "admit" });
e = E.close(c, e, { S: "strong", B: "weak", A: "strong", R: "strong" }, {});
reqs.push(["debrief", { kind: "debrief", caseId: c.id, e, debrief: score(c, e) }]);

const health = await fetch(`${base}/api/health`).then((r) => r.json());
console.log("model:", health.model);
let ok = 0, n = 0;
for (const [name, r] of reqs) {
  if (only && !only.includes(name)) continue;
  n += 1;
  const t = Date.now();
  const res = await fetch(`${base}/api/compose`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) });
  const j: any = await res.json();
  if (res.ok) ok += 1;
  console.log(`\n=== ${name}: ${res.status} in ${Date.now() - t} ms${j.attempts ? `, ${j.attempts} attempt(s)` : ""}${j.fact ? `, matched fact: ${j.fact}` : ""}`);
  console.log(res.ok ? j.program : j.error);
}
console.log(`\n${ok} of ${n} screens accepted`);
process.exit(ok === n ? 0 : 1);
