// Atlampa · neuroarquitectura — banco de prueba gráfico (v1 sin texto).
import * as THREE from 'three';
import { Motor, materialCielo } from './motor.js';
import { crearMundo, superficie } from './mundo.js';
import { arboles, arbustos, agaves, pasto } from './vegetacion.js';
import { poblacion } from './personas.js';
import { Control } from './control.js';
import { Neuro } from './neuro.js';

const CAL = {
  alta: { pr: 1.5, msaa: 4, sombra: 4096, pasto: 160000 },
  media: { pr: 1, msaa: 2, sombra: 2048, pasto: 80000 },
  baja: { pr: 0.75, msaa: 0, sombra: 1024, pasto: 30000 },
};
const qs = new URLSearchParams(location.search);
const Q = CAL[qs.get('q')] || CAL.alta;

const canvas = document.createElement('canvas'); document.body.appendChild(canvas);
const motor = new Motor(canvas, Q);
const esc = new THREE.Scene();
const cam = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.08, 1500); cam.rotation.order = 'YXZ';
const U = { t: { value: 0 } };

// sol: tarde de mayo en CDMX (~16 h), alto y al poniente-noroeste
const elev = THREE.MathUtils.degToRad(48);
const SOL = new THREE.Vector3(-0.966 * Math.cos(elev), Math.sin(elev), -0.259 * Math.cos(elev)).normalize();

const mCielo = materialCielo(SOL, 1);
const cielo = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), mCielo); cielo.frustumCulled = false; cielo.renderOrder = -1; esc.add(cielo);
{ // luz de cielo (IBL) desde el mismo cielo, sin disco solar
  const e = new THREE.Scene();
  e.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), materialCielo(SOL, 0)));
  const piso = new THREE.Mesh(new THREE.CircleGeometry(90, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.30, 0.27) }));
  piso.position.y = -2; e.add(piso);
  const pm = new THREE.PMREMGenerator(motor.r);
  esc.environment = pm.fromScene(e, 0.02, 0.1, 500).texture;
  esc.environmentIntensity = 0.45;
}
const sol = new THREE.DirectionalLight(new THREE.Color(1.0, 0.93, 0.82), 7.0);
sol.castShadow = true; sol.shadow.mapSize.set(Q.sombra, Q.sombra);
Object.assign(sol.shadow.camera, { left: -55, right: 55, top: 55, bottom: -55, near: 1, far: 320 });
sol.shadow.bias = -0.0004; sol.shadow.normalBias = 0.03;
esc.add(sol, sol.target);

// mundo
const mundo = crearMundo(U); esc.add(mundo.grupo);
const listaArboles = [];
for (let z = -110; z <= 110; z += 10) if (Math.abs(z) > 8) listaArboles.push({ x: -18.3, z: z + (Math.random() - 0.5), tipo: 'calle' });
for (const [x, z] of [[-10, -14], [-6, 17], [2, 23], [15, 25], [25, 13], [24, -24], [-12, -23], [21, 21], [-12, 25]]) listaArboles.push({ x, z, tipo: 'fresno' });
for (const [x, z] of [[-6, -8.5], [-8, 9], [17, 11], [5, -25], [24, -7.5]]) listaArboles.push({ x, z, tipo: 'jacaranda' });
const A = arboles(listaArboles, U); esc.add(A.grupo);
for (const c of A.copas) mundo.circulos.push(c.tronco);
const plantas = [...mundo.plantas];
for (let k = 0; k < 14; k++) plantas.push({ x: -0.2 + k * 1.4, y: 0.14, z: -8.9, r: 0.55 + Math.random() * 0.25 });
for (let z = -26; z < 28; z += 2.6) if (Math.abs(z) > 7) plantas.push({ x: 27.6, y: 0.14, z, r: 0.7 + Math.random() * 0.3 });
esc.add(arbustos(plantas, U));
esc.add(agaves([...mundo.agaves, { x: -13.5, z: 6.8, y: 0.15, s: 1.2 }, { x: -13.5, z: -6.8, y: 0.15, s: 1.2 }, { x: 4, z: 6, y: 0.14 }, { x: 11, z: 6.2, y: 0.14 }]));
const zonasPasto = [[-15, 29, -27.5, -4.3], [-15, 5.7, 4.3, 29.5], [9.3, 28.5, 4.3, 29.5]];
const valido = (x, z) => {
  if (x > -1.1 && x < 19.1 && z > -21.1 && z < -8.9) return false;
  for (const c of mundo.circulos) if (Math.hypot(x - c.x, z - c.z) < c.r + 0.15) return false;
  for (const b of mundo.solidos) if (x > b.x0 - 0.1 && x < b.x1 + 0.1 && z > b.z0 - 0.1 && z < b.z1 + 0.1) return false;
  return true;
};
const P = pasto(zonasPasto, Q.pasto, U, valido); P.position.y = 0.14; esc.add(P);

// gente
const rutas = [
  { pts: [[-18, -110], [-18, 110]], ancho: 2.6 },
  { pts: [[-32, -110], [-32, 110]], ancho: 2.6 },
  { pts: [[-32.5, 1], [-17, 1], [-12, 0], [29, 0], [40, 0]], ancho: 4 },
  { pts: [[7.5, 29], [7.5, 2], [27, 2], [29, 3]], ancho: 1.6 },
  { pts: [[-18, -60], [-18, -5], [-14, -1], [6, -2], [6, -6]], ancho: 1.5 },
];
const fijos = [{ x: -13.6, z: -4.4, rot: 2.2 }, { x: -12.9, z: -5.3, rot: -0.9 }, { x: 31.5, z: 3, rot: -1.6 }, { x: 12.5, z: -8.0, rot: 3.1 }, { x: -31.2, z: 14, rot: 1.5 }];
const gente = poblacion(rutas, fijos, 34); esc.add(gente.grupo);
const _gente = gente.gente;

// sombra a lo largo del rayo al sol (0 sol pleno … 1 sombra)
const _o = new THREE.Vector3();
function sombra(x, y, z) {
  let s = 0;
  for (const b of mundo.sombras) {
    const y0 = b.y0 || 0;
    let t0 = 0, t1 = 1e4;
    for (const [o, d, a, c] of [[x, SOL.x, b.x0, b.x1], [y, SOL.y, y0, b.y1], [z, SOL.z, b.z0, b.z1]]) {
      if (Math.abs(d) < 1e-6) { if (o < a || o > c) { t0 = 1; t1 = 0; } continue; }
      let ta = (a - o) / d, tb = (c - o) / d; if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    }
    if (t1 > t0 && t1 > 0) return 1;
  }
  for (const p of mundo.parciales) {
    const t = (p.y0 - y) / SOL.y; if (t < 0) continue;
    const px = x + SOL.x * t, pz = z + SOL.z * t;
    if (px > p.x0 && px < p.x1 && pz > p.z0 && pz < p.z1) s = Math.max(s, p.f);
  }
  for (const c of A.copas) {
    _o.set(x - c.x, y - c.y, z - c.z);
    const b = _o.dot(SOL), cc = _o.lengthSq() - (c.r * 0.8) ** 2;
    if (b * b - cc > 0 && -b > 0) s = Math.max(s, 0.85);
  }
  return s;
}
const BASE = { calle: 1, banqueta: 0.88, patio: 0.72, jardin: 0.58, portal: 0.2 };
function calorObjetivo(x, z) {
  let c = BASE[superficie(x, z)] * (1 - 0.72 * sombra(x, 1.4, z));
  const dx = Math.max(0, Math.abs(x - 9) - 9), dz = Math.max(0, Math.abs(z + 15) - 5);
  c -= 0.15 * Math.max(0, 1 - Math.hypot(dx, dz) / 6); // el estanque refresca
  return Math.max(0, Math.min(1, c));
}

const ctl = new Control(canvas, cam, mundo);
if (qs.get('cam')) { const [x, z, yaw, pitch] = qs.get('cam').split(',').map(Number); ctl.x = x; ctl.z = z; ctl.yaw = yaw || 0; ctl.pitch = pitch || 0; }
let calor = calorObjetivo(ctl.x, ctl.z);

// estímulos del lugar (0..1) para el modelo neuro; reglas simples, ver neuro.js
function estimulos(x, z) {
  const sup = superficie(x, z);
  const ruido = sup === 'calle' ? 1 : sup === 'banqueta' ? 0.85 : sup === 'portal' ? 0.25 : 0.2 + 0.45 * Math.exp(-Math.max(0, x + 16) / 12);
  let verde = sup === 'jardin' ? 0.45 : 0;
  for (const c of A.copas) { const d = Math.hypot(x - c.x, z - c.z); if (d < 14) verde += 0.15 * (1 - d / 14); }
  const dx = Math.max(0, Math.abs(x - 9) - 9), dz = Math.max(0, Math.abs(z + 15) - 5);
  const agua = Math.max(0, 1 - Math.hypot(dx, dz) / 9);
  const s = sombra(x, 1.4, z);
  const refugio = sup === 'portal' ? 1 : (x > -10 && x < 6 && Math.abs(z) < 4) ? 0.7 : s > 0.5 ? 0.35 : 0;
  let gente = 0;
  for (const g of _gente) { const d = Math.hypot(x - g.c.position.x, z - g.c.position.z); if (d < 4) gente += 0.35 * (1 - d / 4); }
  const demanda = sup === 'calle' ? 1 : sup === 'banqueta' ? 0.45 : 0.08;
  return { calor, ruido, verde: Math.min(1, verde), agua, refugio, gente: Math.min(1, gente), demanda, comida: 0, asiento: 0, recamara: 0,
    marcha: Math.min(1, ctl.vel / 1.45), carrera: Math.max(0, (ctl.vel - 1.6) / 2) };
}
const neuro = new Neuro();
let medalla = 0;
neuro.alGanar = () => { medalla = 1; ctl.vibra(0.35, 90); setTimeout(() => ctl.vibra(0.6, 160), 180); };

// ciclo
const reloj = new THREE.Clock(); let t = 0, lento = 0, latido = 0;
function cuadro() {
  const dt = Math.min(0.05, reloj.getDelta()); t += dt; U.t.value = t; mCielo.uniforms.uT.value = t;
  ctl.actualiza(dt);
  gente.actualiza(dt, t);
  mundo.agua.offset.x += dt * 0.012; mundo.agua.offset.y += dt * 0.007;
  calor += (calorObjetivo(ctl.x, ctl.z) - calor) * (1 - Math.exp(-dt / 2.2));
  neuro.actualiza(dt, estimulos(ctl.x, ctl.z), ctl.x, ctl.z);
  ctl.cansancio = neuro.e.fatiga;
  medalla = Math.max(0, medalla - dt / 3.5);
  // estrés alto: el mando late como corazón
  latido -= dt; if (neuro.e.estres > 0.6 && latido <= 0) { ctl.vibra(0.12 + 0.25 * (neuro.e.estres - 0.6), 60); latido = 60 / (70 + 60 * neuro.e.estres); }
  cielo.position.copy(cam.position);
  // sombra que sigue al jugador, ajustada a la retícula del mapa (sin parpadeo)
  const paso = 110 / Q.sombra, fx = cam.position.x - Math.sin(ctl.yaw) * 25, fz = cam.position.z - Math.cos(ctl.yaw) * 25;
  sol.target.position.set(Math.round(fx / paso) * paso, 0, Math.round(fz / paso) * paso);
  sol.position.copy(sol.target.position).addScaledVector(SOL, 150);
  motor.render(esc, cam, { t, calor, expo: 1.0 + calor * 0.12, estres: Math.max(0, (neuro.e.estres - 0.3) / 0.7), medalla: Math.sin(Math.min(1, medalla) * Math.PI) });
  // si el equipo no alcanza, baja resolución
  lento = dt > 0.042 ? lento + dt : Math.max(0, lento - dt);
  if (lento > 2.5 && motor.r.getPixelRatio() > 0.75) { motor.r.setPixelRatio(motor.r.getPixelRatio() - 0.25); motor.tamano(); lento = 0; }
  requestAnimationFrame(cuadro);
}
requestAnimationFrame(cuadro);

window.JUEGO = { motor, esc, cam, ctl, gente, neuro, estimulos, get calor() { return calor; }, sombra, calorObjetivo };
