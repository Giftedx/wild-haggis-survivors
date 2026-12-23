import * as THREE from 'three';
import { GRID_HALF, GRID_N, moor } from '../sim/terrain.ts';

/** A colour literal for shaders, converted to the linear space the lights work in. */
export const lin = (hex: number): string => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

export const NOISE = /* glsl */ `
float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash21(i), hash21(i+vec2(1,0)), f.x), mix(hash21(i+vec2(0,1)), hash21(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ return vnoise(p)*0.55 + vnoise(p*2.13+7.7)*0.29 + vnoise(p*4.31+3.1)*0.16; }
`;

/** What grows where. Ground and grass share it, so they never disagree. */
export const MOOR = /* glsl */ `
${NOISE}
float heatherAt(vec2 p){ return smoothstep(0.55, 0.69, fbm(p*0.06 + 11.0)) ; }
vec3 moorColor(vec2 p, float h, float slope){
  float n = fbm(p*0.11);
  float m = fbm(p*0.6 + 4.0);
  vec3 c = mix(${lin(0x5c6a2c)}, ${lin(0xa39a48)}, smoothstep(0.3, 0.75, n*0.7 + m*0.3));
  c = mix(c, ${lin(0x9a5f2c)}, smoothstep(0.6, 0.78, fbm(p*0.08 + 40.0))*0.65);
  c = mix(c, ${lin(0x7d4f80)}, heatherAt(p)*0.72);
  c = mix(c, ${lin(0x4a3423)}, smoothstep(0.15, -0.75, h)*0.8);
  c = mix(c, ${lin(0x807a70)}, smoothstep(0.62, 0.9, slope + (m-0.5)*0.55)*0.75);
  return c * (0.82 + 0.36*m);
}
`;

/** Light painted onto the ground: your contour, the lap so far, blasts and fire. */
export const PAINT = /* glsl */ `
uniform vec4 uPlay;      // x, y, z, stride
uniform vec4 uHill;      // x, z, radius, on-hill 0..1
uniform vec4 uLap;       // start angle, swept angle, hint 0..1, fit
uniform vec4 uWaves[8];  // x, z, r, strength
uniform vec3 uWaveCol[8];
uniform vec4 uFires[12]; // x, z, r, strength
uniform vec4 uLane;      // coach lane: x, z, heading, strength
uniform float uTime;
vec3 paint(vec3 w, float slope){
  // A wee pool of light at his feet, so you never lose him in the crowd.
  float pd = length(w.xz - uPlay.xz);
  vec3 c = mix(${lin(0xfff0c8)}, ${lin(0xffb030)}, uPlay.w) * (smoothstep(0.16, 0.05, abs(pd - 1.55))*0.75 + smoothstep(1.7, 0.4, pd)*0.22);
  if (uHill.w > 0.01) {
    vec2 q = w.xz - uHill.xy;
    float rho = length(q);
    float near = smoothstep(uHill.z*1.02, uHill.z*0.9, rho) * uHill.w;
    float off = abs(w.y - uPlay.y) / max(slope, 0.16);
    float ang = mod(atan(q.y, q.x) - uLap.x, 6.28318);
    float done = step(ang, uLap.y);
    float band = smoothstep(0.3, 0.1, off) + 0.16*smoothstep(1.5, 0.2, off);
    c += ${lin(0xffc45a)} * band * done * near * 1.35;
    float ahead = 1.0 - done;
    float ch = fract((ang + off*0.9/max(rho,1.0))*max(3.0, floor(rho*0.62)) - uTime*1.15);
    float chev = smoothstep(0.42, 0.3, ch) * smoothstep(0.0, 0.08, ch) * smoothstep(1.05, 0.85, off);
    c += ${lin(0xffe2a0)} * chev * ahead * near * uLap.z * 0.8;
    c += ${lin(0xffe2a0)} * smoothstep(0.16, 0.05, off) * ahead * near * 0.16;
  }
  for (int i = 0; i < 8; i++) {
    if (uWaves[i].w <= 0.0) continue;
    float d = length(w.xz - uWaves[i].xy) - uWaves[i].z;
    c += uWaveCol[i] * uWaves[i].w * (smoothstep(0.55, 0.0, abs(d)) * 1.6 + smoothstep(-5.0, 0.0, d) * step(d, 0.0) * 0.35);
  }
  for (int i = 0; i < 12; i++) {
    if (uFires[i].w <= 0.0) continue;
    float d = length(w.xz - uFires[i].xy) / uFires[i].z;
    float flick = 0.8 + 0.2*sin(uTime*13.0 + float(i)*2.0 + w.x*2.0);
    c += (${lin(0xff7a1e)} * smoothstep(1.05, 0.55, d) * 1.5 + ${lin(0xff5a10)} * exp(-d*d*0.7) * 0.5) * uFires[i].w * flick;
  }
  if (uLane.w > 0.0) {
    vec2 q = w.xz - uLane.xy;
    vec2 f = vec2(cos(uLane.z), sin(uLane.z));
    float al = dot(q, f), si = abs(dot(q, vec2(-f.y, f.x)));
    float edge = smoothstep(0.35, 0.05, abs(si - 1.9));
    float stripes = step(0.5, fract(al*0.28 - uTime*2.4));
    c += ${lin(0xff3b30)} * step(4.0, al) * smoothstep(52.0, 30.0, al) * uLane.w * (edge*1.3 + step(si, 1.9)*stripes*0.28);
  }
  return c;
}
`;

export const shared = {
  uPlay: { value: new THREE.Vector4() },
  uHill: { value: new THREE.Vector4() },
  uLap: { value: new THREE.Vector4() },
  uWaves: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
  uWaveCol: { value: Array.from({ length: 8 }, () => new THREE.Color()) },
  uFires: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
  uLane: { value: new THREE.Vector4() },
  uTime: { value: 0 },
  uMist: { value: new THREE.Color(0xc9a9b0) },
  uRim: { value: new THREE.Color(0xffc890) },
};

/** The rules' height grid as a texture, for anything the graphics card places itself. */
let tex: THREE.DataTexture | null = null;
export function heightTexture(): THREE.DataTexture {
  if (tex) return tex;
  const src = moor().h;
  const half = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) half[i] = THREE.DataUtils.toHalfFloat(src[i]!);
  tex = new THREE.DataTexture(half, GRID_N, GRID_N, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}
export const HEIGHT = /* glsl */ `
uniform sampler2D uHeight;
float groundAt(vec2 p){ return texture2D(uHeight, ((p + ${GRID_HALF.toFixed(1)}) / ${(GRID_HALF * 2).toFixed(1)} * ${(GRID_N - 1).toFixed(1)} + 0.5) / ${GRID_N.toFixed(1)}).r; }
`;
