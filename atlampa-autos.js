/* ============================================================
   ATLAMPA — autos (compartido por el visor y el Modo historia)
   Tipos de auto (volumen simple + aristas, el lenguaje de siempre), rutas que
   sólo corren sobre calle, flota con un InstancedMesh por tipo y fundido por
   instancia en shader (al entrar y salir de la ruta, y por distancia: LOD).
   Lo usan atlampa-3d-ctx.js y atlampa-historia.js (2026-11-30).
   ============================================================ */

/* Tipos (2026-11-30, Gabriel: «no quiero que sean cubitos»): cada auto es su silueta de costado [x, z] (m, +x hacia
   adelante) extruida a lo ancho, con la cabina más angosta que la carrocería (de la cintura para arriba), cofre,
   parabrisas, techo y medallón inclinados, y ruedas de 16 lados. Escala real, nada se escala.
   SUPUESTO: medidas y perfiles de autos mexicanos comunes (sedán 4.5 m, hatchback 3.9, SUV 4.6, pickup 5.3,
   van 5.0, microbús 7.0, camión ligero 6.8, moto 2.0); `peso` reparte la flota y `grandes`/`chicas` la mueven
   hacia calles grandes (via, mayor) o chicas (media, menor).
   o: { L, w (ancho), cin (z de la cintura), techo (fracción del ancho arriba de la cintura), r (radio de rueda),
   ruedas: [x], perfil: [[x, z], …] en sentido antihorario, cajas: [[x0, x1, y0, y1, z0, z1]] extra (copete, caja) } */
export const TIPOS = [
  { n: 'sedan', peso: 0.24, L: 4.5, w: 1.8, cin: 0.92, techo: 0.8, r: 0.31, ruedas: [-1.35, 1.35],
    perfil: [[-2.25, 0.3], [2.25, 0.3], [2.25, 0.62], [2.15, 0.78], [1.0, 0.92], [0.35, 1.4], [-0.85, 1.43], [-1.55, 0.98], [-2.2, 0.94], [-2.25, 0.7]] },
  { n: 'hatchback', peso: 0.17, L: 3.9, w: 1.76, cin: 0.95, techo: 0.8, r: 0.3, ruedas: [-1.25, 1.25],
    perfil: [[-1.95, 0.3], [1.95, 0.3], [1.95, 0.62], [1.85, 0.78], [0.95, 0.95], [0.3, 1.46], [-1.55, 1.5], [-1.92, 1.02], [-1.95, 0.7]] },
  { n: 'suv', peso: 0.15, L: 4.6, w: 1.9, cin: 1.12, techo: 0.86, r: 0.36, ruedas: [-1.45, 1.45],
    perfil: [[-2.3, 0.38], [2.3, 0.38], [2.3, 0.75], [2.2, 0.98], [1.15, 1.12], [0.55, 1.72], [-2.05, 1.76], [-2.28, 1.2], [-2.3, 0.8]] },
  { n: 'pickup', peso: 0.08, L: 5.3, w: 1.9, cin: 1.12, techo: 0.84, r: 0.38, ruedas: [-1.7, 1.7],
    perfil: [[-2.65, 0.42], [2.65, 0.42], [2.65, 0.78], [2.55, 1.0], [1.5, 1.12], [0.95, 1.7], [-0.15, 1.72], [-0.25, 1.12], [-2.6, 1.1], [-2.65, 0.85]] },
  { n: 'van', peso: 0.05, L: 5.0, w: 1.95, cin: 1.2, techo: 0.95, r: 0.34, ruedas: [-1.6, 1.6],
    perfil: [[-2.5, 0.38], [2.5, 0.38], [2.5, 0.8], [2.4, 1.05], [1.85, 1.2], [1.3, 2.0], [-2.45, 2.05], [-2.5, 1.4]] },
  { n: 'taxi', peso: 0.12, L: 4.5, w: 1.8, cin: 0.92, techo: 0.8, r: 0.31, ruedas: [-1.35, 1.35],
    perfil: [[-2.25, 0.3], [2.25, 0.3], [2.25, 0.62], [2.15, 0.78], [1.0, 0.92], [0.35, 1.4], [-0.85, 1.43], [-1.55, 0.98], [-2.2, 0.94], [-2.25, 0.7]],
    cajas: [[-0.45, -0.1, -0.22, 0.22, 1.42, 1.56]] },
  { n: 'microbus', peso: 0.05, grandes: 2.2, L: 7.0, w: 2.05, cin: 1.35, techo: 0.96, r: 0.45, ruedas: [-2.3, 2.4],
    perfil: [[-3.5, 0.42], [3.5, 0.42], [3.5, 1.3], [3.3, 2.45], [-3.45, 2.55], [-3.5, 1.2]] },
  { n: 'camion', peso: 0.05, grandes: 2.2, L: 6.8, w: 2.1, cin: 1.7, techo: 0.92, r: 0.45, ruedas: [-2.3, -1.4, 2.4],
    perfil: [[-3.4, 0.5], [3.4, 0.5], [3.4, 1.1], [3.3, 1.7], [3.0, 2.35], [1.45, 2.4], [1.45, 1.0], [-3.4, 1.0]],
    cajas: [[-3.4, 1.3, -1.1, 1.1, 1.0, 3.0]] },
  { n: 'moto', peso: 0.09, chicas: 1.6, L: 2.0, w: 0.34, cin: 2, techo: 1, r: 0.3, ancRueda: 0.12, ruedas: [-0.72, 0.72],
    perfil: [[-0.85, 0.42], [0.8, 0.42], [0.95, 0.8], [0.55, 1.0], [0.3, 0.86], [-0.4, 0.92], [-0.95, 0.76]] }
];
TIPOS.forEach(t => { t.largo = t.L; });
// arma el auto en la malla m; P(x, y, z) → punto del mundo
function armaAuto(m, t, P, THREE, prisma, L0) {
  const pf = t.perfil, hw = z => (z > t.cin + 1e-6 ? t.techo : 1) * t.w / 2;
  const tris = THREE.ShapeUtils.triangulateShape(pf.map(q => new THREE.Vector2(q[0], q[1])), []);
  const Q = (q, s) => P(q[0], s * hw(q[1]), q[1]);
  tris.forEach(k => { const a = pf[k[0]], b = pf[k[1]], c = pf[k[2]]; m.tri(Q(a, 1), Q(b, 1), Q(c, 1)); m.tri(Q(a, -1), Q(c, -1), Q(b, -1)); });
  for (let i = 0; i < pf.length; i++) { const a = pf[i], b = pf[(i + 1) % pf.length]; m.quad(Q(a, -1), Q(b, -1), Q(b, 1), Q(a, 1)); }
  // ruedas: prisma de 16 lados a lo ancho, asomando bajo la carrocería
  const N = 16, an = t.ancRueda || 0.22, yE = t.w / 2 - 0.02;
  t.ruedas.forEach(x => [1, -1].forEach(sd => {
    const y0 = sd * yE, y1 = sd * (yE - an), c = [], d = [];
    for (let k = 0; k < N; k++) { const a = k / N * Math.PI * 2; c.push([x + Math.cos(a) * t.r, t.r + Math.sin(a) * t.r]); }
    for (let k = 0; k < N; k++) {
      const p = c[k], q = c[(k + 1) % N];
      m.quad(P(p[0], y0, p[1]), P(q[0], y0, q[1]), P(q[0], y1, q[1]), P(p[0], y1, p[1]));
      m.tri(P(x, y0, t.r), P(p[0], y0, p[1]), P(q[0], y0, q[1]));
      m.tri(P(x, y1, t.r), P(q[0], y1, q[1]), P(p[0], y1, p[1]));
    }
  }));
  (t.cajas || []).forEach(b => prisma(m, L0(b), b[4], b[5]));
}
export const ESC_LEJOS = 1;
export const CONTORNO_PX = 1.4;   // grosor del contorno de los autos (px de pantalla)   // Gabriel (2026-11-30): escala real siempre

const azar = (s, k) => { const r = Math.sin(s * 12.9898 + k * 78.233) * 43758.5453; return r - Math.floor(r); };
function elige(r, cls) {
  const g = cls === 'via' || cls === 'mayor', ch = cls === 'menor';
  const w = TIPOS.map(t => t.peso * (g && t.grandes ? t.grandes : 1) * (ch && t.grandes ? 0.15 : 1) * (ch && t.chicas ? t.chicas : 1));
  let a = r * w.reduce((x, y) => x + y, 0);
  for (let i = 0; i < w.length; i++) { a -= w[i]; if (a <= 0) return i; }
  return 0;
}

/* ---------- rutas sólo sobre calle ---------- */
// ¿hay un edificio (o el predio) en el punto? Rejilla de 50 m; polis: [[u, v], …] por edificio
export function indiceOcupado(polis, predio) {
  const C = 50, g = new Map();
  const caja = q => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; q.forEach(p => { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }); return [x0, y0, x1, y1]; };
  const dentroQ = (p, q) => { let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if ((q[i][1] > p[1]) !== (q[j][1] > p[1]) && p[0] < (q[j][0] - q[i][0]) * (p[1] - q[i][1]) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; };
  const pone = q => {
    const b = caja(q); q.b = b;
    for (let i = Math.floor(b[0] / C); i <= Math.floor(b[2] / C); i++) for (let j = Math.floor(b[1] / C); j <= Math.floor(b[3] / C); j++) { const k = i + ',' + j; (g.get(k) || g.set(k, []).get(k)).push(q); }
  };
  polis.forEach(pone); if (predio) pone(predio);
  return (u, v) => { const l = g.get(Math.floor(u / C) + ',' + Math.floor(v / C)); return !!l && l.some(q => u >= q.b[0] && u <= q.b[2] && v >= q.b[1] && v <= q.b[3] && dentroQ([u, v], q)); };
}
function acumula(pts) {
  const acc = [0];
  for (let j = 1; j < pts.length; j++) acc.push(acc[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
  return acc;
}
// [u, v, du, dv] a la distancia s a lo largo del trazo (du, dv: el sentido de marcha, con dir)
export function enCarril(c, s) {
  const acc = c.acc;
  if (c.dir < 0) s = c.L - s;
  let j = 1;
  while (j < acc.length - 1 && acc[j] < s) j++;
  const a = c.p[j - 1], b = c.p[j], t = Math.max(0, Math.min(1, (s - acc[j - 1]) / ((acc[j] - acc[j - 1]) || 1)));
  let dx = (b[0] - a[0]) * c.dir, dy = (b[1] - a[1]) * c.dir;
  const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
  return [a[0] + (b[0] - a[0]) * t + dy * c.off, a[1] + (b[1] - a[1]) * t - dx * c.off, dx, dy];
}
function subPoli(pts, acc, s0, s1) {
  const r = [], en = s => { let j = 1; while (j < acc.length - 1 && acc[j] < s) j++; const a = pts[j - 1], b = pts[j], t = (s - acc[j - 1]) / ((acc[j] - acc[j - 1]) || 1); return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; };
  r.push(en(s0));
  for (let j = 1; j < pts.length - 1; j++) if (acc[j] > s0 && acc[j] < s1) r.push(pts[j]);
  r.push(en(s1));
  return r;
}
/* Arma los carriles de un tramo de calle: pts [[u, v], …], off (m a la derecha), dir ±1, cls de la vía.
   Sobre la línea se muestrea cada 2.5 m el centro y los dos flancos del auto (±0.9 m): donde caiga un edificio,
   el predio o fuera de lo dibujado (`ok(u, v)` false), el tramo se corta; lo que queda < 25 m se descarta.
   stats: { m: muestras, malas: muestras en lo que no es calle, cortes: tramos partidos, perdidos: m descartados, tramos } */
export function armaCarriles(pts, off, dir, cls, semilla, cada, ok, stats, ctx) {
  const acc = acumula(pts), L = acc[acc.length - 1], res = [];
  if (L < 12) return res;
  stats.tramos++;
  const paso = 2.5, safe = [];
  const base = { p: pts, acc, L, dir, off, ctx };
  for (let s = 0; s <= L + 1e-6; s += paso) {
    const r = enCarril(base, dir < 0 ? L - Math.min(s, L) : Math.min(s, L)), nu = r[3], nv = -r[2];   // el flanco: perpendicular al avance
    const b = ok(r[0], r[1]) && ok(r[0] + nu * 0.9, r[1] + nv * 0.9) && ok(r[0] - nu * 0.9, r[1] - nv * 0.9);
    safe.push(b); stats.m++; if (!b) stats.malas++;
  }
  let i = 0, partido = false;
  while (i < safe.length) {
    if (!safe[i]) { i++; partido = true; continue; }
    let j = i; while (j + 1 < safe.length && safe[j + 1]) j++;
    const s0 = i * paso, s1 = Math.min(L, j * paso);
    if (s1 - s0 >= 25) res.push(poblar(subPoli(pts, acc, s0, s1), off, dir, cls, semilla + res.length * 0.37, cada, ctx));
    else stats.perdidos += s1 - s0;
    if (j < safe.length - 1) partido = true;
    i = j + 1;
  }
  if (partido) stats.cortes++;
  if (!res.length) stats.perdidos += 0;
  return res;
}
const VEL = { via: [9, 13], mayor: [7, 11], media: [5, 8], menor: [3.5, 6] };
// reparte los autos del carril (tipos, huecos mínimos y velocidad propia del carril: mismos autos, misma marcha, nunca se alcanzan)
function poblar(pts, off, dir, cls, semilla, cada, ctx) {
  const acc = acumula(pts), L = acc[acc.length - 1], GAP = 7;
  let n = Math.max(1, Math.round(L / cada));
  const tipos = []; for (let i = 0; i < n; i++) tipos.push(elige(azar(semilla, i * 3 + 1), cls));
  const suma = () => tipos.reduce((a, t) => a + TIPOS[t].largo, 0);
  while (n > 1 && suma() + n * GAP > L) { n--; tipos.pop(); }
  const libre = Math.max(0, L - suma() - n * GAP), w = tipos.map((_, i) => 0.3 + azar(semilla, i * 3 + 2)), W = w.reduce((a, b) => a + b, 0);
  const autos = []; let s = azar(semilla, 99) * 0;
  for (let i = 0; i < n; i++) {
    const t = TIPOS[tipos[i]];
    autos.push({ s0: s + t.largo / 2, tipo: tipos[i], tono: 0.88 + 0.24 * azar(semilla, i * 3 + 3) });
    s += t.largo + GAP + libre * w[i] / W;
  }
  const v = VEL[cls] || VEL.menor;
  return { p: pts, acc, L, dir, off, cls, ctx: !!ctx, autos, vel: v[0] + (v[1] - v[0]) * azar(semilla, 7), ciclo: s };
}

/* ---------- la flota ---------- */
/* api: { THREE, W, Malla, prisma, CEN, material, LOD: { auto: { value: Vector2(lodK, escala) } } }.
   op: { z (m sobre el piso), gris (arista), alfa: [sitio, contexto], uAlfa (uniform extra, p. ej. el fundido de la lámina) }.
   Devuelve { grupo, mueve(ms, conCtx), n, nSitio, tipos: [{n, cuenta}], llamadas } */
export function creaFlota(api, carriles, op) {
  const { THREE, W, Malla, prisma, CEN, material, LOD } = api;
  const autos = [];
  carriles.forEach(c => c.autos.forEach(au => autos.push([c, au])));
  autos.sort((a, b) => (a[0].ctx ? 1 : 0) - (b[0].ctx ? 1 : 0));   // los del sitio primero (con y sin contexto)
  const grupo = new THREE.Group(); grupo.name = 'autos';
  const porTipo = TIPOS.map(() => []);
  autos.forEach(a => porTipo[a[1].tipo].push(a));
  const L0 = (b) => [[CEN[0] + b[0], CEN[1] + b[2]], [CEN[0] + b[1], CEN[1] + b[2]], [CEN[0] + b[1], CEN[1] + b[3]], [CEN[0] + b[0], CEN[1] + b[3]]];
  const uAlfa = op.uAlfa || { value: 1 }, uGris = { value: op.gris === undefined ? 0.5 : op.gris }, uBase = { value: new THREE.Vector2(op.alfa[0], op.alfa[1]) };
  const uPxC = { value: CONTORNO_PX }, uAltoPx = { value: 900 }, tam = new THREE.Vector2();
  const alPintar = r => { r.getDrawingBufferSize(tam); uAltoPx.value = tam.y; uPxC.value = CONTORNO_PX * r.getPixelRatio(); };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), E = new THREE.Vector3(1, 1, 1), EJE = new THREE.Vector3(0, 1, 0);
  const flotas = [];
  TIPOS.forEach((tipo, k) => {
    const lista = porTipo[k]; if (!lista.length) return;
    const m = new Malla(); armaAuto(m, tipo, (x, y, z) => W(CEN[0] + x, CEN[1] + y, z), THREE, prisma, L0);
    const NA = lista.length, iA = new THREE.InstancedBufferAttribute(new Float32Array(NA * 3), 3);
    iA.setUsage(THREE.DynamicDrawUsage);
    const geo = m.geo(); geo.setAttribute('iAtr', iA);
    const fill = new THREE.InstancedMesh(geo, material('carro'), NA);
    fill.instanceMatrix.setUsage(THREE.DynamicDrawUsage); fill.frustumCulled = false; fill.name = 'autos-' + tipo.n; grupo.add(fill);
    // contorno (2026-11-30, Gabriel: «haz lo mismo con los carros»): ya no todas las aristas, sólo la silueta. La misma malla,
    // inflada CONTORNO_PX píxeles hacia afuera (dirección «de caja» desde el centro del auto) y empujada detrás del relleno.
    const ar = new THREE.InstancedBufferGeometry(), pos = geo.getAttribute('position');
    ar.setAttribute('position', pos);
    geo.computeBoundingBox();
    const bb = geo.boundingBox, c = bb.getCenter(new THREE.Vector3()), hs = bb.getSize(new THREE.Vector3()).multiplyScalar(0.5);
    const dir = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = (pos.getX(i) - c.x) / hs.x, y = (pos.getY(i) - c.y) / hs.y, z = (pos.getZ(i) - c.z) / hs.z;
      const v = new THREE.Vector3(x * x * x / hs.x, y * y * y / hs.y, z * z * z / hs.z).normalize();
      dir[i * 3] = v.x; dir[i * 3 + 1] = v.y; dir[i * 3 + 2] = v.z;
    }
    ar.setAttribute('aDir', new THREE.BufferAttribute(dir, 3));
    const aPos = new THREE.InstancedBufferAttribute(new Float32Array(NA * 3), 3), aGiro = new THREE.InstancedBufferAttribute(new Float32Array(NA * 2), 2);
    aPos.setUsage(THREE.DynamicDrawUsage); aGiro.setUsage(THREE.DynamicDrawUsage);
    ar.setAttribute('iPos', aPos); ar.setAttribute('iGiro', aGiro); ar.setAttribute('iAtr', iA);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: true, side: THREE.DoubleSide, uniforms: { uAuto: LOD.auto, uAlfa, uGris, uBase, uPx: uPxC, uAltoPx },
      vertexShader: /* glsl */`attribute vec3 iPos; attribute vec2 iGiro; attribute vec3 iAtr; attribute vec3 aDir; uniform vec2 uAuto; uniform vec2 uBase; uniform float uAlfa;
        uniform float uPx; uniform float uAltoPx; varying float vOp;
        vec3 gira(vec3 p) { return vec3(p.x * iGiro.x + p.z * iGiro.y, p.y, -p.x * iGiro.y + p.z * iGiro.x); }
        void main() { vOp = iAtr.x * uAuto.x * uAlfa * (iAtr.z > 0.5 ? uBase.y : uBase.x);
          vec4 mv = viewMatrix * vec4(gira(position * uAuto.y) + iPos, 1.0);
          vec3 nv = normalize((viewMatrix * vec4(gira(aDir), 0.0)).xyz + 1e-6);
          bool orto = projectionMatrix[3][3] > 0.5;
          float mpp = (orto ? 2.0 : 2.0 * max(-mv.z, 0.01)) / (projectionMatrix[1][1] * uAltoPx);
          mv.xyz += nv * mpp * uPx;
          if (orto) mv.z -= 0.6; else mv.xyz *= (length(mv.xyz) + 0.6) / max(length(mv.xyz), 0.01);
          gl_Position = vOp < 0.004 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
      fragmentShader: /* glsl */`uniform float uGris; varying float vOp; void main() { gl_FragColor = vec4(vec3(uGris), vOp); }`
    });
    const lin = new THREE.Mesh(ar, mat); lin.frustumCulled = false; lin.name = 'autos-' + tipo.n + '-contorno'; lin.onBeforeRender = alPintar; grupo.add(lin);
    flotas.push({ tipo, lista, fill, ar, aPos, aGiro, iA, nSitio: lista.filter(a => !a[0].ctx).length });
  });
  const F = Math.min(40, 0.3 * 100);   // m de fundido al entrar y salir de la ruta
  function mueve(ms, conCtx) {
    const t = ms / 1000;
    flotas.forEach(f => {
      const n = conCtx ? f.lista.length : f.nSitio;
      for (let i = 0; i < n; i++) {
        const c = f.lista[i][0], au = f.lista[i][1];
        const s = (((au.s0 + c.vel * t) % c.ciclo) + c.ciclo) % c.ciclo;   // el ciclo reparte exactos a los autos del carril; si pasa de L, aún no entra
        const sc = s > c.L ? c.L : s, r = enCarril(c, sc), p = W(r[0], r[1], op.z + (c.ctx ? 0 : 0.02)), a = Math.atan2(r[3], r[2]);
        const fl = Math.min(F, c.L * 0.3), op1 = s > c.L ? 0 : Math.min(1, sc / fl, (c.L - sc) / fl), k = op1 * op1 * (3 - 2 * op1);
        Q.setFromAxisAngle(EJE, a); M.compose(V.set(p[0], p[1], p[2]), Q, E);
        f.fill.setMatrixAt(i, M);
        f.aPos.setXYZ(i, p[0], p[1], p[2]); f.aGiro.setXY(i, Math.cos(a), Math.sin(a)); f.iA.setXYZ(i, k, au.tono, c.ctx ? 1 : 0);
      }
      f.fill.count = n; f.ar.instanceCount = n;
      f.fill.instanceMatrix.needsUpdate = true; f.aPos.needsUpdate = true; f.aGiro.needsUpdate = true; f.iA.needsUpdate = true;
    });
  }
  return { grupo, mueve, n: autos.length, nSitio: autos.filter(a => !a[0].ctx).length, tipos: flotas.map(f => ({ n: f.tipo.n, cuenta: f.lista.length })), llamadas: flotas.length * 2 };
}
