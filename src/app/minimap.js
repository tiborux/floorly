// @ts-check
// Top-down minimap. Redraws only when the player moved/turned or the scene changed.
import { ctx, walls, obs } from '../engine/ctx.js';

/** @param {HTMLCanvasElement} canvas */
export function createMinimap(canvas) {
  const mc = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
  /** @type {import('../engine/types.js').Plan} */ let plan;
  let k = 1, u = 1, ox = 6, oy = 6;
  let dirty = true, last = '';

  return {
    canvas,
    /** @param {import('../engine/types.js').Plan} p */
    setPlan(p) {
      plan = p;
      const b = p.bounds;
      const w = b.maxX - b.minX, h = b.maxY - b.minY;
      k = Math.min(168 / w, 188 / h);
      ox = (180 - w * k) / 2; // the plan is centred in the canvas, not pinned to its top-left corner
      oy = (200 - h * k) / 2;
      u = 1.9 / p.unitCm; // stroke widths were tuned in the original 1.9 cm units
      dirty = true;
    },
    invalidate() {
      dirty = true;
    },
    /** @param {{x: number, y: number, yaw: number, aerial: boolean}} st @param {any} plug */
    draw(st, plug) {
      const sig = `${st.x.toFixed(1)},${st.y.toFixed(1)},${st.yaw.toFixed(2)},${st.aerial}`;
      if (!dirty && sig === last) return;
      dirty = false;
      last = sig;
      const b = plan.bounds;
      mc.clearRect(0, 0, 180, 200);
      mc.save();
      mc.translate(ox - b.minX * k, oy - b.minY * k);
      mc.scale(k, k);
      mc.fillStyle = 'rgba(255,255,255,0.16)';
      mc.beginPath();
      plan.outline.forEach(([px, py], i) => (i ? mc.lineTo(px, py) : mc.moveTo(px, py)));
      mc.closePath();
      mc.fill();
      mc.strokeStyle = '#ece9e2';
      mc.lineWidth = 7 * u;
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
        const a = Math.PI / 2 - st.yaw, R = 78 * u, half = 0.55;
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
        mc.arc(st.x, st.y, 10 * u, 0, Math.PI * 2);
        mc.fillStyle = '#4aa8ff';
        mc.fill();
        mc.lineWidth = 4 * u;
        mc.strokeStyle = '#fff';
        mc.stroke();
      }
      mc.restore();
    },
  };
}
