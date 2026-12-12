// Recorrido lineal sin texto: metas en orden, guía de pétalos de jacaranda que vuela hacia la siguiente,
// puestos del mercado en la nave sur y la recámara del depa fresco (escena aparte, lejos del mundo).
// SUPUESTOS: orden de metas, puestos y recámara son de juego (no salen de planos); la recámara mira al oriente
// (sin sol de tarde), con celosía de madera, ventilación cruzada y piso de concreto.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { azar, tex, aplanado, concretoBanqueta, madera as texMadera } from './texturas.js';
// huertos: esquina inferior izquierda (surponiente, planta con norte arriba) de la planta baja de la nave sur
// (Gabriel 2026-12-07); tamaño 15 × 24 m = SUPUESTO
export const HUERTO = { u0: 508, u1: 523, v0: 328, v1: 352 };

// metas en (u, v) del visor; r: radio de llegada
export const METAS = [
  { id: 'plaza', u: 462, v: 458, r: 6 },
  { id: 'aro', u: 470.5, v: 427, r: 5 },
  { id: 'laguna', u: 478, v: 400, r: 5 },
  { id: 'mercado', u: 522, v: 372, r: 6 },
  { id: 'jardin', u: 534, v: 452, r: 6 },
  { id: 'depa', u: 548, v: 472, r: 3.5 },
];

// ---------- puestos del mercado ----------
export function puestos(mundo, aX, aZ) {
  const r = azar(2024), grupo = new THREE.Group(), lista = [];
  const LONA = ['#e4007c', '#f2b51e', '#1f8fd1', '#2fa36b', '#e4572e', '#7b3fa0'];
  const mesa = [], patas = [], lonas = {}, fruta = [], col = [];
  const nave = { u0: 507, u1: 556, v0: 327, v1: 392 };
  for (let v = nave.v0 + 3; v < nave.v1 - 3; v += 7) for (let u = nave.u0 + 3; u < nave.u1 - 3; u += 5.2) {
    // la huella (2.4 × 1.4 + paso) debe estar libre
    let libre = true;
    for (let du = -1.6; du <= 1.6 && libre; du += 0.5) for (let dv = -1.2; dv <= 1.2; dv += 0.5) if (mundo.bloqueado(aX(u + du), aZ(v + dv))) { libre = false; break; }
    if (!libre || r() < 0.15 || (u > HUERTO.u0 - 2 && u < HUERTO.u1 + 2 && v > HUERTO.v0 - 2 && v < HUERTO.v1 + 2)) continue; // esquina de huertos
    const x = aX(u), z = aZ(v), giro = r() < 0.5 ? 0 : Math.PI;
    const m = new THREE.Matrix4().makeRotationY(giro).setPosition(x, 0.15, z);
    mesa.push(new THREE.BoxGeometry(2.4, 0.06, 1.2).translate(0, 0.9, 0).applyMatrix4(m));
    for (const [px, pz] of [[-1.1, -0.5], [1.1, -0.5], [-1.1, 0.5], [1.1, 0.5]]) patas.push(new THREE.CylinderGeometry(0.025, 0.025, 2.3, 6).translate(px, 1.15, pz).applyMatrix4(m));
    const c = LONA[(r() * LONA.length) | 0];
    const lona = new THREE.PlaneGeometry(2.7, 1.8, 6, 1); // lona combada
    const p = lona.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, -0.12 * Math.cos(p.getX(i) / 2.7 * Math.PI) ** 2);
    lona.rotateX(-Math.PI / 2 + 0.12); lona.translate(0, 2.35, 0); lona.applyMatrix4(m);
    (lonas[c] ||= []).push(lona.toNonIndexed());
    // fruta / verdura: montones de esferas de color
    const tonos = [['#e8401c', '#f28a1a', '#f4c430'], ['#3f8f2a', '#8cbf3f', '#d9e05a'], ['#a8172a', '#e83a5c', '#6b1a3a'], ['#f2e8c9', '#d9a441', '#8a5a2b']][(r() * 4) | 0];
    for (let k = 0; k < 4; k++) {
      const cx = -0.85 + k * 0.57, tn = new THREE.Color(tonos[(r() * 3) | 0]).convertSRGBToLinear();
      for (let q = 0; q < 9; q++) {
        const g = new THREE.SphereGeometry(0.055 + r() * 0.03, 7, 5).translate(cx + (r() - 0.5) * 0.4, 0.98 + (q > 5 ? 0.08 : 0), (r() - 0.5) * 0.7).applyMatrix4(m).toNonIndexed();
        const cc = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < cc.length; i += 3) { cc[i] = tn.r; cc[i + 1] = tn.g; cc[i + 2] = tn.b; }
        g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(cc, 3)); fruta.push(g);
      }
    }
    const fonda = r() < 0.35;
    lista.push({ x, z, fonda, vendedor: { x: x + Math.sin(giro) * -0.9, z: z + Math.cos(giro) * -0.9, rot: giro } });
    for (let du = -1.3; du <= 1.3; du += 0.5) for (let dv = -0.7; dv <= 0.7; dv += 0.5) { const i = mundo.bloq.i(u + du, v + dv); if (i >= 0) mundo.bloq.a[i] = 1; }
  }
  const malla = (gs, mat) => { if (!gs.length) return; const me = new THREE.Mesh(mergeGeometries(gs), mat); me.castShadow = me.receiveShadow = true; grupo.add(me); };
  malla(mesa.map((g) => g.toNonIndexed()), new THREE.MeshStandardMaterial({ color: 0x9a7350, roughness: 0.8 }));
  malla(patas.map((g) => g.toNonIndexed()), new THREE.MeshStandardMaterial({ color: 0x8a8d90, roughness: 0.4, metalness: 0.7 }));
  for (const [c, gs] of Object.entries(lonas)) malla(gs, new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, side: THREE.DoubleSide, emissive: c, emissiveIntensity: 0.06 }));
  malla(fruta, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45 }));
  // vapor de las fondas
  const vapor = [];
  const tv = new THREE.CanvasTexture((() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return c; })());
  for (const p of lista) if (p.fonda) for (let k = 0; k < 6; k++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tv, transparent: true, depthWrite: false, opacity: 0.5 }));
    s.userData = { x: p.x + (Math.random() - 0.5) * 0.6, z: p.z + (Math.random() - 0.5) * 0.4, f: k / 6 };
    grupo.add(s); vapor.push(s);
  }
  const actualiza = (dt, t) => {
    for (const s of vapor) {
      const f = (s.userData.f + t * 0.18) % 1;
      s.position.set(s.userData.x + Math.sin(t + f * 5) * 0.1, 1.1 + f * 1.4, s.userData.z);
      s.scale.setScalar(0.25 + f * 0.7); s.material.opacity = 0.45 * (1 - f) * Math.min(1, f * 5);
    }
  };
  return { grupo, lista, actualiza };
}

// ---------- guía de pétalos ----------
export class Guia {
  constructor(esc, mundo, aX, aZ, aU, aV) {
    Object.assign(this, { mundo, aX, aZ, aU, aV });
    const g = new THREE.PlaneGeometry(0.16, 0.11);
    const m = new THREE.MeshStandardMaterial({ color: 0xc09af2, emissive: 0x8a55e0, emissiveIntensity: 1.1, side: THREE.DoubleSide, roughness: 0.6 });
    this.n = 90; this.im = new THREE.InstancedMesh(g, m, this.n); this.im.frustumCulled = false; esc.add(this.im);
    this.camino = null; this.meta = null; this.cuenta = 0; this.mostrar = 1; this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.E = new THREE.Euler();
    this.fase = Array.from({ length: this.n }, (_, i) => i / this.n);
  }

  // BFS en la rejilla de bloqueo, del jugador a la meta; devuelve polilínea (x, z) suavizada cada ~1.5 m
  ruta(x, z, meta) {
    const b = this.mundo.bloq, nu = b.nu, s = b.i(this.aU(x), this.aV(z)), t = b.i(meta.u, meta.v);
    if (s < 0 || t < 0) return null;
    const prev = new Int32Array(b.a.length).fill(-1), q = new Int32Array(b.a.length); let h = 0, n = 0;
    q[n++] = s; prev[s] = s;
    while (h < n) {
      const k = q[h++]; if (k === t) break;
      const i = k % nu;
      for (const d of [1, -1, nu, -nu]) {
        const kk = k + d; if (kk < 0 || kk >= b.a.length || prev[kk] >= 0) continue;
        if ((d === 1 && i === nu - 1) || (d === -1 && i === 0)) continue;
        if (b.a[kk] && kk !== t) continue;
        prev[kk] = k; q[n++] = kk;
      }
    }
    if (prev[t] < 0) return null;
    const pts = []; let k = t, c = 0;
    while (k !== s) { if (c++ % 3 === 0) pts.push([this.aX(b.u0 + (k % nu + 0.5) * b.h), this.aZ(b.v0 + (((k / nu) | 0) + 0.5) * b.h)]); k = prev[k]; }
    pts.push([x, z]); pts.reverse();
    if (pts.length < 2) return null; // ya en la meta
    // suavizado
    for (let it = 0; it < 3; it++) for (let i = 1; i < pts.length - 1; i++) pts[i] = [(pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) / 4, (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) / 4];
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts, L };
  }

  punto(d) {
    const { pts, L } = this.camino; let k = 1; while (k < L.length - 1 && L[k] < d) k++;
    const u = (d - L[k - 1]) / (L[k] - L[k - 1] || 1), a = pts[k - 1], b = pts[k];
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }

  actualiza(dt, t, x, z, meta, visible) {
    this.cuenta -= dt;
    if (meta !== this.meta || this.cuenta <= 0) { this.meta = meta; this.cuenta = 2; this.camino = meta ? this.ruta(x, z, meta) : null; }
    this.mostrar += ((visible && this.camino ? 1 : 0) - this.mostrar) * Math.min(1, dt * 1.5);
    const tot = this.camino ? Math.min(26, this.camino.L[this.camino.L.length - 1]) : 0;
    for (let i = 0; i < this.n; i++) {
      if (!this.camino || this.mostrar < 0.02) { this.M.makeScale(0, 0, 0); this.im.setMatrixAt(i, this.M); continue; }
      const f = (this.fase[i] + t * 0.05) % 1, d = 1.5 + f * tot, [px, pz] = this.punto(d);
      const y = 1.0 + 0.5 * Math.sin(t * 0.9 + i * 1.7) + 0.25 * Math.sin(t * 2.3 + i);
      this.E.set(t * 2 + i, t * 1.3 + i * 0.7, t * 1.7); this.Q.setFromEuler(this.E);
      const s = this.mostrar * Math.min(1, f * 6, (1 - f) * 4) * (0.8 + 0.4 * ((i * 37) % 10) / 10);
      this.M.compose(new THREE.Vector3(px + Math.sin(t + i) * 0.4, y, pz + Math.cos(t * 1.1 + i) * 0.4), this.Q, new THREE.Vector3(s, s, s));
      this.im.setMatrixAt(i, this.M);
    }
    this.im.instanceMatrix.needsUpdate = true;
  }
}

// ---------- recámara del depa fresco ----------
// Escena dentro del mismo mundo pero lejos (x = 3000): 4.2 × 5.6 m, h 2.7; ventana al oriente con celosía.
export function recamara() {
  const O = new THREE.Vector3(3000, 0, 0), g = new THREE.Group(); g.position.copy(O);
  const W = 4.2, D = 5.6, H = 2.7;
  const tA = tex(aplanado()); tA.repeat.set(1.5, 1.5);
  const tP = tex(concretoBanqueta()); tP.repeat.set(2, 2);
  const tM = tex(texMadera());
  const muro = new THREE.MeshStandardMaterial({ map: tA, color: 0xf6f3ec, roughness: 0.9, side: THREE.DoubleSide });
  const piso = new THREE.MeshStandardMaterial({ map: tP, color: 0xa9a49b, roughness: 0.45 });
  const madera = new THREE.MeshStandardMaterial({ map: tM, color: 0xc08a5a, roughness: 0.65 });
  const tela = new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.95 });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
  add(new THREE.BoxGeometry(W, 0.1, D), piso, 0, -0.05, 0);
  add(new THREE.BoxGeometry(W, 0.1, D), muro, 0, H + 0.05, 0);
  add(new THREE.BoxGeometry(0.15, H, D), muro, -W / 2, H / 2, 0);           // poniente ciego (sin sol de tarde)
  add(new THREE.BoxGeometry(W, H, 0.15), muro, 0, H / 2, -D / 2);
  add(new THREE.BoxGeometry(W, H, 0.15), muro, 0, H / 2, D / 2);
  // oriente: muro con ventana 2.4 × 1.5 a 0.9 m, celosía de madera vertical
  const ox = W / 2;
  add(new THREE.BoxGeometry(0.15, 0.9, D), muro, ox, 0.45, 0);
  add(new THREE.BoxGeometry(0.15, H - 2.4, D), muro, ox, 2.4 + (H - 2.4) / 2, 0);
  add(new THREE.BoxGeometry(0.15, 1.5, (D - 2.4) / 2), muro, ox, 1.65, -(D / 2 + 1.2) / 2 - 0.0);
  add(new THREE.BoxGeometry(0.15, 1.5, (D - 2.4) / 2), muro, ox, 1.65, (D / 2 + 1.2) / 2);
  for (let k = 0; k < 13; k++) add(new THREE.BoxGeometry(0.06, 1.5, 0.04), madera, ox + 0.35, 1.65, -1.2 + k * 0.2);
  // ventila alta al poniente (ventilación cruzada) también con lamas
  for (let k = 0; k < 8; k++) add(new THREE.BoxGeometry(0.16, 0.03, 1.6), madera, -W / 2, 2.25 + k * 0.045, 0).rotation.z = 0.5;
  add(new THREE.BoxGeometry(1.6, 0.012, 2.2), new THREE.MeshStandardMaterial({ color: 0x5f7f8a, roughness: 1 }), 0.4, 0.006, 0.2); // tapete
  // cama, buró, planta, ventilador
  add(new THREE.BoxGeometry(1.6, 0.3, 2.1), madera, -0.9, 0.2, 1.2);
  add(new THREE.BoxGeometry(1.55, 0.22, 2.0), tela, -0.9, 0.45, 1.22);
  add(new THREE.BoxGeometry(1.5, 0.12, 0.45), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }), -0.9, 0.62, 2.0);
  add(new THREE.BoxGeometry(0.45, 0.5, 0.4), madera, 0.25, 0.25, 2.3);
  add(new THREE.CylinderGeometry(0.18, 0.14, 0.35, 12), new THREE.MeshStandardMaterial({ color: 0xb5643f, roughness: 0.8 }), 1.6, 0.18, -2.3);
  const hoja = new THREE.MeshStandardMaterial({ color: 0x3f7f45, roughness: 0.6, side: THREE.DoubleSide });
  for (let k = 0; k < 9; k++) { const h = add(new THREE.PlaneGeometry(0.16, 0.7), hoja, 1.6, 0.7, -2.3); h.rotation.set(0.3 * Math.sin(k), k * 0.7, 0.35); }
  const aspa = new THREE.Group(); aspa.position.set(0, H - 0.35, 0.3); g.add(aspa);
  for (let k = 0; k < 3; k++) { const a = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.015, 0.12), madera); a.position.x = 0.32; const p = new THREE.Group(); p.rotation.y = k * 2.094; p.add(a); aspa.add(p); }
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.3, 6), madera, 0, H - 0.2, 0.3);
  // luz fresca de oriente (cielo, no sol): rectángulo suave
  const luz = new THREE.PointLight(0xe8eef2, 5, 9, 1.6); luz.position.set(ox - 0.6, 1.9, 0); g.add(luz);
  const cama = { x: O.x - 0.9, z: O.z + 1.2 };
  const mundo = {
    bloqueado: (x, z) => { const lx = x - O.x, lz = z - O.z; if (Math.abs(lx) > W / 2 - 0.25 || Math.abs(lz) > D / 2 - 0.25) return true; return lx < -0.05 && lx > -1.75 && lz > 0.1 && lz < 2.3; },
    alturaPiso: () => 0, limites: { x0: O.x - 10, x1: O.x + 10, z0: O.z - 10, z1: O.z + 10 }, circulos: [],
  };
  return { grupo: g, O, cama, mundo, actualiza: (dt) => { aspa.rotation.y += dt * 3.5; } };
}

// ---------- mobiliario: luminarias (postes reales de ATLAMPA_DATOS) y bancas (SUPUESTO: alrededor de la laguna y en la plaza)
export function mobiliario(mundo, D, G, aX, aZ, copasCorte = []) {
  const grupo = new THREE.Group(), bancas = [];
  const acero = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.4, metalness: 0.7 });
  const madera = new THREE.MeshStandardMaterial({ map: tex(texMadera()), color: 0xb98a5c, roughness: 0.7 });
  const lamp = new THREE.MeshStandardMaterial({ color: 0xf4f1e8, emissive: 0xfff3d6, emissiveIntensity: 0.15 });
  lamp.userData.noche = 8; // el motor la enciende de noche
  const postes = [], cabezas = [], tablas = [], patas = [];
  for (const [u, v] of D.postes) {
    const x = aX(u), z = aZ(v);
    postes.push(new THREE.CylinderGeometry(0.07, 0.1, 8, 8).translate(x, 4, z).toNonIndexed());
    postes.push(new THREE.CylinderGeometry(0.035, 0.035, 1.6, 6).rotateZ(Math.PI / 2).translate(x + 0.75, 7.9, z).toNonIndexed());
    cabezas.push(new THREE.BoxGeometry(0.6, 0.12, 0.28).translate(x + 1.45, 7.85, z).toNonIndexed());
    const i = mundo.bloq.i(u, v); if (i >= 0) mundo.bloq.a[i] = 1;
  }
  const banca = (u, v, ang, extra = {}) => {
    const x = aX(u), z = aZ(v), m = new THREE.Matrix4().makeRotationY(ang).setPosition(x, 0.15, z);
    for (let k = 0; k < 4; k++) tablas.push(new THREE.BoxGeometry(1.8, 0.035, 0.1).translate(0, 0.45, -0.18 + k * 0.12).applyMatrix4(m).toNonIndexed());
    for (let k = 0; k < 2; k++) tablas.push(new THREE.BoxGeometry(1.8, 0.1, 0.03).translate(0, 0.62 + k * 0.13, -0.24).applyMatrix4(m).toNonIndexed());
    for (const s of [-0.75, 0.75]) patas.push(new THREE.BoxGeometry(0.06, 0.45, 0.5).translate(s, 0.22, -0.02).applyMatrix4(m).toNonIndexed());
    bancas.push({ x, z, ang, ...extra });
  };
  // laguna: un anillo de bancas mirando al agua, fuera del borde de piedra
  const L = G.PAI.laguna;
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * 6.283 + 0.3, r = L.borde + 2.2, u = L.c[0] + Math.cos(a) * r, v = L.c[1] + Math.sin(a) * r;
    let libre = true; for (let d = -1; d <= 1 && libre; d += 0.5) if (mundo.bloqueado(aX(u + Math.cos(a + 1.57) * d), aZ(v + Math.sin(a + 1.57) * d))) libre = false;
    if (libre && mundo.tipoEn(aX(u), aZ(v)) !== 4) banca(u, v, Math.atan2(Math.cos(a), Math.sin(a)) + Math.PI);
  }
  // plaza del corte del aro: una banca bajo cada copa, de espaldas al tronco (SUPUESTO de ubicación)
  for (const c of copasCorte) {
    let hecha = false;
    for (let k = 0; k < 12 && !hecha; k++) {
      const a = k / 12 * 6.283 + 0.4, d = Math.max(2.2, c.r * 0.5), x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d;
      let libre = true;
      for (const [ox, oz] of [[0, 0], [0.9, 0], [-0.9, 0], [0, 0.9], [0, -0.9], [Math.cos(a) * 1.5, Math.sin(a) * 1.5]]) if (mundo.bloqueado(x + ox, z + oz)) libre = false;
      if (!libre) continue;
      // frente del asiento = (sin ang, cos ang) en x, z = hacia afuera de la copa
      banca(x + G.CEN[0], G.CEN[1] - z, Math.atan2(Math.cos(a), Math.sin(a)), { corte: true }); hecha = true;
    }
  }
  const malla = (gs, mat) => { if (!gs.length) return; const me = new THREE.Mesh(mergeGeometries(gs), mat); me.castShadow = me.receiveShadow = true; grupo.add(me); };
  malla(postes, acero); malla(cabezas, lamp); malla(tablas, madera); malla(patas, acero);
  return { grupo, bancas };
}

// ---------- huertos en la planta baja de la nave sur (esquina surponiente, ver HUERTO) ----------
// camas elevadas de 1.2 × 4 m con pasillos de 1 m; lechugas, milpa baja y jitomate en tutores
export function huertos(mundo, aX, aZ, H) {
  const grupo = new THREE.Group(), r = azar(77);
  const cama = [], tierra = [], hoja = [], jito = [], tutor = [];
  for (let u = H.u0 + 0.8; u < H.u1 - 0.8; u += 2.3) for (let v = H.v0 + 2.5; v < H.v1 - 2.5; v += 5.2) {
    let ok = true;
    for (let du = -0.7; du <= 0.7 && ok; du += 0.35) for (let dv = -2.1; dv <= 2.1; dv += 0.5) if (mundo.bloqueado(aX(u + du), aZ(v + dv)) || mundo.alturaPiso(aX(u + du), aZ(v + dv)) > 0.5) { ok = false; break; }
    if (!ok) continue;
    const x = aX(u), z = aZ(v);
    cama.push(new THREE.BoxGeometry(1.25, 0.45, 4.1).translate(x, 0.15 + 0.225, z).toNonIndexed());
    tierra.push(new THREE.BoxGeometry(1.1, 0.04, 3.95).translate(x, 0.15 + 0.46, z).toNonIndexed());
    const tipo = r();
    for (let k = 0; k < 8; k++) for (const s of [-0.3, 0.3]) {
      const px = x + s, pz = z - 1.7 + k * 0.48;
      if (tipo < 0.5) hoja.push(new THREE.IcosahedronGeometry(0.16 + r() * 0.05, 0).scale(1, 0.6, 1).translate(px, 0.72, pz).toNonIndexed());
      else if (tipo < 0.8) { tutor.push(new THREE.BoxGeometry(0.02, 0.9, 0.02).translate(px, 1.05, pz).toNonIndexed()); hoja.push(new THREE.IcosahedronGeometry(0.14, 0).scale(0.8, 1.6, 0.8).translate(px, 0.95, pz).toNonIndexed()); if (r() < 0.6) jito.push(new THREE.IcosahedronGeometry(0.05, 0).translate(px + 0.06, 0.85 + r() * 0.3, pz).toNonIndexed()); }
      else hoja.push(new THREE.ConeGeometry(0.08, 0.7, 5).translate(px, 0.95, pz).toNonIndexed());
    }
  }
  const malla = (gs, mat) => { if (!gs.length) return; const me = new THREE.Mesh(mergeGeometries(gs), mat); me.castShadow = me.receiveShadow = true; grupo.add(me); };
  malla(cama, new THREE.MeshStandardMaterial({ map: tex(texMadera()), color: 0x9a7350, roughness: 0.8 }));
  malla(tierra, new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 1 }));
  malla(hoja, new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.75, flatShading: true }));
  malla(jito, new THREE.MeshStandardMaterial({ color: 0xd8321e, roughness: 0.5 }));
  malla(tutor, new THREE.MeshStandardMaterial({ color: 0x8a6a45, roughness: 0.9 }));
  return grupo;
}
