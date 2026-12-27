import '@fontsource/press-start-2p/latin-400.css';
import './ui/style.css';
import { MinigameEngine } from './engine/engine';
import { registry } from './engine/registry';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app root element');

const engine = new MinigameEngine(root, registry);

if (import.meta.env.DEV) {
  window.__minigameDebug = engine.debug;
}

if (import.meta.hot) {
  import.meta.hot.dispose(() => engine.destroy());
}
