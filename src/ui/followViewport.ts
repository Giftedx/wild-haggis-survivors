import type Phaser from 'phaser';
import { onViewportResize } from './onViewportResize';

/** Screens that only show saved state, so starting them again loses nothing. */
const REBUILT_BY_RESTART = [
  'MainMenu', 'Menu', 'Croft', 'Curse', 'Shop', 'MetaShop', 'Settings', 'SettingsInput',
  'Chronicle', 'Deeds', 'Almanac', 'GameOver', 'ActIntermission', 'CairnBoonPicker',
];

/** Keeps the canvas, and whichever menu is open, at the size of the window. */
export function followViewport(game: Phaser.Game): void {
  // On a turned phone Phaser can measure the new size only after it has
  // resized the canvas to the old one, and then sees nothing left to do.
  let tried = '';
  game.events.on('prestep', () => {
    const { parentSize, gameSize } = game.scale;
    if (parentSize.width === gameSize.width && parentSize.height === gameSize.height) {
      tried = '';
      return;
    }
    const size = `${parentSize.width}x${parentSize.height}`;
    if (size === tried || !(parentSize.width > 0 && parentSize.height > 0)) return;
    tried = size;
    game.scale.refresh();
  });

  const onResize = (): void => {
    game.scale.refresh();
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onResize);
    game.events.once('destroy', () => window.removeEventListener('resize', onResize));
  }

  const watched = new WeakSet<Phaser.Scene>();
  game.events.on('prestep', () => {
    for (const scene of game.scene.getScenes(true)) {
      if (watched.has(scene) || !REBUILT_BY_RESTART.includes(scene.sys.settings.key)) continue;
      watched.add(scene);
      onViewportResize(scene, () => scene.scene.restart());
      scene.events.once('shutdown', () => watched.delete(scene));
    }
  });
}
