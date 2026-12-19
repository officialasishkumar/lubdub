import { useEffect, useRef, useSyncExternalStore } from "react";
import * as THREE from "three";
import type { CaseFile } from "../engine/types";
import { onTalker, talkerNow } from "./speech";

// The bedside as a small 3D stage: the patient sitting up in bed and whoever came with them.
// They breathe at the patient's own breathing rate, blink, look at whoever is talking, and the
// talker's mouth and hands move. How the patient holds themselves follows the complaint.

interface Props { c: CaseFile; breaths: number; worse: boolean; day: boolean; onFail: () => void }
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
      return { g, torso, head, eyes, brows, mouth, arms, blinkAt: 1 + Math.random() * 3, look: 0 };
    };
    const old = c.age >= 60, woman = c.sex === "female";
    const pt = person(c.look.body, c.look.skin, c.look.hair, { bun: woman && old, cap: !woman && old });
    pt.g.position.set(-0.55, 0.95, 0.05); pt.g.rotation.y = 0.28;
    const label = (c.companion?.label ?? "").toLowerCase();
    const co = c.companion ? person(woman ? "#FF7A59" : "#FF7A59", "#B97A4E", "#1B1F4A", { legs: true, bun: /daughter|mother|wife|sister/.test(label) }) : undefined;
    if (co) { co.g.position.set(2.05, 0.95, -1.25); co.g.rotation.y = -0.5; }
    // how the patient holds themselves, from what they came in with
    const pose = c.specialty;
    const rest = (a: THREE.Group, x: number, z: number) => { a.rotation.set(x, 0, z); };
    rest(pt.arms[0], 0, -0.12); rest(pt.arms[1], 0, 0.12);
    if (co) { rest(co.arms[0], 0, -0.1); rest(co.arms[1], 0, 0.1); }
    pt.brows[0].rotation.z = 0.32; pt.brows[1].rotation.z = -0.32; // worried
    if (co) { co.brows[0].rotation.z = 0.2; co.brows[1].rotation.z = -0.2; }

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
      for (const [i, p] of [pt, co].entries()) {
        if (!p) continue;
        const isPt = i === 0, speaking = who === (isPt ? "patient" : "companion");
        // breathing: the patient at their own rate, deeper when short of breath
        const b = isPt ? breath * (pose === "Lungs" || bad ? 0.05 : 0.028) : Math.sin(t * 1.6) * 0.02;
        p.torso.scale.set(1 + b * 0.5, 1 + b, 1 + b * 0.8);
        if (isPt && (pose === "Lungs" || bad)) { p.arms[0].position.y = 1.0 + breath * 0.035; p.arms[1].position.y = 1.0 + breath * 0.035; }
        // blinking
        p.blinkAt -= dt; const shut = p.blinkAt < 0.12; if (p.blinkAt < 0) p.blinkAt = (isPt && pose === "Hormones" ? 1.6 : 2.4) + Math.random() * 3;
        for (const e of p.eyes) e.scale.y = ease(e.scale.y, shut ? 0.1 : isPt && pose === "Hormones" ? 0.55 : 1, Math.min(1, dt * 30));
        // talking: the mouth opens and closes unevenly, the head nods, the eyebrows lift
        const open = speaking ? 0.35 + Math.abs(Math.sin(t * 17) * Math.sin(t * 5.3 + 1)) * 1.25 : isPt && pose === "Lungs" ? 0.5 : 0.2;
        p.mouth.scale.y = ease(p.mouth.scale.y, open, Math.min(1, dt * 22)); p.mouth.scale.x = ease(p.mouth.scale.x, speaking ? 1.0 : 1.25, k);
        const lift = speaking ? 0.03 : 0; p.brows[0].position.y = ease(p.brows[0].position.y, 0.2 + lift, k); p.brows[1].position.y = p.brows[0].position.y;
        // look at whoever is talking; the listener turns their head
        const other = isPt ? co : pt;
        const want = who && !speaking && other ? (isPt ? 0.55 : -0.5) : speaking && other ? (isPt ? 0.3 : -0.3) : 0;
        p.look = ease(p.look, want, Math.min(1, dt * 4));
        const droop = isPt ? (pose === "Hormones" ? 0.22 : 0) + (bad ? 0.14 : 0) + (pose === "Abdomen" ? 0.1 : 0) : 0;
        p.head.rotation.set(droop + (speaking ? Math.sin(t * 7.5) * 0.07 : Math.sin(t * 0.9 + i) * 0.02), p.look + (speaking ? Math.sin(t * 3.1) * 0.08 : 0), isPt && pose === "Nervous system" ? 0.16 : speaking ? Math.sin(t * 2.3) * 0.04 : 0);
        if (isPt && pose === "Nervous system") p.mouth.rotation.z = -0.3;
        // hands
        if (isPt) {
          const g = speaking ? Math.sin(t * 6) * 0.12 : 0;
          if (pose === "Heart") { p.arms[1].rotation.set(-0.95, 0, -1.15 + Math.sin(t * 2.2) * 0.03); p.arms[0].rotation.set(speaking ? -0.5 + g : 0, 0, -0.12); }
          else if (pose === "Abdomen") { p.arms[0].rotation.set(-0.55, 0, 0.75); p.arms[1].rotation.set(-0.55, 0, -0.75); p.torso.rotation.x = 0.16 + Math.sin(t * 1.3) * 0.02; }
          else if (pose === "Nervous system") { p.arms[0].rotation.set(0.05, 0, -0.04); p.arms[1].rotation.set(speaking ? -0.7 + g : -0.15, 0, 0.2); p.torso.rotation.z = -0.07; }
          else if (pose === "Lungs") { p.arms[0].rotation.set(-0.35, 0, -0.5); p.arms[1].rotation.set(-0.35, 0, 0.5); p.torso.rotation.x = 0.12; }
          else { p.arms[0].rotation.set(speaking ? -0.4 + g : -0.1, 0, -0.15); p.arms[1].rotation.set(-0.1, 0, 0.15); p.torso.rotation.x = 0.1; }
          p.torso.rotation.y = ease(p.torso.rotation.y, who === "companion" ? 0.18 : 0, k);
        } else {
          // the companion talks with their hands, and fidgets when listening
          p.arms[0].rotation.set(speaking ? -0.9 + Math.sin(t * 5.2) * 0.35 : Math.sin(t * 0.8) * 0.04, 0, speaking ? -0.5 : -0.1);
          p.arms[1].rotation.set(speaking ? -0.7 + Math.sin(t * 4.4 + 1) * 0.3 : 0, 0, speaking ? 0.45 : 0.1);
          p.torso.rotation.z = Math.sin(t * 0.7) * 0.025; p.g.position.y = 0.95 + (speaking ? Math.abs(Math.sin(t * 5)) * 0.03 : 0);
          p.torso.rotation.x = ease(p.torso.rotation.x, who === "patient" ? 0.12 : 0.03, k);
        }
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
