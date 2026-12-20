// Where the server lives. Empty means "the same place as the page": that is how it runs on your
// own machine, and when one server hands out both the app and its answers. A hosted copy can keep
// its server somewhere else, and names it when the app is built (VITE_API_BASE).
export const API = String(import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");

export interface Health { model: string | null; voice: boolean }
let found: Promise<Health> | undefined, up = false;

/**
 * Find the server. A free host puts an idle server to sleep and takes up to a minute to start it
 * again, so a distant server is knocked on until it answers. The app calls this as soon as it
 * opens: by the time a patient is on screen, the server is usually awake.
 */
export function wake(): Promise<Health> {
  found ??= (async () => {
    const tries = API ? 40 : 1; // about two minutes for a sleeping server; one go for a local one
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(`${API}/api/health`, { signal: AbortSignal.timeout(API ? 20_000 : 5_000) });
        if (r.ok) { const j = await r.json(); up = true; return { model: j.model ?? null, voice: !!j.voice }; }
      } catch { /* still asleep, or not there at all */ }
      if (i < tries - 1) await new Promise((done) => setTimeout(done, 3000));
    }
    return { model: null, voice: false };
  })();
  return found;
}
/** Has the server answered yet? Until it has, the app does not wait for it: it writes its own screens. */
export const serverUp = () => up;
/** True while a distant server has been called but has not answered. */
export const waking = () => !!API && !up;
