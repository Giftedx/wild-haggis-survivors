import * as THREE from 'three';
import { GRID_HALF, GRID_N, terrain } from '../sim/terrain.ts';
import type { Place, PlaceId } from '../sim/terrain.ts';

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

/** What grows where. Only the bake runs this: see bake.ts. */
export const MOOR = /* glsl */ `
${NOISE}
uniform float uWinter; uniform float uTidal; uniform sampler2D uTracks;
/** Grows in clumps, thick in the middle and scattered at the edges. */
float heatherAt(vec2 p){ return smoothstep(0.585, 0.65, fbm(p*0.06 + 11.0) + (vnoise(p*0.85) - 0.5)*0.17 + (vnoise(p*2.3) - 0.5)*0.07); }
/** Where the wind has scoured the snow off and the old grass shows. */
float bareAt(vec2 p, float slope){ return smoothstep(0.6, 0.74, fbm(p*0.1 + 23.0) + slope*0.12); }
vec3 wildColor(vec2 p, float h, float slope){
  float n = fbm(p*0.11);
  float m = fbm(p*0.6 + 4.0);
  // A single return keeps the result defined through ANGLE's D3D11 translation.
  vec3 c = vec3(0.0);
  if (uWinter > 0.5) {
    // Crisp sunlit snow on hilltops, cool glacial-blue powder in low hollows.
    float high = smoothstep(0.6, 5.5, h);
    vec3 w = mix(${lin(0xb8cde4)}, ${lin(0xf5f8fc)}, clamp(smoothstep(0.22, 0.72, n*0.55 + m*0.45)*0.78 + high*0.26, 0.0, 1.0));
    w = mix(w, ${lin(0x9a8b72)}, bareAt(p, slope)*(0.35 + 0.42*m));
    w = mix(w, ${lin(0x7c8ca4)}, smoothstep(0.65, 0.94, slope + (m-0.5)*0.55)*0.72);
    c = w * (0.9 + 0.12*m);
  } else if (uTidal > 0.5) {
    // Machair on top, then marram, then sand: dry, ribbed, and wet all the way down.
    vec3 turf = mix(${lin(0x5a7833)}, ${lin(0xa8ac4c)}, smoothstep(0.28, 0.75, n*0.7 + m*0.3));
    turf = mix(turf, ${lin(0xb6b25c)}, smoothstep(2.4, 7.5, h)*0.24);
    float blooms = smoothstep(0.64, 0.8, fbm(p*0.13 + 11.0));
    turf = mix(turf, mix(${lin(0xe8c63c)}, ${lin(0xde7ca0)}, step(0.5, vnoise(p*0.05 + 3.0))), blooms*smoothstep(0.52, 0.78, vnoise(p*2.6))*0.82);
    turf = mix(turf, ${lin(0x888175)}, smoothstep(0.6, 0.86, slope + (m-0.5)*0.55)*0.75);
    float rib = 0.5 + 0.5*sin(p.x*2.1 + p.y*3.4 + fbm(p*0.35)*13.0);
    vec3 sand = mix(${lin(0xc5a772)}, ${lin(0xf1dfb2)}, smoothstep(-0.5, 0.9, h)*0.75 + m*0.25) * (0.9 + 0.13*rib*(1.0 - smoothstep(0.0, 0.6, h)));
    float wrack = (1.0 - smoothstep(0.0, 0.3, abs(h - 0.86 - (m-0.5)*0.3))) * (0.35 + 0.65*smoothstep(0.3, 0.7, fbm(p*1.1)));
    sand = mix(sand, ${lin(0x755930)}, wrack*0.64);
    c = mix(sand, turf, smoothstep(0.95, 1.5, h + (m-0.5)*0.9)) * (0.88 + 0.24*m);
  } else {
    // Deep cool moss-peat in hollows, warm golden-bracken and rich heather on the high braes.
    c = mix(${lin(0x2f5c43)}, ${lin(0x9ca443)}, smoothstep(0.28, 0.75, n*0.68 + m*0.32));
    float high = smoothstep(1.4, 6.8, h);
    c = mix(c, ${lin(0xb28a3e)}, high * (0.16 + 0.14*n));
    c = mix(c, ${lin(0xb25b28)}, smoothstep(0.6, 0.72, fbm(p*0.08 + 40.0) + (vnoise(p*0.9 + 5.0) - 0.5)*0.16)*0.64);
    vec3 heathCol = mix(${lin(0x6d3b80)}, ${lin(0x945ba4)}, smoothstep(0.3, 0.75, m));
    c = mix(c, heathCol, heatherAt(p)*0.8);
    c = mix(c, ${lin(0x412c1d)}, (1.0 - smoothstep(-0.75, 0.2, h))*0.82);
    c = mix(c, ${lin(0x7a746a)}, smoothstep(0.6, 0.88, slope + (m-0.5)*0.55)*0.76);
    c = c * (0.82 + 0.36*m);
  }
  return c;
}
/** Road, path and burn, each 0 at the edge to 1 down the middle, ragged where the grass has crept in. */
vec3 trackAt(vec2 p){
  vec3 t = texture2D(uTracks, p / ${(GRID_HALF * 2).toFixed(1)} + 0.5).rgb;
  return t * step(0.02, t) + step(0.02, t) * ((vnoise(p*1.9) - 0.5)*0.22 + (vnoise(p*5.0) - 0.5)*0.12);
}
/** Flat stones, fitted together: how far in from the nearest gap, and a number for each stone. */
vec2 paving(vec2 p){
  vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0, id = 0.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y); vec2 q = o + vec2(hash21(i + o), hash21(i + o + 31.7))*0.8 - f;
    float d = dot(q, q); if (d < a) { b = a; a = d; id = hash21(i + o + 7.3); } else if (d < b) b = d;
  }
  return vec2(sqrt(b) - sqrt(a), id);
}
vec3 moorColor(vec2 p, float h, float slope){
  vec3 c = wildColor(p, h, slope);
  vec3 t = trackAt(p);
  float n = vnoise(p*6.0), grit = vnoise(p*2.2 + 9.0);
  if (uTidal > 0.5) {
    // A causeway from island to island, laid before anybody can remember.
    vec2 s = paving(p*1.05);
    float laid = smoothstep(0.12, 0.3, t.g + (s.y - 0.5)*0.3) * smoothstep(0.05, 0.14, s.x);
    c = mix(c, c*0.72, smoothstep(0.02, 0.2, t.g));
    c = mix(c, mix(${lin(0x8d8b86)}, ${lin(0xb9b2a4)}, s.y) * (0.82 + 0.3*n), laid);
  } else if (uWinter > 0.5) {
    c = mix(c, ${lin(0xfbfcfe)}, smoothstep(0.0, 0.1, t.r)*(1.0 - smoothstep(0.12, 0.26, t.r)));
    vec3 road = mix(${lin(0x5c6472)}, ${lin(0x7c8592)}, grit) * (0.85 + 0.25*n);
    road = mix(road, ${lin(0xd5dfea)}, smoothstep(0.78, 0.95, t.r + (grit - 0.5)*0.35)*0.75);
    c = mix(c, road, smoothstep(0.17, 0.3, t.r));
    c = mix(c, ${lin(0x9fb0c6)} * (0.85 + 0.25*grit), smoothstep(0.08, 0.4, t.g)*0.75);
  } else {
    // Single track, with grass up the middle where no wheel goes.
    vec3 road = mix(${lin(0x74757a)}, ${lin(0x9a9994)}, grit) * (0.8 + 0.3*n);
    float rut = 1.0 - smoothstep(0.06, 0.22, abs(t.r - 0.52));
    road *= 1.0 - 0.32*rut;
    road = mix(road, ${lin(0xc8bda6)}, smoothstep(0.74, 0.93, n)*(1.0 - rut)*0.65);
    // Older setts break through the grit at the shoulders. Bake into the
    // road map once, so the stone joints cost nothing in the frame shader.
    if (t.r > .05 && t.r < .88) {
      vec2 sett = paving(p*1.28);
      float edge = 1.0 - smoothstep(.29, .8, t.r + .35*(grit - .5));
      vec3 face = mix(${lin(0x78685e)}, ${lin(0xc9b695)}, sett.y) * (.84 + .24*n);
      road = mix(road, mix(${lin(0x54473f)}, face, smoothstep(.03,.18,sett.x)), edge*.88);
    }
    c = mix(c, ${lin(0x7a6340)}, smoothstep(0.01, 0.14, t.r)*0.8);
    c = mix(c, road, smoothstep(0.14, 0.24, t.r) * (1.0 - 0.8*smoothstep(0.8, 0.95, t.r + (grit - 0.5)*0.3)));
    c = mix(c, mix(${lin(0x8a6a42)}, ${lin(0xb8955f)}, grit) * (0.85 + 0.25*n), smoothstep(0.1, 0.4, t.g)*0.85);
    c = mix(c, ${lin(0x33291c)} * (0.8 + 0.5*n), smoothstep(0.02, 0.35, t.b)*0.9);
  }
  return c;
}
/** Does anything grow here? */
float growsAt(vec2 p){
  vec3 t = trackAt(p);
  float road = smoothstep(0.1, 0.2, t.r) * (1.0 - 0.75*(1.0 - uWinter)*smoothstep(0.82, 0.93, t.r));
  return 1.0 - max(road, max(smoothstep(0.1, 0.35, t.g)*0.9, smoothstep(0.05, 0.3, t.b)));
}
`;

/** How many of each can be painted: more than two of them ever have at once. */
export const FIRES = 40;
export const WAVES = 12;
/** Light painted onto the ground: your contour, the lap so far, blasts and fire. Each list is packed from the front, so the first gap ends it. */
export const PAINT = /* glsl */ `
uniform vec4 uPlay[2];   // x, y, z, stride. The second is his pal, when there is one
uniform vec4 uHill[2];   // x, z, radius, on-hill 0..1
uniform vec4 uLap[2];    // start angle, swept angle, hint 0..1, fit
uniform vec2 uSide;      // +1 runs sunwise, -1 the other way
uniform float uPair;     // 1 when there are two of them
uniform vec4 uWaves[${WAVES}];  // x, z, r, strength
uniform vec3 uWaveCol[${WAVES}];
uniform vec4 uStones;    // standing stones: x, z, strength, start angle
uniform float uTurn;     // how far round them so far
uniform vec4 uFires[${FIRES}]; // x, z, r, strength
uniform vec4 uLane;      // coach lane: x, z, heading, strength
uniform vec4 uRings[4];  // frost: x, z, r, strength
uniform vec4 uMarks[12]; // hail to come: x, z, 0..1 how near, radius
uniform vec4 uGust;      // wind heading x, z, how far it has blown, strength
uniform float uTime;
uniform float uCloud;    // how dark a cloud's shadow is
// Clouds going over. Read before the sun is added in, so only the sun is lost.
float overcast(vec2 p){
  vec2 q = p*0.052 + vec2(uTime*0.045, uTime*0.016);
  return 1.0 - uCloud * smoothstep(0.47, 0.62, cloudy(q) + (cloudy(q*3.1 + 4.0) - 0.5)*0.22);
}
vec3 runner(vec3 w, float slope, vec4 at, vec4 hill, vec4 lap, float side, vec3 done0, vec3 ahead0){
  // A crisp pool of hearth-light at his feet so you never lose him in a crowd.
  float pd = length(w.xz - at.xz);
  float rim = 1.0 - smoothstep(0.035, 0.13, abs(pd - 1.52));
  float inner = 1.0 - smoothstep(0.02, 0.08, abs(pd - 1.24));
  vec3 c = mix(ahead0, done0, at.w) * (rim * 1.15 + inner * 0.24 * at.w + (1.0 - smoothstep(0.35, 1.65, pd)) * 0.22);
  if (hill.w > 0.01) {
    vec2 q = w.xz - hill.xy;
    float rho = length(q);
    float near = (1.0 - smoothstep(hill.z*0.98, hill.z*1.12, rho)) * hill.w;
    if (near > 0.0) {
      float off = abs(w.y - at.y) / max(slope, 0.16);
      float ang = mod((atan(q.y, q.x) - lap.x) * side, 6.28318);
      float done = step(ang, lap.y);
      // It starts from nothing, and glows warmer as the lap closes in.
      float fade = smoothstep(0.0, 0.14, ang);
      float core = 1.0 - smoothstep(0.06, 0.22, off);
      float halo = 1.0 - smoothstep(0.18, 1.4, off);
      float tip = smoothstep(lap.y - 0.35, lap.y, ang) * done;
      c += mix(done0, vec3(1.0, 0.96, 0.8), tip * 0.45) * (core * 1.15 + halo * 0.22) * done * fade * near * 1.3;
      // Tapered directional chevrons around the circumference.
      float count = max(8.0, floor(hill.z * 1.9 + 0.5));
      float ch = fract(ang * (count / 6.28318) + off * 0.44 - uTime * 0.72);
      float taper = 1.0 - smoothstep(0.55, 0.82, off);
      float chev = (1.0 - smoothstep(0.2, 0.29, ch)) * smoothstep(0.0, 0.055, ch) * taper;
      float line = 1.0 - smoothstep(0.04, 0.12, off);
      // Subtle hill-foot contour hint so the orbit zone reads at a glance.
      float skirt = (1.0 - smoothstep(0.02, 0.08, abs(rho / max(hill.z, 1.0) - 0.94))) * 0.16 * hill.w;
      // Leave the player's own ring distinct where it crosses an arrow.
      float clear = smoothstep(0.95, 2.05, pd);
      c += ahead0 * ((chev * lap.z * 1.15 + line * 0.22) * (1.0 - done) * near * clear + skirt * (1.0 - done));
    }
  }
  return c;
}
vec3 paint(vec3 w, float slope){
  vec3 c = runner(w, slope, uPlay[0], uHill[0], uLap[0], uSide.x, ${lin(0xffbc4a)}, ${lin(0xffe8b4)});
  if (uPair > 0.0) c += runner(w, slope, uPlay[1], uHill[1], uLap[1], uSide.y, ${lin(0x58c8ff)}, ${lin(0xc4ecff)});
  for (int i = 0; i < ${WAVES}; i++) {
    if (uWaves[i].w <= 0.0) break;
    float d = length(w.xz - uWaves[i].xy) - uWaves[i].z;
    c += uWaveCol[i] * uWaves[i].w * ((1.0 - smoothstep(0.0, 0.55, abs(d))) * 1.6 + smoothstep(-5.0, 0.0, d) * step(d, 0.0) * 0.35);
  }
  if (uStones.z > 0.0) {
    vec2 q = w.xz - uStones.xy;
    float rho = length(q), off = abs(rho - 9.2);
    if (off < 2.0) {
      float ang = mod((atan(q.y, q.x) - uStones.w) * uSide.x, 6.28318);
      float done = step(ang, uTurn);
      float ch = fract((ang + off*0.1)*2.5 - uTime*0.8);
      float chev = (1.0 - smoothstep(0.3, 0.42, ch)) * smoothstep(0.0, 0.08, ch) * (1.0 - smoothstep(0.85, 1.05, off));
      c += ${lin(0x9fd8c8)} * uStones.z * (chev*(1.0 - done)*0.6 + done*((1.0 - smoothstep(0.1, 0.35, off)) + (1.0 - smoothstep(0.2, 1.6, off))*0.2)*1.3);
    }
  }
  for (int i = 0; i < ${FIRES}; i++) {
    if (uFires[i].w <= 0.0) break;
    float d = length(w.xz - uFires[i].xy) / uFires[i].z;
    // Too far off to light this bit.
    if (d > 3.2) continue;
    float flick = 0.8 + 0.2*sin(uTime*13.0 + float(i)*2.0 + w.x*2.0);
    c += (${lin(0xff7a1e)} * (1.0 - smoothstep(0.55, 1.05, d)) * 1.5 + ${lin(0xff5a10)} * exp(-d*d*0.7) * 0.5) * uFires[i].w * flick;
  }
  for (int i = 0; i < 4; i++) {
    if (uRings[i].w <= 0.0) break;
    vec2 q = w.xz - uRings[i].xy;
    float d = length(q) - uRings[i].z + sin(atan(q.y, q.x)*23.0 + uRings[i].z)*0.14;
    float ridge = 1.0 - smoothstep(0.06, 0.62, abs(d));
    float crest = 1.0 - smoothstep(0.0, 0.18, abs(d));
    c += (mix(${lin(0x4cb8ff)}, ${lin(0xdcf8ff)}, crest) * ridge * 2.1 + ${lin(0x52c2ff)} * smoothstep(-3.2, 0.0, d) * step(d, 0.0) * 0.42) * uRings[i].w;
  }
  for (int i = 0; i < 12; i++) {
    if (uMarks[i].w <= 0.0) break;
    float d = length(w.xz - uMarks[i].xy) / uMarks[i].w;
    float outer = 1.0 - smoothstep(0.015, 0.1, abs(d - 1.0));
    float fillEdge = 1.0 - smoothstep(0.015, 0.09, abs(d - uMarks[i].z));
    float center = 1.0 - smoothstep(0.05, 0.14, d);
    // High-contrast arctic cobalt border & vivid cyan countdown ring so hail pops cleanly on snow.
    c += ${lin(0x1858d6)} * (outer * 1.85 + step(d, uMarks[i].z) * 0.36) + ${lin(0x64dcff)} * (fillEdge * 1.45 + center * 0.9);
  }
  if (uGust.w > 0.0) {
    float al = dot(w.xz, uGust.xy), ac = dot(w.xz, vec2(-uGust.y, uGust.x));
    float st = smoothstep(0.6, 0.85, vnoise(vec2(al*0.13 - uGust.z, ac*1.5 + sin(al*0.2)*0.8)));
    // Streaks of blown snow, not sheets of it.
    st *= 0.25 + smoothstep(0.35, 0.75, vnoise(vec2(al*0.7 - uGust.z*2.2, ac*5.0)));
    c += ${lin(0xdfeaff)} * st * uGust.w * 0.55;
  }
  if (uLane.w > 0.0) {
    vec2 q = w.xz - uLane.xy;
    vec2 f = vec2(cos(uLane.z), sin(uLane.z));
    float al = dot(q, f), si = abs(dot(q, vec2(-f.y, f.x)));
    float rail = 1.0 - smoothstep(0.04, 0.28, abs(si - 1.92));
    float railCore = 1.0 - smoothstep(0.0, 0.09, abs(si - 1.92));
    // Forward-pointing warning chevrons marching down the charge lane.
    float ch = fract((al - si * 0.62) * 0.31 - uTime * 2.15);
    float chev = smoothstep(0.04, 0.12, ch) * (1.0 - smoothstep(0.32, 0.44, ch)) * (1.0 - smoothstep(1.55, 1.88, si));
    float inside = step(si, 1.92);
    float span = step(3.8, al) * (1.0 - smoothstep(30.0, 52.0, al)) * uLane.w;
    c += (mix(${lin(0xd8222a)}, ${lin(0xff8a58)}, railCore * 0.65) * rail * 1.4 + ${lin(0xff4234)} * (chev * 0.52 + inside * 0.14)) * span;
  }
  return c;
}
`;

const two = (): THREE.Vector4[] => [new THREE.Vector4(), new THREE.Vector4()];
export const shared = {
  uTitle: { value: 0 },
  uPlay: { value: two() },
  uHill: { value: two() },
  uLap: { value: two() },
  uPair: { value: 0 },
  uWaves: { value: Array.from({ length: WAVES }, () => new THREE.Vector4()) },
  uWaveCol: { value: Array.from({ length: WAVES }, () => new THREE.Color()) },
  uStones: { value: new THREE.Vector4() },
  uTurn: { value: 0 },
  uFires: { value: Array.from({ length: FIRES }, () => new THREE.Vector4()) },
  uLane: { value: new THREE.Vector4() },
  uRings: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
  uMarks: { value: Array.from({ length: 12 }, () => new THREE.Vector4()) },
  uGust: { value: new THREE.Vector4(1, 0, 0, 0) },
  uSide: { value: new THREE.Vector2(1, -1) },
  uWinter: { value: 0 },
  uTidal: { value: 0 },
  /** Where the water stands. */
  uSea: { value: -0.7 },
  uTime: { value: 0 },
  uCloud: { value: 0.5 },
  uMist: { value: new THREE.Color(0xc9a9b0) },
  uRim: { value: new THREE.Color(0xffc890) },
};

/** The rules' height grid as a texture, for anything the graphics card places itself. */
const baked = new Map<PlaceId, THREE.DataTexture>();
export function heightTexture(place: Place): THREE.DataTexture {
  const had = baked.get(place.id);
  if (had) return had;
  const src = terrain(place).h;
  const half = new Uint16Array(src.length);
  for (let i = 0; i < src.length; i++) half[i] = THREE.DataUtils.toHalfFloat(src[i]!);
  const tex = new THREE.DataTexture(half, GRID_N, GRID_N, THREE.RedFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  baked.set(place.id, tex);
  return tex;
}
export const HEIGHT = /* glsl */ `
uniform sampler2D uHeight;
float groundAt(vec2 p){ return texture2D(uHeight, ((p + ${GRID_HALF.toFixed(1)}) / ${(GRID_HALF * 2).toFixed(1)} * ${(GRID_N - 1).toFixed(1)} + 0.5) / ${GRID_N.toFixed(1)}).r; }
`;
