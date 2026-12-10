/* Personas, estilo CAD (2026-11-30). Un solo módulo para el visor, el contexto, el predio y el Modo historia.
   Figuras humanas low-poly a escala real (cabeza, cuello, torso, cadera, brazos y piernas articulados: muslo/pantorrilla,
   brazo/antebrazo). Gabriel (2026-11-30): «que no tengan la geometría 3D sino el outline»: relleno plano (sin sombreado) y
   sólo el contorno exterior (casco invertido: la misma malla, inflada en pantalla un grosor fijo en píxeles y empujada
   detrás de la figura), nada de aristas interiores. Al alejarse el contorno se funde hacia el tono de sombra (como antes).
   Tipologías: adulto, adulta, niño/a, persona mayor (bastón), con bolsa de mandado, con carriola, en silla de ruedas,
   ciclista, y lo fijo de las estaciones de Ecobici (bici anclada, anclaje, tótem). Carriolas, bolsas y bicis van con poco
   detalle. Cada tipología es una geometría fusionada: 2 llamadas de dibujo (relleno y contorno) por tipología.
   Todo el movimiento va en el shader: las rutas viven en una textura (una fila por ruta, remuestreada a ≤ 1 m; RGBA = x, y, z
   del mundo y «a la vista»), cada persona trae su ruta, su desfase, su velocidad y su estancia. El ciclo de cada persona:
   pausa al inicio → camina la ruta → pausa al final → regresa (de frente, nunca de espaldas). En las pausas no camina: puede
   estar sentada (se sienta y se para), atendiendo un puesto (mueve los brazos) o quieta. Las bicis quietas no pedalean.
   Fundido por distancia (LOD): un tramado ordenado por pantalla (no hay transparencia) según k = G.lodK('personas', d). */
import * as THREE from 'three';

/* ---------- geometría ---------- */
// vértice: x y z · id, id padre · pivote propio (3) · pivote del padre / radio de la rueda (3) · dirección del contorno (3)
const NV = 14;
const unit = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
class Cuerpo {
  constructor() { this.t = []; this.id = 0; this.pid = 0; this.pv = [0, 0, 0]; this.qv = [0, 0, 0]; }
  parte(id, pid, pv, qv) { this.id = id; this.pid = pid || 0; this.pv = pv || [0, 0, 0]; this.qv = qv || [0, 0, 0]; return this; }
  v(p, n) { this.t.push(p[0], p[1], p[2], this.id, this.pid, this.pv[0], this.pv[1], this.pv[2], this.qv[0], this.qv[1], this.qv[2], n[0], n[1], n[2]); }
  tri(a, b, c, na, nb, nc) { this.v(a, na); this.v(b, nb); this.v(c, nc); }
  quad(a, b, c, d, na, nb, nc, nd) { this.tri(a, b, c, na, nb, nc); this.tri(a, c, d, na, nc, nd); }
  // tubo: estaciones { p: [x, y, z], rx, rz }; los anillos van perpendiculares al eje; el contorno sale radial
  tubo(es, n, tapas) {
    n = n || 6;
    const ejes = [];
    const anillos = es.map((e, i) => {
      const a = es[Math.max(0, i - 1)].p, b = es[Math.min(es.length - 1, i + 1)].p;
      const t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); ejes.push(t);
      let u = [1, 0, 0]; const d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; u = unit([u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]]);
      const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]];
      const r = [], nr = [];
      for (let k = 0; k < n; k++) {
        const th = (k + 0.5) / n * Math.PI * 2, co = Math.cos(th), si = Math.sin(th), c = co * e.rx, s = si * (e.rz == null ? e.rx : e.rz);
        r.push([e.p[0] + u[0] * c + w[0] * s, e.p[1] + u[1] * c + w[1] * s, e.p[2] + u[2] * c + w[2] * s]);
        nr.push(unit([u[0] * co + w[0] * si, u[1] * co + w[1] * si, u[2] * co + w[2] * si]));
      }
      return { r, nr };
    });
    for (let i = 0; i < anillos.length - 1; i++) for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n, a = anillos[i], b = anillos[i + 1];
      this.quad(a.r[k], a.r[k1], b.r[k1], b.r[k], a.nr[k], a.nr[k1], b.nr[k1], b.nr[k]);
    }
    if (tapas !== false) [0, anillos.length - 1].forEach((j, q) => {
      const A = anillos[j], c = es[j].p, t = ejes[j], nc = q ? t : [-t[0], -t[1], -t[2]];
      for (let k = 0; k < n; k++) { const k1 = (k + 1) % n; this.tri(c, A.r[k], A.r[k1], nc, A.nr[k], A.nr[k1]); }
    });
  }
  caja(x0, x1, y0, y1, z0, z1) {
    const P = [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
    const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], N = P.map(p => unit([p[0] - c[0], p[1] - c[1], p[2] - c[2]]));
    [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]].forEach(f => this.quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]], N[f[0]], N[f[1]], N[f[2]], N[f[3]]));
  }
  barra(a, b, r) { this.tubo([{ p: a, rx: r }, { p: b, rx: r }], 4); }
  esfera(c, rx, ry, rz, n) {
    n = n || 8;
    const es = [];
    [-1, -0.62, 0, 0.62, 1].forEach(t => es.push({ p: [c[0], c[1] + t * ry, c[2]], rx: Math.max(0.001, Math.sqrt(1 - t * t) * rx), rz: Math.max(0.001, Math.sqrt(1 - t * t) * rz) }));
    this.tubo(es, n, false);
  }
  // rueda sobre el eje x: centro, radio, ancho; id 20 gira con la distancia recorrida (qv.x = radio)
  rueda(c, r, w, n) {
    n = n || 10;
    const id0 = [this.id, this.pid, this.pv, this.qv];
    this.parte(20, 0, c, [r, 0, 0]);
    const A = [], B = [], NR = [];
    for (let k = 0; k < n; k++) {
      const th = k / n * Math.PI * 2, co = Math.cos(th), si = Math.sin(th);
      A.push([c[0] - w / 2, c[1] + co * r, c[2] + si * r]); B.push([c[0] + w / 2, c[1] + co * r, c[2] + si * r]); NR.push([0, co, si]);
    }
    const cA = [c[0] - w / 2, c[1], c[2]], cB = [c[0] + w / 2, c[1], c[2]];
    for (let k = 0; k < n; k++) {
      const k1 = (k + 1) % n;
      this.quad(A[k], A[k1], B[k1], B[k], NR[k], NR[k1], NR[k1], NR[k]);
      this.tri(cA, A[k1], A[k], [-1, 0, 0], NR[k1], NR[k]); this.tri(cB, B[k], B[k1], [1, 0, 0], NR[k], NR[k1]);
    }
    this.parte(...id0);
  }
  geo() {
    const f = new Float32Array(this.t), g = new THREE.InstancedBufferGeometry(), b = new THREE.InterleavedBuffer(f, NV);
    g.setAttribute('position', new THREE.InterleavedBufferAttribute(b, 3, 0));
    g.setAttribute('aJ', new THREE.InterleavedBufferAttribute(b, 2, 3));
    g.setAttribute('aP', new THREE.InterleavedBufferAttribute(b, 3, 5));
    g.setAttribute('aQ', new THREE.InterleavedBufferAttribute(b, 3, 8));
    g.setAttribute('aN', new THREE.InterleavedBufferAttribute(b, 3, 11));
    return g;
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
   falda, pelo ('cola' | 'chongo' | 'corto'), sienta (silla: muslos al frente), pedalea (ciclista)
   brazoD / brazoI: null (animado) o punto [x, y, z] de la mano (rígido, con IK) */
function humano(c, o) {
  o = Object.assign({ alto: 1.74, anch: 0.19, cad: 0.095, cab: 1, inclina: 0, cabezaZ: 0, pelo: 'corto', y0: 0, z0: 0 }, o);
  const s = o.alto / 1.74, Y = y => o.y0 + y * s, zT = y => o.z0 + o.inclina * (y - 0.93) * s + (y > 1.5 ? o.cabezaZ : 0);
  const yC = Y(0.93), yR = Y(0.50), yT = Y(0.08), yH = Y(1.44);
  const sienta = !!o.sienta;
  // (para el render, atlampa-render.js: la escala y el centro de la cabeza, con que reparte ropa, piel y pelo)
  c.meta = { s, cab: o.cab, hy: Y(1.63) / s, hz: (zT(1.63) + o.cabezaZ * 0.5 + 0.02 * s) / s, falda: !!o.falda };
  // piernas
  [1, -1].forEach(sx => {
    const x = sx * o.cad * s * 1.0, id = sx > 0 ? 1 : 2;
    if (sienta) {
      const zr = o.z0 + 0.42 * s, yr = yC - 0.04 * s;   // muslo horizontal, pantorrilla vertical
      c.parte(0);
      c.tubo([{ p: [x, yC, o.z0], rx: 0.085 * s }, { p: [x, yr, zr], rx: 0.06 * s }], 6);
      c.tubo([{ p: [x, yr, zr], rx: 0.058 * s }, { p: [x, yr - 0.42 * s, zr + 0.03 * s], rx: 0.04 * s }], 6);
      c.caja(x - 0.04 * s, x + 0.04 * s, yr - 0.46 * s, yr - 0.4 * s, zr, zr + 0.2 * s);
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

// bici de poco detalle: dos ruedas, cuadro de dos barras, manubrio y asiento (z hacia adelante)
function bici(c, canasta) {
  c.parte(0);
  c.rueda([0, 0.33, 0.55], 0.33, 0.05, 10); c.rueda([0, 0.33, -0.55], 0.33, 0.05, 10);
  c.barra([0, 0.33, -0.55], [0, 0.86, -0.18], 0.025);           // trasera → asiento
  c.barra([0, 0.45, -0.1], [0, 0.98, 0.42], 0.025);             // pedalier → manubrio
  c.barra([0, 0.98, 0.42], [0, 0.33, 0.55], 0.02);              // horquilla
  c.barra([-0.24, 1.0, 0.4], [0.24, 1.0, 0.4], 0.018);          // manubrio
  c.caja(-0.06, 0.06, 0.86, 0.92, -0.32, -0.08);                // asiento
  if (canasta) c.caja(-0.17, 0.17, 0.82, 1.06, 0.5, 0.82);
}

// modo: 0 camina · 1 pedalea · 2 silla de ruedas · 3 fijo (no se anima nada)
const TIPOS = [
  { nombre: 'adulto', amp: [0.5, 0.55, 0.42, 1.45], modo: 0, arma: c => humano(c, { alto: 1.76 }) },
  { nombre: 'adulta', amp: [0.46, 0.5, 0.38, 1.35], modo: 0, arma: c => humano(c, { alto: 1.64, anch: 0.165, cad: 0.1, pelo: 'cola', falda: true }) },
  { nombre: 'niño', amp: [0.55, 0.6, 0.45, 0.95], modo: 0, arma: c => humano(c, { alto: 1.2, anch: 0.14, cad: 0.07, cab: 1.3, pelo: 'chongo' }) },
  { nombre: 'mayor', amp: [0.28, 0.3, 0.22, 0.9], modo: 0, arma: c => {
    humano(c, { alto: 1.62, anch: 0.175, cad: 0.1, inclina: 0.2, cabezaZ: 0.07, pelo: 'corto', brazoD: [0.26, 0.9, 0.2] });
    c.parte(0);
    c.barra([0.26, 0.9, 0.2], [0.26, 0.02, 0.26], 0.014);
  } },
  { nombre: 'bolsa', amp: [0.46, 0.5, 0.3, 1.35], modo: 0, arma: c => {
    humano(c, { alto: 1.68, anch: 0.17, cad: 0.1, pelo: 'chongo', brazoD: [-0.24, 0.8, 0.06] });
    c.parte(0);
    c.caja(-0.34, -0.14, 0.38, 0.72, -0.08, 0.2);   // la bolsa del mandado
  } },
  { nombre: 'carriola', amp: [0.48, 0.52, 0.0, 1.4], modo: 0, arma: c => {
    humano(c, { alto: 1.7, anch: 0.17, cad: 0.1, pelo: 'cola', brazoD: [-0.19, 1.04, 0.52], brazoI: [0.19, 1.04, 0.52] });
    c.parte(0);
    c.caja(-0.24, 0.24, 0.42, 0.78, 0.52, 1.12);                                          // canasta y capota en un volumen
    c.barra([-0.19, 1.04, 0.52], [0.19, 1.04, 0.52], 0.015);                              // manubrio
    c.barra([0, 1.04, 0.52], [0, 0.55, 0.62], 0.02);
    [[-0.22, 0.6], [0.22, 0.6], [-0.22, 1.05], [0.22, 1.05]].forEach(w => c.rueda([w[0], 0.1, w[1]], 0.1, 0.04, 6));
  } },
  { nombre: 'silla', amp: [0, 0, 0.4, 1.0], modo: 2, arma: c => {
    humano(c, { alto: 1.66, anch: 0.17, cad: 0.1, inclina: -0.04, sienta: true, y0: 0.0, z0: -0.12, pelo: 'corto' });
    c.parte(0);
    c.caja(-0.22, 0.22, 0.46, 0.5, -0.3, 0.12);                                           // asiento
    c.caja(-0.22, 0.22, 0.5, 0.95, -0.32, -0.28);                                         // respaldo
    c.caja(-0.18, 0.18, 0.04, 0.1, 0.38, 0.52);                                           // descansapiés
    c.rueda([-0.31, 0.3, -0.12], 0.3, 0.03, 10); c.rueda([0.31, 0.3, -0.12], 0.3, 0.03, 10);
  } },
  { nombre: 'ciclista', amp: [0.3, 0.45, 0, 1.0], modo: 1, arma: c => {
    humano(c, { alto: 1.74, anch: 0.18, cad: 0.08, inclina: 0.55, cabezaZ: 0.1, pedalea: true, y0: 0.0, z0: -0.1, pelo: 'corto', brazoD: [-0.2, 1.06, 0.5], brazoI: [0.2, 1.06, 0.5] });
    bici(c, false);
  } },
  // Ecobici (fijo): la bici anclada, el anclaje solo (poste con su base) y el tótem de la estación
  { nombre: 'ecobici', amp: [0, 0, 0, 1], modo: 3, arma: c => bici(c, true) },
  { nombre: 'anclaje', amp: [0, 0, 0, 1], modo: 3, arma: c => { c.parte(0); c.caja(-0.09, 0.09, 0, 0.85, 0.78, 0.98); c.caja(-0.16, 0.16, 0, 0.06, 0.7, 1.06); } },
  { nombre: 'totem', amp: [0, 0, 0, 1], modo: 3, arma: c => { c.parte(0); c.caja(-0.32, 0.32, 0, 2.1, -0.16, 0.16); c.caja(-0.4, 0.4, 2.1, 2.22, -0.22, 0.22); } }
];

/* ---------- shaders ---------- */
// La animación (también la usa el render, atlampa-render.js): anima() da la pose en el mundo (w), su normal (nw),
// el punto de la ruta bajo los pies (piso; .a: a la vista) y hacia dónde camina (f, en x z)
export const ANIMA = /* glsl */`
  attribute vec2 aJ; attribute vec3 aP; attribute vec3 aQ; attribute vec3 aN;
  attribute float aRuta; attribute vec4 aInfo; attribute vec4 aMov; attribute vec4 aEst;
  uniform sampler2D uRutas; uniform float uTime; uniform vec4 uMod; uniform float uModo; uniform float uVert;
  vec4 mu(float d) {
    float f = d / aInfo.y, i0 = floor(f), fr = f - i0, n = aInfo.z;
    float i1 = min(i0 + 1.0, n - 1.0); i0 = min(i0, n - 1.0);
    vec4 a = texelFetch(uRutas, ivec2(int(i0), int(aRuta)), 0), b = texelFetch(uRutas, ivec2(int(i1), int(aRuta)), 0);
    return mix(a, b, fr);
  }
  vec3 rotX(vec3 p, vec3 c, float a) { float s = sin(a), co = cos(a); vec3 q = p - c; return c + vec3(q.x, q.y * co - q.z * s, q.y * s + q.z * co); }
  vec3 rotXd(vec3 q, float a) { float s = sin(a), co = cos(a); return vec3(q.x, q.y * co - q.z * s, q.y * s + q.z * co); }
  // ángulo de cada articulación: caminata (o pedaleo, o silla), mezclada con la postura sentada y con el gesto de atender
  float angulo(float id, float ph, float quieto, float sit, float gesto) {
    float A = uMod.x, K = uMod.y, B = uMod.z, m = 1.0 - quieto, S = sin(ph * m), C = cos(ph);
    float a = 0.0;
    if (uModo > 2.5) return 0.0;
    if (uModo > 0.5 && uModo < 1.5) {                        // ciclista: pedaleo (quieto: los pedales se quedan)
      if (id < 1.5) return -1.05 + 0.3 * S;
      if (id < 2.5) return -1.05 - 0.3 * S;
      if (id < 3.5) return 1.1 - 0.45 * sin(ph * m + 0.8);
      if (id < 4.5) return 1.1 + 0.45 * sin(ph * m + 0.8);
      return 0.0;
    }
    if (uModo > 1.5) {                                        // silla: sólo los brazos empujan
      if (id > 4.5 && id < 5.5) return -0.15 + B * 0.5 * S * m;
      if (id > 5.5 && id < 6.5) return -0.15 - B * 0.5 * S * m;
      return 0.0;
    }
    if (id < 1.5) a = -A * S * m;
    else if (id < 2.5) a = A * S * m;
    else if (id < 3.5) a = K * (0.12 + 0.88 * max(0.0, C)) * m;
    else if (id < 4.5) a = K * (0.12 + 0.88 * max(0.0, -C)) * m;
    else if (id < 5.5) a = B * S * m;
    else if (id < 6.5) a = -B * S * m;
    else if (id < 7.5) a = -(0.15 + 0.5 * max(0.0, -S)) * B * 2.0 * m - 0.1;
    else if (id < 8.5) a = -(0.15 + 0.5 * max(0.0, S)) * B * 2.0 * m - 0.1;
    if (gesto > 0.0 && id > 4.5) {                            // atiende: despacha con las manos sobre el mostrador
      float g1 = 0.5 + 0.5 * sin(uTime * 1.7 + aMov.w * 6.2831853), g2 = 0.5 + 0.5 * sin(uTime * 1.3 + aMov.w * 9.0 + 1.7);
      float ag = id < 5.5 ? -0.3 - 0.45 * g1 : id < 6.5 ? -0.3 - 0.45 * g2 : id < 7.5 ? -1.0 - 0.35 * g1 : -1.0 - 0.35 * g2;
      a = mix(a, ag, gesto);
    }
    if (sit > 0.0) {
      float as = id < 2.5 ? -1.5 : id < 4.5 ? 1.5 : id < 6.5 ? -0.3 : -0.9;
      a = mix(a, as, sit);
    }
    return a;
  }
  void anima(out vec3 w, out vec3 nw, out vec4 piso, out vec2 fw) {
    float L = aInfo.x, v = max(abs(aMov.y), 0.001), quietoG = step(abs(aMov.y), 0.01);
    float p0 = aEst.x, p1 = aEst.y, tW = L / v, T = 2.0 * tW + p0 + p1;
    float tc = mod(aMov.x / v + uTime, T);
    float d = 0.0, va = 1.0, pausa = 0.0, sit = 0.0;
    if (quietoG > 0.5) { d = clamp(aMov.x, 0.0, L); pausa = 1.0; }
    else if (tc < p0) { pausa = 1.0; if (aEst.z > 0.5 && aEst.z < 1.5) sit = clamp(min(tc, p0 - tc) / 1.2, 0.0, 1.0); }
    else if (tc < p0 + tW) { d = (tc - p0) * v; }
    else if (tc < p0 + tW + p1) { d = L; pausa = 1.0; }
    else { d = L - (tc - p0 - tW - p1) * v; va = -1.0; }
    sit = sit * sit * (3.0 - 2.0 * sit);
    vec4 p0v = mu(d);
    vec2 h = mu(clamp(d + 0.6 * va, 0.0, L)).xz - p0v.xz;
    if (length(h) < 1e-3) h = p0v.xz - mu(clamp(d - 0.6 * va, 0.0, L)).xz;
    vec2 f = length(h) > 1e-3 ? normalize(h) : vec2(0.0, 1.0);
    // en las pausas mira a donde le toca: quien atiende, al pasillo; quien se sienta, a la mesa o al frente de la banca
    if (pausa > 0.5 && aEst.w < 9.0 && (aEst.z > 1.5 || d < 0.01)) f = vec2(cos(aEst.w), sin(aEst.w));
    float gesto = (pausa > 0.5 && aEst.z > 1.5) ? 1.0 : 0.0;
    float quieto = max(quietoG, pausa);
    float dist = v * uTime + abs(aMov.x);
    float ph = (dist / (uMod.w * aInfo.w) + aMov.w) * 6.2831853;
    vec3 p = position, n = aN;
    float id = aJ.x, pid = aJ.y;
    if (id > 19.5) { float a = -dist / max(aQ.x, 0.02) * (1.0 - quieto); p = rotX(p, aP, a); n = rotXd(n, a); }
    else if (id > 0.5) {
      float a = angulo(id, ph, quieto, sit, gesto);
      p = rotX(p, aP, a); n = rotXd(n, a);
      if (pid > 0.5) { float b = angulo(pid, ph, quieto, sit, gesto); p = rotX(p, aQ, b); n = rotXd(n, b); }
    }
    if (uModo < 0.5) p.y += 0.022 * abs(sin(ph)) * (1.0 - quieto);
    p.y -= 0.47 * sit;                                        // sentada: la cadera baja a la altura del asiento
    p *= aInfo.w;
    vec2 perp = vec2(f.y, -f.x);
    w = vec3(p0v.x + perp.x * aMov.z, p0v.y, p0v.z + perp.y * aMov.z) + vec3(perp.x * p.x + f.x * p.z, p.y, perp.y * p.x + f.y * p.z);
    nw = vec3(perp.x * n.x + f.x * n.z, n.y, perp.y * n.x + f.y * n.z);
    piso = p0v; fw = f;
  }`;
const VERT = /* glsl */`
  precision highp float; precision highp sampler2D;` + ANIMA + `
  uniform float uLinea; uniform float uPx; uniform float uAltoPx;
  varying vec3 vMundo; varying float vK;
  void main() {
    vec3 w, nw; vec4 p0v; vec2 f;
    anima(w, nw, p0v, f);
    vMundo = w;
    vK = mix(uVert, 1.0, p0v.a);
    vec4 mv = viewMatrix * vec4(w, 1.0);
    if (uLinea > 0.5) {
      // contorno: la malla se infla uPx píxeles hacia afuera y se empuja detrás de la figura (sólo asoma la silueta)
      vec3 nv = normalize((viewMatrix * vec4(nw, 0.0)).xyz + 1e-6);
      bool orto = projectionMatrix[3][3] > 0.5;
      float mpp = (orto ? 2.0 : 2.0 * max(-mv.z, 0.01)) / (projectionMatrix[1][1] * uAltoPx);
      mv.xyz += nv * mpp * uPx;
      if (orto) mv.z -= 0.35; else mv.xyz *= (length(mv.xyz) + 0.35) / max(length(mv.xyz), 0.01);
    }
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */`
  precision highp float;
  uniform vec3 uRelleno; uniform vec3 uRellenoLejos; uniform vec3 uSombra; uniform vec3 uArista; uniform float uLinea; uniform float uK; uniform float uOp; uniform float uLejos;
  uniform vec3 uCortePos; uniform vec3 uCorteAct; uniform vec3 uCorteDir;
  varying vec3 vMundo; varying float vK;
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
    gl_FragColor = vec4(uLinea > 0.5 ? mix(uArista, uSombra, uLejos * 0.9) : mix(uRelleno, uRellenoLejos, uLejos), 1.0);
  }`;

/* ---------- la flota ---------- */
const GEO = [];   // geometrías de cada tipología (se arman una vez)
function geoTipo(i) {
  if (!GEO[i]) { const c = new Cuerpo(); TIPOS[i].arma(c); GEO[i] = c.geo(); GEO[i].userData.meta = c.meta || null; }
  return GEO[i];
}
export const TIPO = { adulto: 0, adulta: 1, nino: 2, mayor: 3, bolsa: 4, carriola: 5, silla: 6, ciclista: 7, ecobici: 8, anclaje: 9, totem: 10 };
export const CONTORNO_PX = 1.5;   // grosor del contorno (px de pantalla)
// d: distancia equivalente cámara–objetivo (m) para la altura media h de la vista (cámara 30° como camP)
export const distEq = h => h / Math.tan(15 * Math.PI / 180);

/* rutas: [{ pts: [[x, y, z, a], …] }] en el mundo (a = 1 a la vista; 0 sólo si se muestran los núcleos)
   personas: [{ ruta, tipo, s0 (m), vel (m/s; 0 = quieta), lado (m), esc, fase, est: [pausa0, pausa1, modo, mira] }]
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
    uPx: { value: CONTORNO_PX }, uAltoPx: { value: 900 },
    uRelleno: { value: new THREE.Color('#d9d6cd') }, uRellenoLejos: { value: new THREE.Color('#d9d6cd') }, uSombra: { value: new THREE.Color('#8f9291') }, uArista: { value: new THREE.Color('#2a2e30') },
    uCortePos: o.corte ? o.corte.pos : { value: new THREE.Vector3(1e5, 1e5, 1e5) }, uCorteAct: o.corte ? o.corte.act : { value: new THREE.Vector3() }, uCorteDir: o.corte ? o.corte.dir : { value: new THREE.Vector3(1, 1, 1) }
  };
  const tam = new THREE.Vector2();
  const alPintar = r => { r.getDrawingBufferSize(tam); U.uAltoPx.value = tam.y; U.uPx.value = CONTORNO_PX * r.getPixelRatio(); };
  const grupo = new THREE.Group(); grupo.name = 'personas-3d';
  const mats = [];
  for (let t = 0; t < TIPOS.length; t++) {
    const lista = personas.filter(p => p.tipo === t);
    if (!lista.length) continue;
    const g = geoTipo(t), n = lista.length;
    const aR = new Float32Array(n), aI = new Float32Array(n * 4), aM = new Float32Array(n * 4), aE = new Float32Array(n * 4);
    lista.forEach((p, i) => {
      const r = R[p.ruta];
      aR[i] = p.ruta; aI.set([r.L, r.ds, r.n, p.esc || 1], i * 4); aM.set([p.s0 || 0, p.vel || 0, p.lado || 0, p.fase == null ? Math.random() : p.fase], i * 4);
      aE.set(p.est || [0, 0, 0, 99], i * 4);
    });
    [0, 1].forEach(q => {
      const gi = new THREE.InstancedBufferGeometry().copy(g); gi.instanceCount = n;
      gi.setAttribute('aRuta', new THREE.InstancedBufferAttribute(aR, 1)); gi.setAttribute('aInfo', new THREE.InstancedBufferAttribute(aI, 4));
      gi.setAttribute('aMov', new THREE.InstancedBufferAttribute(aM, 4)); gi.setAttribute('aEst', new THREE.InstancedBufferAttribute(aE, 4));
      const m = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide,
        uniforms: Object.assign({}, U, { uMod: { value: new THREE.Vector4(...TIPOS[t].amp) }, uModo: { value: TIPOS[t].modo }, uLinea: { value: q } })
      });
      mats.push(m);
      const obj = new THREE.Mesh(gi, m);
      obj.frustumCulled = false; obj.renderOrder = o.renderOrder || 9; obj.userData.persona = true;
      // (el render cambia el relleno por un material con luz que reusa ANIMA, y quita el contorno)
      if (q) obj.userData.personaContorno = true;
      else obj.userData.rPersona = { anima: ANIMA, uniforms: m.uniforms, meta: g.userData.meta, tipo: t, modo: TIPOS[t].modo };
      if (q) obj.onBeforeRender = alPintar;
      grupo.add(obj);
    });
  }
  if (o.padre) o.padre.add(grupo);
  return {
    grupo, uniformes: U, cuenta: personas.length,
    // ms: reloj; dEq: distancia equivalente de la vista (m); op: 0…1 (fundido de la lámina); vert: 1 si se ven los núcleos/elevadores
    actualiza(ms, dEq, op, vert, lod) {
      const k = lod ? lod(dEq) : 1, op1 = op == null ? 1 : op;
      U.uTime.value = ms / 1000; const t = Math.max(0, Math.min(1, (dEq - 25) / 55)); U.uLejos.value = t * t * (3 - 2 * t);   // de lejos el contorno se funde con la sombra (no se vuelve una mancha negra)
      U.uK.value = k; U.uOp.value = op1; U.uVert.value = vert ? 1 : 0;
      grupo.visible = k * op1 > 0.003;
      return grupo.visible;
    },
    // relleno, sombra (el contorno de lejos), arista (el contorno de cerca), lejos (el relleno de lejos; si no, el mismo relleno)
    // (2026-12-10, la guía) dónde va la persona i ahora (la misma cuenta que anima() del sombreador, sin el paso de lado)
    ubica(i) {
      const p = personas[i], r = R[p.ruta], L = r.L, v = Math.max(Math.abs(p.vel || 0), 0.001), e = p.est || [0, 0, 0, 99];
      const tW = L / v, T = 2 * tW + e[0] + e[1], tc = (((p.s0 || 0) / v + U.uTime.value) % T + T) % T;
      const d = Math.abs(p.vel || 0) < 0.01 ? Math.min(L, p.s0 || 0) : tc < e[0] ? 0 : tc < e[0] + tW ? (tc - e[0]) * v : tc < e[0] + tW + e[1] ? L : L - (tc - e[0] - tW - e[1]) * v;
      const k = Math.min(r.n - 1, Math.floor(d / r.ds)), q = r.d[k], q1 = r.d[Math.min(r.n - 1, k + 1)], f = d / r.ds - k;
      const w = new THREE.Vector3(q[0] + (q1[0] - q[0]) * f, q[1] + (q1[1] - q[1]) * f, q[2] + (q1[2] - q[2]) * f);
      grupo.updateMatrixWorld(); return grupo.localToWorld(w).toArray();
    },
    // la que camina sin pausas, con la ruta más larga entre las que pasan filtro(primer punto)
    elige(filtro) {
      let mejor = -1, L = 0;
      personas.forEach((p, i) => {
        const r = R[p.ruta], e = p.est || [0, 0];
        if (!r || Math.abs(p.vel || 0) < 0.6 || p.vel > 2 || e[0] || e[1] || r.L <= L || r.L > 400) return;
        if (filtro && !filtro(r.d[0])) return;
        if (r.d.some(q => q[3] < 0.5)) return;   // (sin tramos por núcleos ocultos)
        mejor = i; L = r.L;
      });
      return mejor;
    },
    estilo(relleno, sombra, arista, lejos) { U.uRelleno.value.set(relleno); U.uSombra.value.set(sombra); U.uArista.value.set(arista); U.uRellenoLejos.value.set(lejos || relleno); },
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
  lamina: { n: 5, t: [['adulto', 3], ['adulta', 3], ['bolsa', 1.5], ['mayor', 1], ['nino', 1], ['ciclista', 1]] },
  // de pie, sin moverse (platicando, esperando): nada de bicis, carriolas ni sillas, que se verían «estacionadas» con alguien encima
  quieta: { n: 1, t: [['adulto', 3], ['adulta', 3], ['mayor', 1], ['bolsa', 1.5], ['nino', 1]] },
  sirve: { n: 1, t: [['adulto', 3], ['adulta', 3.5], ['mayor', 1]] },
  sienta: { n: 1, t: [['adulto', 3], ['adulta', 3], ['mayor', 1.5], ['bolsa', 1]] }
};
export const VEL = { adulto: 1.3, adulta: 1.25, nino: 1.1, mayor: 0.8, bolsa: 1.15, carriola: 1.1, silla: 1.0, ciclista: 3.2 };
export function escoge(azar, perfil) {
  const lst = (PERFIL[perfil] || PERFIL.paseo).t, tot = lst.reduce((s, q) => s + q[1], 0);
  let x = azar() * tot;
  for (const q of lst) { x -= q[1]; if (x <= 0) return q[0]; }
  return lst[0][0];
}
// una persona de ese perfil sobre la ruta i de largo L (m); empieza en cualquier punto del ciclo de ida y vuelta
export function persona(azar, ruta, L, perfil, lado) {
  const nombre = escoge(azar, perfil);
  return { ruta, tipo: TIPO[nombre], s0: azar() * L * 2, vel: VEL[nombre] * (0.85 + azar() * 0.3), lado: lado == null ? (azar() - 0.5) * 0.4 : lado, esc: 0.94 + azar() * 0.12 };
}
export function largo(pts) { let L = 0; for (let k = 1; k < pts.length; k++) L += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1], pts[k][2] - pts[k - 1][2]); return L; }
// ángulo en el mundo (x, z) de la dirección (du, dv) del plano en (u, v)
function angMundo(W, u, v, z, du, dv) { const a = W(u, v, z), b = W(u + du, v + dv, z); return Math.atan2(b[2] - a[2], b[0] - a[0]); }
/* La gente de las rutas de atlampa-personas-datos.js (retícula de la simulación con el mobiliario del mercado: accesos,
   puertas, núcleos; nadie atraviesa bancas, mesas ni puestos). W: (u, v, z) → mundo. filtro(perfil): false deja fuera ese
   perfil. Las rutas con estancia (r.e: quien atiende un puesto, quien está sentado) llevan una sola persona.
   Devuelve { rutas, personas } listos para flota(). Más 24 personas de pie, quietas. */
// opc (el visor): { escala: { perfil: k } } cuántas personas por ruta (k ≤ 1 adelgaza), quietas: cuántas de pie (24)
export function poblacion(datos, W, azar, filtro, opc) {
  const rutas = [], personas = [], esc = (opc && opc.escala) || {}, nQuietas = opc && opc.quietas != null ? opc.quietas : 24;
  datos.rutas.forEach(r => {
    if (filtro && !filtro(r.p)) return;
    const pts = [];
    for (let i = 0; i < r.pts.length; i += 4) { const w = W(r.pts[i], r.pts[i + 1], r.pts[i + 2]); pts.push([w[0], w[1], w[2], r.pts[i + 3]]); }
    const i = rutas.length, L = largo(pts), pf = PERFIL[r.p] || PERFIL.paseo;
    rutas.push({ pts, p: r.p });
    if (r.e) {
      const q = persona(azar, i, L, r.p, 0), e = r.e;
      q.est = [e[0], e[1], e[2], angMundo(W, r.pts[0], r.pts[1], r.pts[2], e[3], e[4])];
      // a media pausa (quien se sienta: ya sentado; quien atiende: ya en su puesto)
      q.s0 = q.vel * (e[0] < 9999 ? 1.5 + azar() * Math.max(0, e[0] - 3) : 5);
      personas.push(q);
      return;
    }
    const n = Math.max(1, Math.round(pf.n * (esc[r.p] != null ? esc[r.p] : 1) * Math.min(2, Math.max(0.6, L / 60))));
    for (let k = 0; k < n; k++) personas.push(persona(azar, i, L, r.p));
  });
  const base = rutas.length;
  for (let k = 0; k < nQuietas && base; k++) {
    const r = rutas[Math.floor(azar() * base)], i = Math.floor(azar() * (r.pts.length - 1)), a = r.pts[i], b = r.pts[i + 1];
    if (r.p === 'sirve' || r.p === 'sienta' || a[3] < 1 || b[3] < 1 || a[1] > 0.3) continue;
    rutas.push({ pts: [a, [a[0] + (b[0] - a[0]) * 0.05, a[1], a[2] + (b[2] - a[2]) * 0.05, 1]], p: 'quieta' });
    const q = persona(azar, rutas.length - 1, 0.1, 'quieta'); q.vel = 0; q.s0 = 0; q.lado = 0;
    personas.push(q);
  }
  return { rutas, personas };
}
/* Las estaciones de Ecobici de atlampa-personas-datos.js (ecobici: [u, v, tu, tv, mu, mv, anclajes]): una fila de anclajes
   a 0.85 m con su bici (SUPUESTO: 3 de cada 4 ocupados) y el tótem al final. Todo fijo. → { rutas, personas } para flota(). */
export function ecobici(datos, W, azar, z) {
  const rutas = [], personas = [];
  z = z == null ? 0.25 : z;
  const fijo = (u, v, mu, mv, tipo) => {
    const a = W(u, v, z), b = W(u + mu * 0.05, v + mv * 0.05, z);
    rutas.push({ pts: [[a[0], a[1], a[2], 1], [b[0], b[1], b[2], 1]], p: 'ecobici' });
    personas.push({ ruta: rutas.length - 1, tipo: TIPO[tipo], s0: 0, vel: 0, lado: 0, esc: 1, fase: 0 });
  };
  (datos.ecobici || []).forEach(e => {
    const [u, v, tu, tv, mu, mv, n] = e, PASO = 0.85, L = n * PASO + 1.4;
    for (let k = 0; k < n; k++) {
      const s = -L / 2 + 0.5 + k * PASO, pu = u + tu * s - mu * 0.35, pv = v + tv * s - mv * 0.35;   // la bici mira hacia «mira», centrada en el fondo de la estación
      fijo(pu, pv, mu, mv, 'anclaje');
      if (azar() < 0.75) fijo(pu, pv, mu, mv, 'ecobici');
    }
    fijo(u + tu * (L / 2 - 0.4), v + tv * (L / 2 - 0.4), mu, mv, 'totem');
  });
  return { rutas, personas };
}
