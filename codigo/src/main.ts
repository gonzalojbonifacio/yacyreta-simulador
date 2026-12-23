import './ui/estilos.css';
import { App } from './app';

const raiz = document.getElementById('app')!;
try {
  const app = new App(raiz);
  // Acceso para inspección y pruebas desde la consola.
  Object.assign(window, { yacyreta: app });
} catch (e) {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'sin-3d';
  p.textContent = 'Este navegador no pudo abrir la vista 3D. Probá con Chrome, Edge o Firefox actualizados y la aceleración por hardware activada.';
  raiz.replaceChildren(p);
}
