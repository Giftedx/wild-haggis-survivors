import { describe, expect, it, vi } from 'vitest';

const { draw, Text } = vi.hoisted(() => {
  const draw = vi.fn(function (this: unknown) { return this; });
  class Text { style = { metrics: { ascent: 11.158, descent: 2.436, fontSize: 13.594 } }; }
  Object.assign(Text.prototype, { updateText: draw });
  return { draw, Text };
});
vi.mock('phaser', () => ({ GameObjects: { Text } }));

import { installWholeTextHeight, wholeMetrics } from './wholeTextHeight';

describe('whole text height', () => {
  it('keeps whole dots as they are', () => {
    expect(wholeMetrics({ ascent: 11, descent: 3, fontSize: 14 })).toEqual({ ascent: 11, descent: 3, fontSize: 14 });
  });

  it('gives a text room for the tails of its letters before it is drawn', () => {
    installWholeTextHeight();
    const text = new Text() as InstanceType<typeof Text> & { updateText(): unknown };
    expect(text.updateText()).toBe(text);
    expect(draw).toHaveBeenCalledTimes(1);
    expect(text.style.metrics).toEqual({ ascent: 12, descent: 3, fontSize: 15 });
  });
});
