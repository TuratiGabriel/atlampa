// Interiores como NIVELES que se cargan aparte (Gabriel, 2026-12-07): al cruzar el umbral sale una pantalla de carga
// sin texto (glifo del espacio + anillo), se carga el BIM de esa zona (proyecto.cargaZonaBIM) con su piso, columnas,
// luz interior y lo que se quede dentro (puestos, huertos…), se ocultan el exterior y la ciudad, y por las aberturas
// se ve un cubemap del exterior tomado en el umbral (técnica clásica de interiores). Al salir se restaura el exterior.
// La colisión es la misma (colision.js, coordenadas del mundo), así que se camina igual dentro y fuera.
import * as THREE from 'three';
import { cargaZonaBIM, mascaraBIM, aX, aZ, aU, aV } from './proyecto.js';
import { glifo } from './hud.js';
import { enMarco } from './cuadro.js';
import { crearDepa } from './depa.js';

const MIN_CARGA = 1.1; // s: que la pantalla de carga se alcance a leer

// pantalla de carga: negro, glifo del espacio y anillo que gira (sin texto)
function pantalla() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;inset:0;display:grid;place-items:center;background:#07090a;z-index:15;opacity:0;transition:opacity .35s ease;pointer-events:none';
  const c = document.createElement('canvas'); c.width = c.height = 220; c.style.cssText = 'width:110px;height:110px';
  d.appendChild(c); enMarco(d);
  let id = null, t0 = 0;
  const dibuja = (gl) => {
    const g = c.getContext('2d'), t = (performance.now() - t0) / 1000;
    g.clearRect(0, 0, 220, 220);
    g.strokeStyle = 'rgba(240,182,42,0.2)'; g.lineWidth = 6; g.beginPath(); g.arc(110, 110, 96, 0, 6.283); g.stroke();
    g.strokeStyle = '#f0b62a'; g.lineCap = 'round'; g.beginPath(); g.arc(110, 110, 96, t * 4, t * 4 + 1.6); g.stroke();
    g.save(); g.translate(110, 110); g.scale(48, 48); g.fillStyle = g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 0.12; g.lineCap = 'round'; g.lineJoin = 'round';
    glifo(g, gl); g.restore();
  };
  return {
    abre(gl) { t0 = performance.now(); d.style.opacity = '1'; const ciclo = () => { dibuja(gl); id = requestAnimationFrame(ciclo); }; ciclo(); },
    cierra() { d.style.opacity = '0'; setTimeout(() => { cancelAnimationFrame(id); }, 400); },
  };
}

const enRect = (u, v, r, m = 0) => u > r.u0 - m && u < r.u1 + m && v > r.v0 - m && v < r.v1 + m;

export function crearInteriores({ esc, motor, cam, ctl, mundo, G, conservar }) {
  const P = pantalla(), M = mundo.M;
  const A0 = G.ANILLO, enCorte = (u, v, m = 0) => Math.hypot(u - A0.u, v - A0.v) < G.CORTE + m;

  // ---- catálogo de interiores
  const NIVELES = [
    { // mercado: planta baja de la nave sur (puestos y huertos), sin la plaza que le cortó el aro
      id: 'mercado', glifo: 'comer', rect: { u0: 507, u1: 556, v0: 327, v1: 392 }, y1: 5,
      dentro: (u, v, y, m) => enRect(u, v, NIVELES[0].rect, m) && !enCorte(u, v, -m) && y < NIVELES[0].y1 + m,
      bim: (u, v, z, prog, cat) => prog === 'comercio' && enRect(u, v, NIVELES[0].rect, 0.5) && z < 14 && !(cat === 'floors' && z < 0.3), // el piso lo pone piso()
      luz: [0xffe2b8, 0x8a7a66, 1.2],
    },
    { // oficina: último piso de la nave industrial (losa 6.3), se llega por el núcleo «Industria»
      id: 'oficina', glifo: 'oficinista', rect: { u0: 447.6, u1: 489.5, v0: 342.4, v1: 385.6 },
      dentro: (u, v, y, m) => enRect(u, v, NIVELES[1].rect, m) && y > 5.4 - m && y < 9.5 + m,
      bim: (u, v, z, prog) => prog === 'industria' && z > 5 && z < 13,
      luz: [0xeef3ff, 0x6d6a66, 1.3], sinPiso: true,
    },
    { // arte y cultura: planta baja de los pabellones (anillo r0–r1 del aro en los ángulos de AtlampaGeo.CULTURA)
      id: 'cultura', glifo: 'cultura', rect: null, sinPiso: true,
      // dentro = sobre la losa de planta baja de cultura (máscara del BIM); histéresis: al salir se exige 1 m fuera
      dentro: (u, v, y, m) => !!PB && y < 2.6 + m && (m > 0 ? [[0, 0], [m, 0], [-m, 0], [0, m], [0, -m]].some(([a, b]) => PB.tiene(u + a, v + b)) : PB.tiene(u, v) && PB.tiene(u - m, v) && PB.tiene(u + m, v) && PB.tiene(u, v - m) && PB.tiene(u, v + m)),
      bim: (u, v, z, prog) => prog === 'cultura' && z < 4.4,
      luz: [0xfff1dc, 0x8a7f72, 2.0],
    },
  ];
  NIVELES.push(crearDepa({ col: mundo.col })); // vivienda tipo (depa.js)
  let PB = null; mascaraBIM('cultura', 'floors', 0.6).then((k) => { PB = k; });
  function enCulturaUV(u, v, m) {
    const C = G.CULTURA, r = Math.hypot(u - A0.u, v - A0.v); if (r < C.r0 - m || r > C.r1 + m) return false;
    const a = (Math.atan2(v - A0.v, u - A0.u) * 180 / Math.PI + 360) % 360, ma = m / r * 180 / Math.PI;
    return C.pabellones.some(([a0, a1]) => a >= a0 - ma && a <= a1 + ma);
  }

  let actual = null, ocupado = false, grupo = null, fondo = null, vis = null;

  function piso(r) { // losa de concreto pulido bajo toda la nave (el suelo del exterior se oculta)
    const g = new THREE.PlaneGeometry(r.u1 - r.u0, r.v1 - r.v0).rotateX(-Math.PI / 2);
    g.translate(aX((r.u0 + r.u1) / 2), 0.151, aZ((r.v0 + r.v1) / 2));
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x8a857c, roughness: 0.32, metalness: 0 })); m.receiveShadow = true; return m; // concreto pulido (SUPUESTO de acabado)
  }
  function columnas(r) { // columnas del aro y de la vivienda que caen dentro de la zona
    const gs = [];
    for (const [u, v] of G.COLUMNAS) if (enRect(u, v, r) && !G.enEdificio(u, v)) gs.push(new THREE.CylinderGeometry(0.4, 0.4, A0.z - A0.canto, 16).translate(aX(u), (A0.z - A0.canto) / 2 + 0.15, aZ(v)));
    for (const [u, v, h] of G.PAI.columnas) if (enRect(u, v, r)) gs.push(new THREE.BoxGeometry(0.35, h, 0.35).translate(aX(u), h / 2 + 0.15, aZ(v)));
    if (!gs.length) return null;
    const ms = new THREE.Group(); for (const g of gs) { const m = new THREE.Mesh(g, M.blanco); m.castShadow = m.receiveShadow = true; ms.add(m); }
    return ms;
  }

  async function entra(N) {
    ocupado = true; ctl.congelado = true;
    P.abre(N.glifo);
    const t0 = performance.now();
    await new Promise((r) => setTimeout(r, 380)); // que la pantalla tape antes de trabajar
    // fondo: el exterior visto desde el umbral, en HDR para que el posproceso lo trate igual
    const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    if (N.prepara) await N.prepara();
    const cc = new THREE.CubeCamera(0.5, 2500, rt); cc.position.copy(N.vista || cam.position); esc.add(cc); cc.update(motor.r, esc); esc.remove(cc);
    fondo = rt;
    // el nivel: BIM de la zona + piso + columnas + luz interior
    grupo = new THREE.Group(); grupo.name = 'interior:' + N.id;
    const bim = await cargaZonaBIM(M, N.bim); grupo.add(bim);
    if (N.extra) N.extra(grupo, rt.texture, bim);
    if (!N.sinPiso) { grupo.add(piso(N.rect)); const cs = columnas(N.rect); cs && grupo.add(cs); }
    grupo.add(new THREE.HemisphereLight(N.luz[0], N.luz[1], N.luz[2]));
    // fuera: todo lo del exterior salvo luces del sol y lo que vive dentro de este interior
    vis = esc.children.map((o) => [o, o.visible]);
    for (const o of esc.children) if (!o.isLight && !conservar(o, N.id)) o.visible = false;
    esc.add(grupo); esc.background = rt.texture; esc.backgroundIntensity = 1;
    const falta = MIN_CARGA * 1000 - (performance.now() - t0); if (falta > 0) await new Promise((r) => setTimeout(r, falta));
    actual = N; P.cierra(); ctl.congelado = false; ocupado = false;
  }

  async function sale() {
    ocupado = true; ctl.congelado = true;
    P.abre(actual.glifo); await new Promise((r) => setTimeout(r, 380));
    esc.remove(grupo); grupo.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); grupo = null;
    for (const [o, v] of vis) o.visible = v; vis = null;
    esc.background = null; fondo && fondo.dispose(); fondo = null;
    await new Promise((r) => setTimeout(r, 500));
    actual = null; P.cierra(); ctl.congelado = false; ocupado = false;
  }

  // cada cuadro: ¿cruzó un umbral? (histéresis de 0.6 m para no parpadear en la línea)
  function actualiza() {
    if (ocupado) return;
    const u = aU(ctl.x), v = aV(ctl.z), y = ctl.y;
    if (actual) { if (!actual.dentro(u, v, y, 0.6)) sale(); return; }
    for (const N of NIVELES) if (N.dentro(u, v, y, -0.6)) { entra(N); return; }
  }
  return { actualiza, get actual() { return actual && actual.id; }, NIVELES };
}
