import { modeChosen, showModeCard, setMode, GENTLE } from './game/mode.js';
import './style.css';
import * as THREE from 'three/webgpu';
import { CSMShadowNode } from 'three/addons/csm/CSMShadowNode.js';
import { QUALITY, WORLD, TEXTURE_SETS, AUDIO } from './config.js';
import { loadAssets } from './assets.js';
import { buildTerrain } from './world/terrain.js';
import { buildStream } from './world/stream.js';
import { buildTrees } from './world/trees.js';
import { buildUnderstory } from './world/understory.js';
import { createPlaytest } from './ui/playtest.js';
import { buildProps, mossAmount } from './world/props.js';
import { windStrength } from './world/wind.js';
import { createPipeline, grading } from './render/pipeline.js';
import { WalkCam } from './player/walkCam.js';
import { Inspector } from './ui/inspector.js';
import { Ambience } from './audio.js';
import { chooseQuality, AutoQuality, resetAutoLearning } from './quality.js';
import { createOscar } from './oscar/oscarModel.js';
import { OscarController } from './oscar/oscarController.js';
import { createGame } from './game/game.js';
import { G, arrival, corridor } from './world/groves.js';
import { createGate } from './world/gates.js';
import { buildGorge } from './world/gorge.js';
import { POOL } from './world/terrain.js';
import { buildFlowers, sunsetSky, buildMountains } from './world/meadow.js';

// ForestWitness3 - step 1: graphics prototype grove.

const params = new URLSearchParams(location.search);
const choice = chooseQuality(params);
const qName = choice.name;
// Testing aid: ?opt=msaa:1,fxaa:0,ao:0 overrides single preset settings for this visit only.
const Q = { ...QUALITY[qName] };
for (const pair of (params.get('opt') || '').split(',').filter(Boolean)) {
  const [k, v] = pair.split(':');
  if (k in Q) Q[k] = v === '1' || v === 'true' ? true : v === '0' || v === 'false' ? false : isNaN(+v) ? v : +v;
}
const texSet = params.get('tex') || localStorage.getItem('fw3:textures') || 'mixed';

const loadingEl = document.getElementById('loading');
loadingEl.querySelector('p').textContent = `${G.name} - ${G.blurb}…`;
const barEl = document.getElementById('bar');

async function start() {
  const canvas = document.getElementById('view');
  // WebGPU where available; ?backend=webgl forces the WebGL2 path (same shaders) for older PCs.
  const renderer = new THREE.WebGPURenderer({ canvas, alpha: false, antialias: Q.msaa, forceWebGL: params.get('backend') === 'webgl' });
  await renderer.init();
  renderer.setPixelRatio(Math.min(Q.pixelRatio * window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.toneMapping = THREE.NeutralToneMapping;   // keeps natural colour; AgX is available in the Inspector
  renderer.toneMappingExposure = G.light.exposure;
  renderer.shadowMap.enabled = Q.shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.08, Q.viewDistance);

  const assets = await loadAssets(texSet, Q.texRes, (p) => { barEl.style.width = `${Math.round(p * 100)}%`; });

  // --- Light: the misty HDRI lights everything; a hazy sun adds soft cascaded shadows -------
  const fogColor = new THREE.Color(G.light.fog);
  scene.fog = new THREE.FogExp2(fogColor, G.light.fogDensity);
  if (assets.env) {
    scene.environment = assets.env;
    scene.background = assets.background;
    scene.backgroundBlurriness = 0.12;
    scene.backgroundIntensity = 0.85;
    scene.environmentIntensity = 0.65;
  } else {
    scene.background = fogColor;
    scene.add(new THREE.HemisphereLight(0xc9d3cf, 0x3a3a2a, 1.4));
  }
  if (G.light.sky) {                                     // Sunset Ridge: a painted sunset sky behind everything
    scene.background = sunsetSky(G.light.sky, new THREE.Vector3(...G.light.sunPos).normalize());
    scene.backgroundBlurriness = 0; scene.backgroundIntensity = 1;
  }
  const sun = new THREE.DirectionalLight(G.light.sun, G.light.sunIntensity);
  sun.position.set(...G.light.sunPos);
  scene.add(sun, sun.target);
  if (Q.shadows) {
    sun.castShadow = true;
    sun.shadow.mapSize.set(Q.shadowMap, Q.shadowMap);
    sun.shadow.bias = -0.0003;
    sun.shadow.normalBias = 0.03;
    // Two cascades out to 60 m: beyond that the mist hides shadow detail anyway.
    const csm = new CSMShadowNode(sun, { cascades: 2, maxFar: 60, mode: 'practical', lightMargin: 30 });
    csm.fade = true;
    sun.shadow.shadowNode = csm;
  }

  const toastEl = document.getElementById('toast');
  let toastTimer = 0;
  function toast(msg, ms = 3500) { toastEl.textContent = msg; toastEl.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove('show'), ms); }

  // --- The grove ------------------------------------------------------------------------
  const trees = buildTrees(assets.tex, { density: Q.trees, lodNear: Q.lodNear, ...G.trees, avoid: G.gates.map((g) => ({ x: g.x, z: g.z, r: 6 })) });
  const treeSpots = trees.spots;
  scene.add(buildTerrain(assets.tex, { treeSpots }));
  scene.add(buildStream());
  scene.add(trees.group);
  const understory = buildUnderstory({ ferns: Q.ferns * G.understory.ferns, grass: Q.grass * G.understory.grass, seed: G.understory.seed, treeSpots });
  scene.add(understory);
  const props = buildProps(assets.tex, { ...G.props, avoid: [...G.gates.map((g) => ({ x: g.x, z: g.z, r: 5 })), ...(G.keepClear || []), ...corridor(G.lead), ...corridor(G.clueTrail)] });
  scene.add(props.group);
  const gates = G.gates.map((g) => createGate(scene, g, props.makeRock));
  const flowers = G.understory.flowers ? buildFlowers({ count: Q.grass * G.understory.flowers, seed: G.understory.seed + 5, treeSpots, avoid: [...G.gates.map((g) => ({ x: g.x, z: g.z, r: 4 })), ...corridor(G.lead, 1)] }) : null;
  if (flowers) scene.add(flowers);
  const mountains = G.light.mountains ? buildMountains(G.light.fog, new THREE.Vector3(...G.light.sunPos).normalize()) : null;
  if (mountains) scene.add(mountains.group);
  const gorge = G.ground.cliff ? buildGorge(assets.tex) : null;            // Cascade Falls: rock cliff, waterfall, spray
  if (gorge) scene.add(gorge.group);

  // Alpha-to-coverage (soft leaf edges) needs hardware anti-aliasing. Without it (Lite) WebGPU can
  // draw ferns and needles as dark silhouettes, so plain alpha cut-outs are used instead.
  if (!Q.msaa) scene.traverse((o) => { if (o.material?.alphaToCoverage) { o.material.alphaToCoverage = false; o.material.needsUpdate = true; } });

  const birds = new Ambience(AUDIO.birds, 0.45);

  // Oscar is the hero; the old walking camera stays available as "Free camera" in the Inspector.
  const colliders = [...trees.colliders, ...props.colliders, ...gates.flatMap((g) => g.colliders), ...(gorge?.colliders || [])];
  if (POOL) {   // Oscar keeps his paws dry at the pool too: a ring of circles following its outline
    for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, R = POOL.R(a); colliders.push({ x: POOL.x + Math.cos(a) * R * 0.62, z: POOL.z + Math.sin(a) * R * 0.62, r: R * 0.36 }); }
    colliders.push({ x: POOL.x, z: POOL.z, r: POOL.r * 0.5 });
  }
  const oscar = createOscar();
  scene.add(oscar.root);
  const controller = new OscarController(camera, canvas, oscar, colliders);
  const walker = new WalkCam(camera, canvas, colliders);
  let freeCam = false;
  const start = arrival();                               // at the gate Oscar came through, or the usual spot
  controller.pos.set(start.x, 0, start.z);
  controller.heading = start.heading; controller.camYaw = start.heading + Math.PI; controller.snapCamera = true;
  controller.update(0);
  trees.updateLod(camera.position);

  // HUD: toast (top) and hint (bottom) lines
  const hintEl = document.getElementById('hint');
  let hintClear = 0;
  const hud = {
    currentHint: '',
    hint(text, ms = 0) { hud.currentHint = text; hintEl.textContent = text; clearTimeout(hintClear); if (ms) hintClear = setTimeout(() => hud.hint(''), ms); },
    toast: (msg, ms) => toast(msg, ms),
  };
  const game = createGame({ scene, camera, oscar, controller, treeSpots, assets, hud, canvas, ambience: birds, gates });
  // clear ferns, grass and flowers from spots a clue needs kept open (e.g. round the little leaf heaps)
  {
    const clearings = game.sites.flatMap((s) => s.clue.clearings || []);
    if (clearings.length) {
      const m = new THREE.Matrix4(), p = new THREE.Vector3(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
      const meshes = [];
      understory.traverse((o) => { if (o.isInstancedMesh) meshes.push(o); });
      flowers?.traverse((o) => { if (o.isInstancedMesh) meshes.push(o); });
      for (const mesh of meshes) {
        const k = mesh.name === 'ferns' ? 1 : 0.55;                   // ferns spread wide; grass and flowers are small
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m); p.setFromMatrixPosition(m);
          if (clearings.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < c.r * k)) mesh.setMatrixAt(i, zero);
        }
        mesh.instanceMatrix.needsUpdate = true;
      }
    }
  }
  const playtest = createPlaytest({ game, controller, hud });
  game.onChange = () => playtest.render();

  const post = createPipeline(renderer, scene, camera, { ao: Q.ao, bloom: Q.bloom, grade: true, fxaa: Q.fxaa });

  const inspector = new Inspector({
    toggles: {
      ao: { label: 'Ambient occlusion', get: () => post.state.ao, set: (v) => post.set('ao', v) },
      bloom: { label: 'Bloom', get: () => post.state.bloom, set: (v) => post.set('bloom', v) },
      grade: { label: 'Colour grade', get: () => post.state.grade, set: (v) => post.set('grade', v) },
      freecam: { label: 'Free camera (no Oscar)', get: () => freeCam, set: (v) => { freeCam = v; controller.enabled = !v; if (!v) controller.snapCamera = true; else { walker.pos.copy(camera.position); } } },
      shadows: { label: 'Shadows', get: () => sun.castShadow, set: (v) => { sun.castShadow = v; } },
      agx: { label: 'Filmic tone (AgX)', get: () => renderer.toneMapping === THREE.AgXToneMapping, set: (v) => { renderer.toneMapping = v ? THREE.AgXToneMapping : THREE.NeutralToneMapping; } },
      sky: { label: 'HDRI sky (off = fog)', get: () => scene.background !== fogColor, set: (v) => { scene.background = v && assets.background ? assets.background : fogColor; } },
    },
    sliders: {
      fog: { label: 'Mist', min: 0, max: 0.05, step: 0.001, get: () => scene.fog.density, set: (v) => { scene.fog.density = v; } },
      wind: { label: 'Wind', min: 0, max: 3, step: 0.05, get: () => windStrength.value, set: (v) => { windStrength.value = v; } },
      exposure: { label: 'Exposure', min: 0.4, max: 2, step: 0.01, get: () => renderer.toneMappingExposure, set: (v) => { renderer.toneMappingExposure = v; } },
      sat: { label: 'Saturation', min: 0.4, max: 1.4, step: 0.01, get: () => grading.saturation.value, set: (v) => { grading.saturation.value = v; } },
      warmth: { label: 'Warmth', min: -1, max: 1, step: 0.01, get: () => grading.warmth.value, set: (v) => { grading.warmth.value = v; } },
      sun: { label: 'Sun', min: 0, max: 5, step: 0.05, get: () => sun.intensity, set: (v) => { sun.intensity = v; } },
      moss: { label: 'Moss on rocks', min: 0, max: 1, step: 0.01, get: () => mossAmount.value, set: (v) => { mossAmount.value = v; } },
      birds: { label: 'Birdsong', min: 0, max: 1, step: 0.01, get: () => birds.volume, set: (v) => { birds.volume = v; } },
    },
    actionGroups: {
      Quality: Object.fromEntries(['auto', ...Object.keys(QUALITY)].map((k) => [k, {
        label: (k === 'auto' ? 'Auto' : QUALITY[k].label) + ((k === 'auto' ? choice.auto : !choice.auto && k === qName) ? ' ✓' : ''),
        run: () => { localStorage.setItem('fw3:quality', k); localStorage.removeItem('fw3:autoSteps'); if (k === 'auto') resetAutoLearning(); location.reload(); },
      }])),
      Progress: {
        reset: { label: 'Reset progress', confirm: true, run: () => game.resetProgress() },
        found: { label: 'Jump: clue found', run: () => { const h = game.sites.find((q) => game.unlocked(q) && !q.clue.found); if (h) { h.clue.reveal(true); h.pedestal.rise(); game.progress[h.key].clueFound = true; game.save(); if (h.trail) h.trail.enabled = false; } } },
      },
      'Texture set': Object.fromEntries(Object.entries(TEXTURE_SETS).map(([k, v]) => [k, {
        label: k === texSet ? `${v.label} ✓` : v.label,
        run: () => { localStorage.setItem('fw3:textures', k); location.reload(); },
      }])),
    },
  });

  // Auto mode: savings applied in order until the frame rate is smooth.

  const basePixelRatio = renderer.getPixelRatio();
  const ferns = understory.children.filter((m) => m.name === 'ferns');
  const grass = understory.children.filter((m) => m.name === 'grass');
  const auto = choice.auto ? new AutoQuality([
    ...(post.state.ao ? [{ label: 'ambient occlusion off', run: () => post.set('ao', false) }] : []),
    ...(sun.castShadow ? [{ label: 'shadows off', run: () => { sun.castShadow = false; } }] : []),
    ...(post.state.bloom ? [{ label: 'bloom off', run: () => post.set('bloom', false) }] : []),
    { label: 'lower resolution', run: () => renderer.setPixelRatio(basePixelRatio * 0.85) },
    { label: 'fewer grass tufts', run: () => grass.forEach((m) => { m.count = Math.floor(m.count * 0.5); }) },
    { label: 'fewer ferns', run: () => ferns.forEach((m) => { m.count = Math.floor(m.count * 0.6); }) },
    { label: 'lowest resolution', run: () => renderer.setPixelRatio(basePixelRatio * 0.7) },
  ], {
    level: qName,
    onStep: (what) => toast(`Graphics adjusted for smoother play (${what})`),
    onRaise: (to) => toast(`Your computer has room to spare - graphics go up to ${QUALITY[to].label} from the next grove`),
    onRevert: (to) => toast(`Graphics go back to ${QUALITY[to].label} from the next grove, for smoother play`),
  }) : null;

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  const timer = new THREE.Timer();
  timer.connect(document);
  const backend = renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL2';

  let lodTimer = 0;
  function frame(t) {
    timer.update(t);
    const dt = Math.min(timer.getDelta(), 0.05);
    if (freeCam) walker.update(dt); else controller.update(dt);
    game.update(dt);
    gorge?.update(dt, timer.getElapsed());
    mountains?.update(camera);
    flowers?.userData.update(camera);
    auto?.update(dt);
    lodTimer += dt;
    if (lodTimer > 0.25) { lodTimer = 0; trees.updateLod(camera.position); }
    post.render();
    inspector.update(dt, { renderer: backend, quality: `${QUALITY[qName].label}${params.get('opt') ? ` [${params.get('opt')}]` : ''}${choice.auto ? ` (auto, ${auto?.done ?? 0} steps down${auto?.pending ? `, ${QUALITY[auto.pending].label} next grove` : ''})` : ''}`, gpu: choice.gpu.replace(/^ANGLE \(|\)$/g, '').slice(0, 48), textures: texSet, calls: renderer.info.render.drawCalls, tris: renderer.info.render.triangles });
  }
  loadingEl.classList.add('done');
  { const mb = document.querySelector('#topbar [data-act="mode"]'); if (mb) { mb.textContent = GENTLE ? 'Mode: Gentle' : 'Mode: Full'; mb.title = 'Full game or Gentle - each keeps its own progress'; } }
  // first visit: Full game or Gentle? (someone already partway through the full game just carries on)
  if (!modeChosen()) {
    let started = false; try { started = !!localStorage.getItem('forestwitness3:progress:v2'); } catch { /* ignore */ }
    if (started) setMode('full'); else setTimeout(() => showModeCard({ first: true }), 600);
  }
  renderer.setAnimationLoop(frame);

  if (import.meta.env.DEV) window.__fw3 = { THREE, renderer, scene, camera, walker, post, frame, trees, auto, choice, oscar, controller, game, playtest, gorge };
}

start().catch((err) => {
  console.error(err);
  loadingEl.querySelector('p').textContent = `Could not start: ${err.message}`;
});
