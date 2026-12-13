// Entry point: kept tiny so the page paints immediately; the 3D engine loads as a separate chunk.
import './styles/main.css';
import { initTooltips } from './app/ui/tooltip';
import { $ } from './app/ui/dom';

initTooltips();

const showError = (message: string) => {
  const f = $('fallback');
  f.style.display = 'block';
  f.textContent = 'No se pudo iniciar el visor 3D: ' + message;
};
window.addEventListener('error', (e) => showError(e.message || 'comprueba la conexión y abre la página en Chrome o Safari.'));

import('./app/viewer/viewer')
  .then(({ Viewer }) => {
    const viewer = new Viewer();
    window.__viewer = viewer; // handy for debugging in the console
    return viewer.start();
  })
  .catch((e) => showError(e.message));
