// The end of the game (Sunset Ridge, all 30 puzzles solved): the four earlier stands rise in a row
// across the meadow toward the sunset, every lamp lit. Oscar races down the row barking at each one,
// then keeps running - over the ridge and into the sunset - his barks fading away. Then the closing card.
import * as THREE from 'three/webgpu';
import { createPedestal } from './pedestal.js';
import { drawBoard } from '../puzzles/board.js';
import { STANDS } from './sites.js';
import { G } from '../world/groves.js';
import { heightAt } from '../world/terrain.js';

export function createFinale({ scene, camera, controller, sfx, assets, site, treeSpots = [], onDone }) {
  const c = site.clue.position;                                   // middle of the journey-stones ring
  const sun = new THREE.Vector3(...G.light.sunPos);
  const dir = new THREE.Vector2(sun.x, sun.z).normalize();        // toward the sunset
  const side = new THREE.Vector2(-dir.y, dir.x);
  const keys = ['s1', 's2', 's3', 's4'];

  // the row: a stand every 7 m, alternating a little either side of Oscar's run, nudged clear of trees
  const spots = keys.map((k, i) => {
    const along = 10 + i * 7, off = (i % 2 ? 1 : -1) * 2.4;
    let x = c.x + dir.x * along + side.x * off, z = c.z + dir.y * along + side.y * off;
    for (let n = 0; n < 8 && treeSpots.some((t) => Math.hypot(t.x - x, t.z - z) < 2.2); n++) { x += dir.x * 1.2; z += dir.y * 1.2; }
    return { k, x, z, along, off };
  });
  let stands = null;
  const build = () => {
    if (stands) return;
    stands = spots.map((s) => {
      // each faces the line Oscar runs down
      const facing = Math.atan2(-side.x * Math.sign(s.off), -side.y * Math.sign(s.off));
      const p = createPedestal(scene, { x: s.x, z: s.z, facing, woodTex: assets.pedestalWood, lamps: 6 });
      drawBoard(p.panelCanvas.getContext('2d'), 512, STANDS[s.k][5], {});
      p.updatePanel();
      p.setLamps([true, true, true, true, true, true]);
      return p;
    });
  };
  const addColliders = () => spots.forEach((s) => controller.colliders.push({ x: s.x, z: s.z, r: 0.72 }));

  // Oscar's run: beside each stand, then on and away over the horizon
  const path = [
    ...spots.map((s) => new THREE.Vector3(c.x + dir.x * s.along, 0, c.z + dir.y * s.along)),
    new THREE.Vector3(c.x + dir.x * 140, 0, c.z + dir.y * 140),
  ];

  let active = false, t = 0, leg = 0, barked = new Set(), fade = [], done = false;
  const barkVolume = sfx.files.bark ? sfx.files.bark.volume : 0.55;
  const bark = (v) => { if (sfx.files.bark) sfx.files.bark.volume = v; sfx.play('bark'); };
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();

  return {
    get active() { return active; },
    /** after the game is finished: the row stands there whenever you come back */
    showRow() { build(); stands.forEach((p) => p.rise(true)); addColliders(); },
    start() {
      build();
      active = true; t = 0; leg = 0; barked = new Set(); fade = []; done = false;
      controller.enabled = false; controller.free = true; controller.moveTarget = null;
      // a high view from behind the ring, looking down the meadow toward the sunset
      camPos.set(c.x - dir.x * 7 + side.x * 3, c.y + 4.2, c.z - dir.y * 7 + side.y * 3);
      camLook.set(c.x + dir.x * 18, c.y + 0.5, c.z + dir.y * 18);
      sfx.rumble?.(0.6);
    },
    update(dt) {
      for (const p of stands || []) p.update(dt);
      if (!active) return;
      t += dt;
      // 0-3 s: the stands rise one after another
      spots.forEach((s, i) => { if (t > 0.4 + i * 0.5 && !stands[i].risen && !stands[i]._started) { stands[i]._started = true; stands[i].rise(); } });
      // from 3 s: Oscar runs
      if (t > 3 && leg < path.length) {
        const target = path[leg], o = controller.pos;
        const dx = target.x - o.x, dz = target.z - o.z, d = Math.hypot(dx, dz);
        const speed = 4.4;
        if (d < 0.6) {
          if (leg < spots.length && !barked.has(leg)) { barked.add(leg); bark(0.55); }
          leg++;
        } else {
          const want = Math.atan2(dx, dz);
          let turn = want - controller.heading; turn = Math.atan2(Math.sin(turn), Math.cos(turn));
          controller.heading += THREE.MathUtils.clamp(turn, -dt * 8, dt * 8);
          o.x += Math.sin(controller.heading) * speed * dt; o.z += Math.cos(controller.heading) * speed * dt;
          o.y = heightAt(o.x, o.z);
          controller.speed = speed;
        }
      }
      // past the last stand: barks that fade as he goes over the horizon
      const away = controller.pos.distanceTo(path[spots.length - 1]);
      if (leg >= spots.length) {
        for (const [k, at] of [[0, 8], [1, 18], [2, 30], [3, 44]]) {
          if (away > at && !fade.includes(k)) { fade.push(k); bark(Math.max(0.03, 0.42 * Math.pow(0.45, k))); }
        }
      }
      // the camera: watching the stands rise, then following him down the row, then staying put at
      // the end of the row while he runs off into the sunset
      if (t > 3 && leg < spots.length) {
        const o = controller.pos;
        camPos.lerp(new THREE.Vector3(o.x - dir.x * 4.5 + side.x * 3.5, o.y + 2.2, o.z - dir.y * 4.5 + side.y * 3.5), Math.min(1, dt * 2.5));
        camLook.lerp(new THREE.Vector3(o.x + dir.x * 4, o.y + 0.6, o.z + dir.y * 4), Math.min(1, dt * 3));
      } else if (leg >= spots.length) {
        const last = path[spots.length - 1];
        camPos.lerp(new THREE.Vector3(last.x - dir.x * 3 + side.x * 2.5, heightAt(last.x, last.z) + 2.2, last.z - dir.y * 3 + side.y * 2.5), Math.min(1, dt * 1.2));
        // keep him in view, with more and more of the sunset sky above him as he goes
        camLook.lerp(new THREE.Vector3(controller.pos.x, controller.pos.y + 0.8 + Math.min(1.6, away * 0.04), controller.pos.z), Math.min(1, dt * 2));
      }
      camera.position.copy(camPos); camera.lookAt(camLook);
      // the end: once he's far over the ridge
      if (!done && leg >= spots.length && away > 60) {
        done = true;
        setTimeout(() => onDone?.(), 900);
      }
    },
    /** "Keep exploring": Oscar trots back, the row stays */
    finish() {
      active = false;
      if (sfx.files.bark) sfx.files.bark.volume = barkVolume;
      const f = site.pedestal.front(1.6);
      controller.pos.set(f.x, heightAt(f.x, f.z), f.z);
      controller.heading = Math.atan2(c.x - f.x, c.z - f.z);
      controller.free = false; controller.enabled = true; controller.speed = 0;
      controller.camYaw = controller.heading + Math.PI; controller.snapCamera = true;
      addColliders();
    },
  };
}
