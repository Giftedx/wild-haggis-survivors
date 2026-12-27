/** The star: one round animal, two short legs, two long ones, and real fur. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BreedId } from '../sim/data.ts';
import { lin, shared } from './glsl.ts';
import { paintedGeometry } from './world.ts';

const BODY: [number, number, number] = [0.74, 0.64, 0.92];
interface Look {
  /** Shape against the common haggis: width, height, length. */
  shape: [number, number, number];
  root: number; tip: number; tip2: number; lid: number; leg: number;
  hat: number; band: number; long: number; short: number;
  /** Webbed ones, if he has them. */
  feet?: number;
}
/** What he has earned and wears. */
export interface Finery { gold: boolean; feather: boolean; scarf: boolean }
const LOOKS: Record<BreedId, Look> = {
  classic: { shape: [1, 1, 1], root: 0x6a3a16, tip: 0xc46a24, tip2: 0xeea44c, lid: 0x8a5a26, leg: 0x5a3418, hat: 0x1f4fa8, band: 0xe9e2d2, long: 0.92, short: 0.42 },
  runner: { shape: [0.8, 0.84, 1.02], root: 0x74300f, tip: 0xd8602c, tip2: 0xffb272, lid: 0x8a3c1c, leg: 0x4a2214, hat: 0x2f7a4a, band: 0xf4d35e, long: 1.2, short: 0.68 },
  belly: { shape: [1.26, 1.14, 1.12], root: 0x454a58, tip: 0x8b95a4, tip2: 0xc4ccd6, lid: 0x464c58, leg: 0x2c2e36, hat: 0x8f1d2c, band: 0xb8bec6, long: 0.8, short: 0.36 },
  widdershins: { shape: [1, 1, 1], root: 0x5c4a34, tip: 0xd9c79c, tip2: 0xfff3d6, lid: 0xa08a62, leg: 0x6a5238, hat: 0x6a2f8f, band: 0xe9e2d2, long: 0.92, short: 0.42 },
  drookit: { shape: [0.98, 0.94, 1.1], root: 0x26414b, tip: 0x5590a0, tip2: 0x9cc4bc, lid: 0x35565e, leg: 0x2a3c40, hat: 0xf2c21e, band: 0xd9a010, long: 0.9, short: 0.42, feet: 0xf08a2c },
  ceilidh: { shape: [0.98, 1.0, 1.04], root: 0x4a1c34, tip: 0xb0506c, tip2: 0xf2b27c, lid: 0x7a3048, leg: 0x33222c, hat: 0x12695a, band: 0xf4d35e, long: 0.96, short: 0.42 },
};
/** Kilt hose, pulled up over all four, so you can see from up here which legs are the short ones. */
const HOSE = 0xf3ead2;
const FLASH = 0xd3263c;
/** How far the uneven legs tip the body over on level ground. */
const LEAN = 0.36;

export class HaggisModel {
  readonly root = new THREE.Group();
  private readonly tilt = new THREE.Group();
  private readonly spin = new THREE.Group();
  private legs: { pivot: THREE.Group; phase: number }[] = [];
  private eyes: THREE.Group[] = [];
  private lids: THREE.Mesh[] = [];
  /** The two loose ends of his scarf. */
  private ends: THREE.Mesh[] = [];
  private readonly parts = new THREE.Group();
  private readonly coat = { uRoot: { value: new THREE.Color() }, uTip: { value: new THREE.Color() }, uTip2: { value: new THREE.Color() } };
  private side = 1;
  private worn = '';
  private fur: THREE.InstancedMesh | null = null;
  private readonly wind = { value: new THREE.Vector3() };
  private readonly hot = { value: 0 };
  private readonly hurt = { value: 0 };
  private roll = -LEAN;
  private pitch = 0;
  private gait = 0;
  private turn = 0;
  private bounce = 0;
  /** Above nothing he is stretched, below it squashed. It swings back like a spring. */
  private give = 0;
  private giving = 0;
  private wasUp = false;
  private readonly ghost: THREE.Mesh;
  private readonly groundShadow: THREE.Mesh;

  constructor(glow = 0xffc440) {
    // A bit bigger than the rules think he is, because he is who you are looking at.
    this.root.scale.setScalar(1.16);
    this.root.add(this.tilt);
    this.tilt.add(this.spin);
    this.spin.position.y = 1.02;
    this.spin.add(this.parts);
    this.setDetail(true);
    // Soft radial contact shadow anchored to the turf below him; shrinks as he leaps.
    this.groundShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 2.7).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uAlpha: { value: 0.44 } },
        vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'varying vec2 vU; uniform float uAlpha; void main(){ float d = dot(vU, vU); if (d > 1.0) discard; float a = pow(1.0 - d, 1.9) * uAlpha; gl_FragColor = vec4(0.08, 0.05, 0.09, a); }',
      }),
    );
    this.groundShadow.renderOrder = 3;
    this.root.add(this.groundShadow);
    // When the crowd is between you and him, his outline shows through it. Only things well in front of him count, not grass or his own hat.
    this.ghost = new THREE.Mesh(new THREE.SphereGeometry(1.1, 20, 14).scale(...BODY), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthFunc: THREE.GreaterDepth, uniforms: { uGlow: { value: new THREE.Color(glow) } },
      vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 m = modelViewMatrix*vec4(position,1.0); vN = normalMatrix*normal; vV = -m.xyz; float l = length(m.xyz); m.xyz *= (l - 1.5)/l; gl_Position = projectionMatrix*m; }',
      fragmentShader: `uniform vec3 uGlow; varying vec3 vN; varying vec3 vV; void main(){ float e = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0); gl_FragColor = vec4(uGlow, 0.28 + 0.6*smoothstep(0.45, 0.8, e));
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    }));
    this.ghost.renderOrder = 8;
    this.spin.add(this.ghost);
    this.dress('classic', 1, { gold: false, feather: false, scarf: false });
  }

  dress(breed: BreedId, side: number, { gold, feather, scarf }: Finery): void {
    const key = [breed, side, gold, feather, scarf].join();
    if (key === this.worn) return;
    this.worn = key;
    const look = LOOKS[breed];
    this.side = side;
    this.parts.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      (o.geometry as THREE.BufferGeometry).dispose();
      const m = o.material as THREE.MeshLambertMaterial;
      m.map?.dispose();
      m.dispose();
    });
    this.parts.clear();
    this.legs = [];
    this.eyes = [];
    this.lids = [];
    this.ends = [];
    this.coat.uRoot.value.set(look.root);
    this.coat.uTip.value.set(look.tip);
    this.coat.uTip2.value.set(look.tip2);
    const [wide, tall, deep] = look.shape;
    this.fur!.scale.set(wide, tall, deep);
    this.ghost.scale.set(wide, tall, deep);
    const lam = (c: number): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color: c });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = this.parts): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      to.add(o);
      return o;
    };
    /** Several shapes and colours that never move apart, drawn as one. */
    const solid = (all: readonly (readonly [THREE.BufferGeometry, number])[], x: number, y: number, z: number, to: THREE.Object3D = this.parts): THREE.Mesh =>
      add(mergeGeometries(all.map(([g, c]) => paintedGeometry(g, c)))!, new THREE.MeshLambertMaterial({ vertexColors: true }), x, y, z, to);
    // Facing +z, so his right is -x.
    for (const [at, z, phase] of [[-1, 0.42, 0], [-1, -0.42, Math.PI], [1, 0.42, Math.PI], [1, -0.42, 0]] as const) {
      const pivot = new THREE.Group();
      pivot.position.set(at * 0.44 * wide, -0.3, z * deep);
      const len = at * side < 0 ? look.short : look.long;
      solid([
        [new THREE.CylinderGeometry(0.16, 0.15, len * 0.45, 8).translate(0, -len * 0.22, 0), look.leg],
        [new THREE.CylinderGeometry(0.17, 0.12, len * 0.6, 8).translate(0, -len * 0.68, 0), look.feet ? look.leg : HOSE],
        [new THREE.CylinderGeometry(0.19, 0.18, 0.09, 8).translate(0, -len * 0.4, 0), FLASH],
        look.feet
          ? [new THREE.CylinderGeometry(0.34, 0.12, 0.09, 5, 1, false, 0, Math.PI).rotateY(-Math.PI / 2).scale(0.8, 1, 1.25).translate(0, -len, -0.02), look.feet]
          : [new THREE.SphereGeometry(0.19, 8, 6).scale(1, 0.6, 1.4).translate(0, -len, 0.06), 0x3a2418],
      ], 0, 0, 0, pivot);
      this.parts.add(pivot);
      this.legs.push({ pivot, phase });
    }
    const white = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x555048 });
    // A dark limbal ring and a warmer iris catch the light under his bunnet.
    const pupil = mergeGeometries([
      paintedGeometry(new THREE.SphereGeometry(0.179, 16, 12), 0x160f18),
      paintedGeometry(new THREE.SphereGeometry(0.158, 16, 10).translate(0, 0, 0.037), 0x8b4820),
      paintedGeometry(new THREE.SphereGeometry(0.12, 16, 10).translate(0, 0.014, 0.093), 0x110d16),
    ])!;
    const eye = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x110d15 });
    const glint = new THREE.MeshBasicMaterial({ color: 0xffffff });
    for (const s of [-1, 1]) {
      const e = new THREE.Group();
      e.position.set(s * 0.31, 0.5 * tall, 0.64 * deep);
      add(new THREE.SphereGeometry(0.31, 16, 12), white, 0, 0, 0, e);
      add(pupil, eye, -s * 0.03, 0.08, 0.2, e).castShadow = false;
      add(new THREE.SphereGeometry(0.049, 8, 6), glint, 0.045 - s * 0.03, 0.18, 0.371, e).castShadow = false;
      const lid = add(new THREE.SphereGeometry(0.33, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), lam(look.lid), 0, 0, 0, e);
      lid.castShadow = false;
      this.lids.push(lid);
      this.eyes.push(e);
      this.parts.add(e);
    }
    // A rolled edge round the snout and a pair of cupped ears. Carry them
    // in the same draw, with their roots buried in each breed's winter coat.
    const nose = 0.98 * deep;
    const face: [THREE.BufferGeometry, number][] = [
      [new THREE.SphereGeometry(1, 14, 8).scale(0.246, 0.17, 0.19).translate(0, 0.12, nose), 0xbd554e],
      [new THREE.SphereGeometry(1, 14, 8).scale(0.227, 0.151, 0.103).translate(0, 0.14, nose + 0.115), 0xf29a85],
      [new THREE.SphereGeometry(1, 8, 6).scale(0.085, 0.042, 0.032).translate(0.03, 0.22, nose + 0.165), 0xffcbb8],
    ];
    for (const s of [-1, 1]) {
      face.push([new THREE.SphereGeometry(1, 8, 5).scale(0.037, 0.054, 0.019).rotateZ(-s * 0.34)
        .translate(s * 0.084, 0.15, nose + 0.204), 0x401b21]);
      // The outer rim turns forward at the tip. The inner lining follows
      // the same curve, leaving the darker fur showing round the edge.
      for (const inside of [false, true]) {
        const ear = new THREE.SphereGeometry(1, 10, 8);
        const p = ear.attributes.position!;
        const size = inside ? 0.73 : 1;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i) * size, y = p.getY(i) * size;
          const fold = 0.105 * (x * x + 0.65 * y * y);
          p.setXYZ(i, x * (0.178 - 0.046 * y), y * 0.31, fold + (inside ? 0.066 + 0.041 * p.getZ(i) : 0.086 * p.getZ(i)));
        }
        ear.computeVertexNormals();
        ear.rotateZ(-s * 0.92).rotateY(s * 0.24)
          .translate(s * 0.753 * wide, 0.455 * tall, 0.29 * deep);
        face.push([ear, inside ? 0xeb907b : look.tip]);
      }
    }
    solid(face, 0, 0, 0);
    // A bonnet with a bright toorie, so you can find him in any crowd.
    const hat = new THREE.Group();
    hat.position.set(-0.04 * side, 0.72 * tall, 0.06);
    hat.rotation.set(-0.2, 0, 0.2 * side);
    // Bound edge and two staggered rows of dicing, sewn into the same mesh.
    const bonnet: [THREE.BufferGeometry, number][] = [
      [new THREE.CylinderGeometry(0.48, 0.45, 0.15, 28), look.band],
      [new THREE.SphereGeometry(0.56, 28, 12).scale(1, 0.34, 1).translate(0.03, 0.16, 0), look.hat],
      [new THREE.TorusGeometry(0.55, 0.016, 5, 28).rotateX(Math.PI / 2).translate(0.03, 0.14, 0), 0x131c39],
    ];
    for (let i = 0; i < 32; i++) {
      const a = i * Math.PI / 16;
      const up = i % 2;
      bonnet.push([new THREE.BoxGeometry(0.09, 0.072, 0.02).translate(0, up ? 0.037 : -0.037, up ? 0.476 : 0.462).rotateY(a), i % 4 < 2 ? FLASH : 0x101b38]);
    }
    // Tailored gores and a folded ribbon. Visible from the chase camera as well as in portrait.
    for (let j = 0; j < 8; j++) {
      const curve = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(0, 0.344, 0.1), new THREE.Vector3(0, 0.32, 0.52), new THREE.Vector3(0, 0.16, 0.56),
      );
      bonnet.push([new THREE.TubeGeometry(curve, 7, 0.008, 4).rotateY(j * Math.PI / 4).translate(0.03, 0, 0), 0x19243c]);
    }
    for (const s of [-1, 1]) {
      bonnet.push([new THREE.BoxGeometry(0.105, 0.028, 0.35).rotateX(-0.35).rotateY(s * 0.32).translate(-s * 0.08, -0.016, -0.59), look.hat]);
    }
    // A pleated rosette sits above the checked band. Its brass ring
    // catches a highlight from the rear camera as well as in the portrait.
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      bonnet.push([new THREE.SphereGeometry(0.06, 6, 4).scale(0.6, 1, 1.65).translate(0, 0.352, 0.157).rotateY(a).translate(0.03, 0, 0), i % 2 ? 0xffb442 : 0xad4027]);
    }
    bonnet.push([new THREE.TorusGeometry(.246, .014, 4, 20).rotateX(Math.PI / 2).translate(.03,.334,0),0xf2c872]);
    solid(bonnet, 0, 0, 0, hat);
    add(new THREE.SphereGeometry(0.15, 10, 8), gold ? new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffc030).multiplyScalar(1.5) }) : new THREE.MeshLambertMaterial({ color: 0xe8283f, emissive: 0x5a0a14 }), 0.03, 0.34, 0, hat);
    if (feather) {
      const quill = new THREE.Group();
      quill.position.set(-0.36 * side, 0.12, -0.05);
      quill.rotation.set(-0.5, 0, 0.42 * side);
      solid([
        [new THREE.SphereGeometry(0.1, 8, 10).scale(0.35, 4.4, 1).translate(0, 0.42, 0), 0x8a4a1e],
        ...[0, 1, 2].map((k) => [new THREE.SphereGeometry(0.1, 8, 6).scale(0.42, 0.5, 1.02 - k * 0.14).translate(0, 0.32 + k * 0.17, 0), 0xf4ead0] as const),
      ], 0, 0, 0, quill);
      hat.add(quill);
    }
    this.parts.add(hat);
    if (scarf) {
      const check = document.createElement('canvas');
      check.width = check.height = 32;
      const g = check.getContext('2d')!;
      for (const [c, x, y, w, h] of [['#b3202c', 0, 0, 32, 32], ['rgba(20,50,90,.6)', 0, 0, 12, 32], ['rgba(20,50,90,.6)', 0, 0, 32, 12], ['#ffd36b', 21, 0, 2, 32], ['#ffd36b', 0, 21, 32, 2]] as const) { g.fillStyle = c; g.fillRect(x, y, w, h); }
      const map = new THREE.CanvasTexture(check);
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      map.repeat.set(14, 2);
      const wool = (): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial({ map });
      // Round where his neck would be, low at the front so it never gets between you and his face, with the ends streaming out behind.
      add(new THREE.TorusGeometry(1, 0.13, 8, 30).rotateX(Math.PI / 2).scale(0.86 * wide, 1, 1.02 * deep), wool(), 0, -0.2 * tall, 0.02).rotation.x = 0.16;
      this.ends = [];
      for (const k of [0, 1]) {
        const end = add(new THREE.BoxGeometry(0.34, 0.07, 1.15, 1, 1, 3).translate(0, 0, -0.56), wool(), (0.3 + k * 0.28) * side * wide, 0.02, -0.82 * deep);
        end.rotation.set(0.1, (k - 0.5) * 0.34, 0.2 * side);
        this.ends.push(end);
      }
    }
  }

  /** From up where you play, a quarter as much fur looks the same. Up close you would see between the layers. */
  near(close: boolean, title = false): void {
    const all = this.fur!.geometry.attributes.aShell!.count;
    this.fur!.count = close ? all : Math.ceil(all / 4);
    this.ghost.visible = !title;
  }

  setDetail(high: boolean): void {
    const shape = this.fur?.scale.clone();
    if (this.fur) {
      this.spin.remove(this.fur);
      const core = this.fur.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      core.geometry.dispose();
      core.material.dispose();
      this.fur.geometry.dispose();
      (this.fur.material as THREE.Material).dispose();
      this.fur.dispose();
    }
    const shells = high ? 39 : 21;
    const geo = new THREE.SphereGeometry(1, 36, 26).scale(...BODY);
    const p = geo.attributes.position!;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setY(i, p.getY(i) * 0.86);
    geo.computeVertexNormals();
    // Outermost first, so what it hides is never coloured in. Every fourth one comes before the rest, so a quarter of them make a whole coat.
    const order = Array.from({ length: shells }, (_, i) => shells - 1 - i);
    const from = [0, 2, 1, 3].flatMap((k) => order.filter((_, i) => i % 4 === k));
    geo.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(from).map((i) => i / (shells - 1)), 1));
    const mat = new THREE.MeshLambertMaterial({ alphaToCoverage: true });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.coat, { uWind: this.wind, uHot: this.hot, uHurt: this.hurt, uRim: shared.uRim, uTime: shared.uTime });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aShell; varying float vS; varying vec3 vP; uniform vec3 uWind; uniform float uTime;')
        .replace('#include <begin_vertex>', /* glsl */ `
          vS = aShell; vP = position;
          vec3 bend = uWind + vec3(0.0, -0.1, 0.0) + 0.03*vec3(sin(uTime*5.0 + position.z*6.0), 0.0, cos(uTime*4.0 + position.x*6.0));
          // Short on the face, and longer the further back it goes, so he looks fast standing still.
          float shag = 0.2 + 0.15*(1.0 - smoothstep(-0.75, 0.45, position.z)) + 0.05*smoothstep(0.1, 0.6, position.y);
          vec3 transformed = position + (normal*shag + bend*aShell*(0.55 + shag*1.6)) * aShell;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying float vS; varying vec3 vP; uniform float uHot; uniform float uHurt; uniform vec3 uRim, uRoot, uTip, uTip2;
          float h31(vec3 p){ p = fract(p*0.3183099 + vec3(0.71, 0.113, 0.419)); p *= 17.0; return fract(p.x*p.y*p.z*(p.x + p.y + p.z)); }`)
        .replace('#include <color_fragment>', /* glsl */ `
          vec3 q = normalize(vP) * 21.0; vec3 id = floor(q); vec3 f = fract(q) - 0.5;
          float strand = h31(id);
          float inside = mix(0.78, 0.3, vS) - length(f);
          diffuseColor.a = vS > 0.02 ? clamp(inside/max(fwidth(inside), 1e-4) + 0.5, 0.0, 1.0) : 1.0;
          if (vS > 0.02 && strand < vS*0.8 || diffuseColor.a == 0.0) discard;
          float patchy = 0.5 + 0.5*sin(vP.x*8.0 + sin(vP.z*6.0 + vP.y*4.0)*1.7);
          vec3 root = uRoot, tip = mix(uTip, uTip2, patchy*0.65 + strand*0.35);
          // Short dark guard hairs and a cream saddle break up the coat.
          tip *= 0.74 + 0.49*strand;
          tip = mix(tip, ${lin(0xffdda2)}, 0.24*smoothstep(0.35, 0.65, vP.y)*patchy);
          // Paler underneath and round the face, with subtle grounding occlusion right under his belly.
          tip = mix(tip, uTip2*1.12, 0.6*max((1.0 - smoothstep(-0.5, 0.0, vP.y)), smoothstep(0.72, 0.95, vP.z)));
          float bellyAO = 0.78 + 0.22 * smoothstep(-0.62, -0.05, vP.y);
          diffuseColor.rgb = mix(root, tip, pow(vS, 0.62)) * (0.86 + 0.3*strand) * bellyAO;`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.0);
          totalEmissiveRadiance += diffuseColor.rgb*0.28 + uRim*rim*vS*0.62 + ${lin(0xffa23a)}*uHot*vS*vS*(0.52 + rim*1.5) + vec3(1.0,0.35,0.25)*uHurt*0.9;`);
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
    if (shape) fur.scale.copy(shape);
    this.fur = fur;
  }

  update(o: {
    x: number; y: number; z: number; groundY: number; vx: number; vz: number; heading: number; gx: number; gz: number; dt: number; time: number;
    hot: boolean; stride: number; wobble: number; tumbling: boolean; dizzy: boolean; airborne: boolean; vy: number; hurt: number; dead: boolean;
  }): void {
    const speed = Math.hypot(o.vx, o.vz);
    this.root.position.set(o.x, o.y, o.z);
    this.root.rotation.y = Math.PI / 2 - o.heading;
    const c = Math.cos(o.heading);
    const s = Math.sin(o.heading);
    const ahead = o.gx * c + o.gz * s;
    const right = -o.gx * s + o.gz * c;
    // Keep the soft contact shadow hugging the hillside right beneath him even mid-leap.
    const lift = Math.max(0, o.y - o.groundY);
    this.groundShadow.position.set(0, -lift / 1.16 + 0.06, 0);
    this.groundShadow.rotation.set(-Math.atan(ahead), 0, -Math.atan(right));
    const shadowScale = Math.max(0.45, 1 - lift * 0.14);
    this.groundShadow.scale.set(shadowScale, 1, shadowScale);
    ((this.groundShadow.material as THREE.ShaderMaterial).uniforms.uAlpha!).value = Math.max(0.14, 0.44 * (1 - lift * 0.16));
    const ease = Math.min(1, o.dt * 10);
    this.gait += speed * o.dt * 2.1;
    const jog = Math.min(1, speed / 5);
    if (o.airborne !== this.wasUp) this.giving += o.airborne ? 5.5 : -7;
    this.wasUp = o.airborne;
    this.giving += (-this.give * 210 - this.giving * 13) * Math.min(0.033, o.dt);
    this.give = Math.max(-0.4, Math.min(0.4, this.give + this.giving * Math.min(0.033, o.dt)));
    this.tilt.scale.set(1 - this.give * 0.5, 1 + this.give, 1 - this.give * 0.5);

    // Ground up on the short-legged side cancels the lean exactly. Up on the other side doubles it.
    const lean = o.airborne ? -0.1 : Math.atan(right) - LEAN * this.side;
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
    const squint = o.stride * 0.2;
    for (const l of this.lids) l.rotation.x = -0.95 + Math.max(blink, squint) * 1.75;
    for (const e of this.eyes) e.scale.setScalar(1 + o.wobble * 0.28);
    this.ends.forEach((e, k) => { e.rotation.x = 0.28 - Math.min(0.3, speed * 0.02) + Math.sin(o.time * (7 + speed * 0.6) + k * 1.7) * (0.06 + Math.min(0.2, speed * 0.014)); });
    this.wind.value.set(0, 0.02, -Math.min(0.42, speed * 0.03));
    this.hot.value += ((o.hot ? 0.55 + 0.12 * Math.sin(o.time * 9) : 0) - this.hot.value) * Math.min(1, o.dt * 6);
    this.hurt.value = o.hurt;
  }
}
