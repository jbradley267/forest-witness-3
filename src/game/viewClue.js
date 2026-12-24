import * as THREE from 'three/webgpu';
import { uniform, vec3, float, mix } from 'three/tsl';
import { heightAt, mulberry32 } from '../world/terrain.js';

/**
 * Clue 3: a picture that only appears from one spot (a nod to The Witness's environmental puzzles).
 * Pale round puffball fungi sit on the tops of old dead snags scattered at different distances and heights.
 * From almost everywhere they are just odd stumps - but from one spot, looking one way, they line up
 * into a paw print. A flat "sitting stone" marks where Oscar should sit.
 *
 * spot:   where Oscar sits;  facing: the way to look (radians, like Oscar's heading)
 * The eye the picture is built for is the follow camera's usual place: ~2.9 m behind Oscar, ~1.45 m up.
 */
export function createViewClue(scene, spot, facing, seed = 13) {
  const rand = mulberry32(seed);
  const group = new THREE.Group();
  group.name = 'clue-view';
  scene.add(group);

  const fwd = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing));
  const right = new THREE.Vector3(fwd.z, 0, -fwd.x);
  const sy = heightAt(spot.x, spot.z);
  const eye = new THREE.Vector3(spot.x, sy + 1.45, spot.z).addScaledVector(fwd, -2.9);

  // the paw print as it should look, on a picture plane 8 m ahead of the eye (x right, y up, metres)
  const S = 1.5, pic = [];
  for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; pic.push([Math.cos(a) * 0.58 * S, (-0.3 + Math.sin(a) * 0.42) * S]); }   // pad (a ring)
  for (const [x, y] of [[-0.82, 0.5], [-0.3, 0.84], [0.3, 0.84], [0.82, 0.5]]) {                                                    // four toes, 3 caps each
    for (let k = 0; k < 3; k++) { const a = (k / 3) * Math.PI * 2 + 0.5; pic.push([(x + Math.cos(a) * 0.13) * S, (y + Math.sin(a) * 0.13) * S]); }
  }
  const centre = eye.clone().addScaledVector(fwd, 8).add(new THREE.Vector3(0, -0.2, 0));   // middle of the picture: where the follow camera looks, just above Oscar

  const snagMat = new THREE.MeshStandardNodeMaterial({ color: 0x6a5a48, roughness: 1 });   // weathered grey-brown
  const glow = uniform(0);
  const capMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  capMat.colorNode = vec3(0.86, 0.82, 0.7);
  capMat.emissiveNode = mix(vec3(0, 0, 0), vec3(1.0, 0.8, 0.45), glow);
  const capGeo = new THREE.SphereGeometry(0.2, 16, 12);          // round pale puffballs read as dots from any side

  pic.forEach(([px, py]) => {
    // the ray from the eye through this point of the picture; put a fungus somewhere along it
    const target = centre.clone().addScaledVector(right, px).add(new THREE.Vector3(0, py, 0));
    const dir = target.clone().sub(eye).normalize();
    for (let tries = 0; tries < 20; tries++) {
      const t = 5 + rand() * 8;                                         // 5 to 13 m from the eye
      const p = eye.clone().addScaledVector(dir, t);
      const ground = heightAt(p.x, p.z), h = p.y - ground;
      if (h < 0.3 || h > 4.6) continue;                                 // needs a snag of sensible height
      const scale = t / 8;                                              // further = bigger, so all look alike
      const snag = new THREE.Mesh(new THREE.CylinderGeometry(0.035 * scale, 0.07 * scale, h + 0.3, 6).translate(0, (h + 0.3) / 2 - 0.3, 0), snagMat);
      snag.position.set(p.x, ground, p.z);
      snag.rotation.z = (rand() - 0.5) * 0.08;
      snag.castShadow = true;
      const cap = new THREE.Mesh(capGeo, capMat);
      cap.scale.setScalar(scale);
      cap.position.set(p.x, p.y, p.z);
      cap.rotation.y = rand() * Math.PI;
      group.add(snag, cap);
      break;
    }
  });

  // the sitting stone: low, flat, mossy - just where Oscar should sit
  const stone = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.5, 0.16, 16), new THREE.MeshStandardNodeMaterial({ color: 0x6d6f62, roughness: 0.95 }));
  stone.position.set(spot.x, sy + 0.04, spot.z);
  stone.receiveShadow = true;
  group.add(stone);

  let found = false, t = 0;
  return {
    position: new THREE.Vector3(spot.x, sy, spot.z),
    facing, fwd, eye,
    /** where the picture's middle sits on the ground (the pedestal rises there) */
    picture: new THREE.Vector3(centre.x, heightAt(centre.x, centre.z), centre.z),
    get found() { return found; },
    reveal(instant = false) { found = true; if (instant) t = 10; },
    /** is the camera looking at it from (nearly) the right place? */
    aligned(camera) {
      const dxz = Math.hypot(camera.position.x - eye.x, camera.position.z - eye.z);
      const look = new THREE.Vector3(); camera.getWorldDirection(look); look.y = 0; look.normalize();
      return dxz < 1.3 && look.dot(fwd) > Math.cos(THREE.MathUtils.degToRad(13));
    },
    update(dt) {
      if (!found) return;
      t += dt;
      glow.value = Math.min(1, t / 1.2) * (0.75 + 0.25 * Math.sin(t * 2));
    },
  };
}
