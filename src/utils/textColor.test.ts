import type * as Phaser from 'phaser';
import { describe, expect, it, vi } from 'vitest';
import { setTextColor } from './textColor';

const text = (style?: { color: string }): Phaser.GameObjects.Text => ({ style, setColor: vi.fn() }) as never;

describe('setTextColor', () => {
  it('sets a new colour', () => {
    const t = text({ color: '#fff' });
    setTextColor(t, '#f00');
    expect(t.setColor).toHaveBeenCalledWith('#f00');
  });
  it('leaves a text alone that has the colour already', () => {
    const t = text({ color: '#f00' });
    setTextColor(t, '#f00');
    expect(t.setColor).not.toHaveBeenCalled();
  });
  it('sets the colour of a text that does not say which one it has', () => {
    const t = text();
    setTextColor(t, '#f00');
    expect(t.setColor).toHaveBeenCalledOnce();
  });
});
