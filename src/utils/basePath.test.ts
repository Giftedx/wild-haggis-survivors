import { describe, expect, it } from 'vitest';
import { newGameUrl, resolveBasePath } from './basePath';

describe('resolveBasePath', () => {
  it('defaults to /wild/', () => {
    expect(resolveBasePath(undefined)).toBe('/wild/');
    expect(resolveBasePath('  ')).toBe('/wild/');
  });

  it('takes another path, with or without its slashes', () => {
    for (const raw of ['/wild-survivors/', '/wild-survivors', 'wild-survivors']) {
      expect(resolveBasePath(raw)).toBe('/wild-survivors/');
    }
    expect(resolveBasePath('/games/haggis/')).toBe('/games/haggis/');
  });

  it('refuses anything that is not a plain path', () => {
    for (const raw of ['https://ha.ggis.xyz/wild/', '//evil', './', '/', '/a b/', '/wild/?x=1']) {
      expect(() => resolveBasePath(raw), raw).toThrow('WHS_BASE');
    }
  });
});

describe('newGameUrl', () => {
  it('points to /wild/ only from the moved address', () => {
    expect(newGameUrl('/wild-survivors/')).toBe('/wild/');
    expect(newGameUrl('/wild/')).toBeNull();
    expect(newGameUrl('/')).toBeNull();
  });
});
