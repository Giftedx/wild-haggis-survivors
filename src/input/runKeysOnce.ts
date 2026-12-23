import type Phaser from 'phaser';

/**
 * Phaser runs a key event at once, but also keeps it until the end of the
 * frame, and each new event runs the kept ones again. In a slow frame one
 * press then counts twice. This drops the kept events before each new one.
 */
export function runKeysOnce(game: Phaser.Game): void {
  const drop = (): void => {
    const keyboard = game.input.keyboard as unknown as { queue: KeyboardEvent[] } | null;
    if (keyboard) keyboard.queue = [];
  };
  window.addEventListener('keydown', drop, true);
  window.addEventListener('keyup', drop, true);
}
