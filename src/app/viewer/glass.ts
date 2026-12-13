// "Liquid glass" for the floating pills: the 3D image is bent, tinted and given bright rims right where each pill sits, in a
// shader pass drawn over the finished frame (one scissored quad per pill), so it behaves the same in every browser (an SVG backdrop filter only works in Chrome). The text and icons
// stay ordinary HTML on top; the pill's CSS background is switched off while this is on (`body.glass-on`).
//
// The optics follow the usual simplified model of a convex glass slab: the rim of each pill is a bezel whose height rises
// along a squircle profile; the slope of that surface decides the angle a ray meets it at, Snell's law (air 1.0 → glass 1.5)
// bends it, and the bend, over the thickness of the glass, is how far the picture behind is shifted (towards the inside of the
// pill, like a magnifier). In the middle the surface is flat, so nothing bends there.
import * as T from 'three';

/** Elements that become glass. */
export const GLASS_SELECTOR = '.pill';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

const fragmentShader = /* glsl */ `
  uniform sampler2D tFrame;
  uniform vec2 uViewport;   // CSS px
  uniform vec4 uRect;       // x, y, w, h of the pill in CSS px from the top-left of the canvas
  uniform float uRadius;
  uniform float uAlpha;
  uniform float uThickness;
  uniform float uBezel;
  varying vec2 vUv;

  float sdRoundBox(vec2 p, vec2 halfSize, float r) {
    vec2 q = abs(p) - halfSize + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  // convex squircle: height (0..1) over the distance from the outer edge (0..1)
  float heightAt(float t) {
    t = clamp(t, 0.0, 1.0);
    return pow(1.0 - pow(1.0 - t, 4.0), 0.25);
  }
  vec3 pick(vec2 p) { return texture2D(tFrame, clamp(vec2(p.x / uViewport.x, 1.0 - p.y / uViewport.y), 0.002, 0.998)).rgb; }

  void main() {
    vec4 base = texture2D(tFrame, vUv);
    vec2 p = vec2(vUv.x * uViewport.x, (1.0 - vUv.y) * uViewport.y);
    vec2 halfSize = uRect.zw * 0.5, centre = uRect.xy + halfSize;
    float radius = min(uRadius, min(halfSize.x, halfSize.y));
    float d = sdRoundBox(p - centre, halfSize, radius);
    if (d > 1.0) { gl_FragColor = base; return; }
    float depth = max(-d, 0.0);

    // outward normal = gradient of the distance field
    vec2 e = vec2(0.75, 0.0);
    vec2 n = normalize(vec2(
      sdRoundBox(p + e.xy - centre, halfSize, radius) - sdRoundBox(p - e.xy - centre, halfSize, radius),
      sdRoundBox(p + e.yx - centre, halfSize, radius) - sdRoundBox(p - e.yx - centre, halfSize, radius)) + 1e-5);
    vec2 inward = -n;

    // refraction at the bezel: the slope of the glass surface sets the angle of incidence, Snell's law bends the ray (air 1 ->
    // glass 1.5), and the bend over the thickness of the glass is how far the picture behind is shifted
    float bezel = min(uBezel, min(halfSize.x, halfSize.y));
    float t = clamp(depth / bezel, 0.0, 1.0);
    float dt = 0.002;
    float slopePerT = (heightAt(t + dt) - heightAt(t - dt)) / (2.0 * dt);
    float slope = uThickness * slopePerT / bezel;
    float theta1 = atan(slope);
    float theta2 = asin(sin(theta1) / 1.5);
    float shift = t >= 1.0 ? 0.0 : uThickness * tan(max(theta1 - theta2, 0.0));
    shift = min(shift, uThickness * 1.1);

    // a faint blur everywhere, and a little colour fringing where the glass bends strongly
    vec2 q = p + inward * shift;
    vec2 fringe = inward * shift * 0.07;
    vec3 c = vec3(0.0);
    vec2 o[5];
    o[0] = vec2(0.0); o[1] = vec2(1.6, 0.0); o[2] = vec2(-1.6, 0.0); o[3] = vec2(0.0, 1.6); o[4] = vec2(0.0, -1.6);
    for (int k = 0; k < 5; k++) c += vec3(pick(q + o[k] + fringe).r, pick(q + o[k]).g, pick(q + o[k] - fringe).b);
    c /= 5.0;

    // tint: darker over a bright picture so the white text keeps its contrast
    float lum = dot(c, vec3(0.299, 0.587, 0.114));
    float tint = mix(0.22, 0.5, smoothstep(0.4, 0.85, lum));
    c = mix(c, vec3(0.1, 0.1, 0.125), tint);
    c = mix(vec3(dot(c, vec3(0.299, 0.587, 0.114))), c, 1.3);

    // sheen across the surface, a glow just inside the rim, and the two specular rims (light from the top left)
    vec2 local = (p - (centre - halfSize)) / (halfSize * 2.0);
    c += 0.09 * (1.0 - smoothstep(0.0, 0.65, (local.x + local.y) * 0.5));
    c += 0.06 * (1.0 - t) * (1.0 - t);
    // the rim is light, not a stroke: it catches the lamp on the sides that face it (top left, strongest; bottom right, weaker)
    // and all but disappears on the others, and it fades inwards instead of ending in a hard line
    vec2 light = normalize(vec2(-0.5, -0.866));
    float facing = pow(max(dot(n, light), 0.0), 2.5) + 0.45 * pow(max(dot(n, -light), 0.0), 2.5);
    float rimLine = 1.0 - smoothstep(0.0, 1.7, depth);
    float rimGlow = exp(-depth / 4.5);
    c += vec3(facing * (0.85 * rimLine + 0.28 * rimGlow) + 0.025 * rimLine);

    float mask = (1.0 - smoothstep(-0.5, 0.5, d)) * uAlpha;
    gl_FragColor = vec4(mix(base.rgb, c, mask), base.a);
  }`;

/**
 * Draws the glass of every pill over the frame the renderer has just finished. It copies the frame to a texture, then draws one
 * scissored quad per pill that samples that copy, so only the pixels inside the pills cost anything and the scene itself is
 * left exactly as it was (no extra render target, no change to tone mapping or anti-aliasing).
 */
export class GlassOverlay {
  readonly #scene = new T.Scene();
  readonly #camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly #material: T.ShaderMaterial;
  #frame: T.FramebufferTexture | null = null;
  #frameSize = new T.Vector2();
  readonly #viewport = new T.Vector2();

  constructor(private readonly renderer: T.WebGLRenderer) {
    this.#material = new T.ShaderMaterial({
      vertexShader,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tFrame: { value: null },
        uViewport: { value: this.#viewport },
        uRect: { value: new T.Vector4() },
        uRadius: { value: 0 },
        uAlpha: { value: 1 },
        uThickness: { value: 14 }, // px: how thick the glass is, i.e. how far the rim can shift the picture
        uBezel: { value: 15 }, // px: how wide the curved rim is
      },
    });
    this.#scene.add(new T.Mesh(new T.PlaneGeometry(2, 2), this.#material));
  }

  /** Where every visible pill is right now, in CSS px from the top-left of the canvas. */
  #pills() {
    const origin = this.renderer.domElement.getBoundingClientRect();
    const out: { x: number; y: number; w: number; h: number; radius: number; alpha: number }[] = [];
    for (const el of document.querySelectorAll<HTMLElement>(GLASS_SELECTOR)) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue; // hidden
      const style = getComputedStyle(el);
      const alpha = parseFloat(style.opacity);
      if (!(alpha > 0.01) || style.visibility === 'hidden') continue;
      out.push({ x: r.left - origin.left, y: r.top - origin.top, w: r.width, h: r.height, radius: parseFloat(style.borderTopLeftRadius) || 0, alpha });
    }
    return out;
  }

  /** Call right after the frame is drawn and before anything else writes to the page. */
  render() {
    const r = this.renderer;
    r.getSize(this.#viewport);
    const pills = this.#pills();
    if (!pills.length) return;
    const buffer = r.getDrawingBufferSize(new T.Vector2());
    if (!this.#frame || !this.#frameSize.equals(buffer)) {
      this.#frame?.dispose();
      this.#frame = new T.FramebufferTexture(buffer.x, buffer.y);
      this.#frameSize.copy(buffer);
      this.#material.uniforms.tFrame.value = this.#frame;
    }
    r.copyFramebufferToTexture(this.#frame);
    const u = this.#material.uniforms;
    const autoClear = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(null);
    r.setScissorTest(true);
    for (const p of pills) {
      u.uRect.value.set(p.x, p.y, p.w, p.h);
      u.uRadius.value = p.radius;
      u.uAlpha.value = p.alpha;
      const pad = 2; // the soft edge reaches a little past the box
      r.setScissor(p.x - pad, this.#viewport.y - (p.y + p.h) - pad, p.w + 2 * pad, p.h + 2 * pad);
      r.render(this.#scene, this.#camera);
    }
    r.setScissorTest(false);
    r.autoClear = autoClear;
  }

  dispose() {
    this.#frame?.dispose();
    this.#frame = null;
    this.#material.dispose();
  }
}
