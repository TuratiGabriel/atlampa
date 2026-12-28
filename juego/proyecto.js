// Mundo del juego armado con los DATOS REALES del visor (no a mano):
//  BIM Revit (atlampa-revit.bin: vivienda, comercio, industria, cultura), aro (AtlampaGeo.ANILLO, COLUMNAS),
//  paisaje (AtlampaGeo.PAI: laguna, estanques, filtros, tezontle, jardines, río, senderos, plantas),
//  contexto urbano (ATLAMPA_DATOS: edificios con altura, calles, árboles, postes).
// Marco: u,v del visor (retícula girada 9.96°). Juego: x = u − CEN.u (≈ oriente), z = CEN.v − v (≈ sur), y arriba.
// SUPUESTOS: anchos de calle (menor 9 m, mayor 20 m), banquetas +0.15, colores/materiales tomados de los renders del PR #26.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './texturas.js';
import { Colision } from './colision.js';

const D = window.ATLAMPA_DATOS, G = window.AtlampaGeo, R = window.ATLAMPA_REVIT;
export const CEN = G.CEN;
export const aX = (u) => u - CEN[0], aZ = (v) => CEN[1] - v;
export const aU = (x) => x + CEN[0], aV = (z) => CEN[1] - z;
const pares = (a) => { const p = []; for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]]); return p; };

// ---------- rejillas (u,v) ----------
// TIPO: 0 calle · 1 banqueta · 2 plaza/predio · 3 jardín · 4 agua · 5 tezontle · 6 sendero
export const TIPO = { calle: 0, banqueta: 1, plaza: 2, jardin: 3, agua: 4, tezontle: 5, sendero: 6 };
const NOMBRE = ['calle', 'banqueta', 'plaza', 'jardin', 'agua', 'tezontle', 'sendero'];
const ALTO_T = [0, 0.15, 0.15, 0.15, -0.45, 0.15, 0.15];
class Rejilla {
  constructor(u0, v0, u1, v1, h, Tipo) {
    this.u0 = u0; this.v0 = v0; this.h = h; this.nu = Math.ceil((u1 - u0) / h); this.nv = Math.ceil((v1 - v0) / h);
    this.a = new Tipo(this.nu * this.nv);
  }
  i(u, v) { const iu = Math.floor((u - this.u0) / this.h), iv = Math.floor((v - this.v0) / this.h); return iu < 0 || iv < 0 || iu >= this.nu || iv >= this.nv ? -1 : iv * this.nu + iu; }
  // rellena un polígono (u,v) con f(indice)
  poli(pts, f) {
    let vmin = Infinity, vmax = -Infinity; for (const p of pts) { vmin = Math.min(vmin, p[1]); vmax = Math.max(vmax, p[1]); }
    const j0 = Math.max(0, Math.floor((vmin - this.v0) / this.h)), j1 = Math.min(this.nv - 1, Math.floor((vmax - this.v0) / this.h));
    for (let j = j0; j <= j1; j++) {
      const v = this.v0 + (j + 0.5) * this.h, xs = [];
      for (let k = 0; k < pts.length; k++) {
        const a = pts[k], b = pts[(k + 1) % pts.length];
        if ((a[1] <= v) !== (b[1] <= v)) xs.push(a[0] + (v - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - this.u0) / this.h - 0.5)), i1 = Math.min(this.nu - 1, Math.floor((xs[k + 1] - this.u0) / this.h - 0.5));
        for (let i = i0; i <= i1; i++) f(j * this.nu + i);
      }
    }
  }
  // franja de ancho 2·r alrededor de una polilínea
  franja(pts, r, f) {
    for (let k = 0; k + 1 < pts.length; k++) {
      const [a, b] = [pts[k], pts[k + 1]], du = b[0] - a[0], dv = b[1] - a[1], L2 = du * du + dv * dv || 1;
      const i0 = Math.max(0, Math.floor((Math.min(a[0], b[0]) - r - this.u0) / this.h)), i1 = Math.min(this.nu - 1, Math.floor((Math.max(a[0], b[0]) + r - this.u0) / this.h));
      const j0 = Math.max(0, Math.floor((Math.min(a[1], b[1]) - r - this.v0) / this.h)), j1 = Math.min(this.nv - 1, Math.floor((Math.max(a[1], b[1]) + r - this.v0) / this.h));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const u = this.u0 + (i + 0.5) * this.h, v = this.v0 + (j + 0.5) * this.h;
        const t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / L2));
        if (Math.hypot(u - a[0] - t * du, v - a[1] - t * dv) <= r) f(j * this.nu + i);
      }
    }
  }
}

// ---------- materiales ----------
function materiales(U) {
  const t = (c, o) => T.tex(c, o);
  const M = {};
  const ladr = T.ladrillo();
  M.ladrillo = new THREE.MeshStandardMaterial({ map: t(ladr), normalMap: t(T.normalDe(ladr, 2.2), { srgb: false }), roughness: 0.9 });
  M.ladrillo.userData.esc = 2;
  const pan = T.panelBlanco();
  M.panel = new THREE.MeshStandardMaterial({ map: t(pan), normalMap: t(T.normalDe(pan, 1.2), { srgb: false }), roughness: 0.42, metalness: 0.05 });
  M.panel.userData.esc = 3.3; M.panel.side = THREE.DoubleSide; M.panel.shadowSide = THREE.DoubleSide;
  const conc = T.concretoAparente();
  M.concreto = new THREE.MeshStandardMaterial({ map: t(conc), normalMap: t(T.normalDe(conc, 1.5), { srgb: false }), color: 0xeae2d2, roughness: 0.85 });
  M.concreto.userData.esc = 2.4;
  M.losa = new THREE.MeshStandardMaterial({ color: 0xf2f1ec, roughness: 0.7 }); M.losa.userData.esc = 3;
  M.amarillo = new THREE.MeshStandardMaterial({ color: 0xf0b62a, roughness: 0.5, metalness: 0.05 }); M.amarillo.userData.esc = 2;
  M.acero = new THREE.MeshStandardMaterial({ color: 0x2b2d30, roughness: 0.45, metalness: 0.7 }); M.acero.userData.esc = 2;
  M.blanco = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.35, metalness: 0.1 }); M.blanco.userData.esc = 2;
  M.lamina = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.5, metalness: 0.55 }); M.lamina.userData.esc = 2;
  M.vidrio = new THREE.MeshStandardMaterial({ color: 0x5d7486, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.8 });
  M.vidrio.userData.sinSombra = true; M.vidrio.userData.esc = 2;
  const asf = T.asfalto(), ban = T.concretoBanqueta(), ado = T.adoquin(), tez = T.tezontle();
  M.calle = new THREE.MeshStandardMaterial({ map: t(asf), normalMap: t(T.normalDe(asf, 1.5), { srgb: false }), roughness: 0.92 }); M.calle.userData.esc = 8;
  M.banqueta = new THREE.MeshStandardMaterial({ map: t(ban), normalMap: t(T.normalDe(ban, 1.2), { srgb: false }), color: 0xd8d4cc, roughness: 0.88 }); M.banqueta.userData.esc = 2;
  M.plaza = new THREE.MeshStandardMaterial({ map: t(ado), normalMap: t(T.normalDe(ado, 2), { srgb: false }), color: 0xe4ddd0, roughness: 0.85 }); M.plaza.userData.esc = 3;
  M.jardin = new THREE.MeshStandardMaterial({ map: t(tez), color: 0x6b5a48, roughness: 1 }); M.jardin.userData.esc = 1.2;
  M.tezontle = new THREE.MeshStandardMaterial({ map: t(tez), normalMap: t(T.normalDe(tez, 3), { srgb: false }), roughness: 0.95 }); M.tezontle.userData.esc = 1.5;
  M.sendero = new THREE.MeshStandardMaterial({ color: 0xcfc6b4, roughness: 0.9, map: t(ban) }); M.sendero.userData.esc = 1.2;
  M.fondo = new THREE.MeshStandardMaterial({ color: 0x1d2a28, roughness: 1 });
  // de noche (motor.cicloSol): ventanas y locales con luz; cada ventana del mosaico se prende o no según su celda
  const fp = T.fachadaPiso(), fpb = T.fachadaPB();
  const nocturno = (m, k) => {
    m.emissive.set(0xffffff); m.emissiveMap = t(fp === k ? fp.noche : fpb.noche); m.emissiveIntensity = 0; m.userData.noche = 2.2;
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance *= step(0.42, fract(sin(dot(floor(vEmissiveMapUv*vec2(2., 1.)), vec2(12.9898, 78.233)))*43758.5453));'); };
    m.customProgramCacheKey = () => 'barrioNoche';
    return m;
  };
  M.barrio = nocturno(new THREE.MeshStandardMaterial({ map: t(fp), vertexColors: true, roughness: 0.88 }), fp);
  M.barrioPB = nocturno(new THREE.MeshStandardMaterial({ map: t(fpb), vertexColors: true, roughness: 0.85 }), fpb);
  M.azotea = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  // agua: normal animado
  const ola = T.lienzo(256, (g, n) => {
    const r = T.azar(8); g.fillStyle = '#808080'; g.fillRect(0, 0, n, n);
    for (let i = 0; i < 1400; i++) { const x = r() * n, y = r() * n, s = 4 + r() * 18; const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, r() < 0.5 ? 'rgba(255,255,255,.35)' : 'rgba(0,0,0,.35)'); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(x - s, y - s, 2 * s, 2 * s); }
  });
  M.olaTex = t(T.normalDe(ola, 1.4), { srgb: false, rep: 1 });
  M.agua = new THREE.MeshStandardMaterial({ color: 0x1d3c3c, roughness: 0.03, metalness: 0.25, normalMap: M.olaTex, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.4 });
  M.agua.userData.sinSombra = true; M.agua.userData.esc = 7;
  return M;
}

// UV de mundo (proyección por eje dominante) y fusión por material
function uvMundo(g, esc) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / esc; uv[i * 2 + 1] = v / esc;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}
function malla(grupo, mat, geos, { uv = true, sombra = true } = {}) {
  if (!geos.length) return null;
  const g = geos.length === 1 ? geos[0] : mergeGeometries(geos);
  if (uv && !g.attributes.uv) uvMundo(g, mat.userData.esc || 2);
  const m = new THREE.Mesh(g, mat); m.castShadow = sombra && !mat.userData.sinSombra; m.receiveShadow = true; grupo.add(m); return m;
}

// ---------- BIM ----------
const MAT_BIM = {
  'vivienda/walls': 'panel', 'vivienda/floors': 'losa', 'vivienda/doors': 'amarillo',
  'comercio/walls': 'ladrillo', 'comercio/roofs': 'lamina', 'comercio/floors': 'losa', 'comercio/curtainMullions': 'acero', 'comercio/curtainPanels': 'vidrio', 'comercio/doors': 'acero',
  'industria/walls': 'ladrillo', 'industria/chacuacos': 'ladrillo', 'industria/chimeneas': 'ladrillo', 'industria/windows': 'vidrio', 'industria/doors': 'acero', 'industria/floors': 'losa', 'industria/curtainPanels': 'vidrio',
  'cultura/walls': 'concreto', 'cultura/floors': 'concreto', 'cultura/roofs': 'concreto', 'cultura/columns': 'blanco', 'cultura/railings': 'blanco', 'cultura/topRails': 'blanco',
  'cultura/curtainMullions': 'acero', 'cultura/curtainPanels': 'vidrio', 'cultura/doors': 'acero', 'cultura/stairsLandings': 'concreto', 'cultura/stairsRuns': 'concreto',
};

export async function crearProyecto(U, raiz = '..') {
  const M = materiales(U), grupo = new THREE.Group();
  // zona jugable y de cálculo: el predio y ~60 m alrededor
  const U0 = 380, V0 = 262, U1 = 632, V1 = 548;
  const tipo = new Rejilla(U0, V0, U1, V1, 0.5, Uint8Array); tipo.a.fill(TIPO.banqueta);
  const bloq = new Rejilla(U0, V0, U1, V1, 0.5, Uint8Array);
  const zmin = new Rejilla(U0, V0, U1, V1, 1, Float32Array), zmax = new Rejilla(U0, V0, U1, V1, 1, Float32Array);
  zmin.a.fill(1e9); zmax.a.fill(-1e9);
  // colisión 3D contra la geometría real (pisos, escaleras, losas, muros); las puertas no estorban
  const col = new Colision(aX(U0), aZ(V1), aX(U1), aZ(V0));
  const sombraEn = (u, v, z0, z1) => { const i = zmin.i(u, v); if (i < 0) return; if (z0 < zmin.a[i]) zmin.a[i] = z0; if (z1 > zmax.a[i]) zmax.a[i] = z1; };

  // --- calles (ancho supuesto) y predio
  const HW = { mayor: 10, menor: 4.5, tren: 2.2 };
  for (const [k, lista] of Object.entries(D.calles)) for (const l of lista) tipo.franja(pares(l), HW[k], (i) => { tipo.a[i] = TIPO.calle; });
  const GUP = G.GUP;
  tipo.poli(GUP, (i) => { tipo.a[i] = TIPO.plaza; });
  // --- paisaje del proyecto
  const P = G.PAI;
  for (const s of P.senderos) tipo.franja([[s[0], s[1]], [s[2], s[3]]], 0.75, (i) => { tipo.a[i] = TIPO.sendero; });
  const j = P.jardines; tipo.poli([[j[0], j[1]], [j[2], j[1]], [j[2], j[3]], [j[0], j[3]]], (i) => { tipo.a[i] = TIPO.jardin; });
  for (const p of P.plantas) tipo.franja([[p[0], p[1]], [p[2], p[3]]], p[4] / 2, (i) => { if (tipo.a[i] !== TIPO.sendero) tipo.a[i] = TIPO.jardin; });
  for (const t of P.tezontle) tipo.poli(pares(t), (i) => { tipo.a[i] = TIPO.tezontle; });
  const aguas = [G.laguna(1), ...P.estanques.map(pares), ...P.filtros.map(pares)];
  const en = P.estanqueNave; aguas.push(Array.from({ length: 40 }, (_, k) => [en[0] + Math.cos(k / 40 * 6.283) * en[2], en[1] + Math.sin(k / 40 * 6.283) * en[2]]));
  for (const a of aguas) tipo.poli(a, (i) => { tipo.a[i] = TIPO.agua; });
  tipo.franja(pares(P.rio), 1.3, (i) => { tipo.a[i] = TIPO.agua; });
  // borde de la laguna: anillo de piedra (plaza) entre la orilla y "borde"
  // (ya es plaza por el predio)

  // --- suelo desde la rejilla: tiras por tipo + guarniciones
  {
    const porTipo = NOMBRE.map(() => []), caras = [], fondo = [];
    const h = tipo.h, nu = tipo.nu, nv = tipo.nv;
    const quad = (arr, x0, z0, x1, z1, y) => arr.push(x0, y, z0, x0, y, z1, x1, y, z1, x0, y, z0, x1, y, z1, x1, y, z0);
    for (let jj = 0; jj < nv; jj++) {
      let i = 0;
      while (i < nu) {
        const t0 = tipo.a[jj * nu + i]; let k = i + 1;
        while (k < nu && tipo.a[jj * nu + k] === t0) k++;
        const u0 = tipo.u0 + i * h, u1 = tipo.u0 + k * h, v0 = tipo.v0 + jj * h, v1 = v0 + h;
        quad(porTipo[t0 === TIPO.tezontle || t0 === TIPO.jardin ? TIPO.plaza : t0], aX(u0), aZ(v1), aX(u1), aZ(v0), t0 === TIPO.agua ? -0.1 : ALTO_T[t0]);
        if (t0 === TIPO.agua) quad(fondo, aX(u0), aZ(v1), aX(u1), aZ(v0), ALTO_T[t0]);
        i = k;
      }
    }
    // caras verticales entre celdas de distinta altura
    const yv = (t) => ALTO_T[t];
    const pared = (xa, za, xb, zb, ya, yb) => caras.push(xa, ya, za, xb, ya, zb, xb, yb, zb, xa, ya, za, xb, yb, zb, xa, yb, za);
    for (let jj = 0; jj < nv; jj++) for (let i = 0; i < nu; i++) {
      const a = tipo.a[jj * nu + i], ya = yv(a), u = tipo.u0 + i * h, v = tipo.v0 + jj * h;
      if (i + 1 < nu) { const b = tipo.a[jj * nu + i + 1], yb = yv(b); if (ya !== yb) pared(aX(u + h), aZ(v), aX(u + h), aZ(v + h), Math.min(ya, yb), Math.max(ya, yb)); }
      if (jj + 1 < nv) { const b = tipo.a[(jj + 1) * nu + i], yb = yv(b); if (ya !== yb) pared(aX(u), aZ(v + h), aX(u + h), aZ(v + h), Math.min(ya, yb), Math.max(ya, yb)); }
    }
    const geo = (arr) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); return g; };
    const MT = [M.calle, M.banqueta, M.plaza, M.plaza, M.agua, M.plaza, M.sendero]; // tezontle y jardín: forma exacta aparte
    porTipo.forEach((arr, t) => { if (arr.length) { const g = geo(arr); const m = malla(grupo, MT[t], [g], { sombra: false }); if (t === TIPO.agua) m.renderOrder = 1; } });
    if (fondo.length) malla(grupo, M.fondo, [geo(fondo)], { sombra: false });
    if (caras.length) malla(grupo, M.banqueta, [geo(caras)], { sombra: false });
    // fuera de la zona: plano de ciudad
    const sh = new THREE.Shape([new THREE.Vector2(-1500, -1500), new THREE.Vector2(1500, -1500), new THREE.Vector2(1500, 1500), new THREE.Vector2(-1500, 1500)]);
    sh.holes.push(new THREE.Path([new THREE.Vector2(aX(U0), -aZ(V0)), new THREE.Vector2(aX(U0), -aZ(V1)), new THREE.Vector2(aX(U1), -aZ(V1)), new THREE.Vector2(aX(U1), -aZ(V0))]));
    const lejos = new THREE.Mesh(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2), M.banqueta.clone());
    { const p = lejos.geometry.attributes.position.array, uv = lejos.geometry.attributes.uv.array; for (let k = 0; k < uv.length / 2; k++) { uv[2 * k] = p[3 * k] / 2; uv[2 * k + 1] = p[3 * k + 2] / 2; } }
    lejos.material.normalMap = null; lejos.material.color.set(0x8f8a82);
    lejos.position.y = 0.0; lejos.receiveShadow = true; grupo.add(lejos);
  }

  // --- pintura vial (SUPUESTO, no hay levantamiento: mayor = doble amarilla continua al centro y carriles
  // de 3.4 m con trazo blanco 3 m / hueco 5 m; menor = trazo amarillo al centro; vía del tren sin pintura).
  // Sólo sobre celdas de calle y no dentro de los cruces (donde la perpendicular vuelve a caer en calle).
  {
    const pintura = (col, sem) => new THREE.MeshStandardMaterial({ map: T.tex(T.pinturaVial(col, sem)), roughness: 0.55, alphaTest: 0.45, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const RAYAS = { mayor: [[-0.13, 0.11, 'am', 0], [0.13, 0.11, 'am', 0], [-3.4, 0.12, 'bl', 1], [3.4, 0.12, 'bl', 1], [-6.8, 0.12, 'bl', 1], [6.8, 0.12, 'bl', 1]], menor: [[0, 0.11, 'am', 1]] };
    const pos = { am: [], bl: [] }, uvs = { am: [], bl: [] };
    const esCalle = (u, v) => { const i = tipo.i(u, v); return i >= 0 && tipo.a[i] === TIPO.calle; };
    for (const [k, rayas] of Object.entries(RAYAS)) for (const l of D.calles[k]) {
      const pts = pares(l); let s = 0;
      for (let q = 0; q + 1 < pts.length; q++) {
        const [a, b] = [pts[q], pts[q + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.01) continue;
        const du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, nu = -dv, nv = du, paso = 1;
        for (let t0 = 0; t0 < L; t0 += paso, s += paso) {
          const t1 = Math.min(L, t0 + paso), um = a[0] + du * (t0 + t1) / 2, vm = a[1] + dv * (t0 + t1) / 2, R = HW[k] + 1.5;
          if (esCalle(um + nu * R, vm + nv * R) || esCalle(um - nu * R, vm - nv * R)) continue; // cruce
          for (const [off, w, c, trazo] of rayas) {
            if (trazo && (s % 8) >= 3) continue;
            if (!esCalle(um + nu * off, vm + nv * off)) continue;
            for (const [tt, ee] of [[t0, -1], [t1, -1], [t1, 1], [t0, -1], [t1, 1], [t0, 1]]) {
              const o = off + ee * w / 2, u = a[0] + du * tt + nu * o, v = a[1] + dv * tt + nv * o;
              pos[c].push(aX(u), 0.02, aZ(v)); uvs[c].push((ee + 1) / 2, (s + tt - t0) / 2);
            }
          }
        }
      }
    }
    for (const [c, col, sem] of [['am', '#e8b62c', 7], ['bl', '#ecebe4', 5]]) {
      if (!pos[c].length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos[c], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs[c], 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos[c].length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      malla(grupo, pintura(col, sem), [g], { uv: false, sombra: false });
    }
  }

  // --- charcos de luz de las luminarias reales (D.postes; foco a 1.45 m del fuste, como en recorrido.js):
  // calcomanía aditiva que sólo se prende de noche (userData.noche); nada de luces puntuales (rendimiento)
  if (D.postes && D.postes.length) {
    const pos = [], uv = [], R = 7.5;
    for (const [u, v] of D.postes) {
      const x = aX(u) + 1.45, z = aZ(v), i = tipo.i(aU(x), aV(z));
      if (i < 0) continue;
      const y = ALTO_T[tipo.a[i]] + 0.1; // el piso de plaza real queda a +0.20
      for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) { pos.push(x + a * R, y, z + b * R); uv.push((a + 1) / 2, (b + 1) / 2); }
    }
    if (pos.length) {
      const grad = T.lienzo(64, (g, n) => { const gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(0.25, 'rgba(255,255,255,.55)'); gr.addColorStop(0.6, 'rgba(255,255,255,.14)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = '#000'; g.fillRect(0, 0, n, n); g.fillStyle = gr; g.fillRect(0, 0, n, n); });
      const tg = new THREE.CanvasTexture(grad); tg.colorSpace = THREE.SRGBColorSpace;
      const mc = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1, emissive: 0xffc98a, emissiveMap: tg, emissiveIntensity: 0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
      mc.userData.noche = 1.6; mc.userData.soloNoche = true; mc.visible = false; mc.envMapIntensity = 0;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)), 3));
      const m = new THREE.Mesh(g, mc); m.renderOrder = 3; grupo.add(m);
    }
  }

  // --- formas exactas: agua con borde de piedra, tezontle con canto de acero
  {
    const ccw = (pts) => { let a = 0; for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a < 0 ? pts.slice().reverse() : pts; };
    const normales = (pts) => pts.map((p, k) => {
      const a = pts[(k + pts.length - 1) % pts.length], b = pts[(k + 1) % pts.length];
      const n1 = [p[1] - a[1], -(p[0] - a[0])], n2 = [b[1] - p[1], -(b[0] - p[0])];
      const l1 = Math.hypot(...n1) || 1, l2 = Math.hypot(...n2) || 1, n = [n1[0] / l1 + n2[0] / l2, n1[1] / l1 + n2[1] / l2], l = Math.hypot(...n) || 1;
      return [n[0] / l, n[1] / l];
    });
    const forma = (pts, y) => {
      const sh = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(aX(u), -aZ(v))));
      const g = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).toNonIndexed(); g.translate(0, y, 0); return g;
    };
    // banda entre dos desfases (dentro: −, fuera: +) con caras laterales hasta yb
    const banda = (pts, di, de, y, yb) => {
      const n = normales(pts), P = [];
      const pt = (k, d) => [aX(pts[k][0] + n[k][0] * d), aZ(pts[k][1] + n[k][1] * d)];
      for (let k = 0; k < pts.length; k++) {
        const j = (k + 1) % pts.length, a0 = pt(k, di), a1 = pt(j, di), b0 = pt(k, de), b1 = pt(j, de);
        P.push(a0[0], y, a0[1], b0[0], y, b0[1], b1[0], y, b1[1], a0[0], y, a0[1], b1[0], y, b1[1], a1[0], y, a1[1]);
        P.push(a0[0], yb, a0[1], a0[0], y, a0[1], a1[0], y, a1[1], a0[0], yb, a0[1], a1[0], y, a1[1], a1[0], yb, a1[1]);
        P.push(b0[0], 0.15, b0[1], b1[0], y, b1[1], b0[0], y, b0[1], b0[0], 0.15, b0[1], b1[0], 0.15, b1[1], b1[0], y, b1[1]);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g;
    };
    const piedra = new THREE.MeshStandardMaterial({ color: 0xece8df, roughness: 0.7, side: THREE.DoubleSide }); piedra.userData.esc = 1;
    const sup = [], bordes = [];
    // el río: polilínea abierta → polígono cerrado de 2.6 m de ancho
    const rio = pares(P.rio).filter((p, k, a) => !k || Math.hypot(p[0] - a[k - 1][0], p[1] - a[k - 1][1]) > 0.3), izq = [], der = [];
    rio.forEach((p, k) => {
      const a = rio[Math.max(0, k - 1)], b = rio[Math.min(rio.length - 1, k + 1)], du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv) || 1;
      izq.push([p[0] - dv / l * 1.3, p[1] + du / l * 1.3]); der.push([p[0] + dv / l * 1.3, p[1] - du / l * 1.3]);
    });
    for (const a of [...aguas, [...izq, ...der.reverse()]]) { const p = ccw(a); sup.push(forma(p, -0.08)); bordes.push(banda(p, -0.45, 0.5, 0.2, -0.5)); }
    malla(grupo, M.agua, sup, { sombra: false }).renderOrder = 1;
    malla(grupo, piedra, bordes, { uv: false });
    M.tezontle.polygonOffset = true; M.tezontle.polygonOffsetFactor = -2; M.tezontle.polygonOffsetUnits = -2;
    const tz = [], cantos = [];
    for (const t of P.tezontle) { const p = ccw(pares(t)); tz.push(forma(p, 0.15)); cantos.push(banda(p, -0.04, 0.04, 0.19, 0.15)); }
    malla(grupo, M.tezontle, tz, { sombra: false });
    // jardín: franjas de plantas (rectángulos exactos) y el rectángulo de jardines
    M.jardin.polygonOffset = true; M.jardin.polygonOffsetFactor = -1; M.jardin.polygonOffsetUnits = -1;
    const jr = P.jardines, rects = [[[jr[0], jr[1]], [jr[2], jr[1]], [jr[2], jr[3]], [jr[0], jr[3]]]];
    for (const q of P.plantas) {
      const du = q[2] - q[0], dv = q[3] - q[1], L = Math.hypot(du, dv) || 1, w = q[4] / 2, nu = -dv / L * w, nv = du / L * w, eu = du / L * w, ev = dv / L * w;
      rects.push([[q[0] - eu + nu, q[1] - ev + nv], [q[0] - eu - nu, q[1] - ev - nv], [q[2] + eu - nu, q[3] + ev - nv], [q[2] + eu + nu, q[3] + ev + nv]]);
    }
    const js = [];
    for (const rr of rects) { const p = ccw(rr); js.push(forma(p, 0.15)); cantos.push(banda(p, -0.04, 0.04, 0.19, 0.15)); }
    malla(grupo, M.jardin, js, { sombra: false });
    malla(grupo, new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }), cantos, { uv: false, sombra: false });
  }

  // --- BIM
  const buf = await (await fetch(raiz + '/' + R.archivo)).arrayBuffer();
  const porMat = {}, o = R.origen;
  // vanos de puerta (en cualquier piso): por celda de 0.5 m (u,v), los rangos de altura [z0, z1] de las hojas de puerta;
  // un muro o panel cuyo centro cae en ese rango no estorba (se pasa). Así se entra a cada depa por su puerta.
  const vanos = new Map(), kV = (u, v) => Math.floor(u * 2) * 8192 + Math.floor(v * 2);
  for (const r of R.grupos) {
    if (r.categoria !== 'doors' || r.programa === 'sitio' || r.programa === 'estacionamiento') continue;
    const d = new Float32Array(buf, r.offset, r.floats);
    for (let i = 0; i + 8 < d.length; i += 9) {
      const z0 = Math.min(d[i + 2], d[i + 5], d[i + 8]) + o[2], z1 = Math.max(d[i + 2], d[i + 5], d[i + 8]) + o[2];
      for (let k = 0; k < 9; k += 3) for (const [a2, b2] of [[0, 0], [0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]]) {
        const key = kV(d[i + k] + o[0] + a2, d[i + k + 1] + o[1] + b2), l = vanos.get(key);
        if (!l) vanos.set(key, [z0, z1]); else { l[0] = Math.min(l[0], z0); l[1] = Math.max(l[1], z1); }
      }
    }
  }
  const enVano = (u, v, z) => { const l = vanos.get(kV(u, v)); return !!l && z > l[0] - 0.3 && z < l[1] - 0.15; };
  for (const r of R.grupos) {
    if (r.programa === 'sitio' || r.programa === 'estacionamiento') continue;
    let src = new Float32Array(buf, r.offset, r.floats);
    // losas a nivel de suelo (todo el triángulo bajo 0.3 m): las quita el suelo del juego (evita parpadeo)
    if (r.categoria === 'floors') {
      const keep = [];
      for (let i = 0; i < src.length; i += 9) if (Math.max(src[i + 2], src[i + 5], src[i + 8]) + o[2] > 0.3) for (let k = 0; k < 9; k++) keep.push(src[i + k]);
      src = new Float32Array(keep); if (!src.length) continue;
    }
    const pos = new Float32Array(src.length);
    for (let i = 0; i < src.length; i += 3) {
      const u = src[i] + o[0], v = src[i + 1] + o[1], z = src[i + 2] + o[2];
      pos[i] = aX(u); pos[i + 1] = z + 0.15; pos[i + 2] = aZ(v);
    }
    // altura y bloqueo
    const muro = r.categoria === 'walls' || r.categoria === 'columns' || r.categoria === 'chacuacos' || r.categoria === 'windows' || r.categoria === 'curtainPanels' || r.categoria === 'chimeneas';
    for (let i = 0; i < src.length; i += 9) {
      let z0 = Infinity, z1 = -Infinity;
      for (let k = 0; k < 9; k += 3) { z0 = Math.min(z0, src[i + k + 2] + o[2]); z1 = Math.max(z1, src[i + k + 2] + o[2]); }
      // muestreo del triángulo cada ~0.5 m
      const A = [src[i] + o[0], src[i + 1] + o[1]], B = [src[i + 3] + o[0], src[i + 4] + o[1]], C = [src[i + 6] + o[0], src[i + 7] + o[1]];
      const L = Math.max(Math.hypot(B[0] - A[0], B[1] - A[1]), Math.hypot(C[0] - A[0], C[1] - A[1]), Math.hypot(C[0] - B[0], C[1] - B[1]));
      const n = Math.min(60, Math.ceil(L / 0.45) + 1);
      for (let a = 0; a <= n; a++) for (let b = 0; a + b <= n; b++) {
        const s = a / n, q = b / n, u = A[0] + (B[0] - A[0]) * s + (C[0] - A[0]) * q, v = A[1] + (B[1] - A[1]) * s + (C[1] - A[1]) * q;
        sombraEn(u, v, z0, z1);
        if (muro && z0 < 1.9 && z1 > 0.3 && !enVano(u, v, 1)) { const k = bloq.i(u, v); if (k >= 0) bloq.a[k] = 1; }
      }
    }
    if (r.categoria !== 'doors') {
      const piso = /floors|stairs|roofs/.test(r.categoria);
      if (piso) col.agrega(pos, 'piso');
      else { // muros: fuera los triángulos bajos que caen en un vano de puerta
        const keep = [];
        for (let i = 0; i + 8 < src.length; i += 9) {
          const u = (src[i] + src[i + 3] + src[i + 6]) / 3 + o[0], v = (src[i + 1] + src[i + 4] + src[i + 7]) / 3 + o[1], zc = (src[i + 2] + src[i + 5] + src[i + 8]) / 3 + o[2];
          if (enVano(u, v, zc)) continue;
          for (let k = 0; k < 9; k++) keep.push(pos[i + k]);
        }
        col.agrega(keep, 'muro');
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.computeVertexNormals();
    const clave = MAT_BIM[r.programa + '/' + r.categoria] || 'losa';
    (porMat[clave] ||= []).push(g);
  }
  for (const [k, gs] of Object.entries(porMat)) malla(grupo, M[k], gs);

  // --- aro: losa anular amarilla a +10.03 con barandal de vidrio y columnas blancas (ANILLO, COLUMNAS)
  {
    const A = G.ANILLO, c = [aX(A.u), aZ(A.v)], y = A.z + 0.15;
    const top = new THREE.RingGeometry(A.ri, A.re, 256, 1).rotateX(-Math.PI / 2).translate(c[0], y, c[1]);
    const bot = new THREE.RingGeometry(A.ri, A.re, 256, 1).rotateX(Math.PI / 2).translate(c[0], y - A.canto, c[1]);
    const canto = (r) => new THREE.CylinderGeometry(r, r, A.canto, 256, 1, true).translate(c[0], y - A.canto / 2, c[1]);
    const ci = canto(A.ri); ci.scale(1, 1, 1);
    malla(grupo, M.amarillo, [top], { uv: false });
    col.agrega(top.toNonIndexed().attributes.position.array, 'piso');
    const mb = M.blanco; malla(grupo, mb, [bot.toNonIndexed(), canto(A.re).toNonIndexed(), ci.toNonIndexed()], { uv: false });
    const bar = (r) => new THREE.CylinderGeometry(r, r, A.baranda, 256, 1, true).translate(c[0], y + A.baranda / 2, c[1]);
    for (const b of [bar(A.ri + 0.1), bar(A.re - 0.1)]) col.agrega(b.toNonIndexed().attributes.position.array, 'muro');
    const mv = new THREE.MeshStandardMaterial({ color: 0xcfe0e6, roughness: 0.05, metalness: 0.3, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false });
    const bv = new THREE.Mesh(mergeGeometries([bar(A.ri + 0.1), bar(A.re - 0.1)]), mv); bv.renderOrder = 2; grupo.add(bv);
    const pas = (r) => new THREE.TorusGeometry(r, 0.035, 6, 256).rotateX(Math.PI / 2).translate(c[0], y + A.baranda, c[1]);
    malla(grupo, mb, [pas(A.ri + 0.1).toNonIndexed(), pas(A.re - 0.1).toNonIndexed()], { uv: false });
    const cols = [];
    for (const [u, v] of G.COLUMNAS) {
      if (G.enEdificio(u, v)) continue;
      cols.push(new THREE.CylinderGeometry(0.4, 0.4, y - A.canto, 16, 1).translate(aX(u), (y - A.canto) / 2, aZ(v)).toNonIndexed());
      bloq.franja([[u, v], [u, v]], 0.4, (i) => { bloq.a[i] = 1; });
    }
    malla(grupo, mb, cols, { uv: false });
    // sombra: anillo
    for (let t = 0; t < 360; t += 0.4) for (let r = A.ri; r <= A.re; r += 0.7) {
      const a = t * Math.PI / 180; sombraEn(A.u + Math.cos(a) * r, A.v + Math.sin(a) * r, A.z - A.canto, A.z + A.baranda);
    }
  }

  // --- columnas de la estructura de vivienda que llegan al piso (PAI.columnas: u, v, altura)
  {
    const gs = [];
    for (const [u, v, h] of P.columnas) {
      gs.push(new THREE.BoxGeometry(0.35, h, 0.35).translate(aX(u), h / 2 + 0.15, aZ(v)).toNonIndexed());
      bloq.franja([[u, v], [u, v]], 0.3, (i) => { bloq.a[i] = 1; });
    }
    malla(grupo, M.blanco, gs, { uv: false });
  }

  // --- contexto urbano: edificios extruidos con fachada de barrio y tinacos
  {
    const PAL = ['#f1d9c4', '#e9c7c9', '#d9e3cf', '#f3e3b5', '#cfdde6', '#efe7dc', '#e6cfb6', '#c9d6c8', '#f0c9a8', '#ddd2e6'];
    const muros = [], murosPB = [], techos = [], tinacos = [];
    const r = T.azar(55), col = new THREE.Color();
    const enPredio = (u, v) => u > 446 && u < 561 && v > 320 && v < 490;
    for (const e of D.edificios) {
      const h = e[0], pts = pares(e.slice(1));
      if (pts.every(([u, v]) => enPredio(u, v))) continue; // lo del predio lo pone el BIM
      col.set(PAL[(r() * PAL.length) | 0]).convertSRGBToLinear();
      let ar = 0; for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; ar += p[0] * q[1] - q[0] * p[1]; }
      if (ar < 0) pts.reverse(); // antihorario en (u,v): la normal exterior de cada lado es (dv, −du)
      const P2 = [], C2 = [], UV = [], PB2 = [], UVB = [], CB = [];
      let s = 0;
      for (let k = 0; k < pts.length; k++) {
        const [u0, v0] = pts[k], [u1, v1] = pts[(k + 1) % pts.length], L = Math.hypot(u1 - u0, v1 - v0);
        const x0 = aX(u0), z0 = aZ(v0), x1 = aX(u1), z1 = aZ(v1);
        // orden de vértices con normal hacia afuera (en mundo: (dv, 0, du))
        // planta baja (0–3 m) en su propio material; pisos altos repiten cada 3 m
        const hb = Math.min(3, h), L6 = Math.round(L / 6) || 1, k6 = L6 / L; // vanos enteros por lado
        PB2.push(x0, 0, z0, x1, hb, z1, x1, 0, z1, x0, 0, z0, x0, hb, z0, x1, hb, z1);
        UVB.push(0, 0, L * k6, 1, L * k6, 0, 0, 0, 0, 1, L * k6, 1);
        for (let q = 0; q < 6; q++) CB.push(col.r, col.g, col.b);
        if (h > 3.2) {
          P2.push(x0, hb, z0, x1, h, z1, x1, hb, z1, x0, hb, z0, x0, h, z0, x1, h, z1);
          const vh = (h - 3) / 3;
          UV.push(0, 0, L * k6, vh, L * k6, 0, 0, 0, 0, vh, L * k6, vh);
          for (let q = 0; q < 6; q++) C2.push(col.r, col.g, col.b);
        }
        s += L;
      }
      const arma = (P_, UV_, C_) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(P_, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(UV_, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C_, 3));
        g.computeVertexNormals();
        const n = g.attributes.normal, [u0, v0] = pts[0], [u1, v1] = pts[1]; // voltear si quedó hacia adentro
        if (n.getX(0) * (v1 - v0) + n.getZ(0) * (u1 - u0) < 0) {
          const p = g.attributes.position.array, uvA = g.attributes.uv.array;
          for (let k = 0; k < p.length; k += 9) for (let q = 0; q < 3; q++) { const t = p[k + 3 + q]; p[k + 3 + q] = p[k + 6 + q]; p[k + 6 + q] = t; }
          for (let k = 0; k < uvA.length; k += 6) for (let q = 0; q < 2; q++) { const t = uvA[k + 2 + q]; uvA[k + 2 + q] = uvA[k + 4 + q]; uvA[k + 4 + q] = t; }
          g.computeVertexNormals();
        }
        return g;
      };
      murosPB.push(arma(PB2, UVB, CB));
      if (P2.length) muros.push(arma(P2, UV, C2));
      const sh = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(aX(u), -aZ(v))));
      { const tg = new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, h, 0).toNonIndexed(); tg.computeVertexNormals(); if (tg.attributes.normal.getY(0) < 0) { const p = tg.attributes.position.array; for (let k = 0; k < p.length; k += 9) for (let q = 0; q < 3; q++) { const t = p[k + 3 + q]; p[k + 3 + q] = p[k + 6 + q]; p[k + 6 + q] = t; } tg.computeVertexNormals(); } { const az = ['#9b4436', '#a5503f', '#8d8a84', '#7f7b75', '#b9b3a8', '#6f6b66', '#8c3e33'][(r() * 7) | 0]; const ca = new THREE.Color(az).convertSRGBToLinear(), cc = new Float32Array(tg.attributes.position.count * 3); for (let q = 0; q < cc.length; q += 3) { cc[q] = ca.r; cc[q + 1] = ca.g; cc[q + 2] = ca.b; } tg.setAttribute('color', new THREE.BufferAttribute(cc, 3)); } techos.push(tg); }
      // tinaco negro en ~60 %
      if (r() < 0.6) { const c = pts.reduce((a, p) => [a[0] + p[0] / pts.length, a[1] + p[1] / pts.length], [0, 0]); tinacos.push(new THREE.CylinderGeometry(0.55, 0.6, 1.3, 12).translate(aX(c[0]) + (r() - 0.5) * 3, h + 0.65, aZ(c[1]) + (r() - 0.5) * 3).toNonIndexed()); }
      tipo.poli(pts, (i) => { tipo.a[i] = TIPO.banqueta; });
      bloq.poli(pts, (i) => { bloq.a[i] = 1; });
      const z0 = 0; for (const [u, v] of pts) sombraEn(u, v, z0, h);
      zmin.poli(pts, (i) => { zmin.a[i] = Math.min(zmin.a[i], 0); zmax.a[i] = Math.max(zmax.a[i], h); });
    }
    malla(grupo, M.barrio, muros, { uv: false });
    malla(grupo, M.barrioPB, murosPB, { uv: false });
    malla(grupo, M.azotea, techos);
    malla(grupo, new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.6 }), tinacos, { uv: false });
  }

  // agua no se pisa
  for (let k = 0; k < tipo.a.length; k++) if (tipo.a[k] === TIPO.agua) bloq.a[k] = 1;

  // ---------- consultas ----------
  const tipoEn = (x, z) => { const i = tipo.i(aU(x), aV(z)); return i < 0 ? TIPO.banqueta : tipo.a[i]; };
  const superficie = (x, z) => NOMBRE[tipoEn(x, z)];
  const alturaPiso = (x, z) => Math.max(0, ALTO_T[tipoEn(x, z)]);
  const bloqueado = (x, z) => { const i = bloq.i(aU(x), aV(z)); return i < 0 || bloq.a[i] === 1; };
  // ¿algo tapa el sol desde (x,y,z)? marcha por la rejilla de alturas
  const sombraRayo = (x, y, z, sol) => {
    let u = aU(x), v = aV(z), h = y - 0.15;
    const du = sol.x, dv = -sol.z, dh = sol.y, paso = 0.7 / Math.hypot(du, dv);
    for (let k = 0; k < 140; k++) {
      u += du * paso; v += dv * paso; h += dh * paso;
      if (h > 50) return 0;
      const i = zmin.i(u, v); if (i < 0) return 0;
      if (h >= zmin.a[i] && h <= zmax.a[i]) return 1;
    }
    return 0;
  };
  col.cierra();
  return { grupo, M, tipo, bloq, zmin, zmax, sombraEn, superficie, tipoEn, alturaPiso, bloqueado, sombraRayo, col, limites: { x0: aX(U0) + 1, x1: aX(U1) - 1, z0: aZ(V1) + 1, z1: aZ(V0) - 1 } };
}

// listas de vegetación en coordenadas de juego
// ---------- interiores: carga APARTE del BIM de una zona (pantalla de carga en interiores.js) ----------
// prueba(u, v, z, programa, categoria) decide por centroide de cada triángulo. El .bin queda en caché tras la 1.ª carga.
let _bin = null;
export async function cargaZonaBIM(M, prueba, raiz = '..') {
  _bin ||= await (await fetch(raiz + '/' + R.archivo)).arrayBuffer();
  const grupo = new THREE.Group(), porMat = {}, o = R.origen;
  for (const r of R.grupos) {
    const src = new Float32Array(_bin, r.offset, r.floats), keep = [];
    for (let i = 0; i + 8 < src.length; i += 9) {
      const u = (src[i] + src[i + 3] + src[i + 6]) / 3 + o[0], v = (src[i + 1] + src[i + 4] + src[i + 7]) / 3 + o[1], z = (src[i + 2] + src[i + 5] + src[i + 8]) / 3 + o[2];
      if (!prueba(u, v, z, r.programa, r.categoria)) continue;
      for (let k = 0; k < 9; k += 3) keep.push(aX(src[i + k] + o[0]), src[i + k + 2] + o[2] + 0.15, aZ(src[i + k + 1] + o[1]));
    }
    if (!keep.length) continue;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(keep, 3)); g.computeVertexNormals();
    (porMat[MAT_BIM[r.programa + '/' + r.categoria] || 'losa'] ||= []).push(g);
  }
  for (const [k, gs] of Object.entries(porMat)) malla(grupo, M[k], gs);
  return grupo;
}

// celdas de 1 m (u,v) cubiertas por triángulos de un programa/categoría bajo zmax: «estar sobre la losa de X»
export async function mascaraBIM(programa, categoria, zmax, raiz = '..') {
  _bin ||= await (await fetch(raiz + '/' + R.archivo)).arrayBuffer();
  const o = R.origen, celdas = new Set();
  for (const r of R.grupos) {
    if (r.programa !== programa || r.categoria !== categoria) continue;
    const src = new Float32Array(_bin, r.offset, r.floats);
    for (let i = 0; i + 8 < src.length; i += 9) {
      if (Math.max(src[i + 2], src[i + 5], src[i + 8]) + o[2] > zmax) continue;
      const us = [src[i], src[i + 3], src[i + 6]].map((x) => x + o[0]), vs = [src[i + 1], src[i + 4], src[i + 7]].map((y) => y + o[1]);
      for (let u = Math.floor(Math.min(...us)); u <= Math.max(...us); u++) for (let v = Math.floor(Math.min(...vs)); v <= Math.max(...vs); v++) {
        // centro de celda dentro del triángulo
        const x = u + 0.5, y = v + 0.5, d = (vs[1] - vs[2]) * (us[0] - us[2]) + (us[2] - us[1]) * (vs[0] - vs[2]); if (!d) continue;
        const l1 = ((vs[1] - vs[2]) * (x - us[2]) + (us[2] - us[1]) * (y - vs[2])) / d, l2 = ((vs[2] - vs[0]) * (x - us[2]) + (us[0] - us[2]) * (y - vs[2])) / d;
        if (l1 >= -0.05 && l2 >= -0.05 && l1 + l2 <= 1.05) celdas.add(u * 4096 + v);
      }
    }
  }
  return { tiene: (u, v) => celdas.has(Math.floor(u) * 4096 + Math.floor(v)), n: celdas.size };
}

export function vegetacionProyecto() {
  const arb = [];
  for (const [u, v, r] of D.arboles) arb.push({ x: aX(u), z: aZ(v), tipo: 'calle', s: r / 2.2 });
  for (const [u, v, h, r, t] of G.arbolesPai()) arb.push({ x: aX(u), z: aZ(v), tipo: t ? 'jacaranda' : 'fresno', s: h / 6 });
  const plantas = [], agaves = [];
  for (const c of G.plantasDe(2)) {
    const a = c.arbusto; for (let i = 0; i < a.length; i += 4) plantas.push({ x: aX(a[i]), z: aZ(a[i + 1]), y: 0.15, r: Math.min(1.1, a[i + 3] * 0.5) });
    const g = c.agave; for (let i = 0; i < g.length; i += 4) agaves.push({ x: aX(g[i]), z: aZ(g[i + 1]), y: 0.15, s: 0.6 + g[i + 2] });
  }
  return { arb, plantas, agaves };
}
