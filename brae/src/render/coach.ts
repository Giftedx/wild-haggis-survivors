/** The tour bus. Two headlights, fifty-two seats, no patience. */
import * as THREE from 'three';
import { BUS } from '../sim/data.ts';
import type { Boss } from '../sim/bosses.ts';

function side(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  // Working on the graphics card makes the page wait for it to start up.
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#f5f0e2';
  g.fillRect(0, 0, 1024, 256);
  g.fillStyle = '#b3123f';
  g.fillRect(0, 138, 1024, 118);
  for (let x = 0; x < 1024; x += 64) {
    g.fillStyle = 'rgba(16,40,80,.55)';
    g.fillRect(x, 138, 18, 118);
    g.fillStyle = 'rgba(255,220,120,.6)';
    g.fillRect(x + 38, 138, 4, 118);
  }
  g.fillStyle = 'rgba(16,40,80,.55)';
  g.fillRect(0, 172, 1024, 16);
  g.fillStyle = 'rgba(255,220,120,.6)';
  g.fillRect(0, 218, 1024, 4);
  g.fillStyle = '#ffd98a';
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.roundRect(26 + i * 124, 22, 108, 84, 12);
    g.fill();
  }
  g.fillStyle = '#7a5a34';
  for (let i = 0; i < 8; i++) {
    g.beginPath();
    g.arc(62 + i * 124, 80, 19, 0, 7);
    g.arc(98 + i * 124, 86, 16, 0, 7);
    g.fill();
    g.fillRect(43 + i * 124, 88, 74, 18);
  }
  g.fillStyle = '#fff';
  g.font = '64px "Hammersmith One", sans-serif';
  g.textAlign = 'center';
  g.fillText('McTavish See-It-All Tours', 512, 214);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export class CoachModel {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly beams: THREE.Mesh[] = [];
  private readonly lamps: THREE.SpotLight[] = [];
  private readonly skin: THREE.MeshLambertMaterial[];
  private pitch = 0;

  constructor() {
    const L = BUS.halfLength * 2;
    const W = BUS.halfWidth * 2;
    const tex = side();
    const lit = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: 0x6a5a48 });
    const cream = new THREE.MeshLambertMaterial({ color: 0xf5f0e2 });
    const red = new THREE.MeshLambertMaterial({ color: 0xb3123f });
    const dark = new THREE.MeshLambertMaterial({ color: 0x1b2230 });
    const glass = new THREE.MeshLambertMaterial({ color: 0x2c4a66, emissive: 0x332a18 });
    this.skin = [lit, cream, red];
    // Facing +z. Box faces: +x, -x, +y, -y, +z, -z.
    const shell = new THREE.Mesh(new THREE.BoxGeometry(W, 2.7, L), [lit, lit, cream, dark, red, red]);
    shell.position.y = 2.05;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      this.body.add(o);
      return o;
    };
    shell.castShadow = shell.receiveShadow = true;
    this.body.add(shell);
    add(new THREE.BoxGeometry(W - 0.3, 1.25, 0.1), glass, 0, 2.55, L / 2 + 0.03);
    add(new THREE.BoxGeometry(W - 0.9, 0.36, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffb43c).multiplyScalar(1.5) }), 0, 3.36, L / 2 + 0.03);
    add(new THREE.BoxGeometry(W + 0.12, 0.32, 0.4), dark, 0, 0.78, L / 2 + 0.05);
    // Luggage.
    const bags = [0xc78a3c, 0x2f6f8f, 0x8f2f4f, 0x4f7a3f, 0xd8c08a];
    for (let i = 0; i < 9; i++) {
      const m = add(new THREE.BoxGeometry(0.9 + (i % 3) * 0.25, 0.5 + (i % 2) * 0.2, 0.75), new THREE.MeshLambertMaterial({ color: bags[i % 5]! }), ((i % 3) - 1) * 0.95, 3.66 + (i % 2) * 0.06, -3 + i * 0.68);
      m.rotation.y = Math.sin(i * 7) * 0.3;
    }
    for (const x of [-W / 2, W / 2]) {
      for (const z of [-2.9, 2.7]) {
        const w = add(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 16).rotateZ(Math.PI / 2), dark, x * 0.96, 0.62, z);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.46, 6).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xc9c9c9 }));
        w.add(hub);
        this.wheels.push(w);
      }
    }
    const bulb = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xfff2c8).multiplyScalar(1.8) });
    const beamMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      vertexShader: 'varying float vT; varying vec3 vN; varying vec3 vV; void main(){ vT = uv.y; vec4 m = modelViewMatrix*vec4(position,1.0); vN = normalize(normalMatrix*normal); vV = normalize(-m.xyz); gl_Position = projectionMatrix*m; }',
      fragmentShader: 'varying float vT; varying vec3 vN; varying vec3 vV; void main(){ float e = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); gl_FragColor = vec4(vec3(1.0, 0.9, 0.62) * e * pow(vT, 2.4) * 0.34, 1.0); }',
    });
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.25, 12, 8), bulb, s * 1.12, 1.15, L / 2 + 0.05).castShadow = false;
      const beam = new THREE.Mesh(new THREE.ConeGeometry(2.7, 15, 20, 1, true).translate(0, -7.5, 0).rotateX(-Math.PI / 2), beamMat);
      beam.position.set(s * 1.12, 1.15, L / 2);
      beam.rotation.x = 0.05;
      this.body.add(beam);
      this.beams.push(beam);
      const lamp = new THREE.SpotLight(0xffe6b0, 150, 42, 0.42, 0.65, 1.35);
      lamp.position.set(s * 1.12, 1.4, L / 2);
      lamp.target.position.set(s * 1.8, 0, L / 2 + 16);
      this.body.add(lamp, lamp.target);
      this.lamps.push(lamp);
    }
    this.root.add(this.body);
    this.root.visible = false;
  }

  /** How hard it lights up when hit. */
  dazzle = 1;

  update(b: Boss | null, a: number, dt: number, time: number, grade: number, wrecked: number): void {
    this.root.visible = b !== null;
    // Lights stay in the scene at zero so the shaders never have to recompile mid-run.
    for (const l of this.lamps) l.intensity = b && !wrecked ? 150 : 0;
    if (!b) return;
    this.root.position.set(b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a, b.pz + (b.z - b.pz) * a);
    this.root.rotation.y = Math.PI / 2 - b.heading;
    this.pitch += (-Math.atan(grade) * (b.mode === 'beached' ? 1.25 : 0.9) - this.pitch) * Math.min(1, dt * 7);
    const rev = b.mode === 'aim' ? 0.035 : b.mode === 'beached' ? 0.05 : 0.012;
    this.body.rotation.set(this.pitch, 0, Math.sin(time * 41) * rev);
    this.body.position.y = Math.abs(Math.sin(time * 23)) * rev * 1.5;
    const turn = b.mode === 'beached' ? 26 : b.speed / 0.62;
    for (const w of this.wheels) w.rotation.x += turn * dt;
    for (const m of this.beams) m.visible = !wrecked;
    const f = b.flash > 0 ? 0.45 * this.dazzle : 0;
    this.skin[0]!.emissive.setRGB(0.14 + f, 0.1 + f, 0.07 + f);
    this.skin[1]!.emissive.setScalar(f * 0.6);
    this.skin[2]!.emissive.setRGB(f, f * 0.4, f * 0.4);
    if (wrecked) {
      this.body.rotation.z = Math.min(1.5, wrecked * 1.6);
      this.body.position.y = Math.sin(Math.min(1, wrecked) * Math.PI) * 2.4 + Math.min(1, wrecked) * 0.9;
    }
  }
}
