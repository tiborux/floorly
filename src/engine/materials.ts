// PBR material library. Textures live in public/textures as {name}-{color|bump|rough}.webp.
import * as T from 'three';
import { scene, sharedMaterials } from './ctx';
import type { MapInfo, MaterialKind, MaterialMaps } from '../types/render';

const NAMES: MaterialKind[] = ['wood', 'veneer', 'cloth', 'stone', 'leather', 'metal', 'paint'];
const KINDS = ['color', 'bump', 'rough'];
// 2048 px maps that also ship a 1024 px version (name@1k.webp) for phones and tablets
const HAS_HALF = new Set(['cloth-color', 'stone-color', 'veneer-color', 'wood-color', 'wood-bump']);

export const materialMaps = {} as Record<MaterialKind, MaterialMaps>;
export const mapsByColor = new Map<T.Texture, MapInfo>();

// Shared materials, assigned in initMaterials() (live bindings).
export let woodtex: T.Texture, veneer: T.Texture, clothtex: T.Texture, stonetex: T.Texture, leathertex: T.Texture, metaltex: T.Texture, paintBump: T.Texture;
export let white: T.MeshStandardMaterial, oak: T.MeshStandardMaterial, beige: T.MeshStandardMaterial, fabric: T.MeshStandardMaterial,
  sage: T.MeshStandardMaterial, stone: T.MeshStandardMaterial, metal: T.MeshStandardMaterial, black: T.MeshStandardMaterial,
  ceramic: T.MeshStandardMaterial, glass: T.MeshPhysicalMaterial, glow: T.MeshStandardMaterial;

async function loadMap(anisotropy: number, url: string, srgb: boolean) {
  const img = new Image();
  img.src = url;
  await img.decode();
  const t = new T.Texture(img);
  t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace;
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

export function mat(color: T.ColorRepresentation, roughness = 0.75, metalness = 0, map: T.Texture | null = null) {
  const p = map && mapsByColor.get(map);
  return new T.MeshStandardMaterial({
    color,
    roughness: p ? Math.min(1, roughness / (p.k === 'cloth' ? 0.86 : p.k === 'metal' ? 0.38 : 0.62)) : roughness,
    metalness,
    map,
    bumpMap: p?.bump || null,
    roughnessMap: p?.rough || null,
    bumpScale: p
      ? { wood: 0.0022, veneer: 0.0012, cloth: 0.0015, stone: 0.0011, leather: 0.0013, metal: 0.00035, paint: 0.0007 }[p.k]
      : 0,
  });
}

export async function initMaterials(renderer: T.WebGLRenderer, baseUrl: string) {
  const coarse = matchMedia('(pointer:coarse)').matches;
  const aniso = Math.min(renderer.capabilities.getMaxAnisotropy(), coarse ? 4 : 8);
  const file = (name: string, k: string) => `${baseUrl}textures/${name}-${k}${coarse && HAS_HALF.has(`${name}-${k}`) ? '@1k' : ''}.webp`;
  await Promise.all(
    NAMES.map(async (name) => {
      const [color, bump, rough] = await Promise.all(
        KINDS.map((k, i) => loadMap(aniso, file(name, k), i === 0)),
      );
      materialMaps[name] = { color, bump, rough };
    }),
  );
  createLibrary();
}

/** Placeholder textures and no GPU: lets tests and tools build a scene in Node. */
export function initMaterialsHeadless() {
  for (const name of NAMES) materialMaps[name] = { color: new T.Texture(), bump: new T.Texture(), rough: new T.Texture() };
  createLibrary();
}

function createLibrary() {
  for (const [k, v] of Object.entries(materialMaps) as [MaterialKind, MaterialMaps][]) {
    mapsByColor.set(v.color, { ...v, k });
    for (const t of [v.color, v.bump, v.rough]) t.userData.shared = true;
  }
  ({ color: woodtex } = materialMaps.wood);
  ({ color: veneer } = materialMaps.veneer);
  ({ color: clothtex } = materialMaps.cloth);
  ({ color: stonetex } = materialMaps.stone);
  ({ color: leathertex } = materialMaps.leather);
  ({ color: metaltex } = materialMaps.metal);
  paintBump = materialMaps.paint.bump;
  paintBump.repeat.set(3, 3);

  white = mat('#eeebe4', 0.92);
  white.bumpMap = paintBump;
  white.bumpScale = 0.0007;
  white.roughnessMap = materialMaps.paint.rough;
  oak = mat('#f3e8d7', 0.65, 0, veneer);
  beige = mat('#dcd6cb', 0.72);
  fabric = mat('#d7c9b8', 0.92, 0, clothtex);
  sage = mat('#929f83', 0.88, 0, clothtex);
  stone = mat('#f4f1eb', 0.42, 0, stonetex);
  metal = mat('#b9c1c2', 0.29, 0.82, metaltex);
  black = mat('#252a2d', 0.38, 0.22);
  ceramic = mat('#f7f6f1', 0.22);
  glass = glassify(new T.MeshPhysicalMaterial({
    color: '#dcebea', transparent: true, opacity: 0.12, roughness: 0.03, metalness: 0, side: T.DoubleSide, depthWrite: false,
  }));
  glow = new T.MeshStandardMaterial({ color: '#fff1d2', emissive: '#ffce82', emissiveIntensity: 0.42 });
  for (const m of [white, oak, beige, fabric, sage, stone, metal, black, ceramic, glass, glow]) sharedMaterials.add(m);
}

/**
 * Makes a transparent material read as glass: nearly clear when you look straight through it, but opaque enough at
 * grazing angles (Fresnel) and wherever it catches a reflection or a sun glint, so reflections do not fade with the opacity.
 */
export function glassify<M extends T.MeshPhysicalMaterial>(m: M): M {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `{
        float ndv = abs(dot(normalize(normal), normalize(vViewPosition)));
        float fres = pow(1.0 - ndv, 6.0);
        float spec = dot(reflectedLight.directSpecular + reflectedLight.indirectSpecular, vec3(0.3333));
        diffuseColor.a = clamp(mix(diffuseColor.a, 0.6, fres) + spec * 0.5, 0.0, 0.65);
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'glassify';
  return m;
}

/** Low-energy procedural reflection environment (a grey room with two window patches). */
export function initEnvironment(renderer: T.WebGLRenderer) {
  const ec = document.createElement('canvas');
  ec.width = 512;
  ec.height = 256;
  const ea = ec.getContext('2d')!;
  const grad = ea.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#c7c9c7');
  grad.addColorStop(0.47, '#77736c');
  grad.addColorStop(1, '#454039');
  ea.fillStyle = grad;
  ea.fillRect(0, 0, 512, 256);
  for (const x of [65, 320]) {
    ea.fillStyle = '#e4edf3';
    ea.fillRect(x, 62, 54, 76);
    ea.fillStyle = '#929b9f';
    ea.fillRect(x + 25, 62, 3, 76);
    ea.fillRect(x, 103, 54, 3);
  }
  const envTex = new T.CanvasTexture(ec);
  envTex.colorSpace = T.SRGBColorSpace;
  envTex.mapping = T.EquirectangularReflectionMapping;
  const pmrem = new T.PMREMGenerator(renderer);
  const envTarget = pmrem.fromEquirectangular(envTex);
  scene.environment = envTarget.texture;
  glass.envMap = envTarget.texture; // glass reflects more than the rest of the flat (its own intensity, not the scene's)
  glass.envMapIntensity = 0.7;
  scene.environmentIntensity = 0.28;
  pmrem.dispose();
  envTex.dispose();
}
