import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import * as THREE from "three";
import type { CaseFile } from "../engine/types";
import { makeWorldAudio } from "./worldAudio";

// The game world. Two places share one small engine: the town, where you drive an ambulance to
// house calls, and the inside of the clinic, where you walk. The camera follows you; keys, a
// held arrow button or a click on the ground move you; standing in a lit zone offers an action.
// Distances are in world units; layouts are written in "blocks" and scaled by K.

export type Place = "town" | "clinic";
export interface Zone { id: string; kind: "patient" | "inside" | "town" | "shift" | "cases"; x: number; z: number; r: number; caseId?: string; where: string }
export interface WorldHandle { goTo: (zoneId: string) => void; hold: (dx: number, dz: number) => void; resetView: () => void }
interface Props { place: Place; day: boolean; cases: CaseFile[]; started: boolean; sound: boolean; onZone: (z: Zone | null) => void; onFound: (found: number, of: number) => void; onNearest: (z: Zone, blocks: number) => void; onFail: () => void }

const ICON: Record<string, string> = {
  heart: "M12 21C5 15 2 11.500 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 3.500-3 7-10 13z",
  lungs: "M11 2h2v7h-2zM10.500 8c-4 1-7.500 5-7.500 10 0 2 1 3 3 3 3 0 4.500-1.500 4.500-4zM13.500 8c4 1 7.500 5 7.500 10 0 2-1 3-3 3-3 0-4.500-1.500-4.500-4z",
  stomach: "M9 2h3v6c1-1 2-1.500 3.500-1.500C18.500 6.500 21 9 21 13c0 5-4 8-9 8a7 7 0 0 1-7-7c0-4 4-5 4-7z",
  drop: "M12 2c4 5 7 8.500 7 12a7 7 0 0 1-14 0c0-3.500 3-7 7-12z",
  bolt: "M13 2 4 14h6l-1 8 9-12h-6z",
  cross: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
  bell: "M11 2h2v2.100a7 7 0 0 1 6 6.900v5H5v-5a7 7 0 0 1 6-6.900zM3 17.500h18V21H3z",
  star: "M12 2l3 6.500 7 .900-5.100 4.900 1.300 7L12 17.800 5.800 21.300l1.300-7L2 9.400l7-.900z",
  pill: "M4.200 19.800a5.500 5.500 0 0 1 0-7.800l7.800-7.800a5.500 5.500 0 0 1 7.800 7.800L12 19.800a5.500 5.500 0 0 1-7.800 0zM8 8l8 8-4 4-8-8z",
  moon: "M20 14A8 8 0 0 1 9 4a8 8 0 1 0 11 10z",
  door: "M6 2h12v20H6zM14 11h2v2h-2z",
  list: "M4 4h16v4H4zM4 10h16v4H4zM4 16h16v4H4z",
};
const TOKENS = [["heart", "#FF9B80"], ["cross", "#5BD6B3"], ["pill", "#D9C7FF"], ["drop", "#9AD7FF"], ["bolt", "#FFC233"], ["star", "#5BD6B3"], ["moon", "#FFE9A8"], ["bell", "#FF9B80"]];
const HOUSES: [string, number, number, string, string][] = [["ramesh", 12.9, 0.4, "#FF7A59", "Coral house"], ["meera", 16.9, 2.5, "#5BD6B3", "Green house"], ["arjun", 12.9, 9.9, "#9AD7FF", "Blue house"], ["lakshmi", 17.5, 11.3, "#D9C7FF", "Lilac house"], ["kabir", 1.9, 10.3, "#FFC233", "Yellow house"], ["savitri", 5.9, 11.9, "#FFB8A3", "Peach house"]];
const ROOMS: [string, number, number, number, number, string, string][] = [["HEART", 0.25, 0.35, 3.75, 3.8, "#FF9B80", "heart"], ["LUNGS", 4.25, 0.35, 7.75, 3.8, "#9AD7FF", "lungs"], ["ABDOMEN", 8.25, 0.35, 11.75, 3.8, "#FFD466", "stomach"], ["HORMONES", 12.25, 0.35, 15.75, 3.8, "#D9C7FF", "drop"], ["NERVES", 6.25, 7.85, 9.75, 11.8, "#8BE5C8", "bolt"], ["EMERGENCY", 10.25, 7.85, 15.75, 11.8, "#FFB8A3", "cross"]];
const BEDSIDE: Record<string, [number, number, string]> = { ramesh: [2.2, 1.9, "Heart room"], meera: [5.6, 2.2, "Lungs room"], lakshmi: [7.2, 2.2, "Lungs room"], arjun: [10.2, 2.0, "Abdomen room"], kabir: [14.2, 2.0, "Hormones room"], savitri: [8.2, 10.2, "Nerves room"] };
const NIGHT = { ground: "#3B4290", side: "#262B63", road: "#2A2E5C", wall: "#2E3474", cap: "#6C73B8", part: "#262B63", sky: "#1B1F4A", ambient: 1.9, sun: 0.75, sunColor: "#B9C4FF" };
const DAY = { ground: "#BFE3A8", side: "#8FBF7A", road: "#6F7691", wall: "#FBEFD2", cap: "#5E86A0", part: "#B3DBEC", sky: "#CFEAF5", ambient: 2.5, sun: 1.25, sunColor: "#FFF4DA" };
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

const World3D = forwardRef<WorldHandle, Props>(function World3D({ place, day, cases, started, sound, onZone, onFound, onNearest, onFail }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ started, sound, onZone, onFound, onNearest });
  live.current = { started, sound, onZone, onFound, onNearest };
  const ctl = useRef<WorldHandle>({ goTo: () => {}, hold: () => {}, resetView: () => {} });
  useImperativeHandle(ref, () => ({ goTo: (id) => ctl.current.goTo(id), hold: (x, z) => ctl.current.hold(x, z), resetView: () => ctl.current.resetView() }), []);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); } catch { onFail(); return; }
    const town = place === "town";
    const K = town ? 3 : 2.2, W = town ? 22 : 16, D = town ? 16 : 12, P = day ? DAY : NIGHT;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(P.sky);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%;touch-action:none;cursor:grab;outline:none";
    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog(P.sky, town ? 120 : 90, town ? 230 : 170);
    scene.add(new THREE.AmbientLight(day ? "#ffffff" : "#C9D0FF", P.ambient));
    const sun = new THREE.DirectionalLight(P.sunColor, P.sun);
    sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -42; sc.right = 42; sc.top = 42; sc.bottom = -42; sc.near = 1; sc.far = 160; sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    const camera = new THREE.PerspectiveCamera(32, 1, 1, 400);

    const trash: { dispose: () => void }[] = [];
    const solid: [number, number, number, number][] = []; // things you cannot pass through, in world units
    const mat = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => { const m = new THREE.MeshLambertMaterial({ color, ...extra }); trash.push(m); return m; };
    const geo = <T extends THREE.BufferGeometry>(g: T) => { trash.push(g); return g; };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D = scene, shadow = true) => { const o = new THREE.Mesh(geo(g), m); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; };
    /** A box from a floor rectangle in blocks. `block` makes it something you bump into. */
    const box = (x0: number, z0: number, x1: number, z1: number, y0: number, h: number, color: string, block = false, parent: THREE.Object3D = scene) => {
      const o = mesh(new THREE.BoxGeometry((x1 - x0) * K, h * K, (z1 - z0) * K), mat(color), parent);
      o.position.set(((x0 + x1) / 2) * K, (y0 + h / 2) * K, ((z0 + z1) / 2) * K);
      if (block) solid.push([x0 * K, z0 * K, x1 * K, z1 * K]);
      return o;
    };
    const flat = (x0: number, z0: number, x1: number, z1: number, y: number, m: THREE.Material) => { const o = mesh(new THREE.PlaneGeometry((x1 - x0) * K, (z1 - z0) * K), m, scene, false); o.rotation.x = -Math.PI / 2; o.position.set(((x0 + x1) / 2) * K, y, ((z0 + z1) / 2) * K); return o; };
    const texture = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; trash.push(t); return t; };
    const words = (text: string, ratio: number, color: string, bg?: string, icon?: string) => {
      const cv = document.createElement("canvas"); cv.width = 512; cv.height = Math.round(512 / ratio);
      const g = cv.getContext("2d")!;
      if (bg) { g.fillStyle = bg; g.beginPath(); (g as any).roundRect?.(0, 0, cv.width, cv.height, cv.height / 2); g.fill(); }
      g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
      const left = icon ? cv.height * 1.05 : 0;
      if (icon) { const k = (cv.height * 0.8) / 24; g.save(); g.translate(cv.height * 0.1, cv.height * 0.1); g.scale(k, k); g.fill(new Path2D(ICON[icon])); g.restore(); }
      let size = cv.height * (bg ? 0.62 : 0.9);
      const font = () => { g.font = `800 ${size}px "Baloo 2", "DM Sans", sans-serif`; };
      font(); while (g.measureText(text).width > (cv.width - left) * 0.92 && size > 10) { size -= 4; font(); }
      g.fillText(text, left + (cv.width - left) / 2, cv.height / 2 + size * 0.06);
      return texture(cv);
    };
    const badge = (icon: string, color: string) => {
      const cv = document.createElement("canvas"); cv.width = cv.height = 160; const g = cv.getContext("2d")!;
      g.fillStyle = "#1B1F4A"; g.beginPath(); g.arc(80, 80, 78, 0, 7); g.fill(); g.fillStyle = color; g.beginPath(); g.arc(80, 80, 66, 0, 7); g.fill();
      g.fillStyle = "#1B1F4A"; g.translate(80 - 12 * 3.7, 80 - 12 * 3.7); g.scale(3.7, 3.7); g.fill(new Path2D(ICON[icon]));
      const sm = new THREE.SpriteMaterial({ map: texture(cv), transparent: true }); trash.push(sm);
      return new THREE.Sprite(sm);
    };
    const tag = (text: string, bg: string, w = 3) => { const sm = new THREE.SpriteMaterial({ map: words(text, 3.2, "#1B1F4A", bg), depthTest: false, transparent: true }); trash.push(sm); const s = new THREE.Sprite(sm); s.scale.set(w, w / 3.2, 1); s.renderOrder = 10; return s; };
    const late: (() => void)[] = []; // anything with text waits for the page's fonts
    const floorText = (text: string, x0: number, z0: number, x1: number, z1: number, color: string, icon?: string, opacity = 0.85) => late.push(() => { const m = new THREE.MeshBasicMaterial({ map: words(text, (x1 - x0) / (z1 - z0), color, undefined, icon), transparent: true, opacity, depthWrite: false }); trash.push(m); flat(x0, z0, x1, z1, 0.05, m); });
    const sign = (icon: string, color: string, x: number, z: number, tall: number) => { const p = mesh(new THREE.CylinderGeometry(0.07, 0.07, tall, 8), mat("#8E93D8")); p.position.set(x * K, tall / 2, z * K); const s = badge(icon, color); s.scale.set(1.9, 1.9, 1); s.position.set(x * K, tall + 0.8, z * K); scene.add(s); };
    const glowTex = (() => { const cv = document.createElement("canvas"); cv.width = cv.height = 128; const g = cv.getContext("2d")!; const r = g.createRadialGradient(64, 64, 4, 64, 64, 64); r.addColorStop(0, "rgba(255,206,92,.8)"); r.addColorStop(1, "rgba(255,206,92,0)"); g.fillStyle = r; g.fillRect(0, 0, 128, 128); return texture(cv); })();
    const lamp = (x: number, z: number, tall = 2.6) => {
      const p = mesh(new THREE.CylinderGeometry(0.07, 0.09, tall, 8), mat("#8E93D8")); p.position.set(x * K, tall / 2, z * K);
      const h = mesh(new THREE.BoxGeometry(0.5, 0.6, 0.5), mat("#FFC233", { emissive: "#FFC233", emissiveIntensity: day ? 0 : 0.8 }), scene, false); h.position.set(x * K, tall + 0.3, z * K);
      solid.push([x * K - 0.2, z * K - 0.2, x * K + 0.2, z * K + 0.2]);
      if (!day) { const sm = new THREE.SpriteMaterial({ map: glowTex, depthWrite: false, transparent: true }); trash.push(sm); const s = new THREE.Sprite(sm); s.scale.set(5, 5, 1); s.position.copy(h.position); scene.add(s); const pool = flat(x - 0.9, z - 0.9, x + 0.9, z + 0.9, 0.04, new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity: 0.55, depthWrite: false })); trash.push(pool.material as THREE.Material); }
    };
    const tree = (x: number, z: number, s = 1) => {
      const t = mesh(new THREE.CylinderGeometry(0.14 * s, 0.2 * s, 1.3 * s, 8), mat("#8A5A3C")); t.position.set(x * K, 0.65 * s, z * K);
      const a = mesh(new THREE.IcosahedronGeometry(1.05 * s, 1), mat(day ? "#2B9C7C" : "#2F8F86")); a.position.set(x * K, 2.0 * s, z * K);
      const b = mesh(new THREE.IcosahedronGeometry(0.7 * s, 1), mat(day ? "#5BD6B3" : "#3FA89A")); b.position.set(x * K + 0.55 * s, 2.6 * s, z * K + 0.35 * s);
      solid.push([x * K - 0.35, z * K - 0.35, x * K + 0.35, z * K + 0.35]);
    };
    const person = (body: string, skin: string, hair: string, s = 1) => {
      const g = new THREE.Group();
      const b = mesh(new THREE.CapsuleGeometry(0.4 * s, 0.6 * s, 6, 14), mat(body), g); b.position.y = 0.8 * s;
      const h = mesh(new THREE.SphereGeometry(0.38 * s, 18, 14), mat(skin), g); h.position.y = 1.84 * s;
      const hr = mesh(new THREE.SphereGeometry(0.4 * s, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2), mat(hair), g); hr.position.y = 1.88 * s;
      scene.add(g);
      return g;
    };
    const zones: Zone[] = [];
    const gems: { o: THREE.Object3D; base: number }[] = [];
    const gem = (critical: boolean, y: number, parent: THREE.Object3D) => { const c = critical ? "#FF7A59" : "#FFC233"; const o = mesh(new THREE.OctahedronGeometry(0.36), mat(c, { emissive: c, emissiveIntensity: 0.45 }), parent, false); o.scale.set(1, 1.35, 1); o.position.y = y; gems.push({ o, base: y }); };
    const ring = (x: number, z: number, r: number) => { const m = new THREE.MeshBasicMaterial({ color: "#FFC233", transparent: true, opacity: 0.5, depthWrite: false }); trash.push(m); const o = mesh(new THREE.RingGeometry(r * 0.86, r, 48), m, scene, false); o.rotation.x = -Math.PI / 2; o.position.set(x, 0.06, z); return o; };
    const rings = new Map<string, THREE.Mesh>();
    const zone = (z: Zone) => { zones.push(z); rings.set(z.id, ring(z.x, z.z, z.r)); };

    // ---- the ground both places share
    const ground = mesh(new THREE.BoxGeometry(W * K, 2, D * K), [mat(P.side), mat(P.side), mat(P.ground), mat(P.side), mat(P.side), mat(P.side)] as any, scene, false);
    ground.position.set((W * K) / 2, -1, (D * K) / 2);
    let spawn = { x: 0, z: 0, h: Math.PI / 2 };
    const tokenAt: [number, number][] = [];

    if (town) {
      const roadM = mat(P.road), lineM = mat("#FFC233");
      flat(0, 7, 22, 9, 0.02, roadM); flat(10, 0, 12, 16, 0.02, roadM);
      for (let i = 0; i < 11; i++) if (i !== 5) flat(0.5 + i * 2, 7.96, 1.5 + i * 2, 8.04, 0.035, lineM);
      for (let i = 0; i < 8; i++) if (i !== 3 && i !== 4) flat(10.96, 0.5 + i * 2, 11.04, 1.5 + i * 2, 0.035, lineM);
      // the hospital, its door and its emergency bay
      box(0.6, 0.6, 5.6, 4.6, 0, 2.3, "#FFFFFF", true); box(0.4, 0.4, 5.8, 4.8, 2.3, 0.22, "#FF7A59"); box(2.2, 1.6, 4.0, 3.6, 2.52, 0.5, "#E4E4EE");
      box(2.6, 4.6, 3.6, 4.66, 0, 1.3, "#3D7BE0");
      for (const x of [0.9, 1.7, 4.0, 4.8]) box(x, 4.6, x + 0.6, 4.64, 0.9, 0.6, x === 4.0 ? "#9AD7FF" : "#FFC233");
      for (const z of [1.2, 2.6]) box(5.6, z, 5.64, z + 0.7, 0.9, 0.6, "#9AD7FF");
      late.push(() => { const m = new THREE.MeshBasicMaterial({ map: words("HOSPITAL", 4.6, "#1B1F4A"), transparent: true }); trash.push(m); const o = mesh(new THREE.PlaneGeometry(3.2 * K, 0.7 * K), m, scene, false); o.position.set(3.1 * K, 1.9 * K, 4.61 * K); });
      const cross = badge("cross", "#FF7A59"); cross.scale.set(3, 3, 1); cross.position.set(3.1 * K, 3.9 * K, 2.6 * K); scene.add(cross);
      flat(6.1, 0.9, 9.3, 3.6, 0.03, mat("#FFB8A3")); floorText("EMERGENCY", 6.3, 2.9, 9.1, 3.5, "#1B1F4A", "cross");
      flat(2.4, 4.7, 3.8, 6.9, 0.03, mat(day ? "#F4E0B4" : "#4A51A8"));
      zone({ id: "inside", kind: "inside", x: 3.1 * K, z: 5.7 * K, r: 1.25 * K, where: "Hospital" });
      zone({ id: "shift", kind: "shift", x: 7.7 * K, z: 2.2 * K, r: 1.2 * K, where: "Emergency bay" });
      box(8.5, 5.9, 9.5, 6.0, 0.5, 0.9, "#FFF7E8", true); box(8.55, 5.9, 8.62, 6.0, 0, 0.5, "#8A5A3C"); box(9.38, 5.9, 9.45, 6.0, 0, 0.5, "#8A5A3C");
      late.push(() => { const m = new THREE.MeshBasicMaterial({ map: words("CASES", 2.2, "#1B1F4A", undefined, "list"), transparent: true }); trash.push(m); const o = mesh(new THREE.PlaneGeometry(0.9 * K, 0.4 * K), m, scene, false); o.position.set(9 * K, 0.95 * K, 6.01 * K); });
      zone({ id: "cases", kind: "cases", x: 9 * K, z: 6.5 * K, r: 0.9 * K, where: "Notice board" });
      // six houses, a patient in each
      for (const [id, x0, z0, roof, where] of HOUSES) {
        const c = cases.find((k) => k.id === id); if (!c) continue;
        box(x0, z0, x0 + 2, z0 + 2, 0, 1.25, "#FFF7E8", true);
        const r = mesh(new THREE.ConeGeometry(1.62 * K, 1.0 * K, 4), mat(roof)); r.rotation.y = Math.PI / 4; r.position.set((x0 + 1) * K, 1.75 * K, (z0 + 1) * K);
        box(x0 + 0.75, z0 + 2, x0 + 1.25, z0 + 2.04, 0, 0.85, "#1B1F4A"); box(x0 + 0.2, z0 + 2, x0 + 0.6, z0 + 2.04, 0.45, 0.42, "#FFC233", false).material = mat("#FFC233", { emissive: "#FFC233", emissiveIntensity: day ? 0 : 0.9 });
        box(x0 + 2, z0 + 0.6, x0 + 2.04, z0 + 1.4, 0.45, 0.42, "#9AD7FF");
        flat(x0 + 0.6, z0 + 2.05, x0 + 1.4, z0 + 3.1, 0.03, mat(day ? "#F4E0B4" : "#4A51A8"));
        const top = new THREE.Group(); top.position.set((x0 + 1) * K, 0, (z0 + 1) * K); scene.add(top); gem(c.urgency === "Critical", 2.75 * K, top);
        late.push(() => { const n = tag(c.name, "#FFF7E8", 3.4); n.position.set((x0 + 1) * K, 3.45 * K, (z0 + 1) * K); n.name = `name:${id}`; n.visible = false; scene.add(n); });
        zone({ id, kind: "patient", caseId: id, x: (x0 + 1) * K, z: (z0 + 3.0) * K, r: 1.05 * K, where });
      }
      for (const [x, z] of [[8.6, 4.8], [1, 13.5], [5.4, 14.9], [13.2, 5.6], [20.6, 6.2], [12.9, 14.6], [21, 10.3], [20.6, 1], [9.2, 15.2], [0.8, 6.2], [15.8, 14.9], [21.2, 15.2], [16.2, 0.8], [0.9, 9.6]]) tree(x, z, 0.9 + ((x * 7 + z * 3) % 5) * 0.08);
      for (const [x, z] of [[9.6, 6.6], [12.4, 9.4], [16.6, 6.6], [4, 9.4], [9.6, 13], [12.4, 3], [18.8, 9.4], [6, 6.6]]) lamp(x, z);
      spawn = { x: 7.6 * K, z: 8 * K, h: Math.PI / 2 };
      tokenAt.push([5, 8], [11, 2.5], [11, 12.6], [16, 8], [20.6, 8], [8.8, 10.6], [15.6, 6.4], [1.4, 8]);
    } else {
      for (const [name, x0, z0, x1, z1, color, icon] of ROOMS) { flat(x0, z0, x1, z1, 0.02, mat(color)); floorText(name, x0 + 0.25, z1 - 0.8, x1 - 0.25, z1 - 0.18, "#1B1F4A", icon); sign(icon, color, z0 < 1 ? (x0 + x1) / 2 : x0 + 0.4, z0 < 1 ? 0.05 : z0 + 0.05, z0 < 1 ? 5.2 : 3.6); }
      floorText("RECEPTION", 0.4, 10.9, 4.8, 11.7, day ? "#1B1F4A" : "#8E93D8", "bell", 0.8);
      for (let i = 0; i < 7; i++) flat(1.2 + i * 2.2, 5.72, 2.1 + i * 2.2, 5.84, 0.03, mat("#FFC233"));
      box(-0.25, -0.25, 16, 0, 0, 1.55, P.wall, true); box(-0.25, -0.25, 16, 0, 1.55, 0.1, P.cap);
      box(-0.25, 0, 0, 4.6, 0, 1.55, P.wall, true); box(-0.25, 6.6, 0, 12, 0, 1.55, P.wall, true); box(-0.25, 0, 0, 4.6, 1.55, 0.1, P.cap); box(-0.25, 6.6, 0, 12, 1.55, 0.1, P.cap);
      for (const x of [1.3, 5.3, 9.3, 13.3]) box(x, 0, x + 1.3, 0.04, 0.6, 0.68, day ? "#FFC233" : "#5A5470");
      for (const z of [1.2, 7.8]) box(0, z, 0.04, z + 1.3, 0.6, 0.68, "#9AD7FF");
      for (const x of [3.9, 7.9, 11.9]) { box(x, 0, x + 0.2, 3.6, 0, 0.82, P.part, true); box(x, 0, x + 0.2, 3.6, 0.82, 0.06, P.cap); }
      for (const x of [5.9, 9.9]) { box(x, 7.6, x + 0.2, 12, 0, 0.82, P.part, true); box(x, 7.6, x + 0.2, 12, 0.82, 0.06, P.cap); }
      for (const [x, z] of [[0.59, 0.39], [4.49, 0.39], [8.59, 0.39], [12.59, 0.39], [6.59, 8.19], [10.19, 7.79]]) { box(x, z, x + 1.9, z + 1.0, 0, 0.34, "#C9CCE8", true); box(x, z, x + 1.9, z + 1.0, 0.34, 0.09, "#FFFFFF"); box(x + 0.7, z - 0.02, x + 1.92, z + 1.02, 0.36, 0.11, "#5BD6B3"); box(x + 0.08, z + 0.2, x + 0.5, z + 0.8, 0.43, 0.08, "#E4E4EE"); }
      box(11.3, 8.5, 14.2, 9.9, 0, 0.7, "#E4E4EE", true); box(11.3, 8.5, 14.2, 9.9, 0.7, 0.1, "#FFFFFF"); box(11.75, 8.48, 14.22, 9.92, 0.8, 0.1, "#FF7A59"); box(12.1, 8.7, 12.6, 9.2, 0.9, 0.16, "#FFC233");
      box(0.4, 8.0, 3.2, 8.8, 0, 0.82, "#FF7A59", true); box(0.35, 7.95, 3.25, 8.85, 0.82, 0.06, "#C24A2B");
      person("#FFF7E8", "#E0A77A", "#3A2415", 0.62).position.set(2.4 * K, 0, 9.1 * K);
      sign("bell", "#FF7A59", 0.5, 8.4, 3.6);
      tree(0.8, 7.2, 0.55);
      for (const [x, z] of [[4.0, 4.5], [12.0, 4.5], [8.0, 7.2], [15.5, 7.2]]) lamp(x, z, 2.4);
      flat(0, 4.7, 0.9, 6.5, 0.03, mat("#5BD6B3")); floorText("TOWN", 0.05, 5.3, 0.85, 5.9, "#1B1F4A", "door");
      zone({ id: "town", kind: "town", x: 0.55 * K, z: 5.6 * K, r: 0.8 * K, where: "Front door" });
      for (const c of cases) {
        const s = BEDSIDE[c.id]; if (!s) continue;
        const g = person(c.look.body, c.look.skin, c.look.hair, 0.62); g.position.set(s[0] * K, 0, s[1] * K);
        solid.push([s[0] * K - 0.3, s[1] * K - 0.3, s[0] * K + 0.3, s[1] * K + 0.3]);
        gem(c.urgency === "Critical", 2.0 * K * 0.62 + 0.9, g);
        late.push(() => { const n = tag(c.name, "#FFF7E8", 2.6); n.position.set(s[0] * K, 4.1, s[1] * K); n.name = `name:${c.id}`; n.visible = false; scene.add(n); });
        zone({ id: c.id, kind: "patient", caseId: c.id, x: (s[0] + 0.55) * K, z: (s[1] + 0.75) * K, r: 0.7 * K, where: s[2] });
      }
      spawn = { x: 3.2 * K, z: 5.4 * K, h: Math.PI / 2 };
      tokenAt.push([5, 5.2], [9, 6.4], [13, 5.2], [2, 10.4], [7.4, 5], [14.8, 6.6], [11, 6.9], [1.4, 3.2]);
    }

    // ---- floating icons to pop on the way
    const tokens = tokenAt.map(([x, z], i) => { const s = badge(TOKENS[i][0], TOKENS[i][1]); s.scale.set(1.7, 1.7, 1); s.position.set(x * K, 1.6, z * K); scene.add(s); return { s, x: x * K, z: z * K, gone: 0 }; });
    let found = 0;

    // ---- you: an ambulance in town, a doctor on foot inside
    const you = new THREE.Group(); scene.add(you);
    const body = new THREE.Group(); you.add(body);
    const wheels: THREE.Mesh[] = [];
    let beacon: THREE.MeshLambertMaterial | undefined;
    const R = town ? 1.15 : 0.5;
    if (town) {
      const part = (w: number, h: number, d: number, x: number, y: number, z: number, color: string, extra: THREE.MeshLambertMaterialParameters = {}) => { const o = mesh(new THREE.BoxGeometry(w, h, d), mat(color, extra), body); o.position.set(x, y, z); return o; };
      part(1.7, 1.25, 2.5, 0, 1.2, -0.45, "#FFFFFF"); part(1.7, 0.95, 1.1, 0, 1.05, 1.35, "#FFFFFF"); part(1.72, 0.3, 3.62, 0, 0.72, 0.1, "#FF7A59");
      part(1.5, 0.45, 0.06, 0, 1.25, 1.91, "#9AD7FF"); part(0.06, 0.4, 0.7, 0.86, 1.25, 1.35, "#9AD7FF"); part(0.06, 0.4, 0.7, -0.86, 1.25, 1.35, "#9AD7FF");
      part(0.5, 0.16, 0.16, 0.5, 0.75, 1.92, "#FFE9A8", { emissive: "#FFE9A8", emissiveIntensity: day ? 0.2 : 1 }); part(0.5, 0.16, 0.16, -0.5, 0.75, 1.92, "#FFE9A8", { emissive: "#FFE9A8", emissiveIntensity: day ? 0.2 : 1 });
      beacon = part(0.9, 0.22, 0.3, 0, 1.95, 0.4, "#FFC233", { emissive: "#FFC233", emissiveIntensity: 1 }).material as THREE.MeshLambertMaterial;
      part(0.5, 0.5, 0.05, 0, 1.3, -1.71, "#FF7A59"); const side = badge("cross", "#FFFFFF"); side.scale.set(0.9, 0.9, 1); side.position.set(0, 2.9, -0.4); body.add(side);
      for (const [x, z] of [[0.85, 1.2], [-0.85, 1.2], [0.85, -1.1], [-0.85, -1.1]]) { const w = mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 16), mat("#1B1F4A"), you); w.rotation.z = Math.PI / 2; w.position.set(x, 0.42, z); wheels.push(w); }
      if (!day) { const beam = new THREE.SpotLight("#FFE9A8", 260, 26, 0.5, 0.6, 1.4); beam.position.set(0, 1.1, 1.9); beam.target.position.set(0, 0, 10); you.add(beam, beam.target); }
    } else {
      const doc = person("#FFFFFF", "#C98B5E", "#1B1F4A", 0.62); scene.remove(doc); body.add(doc);
      const tie = mesh(new THREE.BoxGeometry(0.1, 0.34, 0.08), mat("#5BD6B3"), body, false); tie.position.set(0, 0.62, 0.26);
    }
    const halo = ring(0, 0, R + 0.45); you.add(halo); halo.position.set(0, 0.07, 0);
    late.push(() => { const t = tag("You", "#FFC233", 1.9); t.position.y = town ? 3.9 : 2.3; you.add(t); });
    // the lantern friend tags along
    const friend = new THREE.Group(); scene.add(friend);
    const fbody = mesh(new THREE.SphereGeometry(0.52, 20, 16), mat("#FFC233"), friend); fbody.position.y = 0.72;
    const fbelly = mesh(new THREE.SphereGeometry(0.36, 16, 12), mat("#FFF7E8"), friend, false); fbelly.position.set(0, 0.64, 0.26);
    for (const x of [-0.17, 0.17]) { const e = mesh(new THREE.SphereGeometry(0.075, 10, 8), mat("#1B1F4A"), friend, false); e.position.set(x, 0.92, 0.45); }
    const stalk = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), mat("#C98A00"), friend, false); stalk.position.y = 1.45;
    const bulb = mesh(new THREE.SphereGeometry(0.14, 12, 10), mat("#FFF7E8", { emissive: "#FFE9A8", emissiveIntensity: 1 }), friend, false); bulb.position.y = 1.76;
    friend.scale.setScalar(town ? 1.25 : 0.8);
    // dust kicked up behind the wheels or feet
    const dustM = new THREE.MeshBasicMaterial({ color: day ? "#FFFFFF" : "#8E93D8", transparent: true, opacity: 0.5, depthWrite: false }); trash.push(dustM);
    const dust = Array.from({ length: 22 }, () => { const o = mesh(new THREE.SphereGeometry(0.22, 8, 6), dustM.clone(), scene, false); trash.push(o.material as THREE.Material); o.visible = false; return { o, life: 0 }; });
    let dustAt = 0;

    let gone = false;
    void (document.fonts?.load('800 40px "Baloo 2"') ?? Promise.resolve()).catch(() => undefined).then(() => { if (!gone) late.forEach((f) => f()); });

    // ---- input: keys, held arrow buttons, a click on the ground, and dragging to look around
    const s = { x: spawn.x, z: spawn.z, h: spawn.h, v: 0, turn: 0 };
    const view = { az: Math.PI / 4, el: 0.74, zoom: 1, az0: Math.PI / 4 };
    const keys = new Set<string>();
    let held = { x: 0, z: 0 };
    let target: { x: number; z: number } | null = null;
    const onKey = (ev: KeyboardEvent) => {
      const t = ev.target as HTMLElement | null;
      if (t && /INPUT|TEXTAREA|SELECT/.test(t.tagName)) return;
      const k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
      if (!["w", "a", "s", "d", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(k)) return;
      ev.preventDefault();
      if (ev.type === "keydown") { keys.add(k); target = null; path = []; } else keys.delete(k);
    };
    const clear = () => keys.clear();
    window.addEventListener("keydown", onKey); window.addEventListener("keyup", onKey); window.addEventListener("blur", clear);
    const ray = new THREE.Raycaster(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    let press: { x: number; y: number; moved: boolean } | null = null;
    const dom = renderer.domElement;
    const onDown = (ev: PointerEvent) => { press = { x: ev.clientX, y: ev.clientY, moved: false }; dom.setPointerCapture?.(ev.pointerId); dom.style.cursor = "grabbing"; };
    const onMove = (ev: PointerEvent) => {
      if (!press) return;
      const dx = ev.clientX - press.x, dy = ev.clientY - press.y;
      if (!press.moved && Math.hypot(dx, dy) < 6) return;
      press.moved = true; press.x = ev.clientX; press.y = ev.clientY;
      view.az -= dx * 0.006; view.el = Math.max(0.35, Math.min(1.25, view.el + dy * 0.004));
    };
    const onUp = (ev: PointerEvent) => {
      dom.style.cursor = "grab";
      const was = press; press = null;
      if (!was || was.moved || !live.current.started) return;
      const r = dom.getBoundingClientRect(), hit = new THREE.Vector3();
      ray.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1), camera);
      if (ray.ray.intersectPlane(floorPlane, hit)) head(hit.x, hit.z);
    };
    const onWheel = (ev: WheelEvent) => { ev.preventDefault(); view.zoom = Math.max(0.55, Math.min(1.7, view.zoom * (1 + ev.deltaY * 0.0012))); };
    dom.addEventListener("pointerdown", onDown); dom.addEventListener("pointermove", onMove); dom.addEventListener("pointerup", onUp); dom.addEventListener("pointercancel", onUp); dom.addEventListener("wheel", onWheel, { passive: false });
    ctl.current = {
      goTo: (id) => { const z = zones.find((q) => q.id === id); if (z) head(z.x, z.z); },
      hold: (x, z) => { held = { x, z }; if (x || z) { target = null; path = []; } },
      resetView: () => { view.az = view.az0; view.el = 0.74; view.zoom = 1; },
    };

    // Finding a way round walls and houses: a coarse grid of free squares, searched breadth-first.
    const CELL = K * 0.5, GW = Math.ceil((W * K) / CELL), GD = Math.ceil((D * K) / CELL);
    const blocked = new Uint8Array(GW * GD);
    for (let j = 0; j < GD; j++) for (let i = 0; i < GW; i++) { const cx = (i + 0.5) * CELL, cz = (j + 0.5) * CELL; if (solid.some(([x0, z0, x1, z1]) => cx > x0 - R && cx < x1 + R && cz > z0 - R && cz < z1 + R)) blocked[j * GW + i] = 1; }
    const cellOf = (x: number, z: number) => [Math.max(0, Math.min(GW - 1, Math.floor(x / CELL))), Math.max(0, Math.min(GD - 1, Math.floor(z / CELL)))];
    const freeNear = (i: number, j: number) => { for (let r = 0; r < 8; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < GW && b < GD && !blocked[b * GW + a]) return [a, b]; } return [i, j]; };
    const route = (fx: number, fz: number, tx: number, tz: number): { x: number; z: number }[] => {
      const [si, sj] = freeNear(...(cellOf(fx, fz) as [number, number])), [ti, tj] = freeNear(...(cellOf(tx, tz) as [number, number]));
      const from = new Int32Array(GW * GD).fill(-1), queue = [sj * GW + si]; from[sj * GW + si] = sj * GW + si;
      for (let q = 0; q < queue.length; q++) {
        const cur = queue[q], ci = cur % GW, cj = (cur - ci) / GW;
        if (ci === ti && cj === tj) break;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const ni = ci + di, nj = cj + dj, n = nj * GW + ni;
          if (ni < 0 || nj < 0 || ni >= GW || nj >= GD || from[n] !== -1 || blocked[n]) continue;
          if (di && dj && (blocked[cj * GW + ni] || blocked[nj * GW + ci])) continue; // no cutting corners
          from[n] = cur; queue.push(n);
        }
      }
      const out: { x: number; z: number }[] = [{ x: tx, z: tz }];
      let cur = tj * GW + ti;
      if (from[cur] === -1) return out; // no way found: head straight for it
      while (from[cur] !== cur) { out.push({ x: ((cur % GW) + 0.5) * CELL, z: (Math.floor(cur / GW) + 0.5) * CELL }); cur = from[cur]; }
      return out.reverse();
    };
    let path: { x: number; z: number }[] = [];
    const head = (x: number, z: number) => { path = route(s.x, s.z, x, z); target = path.shift() ?? null; };

    const fit = () => { const w = el.clientWidth || 800, h = el.clientHeight || 600; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(fit); ro.observe(el); fit();

    const audio = makeWorldAudio(town, !day);
    let awake = false;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const MAX = town ? 15 : 7.5, ACC = town ? 22 : 60, look = new THREE.Vector3(s.x, 0, s.z);
    let raf = 0, last = performance.now(), t = 0, zoneNow: string | null = null, nearNow = "", tellAt = 0;
    const fpos = { x: s.x - 2, z: s.z + 2 };
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now; t += dt;
      // which way you are asked to go, in world terms
      let ix = held.x, iz = held.z;
      if (keys.has("w") || keys.has("ArrowUp")) iz -= 1; if (keys.has("s") || keys.has("ArrowDown")) iz += 1;
      if (keys.has("a") || keys.has("ArrowLeft")) ix -= 1; if (keys.has("d") || keys.has("ArrowRight")) ix += 1;
      let wx = 0, wz = 0;
      if (ix || iz) { const n = Math.hypot(ix, iz); wx = (ix * Math.cos(view.az) + iz * Math.sin(view.az)) / n; wz = (-ix * Math.sin(view.az) + iz * Math.cos(view.az)) / n; }
      else if (target) { const dx = target.x - s.x, dz = target.z - s.z, d = Math.hypot(dx, dz); if (d < (path.length ? CELL * 0.9 : town ? 1.2 : 0.4)) target = path.shift() ?? null; else { wx = dx / d; wz = dz / d; } }
      if (live.current.started && !awake) { awake = true; audio?.wake(); } // the start click is what lets the browser play sound
      audio?.mute(!live.current.sound);
      const going = live.current.started && (wx !== 0 || wz !== 0);
      const before = s.h;
      if (going) {
        const diff = wrap(Math.atan2(wx, wz) - s.h);
        if (town) { const rate = 3.4 * Math.min(1, 0.35 + s.v / 5); s.h += Math.max(-rate * dt, Math.min(rate * dt, diff)); s.v = Math.min(MAX, s.v + ACC * dt * Math.max(0.15, Math.cos(diff))); if (target && !path.length) s.v = Math.min(s.v, 4 + Math.hypot(target.x - s.x, target.z - s.z) * 1.6); }
        else { s.h += diff * Math.min(1, 16 * dt); s.v = Math.min(MAX, s.v + ACC * dt); }
      } else s.v = Math.max(0, s.v - (town ? 20 : 50) * dt);
      s.turn += ((wrap(s.h - before) / Math.max(dt, 1e-4)) - s.turn) * Math.min(1, 8 * dt);
      s.x += Math.sin(s.h) * s.v * dt; s.z += Math.cos(s.h) * s.v * dt;
      // do not pass through walls, furniture or the edge of the world
      for (const [x0, z0, x1, z1] of solid) {
        if (s.x < x0 - R || s.x > x1 + R || s.z < z0 - R || s.z > z1 + R) continue;
        const px = Math.min(s.x - (x0 - R), x1 + R - s.x), pz = Math.min(s.z - (z0 - R), z1 + R - s.z);
        if (px < pz) s.x += s.x - (x0 - R) < x1 + R - s.x ? -px : px; else s.z += s.z - (z0 - R) < z1 + R - s.z ? -pz : pz;
        if (s.v > (town ? 4 : 2.5)) audio?.bump();
        s.v *= 0.9;
      }
      if (awake) audio?.move(s.v, MAX, dt);
      s.x = Math.max(R, Math.min(W * K - R, s.x)); s.z = Math.max(R, Math.min(D * K - R, s.z));
      you.position.set(s.x, 0, s.z); you.rotation.y = s.h;
      if (town) { body.rotation.z = Math.max(-0.14, Math.min(0.14, s.turn * s.v * 0.006)); body.position.y = still ? 0 : Math.sin(t * 22) * 0.012 * Math.min(1, s.v); for (const w of wheels) w.rotation.x += (s.v * dt) / 0.42; if (beacon) beacon.emissiveIntensity = 0.5 + 0.5 * Math.sin(t * 9); }
      else body.position.y = still ? 0 : Math.abs(Math.sin(t * 11)) * 0.16 * Math.min(1, s.v / 3);
      (halo.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.25 * Math.sin(t * 4);
      const fx = s.x - Math.sin(s.h) * (town ? 3.4 : 1.4) - Math.cos(s.h) * 1.2, fz = s.z - Math.cos(s.h) * (town ? 3.4 : 1.4) + Math.sin(s.h) * 1.2;
      fpos.x += (fx - fpos.x) * Math.min(1, 3.5 * dt); fpos.z += (fz - fpos.z) * Math.min(1, 3.5 * dt);
      friend.position.set(fpos.x, still ? 0.2 : 0.3 + Math.sin(t * 3.2) * 0.16, fpos.z); friend.rotation.y = Math.atan2(s.x - fpos.x, s.z - fpos.z);
      if (!still && s.v > (town ? 5 : 3) && t - dustAt > 0.05) { dustAt = t; const p = dust.find((q) => q.life <= 0); if (p) { p.life = 0.6; p.o.visible = true; p.o.position.set(s.x - Math.sin(s.h) * (town ? 1.6 : 0.3) + (Math.random() - 0.5) * 0.9, 0.2, s.z - Math.cos(s.h) * (town ? 1.6 : 0.3) + (Math.random() - 0.5) * 0.9); } }
      for (const p of dust) if (p.life > 0) { p.life -= dt; p.o.position.y += dt * 0.9; p.o.scale.setScalar(0.6 + (0.6 - p.life) * 2.2); (p.o.material as THREE.MeshBasicMaterial).opacity = Math.max(0, p.life) * 0.7; if (p.life <= 0) p.o.visible = false; }
      for (const [i, g] of gems.entries()) { g.o.position.y = g.base + (still ? 0 : Math.sin(t * 2.4 + i) * 0.16); g.o.rotation.y = t * 1.2 + i; }
      for (const [i, k] of tokens.entries()) {
        if (k.gone) { k.gone += dt; k.s.scale.setScalar(1.7 + k.gone * 7); k.s.material.opacity = Math.max(0, 1 - k.gone * 2.6); if (k.gone > 0.5) k.s.visible = false; continue; }
        k.s.position.y = 1.6 + (still ? 0 : Math.sin(t * 2 + i * 1.3) * 0.25);
        if (live.current.started && Math.hypot(k.x - s.x, k.z - s.z) < R + 0.9) { k.gone = 0.001; found += 1; audio?.pop(found, tokens.length); live.current.onFound(found, tokens.length); }
      }
      // the zone you are standing in, and the patient nearest to you
      let inside: Zone | null = null, near: Zone | null = null, nd = 1e9;
      for (const z of zones) { const d = Math.hypot(z.x - s.x, z.z - s.z); if (d < z.r + (town ? 0.6 : 0.2) && (!inside || d < Math.hypot(inside.x - s.x, inside.z - s.z))) inside = z; if (z.kind === "patient" && d < nd) { nd = d; near = z; } const rg = rings.get(z.id)!; (rg.material as THREE.MeshBasicMaterial).opacity = inside === z ? 0.95 : 0.3 + 0.15 * Math.sin(t * 3); }
      if ((inside?.id ?? null) !== zoneNow) { zoneNow = inside?.id ?? null; if (inside) audio?.chime(); live.current.onZone(inside); }
      if (near && (near.id !== nearNow || t - tellAt > 0.4)) { tellAt = t; if (near.id !== nearNow) { for (const z of zones) { const n = scene.getObjectByName(`name:${z.id}`); if (n) n.visible = z.id === near.id; } } nearNow = near.id; live.current.onNearest(near, Math.max(0, Math.round(nd / K))); }
      // the camera follows, a little behind your movement
      look.x += (s.x + Math.sin(s.h) * s.v * 0.12 - look.x) * Math.min(1, 5 * dt); look.z += (s.z + Math.cos(s.h) * s.v * 0.12 - look.z) * Math.min(1, 5 * dt);
      const dist = (town ? 70 : 48) * view.zoom * (1 + (town ? s.v / MAX : 0) * 0.08), open = live.current.started ? 1 : 1.25;
      camera.position.set(look.x + Math.sin(view.az) * Math.cos(view.el) * dist * open, Math.sin(view.el) * dist * open, look.z + Math.cos(view.az) * Math.cos(view.el) * dist * open);
      camera.lookAt(look.x, 0.8, look.z);
      sun.position.set(look.x + 22, 46, look.z + 30); sun.target.position.set(look.x, 0, look.z);
      el.dataset.x = (s.x / K).toFixed(1); el.dataset.z = (s.z / K).toFixed(1);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      gone = true; cancelAnimationFrame(raf); ro.disconnect(); audio?.stop();
      window.removeEventListener("keydown", onKey); window.removeEventListener("keyup", onKey); window.removeEventListener("blur", clear);
      dom.removeEventListener("pointerdown", onDown); dom.removeEventListener("pointermove", onMove); dom.removeEventListener("pointerup", onUp); dom.removeEventListener("pointercancel", onUp); dom.removeEventListener("wheel", onWheel);
      trash.forEach((x) => x.dispose()); renderer.dispose(); dom.remove(); live.current.onZone(null);
    };
  }, [place, day, cases]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={host} data-testid="world" role="img" aria-label={place === "town" ? "A small town in 3D: the hospital, two roads and six houses with patients inside. Your ambulance is on the road." : "The inside of the clinic in 3D: consulting rooms, a corridor, reception and the emergency bay, with patients waiting."} style={{ position: "absolute", inset: 0 }} />;
});
export default World3D;
