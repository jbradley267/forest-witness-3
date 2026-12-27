import * as THREE from 'three/webgpu';
import { texture, uniform, vec3, float, smoothstep, positionWorld, vec2, mix } from 'three/tsl';
import { heightAt, streamDistance, mulberry32 } from '../world/terrain.js';
import { pushPos } from '../world/wind.js';

/**
 * Clue 2: a scent trail. Faint golden paw prints that only show for a few seconds after Oscar sniffs,
 * and only near him - so you have to sniff, follow, sniff again. The trail winds around trunks and
 * ends where something is buried. Nothing is visible at the end until Oscar digs.
 */
function pawTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#fff';
  g.beginPath(); g.ellipse(32, 40, 13, 11, 0, 0, Math.PI * 2); g.fill();            // pad
  for (const [x, y, r] of [[17, 22, 6], [27, 15, 6], [38, 15, 6], [47, 22, 6]]) { g.beginPath(); g.ellipse(x, y, r * 0.85, r, 0, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c);
  return t;
}

/** A winding route from `from` to `to` through the given waypoints, kept clear of trunks and the stream. */
export function trailPoints(waypoints, treeSpots, spacing = 0.62, seed = 9) {
  const rand = mulberry32(seed);
  const pts = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i], b = waypoints[i + 1], len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 0; d < len; d += spacing) {
      const t = d / len;
      // smooth wander across the line
      const nx = -(b.z - a.z) / len, nz = (b.x - a.x) / len;
      const wob = Math.sin(t * Math.PI * 2 + i) * 0.6 + (rand() - 0.5) * 0.15;
      let x = a.x + (b.x - a.x) * t + nx * wob, z = a.z + (b.z - a.z) * t + nz * wob;
      for (let pass = 0; pass < 3; pass++) for (const tr of treeSpots) {   // step around trunks, rocks and logs
        const keep = (tr.r ?? 0.5) + 0.8;
        const dx = x - tr.x, dz = z - tr.z, dd = Math.hypot(dx, dz);
        if (dd < keep && dd > 1e-3) { x = tr.x + (dx / dd) * keep; z = tr.z + (dz / dd) * keep; }
      }
      if (streamDistance(x, z) < 2.6) continue;
      pts.push(new THREE.Vector3(x, heightAt(x, z), z));
    }
  }
  const last = waypoints[waypoints.length - 1];
  pts.push(new THREE.Vector3(last.x, heightAt(last.x, last.z), last.z));
  return pts;
}

export function createScentTrail(scene, points) {
  // The prints only glow for a few seconds after a sniff, and only within about 13 m of Oscar.
  // (A steady trail - the prints on to the next grove - stays lit and shows much further ahead.)
  const reveal = uniform(0), steadyU = uniform(0);
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const dist = positionWorld.xz.sub(vec2(pushPos.x, pushPos.z)).length();
  const near = mix(smoothstep(float(13), float(4), dist), smoothstep(float(45), float(20), dist), steadyU);
  mat.colorNode = vec3(1.0, 0.84, 0.5).mul(1.4);
  mat.opacityNode = texture(pawTexture()).a.mul(reveal).mul(near);
  const geo = new THREE.PlaneGeometry(0.28, 0.28).rotateX(-Math.PI / 2);
  const mesh = new THREE.InstancedMesh(geo, mat, points.length);
  mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.name = 'scent-trail';
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), s = new THREE.Vector3(1, 1, 1);
  points.forEach((p, i) => {
    const nxt = points[Math.min(i + 1, points.length - 1)], prv = points[Math.max(i - 1, 0)];
    const dir = Math.atan2(nxt.x - prv.x, nxt.z - prv.z);
    const side = i % 2 ? 0.11 : -0.11;                    // left, right, left...
    const pos = p.clone().add(new THREE.Vector3(Math.cos(dir) * side, 0.03, -Math.sin(dir) * side));
    pos.y = heightAt(pos.x, pos.z) + 0.03;
    q.setFromAxisAngle(up, dir + Math.PI);               // toes point along the trail
    mesh.setMatrixAt(i, m4.compose(pos, q, s));
  });
  scene.add(mesh);

  let left = 0, enabled = false;
  return {
    points,
    end: points[points.length - 1],
    set enabled(v) { enabled = v; if (!v) { left = 0; reveal.value = 0; } },
    get enabled() { return enabled; },
    /** show the prints for a while (called on each sniff) */
    show(seconds = 7) { if (enabled) left = seconds; },
    set steady(v) { steadyU.value = v ? 1 : 0; },
    get steady() { return steadyU.value > 0.5; },
    /** nearest print to `pos` and the one a few steps further along (to point the wisps) */
    nearest(pos) {
      let best = 0, bd = Infinity;
      points.forEach((p, i) => { const d = Math.hypot(p.x - pos.x, p.z - pos.z); if (d < bd) { bd = d; best = i; } });
      return { index: best, distance: bd, ahead: points[Math.min(best + 6, points.length - 1)] };
    },
    update(dt) {
      left = steadyU.value > 0.5 && enabled ? Math.max(left, 2) : Math.max(0, left - dt);   // a steady trail never fades
      const target = left > 0 ? Math.min(1, left / 1.5) : 0;      // fade out over the last 1.5 s
      reveal.value += (target - reveal.value) * Math.min(1, dt * (target > reveal.value ? 3 : 2));
    },
  };
}
