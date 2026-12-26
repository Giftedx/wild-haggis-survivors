import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Heap, shape } from './heap.ts';
import { atOnce, inTurns, turn } from './turns.ts';

const BOX = shape(new THREE.BoxGeometry(1, 1, 1));
const at = (x: number, y: number, z: number, sy = 1): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, 0.7, -0.2)), new THREE.Vector3(1, sy, 1));
const close = (a: ArrayLike<number>, b: ArrayLike<number>): void => {
  expect(a.length).toBe(b.length);
  for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i]!, 5);
};

describe('a heap of shapes', () => {
  it('keeps the first shape when a sparse stand needs room to grow', () => {
    const stand = new Heap(1);
    const whole = new Heap();
    for (const heap of [stand, whole]) {
      heap.add(BOX, at(1, 2, 3), 0xffffff);
      heap.add(BOX, at(-4, 0, 9), 0x336699);
    }
    const got = stand.geometry();
    const want = whole.geometry();
    for (const key of ['position', 'normal', 'color']) expect(got.getAttribute(key).array).toEqual(want.getAttribute(key).array);
  });

  it('puts each shape where three.js would put it', () => {
    const heap = new Heap();
    heap.add(BOX, at(1, 2, 3), 0xffffff);
    heap.add(BOX, at(-4, 0, 9, 2.5), 0x336699);
    const got = heap.geometry();
    const want = [at(1, 2, 3), at(-4, 0, 9, 2.5)].map((m) => new THREE.BoxGeometry(1, 1, 1).toNonIndexed().applyMatrix4(m));
    for (const what of ['position', 'normal']) close(got.attributes[what]!.array, want.flatMap((g) => [...g.attributes[what]!.array]));
    const c = new THREE.Color(0x336699);
    close([...got.attributes.color!.array].slice(-3), [c.r, c.g, c.b]);
  });
  it('keeps what it has when it has to grow', () => {
    const heap = new Heap();
    const many = 1000;
    for (let i = 0; i < many; i++) heap.add(BOX, at(i, 0, 0), 0xffffff);
    const p = heap.geometry().attributes.position!;
    expect(p.count).toBe(many * 36);
    expect(p.getX(0)).toBeLessThan(1);
    expect(p.getX(p.count - 1)).toBeGreaterThan(many - 2);
  });
  it('puts the other colour on the faces that look up, and only there', () => {
    const heap = new Heap();
    heap.cap(BOX, new THREE.Matrix4(), 0xff0000, 0x0000ff);
    const { normal: n, color: c } = heap.geometry().attributes;
    for (let i = 0; i < n!.count; i++) {
      const up = n!.getY(i) > 0.5;
      expect(c!.getZ(i) > 0).toBe(up);
      expect(c!.getX(i) > 0).toBe(!up);
    }
  });
});

describe('work in turns', () => {
  function* work(log: string[], name: string): Generator<void, string> {
    for (let i = 0; i < 3; i++) {
      log.push(name + i);
      yield;
    }
    return name;
  }
  it('gives the same answer with stops and without', async () => {
    expect(atOnce(work([], 'a'))).toBe('a');
    expect(await inTurns(work([], 'a'))).toBe('a');
  });
  it('lets others in between, and two at a time both get to the end', async () => {
    const log: string[] = [];
    expect(await Promise.all([inTurns(work(log, 'a')), inTurns(work(log, 'b')), turn()])).toEqual(['a', 'b', undefined]);
    expect(log.indexOf('b0')).toBeLessThan(log.indexOf('a2'));
  });
});
