/** Reads the rules' state and draws it. Nothing in here can change how a run goes. */
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOSS_AT, BUS, HAGGIS } from '../sim/data.ts';
import type { EnemyKind } from '../sim/data.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { HILLS, moor } from '../sim/terrain.ts';
import { claymoreShape } from '../sim/weapons.ts';
import { CoachModel } from './coach.ts';
import { Folk } from './folk.ts';
import { Particles, Swarm } from './fx.ts';
import { shared } from './glsl.ts';
import { HaggisModel } from './haggis.ts';
import { paintedGeometry, World } from './world.ts';

export type Detail = 0 | 1 | 2;
interface Flung { kind: EnemyKind; id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; h: number; spin: number; rate: number; life: number }

const WAVE_TINT = { lap: 0xffb040, pipes: 0x9fd0ff, thump: 0xfff0d0 } as const;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class View {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.5, 600);
  private readonly world = new World();
  private readonly folk = new Folk();
  private readonly haggis = new HaggisModel();
  private readonly coach = new CoachModel();
  private readonly glow = new Particles(true);
  private readonly dust = new Particles(false);
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly swarms: Record<'dart' | 'caber' | 'bottle' | 'oat' | 'food' | 'net' | 'blade', Swarm>;
  private readonly arc: THREE.Mesh;
  private readonly focus = new THREE.Vector3();
  private flung: Flung[] = [];
  private shake = 0;
  private time = 0;
  private mood = 0;
  private wreck = 0;
  private zoom = 1;
  private hint = 1;
  private onHill = 0;
  private lastHill = 0;
  private fresh = true;
  private w = 1;
  private h = 1;
  detail: Detail = 2;
  /** 0 to 1, from the settings. */
  shakeAmount = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.scene.fog = this.world.fog;

    const lam = (o: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial(o);
    const hot = (hex: number, k: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
    const painted = lam({ vertexColors: true });
    const sword = mergeGeometries([
      paintedGeometry(new THREE.BoxGeometry(1.7, 0.05, 0.2).translate(1.05, 0, 0), 0xf2f6ff),
      paintedGeometry(new THREE.ConeGeometry(0.1, 0.3, 4).rotateZ(-Math.PI / 2).scale(1, 0.4, 1).translate(2.0, 0, 0), 0xffffff),
      paintedGeometry(new THREE.BoxGeometry(0.1, 0.1, 0.7).translate(0.2, 0, 0), 0xd9a93c),
      paintedGeometry(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6).rotateZ(Math.PI / 2).translate(-0.05, 0, 0), 0x6a3420),
    ])!;
    const dart = mergeGeometries([
      paintedGeometry(new THREE.ConeGeometry(0.07, 0.55, 5).rotateX(Math.PI / 2).translate(0, 0, 0.2), 0xb8f07a),
      paintedGeometry(new THREE.IcosahedronGeometry(0.16, 0).translate(0, 0, -0.15), 0xd86bff),
    ])!;
    this.swarms = {
      dart: new Swarm(dart, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }), 170),
      caber: new Swarm(
        mergeGeometries([
          paintedGeometry(new THREE.CylinderGeometry(0.3, 0.24, 2, 9).rotateZ(Math.PI / 2), 0x9a6236),
          paintedGeometry(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 9).rotateZ(Math.PI / 2).translate(-1.0, 0, 0), 0xe8c48c),
          paintedGeometry(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 9).rotateZ(Math.PI / 2).translate(1.0, 0, 0), 0xe8c48c),
        ])!, painted, 12, true,
      ),
      bottle: new Swarm(new THREE.CylinderGeometry(0.09, 0.17, 0.5, 8), hot(0xffa030, 1.6), 12),
      oat: new Swarm(new THREE.OctahedronGeometry(1, 0).scale(0.6, 1.25, 0.6), hot(0xffc840, 1.35), 420),
      food: new Swarm(new THREE.BoxGeometry(0.75, 0.24, 0.45), lam({ color: 0xf5d58a, emissive: 0x9a5a20 }), 30, true),
      net: new Swarm(new THREE.TorusGeometry(0.34, 0.07, 6, 10), hot(0xff5a48, 1.7), 40),
      blade: new Swarm(sword, lam({ vertexColors: true, emissive: 0x445066 }), 3, true),
    };
    this.arc = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 1, 40, 1, 0, Math.PI * 0.6).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uA: { value: 0 } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: 'varying vec3 vP; uniform float uA; void main(){ float a = atan(-vP.z, vP.x)/1.885; float r = length(vP.xz); gl_FragColor = vec4(vec3(0.75,0.88,1.0)*pow(max(0.0,1.0-a),2.0)*smoothstep(0.35,0.95,r)*uA, 1.0); }',
      }),
    );
    this.scene.add(
      this.world.root, this.folk.root, this.haggis.root, this.coach.root, this.glow.points, this.dust.points, this.arc,
      ...Object.values(this.swarms).map((s) => s.mesh),
    );
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.5, 0.55, 0.92);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.setDetail(2);
  }

  setDetail(d: Detail): void {
    this.detail = d;
    this.world.setDetail(d === 2);
    this.haggis.setDetail(d >= 1);
    this.resize(this.w, this.h);
  }

  resize(w: number, h: number): void {
    this.w = w;
    this.h = h;
    const dpr = Math.min(window.devicePixelRatio || 1, this.detail === 2 ? 2 : this.detail === 1 ? 1.25 : 0.8);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(dpr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    // Tall screens pull back so the sides of the moor stay in view.
    this.zoom = Math.max(1, Math.min(1.5, 1.12 / Math.max(0.4, this.camera.aspect)));
    this.camera.updateProjectionMatrix();
  }

  newRun(): void {
    this.flung = [];
    this.shake = this.wreck = 0;
    this.mood = 0;
    this.hint = 1;
    this.fresh = true;
  }

  onEvent(e: SimEvent, sim: Sim): void {
    const { glow, dust } = this;
    const g = moor();
    switch (e.t) {
      case 'kill': {
        const n = e.kind === 'coo' ? 14 : e.kind === 'midge' ? 3 : 5;
        dust.burst(n, e.x, e.y + 0.7, e.z, 3, 3, 6, 0.6, e.kind === 'coo' ? 1.3 : 0.7, [0xe8dcc0, 0xc7b490]);
        glow.burst(e.kind === 'midge' ? 2 : 4, e.x, e.y + 0.9, e.z, 5, 5, 12, 0.4, 0.4, [0xffd070, 0xffffff]);
        if (this.flung.length < 90) {
          const sp = Math.hypot(e.vx, e.vz);
          this.flung.push({
            kind: e.kind, id: (e.x * 31) & 7, x: e.x, y: e.y, z: e.z, vx: e.vx * 0.8, vz: e.vz * 0.8,
            vy: e.kind === 'coo' ? 5 : 5 + Math.min(7, sp * 0.45), h: e.heading, spin: 0, rate: 6 + Math.random() * 8, life: e.kind === 'midge' ? 0.35 : 1.25,
          });
        }
        break;
      }
      case 'hit':
        glow.burst(e.big ? 5 : 2, e.x, e.y, e.z, 4, 3, 10, 0.25, e.big ? 0.55 : 0.35, [0xffffff, 0xffe0a0]);
        break;
      case 'lap': {
        const y = g.height(e.x, e.z) + 2.6;
        glow.burst(e.first ? 90 : 40, e.x, y, e.z, 9, 15, 14, 1.5, 1.1, [0xffb040, 0xff7a20, 0xfff0b0]);
        const r = HILLS[e.hill]!.r;
        for (let i = 0; i < 60; i++) {
          const a = (i / 60) * 6.283;
          const x = e.x + Math.cos(a) * r * 0.8;
          const z = e.z + Math.sin(a) * r * 0.8;
          glow.add(x, g.height(x, z) + 0.3, z, Math.cos(a) * 6, 4 + Math.random() * 3, Math.sin(a) * 6, 6, 0.9, 0.6, 0xffc060);
        }
        this.kick(e.first ? 0.6 : 0.35);
        break;
      }
      case 'hurt':
        this.kick(Math.min(0.7, e.amount * 0.03));
        glow.burst(8, sim.x, sim.y + 1, sim.z, 5, 4, 10, 0.4, 0.5, [0xff5040, 0xffa080]);
        break;
      case 'tumble':
        dust.burst(16, e.x, sim.y + 0.4, e.z, 5, 3, 6, 0.8, 1.4, [0xb59a6a, 0x8c7448]);
        this.kick(0.3);
        break;
      case 'leap':
        dust.burst(8, e.x, sim.y + 0.2, e.z, 3, 1.2, 1, 0.5, 1.1, [0xc9b48a]);
        break;
      case 'land':
        dust.burst(14 + e.v * 3, e.x, sim.y + 0.2, e.z, 6 + e.v, 1.6, 2, 0.6, 1.3, [0xc9b48a, 0xa89468]);
        this.kick(0.12 + e.v * 0.05);
        break;
      case 'ram':
        glow.burst(9, e.x, sim.y + 0.9, e.z, 8, 6, 16, 0.4, 0.6, [0xffc040, 0xffffff]);
        this.kick(e.v > 1 ? 0.4 : 0.1);
        break;
      case 'smash':
        glow.burst(26, e.x, g.height(e.x, e.z) + 0.4, e.z, 7, 6, 14, 0.6, 0.8, [0xff8020, 0xffd060, 0x6ab0ff]);
        break;
      case 'level':
        glow.burst(36, sim.x, sim.y + 0.6, sim.z, 5, 11, 12, 1, 0.8, [0xffe080, 0xfff6d0]);
        break;
      case 'allcairns':
        glow.burst(160, sim.x, sim.y + 1, sim.z, 14, 16, 12, 1.8, 1, [0xffd060, 0x60e0c0, 0xffffff]);
        break;
      case 'beached':
        if (sim.bus) dust.burst(40, sim.bus.x, sim.bus.y + 0.5, sim.bus.z, 9, 5, 5, 1.2, 2.6, [0xb59a6a, 0x8c7448]);
        this.kick(0.9);
        break;
      case 'buscharge':
        this.kick(0.35);
        break;
      case 'win':
        if (sim.bus) {
          glow.burst(220, sim.bus.x, sim.bus.y + 2, sim.bus.z, 18, 20, 16, 1.7, 1.6, [0xffa030, 0xffe080, 0xffffff, 0xff5030]);
          dust.burst(60, sim.bus.x, sim.bus.y + 1.5, sim.bus.z, 9, 8, 3, 2.2, 4, [0x4a4038, 0x7a6a58]);
        }
        this.kick(1.3);
        break;
      default:
    }
  }
  private kick(n: number): void {
    this.shake = Math.min(1.4, this.shake + n);
  }

  draw(sim: Sim, alpha: number, dt: number, scene: 'title' | 'play'): void {
    this.time += dt;
    const t = this.time;
    const g = moor();
    const x = lerp(sim.px, sim.x, alpha);
    const y = lerp(sim.py, sim.y, alpha);
    const z = lerp(sim.pz, sim.z, alpha);

    // Dusk falls over four minutes; the bus comes at night; winning brings the morning.
    const want = scene === 'title' ? 0.62 : sim.over === 'won' ? 4 : Math.min(3, (sim.time / BOSS_AT) * 2.55 + (sim.bus ? 0.45 : 0));
    this.mood = this.fresh || scene === 'title' ? want : this.mood + Math.sign(want - this.mood) * Math.min(Math.abs(want - this.mood), dt * 0.4);
    this.world.setMood(this.mood);

    this.haggis.update({
      x, y, z, vx: sim.vx, vz: sim.vz, heading: sim.heading, gx: g.gradX(x, z), gz: g.gradZ(x, z), dt, time: t,
      stride: sim.stride, wobble: sim.wobble, tumbling: sim.tumble > 0, dizzy: sim.dizzy > 0, airborne: sim.airborne, vy: sim.vy,
      hurt: sim.grace > 0 && sim.tumble <= 0 && !sim.over ? 0.35 + 0.35 * Math.sin(t * 24) : 0, dead: sim.over === 'dead',
    });
    this.trail(sim, x, y, z, dt);
    this.drawFolk(sim, alpha, dt);
    this.drawKit(sim, x, y, z, alpha, t);
    if (sim.over === 'won') this.wreck += dt;
    const b = sim.bus;
    this.coach.update(b, alpha, dt, t, b ? Math.cos(b.heading) * g.gradX(b.x, b.z) + Math.sin(b.heading) * g.gradZ(b.x, b.z) : 0, this.wreck);

    // --- light on the ground
    shared.uTime.value = t;
    shared.uPlay.value.set(x, y, z, sim.stride);
    if (sim.hill >= 0) this.lastHill = sim.hill;
    const h = HILLS[this.lastHill]!;
    this.onHill += ((sim.hill >= 0 && !sim.over ? 1 : 0) - this.onHill) * Math.min(1, dt * 5);
    shared.uHill.value.set(h.x, h.z, h.r, this.onHill);
    const needHint = scene === 'title' ? 0.4 : sim.stats.laps < 2 ? 1 : 0.35;
    this.hint += (needHint - this.hint) * Math.min(1, dt * 2);
    shared.uLap.value.set(sim.lapStart, sim.lapAngle, this.hint, sim.fit);
    for (let i = 0; i < 8; i++) {
      const w = sim.waves[sim.waves.length - 1 - i];
      const v = shared.uWaves.value[i]!;
      if (!w) { v.w = 0; continue; }
      v.set(w.x, w.z, w.r + w.speed * alpha / 60, (1 - w.r / w.max) * (w.kind === 'lap' ? 1.5 : 0.75));
      shared.uWaveCol.value[i]!.set(WAVE_TINT[w.kind]);
    }
    for (let i = 0; i < 12; i++) {
      const f = sim.fires[i];
      const v = shared.uFires.value[i]!;
      if (!f) { v.w = 0; continue; }
      v.set(f.x, f.z, f.r, Math.min(1, f.life * 1.6));
      if (dt > 0 && Math.random() < 0.55) {
        const a = Math.random() * 6.283;
        const d = Math.sqrt(Math.random()) * f.r * 0.85;
        const fx = f.x + Math.cos(a) * d;
        const fz = f.z + Math.sin(a) * d;
        this.glow.add(fx, g.height(fx, fz) + 0.2, fz, 0, 2.6, 0, -1.5, 0.55, 1.25, Math.random() < 0.3 ? 0x5a9cff : 0xff8424);
      }
    }
    if (b && b.mode === 'aim' && !sim.over) shared.uLane.value.set(b.x, b.z, b.heading, 1);
    else shared.uLane.value.w = Math.max(0, shared.uLane.value.w - dt * 5);
    this.world.burn(sim.lit, sim.heat, t, x, z);
    if (dt > 0) {
      HILLS.forEach((hill, i) => {
        if (sim.lit[i] && Math.random() < 0.35 && Math.hypot(hill.x - x, hill.z - z) < 50) {
          const top = this.world.cairns[i]!.top;
          this.glow.add(top.x + Math.random() - 0.5, top.y + 1, top.z + Math.random() - 0.5, Math.random() * 2, 4, 0, -1, 1.6, 0.35, 0xffa040);
        }
      });
    }

    this.aim(sim, x, y, z, dt, scene);
    this.world.follow(this.focus.x, this.focus.y, this.focus.z, this.camera.position);
    const px = this.renderer.getDrawingBufferSize(size).y;
    const k = px / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.glow.tick(t, k);
    this.dust.tick(t, k);
    this.fresh = false;
    if (this.detail >= 1) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  private aim(sim: Sim, x: number, y: number, z: number, dt: number, scene: 'title' | 'play'): void {
    const k = this.fresh ? 1 : Math.min(1, dt * 4.5);
    const cam = this.camera;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    if (scene === 'title') {
      this.focus.set(x, y, z);
      const h = HILLS[0]!;
      // Ahead of him and a bit downhill, looking back, so he is always running into shot.
      const a = Math.atan2(z - h.z, x - h.x) + 0.62;
      const r = h.r + 0.5;
      const cx = h.x + Math.cos(a) * r;
      const cz = h.z + Math.sin(a) * r;
      const pos = tmp.set(cx, Math.max(moor().height(cx, cz) + 1.7, y - 0.3), cz);
      cam.position.lerp(pos, this.fresh ? 1 : Math.min(1, dt * 3));
      const wide = this.w > this.h ? 0.34 : 0;
      cam.lookAt(x + (z - cz) * wide, y + (wide ? 1.4 : 0.2), z - (x - cx) * wide);
      this.setFov(this.w > this.h ? 42 : 58, 1);
      return;
    }
    const lead = sim.over ? 0 : 0.32;
    const b = sim.bus;
    let fx = x + sim.vx * lead;
    let fz = z + sim.vz * lead - 1.2;
    let far = this.zoom * (1 + sim.stride * 0.05);
    if (b && !sim.over) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < 40) { fx += (b.x - x) * 0.16; fz += (b.z - z) * 0.16; far *= 1.14; }
    }
    if (sim.over === 'won' && b) { fx = lerp(x, b.x, 0.5); fz = lerp(z, b.z, 0.5); far *= 0.85; }
    if (sim.over === 'dead') far *= 0.62;
    this.focus.x += (fx - this.focus.x) * k;
    this.focus.z += (fz - this.focus.z) * k;
    this.focus.y += (y - this.focus.y) * (this.fresh ? 1 : Math.min(1, dt * 3));
    this.dist = this.fresh ? far : this.dist + (far - this.dist) * Math.min(1, dt * 1.8);
    const s = this.shake * this.shake * this.shakeAmount * 0.9;
    const t = this.time;
    cam.position.set(
      this.focus.x + Math.sin(t * 61) * s, this.focus.y + 22.5 * this.dist + Math.sin(t * 53 + 1) * s, this.focus.z + 23 * this.dist + Math.sin(t * 47 + 2) * s,
    );
    cam.lookAt(this.focus.x, this.focus.y + 0.5, this.focus.z);
    this.setFov(36 + sim.stride * 3 * this.shakeAmount, Math.min(1, dt * 3));
  }
  private dist = 1;
  private setFov(f: number, k: number): void {
    this.camera.fov += (f - this.camera.fov) * (this.fresh ? 1 : k);
    this.camera.updateProjectionMatrix();
  }

  private trail(sim: Sim, x: number, y: number, z: number, dt: number): void {
    if (dt <= 0 || sim.airborne || sim.over) return;
    const speed = Math.hypot(sim.vx, sim.vz);
    if (sim.y < -0.75) {
      if (speed > 2 && Math.random() < 0.6) this.dust.add(x, -0.6, z, (Math.random() - 0.5) * 3, 3.5, (Math.random() - 0.5) * 3, 10, 0.5, 0.45, 0xd8ecf5);
      return;
    }
    if (speed > 4 && Math.random() < 0.3 + sim.stride * 0.4) {
      this.dust.add(x - sim.vx * 0.06, y + 0.15, z - sim.vz * 0.06, -sim.vx * 0.12, 1, -sim.vz * 0.12, 1, 0.5, 0.75 + sim.stride * 0.6, 0xc4ad80);
    }
    if (sim.stride >= HAGGIS.ramAt) {
      for (let i = 0; i < 2; i++) {
        this.glow.add(
          x + (Math.random() - 0.5) * 1.1, y + 0.3 + Math.random() * 1.1, z + (Math.random() - 0.5) * 1.1,
          -sim.vx * 0.1, Math.random() * 2, -sim.vz * 0.1, 0, 0.55, 0.65, i ? 0xffc040 : 0xff8a30,
        );
      }
    }
    if (sim.tumble > 0) this.dust.add(x, y + 0.3, z, (Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 4, 5, 0.7, 1.1, 0xb59a6a);
    if (sim.wobble > 0.35 && Math.random() < 0.3) this.glow.add(x, y + 2.2, z, (Math.random() - 0.5) * 5, 4, (Math.random() - 0.5) * 5, 14, 0.5, 0.4, 0xbfe6ff);
  }

  private drawFolk(sim: Sim, a: number, dt: number): void {
    const f = this.folk;
    const g = moor();
    f.begin();
    for (const e of sim.enemies) {
      const x = lerp(e.px, e.x, a);
      const y = lerp(e.py, e.y, a);
      const z = lerp(e.pz, e.z, a);
      const pace = e.kind === 'midge' ? 21 : e.mode === 'charge' ? 19 : e.mode === 'aim' ? 0 : e.kind === 'coo' ? 5.5 : 9 * (e.hurry > 0 ? 1.4 : 1);
      const ph = sim.time * pace + e.phase;
      const bob = e.kind === 'midge' ? 0.35 + Math.sin(ph * 0.3) * 0.25 : Math.abs(Math.sin(ph)) * (e.kind === 'coo' ? 0.05 : 0.1);
      const lean = e.mode === 'charge' ? 0.12 : e.mode === 'aim' && e.kind === 'coo' ? 0.16 + Math.sin(sim.time * 34) * 0.03 : 0;
      const aim = e.mode === 'aim' ? 0.25 + 0.25 * Math.sin(sim.time * 26) : 0;
      f.put(e.kind, e.id, x, y + bob, z, e.heading, ph, e.flash > 0 ? 1 : aim, e.kind === 'midge' ? 1.15 : 1.12, lean, e.flash > 0 ? 0.6 : 0);
    }
    let n = 0;
    for (const c of this.flung) {
      c.life -= dt;
      if (c.life <= 0) continue;
      c.vy -= 24 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.z += c.vz * dt;
      c.spin -= c.rate * dt;
      const floor = g.height(c.x, c.z);
      if (c.y < floor) {
        c.y = floor;
        c.vy = Math.abs(c.vy) * 0.42;
        c.vx = c.vx * 0.7 - g.gradX(c.x, c.z) * 5;
        c.vz = c.vz * 0.7 - g.gradZ(c.x, c.z) * 5;
      }
      f.put(c.kind, c.id, c.x, c.y + 0.4, c.z, c.h, c.spin * 3, 0, 1.1 * Math.min(1, c.life * 3.5), c.spin);
      this.flung[n++] = c;
    }
    this.flung.length = n;
    f.end();
  }

  private drawKit(sim: Sim, x: number, y: number, z: number, a: number, t: number): void {
    const s = this.swarms;
    const g = moor();
    const ahead = a / 60;
    for (const k of Object.values(s)) k.begin();
    for (const d of sim.darts) s.dart.put(d.x + d.vx * ahead, d.y, d.z + d.vz * ahead, 0, Math.PI / 2 - Math.atan2(d.vz, d.vx), t * 14, 1.25);
    for (const c of sim.cabers) {
      const h = Math.atan2(c.vz, c.vx);
      s.caber.put(c.x + c.vx * ahead, c.y + 0.35 + Math.abs(Math.sin(c.spin * 0.5)) * 0.5, c.z + c.vz * ahead, c.spin, Math.PI / 2 - h, 0, c.half, 1.15, 1.15);
      if (Math.random() < 0.4) this.dust.add(c.x, c.y + 0.2, c.z, 0, 1, 0, 1, 0.5, 1, 0xc4ad80);
    }
    for (const b of sim.bottles) {
      const k = (b.t + ahead) / b.time;
      const bx = lerp(b.x0, b.x1, k);
      const bz = lerp(b.z0, b.z1, k);
      const by = lerp(b.y0, g.height(b.x1, b.z1), k) + Math.sin(k * Math.PI) * 4;
      s.bottle.put(bx, by, bz, t * 13, 0, t * 5, 1.3);
      this.glow.add(bx, by, bz, 0, 0, 0, 0, 0.25, 0.7, 0xff9a30);
    }
    for (const o of sim.oatsOut) {
      const ox = o.x + o.vx * ahead;
      const oz = o.z + o.vz * ahead;
      const oy = Math.max(g.height(ox, oz), -0.7) + 0.42 + Math.sin(t * 3 + o.x) * 0.1 + Math.max(0, 0.4 - o.t) * 3;
      if (o.food) s.food.put(ox, oy + 0.1, oz, 0.3, t * 2, 0, 1.15);
      else s.oat.put(ox, oy, oz, 0, t * 2.4 + o.z, 0.35, 0.15 + Math.min(0.24, o.value * 0.032));
    }
    for (const n of sim.nets) s.net.put(n.x + n.vx * ahead, n.y, n.z + n.vz * ahead, t * 9, t * 12, 0, 1.15);
    const clay = sim.weapons.get('claymore') ?? 0;
    this.arc.visible = clay > 0;
    if (clay) {
      const { blades, reach } = claymoreShape(clay);
      const step = (2.9 + sim.stride * 4.6) * ahead;
      for (let i = 0; i < blades; i++) {
        const b = sim.blade + step + (i / blades) * Math.PI * 2;
        const k = reach / 2.2;
        s.blade.put(x + Math.cos(b) * reach * 0.12, y + 0.95, z + Math.sin(b) * reach * 0.12, 0, -b, 0, k, 1.4, 1.3);
      }
      this.arc.position.set(x, y + 0.92, z);
      this.arc.rotation.y = -(sim.blade + step);
      this.arc.scale.setScalar(reach);
      ((this.arc.material as THREE.ShaderMaterial).uniforms.uA!).value = 0.3 + sim.stride * 0.5;
    }
    for (const k of Object.values(s)) k.end();
  }

  /** Where the coach is on screen, for the arrow at the edge. */
  busOnScreen(sim: Sim): { x: number; y: number; hidden: boolean } | null {
    if (!sim.bus) return null;
    const p = tmp.set(sim.bus.x, sim.bus.y + 2, sim.bus.z).project(this.camera);
    const pad = BUS.halfLength * 0.02;
    return { x: p.x, y: p.y, hidden: Math.abs(p.x) > 1 + pad || Math.abs(p.y) > 1 + pad };
  }
}
const tmp = new THREE.Vector3();
const size = new THREE.Vector2();
