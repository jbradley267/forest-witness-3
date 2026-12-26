import { solveFast } from '../puzzles/engine.js';
import { G, GROVES as GROVE_DEFS, travelTo } from '../world/groves.js';

/**
 * Playtest panel (like ForestWitness2's "Tools"): jump around the game while testing.
 * Separate from the graphics Inspector (H). Toggle with the Tools button in the top bar or T.
 */
// G1-G5 jump to that grove (a short reload); groves not built yet are greyed out.
const GROVE_COUNT = 5;
const OPEN_KEY = 'forestwitness3:playtest-open';

export function createPlaytest({ game, controller, hud }) {
  const el = document.createElement('div');
  el.id = 'playtest';
  document.body.appendChild(el);
  const toolsBtn = document.querySelector('#topbar [data-act="tools"]');

  let open = localStorage.getItem(OPEN_KEY) === '1';
  const setOpen = (v) => {
    open = v; el.hidden = !v;
    toolsBtn?.classList.toggle('on', v);
    localStorage.setItem(OPEN_KEY, v ? '1' : '0');
    if (v) render();
  };

  const ensureRisen = () => {
    const s = game.site;
    if (s.clue.found && s.pedestal.risen) return;
    s.clue.reveal(true); s.pedestal.rise(true);
    game.progress[s.key].clueFound = true; game.save();
    if (s.trail) s.trail.enabled = false;
  };
  const teleport = (x, z, heading) => {
    if (game.focus) game.leaveFocus();
    controller.moveTarget = null; controller.onArrive = null;
    controller.pos.set(x, 0, z); controller.side = undefined;
    controller.heading = heading; controller.camYaw = heading + Math.PI;
    controller.snapCamera = true;
  };
  const goPedestal = () => {
    const site = game.site, s = site.pedestal.front(1.25), c = site.center();
    teleport(s.x, s.z, Math.atan2(c.x - s.x, c.z - s.z));
  };
  const actions = {
    focus: () => { ensureRisen(); goPedestal(); setTimeout(() => game.enterFocus(game.site), 50); },
    solve: () => {
      ensureRisen();
      const p = game.puzzles[game.current];
      const sol = solveFast(p, 1).first;
      if (!sol) { hud.toast('No solution found?!'); return; }
      if (!game.focus) { goPedestal(); setTimeout(() => { game.enterFocus(game.site); game.board.trace(sol); render(); }, 50); }
      else game.board.trace(sol);
    },
    // solve every remaining puzzle on this stand: all but the last are marked solved at once, the
    // last is traced for real, so the stand-complete moment (and whatever it wakes) plays as normal
    finale: () => { if (game.focus) game.leaveFocus(); game.finale.start(); setOpen(false); },
    stand: () => {
      ensureRisen();
      const site = game.site, solved = game.progress[site.key].solved;
      const left = site.puzzles.map((_, k) => k).filter((k) => !solved[k]);
      if (!left.length) { hud.hint('This stand is already complete.', 2500); return; }
      for (const k of left.slice(0, -1)) solved[k] = true;
      game.save();
      site.pedestal.setLamps(site.puzzles.map((_, k) => !!solved[k]));
      game.showPuzzle(left[left.length - 1]);
      actions.solve();
    },
    clue: () => {
      const site = game.site;
      if (site.trail && !site.clue.found) {                  // trail: start at its beginning
        const p = site.trail.points[0], n = site.trail.points[4];
        site.trail.enabled = true;
        teleport(p.x, p.z, Math.atan2(n.x - p.x, n.z - p.z));
        hud.hint('Start of the scent trail - sniff!', 3000);
        return;
      }
      const c = site.clue.position;
      if (site.kind === 'reflect') {                         // on the south-west bank, facing the middle of the pool
        const t = site.clue.lookAt;
        teleport(c.x, c.z, Math.atan2(t.x - c.x, t.z - c.z));
        return;
      }
      if (site.kind === 'stones') {                          // at the open (south) side of the ring, looking in
        teleport(c.x, c.z + 6.5, Math.PI);
        hud.hint('The journey stones - click one, or sniff beside it.', 3000);
        return;
      }
      if (site.kind === 'view') {                            // a few steps behind the sitting stone
        teleport(c.x - site.clue.fwd.x * 3, c.z - site.clue.fwd.z * 3, site.clue.facing);
        return;
      }
      teleport(c.x + 2.4, c.z + 1.2, Math.atan2(-2.4, -1.2));
    },
    pedestal: () => { ensureRisen(); goPedestal(); },
    reveal: () => { if (game.clue.found) { hud.hint('Clue already found.', 2000); return; } game.discover(game.site); },
    reset: () => { game.progress[game.site.key] = { clueFound: false, solved: [] }; game.save(); location.reload(); },
  };

  function render() {
    if (!open) return;
    const i = game.current, p = game.puzzles[i];
    el.innerHTML = `
      <div class="head"><b>ForestWitness 3 Playtest</b><button data-x="hide">Hide (T)</button></div>
      <div class="row lbl"><span>Grove</span><span>${G.id}: ${G.name}</span></div>
      <div class="grid g5">${Array.from({ length: GROVE_COUNT }, (_, k) => k + 1).map((n) => GROVE_DEFS[n] ? `<button data-g="${n}" class="${n === G.id ? 'sel' : ''}" title="${GROVE_DEFS[n].name}">G${n}</button>` : `<button disabled title="Coming soon">G${n}</button>`).join('')}</div>
      <div class="row lbl"><span>Puzzle</span><span>${p.id}: ${p.name}</span></div>
      <div class="grid g6">${game.puzzles.map((_, k) => `<button data-p="${k}" class="${k === i ? 'sel' : ''} ${game.progress[game.site.key].solved[k] ? 'done' : ''}">P${k + 1}</button>`).join('')}</div>
      <div class="grid g2">
        <button data-a="focus">Focus Board</button><button data-a="solve">Solve Puzzle</button>
        <button data-a="stand" class="wide">Solve Stand</button>
        <button data-a="clue">Go to Clue</button><button data-a="pedestal">Go to Pedestal</button>
        <button data-a="reveal">Reveal Clue</button><button data-a="reset" class="warn">Reset Stand</button>
        ${game.finale ? '<button data-a="finale" class="wide" title="Play the ending (needs no puzzles solved; changes no progress)">Play Finale</button>' : ''}
      </div>`;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return;
    if (b.dataset.x === 'hide') { setOpen(false); return; }
    if (b.dataset.g) { const n = Number(b.dataset.g); if (n !== G.id) { if (game.focus) game.leaveFocus(); travelTo(n, 0); } return; }
    if (b.dataset.p) { ensureRisen(); game.showPuzzle(Number(b.dataset.p)); actions.focus(); render(); return; }
    const a = b.dataset.a;
    if (a === 'reset' && !b.classList.contains('armed')) {
      b.classList.add('armed'); b.textContent = 'Confirm?';
      setTimeout(() => { b.classList.remove('armed'); b.textContent = 'Reset Stand'; }, 3000);
      return;
    }
    actions[a]?.();
    render();
    b.blur();
  });
  toolsBtn?.addEventListener('click', () => setOpen(!open));
  window.addEventListener('keydown', (e) => { if ((e.key === 't' || e.key === 'T') && !e.repeat && !e.target.closest?.('input')) setOpen(!open); });

  setOpen(open);
  return { render, setOpen, actions };
}
