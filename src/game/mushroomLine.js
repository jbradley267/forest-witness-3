// Clue 1 (Mossy Clearing): the mushroom line. Mushrooms grow in a winding line across the ferns, from a
// fairy ring (the puzzle panels' start circle) to a stubby end (their exit). Walk Oscar into the ring,
// then along the line to its end without straying, and the pedestal rises. Starting from the wrong end,
// or cutting a corner, does nothing - the mushrooms he has passed glow, and go dark again if he strays.
import * as THREE from 'three/webgpu';
import { heightAt, streamDistance, mulberry32 } from '../world/terrain.js';

export function createMushroomLine(scene, start, { obstacles = [], seed = 11 } = {}) {
  const rand = mulberry32(seed);
  const free = (x, z) => Math.hypot(x, z) < 44 && streamDistance(x, z) > 2.6 && !obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < (o.r || 0.5) + 1.3);

  // the route: a seeded wander of ~11 steps of 1.5 m, turning gently, clear of trees, rocks and water
  let pts = null;
  for (let attempt = 0; attempt < 400 && !pts; attempt++) {
    const p = [new THREE.Vector2(start.x, start.z)];
    let h = rand() * Math.PI * 2, ok = true;
    for (let i = 0; i < 11 && ok; i++) {
      let placed = false;
      for (let k = 0; k < 12 && !placed; k++) {
        const nh = h + (rand() - 0.5) * 1.3, q = p[p.length - 1];
        const x = q.x + Math.sin(nh) * 1.5, z = q.y + Math.cos(nh) * 1.5;
        if (free(x, z) && p.every((o, j) => j > p.length - 3 || Math.hypot(o.x - x, o.y - z) > 2.2)) { p.push(new THREE.Vector2(x, z)); h = nh; placed = true; }
      }
      ok = placed;
    }
    if (ok) pts = p;
  }
  pts ||= [new THREE.Vector2(start.x, start.z), new THREE.Vector2(start.x + 8, start.z)];
  // smooth it, then a sample every 0.45 m
  const curve = new THREE.SplineCurve(pts);
  const samples = curve.getSpacedPoints(Math.max(8, Math.round(curve.getLength() / 0.45)));

  // the mushrooms: one instanced cap + stem each; the ring is bigger ones, the end a little stub
  const spots = [];
  samples.slice(2).forEach((s, i) => spots.push({ x: s.x + (rand() - 0.5) * 0.12, z: s.y + (rand() - 0.5) * 0.12, k: 0.9 + rand() * 0.3, line: i + 2 }));
  const s0 = samples[0];
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; spots.push({ x: s0.x + Math.cos(a) * 0.9, z: s0.y + Math.sin(a) * 0.9, k: 1.5, line: -1 }); }
  const end = samples[samples.length - 1], before = samples[samples.length - 3];
  const ex = end.x - before.x, ez = end.y - before.y, em = Math.hypot(ex, ez) || 1;
  for (const t of [0.35, 0.7]) spots.push({ x: end.x + ex / em * t, z: end.y + ez / em * t, k: 1.25, line: samples.length });   // the stub
  const capGeo = new THREE.SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.6, 1).translate(0, 0.09, 0);
  const stemGeo = new THREE.CylinderGeometry(0.018, 0.024, 0.1, 6).translate(0, 0.05, 0);
  const capMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  capMat.emissive = new THREE.Color(0xffc060); capMat.emissiveIntensity = 0.0;
  const stemMat = new THREE.MeshStandardNodeMaterial({ color: 0xe8e0cc, roughness: 0.8 });
  const caps = new THREE.InstancedMesh(capGeo, capMat, spots.length), stems = new THREE.InstancedMesh(stemGeo, stemMat, spots.length);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), e = new THREE.Euler();
  const base = new THREE.Color(0.62, 0.42, 0.24), lit = new THREE.Color(1.0, 0.82, 0.45), c = new THREE.Color();
  spots.forEach((s, i) => {
    e.set((rand() - 0.5) * 0.3, rand() * 6.28, (rand() - 0.5) * 0.3); q.setFromEuler(e);
    m.compose(p.set(s.x, heightAt(s.x, s.z) - 0.01, s.z), q, sc.setScalar(s.k));
    caps.setMatrixAt(i, m); stems.setMatrixAt(i, m);
    caps.setColorAt(i, c.copy(base).offsetHSL(0, 0, (rand() - 0.5) * 0.08));
  });
  caps.castShadow = stems.castShadow = true;
  const group = new THREE.Group(); group.name = 'clue-mushroom-line';
  group.add(caps, stems); scene.add(group);

  // following the line
  let tracing = false, reach = 0, found = false, ready = false, glow = 0;
  const paint = () => {
    spots.forEach((s, i) => caps.setColorAt(i, c.copy(base).lerp(lit, (tracing && s.line <= reach) || found ? 1 : 0)));
    caps.instanceColor.needsUpdate = true;
  };
  const startPos = new THREE.Vector3(s0.x, heightAt(s0.x, s0.y), s0.y);
  return {
    position: startPos,
    path: samples,                                                  // (for testing)
    get found() { return found; },
    get ready() { return ready && !found; },
    reveal() { found = true; tracing = false; paint(); },
    sniff(pos, d) {
      if (found) return null;
      if (d < 3) return { face: new THREE.Vector3(samples[3].x, startPos.y, samples[3].y), ms: 4000, hint: 'A ring of mushrooms... and more of them, winding away through the ferns.' };
      return { toward: startPos, hint: d < 12 ? 'Mushrooms - Oscar can smell them close by.' : d < 25 ? 'The scent is getting stronger.' : 'A faint, earthy scent drifts on the air...' };
    },
    update(dt, camera, pos) {
      if (found || !pos) { glow = Math.max(0, glow - dt); return; }
      if (!tracing && Math.hypot(pos.x - s0.x, pos.z - s0.y) < 0.9) { tracing = true; reach = 0; paint(); }
      if (tracing) {
        // how far along the line he is, and how far off it
        let best = Infinity, bi = reach;
        for (let i = Math.max(0, reach - 4); i < Math.min(samples.length, reach + 10); i++) {
          const d = Math.hypot(pos.x - samples[i].x, pos.z - samples[i].y);
          if (d < best) { best = d; bi = i; }
        }
        if (best > 1.1) { tracing = false; reach = 0; paint(); }     // strayed off the line: it goes dark
        else if (bi > reach) { reach = bi; paint(); if (reach >= samples.length - 2) ready = true; }
      }
    },
  };
}
