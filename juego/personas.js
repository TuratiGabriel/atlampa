// Personas: cuerpo articulado por piezas torneadas con sección elíptica (silueta legible de frente, perfil y 3/4).
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { azar } from './texturas.js';

const PIEL = ['#8b6a58', '#a07c66', '#b48f78', '#c6a28a', '#6f5444', '#d2b29b', '#94705c'];
const ROPA = ['#f1eee8', '#1d1e22', '#33507a', '#4a6b8f', '#c7b38f', '#a8342c', '#d29b2b', '#5e6b3d', '#2b3550', '#d77f8f', '#8a8f96', '#e2d7c2', '#6b4a3a', '#2f6f6a'];
const PELO = ['#141110', '#1f1813', '#2e2219', '#4a3424', '#6b6560'];
const C = (h) => new THREE.Color(h).convertSRGBToLinear();

// torno: perfil [[radio, y]], profundidad relativa kz, color por altura
// corta el perfil en las alturas dadas (bordes de prenda limpios: ningún triángulo cruza el corte)
function corta(perfil, ys) {
  const out = [perfil[0]];
  for (let i = 1; i < perfil.length; i++) {
    const [r0, y0] = perfil[i - 1], [r1, y1] = perfil[i];
    for (const y of ys) if ((y - y0) * (y - y1) < 0) out.push([r0 + (r1 - r0) * (y - y0) / (y1 - y0), y]);
    out.push(perfil[i]);
  }
  return out;
}
function torno(perfil, { kz = 1, seg = 18, color, deforma, cortes } = {}) {
  if (cortes) perfil = corta(perfil, cortes);
  let g = new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(Math.max(r, 0.0005), y)), seg);
  g.rotateY(Math.PI); // costura atrás
  g.deleteAttribute('normal'); g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-5);
  const p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.z *= kz; if (deforma) deforma(v); p.setXYZ(i, v.x, v.y, v.z); }
  return pinta(g, color);
}
function pinta(g, color) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals(); // suaves: se calculan antes de desindexar
  if (g.index) g = g.toNonIndexed();
  const p = g.attributes.position, c = new Float32Array(p.count * 3), t = new THREE.Vector3(), col = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) { // color por triángulo (bordes nítidos entre prendas)
    t.set(0, 0, 0); for (let j = 0; j < 3; j++) t.add(new THREE.Vector3().fromBufferAttribute(p, i + j)); t.divideScalar(3);
    col.copy(typeof color === 'function' ? color(t) : color);
    for (let j = 0; j < 3; j++) c.set([col.r, col.g, col.b], (i + j) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const esfera = (r, sx, sy, sz, color, deforma, seg = 16) => {
  const g = new THREE.SphereGeometry(r, seg, Math.round(seg * 0.75)); g.scale(sx, sy, sz);
  if (deforma) { const p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); deforma(v); p.setXYZ(i, v.x, v.y, v.z); } }
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); return pinta(mergeVertices(g, 1e-5), color);
};
const nodo = (padre, x, y, z) => { const o = new THREE.Group(); o.position.set(x, y, z); padre.add(o); return o; };

// tela: sheen da el brillo de borde que separa la silueta del fondo aun a contraluz
export const materialPersonas = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.74, metalness: 0, sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(0.13, 0.125, 0.12), envMapIntensity: 1.15 });
const osc = (c, k) => c.clone().multiplyScalar(k);

function cuerpo(r) {
  const fem = r() < 0.5, piel = C(PIEL[(r() * PIEL.length) | 0]);
  const camisa = C(ROPA[(r() * ROPA.length) | 0]), pant = C(ROPA[(r() * ROPA.length) | 0]), zapato = C(r() < 0.5 ? '#1a1a1a' : ROPA[(r() * ROPA.length) | 0]);
  const pelo = C(PELO[(r() * PELO.length) | 0]), suela = C(r() < 0.6 ? '#e8e4dc' : '#1c1a18');
  const cinto = C(r() < 0.6 ? '#2a201a' : '#5a3f2b'), escote = r() < 0.45;
  const falda = fem && r() < 0.4, corto = !falda && r() < 0.3, mangaLarga = r() < 0.35, ancho = 0.92 + r() * 0.25;
  const peinado = fem ? (r() < 0.55 ? 'largo' : 'coleta') : (r() < 0.3 ? 'gorra' : 'corto');
  const extra = r() < 0.22 ? 'sombrilla' : r() < 0.35 ? 'mochila' : r() < 0.45 ? 'bolsa' : null;
  const M = materialPersonas, raiz = new THREE.Group();
  const pelvis = nodo(raiz, 0, 0.95, 0);
  const add = (padre, g) => { const m = new THREE.Mesh(g, M); m.castShadow = true; m.receiveShadow = true; padre.add(m); return m; };

  // tronco: cadera → hombros
  const T = fem
    ? [[0.0, -0.11], [0.12, -0.1], [0.175, -0.02], [0.17, 0.07], [0.125, 0.19], [0.135, 0.28], [0.16, 0.37], [0.165, 0.45], [0.14, 0.51], [0.065, 0.555], [0.05, 0.57]]
    : [[0.0, -0.11], [0.12, -0.1], [0.16, -0.02], [0.16, 0.07], [0.145, 0.18], [0.155, 0.28], [0.175, 0.38], [0.185, 0.46], [0.16, 0.52], [0.07, 0.56], [0.055, 0.575]];
  const cintura = 0.03;
  add(pelvis, torno(T.map(([a, y]) => [a * ancho, y]), {
    kz: 0.6, cortes: [cintura - 0.022, cintura + 0.022, 0.5],
    color: (t) => {
      if (Math.abs(t.y - cintura) < 0.022) return cinto; // cinturón
      if (t.y > 0.5 && t.z > 0.02 && Math.abs(t.x) < 0.05 + (t.y - 0.5) * 0.6 && escote) return piel; // escote en V
      const base = t.y < cintura ? pant : camisa;
      const lado = Math.abs(t.x) / 0.18, sombra = 0.86 + 0.14 * Math.min(1, (t.y + 0.1) / 0.6) - 0.08 * lado * lado;
      return osc(base, sombra);
    },
    deforma: (v) => {
      if (v.y > 0.44 && v.y < 0.54) v.x *= 1 + 0.32 * Math.sin((v.y - 0.44) / 0.1 * Math.PI) * Math.min(1, Math.abs(v.x) / 0.1); // hombros
      if (v.z > 0 && v.y > 0.26 && v.y < 0.46) v.z *= 1 + (fem ? 0.38 : 0.16) * Math.sin((v.y - 0.26) / 0.2 * Math.PI); // pecho
      if (v.z < 0 && v.y > -0.1 && v.y < 0.1) v.z *= 1 + 0.32 * Math.sin((v.y + 0.1) / 0.2 * Math.PI); // glúteo
      if (v.z < 0 && v.y > 0.3 && v.y < 0.5) v.z *= 1.08; // escápulas
      if (v.z > 0 && v.y > 0.05 && v.y < 0.22) v.z *= 1.05; // vientre
    },
  }));
  if (falda) add(pelvis, torno([[0.0, 0.06], [0.165 * ancho, 0.04], [0.19 * ancho, -0.12], [0.24 * ancho, -0.42], [0.0, -0.43]], { kz: 0.78, color: pant }));
  // cuello y cabeza
  const cuello = nodo(pelvis, 0, 0.545, -0.012);
  add(cuello, torno([[0.0, 0.0], [0.052, 0.005], [0.048, 0.08], [0.0, 0.1]], { kz: 1.05, color: piel }));
  const cabeza = nodo(cuello, 0, 0.17, 0.012);
  add(cabeza, esfera(0.105, 0.88, 1.12, 1.0, piel, (v) => {
    if (v.y < -0.02) { const k = (-v.y - 0.02) * 2.4; v.x *= 1 - k; v.z = v.z > 0 ? v.z * (1 - k * 0.3) + k * 0.025 : v.z * (1 - k * 0.8); }
    if (v.z < 0 && v.y > -0.03) v.z *= 1.07;
  }));
  const nariz = new THREE.ConeGeometry(0.017, 0.045, 6); nariz.rotateX(Math.PI * 0.62); nariz.translate(0, -0.005, 0.105);
  add(cabeza, pinta(nariz, piel));
  for (const s of [-1, 1]) add(cabeza, esfera(0.022, 0.45, 1, 0.8, piel, null, 8)).position.set(s * 0.093, 0, -0.005);
  // cuencas, ojos y cejas: se leen a 5–15 m y dan dirección de mirada
  const cuenca = osc(piel, 0.72), ojo = C('#1a1411'), ceja = osc(pelo, 0.9);
  for (const s of [-1, 1]) {
    add(cabeza, esfera(0.019, 1.25, 0.7, 0.45, cuenca, null, 8)).position.set(s * 0.036, 0.012, 0.086);
    add(cabeza, esfera(0.0085, 1, 1, 0.6, ojo, null, 6)).position.set(s * 0.036, 0.012, 0.094);
    const cj = new THREE.BoxGeometry(0.034, 0.007, 0.01); cj.rotateZ(-s * 0.12); cj.translate(s * 0.037, 0.03, 0.093);
    add(cabeza, pinta(cj, ceja));
  }
  { const b = new THREE.BoxGeometry(0.03, 0.006, 0.008); b.translate(0, -0.045, 0.092); add(cabeza, pinta(b, osc(piel, 0.6))); } // boca
  // pelo
  const casco = (r0, sx, sy, sz, dy, dz, theta) => { const g = new THREE.SphereGeometry(r0, 18, 12, 0, Math.PI * 2, 0, theta); g.scale(sx, sy, sz); g.rotateX(-0.35); g.translate(0, dy, dz); return pinta(mergeVertices((g.deleteAttribute('uv'), g.deleteAttribute('normal'), g), 1e-5), pelo); };
  if (peinado === 'gorra') {
    const gorra = C(ROPA[(r() * ROPA.length) | 0]);
    add(cabeza, pinta(casco(0.112, 0.92, 0.9, 1.04, 0.02, -0.005, Math.PI * 0.5), gorra));
    const v = new THREE.CylinderGeometry(0.085, 0.085, 0.008, 16, 1, false, -Math.PI / 2, Math.PI); v.scale(1, 1, 1.3); v.translate(0, 0.035, 0.07);
    add(cabeza, pinta(v, gorra));
  } else {
    add(cabeza, casco(0.112, 0.94, 0.98, 1.06, 0.012, -0.012, peinado === 'corto' ? Math.PI * 0.52 : Math.PI * 0.6));
    if (peinado !== 'corto' || r() < 0.4) { const f = add(cabeza, esfera(0.06, 1.5, 0.45, 0.7, pelo, null, 10)); f.position.set(r() < 0.5 ? -0.02 : 0.02, 0.075, 0.07); f.rotation.z = (r() - 0.5) * 0.5; } // fleco
    if (peinado === 'largo') add(cabeza, torno([[0.0, 0.03], [0.1, 0.0], [0.1, -0.12], [0.085, -0.24], [0.0, -0.26]], { kz: 0.45, color: pelo })).position.set(0, -0.02, -0.06);
    if (peinado === 'coleta') { const c = add(cabeza, esfera(0.035, 0.8, 2.2, 0.8, pelo, null, 10)); c.position.set(0, -0.02, -0.13); c.rotation.x = 0.5; }
  }
  // brazos
  const brazos = [];
  for (const s of [-1, 1]) {
    const hombro = nodo(pelvis, s * 0.185 * ancho, 0.47, -0.01); hombro.rotation.z = s * 0.07;
    add(hombro, torno([[0.0, 0.035], [0.04, 0.025], [0.056, 0.0], [0.056, -0.08], [0.047, -0.2], [0.041, -0.28], [0.034, -0.305], [0.018, -0.318], [0.0, -0.322]], { kz: 0.95, cortes: [-0.13], color: (t) => (mangaLarga || t.y > -0.13 ? osc(camisa, t.y > -0.115 || mangaLarga ? 0.95 : 0.8) : piel) }));
    const codo = nodo(hombro, 0, -0.29, 0);
    add(codo, torno([[0.0, 0.028], [0.022, 0.022], [0.036, 0.006], [0.04, -0.03], [0.04, -0.07], [0.029, -0.23], [0.02, -0.25], [0.0, -0.258]], { kz: 0.85, color: mangaLarga ? camisa : piel }));
    const mano = nodo(codo, 0, -0.245, 0);
    add(mano, esfera(0.04, 0.5, 2.0, 1.0, piel, null, 10)).position.set(0, -0.075, 0.005);
    brazos.push({ hombro, codo, mano });
  }
  // piernas
  const piernas = [];
  for (const s of [-1, 1]) {
    const cadera = nodo(pelvis, s * 0.09 * ancho, -0.04, 0);
    add(cadera, torno([[0.0, 0.035], [0.06, 0.025], [0.096, 0.0], [0.092, -0.14], [0.072, -0.36], [0.066, -0.42], [0.05, -0.455], [0.025, -0.47], [0.0, -0.475]], { kz: 1.0, cortes: [-0.24], color: (t) => (falda ? piel : corto && t.y < -0.24 ? piel : pant) }));
    const rodilla = nodo(cadera, 0, -0.43, 0);
    add(rodilla, torno([[0.0, 0.035], [0.035, 0.028], [0.058, 0.008], [0.064, -0.02], [0.066, -0.13], [0.05, -0.36], [0.044, -0.41], [0.025, -0.428], [0.0, -0.433]], {
      kz: 1, color: falda || corto ? piel : pant,
      deforma: (v) => { if (v.z < 0 && v.y < -0.04 && v.y > -0.26) v.z *= 1 + 0.35 * Math.sin((-v.y - 0.04) / 0.22 * Math.PI); },
    }));
    const tobillo = nodo(rodilla, 0, -0.415, 0);
    add(tobillo, esfera(0.05, 1, 0.85, 2.6, (t) => (t.y < -0.016 ? suela : zapato), (v) => { if (v.y < -0.02) v.y = -0.02 - (v.y + 0.02) * 0.15; }, 12)).position.set(0, -0.035, 0.045);
    piernas.push({ cadera, rodilla, tobillo });
  }
  // accesorios
  if (extra === 'mochila') add(pelvis, esfera(0.15, 0.95, 1.25, 0.55, C(ROPA[(r() * ROPA.length) | 0]), null, 12)).position.set(0, 0.32, -0.15);
  if (extra === 'bolsa') { const b = add(pelvis, esfera(0.12, 1, 1.1, 0.4, C(ROPA[(r() * ROPA.length) | 0]), (v) => { if (v.y > 0.08) v.y = 0.08; }, 10)); b.position.set(0.22, 0.02, 0); }
  let sombrilla = null;
  if (extra === 'sombrilla') {
    const col = C(['#1b1b1d', '#2b3d6b', '#7d2238', '#d8c9a8'][(r() * 4) | 0]);
    const g = new THREE.Group();
    const lona = new THREE.Mesh(pinta(new THREE.ConeGeometry(0.52, 0.22, 8, 1, true), col), M); lona.position.y = 0.72; lona.castShadow = true;
    const baston = new THREE.Mesh(pinta(new THREE.CylinderGeometry(0.008, 0.008, 0.8, 5), C('#222')), M); baston.position.y = 0.4;
    g.add(lona, baston); brazos[1].mano.add(g); g.position.y = -0.08; sombrilla = g;
  }
  raiz.userData = { pelvis, cuello, cabeza, brazos, piernas, sombrilla, fem };
  fusiona(raiz);
  return raiz;
}

// una malla por articulación: junta las piezas (cara, pelo, orejas…) que cuelgan del mismo nodo
function fusiona(raiz) {
  const nodos = []; raiz.traverse((o) => { if (!o.isMesh && o.children.filter((c) => c.isMesh && c.material === materialPersonas).length > 1) nodos.push(o); });
  for (const n of nodos) {
    const ms = n.children.filter((c) => c.isMesh && c.material === materialPersonas);
    const gs = ms.map((m) => { m.updateMatrix(); return m.geometry.clone().applyMatrix4(m.matrix); });
    for (const m of ms) n.remove(m);
    const u = new THREE.Mesh(mergeGeometries(gs), materialPersonas); u.castShadow = u.receiveShadow = true; n.add(u);
  }
}

function pose(c, ph, v, t) {
  const { pelvis, cuello, brazos, piernas, sombrilla } = c.userData;
  const s = Math.sin(ph), co = Math.cos(ph), a = Math.min(1, v / 1.3);
  if (a > 0.05) {
    piernas[0].cadera.rotation.x = -0.42 * s * a; piernas[1].cadera.rotation.x = 0.42 * s * a;
    piernas[0].rodilla.rotation.x = (0.08 + 0.75 * Math.max(0, co) ** 2) * a; piernas[1].rodilla.rotation.x = (0.08 + 0.75 * Math.max(0, -co) ** 2) * a;
    for (const p of piernas) p.tobillo.rotation.x = -(p.cadera.rotation.x + p.rodilla.rotation.x) * 0.75 + 0.1 * a;
    brazos[0].hombro.rotation.x = 0.34 * s * a; brazos[1].hombro.rotation.x = -0.34 * s * a;
    brazos[0].codo.rotation.x = -0.22 - 0.2 * Math.max(0, -s) * a; brazos[1].codo.rotation.x = -0.22 - 0.2 * Math.max(0, s) * a;
    pelvis.position.y = 0.95 - 0.012 + 0.022 * Math.cos(2 * ph) * a;
    pelvis.rotation.y = -0.08 * s * a; cuello.rotation.y = 0.08 * s * a;
    pelvis.rotation.x = 0.04 * a;
  } else {
    const b = Math.sin(t * 1.6) * 0.008;
    pelvis.position.y = 0.95 + b * 0.3; cuello.rotation.x = b; pelvis.rotation.set(0, 0, 0);
    for (const p of piernas) { p.cadera.rotation.x = 0; p.rodilla.rotation.x = 0.03; p.tobillo.rotation.x = -0.03; }
    for (const br of brazos) { br.hombro.rotation.x = 0.03; br.codo.rotation.x = -0.12; }
  }
  if (sombrilla) { brazos[1].hombro.rotation.x = -0.35; brazos[1].codo.rotation.x = -1.45; sombrilla.rotation.x = 1.75; }
}

// rutas: polilíneas [[x,z],…]; ida y vuelta
export function poblacion(rutas, fijos, n) {
  const grupo = new THREE.Group(), gente = [];
  const r = azar(777);
  for (let i = 0; i < n; i++) {
    const ruta = rutas[i % rutas.length], L = [0];
    for (let k = 1; k < ruta.pts.length; k++) L.push(L[k - 1] + Math.hypot(ruta.pts[k][0] - ruta.pts[k - 1][0], ruta.pts[k][1] - ruta.pts[k - 1][1]));
    const c = cuerpo(r); const h = 1.52 + r() * 0.34; c.scale.setScalar(h / 1.7);
    grupo.add(c);
    gente.push({ c, ruta, L, d: r() * L[L.length - 1], dir: r() < 0.5 ? 1 : -1, v: 1.05 + r() * 0.45, lado: (r() - 0.5) * ruta.ancho, ph: r() * 6.28, esc: h / 1.7 });
  }
  for (const f of fijos) {
    const c = cuerpo(r); const h = 1.52 + r() * 0.34; c.scale.setScalar(h / 1.7); c.position.set(f.x, 0, f.z); c.rotation.y = f.rot; grupo.add(c);
    gente.push({ c, fijo: true, ph: r() * 6 });
  }
  const P = new THREE.Vector2();
  let reloj = 0;
  function actualiza(dt, t, cam) {
    reloj -= dt;
    const revisa = cam && reloj <= 0; if (revisa) reloj = 0.4;
    for (const g of gente) {
      if (revisa) { // lejos: no se dibuja; a media distancia: sin sombra
        const d = Math.hypot(g.c.position.x - cam.x, g.c.position.z - cam.z), vis = d < 55, som = d < 22;
        g.c.visible = vis;
        if (som !== g.som) { g.som = som; g.c.traverse((o) => { if (o.isMesh) o.castShadow = som; }); }
      }
      if (g.fijo) { if (g.c.visible) pose(g.c, 0, 0, t + g.ph); continue; }
      const tot = g.L[g.L.length - 1];
      g.d += g.dir * g.v * dt;
      if (g.d > tot) { g.d = tot; g.dir = -1; } else if (g.d < 0) { g.d = 0; g.dir = 1; }
      let k = 1; while (k < g.L.length - 1 && g.L[k] < g.d) k++;
      const a = g.ruta.pts[k - 1], b = g.ruta.pts[k], u = (g.d - g.L[k - 1]) / (g.L[k] - g.L[k - 1] || 1);
      const dx = (b[0] - a[0]) * g.dir, dz = (b[1] - a[1]) * g.dir, l = Math.hypot(dx, dz) || 1;
      P.set(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u);
      const lado = g.lado * g.dir; // cada quien camina por su derecha
      g.c.position.set(P.x - dz / l * lado, 0, P.y + dx / l * lado);
      const obj = Math.atan2(dx, dz); let dr = obj - g.c.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      g.c.rotation.y += dr * Math.min(1, dt * 5);
      g.ph += dt * g.v / g.esc * 4.6;
      if (g.c.visible) pose(g.c, g.ph, g.v, t);
    }
  }
  return { grupo, actualiza, gente };
}
