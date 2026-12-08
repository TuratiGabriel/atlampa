// Vegetación: árboles por ramificación + tarjetas de follaje, pasto instanciado con viento, arbustos y agaves.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { azar, tex, corteza, hojasFresno, floresJacaranda, hojasArbusto } from './texturas.js';

// normal sin voltear en caras traseras (follaje y pasto de doble cara)
function dobleCaraSuave(shader) {
  shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal = normalize(vNormal);');
}

function materialFollaje(mapa, U) {
  const m = new THREE.MeshStandardMaterial({ map: mapa, alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.82, vertexColors: true });
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = U.t;
    s.vertexShader = 'uniform float uT; attribute float aViento;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float fase = position.x*0.31 + position.z*0.23;
      transformed.x += (sin(uT*1.3 + fase)*0.07 + sin(uT*4.3 + position.y*2.1)*0.025)*aViento;
      transformed.z += (cos(uT*1.1 + fase*1.3)*0.05 + cos(uT*3.7 + position.x*1.7)*0.02)*aViento;
      transformed.y += sin(uT*3.1 + fase*2.)*0.02*aViento;`);
    dobleCaraSuave(s);
    // luz que atraviesa la hoja
    // (emissive.r = luz de día: el ciclo solar la apaga de noche vía userData.dia)
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance = diffuseColor.rgb*0.06*emissive.r;');
  };
  m.emissive.set(0xffffff); m.userData.dia = 1;
  return m;
}

const Y = new THREE.Vector3(0, 1, 0);

function esqueleto(r, tipo) {
  const segs = [], puntas = [];
  const P = tipo === 'jacaranda'
    ? { tronco: 2.4 + r() * 0.6, rad: 0.2, ang: [0.72, 0.95], k: 0.74, niveles: 4, arriba: 0.05 }
    : tipo === 'calle'
      ? { tronco: 2.6 + r() * 0.5, rad: 0.15, ang: [0.45, 0.7], k: 0.7, niveles: 4, arriba: 0.2 }
      : { tronco: 3.0 + r() * 0.8, rad: 0.24, ang: [0.5, 0.75], k: 0.72, niveles: 4, arriba: 0.16 };
  function rama(a, dir, len, rad, nivel) {
    const b = a.clone().addScaledVector(dir, len);
    segs.push({ a, b, r0: rad, r1: rad * 0.68 });
    if (nivel === 0) { puntas.push(b); return; }
    if (nivel <= 1) puntas.push(a.clone().lerp(b, 0.6));
    const hijos = nivel === P.niveles ? 3 + (r() < 0.5 ? 1 : 0) : 2 + (r() < 0.6 ? 1 : 0);
    const perp = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? Y : new THREE.Vector3(1, 0, 0)).normalize();
    const az0 = r() * 6.28;
    for (let k = 0; k < hijos; k++) {
      const p = perp.clone().applyAxisAngle(dir, az0 + k / hijos * 6.28 + (r() - 0.5) * 0.7);
      const nd = dir.clone().applyAxisAngle(p, P.ang[0] + r() * (P.ang[1] - P.ang[0]));
      nd.y += P.arriba; nd.normalize();
      rama(b, nd, len * (P.k + (r() - 0.5) * 0.12), rad * 0.62, nivel - 1);
    }
  }
  const d0 = new THREE.Vector3((r() - 0.5) * 0.15, 1, (r() - 0.5) * 0.15).normalize();
  rama(new THREE.Vector3(), d0, P.tronco, P.rad, P.niveles);
  return { segs, puntas };
}

function geoRamas(segs, x, z) {
  const gs = [];
  for (const s of segs) {
    const d = s.b.clone().sub(s.a), L = d.length();
    const g = new THREE.CylinderGeometry(s.r1, s.r0, L * 1.04, s.r0 > 0.12 ? 7 : s.r0 > 0.05 ? 5 : 3, 1, true); // ramitas de 3 lados: van dentro de la copa
    g.translate(0, L / 2, 0);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()));
    g.translate(s.a.x + x, s.a.y, s.a.z + z);
    gs.push(g);
  }
  return mergeGeometries(gs);
}

// tarjetas de follaje: normales esféricas desde el centro de copa y oscurecidas hacia dentro
class Tarjetas {
  constructor() { this.p = []; this.n = []; this.uv = []; this.c = []; this.v = []; this.i = []; }
  copa(r, puntas, x, z, o) {
    const cen = new THREE.Vector3(); for (const p of puntas) cen.add(p); cen.divideScalar(puntas.length);
    let R = 0; for (const p of puntas) R = Math.max(R, p.distanceTo(cen));
    const U = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3(), c = new THREE.Vector3();
    for (const t of puntas) for (let k = 0; k < o.porPunta; k++) {
      c.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize().multiplyScalar(Math.cbrt(r()) * o.radio).add(t);
      const s = o.tam[0] + r() * (o.tam[1] - o.tam[0]);
      N.set(r() * 2 - 1, r() * 2 - 1, r() * 2 - 1).normalize();
      U.crossVectors(N, Y).normalize(); if (U.lengthSq() < 0.01) U.set(1, 0, 0);
      V.crossVectors(N, U);
      const nr = c.clone().sub(cen); const dn = nr.length() / (R + o.radio); nr.normalize(); nr.y += 0.35; nr.normalize();
      const osc = 0.42 + 0.58 * Math.min(1, dn * 1.1);
      const tono = o.tono(r);
      const b = this.p.length / 3;
      for (const [a, bb, u, vv] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]]) {
        this.p.push(c.x + (U.x * a + V.x * bb) * s / 2 + x, c.y + (U.y * a + V.y * bb) * s / 2, c.z + (U.z * a + V.z * bb) * s / 2 + z);
        this.n.push(nr.x, nr.y, nr.z); this.uv.push(u, vv);
        this.c.push(tono[0] * osc, tono[1] * osc, tono[2] * osc);
        this.v.push(Math.min(1, Math.max(0, (c.y - 1.5) / 6)) * (0.6 + r() * 0.4));
      }
      this.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    return { cen: cen.clone().add(new THREE.Vector3(x, 0, z)), R };
  }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aViento', new THREE.Float32BufferAttribute(this.v, 1));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  }
}

export function arboles(lista, U) {
  // lista: [{x, z, tipo: 'fresno'|'jacaranda'|'calle'}]
  const grupo = new THREE.Group(), copas = [];
  const mCorteza = new THREE.MeshStandardMaterial({ map: tex(corteza()), color: 0xb7a99a, roughness: 0.95 });
  mCorteza.map.repeat.set(2, 3);
  const tex1 = tex(hojasFresno()), tex2 = tex(floresJacaranda());
  const verde = (r) => { const v = r(); return [0.75 + v * 0.3, 0.85 + v * 0.25, 0.6 + v * 0.2]; };
  const lila = (r) => { const v = r(); return [0.9 + v * 0.15, 0.88 + v * 0.15, 0.95 + v * 0.1]; };
  // por celdas de 32 m: cada celda es su propia malla y el renderer recorta las que quedan fuera de cuadro
  const celdas = new Map(), L = 32;
  lista.forEach((a, i) => {
    const r = azar(1000 + i * 17);
    const { segs, puntas } = esqueleto(r, a.tipo);
    const key = Math.floor(a.x / L) + ',' + Math.floor(a.z / L);
    const cel = celdas.get(key) || celdas.set(key, { tv: new Tarjetas(), tl: new Tarjetas(), ramas: [] }).get(key);
    cel.ramas.push(geoRamas(segs, a.x, a.z));
    const t = a.tipo === 'jacaranda' ? cel.tl : cel.tv;
    const o = a.tipo === 'jacaranda' ? { porPunta: 22, radio: 0.95, tam: [0.7, 1.15], tono: lila }
      : { porPunta: a.tipo === 'calle' ? 16 : 20, radio: 1.0, tam: [0.75, 1.2], tono: verde };
    const cp = t.copa(r, puntas, a.x, a.z, o);
    copas.push({ x: cp.cen.x, y: cp.cen.y, z: cp.cen.z, r: cp.R * 0.85 + 0.5, tronco: { x: a.x, z: a.z, r: 0.35 } });
  });
  const mFol = [materialFollaje(tex1, U), materialFollaje(tex2, U)];
  for (const { tv, tl, ramas } of celdas.values()) {
    const mr = new THREE.Mesh(mergeGeometries(ramas), mCorteza); mr.castShadow = mr.receiveShadow = true; grupo.add(mr);
    [tv, tl].forEach((t, k) => {
      if (!t.p.length) return;
      const m = new THREE.Mesh(t.geo(), mFol[k]); m.castShadow = true; m.receiveShadow = true; grupo.add(m);
    });
  }
  return { grupo, copas };
}

export function arbustos(lista, U) {
  // lista: [{x, y, z, r}]
  const t = new Tarjetas();
  lista.forEach((a, i) => {
    const r = azar(5000 + i * 7), n = Math.round(4 + a.r * 4), pts = []; // ~40 tarjetas por arbusto
    for (let k = 0; k < n; k++) pts.push(new THREE.Vector3((r() - 0.5) * a.r * 1.4, a.y + 0.2 + r() * a.r * 0.8, (r() - 0.5) * a.r * 1.4));
    t.copa(r, pts, a.x, a.z, { porPunta: 5, radio: a.r * 0.45, tam: [0.4, 0.68], tono: (r) => { const v = r(); return [0.8 + v * 0.2, 0.9 + v * 0.2, 0.75 + v * 0.2]; } });
  });
  const m = new THREE.Mesh(t.geo(), materialFollaje(tex(hojasArbusto()), U));
  m.castShadow = false; m.receiveShadow = true; return m; // arbustos: sin sombra arrojada (costo)
}

export function agaves(lista) {
  const gs = [];
  lista.forEach((a, i) => {
    const r = azar(7000 + i), n = 22;
    for (let k = 0; k < n; k++) {
      const L = (0.7 + r() * 0.5) * (a.s || 1), g = new THREE.ConeGeometry(0.075 * (a.s || 1), L, 5, 1);
      g.scale(1, 1, 0.35); g.translate(0, L / 2, 0);
      const inc = 0.25 + (k / n) * 1.0 + r() * 0.2;
      g.rotateX(inc); g.rotateY(k * 2.399 + r() * 0.3);
      g.translate(a.x, a.y || 0, a.z); gs.push(g);
    }
  });
  const m = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshStandardMaterial({ color: 0x6b8f86, roughness: 0.55 }));
  m.castShadow = true; m.receiveShadow = true; return m;
}

// pasto: hojas instanciadas; viento en espacio mundo, base oscura, punta clara
export function pasto(zonas, total, U, valido) {
  const g = new THREE.BufferGeometry(), P = [], N = [], UV = [], seg = 4;
  for (let i = 0; i <= seg; i++) {
    const h = i / seg, w = 0.5 * Math.pow(1 - h, 0.8);
    if (i < seg) { P.push(-w, h, 0, w, h, 0); UV.push(0, h, 1, h); N.push(0, 0.8, 0.6, 0, 0.8, 0.6); }
    else { P.push(0, 1, 0); UV.push(0.5, 1); N.push(0, 0.8, 0.6); }
  }
  const I = []; for (let i = 0; i < seg - 1; i++) { const a = i * 2; I.push(a, a + 1, a + 3, a, a + 3, a + 2); }
  I.push((seg - 1) * 2, (seg - 1) * 2 + 1, seg * 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setIndex(I);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.9, side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = U.t;
    s.vertexShader = 'uniform float uT; varying float vH;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vH = uv.y;
      vec3 ip = instanceMatrix[3].xyz;
      float ola = sin(uT*1.6 - ip.x*0.22 - ip.z*0.09)*0.5 + 0.5;
      float w = 0.18 + 0.32*ola + 0.08*sin(uT*5.3 + ip.x*3.1 + ip.z*2.3);
      vec3 vW = vec3(0.9, 0., 0.35)*w;
      vec3 s2 = vec3(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz), dot(instanceMatrix[2].xyz, instanceMatrix[2].xyz));
      transformed += (transpose(mat3(instanceMatrix))*vW)/s2*uv.y*uv.y*0.55;
      transformed.y -= uv.y*uv.y*w*0.12;`);
    s.fragmentShader = 'varying float vH;\n' + s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      diffuseColor.rgb *= mix(0.28, 1.05, vH);
      diffuseColor.rgb += vec3(0.05, 0.045, 0.0)*vH*vH;`);
    dobleCaraSuave(s);
  };
  const im = new THREE.InstancedMesh(g, m, total);
  const r = azar(4242), M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
  const area = typeof zonas === 'function' ? 1 : zonas.reduce((s, z) => s + (z[1] - z[0]) * (z[3] - z[2]), 0); // zonas: lista de rectángulos o muestreador (r) => [x, z]
  // ruido de valor suave: manchas de color (≈4 m) y macollos (≈1.3 m)
  const hs = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
  const ruido = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return (hs(i, j) * (1 - u) + hs(i + 1, j) * u) * (1 - v) + (hs(i, j + 1) * (1 - u) + hs(i + 1, j + 1) * u) * v;
  };
  const C_VERDE = [[0.20, 0.40, 0.11], [0.30, 0.45, 0.12], [0.17, 0.36, 0.16]], C_SECO = [0.60, 0.53, 0.30];
  let k = 0, intentos = 0;
  while (k < total && intentos < total * 6) {
    intentos++;
    let x, y;
    if (typeof zonas === 'function') [x, y] = zonas(r);
    else {
      let t = r() * area, z = zonas[0];
      for (const zz of zonas) { const a = (zz[1] - zz[0]) * (zz[3] - zz[2]); if (t < a) { z = zz; break; } t -= a; }
      x = z[0] + r() * (z[1] - z[0]); y = z[2] + r() * (z[3] - z[2]);
    }
    if (valido && !valido(x, y)) continue;
    const mancha = ruido(x / 4.2, y / 4.2), mac = ruido(x / 1.3 + 40, y / 1.3 - 17);
    // macollo alto sólo donde el ruido sube; el resto es cubresuelo bajo
    const alto = mac > 0.68 && r() < 0.85;
    if (!alto && r() < 0.18 * (1 - mancha)) continue; // claros con menos densidad
    const h = alto ? 0.32 + (mac - 0.68) * 1.4 + r() * 0.18 : 0.07 + r() * 0.12 + mancha * 0.07;
    const inc = alto ? 0.55 : 0.35;
    e.set((r() - 0.5) * inc, r() * 6.28, (r() - 0.5) * inc); q.setFromEuler(e);
    const w = alto ? 0.035 + r() * 0.025 : 0.05 + r() * 0.05;
    p.set(x, 0, y);
    M.compose(p, q, sc.set(w, h, h)); im.setMatrixAt(k, M);
    const v = r(), a = C_VERDE[Math.min(2, Math.floor(mancha * 3))], seco = r() < (alto ? 0.35 : 0.1) + 0.15 * (1 - mancha);
    const c = seco ? C_SECO : a, k2 = 0.85 + v * 0.3;
    col.setRGB(c[0] * k2, c[1] * k2, c[2] * k2);
    col.convertSRGBToLinear(); im.setColorAt(k, col);
    k++;
  }
  im.count = k;
  return parcelas(im, 16, [[0, 1], [22, 0.5], [55, 0]]);
}

// reparte un InstancedMesh en parcelas de L m, cada una un THREE.LOD (el renderer la actualiza solo):
// niveles [distancia, fracción de briznas]; las instancias van barajadas, así la mitad es una muestra pareja.
// Recorte por frustum de cada parcela. (antes: 140 k briznas dibujadas siempre, ~1 M triángulos)
function parcelas(im, L, niveles) {
  const grupo = new THREE.Group(), cel = new Map(), M = new THREE.Matrix4(), p = new THREE.Vector3(), c = new THREE.Color();
  for (let i = 0; i < im.count; i++) {
    im.getMatrixAt(i, M); p.setFromMatrixPosition(M);
    const key = Math.floor(p.x / L) + ',' + Math.floor(p.z / L);
    (cel.get(key) || cel.set(key, []).get(key)).push(i);
  }
  const r = azar(77);
  for (const [key, ids] of cel) {
    for (let i = ids.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [ids[i], ids[j]] = [ids[j], ids[i]]; }
    const [cx, cz] = key.split(',').map((v) => (+v + 0.5) * L), lod = new THREE.LOD(); lod.position.set(cx, 0, cz);
    const base = new THREE.InstancedMesh(im.geometry, im.material, ids.length), T = new THREE.Matrix4().makeTranslation(-cx, 0, -cz);
    ids.forEach((id, k) => { im.getMatrixAt(id, M); base.setMatrixAt(k, M.premultiply(T)); im.getColorAt(id, c); base.setColorAt(k, c); });
    base.computeBoundingSphere();
    for (const [d, f] of niveles) {
      let o;
      if (f <= 0) o = new THREE.Object3D();
      else {
        o = f >= 1 ? base : new THREE.InstancedMesh(im.geometry, im.material, ids.length);
        if (o !== base) { o.instanceMatrix = base.instanceMatrix; o.instanceColor = base.instanceColor; o.boundingSphere = base.boundingSphere; }
        o.count = Math.max(1, Math.round(ids.length * f)); o.receiveShadow = true;
      }
      lod.addLevel(o, d);
    }
    grupo.add(lod);
  }
  im.material.userData.cvBarato = true; // luz de cielo de 4 rumbos: pasto denso y bajo
  im.dispose();
  return grupo;
}
