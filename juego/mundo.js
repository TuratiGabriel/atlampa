// Mundo de prueba: Calle del Fresno → acceso → patio → vivienda modular (5.5 × 3 m). x = oriente, z = sur.
// SUPUESTO: trazo esquemático para probar gráficos; no es la planta real del predio.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { azar, tex, normalDe, asfalto, concretoBanqueta, adoquin, concretoAparente, aplanado, madera, lienzo } from './texturas.js';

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

class Cubetas {
  constructor() { this.m = new Map(); }
  add(mat, g, esc = 1) { if (!this.m.has(mat)) this.m.set(mat, { gs: [], esc }); this.m.get(mat).gs.push(g); }
  mallas(grupo, { sombra = true } = {}) {
    for (const [mat, { gs, esc }] of this.m) {
      const mixto = gs.some((g) => !g.index);
      const limpias = gs.map((g) => {
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
        if (mixto && g.index) g = g.toNonIndexed();
        uvMundo(g, esc); return g;
      });
      const m = new THREE.Mesh(mergeGeometries(limpias), mat);
      m.castShadow = sombra && !mat.userData.sinSombra; m.receiveShadow = true; grupo.add(m);
    }
  }
}
const caja = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const cajaMinMax = (x0, x1, y0, y1, z0, z1) => caja(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

export function crearMundo(U) {
  const grupo = new THREE.Group(), cub = new Cubetas();
  const solidos = [], sombras = [], parciales = [], circulos = [];
  const plantas = [], agavesL = [];
  const r = azar(2024);

  const T = (c, o = {}) => { const t = tex(c, o); return t; };
  const cAsf = asfalto(), cBan = concretoBanqueta(), cAdo = adoquin(), cCon = concretoAparente();
  const mAsfalto = new THREE.MeshStandardMaterial({ map: T(cAsf), normalMap: T(normalDe(cAsf, 3), { srgb: false }), roughness: 0.93 });
  const mBanqueta = new THREE.MeshStandardMaterial({ map: T(cBan), normalMap: T(normalDe(cBan, 2), { srgb: false }), roughness: 0.88 });
  const mAdoquin = new THREE.MeshStandardMaterial({ map: T(cAdo), normalMap: T(normalDe(cAdo, 4), { srgb: false }), roughness: 0.85 });
  const mConcreto = new THREE.MeshStandardMaterial({ map: T(cCon), normalMap: T(normalDe(cCon, 1.5), { srgb: false }), roughness: 0.86 });
  const tApl = T(aplanado()), nApl = T(normalDe(aplanado(), 1.5), { srgb: false });
  const apl = (hex) => new THREE.MeshStandardMaterial({ map: tApl, normalMap: nApl, color: hex, roughness: 0.9 });
  const mVivienda = apl(0xf0ebe2), mTerracota = apl(0xc9876a);
  const mVecinos = [0xe7b7a8, 0xf0d48a, 0xa9cbb5, 0xe9e2d4, 0xd77d6a, 0x9fb8d1, 0xf2a65a, 0xd9c7e8].map(apl);
  const mVidrio = new THREE.MeshPhysicalMaterial({ color: 0x1e2a33, roughness: 0.05, metalness: 0.25, envMapIntensity: 1.4 });
  const mMetal = new THREE.MeshStandardMaterial({ color: 0x2b2d30, metalness: 0.7, roughness: 0.42 });
  const mCortina = new THREE.MeshStandardMaterial({ color: 0x8d9094, metalness: 0.55, roughness: 0.5, normalMap: T(lienzo(64, (g, n) => { for (let y = 0; y < n; y += 8) { const gr = g.createLinearGradient(0, y, 0, y + 8); gr.addColorStop(0, '#000'); gr.addColorStop(1, '#fff'); g.fillStyle = gr; g.fillRect(0, y, n, 8); } }), { srgb: false }) });
  const mMadera = new THREE.MeshStandardMaterial({ map: T(madera()), roughness: 0.7 });
  const mTierra = new THREE.MeshStandardMaterial({ color: 0x3a3a20, roughness: 1 });
  const mPintura = new THREE.MeshStandardMaterial({ color: 0xe9e7e0, roughness: 0.6 });
  const mNegro = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.6 });
  const mPiedra = new THREE.MeshStandardMaterial({ map: T(cCon), color: 0xb5ab9a, roughness: 0.8 });
  // agua: normal animada
  const cOla = lienzo(256, (g, n) => { const rr = azar(5); g.fillStyle = '#808080'; g.fillRect(0, 0, n, n); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(${rr() < 0.5 ? 255 : 0},${rr() < 0.5 ? 255 : 0},128,.06)`; g.beginPath(); g.arc(rr() * n, rr() * n, 6 + rr() * 22, 0, 7); g.fill(); } });
  const nOla = T(normalDe(cOla, 6), { srgb: false }); nOla.repeat.set(4, 3);
  const mAgua = new THREE.MeshPhysicalMaterial({ color: 0x0b2223, roughness: 0.04, metalness: 0.1, normalMap: nOla, normalScale: new THREE.Vector2(0.35, 0.35), envMapIntensity: 1.6 });
  mAgua.userData.sinSombra = true;

  // ── suelos
  const suelo = (mat, x0, x1, z0, z1, y, esc) => cub.add(mat, cajaMinMax(x0, x1, y - 0.3, y, z0, z1), esc);
  suelo(mAsfalto, -30, -20, -130, 130, 0, 4);
  suelo(mBanqueta, -34, -30, -130, 130, 0.15, 2); suelo(mBanqueta, -20, -16, -130, 130, 0.15, 2);
  for (const x of [-30.1, -19.9]) cub.add(mConcreto, caja(0.2, 0.18, 260, x, 0.06, 0), 2.4);
  // patio
  suelo(mAdoquin, -16, 30, -4, 4, 0.15, 3);
  suelo(mAdoquin, 6, 9, 4, 30, 0.15, 3);
  for (const [x0, x1, z0, z1] of [[-16, 30, -28, -4], [-16, 6, 4, 30], [9, 30, 4, 30]]) suelo(mTierra, x0, x1, z0, z1, 0.14, 4);
  suelo(mBanqueta, -16, 30, -130, -42, 0.15, 2); suelo(mBanqueta, -16, 30, 42, 130, 0.15, 2);
  // fondo lejano
  const lejos = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6d675c, roughness: 1 }));
  lejos.position.y = -0.02; lejos.receiveShadow = true; grupo.add(lejos);
  // marcas viales
  for (let z = -128; z < 128; z += 6) cub.add(mPintura, caja(0.12, 0.01, 3, -25, 0.005, z), 1);
  for (let x = -29.2; x < -20.5; x += 0.9) cub.add(mPintura, caja(0.45, 0.012, 3.2, x, 0.006, 0), 1);
  for (const x of [-29.85, -20.15]) for (let z = -120; z < 120; z += 13) cub.add(mNegro, caja(0.35, 0.02, 0.8, x + (x < -25 ? 0.3 : -0.3), 0.005, z), 1);

  // ── vecinos (casas de 2–3 niveles, tinacos, herrería)
  function casa(x0, z0, w, frente /* +1 mira al oriente, -1 al poniente */, cara) {
    const niveles = 2 + (r() < 0.5 ? 1 : 0), h = niveles * 2.9 + 0.4, fondo = 12, mat = mVecinos[(r() * mVecinos.length) | 0];
    const xa = cara, xb = cara - frente * fondo;
    cub.add(mat, cajaMinMax(Math.min(xa, xb), Math.max(xa, xb), 0, h, z0, z0 + w), 2);
    solidos.push({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), z0, z1: z0 + w }); sombras.push({ x0: Math.min(xa, xb), x1: Math.max(xa, xb), y1: h, z0, z1: z0 + w });
    cub.add(mat, cajaMinMax(Math.min(xa, xa + frente * 0.15), Math.max(xa, xa + frente * 0.15), h - 0.35, h, z0, z0 + w), 2); // pretil
    // planta baja: cortina o puerta
    const fx = xa + frente * 0.02;
    if (r() < 0.6) {
      const cw = Math.min(w - 1.2, 3.2 + r() * 1.5), cz = z0 + 0.6 + r() * (w - 1.2 - cw);
      cub.add(mCortina, cajaMinMax(Math.min(fx, fx - frente * 0.12), Math.max(fx, fx - frente * 0.12), 0.15, 2.6, cz, cz + cw), 1);
    } else {
      const pz = z0 + 1 + r() * (w - 2.4);
      cub.add(mMetal, cajaMinMax(Math.min(fx, fx - frente * 0.1), Math.max(fx, fx - frente * 0.1), 0.15, 2.2, pz, pz + 1.1), 1);
    }
    for (let n = 1; n < niveles; n++) {
      const y = n * 2.9 + 0.9;
      for (let wz = z0 + 1.2; wz + 1.4 < z0 + w - 0.8; wz += 2.8) {
        cub.add(mVidrio, cajaMinMax(Math.min(fx, fx - frente * 0.08), Math.max(fx, fx - frente * 0.08), y, y + 1.3, wz, wz + 1.4), 1);
        for (let b = 0; b <= 6; b++) cub.add(mNegro, caja(0.03, 1.36, 0.03, fx + frente * 0.06, y + 0.65, wz + b * 1.4 / 6), 1);
        cub.add(mNegro, caja(0.03, 0.03, 1.44, fx + frente * 0.06, y + 1.31, wz + 0.7), 1);
        cub.add(mNegro, caja(0.03, 0.03, 1.44, fx + frente * 0.06, y, wz + 0.7), 1);
      }
      cub.add(mat, cajaMinMax(Math.min(fx, fx + frente * 0.12), Math.max(fx, fx + frente * 0.12), n * 2.9 + 0.05, n * 2.9 + 0.2, z0, z0 + w), 2); // cornisa
    }
    // tinaco y varillas
    const tx = cara - frente * (3 + r() * 6), tz = z0 + 1 + r() * (w - 2);
    const tin = new THREE.CylinderGeometry(0.55, 0.55, 1.15, 16).translate(tx, h + 0.75, tz);
    cub.add(mNegro, tin, 1); cub.add(mNegro, new THREE.SphereGeometry(0.55, 16, 6, 0, 6.3, 0, 1.2).scale(1, 0.4, 1).translate(tx, h + 1.32, tz), 1);
    cub.add(mConcreto, caja(1.4, 0.2, 1.4, tx, h + 0.1, tz), 2.4);
    if (r() < 0.5) for (let k = 0; k < 4; k++) cub.add(mMetal, new THREE.CylinderGeometry(0.012, 0.012, 1.2, 4).translate(cara - frente * 0.3 - frente * k * 0.25, h + 0.6, z0 + 0.3), 1);
  }
  for (let z = -128; z < 128;) { const w = 6 + r() * 5; casa(-48, z, w, 1, -34); z += w; }
  for (const [za, zb] of [[-128, -42], [42, 128]]) for (let z = za; z < zb;) { const w = Math.min(6 + r() * 5, zb - z); if (w > 3) casa(0, z, w, -1, -16); z += w; }

  // ── postes de luz (banqueta oriente)
  for (let z = -110; z <= 110; z += 26) {
    cub.add(mMetal, new THREE.CylinderGeometry(0.07, 0.1, 8, 8).translate(-16.6, 4.15, z), 1);
    const curva = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-16.6, 8, z), new THREE.Vector3(-16.6, 9, z), new THREE.Vector3(-19, 8.8, z));
    cub.add(mMetal, new THREE.TubeGeometry(curva, 10, 0.05, 6), 1);
    cub.add(mMetal, caja(0.8, 0.12, 0.35, -19.2, 8.72, z), 1);
    circulos.push({ x: -16.6, z, r: 0.25 });
  }

  // ── coches estacionados
  const colores = [0xe8e8e6, 0xb3231d, 0x2a2c30, 0x8e949a, 0x1f3c6e, 0xd8c27a];
  function coche(x, z, giro) {
    const pint = new THREE.MeshPhysicalMaterial({ color: colores[(r() * colores.length) | 0], roughness: 0.32, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.08 });
    const g = new THREE.Group();
    const perfil = (pts) => { const s = new THREE.Shape(); pts.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b))); return s; };
    const ext = (pts, ancho, bisel) => new THREE.ExtrudeGeometry(perfil(pts), { depth: ancho - bisel * 2, bevelEnabled: true, bevelThickness: bisel, bevelSize: bisel, bevelSegments: 3, curveSegments: 4 }).translate(0, 0, -(ancho - bisel * 2) / 2);
    const cuerpo = new THREE.Mesh(ext([[-2.15, 0.32], [2.15, 0.32], [2.2, 0.62], [2.05, 0.82], [0.95, 0.9], [-1.75, 0.92], [-2.18, 0.85]], 1.72, 0.07), pint);
    const cabina = new THREE.Mesh(ext([[1.0, 0.88], [0.45, 1.36], [-0.95, 1.4], [-1.68, 0.9]], 1.48, 0.05), mVidrio);
    const techo = new THREE.Mesh(ext([[0.5, 1.33], [-0.95, 1.37], [-0.95, 1.44], [0.42, 1.41]], 1.5, 0.03), pint);
    g.add(cuerpo, cabina, techo);
    for (const [a, b] of [[1.35, 0.78], [1.35, -0.78], [-1.35, 0.78], [-1.35, -0.78]]) {
      const ll = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.22, 18).rotateX(Math.PI / 2), mNegro); ll.position.set(a, 0.33, b); g.add(ll);
      const rin = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.23, 12).rotateX(Math.PI / 2), mMetal); rin.position.set(a, 0.33, b); g.add(rin);
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    g.position.set(x, 0, z); g.rotation.y = giro; grupo.add(g);
    solidos.push({ x0: x - 1, x1: x + 1, z0: z - 2.3, z1: z + 2.3 }); sombras.push({ x0: x - 0.9, x1: x + 0.9, y1: 1.4, z0: z - 2.2, z1: z + 2.2 });
  }
  for (const z of [-38, -24, 17, 31, 52]) coche(-28.8, z, Math.PI / 2 * (r() < 0.5 ? 1 : -1));
  for (const z of [-58, -15, 24, 64]) coche(-21.2, z, Math.PI / 2 * (r() < 0.5 ? 1 : -1));

  // ── barda del predio con acceso abierto (z −6…6) y jardinera
  for (const [z0, z1] of [[-42, -6], [6, 42]]) {
    cub.add(mConcreto, cajaMinMax(-16, -15.3, 0, 0.9, z0, z1), 2.4);
    for (let z = z0 + 0.1; z < z1; z += 0.14) cub.add(mNegro, caja(0.025, 1.3, 0.025, -15.65, 1.55, z), 1);
    cub.add(mNegro, caja(0.05, 0.05, z1 - z0, -15.65, 2.2, (z0 + z1) / 2), 1);
    solidos.push({ x0: -16, x1: -15.3, z0, z1 });
    for (let z = z0 + 1; z < z1 - 0.5; z += 1.6 + r()) plantas.push({ x: -14.6 + r() * 0.4, y: 0.15, z, r: 0.7 + r() * 0.4 });
  }
  for (const s of [-1, 1]) cub.add(mConcreto, cajaMinMax(-16.2, -15.1, 0, 3.2, s * 6 - 0.35, s * 6 + 0.35), 2.4);

  // ── estanque (x 0…18, z −20…−10)
  const agua = new THREE.Mesh(new THREE.PlaneGeometry(18, 10).rotateX(-Math.PI / 2), mAgua); agua.position.set(9, 0.02, -15); grupo.add(agua);
  cub.add(mPiedra, cajaMinMax(-0.5, 18.5, -0.4, 0.0, -20.5, -9.5), 2);
  for (const [x0, x1, z0, z1] of [[-0.5, 18.5, -20.5, -20], [-0.5, 18.5, -10, -9.5], [-0.5, 0, -20, -10], [18, 18.5, -20, -10]]) cub.add(mPiedra, cajaMinMax(x0, x1, 0, 0.42, z0, z1), 2);
  solidos.push({ x0: -0.5, x1: 18.5, z0: -20.5, z1: -9.5 });
  for (let k = 0; k < 7; k++) agavesL.push({ x: 1 + k * 2.6 + r(), z: -21.6 - r() * 1.2, y: 0.14, s: 0.9 + r() * 0.4 });

  // ── pérgola sobre el andador (x −10…6)
  for (let x = -10; x <= 6; x += 4) for (const s of [-1, 1]) { cub.add(mMadera, caja(0.2, 3.3, 0.2, x, 1.8, s * 3), 1); circulos.push({ x, z: s * 3, r: 0.2 }); }
  for (const s of [-1, 1]) cub.add(mMadera, caja(16.6, 0.3, 0.16, -2, 3.45, s * 3), 1);
  for (let x = -10.2; x <= 6.2; x += 0.36) cub.add(mMadera, caja(0.07, 0.2, 7, x, 3.7, 0), 1);
  parciales.push({ x0: -10.3, x1: 6.3, z0: -3.5, z1: 3.5, y0: 3.3, y1: 3.8, f: 0.55 });

  // ── bancas
  for (const [x, z, rot] of [[11, 4.7, 0], [17, 4.7, 0], [23, 4.7, 0], [12, -8.8, 0], [-6, -5, 0]]) {
    cub.add(mConcreto, caja(0.35, 0.42, 0.5, x - 0.8, 0.36, z), 2.4); cub.add(mConcreto, caja(0.35, 0.42, 0.5, x + 0.8, 0.36, z), 2.4);
    for (let k = 0; k < 4; k++) cub.add(mMadera, caja(2.1, 0.05, 0.1, x, 0.6, z - 0.18 + k * 0.12), 1);
    solidos.push({ x0: x - 1.05, x1: x + 1.05, z0: z - 0.3, z1: z + 0.3 });
  }

  // ── vivienda modular: módulo 5.5 m, entrepiso 3 m (fachada local sobre +x, mirando +z)
  function bloque({ origen, giro, L, niveles, D, portal }) {
    const M = new THREE.Matrix4().makeRotationY(giro).setPosition(origen.x, 0.15, origen.z);
    const put = (mat, g, esc) => cub.add(mat, g.applyMatrix4(M), esc);
    const H = niveles * 3, mods = Math.round(L / 5.5);
    // cuerpo (con pasaje en planta baja)
    put(mVivienda, cajaMinMax(0, L, 3, H, -D, -1.3), 2);
    const tramos = portal ? [[0, portal[0]], [portal[1], L]] : [[0, L]];
    for (const [a, b] of tramos) put(mVivienda, cajaMinMax(a, b, 0, 3, -D, -1.3), 2);
    put(mConcreto, cajaMinMax(-0.2, L + 0.2, H, H + 1.0, -D - 0.2, 0.35), 2.4); // pretil
    for (let lv = 0; lv < niveles; lv++) {
      const y = lv * 3;
      if (lv > 0) put(mConcreto, cajaMinMax(-0.15, L + 0.15, y - 0.3, y, -1.3, 1.2), 2.4); // losa en voladizo
      for (let m = 0; m < mods; m++) {
        const x0 = m * 5.5, x1 = x0 + 5.5;
        if (lv === 0 && portal && x1 > portal[0] && x0 < portal[1]) continue;
        const tipo = lv === 0 ? 'local' : ['vidrio', 'celosia', 'muro', 'celosia', 'vidrio', 'jardin'][(r() * 6) | 0];
        if (tipo === 'muro') {
          put(mTerracota, cajaMinMax(x0, x1, y, y + 0.9, -1.35, -1.15), 2);
          put(mTerracota, cajaMinMax(x0, x1, y + 2.3, y + 2.7, -1.35, -1.15), 2);
          put(mTerracota, cajaMinMax(x0, x0 + 1.6, y + 0.9, y + 2.3, -1.35, -1.15), 2);
          put(mTerracota, cajaMinMax(x1 - 1.6, x1, y + 0.9, y + 2.3, -1.35, -1.15), 2);
          put(mVidrio, cajaMinMax(x0 + 1.6, x1 - 1.6, y + 0.9, y + 2.3, -1.3, -1.25), 1);
        } else {
          put(mVidrio, cajaMinMax(x0, x1, y, y + 2.7, -1.3, -1.25), 1);
          for (let k = 0; k <= 4; k++) put(mMetal, cajaMinMax(x0 + k * 1.375 - 0.03, x0 + k * 1.375 + 0.03, y, y + 2.7, -1.25, -1.18), 1);
          put(mMetal, cajaMinMax(x0, x1, y + 2.1, y + 2.16, -1.25, -1.18), 1);
        }
        if (lv > 0) { // barandal: vidrio + pasamanos
          put(mVidrio, cajaMinMax(x0, x1, y, y + 1.0, 1.1, 1.13), 1);
          put(mMetal, cajaMinMax(x0, x1, y + 1.0, y + 1.05, 1.08, 1.16), 1);
        }
        if (tipo === 'celosia') for (let f = x0 + 0.12; f < x1; f += 0.24) put(mMadera, cajaMinMax(f, f + 0.05, y + 1.05, y + 2.7, 0.88, 1.12), 1);
        if (tipo === 'jardin' && lv > 0) {
          put(mConcreto, cajaMinMax(x0 + 0.2, x1 - 0.2, y, y + 0.55, 0.55, 1.05), 2.4);
          for (let k = 0; k < 3; k++) {
            const p = new THREE.Vector3(x0 + 1 + k * 1.75, 0, 0.8).applyMatrix4(M);
            plantas.push({ x: p.x, y: y + 0.55 + 0.15, z: p.z, r: 0.55 + r() * 0.3 });
          }
        }
      }
      // columnas en paño
      for (let m = 0; m <= mods; m++) put(mConcreto, cajaMinMax(m * 5.5 - 0.18, m * 5.5 + 0.18, y, y + 3, -0.4, -0.04), 2.4);
    }
    if (portal) for (let x = Math.ceil(portal[0] / 5.5) * 5.5; x <= portal[1]; x += 5.5) for (let z = -D + 2; z < -1; z += 4) put(mConcreto, cajaMinMax(x - 0.2, x + 0.2, 0, 3, z - 0.2, z + 0.2), 2.4);
    // huella para colisión y sombra (en mundo)
    const pts = [[0, -D], [L, -D], [0, 1.2], [L, 1.2]].map(([a, b]) => new THREE.Vector3(a, 0, b).applyMatrix4(M));
    const xs = pts.map((p) => p.x), zs = pts.map((p) => p.z);
    const bb = { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
    sombras.push({ ...bb, y1: H + 1, y0: portal ? 3 : 0 });
    if (portal) {
      for (const [a, b] of tramos) {
        const q = [[a, -D], [b, -D], [a, 1.2], [b, 1.2]].map(([u, v]) => new THREE.Vector3(u, 0, v).applyMatrix4(M));
        solidos.push({ x0: Math.min(...q.map((p) => p.x)), x1: Math.max(...q.map((p) => p.x)), z0: Math.min(...q.map((p) => p.z)), z1: Math.max(...q.map((p) => p.z)) });
      }
      sombras.push({ ...bb, y0: 0, y1: 0.01, cubierta: true });
    } else solidos.push(bb);
  }
  // bloque oriente: fachada mirando al poniente (x = 30), pasaje en z −6…6
  bloque({ origen: { x: 30, z: -38.5 }, giro: -Math.PI / 2, L: 77, niveles: 8, D: 13, portal: [32.5, 44.5] });
  // bloque norte: fachada al sur (z = −28)
  bloque({ origen: { x: -13, z: -29.2 }, giro: 0, L: 38.5, niveles: 6, D: 11 });
  // bloque sur: fachada al norte (z = 30)
  bloque({ origen: { x: 25.5, z: 31.2 }, giro: Math.PI, L: 38.5, niveles: 4, D: 11 });

  cub.mallas(grupo);
  return { grupo, solidos, sombras, parciales, circulos, plantas, agaves: agavesL, agua: nOla };
}

// tipo de superficie y altura del piso (para calor y cámara)
export function superficie(x, z) {
  if (x > -30 && x < -20) return 'calle';
  if (x <= -16) return 'banqueta';
  if (x > 30 && x < 43 && Math.abs(z) < 6) return 'portal';
  if (Math.abs(z) < 4 || (x > 6 && x < 9 && z > 0)) return 'patio';
  return 'jardin';
}
export const alturaPiso = (x) => (x > -30 && x < -20 ? 0 : 0.15);
