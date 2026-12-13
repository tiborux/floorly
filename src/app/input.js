// @ts-check
// Keyboard, on-screen arrow pad, pointer look and wheel zoom. Mutates `viewer.st` / `viewer.keys`.
import * as T from 'three';

/** @param {import('./viewer.js').Viewer} viewer */
export function attachInput(viewer) {
  const { keys, st } = viewer;

  window.addEventListener('keydown', (e) => {
    const tag = /** @type {HTMLElement} */ (e.target).tagName;
    if (tag === 'SELECT' || tag === 'INPUT') return;
    keys.add(e.key.toLowerCase());
    if (e.key.startsWith('Arrow')) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());
  document.querySelectorAll('[data-k]').forEach((b) => {
    const btn = /** @type {HTMLElement} */ (b);
    btn.onpointerdown = (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      keys.add(btn.dataset.k);
    };
    btn.onpointerup = btn.onpointercancel = btn.onlostpointercapture = () => keys.delete(btn.dataset.k);
  });

  /** @type {number[] | null} */
  let drag = null;
  const canvas = viewer.renderer.domElement;
  /** Fingers on the canvas; two of them in the aerial view zoom (the on-screen sticks are hidden there). */
  const fingers = new Map();
  const spread = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; };
  let pinch = 0;
  canvas.onpointerdown = (e) => {
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (st.aerial && fingers.size === 2) { drag = null; pinch = spread(); return; }
    if (drag) return;
    drag = [e.clientX, e.clientY, e.pointerId];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (st.aerial && fingers.size === 2 && pinch) {
      const now = spread(), { min, max } = viewer.plan.overview;
      st.dist = T.MathUtils.clamp((st.dist * pinch) / now, min, max);
      pinch = now;
      return;
    }
    if (!drag || drag[2] !== e.pointerId) return;
    const dx = e.clientX - drag[0], dy = e.clientY - drag[1];
    if (st.aerial) st.orbit += dx * 0.008;
    else {
      st.yaw -= dx * 0.005;
      st.pitch = T.MathUtils.clamp(st.pitch - dy * 0.005, -1.1, 1.1);
    }
    drag = [e.clientX, e.clientY, e.pointerId];
  };
  canvas.onpointerup = canvas.onpointercancel = canvas.onlostpointercapture = (e) => {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = 0;
    if (drag && drag[2] === e.pointerId) drag = null;
  };
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (!st.aerial) return;
      e.preventDefault();
      const { min, max } = viewer.plan.overview;
      st.dist = T.MathUtils.clamp(st.dist + e.deltaY * 0.012, min, max);
    },
    { passive: false },
  );
}
