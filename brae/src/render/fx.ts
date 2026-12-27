/** Sparks, dust, embers and everything in flight. */
import * as THREE from 'three';

/** Sends the graphics card only the first `n`, not the room kept for more. */
export function send(a: THREE.BufferAttribute, n: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, n * a.itemSize);
  a.needsUpdate = true;
}

const MAX = 2400;
export class Particles {
  readonly points: THREE.Points;
  private i = 0;
  private lo = MAX;
  private hi = 0;
  private readonly pos = new Float32Array(MAX * 3);
  private readonly vel = new Float32Array(MAX * 4);
  private readonly col = new Float32Array(MAX * 3);
  private readonly inf = new Float32Array(MAX * 3).fill(-99);
  private readonly time = { value: 0 };
  private readonly scale = { value: 1 };
  /** How bright, for a glowing one. */
  readonly gain = { value: 1.8 };
  private readonly c = new THREE.Color();

  constructor(glow: boolean) {
    const g = new THREE.BufferGeometry();
    const a = (arr: Float32Array, n: number): THREE.BufferAttribute => new THREE.BufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', a(this.pos, 3));
    g.setAttribute('aVel', a(this.vel, 4));
    g.setAttribute('aCol', a(this.col, 3));
    g.setAttribute('aInf', a(this.inf, 3));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uTime: this.time, uScale: this.scale, uGain: this.gain },
      vertexShader: /* glsl */ `
        attribute vec4 aVel; attribute vec3 aCol; attribute vec3 aInf; uniform float uTime, uScale; varying vec3 vC; varying float vA;
        void main(){
          float t = uTime - aInf.x, k = t / aInf.y;
          vC = aCol; vA = k < 0.0 || k > 1.0 ? 0.0 : 1.0 - k*k;
          float drag = (1.0 - exp(-2.2*t)) / 2.2;
          vec3 p = position + aVel.xyz*drag; p.y -= 0.5*aVel.w*t*t;
          vec4 mv = viewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = vA <= 0.0 ? 0.0 : aInf.z * uScale / -mv.z * ${glow ? '(1.0 - k*0.6)' : '(0.6 + k*1.3)'};
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vA; uniform float uGain;
        void main(){ float d = length(gl_PointCoord - 0.5)*2.0; if (d > 1.0) discard;
          ${glow ? 'float halo = pow(1.0 - d, 1.8); float core = exp(-d * d * 7.5); vec3 tint = mix(vC, vec3(1.0, 0.97, 0.88), core * 0.45); gl_FragColor = vec4(tint * vA * (halo * 0.82 + core * 0.48) * uGain, 1.0);' : 'gl_FragColor = vec4(vC, vA * (1.0 - smoothstep(0.3, 1.0, d)) * 0.58);'} }`,
    });
    this.points = new THREE.Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = glow ? 6 : 5;
  }
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, fall: number, life: number, size: number, hex: number): void {
    const i = this.i;
    this.i = (i + 1) % MAX;
    this.lo = Math.min(this.lo, i);
    this.hi = Math.max(this.hi, i + 1);
    const { pos, vel, inf } = this;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    vel[i * 4] = vx; vel[i * 4 + 1] = vy; vel[i * 4 + 2] = vz; vel[i * 4 + 3] = fall;
    this.c.set(hex).toArray(this.col, i * 3);
    inf[i * 3] = this.time.value; inf[i * 3 + 1] = life; inf[i * 3 + 2] = size;
  }
  burst(n: number, x: number, y: number, z: number, speed: number, up: number, fall: number, life: number, size: number, colors: readonly number[]): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const s = speed * (0.35 + Math.random() * 0.65);
      this.add(x, y, z, Math.cos(a) * s, up * (0.4 + Math.random() * 0.8), Math.sin(a) * s, fall, life * (0.6 + Math.random() * 0.6), size * (0.6 + Math.random() * 0.8), colors[i % colors.length]!);
    }
  }
  tick(time: number, scale: number): void {
    this.time.value = time;
    this.scale.value = scale;
    if (this.hi <= this.lo) return;
    for (const k of ['position', 'aVel', 'aCol', 'aInf']) {
      const b = this.points.geometry.attributes[k] as THREE.BufferAttribute;
      b.clearUpdateRanges();
      b.addUpdateRange(this.lo * b.itemSize, (this.hi - this.lo) * b.itemSize);
      b.needsUpdate = true;
    }
    this.lo = MAX;
    this.hi = 0;
  }
}

/** A handful of identical small things, placed fresh every frame. */
export class Swarm {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly m = new THREE.Matrix4();
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly s = new THREE.Vector3();
  private readonly cap: number;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, cap: number, shadow = false) {
    this.cap = cap;
    this.mesh = new THREE.InstancedMesh(geo, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
  }
  begin(): void { this.n = 0; }
  put(x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx): void {
    if (this.n >= this.cap) return;
    this.m.makeRotationFromEuler(this.e.set(rx, ry, rz)).scale(this.s.set(sx, sy, sz)).setPosition(x, y, z);
    this.mesh.setMatrixAt(this.n++, this.m);
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) send(this.mesh.instanceMatrix, this.n);
  }
}
