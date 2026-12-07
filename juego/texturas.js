// Texturas procedurales (canvas): nada se descarga.
import * as THREE from 'three';

export function azar(semilla) {
  let a = semilla >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function lienzo(n, dibuja, m = n) {
  const c = document.createElement('canvas'); c.width = n; c.height = m;
  dibuja(c.getContext('2d'), n, m); return c;
}

export function tex(c, { srgb = true, rep = 1 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8; return t;
}

// normal map desde la luminancia del lienzo
export function normalDe(c, fuerza = 2) {
  const n = c.width, m = c.height, src = c.getContext('2d').getImageData(0, 0, n, m).data;
  const out = lienzo(n, () => {}, m), g = out.getContext('2d'), img = g.createImageData(n, m), d = img.data;
  const L = (x, y) => { x = (x + n) % n; y = (y + m) % m; const i = (y * n + x) * 4; return (src[i] + src[i + 1] + src[i + 2]) / 765; };
  for (let y = 0; y < m; y++) for (let x = 0; x < n; x++) {
    const dx = (L(x + 1, y) - L(x - 1, y)) * fuerza, dy = (L(x, y + 1) - L(x, y - 1)) * fuerza;
    const l = Math.hypot(dx, dy, 1), i = (y * n + x) * 4;
    d[i] = (-dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return out;
}

function motas(g, n, r, cant, colores, tam = [1, 3]) {
  for (let i = 0; i < cant; i++) {
    g.fillStyle = colores[(r() * colores.length) | 0];
    const s = tam[0] + r() * (tam[1] - tam[0]);
    g.fillRect(r() * n, r() * n, s, s);
  }
}
function manchas(g, n, r, cant, color, alfa, rad) {
  g.save(); g.globalAlpha = alfa; g.fillStyle = color;
  for (let i = 0; i < cant; i++) {
    const x = r() * n, y = r() * n, a = rad[0] + r() * (rad[1] - rad[0]);
    for (const [ox, oy] of [[0, 0], [n, 0], [-n, 0], [0, n], [0, -n]]) { g.beginPath(); g.ellipse(x + ox, y + oy, a, a * (0.4 + r() * 0.8), r() * 3, 0, 7); g.fill(); }
  }
  g.restore();
}

export function asfalto() {
  const r = azar(11);
  return lienzo(1024, (g, n) => {
    g.fillStyle = '#3c3c3e'; g.fillRect(0, 0, n, n);
    manchas(g, n, r, 30, '#2a2a2c', 0.18, [40, 160]);
    manchas(g, n, r, 20, '#55534f', 0.12, [30, 120]);
    motas(g, n, r, 60000, ['#29292b', '#4a4a4c', '#5c5a56', '#323234', '#6a6762'], [1, 2.6]);
    g.strokeStyle = 'rgba(20,20,22,.7)'; g.lineWidth = 1.4;
    for (let k = 0; k < 14; k++) {
      let x = r() * n, y = r() * n; g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 40; s++) { x += (r() - 0.5) * 18; y += (r() - 0.3) * 14; g.lineTo(x, y); }
      g.stroke();
    }
  });
}

export function concretoBanqueta() {
  const r = azar(23);
  return lienzo(1024, (g, n) => {
    g.fillStyle = '#b8b2a7'; g.fillRect(0, 0, n, n);
    manchas(g, n, r, 40, '#9d978c', 0.15, [30, 120]);
    manchas(g, n, r, 25, '#c9c4ba', 0.15, [30, 100]);
    motas(g, n, r, 40000, ['#a8a297', '#c5bfb4', '#99938a', '#d1ccc2'], [1, 2.2]);
    g.fillStyle = 'rgba(40,38,35,.55)';
    for (let k = 0; k < 70; k++) { const x = r() * n, y = r() * n; g.beginPath(); g.arc(x, y, 2 + r() * 4, 0, 7); g.fill(); }
    g.fillStyle = '#6f6a62'; const h = n / 2; // juntas cada metro (lienzo = 2 m)
    for (let i = 0; i <= 2; i++) { g.fillRect(i * h - 2, 0, 4, n); g.fillRect(0, i * h - 2, n, 4); }
  });
}

export function adoquin() {
  const r = azar(37);
  return lienzo(1024, (g, n) => { // 3 m: piezas de 0.20 × 0.40, cuatrapeado
    g.fillStyle = '#5b554c'; g.fillRect(0, 0, n, n);
    const px = n / 3, w = 0.4 * px, h = 0.2 * px;
    for (let j = 0; j < 15; j++) for (let i = -1; i < 9; i++) {
      const x = i * w + (j % 2) * w / 2, y = j * h, t = r();
      const c = t < 0.33 ? [168, 158, 142] : t < 0.66 ? [150, 141, 128] : [181, 170, 152];
      const v = (r() - 0.5) * 18;
      g.fillStyle = `rgb(${c[0] + v},${c[1] + v},${c[2] + v})`;
      g.fillRect(x + 2, y + 2, w - 4, h - 4);
    }
    motas(g, n, r, 30000, ['rgba(90,84,75,.35)', 'rgba(210,200,185,.3)'], [1, 2]);
  });
}

export function concretoAparente() {
  const r = azar(51);
  return lienzo(1024, (g, n) => { // 2.4 m: tableros de 1.2 × 2.4 con moños cada 0.6
    g.fillStyle = '#aaa69e'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 2; i++) { g.fillStyle = `rgba(${150 + r() * 20},${146 + r() * 20},${138 + r() * 20},.35)`; g.fillRect(0, i * n / 2, n, n / 2); }
    manchas(g, n, r, 30, '#8e8a83', 0.12, [20, 90]);
    motas(g, n, r, 50000, ['#9c988f', '#b9b5ad', '#8f8b84', '#c4c0b8'], [1, 2]);
    g.fillStyle = '#7d7972'; g.fillRect(0, n / 2 - 1, n, 3); g.fillRect(0, 0, n, 2); g.fillRect(0, 0, 2, n);
    g.fillStyle = '#5f5b55';
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.beginPath(); g.arc((x + 0.5) * n / 4, (y + 0.5) * n / 4, 5, 0, 7); g.fill(); }
  });
}

export function aplanado() {
  const r = azar(63);
  return lienzo(512, (g, n) => {
    g.fillStyle = '#e8e4dc'; g.fillRect(0, 0, n, n);
    manchas(g, n, r, 40, '#cfc9bd', 0.2, [10, 60]);
    motas(g, n, r, 20000, ['#d9d4ca', '#f2efe9', '#c9c3b8'], [1, 2]);
    g.fillStyle = 'rgba(70,60,50,.12)'; g.fillRect(0, n * 0.9, n, n * 0.1);
  });
}

export function madera() {
  const r = azar(71);
  return lienzo(512, (g, n) => {
    g.fillStyle = '#8a5e3a'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(${60 + r() * 60},${35 + r() * 30},${18 + r() * 15},.35)`; g.lineWidth = 1 + r() * 2; const x = r() * n; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + r() * 8 - 4, n / 3, x + r() * 8 - 4, 2 * n / 3, x, n); g.stroke(); }
  });
}

export function corteza() {
  const r = azar(83);
  return lienzo(256, (g, n) => {
    g.fillStyle = '#4f4338'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 220; i++) { g.strokeStyle = `rgba(${30 + r() * 70},${25 + r() * 55},${20 + r() * 40},.6)`; g.lineWidth = 1 + r() * 3; const x = r() * n; g.beginPath(); g.moveTo(x, r() * n); g.lineTo(x + (r() - 0.5) * 6, r() * n); g.stroke(); }
  });
}

// hojas en tarjeta (alfa recortado)
function hojuela(g, x, y, l, a, ang, color) {
  g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = color;
  g.beginPath(); g.ellipse(0, -l / 2, a, l / 2, 0, 0, 7); g.fill();
  g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l); g.stroke();
  g.restore();
}
export function hojasFresno() {
  const r = azar(91);
  return lienzo(512, (g, n) => {
    for (let k = 0; k < 9; k++) { // hojas compuestas pinadas
      const x0 = n * (0.2 + r() * 0.6), y0 = n * (0.25 + r() * 0.6), ang = r() * 6.28, L = n * (0.22 + r() * 0.12);
      g.save(); g.translate(x0, y0); g.rotate(ang);
      g.strokeStyle = '#3f5a2a'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -L); g.stroke();
      for (let i = 1; i <= 4; i++) for (const s of [-1, 1]) {
        const v = 40 + r() * 50, col = `rgb(${50 + v * 0.4},${95 + v},${30 + v * 0.3})`;
        hojuela(g, 0, -L * i / 4.6, n * 0.07, n * 0.022, s * (1.0 + r() * 0.3), col);
      }
      hojuela(g, 0, -L, n * 0.07, n * 0.022, 0, `rgb(70,${130 + r() * 40},45)`);
      g.restore();
    }
  });
}
export function floresJacaranda() {
  const r = azar(97);
  return lienzo(512, (g, n) => {
    for (let k = 0; k < 6; k++) { // follaje fino
      const x = n * (0.15 + r() * 0.7), y = n * (0.15 + r() * 0.7);
      for (let i = 0; i < 18; i++) hojuela(g, x + (r() - 0.5) * 60, y + (r() - 0.5) * 60, 22, 4, r() * 6.3, `rgb(60,${100 + r() * 40},45)`);
    }
    for (let k = 0; k < 14; k++) { // racimos lila
      const cx = n * (0.12 + r() * 0.76), cy = n * (0.12 + r() * 0.76), R = n * (0.06 + r() * 0.06);
      for (let i = 0; i < 70; i++) {
        const a = r() * 6.28, d = Math.sqrt(r()) * R, v = r();
        g.fillStyle = `rgb(${120 + v * 50},${95 + v * 40},${190 + v * 50})`;
        g.beginPath(); g.ellipse(cx + Math.cos(a) * d, cy + Math.sin(a) * d * 1.3, 5 + r() * 4, 3 + r() * 3, r() * 3, 0, 7); g.fill();
      }
    }
  });
}
export function hojasArbusto() {
  const r = azar(101);
  return lienzo(256, (g, n) => {
    for (let i = 0; i < 160; i++) { const v = r(); hojuela(g, n * (0.08 + r() * 0.84), n * (0.08 + r() * 0.84), 22 + r() * 10, 7 + r() * 3, r() * 6.3, `rgb(${30 + v * 30},${70 + v * 50},${28 + v * 20})`); }
  });
}

// ladrillo rojo de nave industrial (aparejo a soga, 24×6 cm + junta 1 cm); 1 tile = 2 m
export function ladrillo() {
  const r = azar(311);
  return lienzo(1024, (g, n) => {
    g.fillStyle = '#9a8f84'; g.fillRect(0, 0, n, n);
    const px = n / 2, bh = 0.07 * px, bw = 0.25 * px;
    for (let y = 0, f = 0; y < n; y += bh, f++) {
      for (let x = -(f % 2) * bw / 2; x < n; x += bw) {
        const v = r(), t = 0.75 + r() * 0.35, q = r() < 0.06;
        const R = (q ? 120 : 150 + v * 40) * t, G = (q ? 60 : 62 + v * 22) * t, B = (q ? 45 : 46 + v * 14) * t;
        g.fillStyle = `rgb(${R | 0},${G | 0},${B | 0})`; g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
      }
    }
    motas(g, n, r, 30000, ['rgba(60,30,20,.25)', 'rgba(220,180,150,.18)'], [1, 2]);
    manchas(g, n, r, 18, '#3b2a22', 0.12, [30, 120]);
  });
}

// panel metálico blanco de los módulos (juntas verticales cada 1 m, horizontal cada 3.3 m); 1 tile = 3.3 m
export function panelBlanco() {
  const r = azar(77);
  return lienzo(512, (g, n) => {
    g.fillStyle = '#f1f1ee'; g.fillRect(0, 0, n, n);
    manchas(g, n, r, 30, '#dcdcd6', 0.25, [20, 90]);
    g.fillStyle = 'rgba(80,80,80,.35)';
    for (let i = 0; i < 4; i++) g.fillRect(Math.round(i * n / 3.3) , 0, 2, n);
    g.fillRect(0, n - 3, n, 3);
    g.fillStyle = 'rgba(255,255,255,.6)';
    for (let i = 0; i < 4; i++) g.fillRect(Math.round(i * n / 3.3) + 2, 0, 1, n);
    motas(g, n, r, 6000, ['#e6e6e1', '#fafaf8'], [1, 2]);
  });
}

// fachada de barrio: aplanado con ventanas por piso (3 m) y vano cada 3 m; se tiñe con color de vértice
export function fachadaBarrio() {
  const r = azar(905);
  return lienzo(512, (g, n) => {
    g.fillStyle = '#f0ece4'; g.fillRect(0, 0, n, n);
    manchas(g, n, r, 50, '#d8d0c2', 0.3, [10, 70]);
    const p = n / 2; // 1 tile = 2 vanos × 2 pisos = 6 m × 6 m
    for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
      const x = i * p + p * 0.22, y = j * p + p * 0.18, w = p * 0.56, h = p * 0.5;
      const ciega = r() < 0.18;
      g.fillStyle = ciega ? 'rgba(0,0,0,0)' : '#3a4048'; if (!ciega) g.fillRect(x, y, w, h);
      if (!ciega) {
        g.fillStyle = 'rgba(160,180,190,.35)'; g.fillRect(x + 3, y + 3, w * 0.45, h - 6);
        g.strokeStyle = '#2a2a2a'; g.lineWidth = 2; for (let k = 1; k < 5; k++) { g.beginPath(); g.moveTo(x + k * w / 5, y); g.lineTo(x + k * w / 5, y + h); g.stroke(); }
        g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x - 4, y + h, w + 8, 5);
      }
    }
    g.fillStyle = 'rgba(60,50,40,.18)'; for (let j = 0; j < 2; j++) g.fillRect(0, j * p + p - 6, n, 6);
    motas(g, n, r, 12000, ['#ddd6ca', '#f7f4ee', '#c8c0b2'], [1, 2]);
  });
}

// tezontle: grava volcánica rojiza; 1 tile = 1.5 m
export function tezontle() {
  const r = azar(19);
  return lienzo(512, (g, n) => {
    g.fillStyle = '#6e3326'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 9000; i++) {
      const x = r() * n, y = r() * n, s = 2 + r() * 7, v = r();
      g.fillStyle = `rgb(${(90 + v * 70) | 0},${(35 + v * 30) | 0},${(25 + v * 20) | 0})`;
      g.beginPath(); g.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, 6.3); g.fill();
    }
    motas(g, n, r, 8000, ['rgba(20,8,5,.5)', 'rgba(200,120,90,.3)'], [1, 2]);
  });
}

// fachada de barrio, pisos altos: 1 tile = 6 m × 3 m (2 vanos); blanco base, se tiñe con color de vértice
export function fachadaPiso() {
  const r = azar(4041);
  return lienzo(512, (g, n, m) => {
    g.fillStyle = '#f2eee6'; g.fillRect(0, 0, n, m);
    manchas(g, n, r, 30, '#d9d1c3', 0.25, [10, 60]);
    const px = n / 6; // px por metro
    for (let k = 0; k < 2; k++) {
      const x = k * 3 * px + 0.6 * px, y = 0.75 * px, w = 1.8 * px, h = 1.5 * px;
      // marco y vidrio con reflejo de cielo
      g.fillStyle = '#d8d2c6'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
      const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#7f97a8'); gr.addColorStop(0.55, '#3c4a55'); gr.addColorStop(1, '#262d33');
      g.fillStyle = gr; g.fillRect(x, y, w, h);
      if (r() < 0.55) { g.fillStyle = ['#c9b48a', '#a85a4a', '#e8e0cc', '#6f8a6a'][(r() * 4) | 0]; g.globalAlpha = 0.85; g.fillRect(x + w * (r() < 0.5 ? 0 : 0.5), y, w * 0.5, h); g.globalAlpha = 1; } // cortina
      g.strokeStyle = '#efeae0'; g.lineWidth = 4; g.strokeRect(x, y, w, h); g.beginPath(); g.moveTo(x + w / 2, y); g.lineTo(x + w / 2, y + h); g.stroke();
      // herrería
      if (r() < 0.6) { g.strokeStyle = '#1d1d1f'; g.lineWidth = 2.5; for (let q = 1; q < 9; q++) { g.beginPath(); g.moveTo(x + q * w / 9, y - 4); g.lineTo(x + q * w / 9, y + h + 4); g.stroke(); } g.beginPath(); g.moveTo(x, y + h * 0.5); g.lineTo(x + w, y + h * 0.5); g.stroke(); }
      // repisón y escurrimiento
      g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(x - 8, y + h + 6, w + 16, 7);
      g.fillStyle = 'rgba(60,50,40,.12)'; g.fillRect(x + 4, y + h + 13, w - 8, 0.6 * px);
    }
    g.fillStyle = 'rgba(70,60,50,.16)'; g.fillRect(0, m - 8, n, 8); // entrepiso
    motas(g, n, r, 9000, ['#ddd6ca', '#f7f4ee', '#c8c0b2'], [1, 2]);
  }, 256);
}

// fachada de barrio, planta baja: 1 tile = 6 m × 3 m; dos locales con cortina metálica y franja de rótulo sin letras
export function fachadaPB() {
  const r = azar(5151);
  return lienzo(512, (g, n, m) => {
    g.fillStyle = '#ece6dc'; g.fillRect(0, 0, n, m);
    const px = n / 6;
    for (let k = 0; k < 2; k++) {
      const x = k * 3 * px + 0.25 * px, w = 2.5 * px, y = 0.55 * px, h = 2.45 * px;
      g.fillStyle = ['#c0392b', '#e7b416', '#2e86c1', '#27ae60', '#8e44ad', '#d35400', '#f2f2f2'][(r() * 7) | 0];
      g.fillRect(x - 4, 0.12 * px, w + 8, 0.36 * px); // franja de rótulo (color, sin letras)
      if (r() < 0.6) { // cortina metálica
        g.fillStyle = '#9ea3a6'; g.fillRect(x, y, w, h);
        for (let q = 0; q < h; q += 7) { g.fillStyle = q % 14 ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.18)'; g.fillRect(x, y + q, w, 3); }
        if (r() < 0.5) { g.fillStyle = 'rgba(30,30,30,.35)'; for (let q = 0; q < 14; q++) g.fillRect(x + r() * w, y + r() * h, 6 + r() * 30, 2 + r() * 8); } // grafiti
      } else { // local abierto: interior en penumbra
        const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, '#2a2420'); gr.addColorStop(1, '#3f362e');
        g.fillStyle = gr; g.fillRect(x, y, w, h);
        for (let q = 0; q < 10; q++) { g.fillStyle = ['#d9a441', '#c0392b', '#e8e0cc', '#2e86c1'][(r() * 4) | 0]; g.fillRect(x + 8 + r() * (w - 30), y + h * 0.35 + r() * h * 0.4, 10 + r() * 18, 8 + r() * 14); }
      }
    }
    g.fillStyle = 'rgba(40,35,30,.35)'; g.fillRect(0, m - 0.25 * px, n, 0.25 * px); // zoclo sucio
    motas(g, n, r, 9000, ['#ddd6ca', '#f7f4ee', '#b9b0a2'], [1, 2]);
  }, 256);
}
