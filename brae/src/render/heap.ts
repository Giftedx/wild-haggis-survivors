/** Thousands of small shapes in one mesh. Their corners go straight into its arrays: a whole geometry for every spike of every bush costs far more than its corners. */
import * as THREE from 'three';

/** A shape as loose triangles, three numbers for each corner. */
export interface Shape { readonly p: Float32Array; readonly n: Float32Array }

export function shape(geo: THREE.BufferGeometry): Shape {
  const g = geo.index ? geo.toNonIndexed() : geo;
  return { p: g.attributes.position!.array as Float32Array, n: g.attributes.normal!.array as Float32Array };
}

const colour = new THREE.Color();
const colours = new Map<number, readonly [number, number, number]>();
function rgb(hex: number): readonly [number, number, number] {
  let c = colours.get(hex);
  if (!c) colours.set(hex, (c = (({ r, g, b }) => [r, g, b] as const)(colour.setHex(hex))));
  return c;
}

const turn = new THREE.Matrix3();
/** The corners of a rock before it is put in its place. */
let lump = new Float32Array(0);

export class Heap {
  private p: Float32Array;
  private n: Float32Array;
  private c: Float32Array;
  private size = 0;

  constructor(capacity = 1 << 15) {
    this.p = new Float32Array(capacity);
    this.n = new Float32Array(capacity);
    this.c = new Float32Array(capacity);
  }

  /** Makes room for `more` numbers, and says where they go. */
  private room(more: number): number {
    const at = this.size;
    this.size += more;
    if (this.size > this.p.length) {
      const across = Math.max(this.size, this.p.length * 2);
      const grown = (a: Float32Array): Float32Array<ArrayBuffer> => { const b = new Float32Array(across); b.set(a); return b; };
      this.p = grown(this.p);
      this.n = grown(this.n);
      this.c = grown(this.c);
    }
    return at;
  }

  /** `s`, put where `m` says, all in one colour. */
  add(s: Shape, m: THREE.Matrix4, hex: number): void {
    const at = this.room(s.p.length);
    const { p, n, c } = this;
    const e = m.elements;
    const t = turn.getNormalMatrix(m).elements;
    const [r, g, b] = rgb(hex);
    for (let i = 0; i < s.p.length; i += 3) {
      const x = s.p[i]!;
      const y = s.p[i + 1]!;
      const z = s.p[i + 2]!;
      const o = at + i;
      p[o] = e[0]! * x + e[4]! * y + e[8]! * z + e[12]!;
      p[o + 1] = e[1]! * x + e[5]! * y + e[9]! * z + e[13]!;
      p[o + 2] = e[2]! * x + e[6]! * y + e[10]! * z + e[14]!;
      const u = s.n[i]!;
      const v = s.n[i + 1]!;
      const w = s.n[i + 2]!;
      const nx = t[0]! * u + t[3]! * v + t[6]! * w;
      const ny = t[1]! * u + t[4]! * v + t[7]! * w;
      const nz = t[2]! * u + t[5]! * v + t[8]! * w;
      const k = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      n[o] = nx * k;
      n[o + 1] = ny * k;
      n[o + 2] = nz * k;
      c[o] = r;
      c[o + 1] = g;
      c[o + 2] = b;
    }
  }

  /** The same, but the faces that look at the sky get another colour: moss, snow, or the sun on pine needles. `flat` lights every face as flat. */
  cap(s: Shape, m: THREE.Matrix4, hex: number, top: number, from = 0.45, flat = false): void {
    const at = this.size;
    this.add(s, m, hex);
    const { p, n, c } = this;
    const [r, g, b] = rgb(hex);
    const [tr, tg, tb] = rgb(top);
    for (let i = 0; i < s.p.length / 3; i += 3) {
      const o = at + i * 3;
      const x = p[o]!;
      const y = p[o + 1]!;
      const z = p[o + 2]!;
      const ax = p[o + 3]! - x;
      const ay = p[o + 4]! - y;
      const az = p[o + 5]! - z;
      const bx = p[o + 6]! - x;
      const by = p[o + 7]! - y;
      const bz = p[o + 8]! - z;
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      // Every face its own shade, the ones underneath darkest, and the top creeping down over the shoulders.
      const up = ny * l;
      const k = 0.82 + 0.18 * Math.min(1, up + 0.8) + ((i * 0.618) % 1 - 0.5) * 0.16;
      const t = Math.min(1, Math.max(0, (up - from) * 5 + 0.5));
      for (let j = o; j < o + 9; j += 3) {
        c[j] = (r + (tr - r) * t) * k;
        c[j + 1] = (g + (tg - g) * t) * k;
        c[j + 2] = (b + (tb - b) * t) * k;
        if (!flat) continue;
        n[j] = nx * l;
        n[j + 1] = ny * l;
        n[j + 2] = nz * l;
      }
    }
  }

  /** A ball knocked out of shape, a different way for every `seed`. */
  rock(ball: Shape, r: number, seed: number, sy: number, m: THREE.Matrix4, hex: number, top: number, from?: number): void {
    if (lump.length < ball.p.length) lump = new Float32Array(ball.p.length);
    for (let i = 0; i < ball.p.length; i += 3) {
      const x = ball.p[i]! * r;
      const y = ball.p[i + 1]! * r;
      const z = ball.p[i + 2]! * r;
      const k = 1 + 0.16 * Math.sin(x * 5 / r + seed) * Math.cos(z * 4 / r + seed * 2) + 0.1 * Math.sin(y * 6 / r + seed);
      lump[i] = x * k;
      lump[i + 1] = y * k * sy;
      lump[i + 2] = z * k;
    }
    this.cap({ p: lump.subarray(0, ball.p.length), n: ball.n }, m, hex, top, from, true);
  }

  geometry(): THREE.BufferGeometry {
    const [p, n, c] = [this.p, this.n, this.c].map((a) => new THREE.BufferAttribute(a.slice(0, this.size), 3));
    return new THREE.BufferGeometry().setAttribute('position', p!).setAttribute('normal', n!).setAttribute('color', c!);
  }
}
