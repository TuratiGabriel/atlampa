// Núcleos de circulación vertical de la vivienda y el comercio: elevador con una parada en cada losa REAL.
// Centros: los de la infraestructura del visor (NUCLEOS, abajo); el BIM de vivienda no trae escaleras.
// Paradas: se buscan con la colisión (colision.js): en cada nivel donde hay losa a ≤ 5 m del centro, el punto libre
// más cercano al centro. La planta baja es el terreno. SUPUESTO: un solo elevador por núcleo, que llega a todo nivel.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ESCALON } from './colision.js';

// copia de atlampa-infraestructura.js (hidrosanitaria.nucleos: nombre, centro u,v) para no cargar ese archivo (≈ 0.6 MB)
const NUCLEOS = [['Vivienda N1', 478, 444], ['Vivienda N2', 493, 456], ['Vivienda N3', 507, 453], ['Vivienda E1', 520, 438], ['Vivienda C1', 486, 390],
  ['Vivienda C2', 501, 385], ['Vivienda S1', 514, 370], ['Vivienda S2', 505, 345], ['Comercio norte', 542, 450], ['Comercio sur', 535, 365],
  // SUPUESTO (Gabriel: oficina en el último piso de la industria con acceso al aro): núcleo en la esquina norponiente de la
  // nave industrial, bajo el aro; paradas PB, 3.2, 6.3 (oficina) y cubierta del aro
  ['Industria', 476, 384, 7, true]].map(([nombre, u, v, tope = 99, aro = false]) => ({ nombre, centro: [u, v], tope, aro }));

export function crearNucleos(mundo, aX, aZ) {
  const fuente = NUCLEOS;
  const col = mundo.col, lista = [];
  const libre = (x, y, z) => { for (const h of [ESCALON + 0.3, 1.35]) { const [a, b] = col.empuja(x, y + h, z, 0.35, y); if (Math.abs(a) + Math.abs(b) > 1e-3) return false; } return true; };
  for (const n of fuente) {
    const cx = aX(n.centro[0]), cz = aZ(n.centro[1]);
    // niveles: losas bajo el centro y alrededor (barrido de arriba abajo)
    const niveles = new Set();
    for (let r = 0; r <= 5; r += 1) for (let a = 0; a < 8; a++) {
      const x = cx + Math.cos(a * 0.785) * r, z = cz + Math.sin(a * 0.785) * r; let y = 80;
      for (let k = 0; k < 30; k++) { const f = col.pisoBajo(x, z, y); if (!isFinite(f)) break; if (f > 2) niveles.add(Math.round(f * 10) / 10); y = f - 1.2; }
      if (r === 0) break;
    }
    // unir niveles a menos de 0.8 m (pretiles, escalones) quedándose con el más alto
    const ord = [...niveles].sort((p, q) => p - q), lv = [];
    for (const y of ord) { if (lv.length && y - lv[lv.length - 1] < 0.8) lv[lv.length - 1] = y; else lv.push(y); }
    while (lv.length && lv[lv.length - 1] > n.tope) lv.pop(); // Industria: sólo sus losas (encima hay vivienda)
    const paradas = [];
    // planta baja: el terreno libre más cercano
    for (let r = 0; r <= 8 && !paradas.length; r += 0.5) for (let a = 0; a < 16; a++) {
      const x = cx + Math.cos(a * 0.393) * r, z = cz + Math.sin(a * 0.393) * r, y = mundo.alturaPiso(x, z);
      if (!mundo.bloqueado(x, z) && col.pisoBajo(x, z, y + 0.05) <= y + 0.05 && libre(x, y, z)) { paradas.push({ x, y, z }); break; }
      if (r === 0) break;
    }
    // en cada losa: el punto libre más cercano al centro que esté CONECTADO a un área grande (pasillo), no dentro del
    // cubo cerrado del elevador: búsqueda en anchura de ≤ 260 celdas de 0.5 m sobre la misma losa
    const conectado = (x0, y0, z0) => {
      const h = 0.5, vistos = new Set(['0,0']), q = [[0, 0]]; let n = 0;
      while (q.length && n < 260) {
        const [i, j] = q.shift(); n++;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (i + di) + ',' + (j + dj); if (vistos.has(k)) continue; vistos.add(k);
          const x = x0 + (i + di) * h, z = z0 + (j + dj) * h, f = col.pisoBajo(x, z, y0 + 0.55);
          if (Math.abs(f - y0) < 0.6 && libre(x, f, z)) q.push([i + di, j + dj]);
        }
      }
      return n >= 260;
    };
    for (const y0 of lv) {
      let hecho = false;
      for (let r = 0; r <= 7 && !hecho; r += 0.5) for (let a = 0; a < 16; a++) {
        const x = cx + Math.cos(a * 0.393) * r, z = cz + Math.sin(a * 0.393) * r, f = col.pisoBajo(x, z, y0 + 0.1);
        if (Math.abs(f - y0) < 0.12 && libre(x, f, z) && conectado(x, f, z)) { paradas.push({ x, y: f, z }); hecho = true; break; }
        if (r === 0) break;
      }
    }
    if (n.aro) { // parada en la cubierta del aro: el punto del anillo (radio medio) que mira al núcleo
      const A = window.AtlampaGeo.ANILLO, au = n.centro[0] - A.u, av = n.centro[1] - A.v, l = Math.hypot(au, av), r = (A.ri + A.re) / 2;
      const x = aX(A.u + au / l * r), z = aZ(A.v + av / l * r), f = col.pisoBajo(x, z, A.z + 1);
      if (isFinite(f)) paradas.push({ x, y: f, z });
    }
    if (paradas.length > 1) lista.push({ nombre: n.nombre, x: cx, z: cz, paradas });
  }

  // señal visible desde lejos: columna de luz tenue en el centro y un aro luminoso en cada parada
  const grupo = new THREE.Group(), aros = [], cols = [];
  for (const n of lista) {
    const y0 = n.paradas[0].y, y1 = n.paradas[n.paradas.length - 1].y + 2.6;
    cols.push(new THREE.CylinderGeometry(0.06, 0.06, y1 - y0, 6, 1, true).translate(n.x, (y0 + y1) / 2, n.z));
    for (const p of n.paradas) aros.push(new THREE.TorusGeometry(0.55, 0.05, 6, 40).rotateX(Math.PI / 2).translate(p.x, p.y + 0.04, p.z));
  }
  if (aros.length) {
    const luz = new THREE.MeshBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false });
    grupo.add(new THREE.Mesh(mergeGeometries(aros), luz));
    grupo.add(new THREE.Mesh(mergeGeometries(cols), new THREE.MeshBasicMaterial({ color: 0x7fe7ff, transparent: true, opacity: 0.25, depthWrite: false, toneMapped: false })));
  }
  // parada a la mano (≤ 1.3 m en planta y en el mismo nivel)
  const cerca = (x, y, z) => {
    for (const n of lista) for (let k = 0; k < n.paradas.length; k++) {
      const p = n.paradas[k]; if (Math.abs(p.y - y) < 0.6 && Math.hypot(p.x - x, p.z - z) < 1.3) return { n, k };
    }
    return null;
  };
  return { lista, grupo, cerca };
}
