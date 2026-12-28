// Autos: tránsito por los flujos de OSM (ATLAMPA_DATOS.flujos: [nombre, sentido único 1/0, polilínea u,v]) y estacionados.
// Tres carrocerías genéricas (sedán, compacto, camioneta) + taxi blanco con la mitad trasera rosa y copete (sin letras ni
// logotipos); instanciados por pieza. Defensas y estribo oscuros; faros y calaveras se prenden de noche.
// Ceden el paso: si el jugador está en su carril adelante, frenan. SUPUESTOS: carriles a ±1.7 m, 22–32 km/h.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { azar } from './texturas.js';

const perfil = (pts) => { const s = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); return s; };
const ext = (pts, ancho, bisel) => new THREE.ExtrudeGeometry(perfil(pts), { depth: ancho - bisel * 2, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel, bevelSegments: 3, curveSegments: 4 })
  .translate(0, 0, -(ancho - bisel * 2) / 2); // ya es no indexada
const MODELOS = {
  sedan: { cuerpo: [[-2.15, 0.32], [2.15, 0.32], [2.2, 0.62], [2.05, 0.82], [0.95, 0.9], [-1.75, 0.92], [-2.18, 0.85]], ancho: 1.74, cabina: [[1.0, 0.88], [0.45, 1.36], [-0.95, 1.4], [-1.68, 0.9]], techo: [[0.5, 1.33], [-0.95, 1.37], [-0.95, 1.44], [0.42, 1.41]], ruedas: 1.35, r: 0.32 },
  compacto: { cuerpo: [[-1.75, 0.3], [1.75, 0.3], [1.8, 0.62], [1.6, 0.82], [0.7, 0.9], [-1.55, 0.92], [-1.78, 0.8]], ancho: 1.64, cabina: [[0.78, 0.88], [0.25, 1.42], [-1.2, 1.44], [-1.55, 0.9]], techo: [[0.3, 1.4], [-1.2, 1.42], [-1.2, 1.48], [0.25, 1.46]], ruedas: 1.15, r: 0.3 },
  camioneta: { cuerpo: [[-2.4, 0.36], [2.4, 0.36], [2.45, 0.7], [2.25, 0.95], [1.5, 1.05], [-2.4, 1.1]], ancho: 1.86, cabina: [[1.55, 1.02], [1.05, 1.72], [-2.3, 1.76], [-2.38, 1.08]], techo: [[1.05, 1.7], [-2.3, 1.74], [-2.3, 1.84], [1.0, 1.8]], ruedas: 1.55, r: 0.36 },
};
// recorta un perfil (polígono x,y) al semiplano x <= xc (Sutherland–Hodgman)
function recorta(pts, xc) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], ai = a[0] <= xc, bi = b[0] <= xc;
    if (ai) out.push(a);
    if (ai !== bi) { const t = (xc - a[0]) / (b[0] - a[0]); out.push([xc, a[1] + (b[1] - a[1]) * t]); }
  }
  return out;
}
const COLORES = ['#e8e8e6', '#b3231d', '#2a2c30', '#8e949a', '#1f3c6e', '#d8c27a', '#f2f2f0', '#5a6066', '#7a1f2b', '#c9cdd1'];

export function autos(D, mundo, aX, aZ, aU, aV) {
  const r = azar(88), grupo = new THREE.Group(), lista = [];
  // pintura: estándar (sin barniz: más barata y más de época); el shader oscurece el bajo de la carrocería
  // y marca dos juntas de puerta, para que la silueta se lea de lejos
  const pintura = (extra = {}) => {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.35, ...extra });
    m.onBeforeCompile = (sh) => {
      sh.vertexShader = 'varying vec3 vLoc;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoc = position;');
      sh.fragmentShader = 'varying vec3 vLoc;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        diffuseColor.rgb *= mix(0.42, 1., smoothstep(0.34, 0.62, vLoc.y));
        float junta = min(abs(vLoc.x - 0.08), abs(vLoc.x + 0.98));
        diffuseColor.rgb *= mix(0.45, 1., smoothstep(0.012, 0.03, junta) + step(0.9, vLoc.y));`);
    };
    m.customProgramCacheKey = () => 'pinturaAuto';
    return m;
  };
  const pint = pintura();
  const rosa = pintura({ color: 0xe0197a }); // rosa mexicano del taxi (SUPUESTO de tono)
  const negro = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.7 }); // defensas, estribo, copete
  const vidrio = new THREE.MeshStandardMaterial({ color: 0x12181d, roughness: 0.05, metalness: 0.9, envMapIntensity: 1.5 });
  const llanta = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.85 });
  const rin = new THREE.MeshStandardMaterial({ color: 0xb8bcc0, roughness: 0.3, metalness: 0.9 });
  const faro = new THREE.MeshStandardMaterial({ color: 0xf2f0e8, emissive: 0xfff2d8, emissiveIntensity: 0 });
  const calavera = new THREE.MeshStandardMaterial({ color: 0x9a1212, emissive: 0xff1a10, emissiveIntensity: 0 });
  faro.userData.noche = 6; calavera.userData.noche = 3; // los prende el ciclo solar de motor.js
  const copete = new THREE.MeshStandardMaterial({ color: 0xf4f2ea, emissive: 0xfff6e0, emissiveIntensity: 0, roughness: 0.4 }); copete.userData.noche = 1.5;
  const piezas = {};
  for (const [k, m] of Object.entries(MODELOS)) {
    const w = m.ancho, rr = m.r, ruedas = [], rines = [];
    for (const [a, b] of [[m.ruedas, w / 2 - 0.12], [m.ruedas, -w / 2 + 0.12], [-m.ruedas, w / 2 - 0.12], [-m.ruedas, -w / 2 + 0.12]]) {
      ruedas.push(new THREE.CylinderGeometry(rr, rr, 0.22, 16).rotateX(Math.PI / 2).translate(a, rr, b).toNonIndexed());
      rines.push(new THREE.CylinderGeometry(rr * 0.6, rr * 0.6, 0.235, 10).rotateX(Math.PI / 2).translate(a, rr, b).toNonIndexed());
    }
    const xf = Math.max(...m.cuerpo.map((p) => p[0])), xt = Math.min(...m.cuerpo.map((p) => p[0])), yf = m.cuerpo[1][1] + 0.28;
    const yb = m.cuerpo[0][1], xm = (xf + xt) / 2;
    piezas[k] = {
      cuerpo: mergeGeometries([ext(m.cuerpo, w, 0.07), ext(m.techo, w - 0.22, 0.03)]),
      // defensas al frente y atrás + estribo bajo las puertas
      negro: mergeGeometries([
        new THREE.BoxGeometry(0.16, 0.2, w - 0.06).translate(xf + 0.02, yb + 0.12, 0),
        new THREE.BoxGeometry(0.16, 0.2, w - 0.06).translate(xt - 0.02, yb + 0.12, 0),
        new THREE.BoxGeometry(xf - xt - 2.1 * m.r - 0.2 > 0 ? (m.ruedas * 2 - 2 * m.r - 0.1) : 0.5, 0.1, w + 0.02).translate(0, yb + 0.05, 0),
      ].map((g) => g.toNonIndexed())),
      // taxi: mitad trasera rosa (sobrepuesta, 1 cm más ancha) y copete en el techo, sin letras
      rosa: ext(recorta(m.cuerpo, xm - 0.25), w + 0.02, 0.07),
      copete: new THREE.BoxGeometry(0.28, 0.12, 0.62).translate(m.techo[1][0] * 0.5 + m.techo[0][0] * 0.5, Math.max(...m.techo.map((p) => p[1])) + 0.07, 0).toNonIndexed(),
      vidrio: ext(m.cabina, w - 0.26, 0.05), llanta: mergeGeometries(ruedas), rin: mergeGeometries(rines),
      faro: mergeGeometries([-1, 1].map((s) => new THREE.BoxGeometry(0.06, 0.1, 0.32).translate(xf + 0.01, yf, s * (w / 2 - 0.3)).toNonIndexed())),
      calavera: mergeGeometries([-1, 1].map((s) => new THREE.BoxGeometry(0.06, 0.12, 0.3).translate(xt - 0.01, yf + 0.05, s * (w / 2 - 0.28)).toNonIndexed())),
    };
  }
  // ---- recorridos: flujos recortados a la zona y desdoblados en carriles
  // fuera del predio: dentro, las calles de OSM (Heliotropo) ya son plaza del proyecto
  const zona = (u, v) => u > 395 && u < 615 && v > 285 && v < 525 && !(u > 445.5 && u < 561 && v > 320 && v < 490.5);
  const carriles = [];
  // intensidad de tránsito por calle = carriles (ambos sentidos) / 6 × densidad leída en Google Maps, tope 1.
  // Densidad: capa de tránsito en vivo de Google Maps, lun 2026-12-07 22:06 (la vista limitada no da el típico):
  //   sin dato 0.85 · verde 1 · verde con naranja 1.1–1.15 · rojo 1.3.  Carriles: los del visor (atlampa-3d-ctx.js
  //   TRAMOS_SITIO: Eulalia Guzmán 3, Fresno 2, Clavel 2); Circuito central 3+3 y lateral 2+2 = SUPUESTO (sin levantamiento).
  const CALLES = {
    'Circuito Interior': [6, 1.1],            // verde con tramos rojos
    'Circuito Interior (lateral)': [4, 1.3],  // rojo / guinda en el cruce con Eulalia Guzmán
    'Av. Profra. Eulalia Guzmán': [3, 1.15],  // verde con tramos naranja
    'Calle del Fresno': [2, 1.1],             // verde, naranja en el cruce con Eulalia Guzmán
    'Calle Clavel': [2, 0.9],                 // verde al poniente de Fresno, sin dato al oriente
  };
  const intensidad = (nombre) => { const [c, g] = CALLES[nombre] || [1, 0.85]; return Math.min(1, c / 6 * g); };
  for (const [nombre, uno, poly] of D.flujos) {
    const k = intensidad(nombre);
    const pts = []; for (let i = 0; i < poly.length; i += 2) pts.push([poly[i], poly[i + 1]]);
    // tramos contiguos dentro de la zona
    let tramo = [];
    const cierra = () => { if (tramo.length > 1) { carriles.push({ pts: tramo, lado: 1.7, k }); if (!uno) carriles.push({ pts: tramo.slice().reverse(), lado: 1.7, k }); } tramo = []; };
    for (let i = 0; i < pts.length; i++) {
      if (i > 0) { // densifica cada 6 m para recortar bien
        const [a, b] = [pts[i - 1], pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.ceil(L / 6));
        for (let k = 1; k <= n; k++) { const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; if (zona(...p)) tramo.push(p); else cierra(); }
      } else if (zona(...pts[0])) tramo.push(pts[0]);
    }
    cierra();
  }
  for (const c of carriles) { c.L = [0]; for (let i = 1; i < c.pts.length; i++) c.L.push(c.L[i - 1] + Math.hypot(c.pts[i][0] - c.pts[i - 1][0], c.pts[i][1] - c.pts[i - 1][1])); c.tot = c.L[c.L.length - 1]; }
  const utiles = carriles.filter((c) => c.tot > 40);
  const pos = (c, d) => {
    let k = 1; while (k < c.L.length - 1 && c.L[k] < d) k++;
    const a = c.pts[k - 1], b = c.pts[k], t = (d - c.L[k - 1]) / (c.L[k] - c.L[k - 1] || 1), du = b[0] - a[0], dv = b[1] - a[1], l = Math.hypot(du, dv) || 1;
    // derecha del sentido (u,v antihorario: derecha = (dv, −du))
    return { u: a[0] + du * t + dv / l * c.lado, v: a[1] + dv * t - du / l * c.lado, ang: Math.atan2(du, dv) };
  };
  // ---- instancias
  const tipos = Object.keys(MODELOS), cuenta = { sedan: 0, compacto: 0, camioneta: 0 };
  const plan = [];
  utiles.forEach((c) => { const n = Math.max(1, Math.round(c.tot / 45 * (0.4 + 1.6 * c.k))); for (let k = 0; k < n; k++) plan.push({ c, d: (k + r()) * c.tot / n, v: 6 + r() * 3, mueve: true }); });
  // estacionados: en las calles de doble sentido, junto a la guarnición
  for (const c of utiles) for (let d = 8; d < c.tot - 8; d += 6 + r() * 14) {
    if (r() < 0.45) continue;
    const p = pos({ ...c, lado: 3.6 }, d);
    if (mundo.tipoEn(aX(p.u), aZ(p.v)) !== 0) continue; // sólo sobre asfalto
    plan.push({ c: { ...c, lado: 3.6 }, d, v: 0, mueve: false });
  }
  for (const p of plan) { p.tipo = tipos[r() < 0.5 ? 0 : r() < 0.6 ? 1 : 2]; p.i = cuenta[p.tipo]++; p.taxi = p.tipo !== 'camioneta' && r() < 0.22; }
  const im = {};
  for (const t of tipos) {
    const n = Math.max(1, cuenta[t]), P = piezas[t];
    im[t] = Object.fromEntries([['cuerpo', pint], ['vidrio', vidrio], ['llanta', llanta], ['rin', rin], ['faro', faro], ['calavera', calavera], ['negro', negro], ['rosa', rosa], ['copete', copete]].map(([k, mat]) => {
      const m = new THREE.InstancedMesh(P[k], mat, n); m.castShadow = !['faro', 'calavera', 'rosa', 'copete'].includes(k); m.receiveShadow = true; m.frustumCulled = false; grupo.add(m); return [k, m];
    }));
    for (const m of Object.values(im[t])) m.count = cuenta[t];
  }
  const col = new THREE.Color();
  for (const p of plan) {
    col.set(p.taxi ? '#f4f3ee' : COLORES[(r() * COLORES.length) | 0]).convertSRGBToLinear();
    im[p.tipo].cuerpo.setColorAt(p.i, col);
    lista.push(p);
  }
  for (const t of tipos) if (im[t].cuerpo.instanceColor) im[t].cuerpo.instanceColor.needsUpdate = true;
  const CERO = new THREE.Matrix4().makeScale(0, 0, 0);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), Y = new THREE.Vector3(0, 1, 0);
  const pon = (p) => {
    const q = pos(p.c, p.d); p.x = aX(q.u); p.z = aZ(q.v); p.ang = q.ang;
    // el modelo mira a +x; en el juego, rumbo (du, dv) → (x, −z)
    Q.setFromAxisAngle(Y, Math.atan2(Math.cos(q.ang), Math.sin(q.ang)));
    M.compose(V.set(p.x, 0, p.z), Q, S);
    for (const k of Object.keys(im[p.tipo])) im[p.tipo][k].setMatrixAt(p.i, (k === 'rosa' || k === 'copete') && !p.taxi ? CERO : M);
  };
  for (const p of lista) pon(p);
  // estacionados bloquean el paso
  for (const p of lista) if (!p.mueve) for (let a = -2.2; a <= 2.2; a += 0.5) for (let b = -0.9; b <= 0.9; b += 0.45) {
    const u = aU(p.x) + Math.sin(p.ang) * a + Math.cos(p.ang) * b, v = aV(p.z) + Math.cos(p.ang) * a - Math.sin(p.ang) * b, i = mundo.bloq.i(u, v); if (i >= 0) mundo.bloq.a[i] = 1;
  }
  const actualiza = (dt, jx, jz) => {
    for (const p of lista) {
      if (!p.mueve) continue;
      // frena si el jugador está adelante en su carril (≤ 9 m)
      const fx = Math.sin(p.ang), fz = -Math.cos(p.ang), dx = jx - p.x, dz = jz - p.z, ade = dx * fx + dz * fz, lat = Math.abs(dx * -fz + dz * fx);
      const meta = ade > 0 && ade < 9 && lat < 1.6 ? 0 : p.v;
      p.vel = (p.vel ?? p.v) + (meta - (p.vel ?? p.v)) * Math.min(1, dt * (meta < (p.vel ?? 0) ? 3 : 0.8));
      p.d += p.vel * dt; if (p.d > p.c.tot) p.d -= p.c.tot;
      pon(p);
    }
    for (const t of tipos) for (const m of Object.values(im[t])) m.instanceMatrix.needsUpdate = true;
  };
  // ruido de tránsito cerca de (x, z): 0..1
  const ruido = (x, z) => { let s = 0; for (const p of lista) if (p.mueve) { const d = Math.hypot(x - p.x, z - p.z); if (d < 25) s += (1 - d / 25) * 0.5; } return Math.min(1, s); };
  // ruido de fondo de cada calle según su intensidad (no depende de que pase un auto justo ahora)
  const RC = []; for (const c of carriles) for (let i = 0; i < c.pts.length; i += 1) RC.push([aX(c.pts[i][0]), aZ(c.pts[i][1]), c.k]);
  const ruidoCalle = (x, z) => { let m = 0; for (const [px, pz, k] of RC) { const d = Math.hypot(x - px, z - pz); if (d < 60) m = Math.max(m, k * Math.exp(-d / 16)); } return m; };
  return { grupo, lista, actualiza, ruido, ruidoCalle };
}
