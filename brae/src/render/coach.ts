/** The tour bus. Two headlights, fifty-two seats, strapped vintage luggage, no patience. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BUS } from '../sim/data.ts';
import type { Boss } from '../sim/bosses.ts';
import { paintedGeometry } from './world.ts';

function side(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  // Working on the graphics card makes the page wait for it to start up.
  const g = c.getContext('2d', { willReadFrequently: true })!;
  // Warm cream upper coach body with a subtle top roof shadow band.
  const upper = g.createLinearGradient(0, 0, 0, 138);
  upper.addColorStop(0, '#ebe2ce');
  upper.addColorStop(0.18, '#f8f2e4');
  upper.addColorStop(1, '#ede4d0');
  g.fillStyle = upper;
  g.fillRect(0, 0, 1024, 138);
  // Rich Highland tartan lower livery.
  g.fillStyle = '#a8113b';
  g.fillRect(0, 138, 1024, 118);
  for (let x = 0; x < 1024; x += 64) {
    g.fillStyle = 'rgba(18,44,82,.58)';
    g.fillRect(x, 138, 18, 118);
    g.fillStyle = 'rgba(20,84,56,.42)';
    g.fillRect(x + 24, 138, 10, 118);
    g.fillStyle = 'rgba(255,216,110,.65)';
    g.fillRect(x + 42, 138, 3, 118);
    g.fillStyle = 'rgba(248,242,226,.35)';
    g.fillRect(x + 54, 138, 2, 118);
  }
  g.fillStyle = 'rgba(18,44,82,.58)';
  g.fillRect(0, 168, 1024, 16);
  g.fillStyle = 'rgba(20,84,56,.38)';
  g.fillRect(0, 198, 1024, 10);
  g.fillStyle = 'rgba(255,216,110,.7)';
  g.fillRect(0, 222, 1024, 4);
  // Chrome beltline molding & dark lower sill.
  g.fillStyle = '#d8d2c6';
  g.fillRect(0, 132, 1024, 7);
  g.fillStyle = '#6c6864';
  g.fillRect(0, 139, 1024, 3);
  g.fillStyle = '#242228';
  g.fillRect(0, 244, 1024, 12);
  // Framed panoramic coach windows with warm interior light, silhouettes, and glass reflections.
  for (let i = 0; i < 8; i++) {
    const wx = 24 + i * 124;
    g.fillStyle = '#383034';
    g.beginPath();
    g.roundRect(wx - 4, 18, 114, 92, 14);
    g.fill();
    const glow = g.createLinearGradient(0, 22, 0, 106);
    glow.addColorStop(0, '#ffe8a8');
    glow.addColorStop(1, '#e8a850');
    g.fillStyle = glow;
    g.beginPath();
    g.roundRect(wx, 22, 106, 84, 10);
    g.fill();
    // Silhouetted tourists peering out.
    g.fillStyle = '#6b482c';
    g.beginPath();
    g.arc(wx + 36, 78, 18, 0, 7);
    g.arc(wx + 72, 83, 15, 0, 7);
    g.fill();
    g.fillRect(wx + 18, 86, 70, 20);
    // Crisp diagonal sky reflection sheen across each windowpane.
    g.fillStyle = 'rgba(255,252,240,.28)';
    g.beginPath();
    g.moveTo(wx + 12, 22);
    g.lineTo(wx + 38, 22);
    g.lineTo(wx + 14, 106);
    g.lineTo(wx + 2, 106);
    g.closePath();
    g.fill();
  }
  // Subtle coach door seam near the front.
  g.strokeStyle = 'rgba(40,28,32,.45)';
  g.lineWidth = 3;
  g.strokeRect(896, 12, 108, 232);
  // Lettering with warm dark shadow centered cleanly above the wheel arches.
  g.font = '54px "Hammersmith One", sans-serif';
  g.textAlign = 'center';
  g.fillStyle = 'rgba(34,12,24,.76)';
  g.fillText('McTavish See-It-All Tours', 514, 203);
  g.fillStyle = '#fff8e6';
  g.fillText('McTavish See-It-All Tours', 512, 200);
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
    const cream = new THREE.MeshLambertMaterial({ color: 0xf4ecda });
    const red = new THREE.MeshLambertMaterial({ color: 0xa8113b });
    const dark = new THREE.MeshLambertMaterial({ color: 0x1b2230 });
    const glass = new THREE.MeshLambertMaterial({ color: 0x2c4a66, emissive: 0x3b301c });
    this.skin = [lit, cream, red];
    // Facing +z. Box faces: +x, -x, +y, -y, +z, -z.
    const shell = new THREE.Mesh(new THREE.BoxGeometry(W, 2.65, L), [lit, lit, cream, dark, red, red]);
    shell.position.y = 2.04;
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): THREE.Mesh => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = true;
      this.body.add(o);
      return o;
    };
    shell.castShadow = shell.receiveShadow = true;
    this.body.add(shell);

    // Sculpted vintage coach trim, roof crown, luggage rack, strapped suitcases, radiator grille, mirrors and mudguards — merged into 1 draw call.
    const trim: THREE.BufferGeometry[] = [];
    const part = (geo: THREE.BufferGeometry, hex: number): void => { trim.push(paintedGeometry(geo, hex)); };
    // Rounded stepped cream roof crown + roof trim band.
    part(new THREE.BoxGeometry(W - 0.16, 0.2, L - 0.18).translate(0, 3.45, 0), 0xede4ce);
    part(new THREE.BoxGeometry(W - 0.44, 0.12, L - 0.5).translate(0, 3.6, 0), 0xf6f0e0);
    // Front cream upper nose + framed split panoramic windshield pillars + wiper blades.
    part(new THREE.BoxGeometry(W + 0.04, 1.48, 0.08).translate(0, 2.62, L / 2 + 0.01), 0xf4ecda);
    part(new THREE.BoxGeometry(0.11, 1.24, 0.14).translate(0, 2.52, L / 2 + 0.04), 0x2c2830);
    part(new THREE.BoxGeometry(W - 0.18, 0.1, 0.14).translate(0, 3.16, L / 2 + 0.04), 0x2c2830);
    part(new THREE.BoxGeometry(W - 0.18, 0.1, 0.14).translate(0, 1.9, L / 2 + 0.04), 0x2c2830);
    for (const s of [-1, 1]) {
      part(new THREE.BoxGeometry(0.05, 0.55, 0.04).rotateZ(s * 0.55).translate(s * 0.55, 2.15, L / 2 + 0.11), 0x1a1a20);
      // Twin coach wing mirrors extending from front corners.
      part(new THREE.BoxGeometry(0.32, 0.05, 0.05).translate(s * (W / 2 + 0.14), 2.58, L / 2 - 0.12), 0x2c2c34);
      part(new THREE.BoxGeometry(0.08, 0.36, 0.18).translate(s * (W / 2 + 0.28), 2.48, L / 2 - 0.1), 0x24262e);
      part(new THREE.BoxGeometry(0.04, 0.28, 0.14).translate(s * (W / 2 + 0.26), 2.48, L / 2 - 0.16), 0xc8d8e6);
    }
    // Chrome front radiator grille slats + front & rear bumpers + chrome trim strip.
    part(new THREE.BoxGeometry(1.5, 0.56, 0.1).translate(0, 1.22, L / 2 + 0.04), 0x24242c);
    for (let k = 0; k < 4; k++) part(new THREE.BoxGeometry(1.36, 0.055, 0.13).translate(0, 1.03 + k * 0.13, L / 2 + 0.05), 0xdad6cc);
    part(new THREE.BoxGeometry(W + 0.18, 0.28, 0.38).translate(0, 0.78, L / 2 + 0.08), 0x23262e);
    part(new THREE.BoxGeometry(W + 0.22, 0.09, 0.42).translate(0, 0.82, L / 2 + 0.09), 0xdad6cc);
    part(new THREE.BoxGeometry(W + 0.16, 0.26, 0.3).translate(0, 0.78, -L / 2 - 0.06), 0x23262e);
    part(new THREE.BoxGeometry(W + 0.08, 0.08, L + 0.04).translate(0, 1.9, 0), 0xdad6cc);
    // Rear window & roof destination hood.
    part(new THREE.BoxGeometry(W - 0.6, 0.96, 0.08).translate(0, 2.58, -L / 2 - 0.02), 0x2c4a66);
    part(new THREE.BoxGeometry(W - 0.76, 0.44, 0.16).translate(0, 3.38, L / 2 + 0.03), 0x2b242c);
    // Wheel-arch mudguards over all four tyres.
    for (const s of [-1, 1]) {
      for (const z of [-2.9, 2.7]) {
        part(new THREE.BoxGeometry(0.14, 0.22, 1.48).translate(s * (W / 2 + 0.02), 1.24, z), 0x23262e);
      }
    }
    // Iron roof luggage rack rails enclosing neatly stowed vintage suitcases.
    const rW = W - 0.74;
    const rL = L - 2.3;
    const rZ = -0.35;
    for (const s of [-1, 1]) {
      part(new THREE.BoxGeometry(0.055, 0.055, rL).translate(s * rW / 2, 3.92, rZ), 0x2d2a32);
      for (let p = -2; p <= 2; p++) part(new THREE.BoxGeometry(0.055, 0.34, 0.055).translate(s * rW / 2, 3.76, rZ + p * (rL / 4)), 0x2d2a32);
    }
    for (const z of [rZ - rL / 2, rZ + rL / 2]) part(new THREE.BoxGeometry(rW + 0.05, 0.055, 0.055).translate(0, 3.92, z), 0x2d2a32);
    // Properly proportioned vintage suitcases with leather straps & brass clasps.
    const trunks: readonly [number, number, number, number, number, number, number, number][] = [
      [-0.58, 3.82, -2.4, 0.78, 0.36, 0.56, 0.12, 0x8f4e24],
      [0.42, 3.84, -2.25, 0.86, 0.4, 0.62, -0.08, 0x2b5574],
      [-0.22, 3.81, -1.5, 0.92, 0.34, 0.58, 0.05, 0x7c253b],
      [0.62, 3.8, -1.25, 0.62, 0.32, 0.52, -0.18, 0xc29244],
      [-0.56, 3.83, -0.6, 0.74, 0.38, 0.62, -0.06, 0x3b6344],
      [0.24, 3.81, -0.3, 0.82, 0.34, 0.54, 0.14, 0xa86430],
      [-0.3, 3.8, 0.55, 0.84, 0.34, 0.56, -0.04, 0x3b496a],
      [0.54, 3.82, 0.78, 0.68, 0.36, 0.5, 0.16, 0x9b4432],
      [-0.08, 4.12, -1.85, 0.68, 0.26, 0.46, 0.2, 0xd4b272],
    ];
    for (const [bx, by, bz, bw, bh, bd, rot, col] of trunks) {
      const m = new THREE.Matrix4().makeTranslation(bx, by, bz).multiply(new THREE.Matrix4().makeRotationY(rot));
      part(new THREE.BoxGeometry(bw, bh, bd).applyMatrix4(m), col);
      // Twin dark leather straps & tiny brass buckle across each suitcase.
      for (const st of [-0.26, 0.26]) {
        part(new THREE.BoxGeometry(0.06, bh + 0.025, bd + 0.025).translate(bw * st, 0, 0).applyMatrix4(m), 0x3a2416);
        part(new THREE.BoxGeometry(0.08, 0.07, 0.06).translate(bw * st, bh * 0.12, bd * 0.52).applyMatrix4(m), 0xe6b84c);
      }
    }
    const detailMesh = new THREE.Mesh(mergeGeometries(trim)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
    detailMesh.castShadow = detailMesh.receiveShadow = true;
    this.body.add(detailMesh);

    add(new THREE.BoxGeometry(W - 0.34, 1.18, 0.1), glass, 0, 2.53, L / 2 + 0.03);
    add(new THREE.BoxGeometry(W - 0.94, 0.3, 0.14), new THREE.MeshBasicMaterial({ color: new THREE.Color(0xffbe44).multiplyScalar(1.45) }), 0, 3.38, L / 2 + 0.06);
    // Glowing red rear tail-lights.
    const tailMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff2a30).multiplyScalar(1.5) });
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.32, 0.22, 0.1), tailMat, s * 1.12, 1.24, -L / 2 - 0.04).castShadow = false;

    for (const x of [-W / 2, W / 2]) {
      for (const z of [-2.9, 2.7]) {
        const w = add(new THREE.CylinderGeometry(0.62, 0.62, 0.42, 16).rotateZ(Math.PI / 2), dark, x * 0.96, 0.62, z);
        const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 0.44, 10).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xa8aeb6 }));
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.47, 8).rotateZ(Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe6dec8 }));
        w.add(rim, hub);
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
