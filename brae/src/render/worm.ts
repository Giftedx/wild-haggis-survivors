/** The Stoor Worm. One long smooth body drawn through wherever its humps are, and a head with opinions. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORM } from '../sim/data.ts';
import type { Boss } from '../sim/bosses.ts';
import { lin, shared } from './glsl.ts';
import { paintedGeometry } from './world.ts';

const RINGS = 72;
const SIDES = 12;
const UP = new THREE.Vector3(0, 1, 0);

export class WormModel {
  readonly root = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private readonly body: THREE.Mesh;
  private readonly pos = new Float32Array((RINGS + 1) * SIDES * 3);
  private readonly nor = new Float32Array((RINGS + 1) * SIDES * 3);
  private readonly path = new THREE.CatmullRomCurve3(Array.from({ length: WORM.humps + 3 }, () => new THREE.Vector3()), false, 'catmullrom', 0.5);
  private readonly u = { uFlash: { value: 0 }, uGone: { value: 0 }, uDry: { value: 0 } };
  private readonly eyes: THREE.MeshBasicMaterial;
  private rise = 0;
  private gape = 0;
  /** How hard it lights up when hit. */
  dazzle = 1;

  constructor() {
    const g = new THREE.BufferGeometry();
    const at = new Float32Array((RINGS + 1) * SIDES * 2);
    const index: number[] = [];
    for (let i = 0; i <= RINGS; i++) {
      for (let j = 0; j < SIDES; j++) {
        at.set([i / RINGS, j / SIDES], (i * SIDES + j) * 2);
        if (i === RINGS) continue;
        const [a, b, c, d] = [i * SIDES + j, i * SIDES + ((j + 1) % SIDES), (i + 1) * SIDES + j, (i + 1) * SIDES + ((j + 1) % SIDES)];
        index.push(a, c, b, b, c, d);
      }
    }
    g.setIndex(index);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAt', new THREE.BufferAttribute(at, 2));
    const hide = (skin: boolean): THREE.MeshLambertMaterial => {
      const m = new THREE.MeshLambertMaterial({ vertexColors: !skin, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.u, { uRim: shared.uRim });
        if (skin) s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aAt; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = aAt;');
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\n${skin ? 'varying vec2 vAt;' : ''} uniform float uFlash, uGone, uDry; uniform vec3 uRim;`)
          .replace('#include <color_fragment>', skin ? /* glsl */ `
            // Dark marine-emerald back, sunlit kelp-green saddles, creamy belly, and golden dorsal ridge.
            float top = cos(vAt.y*6.28318), len = vAt.x*30.0;
            float saddle = smoothstep(0.32, 0.62, sin(len*1.5)*0.5 + 0.5 + top*0.14);
            diffuseColor.rgb = mix(${lin(0x215c5a)}, ${lin(0x4ea364)}, saddle);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0x163842)}, smoothstep(0.72, 0.94, top)*0.68);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0xdca848)}, smoothstep(0.92, 0.995, top)*0.48);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0xe8dea8)}, (1.0 - smoothstep(-0.6, -0.25, top)));
            vec2 sc = vec2(len*2.4, vAt.y*18.0); sc.x += 0.5*mod(floor(sc.y), 2.0);
            diffuseColor.rgb *= 0.84 + 0.28*(1.0 - smoothstep(0.18, 0.5, length(fract(sc) - 0.5)));` : '#include <color_fragment>')
          .replace('#include <emissivemap_fragment>', /* glsl */ `
            float ndv = abs(dot(normalize(vNormal), normalize(vViewPosition)));
            float rim = pow(1.0 - min(1.0, ndv), 2.2);
            float wetSheen = pow(max(0.0, ndv), 7.0) * (1.0 - uDry) * 0.14;
            totalEmissiveRadiance += diffuseColor.rgb*0.12 + uRim*(rim*0.48 + wetSheen) + ${lin(0xffa040)}*uDry*(0.1 + rim*0.5) + vec3(1.0, 0.8, 0.6)*uFlash*0.6;`);
      };
      return m;
    };
    this.body = new THREE.Mesh(g, hide(true));
    this.body.castShadow = true;
    this.body.frustumCulled = false;

    // Facing +z.
    const ball = (r: number, x: number, y: number, z: number, c: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => paintedGeometry(new THREE.SphereGeometry(r, 14, 10).scale(sx, sy, sz).translate(x, y, z), c);
    const G = 0x35806a;
    const parts = [
      ball(1.1, 0, 0.15, 0, G, 1, 0.9, 1.15), ball(0.86, 0, 0.12, 1.25, 0x3f8f6c, 1.02, 0.62, 1.35), ball(0.5, 0, 0.32, 2.15, 0x4f9a62, 1.25, 0.72, 0.8),
      ball(0.12, -0.27, 0.56, 2.42, 0x1c3a3c), ball(0.12, 0.27, 0.56, 2.42, 0x1c3a3c),
    ];
    for (const s of [-1, 1]) {
      // Brows, so you know its mind. Then lugs like fins.
      parts.push(paintedGeometry(new THREE.CapsuleGeometry(0.15, 0.6, 3, 7).rotateZ(Math.PI / 2 - s * 0.45).translate(s * 0.55, 1.12, 0.82), 0x1c4048));
      parts.push(paintedGeometry(new THREE.ConeGeometry(0.55, 1.5, 4).scale(1, 1, 0.16).rotateZ(-s * 1.15).rotateY(s * 0.45).translate(s * 1.5, 0.75, -0.35), 0xe2a24a));
      parts.push(paintedGeometry(new THREE.ConeGeometry(0.17, 0.9, 7).rotateX(-0.6).translate(s * 0.42, 1.4, -0.3), 0xf0e6c8));
      for (let k = 0; k < 4; k++) parts.push(paintedGeometry(new THREE.ConeGeometry(0.1, 0.34, 5).rotateX(Math.PI).translate(s * (0.72 - k * 0.1), -0.33, 1.0 + k * 0.4), 0xfffaf0));
      for (let k = 0; k < 3; k++) parts.push(ball(0.13 + (k % 2) * 0.05, s * (0.75 + k * 0.08), 0.35 + k * 0.16, 1.3 - k * 0.5, 0xd8d2c0, 1, 0.8, 1));
    }
    // It has been through a few harbours.
    parts.push(paintedGeometry(new THREE.TorusGeometry(0.5, 0.17, 8, 18).rotateX(1.35).translate(0.42, 1.52, -0.3), 0xff6a24), paintedGeometry(new THREE.TorusGeometry(0.505, 0.172, 8, 4, 0.7).rotateX(1.35).translate(0.42, 1.52, -0.3), 0xffffff));
    const skull = new THREE.Mesh(mergeGeometries(parts)!, hide(false));
    const chin = new THREE.Mesh(mergeGeometries([
      ball(0.74, 0, -0.1, 1.0, 0xe6dca6, 0.95, 0.4, 1.45), ball(0.5, 0, 0.02, 1.0, 0xd84a5a, 0.95, 0.3, 1.5),
      ...[-2, -1, 0, 1, 2].map((k) => paintedGeometry(new THREE.ConeGeometry(0.13, 1.1 - Math.abs(k) * 0.18, 4).rotateX(Math.PI + 0.2).translate(k * 0.22, -0.72, 1.1), k % 2 ? 0x5a7a2c : 0x3f5f24)),
    ])!, hide(false));
    this.jaw.position.set(0, -0.2, 0);
    this.jaw.add(chin);
    this.eyes = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const balls = new THREE.Mesh(mergeGeometries([-1, 1].map((s) => new THREE.SphereGeometry(0.27, 12, 10).translate(s * 0.55, 0.86, 0.85)))!, this.eyes);
    const slits = new THREE.Mesh(mergeGeometries([-1, 1].map((s) => new THREE.SphereGeometry(0.13, 8, 8).scale(0.55, 1.35, 0.7).translate(s * 0.58, 0.88, 1.06)))!, new THREE.MeshBasicMaterial({ color: 0x14141a }));
    skull.castShadow = chin.castShadow = true;
    this.head.add(skull, this.jaw, balls, slits);
    this.root.add(this.head, this.body);
    this.root.visible = false;
  }

  /** `floor` gives the height of the ground. */
  update(b: Boss | null, a: number, dt: number, time: number, sea: number, floor: (x: number, z: number) => number, gone: number): void {
    this.root.visible = b !== null && gone < 3.4;
    if (!b) return;
    const ease = Math.min(1, dt * 5);
    const dry = b.mode === 'beached' || gone > 0;
    this.rise += ((dry ? 0 : b.mode === 'aim' ? 1.35 : b.mode === 'charge' ? 0.35 : 1) - this.rise) * ease;
    this.gape += ((b.mode === 'aim' || b.mode === 'charge' ? 0.75 : dry ? 0.32 + Math.sin(time * 7) * 0.14 : 0.1 + Math.max(0, Math.sin(time * 1.3)) * 0.12) - this.gape) * Math.min(1, dt * 9);
    this.u.uFlash.value = b.flash > 0 ? 0.6 * this.dazzle : 0;
    this.u.uDry.value += ((b.mode === 'beached' ? 1 : 0) - this.u.uDry.value) * ease;
    this.eyes.color.set(b.mode === 'beached' ? 0xf4efe0 : b.raged ? 0xff9a40 : 0xffe27a).multiplyScalar(dry ? 0.9 : 1.35);

    const hx = b.px + (b.x - b.px) * a;
    const hz = b.pz + (b.z - b.pz) * a;
    const base = b.py + (b.y - b.py) * a;
    const fx = Math.cos(b.heading);
    const fz = Math.sin(b.heading);
    const lift = this.rise * 3.1;
    const sink = -Math.max(0, gone - 0.6) * 1.7;
    const nod = dry ? Math.abs(Math.sin(time * 9)) * 0.25 * (gone ? 0 : 1) : Math.sin(time * 2.2) * 0.18;
    this.head.position.set(hx + fx * 0.6 * this.rise, base + 0.75 + lift + nod + sink, hz + fz * 0.6 * this.rise);
    this.head.rotation.set(0.05 + this.rise * 0.22, Math.PI / 2 - b.heading, dry ? Math.sin(time * 6) * 0.12 : Math.sin(time * 1.7) * 0.06, 'YXZ');
    this.head.scale.setScalar(1.25);
    this.jaw.rotation.x = this.gape;

    // Out of the back of the head, down the neck, then up and down through the water behind.
    const p = this.path.points;
    p[0]!.set(this.head.position.x + fx * 0.2, this.head.position.y - 0.05, this.head.position.z + fz * 0.2);
    p[1]!.set(hx - fx * 0.9, base + 0.35 + lift * 0.62 + sink, hz - fz * 0.9);
    for (const [i, h] of b.humps.entries()) {
      const x = h.px + (h.x - h.px) * a;
      const z = h.pz + (h.z - h.pz) * a;
      const thrash = dry && !gone ? Math.sin(time * 11 - i * 1.1) * 0.28 : 0;
      const ground = floor(x, z);
      const wave = Math.sin(i * 1.55 - time * 3.2) * 0.95 - 0.12;
      p[i + 2]!.set(x - fz * thrash, (dry ? ground + 0.55 + Math.abs(thrash) : Math.max(ground + 0.3, sea + wave)) + sink, z + fx * thrash);
    }
    const last = b.humps[b.humps.length - 1]!;
    const { tail } = this;
    tail.copy(p[p.length - 2]!).sub(p[p.length - 3]!).setY(0.35);
    p[p.length - 1]!.set(last.x, 0, last.z).setY(p[p.length - 2]!.y).add(tail);

    let k = 0;
    for (let i = 0; i <= RINGS; i++) {
      const t = i / RINGS;
      this.path.getPoint(t, at);
      this.path.getTangent(t, along);
      side.crossVectors(UP, along).normalize();
      over.crossVectors(along, side);
      const fat = 1.12 * Math.min(1, 0.72 + t * 2.2) * Math.pow(1 - t, 0.55) + 0.05;
      // A comb of fins down the back. The tail ends in a flat paddle.
      const comb = Math.abs(((t * 26) % 1) - 0.5) * 2;
      const paddle = Math.max(0, 1 - Math.abs(t - 0.955) / 0.05);
      for (let j = 0; j < SIDES; j++) {
        const n = (j / SIDES) * Math.PI * 2;
        const c = Math.cos(n);
        const s = Math.sin(n);
        const up = fat * (j === 0 ? 1 + comb * 0.62 : 1) * c;
        const out = fat * s + paddle * s * 0.75;
        this.pos[k] = at.x + over.x * up + side.x * out;
        this.pos[k + 1] = at.y + over.y * up + side.y * out;
        this.pos[k + 2] = at.z + over.z * up + side.z * out;
        this.nor[k] = over.x * c + side.x * s;
        this.nor[k + 1] = over.y * c + side.y * s;
        this.nor[k + 2] = over.z * c + side.z * s;
        k += 3;
      }
    }
    this.body.geometry.attributes.position!.needsUpdate = true;
    this.body.geometry.attributes.normal!.needsUpdate = true;
  }
  private readonly tail = new THREE.Vector3();
}
const at = new THREE.Vector3();
const along = new THREE.Vector3();
const side = new THREE.Vector3();
const over = new THREE.Vector3();
