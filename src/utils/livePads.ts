import * as Phaser from 'phaser';

/**
 * Phaser keeps a gamepad after it is unplugged: `pad1` stays the first one ever
 * seen, `connected` can stay true, and the stick keeps its last position. The
 * haggis then runs on with nobody steering, and a pad in another slot is never
 * read. Here `pad1` is the first gamepad that the browser reports now.
 */
export function installLivePads(): void {
  const { Gamepad, GamepadPlugin } = Phaser.Input.Gamepad;
  Object.defineProperty(Gamepad.prototype, 'connected', {
    configurable: true,
    get(this: Phaser.Input.Gamepad.Gamepad) {
      return navigator.getGamepads()[this.index]?.connected === true;
    },
  });
  Object.defineProperty(GamepadPlugin.prototype, 'pad1', {
    configurable: true,
    get(this: Phaser.Input.Gamepad.GamepadPlugin) {
      return this.gamepads.find((pad) => pad?.connected);
    },
  });
}
