type Tick = (time: number, delta: number) => void;

/** The pause panel is part of the Phaser canvas. Keep input, fades, gamepads
 * and focus rings working, without painting the entire moor at monitor speed. */
export function pacePause(loop: { callback: Tick }): () => void {
  const previous = loop.callback;
  let next = 0;
  let elapsed = 0;
  const tick: Tick = (time, delta) => {
    elapsed += delta;
    if (time < next - 0.5) return;
    // Retain fractional frames at 75/144 Hz. Do not catch up after tab sleep.
    next = (next && time - next < 17 ? next : time) + 1000 / 30;
    const dt = elapsed;
    elapsed = 0;
    previous.call(loop, time, dt);
  };
  loop.callback = tick;
  return () => {
    if (loop.callback === tick) loop.callback = previous;
  };
}
