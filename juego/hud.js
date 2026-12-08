// HUD sin texto (regla v1): corona de estados del cuerpo + bandeja de medallas. Todo dibujado, nada escrito.
import { caja, enMarco } from './cuadro.js';
// Estados (0 bien … 1 mal): el arco se llena y se calienta de color; el glifo late cuando el estado es alto.
// Medallas: un hexágono por estrategia con su ícono; apagado hasta ganarla, luego dorado.

const ESTADOS = ['calorCorp', 'estres', 'atencion', 'fatiga', 'hambre', 'sueno', 'actividad'], NE = ESTADOS.length;
// color de cada estado: los normales van de BIEN (bajo) a MAL (alto); actividad física al revés, de gris a BIEN
const colEstado = (k, v) => k === 'actividad' ? mezcla([120, 130, 135], BIEN, v) : mezcla(BIEN, MAL, v);

// glifos en un cuadro de −1..1
const G = {
  calorCorp(c) { c.beginPath(); c.arc(0, 0, 0.38, 0, 6.283); c.fill(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; c.beginPath(); c.moveTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55); c.lineTo(Math.cos(a) * 0.82, Math.sin(a) * 0.82); c.stroke(); } },
  estres(c) { c.beginPath(); c.moveTo(0, 0.7); c.bezierCurveTo(-0.95, 0.05, -0.75, -0.75, 0, -0.32); c.bezierCurveTo(0.75, -0.75, 0.95, 0.05, 0, 0.7); c.fill(); },
  atencion(c) { c.beginPath(); c.moveTo(-0.85, 0); c.quadraticCurveTo(0, -0.75, 0.85, 0); c.quadraticCurveTo(0, 0.75, -0.85, 0); c.stroke(); c.beginPath(); c.arc(0, 0, 0.26, 0, 6.283); c.fill(); },
  fatiga(c) { c.beginPath(); c.arc(-0.05, -0.62, 0.16, 0, 6.283); c.fill(); c.beginPath(); c.moveTo(-0.05, -0.42); c.lineTo(0.05, 0.1); c.lineTo(-0.35, 0.75); c.moveTo(0.05, 0.1); c.lineTo(0.4, 0.75); c.moveTo(-0.45, -0.15); c.lineTo(0.0, -0.3); c.lineTo(0.45, -0.05); c.stroke(); },
  hambre(c) { c.beginPath(); c.moveTo(-0.8, -0.05); c.lineTo(0.8, -0.05); c.quadraticCurveTo(0.75, 0.65, 0, 0.65); c.quadraticCurveTo(-0.75, 0.65, -0.8, -0.05); c.fill(); for (const x of [-0.3, 0, 0.3]) { c.beginPath(); c.moveTo(x, -0.25); c.quadraticCurveTo(x + 0.15, -0.45, x, -0.65); c.stroke(); } },
  sueno(c) { c.beginPath(); c.arc(0, 0, 0.62, 0.9, 5.4); c.arc(0.28, -0.18, 0.5, 4.7, 1.4, true); c.fill(); },
  // actividad física: corredor inclinado con líneas de velocidad (distinto del caminante de fatiga)
  actividad(c) { c.beginPath(); c.arc(0.3, -0.62, 0.15, 0, 6.283); c.fill(); c.beginPath(); c.moveTo(0.2, -0.44); c.lineTo(-0.08, 0.05); c.lineTo(0.35, 0.3); c.lineTo(0.28, 0.72); c.moveTo(-0.08, 0.05); c.lineTo(-0.32, 0.45); c.lineTo(-0.7, 0.4); c.moveTo(0.14, -0.32); c.lineTo(0.5, -0.12); c.moveTo(0.14, -0.32); c.lineTo(-0.22, -0.36); c.lineTo(-0.34, -0.06); c.moveTo(-0.92, -0.42); c.lineTo(-0.58, -0.42); c.moveTo(-0.98, -0.16); c.lineTo(-0.62, -0.16); c.stroke(); },
};
// íconos de estrategia (mismos ids que neuro.js)
const bici = (c) => { c.lineWidth = 0.1; for (const x of [-0.45, 0.45]) { c.beginPath(); c.arc(x, 0.3, 0.3, 0, 6.283); c.stroke(); } c.beginPath(); c.moveTo(-0.45, 0.3); c.lineTo(-0.1, -0.2); c.lineTo(0.3, -0.2); c.lineTo(0.45, 0.3); c.moveTo(-0.1, -0.2); c.lineTo(0.05, 0.3); c.lineTo(0.3, -0.2); c.moveTo(-0.2, -0.38); c.lineTo(0.02, -0.38); c.moveTo(0.3, -0.2); c.lineTo(0.25, -0.45); c.stroke(); };
const I = {
  // elevador: cabina con flechas arriba y abajo
  elevador(c) { c.beginPath(); c.roundRect(-0.6, -0.8, 1.2, 1.6, 0.12); c.stroke(); c.beginPath(); c.moveTo(0, -0.6); c.lineTo(0.32, -0.15); c.lineTo(-0.32, -0.15); c.closePath(); c.fill(); c.beginPath(); c.moveTo(0, 0.6); c.lineTo(0.32, 0.15); c.lineTo(-0.32, 0.15); c.closePath(); c.fill(); },
  'sombra-arbolada'(c) { c.beginPath(); c.arc(0, -0.25, 0.5, 0, 6.283); c.fill(); c.fillRect(-0.07, 0.15, 0.14, 0.55); },
  'aro-sombra'(c) { c.lineWidth = 0.2; c.beginPath(); c.ellipse(0, -0.2, 0.7, 0.3, 0, 0, 6.283); c.stroke(); c.lineWidth = 0.1; for (const x of [-0.5, 0.5]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 0.7); c.stroke(); } },
  'planta-libre'(c) { c.fillRect(-0.7, -0.7, 1.4, 0.55); c.lineWidth = 0.12; for (const x of [-0.5, 0, 0.5]) { c.beginPath(); c.moveTo(x, -0.15); c.lineTo(x, 0.7); c.stroke(); } },
  laguna(c) { c.lineWidth = 0.14; for (const y of [-0.3, 0.05, 0.4]) { c.beginPath(); c.moveTo(-0.75, y); c.bezierCurveTo(-0.4, y - 0.25, -0.1, y + 0.25, 0.25, y); c.bezierCurveTo(0.45, y - 0.15, 0.6, y - 0.1, 0.75, y); c.stroke(); } },
  'jardin-restaurador'(c) { c.beginPath(); c.moveTo(0, 0.7); c.bezierCurveTo(-0.8, 0.2, -0.6, -0.6, 0.55, -0.7); c.bezierCurveTo(0.6, 0.0, 0.4, 0.5, 0, 0.7); c.fill(); },
  mercado(c) { c.beginPath(); c.moveTo(-0.8, -0.05); c.lineTo(-0.55, -0.6); c.lineTo(0.55, -0.6); c.lineTo(0.8, -0.05); c.fill(); c.fillRect(-0.6, 0.05, 1.2, 0.6); },
  'primeros-pasos'(c) { for (const [x, y, r] of [[-0.3, 0.25, 0.2], [0.3, -0.3, -0.2]]) { c.save(); c.translate(x, y); c.rotate(r); c.beginPath(); c.ellipse(0, 0, 0.17, 0.3, 0, 0, 6.283); c.fill(); for (let k = 0; k < 3; k++) { c.beginPath(); c.arc(-0.1 + k * 0.1, -0.4, 0.055, 0, 6.283); c.fill(); } c.restore(); } },
  banca(c) { c.fillRect(-0.75, -0.05, 1.5, 0.16); c.fillRect(-0.75, -0.45, 1.5, 0.12); c.fillRect(-0.65, 0.1, 0.12, 0.5); c.fillRect(0.53, 0.1, 0.12, 0.5); },
  comer(c) { c.beginPath(); c.arc(0, 0.2, 0.7, Math.PI, 0); c.closePath(); c.fill(); c.lineWidth = 0.1; for (const x of [-0.35, 0, 0.35]) { c.beginPath(); c.arc(x, -0.05, 0.12, Math.PI, 0); c.stroke(); } },
  'bici-llega'(c) { bici(c); }, 'bici-sale'(c) { bici(c); },
  'vuelta-aro'(c) { c.lineWidth = 0.12; c.beginPath(); c.ellipse(0, 0.1, 0.75, 0.42, 0, 0, 6.283); c.stroke(); c.beginPath(); c.arc(0.05, -0.55, 0.13, 0, 6.283); c.fill(); c.beginPath(); c.moveTo(0.05, -0.4); c.lineTo(-0.05, -0.05); c.lineTo(-0.3, 0.15); c.moveTo(-0.05, -0.05); c.lineTo(0.25, 0.1); c.moveTo(-0.3, -0.3); c.lineTo(0.02, -0.28); c.lineTo(0.3, -0.42); c.stroke(); },
  locales(c) { c.fillRect(-0.75, -0.6, 1.5, 0.22); c.fillRect(-0.75, -0.3, 0.12, 0.95); c.fillRect(0.63, -0.3, 0.12, 0.95); c.fillRect(-0.45, -0.18, 0.9, 0.45); c.fillRect(-0.15, 0.35, 0.3, 0.3); },
  horticultura(c) { c.fillRect(-0.75, 0.35, 1.5, 0.3); for (const x of [-0.45, 0, 0.45]) { c.beginPath(); c.moveTo(x, 0.35); c.quadraticCurveTo(x - 0.3, 0.0, x - 0.05, -0.35); c.quadraticCurveTo(x + 0.25, -0.05, x, 0.35); c.fill(); } },
  despensa(c) { c.beginPath(); c.moveTo(-0.6, -0.25); c.lineTo(0.6, -0.25); c.lineTo(0.5, 0.7); c.lineTo(-0.5, 0.7); c.closePath(); c.fill(); c.lineWidth = 0.1; c.beginPath(); c.arc(0, -0.25, 0.3, Math.PI, 0); c.stroke(); },
  buenavista(c) { c.beginPath(); c.roundRect(-0.5, -0.7, 1, 1.15, 0.25); c.fill(); c.globalCompositeOperation = 'destination-out'; c.fillRect(-0.35, -0.5, 0.7, 0.35); c.beginPath(); c.arc(-0.22, 0.2, 0.09, 0, 6.283); c.arc(0.22, 0.2, 0.09, 0, 6.283); c.fill(); c.globalCompositeOperation = 'source-over'; c.lineWidth = 0.1; c.beginPath(); c.moveTo(-0.35, 0.45); c.lineTo(-0.6, 0.75); c.moveTo(0.35, 0.45); c.lineTo(0.6, 0.75); c.stroke(); },
  oficina(c) { c.fillRect(-0.75, -0.3, 1.5, 0.95); c.lineWidth = 0.13; c.strokeRect(-0.28, -0.6, 0.56, 0.3); },
  cultura(c) { c.fillRect(-0.75, -0.7, 1.5, 0.18); c.fillRect(-0.75, 0.55, 1.5, 0.15); for (const x of [-0.5, -0.17, 0.17, 0.5]) c.fillRect(x - 0.07, -0.5, 0.14, 1.05); },
  ocio(c) { c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k / 10 * 6.283, r = k % 2 ? 0.32 : 0.75; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); },
  'depa-fresco'(c) { c.fillRect(-0.75, 0.05, 1.5, 0.35); c.fillRect(-0.75, -0.3, 0.35, 0.35); c.fillRect(-0.8, 0.4, 0.1, 0.3); c.fillRect(0.7, 0.4, 0.1, 0.3); },
};

// categorías de medalla
const C = {
  'espacio-publico'(c) { for (const x of [-0.38, 0.38]) { c.beginPath(); c.arc(x, -0.4, 0.17, 0, 6.283); c.fill(); c.beginPath(); c.moveTo(x - 0.25, 0.65); c.lineTo(x - 0.2, -0.12); c.lineTo(x + 0.2, -0.12); c.lineTo(x + 0.25, 0.65); c.fill(); } c.fillRect(-0.85, 0.66, 1.7, 0.1); },
  paisajismo: I['jardin-restaurador'],
  bioclimatica(c) { c.beginPath(); c.arc(0, -0.05, 0.38, Math.PI, 0); c.fill(); c.lineWidth = 0.12; for (let k = 0; k < 5; k++) { const a = Math.PI + (k + 0.5) / 5 * Math.PI; c.beginPath(); c.moveTo(Math.cos(a) * 0.5, -0.05 + Math.sin(a) * 0.5); c.lineTo(Math.cos(a) * 0.72, -0.05 + Math.sin(a) * 0.72); c.stroke(); } for (const y of [0.22, 0.48]) { c.beginPath(); c.moveTo(-0.7, y); c.bezierCurveTo(-0.35, y - 0.15, -0.1, y + 0.15, 0.2, y); c.bezierCurveTo(0.4, y - 0.12, 0.55, y - 0.06, 0.7, y); c.stroke(); } },
  funciones: I.mercado,
  'arte-cultura': I.cultura,
  conectividad: bici,
  ocio: I.ocio,
};
// historias (pantalla de inicio, sin texto)
const H = {
  residente(c) { c.beginPath(); c.moveTo(-0.7, -0.05); c.lineTo(0, -0.7); c.lineTo(0.7, -0.05); c.lineTo(0.55, -0.05); c.lineTo(0.55, 0.7); c.lineTo(-0.55, 0.7); c.lineTo(-0.55, -0.05); c.closePath(); c.fill(); c.globalCompositeOperation = 'destination-out'; c.fillRect(-0.15, 0.25, 0.3, 0.45); c.globalCompositeOperation = 'source-over'; },
  oficinista(c) { c.fillRect(-0.75, -0.3, 1.5, 0.95); c.lineWidth = 0.13; c.strokeRect(-0.28, -0.6, 0.56, 0.3); c.globalCompositeOperation = 'destination-out'; c.fillRect(-0.75, 0.05, 1.5, 0.08); c.globalCompositeOperation = 'source-over'; },
  deportista(c) { I['vuelta-aro'](c); },
  tercera(c) { c.setLineDash([0.18, 0.14]); c.lineWidth = 0.1; c.beginPath(); c.arc(0, -0.3, 0.26, 0, 6.283); c.stroke(); c.beginPath(); c.moveTo(-0.55, 0.7); c.quadraticCurveTo(-0.5, 0.05, 0, 0.05); c.quadraticCurveTo(0.5, 0.05, 0.55, 0.7); c.stroke(); c.setLineDash([]); },
};
const candado = (c) => { c.lineWidth = 0.14; c.beginPath(); c.arc(0, -0.15, 0.28, Math.PI, 0); c.stroke(); c.fillRect(-0.4, -0.15, 0.8, 0.62); };
// humor: rojo → amarillo → verde
const HUMOR = [[235, 70, 55], [250, 205, 60], [110, 210, 120]];
const humorCol = (h) => (h < 0.5 ? mezcla(HUMOR[0], HUMOR[1], h * 2) : mezcla(HUMOR[1], HUMOR[2], (h - 0.5) * 2));
const mezcla = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const BIEN = [150, 225, 200], MAL = [255, 120, 70];

// dibuja un glifo del HUD (estado, logro, categoría o historia) en un contexto ya escalado a ±1
export function glifo(g, id) { const f = G[id] || I[id] || C[id] || H[id]; f && f(g); }

export class Hud {
  constructor(estrategias, categorias) {
    this.est = estrategias.map((s) => s.id);
    this.cats = categorias; this.catDe = Object.fromEntries(estrategias.map((s) => [s.id, s.cat]));
    this.flotan = []; this.parpado = 0; this.indica = null; this.humor = 0;
    const c = document.createElement('canvas');
    Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '10' });
    enMarco(c); this.c = c; this.g = c.getContext('2d');
    this.brillo = {}; this.t = 0; this.visible = 1;
    const ajusta = () => { const d = Math.min(2, devicePixelRatio || 1); c.width = caja.w * d; c.height = caja.h * d; this.d = d; };
    ajusta(); addEventListener('resize', ajusta);
  }

  usa(ids) { this.est = ids; } // logros de la historia en curso
  gana(id) { this.brillo[this.catDe[id] || id] = 1; }
  // «+tranquilidad» y similares, sin letras: un + y el glifo del estado suben desde la corona
  flota(glifo, col = [150, 225, 200]) { this.flotan.push({ glifo, col, t: 0 }); }

  // cierre: sobre negro, las medallas en anillo alrededor de la corona en calma; aparecen una por una
  final(dt, e, medallas) {
    this.tf = (this.tf || 0) + dt;
    const g = this.g, W = this.c.width, H = this.c.height, u = Math.min(W, H) / 22, cx = W / 2, cy = H / 2;
    g.clearRect(0, 0, W, H);
    const n = this.est.length, R = u * 5.2;
    this.est.forEach((id, i) => {
      const ap = Math.min(1, Math.max(0, this.tf - 0.6 * i) / 1.2), ok = medallas.has(id);
      if (ap <= 0) return;
      const a = -Math.PI / 2 + i / n * 6.283, x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R, s = u * 1.05 * (0.6 + 0.4 * ap);
      g.save(); g.globalAlpha = ap; g.translate(x, y);
      g.beginPath(); for (let q = 0; q < 6; q++) { const b = q / 6 * 6.283 + Math.PI / 6; g.lineTo(Math.cos(b) * s, Math.sin(b) * s); } g.closePath();
      g.fillStyle = ok ? 'rgba(240,182,42,0.95)' : 'rgba(255,255,255,0.08)'; g.fill();
      g.strokeStyle = ok ? 'rgba(255,236,170,1)' : 'rgba(255,255,255,0.3)'; g.lineWidth = u * 0.07; g.stroke();
      g.scale(s * 0.62, s * 0.62); g.fillStyle = g.strokeStyle = ok ? 'rgba(60,35,5,0.9)' : 'rgba(255,255,255,0.35)'; g.lineWidth = 0.12; g.lineCap = 'round';
      I[id] && I[id](g); g.restore();
    });
    // corona en el centro, ya en calma
    const k = Math.min(1, Math.max(0, this.tf - 0.6 * n) / 1.5);
    g.save(); g.globalAlpha = k;
    ESTADOS.forEach((st, i) => {
      const v = Math.max(0, Math.min(1, e[st] || 0)), a0 = -Math.PI / 2 + i / NE * 6.283 + 0.09, a1 = a0 + 6.283 / NE - 0.18, col = colEstado(st, v);
      g.strokeStyle = `rgb(${col})`; g.lineWidth = u * 0.3; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, u * 2.2, a0, a0 + (a1 - a0) * Math.max(0.04, v)); g.stroke();
      const am = (a0 + a1) / 2; g.save(); g.translate(cx + Math.cos(am) * u * 1.3, cy + Math.sin(am) * u * 1.3); g.scale(u * 0.42, u * 0.42);
      g.fillStyle = g.strokeStyle = `rgba(${col},0.95)`; g.lineWidth = 0.16; G[st](g); g.restore();
    });
    const lat = 0.5 + 0.5 * Math.sin(this.tf * 6.283 * 0.9);
    g.fillStyle = `rgba(${BIEN},0.9)`; g.beginPath(); g.arc(cx, cy, u * (0.25 + 0.05 * lat), 0, 6.283); g.fill();
    g.restore();
  }

  // inicio: tres historias; las cerradas llevan candado y tiemblan si se eligen
  menu(dt, sel, abiertas, lista) {
    this.t += dt;
    const g = this.g, W = this.c.width, H2 = this.c.height, u = Math.min(W, H2) / 22;
    g.clearRect(0, 0, W, H2);
    lista.forEach((id, i) => {
      const abierta = abiertas.includes(id), on = i === sel, x = W / 2 + (i - 1) * u * 6, y = H2 / 2;
      const p = 0.5 + 0.5 * Math.sin(this.t * 4), tiem = on && this.tiembla > 0 ? Math.sin(this.t * 60) * u * 0.2 * this.tiembla : 0;
      const s = u * (on ? 2.4 + 0.1 * p : 2.0);
      g.save(); g.translate(x + tiem, y);
      g.fillStyle = abierta ? (on ? 'rgba(240,182,42,0.95)' : 'rgba(255,255,255,0.14)') : 'rgba(255,255,255,0.05)';
      g.beginPath(); g.roundRect(-s, -s, 2 * s, 2 * s, s * 0.22); g.fill();
      g.strokeStyle = on ? 'rgba(255,236,170,1)' : 'rgba(255,255,255,0.3)'; g.lineWidth = u * (on ? 0.12 : 0.06); g.stroke();
      g.save(); g.scale(s * 0.6, s * 0.6); g.fillStyle = g.strokeStyle = abierta ? (on ? 'rgba(60,35,5,0.95)' : 'rgba(255,255,255,0.85)') : 'rgba(255,255,255,0.25)'; g.lineCap = 'round'; H[id](g); g.restore();
      if (!abierta) { g.translate(s * 0.62, s * 0.62); g.scale(u * 0.55, u * 0.55); g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.7)'; candado(g); }
      g.restore();
    });
    if (this.tiembla > 0) this.tiembla = Math.max(0, this.tiembla - dt * 2.5);
  }

  dibuja(dt, e, medallas, quieto, fin) {
    this.t += dt;
    if (fin) return this.final(dt, e, medallas);
    // se desvanece mientras se camina; vuelve al detenerse (no estorba la vista)
    this.visible += ((quieto === null ? 0 : quieto ? 1 : 0.35) - this.visible) * Math.min(1, dt * 2); // null: oculto (cine)
    const g = this.g, d = this.d, W = this.c.width, H = this.c.height, u = Math.min(W, H) / 22;
    g.clearRect(0, 0, W, H);
    // corona de estados: abajo a la izquierda
    const cx = u * 2.6, cy = H - u * 2.6, R = u * 1.75;
    g.save(); g.globalAlpha = this.visible;
    g.fillStyle = 'rgba(10,14,16,0.28)'; g.beginPath(); g.arc(cx, cy, R + u * 0.62, 0, 6.283); g.fill();
    ESTADOS.forEach((k, i) => {
      const v = Math.max(0, Math.min(1, e[k] || 0)), a0 = -Math.PI / 2 + i / NE * 6.283 + 0.09, a1 = a0 + 6.283 / NE - 0.18;
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = u * 0.22; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
      const col = colEstado(k, v); g.strokeStyle = `rgb(${col})`; g.lineWidth = u * 0.24;
      g.beginPath(); g.arc(cx, cy, R, a0, a0 + (a1 - a0) * Math.max(0.04, v)); g.stroke();
      // glifo
      const am = (a0 + a1) / 2, gx = cx + Math.cos(am) * (R - u * 0.85), gy = cy + Math.sin(am) * (R - u * 0.85);
      const late = v > 0.65 && k !== 'actividad' ? 1 + 0.12 * Math.sin(this.t * (6 + v * 6)) : 1;
      g.save(); g.translate(gx, gy); g.scale(u * 0.36 * late, u * 0.36 * late);
      g.fillStyle = g.strokeStyle = `rgba(${col},${0.55 + 0.45 * v})`; g.lineWidth = 0.16; g.lineCap = 'round'; g.lineJoin = 'round';
      G[k](g); g.restore();
    });
    // centro: punto que respira al ritmo del estrés
    // centro: el humor (rojo → amarillo → verde) late al ritmo del estrés
    const lat = 0.5 + 0.5 * Math.sin(this.t * 6.283 * (1 + 0.9 * (e.estres || 0)));
    const hc = humorCol(this.humor);
    g.fillStyle = `rgba(${hc},0.25)`; g.beginPath(); g.arc(cx, cy, u * (0.62 + 0.05 * lat), 0, 6.283); g.fill();
    g.fillStyle = `rgba(${hc},0.95)`; g.beginPath(); g.arc(cx, cy, u * (0.38 + 0.05 * lat), 0, 6.283); g.fill();
    g.restore();
    // lo que sube desde la corona: + y glifo
    this.flotan = this.flotan.filter((f) => (f.t += dt) < 2.6);
    for (const f of this.flotan) {
      const a = Math.min(1, f.t * 3) * Math.min(1, (2.6 - f.t) / 0.8), y = cy - R - u * (0.6 + f.t * 1.3), x = cx + u * 0.4;
      g.save(); g.globalAlpha = a; g.translate(x, y); g.fillStyle = g.strokeStyle = `rgb(${f.col})`; g.lineCap = 'round';
      g.lineWidth = u * 0.16; g.beginPath(); g.moveTo(-u * 0.95, 0); g.lineTo(-u * 0.35, 0); g.moveTo(-u * 0.65, -u * 0.3); g.lineTo(-u * 0.65, u * 0.3); g.stroke();
      g.scale(u * 0.5, u * 0.5); g.lineWidth = 0.16; (G[f.glifo] || C[f.glifo] || I[f.glifo])(g); g.restore();
    }
    // indicación de acción posible (sentarse, comprar): ícono con un anillo de botón que late
    if (this.indica) {
      const x = W / 2, y = H * 0.68, p = 0.5 + 0.5 * Math.sin(this.t * 5);
      g.save(); g.fillStyle = 'rgba(10,14,16,0.45)'; g.beginPath(); g.arc(x, y, u * 0.85, 0, 6.283); g.fill();
      g.strokeStyle = `rgba(255,255,255,${0.5 + 0.4 * p})`; g.lineWidth = u * 0.08; g.beginPath(); g.arc(x, y, u * (0.85 + 0.12 * p), 0, 6.283); g.stroke();
      g.translate(x, y); g.scale(u * 0.5, u * 0.5); g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.95)'; g.lineWidth = 0.12; I[this.indica](g); g.restore();
    }
    // elevador abierto: una columna de pisos (abajo = planta baja); hueco = donde estás, relleno = a donde vas
    if (this.elevador) {
      const { n, k, sel } = this.elevador, paso = Math.min(u * 0.9, H * 0.6 / n), x = W / 2, y0 = H / 2 + paso * (n - 1) / 2;
      g.save(); g.fillStyle = 'rgba(10,14,16,0.5)'; g.beginPath(); g.roundRect(x - u * 0.9, y0 - paso * (n - 1) - u * 1.3, u * 1.8, paso * (n - 1) + u * 2.6, u * 0.5); g.fill();
      for (let i = 0; i < n; i++) {
        const y = y0 - i * paso, on = i === sel;
        g.fillStyle = on ? 'rgba(127,231,255,1)' : 'rgba(255,255,255,0.25)'; g.beginPath(); g.arc(x, y, u * (on ? 0.3 : 0.17), 0, 6.283); g.fill();
        if (i === k) { g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = u * 0.07; g.beginPath(); g.arc(x, y, u * 0.42, 0, 6.283); g.stroke(); }
      }
      const p = 0.5 + 0.5 * Math.sin(this.t * 5); g.fillStyle = `rgba(127,231,255,${0.5 + 0.5 * p})`;
      for (const [yy, d] of [[y0 - paso * (n - 1) - u * 0.85, -1], [y0 + u * 0.85, 1]]) { g.beginPath(); g.moveTo(x, yy + d * u * 0.3); g.lineTo(x + u * 0.3, yy - d * u * 0.05); g.lineTo(x - u * 0.3, yy - d * u * 0.05); g.closePath(); g.fill(); }
      g.restore();
    }
    // fecha sin texto, arriba a la izquierda: 12 puntos = meses (el del juego encendido) y arco del día con el sol
    if (this.fecha) {
      const fx = u * 1.9, fy = u * 1.9, fr = u * 1.15, [mes, hora] = this.fecha;
      g.save(); g.globalAlpha = Math.min(1, this.visible * 1.6);
      g.fillStyle = 'rgba(10,14,16,0.28)'; g.beginPath(); g.arc(fx, fy, fr + u * 0.45, 0, 6.283); g.fill();
      for (let k = 0; k < 12; k++) {
        const a = -Math.PI / 2 + k / 12 * 6.283, on = k === mes - 1;
        g.fillStyle = on ? 'rgb(255,150,70)' : 'rgba(255,255,255,0.35)';
        g.beginPath(); g.arc(fx + Math.cos(a) * fr, fy + Math.sin(a) * fr, u * (on ? 0.16 : 0.08), 0, 6.283); g.fill();
      }
      // arco del día de 6 a 20 h y el sol en su hora
      g.strokeStyle = 'rgba(255,255,255,0.4)'; g.lineWidth = u * 0.06; g.beginPath(); g.arc(fx, fy + u * 0.25, u * 0.62, Math.PI, 0); g.stroke();
      const t = Math.min(1, Math.max(0, (hora - 6) / 14)), as = Math.PI + t * Math.PI;
      g.fillStyle = 'rgb(255,190,80)'; g.beginPath(); g.arc(fx + Math.cos(as) * u * 0.62, fy + u * 0.25 + Math.sin(as) * u * 0.62, u * 0.17, 0, 6.283); g.fill();
      g.restore();
    }
    // bandeja de medallas por categoría: arriba a la derecha; el hexágono se llena de oro con cada logro de su categoría
    const n = this.cats.length, s = u * 0.6;
    this.cats.forEach((cat, i) => {
      const x = W - u * 1.3 - (n - 1 - i) * s * 2.2, y = u * 1.3, b = this.brillo[cat] || 0;
      const tot = this.est.filter((id) => this.catDe[id] === cat).length, gan = this.est.filter((id) => this.catDe[id] === cat && medallas.has(id)).length, f = tot ? gan / tot : 0;
      if (b > 0) this.brillo[cat] = Math.max(0, b - dt / 4);
      const k = 1 + b * 0.6 * Math.sin(Math.min(1, b) * Math.PI);
      const hex = () => { g.beginPath(); for (let q = 0; q < 6; q++) { const a = q / 6 * 6.283 + Math.PI / 6; g.lineTo(Math.cos(a) * s, Math.sin(a) * s); } g.closePath(); };
      g.save(); g.globalAlpha = Math.min(1, this.visible * 1.6); g.translate(x, y); g.scale(k, k);
      hex(); g.fillStyle = 'rgba(10,14,16,0.35)'; g.fill();
      if (f > 0) { g.save(); hex(); g.clip(); g.fillStyle = 'rgba(240,182,42,0.95)'; g.fillRect(-s, s - 2 * s * f, 2 * s, 2 * s * f); g.restore(); }
      hex(); g.strokeStyle = gan ? 'rgba(255,236,170,1)' : 'rgba(255,255,255,0.35)'; g.lineWidth = u * 0.06; g.stroke();
      if (b > 0) { g.strokeStyle = `rgba(255,220,120,${b})`; g.lineWidth = u * 0.12 * b; g.beginPath(); g.arc(0, 0, s * (1.2 + (1 - b) * 1.5), 0, 6.283); g.stroke(); }
      for (let q = 0; q < tot; q++) { g.fillStyle = q < gan ? 'rgba(255,220,120,1)' : 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc((q - (tot - 1) / 2) * u * 0.26, s + u * 0.32, u * 0.07, 0, 6.283); g.fill(); }
      g.scale(s * 0.62, s * 0.62);
      g.fillStyle = g.strokeStyle = f >= 0.5 ? 'rgba(60,35,5,0.9)' : 'rgba(255,255,255,0.6)'; g.lineWidth = 0.12; g.lineCap = 'round';
      C[cat](g);
      g.restore();
    });
    // parpadeo: párpados negros que cierran desde arriba y abajo
    if (this.parpado > 0.01) {
      const p = Math.min(1, this.parpado), h = H * 0.52 * p;
      g.fillStyle = '#050403';
      g.beginPath(); g.moveTo(0, 0); g.lineTo(W, 0); g.lineTo(W, h * 0.85); g.quadraticCurveTo(W / 2, h * 1.25, 0, h * 0.85); g.fill();
      g.beginPath(); g.moveTo(0, H); g.lineTo(W, H); g.lineTo(W, H - h * 0.85); g.quadraticCurveTo(W / 2, H - h * 1.2, 0, H - h * 0.85); g.fill();
    }
  }
}
