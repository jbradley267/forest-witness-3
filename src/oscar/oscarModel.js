import * as THREE from 'three/webgpu';
import { mx_noise_float, positionLocal, positionWorld, smoothstep, float, vec3, mix, uniform } from 'three/tsl';

/**
 * Stand-in Oscar (until a Blender model replaces him): a small, fluffy white dog with a blue harness,
 * built from simple shapes. Two "fur shells" with a noisy cut-out give the body and head a soft,
 * tufty outline. Faces +Z. About 30 cm at the shoulder.
 *
 * update(dt, { speed, sniff, wag }) animates a trot (diagonal leg pairs), body and head bob,
 * sniffing (head down, nose twitch), tail wag and floppy ears.
 */
export function createOscar() {
  const root = new THREE.Group();
  root.name = 'oscar';

  const furColor = mix(vec3(0.93, 0.91, 0.86), vec3(0.99, 0.98, 0.95), mx_noise_float(positionLocal.mul(30)).mul(0.5).add(0.5));
  const fur = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  fur.colorNode = furColor;
  const shell = (cut) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, alphaTest: 0.5, side: THREE.DoubleSide });
    m.colorNode = furColor.mul(0.97);
    m.opacityNode = smoothstep(cut, cut + 0.15, mx_noise_float(positionWorld.mul(90)).mul(0.5).add(0.5));
    return m;
  };
  const shells = [shell(0.45), shell(0.62)];
  const dark = new THREE.MeshStandardNodeMaterial({ color: 0x141210, roughness: 0.35 });
  const harness = new THREE.MeshStandardNodeMaterial({ color: 0x2a4fb8, roughness: 0.55 });

  const fluffy = (geo, parent, pos, scale = [1, 1, 1]) => {
    const m = new THREE.Mesh(geo, fur);
    m.position.set(...pos); m.scale.set(...scale); m.castShadow = true;
    parent.add(m);
    shells.forEach((sm, i) => { const s = new THREE.Mesh(geo, sm); s.scale.setScalar(1.05 + i * 0.05); m.add(s); });
    return m;
  };

  // body + chest
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.2;
  root.add(bodyPivot);
  fluffy(new THREE.SphereGeometry(0.11, 20, 14), bodyPivot, [0, 0, 0], [1, 0.95, 1.85]);
  fluffy(new THREE.SphereGeometry(0.1, 18, 12), bodyPivot, [0, 0.02, 0.13], [1.05, 1.05, 1]);
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.016, 8, 28), harness);
  band.position.set(0, 0.01, 0.08); band.scale.set(1, 1.04, 1);
  bodyPivot.add(band);
  const strap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.16), harness);
  strap.position.set(0, 0.11, 0.0);
  bodyPivot.add(strap);

  // head
  const head = new THREE.Group();
  head.position.set(0, 0.11, 0.2);
  bodyPivot.add(head);
  fluffy(new THREE.SphereGeometry(0.085, 20, 14), head, [0, 0.03, 0.02], [1, 0.95, 1]);
  fluffy(new THREE.SphereGeometry(0.045, 14, 10), head, [0, 0.0, 0.09], [0.9, 0.75, 1.1]);   // snout
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.017, 10, 8), dark);
  nose.position.set(0, 0.012, 0.135);
  head.add(nose);
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), dark);
    eye.position.set(0.034 * s, 0.05, 0.085);
    head.add(eye);
  }
  const ears = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.075 * s, 0.07, 0.0);
    head.add(pivot);
    fluffy(new THREE.SphereGeometry(0.05, 14, 10), pivot, [0.012 * s, -0.06, 0], [0.55, 1.2, 0.9]);
    return pivot;
  });

  // legs: pivots at shoulders / hips so they swing
  const legGeo = new THREE.CapsuleGeometry(0.028, 0.11, 4, 10).translate(0, -0.07, 0);
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.06 * sx, -0.04, 0.12 * sz);
    bodyPivot.add(pivot);
    fluffy(legGeo, pivot, [0, 0, 0], [1, 1, 1]);
    return pivot;
  });

  // tail: a fluffy plume curled over the back
  const tail = new THREE.Group();
  tail.position.set(0, 0.06, -0.19);
  bodyPivot.add(tail);
  const plume = fluffy(new THREE.SphereGeometry(0.05, 14, 10), tail, [0, 0.06, -0.03], [0.8, 1.3, 0.8]);
  plume.rotation.x = -0.5;

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });

  let phase = 0, t = 0, sniffAmt = 0;
  const update = (dt, { speed = 0, sniff = false, wag = 1 } = {}) => {
    t += dt;
    const moving = Math.min(1, speed / 1.4);
    phase += dt * (3 + speed * 3.2);
    const s = Math.sin(phase);
    legs[0].rotation.x = s * 0.7 * moving;  legs[3].rotation.x = s * 0.7 * moving;    // front-left + back-right
    legs[1].rotation.x = -s * 0.7 * moving; legs[2].rotation.x = -s * 0.7 * moving;   // front-right + back-left
    bodyPivot.position.y = 0.2 + Math.abs(Math.cos(phase)) * 0.014 * moving + Math.sin(t * 2.2) * 0.002;
    sniffAmt += ((sniff ? 1 : 0) - sniffAmt) * Math.min(1, dt * 6);
    head.rotation.x = 0.1 + sniffAmt * 0.75 + Math.sin(phase * 2) * 0.04 * moving;
    head.position.y = 0.11 - sniffAmt * 0.05;
    nose.position.z = 0.135 + (sniff ? Math.sin(t * 38) * 0.003 : 0);
    tail.rotation.y = Math.sin(t * (6 + wag * 6)) * (0.3 + 0.25 * wag);
    tail.rotation.x = -0.2 - 0.2 * wag;
    ears.forEach((e, i) => { e.rotation.z = (i ? -1 : 1) * (0.15 + Math.sin(phase + i) * 0.12 * moving) ; e.rotation.x = sniffAmt * 0.4; });
  };

  /** Where the nose is, in world space (for scent wisps). */
  const nosePosition = (out = new THREE.Vector3()) => nose.getWorldPosition(out);

  return { root, update, nosePosition };
}
