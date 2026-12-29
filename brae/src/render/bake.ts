/** Slow sums done once, when a moor is built, so the graphics card can look the answers up. */
import * as THREE from 'three';
import { GRID_HALF } from '../sim/terrain.ts';
import { MOOR, shared } from './glsl.ts';
import { compile } from './warm.ts';

const LATTICE = 32;
const TEXELS = 256;
/** Soft cloudy noise that repeats, for anything too gentle for the pattern to show. */
export const cloudy = ((): THREE.DataTexture => {
  let s = 41;
  const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647;
  const octave = (n: number): ((x: number, y: number) => number) => {
    const v = Float32Array.from({ length: n * n }, rnd);
    return (x, y) => {
      const i = Math.floor(x);
      const j = Math.floor(y);
      let f = x - i;
      let g = y - j;
      f = f * f * (3 - 2 * f);
      g = g * g * (3 - 2 * g);
      const at = (a: number, b: number): number => v[(b % n) * n + (a % n)]!;
      return (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
    };
  };
  const [a, b, c] = [octave(LATTICE), octave(LATTICE * 2), octave(LATTICE * 4)];
  const out = new Uint8Array(TEXELS * TEXELS);
  for (let j = 0; j < TEXELS; j++) {
    for (let i = 0; i < TEXELS; i++) {
      const x = (i / TEXELS) * LATTICE;
      const y = (j / TEXELS) * LATTICE;
      out[j * TEXELS + i] = 255 * (a!(x, y) * 0.55 + b!(x * 2, y * 2) * 0.29 + c!(x * 4, y * 4) * 0.16);
    }
  }
  const t = new THREE.DataTexture(out, TEXELS, TEXELS, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
})();

/** Reads what the bake wrote. `moorAt` is colour, and in the last channel whether anything grows, then heather in summer or bare ground in winter. */
export const LOOKUP = /* glsl */ `
uniform sampler2D uCloudy; uniform sampler2D uMoor;
float cloudy(vec2 p){ return texture2D(uCloudy, p / ${LATTICE.toFixed(1)}).r; }
vec4 moorAt(vec2 p){ return texture2D(uMoor, p / ${(GRID_HALF * 2).toFixed(1)} + 0.5); }
`;

/** A map of the whole moor's colour, drawn from straight above. */
export class MoorMap {
  readonly target: THREE.WebGLRenderTarget;
  private readonly mesh: THREE.Mesh;
  private readonly eye = new THREE.Camera();

  constructor(ground: THREE.BufferGeometry, size: number, tracks: THREE.Texture) {
    this.target = new THREE.WebGLRenderTarget(size, size, {
      depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, colorSpace: THREE.SRGBColorSpace, anisotropy: 4,
    });
    this.mesh = new THREE.Mesh(ground, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { uWinter: shared.uWinter, uTidal: shared.uTidal, uTracks: { value: tracks } },
      vertexShader: `attribute float aSlope; varying vec3 vW; varying float vSlope; void main(){ vW = position; vSlope = aSlope; gl_Position = vec4(position.xz / ${GRID_HALF.toFixed(1)}, 0.0, 1.0); }`,
      fragmentShader: `varying vec3 vW; varying float vSlope;\n${MOOR}\nvoid main(){
        float kind = uWinter > 0.5 ? bareAt(vW.xz, vSlope) : heatherAt(vW.xz)*(1.0 - uTidal);
        // Below a quarter, nothing grows. From there up it says what does.
        gl_FragColor = vec4(moorColor(vW.xz, vW.y, vSlope), growsAt(vW.xz)*0.25 + kind*0.75*step(0.5, growsAt(vW.xz)));
      }`,
    }));
    this.mesh.frustumCulled = false;
  }

  /** Builds the shader, in the background if the browser can. It is the longest one here, and drawing before it is ready stops the page. */
  async warm(renderer: THREE.WebGLRenderer): Promise<void> {
    const target = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    const built = compile(renderer, this.mesh, this.eye);
    renderer.setRenderTarget(target);
    await built;
  }

  draw(renderer: THREE.WebGLRenderer, winter: boolean, tidal: boolean): void {
    const was = shared.uWinter.value;
    const sea = shared.uTidal.value;
    const target = renderer.getRenderTarget();
    shared.uWinter.value = winter ? 1 : 0;
    shared.uTidal.value = tidal ? 1 : 0;
    renderer.setRenderTarget(this.target);
    renderer.render(this.mesh, this.eye);
    renderer.setRenderTarget(target);
    shared.uWinter.value = was;
    shared.uTidal.value = sea;
  }
}
