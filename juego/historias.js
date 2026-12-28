// Tres historias sobre el proyecto real (Gabriel, 2026-12-07). Cada una es una lista de PASOS en orden; juego.js los corre.
// Lugares tomados de los datos: Ecobici CE-537 y CE-536 (ATLAMPA_DATOS.ecobici), locales de la vivienda
// (ATLAMPA_REVIT.subusos.vivienda.comercio), nave industrial = oficinas (BIM 'industria'), pabellones de cultura
// (AtlampaGeo.CULTURA), mercado y huertos en la planta baja de la nave sur. SUPUESTOS: horas, puntos exactos de cada
// paso y la llegada desde Buenavista por la banqueta de Fresno desde Clavel (Buenavista queda al sur).
//
// tipos de paso:  ir (llegar a un punto) · pasa (cruzar una zona) · banca · puesto (comer | despensa) · bici (dejar | tomar)
//                 vuelta (checkpoints bajo el aro) · trabajo (jornada en la oficina, salto de horas) · depa (sube a casa)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HUERTO } from './recorrido.js';

export const ORDEN = ['residente', 'deportista', 'oficinista']; // se abren en este orden al terminar la anterior
export const INDUSTRIA = { u0: 447.6, u1: 489.5, v0: 342.4, v1: 385.6 }; // caja del BIM 'industria'

export function crearHistorias(ctx) {
  const { mundo, MOB, PU, METAS, G, D, aX, aZ, aU, aV } = ctx;
  const A0 = G.ANILLO;
  const libre = (x, z) => !mundo.bloqueado(x, z) && mundo.alturaPiso(x, z) < 0.5;
  // celda libre más cercana a (u, v)
  const cerca = (u, v, R = 10) => {
    for (let r = 0; r <= R; r += 0.5) for (let k = 0; k < Math.max(1, Math.round(r * 8)); k++) {
      const a = k / Math.max(1, Math.round(r * 8)) * 6.2832, uu = u + Math.cos(a) * r, vv = v + Math.sin(a) * r;
      if (libre(aX(uu), aZ(vv))) return { u: uu, v: vv };
    }
    return { u, v };
  };
  const est = Object.fromEntries((D.ecobici || []).map(([id, u, v]) => [id, { id, u, v }]));
  const norte = est['CE-536'], sur = est['CE-537'];
  // estaciones: el punto de acción va a la banqueta libre junto a cada una
  const pNorte = cerca(norte.u, norte.v), pSur = cerca(sur.u, sur.v);
  // bancas del corte y puestos
  const bc = MOB.bancas.filter((b) => b.corte);
  const puestoCerca = (x, z) => PU.lista.slice().sort((m, n) => Math.hypot(m.x - x, m.z - z) - Math.hypot(n.x - x, n.z - z))[0];
  // locales de la vivienda: el centroide de triángulo más cercano al anillo del aro (de paso entre el aro y la nave sur)
  const tri = (window.ATLAMPA_REVIT.subusos?.vivienda?.comercio) || [];
  let loc = null;
  for (const t of tri) {
    const u = (t[0] + t[2] + t[4]) / 3, v = (t[1] + t[3] + t[5]) / 3, d = Math.abs(Math.hypot(u - A0.u, v - A0.v) - 50) + Math.abs(v - 395) * 0.3;
    if (!loc || d < loc.d) loc = { u, v, d };
  }
  const pLoc = loc ? cerca(loc.u, loc.v, 8) : cerca(520, 400);
  // huertos: esquina surponiente de la planta baja de la nave sur (recorrido.HUERTO)
  const pHuerto = cerca((HUERTO.u0 + HUERTO.u1) / 2, (HUERTO.v0 + HUERTO.v1) / 2, 12);
  // oficinas: puerta = celda libre más cercana al lado oriente de la nave industrial, a media altura de la nave
  // oficina = último piso de la nave industrial (losa a 6.3 m, Gabriel 2026-12-07), con acceso al aro por el núcleo
  // «Industria» (nucleos.js). Punto de trabajo: losa libre a ~8 m del núcleo, hacia el centro de la nave.
  const pOfi = (() => {
    const c = mundo.col; if (!c) return null;
    for (let r = 0; r <= 10; r += 0.5) for (let k = 0; k < Math.max(1, Math.round(r * 8)); k++) {
      const a = k / Math.max(1, Math.round(r * 8)) * 6.2832, uu = 470 + Math.cos(a) * r, vv = 374 + Math.sin(a) * r, y = c.pisoBajo(aX(uu), aZ(vv), 7);
      if (Math.abs(y - 6.3) < 0.3) { const [sx, sz] = c.empuja(aX(uu), y + 1.2, aZ(vv), 0.4, y); if (!sx && !sz) return { u: uu, v: vv, y }; }
    }
    return null;
  })() || cerca(INDUSTRIA.u1 + 1.5, (INDUSTRIA.v0 + INDUSTRIA.v1) / 2, 14);
  // pabellones de cultura: anillo r0–r1 del aro en los ángulos de AtlampaGeo.CULTURA (grados, desde el centro del aro)
  const C = G.CULTURA;
  const enCultura = (x, z) => {
    const u = aU(x), v = aV(z), r = Math.hypot(u - A0.u, v - A0.v); if (r < C.r0 - 3 || r > C.r1 + 3) return false;
    const a = (Math.atan2(v - A0.v, u - A0.u) * 180 / Math.PI + 360) % 360;
    return C.pabellones.some(([a0, a1]) => a >= a0 && a <= a1);
  };
  const pCultura = (() => { const [a0, a1] = C.pabellones[0], a = (a0 + a1) / 2 * Math.PI / 180, r = (C.r0 + C.r1) / 2; return cerca(A0.u + Math.cos(a) * r, A0.v + Math.sin(a) * r, 12); })();
  // vuelta al aro: 8 marcas a nivel de suelo bajo la losa (r ≈ 43), empezando por la más cercana a la estación norte
  const marcas = [];
  for (let k = 0; k < 8; k++) { const a = k / 8 * 6.2832, p = cerca(A0.u + Math.cos(a) * 43, A0.v + Math.sin(a) * 43, 5); marcas.push(p); }
  const k0 = marcas.reduce((b, p, i) => (Math.hypot(p.u - pNorte.u, p.v - pNorte.v) < Math.hypot(marcas[b].u - pNorte.u, marcas[b].v - pNorte.v) ? i : b), 0);
  const vuelta = [...marcas.slice(k0), ...marcas.slice(0, k0)];
  const depa = METAS.find((q) => q.id === 'depa');
  const inicioEn = (p, haciaU, haciaV) => ({ x: aX(p.u), z: aZ(p.v), yaw: Math.atan2(-(aX(haciaU) - aX(p.u)), -(aZ(haciaV) - aZ(p.v))) });
  const puestoDe = (b) => { const p = puestoCerca(b.x, b.z); return { u: aU(p.x), v: aV(p.z), p }; };

  const H = {
    residente: {
      hora: 15.5, dia: 132, llegada: true,
      inicio: { x: aX(437.6), z: aZ(452), yaw: -Math.PI / 2 },
      pasos: () => {
        const b = bc.slice().sort((p, q) => Math.hypot(p.x - aX(437.6), p.z - aZ(452)) - Math.hypot(q.x - aX(437.6), q.z - aZ(452)))[0] || MOB.bancas[0];
        return [
          { tipo: 'banca', u: aU(b.x), v: aV(b.z), r: 1.6, b },
          { tipo: 'puesto', modo: 'comer', r: 2.4, ...puestoDe(b) },
          { tipo: 'depa', ...depa },
        ];
      },
    },
    deportista: {
      hora: 7.0, dia: 132,
      inicio: inicioEn(cerca(pNorte.u + 3.5, pNorte.v), A0.u, A0.v), // a un lado de la estación, viendo al aro
      pasos: () => [
        { tipo: 'bici', modo: 'dejar', logro: 'bici-llega', u: pNorte.u, v: pNorte.v, r: 2.5 },
        { tipo: 'vuelta', marcas: vuelta, logro: 'vuelta-aro', r: 4 },
        { tipo: 'pasa', logro: 'locales', u: pLoc.u, v: pLoc.v, r: 5 },
        { tipo: 'pasa', logro: 'horticultura', u: pHuerto.u, v: pHuerto.v, r: 6 },
        { tipo: 'puesto', modo: 'despensa', r: 2.4, ...(() => { const p = puestoCerca(aX(pHuerto.u), aZ(pHuerto.v)); return { u: aU(p.x), v: aV(p.z), p }; })() },
        { tipo: 'bici', modo: 'tomar', logro: 'bici-sale', u: pSur.u, v: pSur.v, r: 2.5, fin: true },
      ],
    },
    oficinista: {
      hora: 8.5, dia: 132,
      inicio: { x: aX(437.6), z: aZ(296), yaw: 0 }, // mirando al norte, hacia el predio; banqueta de Fresno a la altura de Clavel, viniendo de Buenavista
      pasos: () => {
        const b = bc.slice().sort((p, q) => Math.hypot(p.x - aX(pOfi.u), p.z - aZ(pOfi.v)) - Math.hypot(q.x - aX(pOfi.u), q.z - aZ(pOfi.v)))[0] || MOB.bancas[0];
        return [
          { tipo: 'pasa', logro: 'buenavista', u: 437.6, v: 316, r: 4 },
          { tipo: 'trabajo', u: pOfi.u, v: pOfi.v, y: pOfi.y, r: 2.6, hora: 14.0 },
          { tipo: 'puesto', modo: 'comer', r: 2.4, ...puestoDe(b) },
          { tipo: 'banca', u: aU(b.x), v: aV(b.z), r: 1.6, b },
          { tipo: 'pasa', logro: 'cultura', u: pCultura.u, v: pCultura.v, r: 6 },
          { tipo: 'trabajo', u: pOfi.u, v: pOfi.v, y: pOfi.y, r: 2.6, hora: 18.5 },
          { tipo: 'bici', modo: 'tomar', logro: 'bici-sale', u: pSur.u, v: pSur.v, r: 2.5, fin: true },
        ];
      },
    },
  };
  return { H, enCultura, HUERTO, estaciones: [norte, sur], ejes: { pNorte, pSur, pLoc, pHuerto, pOfi, pCultura, vuelta } };
}

// ---------- estaciones de bici compartida: barra de anclaje y bicis genéricas (sin marca) ----------
export function estacionesBici(estaciones, aX, aZ, mundo) {
  const grupo = new THREE.Group();
  const acero = new THREE.MeshStandardMaterial({ color: 0x54585c, roughness: 0.4, metalness: 0.7 });
  const cuadro = new THREE.MeshStandardMaterial({ color: 0xc8352b, roughness: 0.45, metalness: 0.2 });
  const llanta = new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.8 });
  const gA = [], gC = [], gL = [];
  for (const e of estaciones) {
    // la barra corre a lo largo de la banqueta (eje v de Fresno = eje z del juego)
    const x0 = aX(e.u), z0 = aZ(e.v), m = new THREE.Matrix4().makeTranslation(x0, 0.15, z0);
    gA.push(new THREE.BoxGeometry(0.12, 0.12, 6).translate(0, 0.08, 0).applyMatrix4(m));
    gA.push(new THREE.BoxGeometry(0.5, 1.6, 0.25).translate(0, 0.8, -3.3).applyMatrix4(m)); // tótem
    for (let k = 0; k < 7; k++) {
      const z = -2.6 + k * 0.85, b = new THREE.Matrix4().makeTranslation(x0, 0.15, z0 + z);
      if (k % 3 === 2) { gA.push(new THREE.BoxGeometry(0.1, 0.7, 0.1).translate(0.5, 0.35, 0).applyMatrix4(b)); continue; } // anclaje vacío
      for (const dx of [-0.52, 0.52]) gL.push(new THREE.TorusGeometry(0.32, 0.035, 6, 18).rotateY(Math.PI / 2).translate(dx + 0.5, 0.34, 0).applyMatrix4(b));
      gC.push(new THREE.BoxGeometry(0.95, 0.05, 0.05).translate(0.5, 0.62, 0).applyMatrix4(b));
      gC.push(new THREE.BoxGeometry(0.05, 0.55, 0.05).rotateZ(0.35).translate(0.35, 0.5, 0).applyMatrix4(b));
      gC.push(new THREE.BoxGeometry(0.05, 0.5, 0.05).rotateZ(-0.3).translate(0.85, 0.55, 0).applyMatrix4(b));
      gC.push(new THREE.BoxGeometry(0.06, 0.06, 0.5).translate(0.92, 0.9, 0).applyMatrix4(b)); // manubrio
      gC.push(new THREE.BoxGeometry(0.4, 0.2, 0.32).translate(1.05, 0.78, 0).applyMatrix4(b)); // canasta
      gA.push(new THREE.BoxGeometry(0.22, 0.05, 0.12).translate(0.25, 0.85, 0).applyMatrix4(b)); // asiento
    }
  }
  const malla = (gs, mat) => { if (!gs.length) return; const me = new THREE.Mesh(mergeGeometries(gs), mat); me.castShadow = true; me.receiveShadow = true; grupo.add(me); };
  malla(gA, acero); malla(gC, cuadro); malla(gL, llanta);
  return grupo;
}
