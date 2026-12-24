/**
 * The words on the screen, in English or Scots. The English stays in the code where it is used, and is also what its
 * Scots is looked up by in `scots.ts`. Anything with no Scots yet comes out in English.
 *
 * Hand it one whole sentence, straight from quotes, with braces for the parts that change:
 * `say('{name} is lit. {n} to go.', { name, n })`. `say.test.ts` finds the lines by looking for them written like that.
 */
export type Words = 'en' | 'sco';

let scots: Readonly<Record<string, string>> | null = null;
let wanted: Words = 'en';

export function say(english: string, fill?: Readonly<Record<string, string | number>>): string {
  const line = scots?.[english] ?? english;
  return fill ? line.replace(/\{(\w+)\}/g, (all, k: string) => String(fill[k] ?? all)) : line;
}

/** The Scots is a file of its own. Fetch it early: once a newer version of the game is up, an open page can't get it any more. */
export const fetchScots = (): Promise<typeof scots> => import('./scots.ts').then((m) => m.SCOTS, () => null);

/** Changes what `say` speaks. If the Scots can't be had, English will do. */
export async function speak(words: Words): Promise<void> {
  wanted = words;
  const table = words === 'sco' ? await fetchScots() : null;
  // They may have changed their mind while it was coming.
  if (wanted !== words) return;
  scots = table;
  document.documentElement.lang = table ? 'sco' : 'en';
}
