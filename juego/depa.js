// Vivienda tipo (Gabriel, 2026-12-07): depa de 88 m² con sala de ventanas A1 de piso a techo, recámara principal y
// baño con ventilación natural (E6). Elegido de los datos de ventanas v7 (atlampa-ventanas.js): DEPA_258_modulo88Aladosol
// (4 A1, 3 H1, 3 E6), nivel 6 (losa ≈ 27.3), sobre 4 módulos 88m2 de atlampa-modulos.js en 2 × 2 junto al núcleo N3.
// Los muros de Revit tapan las ventanas (ATLAMPA_VENTANAS.calce): en cada ventana va un «portal» al ras de la cara
// interior del muro que muestra el exterior real (cubemap tomado afuera de la sala). Mobiliario: SUPUESTO por ventanas
// (sala frente a las A1, cama de la recámara principal junto a una H1), sin planta de locales en los datos.
import * as THREE from 'three';
import { aX, aZ, aU, aV } from './proyecto.js';

const DEPA = 'DEPA_258_modulo88Aladosol';
const CAJAS = [[497.4, 475.8], [498.1, 479.8], [502.8, 474.9], [503.5, 478.8]]; // centros u,v de sus módulos
const A = 5.5, B = 4.0, GIRO = -10 * Math.PI / 180; // módulo a × b girado (atlampa-modulos.js)
const ex = [Math.cos(GIRO), Math.sin(GIRO)], ey = [-Math.sin(GIRO), Math.cos(GIRO)];
const enCaja = (u, v, m = 0) => CAJAS.some(([cu, cv]) => { const du = u - cu, dv = v - cv, a = du * ex[0] + dv * ex[1], b = du * ey[0] + dv * ey[1]; return Math.abs(a) < A / 2 + m && Math.abs(b) < B / 2 + m; });

function cargaScript(src) {
  return new Promise((ok, mal) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = mal; document.head.appendChild(s); });
}

export function crearDepa({ col }) {
  const cu = CAJAS.reduce((a, c) => a + c[0] / 4, 0), cv = CAJAS.reduce((a, c) => a + c[1] / 4, 0);
  const L = col.pisoBajo(aX(cu), aZ(cv), 29); // losa del nivel 6 (coordenada y del juego)
  let ventanas = null, vista = null;

  async function prepara() { // ventanas de este depa (se cargan aparte, sólo al entrar)
    if (!window.ATLAMPA_VENTANAS) await cargaScript('../atlampa-ventanas.js');
    const V = window.ATLAMPA_VENTANAS, k = V.depas.indexOf(DEPA), O = V.origen, desp = V.desplazaRevit;
    ventanas = V.ventanas.filter((v) => v[2] === k).map((v) => {
      const t = V.tipos[v[0]];
      // base(): x hacia adentro (i), y lateral (l), z arriba; +0.15 = el BIM del juego va sobre la banqueta
      const o = [v[3] - v[6] * desp + O[0], v[4] - v[7] * desp + O[1], v[5] + O[2]];
      return { tipo: t.nombre, w: t.w, h: t.h, o, i: [v[6], v[7]], l: [v[8], v[9]] };
    });
    const sala = ventanas.filter((w) => w.tipo === 'A1');
    const c = sala.reduce((a, w) => [a[0] + (w.o[0] + w.l[0] * w.w / 2) / sala.length, a[1] + (w.o[1] + w.l[1] * w.w / 2) / sala.length], [0, 0]);
    vista = new THREE.Vector3(aX(c[0] - sala[0].i[0] * 1.6), L + 1.5, aZ(c[1] - sala[0].i[1] * 1.6)); // 1.6 m afuera de la sala
  }

  // portal: el exterior visto en la dirección de la mirada (sin reflejo), en HDR como el fondo
  const portal = (tex) => new THREE.ShaderMaterial({
    uniforms: { tCube: { value: tex } },
    vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform samplerCube tCube; varying vec3 vW; void main(){ vec3 d = normalize(vW - cameraPosition); gl_FragColor = vec4(textureCube(tCube, d).rgb, 1.); }',
    side: THREE.DoubleSide,
  });

  function extra(grupo, tex, bim) {
    const ray = new THREE.Raycaster(), mallas = []; bim.traverse((o) => o.isMesh && mallas.push(o));
    const mp = portal(tex), marco = new THREE.MeshStandardMaterial({ color: 0x3c3c3c, roughness: 0.5, metalness: 0.4 });
    for (const w of ventanas) {
      // centro del vano, y cara interior del muro: rayo desde 1.2 m adentro hacia afuera
      const cu2 = w.o[0] + w.l[0] * w.w / 2, cv2 = w.o[1] + w.l[1] * w.w / 2, cz = w.o[2] + w.h / 2 + 0.15;
      const den = new THREE.Vector3(aX(cu2 + w.i[0] * 1.2), cz, aZ(cv2 + w.i[1] * 1.2)), haciaFuera = new THREE.Vector3(-w.i[0], 0, w.i[1]).normalize();
      ray.set(den, haciaFuera); ray.far = 1.6; const hit = ray.intersectObjects(mallas, false)[0];
      const prof = hit ? 1.2 - hit.distance - 0.012 : 0.3; // distancia desde el paño exterior a la cara interior
      const g = new THREE.PlaneGeometry(w.w - 0.1, w.h - 0.1), m = new THREE.Mesh(g, mp);
      m.position.set(aX(cu2 + w.i[0] * prof), cz, aZ(cv2 + w.i[1] * prof));
      m.lookAt(m.position.clone().add(new THREE.Vector3(w.i[0], 0, -w.i[1]))); grupo.add(m);
      // marco: cuatro listones de 5 cm
      const fr = new THREE.Group(), e = 0.05;
      for (const [sx, sy, px, py] of [[w.w, e, 0, (w.h - e) / 2], [w.w, e, 0, -(w.h - e) / 2], [e, w.h, (w.w - e) / 2, 0], [e, w.h, -(w.w - e) / 2, 0]]) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, 0.04), marco); b.position.set(px, py, 0.02); fr.add(b);
      }
      fr.position.copy(m.position); fr.quaternion.copy(m.quaternion); grupo.add(fr);
    }
    // ---- mobiliario (SUPUESTO de acomodo)
    const tela = new THREE.MeshStandardMaterial({ color: 0x6f7a6c, roughness: 0.95 }), madera = new THREE.MeshStandardMaterial({ color: 0x9a7350, roughness: 0.6 });
    const blanco = new THREE.MeshStandardMaterial({ color: 0xece8e0, roughness: 0.9 }), tapete = new THREE.MeshStandardMaterial({ color: 0xb9a183, roughness: 1 });
    const caja = (w, h, d, mat, x, y, z, g) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x, y, z); b.castShadow = b.receiveShadow = true; g.add(b); return b; };
    const pieza = (w0, avance, lado = 0) => { // grupo orientado: +z mira hacia la ventana w0, a «avance» m adentro
      const g = new THREE.Group(), cu3 = w0.o[0] + w0.l[0] * (w0.w / 2 + lado) + w0.i[0] * avance, cv3 = w0.o[1] + w0.l[1] * (w0.w / 2 + lado) + w0.i[1] * avance;
      g.position.set(aX(cu3), L, aZ(cv3)); g.lookAt(g.position.clone().add(new THREE.Vector3(-w0.i[0], 0, w0.i[1]))); grupo.add(g); return g;
    };
    const A1s = ventanas.filter((w) => w.tipo === 'A1'), H1 = ventanas.find((w) => w.tipo === 'H1');
    if (A1s.length) { // sala: tapete, sillón mirando a las A1, mesa de centro
      const s = pieza(A1s[Math.floor(A1s.length / 2)], 2.8);
      caja(2.6, 0.01, 1.8, tapete, 0, 0.005, 0.9, s);
      caja(2.2, 0.42, 0.9, tela, 0, 0.21, 0, s); caja(2.2, 0.45, 0.2, tela, 0, 0.6, -0.35, s); caja(0.2, 0.25, 0.9, tela, 1.0, 0.55, 0, s); caja(0.2, 0.25, 0.9, tela, -1.0, 0.55, 0, s);
      caja(1.0, 0.38, 0.55, madera, 0, 0.19, 1.05, s);
      const luz = new THREE.PointLight(0xffd9a8, 8, 9, 2); luz.position.set(0, 2.3, 0.6); s.add(luz);
    }
    if (H1) { // recámara principal: cama matrimonial con la cabecera hacia adentro, buroes
      const r = pieza(H1, 2.0);
      caja(1.6, 0.3, 2.0, madera, 0, 0.15, 0, r); caja(1.52, 0.22, 1.95, blanco, 0, 0.41, 0, r); caja(1.6, 1.0, 0.08, madera, 0, 0.5, -1.04, r);
      caja(0.6, 0.12, 0.35, blanco, -0.4, 0.58, -0.8, r); caja(0.6, 0.12, 0.35, blanco, 0.4, 0.58, -0.8, r);
      caja(0.45, 0.5, 0.4, madera, -1.1, 0.25, -0.8, r); caja(0.45, 0.5, 0.4, madera, 1.1, 0.25, -0.8, r);
      const luz = new THREE.PointLight(0xffd2a0, 4, 6, 2); luz.position.set(0, 2.2, 0); r.add(luz);
    }
  }

  return {
    id: 'vivienda', glifo: 'residente', rect: null, sinPiso: true,
    // m < 0 al entrar: estricto sobre la UNIÓN de módulos (encoger cada caja abriría huecos en las juntas);
    // +0.1 porque los módulos no embonan exacto (paso 4.06 vs b 4.0)
    dentro: (u, v, y, m) => (m >= 0 ? enCaja(u, v, m) : [[0, 0], [-m, 0], [m, 0], [0, -m], [0, m]].every(([a, b]) => enCaja(u + a, v + b, 0.1))) && y > L - 1 && y < L + 2.6 + Math.max(m, 0),
    bim: (u, v, z, prog) => prog === 'vivienda' && enCaja(u, v, 0.5) && z > L - 0.15 - 0.8 && z < L - 0.15 + 3.0,
    luz: [0xfff1e0, 0x7b6f62, 0.9],
    prepara, extra, get vista() { return vista; }, L,
  };
}
