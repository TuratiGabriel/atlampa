// Atlampa · neuroarquitectura — juego sobre el proyecto real (v1 sin texto).
import { caja, enMarco } from './cuadro.js'; // primero: el marco 16:9 se ajusta antes que el motor y el HUD
import * as THREE from 'three';
import { Motor, materialCielo } from './motor.js';
import { crearProyecto, vegetacionProyecto, aX, aZ, aU, aV, TIPO, CEN } from './proyecto.js';
import { crearCieloVis } from './cielo.js';
import { arboles, arbustos, agaves, pasto } from './vegetacion.js';
import { poblacion } from './personas.js';
import { Control } from './control.js';
import { Neuro, ESTRATEGIAS, CATEGORIAS, enHistoria } from './neuro.js';
import { crearHistorias, estacionesBici, ORDEN } from './historias.js';
import { Hud } from './hud.js';
import { Secuencia } from './secuencia.js';
import { METAS, puestos, Guia, recamara, mobiliario, huertos } from './recorrido.js';
import { autos } from './autos.js';
import { Ambiente } from './audio.js';
import { crearNucleos } from './nucleos.js';
import { crearInteriores } from './interiores.js';

const CAL = {
  alta: { pr: 1.5, msaa: 4, sombra: 4096, pasto: 140000 },
  media: { pr: 1, msaa: 2, sombra: 2048, pasto: 70000 },
  baja: { pr: 0.75, msaa: 0, sombra: 1024, pasto: 25000 },
};
const qs = new URLSearchParams(location.search);
// estilo: 'ps2' (por omisión, parodia de mundo abierto de 2004: 480 líneas, sin antialias, smog) o 'real' (?estilo=real)
const ESTILO = qs.get('estilo') === 'real' ? 'real' : 'ps2';
const Q = { ...(CAL[qs.get('q')] || CAL.alta), estilo: ESTILO };
if (ESTILO === 'ps2') Object.assign(Q, { msaa: 0, sombra: 2048, lineas: 480 });
const G = window.AtlampaGeo;

const canvas = document.createElement('canvas'); enMarco(canvas);
const motor = new Motor(canvas, Q);
const esc = new THREE.Scene();
// cámara: antes 72° vertical (≈ 104° horizontal en 16:9, «muy ancha»). Ahora Hor+ con 84° horizontal (≈ 54° vertical en
// 16:9), dentro del rango de juegos en primera persona de consola (investigacion/juego-threejs.md)
const cam = new THREE.PerspectiveCamera(54, caja.w / caja.h, 0.08, 2500); cam.rotation.order = 'YXZ'; cam.userData.fovH = 84;
const U = { t: { value: 0 } };

// sol: 12 de mayo, 15:30, CDMX (AtlampaGeo.solEn); se pasa al marco girado 9.96° del modelo
export const DIA = 132, HORA = 15.5;
const so = G.solEn(DIA, HORA), alt = so.alt * Math.PI / 180, az = so.az * Math.PI / 180;
const e = Math.sin(az) * Math.cos(alt), n = Math.cos(az) * Math.cos(alt), cg = Math.cos(G.GIRO), sg = Math.sin(G.GIRO);
const SOL = new THREE.Vector3(e * cg - n * sg, Math.sin(alt), -(e * sg + n * cg)).normalize();

motor.sol.copy(SOL);
const mCielo = materialCielo(SOL, 1);
const cielo = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), mCielo); cielo.frustumCulled = false; cielo.renderOrder = -1; esc.add(cielo);
{ // luz de cielo (IBL) desde el mismo cielo, sin disco solar
  const e2 = new THREE.Scene();
  e2.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), materialCielo(SOL, 0)));
  const piso = new THREE.Mesh(new THREE.CircleGeometry(90, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.30, 0.27) }));
  piso.position.y = -2; e2.add(piso);
  const pm = new THREE.PMREMGenerator(motor.r);
  esc.environment = pm.fromScene(e2, 0.02, 0.1, 500).texture;
  esc.environmentIntensity = 0.42; // menos relleno de cielo: más contraste sol/sombra
}
const sol = new THREE.DirectionalLight(new THREE.Color(1.0, 0.86, 0.68), 9.0);
sol.castShadow = true; sol.shadow.mapSize.set(Q.sombra, Q.sombra);
Object.assign(sol.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 400 });
sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.04;
esc.add(sol, sol.target);

// ---------- mundo real ----------
const mundo = await crearProyecto(U, '..');
esc.add(mundo.grupo);
const V = vegetacionProyecto();
const A = arboles(V.arb, U); esc.add(A.grupo);
const circulos = A.copas.map((c) => c.tronco);
const enRect = (u, v, r) => u > r.u0 && u < r.u1 && v > r.v0 && v < r.v1;
// espacio que el aro le cortó a las naves del mercado (radio G.CORTE): plaza arbolada, quieta y fresca
const enCorte = (x, z) => { const u = aU(x), v = aV(z); return Math.hypot(u - G.ANILLO.u, v - G.ANILLO.v) < G.CORTE && G.NAVES.some((N) => N.L && enRect(u, v, N.L)); };
const bajoCopa = (x, z) => A.copas.some((c) => Math.hypot(x - c.x, z - c.z) < c.r);
esc.add(arbustos(V.plantas, U));
esc.add(agaves(V.agaves));
{ // pasto sembrado en las celdas de jardín
  const tg = mundo.tipo, celdas = [];
  for (let k = 0; k < tg.a.length; k++) if (tg.a[k] === TIPO.jardin) celdas.push(k);
  if (celdas.length) {
    const muestra = (r) => { const k = celdas[(r() * celdas.length) | 0], i = k % tg.nu, j = (k / tg.nu) | 0; return [aX(tg.u0 + (i + r()) * tg.h), aZ(tg.v0 + (j + r()) * tg.h)]; };
    const valido = (x, z) => !mundo.bloqueado(x, z) && !circulos.some((c) => Math.abs(x - c.x) < 0.5 && Math.abs(z - c.z) < 0.5);
    const P = pasto(muestra, Q.pasto, U, valido); P.position.y = 0.15; esc.add(P);
  }
}

// ---------- campos de distancia (ruido, agua) ----------
function distanciaA(t) {
  const g = mundo.tipo, nu = g.nu, nv = g.nv, d = new Float32Array(nu * nv).fill(1e6), h = g.h, dg = h * Math.SQRT2;
  for (let k = 0; k < d.length; k++) if (g.a[k] === t) d[k] = 0;
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const k = j * nu + i; let v = d[k];
    if (i > 0) v = Math.min(v, d[k - 1] + h); if (j > 0) { v = Math.min(v, d[k - nu] + h); if (i > 0) v = Math.min(v, d[k - nu - 1] + dg); if (i < nu - 1) v = Math.min(v, d[k - nu + 1] + dg); }
    d[k] = v;
  }
  for (let j = nv - 1; j >= 0; j--) for (let i = nu - 1; i >= 0; i--) {
    const k = j * nu + i; let v = d[k];
    if (i < nu - 1) v = Math.min(v, d[k + 1] + h); if (j < nv - 1) { v = Math.min(v, d[k + nu] + h); if (i < nu - 1) v = Math.min(v, d[k + nu + 1] + dg); if (i > 0) v = Math.min(v, d[k + nu - 1] + dg); }
    d[k] = v;
  }
  return (x, z) => { const k = g.i(aU(x), aV(z)); return k < 0 ? 1e6 : d[k]; };
}
const dCalle = distanciaA(TIPO.calle), dAgua = distanciaA(TIPO.agua);

// ---------- gente ----------
const A0 = G.ANILLO, anillo = [];
for (let k = 0; k <= 48; k++) { const a = k / 48 * 6.2832; anillo.push([aX(A0.u + Math.cos(a) * 43), aZ(A0.v + Math.sin(a) * 43)]); }
const ruta = (pts, ancho) => ({ pts: pts.map(([u, v]) => [aX(u), aZ(v)]), ancho });
const rutas = [
  ruta([[437.6, 300], [437.6, 520]], 2.2),               // Fresno, banqueta poniente
  ruta([[449.2, 326], [449.2, 486]], 2),                  // Fresno, orilla del predio
  ruta([[447, 452], [470, 452], [488, 440], [500, 425]], 3), // plaza cultural → aro
  { pts: anillo, ancho: 3 },                              // bajo el aro
  ruta([[400, 315.5], [600, 315.5]], 2.2),                // Clavel
  ruta([[400, 505], [600, 505]], 2.6),                    // Eulalia Guzmán
  ruta([[530, 420], [530, 484], [550, 484]], 1.6),        // jardines
  ruta([[478, 398], [490.9, 390], [503, 398], [503, 412], [490.9, 420], [478, 412], [478, 398]], 2), // laguna
];
const fijos = [[455, 460, 2.2], [462, 455, -0.9], [488, 418, 1.4], [497, 392, -2], [532, 440, 3.1], [437, 470, 1.5], [475, 452, 0.5]]
  .map(([u, v, rot]) => ({ x: aX(u), z: aZ(v), rot }));
// tránsito y autos estacionados (flujos de OSM)
const AU = autos(window.ATLAMPA_DATOS, mundo, aX, aZ, aU, aV); esc.add(AU.grupo);
const MOB = mobiliario(mundo, window.ATLAMPA_DATOS, G, aX, aZ, A.copas.filter((c) => enCorte(c.x, c.z))); esc.add(MOB.grupo);
// mercado: puestos en la nave sur, con su marchante
const PU = puestos(mundo, aX, aZ); esc.add(PU.grupo);
// tres historias: pasos sobre lugares reales; estaciones de bici compartida y huertos de la nave sur
const HIS = crearHistorias({ mundo, MOB, PU, METAS, G, D: window.ATLAMPA_DATOS, aX, aZ, aU, aV });
esc.add(estacionesBici(HIS.estaciones, aX, aZ, mundo));
const HUE = huertos(mundo, aX, aZ, HIS.HUERTO); esc.add(HUE);
PU.grupo.userData.interiores = HUE.userData.interiores = ['mercado']; // siguen a la vista dentro del mercado
for (const p of PU.lista) fijos.push({ x: p.vendedor.x, z: p.vendedor.z, rot: p.vendedor.rot });
// recámara del depa fresco (lejos del mundo, se entra por corte)
const REC = recamara(); esc.add(REC.grupo);
let lugar = 'predio';
const gente = poblacion(rutas, fijos, 46); esc.add(gente.grupo);
gente.grupo.position.y = 0.15;
const _gente = gente.gente;

// ---------- sombra y calor ----------
function sombra(x, y, z) {
  if (mundo.sombraRayo(x, y, z, SOL)) return 1;
  let s = 0; const o = new THREE.Vector3();
  for (const c of A.copas) {
    if (Math.abs(c.x - x) > 14 || Math.abs(c.z - z) > 14) continue;
    o.set(x - c.x, y - c.y, z - c.z);
    const b = o.dot(SOL), cc = o.lengthSq() - (c.r * 0.8) ** 2;
    if (b * b - cc > 0 && -b > 0) s = Math.max(s, 0.85);
  }
  return s;
}
const BASE = { calle: 1, banqueta: 0.88, plaza: 0.74, sendero: 0.7, tezontle: 0.82, jardin: 0.56, agua: 0.4 };
function calorObjetivo(x, z) {
  if (lugar === 'depa') return 0.12; // recámara al oriente, ventilación cruzada, sin sol de tarde
  // el calor sigue la altura del sol (mañana y tarde-noche más frescas; SUPUESTO: 55 % de la carga con el sol bajo)
  const alto = Math.min(1, Math.max(0, SOL.y / 0.8));
  let c = BASE[mundo.superficie(x, z)] * (1 - 0.72 * sombra(x, 1.4, z)) * (0.55 + 0.45 * alto);
  c -= 0.15 * Math.max(0, 1 - dAgua(x, z) / 8); // el agua refresca
  if (enCorte(x, z)) c -= bajoCopa(x, z) ? 0.16 : 0.07; // plaza del corte: suelo permeable y copas (SUPUESTO de magnitud)
  return Math.max(0, Math.min(1, c));
}

// ---------- control ----------
const ctl = new Control(canvas, cam, { ...mundo, circulos });
// núcleos: elevador con parada en cada losa real (aro luminoso en el piso = parada)
const NUC = crearNucleos(mundo, aX, aZ); esc.add(NUC.grupo); NUC.grupo.userData.interiores = ['mercado', 'oficina', 'cultura', 'vivienda'];
ctl.x = aX(437.6); ctl.z = aZ(452); ctl.yaw = -Math.PI / 2; // banqueta poniente de Fresno, viendo al predio
if (qs.get('cam')) { const [x, z, yaw, pitch] = qs.get('cam').split(',').map(Number); ctl.x = x; ctl.z = z; ctl.yaw = yaw || 0; ctl.pitch = pitch || 0; }
if (qs.get('uv')) { const [u, v, yaw, pitch] = qs.get('uv').split(',').map(Number); ctl.x = aX(u); ctl.z = aZ(v); ctl.yaw = yaw || 0; ctl.pitch = pitch || 0; }
let calor = calorObjetivo(ctl.x, ctl.z);

// ---------- estímulos del lugar (0..1) ----------
function cubierto(x, z) { const i = mundo.zmin.i(aU(x), aV(z)); return i >= 0 && mundo.zmin.a[i] > 2.2 && mundo.zmin.a[i] < 30; }
function enNave(x, z) { const u = aU(x), v = aV(z); return G.NAVES.some((N) => N.L && enRect(u, v, N.L)) && Math.hypot(u - A0.u, v - A0.v) > G.CORTE; }
const cercaPuesto = (x, z) => PU.lista.some((p) => Math.hypot(x - p.x, z - p.z) < 2.6);
let acostado = 0;
function estimulos(x, z) {
  const mov = { marcha: Math.min(1, ctl.vel / 1.45), carrera: Math.max(0, (ctl.vel - 1.6) / 2) };
  if (lugar === 'depa') {
    const enCama = Math.hypot(x - REC.cama.x, z - REC.cama.z) < 1.9;
    return { calor, ruido: 0.06, verde: 0.25, agua: 0, refugio: 1, gente: 0, demanda: 0, comida: 0, asiento: enCama ? 1 : 0, recamara: acostado > 1.5 ? 1 : 0, ...mov };
  }
  const sup = mundo.superficie(x, z), dc = dCalle(x, z), u = aU(x), v = aV(z);
  const predio = u > 446.4 && u < 560.3 && v > 320.8 && v < 489.8;
  // ruido: fondo de la calle más cercana según su tránsito + autos que pasan; el predio, el corte del aro y las copas lo amortiguan
  const rc = AU.ruidoCalle(x, z), corte = enCorte(x, z);
  let ruido = (sup === 'calle' ? 0.5 + 0.45 * rc : 0.06 + 0.8 * rc + 0.1 * Math.exp(-dc / 10)) + 0.3 * AU.ruido(x, z);
  if (predio) ruido *= 0.8;
  if (corte) ruido *= bajoCopa(x, z) ? 0.3 : 0.5;
  ruido = Math.min(1, ruido);
  let verde = sup === 'jardin' ? 0.45 : sup === 'tezontle' ? 0.2 : 0;
  for (const c of A.copas) { const d = Math.hypot(x - c.x, z - c.z); if (d < 14) verde += 0.12 * (1 - d / 14); }
  const agua = Math.max(0, 1 - dAgua(x, z) / 10);
  const s = sombra(x, 1.4, z);
  const refugio = cubierto(x, z) ? 0.75 : s > 0.5 ? 0.35 : 0;
  let g = 0;
  for (const p of _gente) { const d = Math.hypot(x - p.c.position.x, z - p.c.position.z); if (d < 4) g += 0.35 * (1 - d / 4); }
  const demanda = sup === 'calle' ? 1 : predio ? 0.08 : 0.45;
  const comida = cercaPuesto(x, z) && ctl.vel < 0.4 ? 1 : 0;
  const asiento = ctl.vel < 0.2 && MOB.bancas.some((b) => Math.hypot(x - b.x, z - b.z) < 1.4) ? 1 : 0;
  return { calor, ruido, verde: Math.min(1, verde), agua, refugio, gente: Math.min(1, g), demanda, comida, asiento, recamara: 0, ...mov };
}

// zonas de las estrategias sobre el proyecto real (SUPUESTO: cuáles son las formales lo confirma Gabriel)
const zona = {
  'primeros-pasos': (x, z) => enCorte(x, z),
  'sombra-arbolada': (x, z) => A.copas.some((c) => Math.hypot(x - c.x, z - c.z) < c.r + 1),
  'aro-sombra': (x, z) => { const r = Math.hypot(aU(x) - A0.u, aV(z) - A0.v); return r > A0.ri - 1 && r < A0.re + 1; },
  'planta-libre': (x, z) => cubierto(x, z) && !enNave(x, z),
  'laguna': (x, z) => Math.hypot(aU(x) - G.PAI.laguna.c[0], aV(z) - G.PAI.laguna.c[1]) < G.PAI.laguna.borde + 8,
  'jardin-restaurador': (x, z) => mundo.tipoEn(x, z) === TIPO.jardin || mundo.tipoEn(x, z) === TIPO.sendero && enRect(aU(x), aV(z), { u0: 520, u1: 560, v0: 412, v1: 490 }),
  'mercado': (x, z) => cercaPuesto(x, z),
  'depa-fresco': () => lugar === 'depa',
};
for (const s of ESTRATEGIAS) if (zona[s.id]) s.en = zona[s.id];

const neuro = new Neuro();
let medalla = 0;
const hud = new Hud(ESTRATEGIAS, CATEGORIAS);
const sonido = new Ambiente();
hud.fecha = [5, HORA]; // 12 de mayo, 15:30
neuro.alGanar = (s) => { hud.gana(s.id); medalla = 1; ctl.vibra(0.35, 90); setTimeout(() => ctl.vibra(0.6, 160), 180); };

// ---------- tramos de cine (sin texto) ----------
const seq = new Secuencia(cam, ctl);
const W3 = (u, v, y) => [aX(u), y, aZ(v)];
// llegada: vuelo sobre Atlampa en la tarde caliente, baja hasta la banqueta de Fresno
const rielLlegada = [
  { p: W3(600, 330, 120), m: W3(505, 410, 0) },
  { p: W3(560, 520, 85), m: W3(505, 410, 5) },
  { p: W3(470, 540, 45), m: W3(490, 430, 6) },
  { p: W3(425, 490, 14), m: W3(470, 452, 4) },
  { p: W3(437.6, 452, 1.77), m: W3(460, 452, 1.6) },
];
// aro: la primera vez que se entra bajo el aro, la cámara sube a la losa y la recorre un tramo
function rielAro(x, z) {
  const u = aU(x), v = aV(z), rm = (A0.ri + A0.re) / 2, y = A0.z + 1.95, ap = Math.atan2(v - A0.v, u - A0.u);
  // tramos libres de muros a la altura del ojo (cada 0.05 rad); se usa el más cercano al jugador
  const libre = (b) => { for (const r of [rm - 1.5, rm, rm + 1.5]) { const i = mundo.zmin.i(A0.u + Math.cos(b) * r, A0.v + Math.sin(b) * r); if (i >= 0 && mundo.zmin.a[i] < y + 0.5 && mundo.zmax.a[i] > y - 0.6) return false; } return true; };
  const N = 126, ok = Array.from({ length: N }, (_, k) => libre(k * 0.05)), tramos = [];
  for (let k = 0; k < N; k++) if (ok[k] && !ok[(k + N - 1) % N]) { let n = 0; while (n < N && ok[(k + n) % N]) n++; tramos.push([k, n]); }
  let a0 = ap, L = 0.6, mejor = 1e9;
  for (const [k, n] of tramos) if (n >= 10) { const c = (k + n / 2) * 0.05, d = Math.abs(Math.atan2(Math.sin(c - ap), Math.cos(c - ap))); if (d < mejor) { mejor = d; a0 = k * 0.05 + 0.05; L = Math.min(1.3, n * 0.05 - 0.1); } }
  const pa = (da, r = rm) => [aX(A0.u + Math.cos(a0 + da) * r), y, aZ(A0.v + Math.sin(a0 + da) * r)];
  const ma = (da) => { const q = pa(da + 0.25); return q; };
  const fuera = (da, dy) => { const q = pa(da, A0.re + 7); q[1] = dy; return q; };
  return [
    { p: [x, 1.77, z], m: pa(0, A0.re + 7).map((c, i) => (i === 1 ? 4 : c)) },
    { p: fuera(-0.05, 7), m: pa(0.1) },
    { p: pa(0.03), m: ma(L * 0.3) },
    { p: pa(L * 0.5), m: ma(L * 0.75) },
    { p: pa(L), m: [aX(A0.u), y - 3, aZ(A0.v)] },
  ];
}
let vistoAro = false;
const dentroAro = (x, z) => { const r = Math.hypot(aU(x) - A0.u, aV(z) - A0.v); return r > A0.ri && r < A0.re; };
// ---------- tres historias (pantalla de inicio sin texto) ----------
// residente que vuelve a casa (abierta) → deportista (Ecobici, aro, huertos, despensa) → oficinista (oficina, lunch, Ecobici).
// Cada una se abre al terminar la anterior (localStorage).
const abiertas = (() => { try { const a = JSON.parse(localStorage.getItem('atlampa-historias')); return Array.isArray(a) ? a.filter((h) => ORDEN.includes(h)) : ['residente']; } catch { return ['residente']; } })();
{ const n = Math.max(0, ...abiertas.map((h) => ORDEN.indexOf(h))); abiertas.length = 0; abiertas.push(...ORDEN.slice(0, n + 1)); } // siempre en orden: si una está abierta, las anteriores también
let eligiendo = !(qs.has('sincine') || qs.has('uv') || qs.has('cam')), sel = 0, historia = 'residente', _lado = 0, _ok = true;
let _actQ = 0; // cuartos de actividad física ya festejados con un «+ corredor»
function elige(dt) {
  const T = ctl.teclas, g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
  const ax = g ? (g.axes[0] || 0) + (g.buttons[15] && g.buttons[15].pressed ? 1 : 0) - (g.buttons[14] && g.buttons[14].pressed ? 1 : 0) : 0;
  const lado = (T.has('ArrowRight') || T.has('KeyD') || ax > 0.5 ? 1 : 0) - (T.has('ArrowLeft') || T.has('KeyA') || ax < -0.5 ? 1 : 0);
  if (lado && lado !== _lado) sel = (sel + lado + ORDEN.length) % ORDEN.length;
  _lado = lado;
  const ok = (g && g.buttons[0] && g.buttons[0].pressed) || T.has('Enter') || T.has('Space') || T.has('KeyE');
  if (ok && !_ok) {
    if (abiertas.includes(ORDEN[sel])) empiezaHistoria(ORDEN[sel], true);
    else { hud.tiembla = 1; ctl.vibra(0.3, 120); }
  }
  _ok = ok;
  hud.menu(dt, sel, abiertas, ORDEN);
}
// hora del día de cada historia: dial del HUD y sol (motor.horaJuego, si el motor lo atiende; ?hora= manda)
function ponHora(h, dia = 132) { hud.fecha = [5, h]; motor.horaJuego = h; motor.diaJuego = dia; motor._tSol = 0; }
function desbloquea() {
  const sig = ORDEN[ORDEN.indexOf(historia) + 1];
  if (sig && !abiertas.includes(sig)) { abiertas.push(sig); try { localStorage.setItem('atlampa-historias', JSON.stringify(abiertas)); } catch {} }
}
function terminaHistoria() { desbloquea(); setTimeout(() => { final = 0.001; seq.fundido(1, 2500); }, 1500); }

// ---------- recorrido: metas en orden, guía de pétalos, entrada al depa y final ----------
const guia = new Guia(esc, mundo, aX, aZ, aU, aV);
{ // la meta de la plaza cae bajo la copa real más cercana (la sombra arbolada se siente ahí)
  const m = METAS[0]; let mejor = 1e9;
  for (const c of A.copas) { const d = Math.hypot(aU(c.x) - m.u, aV(c.z) - m.v); if (d < mejor) { mejor = d; m.u2 = aU(c.x); m.v2 = aV(c.z); } }
  if (mejor < 15) { m.u = m.u2 + 1.2; m.v = m.v2; }
}
let meta = 0, final = 0;
let RUTA = [];
function empiezaHistoria(nombre, conCine) {
  eligiendo = false; historia = nombre; neuro.historia = nombre;
  const h = HIS.H[nombre]; RUTA = h.pasos(); meta = 0;
  for (const m of RUTA) if (m.tipo === 'vuelta') { m.k = 0; m.u = m.marcas[0].u; m.v = m.marcas[0].v; }
  hud.usa(ESTRATEGIAS.filter((q) => enHistoria(q, nombre)).map((q) => q.id));
  if (!qs.has('cam') && !qs.has('uv')) { ctl.x = h.inicio.x; ctl.z = h.inicio.z; ctl.yaw = h.inicio.yaw; ctl.pitch = 0.02; }
  ponHora(h.hora, h.dia);
  vistoAro = nombre !== 'residente'; // el vuelo por el aro es de la llegada del residente
  neuro.e.actividad = 0; _actQ = 0; // cada historia empieza sin actividad física acumulada
  if (nombre !== 'residente') { neuro.e.calorCorp = 0.35; neuro.e.hambre = 0.35; neuro.e.sueno = 0.15; neuro.e.estres = 0.45; } // mañana (SUPUESTO)
  if (h.llegada && conCine) { seq.fundido(0, 2500); seq.cine(rielLlegada, 16, { video: 'llegada', desde: 0.5 }); } // la 2.ª mitad es el clip de Wan
  else seq.fundido(0, 1500);
}
// ¿se cumplió el paso m? (algunos piden la acción: A / E)
function pasoHecho(m) {
  switch (m.tipo) {
    case 'banca': return neuro.medallas.has('banca');
    case 'puesto': return neuro.medallas.has(m.modo === 'despensa' ? 'despensa' : 'comer');
    case 'depa': if (cerca(m)) { lugar = 'subiendo'; entrarDepa(); return true; } return false;
    case 'pasa': if (cerca(m)) { neuro.otorga(m.logro); return true; } return false;
    case 'vuelta':
      if (cerca(m)) {
        m.k++; ctl.vibra(0.12, 50);
        if (m.k >= m.marcas.length) { neuro.otorga(m.logro); return true; }
        m.u = m.marcas[m.k].u; m.v = m.marcas[m.k].v;
      }
      return false;
    case 'bici':
      if (!cerca(m)) return false;
      hud.indica = 'bici-llega';
      if (ctl.accion) { neuro.otorga(m.logro); ctl.vibra(0.25, 90); if (m.fin) terminaHistoria(); return true; }
      return false;
    case 'trabajo':
      if (m.hecho) return true;
      if (m.enCurso || !cerca(m)) return false;
      hud.indica = 'oficina';
      if (ctl.accion) { // jornada: fundido a negro, el reloj salta, el cuerpo carga el día
        m.enCurso = true; seq.fundido(1, 900);
        setTimeout(() => {
          ponHora(m.hora); const e = neuro.e;
          e.fatiga = Math.min(1, e.fatiga + 0.25); e.estres = Math.min(1, e.estres + 0.12); e.hambre = Math.min(1, e.hambre + 0.3); e.atencion = Math.min(1, e.atencion + 0.3);
          neuro.otorga('oficina'); m.hecho = true; seq.fundido(0, 1500);
        }, 1400);
      }
      return false;
  }
  return cerca(m);
}
const cerca = (m) => Math.hypot(aU(ctl.x) - m.u, aV(ctl.z) - m.v) < m.r && (m.y == null || Math.abs(ctl.y - m.y) < 1.5); // m.y: meta en un piso alto
// subida al depa: la torre más alta del predio y, frente a ella, un punto de plaza a cielo abierto (ahí cae la meta)
const TORRE = (() => {
  const zg = mundo.zmin; let best = null;
  for (let j = 0; j < zg.nv; j++) for (let i = 0; i < zg.nu; i++) {
    const u = zg.u0 + (i + 0.5) * zg.h, v = zg.v0 + (j + 0.5) * zg.h, k = j * zg.nu + i;
    if (u < 447 || u > 560 || v < 321 || v > 489 || zg.a[k] > 1e8) continue;
    if (!best || mundo.zmax.a[k] > best.h) best = { u, v, h: mundo.zmax.a[k] };
  }
  return best;
})();
{
  const m = METAS.find((q) => q.id === 'depa'); let mejor = null;
  for (let d = 14; d <= 24 && !mejor; d += 2) for (let k = 0; k < 36; k++) {
    const a = k / 36 * 6.2832, u = TORRE.u + Math.cos(a) * d, v = TORRE.v + Math.sin(a) * d, x = aX(u), z = aZ(v), i = mundo.zmin.i(u, v);
    if (i < 0 || mundo.bloqueado(x, z) || mundo.zmin.a[i] < 25) continue;
    const t = mundo.tipoEn(x, z); if (t !== TIPO.plaza && t !== TIPO.sendero) continue;
    mejor = { u, v }; break;
  }
  if (mejor) { m.u = mejor.u; m.v = mejor.v; }
}
function rielDepa(x, z) {
  const tx = aX(TORRE.u), tz = aZ(TORRE.v), h = TORRE.h, q = (f, y) => [x + (tx - x) * f, y, z + (tz - z) * f];
  return [{ p: [x, 1.77, z], m: [tx, 4, tz] }, { p: q(0.3, 2.2), m: [tx, h * 0.55, tz] }, { p: q(0.5, 3.2), m: [tx, h + 4, tz] }];
}
async function entrarDepa() {
  // sube con la mirada por la fachada y corta a la recámara (clip 'depa' de Wan si existe)
  await seq.cine(rielDepa(ctl.x, ctl.z), 7, { video: 'depa', corte: true });
  lugar = 'depa'; neuro.humorMeta = 1; // en casa: humor verde
  ctl.mundo = REC.mundo; ctl.x = REC.O.x + 1.2; ctl.z = REC.O.z - 1.2; ctl.y = 0; ctl.yaw = 2.6; ctl.pitch = -0.05;
  calor = 0.45;
}
neuro.alGanar = ((previo) => (s) => { previo(s); if (s.id === 'depa-fresco') setTimeout(() => {
    desbloquea(); final = 0.001; seq.fundido(1, 2500); }, 2500); })(neuro.alGanar);

// ---------- acciones: sentarse en una banca, comprar y comer en un local ----------
// banca: al sentarse, dos parpadeos lentos y el estrés baja 25 % (+ tranquilidad). Local: se compra, se come, baja el hambre.
const taco = (() => {
  const g = new THREE.Group();
  const tortilla = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.012, 20, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8c37a, roughness: 0.9 }));
  const relleno = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6, 0, 6.283, 0, 1.2).scale(0.25, 0.6, 1.2), new THREE.MeshStandardMaterial({ color: 0x8a3a1c, roughness: 0.8 }));
  relleno.position.y = 0.012;
  const verde = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 5).scale(0.3, 0.5, 1.6), new THREE.MeshStandardMaterial({ color: 0x3f8f2f, roughness: 0.8 }));
  verde.position.set(0, 0.03, 0.01);
  g.add(tortilla, relleno, verde); g.visible = false; esc.add(g); return g;
})();
const bolsa = (() => {
  const g = new THREE.Group();
  const papel = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.3, 0.16), new THREE.MeshStandardMaterial({ color: 0xb58a58, roughness: 0.95 }));
  const hojas = new THREE.Mesh(new THREE.IcosahedronGeometry(0.09, 0).scale(1, 1.6, 0.8), new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.8, flatShading: true }));
  hojas.position.set(-0.05, 0.2, 0); const fruta = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), new THREE.MeshStandardMaterial({ color: 0xd8321e, roughness: 0.5 })); fruta.position.set(0.07, 0.17, 0.02);
  g.add(papel, hojas, fruta); g.visible = false; esc.add(g); return g;
})();
// interiores que cargan aparte (mercado, …): conserva lo que vive dentro, el taco/bolsa en mano y el blanco del sol
const INT = crearInteriores({ esc, motor, cam, ctl, mundo, G, conservar: (o, id) => o === taco || o === bolsa || o === sol.target || (o.userData.interiores || []).includes(id) });
let sentadoT = -1, comiendo = -1;
// elevador abierto: { n, k (parada actual), sel, viaje (s; ≥0 mientras viaja) }
let elev = null, _ejeElev = 0;
function elevador(dt) {
  const g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean), T = ctl.teclas;
  if (elev.viaje >= 0) { // cierra los ojos, cambia de piso, los abre
    elev.viaje += dt; hud.parpado = Math.min(1, elev.viaje / 0.35, Math.max(0, (1.3 - elev.viaje) / 0.35));
    if (!elev.movido && elev.viaje > 0.4) { const p = elev.n.paradas[elev.sel]; ctl.x = p.x; ctl.z = p.z; ctl.y = p.y; ctl.vy = 0; ctl.vx = ctl.vz = 0; elev.movido = true; ctl.vibra(0.15, 200); }
    if (elev.viaje > 1.3) { hud.parpado = 0; elev = null; ctl.congelado = false; hud.elevador = null; }
    return;
  }
  const ay = g ? (g.axes[1] || 0) - (g.buttons[12] && g.buttons[12].pressed ? 1 : 0) + (g.buttons[13] && g.buttons[13].pressed ? 1 : 0) : 0;
  const eje = (T.has('KeyW') || T.has('ArrowUp') || ay < -0.5 ? 1 : 0) - (T.has('KeyS') || T.has('ArrowDown') || ay > 0.5 ? 1 : 0);
  if (eje && eje !== _ejeElev) elev.sel = Math.max(0, Math.min(elev.n.paradas.length - 1, elev.sel + eje));
  _ejeElev = eje;
  const sale = T.has('Escape') || T.has('KeyQ') || (g && g.buttons[1] && g.buttons[1].pressed);
  if (sale) { elev = null; ctl.congelado = false; hud.elevador = null; return; }
  if (ctl.accion) { if (elev.sel === elev.k) { elev = null; ctl.congelado = false; hud.elevador = null; return; } elev.viaje = 0; }
  hud.elevador = { n: elev.n.paradas.length, k: elev.k, sel: elev.sel };
}
const _o = new THREE.Vector3();
function acciones(dt) {
  hud.indica = null;
  if (elev) return elevador(dt);
  const banca = !ctl.sentado && comiendo < 0 && MOB.bancas.find((b) => Math.hypot(ctl.x - b.x, ctl.z - b.z) < 1.5);
  const pa = lugar === 'predio' && RUTA[meta], modo = pa && pa.tipo === 'puesto' ? pa.modo : null;
  const puesto = modo && !ctl.sentado && comiendo < 0 && PU.lista.find((p) => Math.hypot(ctl.x - p.x, ctl.z - p.z) < 2.6);
  const parada = !banca && !puesto && !ctl.sentado && comiendo < 0 && NUC.cerca(ctl.x, ctl.y, ctl.z);
  if (parada) { hud.indica = 'elevador'; if (ctl.accion) { elev = { n: parada.n, k: parada.k, sel: Math.min(parada.n.paradas.length - 1, parada.k + 1), viaje: -1 }; ctl.congelado = true; } }
  if (banca && !puesto) { hud.indica = 'banca'; if (ctl.accion) { ctl.sienta(banca); sentadoT = 0; } } // el paso en curso (comprar) manda sobre la banca de al lado
  else if (puesto) {
    hud.indica = modo === 'despensa' ? 'despensa' : 'comer';
    if (ctl.accion && modo === 'despensa') { bolsa.visible = true; neuro.humorMeta = Math.max(neuro.humorMeta, 0.5); hud.flota('despensa', [250, 205, 60]); neuro.otorga('despensa'); ctl.vibra(0.2, 60); }
    else if (ctl.accion) { comiendo = 0; ctl.vibra(0.2, 60); }
  }
  // bolsa de la despensa: se lleva abajo a la derecha
  if (bolsa.visible) { _o.set(0.32, -0.42, -0.55).applyQuaternion(cam.quaternion).add(cam.position); bolsa.position.copy(_o); bolsa.quaternion.copy(cam.quaternion); }
  // sentado: parpadeos lentos (1.0–1.7 s y 2.2–3.2 s); al terminar el segundo, baja el estrés
  if (ctl.sentado && sentadoT >= 0) {
    const a = sentadoT; sentadoT += dt;
    const ojo = (t0, t1) => (sentadoT > t0 && sentadoT < t1 ? Math.sin((sentadoT - t0) / (t1 - t0) * Math.PI) : 0);
    hud.parpado = Math.max(ojo(1.0, 1.7), ojo(2.2, 3.4));
    if (a < 3.4 && sentadoT >= 3.4) {
      neuro.e.estres *= 0.75; hud.flota('estres', [150, 225, 200]); ctl.vibra(0.15, 120);
      if (ctl.sentado.corte) neuro.otorga('banca');
    }
  } else { hud.parpado = 0; if (!ctl.sentado) sentadoT = -1; }
  // comer: el taco sube a la boca tres veces y desaparece
  if (comiendo >= 0) {
    comiendo += dt;
    const k = Math.min(1, comiendo / 0.6), mord = Math.max(0, Math.sin(Math.max(0, comiendo - 0.8) * 3.2)) * (comiendo < 4 ? 1 : 0);
    _o.set(0.05, -0.16 + 0.06 * mord - 0.2 * (1 - k), -0.38 + 0.12 * mord).applyQuaternion(cam.quaternion).add(cam.position);
    taco.position.copy(_o); taco.quaternion.copy(cam.quaternion); taco.rotateX(-0.5); taco.rotateZ(0.25);
    taco.scale.setScalar(1.6 * Math.max(0.01, 1 - Math.max(0, comiendo - 1) / 3.6));
    taco.visible = comiendo < 4.6;
    if (comiendo >= 4.6) {
      comiendo = -1; taco.visible = false;
      neuro.e.hambre = Math.max(0, neuro.e.hambre - 0.5); neuro.humorMeta = Math.max(neuro.humorMeta, 0.5);
      hud.flota('comer', [250, 205, 60]); neuro.otorga('comer');
    }
  }
}

const _dv = new THREE.Vector3();
// ---------- ciclo ----------
const reloj = new THREE.Clock(); let t = 0, lento = 0, latido = 0;
function cuadro() { paso(Math.min(0.05, reloj.getDelta())); ctl.tocadas.clear(); requestAnimationFrame(cuadro); }
// un paso de juego; JUEGO.avanza(seg) lo corre a mano (pruebas con el panel oculto, donde rAF casi no corre)
function paso(dt) {
  if (eligiendo) return elige(dt);
  t += dt; U.t.value = t; mCielo.uniforms.uT.value = t;
  if (!seq.actualiza(dt)) {
    ctl.actualiza(dt);
    INT.actualiza();
    if (!vistoAro && dentroAro(ctl.x, ctl.z)) { vistoAro = true; seq.cine(rielAro(ctl.x, ctl.z), 15, { video: 'aro', corte: true, desde: 0.22 }); }
    acciones(dt);
    if (lugar === 'predio' && meta < RUTA.length && pasoHecho(RUTA[meta])) meta++;
    if (lugar === 'predio' && HIS.enCultura(ctl.x, ctl.z)) neuro.otorga('cultura');
    // en la cama: la cámara se acuesta y mira el ventilador
    if (lugar === 'depa') {
      const enCama = Math.hypot(ctl.x - REC.cama.x, ctl.z - REC.cama.z) < 1.9 && ctl.vel < 0.2;
      acostado = enCama ? acostado + dt : Math.max(0, acostado - dt * 3);
      const k = Math.min(1, Math.max(0, acostado - 1) / 2);
      if (k > 0) { cam.position.lerp(new THREE.Vector3(REC.cama.x, 0.85, REC.cama.z + 0.4), k); cam.quaternion.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.35, 0, 0, 'YXZ')), k); }
    }
  }
  PU.actualiza(dt, t); REC.actualiza(dt); AU.actualiza(dt, ctl.x, ctl.z);
  guia.actualiza(dt, t, ctl.x, ctl.z, lugar === 'predio' ? RUTA[meta] : null, !seq.activo && lugar === 'predio');
  gente.actualiza(dt, t, cam.position);
  mundo.M.olaTex.offset.x += dt * 0.012; mundo.M.olaTex.offset.y += dt * 0.007;
  calor += (calorObjetivo(ctl.x, ctl.z) - calor) * (1 - Math.exp(-dt / 2.2));
  const est = estimulos(ctl.x, ctl.z);
  neuro.actualiza(dt, est, ctl.x, ctl.z);
  sonido.actualiza(dt, est, neuro.e, lugar, final > 0);
  ctl.cansancio = neuro.e.fatiga;
  medalla = Math.max(0, medalla - dt / 3.5);
  latido -= dt; if (neuro.e.estres > 0.6 && latido <= 0) { ctl.vibra(0.12 + 0.25 * (neuro.e.estres - 0.6), 60); latido = 60 / (70 + 60 * neuro.e.estres); }
  cielo.position.copy(cam.position);
  // sombra que sigue al jugador, ajustada a la retícula del mapa (sin parpadeo)
  // la sombra cubre más cuando la cámara sube (tramos de cine)
  const ext = Math.min(260, Math.max(60, cam.position.y * 1.6)), sc = sol.shadow.camera;
  if (Math.abs(sc.right - ext) > 1) { sc.left = sc.bottom = -ext; sc.right = sc.top = ext; sc.updateProjectionMatrix(); }
  const paso = 2 * ext / Q.sombra, dv = cam.getWorldDirection(_dv), dl = Math.hypot(dv.x, dv.z) || 1, fx = cam.position.x + dv.x / dl * ext * 0.45, fz = cam.position.z + dv.z / dl * ext * 0.45;
  sol.target.position.set(Math.round(fx / paso) * paso, 0, Math.round(fz / paso) * paso);
  sol.position.copy(sol.target.position).addScaledVector(SOL, 200);
  motor.render(esc, cam, { t, dt, calor, expo: 1.0 + calor * 0.12, estres: Math.max(0, (neuro.e.estres - 0.3) / 0.7), medalla: Math.sin(Math.min(1, medalla) * Math.PI) });
  if (final) final += dt;
  if (motor.hora != null) hud.fecha = [new Date(2026, 0, motor.dia || 132).getMonth() + 1, motor.hora]; // el dial sigue al sol del motor (incluye ?hora=)
  hud.humor = neuro.humor;
  { const q = Math.floor(neuro.e.actividad * 4); if (q > _actQ) { _actQ = q; hud.flota('actividad', [150, 225, 200]); ctl.vibra(0.12, 80); } }
  hud.dibuja(dt, neuro.e, neuro.medallas, seq.activo ? null : ctl.vel < 0.3, final > 2.6);
  lento = dt > 0.042 ? lento + dt : Math.max(0, lento - dt);
  if (!Q.lineas && lento > 2.5 && motor.r.getPixelRatio() > 0.75) { motor.r.setPixelRatio(motor.r.getPixelRatio() - 0.25); motor.tamano(); lento = 0; }
}
// luz de cielo ocluida por el mapa de alturas (bajo losas, entre edificios, bajo copas)
const CV = crearCieloVis(mundo, A.copas, CEN);
if (!qs.has('nocv')) CV.recorre(esc);
if (!eligiendo) empiezaHistoria(ORDEN.includes(qs.get('historia')) ? qs.get('historia') : 'residente', false); // ?historia=deportista|oficinista
requestAnimationFrame(cuadro);
{ const c = document.getElementById('carga'); if (c) { c.style.opacity = '0'; setTimeout(() => c.remove(), 1300); } }

window.JUEGO = { get historia() { return historia; }, elige: (i) => { sel = i; }, HIS, get RUTA() { return RUTA; }, empiezaHistoria, avanza(seg, dt = 1 / 30) { for (let k = 0; k < seg / dt; k++) { paso(dt); ctl.tocadas.clear(); } }, A, MOB, enCorte, bajoCopa, CV, sonido, TORRE, rielDepa, rielLlegada, AU, guia, PU, REC, get lugar() { return lugar; }, get meta() { return meta; }, entrarDepa, NUC, INT, get elev() { return elev; }, seq, rielAro, hud, motor, esc, cam, ctl, gente, neuro, estimulos, mundo, SOL, get calor() { return calor; }, sombra, calorObjetivo, aX, aZ, aU, aV };
