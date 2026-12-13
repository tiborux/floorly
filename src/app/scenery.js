// @ts-check
// What you see through the windows: a sky dome, the ground, neighbouring buildings (lit windows at night) and trees.
// It lives outside the plan's own groups, so it never touches collisions, merged meshes or the plan regression tests.
import * as T from 'three';
import { scene, S } from '../engine/ctx.js';

const GROUND = -3.3; // metres below the floor of the flat
const SKY = {
  day: { top: '#7fa8cf', horizon: '#dfeaf0' },
  night: { top: '#0b111c', horizon: '#26324a' },
};

/** @type {T.Group | null} */
let group = null;
/** @type {T.ShaderMaterial | null} */
let skyMat = null;
/** @type {T.MeshStandardMaterial[]} */
let tinted = [];
let key = '';

/** Small seeded generator so each plan always gets the same neighbourhood. */
function seeded(/** @type {string} */ text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One tile = 4x4 windows: a colour map (wall + glass) and an emissive map (a random few lit). */
function facadeTextures(/** @type {() => number} */ rand) {
  const N = 4, cell = 64, size = N * cell;
  const color = document.createElement('canvas'), emit = document.createElement('canvas');
  color.width = color.height = emit.width = emit.height = size;
  const c = /** @type {CanvasRenderingContext2D} */ (color.getContext('2d')), e = /** @type {CanvasRenderingContext2D} */ (emit.getContext('2d'));
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, size, size);
  e.fillStyle = '#000';
  e.fillRect(0, 0, size, size);
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++) {
      const x = i * cell + 14, y = j * cell + 10, w = 36, h = 42;
      c.fillStyle = '#5b6f80';
      c.fillRect(x, y, w, h);
      c.fillStyle = '#7e93a3';
      c.fillRect(x, y, w, 8);
      c.fillStyle = '#dcdcdc'; // frame
      c.fillRect(x + w / 2 - 1, y, 2, h);
      if (rand() < 0.35) {
        e.fillStyle = rand() < 0.5 ? '#ffd9a0' : '#fff0cf';
        e.fillRect(x, y, w, h);
      }
    }
  const make = (/** @type {HTMLCanvasElement} */ cv, /** @type {boolean} */ srgb) => {
    const t = new T.CanvasTexture(cv);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
    t.anisotropy = 4;
    t.generateMipmaps = true;
    return t;
  };
  return { map: make(color, true), emissiveMap: make(emit, true), N };
}

/** Scales the box UVs so every facade shows windows of the same real size, whatever the building. */
function facadeUV(/** @type {T.BufferGeometry} */ geo, /** @type {number} */ w, /** @type {number} */ d, /** @type {number} */ h) {
  const uv = geo.attributes.uv, perWindowX = 3.4, perWindowY = 3.1, N = 4;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z (4 vertices each)
  const faces = [
    [d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h],
  ];
  faces.forEach(([fw, fh], f) => {
    for (let i = 0; i < 4; i++) {
      const k = f * 4 + i;
      uv.setXY(k, (uv.getX(k) * fw) / perWindowX / N, (uv.getY(k) * fh) / perWindowY / N);
    }
  });
}

function skyDome() {
  skyMat = new T.ShaderMaterial({
    side: T.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: new T.Color(SKY.day.top) }, horizon: { value: new T.Color(SKY.day.horizon) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying float h; void main(){ float t = smoothstep(-0.05, 0.75, h); gl_FragColor = vec4(mix(horizon, top, t), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}',
  });
  const dome = new T.Mesh(new T.SphereGeometry(260, 32, 16), skyMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  return dome;
}

/** Rebuilds the surroundings around a plan (a no-op when the footprint did not change). */
export function setScenery(/** @type {import('../engine/types.js').Plan} */ plan, /** @type {string | number} */ id, /** @type {boolean} */ visible, /** @type {boolean} */ night) {
  const b = plan.bounds, k = `${id}|${b.minX}|${b.maxX}|${b.minY}|${b.maxY}|${S}`;
  if (group && k === key) {
    if (group.parent !== scene) scene.add(group); // clearScene() empties the scene on every rebuild
    showScenery(visible);
    setSceneryNight(night);
    return;
  }
  key = k;
  if (group) {
    scene.remove(group);
    group.traverse((o) => {
      const m = /** @type {T.Mesh} */ (o);
      if (m.geometry) m.geometry.dispose();
      const mat = /** @type {any} */ (m.material);
      if (mat) for (const x of /** @type {any[]} */ ([]).concat(mat)) { x.map?.dispose(); x.emissiveMap?.dispose(); x.dispose(); }
    });
  }
  const rand = seeded(String(id)), cx = ((b.minX + b.maxX) / 2) * S, cz = ((b.minY + b.maxY) / 2) * S;
  const half = Math.hypot(b.maxX - b.minX, b.maxY - b.minY) * S * 0.5;
  group = new T.Group();
  tinted = [];
  group.add(skyDome());
  group.children[0].position.set(cx, 0, cz);

  const ground = new T.Mesh(new T.CircleGeometry(250, 48), new T.MeshStandardMaterial({ color: '#8d9a8b', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, GROUND, cz);
  tint(ground.material, '#8d9a8b');
  group.add(ground);

  const tex = facadeTextures(rand);
  const palette = ['#d8cfc2', '#c9bfae', '#e2d9cc', '#b9b2a8', '#cfc4b6', '#a9a39a'];
  const mats = palette.map((c) => {
    const m = new T.MeshStandardMaterial({ color: c, map: tex.map, emissiveMap: tex.emissiveMap, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.92 });
    tint(m, c);
    return m;
  });
  const COUNT = 46;
  for (let i = 0; i < COUNT; i++) {
    const a = (i / COUNT) * Math.PI * 2 + (rand() - 0.5) * 0.12, r = half + 22 + rand() * 80 + (i % 3) * 8;
    const w = 11 + rand() * 12, d = 11 + rand() * 12, h = 10 + rand() * 24 * (0.4 + (r - half) / 110);
    const geo = new T.BoxGeometry(w, h, d);
    facadeUV(geo, w, d, h);
    const m = new T.Mesh(geo, mats[Math.floor(rand() * mats.length)]);
    m.position.set(cx + Math.cos(a) * r, GROUND + h / 2, cz + Math.sin(a) * r);
    m.rotation.y = a + Math.PI / 2 + (rand() - 0.5) * 0.25;
    group.add(m);
  }

  const crown = new T.IcosahedronGeometry(1, 2), trunk = new T.CylinderGeometry(0.12, 0.18, 1, 6);
  const leaf = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 1, flatShading: false });
  tint(leaf, '#ffffff');
  const trunkMat = new T.MeshStandardMaterial({ color: '#5a4a3a', roughness: 1 });
  tint(trunkMat, '#5a4a3a');
  const TREES = 70, crowns = new T.InstancedMesh(crown, leaf, TREES), trunks = new T.InstancedMesh(trunk, trunkMat, TREES);
  const m4 = new T.Matrix4(), q = new T.Quaternion(), col = new T.Color();
  for (let i = 0; i < TREES; i++) {
    const a = rand() * Math.PI * 2, r = half + 10 + rand() * 30, s = 1.0 + rand() * 1.0, th = s * 2.2;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    m4.compose(new T.Vector3(x, GROUND + th + s * 0.8, z), q, new T.Vector3(s, s * 1.15, s));
    crowns.setMatrixAt(i, m4);
    crowns.setColorAt(i, col.setHSL(0.24 + rand() * 0.07, 0.35 + rand() * 0.2, 0.28 + rand() * 0.12));
    m4.compose(new T.Vector3(x, GROUND + th / 2, z), q, new T.Vector3(1, th, 1));
    trunks.setMatrixAt(i, m4);
  }
  group.add(crowns, trunks);
  group.traverse((o) => {
    o.castShadow = false;
    o.receiveShadow = false;
  });
  scene.add(group);
  showScenery(visible);
  setSceneryNight(night);
}

/** @param {T.Material} m @param {string} hex */
function tint(m, hex) {
  m.userData.base = new T.Color(hex);
  tinted.push(/** @type {T.MeshStandardMaterial} */ (m));
}

export function showScenery(/** @type {boolean} */ visible) {
  if (group) group.visible = visible;
}

export function setSceneryNight(/** @type {boolean} */ night) {
  const sky = night ? SKY.night : SKY.day;
  skyMat?.uniforms.top.value.set(sky.top);
  skyMat?.uniforms.horizon.value.set(sky.horizon);
  for (const m of tinted) {
    m.color.copy(m.userData.base).multiplyScalar(night ? 0.22 : 1);
    if (m.emissiveMap) m.emissiveIntensity = night ? 1.1 : 0;
  }
}
