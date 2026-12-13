// @ts-check
// Top-down minimap. Redraws only when the player moved/turned or the scene changed.
import { ctx, walls, obs } from '../engine/ctx.js';
import { roomMetrics } from '../engine/plan.js';

const W = 180, H = 200; // logical size of the drawing; the canvas gets more pixels when it is shown bigger

/**
 * @param {HTMLCanvasElement} canvas
 * @param {(x: number, y: number) => void} [onTap]  a tap on the enlarged map, as a plan point
 */
export function createMinimap(canvas, onTap) {
  const mc = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  /** @type {import('../engine/types.js').Plan} */ let plan;
  let k = 1, u = 1, ox = 6, oy = 6;
  let dirty = true, last = '';
  const phone = () => document.body.classList.contains('touch-mode');

  // On a phone the map is small until tapped: then it grows, shows room names, and a tap on a room walks you there.
  canvas.addEventListener('click', (e) => {
    if (!phone()) return;
    if (!canvas.classList.contains('expanded')) { setExpanded(true); return; }
    const r = canvas.getBoundingClientRect();
    const lx = ((e.clientX - r.left) / r.width) * W, ly = ((e.clientY - r.top) / r.height) * H;
    setExpanded(false);
    onTap?.((lx - ox) / k + plan.bounds.minX, (ly - oy) / k + plan.bounds.minY);
  });
  document.addEventListener('pointerdown', (e) => { if (canvas.classList.contains('expanded') && e.target !== canvas) setExpanded(false); });
  /** @param {boolean} on */
  function setExpanded(on) {
    canvas.classList.toggle('expanded', on);
    dirty = true;
  }

  return {
    canvas,
    /** @param {import('../engine/types.js').Plan} p */
    setPlan(p) {
      plan = p;
      const b = p.bounds;
      const w = b.maxX - b.minX, h = b.maxY - b.minY;
      k = Math.min((W - 12) / w, (H - 12) / h);
      ox = (W - w * k) / 2; // the plan is centred in the canvas, not pinned to its top-left corner
      oy = (H - h * k) / 2;
      u = 1.9 / p.unitCm; // stroke widths were tuned in the original 1.9 cm units
      dirty = true;
    },
    invalidate() {
      dirty = true;
    },
    /** @param {{x: number, y: number, yaw: number, aerial: boolean, currentRoom: number}} st @param {any} plug */
    draw(st, plug) {
      const big = canvas.classList.contains('expanded'), compact = phone();
      const sig = `${st.x.toFixed(1)},${st.y.toFixed(1)},${st.yaw.toFixed(2)},${st.aerial},${st.currentRoom},${big},${compact}`;
      // enough pixels for the size it is shown at (it is sharper when enlarged)
      const res = Math.max(1, Math.ceil((canvas.clientWidth * (window.devicePixelRatio || 1)) / W));
      if (canvas.width !== W * res) { canvas.width = W * res; canvas.height = H * res; dirty = true; }
      if (!dirty && sig === last) return;
      dirty = false;
      last = sig;
      const b = plan.bounds;
      mc.setTransform(res, 0, 0, res, 0, 0);
      mc.clearRect(0, 0, W, H);
      mc.save();
      mc.translate(ox - b.minX * k, oy - b.minY * k);
      mc.scale(k, k);
      mc.fillStyle = 'rgba(255,255,255,0.16)';
      mc.beginPath();
      plan.outline.forEach(([px, py], i) => (i ? mc.lineTo(px, py) : mc.moveTo(px, py)));
      mc.closePath();
      mc.fill();
      const here = compact ? plan.rooms.find((r) => r.id === st.currentRoom)?.polygon : null;
      if (here?.length) { // the room you are in, lit up
        mc.fillStyle = 'rgba(108,194,255,0.28)';
        mc.beginPath();
        here.forEach(([px, py], i) => (i ? mc.lineTo(px, py) : mc.moveTo(px, py)));
        mc.closePath();
        mc.fill();
      }
      if (compact) { // dark edge under the walls so they read on light and dark scenes alike
        mc.strokeStyle = 'rgba(15,15,20,0.6)';
        mc.lineWidth = 11 * u;
        for (const [a, c, d, e] of walls) {
          mc.beginPath();
          mc.moveTo(a, c);
          mc.lineTo(d, e);
          mc.stroke();
        }
      }
      mc.strokeStyle = '#ece9e2';
      mc.lineWidth = (compact ? 9 : 7) * u;
      for (const [a, c, d, e] of walls) {
        mc.beginPath();
        mc.moveTo(a, c);
        mc.lineTo(d, e);
        mc.stroke();
      }
      for (const s of plan.segments) {
        if (s.type !== 'window' && !(s.type === 'wall' && s.bearing)) continue;
        mc.strokeStyle = s.type === 'window' ? '#4aa8ff' : '#ff7a2f';
        mc.lineWidth = (s.type === 'window' ? 5 : 7) * u;
        mc.beginPath();
        mc.moveTo(s.x, s.y);
        mc.lineTo(s.X, s.Y);
        mc.stroke();
      }
      mc.fillStyle = 'rgba(255,255,255,0.3)';
      if (!ctx.empty) {
        for (const [x, y, w, d] of obs) if (w > 0 && d > 0) mc.fillRect(x, y, w, d);
        plug.drawMap?.(mc);
      }
      if (!st.aerial) {
        // field-of-view cone fading out, plus a dot with a white ring on top
        const a = Math.PI / 2 - st.yaw, R = (compact ? 110 : 78) * u, half = compact ? 0.62 : 0.55;
        const g = mc.createRadialGradient(st.x, st.y, 0, st.x, st.y, R);
        g.addColorStop(0, 'rgba(108,194,255,0.85)');
        g.addColorStop(1, 'rgba(108,194,255,0)');
        mc.fillStyle = g;
        mc.beginPath();
        mc.moveTo(st.x, st.y);
        mc.arc(st.x, st.y, R, a - half, a + half);
        mc.closePath();
        mc.fill();
        mc.beginPath();
        mc.arc(st.x, st.y, (compact ? 15 : 10) * u, 0, Math.PI * 2);
        mc.fillStyle = '#4aa8ff';
        mc.fill();
        mc.lineWidth = (compact ? 5 : 4) * u;
        mc.strokeStyle = '#fff';
        mc.stroke();
      }
      mc.restore();
      if (big && compact) { // names, drawn in screen space so they stay the same size whatever the plan scale
        mc.font = '600 8px -apple-system, system-ui, sans-serif';
        mc.textAlign = 'center';
        mc.textBaseline = 'middle';
        mc.lineJoin = 'round';
        for (const r of plan.rooms) {
          const m = roomMetrics(plan, r), c = m?.center ?? [r.spawn.x, r.spawn.y];
          const x = ox + (c[0] - b.minX) * k, y = oy + (c[1] - b.minY) * k;
          mc.lineWidth = 3;
          mc.strokeStyle = 'rgba(15,15,20,0.75)';
          mc.strokeText(r.name, x, y);
          mc.fillStyle = r.id === st.currentRoom ? '#9bd4ff' : '#fff';
          mc.fillText(r.name, x, y);
        }
      }
    },
  };
}
