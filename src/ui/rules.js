// ForestWitness3 - the "?" on the puzzle board: a card explaining the symbol each stand introduces,
// with small drawings of the symbols in the board's own colours. Quiet and optional, for players who
// want a nudge; nothing about a particular puzzle's answer is given away.

const svg = (body, w = 46, h = 46) =>
  `<svg viewBox="0 0 46 46" width="${w}" height="${h}" aria-hidden="true"><rect x="1" y="1" width="44" height="44" rx="5" fill="#b8cdb0"/>${body}</svg>`;

const ICONS = {
  squares: svg('<rect x="7" y="13" width="13" height="13" rx="3" fill="#4a7fb5"/><rect x="26" y="20" width="13" height="13" rx="3" fill="#f4f2ea" stroke="#16200f" stroke-width="0.8"/>'),
  stars: svg('<g fill="#e67e22"><path d="M15 9 l2.6 5.4 5.9 .9 -4.3 4.1 1 5.9 -5.2 -2.8 -5.2 2.8 1 -5.9 -4.3 -4.1 5.9 -.9z"/><path d="M31 21 l2.6 5.4 5.9 .9 -4.3 4.1 1 5.9 -5.2 -2.8 -5.2 2.8 1 -5.9 -4.3 -4.1 5.9 -.9z"/></g>'),
  dots: svg('<path d="M5 23 H41" stroke="#16200f" stroke-width="5" stroke-linecap="round"/><polygon points="23,16.5 28.6,19.75 28.6,26.25 23,29.5 17.4,26.25 17.4,19.75" fill="#ffcf3f" stroke="#1b1306" stroke-width="1"/>'),
  broken: svg('<path d="M5 23 H18 M28 23 H41" stroke="#16200f" stroke-width="5" stroke-linecap="round"/>'),
  shapes: svg('<g fill="#e8862a"><rect x="12" y="8" width="8" height="8"/><rect x="12" y="17" width="8" height="8"/><rect x="12" y="26" width="8" height="8"/><rect x="21" y="26" width="8" height="8"/></g>') +
    ' ' + svg('<g fill="#e8862a" transform="rotate(20 23 23)"><rect x="12" y="8" width="8" height="8"/><rect x="12" y="17" width="8" height="8"/><rect x="12" y="26" width="8" height="8"/><rect x="21" y="26" width="8" height="8"/></g>'),
  triangles: svg('<g fill="#e8862a"><polygon points="11,28 16,19 21,28"/><polygon points="25,28 30,19 35,28"/></g><rect x="6" y="11" width="34" height="23" fill="none" stroke="#fbf1cf" stroke-width="3" stroke-dasharray="57 200" stroke-dashoffset="0"/>'),
  symmetry: svg('<path d="M23 4 V42" stroke="#7f9a76" stroke-width="1" stroke-dasharray="2 3"/><path d="M19 40 V28 H8 V8" fill="none" stroke="#fbf1cf" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M27 40 V28 H38 V8" fill="none" stroke="#8fd3e8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>'),
  eraser: svg('<path d="M23 23 V36 M23 23 L12 15 M23 23 L34 15" stroke="#f4f1e6" stroke-width="4.5" stroke-linecap="round"/>'),
};

const OLD = {
  squares: 'Squares: the line must separate squares of different colours.',
  stars: 'Stars: each star must share its area with exactly one other symbol of its colour.',
  dots: 'Dots: the line must pass through every dot.',
  broken: 'Broken edges: the line cannot cross a gap.',
  shapes: 'Shapes: the shapes in an area must exactly fill it.',
  triangles: 'Triangles: the line runs along that many sides of the cell.',
  symmetry: 'Twin line: a mirrored blue line follows yours; the two may never meet.',
};

const CARDS = {
  s1: { title: 'Stand 1 - the forest\'s first rules', items: [
    ['squares', 'Squares', 'The line divides the board into areas. Squares of different colours must end up in different areas.'],
    ['stars', 'Stars', 'Each star must share its area with exactly one other symbol of the same colour - no more, no fewer.'],
    ['dots', 'Dots', 'The line must pass through every yellow dot.'],
    ['broken', 'Broken edges', 'Where a path has a gap, the line cannot cross it.'],
  ], recap: [] },
  s2: { title: 'Stand 2 - shape blocks', items: [
    ['shapes', 'Shapes', 'The area a shape sits in must be covered exactly by the shapes inside it - no cell left over, none short. Upright shapes keep their orientation; tilted shapes may be turned.'],
  ], recap: ['squares', 'stars', 'dots', 'broken'] },
  s3: { title: 'Stand 3 - triangles', items: [
    ['triangles', 'Triangles', 'The line must run along exactly as many sides of the triangle\'s cell as there are triangles: one, two or three.'],
  ], recap: ['squares', 'stars', 'shapes'] },
  s4: { title: 'Stand 4 - symmetry', items: [
    ['symmetry', 'The twin line', 'A pale-blue twin line mirrors yours left to right, from the second start to the second exit. The two lines may never touch, and every symbol counts both lines.'],
  ], recap: ['triangles', 'stars'] },
  s5: { title: 'Stand 5 - erasers', items: [
    ['eraser', 'The eraser', 'A white Y cancels exactly one broken rule in its area - one symbol that would otherwise be wrong. It must have something to cancel, so it can\'t sit in an area that is already correct.'],
  ], recap: ['squares', 'stars', 'triangles', 'shapes', 'symmetry'] },
};

export function createRules(overlay, getKey) {
  const bar = overlay.querySelector('.bar');
  const btn = document.createElement('button');
  btn.className = 'rules-btn'; btn.textContent = '?'; btn.title = 'How this stand\'s symbols work';
  bar.prepend(btn);
  const card = document.createElement('div');
  card.id = 'rules'; card.hidden = true;
  document.body.appendChild(card);

  const show = () => {
    const c = CARDS[getKey()]; if (!c) return;
    card.innerHTML = `<div class="rules-head"><h2>${c.title}</h2><button class="rules-close" aria-label="Close">&times;</button></div>` +
      c.items.map(([k, name, text]) => `<div class="rules-item"><div class="rules-icon">${ICONS[k]}</div><div><b>${name}</b><p>${text}</p></div></div>`).join('') +
      (c.recap.length ? `<div class="rules-recap"><b>Still in play</b>${c.recap.map((k) => `<p>${OLD[k]}</p>`).join('')}</div>` : '') +
      '<p class="rules-foot">Start at Oscar\'s face and trace to the exit. Right-click to cancel a line.</p>';
    card.hidden = false;
    card.querySelector('.rules-close').addEventListener('click', hide);
  };
  const hide = () => { card.hidden = true; };
  btn.addEventListener('click', (e) => { e.stopPropagation(); if (card.hidden) show(); else hide(); });
  window.addEventListener('keydown', (e) => { if (e.code === 'Escape' && !card.hidden) { hide(); e.stopPropagation(); } }, true);
  // close it whenever the board goes away
  new MutationObserver(() => { if (overlay.hidden) hide(); }).observe(overlay, { attributes: true, attributeFilter: ['hidden'] });
  return { show, hide };
}
