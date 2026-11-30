/* Personas 3D, estilo CAD (2026-11-30). Un solo módulo para el visor, el contexto, el predio y el Modo historia.
   Figuras humanas low-poly a escala real (cabeza, cuello, torso, cadera, brazos y piernas articulados: muslo/pantorrilla,
   brazo/antebrazo), relleno clay y aristas finas. Ocho tipologías: adulto, adulta, niño/a, persona mayor (bastón), con bolsa
   de mandado, con carriola, en silla de ruedas y ciclista. Cada tipología es una geometría fusionada (relleno + aristas): 2 llamadas
   de dibujo por tipología, sin importar cuántas personas.
   Todo el movimiento va en el shader: las rutas viven en una textura (una fila por ruta, remuestreada a ≤ 1 m; RGBA = x, y, z del
   mundo y «a la vista»), cada persona sólo trae su ruta, su desfase y su velocidad; la caminata (muslo, rodilla, brazo, codo, ruedas)
   sale de la distancia recorrida. Nada de bucles por cuadro en JS: sólo se sube el tiempo.
   Fundido por distancia (LOD): un tramado ordenado por pantalla (no hay transparencia) según k = G.lodK('personas', d). */
import * as THREE from 'three';

/* ---------- geometría ---------- */
// vértice: x y z · id, id padre · pivote propio (3) · pivote del padre / radio de la rueda (3)
const NV = 11;
class Cuerpo {
  constructor() { this.t = []; this.l = []; this.id = 0; this.pid = 0; this.pv = [0, 0, 0]; this.qv = [0, 0, 0]; }
  parte(id, pid, pv, qv) { this.id = id; this.pid = pid || 0; this.pv = pv || [0, 0, 0]; this.qv = qv || [0, 0, 0]; return this; }
  v(a, p) { a.push(p[0], p[1], p[2], this.id, this.pid, this.pv[0], this.pv[1], this.pv[2], this.qv[0], this.qv[1], this.qv[2]); }
  tri(a, b, c) { this.v(this.t, a); this.v(this.t, b); this.v(this.t, c); }
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  seg(a, b) { this.v(this.l, a); this.v(this.l, b); }
  anillo(r, cierra) { for (let i = 0; i < r.length; i++) if (cierra || i < r.length - 1) this.seg(r[i], r[(i + 1) % r.length]); }
  // tubo: estaciones { p: [x, y, z], rx, rz }; los anillos van perpendiculares al eje
  tubo(es, n, tapas) {
    n = n || 6;
    const anillos = es.map((e, i) => {
      const a = es[Math.max(0, i - 1)].p, b = es[Math.min(es.length - 1, i + 1)].p;
      let t = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; const l = Math.hypot(...t) || 1; t = t.map(x => x / l);
      let u = [1, 0, 0]; const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; u = [u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]];
      const lu = Math.hypot(...u) || 1; u = u.map(x => x / lu);
      const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      const r = [];
      for (let k = 0; k < n; k++) {
        const th = (k + 0.5) / n * Math.PI * 2, c = Math.cos(th) * e.rx, s = Math.sin(th) * (e.rz == null ? e.rx : e.rz);
        r.push([e.p[0] + u[0] * c + w[0] * s, e.p[1] + u[1] * c + w[1] * s, e.p[2] + u[2] * c + w[2] * s]);
      }
      return r;
    });
    for (let i = 0; i < anillos.length - 1; i++) for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n, a = anillos[i], b = anillos[i + 1];
      this.quad(a[k], a[k1], b[k1], b[k]); this.seg(a[k], b[k]);
    }
    anillos.forEach(r => this.anillo(r, true));
    if (tapas !== false) [0, anillos.length - 1].forEach((j, q) => {
      const r = anillos[j], c = es[j].p;
      for (let k = 0; k < n; k++) q ? this.tri(c, r[(k + 1) % n], r[k]) : this.tri(c, r[k], r[(k + 1) % n]);
    });
  }
  caja(x0, x1, y0, y1, z0, z1) {
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]].forEach(f => this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]]));
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(e => this.seg(P[e[0]], P[e[1]]));
  }
  barra(a, b, r) { this.tubo([{ p: a, rx: r }, { p: b, rx: r }], 4); }
  esfera(c, rx, ry, rz, n) {
    n = n || 8;
    const es = [];
    [-1, -0.62, 0, 0.62, 1].forEach(t => es.push({ p: [c[0], c[1] + t * ry, c[2]], rx: Math.max(0.001, Math.sqrt(1 - t * t) * rx), rz: Math.max(0.001, Math.sqrt(1 - t * t) * rz) }));
    this.tubo(es, n, false);
  }
  // rueda sobre el eje x: centro, radio, ancho; id 20 gira con la distancia (qv.x = radio)
  rueda(c, r, w, n) {
    n = n || 12;
    this.parte(20, 0, c, [r, 0, 0]);
    const A = [], B = [];
    for (let k = 0; k < n; k++) { const th = k / n * Math.PI * 2; A.push([c[0] - w / 2, c[1] + Math.cos(th) * r, c[2] + Math.sin(th) * r]); B.push([c[0] + w / 2, c[1] + Math.cos(th) * r, c[2] + Math.sin(th) * r]); }
    for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; this.quad(A[k], A[k1], B[k1], B[k]); this.tri([c[0] - w / 2, c[1], c[2]], A[k1], A[k]); this.tri([c[0] + w / 2, c[1], c[2]], B[k], B[k1]); this.seg(A[k], B[k]); }
    this.anillo(A, true); this.anillo(B, true);
    [0, 3, 6, 9].forEach(k => { if (k < n) { this.seg([c[0] + w / 2, c[1], c[2]], B[k]); this.seg([c[0] + w / 2, c[1], c[2]], B[(k + n / 2) % n]); } });
  }
  geo() {
    const arma = a => {
      const f = new Float32Array(a), g = new THREE.InstancedBufferGeometry(), b = new THREE.InterleavedBuffer(f, NV);
      g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
      g.setAttribute('aJ', new THREE.InterleavedBufferAttribute(b, 2, 3));
      g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 3, 5));
      g.setAttribute('aQ', new THREE.InterleavedBufferAttribute(b, 3, 8));
      return g;
    };
    return { relleno: arma(this.t), aristas: arma(this.l) };
  }
}

// cinemática inversa de dos huesos en el plano YZ (codo hacia abajo y atrás): del hombro a la mano
function codoIK(h, m, L1, L2) {
  const dy = m[1] - h[1], dz = m[2] - h[2], d = Math.min(Math.hypot(dy, dz), L1 + L2 - 0.005), base = Math.atan2(dz, dy);
  const a = Math.acos(Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))));
  const ang = base - a;   // el codo cae del lado de atrás
  return [h[0], h[1] + Math.cos(ang) * L1, h[2] + Math.sin(ang) * L1];
}

/* Una persona. o: alto (m), anch (hombros), cad (cadera), cab (escala de la cabeza), inclina (rad), cabezaZ,
   falda, pelo ('cola' | 'chongo' | 'corto'), sienta (silla: muslos al frente), pedalea (ciclista), sobrio (brazos rígidos)
   brazoD / brazoI: null (animado) o punto [x, y, z] de la mano (rígido, con IK) */
function humano(c, o) {
  o = Object.assign({ alto: 1.74, anch: 0.19, cad: 0.095, cab: 1, inclina: 0, cabezaZ: 0, pelo: 'corto', y0: 0, z0: 0 }, o);
  const s = o.alto / 1.74, Y = y => o.y0 + y * s, zT = y => o.z0 + o.inclina * (y - 0.93) * s + (y > 1.5 ? o.cabezaZ : 0);
  const yC = Y(0.93), yR = Y(0.50), yT = Y(0.08), yH = Y(1.44);
  const sienta = !!o.sienta;
  // piernas
  [1, -1].forEach(sx => {
    const x = sx * o.cad * s * 1.0, id = sx > 0 ? 1 : 2;
    if (sienta) {
      const zr = o.z0 + 0.42 * s, yr = yC - 0.04 * s;   // muslo horizontal, pantorrilla vertical
      c.parte(0);
      c.tubo([{ p: [x, yC, o.z0], rx: 0.085 * s }, { p: [x, yr, zr], rx: 0.06 * s }], 6);
      c.tubo([{ p: [x, yr, zr], rx: 0.058 * s }, { p: [x, yr - 0.42 * s, zr + 0.03 * s], rx: 0.04 * s }], 6);
      c.caja(x - 0.04 * s, x + 0.04 * s, yr - 0.46 * s, yr - 0.4 * s, zr, zr + 0.2 * s);
    } else if (o.pedalea) {
      c.parte(id, 0, [x, yC, o.z0]);
      c.tubo([{ p: [x, yC, o.z0], rx: 0.085 * s }, { p: [x, yR, o.z0], rx: 0.06 * s }], 6);
      c.parte(id + 2, id, [x, yR, o.z0], [x, yC, o.z0]);
      c.tubo([{ p: [x, yR, o.z0], rx: 0.058 * s }, { p: [x, yT, o.z0], rx: 0.04 * s }], 6);
      c.caja(x - 0.04 * s, x + 0.04 * s, Y(0), yT, o.z0 - 0.05 * s, o.z0 + 0.18 * s);
    } else {
      c.parte(id, 0, [x, yC, o.z0]);
      c.tubo([{ p: [x, yC, o.z0], rx: 0.085 * s }, { p: [x, yR, o.z0], rx: 0.06 * s }], 6);
      c.parte(id + 2, id, [x, yR, o.z0], [x, yC, o.z0]);
      c.tubo([{ p: [x, yR, o.z0], rx: 0.058 * s }, { p: [x, yT, o.z0], rx: 0.04 * s }], 6);
      c.caja(x - 0.04 * s, x + 0.04 * s, Y(0), yT, o.z0 - 0.05 * s, o.z0 + 0.18 * s);
    }
  });
  // tronco, cuello, cabeza (rígidos)
  c.parte(0);
  const ys = [[0.88, 0.16, 0.105], [1.04, 0.135, 0.095], [1.2, 0.15, 0.1], [1.34, 0.17, 0.105], [1.44, 0.185, 0.095]];
  c.tubo(ys.map(q => ({ p: [0, Y(q[0]), zT(Y(q[0]) / s)], rx: q[1] * s * (o.anch / 0.19) * (q[0] < 1.0 ? o.cad / 0.095 * 0.9 : 1), rz: q[2] * s })), 8);
  c.tubo([{ p: [0, Y(1.44), zT(1.44)], rx: 0.05 * s }, { p: [0, Y(1.54), zT(1.54) + o.cabezaZ * 0.5], rx: 0.045 * s }], 6);
  const hc = [0, Y(1.63), zT(1.63) + o.cabezaZ * 0.5 + 0.02 * s];
  c.esfera(hc, 0.092 * s * o.cab, 0.115 * s * o.cab, 0.1 * s * o.cab, 8);
  if (o.pelo === 'cola') { c.tubo([{ p: [0, hc[1] + 0.03 * s, hc[2] - 0.09 * s], rx: 0.03 * s }, { p: [0, hc[1] - 0.12 * s, hc[2] - 0.15 * s], rx: 0.025 * s }], 5); }
  if (o.pelo === 'chongo') c.esfera([0, hc[1] + 0.1 * s * o.cab, hc[2] - 0.03 * s], 0.05 * s, 0.045 * s, 0.05 * s, 6);
  if (o.pelo === 'corto') c.esfera([0, hc[1] + 0.03 * s * o.cab, hc[2] - 0.02 * s], 0.097 * s * o.cab, 0.1 * s * o.cab, 0.105 * s * o.cab, 6);
  if (o.falda) c.tubo([{ p: [0, Y(1.02), zT(1.02)], rx: 0.16 * s, rz: 0.115 * s }, { p: [0, Y(0.6), 0], rx: 0.235 * s, rz: 0.17 * s }], 8);
  // brazos
  [1, -1].forEach(sx => {
    const id = sx > 0 ? 5 : 6, hom = [sx * o.anch * s * 0.97, yH, zT(1.44)], L1 = 0.29 * s, L2 = 0.27 * s;
    const mano = sx > 0 ? o.brazoI : o.brazoD;
    if (mano) {
      c.parte(0);
      const codo = codoIK(hom, mano, L1, L2);
      c.tubo([{ p: hom, rx: 0.05 * s }, { p: codo, rx: 0.04 * s }], 6);
      c.tubo([{ p: codo, rx: 0.038 * s }, { p: mano, rx: 0.028 * s }], 6);
      c.esfera(mano, 0.035 * s, 0.04 * s, 0.035 * s, 5);
    } else {
      const codo = [hom[0], hom[1] - L1, hom[2]], mu = [hom[0], codo[1] - L2, hom[2]];
      c.parte(id, 0, hom);
      c.tubo([{ p: hom, rx: 0.05 * s }, { p: codo, rx: 0.04 * s }], 6);
      c.parte(id + 2, id, codo, hom);
      c.tubo([{ p: codo, rx: 0.038 * s }, { p: mu, rx: 0.028 * s }], 6);
      c.esfera([mu[0], mu[1] - 0.04 * s, mu[2]], 0.035 * s, 0.045 * s, 0.035 * s, 5);
    }
  });
  c.parte(0);
}

const TIPOS = [
  { nombre: 'adulto', amp: [0.5, 0.55, 0.42, 1.45], modo: 0, arma: c => humano(c, { alto: 1.76 }) },
  { nombre: 'adulta', amp: [0.46, 0.5, 0.38, 1.35], modo: 0, arma: c => humano(c, { alto: 1.64, anch: 0.165, cad: 0.1, pelo: 'cola', falda: true }) },
  { nombre: 'niño', amp: [0.55, 0.6, 0.45, 0.95], modo: 0, arma: c => humano(c, { alto: 1.2, anch: 0.14, cad: 0.07, cab: 1.3, pelo: 'chongo' }) },
  { nombre: 'mayor', amp: [0.28, 0.3, 0.22, 0.9], modo: 0, arma: c => {
    const o = { alto: 1.62, anch: 0.175, cad: 0.1, inclina: 0.2, cabezaZ: 0.07, pelo: 'corto', brazoD: [0.26, 0.9, 0.2] };
    humano(c, o);
    c.parte(0);
    c.barra([0.26, 0.9, 0.2], [0.26, 0.02, 0.26], 0.012);
    c.tubo([{ p: [0.26, 0.9, 0.2], rx: 0.02 }, { p: [0.26, 0.97, 0.17], rx: 0.02 }, { p: [0.26, 0.97, 0.12], rx: 0.02 }], 4);
  } },
  { nombre: 'bolsa', amp: [0.46, 0.5, 0.3, 1.35], modo: 0, arma: c => {
    humano(c, { alto: 1.68, anch: 0.17, cad: 0.1, pelo: 'chongo', brazoD: [-0.24, 0.8, 0.06] });
    c.parte(0);
    c.caja(-0.34, -0.14, 0.32, 0.62, -0.08, 0.2);   // la bolsa del mandado
    c.tubo([{ p: [-0.24, 0.8, 0.06], rx: 0.008 }, { p: [-0.3, 0.62, 0.0], rx: 0.008 }], 4); c.tubo([{ p: [-0.24, 0.8, 0.06], rx: 0.008 }, { p: [-0.18, 0.62, 0.0], rx: 0.008 }], 4);
  } },
  { nombre: 'carriola', amp: [0.48, 0.52, 0.0, 1.4], modo: 0, arma: c => {
    humano(c, { alto: 1.7, anch: 0.17, cad: 0.1, pelo: 'cola', brazoD: [-0.19, 1.04, 0.52], brazoI: [0.19, 1.04, 0.52] });
    c.parte(0);
    c.caja(-0.24, 0.24, 0.42, 0.66, 0.5, 1.12);                                           // canasta
    c.tubo([{ p: [-0.24, 0.66, 0.78], rx: 0.02 }, { p: [-0.2, 0.9, 0.86], rx: 0.02 }, { p: [0.2, 0.9, 0.86], rx: 0.02 }, { p: [0.24, 0.66, 0.78], rx: 0.02 }], 4, false);   // capota
    c.barra([-0.19, 1.04, 0.52], [0.19, 1.04, 0.52], 0.012);                              // manubrio
    c.barra([-0.19, 1.04, 0.52], [-0.22, 0.5, 0.6], 0.012); c.barra([0.19, 1.04, 0.52], [0.22, 0.5, 0.6], 0.012);
    [[-0.26, 0.55], [0.26, 0.55], [-0.26, 1.05], [0.26, 1.05]].forEach(w => c.rueda([w[0], 0.1, w[1]], 0.1, 0.035, 8));
  } },
  { nombre: 'silla', amp: [0, 0, 0.4, 1.0], modo: 2, arma: c => {
    humano(c, { alto: 1.66, anch: 0.17, cad: 0.1, inclina: -0.04, sienta: true, y0: 0.0, z0: -0.12, pelo: 'corto' });
    c.parte(0);
    c.caja(-0.22, 0.22, 0.46, 0.5, -0.3, 0.12);                                           // asiento
    c.caja(-0.22, 0.22, 0.5, 0.95, -0.32, -0.28);                                         // respaldo
    c.caja(-0.18, 0.18, 0.04, 0.1, 0.38, 0.52);                                           // descansapiés
    c.barra([-0.22, 0.5, 0.12], [-0.17, 0.1, 0.46], 0.012); c.barra([0.22, 0.5, 0.12], [0.17, 0.1, 0.46], 0.012);
    c.rueda([-0.31, 0.3, -0.12], 0.3, 0.03, 14); c.rueda([0.31, 0.3, -0.12], 0.3, 0.03, 14);
    c.rueda([-0.24, 0.07, 0.38], 0.07, 0.03, 8); c.rueda([0.24, 0.07, 0.38], 0.07, 0.03, 8);
  } },
  { nombre: 'ciclista', amp: [0.3, 0.45, 0, 1.0], modo: 1, arma: c => {
    humano(c, { alto: 1.74, anch: 0.18, cad: 0.08, inclina: 0.55, cabezaZ: 0.1, pedalea: true, y0: 0.0, z0: -0.1, pelo: 'corto', brazoD: [-0.2, 1.06, 0.5], brazoI: [0.2, 1.06, 0.5] });
    c.parte(0);
    c.rueda([0, 0.33, 0.6], 0.33, 0.04, 16); c.rueda([0, 0.33, -0.6], 0.33, 0.04, 16);
    c.barra([0, 0.33, -0.6], [0, 0.62, -0.18], 0.015); c.barra([0, 0.62, -0.18], [0, 0.33, 0.6], 0.015);
    c.barra([0, 0.33, -0.6], [0, 0.33, 0.0], 0.015); c.barra([0, 0.33, 0.0], [0, 0.62, -0.18], 0.015);
    c.barra([0, 0.62, -0.18], [0, 0.98, 0.42], 0.015); c.barra([-0.2, 1.06, 0.5], [0.2, 1.06, 0.5], 0.012);
    c.caja(-0.05, 0.05, 0.84, 0.88, -0.3, -0.08);                                          // asiento
  } }
];

/* ---------- shaders ---------- */
const VERT = /* glsl */`
  precision highp float; precision highp sampler2D;
  attribute vec2 aJ; attribute vec3 aP; attribute vec3 aQ;
  attribute float aRuta; attribute vec4 aInfo; attribute vec4 aMov;
  uniform sampler2D uRutas; uniform float uTime; uniform vec4 uMod; uniform float uModo; uniform float uVert;
  varying vec3 vV; varying vec3 vMundo; varying float vK;
  vec4 mu(float d) {
    float f = d / aInfo.y, i0 = floor(f), fr = f - i0, n = aInfo.z;
    float i1 = min(i0 + 1.0, n - 1.0); i0 = min(i0, n - 1.0);
    vec4 a = texelFetch(uRutas, ivec2(int(i0), int(aRuta)), 0), b = texelFetch(uRutas, ivec2(int(i1), int(aRuta)), 0);
    return mix(a, b, fr);
  }
  vec3 rotX(vec3 p, vec3 c, float a) { float s = sin(a), co = cos(a); vec3 q = p - c; return c + vec3(q.x, q.y * co - q.z * s, q.y * s + q.z * co); }
  float angulo(float id, float ph, float dist, float quieto) {
    float A = uMod.x, K = uMod.y, B = uMod.z, S = sin(ph), C = cos(ph);
    if (uModo > 0.5 && uModo < 1.5) {                        // ciclista: pedaleo
      if (id < 1.5) return -1.05 + 0.3 * S;
      if (id < 2.5) return -1.05 - 0.3 * S;
      if (id < 3.5) return 1.1 - 0.45 * sin(ph + 0.8);
      if (id < 4.5) return 1.1 + 0.45 * sin(ph + 0.8);
      return 0.0;
    }
    if (uModo > 1.5) {                                        // silla: sólo los brazos empujan
      if (id > 4.5 && id < 5.5) return -0.15 + B * 0.5 * S * (1.0 - quieto);
      if (id > 5.5 && id < 6.5) return -0.15 - B * 0.5 * S * (1.0 - quieto);
      return 0.0;
    }
    float m = 1.0 - quieto;
    if (id < 1.5) return -A * S * m;
    if (id < 2.5) return A * S * m;
    if (id < 3.5) return K * (0.12 + 0.88 * max(0.0, C)) * m;
    if (id < 4.5) return K * (0.12 + 0.88 * max(0.0, -C)) * m;
    if (id < 5.5) return B * S * m;
    if (id < 6.5) return -B * S * m;
    if (id < 7.5) return -(0.15 + 0.5 * max(0.0, -S)) * B * 2.0 * m - 0.1;
    if (id < 8.5) return -(0.15 + 0.5 * max(0.0, S)) * B * 2.0 * m - 0.1;
    return 0.0;
  }
  void main() {
    float L = aInfo.x, s = aMov.x + aMov.y * uTime, L2 = 2.0 * L;
    float tt = s - L2 * floor(s / L2);
    bool ida = tt <= L;
    float d = ida ? tt : L2 - tt, va = ida ? 1.0 : -1.0;
    vec4 p0 = mu(d);
    vec2 h = mu(clamp(d + 0.6 * va, 0.0, L)).xz - p0.xz;
    if (length(h) < 1e-3) h = p0.xz - mu(clamp(d - 0.6 * va, 0.0, L)).xz;
    vec2 f = length(h) > 1e-3 ? normalize(h) : vec2(0.0, 1.0);
    float quieto = step(abs(aMov.y), 0.01);
    float dist = abs(aMov.y) * uTime + abs(aMov.x);
    float ph = (dist / (uMod.w * aInfo.w) + aMov.w) * 6.2831853;
    vec3 p = position;
    float id = aJ.x, pid = aJ.y;
    if (id > 19.5) { p = rotX(p, aP, -dist / max(aQ.x, 0.02) * (1.0 - quieto)); }
    else if (id > 0.5) {
      p = rotX(p, aP, angulo(id, ph, dist, quieto));
      if (pid > 0.5) p = rotX(p, aQ, angulo(pid, ph, dist, quieto));
    }
    if (uModo < 0.5) p.y += 0.022 * abs(sin(ph)) * (1.0 - quieto);
    p *= aInfo.w;
    vec2 perp = vec2(f.y, -f.x);
    vec3 w = vec3(p0.x + perp.x * aMov.z, p0.y, p0.z + perp.y * aMov.z) + vec3(perp.x * p.x + f.x * p.z, p.y, perp.y * p.x + f.y * p.z);
    vMundo = w;
    float vis = mix(uVert, 1.0, p0.a);
    vK = vis;
    vec4 mv = viewMatrix * vec4(w, 1.0);
    vV = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */`
  precision highp float;
  uniform vec3 uRelleno; uniform vec3 uSombra; uniform vec3 uArista; uniform float uLinea; uniform float uK; uniform float uOp; uniform float uLejos;
  uniform vec3 uCortePos; uniform vec3 uCorteAct; uniform vec3 uCorteDir;
  varying vec3 vV; varying vec3 vMundo; varying float vK;
  float bayer(vec2 p) {
    vec2 q = mod(floor(p), 4.0);
    float i = q.x + q.y * 4.0;
    float t[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
    return (t[int(i)] + 0.5) / 16.0;
  }
  void main() {
    float k = uK * uOp * vK;
    if (k < 0.999 && k <= bayer(gl_FragCoord.xy)) discard;
    if ((uCorteAct.x > 0.5 && (vMundo.x - uCortePos.x) * uCorteDir.x > 0.0) ||
        (uCorteAct.y > 0.5 && (vMundo.y - uCortePos.y) * uCorteDir.y > 0.0) ||
        (uCorteAct.z > 0.5 && (vMundo.z - uCortePos.z) * uCorteDir.z > 0.0)) discard;
    if (uLinea > 0.5) { gl_FragColor = vec4(mix(uArista, uSombra, uLejos * 0.9), 1.0); return; }
    vec3 n = normalize(cross(dFdx(vV), dFdy(vV)));
    float l = clamp(dot(n, normalize(vec3(-0.35, 0.65, 0.65))) * 0.5 + 0.5, 0.0, 1.0);
    gl_FragColor = vec4(mix(uSombra, uRelleno, l), 1.0);
  }`;

/* ---------- la flota ---------- */
const GEO = [];   // geometrías de cada tipología (se arman una vez)
function geoTipo(i) {
  if (!GEO[i]) { const c = new Cuerpo(); TIPOS[i].arma(c); GEO[i] = c.geo(); }
  return GEO[i];
}
export const TIPO = { adulto: 0, adulta: 1, nino: 2, mayor: 3, bolsa: 4, carriola: 5, silla: 6, ciclista: 7 };
export const N_TIPOS = TIPOS.length;
// d: distancia equivalente cámara–objetivo (m) para la altura media h de la vista (cámara 30° como camP)
export const distEq = h => h / Math.tan(15 * Math.PI / 180);

/* rutas: [{ pts: [[x, y, z, a], …] }] en el mundo (a = 1 a la vista; 0 sólo si se muestran los núcleos)
   personas: [{ ruta, tipo, s0 (m), vel (m/s, con signo; 0 = quieta), lado (m), esc, fase }]
   o: { padre, corte: { pos, act, dir }, renderOrder } */
export function flota(rutas, personas, o) {
  o = o || {};
  const R = rutas.map(r => {
    let L = 0; const acc = [0];
    for (let i = 1; i < r.pts.length; i++) { L += Math.hypot(r.pts[i][0] - r.pts[i - 1][0], r.pts[i][1] - r.pts[i - 1][1], r.pts[i][2] - r.pts[i - 1][2]); acc.push(L); }
    L = Math.max(L, 0.05);
    const ds = Math.max(0.5, L / 1000), n = Math.ceil(L / ds) + 1, d = [];
    let j = 1;
    for (let k = 0; k < n; k++) {
      const s = Math.min(L, k * ds);
      while (j < acc.length - 1 && acc[j] < s) j++;
      const a = r.pts[j - 1], b = r.pts[j] || a, f = (acc[j] - acc[j - 1]) ? (s - acc[j - 1]) / (acc[j] - acc[j - 1]) : 0;
      d.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f]);
    }
    return { L, ds, n, d };
  });
  const ancho = Math.max(2, ...R.map(r => r.n)), data = new Float32Array(ancho * Math.max(1, R.length) * 4);
  R.forEach((r, i) => r.d.forEach((q, k) => data.set(q, (i * ancho + k) * 4)));
  const tex = new THREE.DataTexture(data, ancho, Math.max(1, R.length), THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.needsUpdate = true;
  const U = {
    uLejos: { value: 0 }, uRutas: { value: tex }, uTime: { value: 0 }, uVert: { value: 0 }, uK: { value: 1 }, uOp: { value: 1 },
    uRelleno: { value: new THREE.Color('#d9d6cd') }, uSombra: { value: new THREE.Color('#8f9291') }, uArista: { value: new THREE.Color('#2a2e30') },
    uCortePos: o.corte ? o.corte.pos : { value: new THREE.Vector3(1e5, 1e5, 1e5) }, uCorteAct: o.corte ? o.corte.act : { value: new THREE.Vector3() }, uCorteDir: o.corte ? o.corte.dir : { value: new THREE.Vector3(1, 1, 1) }
  };
  const grupo = new THREE.Group(); grupo.name = 'personas-3d';
  const mats = [];
  for (let t = 0; t < TIPOS.length; t++) {
    const lista = personas.filter(p => p.tipo === t);
    if (!lista.length) continue;
    const g = geoTipo(t), n = lista.length;
    const aR = new Float32Array(n), aI = new Float32Array(n * 4), aM = new Float32Array(n * 4);
    lista.forEach((p, i) => {
      const r = R[p.ruta];
      aR[i] = p.ruta; aI.set([r.L, r.ds, r.n, p.esc || 1], i * 4); aM.set([p.s0 || 0, p.vel || 0, p.lado || 0, p.fase == null ? Math.random() : p.fase], i * 4);
    });
    [g.relleno, g.aristas].forEach((geo, q) => {
      const gi = new THREE.InstancedBufferGeometry().copy(geo); gi.instanceCount = n;
      gi.setAttribute('aRuta', new THREE.InstancedBufferAttribute(aR, 1)); gi.setAttribute('aInfo', new THREE.InstancedBufferAttribute(aI, 4)); gi.setAttribute('aMov', new THREE.InstancedBufferAttribute(aM, 4));
      const m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
        uniforms: Object.assign({}, U, { uMod: { value: new THREE.Vector4(...TIPOS[t].amp) }, uModo: { value: TIPOS[t].modo }, uLinea: { value: q } }),
        polygonOffset: q === 0, polygonOffsetFactor: 1, polygonOffsetUnits: 1
      });
      mats.push(m);
      const obj = q ? new THREE.LineSegments(gi, m) : new THREE.Mesh(gi, m);
      obj.frustumCulled = false; obj.renderOrder = o.renderOrder || 9; obj.userData.persona = true;
      grupo.add(obj);
    });
  }
  if (o.padre) o.padre.add(grupo);
  return {
    grupo, uniformes: U, cuenta: personas.length,
    // ms: reloj; dEq: distancia equivalente de la vista (m); op: 0…1 (fundido de la lámina); vert: 1 si se ven los núcleos/elevadores
    actualiza(ms, dEq, op, vert, lod) {
      const k = lod ? lod(dEq) : 1, op1 = op == null ? 1 : op;
      U.uTime.value = ms / 1000; const t = Math.max(0, Math.min(1, (dEq - 25) / 55)); U.uLejos.value = t * t * (3 - 2 * t);   // de lejos las aristas se funden con el relleno (no se vuelven una mancha negra)
      U.uK.value = k; U.uOp.value = op1; U.uVert.value = vert ? 1 : 0;
      grupo.visible = k * op1 > 0.003;
      return grupo.visible;
    },
    estilo(relleno, sombra, arista) { U.uRelleno.value.set(relleno); U.uSombra.value.set(sombra); U.uArista.value.set(arista); },
    destruye() { grupo.traverse(x => x.geometry && x.geometry.dispose()); mats.forEach(m => m.dispose()); tex.dispose(); if (grupo.parent) grupo.parent.remove(grupo); }
  };
}

/* ---------- quién camina por dónde ---------- */
// perfil → { n: personas por ruta (de ~60 m), t: [[tipología, peso]] }
export const PERFIL = {
  residente: { n: 2, t: [['adulto', 3], ['adulta', 3], ['mayor', 1], ['bolsa', 1.5], ['nino', 1], ['carriola', 0.5]] },
  comprador: { n: 2, t: [['bolsa', 3.5], ['adulta', 2], ['adulto', 2], ['mayor', 1], ['carriola', 1], ['silla', 0.5]] },
  cultura: { n: 3, t: [['adulto', 3], ['adulta', 3], ['nino', 1], ['ciclista', 1], ['silla', 1]] },
  industria: { n: 3, t: [['adulto', 6], ['adulta', 2.5], ['ciclista', 1.5]] },
  ninos: { n: 3, t: [['nino', 5], ['adulta', 2], ['adulto', 1], ['carriola', 2]] },
  paseo: { n: 3, t: [['adulto', 2], ['adulta', 2], ['mayor', 1], ['ciclista', 1.5], ['nino', 1], ['bolsa', 1]] },
  lamina: { n: 5, t: [['adulto', 3], ['adulta', 3], ['bolsa', 1.5], ['mayor', 1], ['nino', 1], ['ciclista', 1]] }
};
export const VEL = { adulto: 1.3, adulta: 1.25, nino: 1.1, mayor: 0.8, bolsa: 1.15, carriola: 1.1, silla: 1.0, ciclista: 3.2 };
export function escoge(azar, perfil) {
  const lst = (PERFIL[perfil] || PERFIL.paseo).t, tot = lst.reduce((s, q) => s + q[1], 0);
  let x = azar() * tot;
  for (const q of lst) { x -= q[1]; if (x <= 0) return q[0]; }
  return lst[0][0];
}
// una persona de ese perfil sobre la ruta i de largo L (m)
export function persona(azar, ruta, L, perfil, lado) {
  const nombre = escoge(azar, perfil);
  return { ruta, tipo: TIPO[nombre], s0: azar() * L * 2, vel: VEL[nombre] * (0.85 + azar() * 0.3) * (azar() < 0.5 ? 1 : -1), lado: lado == null ? (azar() - 0.5) * 0.4 : lado, esc: 0.94 + azar() * 0.12 };
}
export function largo(pts) { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]); return L; }
/* La gente de las rutas de atlampa-personas-datos.js (retícula de la simulación: accesos, puertas, núcleos). W: (u, v, z) → mundo.
   filtro(perfil): false deja fuera ese perfil. Devuelve { rutas, personas } listos para flota(). Más 24 grupos quietos. */
export function poblacion(datos, W, azar, filtro) {
  const rutas = [], personas = [];
  datos.rutas.forEach(r => {
    if (filtro && !filtro(r.p)) return;
    const pts = [];
    for (let i = 0; i < r.pts.length; i += 4) { const w = W(r.pts[i], r.pts[i + 1], r.pts[i + 2]); pts.push([w[0], w[1], w[2], r.pts[i + 3]]); }
    const i = rutas.length, L = largo(pts), pf = PERFIL[r.p] || PERFIL.paseo;
    rutas.push({ pts, p: r.p });
    const n = Math.max(1, Math.round(pf.n * Math.min(2, Math.max(0.6, L / 60))));
    for (let k = 0; k < n; k++) personas.push(persona(azar, i, L, r.p));
  });
  const base = rutas.length;
  for (let k = 0; k < 24 && base; k++) {
    const r = rutas[Math.floor(azar() * base)], i = Math.floor(azar() * (r.pts.length - 1)), a = r.pts[i], b = r.pts[i + 1];
    if (a[3] < 1 || b[3] < 1 || a[1] > 0.3) continue;
    rutas.push({ pts: [a, [a[0] + (b[0] - a[0]) * 0.05, a[1], a[2] + (b[2] - a[2]) * 0.05, 1]], p: 'quieta' });
    const q = persona(azar, rutas.length - 1, 0.1, 'paseo'); q.vel = 0; q.s0 = 0; q.lado = 0;
    personas.push(q);
  }
  return { rutas, personas };
}
