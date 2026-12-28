// ForestWitness3 - game mode: the full game, or Gentle (the same forest and clues with small,
// introductory puzzle boards - a warm-up before the full game). Each mode keeps its own save and
// remembers its own grove, so switching never mixes progress. ?mode=gentle (or full) in the address
// picks one directly, handy for sharing a link.
import { GAME_KEY } from '../config.js';

const MODE_KEY = `${GAME_KEY}:mode`;

export const MODE = (() => {
  const q = new URLSearchParams(location.search).get('mode');
  if (q === 'gentle' || q === 'full') { try { localStorage.setItem(MODE_KEY, q); } catch { /* private mode */ } return q; }
  try { return localStorage.getItem(MODE_KEY) === 'gentle' ? 'gentle' : 'full'; } catch { return 'full'; }
})();
export const GENTLE = MODE === 'gentle';

/** Has the player picked a mode yet? (If not, the start card asks.) */
export const modeChosen = () => { try { return localStorage.getItem(MODE_KEY) !== null; } catch { return true; } };

/** Where each mode remembers the grove you're in. */
export const GROVE_KEY = GENTLE ? `${GAME_KEY}:grove:gentle` : `${GAME_KEY}:grove`;

/** Switch mode: remember the choice and reload into that mode's own grove and save. */
export function setMode(m) {
  try { localStorage.setItem(MODE_KEY, m); } catch { /* ignore */ }
  if (m === MODE) return false;
  const url = new URL(location.href);
  url.searchParams.delete('mode'); url.searchParams.delete('grove');
  location.replace(url.toString());
  return true;
}

/**
 * The card that asks which way to play. First time the game opens it appears by itself; the Mode
 * button in the top bar brings it back. onDone runs when it closes without a reload.
 */
export function showModeCard({ first = false, onDone } = {}) {
  document.getElementById('modecard')?.remove();
  const el = document.createElement('div');
  el.id = 'modecard';
  el.innerHTML = `<div class="card">
    <h1>ForestWitness 3</h1>
    <p>${first ? 'Oscar is ready to sniff out the forest\'s secrets. How would you like to play?' : 'Choose how to play. Each way keeps its own progress, so you can switch back at any time.'}</p>
    <div class="choices">
      <button data-mode="full" class="${!first && MODE === 'full' ? 'current' : ''}"><b>Full game</b><span>Thirty Witness-style puzzles that grow to large boards with one answer. For seasoned puzzlers.</span></button>
      <button data-mode="gentle" class="${!first && MODE === 'gentle' ? 'current' : ''}"><b>Gentle</b><span>The same forest and clues, with small boards that introduce each idea step by step. A warm-up for the full game.</span></button>
    </div>
    <p class="small">The ? under each puzzle explains its symbols.${first ? '' : ` You're playing <b>${MODE === 'gentle' ? 'Gentle' : 'the full game'}</b>.`}</p>
    ${first ? '' : '<button class="close">Keep playing</button>'}
  </div>`;
  document.body.appendChild(el);
  const close = () => { el.classList.add('out'); setTimeout(() => el.remove(), 400); onDone?.(); };
  el.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { if (!setMode(b.dataset.mode)) close(); }));
  el.querySelector('.close')?.addEventListener('click', close);
  requestAnimationFrame(() => el.classList.add('in'));
}
