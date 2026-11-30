/* ============================================================
   ATLAMPA — vegetación 3D (2026-11-30), estilo arquitectónico CAD / clay
   Árboles por especie del arbolado urbano de CDMX (fresno, jacaranda, liquidámbar, trueno; y tepozán y capulín
   del paisaje de la historia) hechos de primitivas: tronco prismático y copa de varios volúmenes facetados,
   una sombra plana al pie y aristas finas (por coordenadas baricéntricas, sin LineSegments). Arbustos: masas
   suaves de tres lóbulos. Todo InstancedMesh (una llamada por especie y conjunto), sin dependencias.
   Variación por instancia: escala, giro y tono (instanceColor.x). LOD en el shader por distancia a la cámara:
   los árboles se funden con tramado (sin transparencia), lo chico se encoge y las aristas se van primero.
   Umbrales: G.LOD.arboles / arbustos / detalle (atlampa-geo.js).
   ============================================================ */

/* PROPUESTA — todo editable. Dos variantes; la activa se escoge con ACTIVA o con ?veg=A|B en la URL
   (y en la consola: Atlampa3D.vegPropuesta('B')).
   A «Facetado salvia»: copas en facetas con aristas finas, verde apagado (clay) o verde claro (oscuro).
   B «Masa lisa hueso»: copas lisas de sombreado suave, casi blancas, sin aristas: maqueta de espuma. */
export const PROPUESTA = {
  A: { nombre: 'Facetado salvia', suave: 0, clay: '#b4bfac', color: '#a2c47c', troncoClay: '#8a8076', troncoOsc: '#9a8872',
       aristaClay: 0.5, aristaOsc: 0.5, grisClay: 0.92, grisOsc: 0.19, ao: 0.72, sombraClay: 0.5, sombraOsc: 0.14 },
  B: { nombre: 'Masa lisa hueso', suave: 1, clay: '#ece9e1', color: '#cfe0bb', troncoClay: '#b9b2a8', troncoOsc: '#9d8f80',
       aristaClay: 0.0, aristaOsc: 0.0, grisClay: 0.95, grisOsc: 0.3, ao: 0.62, sombraClay: 0.42, sombraOsc: 0.16 }
};
let ACTIVA = 'A';
try { const q = new URLSearchParams(location.search).get('veg'); if (q && PROPUESTA[q]) ACTIVA = q; } catch (e) { /* sin URL */ }
export const activa = () => ACTIVA;
export const ponActiva = k => { if (PROPUESTA[k]) ACTIVA = k; };
// (ancho / alto) y factor de color de copa por especie viven en construye()

export function construye({ THREE, G, DIB_GLSL, CORTE_POS, CORTE_ACT, CORTE_DIR, LUZ }) {
  /* ---------- geometría ---------- */
  function ico(det) {
    const t = (1 + Math.sqrt(5)) / 2;
    let v = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(p => { const l = Math.hypot(...p); return p.map(x => x / l); });
    let f = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    for (let d = 0; d < det; d++) {
      const mid = {}, nf = [];
      const m = (a, b) => { const k = a < b ? a + '_' + b : b + '_' + a; if (mid[k] === undefined) { const p = [(v[a][0] + v[b][0]) / 2, (v[a][1] + v[b][1]) / 2, (v[a][2] + v[b][2]) / 2], l = Math.hypot(...p); v.push(p.map(x => x / l)); mid[k] = v.length - 1; } return mid[k]; };
      f.forEach(([a, b, c]) => { const ab = m(a, b), bc = m(b, c), ca = m(c, a); nf.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]); });
      f = nf;
    }
    return { v, f };
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const BAR = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  class Acum {
    constructor() { this.pos = []; this.nor = []; this.ns = []; this.bar = []; this.col = []; this.part = []; }
    // un triángulo (puntos a, b, c; normales suaves na, nb, nc); la normal plana mira hacia afuera del centro c0
    tri(a, b, c, na, nb, nc, c0, part, col) {
      let n = norm(cruz(sub(b, a), sub(c, a)));
      const m = [(a[0] + b[0] + c[0]) / 3 - c0[0], (a[1] + b[1] + c[1]) / 3 - c0[1], (a[2] + b[2] + c[2]) / 3 - c0[2]];
      if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = [-n[0], -n[1], -n[2]];
      [a, b, c].forEach((p, i) => { this.pos.push(...p); this.nor.push(...n); this.ns.push(...[na, nb, nc][i]); this.bar.push(...BAR[i]); this.col.push(...col); this.part.push(part); });
    }
    lobulo(cx, cy, cz, rx, ry, rz, det, amp, sem, col) {
      const { v, f } = ico(det), az = G.aleatorio(sem), P = v.map(p => { const d = 1 + (az() - 0.5) * 2 * amp; return [cx + p[0] * d * rx, cy + (p[1] < 0 ? p[1] * 0.7 : p[1]) * d * ry, cz + p[2] * d * rz]; });
      const N = P.map(() => [0, 0, 0]), c0 = [cx, cy, cz];
      f.forEach(([a, b, c]) => { let n = cruz(sub(P[b], P[a]), sub(P[c], P[a])); const m = sub(P[a], c0); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) n = [-n[0], -n[1], -n[2]]; [a, b, c].forEach(i => { N[i][0] += n[0]; N[i][1] += n[1]; N[i][2] += n[2]; }); });
      const NS = N.map(norm), tono = 0.95 + az() * 0.1, cc = col.map(x => x * tono);
      f.forEach(([a, b, c]) => this.tri(P[a], P[b], P[c], NS[a], NS[b], NS[c], c0, 1, cc));
    }
    tronco(p0, p1, r0, r1, n) {
      const a = norm(sub(p1, p0)), u = norm(cruz(a, Math.abs(a[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cruz(a, u), c0 = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2];
      const anillo = (p, r) => Array.from({ length: n }, (_, i) => { const t = i / n * 2 * Math.PI, c = Math.cos(t), s = Math.sin(t); return { p: [p[0] + (u[0] * c + w[0] * s) * r, p[1] + (u[1] * c + w[1] * s) * r, p[2] + (u[2] * c + w[2] * s) * r], n: [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s] }; });
      const A = anillo(p0, r0), B = anillo(p1, r1);
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        this.tri(A[i].p, A[j].p, B[j].p, A[i].n, A[j].n, B[j].n, c0, 0, [1, 1, 1]);
        this.tri(A[i].p, B[j].p, B[i].p, A[i].n, B[j].n, B[i].n, c0, 0, [1, 1, 1]);
      }
    }
    // piso de copa en peldaños (liquidámbar): tronco de cono de lados n con un poco de azar
    piso(y0, y1, r0, r1, n, sem, col) {
      const az = G.aleatorio(sem), R = Array.from({ length: n }, () => 0.9 + az() * 0.2), c0 = [0, (y0 + y1) / 2, 0];
      const a = i => { const t = i / n * 2 * Math.PI; return [Math.cos(t) * r0 * R[i % n], y0, Math.sin(t) * r0 * R[i % n]]; };
      const b = i => { const t = (i + 0.5) / n * 2 * Math.PI; return [Math.cos(t) * r1 * R[(i + 1) % n], y1, Math.sin(t) * r1 * R[(i + 1) % n]]; };
      for (let i = 0; i < n; i++) {
        const A0 = a(i), A1 = a(i + 1), B0 = b(i), B1 = b(i + 1), nn = p => norm([p[0], 0.25, p[2]]);
        this.tri(A0, A1, B0, nn(A0), nn(A1), nn(B0), c0, 1, col);
        if (r1 > 0.001) this.tri(A1, B1, B0, nn(A1), nn(B1), nn(B0), c0, 1, col);
        const tp = [0, y0, 0]; this.tri(A0, A1, tp, [0, -1, 0], [0, -1, 0], [0, -1, 0], c0, 1, col);
      }
    }
    sombra(r, n, sem) {
      const az = G.aleatorio(sem), P = Array.from({ length: n }, (_, i) => { const t = i / n * 2 * Math.PI, k = r * (0.85 + az() * 0.3); return [Math.cos(t) * k, 0.02, Math.sin(t) * k * 0.9]; });
      for (let i = 0; i < n; i++) this.tri([0, 0.02, 0], P[i], P[(i + 1) % n], [0, 1, 0], [0, 1, 0], [0, 1, 0], [0, -1, 0], 2, [1, 1, 1]);
    }
    // alto 1 (y radio 1 en los arbustos); suelo plano en y = 0; devuelve la geometría y el ancho natural
    geo(radio1) {
      let top = 0, rad = 0;
      for (let i = 0; i < this.pos.length; i += 3) { if (this.part[i / 3] === 2) continue; top = Math.max(top, this.pos[i + 1]); rad = Math.max(rad, Math.hypot(this.pos[i], this.pos[i + 2])); }
      const ky = 1 / top, kx = radio1 ? 1 / rad : ky;
      for (let i = 0; i < this.pos.length; i += 3) { this.pos[i] *= kx; this.pos[i + 1] = Math.max(0, this.pos[i + 1]) * ky; this.pos[i + 2] *= kx; }
      const g = new THREE.BufferGeometry(), at = (k, a, d) => g.setAttribute(k, new THREE.Float32BufferAttribute(a, d));
      at('position', this.pos, 3); at('normal', this.nor, 3); at('aNs', this.ns, 3); at('aBar', this.bar, 3); at('aCol', this.col, 3); at('aPart', this.part, 1);
      g.userData.fija = true; g.userData.ancho = 2 * rad * kx;
      return g;
    }
  }
  // cada especie: alto 1, base en y = 0. Colores: factor del tono de copa
  const ESPECIES = {};
  {
    let a = new Acum();   // fresno: tronco recto y copa ovalada densa de varios lóbulos
    a.tronco([0, 0, 0], [0, 0.5, 0], 0.034, 0.022, 6);
    a.lobulo(0, 0.7, 0, 0.27, 0.27, 0.27, 1, 0.1, 11, [1, 1, 1]); a.lobulo(-0.15, 0.55, 0.06, 0.17, 0.15, 0.17, 1, 0.12, 12, [0.97, 1, 0.97]);
    a.lobulo(0.16, 0.6, -0.05, 0.18, 0.16, 0.18, 1, 0.12, 13, [1, 1, 0.97]); a.lobulo(0.03, 0.86, 0.02, 0.15, 0.12, 0.15, 1, 0.1, 14, [1.02, 1.02, 1]);
    a.sombra(0.34, 9, 15); ESPECIES.fresno = a.geo();
    a = new Acum();   // jacaranda: sombrilla ancha y baja, tronco que se abre en tres
    a.tronco([0, 0, 0], [0.02, 0.32, 0], 0.036, 0.03, 6); a.tronco([0.02, 0.32, 0], [-0.2, 0.52, 0.04], 0.024, 0.015, 5);
    a.tronco([0.02, 0.32, 0], [0.22, 0.5, -0.05], 0.024, 0.015, 5); a.tronco([0.02, 0.32, 0], [0.03, 0.55, 0.1], 0.02, 0.014, 5);
    [[-0.24, 0.62, 0.03, 0.27, 0.14, 0.25], [0.26, 0.6, -0.05, 0.28, 0.14, 0.26], [0, 0.72, 0.02, 0.3, 0.15, 0.28], [0.02, 0.62, 0.2, 0.2, 0.11, 0.18], [-0.1, 0.58, -0.2, 0.2, 0.11, 0.18]]
      .forEach((l, i) => a.lobulo(...l, 1, 0.1, 21 + i, [1.0, 0.98, 1.06]));
    a.sombra(0.5, 10, 26); ESPECIES.jacaranda = a.geo();
    a = new Acum();   // liquidámbar: pirámide ovada de pisos con punta
    a.tronco([0, 0, 0], [0, 0.45, 0], 0.03, 0.018, 6);
    a.piso(0.14, 0.46, 0.27, 0.19, 8, 31, [1.04, 1, 0.92]); a.piso(0.4, 0.72, 0.24, 0.13, 8, 32, [1.02, 1, 0.92]); a.piso(0.66, 1, 0.17, 0, 8, 33, [1, 1, 0.94]);
    a.sombra(0.3, 9, 34); ESPECIES.liquidambar = a.geo();
    a = new Acum();   // trueno: chaparro y redondo, de tronco grueso
    a.tronco([0, 0, 0], [0, 0.3, 0], 0.046, 0.034, 6);
    a.lobulo(0, 0.62, 0, 0.35, 0.33, 0.35, 1, 0.07, 41, [0.92, 1, 0.94]); a.lobulo(-0.2, 0.5, 0.12, 0.19, 0.17, 0.19, 1, 0.1, 42, [0.9, 0.98, 0.92]); a.lobulo(0.23, 0.52, -0.1, 0.2, 0.18, 0.2, 1, 0.1, 43, [0.94, 1, 0.94]);
    a.sombra(0.4, 9, 44); ESPECIES.trueno = a.geo();
    a = new Acum();   // tepozán: dos troncos inclinados y copa abierta, desigual
    a.tronco([0, 0, 0], [-0.1, 0.45, 0.02], 0.03, 0.02, 5); a.tronco([0.03, 0, 0], [0.14, 0.4, -0.03], 0.028, 0.018, 5);
    a.lobulo(-0.15, 0.68, 0.02, 0.22, 0.2, 0.22, 1, 0.14, 51, [1.02, 1.02, 0.9]); a.lobulo(0.17, 0.62, -0.04, 0.2, 0.18, 0.2, 1, 0.14, 52, [1, 1.02, 0.92]); a.lobulo(0, 0.82, 0.05, 0.16, 0.14, 0.16, 1, 0.14, 53, [1.04, 1.04, 0.92]);
    a.sombra(0.36, 9, 54); ESPECIES.tepozan = a.geo();
    a = new Acum();   // capulín: ovoide, medio
    a.tronco([0, 0, 0], [0, 0.34, 0], 0.036, 0.026, 6);
    a.lobulo(0, 0.66, 0, 0.25, 0.32, 0.25, 1, 0.09, 61, [0.95, 1.04, 0.95]); a.lobulo(0.12, 0.5, 0.05, 0.16, 0.16, 0.16, 1, 0.1, 62, [0.93, 1.02, 0.94]);
    a.sombra(0.3, 9, 64); ESPECIES.capulin = a.geo();
    a = new Acum();   // arbusto: masa suave de tres lóbulos (radio 1 y alto 1)
    a.lobulo(0, 0.45, 0, 0.5, 0.45, 0.5, 0, 0.12, 71, [1, 1, 1]); a.lobulo(0.34, 0.3, 0.1, 0.32, 0.3, 0.32, 0, 0.12, 72, [0.96, 1, 0.96]); a.lobulo(-0.3, 0.3, -0.15, 0.34, 0.3, 0.34, 0, 0.12, 73, [0.98, 1, 0.94]);
    ESPECIES.arbusto = a.geo(true);
  }
  ESPECIES.tejocote = ESPECIES.trueno;

  /* ---------- LOD: uniforms compartidos (los materiales los comparten por referencia) ---------- */
  const U = { uLodCam: { value: new THREE.Vector3(0, 1e5, 0) }, uLodDet: { value: new THREE.Vector2(180, 320) }, arboles: { value: new THREE.Vector2(380, 650) }, arbustos: { value: new THREE.Vector2(200, 340) } };
  const ponLod = camPos => {
    U.uLodCam.value.copy(camPos);
    U.arboles.value.set(...G.LOD.arboles); U.arbustos.value.set(...(G.LOD.arbustos || G.LOD.arboles)); U.uLodDet.value.set(...G.LOD.detalle);
  };

  /* ---------- material ---------- */
  const VS = /* glsl */`
    attribute vec3 aBar; attribute vec3 aNs; attribute vec3 aCol; attribute float aPart;
    uniform vec3 uLodCam; uniform vec2 uLodArb; uniform vec2 uLodDet; uniform float uLodModo; uniform float uSuave;
    varying vec3 vW; varying vec3 vN; varying vec3 vBar; varying vec3 vCol; varying float vPart; varying float vKA; varying float vKD; varying float vTono; varying float vAlto; varying float vK;` + DIB_GLSL + `
    void main() {
      mat4 m = modelMatrix * instanceMatrix;
      vec3 o = (m * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
      float d = distance(o, uLodCam);
      vKA = clamp(1.0 - (d - uLodArb.x) / max(1.0, uLodArb.y - uLodArb.x), 0.0, 1.0);
      vKD = clamp(1.0 - (d - uLodDet.x) / max(1.0, uLodDet.y - uLodDet.x), 0.0, 1.0);
      vec3 p = position;
      if (uLodModo > 0.5) p *= smoothstep(0.0, 0.6, vKA);
      vec4 w = m * vec4(p, 1.0);
      vW = w.xyz; vBar = aBar; vCol = aCol; vPart = aPart; vAlto = position.y;
      #ifdef USE_INSTANCING_COLOR
        vTono = instanceColor.x;
      #else
        vTono = 1.0;
      #endif
      vN = normalize(mat3(m) * mix(normal, aNs, uSuave));
      vK = uDib.x < 0.999 ? clamp((uDib.x - dibInicio(o, 6.0)) / 0.09, 0.0, 1.0) : 1.0;
      gl_Position = projectionMatrix * viewMatrix * w;
      if (vKA <= 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    }`;
  const FS = /* glsl */`
    uniform vec3 uFondo; uniform vec3 uTinta; uniform vec3 uTronco; uniform vec3 uArK; uniform vec3 uLuz;
    uniform float uGris; uniform float uBrillo; uniform float uOpacidad; uniform float uAO; uniform float uArista; uniform float uSombra; uniform float uLodModo;
    uniform vec3 uCortePos; uniform vec3 uCorteAct; uniform vec3 uCorteDir;
    varying vec3 vW; varying vec3 vN; varying vec3 vBar; varying vec3 vCol; varying float vPart; varying float vKA; varying float vKD; varying float vTono; varying float vAlto; varying float vK;
    void main() {
      if ((uCorteAct.x > 0.5 && (vW.x - uCortePos.x) * uCorteDir.x > 0.0) ||
          (uCorteAct.y > 0.5 && (vW.y - uCortePos.y) * uCorteDir.y > 0.0) ||
          (uCorteAct.z > 0.5 && (vW.z - uCortePos.z) * uCorteDir.z > 0.0) || (vAlto > vK + 0.0001 && vPart < 1.5)) discard;
      if (uLodModo < 0.5) { float r = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); if (vKA < r) discard; }   // tramado: se funde sin transparencia
      vec3 col;
      if (vPart > 1.5) {   // sombra plana al pie
        col = mix(uFondo, uTinta, uSombra * uBrillo);
      } else {
        float lam = clamp(dot(normalize(vN), normalize(uLuz)) * 0.5 + 0.5, 0.0, 1.0);
        float ao = mix(uAO, 1.0, smoothstep(0.0, 0.85, vAlto));
        vec3 base = vPart < 0.5 ? uTronco : uTinta * vCol;
        col = mix(uFondo, base, clamp(uGris * mix(0.55, 1.15, lam) * ao * vTono * uBrillo, 0.0, 1.0));
        float e = min(min(vBar.x, vBar.y), vBar.z), w = fwidth(e);
        float ar = (1.0 - smoothstep(0.0, w * 1.4, e)) * uArista * vKD * (vPart < 0.5 ? 0.5 : 1.0);
        col = mix(col, clamp(base * uArK, 0.0, 1.0) * mix(1.0, uBrillo, 0.5) + uFondo * (1.0 - mix(1.0, uBrillo, 0.5)), ar * uBrillo);
      }
      gl_FragColor = vec4(col, uOpacidad);
    }`;
  // opc: suave (siempre lisa, sin aristas: arbustos), encoge (el LOD achica en vez de tramar), lod ('arboles' | 'arbustos'), propio (el color lo lleva quien lo usa)
  function matVeg(canal, opc) {
    opc = opc || {};
    const m = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
      uniforms: Object.assign({
        uFondo: { value: new THREE.Color(0, 0, 0) }, uTinta: { value: new THREE.Color(1, 1, 1) }, uTronco: { value: new THREE.Color(0.5, 0.45, 0.4) }, uArK: { value: new THREE.Color(1, 1, 1) }, uLuz: { value: LUZ },
        uGris: { value: 0.3 }, uBrillo: { value: 1 }, uOpacidad: { value: 1 }, uAO: { value: 0.7 }, uArista: { value: 0.8 }, uSombra: { value: 0.15 }, uSuave: { value: opc.suave ? 1 : 0 },
        uLodModo: { value: opc.encoge ? 1 : 0 }, uCortePos: CORTE_POS, uCorteAct: CORTE_ACT, uCorteDir: CORTE_DIR,
        uLodCam: U.uLodCam, uLodArb: U[opc.lod || 'arboles'], uLodDet: U.uLodDet
      }, canal)
    });
    m.userData = { veg: true, suave: !!opc.suave, propio: !!opc.propio, lodK: opc.lod || 'arboles' };
    return m;
  }
  // vuelve a ligar los uniforms compartidos de una copia clonada (ShaderMaterial.clone los duplica)
  function religa(m) { if (m.uniforms && m.uniforms.uLodCam && m.userData.veg) { m.uniforms.uLodCam = U.uLodCam; m.uniforms.uLodArb = U[m.userData.lodK || 'arboles']; m.uniforms.uLodDet = U.uLodDet; } }
  // el estilo del visor sobre una lista de materiales. c: { clay, fondo, brillo, espacio (color o null), color (modo Color), tenue, infra, estr }
  function aplica(mats, c) {
    const P = PROPUESTA[ACTIVA], cl = c.clay;
    const tinta = c.espacio ? c.espacio : cl ? P.clay : c.color ? P.color : '#ffffff';
    mats.forEach(m => {
      const u = m.uniforms, ar = m.userData.suave ? 0 : cl ? P.aristaClay : P.aristaOsc;
      u.uFondo.value.set(c.fondo); u.uBrillo.value = c.brillo; u.uArK.value.setScalar(cl ? 0.55 : 1.15); u.uArista.value = ar; u.uAO.value = P.ao;
      u.uSombra.value = cl ? P.sombraClay : P.sombraOsc; u.uTronco.value.set(cl ? P.troncoClay : P.troncoOsc); u.uSuave.value = m.userData.suave ? 1 : P.suave;
      if (m.userData.propio) return;
      u.uTinta.value.set(tinta); u.uGris.value = cl ? P.grisClay : P.grisOsc;
      u.uOpacidad.value = (c.tenue ? 0.32 : 1) * (c.infra ? 0.09 : 1) * (c.estr ? 0.35 : 1);
      const tr = c.tenue || c.infra || c.estr; if (m.transparent !== !!tr) { m.transparent = !!tr; m.depthWrite = !tr; m.needsUpdate = true; }
    });
  }
  // lista: [{ e: especie, p: [x, y, z] mundo, h: alto m, w: factor de ancho (1), giro, tono }]; una InstancedMesh por especie
  function poblar(grupo, lista, mat) {
    const por = {}, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Pp = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    lista.forEach(t => { (por[t.e] = por[t.e] || []).push(t); });
    return Object.keys(por).map(e => {
      const L = por[e], im = new THREE.InstancedMesh(ESPECIES[e], mat, L.length);
      const col = new THREE.InstancedBufferAttribute(new Float32Array(L.length * 3), 3); im.instanceColor = col;
      L.forEach((t, i) => {
        const h = t.h, w = (t.w || 1) * (e === 'arbusto' ? 1 : h * 1);
        const s = Math.sin(t.p[0] * 12.9898 + t.p[2] * 78.233) * 43758.5453, r = s - Math.floor(s);
        Q.setFromAxisAngle(Y, t.giro !== undefined ? t.giro : r * 6.2832);
        M.compose(Pp.set(t.p[0], t.p[1], t.p[2]), Q, S.set(e === 'arbusto' ? w : w * (0.92 + r * 0.16), h, e === 'arbusto' ? w : w * (0.92 + r * 0.16)));
        im.setMatrixAt(i, M); col.setXYZ(i, t.tono !== undefined ? t.tono : 0.9 + ((r * 7.3) % 1) * 0.2, 0, r);
      });
      im.instanceMatrix.needsUpdate = true; col.needsUpdate = true; im.frustumCulled = false; im.userData.veg = e;
      grupo.add(im); return im;
    });
  }
  return { ESPECIES, matVeg, aplica, poblar, religa, ponLod, U, PROPUESTA, activa, ponActiva };
}
