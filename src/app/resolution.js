// @ts-check
// Dynamic resolution: when the frame rate sags, render fewer pixels (down to 1x) and keep the UI sharp; every 15 s without
// trouble it tries one step higher again. Pure logic (no DOM, no renderer) so it can be tested with fake timestamps.

const STEP = 0.25;
const WINDOW_MS = 500; // frame rate is averaged over this long
const SETTLE_MS = 1500; // after a change (or at start, while shaders compile) wait before judging again
const RETRY_MS = 15000; // without drops for this long, try one step higher
const STALL_MS = 2000; // a window this long means the loop was paused (hidden tab…), not that the machine is slow

export class AdaptiveResolution {
  /** Current render scale (pixel ratio). */
  ratio = 1;
  #max = 1;
  #ceil = 1;
  #at = 0;
  #drop = 0;
  #frames = 0;
  #since = 0;

  /** Starts over for a device that can go up to `max`; begins moderate and climbs if the machine copes. Returns the ratio to use. */
  reset(/** @type {number} */ max, /** @type {number} */ now) {
    this.#max = max;
    this.ratio = this.#ceil = Math.min(max, 1.5);
    this.#at = now + SETTLE_MS;
    this.#frames = 0;
    this.#since = now;
    return this.ratio;
  }

  /** Call once per frame. Returns the new ratio when it changed, otherwise null. */
  tick(/** @type {number} */ now, hidden = false) {
    this.#frames++;
    const elapsed = now - this.#since;
    if (elapsed < WINDOW_MS) return null;
    const fps = 1000 / (elapsed / this.#frames);
    this.#frames = 0;
    this.#since = now;
    if (elapsed > STALL_MS || hidden) {
      this.#at = now; // measure again from scratch, after a settle period
      return null;
    }
    return this.#adapt(fps, now);
  }

  #adapt(/** @type {number} */ fps, /** @type {number} */ now) {
    if (now - this.#at < SETTLE_MS) return null;
    const min = Math.min(1, this.#max);
    let next = this.ratio;
    if (fps < 54 && this.ratio > min) {
      next = Math.max(min, this.ratio - STEP);
      this.#ceil = next;
      this.#drop = now;
    } else if (fps >= 57 && this.ratio < this.#max && now - this.#drop > RETRY_MS) {
      this.#ceil = Math.min(this.#max, this.#ceil + STEP);
      next = this.#ceil;
      this.#drop = now; // the retry counts as a new attempt
    }
    this.#at = now;
    if (next === this.ratio) return null;
    this.ratio = next;
    return next;
  }
}
