import * as THREE from 'three/webgpu';
import { uniform, texture, vec2, vec3, float, time, sin, uv, mix, smoothstep, normalWorld, normalMap } from 'three/tsl';
import { heightAt, waterLevelAt, POOL } from '../world/terrain.js';
import { assetUrl } from '../config.js';

/**
 * Clue 4: frogs and a reflection. Near the still pool Oscar hears frogs (frogs_croaking.wav in
 * public/assets/audio), loudest along one 36-degree stretch of the south-west bank. Follow the croaking
 * there, and at the edge he sees himself - oscar_reflection.png (public/assets/textures) on the water,
 * gently rippling. Two seconds of that is the find. The toppled log on its boulder stays as scenery.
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
  // sit it down so its underside meets the ground all round, even where the bank slopes into the pool
  const settleY = (x, z, R, H) => {
    let y = Infinity;
    for (let ring = 0; ring <= 4; ring++) for (let k = 0; k < (ring ? 12 : 1); k++) {
      const r = (ring / 4) * 0.9 * R, an = (k / 12) * Math.PI * 2;
      y = Math.min(y, heightAt(x + Math.cos(an) * r, z + Math.sin(an) * r) + H * Math.sqrt(1 - (r / R) ** 2) - 0.06);
    }
    return y;
  };
  const bs = POOL.point(-0.18, 3.4);                                // set well back from the water
  boulder.position.set(bs.x, Math.min(heightAt(bs.x, bs.z) + 0.55, settleY(bs.x, bs.z, 1.35 * 1.15, 1.35 * 0.8)), bs.z);
  boulder.castShadow = boulder.receiveShadow = true;
  group.add(boulder);
  // Oscar walks round the boulder and the dry end of the log, not through them
  const colliders = [{ x: boulder.position.x, z: boulder.position.z, r: 1.75 }];
  a.y = groundA + 0.55 + 1.35 * 0.8 + rad * 0.75;                  // resting on the boulder's top
  b.y = waterY - 0.25;                                              // its far end has sunk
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
  // (the log is left out now: it blocked the view across the pool to the far-bank stones)
  // Oscar's reflection: his picture lying on the water just past the edge, in front of him
  const strength = uniform(0), found = uniform(0);
  const refMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
  let refTex = drawnReflection();
  const rippleAmp = uniform(0.006);
  const ripple = uv().add(vec2(sin(time.mul(2.1).add(uv().y.mul(26))).mul(rippleAmp), 0));   // a slow shimmer across it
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

  // Frogs: two choruses, croaking loudest along two 36-degree stretches of the south bank that mirror each
  // other across the pool (south-west and south-east). Coming near the pool makes Oscar sniff and starts
  // the croaking, fainter the further round the bank (or back from the water) he is. In either loud
  // stretch he sees his reflection at the edge - but only in the true one (south-west) does a rock on
  // the far bank, with its reflection, make a paw; in the other the water is too broken. Two seconds
  // looking at himself in the true stretch finds the clue.
  const ARC = THREE.MathUtils.degToRad(18);                         // half of 36 degrees
  const a0 = Math.atan2(bank.z - POOL.z, bank.x - POOL.x);         // the true chorus
  const a1 = Math.PI - a0;                                          // its mirror image (the decoy)
  const off = (x, z, at = a0) => { const a = Math.atan2(z - POOL.z, x - POOL.x); return Math.abs(Math.atan2(Math.sin(a - at), Math.cos(a - at))); };
  const frogs = new Audio(assetUrl('audio/frogs_croaking.wav'));
  frogs.loop = true; frogs.volume = 0;
  // cut the low wind rumble in the recording: two high-pass filters at 180 Hz (frog croaks sit above it)
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = new AC(), src = ctx.createMediaElementSource(frogs);
    let node = src;
    for (let k = 0; k < 2; k++) { const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 180; hp.Q.value = 0.707; node.connect(hp); node = hp; }
    node.connect(ctx.destination);
    const wake = () => { if (ctx.state !== 'running') ctx.resume().catch(() => {}); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, wake, { passive: true });
  } catch { /* no Web Audio: the frogs play unfiltered */ }
  let frogLevel = 0, atPond = false, wantSniff = false, ready = false, seenFor = 0, lastLoud = null, inTrue = false;
  const loudness = (x, z, swell = 1) => {
    const e = POOL.edgeDist(x, z);
    const near = THREE.MathUtils.clamp(1 - (e - 2) / 10, 0, 1);    // full within 2 m of the edge (where the reflection already shows), nothing 12 m back
    const round = Math.max(0, Math.min(off(x, z, a0), off(x, z, a1)) - ARC) / (Math.PI / 2 - ARC);
    return near * (0.08 + 0.92 * swell * Math.pow(1 - Math.min(1, round), 2));
  };
  // the far-bank rocks across from each chorus: a round stone with four pebbles above it (a paw, but only
  // once its reflection joins it), and a plain stone
  const stoneMat = boulder.material;
  const lump = (r, x, z, sy = 0.7) => {
    const m = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 2), stoneMat);
    m.scale.set(1, sy, 1); m.position.set(x, Math.min(heightAt(x, z) + r * sy * 0.45, settleY(x, z, r, r * sy)), z); m.castShadow = true; group.add(m);
    return m;
  };
  const far = POOL.point(a0 + Math.PI, 0.7), farOut = { x: Math.cos(a0 + Math.PI), z: Math.sin(a0 + Math.PI) };
  const tang = { x: -farOut.z, z: farOut.x };
  lump(0.42, far.x, far.z);
  [-1.5, -0.5, 0.5, 1.5].forEach((k) => lump(0.19, far.x + tang.x * k * 0.42 + farOut.x * (0.62 + (Math.abs(k) < 1 ? 0.14 : 0)), far.z + tang.z * k * 0.42 + farOut.z * (0.62 + (Math.abs(k) < 1 ? 0.14 : 0)), 1.1));
  const far2 = POOL.point(a1 + Math.PI, 0.7);
  lump(0.45, far2.x, far2.z);
  // a tempting rock right beside the decoy spot on the near bank: loud frogs and a rock look like the answer,
  // but the true spot (the mirror bank, with no rock) is the one where the reflection shows the paw
  const dr = POOL.point(a1 - 0.22, 2.0);
  const decoyRock = lump(0.62, dr.x, dr.z, 0.75);
  decoyRock.rotation.y = 0.7;
  colliders.push({ x: far.x, z: far.z, r: 0.8 }, { x: far2.x, z: far2.z, r: 0.6 }, { x: dr.x, z: dr.z, r: 0.75 });
  // the paw in the water: the stone and its pebbles reflected, seen only from the true chorus
  const pawStrength = uniform(0);
  const pawMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  const pawTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    g.fillStyle = '#26241f';   // a dark stone, reflected
    g.beginPath(); g.ellipse(128, 100, 62, 50, 0, 0, Math.PI * 2); g.fill();
    for (const [x, y] of [[46, 176], [98, 206], [158, 206], [210, 176]]) { g.beginPath(); g.ellipse(x, y, 22, 26, 0, 0, Math.PI * 2); g.fill(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  pawMat.colorNode = texture(pawTex, ripple).rgb;
  pawMat.opacityNode = texture(pawTex, ripple).a.mul(pawStrength).mul(0.9);
  const paw = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.8).rotateX(-Math.PI / 2), pawMat);   // stretched: seen low across the water
  const pw = POOL.point(a0 + Math.PI, -3.0);
  paw.position.set(pw.x, waterY + 0.015, pw.z);
  paw.rotation.y = Math.atan2(farOut.x, farOut.z);                  // toes toward the far bank's pebbles
  paw.renderOrder = 4;
  group.add(paw);
  return {
    position: bank,                          // the sniff leads here (any bit of the edge works)
    waterY, colliders,
    loudnessAt: (x, z) => loudness(x, z, 1.25),   // (for testing)
    get onWater() { return onWater; },        // where the reflection is right now
    get showing() { return showing; },        // Oscar is at the edge and can see himself
    lookAt: centre,
    get found() { return isFound; },
    reveal() { isFound = true; found.value = 1; },
    get wantSniff() { return wantSniff; }, set wantSniff(v) { wantSniff = v; },
    get ready() { return ready && !isFound; },
    sniff(pos, d, { muted } = {}) {
      if (isFound) return null;
      if (POOL.edgeDist(pos.x, pos.z) < 4) {
        const loud = loudness(pos.x, pos.z), inArc = off(pos.x, pos.z, a0) <= ARC || off(pos.x, pos.z, a1) <= ARC;
        const change = lastLoud === null ? '' : loud > lastLoud + 0.03 ? 'Louder here! ' : loud < lastLoud - 0.03 ? 'Quieter here... ' : '';
        lastLoud = loud;
        if (inArc) return { face: centre, ms: 3500, hint: 'The frogs are loudest here.' };
        if (muted) return { toward: bank, ms: 6000, hint: 'Frogs are croaking somewhere along the bank (turn the sound on to follow them)... this way, Oscar thinks.' };
        return { face: centre, ms: 3500, hint: change ? change.trim() : 'Frogs, somewhere along the bank.' };
      }
      return { toward: bank, hint: d < 12 ? 'The scent leads down to the pool.' : d < 20 ? 'The scent is getting stronger.' : 'A faint scent drifts on the spray...' };
    },
    /** place Oscar's reflection in front of him when he stands at the water's edge */
    update(dt, camera, oscarPos, muted) {
      // the frogs
      if (oscarPos) {
        const e = POOL.edgeDist(oscarPos.x, oscarPos.z);
        if (!isFound && e < 3 && !atPond) { atPond = true; wantSniff = true; }   // coming up to the pool: a sniff
        if (e > 6) atPond = false;
        const want = muted ? 0 : (isFound ? 0.15 : 0.7) * loudness(oscarPos.x, oscarPos.z, 1.25);   // the loud spots 25% louder over the background croaks, for any speakers
        frogLevel += (want - frogLevel) * Math.min(1, dt * 2);
        frogs.volume = THREE.MathUtils.clamp(frogLevel, 0, 1);
        if (frogLevel > 0.01 && frogs.paused) frogs.play().catch(() => {});
        else if (frogLevel <= 0.01 && !frogs.paused) frogs.pause();
      }
      showing = false;
      if (oscarPos) {
        const e = POOL.edgeDist(oscarPos.x, oscarPos.z);           // > 0 on land
        if (e < 1.6 && e > -0.6) {
          // straight out from where he stands, toward the nearest water (across the bank's curve, not
          // toward the middle of the pool): the direction in which the distance to the edge falls fastest
          const h = 0.25;
          let ux = POOL.edgeDist(oscarPos.x - h, oscarPos.z) - POOL.edgeDist(oscarPos.x + h, oscarPos.z);
          let uz = POOL.edgeDist(oscarPos.x, oscarPos.z - h) - POOL.edgeDist(oscarPos.x, oscarPos.z + h);
          const um = Math.hypot(ux, uz);
          if (um < 1e-5) { ux = POOL.x - oscarPos.x; uz = POOL.z - oscarPos.z; }
          const d = Math.hypot(ux, uz) || 1; ux /= d; uz /= d;
          const toWater = Math.max(0, e) + 0.2;
          onWater.set(oscarPos.x + ux * (toWater + L / 2), waterY + 0.012, oscarPos.z + uz * (toWater + L / 2));
          reflection.position.copy(onWater);
          reflection.rotation.y = Math.atan2(-ux, -uz);              // the picture's top points out over the water
          showing = POOL.edgeDist(onWater.x, onWater.z) < -0.3;      // it lies on the water
          inTrue = off(oscarPos.x, oscarPos.z, a0) <= ARC;
          const inDecoy = off(oscarPos.x, oscarPos.z, a1) <= ARC;
          if (!isFound && !inTrue && !inDecoy) showing = false;      // until found: only where the frogs are loudest
          rippleAmp.value = !isFound && inDecoy ? 0.06 : 0.006;        // the decoy's water is too broken to see clearly
        }
      }
      strength.value += ((showing ? 1 : 0) - strength.value) * Math.min(1, dt * 3);
      pawStrength.value += ((showing && inTrue ? 1 : 0) - pawStrength.value) * Math.min(1, dt * 2.5);
      seenFor = showing && inTrue && !isFound ? seenFor + dt : 0;
      if (seenFor >= 2) ready = true;                              // two seconds looking at himself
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
