import type { TracingKind } from "../engine/types";

/** Draws an illustrative heart tracing as an SVG path, 600 wide by 120 tall. Not a real recording. */
export function tracingPath(kind: TracingKind, rate: number): string {
  const base = 70;
  const beat = Math.max(46, Math.min(150, Math.round(6000 / Math.max(40, rate))));
  let x = 0, d = `M0 ${base}`, i = 0;
  while (x < 600) {
    const w = kind === "irregular" ? Math.round(beat * [1, 0.62, 1.34, 0.8, 1.18][i % 5]) : beat;
    const u = w / 100;
    const p = kind === "irregular" ? "" : `l${8 * u} 0q${5 * u}-9 ${10 * u} 0`;
    const lead = kind === "irregular" ? `l${6 * u} 2l${6 * u}-3l${6 * u} 2` : p;
    const qrs = `l${6 * u} 0l${3 * u} 5l${5 * u}-46l${6 * u} 58l${4 * u}-17`;
    const st = kind === "st-elevation" ? `l${4 * u}-14q${14 * u}-12 ${26 * u} 14` : `l${8 * u} 0q${9 * u}-13 ${18 * u} 0`;
    d += lead + qrs + st;
    const used = (kind === "irregular" ? 18 : 18) * u + 24 * u + (kind === "st-elevation" ? 30 : 26) * u;
    d += `l${Math.max(2, w - used)} 0`;
    x += w; i += 1;
  }
  return d;
}
