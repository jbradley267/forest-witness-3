import * as THREE from 'three/webgpu';
import { uv, time, vec2, vec3, float, mix, smoothstep, mx_noise_float, positionWorld, normalWorld, texture, normalMap } from 'three/tsl';
import { heightAt, waterLevelAt, POOL, mulberry32, fbm } from './terrain.js';
import { G } from './groves.js';

/**
 * Cascade Falls set-pieces: a craggy rock cliff across the north of the grove (rock_wall.png), a waterfall pouring from a cleft in it into the plunge pool, and drifting spray.
 * Returns colliders for the cliff foot.
 */
export function buildGorge(tex) {
  const cl = G.ground.cliff;
  const group = new THREE.Group();
  group.name = 'gorge';
  const colliders = [];
  const rand = mulberry32(G.seed * 31 + 5);
  const fallX = POOL ? POOL.x : 0;

  // --- the cliff face: one big sheet following the slope, pushed in and out into crags ---------
  const segX = 140, segY = 26, x0 = -60, x1 = 60;
  const geo = new THREE.PlaneGeometry(1, 1, segX, segY);
  const pos = geo.attributes.position, uvs = geo.attributes.uv;
  const crag = (x, v) => (fbm(x * 0.09 + 3, v * 2.2, 4) - 0.5) * 2.4 + (fbm(x * 0.35, v * 6 + 9, 3) - 0.5) * 0.9;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) + 0.5, v = pos.getY(i) + 0.5;           // u across, v up the face
    const x = x0 + (x1 - x0) * u;
    const base = heightAt(x, cl.z + 2.4) - 1.2, top = heightAt(x, cl.z - 2.8) + 0.4;
    // the cleft the falls pour through: the face steps back there
    const cleft = Math.max(0, 1 - Math.abs(x - fallX) / 2.2);
    // kept in front of the ground's own slope everywhere (so no bare earth shows through), crags push outward
    const z = cl.z + 2.9 - v * 3.6 - cleft * 0.6 + Math.abs(crag(x, v)) * (0.35 + 0.65 * Math.sin(v * Math.PI));
    const y = base + (top - base) * v + (fbm(x * 0.2, v * 3) - 0.5) * 0.6 * Math.sin(v * Math.PI);
    pos.setXYZ(i, x, y, z);
    uvs.setXY(i, x / 6, y / 6);                                       // world-scale texture, ~6 m per repeat
  }
  geo.computeVertexNormals();
  const wallMat = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide });
  if (tex?.cliff) {
    const rock = texture(tex.cliff.diff, uv()).rgb;
    // moss gathers on the ledges (upward-facing bits) and toward the damp foot
    const mossy = smoothstep(0.35, 0.75, normalWorld.y).mul(smoothstep(0.45, 0.7, mx_noise_float(positionWorld.mul(0.35)).add(0.5)));
    wallMat.colorNode = mix(rock.mul(0.85), vec3(0.16, 0.22, 0.09), mossy.mul(0.8));
    wallMat.normalNode = normalMap(texture(tex.cliff.nor, uv()).rgb);
    wallMat.roughnessNode = texture(tex.cliff.arm, uv()).g;
    wallMat.aoNode = texture(tex.cliff.arm, uv()).r;
  } else {
    wallMat.colorNode = mix(vec3(0.26, 0.25, 0.23), vec3(0.4, 0.38, 0.35), mx_noise_float(positionWorld.mul(0.6)).mul(0.5).add(0.5));
  }
  const wall = new THREE.Mesh(geo, wallMat);
  wall.castShadow = wall.receiveShadow = true;
  group.add(wall);
  for (let x = x0; x <= x1; x += 1.6) if (Math.abs(x - fallX) > 2.5) colliders.push({ x, z: cl.z + 3.1, r: 1.0 });

  if (POOL) {
    // --- the waterfall: a sheet of falling white water from the notch into the pool ------------
    const level = waterLevelAt(POOL.z);
    const topY = heightAt(fallX, cl.z - 2.8) + 0.3, zTop = cl.z - 0.6, zBot = POOL.z - POOL.R(-Math.PI / 2) + 0.7;   // just in front of the cleft
    const fallGeo = new THREE.PlaneGeometry(2.2, 1, 1, 16);
    const pos = fallGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {                           // bend the sheet: out over the lip, then down
      const v = pos.getY(i) + 0.5;                                   // 1 = top, 0 = bottom
      const y = level + (topY - level) * v, z = zBot + (zTop - zBot) * Math.pow(v, 2.2);
      pos.setXYZ(i, pos.getX(i) * (0.85 + 0.3 * (1 - v)), y, z);
    }
    fallGeo.computeVertexNormals();
    const fallMat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const streaks = mx_noise_float(vec2(uv().x.mul(9), uv().y.mul(2.5).add(time.mul(2.4)))).mul(0.5).add(0.5);
    const sides = smoothstep(0, 0.18, uv().x).mul(smoothstep(1, 0.82, uv().x));
    fallMat.colorNode = mix(vec3(0.62, 0.7, 0.72), vec3(0.95, 0.97, 0.98), streaks);
    fallMat.opacityNode = sides.mul(streaks.mul(0.55).add(0.35));
    const fall = new THREE.Mesh(fallGeo, fallMat);
    fall.position.x = fallX;
    fall.renderOrder = 3;
    group.add(fall);

    // --- spray: soft white puffs drifting up where the water lands ------------------------------
    const pc = document.createElement('canvas'); pc.width = pc.height = 64;
    const pg = pc.getContext('2d'), grad = pg.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(235,240,245,0.5)'); grad.addColorStop(1, 'rgba(235,240,245,0)');
    pg.fillStyle = grad; pg.fillRect(0, 0, 64, 64);
    const sprayMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(pc), transparent: true, depthWrite: false, opacity: 0.35 });
    const sprays = [];
    for (let i = 0; i < 10; i++) {
      const sp = new THREE.Sprite(sprayMat);
      sp.userData.phase = rand() * 4;
      group.add(sp); sprays.push(sp);
    }
    group.userData.update = (dt, t) => {
      sprays.forEach((sp) => {
        const k = ((t * 0.25 + sp.userData.phase) % 4) / 4;
        sp.position.set(fallX + Math.sin(sp.userData.phase * 7) * 1.2, level + 0.3 + k * 2.6, zBot + 0.4 + Math.cos(sp.userData.phase * 5) * 0.8);
        sp.scale.setScalar(1.2 + k * 2.2);
      });
    };
  }
  return { group, colliders, update: (dt, t) => group.userData.update?.(dt, t) };
}
