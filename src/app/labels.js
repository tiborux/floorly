// @ts-check
// Room labels for the aerial view: name, area and interior cotas, projected from the room centres every frame.
import * as T from 'three';
import { P } from '../engine/ctx.js';
import { roomMetrics } from '../engine/plan.js';

/** @param {number} n @param {number} [d] */
const fmt = (n, d = 1) => n.toFixed(d).replace('.', ',');

/**
 * @param {HTMLElement} container
 * @param {T.Camera} camera
 */
export function createRoomLabels(container, camera) {
  /** @type {{el: HTMLElement, pos: T.Vector3}[]} */
  let items = [];
  const v = new T.Vector3();
  /** @type {((id: number | string, name: string) => void) | null} */
  let onRename = null;
  /** @type {((id: number | string) => void) | null} */
  let onStart = null;

  // In rename mode (container.editing) a click turns the label into a text field.
  container.addEventListener('click', (e) => {
    const target = /** @type {HTMLElement} */ (e.target);
    const el = /** @type {HTMLElement | null} */ (target.closest('.room-label'));
    if (!el || !container.classList.contains('editing') || el.querySelector('input')) return;
    if (document.body.classList.contains('touch-mode') && !el.classList.contains('open')) { // a phone: first tap only opens the label
      container.querySelectorAll('.room-label.open').forEach((o) => o.classList.remove('open'));
      el.classList.add('open');
      return;
    }
    if (target.closest('.entry-btn')) { onStart?.(el.dataset.room ?? ''); return; } // "make this the entrance
    const id = el.dataset.room ?? '';
    const input = Object.assign(document.createElement('input'), { type: 'text', value: el.dataset.name ?? '', maxLength: 40 });
    el.replaceChildren(input);
    input.focus();
    input.select();
    let done = false;
    const finish = (/** @type {boolean} */ save) => {
      if (done) return;
      done = true;
      const name = input.value.trim();
      if (save && name && name !== el.dataset.name) onRename?.(id, name);
      else onRename?.(id, el.dataset.name ?? ''); // unchanged: the editor just redraws the labels
    };
    input.addEventListener('keydown', (k) => { k.stopPropagation(); if (k.key === 'Enter') finish(true); else if (k.key === 'Escape') finish(false); });
    input.addEventListener('blur', () => finish(true));
  });

  return {
    /** @param {(id: number | string, name: string) => void} fn */
    setRenameHandler(fn) { onRename = fn; },
    /** @param {(id: number | string) => void} fn */
    setStartHandler(fn) { onStart = fn; },
    /** @param {boolean} on */
    setEditing(on) {
      container.classList.toggle('editing', on);
      container.querySelectorAll('.room-label.open').forEach((o) => o.classList.remove('open'));
    },
    /** Hides the name tags while furniture is being placed (they cover the plan and swallow clicks). */
    /** @param {boolean} on */
    setFurnishing(on) { container.classList.toggle('furnishing', on); },
    /** @param {import('../engine/types.js').Plan} plan */
    setPlan(plan) {
      container.replaceChildren();
      items = [];
      for (const room of plan.rooms) {
        const m = roomMetrics(plan, room);
        if (!m) continue;
        const el = document.createElement('div');
        el.className = 'room-label';
        el.dataset.room = String(room.id);
        el.dataset.name = room.name;
        const small = m.area < 2.6; // too little space for a name and cotas
        const narrow = !small && !!m.size && Math.min(...m.size) < 1.2; // corridors: name and area share one line to stay short
        const areaText = `${m.area.toLocaleString('es-ES', { maximumFractionDigits: 2 })} m²`;
        if (small) el.classList.add('compact'); // tiny rooms keep their name, in a smaller label
        if (!narrow) el.append(Object.assign(document.createElement('b'), { textContent: room.name }));
        el.append(Object.assign(document.createElement('span'), { className: 'area', textContent: narrow ? `${room.name} · ${areaText}` : areaText }));
        if (!small && m.size) el.append(Object.assign(document.createElement('i'), { textContent: `${fmt(m.size[0], 2)} × ${fmt(m.size[1], 2)} m` }));
        if (room.id === plan.startRoom) {
          el.classList.add('is-entry');
          el.append(Object.assign(document.createElement('u'), { textContent: 'Entrada' }));
        } else {
          el.append(Object.assign(document.createElement('button'), { type: 'button', className: 'entry-btn', textContent: 'Hacer entrada', title: 'El personaje empezará aquí' }));
        }
        container.append(el);
        items.push({ el, pos: P(m.center[0], m.center[1], 0.05) });
      }
    },
    /** @param {boolean} show */
    update(show) {
      container.hidden = !show;
      if (!show) return;
      const w = container.clientWidth, h = container.clientHeight;
      for (const { el, pos } of items) {
        v.copy(pos).project(camera);
        const visible = v.z < 1;
        el.style.display = visible ? '' : 'none';
        el.style.transform = `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -50%)`;
      }
    },
  };
}
