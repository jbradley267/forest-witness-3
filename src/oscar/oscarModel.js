import * as THREE from 'three/webgpu';
import { mx_noise_float, positionLocal, positionWorld, smoothstep, float, vec3, mix, uniform, texture, uv, vec2 } from 'three/tsl';
import { assetUrl } from '../config.js';

/**
 * Oscar: a small, shaggy cream-coloured dog built from simple shapes, wearing his real face (the
 * ForestWitness 2 picture, fw2/textures/oscar_face.png) on the front of his head. Three "fur shells"
 * with a noisy cut-out give the body and head a long, shaggy outline. Faces +Z. About 30 cm at the
 * shoulder.
 *
 * update(dt, { speed, sniff, wag }) animates a trot (diagonal leg pairs), body and head bob,
 * sniffing (head down, nose twitch), tail wag and floppy ears.
 */
export function createOscar() {
  const root = new THREE.Group();
  root.name = 'oscar';

  // warm cream fur, a touch more apricot in the shadows of the coat
  // (colours from his photo, lifted a little since the forest light is softer than full sun)
  const furColor = mix(vec3(0.74, 0.61, 0.44), vec3(0.98, 0.89, 0.72), mx_noise_float(positionLocal.mul(22)).mul(0.5).add(0.5));
  const fur = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  fur.colorNode = furColor;
  // shaggy: three shells, longer and more ragged toward the outside (coarser noise = longer locks)
  const shell = (cut, freq, shade) => {
    const m = new THREE.MeshStandardNodeMaterial({ roughness: 1, alphaTest: 0.5, side: THREE.DoubleSide });
    m.colorNode = furColor.mul(shade);
    const n = mx_noise_float(positionWorld.mul(freq)).mul(0.5).add(0.5).mul(0.7).add(mx_noise_float(positionWorld.mul(freq * 3.1)).mul(0.5).add(0.5).mul(0.3));
    m.opacityNode = smoothstep(cut, cut + 0.12, n);
    return m;
  };
  const shells = [shell(0.38, 70, 0.96), shell(0.5, 55, 1.0), shell(0.6, 42, 1.02)];
  const dark = new THREE.MeshStandardNodeMaterial({ color: 0x141210, roughness: 0.35 });

  const fluffy = (geo, parent, pos, scale = [1, 1, 1]) => {
    const m = new THREE.Mesh(geo, fur);
    m.position.set(...pos); m.scale.set(...scale); m.castShadow = true;
    parent.add(m);
    shells.forEach((sm, i) => { const s = new THREE.Mesh(geo, sm); s.scale.setScalar(1.07 + i * 0.08); m.add(s); });
    return m;
  };

  // body + chest
  const bodyPivot = new THREE.Group();
  bodyPivot.position.y = 0.22;
  root.add(bodyPivot);
  fluffy(new THREE.SphereGeometry(0.11, 20, 14), bodyPivot, [0, 0, -0.02], [1, 0.95, 2.1]);   // a longish body
  fluffy(new THREE.SphereGeometry(0.1, 18, 12), bodyPivot, [0, 0.02, 0.14], [1.05, 1.1, 1]);

  // head
  const head = new THREE.Group();
  head.position.set(0, 0.11, 0.2);
  bodyPivot.add(head);
  fluffy(new THREE.SphereGeometry(0.096, 20, 14), head, [0, 0.03, 0.02], [1, 0.95, 1]);   // a big shaggy head
  // his real face, on a curved patch over the front of the head (just outside the fur). Until the
  // picture loads - or if it's missing - a simple drawn face (eyes and nose) stands in.
  const faceMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.9, transparent: true, alphaTest: 0.05 });
  const faceSpot = new THREE.Group();
  faceSpot.position.set(0, 0.03, 0.02);
  head.add(faceSpot);
  const faceGeo = new THREE.SphereGeometry(0.118, 24, 18, Math.PI / 2 - 0.8, 1.6, Math.PI / 2 - 0.8, 1.6);
  { const a = faceGeo.attributes.uv; for (let i = 0; i < a.count; i++) a.setX(i, 1 - a.getX(i)); }   // not mirrored
  const face = new THREE.Mesh(faceGeo, faceMat);
  face.scale.set(1, 0.95, 0.8);
  face.visible = false;
  faceSpot.add(face);
  const drawn = [];
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 10, 8), dark);
    eye.position.set(0.036 * s, 0.055, 0.1);
    head.add(eye); drawn.push(eye);
  }
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), dark);
  nose.position.set(0, 0.015, 0.118);
  head.add(nose);
  new THREE.TextureLoader().load(assetUrl('fw2/textures/oscar_face.png'), (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    // a soft round edge, so a square picture blends into the fur
    const d = uv().sub(vec2(0.5)).length();
    faceMat.colorNode = texture(t).rgb;
    faceMat.emissiveNode = texture(t).rgb.mul(0.3);              // a little self-light, so his face reads even in shade
    faceMat.opacityNode = texture(t).a.mul(smoothstep(0.5, 0.36, d));
    faceMat.needsUpdate = true;
    face.visible = true;
    drawn.forEach((m) => { m.visible = false; });
    nose.visible = false;                                        // (kept: the scent wisps start at the nose)
  }, undefined, () => {});
  const ears = [-1, 1].map((s) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.075 * s, 0.07, 0.0);
    head.add(pivot);
    fluffy(new THREE.SphereGeometry(0.05, 14, 10), pivot, [0.02 * s, -0.08, -0.01], [0.7, 1.75, 0.95]);   // long feathered ears
    return pivot;
  });

  // legs: pivots at shoulders / hips so they swing
  const legGeo = new THREE.CapsuleGeometry(0.032, 0.13, 4, 10).translate(0, -0.08, 0);   // fluffy legs
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => {
    const pivot = new THREE.Group();
    pivot.position.set(0.062 * sx, -0.04, (sz > 0 ? 0.13 : -0.15));
    bodyPivot.add(pivot);
    fluffy(legGeo, pivot, [0, 0, 0], [1, 1, 1]);
    return pivot;
  });

  // tail: a fluffy plume curled over the back
  const tail = new THREE.Group();
  tail.position.set(0, 0.07, -0.23);
  bodyPivot.add(tail);
  const plume = fluffy(new THREE.SphereGeometry(0.05, 14, 10), tail, [0, 0.08, -0.02], [0.95, 1.7, 0.9]);   // a big plume, held up
  plume.rotation.x = -0.9;                                         // curled up over the back

  root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });

  let phase = 0, t = 0, sniffAmt = 0;
  const update = (dt, { speed = 0, sniff = false, wag = 1 } = {}) => {
    t += dt;
    const moving = Math.min(1, speed / 1.4);
    phase += dt * (3 + speed * 3.2);
    const s = Math.sin(phase);
    legs[0].rotation.x = s * 0.7 * moving;  legs[3].rotation.x = s * 0.7 * moving;    // front-left + back-right
    legs[1].rotation.x = -s * 0.7 * moving; legs[2].rotation.x = -s * 0.7 * moving;   // front-right + back-left
    bodyPivot.position.y = 0.22 + Math.abs(Math.cos(phase)) * 0.014 * moving + Math.sin(t * 2.2) * 0.002;
    sniffAmt += ((sniff ? 1 : 0) - sniffAmt) * Math.min(1, dt * 6);
    head.rotation.x = 0.1 + sniffAmt * 0.75 + Math.sin(phase * 2) * 0.04 * moving;
    head.position.y = 0.11 - sniffAmt * 0.05;
    nose.position.z = 0.118 + (sniff ? Math.sin(t * 38) * 0.003 : 0);
    tail.rotation.y = Math.sin(t * (6 + wag * 6)) * (0.3 + 0.25 * wag);
    tail.rotation.x = -0.2 - 0.2 * wag;
    ears.forEach((e, i) => { e.rotation.z = (i ? -1 : 1) * (0.15 + Math.sin(phase + i) * 0.12 * moving) ; e.rotation.x = sniffAmt * 0.4; });
  };

  /** Where the nose is, in world space (for scent wisps). */
  const nosePosition = (out = new THREE.Vector3()) => nose.getWorldPosition(out);

  return { root, update, nosePosition };
}
