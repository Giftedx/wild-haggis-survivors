import { describe, expect, it } from 'vitest';
import { jobsOf, KEYS, mend, moveKeys, pairOf, rebind } from './keys.ts';

describe('choosing keys', () => {
  it('gives a job a new key and lets go of the old one', () => {
    const k = rebind(KEYS, 'up', 'KeyI', 'i')!;
    expect(k.up).toEqual(['KeyI', 'I']);
    expect(jobsOf(k).KeyI).toBe('up');
    expect(jobsOf(k).KeyW).toBeUndefined();
    expect(jobsOf(k).ArrowUp).toBe('up');
  });
  it('swaps when another job has the key, so nothing is left without one', () => {
    const k = rebind(KEYS, 'up', 'KeyS', 's')!;
    expect(k.up[0]).toBe('KeyS');
    expect(k.down[0]).toBe('KeyW');
  });
  it('lets a spare key be given another job', () => {
    expect(jobsOf(rebind(KEYS, 'leap', 'ArrowUp', 'ArrowUp')!).ArrowUp).toBe('leap');
  });
  it('keeps the menu keys, and Escape always pauses', () => {
    for (const c of ['Escape', 'Tab', 'Enter', 'ControlLeft', 'AltRight', 'Digit2', 'F5', '']) expect(rebind(KEYS, 'leap', c, c)).toBeNull();
    expect(jobsOf(rebind(KEYS, 'pause', 'KeyO', 'o')!).Escape).toBe('pause');
  });
  it('shows what is printed on the key, not where it sits', () => {
    expect(rebind(KEYS, 'up', 'KeyW', 'z')!.up[1]).toBe('Z');
    expect(rebind(KEYS, 'leap', 'ShiftLeft', 'Shift')!.leap[1]).toBe('Shift Left');
    expect(moveKeys(KEYS)).toBe('WASD or the arrow keys');
    expect(moveKeys(rebind(KEYS, 'leap', 'ArrowUp', 'ArrowUp')!)).toBe('WASD');
  });
  it('mends a broken or doubled-up save', () => {
    expect(mend(null)).toEqual(KEYS);
    expect(mend({ up: 'nonsense' })).toEqual(KEYS);
    expect(mend({ up: ['KeyS', 'S'] })).toEqual(KEYS);
    expect(mend({ leap: ['ControlLeft', 'Control'] })).toEqual(KEYS);
    expect(mend({ up: ['KeyI', 'I'] }).up[0]).toBe('KeyI');
  });
});

describe('two at one keyboard', () => {
  it('gives his pal the arrows and Enter', () => {
    const { mine, pals } = pairOf(KEYS);
    expect(mine.KeyW).toBe('up');
    expect(mine.Space).toBe('leap');
    expect(mine.ArrowUp).toBeUndefined();
    expect(pals.ArrowUp).toBe('up');
    expect(pals.Enter).toBe('leap');
    expect(mine.Escape).toBe('pause');
  });
  it('gives him WASD instead if the arrows are taken', () => {
    let k = KEYS;
    for (const [j, c] of [['up', 'ArrowUp'], ['left', 'ArrowLeft'], ['down', 'ArrowDown'], ['right', 'ArrowRight']] as const) k = rebind(k, j, c, c)!;
    const { mine, pals } = pairOf(k);
    expect(mine.ArrowUp).toBe('up');
    expect(pals.KeyW).toBe('up');
    expect(pals.ShiftLeft).toBe('leap');
  });
  it('never gives the two of them the same key', () => {
    const k = rebind(rebind(KEYS, 'leap', 'ShiftRight', 'Shift')!, 'up', 'ArrowUp', 'ArrowUp')!;
    const { mine, pals } = pairOf(k);
    expect(Object.keys(mine).filter((c) => c in pals)).toEqual([]);
  });
});
