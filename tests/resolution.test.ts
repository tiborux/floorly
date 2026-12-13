import { describe, it, expect } from 'vitest';
import { AdaptiveResolution } from '../src/app/viewer/resolution';

/** Feeds frames of `ms` each for `seconds`, returning every ratio change as [time, ratio]. */
function run(res: AdaptiveResolution, from: number, seconds: number, ms: number) {
  const changes: [number, number][] = [];
  let t = from;
  for (; t < from + seconds * 1000; t += ms) { const r = res.tick(t); if (r != null) changes.push([Math.round(t), r]); }
  return { changes, t };
}

describe('AdaptiveResolution', () => {
  it('starts moderate and capped by the device', () => {
    expect(new AdaptiveResolution().reset(2, 0)).toBe(1.5);
    expect(new AdaptiveResolution().reset(1.25, 0)).toBe(1.25);
  });

  it('steps down while the frame rate is low, never below 1x', () => {
    const res = new AdaptiveResolution();
    res.reset(2, 0);
    const { changes } = run(res, 0, 20, 25); // 40 fps
    expect(changes.map(([, r]) => r)).toEqual([1.25, 1]);
    expect(res.ratio).toBe(1);
  });

  it('waits for shaders to compile before judging', () => {
    const res = new AdaptiveResolution();
    res.reset(2, 0);
    expect(run(res, 0, 1.4, 25).changes).toEqual([]);
  });

  it('climbs one step at a time, no more than once every 15 s, while the frame rate is healthy', () => {
    const res = new AdaptiveResolution();
    res.reset(2, 0);
    const { changes } = run(res, 0, 40, 14); // ~71 fps
    expect(changes.map(([, r]) => r)).toEqual([1.75, 2]);
    expect(changes[0][0]).toBeGreaterThan(15000);
    expect(changes[1][0] - changes[0][0]).toBeGreaterThan(15000);
  });

  it('retries a higher scale after a quiet spell once the frame rate recovers, and drops again if it does not hold', () => {
    const res = new AdaptiveResolution();
    res.reset(2, 0);
    const slow = run(res, 0, 6, 25); // 40 fps: down to the floor
    expect(slow.changes.map(([, r]) => r)).toEqual([1.25, 1]);
    const fast = run(res, slow.t, 20, 14); // ~71 fps: nothing for 15 s since the last drop, then one step up
    expect(fast.changes.map(([, r]) => r)).toEqual([1.25]);
    expect(fast.changes[0][0] - slow.changes[1][0]).toBeGreaterThan(15000);
    expect(run(res, fast.t, 6, 25).changes.map(([, r]) => r)).toEqual([1]); // 40 fps again
  });

  it('does not mistake a paused loop (hidden tab) for a slow machine', () => {
    const res = new AdaptiveResolution();
    res.reset(2, 0);
    run(res, 0, 3, 14); // healthy
    expect(res.tick(33000)).toBeNull(); // back after 30 s: one huge frame
    expect(res.ratio).toBe(1.5);
    expect(run(res, 33014, 1, 14).changes).toEqual([]); // and it settles again before judging
    expect(res.ratio).toBe(1.5);
    expect(run(res, 34100, 10, 14).changes.every(([, r]) => r > 1.5)).toBe(true); // a healthy machine never steps down
  });

  it('does not move while the tab is hidden', () => {
    const res = new AdaptiveResolution();
    res.reset(2, 0);
    let changed = false;
    for (let t = 0; t < 10000; t += 25) if (res.tick(t, true) != null) changed = true;
    expect(changed).toBe(false);
  });
});
