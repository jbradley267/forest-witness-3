import * as THREE from 'three/webgpu';
import { uniform, texture, vec2, vec3, float, time, sin, uv, mix, smoothstep, normalWorld, normalMap } from 'three/tsl';
import { heightAt, waterLevelAt, POOL } from '../world/terrain.js';
import { assetUrl } from '../config.js';

/**
 * Clue 4: a reflection. Walk Oscar to the edge of the still pool - anywhere round it - and he sees
 * himself: oscar_reflection.png (public/assets/textures) appears on the water in front of him, gently
 * rippling. Seeing his own reflection is the find. The toppled log on its boulder stays as scenery.
 * Without the picture, a drawn white dog stands in.
 */
export function createReflectClue(scene, tex = null) {
  const group = new THREE.Group();
  group.name = 'clue-reflection';
  scene.add(group);
  const waterY = waterLevelAt(POOL.z) - 0.05;

  // the log: a big old mossy trunk that toppled from the east bank into the pool. Its root end came to
  // rest up on a big boulder at the water's edge, so it slopes down across the pool into the water -
  // (now just scenery)
  const rad = 0.8;
  const ea = POOL.point(-0.18, 0.9), a = new THREE.Vector3(ea.x, 0, ea.z);       // on the boulder at the edge
  const b = new THREE.Vector3(POOL.x - 2.5, 0, POOL.z - 0.5);                     // in the water
  const groundA = heightAt(a.x, a.z);
  const boulder = new THREE.Mesh(new THREE.IcosahedronGeometry(1.35, 3), new THREE.MeshStandardNodeMaterial({ color: 0x6b6a66, roughness: 0.95 }));
  if (tex?.rock) { boulder.material.map = tex.rock.diff; boulder.material.color.set(0xb4b0a8); }
  const rp = boulder.geometry.attributes.position;                 // lumpy, flattened a little
  for (let i = 0; i < rp.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(rp, i); const k = 1 + 0.12 * Math.sin(v.x * 3.1 + v.z * 2.3) + 0.08 * Math.sin(v.y * 4.2); rp.setXYZ(i, v.x * k * 1.15, v.y * k * 0.8, v.z * k); }
  boulder.geometry.computeVertexNormals();
  boulder.position.set(a.x + 0.4, groundA + 0.55, a.z);
  boulder.castShadow = boulder.receiveShadow = true;
  group.add(boulder);
  // Oscar walks round the boulder and the dry end of the log, not through them
  const colliders = [{ x: boulder.position.x, z: boulder.position.z, r: 1.75 }];
  a.y = groundA + 0.55 + 1.35 * 0.8 + rad * 0.75;                  // resting on the boulder's top
  b.y = waterY - 0.25;                                              // its far end has sunk
  for (const k of [0.12, 0.24]) { const q = a.clone().lerp(b, k); if (POOL.edgeDist(q.x, q.z) > -0.5) colliders.push({ x: q.x, z: q.z, r: 1.0 }); }
  const len = a.distanceTo(b), mid = a.clone().lerp(b, 0.5);
  const logMat = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  if (tex?.bark) {
    const luv = uv().mul(vec2(3, 5));
    const mossTop = smoothstep(0.2, 0.7, normalWorld.y);
    logMat.colorNode = mix(texture(tex.bark.diff, luv).rgb.mul(0.7), vec3(0.17, 0.24, 0.09), mossTop.mul(0.85));
    logMat.normalNode = normalMap(texture(tex.bark.nor, luv).rgb);
  } else logMat.color.set(0x4a3a2c);
  const logGeo = new THREE.CylinderGeometry(rad * 0.9, rad, len, 20, 8, false).rotateZ(Math.PI / 2);
  const log = new THREE.Mesh(logGeo, logMat);
  log.position.copy(mid);
  log.rotation.y = -Math.atan2(b.z - a.z, b.x - a.x);
  log.rotation.z = Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z));
  log.castShadow = log.receiveShadow = true;
  group.add(log);
  // Oscar's reflection: his picture lying on the water just past the edge, in front of him
  const strength = uniform(0), found = uniform(0);
  const refMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  let refTex = drawnReflection();
  const ripple = uv().add(vec2(sin(time.mul(2.1).add(uv().y.mul(26))).mul(0.006), 0));   // a slow shimmer across it
  const setPicture = (t) => {
    refMat.colorNode = texture(t, ripple).rgb.mul(vec3(0.82, 0.88, 0.92)).mul(float(1).add(found.mul(0.15)));
    refMat.opacityNode = texture(t, ripple).a.mul(strength).mul(0.88);
    refMat.needsUpdate = true;
  };
  setPicture(refTex);
  const reflection = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), refMat);
  reflection.renderOrder = 4;
  // about Oscar's own size (a little stretched along the water, which is foreshortened from behind him)
  let L = 0.68, W = 0.45;                                          // along (away from Oscar) and across
  reflection.scale.set(W, 1, L);
  group.add(reflection);
  new THREE.TextureLoader().load(assetUrl('textures/oscar_reflection.png'), (t) => {
    t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    const aspect = t.image.width / t.image.height;
    W = Math.min(0.62, 0.5 * aspect); reflection.scale.set(W, 1, L);
    setPicture(t);
  }, undefined, () => {});

  // where to stand: the south-west bank, looking north-east into the pool
  const bp = POOL.point(Math.atan2(0.78, -0.62), 1.3), bank = new THREE.Vector3(bp.x, 0, bp.z);   // south-west bank
  bank.y = heightAt(bank.x, bank.z);

  let isFound = false, showing = false;
  const onWater = new THREE.Vector3(), v = new THREE.Vector3();
  const centre = new THREE.Vector3(POOL.x, waterY, POOL.z);
  return {
    position: bank,                          // the sniff leads here (any bit of the edge works)
    waterY, colliders,
    get onWater() { return onWater; },        // where the reflection is right now
    get showing() { return showing; },        // Oscar is at the edge and can see himself
    lookAt: centre,
    get found() { return isFound; },
    reveal() { isFound = true; found.value = 1; },
    /** place Oscar's reflection in front of him when he stands at the water's edge */
    update(dt, camera, oscarPos) {
      showing = false;
      if (oscarPos) {
        const e = POOL.edgeDist(oscarPos.x, oscarPos.z);           // > 0 on land
        if (e < 1.6 && e > -0.6) {
          // straight out from where he stands, toward the middle of the pool
          const dx = POOL.x - oscarPos.x, dz = POOL.z - oscarPos.z, d = Math.hypot(dx, dz) || 1;
          const ux = dx / d, uz = dz / d;
          const toWater = Math.max(0, e) + 0.2;
          onWater.set(oscarPos.x + ux * (toWater + L / 2), waterY + 0.012, oscarPos.z + uz * (toWater + L / 2));
          reflection.position.copy(onWater);
          reflection.rotation.y = Math.atan2(-ux, -uz);              // the picture's top points out over the water
          showing = POOL.edgeDist(onWater.x, onWater.z) < -0.3;      // it lies on the water
        }
      }
      strength.value += ((showing ? 1 : 0) - strength.value) * Math.min(1, dt * 3);
    },
    /** is the reflection on the water and in view? (clicking it finds the clue too) */
    seen(camera) {
      if (strength.value < 0.55) return false;
      if (camera.position.distanceTo(onWater) > 14) return false;
      v.copy(onWater).project(camera);
      return Math.abs(v.x) < 0.6 && Math.abs(v.y) < 0.7 && v.z < 1;
    },
  };
}

/** Stand-in reflection: a small white dog, upside down as the water shows him, on a transparent canvas. */
function drawnReflection() {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128); g.scale(1, -1);                            // upside down
  g.fillStyle = '#f2f0ea';
  g.beginPath(); g.ellipse(0, -10, 48, 34, 0, 0, Math.PI * 2); g.fill();          // body
  g.beginPath(); g.arc(0, 52, 30, 0, Math.PI * 2); g.fill();                         // head
  for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 26, 58, 11, 20, sx * 0.3, 0, Math.PI * 2); g.fill(); }   // ears
  for (const sx of [-26, -10, 10, 26]) g.fillRect(sx - 6, -70, 12, 36);             // legs
  g.fillStyle = '#2f55b8'; g.fillRect(-46, 8, 92, 9);                               // his blue harness
  g.fillStyle = '#222'; for (const sx of [-10, 10]) { g.beginPath(); g.arc(sx, 56, 3.5, 0, Math.PI * 2); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
