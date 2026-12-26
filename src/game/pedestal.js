import * as THREE from 'three/webgpu';
import { texture, uv, vec2, float, mix, uniform, vec3 } from 'three/tsl';
import { heightAt } from '../world/terrain.js';

/**
 * Puzzle pedestal in ForestWitness2 style: a wooden cabinet with six brass lamp rings and a
 * framed puzzle panel. It starts buried and rises out of the ground (rise()), shaking off soil.
 * The panel shows the current puzzle through a canvas texture.
 */
export function createPedestal(scene, { x, z, facing = 0, woodTex, lamps = 6 }) {
  const group = new THREE.Group();
  group.name = 'pedestal';
  const ground = heightAt(x, z);
  group.position.set(x, ground - 1.7, z);
  group.rotation.y = facing;
  scene.add(group);

  const wood = new THREE.MeshStandardNodeMaterial({ roughness: 0.7 });
  // the picture once per face (it isn't seamless, so repeating it showed a join across the cabinet)
  if (woodTex) wood.colorNode = texture(woodTex, uv()).rgb.mul(0.9);
  else wood.color.set(0x5a3a22);
  const darkWood = new THREE.MeshStandardNodeMaterial({ roughness: 0.75 });
  darkWood.colorNode = woodTex ? texture(woodTex, uv()).rgb.mul(0.55) : vec3(0.2, 0.12, 0.07);
  const brass = new THREE.MeshStandardNodeMaterial({ color: 0xb08a3e, metalness: 0.85, roughness: 0.35 });

  const box = (w, h, d, mat, y, zOff = 0) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(0, y, zOff); m.castShadow = m.receiveShadow = true; group.add(m); return m;
  };
  box(1.25, 0.22, 0.85, darkWood, 0.11);          // base
  // a low header: the lamp row sits just above the board's frame, with the cap right above the lamps
  box(1.0, 1.0, 0.62, wood, 0.22 + 0.5);          // cabinet
  box(1.2, 0.1, 0.8, darkWood, 1.27);             // cap
  for (const s of [-1, 1]) { const post = box(0.1, 1.0, 0.1, darkWood, 0.72, 0.29); post.position.x = 0.47 * s; }

  // puzzle panel (canvas texture), with a brass frame
  const panelCanvas = document.createElement('canvas');
  panelCanvas.width = panelCanvas.height = 512;
  const panelTex = new THREE.CanvasTexture(panelCanvas);
  panelTex.colorSpace = THREE.SRGBColorSpace;
  const panelMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  panelMat.colorNode = texture(panelTex).rgb;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.66), panelMat);
  panel.position.set(0, 0.72, 0.328);          // clearly in front of the frame (no flicker)
  group.add(panel);
  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.74, 0.012), brass);
  frame.position.set(0, 0.72, 0.316);
  group.add(frame);

  // six lamp rings: dark until a puzzle is solved, then warm gold
  const lampMats = [];
  for (let i = 0; i < lamps; i++) {
    const xx = (i - (lamps - 1) / 2) * 0.095;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.009, 8, 20), brass);
    ring.position.set(xx, 1.145, 0.322); group.add(ring);
    const m = new THREE.MeshStandardNodeMaterial({ color: 0x0c0a08, roughness: 0.4 });
    m.emissive = new THREE.Color(0xffc14d); m.emissiveIntensity = 0;
    const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.026, 20), m);
    bulb.position.set(xx, 1.145, 0.318); group.add(bulb);
    lampMats.push(m);
  }

  // soil puffs while rising
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshStandardNodeMaterial({ color: 0x4a3a28, roughness: 1 }), 40);
  dust.count = 0; dust.frustumCulled = false; scene.add(dust);
  const bits = Array.from({ length: 40 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }));

  let rising = 0, risen = false;
  const m4 = new THREE.Matrix4();
  const api = {
    group, panel, panelCanvas, panelTex,
    get risen() { return risen; },
    /** world position + direction of the viewing spot in front of the panel */
    viewPoint(dist = 2.05) {
      // framed so the small lamp row sits near the top of the screen, just above the puzzle board overlay
      const fwd = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
      const centre = new THREE.Vector3(x, ground + 0.72, z);
      return { eye: centre.clone().addScaledVector(fwd, dist).add(new THREE.Vector3(0, 0.12, 0)), look: centre.clone().add(new THREE.Vector3(0, -0.47, 0)) };
    },
    front(dist = 1.2) { return new THREE.Vector3(x + Math.sin(facing) * dist, ground, z + Math.cos(facing) * dist); },
    rise(instant = false) {
      if (instant) { risen = true; group.position.y = ground; return; }
      rising = 0.0001;
    },
    setLamps(flags) { flags.forEach((on, i) => { if (lampMats[i]) lampMats[i].emissiveIntensity = on ? 2.2 : 0; }); },
    updatePanel() { panelTex.needsUpdate = true; },
    update(dt) {
      if (rising > 0 && !risen) {
        rising += dt / 3.5;
        const t = Math.min(1, rising), e = 1 - Math.pow(1 - t, 3);
        group.position.y = ground - 1.7 * (1 - e);
        group.position.x = x + Math.sin(rising * 60) * 0.01 * (1 - t);
        if (Math.random() < dt * 25) {
          const b = bits.find((q) => q.life <= 0);
          if (b) { const a = Math.random() * Math.PI * 2; b.p.set(x + Math.cos(a) * 0.6, ground + 0.05, z + Math.sin(a) * 0.5); b.v.set(Math.cos(a) * 0.6, 1.2 + Math.random(), Math.sin(a) * 0.6); b.life = 1; }
        }
        if (t >= 1) { risen = true; group.position.x = x; }
      }
      let n = 0;
      for (const b of bits) {
        if (b.life <= 0) continue;
        b.life -= dt * 1.2; b.v.y -= 6 * dt; b.p.addScaledVector(b.v, dt);
        if (b.p.y < ground) b.life = 0;
        m4.makeScale(b.life, b.life, b.life).setPosition(b.p);
        dust.setMatrixAt(n++, m4);
      }
      dust.count = n; dust.instanceMatrix.needsUpdate = true;
    },
  };
  return api;
}
