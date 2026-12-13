// @ts-check
// The dwelling picker: a button with the open plan and a popover of cards (mini floor plan, price, surface, rooms…) that
// replaces the browser's plain <select>. The native <select id="plan"> stays in the page, hidden, as the source of truth
// the rest of the app already reads and listens to.
import { allPlans } from '../plans/index.js';
import { isCustom, NEW_PLAN } from '../plans/custom.js';
import { derived, loadFicha } from '../plans/ficha.js';

const nf = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 1, useGrouping: 'always' });
const SVG = 'http://www.w3.org/2000/svg';

/**
 * What is worth seeing at a glance about a dwelling: price, surface, price per m², rooms and the extras that decide a purchase.
 * Agency data (the ficha) wins over what the plan itself can tell.
 * @param {any} json plan JSON
 * @param {import('../plans/ficha.js').Ficha} ficha
 * @returns {{price: string | null, chips: string[]}}
 */
export function describePlan(json, ficha) {
  const num = (/** @type {any} */ v) => (typeof v === 'number' && isFinite(v) ? v : null);
  const chips = [];
  const built = num(ficha.construida), usable = num(ficha.util) ?? num(json.areas?.usable);
  if (built != null) chips.push(`${nf.format(built)} m²`);
  else if (usable != null) chips.push(`${nf.format(usable)} m² útiles`);
  const perM2 = derived(ficha).perM2;
  if (perM2 != null) chips.push(`${nf.format(Math.round(perM2))} €/m²`);
  const beds = num(ficha.habitaciones), baths = num(ficha.banos);
  if (beds != null || baths != null) chips.push([beds != null ? `${beds} dorm.` : '', baths != null ? `${baths} ${baths === 1 ? 'baño' : 'baños'}` : ''].filter(Boolean).join(' · '));
  else if (Array.isArray(json.rooms) && json.rooms.length) chips.push(`${json.rooms.length} estancias`);
  if (ficha.ascensor === 'Sí') chips.push('Ascensor');
  if (ficha.garaje === 'Incluido') chips.push('Garaje');
  const price = num(ficha.precio);
  return { price: price != null ? `${nf.format(price)} €` : null, chips };
}

/** Mini floor plan: the walls drawn to scale over the footprint. */
export function thumbnail(/** @type {any} */ json) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.classList.add('plan-thumb');
  svg.setAttribute('aria-hidden', 'true');
  const pts = /** @type {number[][]} */ (json.outline ?? []);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  if (!pts.length) return svg;
  const minX = Math.min(...xs), minY = Math.min(...ys), w = Math.max(...xs) - minX || 1, h = Math.max(...ys) - minY || 1;
  const pad = Math.max(w, h) * 0.06;
  svg.setAttribute('viewBox', `${minX - pad} ${minY - pad} ${w + 2 * pad} ${h + 2 * pad}`);
  const foot = document.createElementNS(SVG, 'polygon');
  foot.setAttribute('points', pts.map((p) => p.join(',')).join(' '));
  foot.setAttribute('class', 'foot');
  svg.append(foot);
  for (const wall of json.walls ?? []) {
    const line = document.createElementNS(SVG, 'line');
    line.setAttribute('x1', String(wall.from[0])); line.setAttribute('y1', String(wall.from[1]));
    line.setAttribute('x2', String(wall.to[0])); line.setAttribute('y2', String(wall.to[1]));
    line.setAttribute('stroke-width', String(Math.max(wall.thickness ?? 0, Math.max(w, h) * 0.022)));
    svg.append(line);
  }
  return svg;
}

const el = (/** @type {string} */ tag, /** @type {string} */ cls, /** @type {string} */ text = '') => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
};

/**
 * @param {{select: HTMLSelectElement, button: HTMLElement, menu: HTMLElement, actions?: () => {label: string, run: () => void}[]}} o
 * @returns {{refresh: () => void, close: () => void}}
 */
export function createPlanPicker({ select, button, menu, actions = () => [] }) {
  /** @param {string} id */
  const entry = (id) => allPlans().find((p) => p.id === id);

  function renderButton() {
    const p = entry(select.value);
    button.replaceChildren();
    if (!p) return;
    const info = describePlan(p.json, loadFicha(p.id));
    const text = el('span', 'plan-text');
    text.append(el('strong', '', p.title));
    const meta = [info.price, info.chips[0]].filter(Boolean).join(' · ');
    if (meta) text.append(el('small', '', meta));
    const chev = document.createElementNS(SVG, 'svg');
    chev.setAttribute('viewBox', '0 0 24 24');
    chev.classList.add('chev');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', 'm6 9 6 6 6-6');
    chev.append(path);
    button.append(thumbnail(p.json), text, chev);
    button.title = p.title;
  }

  function renderMenu() {
    const current = select.value;
    const cards = allPlans().map((p) => {
      const info = describePlan(p.json, loadFicha(p.id));
      const card = /** @type {HTMLButtonElement} */ (el('button', 'plan-card'));
      card.type = 'button';
      card.dataset.id = p.id;
      card.setAttribute('role', 'option');
      card.setAttribute('aria-selected', String(p.id === current));
      if (p.id === current) card.classList.add('current');
      const body = el('span', 'plan-body');
      const head = el('span', 'plan-head');
      head.append(el('strong', '', p.title));
      if (isCustom(p.id)) head.append(el('em', '', 'Propio'));
      body.append(head);
      if (info.price || info.chips.length) {
        const row = el('span', 'plan-chips');
        if (info.price) row.append(el('b', '', info.price));
        for (const c of info.chips) row.append(el('span', '', c));
        body.append(row);
      } else body.append(el('small', '', 'Sin ficha: añade el precio y los datos del anuncio'));
      card.append(thumbnail(p.json), body);
      return card;
    });
    const add = /** @type {HTMLButtonElement} */ (el('button', 'plan-card plan-new', '＋ Nuevo plano…'));
    add.type = 'button';
    add.dataset.id = NEW_PLAN;
    // on a phone the pill has no room for the restore / delete buttons: they live at the end of the list
    const extra = actions().map((a) => {
      const b = /** @type {HTMLButtonElement} */ (el('button', 'plan-card plan-act', a.label));
      b.type = 'button';
      b.onclick = () => { close(); a.run(); };
      return b;
    });
    menu.replaceChildren(...cards, add, ...extra);
  }

  /** On a desktop the list hangs from the button; on a phone the stylesheet makes it span the top bar. */
  const place = () => {
    const pill = /** @type {HTMLElement} */ (button.closest('.select-pill'));
    menu.style.left = pill.offsetLeft + 'px';
    menu.style.top = pill.offsetTop + pill.offsetHeight + 8 + 'px';
  };
  const open = () => { renderMenu(); place(); menu.hidden = false; button.setAttribute('aria-expanded', 'true'); /** @type {HTMLElement | null} */ (menu.querySelector('.current') ?? menu.querySelector('.plan-card'))?.focus(); };
  const close = () => { menu.hidden = true; button.setAttribute('aria-expanded', 'false'); };

  button.addEventListener('click', () => (menu.hidden ? open() : close()));
  menu.addEventListener('click', (e) => {
    const card = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (e.target).closest('.plan-card'));
    if (!card || card.classList.contains('plan-act')) return;
    close();
    button.focus();
    if (card.dataset.id !== select.value || card.dataset.id === NEW_PLAN) {
      select.value = /** @type {string} */ (card.dataset.id);
      select.dispatchEvent(new Event('change'));
    }
  });
  menu.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const cards = [...menu.querySelectorAll('.plan-card')];
    const i = cards.indexOf(/** @type {Element} */ (document.activeElement));
    const next = cards[(i + (e.key === 'ArrowDown' ? 1 : -1) + cards.length) % cards.length];
    /** @type {HTMLElement} */ (next).focus();
    e.preventDefault();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !menu.hidden) { close(); button.focus(); } });
  document.addEventListener('pointerdown', (e) => {
    const t = /** @type {Node} */ (e.target);
    if (!menu.hidden && !menu.contains(t) && !button.contains(t)) close();
  });
  // the fichas are edited elsewhere: keep the button's price in step
  document.addEventListener('ficha-changed', renderButton);

  return { refresh: () => { renderButton(); if (!menu.hidden) renderMenu(); }, close };
}
