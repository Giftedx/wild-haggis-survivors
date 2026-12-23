/** Somebody else's haggis, or yours from the last time: pale and see-through, running their run beside this one. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lin } from './glsl.ts';

export interface Rival { x: number; y: number; z: number; vx: number; vz: number }

export class Wraith {
  readonly root: THREE.Mesh;
  private readonly u = { uGait: { value: 0 }, uFade: { value: 0 } };
  private facing = 0;
  private last = { x: 0, y: 0, z: 0 };

  constructor() {
    const part = (g: THREE.BufferGeometry, bit = 0): THREE.BufferGeometry => {
      g.deleteAttribute('uv');
      return g.setAttribute('aBit', new THREE.BufferAttribute(new Float32Array(g.attributes.position!.count).fill(bit), 1));
    };
    const geo = mergeGeometries([
      part(new THREE.SphereGeometry(1, 22, 16).scale(0.9, 0.78, 1.08).translate(0, 1.02, 0)),
      part(new THREE.SphereGeometry(0.56, 16, 8).scale(1, 0.36, 1).translate(0, 1.86, 0.06)),
      part(new THREE.SphereGeometry(0.15, 8, 6).translate(0, 2.06, 0.06)),
      ...[-1, 1].map((s) => part(new THREE.SphereGeometry(0.17, 10, 8).translate(s * 0.3, 1.5, 0.86), 3)),
      ...[[-1, 0.42, 1], [-1, -0.42, 2], [1, 0.42, 2], [1, -0.42, 1]].map(([s, z, leg]) => part(new THREE.CylinderGeometry(0.14, 0.1, 0.8, 7).translate(s! * 0.44, 0.38, z!), leg)),
    ])!;
    this.root = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      transparent: true, uniforms: this.u,
      vertexShader: `attribute float aBit; varying float vEye; uniform float uGait; varying vec3 vN; varying vec3 vV; varying float vH;
        void main(){
          vec3 p = position; vH = p.y;
          vEye = step(2.5, aBit);
          if (aBit > 0.5 && aBit < 2.5) p.z += sin(uGait + aBit*3.14159)*0.4*(0.9 - p.y);
          vec4 m = modelViewMatrix*vec4(p, 1.0); vN = normalMatrix*normal; vV = -m.xyz; gl_Position = projectionMatrix*m;
        }`,
      fragmentShader: `uniform float uFade; varying float vEye; varying vec3 vN; varying vec3 vV; varying float vH;
        void main(){
          float e = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
          vec4 pale = vec4(mix(${lin(0x9fd4ff)}, ${lin(0xffffff)}, e)*(0.8 + 0.5*e), uFade*(0.42 + 0.55*smoothstep(0.25, 0.9, e))*smoothstep(-0.1, 0.7, vH));
          gl_FragColor = mix(pale, vec4(0.05, 0.09, 0.2, uFade), vEye);
#include <tonemapping_fragment>
#include <colorspace_fragment>
        }`,
    }));
    this.root.renderOrder = 6;
    this.root.visible = false;
  }

  /** Null when they are done, and they fade where they stood. `me` is you: they thin out when you run through each other. */
  update(r: Rival | null, me: { x: number; z: number }, dt: number): void {
    const near = r ? Math.hypot(r.x - me.x, r.z - me.z) : 9;
    const want = r ? Math.min(1, 0.35 + Math.max(0, near - 1.5) * 0.2) : 0;
    this.u.uFade.value += (want - this.u.uFade.value) * Math.min(1, dt * (r ? 6 : 1.6));
    this.root.visible = this.u.uFade.value > 0.02;
    if (r) {
      const v = Math.hypot(r.vx, r.vz);
      this.u.uGait.value = (this.u.uGait.value + v * dt * 2.1) % (Math.PI * 200);
      if (v > 0.6) {
        const to = Math.atan2(r.vx, r.vz);
        this.facing += Math.atan2(Math.sin(to - this.facing), Math.cos(to - this.facing)) * Math.min(1, dt * 10);
      }
      this.last = r;
    } else this.last = { ...this.last, y: this.last.y + dt * 1.2 };
    this.root.position.set(this.last.x, this.last.y + Math.abs(Math.sin(this.u.uGait.value)) * 0.14, this.last.z);
    this.root.rotation.y = this.facing;
  }
  gone(): void {
    this.u.uFade.value = 0;
    this.root.visible = false;
  }
}
