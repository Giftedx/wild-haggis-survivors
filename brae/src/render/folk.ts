/** The crowd. Each kind is one small model drawn hundreds of times, walking by shader. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ENEMY_KINDS } from '../sim/data.ts';
import type { EnemyKind } from '../sim/data.ts';
import { send } from './fx.ts';
import { shared } from './glsl.ts';

/** Everyone with legs that isn't you. The last three live here, and want no part of it. */
export type Body = EnemyKind | 'collie' | 'sheep' | 'hare' | 'puffin';
const BODIES: readonly Body[] = [...ENEMY_KINDS, 'collie', 'sheep', 'hare', 'puffin'];
/** No two in a row alike: folk come in this many sorts, by hat. */
const SORTS = 4;

/** Part of a model. `limb` = [pivot height, pivot depth, swing, phase]; a swing below zero flaps like a wing. `tint` parts take the instance's coat colour. `only` is for one sort of person. */
interface Part { geo: THREE.BufferGeometry; color: number; limb?: [number, number, number, number]; tint?: boolean; only?: number }

/** `sort` leaves out the hats of everybody else. */
function build(parts: Part[], sort = 0): THREE.BufferGeometry {
  // Darker towards the feet, as anything is that stands in grass. Not for what rolls, which has no feet.
  const stands = !parts.some((p) => (p.geo.computeBoundingBox(), p.geo.boundingBox!.min.y < -0.3));
  const out = parts.filter((p) => (p.only ?? sort) === sort).map((p) => {
    // Corners stay shared, so each is worked out once and not once for every face that meets there. In a crowd that is most of the cost.
    const g = p.geo;
    if (!g.index) g.setIndex(Array.from({ length: g.attributes.position!.count }, (_, i) => i));
    g.deleteAttribute('uv');
    const n = g.attributes.position!.count;
    const c = new THREE.Color(p.color);
    const col = new Float32Array(n * 4);
    const limb = new Float32Array(n * 4);
    const y = g.attributes.position!;
    // Half way between painted and tinted is skin, which comes in every shade.
    const tint = p.tint ? 1 : p.color === SKIN ? 0.5 : 0;
    for (let i = 0; i < n; i++) {
      const k = stands ? 0.6 + 0.4 * Math.min(1, Math.max(0, y.getY(i) / 1.15)) : 1;
      col[i * 4] = c.r * k;
      col[i * 4 + 1] = c.g * k;
      col[i * 4 + 2] = c.b * k;
      col[i * 4 + 3] = tint;
      if (p.limb) limb.set(p.limb, i * 4);
    }
    g.setAttribute('aCol', new THREE.BufferAttribute(col, 4));
    g.setAttribute('aLimb', new THREE.BufferAttribute(limb, 4));
    return g;
  });
  return mergeGeometries(out)!;
}
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, d = 8): THREE.BufferGeometry =>
  new THREE.SphereGeometry(r, d, Math.max(5, d - 2)).scale(sx, sy, sz).translate(x, y, z);
const box = (w: number, h: number, d: number, x: number, y: number, z: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const tube = (a: number, b: number, h: number, x: number, y: number, z: number, n = 8): THREE.BufferGeometry => new THREE.CylinderGeometry(a, b, h, n).translate(x, y, z);

const SKIN = 0xf2b08c;
/** Two dots. It is all a face needs from here. */
const eyes = (y: number, z: number, only?: number): Part[] => [-1, 1].map((s) => ({ geo: box(0.055, 0.085, 0.04, s * 0.105, y, z), color: 0x1c1418, only }));
function legs(color: number, boot: number, w = 0.13): Part[] {
  return [-1, 1].flatMap((s): Part[] => {
    const limb: [number, number, number, number] = [0.62, 0, 0.75, s > 0 ? 0 : Math.PI];
    return [
      { geo: tube(w, w * 0.9, 0.5, s * 0.17, 0.36, 0, 6), color, limb },
      { geo: box(0.2, 0.14, 0.34, s * 0.17, 0.07, 0.06), color: boot, limb },
    ];
  });
}
function arm(side: number, color: number, tint: boolean, swing = 0.6): Part[] {
  const limb: [number, number, number, number] = [1.15, 0, swing, side > 0 ? Math.PI : 0];
  return [
    { geo: tube(0.1, 0.12, 0.52, side * 0.42, 0.92, 0.03, 6), color, limb, tint },
    { geo: ball(0.1, side * 0.42, 0.63, 0.06, 1, 1, 1, 6), color: SKIN, limb },
  ];
}

const MODELS: Record<Body, (sort: number) => THREE.BufferGeometry> = {
  tourist: (sort) => build([
    ...legs(0xe6c9a8, 0xf4f4f0),
    { geo: tube(0.27, 0.42, 0.74, 0, 0.95, 0), color: 0xffffff, tint: true },
    { geo: ball(0.26, 0, 1.32, -0.03, 1.1, 0.75, 1), color: 0xffffff, tint: true },
    ...arm(-1, 0xffffff, true), ...arm(1, 0xffffff, true),
    { geo: ball(0.25, 0, 1.56, 0.04), color: SKIN },
    { geo: ball(0.07, 0, 1.54, 0.29, 1, 1, 1, 5), color: 0xe0805f },
    ...eyes(1.61, 0.265, 0), ...eyes(1.61, 0.265, 1), ...eyes(1.61, 0.265, 3),
    // A bucket hat.
    { geo: tube(0.4, 0.42, 0.05, 0, 1.68, 0.03, 10), color: 0xf6efdc, only: 0 },
    { geo: tube(0.22, 0.27, 0.2, 0, 1.78, 0.03, 10), color: 0xf6efdc, only: 0 },
    // A tartan bunnet with the ginger hair sewn in, from the shop.
    { geo: ball(0.31, 0, 1.6, -0.03, 1.1, 0.9, 1), color: 0xe8701c, only: 1 },
    { geo: ball(0.36, 0, 1.79, 0.02, 1, 0.42, 1), color: 0xc42828, only: 1 },
    { geo: tube(0.365, 0.365, 0.045, 0, 1.79, 0.02, 10), color: 0x1f5a3a, only: 1 },
    { geo: ball(0.09, 0, 1.96, 0.02, 1, 1, 1, 5), color: 0xffe08a, only: 1 },
    // Sunglasses, a high bun, and a phone on a stick.
    { geo: ball(0.28, 0, 1.63, -0.03, 1, 0.95, 1), color: 0x5a3420, only: 2 },
    { geo: ball(0.15, 0, 1.93, -0.1, 1, 1, 1, 6), color: 0x5a3420, only: 2 },
    { geo: box(0.4, 0.11, 0.08, 0, 1.6, 0.27), color: 0x1c1d26, only: 2 },
    { geo: tube(0.02, 0.02, 1.15, 0, 0, 0, 4).rotateX(0.6).translate(0.4, 1.35, 0.55), color: 0x3a3a3a, only: 2 },
    { geo: box(0.2, 0.34, 0.04, 0.4, 1.9, 0.92), color: 0x1c1d26, only: 2 },
    { geo: box(0.16, 0.28, 0.02, 0.4, 1.9, 0.89), color: 0xaee6ff, only: 2 },
    // A baseball cap, and a head of white hair under it.
    { geo: ball(0.28, 0, 1.58, -0.05, 1, 0.9, 1), color: 0xeceae4, only: 3 },
    { geo: ball(0.27, 0, 1.68, 0.02, 1, 0.8, 1), color: 0x2f5fc8, only: 3 },
    { geo: box(0.32, 0.04, 0.3, 0, 1.68, 0.32), color: 0x2f5fc8, only: 3 },
    { geo: box(0.34, 0.22, 0.14, 0, 1.06, 0.42), color: 0x23262e },
    { geo: tube(0.09, 0.1, 0.14, 0, 0, 0, 8).rotateX(Math.PI / 2).translate(0, 1.06, 0.53), color: 0x86c6e8 },
    { geo: box(0.44, 0.52, 0.24, 0, 1.05, -0.38), color: 0x2f5f8f },
  ], sort),
  guide: () => build([
    ...legs(0x32405c, 0x5a3a26, 0.15),
    { geo: tube(0.3, 0.46, 0.86, 0, 1.0, 0), color: 0xffffff, tint: true },
    ...arm(-1, 0xffffff, true, 0.4),
    { geo: tube(0.1, 0.12, 0.6, 0.42, 1.5, 0.05, 6), color: 0xffffff, tint: true },
    { geo: ball(0.27, 0, 1.7, 0.04), color: SKIN },
    ...eyes(1.73, 0.3),
    { geo: tube(0.29, 0.29, 0.14, 0, 1.84, 0.02, 10), color: 0xd0263f },
    { geo: box(0.34, 0.04, 0.22, 0, 1.8, 0.3), color: 0xd0263f },
    { geo: tube(0.025, 0.025, 1.6, 0.42, 2.3, 0.05, 5), color: 0x3a3a3a },
    { geo: new THREE.ConeGeometry(0.98, 0.5, 8).translate(0.42, 3.05, 0.05), color: 0xffd23c },
    { geo: new THREE.ConeGeometry(0.62, 0.34, 8).translate(0.42, 3.2, 0.05), color: 0xffffff },
    { geo: box(0.4, 0.5, 0.05, 0, 1.12, 0.44), color: 0xffffff },
  ]),
  midge: () => build([0, 1, 2, 3, 4].flatMap((i): Part[] => {
    const a = i * 2.51;
    const d = i === 0 ? 0 : 0.36;
    const x = Math.cos(a) * d;
    const z = Math.sin(a) * d;
    const y = 0.88 + (i % 3) * 0.28;
    const limb: [number, number, number, number] = [y - 0.45, z, 0.55, i * 1.3];
    return [
      { geo: ball(0.11, x, y, z, 0.78, 0.82, 1.55, 6), color: 0x2b1826, limb },
      // Delicate swept V-wings instead of boxy grey wing planks.
      { geo: new THREE.ConeGeometry(0.085, 0.34, 4).rotateZ(Math.PI / 2 + 0.32).rotateY(0.26).scale(1, 0.14, 1).translate(x - 0.18, y + 0.1, z - 0.03), color: 0xd8d2e8, limb, tint: true },
      { geo: new THREE.ConeGeometry(0.085, 0.34, 4).rotateZ(-Math.PI / 2 - 0.32).rotateY(-0.26).scale(1, 0.14, 1).translate(x + 0.18, y + 0.1, z - 0.03), color: 0xd8d2e8, limb, tint: true },
      { geo: ball(0.065, x, y + 0.02, z + 0.19, 1, 1, 1, 5), color: 0xff4a3a, limb },
    ];
  })),
  hunter: () => build([
    ...legs(0xb05a34, 0x3c2a1e, 0.15),
    { geo: tube(0.31, 0.44, 0.8, 0, 0.98, 0), color: 0xffffff, tint: true },
    { geo: box(0.62, 0.12, 0.6, 0, 0.82, 0), color: 0x4a2f1f },
    { geo: ball(0.25, 0, 1.58, 0.04), color: SKIN },
    ...eyes(1.61, 0.28),
    { geo: ball(0.13, -0.09, 1.49, 0.25, 1.2, 0.5, 0.6, 6), color: 0xe08a3c },
    { geo: ball(0.13, 0.09, 1.49, 0.25, 1.2, 0.5, 0.6, 6), color: 0xe08a3c },
    { geo: ball(0.3, 0, 1.7, 0.02, 1, 0.72, 1.15), color: 0xffffff, tint: true },
    { geo: box(0.3, 0.04, 0.3, 0, 1.68, 0.36), color: 0x6b5436 },
    { geo: tube(0.07, 0.07, 1.0, 0, 0, 0, 7).rotateX(Math.PI / 2).translate(0.2, 1.12, 0.55), color: 0x5b3b26 },
    { geo: tube(0.22, 0.09, 0.32, 0, 0, 0, 9).rotateX(Math.PI / 2).translate(0.2, 1.12, 1.15), color: 0xc9a24a },
    { geo: tube(0.1, 0.11, 0.5, 0, 0, 0, 6).rotateX(1.2).translate(0.38, 1.05, 0.25), color: 0xffffff, tint: true },
    { geo: tube(0.1, 0.11, 0.5, 0, 0, 0, 6).rotateX(1.2).translate(-0.12, 1.05, 0.35), color: 0xffffff, tint: true },
  ]),
  coo: () => {
    const p: Part[] = [];
    for (const [x, z, ph] of [[-0.42, 0.75, 0], [0.42, 0.75, Math.PI], [-0.42, -0.75, Math.PI], [0.42, -0.75, 0]] as const) {
      const limb: [number, number, number, number] = [0.85, z, 0.5, ph];
      p.push({ geo: tube(0.2, 0.16, 0.8, x, 0.42, z, 7), color: 0xffffff, tint: true, limb });
      p.push({ geo: tube(0.17, 0.19, 0.14, x, 0.07, z, 7), color: 0x3a2a24, limb });
    }
    p.push({ geo: ball(0.85, 0, 1.3, 0, 0.92, 0.82, 1.42, 12), color: 0xffffff, tint: true });
    // Flowing Highland shag tucked closely down each flank so it drapes like heavy wool.
    for (let i = 0; i < 8; i++) {
      for (const s of [-1, 1]) {
        const z = -0.88 + i * 0.25;
        p.push({ geo: new THREE.ConeGeometry(0.18, 0.72, 5).rotateX(Math.PI).rotateZ(s * 0.14).translate(s * (0.66 - Math.abs(z) * 0.14), 0.96 + (i % 2) * 0.08, z), color: i % 2 ? 0xe0c09a : 0xf4dec0, tint: true });
      }
    }
    p.push({ geo: ball(0.46, 0, 1.5, 1.35, 0.95, 1, 1.05, 10), color: 0xffffff, tint: true });
    p.push({ geo: ball(0.27, 0, 1.28, 1.76, 1.15, 0.8, 0.8, 8), color: 0xf0b8a4 });
    // Iconic shaggy Highland dossan hanging over its eyes.
    for (let i = -2; i <= 2; i++) p.push({ geo: new THREE.ConeGeometry(0.14, 0.64, 5).rotateX(Math.PI + 0.22).translate(i * 0.14, 1.56, 1.72), color: i % 2 ? 0xf2d9b4 : 0xfff0d8, tint: true });
    for (const s of [-1, 1]) {
      p.push({ geo: tube(0.085, 0.115, 0.68, 0, 0, 0, 7).rotateZ(Math.PI / 2 + s * 0.12).translate(s * 0.72, 1.82, 1.3), color: 0xe6d6b8 });
      p.push({ geo: new THREE.ConeGeometry(0.085, 0.56, 7).rotateZ(-s * 0.42).translate(s * 1.14, 2.06, 1.3), color: 0xf2e8d2 });
      p.push({ geo: new THREE.ConeGeometry(0.036, 0.2, 6).rotateZ(-s * 0.42).translate(s * 1.26, 2.31, 1.3), color: 0x3a322e });
    }
    p.push({ geo: tube(0.05, 0.05, 0.9, 0, 1.2, -1.28, 5), color: 0xffffff, tint: true, limb: [1.6, -1.2, 0.3, 0] });
    return build(p);
  },
  walker: (sort) => build([
    ...legs(0x3a4656, 0x6a4a30, 0.15),
    { geo: tube(0.3, 0.42, 0.8, 0, 0.97, 0), color: 0xffffff, tint: true },
    { geo: tube(0.31, 0.31, 0.12, 0, 1.36, 0.02, 10), color: 0xf4d35e },
    ...arm(-1, 0xffffff, true), ...arm(1, 0xffffff, true),
    ...[-1, 1].map((k): Part => ({ geo: tube(0.022, 0.022, 1.15, 0, 0, 0, 5).rotateX(0.25).translate(k * 0.44, 0.5, 0.22), color: 0xd8dde4, limb: [1.15, 0, 0.6, k > 0 ? Math.PI : 0] })),
    { geo: ball(0.25, 0, 1.57, 0.04), color: 0xf2a08c },
    { geo: ball(0.075, 0, 1.55, 0.3, 1, 1, 1, 5), color: 0xe05a4a },
    ...eyes(1.62, 0.28),
    // A bobble hat, a hood, a beard and bunnet, or a head torch.
    { geo: ball(0.28, 0, 1.68, 0.0, 1, 0.8, 1), color: 0x2f6f8f, only: 0 },
    { geo: tube(0.29, 0.29, 0.1, 0, 1.65, 0.0, 10), color: 0xf6efdc, only: 0 },
    { geo: ball(0.11, 0, 1.96, 0, 1, 1, 1, 6), color: 0xffffff, only: 0 },
    { geo: ball(0.33, 0, 1.6, -0.05, 1, 1.08, 1), color: 0xffffff, tint: true, only: 1 },
    { geo: ball(0.24, 0, 1.44, 0.14, 1, 0.9, 0.8), color: 0xd8772c, only: 2 },
    { geo: ball(0.33, 0, 1.75, 0.03, 1.08, 0.4, 1.12), color: 0x4a5a40, only: 2 },
    { geo: ball(0.28, 0, 1.68, -0.03, 1, 0.85, 1), color: 0xc41350, only: 3 },
    { geo: box(0.16, 0.11, 0.08, 0, 1.74, 0.26), color: 0xfff2b0, only: 3 },
    { geo: box(0.54, 0.74, 0.32, 0, 1.12, -0.42), color: 0x2a5a4a },
    { geo: tube(0.12, 0.12, 0.66, 0, 0, 0, 8).rotateZ(Math.PI / 2).translate(0, 1.56, -0.42), color: 0xe08a3c },
  ], sort),
  crow: () => build([
    { geo: ball(0.26, 0, 1.5, 0, 0.85, 0.8, 1.6, 8), color: 0x8f95a0 },
    { geo: ball(0.18, 0, 1.6, 0.48, 1, 1, 1.1, 8), color: 0x1c1d26 },
    { geo: new THREE.ConeGeometry(0.075, 0.34, 5).rotateX(Math.PI / 2).translate(0, 1.57, 0.78), color: 0x2c2c34 },
    ...[-1, 1].map((k): Part => ({ geo: ball(0.045, k * 0.13, 1.66, 0.58, 1, 1, 1, 5), color: 0xffd23c })),
    { geo: new THREE.ConeGeometry(0.24, 0.7, 4).rotateX(Math.PI / 2).scale(1, 0.12, 1).translate(0, 1.5, -0.55), color: 0x1c1d26 },
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: new THREE.ConeGeometry(0.4, 1.3, 5).rotateZ(-k * Math.PI / 2).scale(1, 0.09, 1).rotateY(k * 0.28).translate(k * 0.74, 1.57, -0.05), color: 0x23242e, limb: [1.56, 0, -0.75, 0] },
      { geo: new THREE.ConeGeometry(0.2, 0.75, 4).rotateZ(-k * Math.PI / 2).scale(1, 0.1, 1).rotateY(k * 0.75).translate(k * 0.85, 1.55, -0.3), color: 0x3a3c4a, limb: [1.56, 0, -0.8, 0] },
    ]),
  ]),
  skier: () => build([
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: box(0.13, 0.05, 2.1, k * 0.2, 0.05, 0.15), color: 0xffd23c },
      { geo: box(0.13, 0.05, 0.34, 0, 0, 0).rotateX(-0.6).translate(k * 0.2, 0.14, 1.3), color: 0xffd23c },
      { geo: tube(0.14, 0.11, 0.6, 0, 0, 0, 6).rotateX(-0.45).translate(k * 0.2, 0.36, 0.05), color: 0x23262e },
      { geo: tube(0.09, 0.1, 0.55, 0, 0, 0, 6).rotateX(1.1).translate(k * 0.4, 0.98, 0.3), color: 0xffffff, tint: true },
      { geo: tube(0.022, 0.022, 1.2, 0, 0, 0, 5).rotateX(1.25).translate(k * 0.46, 0.82, -0.05), color: 0xd8dde4 },
    ]),
    { geo: tube(0.27, 0.36, 0.78, 0, 0, 0).rotateX(0.55).translate(0, 0.96, 0.12), color: 0xffffff, tint: true },
    { geo: ball(0.26, 0, 1.42, 0.4), color: 0xf6f6f2 },
    { geo: box(0.42, 0.17, 0.14, 0, 1.42, 0.6), color: 0x1c1d26 },
    { geo: box(0.36, 0.11, 0.05, 0, 1.42, 0.68), color: 0xff8a3c },
    ...[0, 1, 2].map((k): Part => ({ geo: box(0.14, 0.04, 0.34, 0, 1.36 - k * 0.05, 0.08 - k * 0.28), color: k % 2 ? 0xffffff : 0xe23b6b, limb: [1.36, 0.2, 0.2, k] })),
  ]),
  snowman: () => build([
    { geo: ball(0.95, 0, 0.85, 0, 1, 0.92, 1, 14), color: 0xf4f8fc },
    { geo: ball(0.68, 0, 1.98, 0, 1, 0.95, 1, 12), color: 0xf4f8fc, limb: [1.4, 0, 0.09, 0] },
    { geo: ball(0.48, 0, 2.86, 0, 1, 1, 1, 12), color: 0xfafcff, limb: [1.4, 0, 0.09, 0] },
    { geo: new THREE.ConeGeometry(0.1, 0.62, 7).rotateX(Math.PI / 2).translate(0, 2.84, 0.72), color: 0xff8a24, limb: [1.4, 0, 0.09, 0] },
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: ball(0.075, k * 0.18, 3.0, 0.42, 1, 1, 1, 6), color: 0x1c1d26, limb: [1.4, 0, 0.09, 0] },
      { geo: box(0.24, 0.06, 0.06, 0, 0, 0).rotateZ(-k * 0.45).translate(k * 0.18, 3.13, 0.43), color: 0x1c1d26, limb: [1.4, 0, 0.09, 0] },
      { geo: tube(0.045, 0.06, 1.15, 0, 0, 0, 5).rotateZ(-k * 1.05).translate(k * 1.05, 2.3, 0.1), color: 0x5a3a26, limb: [2, 0, 0.35, k] },
      { geo: tube(0.03, 0.03, 0.4, 0, 0, 0, 4).rotateZ(-k * 0.2).translate(k * 1.45, 2.66, 0.1), color: 0x5a3a26, limb: [2, 0, 0.35, k] },
    ]),
    ...[0, 1, 2].map((k): Part => ({ geo: ball(0.07, 0, 1.68 + k * 0.28, 0.66 - Math.abs(k - 1) * 0.05, 1, 1, 1, 5), color: 0x1c1d26, limb: [1.4, 0, 0.09, 0] })),
    { geo: new THREE.TorusGeometry(0.47, 0.13, 6, 14).rotateX(Math.PI / 2).translate(0, 2.5, 0), color: 0xffffff, tint: true, limb: [1.4, 0, 0.09, 0] },
    { geo: box(0.24, 0.72, 0.1, 0.32, 2.12, 0.6), color: 0xffffff, tint: true, limb: [1.4, 0, 0.09, 0] },
    { geo: tube(0.56, 0.6, 0.08, 0, 3.2, 0, 14), color: 0x23262e, limb: [1.4, 0, 0.09, 0] },
    { geo: tube(0.36, 0.38, 0.5, 0, 3.46, 0, 12), color: 0x23262e, limb: [1.4, 0, 0.09, 0] },
  ]),
  // Built round its own middle, so it can roll.
  snowball: () => build([
    { geo: new THREE.IcosahedronGeometry(0.62, 1), color: 0xeaf2fa },
    { geo: ball(0.075, 0.18, 0.2, 0.56, 1, 1, 1, 5), color: 0x1c1d26 },
    { geo: ball(0.075, -0.18, 0.2, 0.56, 1, 1, 1, 5), color: 0x1c1d26 },
    { geo: tube(0.03, 0.04, 0.6, 0, 0, 0, 4).rotateZ(1.1).translate(0.72, 0.1, 0), color: 0x5a3a26 },
    { geo: new THREE.ConeGeometry(0.07, 0.34, 6).rotateX(Math.PI / 2).translate(0, 0.02, 0.74), color: 0xff8a24 },
  ]),
  // Straight out of the sea, and not dressed for a fight.
  bather: (sort) => build([
    ...legs(SKIN, SKIN, 0.13),
    { geo: tube(0.3, 0.36, 0.3, 0, 0.68, 0), color: 0xffffff, tint: true },
    { geo: ball(0.36, 0, 1.02, 0.03, 1, 1.05, 0.92), color: SKIN },
    ...arm(-1, SKIN, false, 0.8), ...arm(1, SKIN, false, 0.8),
    { geo: ball(0.25, 0, 1.54, 0.03), color: SKIN },
    { geo: ball(0.07, 0, 1.52, 0.28, 1, 1, 1, 5), color: 0xe0805f },
    ...eyes(1.59, 0.27, 0), ...eyes(1.59, 0.27, 2), ...eyes(1.59, 0.27, 3),
    // A rubber ring and a swimming cap.
    { geo: new THREE.TorusGeometry(0.47, 0.15, 7, 14).rotateX(Math.PI / 2).translate(0, 0.86, 0), color: 0xffd23c, only: 0 },
    ...[0, 1, 2].map((k): Part => ({ geo: ball(0.155, Math.cos(k * 2.1) * 0.47, 0.87, Math.sin(k * 2.1) * 0.47, 1, 1.08, 1, 6), color: 0xe23b3b, only: 0 })),
    { geo: ball(0.27, 0, 1.61, 0, 1, 0.92, 1), color: 0x2f8fd8, only: 0 },
    // A mask and a snorkel.
    { geo: ball(0.27, 0, 1.6, -0.03, 1, 0.9, 1), color: 0x3a2418, only: 1 },
    { geo: box(0.38, 0.19, 0.12, 0, 1.6, 0.24), color: 0x1c1d26, only: 1 },
    { geo: box(0.31, 0.12, 0.03, 0, 1.6, 0.31), color: 0x9fe4ff, only: 1 },
    { geo: tube(0.04, 0.04, 0.62, 0.27, 1.76, 0.12, 5), color: 0xff8a24, only: 1 },
    // A big straw hat, and a towel.
    { geo: tube(0.5, 0.54, 0.045, 0, 1.69, 0.02, 12), color: 0xe8c878, only: 2 },
    { geo: ball(0.26, 0, 1.72, 0.02, 1, 0.8, 1), color: 0xe8c878, only: 2 },
    { geo: tube(0.27, 0.27, 0.07, 0, 1.73, 0.02, 10), color: 0xc41350, only: 2 },
    { geo: tube(0.36, 0.48, 0.5, 0, 1.12, -0.05), color: 0x4ac0b0, only: 2 },
    // A hanky with four knots, and an ice cream.
    { geo: ball(0.26, 0, 1.64, 0.01, 1, 0.75, 1), color: 0xffffff, only: 3 },
    ...[0, 1, 2, 3].map((k): Part => ({ geo: ball(0.065, Math.cos(k * 1.57 + 0.78) * 0.25, 1.68, Math.sin(k * 1.57 + 0.78) * 0.25, 1, 1, 1, 5), color: 0xffffff, only: 3 })),
    { geo: new THREE.ConeGeometry(0.1, 0.32, 7).rotateX(Math.PI).translate(0.44, 0.86, 0.3), color: 0xd9a050, only: 3 },
    { geo: ball(0.14, 0.44, 1.08, 0.3, 1, 1.15, 1, 7), color: 0xffe8f0, only: 3 },
  ], sort),
  // Always with somebody's chip.
  gull: () => build([
    { geo: ball(0.27, 0, 1.5, 0, 0.9, 0.85, 1.6, 8), color: 0xf8f8f4 },
    { geo: ball(0.2, 0, 1.66, 0.46, 1, 1, 1.05, 8), color: 0xffffff },
    { geo: new THREE.ConeGeometry(0.08, 0.36, 5).rotateX(Math.PI / 2).translate(0, 1.62, 0.78), color: 0xffb61e },
    { geo: box(0.44, 0.07, 0.07, 0.02, 1.58, 0.86), color: 0xf2c85a },
    ...[-1, 1].map((k): Part => ({ geo: ball(0.045, k * 0.14, 1.73, 0.57, 1, 1, 1, 5), color: 0x14141a })),
    { geo: new THREE.ConeGeometry(0.26, 0.6, 4).rotateX(Math.PI / 2).scale(1, 0.12, 1).translate(0, 1.5, -0.55), color: 0xffffff },
    ...[-1, 1].map((k): Part => ({ geo: tube(0.03, 0.03, 0.4, k * 0.1, 1.2, -0.1, 4), color: 0xffb0a0 })),
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: new THREE.ConeGeometry(0.36, 1.5, 5).rotateZ(-k * Math.PI / 2).scale(1, 0.09, 1).rotateY(k * 0.22).translate(k * 0.84, 1.57, -0.02), color: 0xaab6c4, limb: [1.56, 0, -0.7, 0] },
      { geo: new THREE.ConeGeometry(0.17, 0.5, 4).rotateZ(-k * Math.PI / 2).scale(1, 0.12, 1).rotateY(k * 0.3).translate(k * 1.42, 1.58, -0.14), color: 0x22222a, limb: [1.56, 0, -0.72, 0] },
    ]),
  ]),
  jet: (sort) => build([
    { geo: ball(0.5, 0, 0.42, 0.0, 0.95, 0.62, 2.1, 10), color: 0xffffff, tint: true },
    { geo: box(0.94, 0.1, 1.8, 0, 0.42, -0.1), color: 0xf6f4ee },
    { geo: new THREE.ConeGeometry(0.42, 0.9, 6).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, 0.5, 1.25), color: 0xffffff, tint: true },
    { geo: box(0.36, 0.3, 1.0, 0, 0.8, -0.35), color: 0x23262e },
    { geo: tube(0.05, 0.05, 0.9, 0, 0, 0, 5).rotateZ(Math.PI / 2).translate(0, 1.12, 0.5), color: 0x23262e },
    { geo: box(0.2, 0.42, 0.16, 0, 0.9, 0.55), color: 0xf6f4ee },
    { geo: tube(0.28, 0.33, 0.62, 0, 0, 0).rotateX(0.22).translate(0, 1.36, -0.2), color: 0xff7a24 },
    { geo: tube(0.29, 0.31, 0.08, 0, 0, 0).rotateX(0.22).translate(0, 1.36, -0.2), color: 0xfff2b0 },
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: tube(0.08, 0.09, 0.75, 0, 0, 0, 6).rotateX(1.15).translate(k * 0.36, 1.36, 0.16), color: SKIN },
      { geo: tube(0.13, 0.12, 0.7, 0, 0, 0, 6).rotateX(0.9).translate(k * 0.36, 0.86, 0.02), color: 0x23262e },
    ]),
    { geo: ball(0.25, 0, 1.86, -0.08), color: SKIN },
    { geo: ball(0.28, 0, 1.93, -0.12, 1, 0.9, 1), color: 0xffe06a, only: 0 },
    { geo: ball(0.28, 0, 1.95, -0.1, 1.02, 0.85, 1.05), color: 0xe23b3b, only: 1 },
    { geo: ball(0.28, 0, 1.93, -0.12, 1, 0.9, 1), color: 0x3a2418, only: 2 },
    { geo: ball(0.28, 0, 1.95, -0.1, 1.02, 0.85, 1.05), color: 0x2fae8c, only: 3 },
    { geo: box(0.38, 0.12, 0.1, 0, 1.89, 0.15), color: 0x1c1d26 },
  ], sort),
  // Comes at you sideways, the only way it knows.
  partan: () => {
    const p: Part[] = [
      { geo: ball(0.95, 0, 0.78, 0, 1.0, 0.5, 1.3, 14), color: 0xffffff, tint: true },
      { geo: ball(0.8, -0.05, 0.6, 0, 1.0, 0.45, 1.3, 10), color: 0xf0d2a0 },
      { geo: box(0.3, 0.07, 0.6, 0.86, 0.72, 0), color: 0x3a1a16 },
    ];
    for (let i = -2; i <= 2; i++) p.push({ geo: ball(0.16, 0.35 - Math.abs(i) * 0.1, 1.16 - Math.abs(i) * 0.07, i * 0.42, 1, 0.5, 1, 6), color: 0xffffff, tint: true });
    for (const s of [-1, 1]) {
      p.push({ geo: tube(0.05, 0.06, 0.42, 0.78, 1.18, s * 0.26, 5), color: 0xf0d2a0 });
      p.push({ geo: ball(0.15, 0.8, 1.45, s * 0.26, 1, 1, 1, 8), color: 0xffffff });
      p.push({ geo: ball(0.085, 0.91, 1.47, s * 0.26, 1, 1, 1, 6), color: 0x14141a });
      for (let k = 0; k < 4; k++) {
        const limb: [number, number, number, number] = [0.7, s * 0.9, 0.34, k * 1.7 + (s > 0 ? 0 : 0.9)];
        p.push({ geo: tube(0.09, 0.1, 0.85, 0, 0, 0, 5).rotateX(s * 1.05).translate(0.5 - k * 0.38, 0.86, s * 1.5), color: 0xffffff, tint: true, limb });
        p.push({ geo: new THREE.ConeGeometry(0.09, 0.95, 5).rotateX(Math.PI - s * 0.18).translate(0.5 - k * 0.38, 0.5, s * 1.95), color: 0x5a2018, limb });
      }
      // Claws up. He means it.
      const nip: [number, number, number, number] = [0.9, s * 0.8, 0.13, s > 0 ? 0 : 2];
      p.push({ geo: tube(0.13, 0.16, 0.9, 0, 0, 0, 6).rotateZ(-1.0).translate(1.0, 0.98, s * 0.9), color: 0xffffff, tint: true, limb: nip });
      p.push({ geo: ball(0.36, 1.45, 1.42, s * 0.92, 0.75, 1.2, 0.7, 8), color: 0xffffff, tint: true, limb: nip });
      p.push({ geo: new THREE.ConeGeometry(0.17, 0.75, 5).rotateZ(0.3).translate(1.33, 1.98, s * 0.92), color: 0x2c1614, limb: nip });
      p.push({ geo: new THREE.ConeGeometry(0.14, 0.62, 5).rotateZ(-0.35).translate(1.68, 1.9, s * 0.92), color: 0x2c1614, limb: nip });
    }
    return build(p).rotateY(-0.7);
  },
  sheep: () => {
    const p: Part[] = [];
    for (const [x, z, ph] of [[-0.2, 0.34, 0], [0.2, 0.34, 3.1], [-0.2, -0.36, 3.1], [0.2, -0.36, 0]] as const) p.push({ geo: tube(0.07, 0.06, 0.5, x, 0.25, z, 5), color: 0x2b2830, limb: [0.5, z, 0.7, ph] });
    p.push({ geo: ball(0.5, 0, 0.78, 0, 0.86, 0.82, 1.2, 10), color: 0xf6f0e2 });
    for (let i = 0; i < 10; i++) p.push({ geo: ball(0.22, Math.cos(i * 2.4) * 0.33, 0.9 + Math.sin(i * 1.7) * 0.2, -0.45 + i * 0.1, 1, 1, 1, 6), color: i % 2 ? 0xfffaf0 : 0xe8dfcc });
    p.push({ geo: ball(0.2, 0, 0.98, 0.7, 0.8, 1, 1.35, 8), color: 0x2b2830, limb: [0.9, 0.5, 0.12, 0] }, { geo: ball(0.2, 0, 1.12, 0.55, 1, 0.7, 0.8, 6), color: 0xfffaf0 });
    for (const s of [-1, 1]) p.push({ geo: ball(0.09, s * 0.22, 1.04, 0.62, 1.5, 0.5, 0.7, 5), color: 0x2b2830 });
    p.push({ geo: ball(0.24, 0.05, 1.06, -0.3, 1, 0.5, 0.9, 6), color: 0xffffff, tint: true });
    return build(p);
  },
  hare: () => build([
    { geo: ball(0.3, 0, 0.36, -0.08, 0.8, 0.9, 1.35, 8), color: 0xfafcff },
    { geo: ball(0.18, 0, 0.62, 0.32, 0.85, 1, 1.1, 7), color: 0xfafcff },
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: ball(0.07, k * 0.08, 0.98, 0.2, 0.7, 3.4, 0.7, 6), color: 0xf0f2f6 }, { geo: ball(0.05, k * 0.08, 1.2, 0.2, 0.8, 1, 0.8, 5), color: 0x23232b },
      { geo: ball(0.11, k * 0.17, 0.14, -0.25, 0.8, 0.8, 2, 6), color: 0xf0f2f6, limb: [0.3, -0.2, 0.7, 0] }, { geo: tube(0.05, 0.05, 0.34, k * 0.1, 0.17, 0.26, 5), color: 0xf0f2f6, limb: [0.34, 0.26, 0.7, 1.6] },
      { geo: ball(0.03, k * 0.13, 0.68, 0.42, 1, 1, 1, 4), color: 0x14141a },
    ]),
    { geo: ball(0.11, 0, 0.44, -0.48, 1, 1, 1, 6), color: 0xffffff },
  ]),
  puffin: () => build([
    { geo: ball(0.26, 0, 0.46, 0, 0.95, 1.3, 0.95, 9), color: 0x1f1f28 },
    { geo: ball(0.24, 0, 0.42, 0.07, 0.85, 1.2, 0.95, 8), color: 0xfaf8f2 },
    { geo: ball(0.19, 0, 0.86, 0.02, 1, 1, 1, 8), color: 0x1f1f28 },
    ...[-1, 1].flatMap((k): Part[] => [
      { geo: ball(0.12, k * 0.09, 0.86, 0.08, 0.9, 1, 1, 7), color: 0xf0eee8 }, { geo: ball(0.03, k * 0.16, 0.9, 0.16, 1, 1, 1, 4), color: 0x14141a },
      { geo: ball(0.2, k * 0.25, 0.5, -0.02, 0.3, 1.2, 0.8, 6), color: 0x1f1f28, limb: [0.7, 0, -0.5, 0] },
      { geo: box(0.13, 0.05, 0.2, k * 0.1, 0.04, 0.08), color: 0xff7a24, limb: [0.2, 0, 0.8, k > 0 ? 0 : 3.1] },
    ]),
    { geo: new THREE.ConeGeometry(0.13, 0.3, 6).rotateX(Math.PI / 2).scale(0.55, 1.25, 1).translate(0, 0.84, 0.3), color: 0xff6a24 },
    { geo: ball(0.09, 0, 0.84, 0.19, 0.7, 1.5, 0.5, 6), color: 0x5a6a80 },
  ]),
  collie: () => {
    const p: Part[] = [];
    for (const [x, z, ph] of [[-0.15, 0.4, 0], [0.15, 0.4, 0.5], [-0.15, -0.42, 2.6], [0.15, -0.42, 3.1]] as const) {
      p.push({ geo: tube(0.075, 0.06, 0.5, x, 0.26, z, 6), color: 0xf4f0e8, limb: [0.52, z, 0.95, ph] });
    }
    p.push({ geo: ball(0.32, 0, 0.7, 0, 0.8, 0.85, 1.75, 10), color: 0x1f1d24 });
    p.push({ geo: ball(0.28, 0, 0.72, 0.36, 0.92, 1, 0.9, 9), color: 0xf8f4ec });
    p.push({ geo: ball(0.23, 0, 1.0, 0.68, 0.95, 0.95, 1.1, 9), color: 0x1f1d24 });
    p.push({ geo: ball(0.12, 0, 0.94, 0.93, 0.85, 0.75, 1.5, 7), color: 0xf8f4ec });
    p.push({ geo: box(0.08, 0.26, 0.14, 0, 1.12, 0.84), color: 0xf8f4ec });
    p.push({ geo: ball(0.05, 0, 0.97, 1.11, 1, 1, 1, 5), color: 0x100c10 });
    p.push({ geo: box(0.09, 0.03, 0.2, 0.02, 0.85, 1.05), color: 0xff7a88 });
    for (const k of [-1, 1]) {
      p.push({ geo: new THREE.ConeGeometry(0.09, 0.24, 5).rotateZ(-k * 0.35).translate(k * 0.16, 1.24, 0.62), color: 0x1f1d24 });
      p.push({ geo: ball(0.04, k * 0.1, 1.06, 0.89, 1, 1, 1, 5), color: 0xffe9b0 });
    }
    p.push({ geo: tube(0.24, 0.24, 0.07, 0, 0, 0, 10).rotateX(1.1).translate(0, 0.86, 0.5), color: 0xffffff, tint: true });
    p.push({ geo: ball(0.12, 0, 0.82, -0.78, 0.9, 0.9, 2.6, 7), color: 0x1f1d24, limb: [0.78, -0.55, 0.3, 1] });
    p.push({ geo: ball(0.1, 0, 0.86, -1.08, 0.9, 0.9, 1.3, 6), color: 0xf8f4ec, limb: [0.78, -0.55, 0.3, 1] });
    return build(p);
  },
};

const COATS: Record<Body, number[]> = {
  tourist: [0xe23b3b, 0x2f8fd8, 0xf08a24, 0xd84a94, 0x35a87c, 0xe23b3b],
  guide: [0xffc62e],
  midge: [0x9c93b4],
  hunter: [0x8c7a48, 0x6f7f4c, 0x94683c],
  coo: [0xc8662a, 0xb85a22, 0xd98a44, 0x4a3530],
  walker: [0xe2502e, 0xe0a020, 0x2f8f9a, 0xb8325a, 0x5a7a2a],
  crow: [0xffffff],
  skier: [0xe23b6b, 0x3b6be2, 0x20b090, 0x8a4be0],
  snowman: [0xc41350, 0x1f6f4a, 0x1f4fa8],
  snowball: [0xffffff],
  collie: [0xe23b3b, 0x2f8fd8, 0xffc840],
  bather: [0xe23b3b, 0x2f8fd8, 0xffb020, 0xd84a94, 0x22a08c],
  gull: [0xffffff],
  jet: [0xe23b6b, 0x2f8fd8, 0x8ad020, 0xffa020],
  partan: [0xb8482a, 0xa03a2c, 0xc8602e],
  sheep: [0xe23b3b, 0x2f8fd8, 0x35a87c, 0xe23b3b],
  hare: [0xffffff],
  puffin: [0xffffff],
};

const SHADES = [0, 0.08, 0.5, 0, 0.2, 0.85, 0.04, 0.32, 0, 0.62, 0.12];
const CAP = 360;
interface Lot { mesh: THREE.InstancedMesh; fx: THREE.InstancedBufferAttribute; tint: THREE.InstancedBufferAttribute; n: number }
const SORTED: readonly Body[] = ['tourist', 'walker', 'bather', 'jet'];

export class Folk {
  readonly root = new THREE.Group();
  /** One for each sort of each kind. */
  private readonly lots = {} as Record<Body, Lot[]>;
  private readonly all: Lot[] = [];
  private readonly coats = {} as Record<Body, THREE.Color[]>;
  private readonly mat = new THREE.MeshLambertMaterial();

  static *gather(): Generator<void, Folk> {
    const folk = new Folk();
    for (const k of BODIES) {
      folk.welcome(k);
      yield;
    }
    return folk;
  }

  private constructor() {
    const { mat } = this;
    mat.onBeforeCompile = (s) => {
      s.uniforms.uRim = shared.uRim;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec4 aCol; attribute vec4 aLimb; attribute vec3 iFx; attribute vec3 iTint; varying vec3 vC; varying float vF;`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          float sw = sin(iFx.x + aLimb.w) * aLimb.z; float cs = cos(sw), sn = sin(sw);
          mat2 R = mat2(cs, sn, -sn, cs);
          vec3 objectNormal = normal; bool flap = aLimb.z < 0.0;
          if (flap) { float f = sin(iFx.x) * -aLimb.z * sign(position.x); R = mat2(cos(f), sin(f), -sin(f), cos(f)); objectNormal.xy = R * objectNormal.xy; }
          else objectNormal.yz = R * objectNormal.yz;`)
        .replace('#include <begin_vertex>', /* glsl */ `
          vec3 transformed = position;
          if (flap) { transformed.y -= aLimb.x; transformed.xy = R * transformed.xy; transformed.y += aLimb.x; }
          else transformed.yz = R * (transformed.yz - aLimb.xy) + aLimb.xy;
          vec3 tone = aCol.a > 0.4 && aCol.a < 0.6 ? mix(vec3(1.0), vec3(0.3, 0.2, 0.15), iFx.z) : mix(vec3(1.0), iTint, aCol.a);
          vC = aCol.rgb * tone; vF = iFx.y;`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vC; varying float vF; uniform vec3 uRim;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb = vC;')
        .replace('#include <emissivemap_fragment>', /* glsl */ `
          float rim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.4);
          totalEmissiveRadiance += vC*0.1 + uRim*rim*0.36 + vec3(1.0, 0.86, 0.7)*vF*(0.45 + rim*1.7);`);
    };
  }
  private welcome(k: Body): void {
    this.coats[k] = COATS[k].map((c) => new THREE.Color(c));
    this.lots[k] = Array.from({ length: SORTED.includes(k) ? SORTS : 1 }, (_, sort) => {
      const geo = MODELS[k](sort);
      const fx = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const tint = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      geo.setAttribute('iFx', fx);
      geo.setAttribute('iTint', tint);
      const mesh = new THREE.InstancedMesh(geo, this.mat, CAP);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = k !== 'midge' && k !== 'puffin';
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      this.root.add(mesh);
      const lot = { mesh, fx, tint, n: 0 };
      this.all.push(lot);
      return lot;
    });
  }
  begin(): void {
    for (const l of this.all) l.n = 0;
  }
  /** `spin` tips the model over, for folk who have been sent flying. */
  put(kind: Body, id: number, x: number, y: number, z: number, heading: number, phase: number, flash: number, scale: number, spin = 0, squash = 0): void {
    // Their number settles which hat and whose skin.
    const luck = (id * 7919) % 101;
    const lots = this.lots[kind];
    const lot = lots[luck % lots.length]!;
    const i = lot.n;
    if (i >= CAP) return;
    lot.n = i + 1;
    // Turn, then tip, written straight in: this runs for everybody, every frame.
    const m = lot.mesh.instanceMatrix.array;
    const o = i * 16;
    const ca = Math.sin(heading);
    const sa = Math.cos(heading);
    const cb = Math.cos(spin);
    const sb = Math.sin(spin);
    const wide = scale * (1 + squash * 0.3);
    const tall = scale * (1 - squash * 0.3);
    m[o] = ca * wide; m[o + 1] = 0; m[o + 2] = -sa * wide; m[o + 3] = 0;
    m[o + 4] = sa * sb * tall; m[o + 5] = cb * tall; m[o + 6] = ca * sb * tall; m[o + 7] = 0;
    m[o + 8] = sa * cb * wide; m[o + 9] = -sb * wide; m[o + 10] = ca * cb * wide; m[o + 11] = 0;
    m[o + 12] = x; m[o + 13] = y; m[o + 14] = z; m[o + 15] = 1;
    lot.fx.setXYZ(i, phase, flash, SHADES[luck % SHADES.length]!);
    const c = this.coats[kind][id % this.coats[kind].length]!;
    lot.tint.setXYZ(i, c.r, c.g, c.b);
  }
  end(): void {
    for (const { mesh, fx, tint, n } of this.all) {
      mesh.count = n;
      mesh.visible = n > 0;
      if (!n) continue;
      send(mesh.instanceMatrix, n);
      send(fx, n);
      send(tint, n);
    }
  }
}
