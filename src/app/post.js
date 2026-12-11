// @ts-check
// Optional post-processing for the "Alta" quality level: ambient occlusion (soft contact shadows in corners and under
// furniture) and a faint bloom on lamps and windows. Loaded lazily so the normal mode does not pay for it.
import * as T from 'three';

/**
 * @param {T.WebGLRenderer} renderer
 * @param {T.Scene} scene
 * @param {T.PerspectiveCamera} camera
 */
export async function createPost(renderer, scene, camera) {
  const [{ EffectComposer }, { RenderPass }, { GTAOPass }, { UnrealBloomPass }, { OutputPass }, { ShaderPass }, { FXAAShader }] = await Promise.all([
    import('three/examples/jsm/postprocessing/EffectComposer.js'),
    import('three/examples/jsm/postprocessing/RenderPass.js'),
    import('three/examples/jsm/postprocessing/GTAOPass.js'),
    import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
    import('three/examples/jsm/postprocessing/OutputPass.js'),
    import('three/examples/jsm/postprocessing/ShaderPass.js'),
    import('three/examples/jsm/shaders/FXAAShader.js'),
  ]);
  const size = renderer.getSize(new T.Vector2());
  /** Bloom is a soft effect: computing it at half resolution costs a quarter and is hardly visible. */
  const halfRes = (/** @type {any} */ pass) => {
    const setSize = pass.setSize.bind(pass);
    pass.setSize = (/** @type {number} */ w, /** @type {number} */ h) => setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
  };
  const pr = renderer.getPixelRatio();
  const target = new T.WebGLRenderTarget(size.x * pr, size.y * pr, { type: T.HalfFloatType });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, size.x * pr, size.y * pr);
  ao.updateGtaoMaterial({ radius: 0.3, distanceExponent: 2, thickness: 0.12, scale: 0.9, samples: 12, distanceFallOff: 0.4 });
  // full-resolution AO: at half resolution it bled into a grainy halo around furniture silhouettes
  ao.updatePdMaterial({ lumaPhi: 12, depthPhi: 1.5, normalPhi: 2, radius: 6, radiusExponent: 1, rings: 2, samples: 16 });
  ao.blendIntensity = 0.9;
  composer.addPass(ao);
  // threshold above 1 (linear, before tone mapping): only lamps, glowing glass and direct sun highlights bloom
  const bloom = new UnrealBloomPass(size.clone(), 0.22, 0.5, 1.0);
  composer.addPass(bloom);
  halfRes(bloom);
  composer.addPass(new OutputPass());
  // Anti-aliasing runs last, on the final image. MSAA on the scene target made the AO (computed from a non-multisampled
  // depth/normal pass) disagree with the colour along every edge, which showed up as dotted outlines.
  const fxaa = new ShaderPass(FXAAShader);
  fxaa.setSize = (/** @type {number} */ w, /** @type {number} */ h) => fxaa.material.uniforms.resolution.value.set(1 / w, 1 / h);
  fxaa.setSize(size.x * pr, size.y * pr);
  composer.addPass(fxaa);

  return {
    render: () => composer.render(),
    /** @param {number} w @param {number} h */
    resize(w, h) {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    },
    dispose() {
      composer.dispose();
      target.dispose();
    },
  };
}
