import { expect, it, vi } from 'vitest';
import { pacePause } from './pauseClock';

it.each([60, 75, 120, 144, 360])('paces the pause panel at %d Hz and restores the game clock', hz => {
  const draw = vi.fn((_time: number, _dt: number) => {});
  const loop = { callback: draw as (time: number, dt: number) => void };
  const close = pacePause(loop);
  for (let i = 0; i <= hz * 2; i++) loop.callback(i * 1000 / hz, i ? 1000 / hz : 0);
  expect(draw).toHaveBeenCalledTimes(61);
  expect(draw.mock.calls.reduce((sum, [, dt]) => sum + dt, 0)).toBeCloseTo(2000);
  close();
  expect(loop.callback).toBe(draw);
  loop.callback(2001, 1);
  expect(draw).toHaveBeenLastCalledWith(2001, 1);
});

it('does not replace a newer callback on shutdown', () => {
  const loop = { callback: vi.fn() };
  const close = pacePause(loop);
  const next = vi.fn();
  loop.callback = next;
  close();
  expect(loop.callback).toBe(next);
});
