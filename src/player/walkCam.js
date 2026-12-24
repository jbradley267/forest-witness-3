import * as THREE from 'three/webgpu';
import { heightAt } from '../world/terrain.js';
import { WORLD } from '../config.js';

/**
 * Temporary explorer camera for the graphics prototype (the dog and follow-camera come in step 2).
 * Drag to look, WASD / arrow keys to walk, Shift to hurry. Stays at eye height on the terrain
 * and slides around trunks, rocks and logs.
 */
export class WalkCam {
  constructor(camera, dom, colliders = []) {
    this.camera = camera;
    this.colliders = colliders;
    this.yaw = Math.PI; this.pitch = -0.05;
    this.pos = new THREE.Vector3(0, 0, 18);
    this.keys = new Set();
    this.bob = 0;
    let drag = false, lx = 0, ly = 0;
    dom.addEventListener('pointerdown', (e) => { drag = true; lx = e.clientX; ly = e.clientY; dom.setPointerCapture?.(e.pointerId); });
    dom.addEventListener('pointerup', () => { drag = false; });
    dom.addEventListener('pointermove', (e) => {
      if (!drag) return;
      this.yaw -= (e.clientX - lx) * 0.003;
      this.pitch = THREE.MathUtils.clamp(this.pitch - (e.clientY - ly) * 0.003, -1.2, 1.2);
      lx = e.clientX; ly = e.clientY;
    });
    window.addEventListener('keydown', (e) => this.keys.add(e.code));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
  }

  update(dt) {
    const k = this.keys;
    const f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    const speed = k.has('ShiftLeft') || k.has('ShiftRight') ? 5.5 : 2.4;
    if (f || r) {
      const fw = new THREE.Vector3(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      const rt = new THREE.Vector3(-fw.z, 0, fw.x);
      const move = fw.multiplyScalar(f).add(rt.multiplyScalar(r)).normalize().multiplyScalar(speed * dt);
      this.pos.add(move);
      this.bob += dt * speed * 2.2;
    }
    for (const c of this.colliders) {                                  // slide around obstacles
      const dx = this.pos.x - c.x, dz = this.pos.z - c.z, d = Math.hypot(dx, dz), min = c.r + 0.35;
      if (d < min && d > 1e-4) { this.pos.x = c.x + (dx / d) * min; this.pos.z = c.z + (dz / d) * min; }
    }
    const rr = Math.hypot(this.pos.x, this.pos.z);
    if (rr > WORLD.playRadius) this.pos.multiplyScalar(WORLD.playRadius / rr);
    const ground = heightAt(this.pos.x, this.pos.z);
    this.camera.position.set(this.pos.x, ground + WORLD.eyeHeight + Math.sin(this.bob) * 0.025, this.pos.z);
    this.camera.quaternion.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'));
  }
}
