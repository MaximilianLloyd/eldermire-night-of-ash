import './style.css';
import { preloadHeroModels } from './game/modelLoader';
import { GameEngine } from './game/GameEngine';

async function boot(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) {
    throw new Error('Missing #game-canvas or #ui-root elements');
  }

  // Preload all Sculta-sculpted PS1/PS2 .glb hero models before constructing world & knight
  await preloadHeroModels();

  const engine = new GameEngine(canvas, uiRoot);
  await engine.initPhysics();
  (window as unknown as { __ELDERMIRE__?: GameEngine }).__ELDERMIRE__ = engine;
}

boot().catch((err) => {
  console.error('[ELDERMIRE] Boot failed:', err);
});
