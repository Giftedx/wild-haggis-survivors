import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryStorage } from '../../test/MemoryStorage';
import { unreadableKey } from '../unreadableSave';
import { createDefaultSave, loadSave, writeSave } from './io';

const KEY = 'whs_save';

describe('a save that the game cannot read', () => {
  const storage = new MemoryStorage();
  beforeEach(() => {
    vi.stubGlobal('localStorage', storage);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => {
    for (const key of [KEY, unreadableKey(KEY)]) storage.removeItem(key);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it.each(['{"gold":900,"upgr', 'null', '"text"'])('stays beside the new one: %s', (text) => {
    storage.setItem(KEY, text);
    expect(loadSave()).toEqual(createDefaultSave());
    writeSave({ ...loadSave(), gold: 5 });
    expect(loadSave().gold).toBe(5);
    expect(storage.getItem(unreadableKey(KEY))).toBe(text);
    expect(console.warn).toHaveBeenCalledTimes(1);
  });

  it('is not made from one that it can read, nor from none', () => {
    loadSave();
    storage.setItem(KEY, '{"gold":900}');
    expect(loadSave().gold).toBe(900);
    expect(storage.getItem(unreadableKey(KEY))).toBeNull();
  });
});
