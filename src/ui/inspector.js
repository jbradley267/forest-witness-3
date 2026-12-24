/**
 * Hidden-by-default dev panel (H or backtick key): effect toggles, sliders, quality, live stats.
 */
export class Inspector {
  constructor({ toggles, sliders, actionGroups }) {
    this.el = document.getElementById('inspector');
    const t = Object.entries(toggles).map(([k, v]) =>
      `<label><input type="checkbox" data-t="${k}" ${v.get() ? 'checked' : ''}> ${v.label}</label>`).join('');
    const s = Object.entries(sliders).map(([k, v]) =>
      `<label>${v.label}<input type="range" data-s="${k}" min="${v.min}" max="${v.max}" step="${v.step}" value="${v.get()}"></label>`).join('');
    const actions = {};
    const a = Object.entries(actionGroups).map(([group, items]) => `<h3>${group}</h3>` + Object.entries(items).map(([k, v]) => {
      const id = `${group}:${k}`; actions[id] = v;
      return `<button data-a="${id}">${v.label}</button>`;
    }).join('')).join('');
    this.el.innerHTML = `<b>Inspector</b><h3>Effects</h3>${t}<h3>Tuning</h3>${s}${a}<h3>Stats</h3><pre></pre>`;
    this.stats = this.el.querySelector('pre');
    this.el.addEventListener('change', (e) => {
      const k = e.target.dataset.t; if (k) toggles[k].set(e.target.checked);
    });
    this.el.addEventListener('input', (e) => {
      const k = e.target.dataset.s; if (k) sliders[k].set(parseFloat(e.target.value));
    });
    this.el.addEventListener('click', (e) => {
      const k = e.target.dataset?.a; if (!k) return;
      const act = actions[k], btn = e.target;
      if (act.confirm && !btn.classList.contains('armed')) {        // two-click safety: Restart -> Confirm?
        btn.classList.add('armed'); btn.textContent = 'Confirm?';
        setTimeout(() => { btn.classList.remove('armed'); btn.textContent = act.label; }, 3000);
        return;
      }
      act.run();
    });
    // H (as in ForestWitness2) or backtick toggles the panel.
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '`' || e.key === 'h' || e.key === 'H') this.el.hidden = !this.el.hidden;
    });
    this.acc = 0; this.frames = 0;
  }

  update(dt, info) {
    this.acc += dt; this.frames++;
    if (this.el.hidden || this.acc < 0.5) return;
    const fps = Math.round(this.frames / this.acc);
    const ms = ((this.acc / this.frames) * 1000).toFixed(1);
    this.acc = 0; this.frames = 0;
    this.stats.textContent = Object.entries({ fps, 'frame ms': ms, ...info }).map(([k, v]) => `${k}: ${v}`).join('\n');
  }
}
