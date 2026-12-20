import { existsSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { caseById } from "../src/cases";
import type { StageRequest } from "../src/openui/compose";
import { deflect, validateStage } from "../src/openui/validate";
import { SYSTEM, judgePrompt, userPrompt } from "./prompts";
import { speakWav, voiceReady, warmVoice } from "./voice";

// A small server whose only job is to keep the model key off the browser. Any OpenAI-compatible
// endpoint works (the OpenUI gateway, Gemini, OpenAI and others); see .env.example.

try { process.loadEnvFile(resolve(".env")); } catch { /* no .env file: the app runs on its built-in composer */ }
const KEY = process.env.LLM_API_KEY ?? "";
const BASE = (process.env.LLM_BASE_URL ?? "https://api.thesys.dev/v1").replace(/\/$/, "");
const MODEL = process.env.LLM_MODEL ?? "";
const on = () => !!KEY && !!MODEL && process.env.LUBDUB_NO_MODEL !== "1";
const KINDS = ["ask", "examine", "results", "debrief", "hint", "consult", "reply", "review"];

async function chat(system: string, user: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: JSON.stringify({ model: MODEL, temperature: 0.5, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    signal,
  });
  if (!res.ok) throw new Error(`the model service answered ${res.status}`);
  const data: any = await res.json();
  const text = data?.choices?.[0]?.message?.content;
  if (typeof text !== "string" || !text.trim()) throw new Error("the model sent back nothing");
  return text.replace(/^\s*```[a-z-]*\n?/i, "").replace(/\n?```\s*$/, "").trim();
}

// At most 40 model calls a minute from one address, so a public deployment cannot be drained.
const hits = new Map<string, number[]>();
function limited(ip: string): boolean {
  const now = Date.now(), list = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > 40;
}

const app = new Hono();
// The app may be served from somewhere else (a static host) and call this server from there.
const ALLOWED = (process.env.ALLOWED_ORIGINS ?? "").split(",").map((x) => x.trim()).filter(Boolean);
const allowed = (origin: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) || /^https:\/\/lubdub[a-z0-9-]*\.vercel\.app$/.test(origin) || ALLOWED.includes(origin);
app.use("/api/*", cors({ origin: (origin) => (allowed(origin) ? origin : null), allowMethods: ["GET", "POST", "OPTIONS"], allowHeaders: ["content-type"], maxAge: 86400 }));
app.get("/api/health", (c) => c.json({ model: on() ? MODEL : null, voice: voiceReady() }));

// One line of speech in a natural voice. The words come from the case or the composed screen.
app.post("/api/speak", async (c) => {
  if (!voiceReady()) return c.json({ error: "natural voices are not available" }, 503);
  if (limited(c.req.header("x-forwarded-for")?.split(",")[0] ?? "local")) return c.json({ error: "too many requests, slow down" }, 429);
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: "the request was not JSON" }, 400); }
  try {
    const wav = await speakWav(String(body?.text ?? ""), String(body?.voice ?? ""), Number(body?.speed ?? 1));
    return c.body(new Uint8Array(wav), 200, { "content-type": "audio/wav", "cache-control": "private, max-age=3600" });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "could not speak" }, voiceReady() ? 400 : 503);
  }
});

app.post("/api/compose", async (c) => {
  if (!on()) return c.json({ error: "no model is configured" }, 503);
  if (limited(c.req.header("x-forwarded-for")?.split(",")[0] ?? "local")) return c.json({ error: "too many requests, slow down" }, 429);
  let r: StageRequest;
  try { r = await c.req.json(); } catch { return c.json({ error: "the request was not JSON" }, 400); }
  const file = caseById(String(r?.caseId));
  if (!file || !KINDS.includes(r.kind) || !r.e || r.e.caseId !== file.id || JSON.stringify(r).length > 60_000) return c.json({ error: "the request is not about a known case" }, 400);
  if (r.kind === "debrief" && !r.debrief) return c.json({ error: "a debrief needs its marks" }, 400);
  if (r.kind === "examine" && !(r.area && r.method)) return c.json({ error: "an examination needs an area and a method" }, 400);
  const started = Date.now();
  const user = userPrompt(file, r);
  let reason = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const program = await chat(SYSTEM, attempt ? `${user}\n\nYour last program was rejected because it ${reason}. Write it again, correctly.` : user, AbortSignal.timeout(25_000));
      const v = validateStage(file, r, program);
      // A typed question that matches nothing stored gets the app's own "I am not sure", not the model's wording.
      if (v.ok) return c.json({ program: r.kind === "ask" && r.typed && !r.fact && !v.fact ? deflect(program, r.who ?? "patient") : program, fact: v.fact ?? null, model: MODEL, ms: Date.now() - started, attempts: attempt + 1 });
      reason = v.reason ?? "was not valid";
      console.warn(`[compose] ${r.kind} for ${file.id} rejected (attempt ${attempt + 1}): it ${reason}\n${program}`);
    } catch (err) {
      return c.json({ error: err instanceof Error ? err.message : "the model could not be reached" }, 502);
    }
  }
  return c.json({ error: `the model's screen was rejected: it ${reason}` }, 422);
});

app.post("/api/judge", async (c) => {
  if (!on()) return c.json({ error: "no model is configured" }, 503);
  if (limited(c.req.header("x-forwarded-for")?.split(",")[0] ?? "local")) return c.json({ error: "too many requests, slow down" }, 429);
  let body: any;
  try { body = await c.req.json(); } catch { return c.json({ error: "the request was not JSON" }, 400); }
  const file = caseById(String(body?.caseId));
  const parts: Record<string, string> = {};
  for (const p of file?.closing ?? []) if (typeof body?.parts?.[p.key] === "string" && body.parts[p.key].trim()) parts[p.key] = body.parts[p.key];
  if (!file || !Object.keys(parts).length) return c.json({ error: "nothing to judge" }, 400);
  try {
    const text = await chat("You mark short spoken handovers and patient explanations written by medical students. You answer with JSON only.", judgePrompt(file, parts), AbortSignal.timeout(20_000));
    const raw = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    const judged: Record<string, boolean> = {};
    for (const k of Object.keys(parts)) if (typeof raw[k] === "boolean") judged[k] = raw[k];
    return c.json({ judged, model: MODEL });
  } catch (err) {
    return c.json({ error: err instanceof Error ? err.message : "could not judge" }, 502);
  }
});

// In production the same server hands out the built app.
const DIST = resolve("dist");
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".png": "image/png", ".ico": "image/x-icon", ".woff2": "font/woff2" };
app.get("*", (c) => {
  if (!existsSync(DIST)) return c.text("This is the LubDub server. The app itself has not been built here: run `npm run build`, or use `npm run dev`.", 404);
  const wanted = resolve(join(DIST, decodeURIComponent(new URL(c.req.url).pathname)));
  const file = wanted.startsWith(DIST) && existsSync(wanted) && extname(wanted) ? wanted : join(DIST, "index.html");
  return c.body(readFileSync(file), 200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream", "cache-control": file.endsWith("index.html") ? "no-cache" : "public, max-age=31536000, immutable" });
});

warmVoice();
const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`LubDub server on http://localhost:${port} · model: ${on() ? MODEL : "none (built-in composer)"}`));
