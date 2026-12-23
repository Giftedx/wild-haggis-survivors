/** The star: one round animal, short legs on the right, long legs on the left, and real fur. */
import * as THREE from 'three';
import { lin, shared } from './glsl.ts';

const BODY: [number, number, number] = [0.74, 0.64, 0.92];
/** How far the uneven legs tip the body over on level ground. */
const LEAN = 0.36;

export class HaggisModel {
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly spin = new THREE.Group();
  private readonly legs: { pivot: THREE.Group; phase: number }[] = [];
  private readonly eyes: THREE.Group[] = [];
  private readonly lids: THREE.Mesh[] = [];
  private fur: THREE.InstancedMesh | null = null;
  private readonly wind = { value: new THREE.Vector3() };
  private readonly hot = { value: 0 };
  private readonly hurt = { value: 0 };
  private roll = -LEAN;
  private pitch = 0;
  private gait = 0;
  private turn = 0;
  private bounce = 0;

  constructor() {
    this.root.add(this.tilt);
    this.tilt.add(this.spin);
    this.spin.position.y = 1.02;
    const lam = (c: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: c });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = this.spin): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      to.add(o);
      return o;
    };
    // Facing +z, so his right is -x.
    for (const [side, z, phase] of [[-1, 0.42, 0], [-1, -0.42, Math.PI], [1, 0.42, Math.PI], [1, -0.42, 0]] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.44, -0.3, z);
      const len = side < 0 ? 0.42 : 0.92;
      add(new THREE.CylinderGeometry(0.13, 0.1, len, 8).translate(0, -len / 2, 0), lam(0x5a3418), 0, 0, 0, pivot);
      add(new THREE.SphereGeometry(0.16, 8, 6).scale(1, 0.6, 1.35), lam(0x2a1a12), 0, -len, 0.05, pivot);
      this.spin.add(pivot);
      this.legs.push({ pivot, phase });
    }
    const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555048 });
    const black = new THREE.MeshBasicMaterial({ color: 0x120c0a });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(s * 0.29, 0.5, 0.6);
      add(new THREE.SphereGeometry(0.27, 16, 12), white, 0, 0, 0, e);
      add(new THREE.SphereGeometry(0.15, 12, 10), black, -s * 0.03, 0.07, 0.17, e);
      add(new THREE.SphereGeometry(0.05, 6, 6), glint, 0.05, 0.19, 0.27, e);
      const lid = add(new THREE.SphereGeometry(0.29, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam(0x8a5a26), 0, 0, 0, e);
      this.lids.push(lid);
      this.eyes.push(e);
      this.spin.add(e);
    }
    add(new THREE.SphereGeometry(0.2, 12, 8).scale(1.2, 0.85, 0.9), lam(0xe8927c), 0, 0.12, 0.98);
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.04, 6, 5), black, s * 0.08, 0.15, 1.15);
    // A blue bonnet with a red toorie, so you can find him in any crowd.
    const hat = new THREE.Group();
    hat.position.set(-0.04, 0.72, 0.06);
    hat.rotation.set(-0.2, 0, 0.2);
    add(new THREE.CylinderGeometry(0.44, 0.38, 0.12, 18), lam(0xe9e2d2), 0, 0, 0, hat);
    add(new THREE.SphereGeometry(0.56, 18, 10).scale(1, 0.34, 1), lam(0x1f4fa8), 0.03, 0.12, 0, hat);
    add(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshLambertMaterial({ color: 0xe8283f, emissive: 0x5a0a14 }), 0.03, 0.34, 0, hat);
    this.spin.add(hat);
    this.setDetail(true);
  }

  setDetail(high: boolean): void {
    if (this.fur) {
      this.spin.remove(this.fur);
      this.fur.geometry.dispose();
      (this.fur.material as THREE.Material).dispose();
      this.fur.dispose();
    }
    const shells = high ? 20 : 11;
    const geo = new THREE.SphereGeometry(1, 36, 26).scale(...BODY);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) * 0.86);
    geo.computeVertexNormals();
    geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(shells).map((_, i) => i / (shells - 1)), 1));
    const mat = new THREE.MeshLambertMaterial();
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { uWind: this.wind, uHot: this.hot, uHurt: this.hurt, uRim: shared.uRim, uTime: shared.uTime });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aShell; varying float vS; varying vec3 vP; uniform vec3 uWind; uniform float uTime;')
        .replace('#include <begin_vertex>', /* glsl */ `
          vS = aShell; vP = position;
          vec3 bend = uWind + vec3(0.0, -0.1, 0.0) + 0.03*vec3(sin(uTime*5.0 + position.z*6.0), 0.0, cos(uTime*4.0 + position.x*6.0));
          vec3 transformed = position + (normal*0.25 + bend*aShell*0.8) * aShell;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vS; varying vec3 vP; uniform float uHot; uniform float uHurt; uniform vec3 uRim;
          float h31(vec3 p){ p = fract(p*0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x + p.y + p.z)); }`)
        .replace('#include <color_fragment>', /* glsl */ `
          vec3 q = normalize(vP) * 21.0; vec3 id = floor(q); vec3 f = fract(q) - 0.5;
          float strand = h31(id);
          if (vS > 0.02 && (strand < vS*0.92 || length(f) > mix(0.78, 0.2, vS))) discard;
          float patchy = 0.5 + 0.5*sin(vP.x*5.0 + sin(vP.z*4.0)*2.0);
          vec3 root = ${lin(0x4a2a12)}, tip = mix(${lin(0xc07e2e)}, ${lin(0xe8b45a)}, patchy*0.6 + strand*0.4);
          diffuseColor.rgb = mix(root, tip, pow(vS, 0.8)) * (0.75 + 0.35*strand);`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewPosition)), 0.0), 2.0);
          totalEmissiveRadiance += uRim*rim*vS*0.35 + ${lin(0xffa23a)}*uHot*vS*vS*(0.5 + rim*1.4) + vec3(1.0,0.35,0.25)*uHurt*0.9;`);
    };
    const fur = new THREE.InstancedMesh(geo, mat, shells);
    const id = new THREE.Matrix4();
    for (let i = 0; i < shells; i++) fur.setMatrixAt(i, id);
    fur.castShadow = false;
    fur.receiveShadow = true;
    fur.frustumCulled = false;
    const core = new THREE.Mesh(new THREE.SphereGeometry(1.08, 14, 10).scale(...BODY), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    core.castShadow = true;
    fur.add(core);
    this.spin.add(fur);
    this.fur = fur;
  }

  update(o: {
    x: number; y: number; z: number; vx: number; vz: number; heading: number; gx: number; gz: number; dt: number; time: number;
    stride: number; wobble: number; tumbling: boolean; dizzy: boolean; airborne: boolean; vy: number; hurt: number; dead: boolean;
  }): void {
    const speed = Math.hypot(o.vx, o.vz);
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.y = Math.PI / 2 - o.heading;
    const c = Math.cos(o.heading);
    const s = Math.sin(o.heading);
    const ahead = o.gx * c + o.gz * s;
    const right = -o.gx * s + o.gz * c;
    const ease = Math.min(1, o.dt * 10);
    this.gait += speed * o.dt * 2.1;
    const jog = Math.min(1, speed / 5);

    // Ground up on the short-legged side cancels the lean exactly. Up on the other side doubles it.
    const lean = o.airborne ? -0.1 : Math.atan(right) - LEAN;
    this.roll += (lean - this.roll) * ease;
    this.pitch += ((o.airborne ? -o.vy * 0.05 : -Math.atan(ahead)) - this.pitch) * ease;
    const shake = o.wobble * Math.sin(o.time * 38) * 0.22 + (o.dizzy ? Math.sin(o.time * 14) * 0.2 : 0);
    this.tilt.rotation.set(this.pitch, 0, -this.roll + shake + Math.sin(this.gait) * 0.07 * jog);
    this.bounce = Math.abs(Math.sin(this.gait)) * 0.16 * jog;
    if (o.dead) {
      this.turn += (Math.PI - this.turn) * Math.min(1, o.dt * 5);
      this.spin.rotation.set(0, 0, this.turn);
      this.spin.position.y = 0.75;
    } else if (o.tumbling) {
      this.turn += o.dt * 15;
      this.spin.rotation.set(this.turn, 0, 0);
      this.spin.position.y = 0.95 + Math.abs(Math.sin(this.turn)) * 0.35;
    } else {
      this.turn = 0;
      this.spin.rotation.set(0, 0, 0);
      this.spin.position.y = 1.02 + this.bounce;
    }
    for (const l of this.legs) l.pivot.rotation.x = o.airborne || o.tumbling || o.dead ? Math.sin(o.time * 22 + l.phase) * 0.6 : Math.sin(this.gait + l.phase) * 0.85 * jog;
    const blink = o.dead || o.dizzy ? 1 : Math.max(0, 1 - Math.abs((o.time % 3.4) - 0.09) * 14);
    const squint = o.stride * 0.3;
    for (const l of this.lids) l.rotation.x = -0.75 + Math.max(blink, squint) * 1.55;
    for (const e of this.eyes) e.scale.setScalar(1 + o.wobble * 0.28);
    this.wind.value.set(0, 0.02, -Math.min(0.42, speed * 0.03));
    this.hot.value += ((o.stride > 0.86 ? 0.55 + 0.12 * Math.sin(o.time * 9) : 0) - this.hot.value) * Math.min(1, o.dt * 6);
    this.hurt.value = o.hurt;
  }
}
