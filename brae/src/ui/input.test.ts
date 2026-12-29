import { afterEach, expect, it, vi } from 'vitest';
import { Controls } from './input.ts';

afterEach(() => { vi.unstubAllGlobals(); });

function withPad() {
  const a = { pressed: false };
  const pad = { index: 0, connected: true, axes: [0, 0], buttons: [a] };
  vi.stubGlobal('navigator', { getGamepads: () => [pad] });
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('addEventListener', vi.fn());
  const controls = new Controls(new EventTarget() as HTMLCanvasElement);
  controls.live = true;
  const poll = (down: boolean) => { a.pressed = down; controls.poll(); };
  return { controls, poll };
}

it('consumes the A that closes a menu but sees its release between simulation ticks', () => {
  const { controls, poll } = withPad();
  controls.onPad = () => controls.rest();
  poll(true);
  controls.onPad = () => {};
  expect(controls.read().leap).toBe(false);
  poll(true);
  expect(controls.read().leap).toBe(false);
  poll(false);
  poll(true);
  expect(controls.read().leap).toBe(true);
});

it('delivers a short A tap between ticks once to the player with the pad', () => {
  const { controls, poll } = withPad();
  controls.setPair(true);
  poll(false);
  poll(true);
  poll(false);
  expect(controls.read(0).leap).toBe(false);
  expect(controls.read(1).leap).toBe(true);
  expect(controls.read(1).leap).toBe(false);
});
