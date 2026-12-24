import * as THREE from 'three/webgpu';
import { uv, vec3, float, smoothstep, length } from 'three/tsl';

/**
 * Scent wisps: faint golden motes that leave Oscar's nose when he sniffs and drift toward the clue.
 * More, brighter and longer-lived wisps the closer the clue is - a gentle "warmer / colder" cue.
 * Camera-facing quads (WebGPU has no sized points), so the effect looks the same everywhere.
 */
export function createScent(scene, max = 80) {
  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const r = length(uv().sub(0.5)).mul(2);
  mat.colorNode = vec3(1.0, 0.86, 0.5);
  mat.opacityNode = smoothstep(float(1), float(0), r).pow(1.6).mul(0.8);
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.13, 0.13), mat, max);
  mesh.count = 0; mesh.frustumCulled = false; mesh.renderOrder = 3;
  scene.add(mesh);
  const motes = Array.from({ length: max }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0, max: 1, seed: Math.random() * 10 }));
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();

  return {
    /** strength 0..1 (how close), dir = unit vector toward the clue */
    emit(from, dir, strength) {
      const count = Math.round(6 + strength * 34);
      for (let i = 0; i < count; i++) {
        const m = motes.find((x) => x.life <= 0);
        if (!m) break;
        m.p.copy(from).add(new THREE.Vector3((Math.random() - 0.5) * 0.15, Math.random() * 0.1, (Math.random() - 0.5) * 0.15));
        const speed = 0.35 + strength * 0.9;
        m.v.copy(dir).multiplyScalar(speed * (0.7 + Math.random() * 0.6)).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.12 + Math.random() * 0.15, (Math.random() - 0.5) * 0.3));
        m.max = m.life = 1.6 + strength * 2.4 + Math.random() * 0.6;
        m.delay = i * 0.04;
      }
    },
    update(dt, camera) {
      let n = 0;
      q.copy(camera.quaternion);
      for (const m of motes) {
        if (m.life <= 0) continue;
        if (m.delay > 0) { m.delay -= dt; continue; }
        m.life -= dt;
        m.seed += dt;
        m.p.addScaledVector(m.v, dt);
        m.p.x += Math.sin(m.seed * 3.1) * 0.08 * dt; m.p.y += Math.sin(m.seed * 2.3) * 0.05 * dt;
        const f = m.life / m.max, s = Math.sin(Math.PI * Math.min(1, f * 1.2)) * (0.6 + 0.4 * f);
        m4.compose(m.p, q, new THREE.Vector3(s, s, s));
        mesh.setMatrixAt(n++, m4);
      }
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
