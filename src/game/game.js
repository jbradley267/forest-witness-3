import { showModeCard, setMode, GENTLE } from './mode.js';
import { createRules } from '../ui/rules.js';
import * as THREE from 'three/webgpu';
import { createScent } from './scent.js';
import { Sfx } from './sfx.js';
import { createFinale } from './finale.js';
import { createSites, loadProgress, inFrontOf, SAVE_KEY, STANDS, REQUIRES } from './sites.js';
import { createScentTrail, trailPoints } from './trail.js';
import { G, travelTo } from '../world/groves.js';
import { PuzzleBoard, drawBoard } from '../puzzles/board.js';
import { GAME_KEY } from '../config.js';
import { heightAt, streamDistance, STREAM, POOL } from '../world/terrain.js';

const TOTAL = 30;

/**
 * The core loop, per stand: Oscar sniffs out a hidden clue -> a pedestal rises -> study it and solve
 * its six puzzles. Stand 1's clue is found by following the scent; stand 2 (prototype) wakes when
 * stand 1 is done and is found by following paw prints that only show while Oscar sniffs.
 */
export function createGame({ scene, camera, oscar, controller, treeSpots, assets, hud, canvas, ambience, gates = [] }) {
  const sfx = new Sfx();
  const scent = createScent(scene);
  const progress = loadProgress();
  const save = () => localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  controller.platforms = controller.platforms || [];
  const sites = createSites(scene, treeSpots, assets, controller.colliders, controller.platforms);
  const prog = (s) => progress[s.key];
  const solvedFlags = (s) => s.puzzles.map((_, i) => !!prog(s).solved[i]);
  const complete = (s) => solvedFlags(s).every(Boolean);
  const standDone = (key) => STANDS[key].every((_, i) => progress[key]?.solved[i]);
  // a grove can only be reached through a gate that opens once the stand before is done, so a clue in
  // the grove you are in is always live (this also lets the Tools panel jump straight to any grove)
  const unlocked = () => true;
  // which stand lives in which grove, so a gate knows when the grove beyond has woken
  const GROVE_STAND = { 1: 's1', 2: 's2', 3: 's3', 4: 's4', 5: 's5' };
  const gateOpen = (g) => g.to < G.id || !REQUIRES[GROVE_STAND[g.to]] || standDone(REQUIRES[GROVE_STAND[g.to]]);
  // the lead: paw prints from this grove's pedestal to the gate on, once this grove's stand is done
  // they start at Oscar's feet in front of the pedestal and curve round its side, so none hide behind it
  const leadRoute = () => {
    const ped = sites[sites.length - 1].pedestal, P = ped.group.position;
    const fr = ped.front(1).sub(P).setY(0).normalize();
    const far = G.lead.find((q) => Math.hypot(q.x - P.x, q.z - P.z) > 2.5) || G.lead[G.lead.length - 1];
    let sx = -fr.z, sz = fr.x;
    if (sx * (far.x - P.x) + sz * (far.z - P.z) < 0) { sx = -sx; sz = -sz; }   // round the side the trail leaves by
    const start = { x: P.x + fr.x * 1.35 + sx * 0.6, z: P.z + fr.z * 1.35 + sz * 0.6 };
    const beside = { x: P.x + sx * 1.7 + fr.x * 0.3, z: P.z + sz * 1.7 + fr.z * 0.3 };
    return [start, beside, ...G.lead.filter((q) => Math.hypot(q.x - P.x, q.z - P.z) > 2.5)];
  };
  // ...and they stop about 15 m short of the gate: the last stretch to the glowing stones is the player's to find
  const shortOfGate = (pts, gap = 15) => {
    let left = 0; const keep = pts.length;
    for (let i = pts.length - 1; i > 0; i--) { left += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z); if (left >= gap) return pts.slice(0, i); }
    return pts.slice(0, Math.max(1, Math.floor(keep / 2)));
  };
  const lead = G.lead ? createScentTrail(scene, shortOfGate(trailPoints(leadRoute(), controller.colliders, 0.62, 17))) : null;
  const leadOn = () => !!lead && sites.every((q) => standDone(q.key)) && gates.some((g) => g.to > G.id && gateOpen(g));
  const totalSolved = () => Object.keys(STANDS).reduce((n, k) => n + STANDS[k].filter((_, i) => progress[k]?.solved[i]).length, 0);   // every grove, not just this one

  for (const s of sites) {
    if (prog(s).clueFound) { s.clue.reveal(true); s.pedestal.rise(true); }
    s.pedestal.setLamps(solvedFlags(s));
    if (s.trail) s.trail.enabled = unlocked(s) && !prog(s).clueFound;
  }
  /** the clue Oscar is looking for now: the first stand that is open and not yet found */
  const hunting = () => sites.find((s) => unlocked(s) && !s.clue.found) || null;
  /** what a sniff follows: a hidden clue, or (when the grove is done) the prints to the next gate */
  const scentTarget = () => hunting() || (leadOn() ? { kind: 'trail', trail: lead, lead: true } : null);
  if (lead) { lead.enabled = leadOn(); lead.steady = true; }   // once a stand is done, its prints on to the next grove stay lit
  for (const g of gates) g.open = gateOpen(g);

  // ---- puzzle board (screen overlay + the same drawing on the pedestal's panel) ----------------
  const overlay = document.getElementById('puzzle');
  const title = overlay.querySelector('.title');
  let site = sites.find((s) => prog(s).clueFound && !complete(s)) || sites[0];   // stand shown on the board
  let current = 0;
  const board = new PuzzleBoard(overlay.querySelector('canvas'), {
    onChange: (state) => { drawBoard(site.pedestal.panelCanvas.getContext('2d'), 512, site.puzzles[current], state); site.pedestal.updatePanel(); },
    onSolved: () => {
      const s = site, wasComplete = complete(s);
      prog(s).solved[current] = true; save();
      s.pedestal.setLamps(solvedFlags(s));
      updateBar();
      api.onChange?.();
      sfx.solved();
      setTimeout(() => {
        const next = s.puzzles.findIndex((_, i) => !prog(s).solved[i]);
        if (next !== -1) { showPuzzle(next); return; }
        sfx.standComplete(); leaveFocus(); showPuzzle(s.puzzles.length - 1);
        if (wasComplete) return;
        celebrate(s);
      }, 1300);
    },
    onFail: () => sfx.fail(),
  });
  const showPuzzle = (i, s = site) => {
    if (s !== site) { drawBoard(site.pedestal.panelCanvas.getContext('2d'), 512, site.puzzles[current], {}); site.pedestal.updatePanel(); site = s; }
    current = i;
    queueMicrotask(() => api.onChange?.());
    board.setPuzzle(structuredClone(s.puzzles[i]));
    title.textContent = `${s.label} · ${s.puzzles[i].name} · ${i + 1} of ${s.puzzles.length}${prog(s).solved[i] ? ' · solved' : ''}`;
    updateBar();
  };
  const firstOpen = (s) => Math.max(0, s.puzzles.findIndex((_, i) => !prog(s).solved[i]));
  // each pedestal's panel shows its first unsolved puzzle until you study it
  for (const s of sites) { drawBoard(s.pedestal.panelCanvas.getContext('2d'), 512, s.puzzles[firstOpen(s)], {}); s.pedestal.updatePanel(); }
  overlay.querySelectorAll('[data-nav]').forEach((b) => b.addEventListener('click', () => {
    const d = Number(b.dataset.nav), i = current + d;
    if (i >= 0 && i < site.puzzles.length && (d < 0 || prog(site).solved[current])) showPuzzle(i);
  }));

  // ---- focus mode: camera glides to the panel; the board appears ------------------------------
  let focus = null;
  const enterFocus = (s = site) => {
    if (focus || !s.pedestal.risen) return;
    if (s !== site) showPuzzle(firstOpen(s), s);
    const { eye, look } = s.pedestal.viewPoint();
    focus = { from: camera.position.clone(), fromQ: camera.quaternion.clone(), eye, look, t: 0 };
    controller.enabled = false;
    controller.moveTarget = null;
    overlay.hidden = false;
    oscar.root.visible = false;                                   // don't block the board
    document.body.classList.add('at-pedestal');
    hud.hint('');
  };
  const leaveFocus = () => {
    if (!focus) return;
    focus = null;
    overlay.hidden = true;
    oscar.root.visible = true;
    document.body.classList.remove('at-pedestal');
    controller.enabled = true;
    controller.snapCamera = false;
  };

  // ---- a stand completed: Oscar celebrates, the lamps chase, then (stand 1) he catches a new scent ----
  let party = null;
  const celebrate = (s) => {
    party = { site: s, t: 0 };
    hud.toast('All six lamps glow!', 3000);
    sfx.barkRun(totalSolved() >= TOTAL ? 4 : 12);   // a long, happy run of barks (shorter when the finale follows)
    for (const g of gates) g.open = gateOpen(g);
    if (leadOn()) {
      setTimeout(() => {
        const t = lead, start = t.points[Math.min(5, t.points.length - 1)], o = controller.pos;   // look a few prints along, past the pedestal
        t.enabled = true; t.show(9);
        // Oscar turns toward the start of the trail, the camera follows, and he sniffs the air
        controller.heading = Math.atan2(start.x - o.x, start.z - o.z);
        lookAt = { yaw: Math.atan2(o.x - start.x, o.z - start.z), t: 3 };
        controller.sniffing = true; sniffTimer = 1.5; sfx.play('sniff');
        setTimeout(() => scent.emit(oscar.nosePosition(), start.clone().sub(controller.pos).setY(0).normalize(), 0.8), 600);
        hud.toast("Oscar's nose twitches - a new scent! Paw prints lead away from the pedestal.", 6000);
        hud.hint('Follow the glowing prints - they lead toward the next grove.', 7000);
      }, 2600);
    } else if (G.id === 5) {
      setTimeout(() => {
        if (totalSolved() >= TOTAL) finale.start();                // Oscar's victory run, then the closing card
        else hud.toast(`${s.label} is complete! ${totalSolved()}/${TOTAL} lamps lit - solve every stand to see the ending.`, 7000);
      }, 2600);
    } else setTimeout(() => hud.toast(`${s.label} is complete! The rest of the forest is still growing...`, 5000), 2600);
  };

  // ---- the end of the game: every lamp in the forest is lit ------------------------------------------
  const showEnding = (onClose) => {
    sfx.solved();
    const el = document.createElement('div');
    el.id = 'ending';
    el.innerHTML = `<div class="card"><h1>ForestWitness 3</h1><p class="lamps">${'<i></i>'.repeat(5)}</p>
      <p>All thirty lamps glow. From the mossy clearing to the ridge at sunset, Oscar has sniffed out every secret the forest kept.</p>
      ${GENTLE ? '<p>That was Gentle mode. The full game walks the same forest with bigger boards and single answers - ready for it?</p>' : ''}
      <p class="small">Thank you for playing.</p><button>Keep exploring</button>${GENTLE ? ' <button class="tofull">Play the full game</button>' : ''}</div>`;
    el.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(20,14,8,0.45);z-index:50;opacity:0;transition:opacity 1.5s';
    const card = el.querySelector('.card');
    card.style.cssText = 'max-width:520px;padding:28px 34px;border-radius:14px;background:rgba(32,26,18,0.88);color:#f3e7cf;text-align:center;font:16px/1.5 system-ui,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,0.5)';
    card.querySelector('h1').style.cssText = 'margin:0 0 6px;color:#ffd36a;font-size:28px;letter-spacing:0.5px';
    card.querySelectorAll('.lamps i').forEach((i) => { i.style.cssText = 'display:inline-block;width:16px;height:16px;margin:0 5px;border-radius:50%;background:#ffd36a;box-shadow:0 0 12px #ffc040'; });
    card.querySelector('.small').style.cssText = 'opacity:0.75;font-size:14px';
    card.querySelectorAll('button').forEach((b) => { b.style.cssText = 'margin:10px 4px 0;padding:8px 20px;border-radius:20px;border:1px solid #ffd36a;background:transparent;color:#ffd36a;font-size:15px;cursor:pointer'; });
    card.querySelector('.tofull')?.addEventListener('click', () => setMode('full'));
    card.querySelector('button').onclick = () => { el.style.opacity = '0'; setTimeout(() => el.remove(), 1500); onClose?.(); };
    document.body.appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; });
  };

  // the finale (Sunset Ridge): the earlier stands rise in a row and Oscar runs off into the sunset
  const finale = G.id === 5 ? createFinale({ scene, camera, controller, sfx, assets, site: sites[0], treeSpots, onDone: () => showEnding(() => finale.finish()) }) : null;
  if (finale && totalSolved() >= TOTAL) finale.showRow();         // coming back after the end: the row is still there

  // ---- finding a clue: by sniffing near it, or walking right up to it --------------------------
  let lookAt = null;                                   // camera swing toward the rising pedestal
  let faceAt = null;                                   // Oscar turning to face it
  const discover = (s) => {
    if (s.clue.found) return;
    s.clue.reveal(); prog(s).clueFound = true; save();
    if (s.trail) s.trail.enabled = false;
    controller.moveTarget = null; controller.onArrive = null;
    if (s.kind === 'trail') { controller.sniffing = true; sniffTimer = 1.2; sfx.rumble(0.8); }
    if (s.kind === 'view' || s.kind === 'reflect' || s.kind === 'stones') sfx.solved();   // a bright chime as the picture appears
    // Oscar turns to face where the pedestal will rise and barks excitedly
    faceAt = { target: s.center().clone(), t: 4 };
    sfx.barkRun(7);
    hud.toast(s.foundText, 4000);
    setTimeout(() => {
      // the camera swings round behind him, so you see the pedestal burst up
      const p = s.center(), o = controller.pos;
      lookAt = { yaw: Math.atan2(o.x - p.x, o.z - p.z), t: 2.5 };
      s.pedestal.rise(); sfx.whoosh(); sfx.rumble();
      hud.toast(s.riseText, 3500);
      showPuzzle(firstOpen(s), s);
    }, 1200);
  };

  // ---- sniffing --------------------------------------------------------------------------------
  let sniffTimer = 0, sawPrints = false;
  const sniff = () => {
    if (focus || controller.sniffing) return;
    controller.sniffing = true; sniffTimer = 1.5;
    sfx.play('sniff');
    const s = scentTarget();
    if (s?.trail) s.trail.show(7);                       // the prints glow while the scent is fresh
    setTimeout(() => {
      const nose = oscar.nosePosition();
      if (!s) { hud.hint('Oscar has already found everything hidden here - for now.', 3000); return; }
      const d = s.lead ? Infinity : controller.pos.distanceTo(s.clue.position);
      // clues with their own sniff (leaves, stumps, frogs at the pool, the journey stones)
      const r = s.clue.sniff?.(controller.pos, d, { muted: sfx.muted });
      if (r) { clueSays(s, nose, d, r); return; }
      if (d < 1.8) { discover(s); return; }
      if (s.kind === 'trail') {
        const n = s.trail.nearest(controller.pos);
        const toward = (n.distance < 3 ? n.ahead : s.trail.points[n.index]).clone().sub(nose).setY(0).normalize();
        const strength = THREE.MathUtils.clamp(1 - n.distance / 30, 0.15, 1);
        scent.emit(nose, toward, strength);
        if (s.lead && n.distance < 3) { hud.hint('The prints lead out of the grove...', 4000); return; }
        if (n.distance < 3) { hud.hint(sawPrints ? 'The prints lead on this way...' : 'Paw prints! Something walked through here. Follow them - sniff again to see more.', 4500); sawPrints = true; }
        else hud.hint(n.distance < 12 ? 'Faint prints nearby...' : 'A new scent - faint, but fresh.', 3500);
        return;
      }
      const to = s.clue.position.clone().sub(controller.pos); to.y = 0;
      const strength = THREE.MathUtils.clamp(1 - (d - 2) / 33, 0, 1);
      if (d > 35) { hud.hint('Nothing but moss and pine needles here.', 3500); return; }
      scent.emit(nose, to.normalize(), strength);
      hud.hint(d < 6 ? 'Very close now - the scent is everywhere!' : d < 15 ? 'The scent is getting stronger.' : 'A faint scent drifts on the air...', 4000);
    }, 700);
  };

  // a clue's answer to a sniff: { hint, ms, face, toward, tone: 'right'|'wrong', discover }
  const clueSays = (s, nose, d, r) => {
    if (r.face) faceAt = { target: r.face.clone(), t: 1.5 };
    if (r.toward) scent.emit(nose, r.toward.clone().sub(controller.pos).setY(0).normalize(), THREE.MathUtils.clamp(1 - (d - 2) / 33, 0.1, 1));
    if (r.tone === 'right') sfx.play('bark');
    if (r.tone === 'wrong') setTimeout(() => sfx.sneeze(), 250);   // Oscar sneezes
    if (r.hint) hud.hint(r.hint, r.ms || 4500);
    if (r.discover) setTimeout(() => discover(s), 500);
  };

  // ---- pedestals: which one is near, walking to one ---------------------------------------------
  const risen = () => sites.filter((s) => s.pedestal.risen);
  const nearSite = () => risen().find((s) => inFrontOf(s, controller.pos) && controller.pos.distanceTo(s.pedestal.front(0.9)) < 2.4) || null;
  const walkToPedestal = (s, run = false) => {
    if (!s) {
      const open = risen();
      if (!open.length) { hud.hint('Nothing to study yet - let Oscar sniff out what is hidden first.', 3000); return; }
      // the Pedestal button: the nearest one that still has puzzles to solve (or just the nearest)
      const byDist = (a, b) => a.center().distanceTo(controller.pos) - b.center().distanceTo(controller.pos);
      s = [...open].sort(byDist).find((q) => !complete(q)) || [...open].sort(byDist)[0];
    }
    if (nearSite() === s) { enterFocus(s); return; }
    const spot = s.pedestal.front(1.25);
    const arrive = () => {
      const c = s.center();
      controller.heading = Math.atan2(c.x - controller.pos.x, c.z - controller.pos.z);
      enterFocus(s);
    };
    if (inFrontOf(s, controller.pos, 0.3)) controller.moveTo(spot.x, spot.z, run, arrive);
    else {
      // behind or beside it: go round the nearer side first, then to the front
      const c = s.center(), f = s.facing(), side = new THREE.Vector3(f.z, 0, -f.x);
      const sg = Math.sign(controller.pos.clone().sub(c).dot(side)) || 1;
      const corner = c.clone().addScaledVector(side, 1.45 * sg).addScaledVector(f, 0.55);
      controller.moveTo(corner.x, corner.z, run, () => controller.moveTo(spot.x, spot.z, run, arrive));
    }
    hud.hint('Oscar trots over to the pedestal...', 2500);
  };

  window.addEventListener('keydown', (e) => {
    if (e.repeat) return;
    if (e.code === 'Space') { e.preventDefault(); sniff(); }
    if (e.code === 'KeyE') { if (focus) leaveFocus(); else { const s = nearSite(); if (s) enterFocus(s); } }
    if (e.code === 'Escape') leaveFocus();
    if (e.code === 'KeyB' && !focus) sfx.play('bark');
  });

  // ---- mouse: click ground to walk (double-click runs), click Oscar to sniff, click a pedestal to study ----
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.22, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicNodeMaterial({ color: 0xfff1c8, transparent: true, depthWrite: false, opacity: 0 }));
  marker.renderOrder = 4;
  scene.add(marker);
  let markerLife = 0;

  // Where the mouse ray meets the ground: step along it against the height function (much cheaper
  // than testing ~135k terrain triangles on every mouse move), then refine.
  const groundHit = (ray, maxDist = 90) => {
    let prev = 0;
    for (let t = 0.5; t < maxDist; t += 0.35) {
      const p = ray.at(t, new THREE.Vector3());
      if (p.y <= heightAt(p.x, p.z)) {
        let a = prev, b = t;
        for (let i = 0; i < 10; i++) { const m = (a + b) / 2, q = ray.at(m, new THREE.Vector3()); if (q.y <= heightAt(q.x, q.z)) b = m; else a = m; }
        return { point: ray.at(b, new THREE.Vector3()), distance: b };
      }
      prev = t;
    }
    return null;
  };
  const pick = (e) => {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const things = sites.filter((s) => s.clue.meshes).flatMap((s) => s.clue.meshes);   // stones, stumps
    const targets = [oscar.root, ...risen().map((s) => s.pedestal.group), ...things];
    targets.forEach((t) => t.updateMatrixWorld());
    const ground = groundHit(raycaster.ray);
    const h = raycaster.intersectObjects(targets, true)[0];
    if (h && (!ground || h.distance < ground.distance)) {
      let o = h.object;
      while (o && !targets.includes(o)) o = o.parent;
      if (o === oscar.root) return { kind: 'oscar', point: h.point };
      const ts = sites.find((q) => q.clue.meshes?.includes(o));
      if (ts) return { kind: 'thing', site: ts, mesh: o, point: h.point };
      const s = sites.find((q) => q.pedestal.group === o);
      if (s) return { kind: 'pedestal', site: s, point: h.point };
    }
    return ground ? { kind: 'ground', point: ground.point } : null;
  };

  controller.onClick = (e, isDouble) => {
    if (finale?.active) return;                                   // watching the finale
    if (focus) { leaveFocus(); return; }                      // click outside the board: step back
    if (!controller.enabled) return;
    // clicking right on a reflection you can see in the pool finds it
    const h = hunting();
    if (h?.kind === 'reflect' && h.clue.seen(camera)) {
      const r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const onPlane = raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h.clue.waterY), new THREE.Vector3());
      if (onPlane && onPlane.distanceTo(h.clue.onWater) < 1.6) { discover(h); return; }
    }
    const hit = pick(e);
    if (!hit) return;
    if (hit.kind === 'oscar') { sniff(); return; }
    if (hit.kind === 'pedestal') { walkToPedestal(hit.site, isDouble); return; }
    if (hit.kind === 'thing') {                                  // a stone or stump: walk over, then sniff it (or hop up)
      const w = hit.site.clue.approach(hit.mesh, controller.pos);
      if (w.say) hud.hint(w.say, 2500);
      if (w.x === undefined) return;
      controller.moveTo(w.x, w.z, isDouble, () => {
        if (w.face) controller.heading = Math.atan2(w.face.x - controller.pos.x, w.face.z - controller.pos.z);
        if (w.sniff) sniff();
      });
      marker.position.set(w.x, heightAt(w.x, w.z) + 0.05, w.z); markerLife = 1;
      return;
    }
    if (streamDistance(hit.point.x, hit.point.z) < STREAM.halfWidth + 0.45) hud.hint('Oscar would rather keep his paws dry.', 2500);
    controller.moveTo(hit.point.x, hit.point.z, isDouble);
    marker.position.set(hit.point.x, hit.point.y + 0.03, hit.point.z);
    markerLife = 1;
  };
  let lastHover = 0;
  controller.onHover = (e) => {
    const now = performance.now();
    if (focus || now - lastHover < 60) return;
    lastHover = now;
    const hit = pick(e);
    canvas.style.cursor = hit && hit.kind !== 'ground' ? 'pointer' : 'default';
    const want = hit?.kind === 'oscar' ? 'Click Oscar to sniff' : hit?.kind === 'pedestal' ? 'Click to study the pedestal' : hit?.kind === 'thing' ? (hit.site.clue.hoverText?.(hit.mesh) || '') : '';
    if (want) hud.hint(want, 1500);
  };

  // ---- top bar (ForestWitness2 style) ---------------------------------------------------------
  const bar = document.getElementById('topbar');
  const lampsEl = bar.querySelector('.lamps');
  const audioBtn = bar.querySelector('[data-act="audio"]');
  let muted = localStorage.getItem(`${GAME_KEY}:muted`) === '1';
  const applyMute = () => {
    sfx.muted = muted;
    if (muted) { try { sfx.longRun?.stop(); } catch { /* already over */ } }   // stop a run of barks at once
    if (ambience) ambience.el.muted = muted;
    audioBtn.textContent = `Audio: ${muted ? 'Off' : 'On'}`;
  };
  applyMute();
  function updateBar() {
    lampsEl.innerHTML = site.puzzles.map((_, i) => `<i class="${prog(site).solved[i] ? 'on' : ''}"></i>`).join('') + ` <span>${totalSolved()}/${TOTAL}</span>`;
  }
  updateBar();
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (act === 'sniff') sniff();
    if (act === 'pedestal') walkToPedestal(null);
    if (act === 'bark') sfx.play('bark');
    if (act === 'audio') { muted = !muted; localStorage.setItem(`${GAME_KEY}:muted`, muted ? '1' : '0'); applyMute(); }
    if (act === 'mode') showModeCard();
    if (act === 'restart') {
      if (!b.classList.contains('armed')) { b.classList.add('armed'); b.textContent = 'Confirm?'; setTimeout(() => { b.classList.remove('armed'); b.textContent = 'Restart'; }, 3000); return; }
      localStorage.removeItem(SAVE_KEY); localStorage.removeItem(`${GAME_KEY}:progress:v1`); location.reload();
    }
    b.blur();
  });
  overlay.querySelector('[data-act="back"]').addEventListener('click', () => leaveFocus());
  createRules(overlay, () => site.key);                        // the "?" on the board: this stand's symbols explained

  let hintTimer = 0, traveling = false;
  const STUDY = 'Click the pedestal (or press E) to study it';
  const api = {
    sfx, sites, board, progress, save,
    get site() { return site; },
    get clue() { return site.clue; },
    get pedestal() { return site.pedestal; },
    get puzzles() { return site.puzzles; },
    get focus() { return !!focus; },
    get current() { return current; },
    onChange: null,
    sniff, enterFocus, leaveFocus, showPuzzle, discover, unlocked, complete, gates, lead, finale,
    /** playtest: show stand `i` (0-based) on the board without walking there */
    setSite(i) { showPuzzle(firstOpen(sites[i]), sites[i]); },
    resetProgress() { localStorage.removeItem(SAVE_KEY); localStorage.removeItem(`${GAME_KEY}:progress:v1`); location.reload(); },
    update(dt) {
      for (const s of sites) {
        s.clue.update(dt, camera, controller.pos, sfx.muted);
        s.pedestal.update(dt);
        s.trail?.update(dt);
      }
      lead?.update(dt);
      for (const g of gates) {
        g.update(dt);
        const d = Math.hypot(controller.pos.x - g.center.x, controller.pos.z - g.center.z);
        if (g.open && d < 1.5 && !traveling && controller.enabled) {
          traveling = true;
          controller.moveTarget = null; controller.enabled = false;   // Oscar stops at the stones; no more clicks
          travelTo(g.to);                                             // the loading card comes up straight away
        } else if (!g.open && d < 3.2 && !hud.currentHint) hud.hint('Two old standing stones guard a path - it is overgrown for now.', 2500);
      }
      for (const s of sites) {
        // once it starts coming up, a pedestal is solid: Oscar walks around it, not through it
        if (!s.collider && s.pedestal.group.position.y > s.buriedY + 0.3) {
          s.collider = { x: s.center().x, z: s.center().z, r: 0.72 };
          controller.colliders.push(s.collider);
        }
      }
      finale?.update(dt);
      if (party) {
        // a happy spin and two hops; the lamps chase round twice
        party.t += dt;
        const t = party.t, spin = Math.min(1, t / 1.2);
        oscar.root.rotation.y += (1 - Math.cos(spin * Math.PI)) * Math.PI;
        oscar.root.position.y += Math.abs(Math.sin(Math.min(t, 1.6) * Math.PI * 1.25)) * 0.18 * (t < 1.6 ? 1 : 0);
        const lamps = party.site.puzzles.length;
        if (t < 2.4) { const k = Math.floor(t * 10) % lamps; party.site.pedestal.setLamps(party.site.puzzles.map((_, i) => i === k || i === (k + 3) % lamps)); }
        else { party.site.pedestal.setLamps(solvedFlags(party.site)); party = null; }
      }
      if (markerLife > 0) { markerLife -= dt * 1.4; marker.material.opacity = Math.max(0, markerLife) * 0.8; marker.scale.setScalar(1 + (1 - markerLife) * 0.6); }
      scent.update(dt, camera);
      const h = hunting();
      if (h && !focus) {
        const d = controller.pos.distanceTo(h.clue.position);
        if (h.clue.wantSniff) { h.clue.wantSniff = false; if (!controller.sniffing) sniff(); }   // e.g. frogs heard at the pool
        if (h.clue.ready) discover(h);                            // e.g. up on the biggest stump, or his reflection
        else if (h.clue.sniff) { /* found only through its own sniffing */ }
        else if (d < (h.trail ? 1.8 : 1.3)) discover(h);
      }
      if (faceAt) {
        // a smooth turn; stops as soon as you send him somewhere
        if (controller.moveTarget) faceAt = null;
        else {
          const want = Math.atan2(faceAt.target.x - controller.pos.x, faceAt.target.z - controller.pos.z);
          let d = want - controller.heading; d = Math.atan2(Math.sin(d), Math.cos(d));
          controller.heading += d * Math.min(1, dt * 5);
          faceAt.t -= dt; if (faceAt.t <= 0) faceAt = null;
        }
      }
      if (lookAt) {
        let d = lookAt.yaw - controller.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
        controller.camYaw += d * Math.min(1, dt * 3);
        controller.lastDrag = controller.time;             // hold the view; don't drift back yet
        lookAt.t -= dt; if (lookAt.t <= 0) lookAt = null;
      }
      if (sniffTimer > 0) { sniffTimer -= dt; if (sniffTimer <= 0) controller.sniffing = false; }
      // Oscar's tail wags harder near what he is hunting - a quiet tell (on the trail: near the prints)
      let wag = 1;
      if (h) {
        const near = h.trail ? Math.min(h.trail.nearest(controller.pos).distance + 4, controller.pos.distanceTo(h.clue.position)) : controller.pos.distanceTo(h.clue.position);
        wag = THREE.MathUtils.clamp(1.6 - near / 6, 0.6, 1.6);
      }
      controller.wag = wag;

      if (focus) {
        focus.t = Math.min(1, focus.t + dt / 1.1);
        const e = focus.t < 0.5 ? 2 * focus.t * focus.t : 1 - Math.pow(-2 * focus.t + 2, 2) / 2;
        camera.position.lerpVectors(focus.from, focus.eye, e);
        const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(focus.eye, focus.look, new THREE.Vector3(0, 1, 0)));
        camera.quaternion.slerpQuaternions(focus.fromQ, q, e);
        return;
      }
      hintTimer -= dt;
      if (hintTimer <= 0) {
        hintTimer = 0.25;
        if (nearSite()) { if (!hud.currentHint) hud.hint(STUDY); }
        else if (hud.currentHint === STUDY) hud.hint('');
      }
    },
  };
  showPuzzle(firstOpen(site), site);
  return api;
}
