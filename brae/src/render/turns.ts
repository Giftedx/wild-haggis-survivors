/** Long work in pieces. Between two pieces the page can draw and listen. */

/** A timer would wait a whole second in a tab that is out of sight. This does not. */
export const turn = (): Promise<void> => new Promise((go) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); go(); };
  port2.postMessage(0);
});

export async function inTurns<T>(work: Generator<void, T>): Promise<T> {
  for (;;) {
    const got = work.next();
    if (got.done) return got.value;
    await turn();
  }
}
/** The same work, with no stops. */
export function atOnce<T>(work: Generator<void, T>): T {
  for (;;) {
    const got = work.next();
    if (got.done) return got.value;
  }
}
