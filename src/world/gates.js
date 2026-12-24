import * as THREE from 'three/webgpu';
import { uniform, uv, time, sin, float, vec3, smoothstep } from 'three/tsl';
import { heightAt } from './terrain.js';

/**
 * A grove gate: two tall mossy standing stones with a gap between them. Closed, it is just old
 * stones. Open, a faint golden haze hangs in the gap; walking Oscar through it takes you on.
 */
export function createGate(scene, gate, makeRock) {
  const group = new THREE.Group();
  group.name = `gate-to-${gate.to}`;
  const y = heightAt(gate.x, gate.z);
  group.position.set(gate.x, y, gate.z);
  group.rotation.y = gate.facing;
  scene.add(group);

  const colliders = [];
  const side = new THREE.Vector3(Math.cos(gate.facing), 0, -Math.sin(gate.facing));   // across the opening
  for (const s of [-1, 1]) {
    const stone = makeRock(0.95, 3.3);
    stone.position.set(s * 2.0, -0.25, 0);
    stone.rotation.z = s * -0.06;
    group.add(stone);
    const wx = gate.x + side.x * s * 2.0, wz = gate.z + side.z * s * 2.0;
    stone.position.y = heightAt(wx, wz) - y - 0.25;
    colliders.push({ x: wx, z: wz, r: 1.05 });
  }

  // golden haze in the gap (only while open)
  const open = uniform(0);
  const haze = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const u = uv();
  const edge = smoothstep(0, 0.25, u.x).mul(smoothstep(1, 0.75, u.x)).mul(smoothstep(1, 0.4, u.y));
  haze.colorNode = vec3(1, 0.85, 0.55);
  haze.opacityNode = edge.mul(open).mul(sin(time.mul(1.3).add(u.y.mul(4))).mul(0.1).add(0.34));
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 3).translate(0, 1.5, 0), haze);
  plane.renderOrder = 3;
  group.add(plane);

  let isOpen = false;
  return {
    to: gate.to, label: gate.label, colliders,
    center: new THREE.Vector3(gate.x, y, gate.z),
    /** direction pointing into the grove */
    inward: new THREE.Vector3(Math.sin(gate.facing), 0, Math.cos(gate.facing)),
    get open() { return isOpen; },
    set open(v) { isOpen = v; },
    update(dt) { open.value += ((isOpen ? 1 : 0) - open.value) * Math.min(1, dt * 1.5); },
  };
}
