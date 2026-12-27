/** The Cailleach. Taller than a house, older than the hills, and in no hurry. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Boss } from '../sim/bosses.ts';
import { lin, NOISE, shared } from './glsl.ts';
import { paintedGeometry } from './world.ts';

export class CroneModel {
  readonly root = new THREE.Group();
  /** Where the tip of her staff is, for sparks. */
  readonly tip = new THREE.Vector3();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly staff = new THREE.Group();
  private readonly crystal: THREE.Mesh;
  private readonly eye: THREE.MeshBasicMaterial;
  private readonly u = { uThaw: { value: 0 }, uFlash: { value: 0 }, uWalk: { value: 0 }, uGone: { value: 0 } };
  private readonly light = new THREE.PointLight(0x8fd8ff, 0, 18, 1.5);
  private sink = 0;
  private raise = 0;

  constructor() {
    const cloth = (color: number, plaid: number, sway: number): THREE.MeshLambertMaterial => {
      const m = new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, this.u, { uTime: shared.uTime, uRim: shared.uRim, uPlaid: { value: plaid }, uSway: { value: sway } });
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vP; uniform float uTime, uSway, uWalk;')
          .replace('#include <begin_vertex>', /* glsl */ `
            vec3 transformed = position; vP = position;
            float an = atan(position.z, position.x), low = (1.0 - smoothstep(0.0, 4.6, position.y));
            float fold = sin(an*9.0)*0.13 + sin(an*4.0 + uTime*1.3)*0.1;
            transformed.xz *= 1.0 + fold*low*uSway;
            transformed.z -= low*low*uSway*(0.5*uWalk + 0.12*sin(uTime*1.7 + position.x));
            transformed.y += low*0.12*sin(an*7.0 + uTime*2.0)*uSway;`);
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vP; uniform float uThaw, uFlash, uPlaid, uGone; uniform vec3 uRim;\n${NOISE}`)
          .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
            float an = atan(vP.z, vP.x) * 5.0;
            if (uGone > 0.0 && fbm(vP.xy*1.7 + vP.z) < uGone) discard;
            float ta = step(0.72, fract(an)) + step(0.72, fract(vP.y*1.35)), tl = step(0.93, fract(an + 0.35)) + step(0.93, fract(vP.y*1.35 + 0.35));
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*0.55 + ${lin(0x16243c)}*0.4, ta*0.4*uPlaid);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0xc9dcec)}, tl*0.4*uPlaid);
            float frost = smoothstep(0.42, 0.7, fbm(vP.xy*1.6 + vP.z)) * (1.0 - smoothstep(0.0, 4.0, vP.y));
            float hemTrim = (1.0 - smoothstep(0.0, 0.16, abs(vP.y - 0.55))) * uPlaid;
            diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0xe6f4ff)}, frost*(1.0 - uThaw)*0.85);
            diffuseColor.rgb = mix(diffuseColor.rgb, ${lin(0xdff6ff)}, hemTrim * 0.65);`)
          .replace('#include <emissivemap_fragment>', /* glsl */ `
            float rim = pow(1.0 - min(1.0, abs(dot(normalize(vNormal), normalize(vViewPosition)))), 2.2);
            float hemGlow = (1.0 - smoothstep(0.0, 0.22, abs(vP.y - 0.55))) * uPlaid * 0.28;
            totalEmissiveRadiance += mix(${lin(0x64ccff)}*(rim*0.95 + hemGlow), ${lin(0xff8a3a)}*(rim*1.15 + 0.16), uThaw) + vec3(uFlash)*0.5;`);
      };
      return m;
    };
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = true;
      to.add(o);
      return o;
    };
    // Facing +z.
    const line = (pts: [number, number][]): THREE.LatheGeometry => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 40);
    mesh(line([[1.75, 0.05], [1.55, 0.7], [1.2, 2], [0.95, 3.1], [0.86, 3.9], [0.5, 4.5]]), cloth(0x38517c, 1, 1), this.body);
    mesh(line([[1.42, 2.35], [1.24, 3], [1.02, 3.9], [0.62, 4.6], [0.4, 4.75]]).translate(0, 0, -0.06), cloth(0x6d86a8, 1, 0.55), this.body);

    this.head.position.set(0, 4.75, 0.18);
    this.body.add(this.head);
    const skin = new THREE.MeshLambertMaterial({ color: 0x7ea3c8, emissive: 0x14263c });
    const face = mergeGeometries([
      new THREE.SphereGeometry(0.46, 16, 12).scale(0.9, 1.12, 0.95),
      new THREE.ConeGeometry(0.12, 0.5, 7).rotateX(1.95).translate(0, -0.04, 0.56),
      new THREE.SphereGeometry(0.17, 8, 6).scale(1, 0.8, 1).translate(0, -0.42, 0.3),
      new THREE.CylinderGeometry(0.07, 0.07, 0.62, 6).rotateZ(Math.PI / 2).translate(0, 0.22, 0.4),
    ])!;
    mesh(face, skin, this.head);
    this.eye = new THREE.MeshBasicMaterial({ color: 0xffffff });
    // One eye in the middle, as the stories have it.
    mesh(new THREE.SphereGeometry(0.15, 12, 10).translate(0, 0.09, 0.4), this.eye, this.head).castShadow = false;
    mesh(new THREE.SphereGeometry(0.72, 20, 14, 0, Math.PI * 2, 0, 2.1).scale(1, 1.12, 1.05).rotateX(-0.72), cloth(0x4a6590, 0, 0), this.head);
    const hair: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 16; i++) {
      const s = i % 2 ? 1 : -1;
      const k = Math.floor(i / 2) / 7;
      hair.push(paintedGeometry(new THREE.ConeGeometry(0.1, 1.5 + k * 1.1, 5).rotateX(Math.PI).translate(s * (0.34 + k * 0.2), -0.7 - k * 0.4, 0.32 - k * 0.5), i % 3 ? 0xf2f6fa : 0xc8d6e4));
    }
    mesh(mergeGeometries(hair)!, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x2a3440 }), this.head);

    this.staff.position.set(1.25, 3.35, 0.55);
    this.body.add(this.staff);
    const wood = new THREE.MeshLambertMaterial({ color: 0x5d5048 });
    mesh(mergeGeometries([
      new THREE.CylinderGeometry(0.09, 0.13, 6.2, 7).translate(0, -0.2, 0),
      new THREE.TorusGeometry(0.42, 0.08, 6, 14, 4.6).translate(0, 3.25, 0),
      new THREE.CylinderGeometry(0.17, 0.24, 1.3, 7).rotateZ(1.15).translate(-0.6, 0.2, -0.1),
      new THREE.SphereGeometry(0.2, 8, 6).translate(0, 0, 0),
    ].map((g) => { const n = g.toNonIndexed(); n.deleteAttribute('uv'); return n; }))!, wood, this.staff);
    this.crystal = mesh(new THREE.OctahedronGeometry(0.3, 0).scale(0.8, 1.5, 0.8).translate(0, 3.25, 0), new THREE.MeshBasicMaterial({ color: 0xffffff }), this.staff);
    this.light.position.set(0, 3.4, 0.6);
    this.staff.add(this.light);
    this.root.add(this.body);
    this.root.visible = false;
  }

  /** How hard it lights up when hit. */
  dazzle = 1;

  update(b: Boss | null, a: number, dt: number, time: number, gone: number): void {
    this.root.visible = b !== null && gone < 3.2;
    this.light.intensity = b && !gone ? 60 : 0;
    if (!b) return;
    this.root.position.set(b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.pz + (b.z - b.pz) * a);
    this.root.rotation.y = Math.PI / 2 - b.heading;
    const ease = Math.min(1, dt * 7);
    const pace = Math.min(1, b.speed / 5);
    this.sink += ((b.mode === 'kneel' || gone ? 1 : 0) - this.sink) * ease;
    const up = b.mode === 'slam' ? Math.min(1, (0.95 - b.t) * 1.8) : b.mode === 'snuff' ? 0.55 : 0;
    this.raise += (up - this.raise) * (up < this.raise ? Math.min(1, dt * 20) : ease);
    const sway = Math.sin(time * 4.2) * pace;
    this.body.scale.y = 1 - this.sink * 0.3;
    this.body.rotation.set(0.05 + pace * 0.07 + this.sink * 0.22 - this.raise * 0.1, 0, sway * 0.035);
    this.body.position.y = Math.abs(sway) * 0.12;
    this.head.rotation.set(this.sink * 0.5 - this.raise * 0.35, Math.sin(time * 0.7) * 0.18, 0);
    this.staff.position.y = 3.35 + this.raise * 1.5 - this.sink * 0.5;
    this.staff.rotation.set(-this.raise * 0.35 + this.sink * 0.4, 0, -0.06 + sway * 0.05);
    const warm = Math.min(1, b.thaw);
    this.u.uThaw.value += (warm - this.u.uThaw.value) * ease;
    this.u.uFlash.value = b.flash > 0 ? 0.5 * this.dazzle : 0;
    this.u.uWalk.value = pace;
    this.u.uGone.value = Math.min(1, gone * 0.45);
    const pulse = b.mode === 'slam' ? 3.4 : 1.7 + Math.sin(time * 5) * 0.25;
    const glow = (this.crystal.material as THREE.MeshBasicMaterial).color;
    glow.set(warm > 0.05 ? 0xffb070 : 0x9fe4ff).multiplyScalar(pulse);
    this.eye.color.set(warm > 0.05 ? 0xffd9a0 : 0xbff0ff).multiplyScalar(1.7);
    this.light.color.set(warm > 0.05 ? 0xffa860 : 0x8fd8ff);
    this.crystal.getWorldPosition(this.tip).y += 3.25;
  }
}
