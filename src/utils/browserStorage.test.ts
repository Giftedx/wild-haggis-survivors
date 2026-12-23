import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SaveManager } from '../core/SaveManager';
import { SettingsManager } from '../core/SettingsManager';
import { MemoryStorage } from '../test/MemoryStorage';
import { createDefaultSave, loadSave, writeSave } from './save';

let original: PropertyDescriptor | undefined;

function installLocalStorage(descriptor: PropertyDescriptor): void {
  Object.defineProperty(globalThis, 'localStorage', { ...descriptor, configurable: true });
}

/** Writes with each of the three stores, then reads with new managers, as another screen would. */
function writeAndReadBack() {
  writeSave({ ...createDefaultSave(), gold: 321 });
  new SaveManager().update((cur) => ({ ...cur, totalKills: 77 }));
  new SettingsManager().update((cur) => ({ ...cur, masterVolume: 0.25, photosensitivityWarningSeen: true }));
  return {
    gold: loadSave().gold,
    totalKills: new SaveManager().load().totalKills,
    masterVolume: new SettingsManager().load().masterVolume,
    warningSeen: new SettingsManager().load().photosensitivityWarningSeen,
  };
}

const KEPT = { gold: 321, totalKills: 77, masterVolume: 0.25, warningSeen: true };

describe('the save stores when the browser refuses storage', () => {
  beforeEach(() => {
    original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
    vi.restoreAllMocks();
  });

  it('start and keep the session when reading localStorage throws (site data blocked)', () => {
    installLocalStorage({ get() { throw new Error('SecurityError'); } });
    expect(writeAndReadBack()).toEqual(KEPT);
  });

  it('keep the session when every storage method throws', () => {
    const refuse = () => { throw new Error('denied'); };
    installLocalStorage({ value: { getItem: refuse, setItem: refuse, removeItem: refuse } });
    expect(writeAndReadBack()).toEqual(KEPT);
  });

  it('keep the session when storage is full, and write through again once there is room', () => {
    class FullStorage extends MemoryStorage {
      full = true;
      override setItem(key: string, value: string) {
        if (this.full) throw new Error('QuotaExceededError');
        super.setItem(key, value);
      }
    }
    const storage = new FullStorage();
    installLocalStorage({ value: storage });
    expect(writeAndReadBack()).toEqual(KEPT);

    storage.full = false;
    new SaveManager().update((cur) => ({ ...cur, moorMomentsLifetime: 2 }));
    expect(JSON.parse(storage.getItem('whs_meta_save') ?? '{}')).toMatchObject({ totalKills: 77, moorMomentsLifetime: 2 });
  });

  it('reset() forgets a write that never reached the disk', () => {
    installLocalStorage({ get() { throw new Error('SecurityError'); } });
    writeAndReadBack();
    new SaveManager().reset();
    expect(new SaveManager().load().totalKills).toBe(0);
  });
});
