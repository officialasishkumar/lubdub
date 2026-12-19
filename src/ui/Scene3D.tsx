import { useEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import type { CaseFile } from "../engine/types";
import { onTalker, talkLevel, talkerNow } from "./speech";

// The bedside as a small 3D stage: the patient sitting up in bed and whoever came with them.
// They breathe at the patient's own breathing rate, blink, look at whoever is talking, and the
// talker's mouth and hands move. How the patient holds themselves follows the complaint.

interface Props { c: CaseFile; breaths: number; worse: boolean; day: boolean; onFail: () => void }
const HEART = "M12 21C5 15 2 11.500 2 8a5 5 0 0 1 10-1.500A5 5 0 0 1 22 8c0 3.500-3 7-10 13z", LUNGS = "M11 2h2v7h-2zM10.500 8c-4 1-7.500 5-7.500 10 0 2 1 3 3 3 3 0 4.500-1.500 4.500-4zM13.500 8c4 1 7.500 5 7.500 10 0 2-1 3-3 3-3 0-4.500-1.500-4.500-4z", STOMACH = "M9 2h3v6c1-1 2-1.500 3.500-1.500C18.500 6.500 21 9 21 13c0 5-4 8-9 8a7 7 0 0 1-7-7c0-4 4-5 4-7z", DROP = "M12 2c4 5 7 8.500 7 12a7 7 0 0 1-14 0c0-3.500 3-7 7-12z", BOLT = "M13 2 4 14h6l-1 8 9-12h-6z";
/** Who comes with each patient, where they are, and the colour and sign of the room. */
const CAST: Record<string, { body: string; skin: string; hair: string; bun?: boolean; seat?: boolean; size?: number; at: [number, number]; room: string; icon: string }> = {
  ramesh: { body: "#FF7A59", skin: "#B97A4E", hair: "#1B1F4A", at: [1.75, -1.2], room: "#FF9B80", icon: HEART },
  meera: { body: "#2B9C7C", skin: "#E0A77A", hair: "#3A2415", bun: true, seat: true, at: [1.0, -1.15], room: "#9AD7FF", icon: LUNGS },
  arjun: { body: "#3D7BE0", skin: "#C98B5E", hair: "#1B1F4A", size: 1.05, at: [2.7, -1.35], room: "#FFD466", icon: STOMACH },
  lakshmi: { body: "#9A82D6", skin: "#B97A4E", hair: "#1B1F4A", bun: true, at: [1.2, -1.2], room: "#9AD7FF", icon: LUNGS },
  kabir: { body: "#5BD6B3", skin: "#C98B5E", hair: "#3A2415", at: [1.15, -1.15], room: "#D9C7FF", icon: DROP },
  savitri: { body: "#FFC233", skin: "#C98B5E", hair: "#1B1F4A", bun: true, seat: true, at: [1.05, -1.1], room: "#8BE5C8", icon: BOLT },
};
const NIGHT = { wall: "#2E3474", floor: "#3B4290", sky: "#141838", orb: "#FFE9A8", frame: "#6C73B8", ambient: 2.0, key: 1.3 };
const DAY = { wall: "#FBEFD2", floor: "#EBCF9C", sky: "#8FD0F5", orb: "#FFC233", frame: "#5E86A0", ambient: 2.6, key: 1.1 };

export default function Scene3D({ c, breaths, worse, day, onFail }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef({ breaths, worse });
  live.current = { breaths, worse };
  const talking = useSyncExternalStore(onTalker, talkerNow);

  useEffect(() => {
    const el = host.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false }); } catch { onFail(); return; }
    const P = day ? DAY : NIGHT;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(P.wall);
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "display:block;width:100%;height:100%";
    renderer.domElement.setAttribute("aria-hidden", "true");
    const scene = new THREE.Scene();
    scene.add(new THREE.AmbientLight("#ffffff", P.ambient));
    const key = new THREE.DirectionalLight(day ? "#FFF4DA" : "#C9D0FF", P.key);
    key.position.set(-3, 7, 6); key.castShadow = true; key.shadow.mapSize.set(1024, 1024);
    const kc = key.shadow.camera; kc.left = -6; kc.right = 6; kc.top = 6; kc.bottom = -3; key.shadow.bias = -0.001; key.shadow.normalBias = 0.03;
    scene.add(key);
    const lampLight = new THREE.PointLight("#FFC233", day ? 0 : 26, 9, 1.6); lampLight.position.set(2.9, 3.1, 0.2); scene.add(lampLight);
    const camera = new THREE.PerspectiveCamera(30, 2, 0.5, 60);

    const trash: { dispose: () => void }[] = [];
    const mat = (color: string, extra: THREE.MeshLambertMaterialParameters = {}) => { const m = new THREE.MeshLambertMaterial({ color, ...extra }); trash.push(m); return m; };
    const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, shadow = true) => { trash.push(g); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = shadow; o.receiveShadow = true; parent.add(o); return o; };
    const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number, parent: THREE.Object3D = scene) => add(new THREE.BoxGeometry(w, h, d), mat(color), parent, x, y, z);

    // the room
    add(new THREE.PlaneGeometry(30, 12), mat(P.wall), scene, 0, 4, -2.6, false);
    const floor = add(new THREE.PlaneGeometry(30, 14), mat(P.floor), scene, 0, 0, 2, false); floor.rotation.x = -Math.PI / 2;
    box(30, 0.16, 0.08, P.frame, 0, 0.08, -2.55);
    // a window with the moon or the sun in it
    box(2.5, 2.1, 0.06, P.sky, -4.0, 3.0, -2.55).material = mat(P.sky, { emissive: P.sky, emissiveIntensity: 0.5 });
    const orb = add(new THREE.CircleGeometry(0.34, 28), mat(P.orb, { emissive: P.orb, emissiveIntensity: 1 }), scene, -3.5, 3.4, -2.5, false);
    if (!day) { add(new THREE.CircleGeometry(0.3, 28), mat(P.sky, { emissive: P.sky, emissiveIntensity: 0.5 }), scene, -3.36, 3.5, -2.49, false); }
    const stars = day ? [] : [[-4.8, 3.6], [-4.4, 2.5], [-3.2, 2.4], [-4.9, 2.9]].map(([x, y]) => add(new THREE.CircleGeometry(0.05, 8), new THREE.MeshBasicMaterial({ color: "#FFF7E8", transparent: true }), scene, x, y, -2.5, false));
    stars.forEach((s) => trash.push(s.material as THREE.Material));
    box(2.6, 0.1, 0.1, P.frame, -4.0, 3.0, -2.5); box(0.1, 2.2, 0.1, P.frame, -4.0, 3.0, -2.5); box(2.7, 0.1, 0.14, P.frame, -4.0, 4.05, -2.5); box(2.7, 0.12, 0.22, P.frame, -4.0, 1.94, -2.48);
    // a hanging lamp that sways
    const lamp = new THREE.Group(); lamp.position.set(2.9, 5.2, -0.4); scene.add(lamp);
    add(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 6), mat(P.frame), lamp, 0, -0.85, 0, false);
    add(new THREE.SphereGeometry(0.42, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat("#FFC233", { emissive: "#FFC233", emissiveIntensity: day ? 0.1 : 0.9, side: THREE.DoubleSide }), lamp, 0, -1.9, 0, false);
    // the bed
    box(4.6, 0.16, 1.9, "#8E93D8", 0.6, 0.62, 0); for (const [x, z] of [[-1.55, 0.8], [2.75, 0.8], [-1.55, -0.8], [2.75, -0.8]]) box(0.14, 0.62, 0.14, "#8E93D8", x, 0.31, z);
    box(0.16, 1.3, 1.9, "#8E93D8", -1.7, 1.2, 0);
    add(new THREE.BoxGeometry(4.4, 0.36, 1.8), mat("#FFFFFF"), scene, 0.6, 0.88, 0);
    const pillow = add(new THREE.SphereGeometry(0.5, 16, 12), mat("#E4E4EE"), scene, -1.25, 1.35, -0.1); pillow.scale.set(0.55, 1.0, 1.35);
    const blanket = add(new THREE.BoxGeometry(2.7, 0.42, 1.86), mat("#5BD6B3"), scene, 1.45, 1.0, 0.0);
    const knees = add(new THREE.SphereGeometry(0.5, 16, 12), mat("#5BD6B3"), scene, 0.6, 1.1, 0.1); knees.scale.set(1.5, 0.55, 1.5);
    // a bedside table with a glass of water
    box(0.9, 1.0, 0.8, "#B97A4E", -2.75, 0.5, 0.2); box(1.0, 0.08, 0.9, "#8A5A3C", -2.75, 1.04, 0.2);
    add(new THREE.CylinderGeometry(0.1, 0.085, 0.26, 12), new THREE.MeshLambertMaterial({ color: "#9AD7FF", transparent: true, opacity: 0.7 }), scene, -2.65, 1.21, 0.3, false);

    /** One person: a soft body, a big head, a face that can blink, frown and talk, and two arms that can move. */
    const person = (body: string, skin: string, hair: string, o: { bun?: boolean; cap?: boolean; legs?: boolean } = {}) => {
      const g = new THREE.Group();
      const torso = new THREE.Group(); g.add(torso);
      add(new THREE.CapsuleGeometry(0.44, 0.5, 8, 18), mat(body), torso, 0, 0.7, 0);
      if (o.legs) for (const x of [-0.2, 0.2]) add(new THREE.CapsuleGeometry(0.17, 0.7, 6, 10), mat("#262B63"), g, x, -0.35, 0);
      const head = new THREE.Group(); head.position.set(0, 1.62, 0); torso.add(head);
      add(new THREE.SphereGeometry(0.5, 28, 22), mat(skin), head);
      const hr = add(new THREE.SphereGeometry(0.52, 28, 16, 0, Math.PI * 2, 0, Math.PI * (o.cap ? 0.42 : 0.5)), mat(hair), head, 0, 0.03, -0.03); hr.rotation.x = -0.28;
      if (o.bun) add(new THREE.SphereGeometry(0.2, 14, 12), mat(hair), head, 0, 0.5, -0.2);
      for (const x of [-0.5, 0.5]) add(new THREE.SphereGeometry(0.09, 10, 8), mat(skin), head, x, -0.02, 0);
      const eyes = [-0.17, 0.17].map((x) => add(new THREE.SphereGeometry(0.058, 12, 10), mat("#2A1810"), head, x, 0.04, 0.455, false));
      const brows = [-0.17, 0.17].map((x) => add(new THREE.BoxGeometry(0.17, 0.035, 0.03), mat("#3A2415"), head, x, 0.2, 0.46, false));
      const mouth = add(new THREE.SphereGeometry(0.09, 14, 10), mat("#5A2E1A"), head, 0, -0.2, 0.445, false); mouth.scale.set(1.25, 0.2, 0.3);
      const arms = [-1, 1].map((sd) => { const sh = new THREE.Group(); sh.position.set(sd * 0.47, 1.0, 0.02); torso.add(sh); add(new THREE.CapsuleGeometry(0.13, 0.5, 6, 10), mat(body), sh, 0, -0.34, 0); add(new THREE.SphereGeometry(0.14, 12, 10), mat(skin), sh, 0, -0.72, 0); return sh; });
      scene.add(g);
      return { g, torso, head, eyes, brows, mouth, arms, blinkAt: 1 + Math.random() * 3, look: 0, eye: 1, gape: 0.2, away: 0 };
    };
    const old = c.age >= 60, woman = c.sex === "female";
    // Each case has its own companion, its own room, its own props and its own small performance.
    const kind = CAST[c.id] ? c.id : ({ Heart: "ramesh", Lungs: "meera", Abdomen: "arjun", Hormones: "kabir", "Nervous system": "savitri" } as Record<string, string>)[c.specialty] ?? "ramesh";
    const cast = CAST[kind];
    // the room: a poster and a rug in the room's own colour
    { const cv = document.createElement("canvas"); cv.width = cv.height = 200; const g = cv.getContext("2d")!; g.fillStyle = "#FFF7E8"; g.fillRect(0, 0, 200, 200); g.fillStyle = cast.room; g.beginPath(); g.arc(100, 100, 74, 0, 7); g.fill(); g.fillStyle = "#1B1F4A"; g.translate(100 - 12 * 4.6, 100 - 12 * 4.6); g.scale(4.6, 4.6); g.fill(new Path2D(cast.icon)); const tx = new THREE.CanvasTexture(cv); tx.colorSpace = THREE.SRGBColorSpace; trash.push(tx); add(new THREE.PlaneGeometry(1.25, 1.25), mat("#FFFFFF", { map: tx }), scene, 0.3, 3.55, -2.54, false); box(1.4, 1.4, 0.05, P.frame, 0.3, 3.55, -2.58); }
    const rug = add(new THREE.CircleGeometry(1.7, 40), mat(cast.room), scene, 0.7, 0.012, 1.25, false); rug.rotation.x = -Math.PI / 2; rug.scale.set(1.5, 0.5, 1);
    const pt = person(c.look.body, c.look.skin, c.look.hair, { bun: woman && old, cap: !woman && old });
    pt.g.position.set(-0.55, 0.95, 0.05); pt.g.rotation.y = 0.28;
    const co = c.companion ? person(cast.body, cast.skin, cast.hair, { legs: !cast.seat, bun: cast.bun }) : undefined;
    if (co) {
      co.g.position.set(cast.at[0], cast.seat ? 0.62 : 0.95, cast.at[1]); co.g.rotation.y = -0.5; co.g.scale.setScalar(cast.size ?? 1);
      if (cast.seat) { box(0.95, 0.1, 0.9, "#B97A4E", cast.at[0], 0.6, cast.at[1]); box(0.95, 1.1, 0.1, "#B97A4E", cast.at[0] + 0.1, 1.15, cast.at[1] - 0.45); for (const [dx, dz] of [[-0.4, 0.38], [0.4, 0.38], [-0.4, -0.38], [0.4, -0.38]]) box(0.09, 0.6, 0.09, "#8A5A3C", cast.at[0] + dx, 0.3, cast.at[1] + dz); }
    }
    pt.brows[0].rotation.z = 0.32; pt.brows[1].rotation.z = -0.32;
    if (co) { co.brows[0].rotation.z = 0.2; co.brows[1].rotation.z = -0.2; }
    // props
    const hold = (parent: THREE.Object3D, o: THREE.Object3D) => { o.position.set(0, -0.84, 0.08); parent.add(o); return o; };
    const sweat = kind === "ramesh" ? [0.42, -0.4].map((x) => add(new THREE.SphereGeometry(0.05, 8, 6), mat("#9AD7FF"), pt.head, x, 0.2, 0.3, false)) : [];
    if (kind === "meera") { const inh = new THREE.Group(); add(new THREE.BoxGeometry(0.13, 0.26, 0.13), mat("#3D7BE0"), inh, 0, 0, 0, false); add(new THREE.BoxGeometry(0.13, 0.1, 0.24), mat("#9AD7FF"), inh, 0, -0.1, 0.1, false); hold(pt.arms[1], inh); }
    if (kind === "kabir") { const bottle = new THREE.Group(); add(new THREE.CylinderGeometry(0.1, 0.1, 0.42, 12), new THREE.MeshLambertMaterial({ color: "#9AD7FF", transparent: true, opacity: 0.8 }), bottle, 0, 0.1, 0, false); add(new THREE.CylinderGeometry(0.05, 0.05, 0.1, 8), mat("#3D7BE0"), bottle, 0, 0.36, 0, false); hold(pt.arms[1], bottle); }
    if (kind === "lakshmi") { const shawl = add(new THREE.SphereGeometry(0.62, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), mat("#D9C7FF"), pt.torso, 0, 0.78, -0.02); shawl.scale.set(1.05, 0.9, 0.95); if (co) { const cup = new THREE.Group(); add(new THREE.CylinderGeometry(0.1, 0.08, 0.2, 12), mat("#FFF7E8"), cup, 0, 0, 0, false); hold(co.arms[1], cup); } }
    if (kind === "arjun") { const k2 = add(new THREE.SphereGeometry(0.5, 16, 12), mat("#5BD6B3"), scene, 0.25, 1.32, 0.25); k2.scale.set(1.1, 0.9, 1.2); }
    const fit = () => { const w = el.clientWidth || 460, h = el.clientHeight || 240; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h > 1.7 ? 30 : 30 + (1.7 - w / h) * 14; camera.updateProjectionMatrix(); };
    const ro = new ResizeObserver(fit); ro.observe(el); fit();
    let mx = 0;
    const onMove = (ev: PointerEvent) => { const r = el.getBoundingClientRect(); mx = ((ev.clientX - r.left) / r.width - 0.5) * 2; };
    const onLeave = () => { mx = 0; };
    el.addEventListener("pointermove", onMove); el.addEventListener("pointerleave", onLeave);

    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf = 0, t = 0, last = performance.now(), camX = 0, seen = true;
    const io = new IntersectionObserver((e) => { seen = e[0]?.isIntersecting ?? true; }); io.observe(el);
    const ease = (from: number, to: number, k: number) => from + (to - from) * k;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      if (!seen || document.hidden) return;
      if (!still) t += dt;
      const who = talkerNow(), { breaths: rr, worse: bad } = live.current, k = Math.min(1, dt * 6);
      const breath = Math.sin(t * ((rr / 60) * Math.PI * 2));
      const env = (period: number, len: number, off = 0) => { const ph = (t + off) % period; return ph < len ? Math.sin((Math.PI * ph) / len) : 0; };
      const ptTalk = who === "patient", coTalk = who === "companion";
      // what everybody does: blink, talk, lift the eyebrows, and look at whoever is speaking
      for (const [i, p] of [pt, co].entries()) {
        if (!p) continue;
        const isPt = i === 0, speaking = isPt ? ptTalk : coTalk;
        p.blinkAt -= dt; const shut = p.blinkAt < 0.12; if (p.blinkAt < 0) p.blinkAt = 2.2 + Math.random() * 3.2;
        for (const e of p.eyes) e.scale.y = ease(e.scale.y, shut ? 0.1 : p.eye, Math.min(1, dt * 30));
        const loud = talkLevel(); // with a real voice the mouth follows the sound itself
        const open = speaking ? (loud >= 0 ? 0.22 + loud * 1.5 : 0.35 + Math.abs(Math.sin(t * 17) * Math.sin(t * 5.3 + 1)) * 1.25) : p.gape;
        p.mouth.scale.y = ease(p.mouth.scale.y, open, Math.min(1, dt * 22)); p.mouth.scale.x = ease(p.mouth.scale.x, speaking ? 1.0 : 1.25, k);
        p.brows[0].position.y = ease(p.brows[0].position.y, speaking ? 0.23 : 0.2, k); p.brows[1].position.y = p.brows[0].position.y;
        const other = isPt ? co : pt;
        p.look = ease(p.look, who && !speaking && other ? (isPt ? 0.55 : -0.5) : speaking && other ? (isPt ? 0.3 : -0.3) : p.away, Math.min(1, dt * 4));
      }
      // the patient's own performance
      const A = pt.arms, T = pt.torso;
      let headX = 0, headZ = 0, deep = 0.028, lean = 0.08, tilt = 0;
      pt.eye = 1; pt.gape = 0.2;
      const talkHand = ptTalk ? -0.55 + Math.sin(t * 6) * 0.14 : -0.1;
      if (kind === "ramesh") {
        const w = env(5, 1.3); // a wave of pain: eyes shut, head back, hand pressing harder
        A[1].rotation.set(-0.95, 0, -1.15 - w * 0.12 + Math.sin(t * 2.2) * 0.03); A[0].rotation.set(talkHand - w * 0.5, 0, -0.12 + w * 0.5);
        headX = -0.2 * w; lean = 0.06 + 0.12 * w; pt.eye = 1 - 0.85 * w; pt.gape = 0.2 + w * 0.6;
        sweat.forEach((d, n) => { const f = (t * 0.45 + n * 0.5) % 1; d.position.y = 0.22 - f * 0.55; d.visible = f < 0.85; });
      } else if (kind === "meera") {
        const cough = env(6.5, 0.8), puff = env(9, 1.9, 3); // short of breath, a cough, and now and then the inhaler
        deep = 0.065; lean = 0.32 + cough * 0.14 * Math.abs(Math.sin(t * 22)); pt.gape = 0.55;
        A[0].rotation.set(-0.75, 0, -0.2); A[1].rotation.set(-0.75 - 1.35 * puff, 0, 0.2 - 0.95 * puff);
        A[0].position.y = A[1].position.y = 1.0 + breath * 0.05; headX = -0.12 * puff + 0.08 * cough; pt.eye = 1 - 0.5 * cough;
      } else if (kind === "arjun") {
        const g = env(4.2, 1.1); // curled round the pain, rocking, a grimace as it peaks
        lean = 0.36 + Math.sin(t * 1.4) * 0.05 + g * 0.08; tilt = -0.06;
        A[0].rotation.set(-0.7, 0, 0.5); A[1].rotation.set(-0.72, 0, -1.0 - g * 0.1); headX = 0.14 + 0.12 * g; pt.eye = 1 - 0.8 * g; pt.gape = 0.2 + 0.4 * g;
      } else if (kind === "lakshmi") {
        const fit = env(5.5, 1.6); // shivering under a shawl, with fits of coughing into her hand
        T.position.x = Math.sin(t * 41) * 0.012; lean = 0.15 + fit * 0.16 * Math.abs(Math.sin(t * 18)); deep = 0.05;
        A[0].rotation.set(-0.6, 0, 0.7); A[1].rotation.set(-0.6 - 1.35 * fit, 0, -0.7 + 0.25 * fit); headX = 0.1 * fit; pt.eye = 1 - 0.7 * fit; pt.gape = 0.2 + 0.7 * fit;
      } else if (kind === "kabir") {
        const ph = (t % 6.5) / 6.5, nod = ph < 0.82 ? ph / 0.82 : 1 - (ph - 0.82) / 0.18, sip = env(11, 2.6, 5); // nodding off, jerking awake, and always reaching for water
        deep = 0.075; lean = 0.18 + 0.1 * nod * (1 - sip); headX = (0.1 + 0.5 * nod) * (1 - sip) - 0.45 * sip; pt.eye = sip > 0.2 ? 0.6 : 1 - 0.8 * nod;
        A[0].rotation.set(-0.15, 0, -0.1); A[1].rotation.set(-0.3 - 1.75 * sip, 0, 0.15 - 0.75 * sip); pt.gape = 0.45;
      } else {
        const lift = env(6.5, 2.8); // one arm will not move; she lifts it with the other hand and it falls back
        tilt = -0.07; headZ = 0.16; pt.mouth.rotation.z = -0.3; lean = 0.08 + 0.06 * lift;
        A[1].rotation.set(0.05 - 0.6 * lift, 0, 0.03 + Math.sin(t * 1.2) * 0.02); A[0].rotation.set(ptTalk && lift < 0.1 ? talkHand : -0.1 - 0.75 * lift, 0, -0.1 + 1.0 * lift); headX = 0.12 * lift; pt.eye = 0.85;
      }
      if (bad) { lean += 0.1; headX += 0.12; deep += 0.02; }
      const b = breath * deep;
      T.scale.set(1 + b * 0.5, 1 + b, 1 + b * 0.8);
      T.rotation.set(lean, ease(T.rotation.y, coTalk ? 0.18 : 0, k), tilt);
      pt.head.rotation.set(headX + (ptTalk ? Math.sin(t * 7.5) * 0.07 : Math.sin(t * 0.9) * 0.02), pt.look + (ptTalk ? Math.sin(t * 3.1) * 0.08 : 0), headZ + (ptTalk ? Math.sin(t * 2.3) * 0.04 : 0));
      // whoever came with them has their own way of worrying
      if (co) {
        const C = co.arms; let cx = 0.04, cz = Math.sin(t * 0.7) * 0.02, hx = 0;
        co.eye = 1; co.gape = 0.2; co.away = 0;
        const cb = Math.sin(t * 1.6) * 0.02; co.torso.scale.set(1 + cb * 0.5, 1 + cb, 1 + cb * 0.8);
        if (kind === "ramesh") { const w = env(5, 1.3); cx = 0.14 + 0.1 * w; C[0].rotation.set(-0.9 - 0.4 * w, 0, 0.55 + Math.sin(t * 3) * 0.08 + 0.4 * w); C[1].rotation.set(-0.9, 0, -0.55 - Math.sin(t * 3) * 0.08); } // wringing his hands, reaching out when the pain comes
        else if (kind === "meera") { cx = 0.2; C[0].rotation.set(-1.25, 0, 0.9 + Math.sin(t * 2.2) * 0.14); C[0].position.y = 1.0 + Math.cos(t * 2.2) * 0.04; C[1].rotation.set(-0.5, 0, -0.3); } // rubbing her daughter's back
        else if (kind === "arjun") { C[0].rotation.set(-0.9, 0, 0.95); C[1].rotation.set(-0.9, 0, -0.95); co.g.position.x = cast.at[0] + Math.sin(t * 0.6) * 0.07; co.away = -0.9 * env(7, 2.4, 1); } // arms crossed, shifting his weight, glancing at the door
        else if (kind === "lakshmi") { const offer = env(8, 2.6, 2); cx = 0.1 + 0.1 * offer; C[0].rotation.set(-1.1, 0, 0.8); C[1].rotation.set(-0.9 - 0.5 * offer, 0, -0.3 + 0.5 * offer); } // a hand on her mother's shoulder, offering a warm drink
        else if (kind === "kabir") { const ph = (t % 6.5) / 6.5, shake = ph > 0.6 && ph < 0.86 ? 1 : 0, watch = env(9, 2.2, 6) * (1 - shake); cx = 0.1 + 0.12 * shake; C[0].rotation.set(-1.15 * shake - 0.1, 0, 0.9 * shake + Math.sin(t * 16) * 0.09 * shake - 0.1 * (1 - shake)); C[1].rotation.set(-1.1 * watch, 0, 0.1 - 0.7 * watch); hx = 0.35 * watch; } // shaking him awake, checking the time
        else { cx = 0.16; C[0].rotation.set(-1.05, 0, 0.75 + Math.sin(t * 1.5) * 0.1); C[1].rotation.set(-0.4, 0, -0.2); hx = 0.1; } // holding her mother's good hand and watching her face
        if (coTalk) { C[1].rotation.set(-0.7 + Math.sin(t * 4.4 + 1) * 0.3, 0, 0.45); if (kind === "arjun") C[0].rotation.set(-0.9 + Math.sin(t * 5.2) * 0.35, 0, -0.5); }
        co.torso.rotation.set(ease(co.torso.rotation.x, cx + (ptTalk ? 0.08 : 0), k), 0, cz);
        co.g.position.y = (cast.seat ? 0.62 : 0.95) + (coTalk ? Math.abs(Math.sin(t * 5)) * 0.03 : 0);
        co.head.rotation.set(hx + (coTalk ? Math.sin(t * 7.5) * 0.07 : Math.sin(t * 0.9 + 1) * 0.02), co.look + (coTalk ? Math.sin(t * 3.1) * 0.08 : 0), coTalk ? Math.sin(t * 2.3) * 0.04 : 0);
      }
      lamp.rotation.z = Math.sin(t * 0.9) * 0.05;
      stars.forEach((s, i) => { (s.material as THREE.MeshBasicMaterial).opacity = 0.45 + 0.55 * Math.abs(Math.sin(t * 1.3 + i * 1.7)); });
      orb.scale.setScalar(1 + Math.sin(t * 0.8) * 0.02);
      // the camera drifts a little, and leans with the pointer and towards whoever is talking
      camX = ease(camX, mx * 0.7 + (who === "companion" ? 0.5 : who === "patient" ? -0.35 : 0) + Math.sin(t * 0.35) * 0.18, Math.min(1, dt * 2.5));
      camera.position.set(0.55 + camX, 2.55, 9.2); camera.lookAt(0.55 + camX * 0.25, 1.95, 0);
      renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerleave", onLeave); trash.forEach((x) => x.dispose()); renderer.dispose(); renderer.domElement.remove(); };
  }, [c, day]); // eslint-disable-line react-hooks/exhaustive-deps

  const said = talking === "patient" ? `. ${c.name} is speaking` : talking === "companion" && c.companion ? `. ${c.companion.short} is speaking` : "";
  return <div ref={host} data-testid="scene-3d" role="img" aria-label={`${c.name} sitting up in a clinic bed${c.companion ? `, with ${c.companion.label} standing beside` : ""}${said}`} style={{ width: "100%", height: "100%", minHeight: 240 }} />;
}
