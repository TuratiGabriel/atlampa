// Cuadro fijo 16:9 (Gabriel, 2026-12-07): el juego siempre tiene la misma forma; si la ventana es de otra proporción
// quedan barras negras. Todo (render, HUD, video, franjas de cine, pantallas de carga) vive dentro de #marco: su
// transform hace que los hijos con position:fixed se coloquen respecto al marco y no a la ventana.
// Pantalla completa a elección: tecla F (Esc la quita, como siempre en el navegador).
export const ASPECTO = 16 / 9;

const marco = document.getElementById('marco') || (() => {
  const d = document.createElement('div'); d.id = 'marco'; document.body.appendChild(d); return d;
})();
Object.assign(marco.style, { position: 'fixed', overflow: 'hidden', background: '#000', transform: 'translateZ(0)' });

export const caja = { w: 16, h: 9 };
function ajusta() {
  const W = innerWidth, H = innerHeight;
  let w = W, h = Math.round(W / ASPECTO); if (h > H) { h = H; w = Math.round(H * ASPECTO); }
  caja.w = w; caja.h = h;
  Object.assign(marco.style, { left: ((W - w) >> 1) + 'px', top: ((H - h) >> 1) + 'px', width: w + 'px', height: h + 'px' });
}
ajusta(); addEventListener('resize', ajusta);

export const enMarco = (el) => marco.appendChild(el);

addEventListener('keydown', (e) => {
  if (e.code !== 'KeyF' || e.repeat) return;
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
});
