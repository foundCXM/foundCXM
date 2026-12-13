import { PushThroughGame } from './game';

function boot(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  if (!canvas) {
    throw new Error('Missing #game-canvas element');
  }

  const game = new PushThroughGame(canvas);
  window.game = game.createHandle();

  let lastTime = performance.now();
  const loop = (now: number): void => {
    const dt = (now - lastTime) / 1000;
    lastTime = now;
    game.step(dt);
    game.render();
    requestAnimationFrame(loop);
  };

  game.render();
  requestAnimationFrame(loop);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
