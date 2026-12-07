// HUD sin texto (regla v1): corona de estados del cuerpo + bandeja de medallas. Todo dibujado, nada escrito.
// Estados (0 bien … 1 mal): el arco se llena y se calienta de color; el glifo late cuando el estado es alto.
// Medallas: un hexágono por estrategia con su ícono; apagado hasta ganarla, luego dorado.

const ESTADOS = ['calorCorp', 'estres', 'atencion', 'fatiga', 'hambre', 'sueno'];

// glifos en un cuadro de −1..1
const G = {
  calorCorp(c) { c.beginPath(); c.arc(0, 0, 0.38, 0, 6.283); c.fill(); for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283; c.beginPath(); c.moveTo(Math.cos(a) * 0.55, Math.sin(a) * 0.55); c.lineTo(Math.cos(a) * 0.82, Math.sin(a) * 0.82); c.stroke(); } },
  estres(c) { c.beginPath(); c.moveTo(0, 0.7); c.bezierCurveTo(-0.95, 0.05, -0.75, -0.75, 0, -0.32); c.bezierCurveTo(0.75, -0.75, 0.95, 0.05, 0, 0.7); c.fill(); },
  atencion(c) { c.beginPath(); c.moveTo(-0.85, 0); c.quadraticCurveTo(0, -0.75, 0.85, 0); c.quadraticCurveTo(0, 0.75, -0.85, 0); c.stroke(); c.beginPath(); c.arc(0, 0, 0.26, 0, 6.283); c.fill(); },
  fatiga(c) { c.beginPath(); c.arc(-0.05, -0.62, 0.16, 0, 6.283); c.fill(); c.beginPath(); c.moveTo(-0.05, -0.42); c.lineTo(0.05, 0.1); c.lineTo(-0.35, 0.75); c.moveTo(0.05, 0.1); c.lineTo(0.4, 0.75); c.moveTo(-0.45, -0.15); c.lineTo(0.0, -0.3); c.lineTo(0.45, -0.05); c.stroke(); },
  hambre(c) { c.beginPath(); c.moveTo(-0.8, -0.05); c.lineTo(0.8, -0.05); c.quadraticCurveTo(0.75, 0.65, 0, 0.65); c.quadraticCurveTo(-0.75, 0.65, -0.8, -0.05); c.fill(); for (const x of [-0.3, 0, 0.3]) { c.beginPath(); c.moveTo(x, -0.25); c.quadraticCurveTo(x + 0.15, -0.45, x, -0.65); c.stroke(); } },
  sueno(c) { c.beginPath(); c.arc(0, 0, 0.62, 0.9, 5.4); c.arc(0.28, -0.18, 0.5, 4.7, 1.4, true); c.fill(); },
};
// íconos de estrategia (mismos ids que neuro.js)
const I = {
  'sombra-arbolada'(c) { c.beginPath(); c.arc(0, -0.25, 0.5, 0, 6.283); c.fill(); c.fillRect(-0.07, 0.15, 0.14, 0.55); },
  'aro-sombra'(c) { c.lineWidth = 0.2; c.beginPath(); c.ellipse(0, -0.2, 0.7, 0.3, 0, 0, 6.283); c.stroke(); c.lineWidth = 0.1; for (const x of [-0.5, 0.5]) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, 0.7); c.stroke(); } },
  'planta-libre'(c) { c.fillRect(-0.7, -0.7, 1.4, 0.55); c.lineWidth = 0.12; for (const x of [-0.5, 0, 0.5]) { c.beginPath(); c.moveTo(x, -0.15); c.lineTo(x, 0.7); c.stroke(); } },
  laguna(c) { c.lineWidth = 0.14; for (const y of [-0.3, 0.05, 0.4]) { c.beginPath(); c.moveTo(-0.75, y); c.bezierCurveTo(-0.4, y - 0.25, -0.1, y + 0.25, 0.25, y); c.bezierCurveTo(0.45, y - 0.15, 0.6, y - 0.1, 0.75, y); c.stroke(); } },
  'jardin-restaurador'(c) { c.beginPath(); c.moveTo(0, 0.7); c.bezierCurveTo(-0.8, 0.2, -0.6, -0.6, 0.55, -0.7); c.bezierCurveTo(0.6, 0.0, 0.4, 0.5, 0, 0.7); c.fill(); },
  mercado(c) { c.beginPath(); c.moveTo(-0.8, -0.05); c.lineTo(-0.55, -0.6); c.lineTo(0.55, -0.6); c.lineTo(0.8, -0.05); c.fill(); c.fillRect(-0.6, 0.05, 1.2, 0.6); },
  'depa-fresco'(c) { c.fillRect(-0.75, 0.05, 1.5, 0.35); c.fillRect(-0.75, -0.3, 0.35, 0.35); c.fillRect(-0.8, 0.4, 0.1, 0.3); c.fillRect(0.7, 0.4, 0.1, 0.3); },
};

const mezcla = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
const BIEN = [150, 225, 200], MAL = [255, 120, 70];

export class Hud {
  constructor(estrategias) {
    this.est = estrategias.map((s) => s.id);
    const c = document.createElement('canvas');
    Object.assign(c.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', pointerEvents: 'none', zIndex: '10' });
    document.body.appendChild(c); this.c = c; this.g = c.getContext('2d');
    this.brillo = {}; this.t = 0; this.visible = 1;
    const ajusta = () => { const d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * d; c.height = innerHeight * d; this.d = d; };
    ajusta(); addEventListener('resize', ajusta);
  }

  gana(id) { this.brillo[id] = 1; }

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
      const v = Math.max(0, Math.min(1, e[st] || 0)), a0 = -Math.PI / 2 + i / 6 * 6.283 + 0.09, a1 = a0 + 6.283 / 6 - 0.18, col = mezcla(BIEN, MAL, v);
      g.strokeStyle = `rgb(${col})`; g.lineWidth = u * 0.3; g.lineCap = 'round'; g.beginPath(); g.arc(cx, cy, u * 2.2, a0, a0 + (a1 - a0) * Math.max(0.04, v)); g.stroke();
      const am = (a0 + a1) / 2; g.save(); g.translate(cx + Math.cos(am) * u * 1.3, cy + Math.sin(am) * u * 1.3); g.scale(u * 0.42, u * 0.42);
      g.fillStyle = g.strokeStyle = `rgba(${col},0.95)`; g.lineWidth = 0.16; G[st](g); g.restore();
    });
    const lat = 0.5 + 0.5 * Math.sin(this.tf * 6.283 * 0.9);
    g.fillStyle = `rgba(${BIEN},0.9)`; g.beginPath(); g.arc(cx, cy, u * (0.25 + 0.05 * lat), 0, 6.283); g.fill();
    g.restore();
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
      const v = Math.max(0, Math.min(1, e[k] || 0)), a0 = -Math.PI / 2 + i / 6 * 6.283 + 0.09, a1 = a0 + 6.283 / 6 - 0.18;
      g.lineCap = 'round';
      g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = u * 0.22; g.beginPath(); g.arc(cx, cy, R, a0, a1); g.stroke();
      const col = mezcla(BIEN, MAL, v); g.strokeStyle = `rgb(${col})`; g.lineWidth = u * 0.24;
      g.beginPath(); g.arc(cx, cy, R, a0, a0 + (a1 - a0) * Math.max(0.04, v)); g.stroke();
      // glifo
      const am = (a0 + a1) / 2, gx = cx + Math.cos(am) * (R - u * 0.85), gy = cy + Math.sin(am) * (R - u * 0.85);
      const late = v > 0.65 ? 1 + 0.12 * Math.sin(this.t * (6 + v * 6)) : 1;
      g.save(); g.translate(gx, gy); g.scale(u * 0.36 * late, u * 0.36 * late);
      g.fillStyle = g.strokeStyle = `rgba(${col},${0.55 + 0.45 * v})`; g.lineWidth = 0.16; g.lineCap = 'round'; g.lineJoin = 'round';
      G[k](g); g.restore();
    });
    // centro: punto que respira al ritmo del estrés
    const lat = 0.5 + 0.5 * Math.sin(this.t * 6.283 * (1 + 0.9 * (e.estres || 0)));
    g.fillStyle = `rgba(${mezcla(BIEN, MAL, e.estres || 0)},0.9)`; g.beginPath(); g.arc(cx, cy, u * (0.2 + 0.06 * lat), 0, 6.283); g.fill();
    g.restore();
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
    // bandeja de medallas: arriba a la derecha
    const n = this.est.length, s = u * 0.62;
    this.est.forEach((id, i) => {
      const x = W - u * 1.2 - (n - 1 - i) * s * 2.15, y = u * 1.2, b = this.brillo[id] || 0, ok = medallas.has(id);
      if (b > 0) this.brillo[id] = Math.max(0, b - dt / 4);
      const k = 1 + b * 0.6 * Math.sin(Math.min(1, b) * Math.PI);
      g.save(); g.globalAlpha = Math.min(1, this.visible * 1.6); g.translate(x, y); g.scale(k, k);
      g.beginPath(); for (let q = 0; q < 6; q++) { const a = q / 6 * 6.283 + Math.PI / 6; g.lineTo(Math.cos(a) * s, Math.sin(a) * s); } g.closePath();
      g.fillStyle = ok ? 'rgba(240,182,42,0.95)' : 'rgba(10,14,16,0.3)'; g.fill();
      g.strokeStyle = ok ? 'rgba(255,236,170,1)' : 'rgba(255,255,255,0.35)'; g.lineWidth = u * 0.06; g.stroke();
      if (b > 0) { g.strokeStyle = `rgba(255,220,120,${b})`; g.lineWidth = u * 0.12 * b; g.beginPath(); g.arc(0, 0, s * (1.2 + (1 - b) * 1.5), 0, 6.283); g.stroke(); }
      g.scale(s * 0.62, s * 0.62);
      g.fillStyle = g.strokeStyle = ok ? 'rgba(60,35,5,0.9)' : 'rgba(255,255,255,0.45)'; g.lineWidth = 0.12; g.lineCap = 'round';
      I[id] && I[id](g);
      g.restore();
    });
  }
}
