/** Reads the rules' state and draws it. Nothing in here can change how a run goes. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUS, CAILLEACH, WARDEN } from '../sim/data.ts';
import type { EnemyKind } from '../sim/data.ts';
import type { Sim, SimEvent } from '../sim/sim.ts';
import { PLACES, terrain } from '../sim/terrain.ts';
import type { BossKind, PlaceId, Terrain } from '../sim/terrain.ts';
import { doorstep } from '../sim/visits.ts';
import { claymoreShape } from '../sim/weapons.ts';
import { CoachModel } from './coach.ts';
import { Critters } from './critters.ts';
import { CroneModel } from './crone.ts';
import { Folk } from './folk.ts';
import { Particles, Swarm } from './fx.ts';
import { FIRES, shared, WAVES } from './glsl.ts';
import { HaggisModel } from './haggis.ts';
import type { Finery } from './haggis.ts';
import { Post } from './post.ts';
import { atOnce, inTurns, turn } from './turns.ts';
import { compile, warmShadows } from './warm.ts';
import { moor, paintedGeometry, World } from './world.ts';
import type { Parts } from './world.ts';
import { WormModel } from './worm.ts';
import { Wraith } from './wraith.ts';
import type { Rival } from './wraith.ts';

export type Detail = 0 | 1 | 2;
/** One haggis on screen: his body, the sweep of his sword, and how brightly his way round is lit. */
interface Shown { model: HaggisModel; arc: THREE.Mesh; onHill: number; lastHill: number }
interface Flung { kind: EnemyKind; id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; h: number; spin: number; rate: number; life: number; size: number }

const WAVE_TINT = { lap: 0xffb040, pipes: 0x9fd0ff, thump: 0xfff0d0, broom: 0xffd98a } as const;
/** Slow enough to stay under three blinks a second. */
const BLINK = 15;
/** The most pixels worth drawing when nobody has asked for more: a 1440p screen, and a big phone or small tablet. */
const ENOUGH: Record<Detail, number> = { 2: 3.7e6, 1: 1.7e6, 0: 0.9e6 };
/** Steps a second, how high they bob, and how big they are drawn. */
const GAIT: Record<EnemyKind, [number, number, number]> = {
  tourist: [9, 0.1, 1.12], guide: [9, 0.1, 1.12], midge: [21, 0, 1.15], hunter: [9, 0.1, 1.12], coo: [5.5, 0.05, 1.12],
  walker: [8, 0.1, 1.14], crow: [13, 0, 1.05], skier: [3, 0, 1.15], snowman: [6, 0.16, 1.1], snowball: [0, 0, 1.1],
  bather: [9, 0.1, 1.14], gull: [11, 0, 1.15], jet: [5, 0.06, 1.1], partan: [11, 0.05, 1],
};
const WIDEST = 1.95;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

export class View {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(36, 1, 0.5, 600);
  private world: World;
  private readonly worlds = new Map<PlaceId, World>();
  private ground: Terrain;
  /** The first world, until its map is drawn. */
  private unmapped: World | null = null;
  private readonly folk: Folk;
  /** Him, and his pal once he has had one. */
  private readonly herd: Shown[] = [];
  private readonly coach = new CoachModel();
  private readonly crone = new CroneModel();
  private readonly worm = new WormModel();
  private readonly wraith = new Wraith();
  /** Whoever is running this same run beside him, and where they have got to. */
  rival: Omit<Rival, 'y'> | null = null;
  private beasts: Critters;
  /** How far the wind has carried things. */
  private readonly blow = new THREE.Vector2();
  private gust = 0;
  private readonly glow = new Particles(true);
  private readonly dust = new Particles(false);
  private readonly post: Post;
  /** What the camera can see this frame. */
  private readonly sight = new THREE.Frustum();
  private readonly swarms: Record<'dart' | 'caber' | 'bottle' | 'oat' | 'food' | 'net' | 'blade' | 'ball' | 'hail' | 'pie' | 'ripple', Swarm>;
  private readonly shadows: Swarm;
  private readonly focus = new THREE.Vector3();
  private flung: Flung[] = [];
  private shake = 0;
  private time = 0;
  private mood = 0;
  private wreck = 0;
  private zoom = 1;
  private hint = 1;
  /** How brightly the standing stones are calling. */
  private stones = 0;
  private fresh = true;
  titleEdge = 0;
  private w = 1;
  private h = 1;
  detail: Detail = 2;
  autoPixelBudget = Infinity;
  private scale = 1;
  private capped = true;
  /** Bosses whose shaders are ready. */
  private readonly met = new Set<string>();
  /** 0 to 1, from the settings. */
  shakeAmount = 1;
  private calm = true;

  /** Throws if there is no 3D to be had here. */
  static async open(canvas: HTMLCanvasElement, place: PlaceId, checked: boolean): Promise<View> {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    const view = new View(canvas, renderer, place, checked, await inTurns(moor(PLACES[place])), await inTurns(Folk.gather()));
    await turn();
    return view;
  }

  private constructor(canvas: HTMLCanvasElement, renderer: THREE.WebGLRenderer, place: PlaceId, checked: boolean, parts: Parts, folk: Folk) {
    this.renderer = renderer;
    this.folk = folk;
    // Asking whether each shader built makes the browser stop and wait for it, so only ask when testing.
    this.renderer.debug.checkShaderErrors = checked;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.world = new World(PLACES[place], this.renderer, parts, true);
    this.unmapped = this.world;
    this.ground = terrain(PLACES[place]);
    this.worlds.set(place, this.world);
    this.beasts = new Critters(PLACES[place], this.ground);
    // Everything else is sent again by itself. The baked maps have to be drawn again.
    canvas.addEventListener('webglcontextrestored', () => {
      this.met.clear();
      for (const w of this.worlds.values()) w.bake();
    });
    this.scene.fog = this.world.fog;

    const lam = (o: THREE.MeshLambertMaterialParameters): THREE.MeshLambertMaterial => new THREE.MeshLambertMaterial(o);
    const hot = (hex: number, k: number): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });
    const painted = lam({ vertexColors: true });
    const sword = mergeGeometries([
      // Classic Scottish two-handed claymore: broader tapered steel blade, dark fuller spine, sloped gold crossguard and pommel.
      paintedGeometry(new THREE.BoxGeometry(1.75, 0.055, 0.25).translate(1.08, 0, 0), 0xe6edf8),
      paintedGeometry(new THREE.BoxGeometry(1.45, 0.068, 0.07).translate(1.0, 0, 0), 0x9aa8bd),
      paintedGeometry(new THREE.ConeGeometry(0.135, 0.36, 4).rotateZ(-Math.PI / 2).scale(1, 0.42, 1).translate(2.12, 0, 0), 0xf8fbff),
      paintedGeometry(new THREE.BoxGeometry(0.11, 0.11, 0.44).rotateY(0.28).translate(0.26, 0, 0.22), 0xd8a236),
      paintedGeometry(new THREE.BoxGeometry(0.11, 0.11, 0.44).rotateY(-0.28).translate(0.26, 0, -0.22), 0xd8a236),
      paintedGeometry(new THREE.CylinderGeometry(0.065, 0.065, 0.56, 6).rotateZ(Math.PI / 2).translate(-0.08, 0, 0), 0x5c2d1b),
      paintedGeometry(new THREE.SphereGeometry(0.1, 8, 6).translate(-0.38, 0, 0), 0xe8b948),
    ])!;
    const rippleMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vU;
        void main(){
          float r = length(vU);
          if (r > 1.0) discard;
          float outer = 1.0 - smoothstep(0.03, 0.16, abs(r - 0.84));
          float inner = (1.0 - smoothstep(0.03, 0.14, abs(r - 0.54))) * 0.55;
          float a = (outer + inner) * 0.42 * (1.0 - smoothstep(0.86, 1.0, r));
          gl_FragColor = vec4(0.88, 0.96, 0.98, a);
        }`,
    });
    const shadowMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0); }',
      fragmentShader: 'varying vec2 vU; void main(){ float d = dot(vU, vU); if (d > 1.0) discard; float a = pow(1.0 - d, 1.85) * 0.36; gl_FragColor = vec4(0.08, 0.05, 0.09, a); }',
    });
    this.shadows = new Swarm(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), shadowMat, 460);
    this.shadows.mesh.renderOrder = 3;
    const dart = mergeGeometries([
      paintedGeometry(new THREE.ConeGeometry(0.07, 0.55, 5).rotateX(Math.PI / 2).translate(0, 0, 0.2), 0xb8f07a),
      paintedGeometry(new THREE.IcosahedronGeometry(0.16, 0).translate(0, 0, -0.15), 0xd86bff),
    ])!;
    this.swarms = {
      dart: new Swarm(dart, new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }), 260),
      caber: new Swarm(
        mergeGeometries([
          paintedGeometry(new THREE.CylinderGeometry(0.3, 0.24, 2, 9).rotateZ(Math.PI / 2), 0x9a6236),
          paintedGeometry(new THREE.CylinderGeometry(0.31, 0.31, 0.04, 9).rotateZ(Math.PI / 2).translate(-1.0, 0, 0), 0xe8c48c),
          paintedGeometry(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 9).rotateZ(Math.PI / 2).translate(1.0, 0, 0), 0xe8c48c),
        ])!, painted, 12, true,
      ),
      bottle: new Swarm(new THREE.CylinderGeometry(0.09, 0.17, 0.5, 8), hot(0xffa030, 1.6), 12),
      // A lit, faceted grain. Keep a gold core even on the night moor.
      oat: new Swarm(new THREE.OctahedronGeometry(1, 0).scale(0.75, 1.35, 0.75),
        lam({ color: 0xffed88, emissive: 0xd98614, flatShading: true }), 420),
      // Gran's piece. Two slices, a dark filling and a corner of cheese.
      food: new Swarm(mergeGeometries([
        paintedGeometry(new THREE.BoxGeometry(0.75, 0.1, 0.46).translate(0, -0.11, 0), 0xc48038),
        paintedGeometry(new THREE.BoxGeometry(0.77, 0.12, 0.47), 0x823527),
        paintedGeometry(new THREE.BoxGeometry(0.74, 0.04, 0.52).rotateY(0.22).translate(0, 0.07, 0), 0xffbc28),
        paintedGeometry(new THREE.BoxGeometry(0.75, 0.1, 0.46).translate(0, 0.14, 0), 0xffe4ab),
      ])!, lam({ vertexColors: true, emissive: 0x6a3410 }), 30, true),
      net: new Swarm(new THREE.TorusGeometry(0.34, 0.07, 6, 10), hot(0xff5a48, 1.7), 40),
      ball: new Swarm(new THREE.IcosahedronGeometry(0.3, 1), hot(0xfff2dc, 1.25), 60),
      hail: new Swarm(new THREE.OctahedronGeometry(0.5, 0).scale(0.7, 1.9, 0.7), hot(0xbfeaff, 1.3), 24, true),
      ripple: new Swarm(new THREE.PlaneGeometry(2.1, 2.1).rotateX(-Math.PI / 2), rippleMat, 220),
      pie: new Swarm(
        mergeGeometries([
          paintedGeometry(new THREE.CylinderGeometry(0.62, 0.5, 0.34, 14).translate(0, 0.17, 0), 0xb9762f),
          paintedGeometry(new THREE.CylinderGeometry(0.68, 0.68, 0.1, 14).translate(0, 0.36, 0), 0xf0c070),
          paintedGeometry(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 8).translate(0, 0.42, 0), 0x6a3420),
          paintedGeometry(new THREE.CylinderGeometry(0.8, 0.8, 0.05, 16), 0xf4f0e4),
        ])!, painted, 1, true,
      ),
      blade: new Swarm(sword, lam({ vertexColors: true, emissive: 0x445066 }), 6, true),
    };
    // On top of the water, not under it.
    this.swarms.ripple.mesh.renderOrder = 5;
    this.scene.add(
      this.world.root, this.folk.root, this.coach.root, this.crone.root, this.worm.root, this.wraith.root, this.shadows.mesh, this.glow.points, this.dust.points,
      ...Object.values(this.swarms).map((s) => s.mesh),
    );
    this.join();
    this.post = new Post(this.renderer);
    this.setDetail(2);
  }

  /** Another haggis on the moor. */
  private join(): void {
    const model = new HaggisModel(this.herd.length ? 0x58c8ff : 0xffc440);
    if (this.detail < 1) model.setDetail(false);
    const arc = new THREE.Mesh(
      new THREE.RingGeometry(0.32, 1, 44, 1, 0, Math.PI * 0.65).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
        uniforms: { uA: { value: 0 } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
        fragmentShader: /* glsl */ `
          varying vec3 vP; uniform float uA;
          void main(){
            float a = clamp(atan(-vP.z, vP.x) / 2.042, 0.0, 1.0);
            float r = length(vP.xz);
            float trail = pow(max(0.0, 1.0 - a), 2.5);
            float edge = smoothstep(0.75, 0.96, r) * (1.0 - smoothstep(0.965, 1.0, r));
            float core = smoothstep(0.87, 0.975, r) * pow(max(0.0, 1.0 - a), 1.45);
            float body = smoothstep(0.45, 0.9, r) * 0.1;
            vec3 col = mix(vec3(0.62, 0.82, 1.0), vec3(1.0, 0.84, 0.42), core * 0.78 + (1.0 - a) * 0.28);
            gl_FragColor = vec4(col * (body + edge * 0.92 + core * 0.75) * trail * uA, 1.0);
          }`,
      }),
    );
    this.scene.add(model.root, arc);
    this.herd.push({ model, arc, onHill: 0, lastHill: 0 });
  }

  /** Builds every shader `d` will use before any is needed, letting the browser do it in the background if it can. */
  async warm(d: Detail): Promise<void> {
    if (d >= 1) this.post.warm();
    const first = this.unmapped;
    this.unmapped = null;
    await Promise.all([first?.warm(), this.build(d)]);
  }
  /** A boss brings lamps, and every lit shader has to be built again to allow for them. Do it early, or the game stops dead as they arrive. */
  async warmBoss(kind: BossKind = this.world.place.boss): Promise<void> {
    const boss = { bus: this.coach, cailleach: this.crone, worm: this.worm }[kind].root;
    const what = `${kind} ${this.world.place.id} ${this.detail >= 1}`;
    if (this.met.has(what)) return;
    this.met.add(what);
    const was = boss.visible;
    boss.visible = true;
    const built = this.build(this.detail);
    boss.visible = was;
    // three draws the next shadows for the lamps it counted last, so have it count again without his.
    this.renderer.compile(new THREE.Group(), this.camera, this.scene);
    await built;
  }
  /** Include the whole moor. Three keys even unlit materials first drawn during a fight by the boss's light count. */
  private async build(d: Detail): Promise<void> {
    const { renderer, scene } = this;
    // No sense in building a boss who isn't here.
    const away = [this.coach.root, this.crone.root, this.worm.root].filter((o) => !o.visible);
    scene.remove(...away);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(d >= 1 ? this.post.frame : null);
    const built = Promise.all([compile(renderer, scene, this.camera), warmShadows(renderer, scene, this.camera)]);
    renderer.setRenderTarget(previous);
    scene.add(...away);
    await built;
  }

  /** Hits, blasts and warnings glow instead of flashing, and nothing blows out to white. */
  setCalm(on: boolean): void {
    this.calm = on;
    this.post.strength = on ? 0.3 : 0.4;
    this.glow.gain.value = on ? 0.9 : 1.8;
    this.coach.dazzle = this.crone.dazzle = this.worm.dazzle = on ? 0.35 : 1;
  }

  /** `scale` draws fewer pixels than that detail usually would. `capped` stops it filling a huge screen dot for dot. */
  setDetail(d: Detail, scale = 1, capped = true): void {
    if (d >= 1 !== this.detail >= 1) for (const o of this.herd) o.model.setDetail(d >= 1);
    this.detail = d;
    // The quickest picture goes straight to the screen. Whoever needs that needs the memory too.
    if (d === 0) this.post.free();
    this.scale = scale;
    this.capped = capped;
    this.world.setDetail(d === 2);
    this.resize(this.w, this.h);
  }

  resize(w: number, h: number): void {
    // A frame folded away to nothing has no shape. Keep the last one till it is opened again.
    if (!(w > 0 && h > 0)) return;
    this.w = w;
    this.h = h;
    const budget = Math.min(this.autoPixelBudget, ENOUGH[this.detail]);
    const dpr = Math.min(window.devicePixelRatio || 1, this.detail === 2 ? 2 : this.detail === 1 ? 1.25 : 0.8, this.capped ? Math.sqrt(budget / (w * h)) : 9);
    this.renderer.setPixelRatio(dpr * this.scale);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Tall screens pull back so the sides of the moor stay in view.
    this.zoom = Math.max(1, Math.min(1.5, 1.12 / Math.max(0.4, this.camera.aspect)));
    this.camera.updateProjectionMatrix();
  }

  /** Puts the right moor under him and the right coat on him. */
  setRun(sim: Sim, finery: Finery): void {
    const { place } = sim;
    shared.uWinter.value = place.winter ? 1 : 0;
    shared.uTidal.value = place.tidal ? 1 : 0;
    shared.uSide.value.set(sim.breed.side, -sim.breed.side);
    if (sim.pal && this.herd.length < 2) this.join();
    shared.uPair.value = sim.pal ? 1 : 0;
    this.herd.forEach((o, i) => {
      const breed = i ? sim.pal?.breed : sim.breed;
      o.model.root.visible = breed !== undefined;
      o.arc.visible = false;
      if (breed) o.model.dress(breed.id, breed.side, finery);
    });
    if (this.world.place !== place) {
      let w = this.worlds.get(place.id);
      if (!w) {
        w = new World(place, this.renderer, atOnce(moor(place)));
        this.worlds.set(place.id, w);
      }
      w.setDetail(this.detail === 2);
      this.scene.remove(this.world.root);
      this.world.rest();
      this.scene.add(w.root);
      this.world = w;
      this.ground = terrain(place);
      this.scene.fog = w.fog;
      this.beasts = new Critters(place, this.ground);
    }
    this.newRun();
  }
  newRun(): void {
    this.flung = [];
    this.shake = this.wreck = 0;
    this.mood = 0;
    this.hint = 1;
    this.fresh = true;
    this.rival = null;
    this.wraith.gone();
  }

  onEvent(e: SimEvent, sim: Sim): void {
    const { glow, dust } = this;
    const g = this.ground;
    const snow = sim.place.winter;
    // Whichever of them it happened to.
    const he = 'x' in e ? sim.closer(e.x, e.z) : sim;
    const wet = sim.wet(he.x, he.z) && !snow;
    const dirt = snow ? [0xf4f8fc, 0xd4e0ee] : wet ? [0xeaf6f8, 0xb8dce4] : [0xb59a6a, 0x8c7448];
    /** The ground, or the water over it. */
    const top = (x: number, z: number): number => Math.max(g.height(x, z), sim.tide.y);
    switch (e.t) {
      case 'kill': {
        const big = e.kind === 'coo' || e.kind === 'snowman' || e.kind === 'partan';
        const n = e.big ? 50 : big ? 14 : e.kind === 'midge' ? 3 : 5;
        dust.burst(n, e.x, e.y + 0.7, e.z, 3, 3, 6, 0.6, big ? 1.3 : 0.7, snow ? dirt : [0xe8dcc0, 0xc7b490]);
        glow.burst(e.kind === 'midge' ? 2 : 4, e.x, e.y + 0.9, e.z, 5, 5, 12, 0.4, 0.4, [0xffd070, 0xffffff]);
        // Snow just bursts.
        if (this.flung.length < 90 && e.kind !== 'snowman' && e.kind !== 'snowball') {
          const sp = Math.hypot(e.vx, e.vz);
          this.flung.push({
            kind: e.kind, id: e.id, size: e.big ? 1.75 : 1, x: e.x, y: e.y, z: e.z, vx: e.vx * 0.8, vz: e.vz * 0.8,
            vy: e.kind === 'coo' || e.kind === 'partan' ? (e.big ? 9 : 5) : 5 + Math.min(7, sp * 0.45), h: e.heading, spin: 0, rate: 6 + Math.random() * 8, life: e.kind === 'midge' ? 0.35 : e.big ? 2.4 : 1.25,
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
        const r = sim.hills[e.hill]!.r;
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
        glow.burst(8, he.x, he.y + 1, he.z, 5, 4, 10, 0.4, 0.5, [0xff5040, 0xffa080]);
        break;
      case 'tumble':
        dust.burst(16, e.x, he.y + 0.4, e.z, 5, 3, 6, 0.8, 1.4, dirt);
        this.kick(0.3);
        break;
      case 'leap':
        dust.burst(8, e.x, he.y + 0.2, e.z, 3, 1.2, 1, 0.5, 1.1, dirt);
        break;
      case 'land':
        dust.burst(14 + e.v * 3, e.x, he.y + 0.2, e.z, 6 + e.v, 1.6, 2, 0.6, 1.3, dirt);
        this.kick(0.12 + e.v * 0.05);
        break;
      case 'ram':
        glow.burst(9, e.x, he.y + 0.9, e.z, 8, 6, 16, 0.4, 0.6, [0xffc040, 0xffffff]);
        this.kick(e.v > 1 ? 0.4 : 0.1);
        break;
      case 'smash':
        glow.burst(26, e.x, top(e.x, e.z) + 0.4, e.z, 7, 6, 14, 0.6, 0.8, [0xff8020, 0xffd060, 0x6ab0ff]);
        break;
      case 'level':
        for (const o of sim.pal ? [sim, sim.pal] : [sim]) glow.burst(36, o.x, o.y + 0.6, o.z, 5, 11, 12, 1, 0.8, [0xffe080, 0xfff6d0]);
        break;
      case 'meet':
        // Gold from one side and blue from the other.
        glow.burst(e.whole ? 70 : 16, e.x, top(e.x, e.z) + 1.2, e.z, 9, 12, 13, 1.1, 0.8, [0xffc040, 0x58c8ff, 0xffffff]);
        if (e.whole) this.kick(0.3);
        break;
      case 'allcairns':
        glow.burst(160, sim.x, sim.y + 1, sim.z, 14, 16, 12, 1.8, 1, [0xffd060, 0x60e0c0, 0xffffff]);
        break;
      case 'beached':
        if (sim.boss) dust.burst(40, sim.boss.x, sim.boss.y + 0.5, sim.boss.z, 9, 5, 5, 1.2, 2.6, dirt);
        this.kick(0.9);
        break;
      case 'buscharge':
        this.kick(0.35);
        break;
      case 'slam':
        if (sim.boss) glow.burst(40, sim.boss.x, sim.boss.y + 0.5, sim.boss.z, 10, 5, 12, 0.8, 0.9, [0x9fe4ff, 0xffffff]);
        this.kick(0.5);
        break;
      case 'snuff':
        glow.burst(50, e.x, g.height(e.x, e.z) + 3, e.z, 8, 8, 9, 1.2, 0.9, [0x9fe4ff, 0x4aa0ff]);
        dust.burst(24, e.x, g.height(e.x, e.z) + 2.8, e.z, 3, 6, -2, 1.8, 2.2, [0x9aa4b0, 0xd0d8e0]);
        this.kick(0.35);
        break;
      case 'thaw':
        if (sim.boss) glow.burst(110, sim.boss.x, sim.boss.y + 3, sim.boss.z, 11, 12, 13, 1.3, 1.1, [0xffb060, 0xfff0c0, 0x9fe4ff]);
        this.kick(0.7);
        break;
      case 'doused':
        glow.burst(30, e.x, g.height(e.x, e.z) + 3, e.z, 6, 6, 9, 1, 0.8, [0x9fe4ff, 0x4aa0ff]);
        dust.burst(24, e.x, g.height(e.x, e.z) + 2.8, e.z, 3, 6, -2, 1.8, 2.2, [0x9aa4b0, 0xd0d8e0]);
        break;
      case 'great':
        glow.burst(120, sim.x, sim.y + 1, sim.z, 10, 15, 12, 1.4, 1, [0xffd060, 0xff6a9a, 0xffffff]);
        this.kick(0.6);
        break;
      case 'gran':
      case 'piece':
        glow.burst(40, sim.x, sim.y + 1, sim.z, 6, 9, 10, 1.1, 0.8, [0xffd98a, 0x9fe08a, 0xffffff]);
        break;
      case 'bargain':
        for (let i = 0; i < 70; i++) {
          const a = (i / 7) * Math.PI * 2 + 0.3;
          const { x, z } = sim.place.stones;
          glow.add(x + Math.cos(a) * 6.5, g.height(x, z) + Math.random() * 3.5, z + Math.sin(a) * 6.5, Math.cos(a) * 2, 3 + Math.random() * 5, Math.sin(a) * 2, -1, 1.6, 0.8, i % 2 ? 0x9fe8d8 : 0xffffff);
        }
        this.kick(0.6);
        break;
      case 'hailhit': {
        const y = top(e.x, e.z);
        glow.burst(9, e.x, y + 0.3, e.z, 8, 7, 18, 0.45, 0.6, [0xbfeaff, 0xffffff]);
        dust.burst(7, e.x, y + 0.2, e.z, 5, 3, 5, 0.6, 1.4, [0xf4f8fc]);
        this.kick(0.1);
        break;
      }
      case 'bark':
        glow.burst(3, e.x, g.height(e.x, e.z) + 0.8, e.z, 5, 4, 10, 0.3, 0.45, [0xffffff, 0xffe0a0]);
        break;
      case 'chiefdown':
        glow.burst(130, e.x, top(e.x, e.z) + 1.5, e.z, 12, 15, 13, 1.4, 1.1, [0xffd060, 0xfff6d0, 0xff8a40]);
        this.kick(0.8);
        break;
      case 'chief':
        this.kick(0.5);
        break;
      case 'streak':
        glow.burst(Math.min(90, 20 + e.n * 2), sim.x, sim.y + 1, sim.z, 9, 10, 12, 1, 0.7, [0xffe080, 0xffffff, 0xff9a40]);
        break;
      case 'reel':
        // Up and round, one turn for every hill.
        for (let i = 0; i < e.n * 16; i++) {
          const a = i / 2.6;
          const up = i / (e.n * 16);
          glow.add(sim.x + Math.cos(a) * 1.6, sim.y + 0.4 + up * 2, sim.z + Math.sin(a) * 1.6, -Math.sin(a) * 5, 3 + up * 9, Math.cos(a) * 5, 6, 1.1, 0.6, RIBBON[i % 3]!);
        }
        if (!e.full) break;
        for (const h of sim.hills) glow.burst(46, h.x, g.height(h.x, h.z) + 3, h.z, 10, 18, 12, 1.8, 1.2, RIBBON);
        this.kick(0.9);
        break;
      case 'rage':
        if (sim.boss) glow.burst(90, sim.boss.x, sim.boss.y + 2.5, sim.boss.z, 15, 8, 9, 1, 1.2, [0xff5030, 0xffa040]);
        this.kick(0.9);
        break;
      case 'tidein':
        this.kick(0.25);
        break;
      case 'stayout':
        this.fresh = true;
        this.wreck = 0;
        break;
      case 'win':
        if (sim.boss) {
          const { x, y, z, kind } = sim.boss;
          const cold = kind !== 'bus';
          glow.burst(220, x, y + 2, z, 18, 20, 16, 1.7, 1.6, cold ? [0x9fe4ff, 0xffffff, 0xffd9a0, 0x6ab0ff] : [0xffa030, 0xffe080, 0xffffff, 0xff5030]);
          dust.burst(60, x, y + 1.5, z, 9, 8, 3, 2.2, 4, cold ? [0xffffff, 0xcfe4f6] : [0x4a4038, 0x7a6a58]);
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
    const g = this.ground;
    const x = lerp(sim.px, sim.x, alpha);
    const y = lerp(sim.py, sim.y, alpha);
    const z = lerp(sim.pz, sim.z, alpha);

    // Dusk falls over four minutes; the bus comes at night; winning brings the morning.
    const want = scene === 'title' ? (sim.place.winter ? 0.12 : sim.place.tidal ? 0.3 : 0.62) : sim.over === 'won' ? 4 : Math.min(3, ((sim.time - sim.dawn) / (sim.bossAt - sim.dawn)) * 2.55 + (sim.boss ? 0.45 : 0));
    this.mood = this.fresh || scene === 'title' ? want : this.mood + Math.sign(want - this.mood) * Math.min(Math.abs(want - this.mood), dt * 0.4);
    this.world.setMood(this.mood);
    this.aim(sim, alpha, x, y, z, dt, scene);
    this.camera.updateMatrixWorld();
    this.sight.setFromProjectionMatrix(sees.multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));

    const each = (what: (o: Shown, i: 0 | 1) => void): void => {
      what(this.herd[0]!, 0);
      if (sim.pal) sim.asPal(() => what(this.herd[1]!, 1));
    };
    each((o) => this.show(o, sim, alpha, dt, scene));
    const them = this.rival;
    this.wraith.update(them && { ...them, y: Math.max(g.height(them.x, them.z), sim.tide.y - 0.55) }, { x, z }, dt);
    each(() => this.trail(sim, lerp(sim.px, sim.x, alpha), lerp(sim.py, sim.y, alpha), lerp(sim.pz, sim.z, alpha), dt));
    this.drawFolk(sim, alpha, dt);
    this.drawKit(sim, alpha, t, dt, each);
    if (sim.over === 'won') this.wreck += dt;
    const b = sim.boss;
    const bus = b?.kind === 'bus' ? b : null;
    this.coach.update(bus, alpha, dt, t, bus ? Math.cos(bus.heading) * g.gradX(bus.x, bus.z) + Math.sin(bus.heading) * g.gradZ(bus.x, bus.z) : 0, this.wreck);
    const crone = b?.kind === 'cailleach' ? b : null;
    this.crone.update(crone, alpha, dt, t, this.wreck);
    const worm = b?.kind === 'worm' ? b : null;
    this.worm.update(worm, alpha, dt, t, sim.tide.y, (px, pz) => g.height(px, pz), this.wreck);
    if (worm && dt > 0 && !sim.over && worm.mode !== 'beached') {
      // Spray off the bow, and off every hump.
      const fast = worm.mode === 'charge' ? 4 : 1;
      for (let i = this.many(fast, dt); i > 0; i--) this.dust.add(worm.x + (Math.random() - 0.5) * 2, sim.tide.y + 0.2, worm.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 6, 3 + fast * 1.4, (Math.random() - 0.5) * 6, 11, 0.7, 0.8, 0xe4f4f6);
      const h = worm.humps[(Math.random() * worm.humps.length) | 0]!;
      if (this.now(1, dt)) this.dust.add(h.x, sim.tide.y + 0.1, h.z, (Math.random() - 0.5) * 3, 1.6, (Math.random() - 0.5) * 3, 6, 0.6, 0.8, 0xe4f4f6);
    }
    if (crone && dt > 0 && !sim.over) {
      const { tip } = this.crone;
      const warm = crone.thaw > 0;
      if (this.now(0.6, dt)) this.glow.add(tip.x + Math.random() - 0.5, tip.y, tip.z + Math.random() - 0.5, 0, 1, 0, 2, 0.9, 0.5, warm ? 0xffb060 : 0x9fe4ff);
      if (warm) for (let i = this.many(1, dt); i > 0; i--) this.dust.add(crone.x + (Math.random() - 0.5) * 2.6, crone.y + 1 + Math.random() * 3, crone.z + (Math.random() - 0.5) * 2.6, 0, 0, 0, 12, 0.6, 0.3, 0xbfe6ff);
      else if (this.now(0.5, dt)) this.dust.add(crone.x + (Math.random() - 0.5) * 3.5, crone.y + 0.3, crone.z + (Math.random() - 0.5) * 3.5, 0, 0.8, 0, 0, 1.1, 1.6, 0xe6f0fa);
    }

    // --- light on the ground
    shared.uTitle.value = scene === 'title' ? 1 : 0;
    shared.uTime.value = t;
    shared.uSea.value = sim.tide.y;
    this.world.live(t, sim.pie <= 0, sim.tide.y);
    const { lum } = this.world.croft;
    if (Math.random() < dt * 9 && this.seen(lum.x, lum.y, lum.z, 6)) this.dust.add(lum.x, lum.y, lum.z, 0.5 + Math.random() * 0.5, 1.7, -0.3, -0.35, 3.2, 1.0, 0xd8d2cc);
    const needHint = scene === 'title' ? 0.4 : sim.stats.laps < 2 ? 1 : 0.35;
    this.hint += (needHint - this.hint) * Math.min(1, dt * 2);
    each((o, i) => {
      shared.uPlay.value[i]!.set(lerp(sim.px, sim.x, alpha), lerp(sim.py, sim.y, alpha), lerp(sim.pz, sim.z, alpha), sim.stride);
      if (sim.hill >= 0) o.lastHill = sim.hill;
      const h = sim.hills[o.lastHill]!;
      o.onHill += ((sim.hill >= 0 && !sim.over ? 1 : 0) - o.onHill) * Math.min(1, dt * 5);
      shared.uHill.value[i]!.set(h.x, h.z, h.r, o.onHill);
      shared.uLap.value[i]!.set(sim.lapStart, sim.lapAngle, this.hint, sim.fit);
    });
    for (let i = 0; i < WAVES; i++) {
      const w = sim.waves[sim.waves.length - 1 - i];
      const v = shared.uWaves.value[i]!;
      if (!w) { v.w = 0; continue; }
      v.set(w.x, w.z, w.r + w.speed * alpha / 60, (1 - w.r / w.max) * (w.kind === 'lap' ? 1.5 : 0.75) * (this.calm ? 0.5 : 1));
      shared.uWaveCol.value[i]!.set(WAVE_TINT[w.kind]);
    }
    for (let i = 0; i < FIRES; i++) {
      const f = sim.fires[i];
      const v = shared.uFires.value[i]!;
      if (!f) { v.w = 0; continue; }
      v.set(f.x, f.z, f.r, Math.min(1, f.life * 1.6));
      if (this.now(0.55, dt)) {
        const a = Math.random() * 6.283;
        const d = Math.sqrt(Math.random()) * f.r * 0.85;
        const fx = f.x + Math.cos(a) * d;
        const fz = f.z + Math.sin(a) * d;
        this.glow.add(fx, Math.max(g.height(fx, fz), sim.tide.y) + 0.2, fz, 0, 2.6, 0, -1.5, 0.55, 1.25, Math.random() < 0.3 ? 0x5a9cff : 0xff8424);
      }
    }
    for (const v of shared.uRings.value) v.w = 0;
    let ring = 0;
    for (const r of sim.rings) {
      // One that hasn't set off yet must not hide the ones behind it in the list.
      if (r.r <= 0 || ring > 3) continue;
      shared.uRings.value[ring++]!.set(r.x, r.z, r.r + (CAILLEACH.ringSpeed * alpha) / 60, Math.min(1, (r.max - r.r) / 4) * (r.hit === (sim.pal ? 3 : 1) ? 0.5 : 1));
    }
    for (let i = 0; i < 12; i++) {
      const m = sim.marks[i];
      shared.uMarks.value[i]!.set(m?.x ?? 0, m?.z ?? 0, m ? Math.max(0, 1 - m.t / CAILLEACH.hailTime) : 0, m ? CAILLEACH.hailRadius : 0);
    }
    // Whoever is after a fire has a blue ring round them.
    const after = sim.warden && !sim.over ? sim.warden : null;
    if (after) shared.uMarks.value[Math.min(11, sim.marks.length)]!.set(lerp(after.who.px, after.who.x, alpha), lerp(after.who.pz, after.who.z, alpha), Math.max(0.1, 1 - after.t / WARDEN.douse), 1.7);
    // The stones glimmer until they have had their say.
    const st = sim.place.stones;
    this.stones += ((sim.stones.used || scene === 'title' ? 0 : sim.stones.near ? 1 : 0.6) - this.stones) * Math.min(1, dt * 3);
    shared.uStones.value.set(st.x, st.z, this.stones < 0.02 ? 0 : this.stones, sim.stones.from);
    shared.uTurn.value = sim.stones.turn;
    const w = sim.wind;
    const push = w.mode === 'warn' ? 0.45 : w.mode === 'blow' ? Math.min(1, w.t) : 0;
    this.gust += (push - this.gust) * Math.min(1, dt * 3);
    const drift = sim.place.winter ? 1.2 + this.gust * 17 : 0;
    this.blow.x += Math.cos(w.angle) * drift * dt;
    this.blow.y += Math.sin(w.angle) * drift * dt;
    shared.uGust.value.set(Math.cos(w.angle), Math.sin(w.angle), shared.uGust.value.z + this.gust * 2.6 * dt, this.gust);
    if (b && b.mode === 'aim' && !sim.over) shared.uLane.value.set(b.x, b.z, b.heading, 1);
    else shared.uLane.value.w = Math.max(0, shared.uLane.value.w - dt * 5);
    this.world.burn(sim.lit, sim.heat, sim.over ? [] : sim.reel.hills, t, x, z);
    if (dt > 0) {
      sim.hills.forEach((hill, i) => {
        if (sim.lit[i] && this.now(0.35, dt) && Math.hypot(hill.x - x, hill.z - z) < 50) {
          const top = this.world.cairns[i]!.top;
          this.glow.add(top.x + Math.random() - 0.5, top.y + 1, top.z + Math.random() - 0.5, Math.random() * 2, 4, 0, -1, 1.6, 0.35, 0xffa040);
        }
      });
    }

    this.world.mow(this.focus.x, this.focus.z, this.sight);
    this.world.haze(scene === 'title' ? 1 : this.dist);
    this.world.follow(this.focus.x, this.focus.y, this.focus.z, this.camera.position);
    const px = this.renderer.getDrawingBufferSize(size).y;
    const k = px / (2 * Math.tan((this.camera.fov * Math.PI) / 360));
    this.world.flakes(this.focus, this.blow, k);
    this.glow.tick(t, k);
    this.dust.tick(t, k);
    this.fresh = false;
    if (this.detail >= 1) this.post.render(this.scene, this.camera);
    else this.renderer.render(this.scene, this.camera);
  }
  /** Whoever's turn it is to be him. */
  private show(o: Shown, sim: Sim, alpha: number, dt: number, scene: 'title' | 'play'): void {
    const g = this.ground;
    const x = lerp(sim.px, sim.x, alpha);
    const z = lerp(sim.pz, sim.z, alpha);
    o.model.near(scene === 'title' || sim.over !== '', scene === 'title');
    o.model.update({
      x, y: lerp(sim.py, sim.y, alpha), z, groundY: g.height(x, z), vx: sim.vx, vz: sim.vz, heading: sim.heading, gx: g.gradX(x, z), gz: g.gradZ(x, z), dt, time: this.time, hot: sim.tilting,
      stride: sim.stride, wobble: sim.wobble, tumbling: sim.tumble > 0, dizzy: sim.dizzy > 0, airborne: sim.airborne, vy: sim.vy,
      hurt: sim.grace > 0 && sim.tumble <= 0 && !sim.over ? (this.calm ? 0.45 : 0.35 + 0.35 * Math.sin(this.time * BLINK)) : 0, dead: sim.over === 'dead',
    });
  }
  /** Is any of a thing this big in the picture? Leave room for its shadow. */
  private seen(x: number, y: number, z: number, r: number): boolean {
    ball.center.set(x, y, z);
    ball.radius = r;
    return this.sight.intersectsSphere(ball);
  }

  private aim(sim: Sim, alpha: number, x: number, y: number, z: number, dt: number, scene: 'title' | 'play'): void {
    const k = this.fresh ? 1 : Math.min(1, dt * 4.5);
    const cam = this.camera;
    this.shake = Math.max(0, this.shake - dt * 2.4);
    if (cam.view?.enabled) cam.clearViewOffset();
    if (scene === 'title') {
      this.focus.set(x, y, z);
      const h = sim.hills[0]!;
      const way = sim.breed.side;
      // Ahead of him and a bit downhill, looking back, so he is always running into shot.
      const a = Math.atan2(z - h.z, x - h.x) + 0.62 * way;
      const r = h.r + 0.5;
      const cx = h.x + Math.cos(a) * r;
      const cz = h.z + Math.sin(a) * r;
      const pos = tmp.set(cx, Math.max(this.ground.height(cx, cz) + 1.7, y - 0.3), cz);
      cam.position.lerp(pos, this.fresh ? 1 : Math.min(1, dt * 3));
      if (this.w <= this.h && this.w <= 720 && this.titleEdge > 0) {
        // Move the framing, not the horizon tilt. Leave space for the bonnet and the feet.
        const height = Math.max(110, this.titleEdge - 70);
        const centre = 70 + height * 0.5;
        cam.lookAt(x, y + 1, z);
        const distance = cam.position.distanceTo(tmp.set(x, y + 1, z));
        const span = Math.max(2.8, this.h * 3.65 / height);
        this.setFov(2 * Math.atan(span / (2 * distance)) * 180 / Math.PI, 1);
        cam.setViewOffset(this.w, this.h, 0, this.h * 0.5 - centre, this.w, this.h);
        return;
      }
      const wide = this.w > this.h ? 0.30 : 0;
      cam.lookAt(x + (z - cz) * wide, y + (wide ? 1.4 : -1.45), z - (x - cx) * wide);
      // Leave room above the bonnet for the Back button on a phone.
      this.setFov(wide ? 42 : 84, 1);
      return;
    }
    const lead = sim.over ? 0 : 0.32;
    const b = sim.boss;
    let fx = x + sim.vx * lead;
    let fz = z + sim.vz * lead - 1.2;
    let far = this.zoom * (1 + sim.stride * 0.05);
    const { pal } = sim;
    if (pal) {
      // Half way between them, and far enough back for both.
      const qx = lerp(pal.px, pal.x, alpha);
      const qz = lerp(pal.pz, pal.z, alpha);
      const [ox, oz] = [Math.abs(qx - x), Math.abs(qz - z)];
      x = (x + qx) / 2;
      z = (z + qz) / 2;
      y = (y + lerp(pal.py, pal.y, alpha)) / 2;
      fx = x + (sim.vx + pal.vx) * lead * 0.4;
      // The picture shows twice as much moor beyond them as it does this side of them.
      fz = z + (sim.vz + pal.vz) * lead * 0.4 - 1.2 + oz * 0.16;
      far = Math.max(1.12, (ox / 2 + 4.5) / (9 * this.camera.aspect), (oz * 0.34 + 5.5) / 10.5);
    }
    if (b && !sim.over) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d < 40) { fx += (b.x - x) * 0.16; fz += (b.z - z) * 0.16; far *= 1.14; }
    }
    if (sim.over === 'won' && b) {
      // Both of them if they fit, but always him.
      const k = Math.min(0.5, 6 / (Math.hypot(b.x - x, b.z - z) || 1));
      fx = lerp(x, b.x, k);
      fz = lerp(z, b.z, k);
      far *= 0.85;
    }
    if (sim.over === 'dead') far *= 0.62;
    this.focus.x += (fx - this.focus.x) * k;
    this.focus.z += (fz - this.focus.z) * k;
    this.focus.y += (y - this.focus.y) * (this.fresh ? 1 : Math.min(1, dt * 3));
    this.dist = this.fresh ? far : this.dist + (far - this.dist) * Math.min(1, dt * 1.8);
    const s = this.shake * this.shake * this.shakeAmount * 0.9;
    const t = this.time;
    // Bring the skyline and the sides of the hills into view without
    // changing the framing needed by a pair, a boss or a narrow screen.
    this.tilt += ((b || pal || cam.aspect < 1 ? 0 : 1) - this.tilt) * (this.fresh ? 1 : Math.min(1, dt * 3));
    const pitch = this.tilt;
    cam.position.set(
      this.focus.x + Math.sin(t * 61) * s, this.focus.y + (22.5 - 4.0 * pitch) * this.dist + Math.sin(t * 53 + 1) * s, this.focus.z + (23 + 3.5 * pitch) * this.dist + Math.sin(t * 47 + 2) * s,
    );
    cam.lookAt(this.focus.x, this.focus.y + 0.5, this.focus.z);
    this.setFov(36 + sim.stride * 3 * this.shakeAmount, Math.min(1, dt * 3));
  }
  private tilt = 0;
  private dist = 1;
  private fov = 36;
  private setFov(f: number, k: number): void {
    this.fov += (f - this.fov) * (this.fresh ? 1 : k);
    // Folk arrive just off the sides of an ordinary wide screen. A wider one looks closer in, or they would pop up in front of you.
    const slim = Math.max(0.72, Math.min(1, WIDEST / this.camera.aspect));
    this.camera.fov = (Math.atan(Math.tan((this.fov * Math.PI) / 360) * slim) * 360) / Math.PI;
    this.camera.updateProjectionMatrix();
  }

  /** How many to let go this frame, for about `n` every sixtieth of a second. The same on a slow phone as on a fast screen, and none while time stands still. */
  private many(n: number, dt: number): number {
    return Math.floor(n * dt * 60 + Math.random());
  }
  private now(n: number, dt: number): boolean {
    return Math.random() < n * dt * 60;
  }

  private trail(sim: Sim, x: number, y: number, z: number, dt: number): void {
    if (dt <= 0 || sim.airborne || sim.over) return;
    const speed = Math.hypot(sim.vx, sim.vz);
    if (sim.wet(x, z) && !sim.place.winter) {
      const sea = sim.tide.y + 0.1;
      // Fast enough and he throws up a proper wake.
      if (speed > 9 && this.now(1, dt)) for (const k of [-1, 1]) this.dust.add(x, sea, z, -sim.vz * 0.3 * k - sim.vx * 0.1, 3.2, sim.vx * 0.3 * k - sim.vz * 0.1, 11, 0.6, 0.6, 0xeaf6f8);
      if (speed > 2 && this.now(0.6, dt)) this.dust.add(x, sea, z, (Math.random() - 0.5) * 3, 3.5, (Math.random() - 0.5) * 3, 10, 0.5, 0.45, 0xd8ecf5);
      return;
    }
    if (speed > 4 && this.now(0.3 + sim.stride * 0.4, dt)) {
      this.dust.add(x - sim.vx * 0.06, y + 0.15, z - sim.vz * 0.06, -sim.vx * 0.12, 1, -sim.vz * 0.12, 1, 0.5, 0.75 + sim.stride * 0.6, sim.place.winter ? 0xf2f7fc : 0xc4ad80);
    }
    if (sim.tilting) {
      for (let i = this.many(2, dt) - 1; i >= 0; i--) {
        this.glow.add(
          x + (Math.random() - 0.5) * 1.1, y + 0.3 + Math.random() * 1.1, z + (Math.random() - 0.5) * 1.1,
          -sim.vx * 0.1, Math.random() * 2, -sim.vz * 0.1, 0, 0.55, 0.65, i % 2 ? 0xffc040 : 0xff8a30,
        );
      }
    }
    // The longer the reel, the more of a ribbon behind him.
    const reel = sim.reel.hills.length;
    if (reel > 1 && speed > 4) {
      const a = this.time * 9;
      for (let i = this.many(reel * 0.22, dt); i > 0; i--) {
        const k = i % 2 ? a : a + Math.PI;
        this.glow.add(x + Math.cos(k) * 1.1, y + 0.9 + Math.sin(k) * 0.7, z + Math.sin(k) * 1.1, 0, 0.6, 0, 0, 0.9, 0.5, RIBBON[i % 3]!);
      }
    }
    if (sim.tumble > 0 && this.now(1, dt)) this.dust.add(x, y + 0.3, z, (Math.random() - 0.5) * 4, 2, (Math.random() - 0.5) * 4, 5, 0.7, 1.1, sim.place.winter ? 0xf2f7fc : 0xb59a6a);
    if (sim.wobble > 0.35 && this.now(0.3, dt)) this.glow.add(x, y + 2.2, z, (Math.random() - 0.5) * 5, 4, (Math.random() - 0.5) * 5, 14, 0.5, 0.4, 0xbfe6ff);
  }

  private drawFolk(sim: Sim, a: number, dt: number): void {
    const f = this.folk;
    const g = this.ground;
    const sh = this.shadows;
    const drop = (x: number, y: number, z: number, r: number): void => {
      if (sim.wet(x, z) && !sim.place.winter) return;
      const gx = g.gradX(x, z);
      const gz = g.gradZ(x, z);
      sh.put(x, Math.max(y, sim.place.winter ? -0.68 : -9) + 0.06, z, -Math.atan(gz), 0, Math.atan(gx), r, 1, r);
    };
    f.begin();
    sh.begin();
    this.beasts.draw(f, sim.x, sim.z, sim.stride, dt, (x, y, z, r) => this.seen(x, y, z, r), drop);
    for (const e of sim.enemies) {
      const x = lerp(e.px, e.x, a);
      const y = lerp(e.py, e.y, a);
      const z = lerp(e.pz, e.z, a);
      if (!this.seen(x, y, z, e.kind === 'midge' ? 2.5 : 6)) continue;
      const [beat, lift, usual] = GAIT[e.kind];
      const size = usual * e.big;
      const pace = (beat / Math.sqrt(e.big)) * (e.mode === 'charge' ? 2.4 : e.mode === 'aim' ? 0 : e.hurry > 0 ? 1.4 : 1);
      const ph = sim.time * pace + e.phase;
      // Something that size would light up the whole hill.
      const flash = e.flash > 0 ? (this.calm ? 0.2 : 0.6) / (e.big * e.big) : e.mode === 'aim' ? (this.calm ? 0.35 : 0.25 + 0.25 * Math.sin(sim.time * BLINK)) : 0;
      const groundY = g.height(x, z);
      if (e.kind === 'snowball') {
        f.put(e.kind, e.id, x, y + 0.6, z, e.heading, 0, flash, size, sim.time * e.pace * 1.5 + e.phase);
        drop(x, groundY, z, 0.7 * size);
        if (this.now(0.1, dt)) this.dust.add(x, y + 0.2, z, 0, 1, 0, 2, 0.5, 0.7, 0xf4f8fc);
        continue;
      }
      if (e.kind === 'skier') {
        // Lie to the slope, or the skis stick out of it.
        const lean = -Math.atan(Math.cos(e.heading) * g.gradX(x, z) + Math.sin(e.heading) * g.gradZ(x, z));
        f.put(e.kind, e.id, x, y + 0.05, z, e.heading, ph, flash, size, lean, e.flash > 0 ? 0.6 : 0);
        drop(x, groundY, z, 0.65 * size);
        if (e.pace > 5 && this.now(0.25, dt)) this.dust.add(x, y + 0.2, z, (Math.random() - 0.5) * 3, 2, (Math.random() - 0.5) * 3, 5, 0.6, 0.9, 0xf4f8fc);
        continue;
      }
      if (e.kind === 'jet') {
        const wet = sim.wet(x, z);
        const bump = wet ? Math.sin(ph * 1.7) * 0.07 : 0;
        f.put(e.kind, e.id, x, y + (wet ? 0.12 : 0) + bump, z, e.heading, ph, flash, size, wet ? -Math.min(0.22, e.pace * 0.02) + bump : 0, e.flash > 0 ? 0.6 : 0);
        if (!wet) drop(x, groundY, z, 0.9 * size);
        if (wet && e.pace > 5 && this.now(0.5, dt)) this.dust.add(x - Math.cos(e.heading) * 1.4, sim.tide.y + 0.1, z - Math.sin(e.heading) * 1.4, (Math.random() - 0.5) * 3, 3.4, (Math.random() - 0.5) * 3, 10, 0.55, 0.7, 0xeaf6f8);
        continue;
      }
      if (e.kind === 'crow' || e.kind === 'gull') {
        const swoop = e.mode === 'charge' ? Math.sin(Math.min(1, e.t / 0.95) * Math.PI) : 0;
        f.put(e.kind, e.id, x, y + 1.3 - swoop * 1.7 + Math.sin(ph * 0.3) * 0.2, z, e.heading, e.mode === 'charge' ? 0.6 : ph, flash, size, swoop * 0.35);
        drop(x, groundY, z, (0.42 + swoop * 0.28) * size);
        continue;
      }
      const bob = e.kind === 'midge' ? 0.35 + Math.sin(ph * 0.3) * 0.25 : Math.abs(Math.sin(ph)) * lift;
      const lean = e.mode === 'charge' ? 0.12 : e.mode === 'aim' && (e.kind === 'coo' || e.kind === 'partan') ? 0.16 + Math.sin(sim.time * 34) * 0.03 : 0;
      f.put(e.kind, e.id, x, y + bob, z, e.heading, ph, flash, size, lean, e.flash > 0 ? 0.6 : 0);
      if (e.kind !== 'midge') drop(x, groundY, z, (e.kind === 'coo' || e.kind === 'partan' || e.kind === 'snowman' ? 1.15 : 0.62) * size);
    }
    sim.dogs.forEach((o, i) => {
      const x = lerp(o.px, o.x, a);
      const z = lerp(o.pz, o.z, a);
      const y = Math.max(g.height(x, z), -0.8);
      const ph = this.time * (4 + o.speed * 0.95) + i;
      const lean = -Math.atan(Math.cos(o.heading) * g.gradX(x, z) + Math.sin(o.heading) * g.gradZ(x, z));
      f.put('collie', i, x, y + Math.abs(Math.sin(ph * 0.5)) * 0.02 * o.speed, z, o.heading, ph, 0, 1.3, lean);
      drop(x, y, z, 0.72);
    });
    if (sim.boss && !sim.over) {
      const bx = lerp(sim.boss.px, sim.boss.x, a);
      const bz = lerp(sim.boss.pz, sim.boss.z, a);
      if (sim.boss.kind === 'cailleach') drop(bx, g.height(bx, bz), bz, 2.35);
      else if (sim.boss.kind === 'bus') sh.put(bx, g.height(bx, bz) + 0.07, bz, 0, Math.PI / 2 - sim.boss.heading, 0, BUS.halfWidth * 1.4, 1, BUS.halfLength * 1.18);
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
      const floor = Math.max(g.height(c.x, c.z), sim.tide.y - 0.3);
      if (c.y < floor) {
        if (floor > g.height(c.x, c.z) && !sim.place.winter && c.vy < -3) this.dust.burst(6, c.x, sim.tide.y + 0.1, c.z, 3, 6, 12, 0.6, 0.8, [0xeaf6f8, 0xc4e4ea]);
        c.y = floor;
        c.vy = Math.abs(c.vy) * 0.42;
        c.vx = c.vx * 0.7 - g.gradX(c.x, c.z) * 5;
        c.vz = c.vz * 0.7 - g.gradZ(c.x, c.z) * 5;
      }
      f.put(c.kind, c.id, c.x, c.y + 0.4, c.z, c.h, c.spin * 3, 0, 1.1 * c.size * Math.min(1, c.life * 3.5), c.spin);
      this.flung[n++] = c;
    }
    this.flung.length = n;
    f.end();
    sh.end();
  }

  private drawKit(sim: Sim, a: number, t: number, dt: number, each: (what: (o: Shown) => void) => void): void {
    const s = this.swarms;
    const g = this.ground;
    const ahead = a / 60;
    for (const k of Object.values(s)) k.begin();
    for (const d of sim.darts) s.dart.put(d.x + d.vx * ahead, d.y, d.z + d.vz * ahead, 0, Math.PI / 2 - Math.atan2(d.vz, d.vx), t * 14, 1.25);
    for (const c of sim.cabers) {
      const h = Math.atan2(c.vz, c.vx);
      s.caber.put(c.x + c.vx * ahead, c.y + 0.35 + Math.abs(Math.sin(c.spin * 0.5)) * 0.5, c.z + c.vz * ahead, c.spin, Math.PI / 2 - h, 0, c.half, 1.15, 1.15);
      if (this.now(0.4, dt)) this.dust.add(c.x, c.y + 0.2, c.z, 0, 1, 0, 1, 0.5, 1, 0xc4ad80);
    }
    for (const b of sim.bottles) {
      const k = (b.t + ahead) / b.time;
      const bx = lerp(b.x0, b.x1, k);
      const bz = lerp(b.z0, b.z1, k);
      const by = lerp(b.y0, sim.floor(b.x1, b.z1), k) + Math.sin(k * Math.PI) * 4;
      s.bottle.put(bx, by, bz, t * 13, 0, t * 5, 1.3);
      if (this.now(1, dt)) this.glow.add(bx, by, bz, 0, 0, 0, 0, 0.25, 0.7, 0xff9a30);
    }
    for (const o of sim.oatsOut) {
      const ox = o.x + o.vx * ahead;
      const oz = o.z + o.vz * ahead;
      // Keep the centre of a pickup above the grass and a rising tide.
      const floor = Math.max(g.height(ox, oz), sim.tide.y);
      if (!this.seen(ox, floor, oz, 2)) continue;
      const oy = floor + 0.65 + Math.sin(t * 3 + o.x) * 0.1 + Math.max(0, 0.4 - o.t) * 3;
      if (o.food) s.food.put(ox, oy + 0.1, oz, 0.3, t * 2, 0, 1.15);
      else s.oat.put(ox, oy, oz, 0, t * 2.4 + o.z, 0.35, 0.15 + Math.min(0.24, o.value * 0.032));
    }
    for (const o of sim.balls) {
      s.ball.put(o.x + o.vx * ahead, o.y + 0.2, o.z + o.vz * ahead, t * 20, t * 17, 0, 1.2);
      if (this.now(1, dt)) this.glow.add(o.x, o.y + 0.2, o.z, 0, 0, 0, 0, 0.22, 0.55, 0xffe2b0);
    }
    for (const m of sim.marks) {
      const up = Math.max(0, m.t - ahead);
      if (up < 0.8) s.hail.put(m.x + up * 4, sim.floor(m.x, m.z) + up * 30, m.z - up * 3, 0, m.x, 0.13, 1.2);
    }
    // Rings round anybody up to their knees, going out and starting again.
    if (sim.place.tidal && sim.tide.mode !== 'out') for (const e of sim.enemies) {
      if (e.kind === 'midge' || e.kind === 'gull' || !this.seen(e.x, sim.tide.y, e.z, 2) || !sim.wet(e.x, e.z)) continue;
      const k = 0.75 + ((t * 0.7 + e.phase) % 1) * 0.75;
      s.ripple.put(lerp(e.px, e.x, a), sim.tide.y + 0.05, lerp(e.pz, e.z, a), 0, 0, 0, k * (0.7 + e.r * 0.6), 1);
    }
    for (const n of sim.nets) s.net.put(n.x + n.vx * ahead, n.y, n.z + n.vz * ahead, t * 9, t * 12, 0, 1.15);
    if (sim.pie <= 0) {
      const at = doorstep(sim.place);
      const py = g.height(at.x, at.z) + 0.5 + Math.sin(t * 2.4) * 0.12;
      if (this.seen(at.x, py, at.z, 4)) {
        s.pie.put(at.x, py, at.z, 0.35, t * 0.8, 0, 1.5);
        if (this.now(0.25, dt)) this.dust.add(at.x + (Math.random() - 0.5) * 0.6, py + 0.7, at.z + (Math.random() - 0.5) * 0.6, 0, 1.6, 0, -0.4, 1.3, 0.7, 0xfff4e0);
        if (this.now(0.3, dt)) this.glow.add(at.x + (Math.random() - 0.5) * 2, py, at.z + (Math.random() - 0.5) * 2, 0, 1.8, 0, 0, 1, 0.35, 0xffc860);
      }
    }
    const clay = sim.weapons.get('claymore') ?? 0;
    each(({ arc }) => {
      arc.visible = clay > 0;
      if (!clay) return;
      const [x, y, z] = [lerp(sim.px, sim.x, a), lerp(sim.py, sim.y, a), lerp(sim.pz, sim.z, a)];
      const { blades, reach } = claymoreShape(clay, sim.stride);
      const step = (2.9 + sim.stride * 4.6) * ahead;
      for (let i = 0; i < blades; i++) {
        const b = sim.blade + step + (i / blades) * Math.PI * 2;
        const k = reach / 2.2;
        s.blade.put(x + Math.cos(b) * reach * 0.12, y + 0.95, z + Math.sin(b) * reach * 0.12, 0, -b, 0, k, 1.4, 1.3);
      }
      arc.position.set(x, y + 0.92, z);
      arc.rotation.y = -(sim.blade + step);
      arc.scale.setScalar(reach);
      ((arc.material as THREE.ShaderMaterial).uniforms.uA!).value = 0.3 + sim.stride * 0.5;
    });
    for (const k of Object.values(s)) k.end();
  }

  /** Where a spot on the moor is in the window, or null if it's out of sight. */
  where(x: number, y: number, z: number): { x: number; y: number } | null {
    const p = tmp.set(x, y, z).project(this.camera);
    return Math.abs(p.x) > 0.96 || Math.abs(p.y) > 0.92 || p.z > 1 ? null : { x: ((p.x + 1) / 2) * this.w, y: ((1 - p.y) / 2) * this.h };
  }

  /** Copies the picture just drawn, cut to the shape of a postcard. Has to be called straight after `draw`. */
  snap(wide: number, tall: number, from: HTMLCanvasElement): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = wide;
    c.height = tall;
    const k = Math.min(from.width / wide, from.height / tall);
    c.getContext('2d')!.drawImage(from, (from.width - wide * k) / 2, (from.height - tall * k) / 2, wide * k, tall * k, 0, 0, wide, tall);
    return c;
  }

  /** Where the boss is on screen, for the arrow at the edge. */
  bossOnScreen(sim: Sim): { x: number; y: number; hidden: boolean } | null {
    const who = sim.boss ?? sim.chief?.who;
    return who ? this.toward(who.x, who.y + 2, who.z) : null;
  }
  /** Which way something is from the middle of the picture, and whether you can see it. */
  toward(x: number, y: number, z: number): { x: number; y: number; hidden: boolean } {
    const p = tmp.set(x, y, z).project(this.camera);
    const pad = BUS.halfLength * 0.02;
    // Behind the camera everything comes out the wrong way round.
    if (p.z > 1) return { x: -p.x, y: -p.y, hidden: true };
    return { x: p.x, y: p.y, hidden: Math.abs(p.x) > 1 + pad || Math.abs(p.y) > 1 + pad };
  }
}
const RIBBON = [0xff5a8a, 0xffd060, 0x58e0c8];
const tmp = new THREE.Vector3();
const sees = new THREE.Matrix4();
const ball = new THREE.Sphere();
const size = new THREE.Vector2();
