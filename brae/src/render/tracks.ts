/** Roads, paths and burns: the lines that join one part of a moor to another. */
import * as THREE from 'three';
import { GRID_HALF, terrain } from '../sim/terrain.ts';
import type { Place, Track } from '../sim/terrain.ts';
import { cloudy, LOOKUP } from './bake.ts';
import { lin, shared } from './glsl.ts';

const ACROSS = 1024;
const curve = (t: Track): THREE.CatmullRomCurve3 => new THREE.CatmullRomCurve3(t.along.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');

/** A plan of them all: how near the middle of a road (red), path (green) or burn (blue) each spot is. */
export function plan(place: Place): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = ACROSS;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, ACROSS, ACROSS);
  g.lineCap = g.lineJoin = 'round';
  g.globalCompositeOperation = 'lighten';
  const at = (v: number): number => ((v + GRID_HALF) / (GRID_HALF * 2)) * ACROSS;
  for (const t of place.tracks) {
    const line = new Path2D();
    for (const [i, p] of curve(t).getSpacedPoints(120).entries()) i ? line.lineTo(at(p.x), at(p.z)) : line.moveTo(at(p.x), at(p.z));
    for (let k = 1; k <= 12; k++) {
      const v = Math.round((k / 12) * 255);
      g.strokeStyle = t.kind === 'road' ? `rgb(${v},0,0)` : t.kind === 'path' ? `rgb(0,${v},0)` : `rgb(0,0,${v})`;
      g.lineWidth = (t.wide * 1.35 * (1 - (k - 1) / 12) * ACROSS) / (GRID_HALF * 2);
      g.stroke(line);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.flipY = false;
  tex.generateMipmaps = false;
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** Running water, laid along the ground. */
export function burns(place: Place): THREE.Mesh | null {
  const all = place.tracks.filter((t) => t.kind === 'burn');
  if (!all.length) return null;
  const g = terrain(place);
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (const t of all) {
    const c = curve(t);
    const long = c.getLength();
    const n = Math.ceil(long / 1.1);
    let last = -1;
    for (let i = 0; i <= n; i++) {
      const p = c.getPointAt(i / n);
      const d = c.getTangentAt(i / n);
      const half = t.wide * (0.46 + 0.1 * Math.sin(i * 0.9));
      const at = pos.length / 3;
      for (const k of [-1, -0.33, 0.33, 1]) {
        const x = p.x - d.z * half * k;
        const z = p.z + d.x * half * k;
        pos.push(x, g.height(x, z) + 0.05, z);
        uv.push(k, (i / n) * long);
      }
      if (last >= 0) for (let j = 0; j < 3; j++) index.push(last + j, last + j + 1, at + j, at + j, last + j + 1, at + j + 1);
      last = at;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  const m = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { ...shared, uSky: { value: new THREE.Color() }, uSunny: { value: new THREE.Color() }, uFogC: { value: new THREE.Color() }, uFar: { value: new THREE.Vector2(40, 125) }, uCloudy: { value: cloudy }, uMoor: { value: null } },
    vertexShader: 'varying vec2 vU; varying vec2 vP; varying float vD; void main(){ vU = uv; vP = position.xz; vec4 m = viewMatrix*vec4(position,1.0); vD = -m.z; gl_Position = projectionMatrix*m; }',
    fragmentShader: /* glsl */ `
      varying vec2 vU; varying vec2 vP; varying float vD; uniform vec3 uSky, uSunny, uFogC, uRim; uniform vec2 uFar; uniform float uTime;
      ${LOOKUP}
      void main(){
        float run = vU.y - uTime*2.1;
        float a = cloudy(vec2(vU.x*2.2, run*0.55)), b = cloudy(vec2(vU.x*4.1 + 5.0, run*1.25 + 3.0));
        float edge = 1.0 - abs(vU.x) + (cloudy(vP*1.7) - 0.5)*0.7;
        vec3 c = mix(${lin(0x4d4a34)}, ${lin(0x1c3a48)}, smoothstep(0.1, 0.8, edge)) * (0.4 + 0.6*dot(uSunny, vec3(0.33)));
        c = mix(c, uSky, 0.34 + 0.4*(a - 0.5));
        // Peaty water with white threads where it goes over a stone.
        c += (uRim*0.5 + uSunny*0.45) * smoothstep(0.6, 0.72, a*0.55 + b*0.45) * 0.75;
        c = mix(c, uFogC, smoothstep(uFar.x, uFar.y, vD));
        gl_FragColor = vec4(c, smoothstep(0.02, 0.3, edge)*0.88);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  m.renderOrder = 4;
  return m;
}

/** Everybody else's road stops at the dyke. Where it comes through there is a gate. */
export function gates(place: Place, r: number): number[] {
  const out: number[] = [];
  for (const t of place.tracks) {
    if (t.kind === 'path') continue;
    const pts = curve(t).getSpacedPoints(200);
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1]!, pts[i]!];
      if (Math.hypot(a.x, a.z) < r !== Math.hypot(b.x, b.z) < r) out.push(Math.atan2(a.z, a.x));
    }
  }
  return out;
}
/** Every so often along the roads, a spot at the side and which way the road is going there. */
export function verge(place: Place, every: number, out: number): { x: number; z: number; a: number }[] {
  const all: { x: number; z: number; a: number }[] = [];
  for (const t of place.tracks) {
    if (t.kind !== 'road') continue;
    const c = curve(t);
    const n = Math.floor(c.getLength() / every);
    for (let i = 1; i < n; i++) {
      const p = c.getPointAt(i / n);
      const d = c.getTangentAt(i / n);
      const side = i % 2 ? 1 : -1;
      all.push({ x: p.x - d.z * (t.wide / 2 + out) * side, z: p.z + d.x * (t.wide / 2 + out) * side, a: Math.atan2(d.z, d.x) });
    }
  }
  return all;
}
