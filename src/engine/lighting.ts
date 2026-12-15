// Daylight (hemisphere + sun + window spots) and artificial lamps, driven by plan.lighting.
import * as T from 'three';
import type { Plan } from '../types';
import type { LampConfig, WindowLightConfig } from '../types/lighting';
import { scene, P, S } from './ctx';
import { glow } from './materials';
import { pointInPolygon } from './plan';

/** Every light is paid for by every pixel of every surface, and a shader holds only so many: past these the GPU gives up. */
export const MAX_AUTO_LAMPS = 12, MAX_AUTO_WINDOWS = 12;

/** Fallback lighting for plans that do not define their own: a spot per window and a lamp per room (the biggest rooms, within the limits). */
export function autoLighting(plan: Plan) {
  const windows: WindowLightConfig[] = [], lamps: LampConfig[] = [];
  for (const s of plan.segments) {
    if (s.type !== 'window') continue;
    const mx = (s.x + s.X) / 2, my = (s.y + s.Y) / 2, L = Math.hypot(s.X - s.x, s.Y - s.y);
    let nx = -(s.Y - s.y) / L, ny = (s.X - s.x) / L;
    if (!pointInPolygon(mx + nx * 15, my + ny * 15, plan.outline)) { nx = -nx; ny = -ny; }
    if (windows.length >= MAX_AUTO_WINDOWS) break;
    windows.push({ x: mx, y: my, z: 1.98, to: [mx + nx * 150, my + ny * 150, 0.65], power: 12, distance: 4.7 });
  }
  const span = (r: { polygon?: number[][] }) => { const xs = r.polygon!.map((p) => p[0]), ys = r.polygon!.map((p) => p[1]); return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys)); };
  const rooms = plan.rooms.filter((r) => r.polygon).sort((a, b) => span(b) - span(a)).slice(0, MAX_AUTO_LAMPS);
  for (const r of rooms) {
    const xs = r.polygon!.map((p) => p[0]), ys = r.polygon!.map((p) => p[1]);
    lamps.push({
      x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2,
      z: 2.22, color: '#ffdfb4', power: 5, distance: 3.7,
    });
  }
  return { windows, lamps };
}

export function createLighting(plan: Plan) {
  const cfg = plan.lighting ?? {};
  const auto: { windows?: WindowLightConfig[]; lamps?: LampConfig[] } = cfg.windows || cfg.lamps ? {} : autoLighting(plan);
  const b = plan.bounds, c = plan.overview.center;
  const hemiCfg = cfg.hemi ?? { day: 0.72, night: 0.18 };
  const sunCfg: { intensity: number; shadowExtent: number; position: [number, number, number]; target: [number, number, number] } = {
    intensity: 1.45, shadowExtent: Math.max(10, Math.max(b.maxX - b.minX, b.maxY - b.minY) * S * 0.9),
    position: [c[0] * S - 11, 8, c[1] * S - 1.6], target: [c[0] * S, 0, c[1] * S], ...cfg.sun,
  };

  const hemi = new T.HemisphereLight('#e8eff7', '#b5a28d', hemiCfg.day);
  const sun = new T.DirectionalLight('#fff0d9', sunCfg.intensity);
  sun.position.set(...sunCfg.position);
  sun.target.position.set(...sunCfg.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const e = sunCfg.shadowExtent;
  Object.assign(sun.shadow.camera, { left: -e, right: e, top: e, bottom: -e, near: 0.1, far: 30 });
  sun.shadow.normalBias = 0.018;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 4;
  scene.add(hemi, sun, sun.target);

  const lamps: [T.PointLight, number][] = [];
  const daylights: [T.SpotLight, number][] = [];
  const lampConfigs: LampConfig[] = cfg.lamps ?? auto.lamps ?? [];
  for (const l of lampConfigs) {
    const p = new T.PointLight(l.color ?? '#ffdfb4', 0, l.distance, 2);
    p.position.copy(P(l.x, l.y, l.z));
    p.castShadow = !!l.shadow;
    if (l.shadow) { p.shadow.mapSize.set(512, 512); p.shadow.bias = -0.001; p.shadow.normalBias = 0.015; p.shadow.radius = 3; }
    scene.add(p);
    lamps.push([p, l.power]);
  }
  const windowConfigs: WindowLightConfig[] = cfg.windows ?? auto.windows ?? [];
  for (const w of windowConfigs) {
    const s = new T.SpotLight('#e3edff', w.power, w.distance, Math.PI * 0.32, 0.8, 2);
    s.position.copy(P(w.x, w.y, w.z));
    s.target.position.copy(P(...w.to));
    s.castShadow = !!w.shadow;
    if (w.shadow) { s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0003; s.shadow.normalBias = 0.02; s.shadow.radius = 4; }
    scene.add(s, s.target);
    daylights.push([s, w.power]);
  }
  let bounce: T.PointLight | null = null;
  if (cfg.bounce) {
    bounce = new T.PointLight(cfg.bounce.color, cfg.bounce.intensity, cfg.bounce.distance, 2);
    bounce.position.copy(P(cfg.bounce.x, cfg.bounce.y, cfg.bounce.z));
    scene.add(bounce);
  }

  return {
    sun,
    update(night: boolean, lampsOn: boolean) {
      hemi.intensity = night ? hemiCfg.night : hemiCfg.day;
      sun.intensity = night ? 0 : sunCfg.intensity;
      if (bounce) bounce.intensity = night ? cfg.bounce.nightIntensity : cfg.bounce.intensity;
      for (const [l, v] of daylights) l.intensity = night ? 0 : v;
      for (const [l, v] of lamps) l.intensity = lampsOn ? v : 0;
      glow.emissiveIntensity = lampsOn ? 0.48 : 0;
      (scene.background as T.Color).set(night ? '#263040' : '#c7d7de');
      scene.environmentIntensity = night ? 0.12 : 0.28;
    },
  };
}
