import { describe, expect, it } from 'vitest';
import { hubUrl } from './hub.ts';

describe('the way back to the bothy', () => {
  it('stays on the site when the hub is serving the game', () => {
    for (const host of ['ha.ggis.xyz', 'ha-ggis-hub.pages.dev', 'preview-1.ha-ggis-hub.pages.dev']) expect(hubUrl(host, '/wild/')).toBe('/');
  });
  it('goes to a local hub only from a subfolder', () => {
    expect(hubUrl('localhost', '/wild/')).toBe('/');
    expect(hubUrl('127.0.0.1', '/wild/index.html')).toBe('/');
    expect(hubUrl('localhost', '/')).toBe('https://ha.ggis.xyz/');
    expect(hubUrl('localhost', '/index.html')).toBe('https://ha.ggis.xyz/');
  });
  it('uses the full address from anywhere else', () => {
    for (const host of ['', 'claude.ai', 'evil-ha-ggis-hub.pages.dev', 'ha.ggis.xyz.example.com']) expect(hubUrl(host, '/x/')).toBe('https://ha.ggis.xyz/');
  });
});
