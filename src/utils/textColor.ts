import type * as Phaser from 'phaser';

/**
 * Phaser writes a text again, and sends it to the graphics card again, each
 * time its colour is set, even to the colour it has. Code that runs every
 * frame sets it through here.
 */
export function setTextColor(text: Phaser.GameObjects.Text, color: string): void {
  if (text.style?.color !== color) text.setColor(color);
}
