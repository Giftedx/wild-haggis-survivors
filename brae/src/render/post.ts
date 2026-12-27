/**
 * What happens to a finished frame: bright things bleed light, then the whole picture is graded for the screen.
 * One smooth-edged target, six small ones for the glow, and one last pass that does everything else at once.
 */
import * as THREE from 'three';

const vertexShader = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
/** Blur by halving, then by doubling back up. Each step reads a few in-between points, so it stays cheap. */
const DOWN = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep;
  void main(){
    vec3 c = texture2D(uFrom, vUv).rgb * 4.0;
    c += texture2D(uFrom, vUv + uStep).rgb + texture2D(uFrom, vUv - uStep).rgb;
    c += texture2D(uFrom, vUv + vec2(uStep.x, -uStep.y)).rgb + texture2D(uFrom, vUv + vec2(-uStep.x, uStep.y)).rgb;
    gl_FragColor = vec4(c / 8.0, 1.0);
  }`;
/** The first halving keeps only what is brighter than white paper ought to be. */
const BRIGHT = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFrom; uniform vec2 uStep;
  vec3 hot(vec2 uv){ vec3 c = min(texture2D(uFrom, uv).rgb, vec3(12.0)); return c * smoothstep(0.9, 1.0, dot(c, vec3(0.2126, 0.7152, 0.0722))); }
  void main(){
    gl_FragColor = vec4((hot(vUv + uStep) + hot(vUv - uStep) + hot(vUv + vec2(uStep.x, -uStep.y)) + hot(vUv + vec2(-uStep.x, uStep.y))) * 0.25, 1.0);
  }`;
const UP = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFrom; uniform sampler2D uOver; uniform vec2 uStep; uniform vec2 uMix;
  void main(){
    vec2 d = uStep;
    vec3 c = texture2D(uFrom, vUv + vec2(-d.x*2.0, 0.0)).rgb + texture2D(uFrom, vUv + vec2(d.x*2.0, 0.0)).rgb
      + texture2D(uFrom, vUv + vec2(0.0, d.y*2.0)).rgb + texture2D(uFrom, vUv + vec2(0.0, -d.y*2.0)).rgb
      + 2.0*(texture2D(uFrom, vUv + d).rgb + texture2D(uFrom, vUv - d).rgb + texture2D(uFrom, vUv + vec2(d.x, -d.y)).rgb + texture2D(uFrom, vUv + vec2(-d.x, d.y)).rgb);
    gl_FragColor = vec4(c / 12.0 * uMix.x + texture2D(uOver, vUv).rgb * uMix.y, 1.0);
  }`;
/** The grain is far too fine to see. It stops dusk skies breaking into bands. */
const FINISH = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uFrom; uniform sampler2D uGlow; uniform float uStrength;
  void main(){
    gl_FragColor = vec4(texture2D(uFrom, vUv).rgb + texture2D(uGlow, vUv).rgb * uStrength, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Warm sunlit highlights, cool heather-slate shadows, crisp contrast, gentle corner vignette.
    vec3 c = gl_FragColor.rgb;
    float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, 1.09);
    c = mix(c, c*c*(3.0 - 2.0*c), 0.24);
    c += mix(vec3(-0.01, -0.002, 0.024), vec3(0.022, 0.008, -0.015), smoothstep(0.12, 0.76, l));
    vec2 q = vUv - 0.5;
    c *= 1.0 - 0.21 * smoothstep(0.2, 0.65, dot(q, q));
    gl_FragColor.rgb = clamp(c, 0.0, 1.0);
    gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  }`;

const LEVELS = 5;
const size = new THREE.Vector2();

export class Post {
  /** How strongly bright things glow. */
  strength = 0.4;
  /** The frame before grading, with smooth edges. */
  readonly frame = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, resolveDepthBuffer: false });
  private readonly down: THREE.WebGLRenderTarget[] = [];
  private readonly up: THREE.WebGLRenderTarget[] = [];
  private readonly mat: Record<'bright' | 'down' | 'up' | 'finish', THREE.ShaderMaterial>;
  private readonly quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly eye = new THREE.Camera();
  private readonly renderer: THREE.WebGLRenderer;

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
    const small = (): THREE.WebGLRenderTarget => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    for (let i = 0; i < LEVELS; i++) {
      this.down.push(small());
      if (i < LEVELS - 1) this.up.push(small());
    }
    const make = (fragmentShader: string, more: Record<string, THREE.IUniform> = {}, graded = false): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      vertexShader, fragmentShader, depthTest: false, depthWrite: false, toneMapped: graded, uniforms: { uFrom: { value: null }, uStep: { value: new THREE.Vector2() }, ...more },
    });
    this.mat = {
      bright: make(BRIGHT), down: make(DOWN), up: make(UP, { uOver: { value: null }, uMix: { value: new THREE.Vector2() } }),
      finish: make(FINISH, { uGlow: { value: null }, uStrength: { value: 0 } }, true),
    };
    // One triangle bigger than the screen: no seam down the middle.
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 3, 0, -1, -1, 0, 3, -1, 0], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 2, 0, 0, 2, 0], 2));
    this.quad = new THREE.Mesh(g, this.mat.finish);
    this.quad.frustumCulled = false;
  }

  private fit(): void {
    const { x, y } = this.renderer.getDrawingBufferSize(size);
    if (this.frame.width === x && this.frame.height === y) return;
    this.frame.setSize(x, y);
    this.down.forEach((t, i) => t.setSize(Math.max(1, x >> (i + 1)), Math.max(1, y >> (i + 1))));
    this.up.forEach((t, i) => t.setSize(this.down[i]!.width, this.down[i]!.height));
  }

  private pass(m: THREE.ShaderMaterial, from: THREE.WebGLRenderTarget, reach: number, to: THREE.WebGLRenderTarget | null): void {
    m.uniforms.uFrom!.value = from.texture;
    (m.uniforms.uStep!.value as THREE.Vector2).set(reach / from.width, reach / from.height);
    this.quad.material = m;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.quad, this.eye);
  }

  render(scene: THREE.Scene, camera: THREE.Camera): void {
    const { renderer, mat, down, up } = this;
    this.fit();
    renderer.setRenderTarget(this.frame);
    renderer.render(scene, camera);
    this.pass(mat.bright, this.frame, 0.5, down[0]!);
    for (let i = 1; i < LEVELS; i++) this.pass(mat.down, down[i - 1]!, 1, down[i]!);
    let from = down[LEVELS - 1]!;
    for (let i = LEVELS - 2; i >= 0; i--) {
      mat.up.uniforms.uOver!.value = down[i]!.texture;
      (mat.up.uniforms.uMix!.value as THREE.Vector2).set(1, SHARE);
      this.pass(mat.up, from, 0.5, up[i]!);
      from = up[i]!;
    }
    mat.finish.uniforms.uGlow!.value = from.texture;
    mat.finish.uniforms.uStrength!.value = this.strength;
    this.pass(mat.finish, this.frame, 0, null);
  }

  /** Gives back the memory. It is all made again the next time it is drawn. */
  free(): void {
    for (const t of [this.frame, ...this.down, ...this.up]) t.dispose();
  }

  /** Everything here that needs building before it can be drawn. */
  warm(): void {
    for (const m of Object.values(this.mat)) {
      this.quad.material = m;
      this.renderer.setRenderTarget(m === this.mat.finish ? null : this.down[0]!);
      this.renderer.compile(this.quad, this.eye);
    }
    this.renderer.setRenderTarget(null);
  }
}
/** Each size of blur counts for about this much, so the glow has a bright heart and a long tail. */
const SHARE = 0.6;
