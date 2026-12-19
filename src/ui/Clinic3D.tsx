import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CaseFile } from "../engine/types";

// The clinic as a real 3D model: drag to turn it, scroll or pinch to zoom, click the floor to
// walk there, click a patient to walk up to them. One floor square is one unit; x runs along
// the consulting rooms, z towards the emergency bay, y is up.

export interface Spot { c: CaseFile; gx: number; gy: number }
interface Props { spots: Spot[]; pos: { gx: number; gy: number }; near: string; day: boolean; onMove: (gx: number, gy: number) => void; onFail: () => void }

const NIGHT = { floor: "#3B4290", side: "#262B63", wall: "#2E3474", cap: "#6C73B8", part: "#262B63", panel: "#5A5470", pole: "#8E93D8", ink: "#1B1F4A", ambient: 2.6, sun: 0.9 };
const DAY = { floor: "#F4E0B4", side: "#DDBD80", wall: "#FBEFD2", cap: "#5E86A0", part: "#B3DBEC", panel: "#FFC233", pole: "#8E93D8", ink: "#1B1F4A", ambient: 2.7, sun: 0.8 };
const ROOMS: [string, number, number, number, number, string][] = [
  ["HEART", 0.25, 0.35, 3.75, 3.8, "#FF9B80"], ["LUNGS", 4.25, 0.35, 7.75, 3.8, "#9AD7FF"], ["ABDOMEN", 8.25, 0.35, 11.75, 3.8, "#FFD466"], ["HORMONES", 12.25, 0.35, 15.75, 3.8, "#D9C7FF"],
  ["NERVES", 6.25, 7.85, 9.75, 11.8, "#8BE5C8"], ["EMERGENCY", 10.25, 7.85, 15.75, 11.8, "#FFB8A3"],
];
/** One icon per area, drawn in a 24 by 24 box. */
const ICON: Record<string, string> = {
  HEART: "M12 21C5 15 2 11.5 2 8a5 5 0 0 1 10-1.5A5 5 0 0 1 22 8c0 3.5-3 7-10 13z",
  LUNGS: "M11 2h2v7h-2zM10.5 8c-4 1-7.5 5-7.5 10 0 2 1 3 3 3 3 0 4.5-1.5 4.5-4zM13.5 8c4 1 7.5 5 7.5 10 0 2-1 3-3 3-3 0-4.5-1.5-4.5-4z",
  ABDOMEN: "M9 2h3v6c1-1 2-1.500 3.500-1.500C18.500 6.500 21 9 21 13c0 5-4 8-9 8a7 7 0 0 1-7-7c0-4 4-5 4-7z",
  HORMONES: "M12 2c4 5 7 8.500 7 12a7 7 0 0 1-14 0c0-3.500 3-7 7-12z",
  NERVES: "M13 2 4 14h6l-1 8 9-12h-6z",
  EMERGENCY: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  RECEPTION: "M11 2h2v2.100a7 7 0 0 1 6 6.900v5H5v-5a7 7 0 0 1 6-6.900zM3 17.500h18V21H3z",
};
/** Where each area's sign stands: x, z, and the colour of its badge. */
const SIGNS: [string, number, number, string][] = [["HEART", 2, 0.02, "#FF9B80"], ["LUNGS", 6, 0.02, "#9AD7FF"], ["ABDOMEN", 10, 0.02, "#FFD466"], ["HORMONES", 14, 0.02, "#D9C7FF"], ["NERVES", 6.6, 7.9, "#8BE5C8"], ["EMERGENCY", 10.7, 7.9, "#FFB8A3"], ["RECEPTION", 0.6, 8.4, "#FF7A59"]];
const BEDS: [number, number][] = [[0.59, 0.39], [4.49, 0.39], [8.59, 0.39], [12.59, 0.39], [6.59, 8.19], [10.19, 7.79]];
const LAMPS: [number, number][] = [[4.0, 4.3], [12.0, 4.3], [8.0, 7.3], [15.6, 7.3]];
const HOME = new THREE.Vector3(0.612, 0.5, 0.612).multiplyScalar(40);
const CENTRE = new THREE.Vector3(8, 0.5, 6);

export default function Clinic3D({ spots, pos, near, day, onMove, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ pos, near, onMove });
  live.current = { pos, near, onMove };
  const api = useRef<{ reset: () => void } | null>(null);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { onFail(); return; }
    const P = day ? DAY : NIGHT;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab;outline:none";
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight("#ffffff", P.ambient));
    const sun = new THREE.DirectionalLight("#ffffff", P.sun);
    sun.position.set(6, 14, 10);
    scene.add(sun);
    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 200);
    camera.position.copy(CENTRE).add(HOME);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.copy(CENTRE);
    controls.enablePan = false; controls.enableDamping = true; controls.dampingFactor = 0.12; controls.rotateSpeed = 0.7;
    controls.minPolarAngle = 0.15; controls.maxPolarAngle = 1.3; controls.minZoom = 0.6; controls.maxZoom = 3.2;
    controls.update();

    const trash: { dispose: () => void }[] = [];
    const mat = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => { const m = new THREE.MeshLambertMaterial({ color, ...extra }); trash.push(m); return m; };
    const geo = <T extends THREE.BufferGeometry>(g: T) => { trash.push(g); return g; };
    /** A box given by its floor rectangle, its base height and its height. */
    const box = (x0: number, z0: number, x1: number, z1: number, y0: number, h: number, color: string, parent: THREE.Object3D = scene) => {
      const m = new THREE.Mesh(geo(new THREE.BoxGeometry(x1 - x0, h, z1 - z0)), mat(color));
      m.position.set((x0 + x1) / 2, y0 + h / 2, (z0 + z1) / 2);
      parent.add(m);
      return m;
    };
    const label = (text: string, w: number, h: number, color: string, bg?: string, icon?: string) => {
      const cv = document.createElement("canvas");
      cv.width = 512; cv.height = Math.round((512 * h) / w);
      const g = cv.getContext("2d")!;
      if (bg) { g.fillStyle = bg; g.beginPath(); (g as any).roundRect?.(0, 0, cv.width, cv.height, cv.height / 2); g.fill(); }
      g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
      const left = icon ? cv.height * 1.05 : 0; // room for the icon before the word
      if (icon) { const k = (cv.height * 0.8) / 24; g.save(); g.translate(cv.height * 0.1, cv.height * 0.1); g.scale(k, k); g.fill(new Path2D(icon)); g.restore(); }
      let size = cv.height * (bg ? 0.62 : 0.9);
      g.font = `800 ${size}px "Baloo 2", "DM Sans", sans-serif`;
      while (g.measureText(text).width > (cv.width - left) * 0.92 && size > 10) { size -= 4; g.font = `800 ${size}px "Baloo 2", "DM Sans", sans-serif`; }
      g.fillText(text, left + (cv.width - left) / 2, cv.height / 2 + size * 0.06);
      const t = new THREE.CanvasTexture(cv);
      t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      trash.push(t);
      return t;
    };

    // The island, the room floors and their names
    const floor = new THREE.Mesh(geo(new THREE.BoxGeometry(16, 0.64, 12)), [mat(P.side), mat(P.side), mat(P.floor), mat(P.side), mat(P.side), mat(P.side)]);
    floor.position.set(8, -0.32, 6);
    scene.add(floor);
    const flat = (x0: number, z0: number, x1: number, z1: number, y: number, m: THREE.Material) => {
      const p = new THREE.Mesh(geo(new THREE.PlaneGeometry(x1 - x0, z1 - z0)), m);
      p.rotation.x = -Math.PI / 2; p.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
      scene.add(p);
      return p;
    };
    const words: (() => void)[] = [];
    for (const [name, x0, z0, x1, z1, color] of ROOMS) {
      flat(x0, z0, x1, z1, 0.012, mat(color));
      words.push(() => { const m = new THREE.MeshBasicMaterial({ map: label(name, x1 - x0 - 0.5, 0.62, P.ink, undefined, ICON[name]), transparent: true, opacity: 0.85, depthWrite: false }); trash.push(m); flat(x0 + 0.25, z1 - 0.8, x1 - 0.25, z1 - 0.18, 0.02, m); });
    }
    words.push(() => { const m = new THREE.MeshBasicMaterial({ map: label("RECEPTION", 4.4, 0.8, day ? P.ink : "#8E93D8", undefined, ICON.RECEPTION), transparent: true, opacity: 0.8, depthWrite: false }); trash.push(m); flat(0.4, 10.9, 4.8, 11.7, 0.02, m); });
    for (let i = 0; i < 7; i++) flat(1.2 + i * 2.2, 5.72, 2.1 + i * 2.2, 5.84, 0.014, mat("#FFC233")); // the corridor line

    // Outer walls on the two far sides, with windows and pictures; low partitions between rooms
    box(-0.25, -0.25, 16, 0, 0, 1.55, P.wall); box(-0.25, -0.25, 16, 0, 1.55, 0.1, P.cap);
    box(-0.25, 0, 0, 12, 0, 1.55, P.wall); box(-0.25, 0, 0, 12, 1.55, 0.1, P.cap);
    for (const x of [1.3, 5.3, 9.3, 13.3]) box(x, 0, x + 1.3, 0.04, 0.6, 0.68, P.panel);
    for (const z of [1.2, 7.8]) box(0, z, 0.04, z + 1.3, 0.6, 0.68, "#9AD7FF");
    for (const x of [3.9, 7.9, 11.9]) { box(x, 0, x + 0.2, 3.6, 0, 0.82, P.part); box(x, 0, x + 0.2, 3.6, 0.82, 0.06, P.cap); }
    for (const x of [5.9, 9.9]) { box(x, 7.6, x + 0.2, 12, 0, 0.82, P.part); box(x, 7.6, x + 0.2, 12, 0.82, 0.06, P.cap); }

    // Furniture
    for (const [x, z] of BEDS) { box(x, z, x + 1.9, z + 1.0, 0, 0.34, "#C9CCE8"); box(x, z, x + 1.9, z + 1.0, 0.34, 0.09, "#FFFFFF"); box(x + 0.7, z - 0.02, x + 1.92, z + 1.02, 0.36, 0.11, "#5BD6B3"); box(x + 0.08, z + 0.2, x + 0.5, z + 0.8, 0.43, 0.08, "#E4E4EE"); }
    box(11.3, 8.5, 14.2, 9.9, 0, 0.7, "#E4E4EE"); box(11.3, 8.5, 14.2, 9.9, 0.7, 0.1, "#FFFFFF"); box(11.75, 8.48, 14.22, 9.92, 0.8, 0.1, "#FF7A59"); box(12.1, 8.7, 12.6, 9.2, 0.9, 0.16, "#FFC233");
    box(0.4, 8.0, 3.2, 8.8, 0, 0.82, "#FF7A59"); box(0.35, 7.95, 3.25, 8.85, 0.82, 0.06, "#C24A2B");
    box(0.62, 6.72, 0.98, 7.08, 0, 0.3, "#C24A2B");
    const bush = new THREE.Mesh(geo(new THREE.SphereGeometry(0.38, 14, 10)), mat("#2B9C7C")); bush.position.set(0.8, 0.62, 6.9); scene.add(bush);
    const glowTex = (() => { const cv = document.createElement("canvas"); cv.width = cv.height = 128; const g = cv.getContext("2d")!; const r = g.createRadialGradient(64, 64, 4, 64, 64, 64); r.addColorStop(0, "rgba(255,194,51,.75)"); r.addColorStop(1, "rgba(255,194,51,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); const t = new THREE.CanvasTexture(cv); trash.push(t); return t; })();
    for (const [x, z] of LAMPS) {
      const pole = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.035, 0.035, 1.2, 8)), mat(P.pole)); pole.position.set(x, 0.6, z); scene.add(pole);
      const head = new THREE.Mesh(geo(new THREE.BoxGeometry(0.24, 0.3, 0.24)), mat("#FFC233", { emissive: "#FFC233", emissiveIntensity: day ? 0 : 0.6 })); head.position.set(x, 1.3, z); scene.add(head);
      if (!day) { const sm = new THREE.SpriteMaterial({ map: glowTex, depthWrite: false, transparent: true }); trash.push(sm); const s = new THREE.Sprite(sm); s.scale.set(1.9, 1.9, 1); s.position.set(x, 1.3, z); scene.add(s); }
    }

    // A round sign with the area's icon, on a post, always facing the viewer
    for (const [name, x, z, color] of SIGNS) {
      const tall = z < 1 ? 2.25 : 1.75;
      const post = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.035, 0.035, tall, 8)), mat(P.pole)); post.position.set(x, tall / 2, z); scene.add(post);
      const cv = document.createElement("canvas"); cv.width = cv.height = 160;
      const g = cv.getContext("2d")!;
      g.fillStyle = "#1B1F4A"; g.beginPath(); g.arc(80, 80, 78, 0, Math.PI * 2); g.fill();
      g.fillStyle = color; g.beginPath(); g.arc(80, 80, 66, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#1B1F4A"; g.translate(80 - 12 * 3.7, 80 - 12 * 3.7); g.scale(3.7, 3.7); g.fill(new Path2D(ICON[name]));
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; trash.push(t);
      const sm = new THREE.SpriteMaterial({ map: t, transparent: true }); trash.push(sm);
      const sign = new THREE.Sprite(sm); sign.scale.set(0.95, 0.95, 1); sign.position.set(x, tall + 0.35, z); scene.add(sign);
    }

    // People
    const shadowMat = new THREE.MeshBasicMaterial({ color: "#000000", transparent: true, opacity: 0.2, depthWrite: false }); trash.push(shadowMat);
    const person = (body: string, skin: string, hair: string) => {
      const g = new THREE.Group();
      const sh = new THREE.Mesh(geo(new THREE.CircleGeometry(0.3, 20)), shadowMat); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.022; g.add(sh);
      const b = new THREE.Mesh(geo(new THREE.CapsuleGeometry(0.2, 0.3, 6, 14)), mat(body)); b.position.y = 0.4; g.add(b);
      const h = new THREE.Mesh(geo(new THREE.SphereGeometry(0.19, 18, 14)), mat(skin)); h.position.y = 0.92; g.add(h);
      const hr = new THREE.Mesh(geo(new THREE.SphereGeometry(0.2, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2)), mat(hair)); hr.position.y = 0.94; g.add(hr);
      scene.add(g);
      return g;
    };
    const tag = (text: string, bg: string) => { const sm = new THREE.SpriteMaterial({ map: label(text, 2.2, 0.7, "#1B1F4A", bg), depthTest: false, transparent: true }); trash.push(sm); const s = new THREE.Sprite(sm); s.scale.set(1.25, 0.4, 1); s.renderOrder = 10; return s; };
    const pickable: THREE.Object3D[] = [floor];
    const patients = spots.map((s) => {
      const g = person(s.c.look.body, s.c.look.skin, s.c.look.hair);
      g.position.set(s.gx, 0, s.gy);
      g.traverse((o) => { o.userData.caseId = s.c.id; });
      const gem = new THREE.Mesh(geo(new THREE.OctahedronGeometry(0.17)), mat(s.c.urgency === "Critical" ? "#FF7A59" : "#FFC233", { emissive: s.c.urgency === "Critical" ? "#FF7A59" : "#FFC233", emissiveIntensity: 0.35 }));
      gem.scale.set(1, 1.35, 1); gem.position.y = 1.55; g.add(gem);
      const ring = new THREE.Mesh(geo(new THREE.RingGeometry(0.36, 0.46, 32)), new THREE.MeshBasicMaterial({ color: "#FFC233", transparent: true, depthWrite: false })); trash.push(ring.material as THREE.Material);
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; ring.visible = false; g.add(ring);
      let name: THREE.Sprite | undefined;
      words.push(() => { name = tag(s.c.name, "#FFF7E8"); name.position.y = 2.05; name.visible = false; g.add(name); });
      pickable.push(g);
      return { id: s.c.id, g, gem, ring, name: () => name };
    });
    person("#FFF7E8", "#E0A77A", "#3A2415").position.set(2.4, 0, 8.95); // at the reception desk
    const doctor = person("#FFFFFF", "#C98B5E", "#1B1F4A");
    const tie = new THREE.Mesh(geo(new THREE.BoxGeometry(0.08, 0.26, 0.06)), mat("#5BD6B3")); tie.position.set(0.14, 0.52, 0.14); doctor.add(tie);
    const halo = new THREE.Mesh(geo(new THREE.RingGeometry(0.4, 0.5, 36)), new THREE.MeshBasicMaterial({ color: "#FFC233", transparent: true, depthWrite: false })); trash.push(halo.material as THREE.Material);
    halo.rotation.x = -Math.PI / 2; halo.position.y = 0.03; doctor.add(halo);
    words.push(() => { const you = tag("You", "#FFC233"); you.scale.set(0.8, 0.4, 1); you.position.y = 1.55; doctor.add(you); });
    doctor.position.set(pos.gx, 0, pos.gy);
    const friend = new THREE.Group();
    const fb = new THREE.Mesh(geo(new THREE.SphereGeometry(0.3, 20, 16)), mat("#FFC233")); fb.scale.set(1, 1.05, 1); fb.position.y = 0.42; friend.add(fb);
    const belly = new THREE.Mesh(geo(new THREE.SphereGeometry(0.2, 16, 12)), mat("#FFF7E8")); belly.position.set(0.12, 0.38, 0.12); friend.add(belly);
    for (const [ex, ez] of [[0.26, 0.1], [0.1, 0.26]]) { const eye = new THREE.Mesh(geo(new THREE.SphereGeometry(0.045, 10, 8)), mat("#1B1F4A")); eye.position.set(ex, 0.56, ez); friend.add(eye); }
    const stalk = new THREE.Mesh(geo(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6)), mat("#C98A00")); stalk.position.set(0, 0.85, 0); friend.add(stalk);
    const bulb = new THREE.Mesh(geo(new THREE.SphereGeometry(0.08, 12, 10)), mat("#FFF7E8", { emissive: "#FFE9A8", emissiveIntensity: 0.9 })); bulb.position.set(0, 1.03, 0); friend.add(bulb);
    const fs = new THREE.Mesh(geo(new THREE.CircleGeometry(0.28, 20)), shadowMat); fs.rotation.x = -Math.PI / 2; fs.position.y = 0.022; friend.add(fs);
    friend.position.set(pos.gx - 1.1, 0, pos.gy + 0.9);
    scene.add(friend);

    // Text needs the page's fonts; draw it once they are ready.
    let gone = false;
    void (document.fonts?.load('800 40px "Baloo 2"') ?? Promise.resolve()).catch(() => undefined).then(() => { if (!gone) words.forEach((w) => w()); });

    const fit = () => {
      const w = el.clientWidth || 800, h = el.clientHeight || 520;
      renderer.setSize(w, h, false);
      const aspect = w / h;
      const hy = Math.max(6.7, 10.7 / aspect); // tall enough for the walls and signs, wide enough for the whole floor
      camera.left = -hy * aspect; camera.right = hy * aspect; camera.top = hy; camera.bottom = -hy;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(fit); ro.observe(el); fit();

    // A press that does not move is a click: on a patient it walks up to them, on the floor it walks there.
    const ray = new THREE.Raycaster();
    let down: { x: number; y: number } | null = null;
    const onDown = (ev: PointerEvent) => { down = { x: ev.clientX, y: ev.clientY }; renderer.domElement.style.cursor = "grabbing"; };
    const onUp = (ev: PointerEvent) => {
      renderer.domElement.style.cursor = "grab";
      if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 6) { down = null; return; }
      down = null;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(pickable, true)[0];
      if (!hit) return;
      const id = hit.object.userData.caseId as string | undefined;
      const s = id ? spots.find((x) => x.c.id === id) : undefined;
      if (s) live.current.onMove(s.gx + 0.75, s.gy + 0.75);
      else if (hit.point.y > -0.05) live.current.onMove(hit.point.x, hit.point.z);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);
    api.current = { reset: () => { camera.position.copy(CENTRE).add(HOME); camera.zoom = 1; camera.updateProjectionMatrix(); controls.target.copy(CENTRE); controls.update(); } };

    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const clock = new THREE.Clock();
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const t = clock.getElapsedTime(), { pos: p, near: n } = live.current;
      const k = still ? 1 : 0.14;
      doctor.position.x += (p.gx - doctor.position.x) * k; doctor.position.z += (p.gy - doctor.position.z) * k;
      const fx = Math.max(0.4, p.gx - 1.1), fz = Math.min(11.6, p.gy + 0.9);
      friend.position.x += (fx - friend.position.x) * (still ? 1 : 0.06); friend.position.z += (fz - friend.position.z) * (still ? 1 : 0.06);
      if (!still) { friend.position.y = 0.06 + Math.sin(t * 3) * 0.05; (halo.material as THREE.MeshBasicMaterial).opacity = 0.55 + Math.sin(t * 4) * 0.35; }
      for (const [i, q] of patients.entries()) {
        const on = q.id === n;
        q.ring.visible = on; const nm = q.name(); if (nm) nm.visible = on;
        if (!still) { q.gem.position.y = 1.55 + Math.sin(t * 2.4 + i) * 0.07; q.gem.rotation.y = t * 1.2 + i; }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    frame();

    return () => {
      gone = true; cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      renderer.domElement.removeEventListener("pointerdown", onDown); renderer.domElement.removeEventListener("pointerup", onUp);
      trash.forEach((x) => x.dispose()); renderer.dispose(); renderer.domElement.remove(); api.current = null;
    };
    // The scene is rebuilt only when the theme or the set of patients changes.
  }, [day, spots]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div style={{ position: "relative" }}>
      <div ref={host} data-testid="clinic-3d" role="img" aria-label="The clinic as a 3D model: consulting rooms, a corridor, reception and the emergency bay, with patients waiting. Use the arrow buttons to walk." style={{ width: "100%", aspectRatio: "1320 / 850", minHeight: 360 }} />
      <button className="btn btn-dark" style={{ position: "absolute", right: 0, top: 0, minHeight: 40, fontSize: 14 }} onClick={() => api.current?.reset()}>Reset the view</button>
    </div>
  );
}
