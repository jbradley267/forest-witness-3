import * as THREE from 'three/webgpu';
import { heightAt, streamX, STREAM } from '../world/terrain.js';
import { pushPos } from '../world/wind.js';
import { WORLD } from '../config.js';

/**
 * You play as Oscar - mouse first, like ForestWitness1 and 2:
 *   click the ground -> he trots there (double-click: runs); drag -> look around him; wheel -> zoom.
 *   Clicks (not drags) are passed to `onClick(event, isDouble)` so the game can decide what was clicked.
 * Keyboard also works: WASD / arrows move relative to the camera, Shift runs.
 * When you stop dragging and walk, the camera drifts back behind him.
 */
export class OscarController {
  constructor(camera, dom, oscar, colliders = []) {
    this.camera = camera;
    this.oscar = oscar;
    this.colliders = colliders;
    this.pos = new THREE.Vector3(0, 0, 16);
    this.heading = Math.PI;            // facing -Z, toward the clearing
    this.speed = 0;
    this.camYaw = this.heading + Math.PI; this.camPitch = 0.2; this.camDist = 2.9;   // behind him, about eye height
    this.enabled = true;
    this.sniffing = false;
    this.keys = new Set();
    this.lastDrag = -10; this.time = 0;
    this.camTarget = new THREE.Vector3();
    this.camPos = new THREE.Vector3();
    this.snapCamera = true;

    this.moveTarget = null; this.runToTarget = false; this.onArrive = null;
    this.onClick = null; this.onHover = null;
    let drag = false, lx = 0, ly = 0, sx = 0, sy = 0, moved = 0, lastClick = 0;
    dom.addEventListener('pointerdown', (e) => { drag = true; lx = sx = e.clientX; ly = sy = e.clientY; moved = 0; });
    window.addEventListener('pointerup', (e) => {
      if (!drag) return;
      drag = false;
      if (moved > 6) return;                                       // that was a drag, not a click
      const now = performance.now(), isDouble = now - lastClick < 350;
      lastClick = now;
      this.onClick?.(e, isDouble);
    });
    dom.addEventListener('pointermove', (e) => {
      if (!drag) { this.onHover?.(e); return; }
      moved = Math.max(moved, Math.hypot(e.clientX - sx, e.clientY - sy));
      if (!this.enabled || moved <= 6) return;
      this.camYaw -= (e.clientX - lx) * 0.004;
      this.camPitch = THREE.MathUtils.clamp(this.camPitch + (e.clientY - ly) * 0.003, 0.05, 1.1);
      lx = e.clientX; ly = e.clientY;
      this.lastDrag = this.time;
    });
    dom.addEventListener('wheel', (e) => { if (this.enabled) this.camDist = THREE.MathUtils.clamp(this.camDist + e.deltaY * 0.002, 1.8, 7); }, { passive: true });
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  update(dt) {
    this.time += dt;
    const k = this.keys;
    let f = 0, r = 0;
    if (this.enabled && !this.sniffing) {
      f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
      r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    }
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    const walking = f || r || (this.moveTarget && this.enabled && !this.sniffing);
    const fast = f || r ? run : this.runToTarget;
    const near = this.moveTarget ? Math.hypot(this.moveTarget.x - this.pos.x, this.moveTarget.z - this.pos.z) : 9;
    const target = walking ? (fast ? 3.6 : 1.7) * Math.min(1, 0.35 + near / 1.2) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * (target ? 5 : 8));

    if (f || r) { this.moveTarget = null; this.onArrive = null; this.detourGoal = null; }  // keys take over from a click
    let steer = null;
    if (!f && !r && this.moveTarget && this.enabled && !this.sniffing) {
      const dx = this.moveTarget.x - this.pos.x, dz = this.moveTarget.z - this.pos.z, dist = Math.hypot(dx, dz);
      if (dist < 0.3) {
        this.moveTarget = null;
        const cb = this.onArrive; this.onArrive = null; cb?.();
      } else {
        steer = Math.atan2(dx, dz);
        this.stuck = (this.lastDist !== undefined && Math.abs(this.lastDist - dist) < 0.002) ? (this.stuck || 0) + dt : 0;
        this.lastDist = dist;
        if (this.stuck > 0.6) {                                       // wedged: step out sideways, then carry on
          this.stuck = 0; this.lastDist = undefined;
          const goal = this.detourGoal || { x: this.moveTarget.x, z: this.moveTarget.z, run: this.runToTarget, then: this.onArrive, tries: 0 };
          if (++goal.tries > 4) { this.detourGoal = null; this.moveTarget = null; this.onArrive = null; }   // truly blocked: give up
          else {
            const ux = dx / dist, uz = dz / dist, side = goal.tries % 2 ? 1 : -1, w = 2.2 + goal.tries * 0.8;
            this.detourGoal = goal;
            this.moveTarget = new THREE.Vector3(this.pos.x - ux * 1.2 + -uz * side * w, 0, this.pos.z - uz * 1.2 + ux * side * w);
            this.onArrive = () => { const g = this.detourGoal; this.detourGoal = null; if (g) { this.moveTo(g.x, g.z, g.run, g.then); this.detourGoal = g; } };
          }
        }
      }
    }
    if (steer !== null) {
      let d = steer - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += THREE.MathUtils.clamp(d, -dt * 6, dt * 6);
    }
    if (f || r) {
      // camera-relative direction -> desired heading
      const fwd = new THREE.Vector3(-Math.sin(this.camYaw), 0, -Math.cos(this.camYaw));
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const dir = fwd.multiplyScalar(f).add(right.multiplyScalar(r)).normalize();
      const want = Math.atan2(dir.x, dir.z);
      let d = want - this.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.heading += THREE.MathUtils.clamp(d, -dt * 7, dt * 7);
    }
    if (this.speed > 0.01) {
      // Slide along rocks and logs instead of pushing straight into them: drop the part of the step
      // that heads into anything he is touching, so he walks round it toward where you clicked.
      let mx = Math.sin(this.heading), mz = Math.cos(this.heading);
      for (let pass = 0; pass < 2; pass++) for (const c of this.colliders) {
        const dx = c.x - this.pos.x, dz = c.z - this.pos.z, d = Math.hypot(dx, dz);
        if (d > c.r + 0.22 + 0.15 || d < 1e-4) continue;
        const nx = dx / d, nz = dz / d, into = mx * nx + mz * nz;
        if (into <= 0) continue;
        mx -= into * nx; mz -= into * nz;
        let m = Math.hypot(mx, mz);
        if (m < 0.25) {                                            // walking straight at it: pick the side nearer the goal
          let tx = -nz, tz = nx;
          if (this.moveTarget && (tx * (this.moveTarget.x - this.pos.x) + tz * (this.moveTarget.z - this.pos.z)) < 0) { tx = -tx; tz = -tz; }
          mx = tx; mz = tz; m = 1;
        }
        mx /= m; mz /= m;
      }
      this.pos.x += mx * this.speed * dt;
      this.pos.z += mz * this.speed * dt;
    }
    for (const c of this.colliders) {
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + 0.22;
      if (d < min && d > 1e-4) { this.pos.x = c.x + (dx / d) * min; this.pos.z = c.z + (dz / d) * min; }
    }
    // Oscar stays out of the stream: keep him on the bank he is on.
    const sx = streamX(this.pos.z), keep = STREAM.halfWidth + 0.45, off = this.pos.x - sx;
    if (!STREAM.none && Math.abs(off) < keep) {
      const side = this.side ?? Math.sign(off || 1);
      this.pos.x = sx + side * keep;
      if (this.moveTarget && Math.sign(this.moveTarget.x - streamX(this.moveTarget.z)) !== side) { this.moveTarget = null; this.onArrive = null; }
    } else this.side = Math.sign(off);
    const rr = Math.hypot(this.pos.x, this.pos.z);
    // (free: the finale run, out over the horizon)
    if (rr > WORLD.playRadius && !this.free) { this.pos.x *= WORLD.playRadius / rr; this.pos.z *= WORLD.playRadius / rr; }
    this.pos.y = heightAt(this.pos.x, this.pos.z);
    for (const pl of this.platforms || []) if (Math.hypot(this.pos.x - pl.x, this.pos.z - pl.z) < pl.r) this.pos.y = Math.max(this.pos.y, pl.y);   // e.g. standing on a stump
    pushPos.value.copy(this.pos);

    // Oscar: follow the ground slope a little
    const o = this.oscar.root;
    o.position.copy(this.pos);
    o.rotation.y = this.heading;
    const ahead = heightAt(this.pos.x + Math.sin(this.heading) * 0.2, this.pos.z + Math.cos(this.heading) * 0.2);
    o.rotation.x = -Math.atan2(ahead - this.pos.y, 0.2) * 0.8;
    this.oscar.update(dt, { speed: this.speed, sniff: this.sniffing, wag: this.wag ?? 1 });

    if (!this.enabled) return;
    // camera drifts back behind him while walking (unless you just dragged)
    if (this.speed > 0.4 && this.time - this.lastDrag > 1.2) {
      let d = (this.heading + Math.PI) - this.camYaw;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      this.camYaw += d * Math.min(1, dt * 1.2);
    }
    this.placeCamera(dt);
  }

  /** Trot (or run) to a spot; `then` runs on arrival. */
  moveTo(x, z, run = false, then = null) {
    // a spot inside something solid (a rock, the leaf heap): stop at its edge on Oscar's side instead
    for (let pass = 0; pass < 2; pass++) for (const c of this.colliders) {
      const min = c.r + 0.22 + 0.08, d = Math.hypot(x - c.x, z - c.z);
      if (!c.r || d >= min) continue;
      let ux = this.pos.x - c.x, uz = this.pos.z - c.z, ul = Math.hypot(ux, uz);
      if (d > 0.15) { ux = x - c.x; uz = z - c.z; ul = d; }          // keep the side that was clicked
      if (ul < 1e-4) { ux = 1; uz = 0; ul = 1; }
      x = c.x + ux / ul * min; z = c.z + uz / ul * min;
    }
    this.moveTarget = new THREE.Vector3(x, 0, z);
    this.runToTarget = run;
    this.onArrive = then;
    this.lastDist = undefined; this.stuck = 0; this.detourGoal = null;
  }

  placeCamera(dt) {
    const target = new THREE.Vector3(this.pos.x, this.pos.y + 0.45, this.pos.z);
    const cp = Math.cos(this.camPitch);
    const want = new THREE.Vector3(
      target.x + Math.sin(this.camYaw) * cp * this.camDist,
      target.y + Math.sin(this.camPitch) * this.camDist + 0.6,
      target.z + Math.cos(this.camYaw) * cp * this.camDist);
    want.y = Math.max(want.y, heightAt(want.x, want.z) + 0.5);
    const k = this.snapCamera ? 1 : Math.min(1, dt * 6);
    this.snapCamera = false;
    this.camPos.lerp(want, k);
    this.camTarget.lerp(target, k);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }
}
