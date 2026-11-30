/* ============================================================
   ATLAMPA — extras del motor 3D (fase 2)
   Contexto urbano, postes de luz, flujos (flechas y carros)
   y rótulos de calles. Interfaz: ver «extras» en atlampa-3d.js.

   Todo lo estático va fusionado (una malla / unas LineSegments por tipo);
   los carros son UNA InstancedMesh y sólo se mueven sus matrices.
   Contenido: el que tenía el motor SVG (ya retirado); el método, otro.
   ============================================================ */
export function crea(api) {
  const { THREE, G, W, rect, Malla, Lineas, tapa, prisma, pieza, pon, ponLineas, material, raizG, trabajo, capas, pide, aplicaEstilo, ESTILOS, GENERAL, mallaAtlas, matArbol, ARBOLES_TEX } = api;
  const D = G.D, { PB, GU, GF, S, HE, CEN, ESPUELA } = G;
  const pares = (a, desde) => { const r = []; for (let i = desde || 0; i < a.length; i += 2) r.push([a[i], a[i + 1]]); return r; };

  /* ---------- Estilos: papeles y líneas nuevos ----------
     El contexto es referencia: contorno tenue, rayado casi nulo. */
  Object.assign(ESTILOS.rayado.papel, {
    contexto: { tono: 0.035, paso: 3.2, arista: 0.3 },
    ctxsuelo: { tono: 0.1, paso: 3, arista: 0.12 },
    carro: { tono: 0.3, paso: 2.2, arista: 0 }
  });
  Object.assign(ESTILOS.plano.papel, {
    contexto: { gris: 0.035, arista: 0.26 },
    ctxsuelo: { gris: 0.03, arista: 0.1 },
    carro: { gris: 0.14, arista: 0 }
  });
  Object.assign(ESTILOS.clay.papel, {
    contexto: { modo: 1, gris: 0.82, arista: 0.18 },
    ctxsuelo: { modo: 1, gris: 0.5, grano: 0.012, arista: 0.1 },
    carro: { modo: 1, gris: 0.72, arista: 0.14 }
  });
  Object.assign(ESTILOS.rayado.lineas, { guarnicion: 0.5, cebra: 0.42, marca: 0.35, ctxresalta: 0.9, ctxcalle: 0.22, ctxavenida: 0.32, ctxtren: 0.3, flecha: 0.5, poste: 0.5 });
  Object.assign(ESTILOS.plano.lineas, { guarnicion: 0.45, cebra: 0.38, marca: 0.32, ctxresalta: 0.85, ctxcalle: 0.2, ctxavenida: 0.3, ctxtren: 0.28, flecha: 0.45, poste: 0.45 });
  Object.assign(ESTILOS.clay.lineas, { guarnicion: 0.42, cebra: 0.36, marca: 0.3, ctxresalta: 0.72, ctxcalle: 0.2, ctxavenida: 0.28, ctxtren: 0.26, flecha: 0.42, poste: 0.42 });

  /* ---------- Geometría ---------- */
  // partes de una polilínea fuera del rectángulo r (Liang-Barsky por tramo)
  function fuera(pts, r) {
    const tramos = []; let cur = [];
    const corta = () => { if (cur.length > 1) tramos.push(cur); cur = []; };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], dx = b[0] - a[0], dy = b[1] - a[1];
      let t0 = 0, t1 = 1, ok = true;
      const P = [-dx, dx, -dy, dy], Q = [a[0] - r.u0, r.u1 - a[0], a[1] - r.v0, r.v1 - a[1]];
      for (let k = 0; k < 4; k++) {
        if (P[k] === 0) { if (Q[k] < 0) ok = false; continue; }
        const t = Q[k] / P[k];
        if (P[k] < 0) { if (t > t1) ok = false; else if (t > t0) t0 = t; } else { if (t < t0) ok = false; else if (t < t1) t1 = t; }
      }
      if (!ok || t1 - t0 < 1e-9) { if (!cur.length) cur.push(a); cur.push(b); continue; }
      if (t0 > 0) { if (!cur.length) cur.push(a); cur.push([a[0] + dx * t0, a[1] + dy * t0]); }
      corta();
      if (t1 < 1) cur = [[a[0] + dx * t1, a[1] + dy * t1], b];
    }
    corta();
    return tramos;
  }
  // vías: dos rieles (a ±e del eje) y durmientes de ancho w cada paso
  function via(l, pts, z, e, w, paso) {
    let s = paso / 2;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const du = (b[0] - a[0]) / L, dv = (b[1] - a[1]) / L, nu = -dv, nv = du;
      [-e, e].forEach(o => l.seg(W(a[0] + nu * o, a[1] + nv * o, z), W(b[0] + nu * o, b[1] + nv * o, z)));
      for (; s < L; s += paso) { const u = a[0] + du * s, v = a[1] + dv * s; l.seg(W(u - nu * w, v - nv * w, z), W(u + nu * w, v + nv * w, z)); }
      s -= L;
    }
  }

  /* ===== 1. Árboles de banqueta (capa 'arboles') y postes de luz (capa 'postes') =====
     Los del escaneo caían dentro del predio con el sitio de Rhino (2026-10-09), así
     que no se dibujan donde estaban: cada uno se pasa a la banqueta de Rhino
     (anillo de 1.80 m a +0.20), al punto más cercano de la guarnición (los
     árboles a 1.0 m, de croquis y mirando a la cámara; los postes a 0.45 m, con
     el brazo hacia el arroyo). Gabriel (2026-10-11) pidió el botón de árboles de vuelta. */
  const gArb = pieza('arboles-banqueta', null, 0.3), gPos = pieza('postes-banqueta', null, 0.3);
  {
    const Z = 0.2, GUP = G.GUP, n = GUP.length;
    // el lado de la guarnición más cercano (GUP va antihorario: afuera queda a la derecha)
    const aBanqueta = a => {
      let c = null;
      for (let k = 0; k < n; k++) {
        const p = GUP[k], q = GUP[(k + 1) % n], du = q[0] - p[0], dv = q[1] - p[1], L = Math.hypot(du, dv);
        const t = Math.max(0.03, Math.min(0.97, ((a[0] - p[0]) * du + (a[1] - p[1]) * dv) / (L * L)));
        const x = p[0] + du * t, y = p[1] + dv * t, d = Math.hypot(a[0] - x, a[1] - y);
        if (!c || d < c.d) c = { d, x, y, hu: dv / L, hv: -du / L };
      }
      return c;
    };
    const po = new Lineas();
    (D.postes || []).forEach(a => {
      const { hu, hv, x, y } = aBanqueta(a), u0 = x - hu * 0.45, v0 = y - hv * 0.45, u1 = u0 + hu * 1.6, v1 = v0 + hv * 1.6;
      po.seg(W(u0, v0, Z), W(u0, v0, Z + 8));
      po.seg(W(u0 - hu * 0.5, v0 - hv * 0.5, Z + 7.6), W(u1, v1, Z + 7.6));
      po.seg(W(u1 - hv * 0.3, v1 + hu * 0.3, Z + 7.5), W(u1 + hv * 0.3, v1 - hu * 0.3, Z + 7.5));
      po.seg(W(u1, v1, Z + 7.6), W(u1, v1, Z + 7.45));
    });
    ponLineas(gPos, po, 'poste', 0xffffff, undefined, undefined, { _lod: api.LODU.detalle });   // LOD: se funde al alejarse
    // árboles: ninguno a menos de 3 m de otro (al pasarlos a la banqueta varios caen juntos)
    const ar = [];
    (D.arboles || []).forEach(a => {
      const { hu, hv, x, y } = aBanqueta(a), u = x - hu, v = y - hv;
      if (!ar.some(t => Math.hypot(t[0] - u, t[1] - v) < 3)) ar.push([u, v, a[2]]);
    });
    if (ar.length && mallaAtlas) {
      const b = mallaAtlas(ar.length, matArbol);
      ar.forEach((t, i) => {
        const p = W(t[0], t[1], Z);
        b.aPos.setXYZ(i, p[0], p[1], p[2]); b.aEsc.setXY(i, ARBOLES_TEX.ancho * t[2], ARBOLES_TEX.alto * t[2]);
        b.aTile.setX(i, Math.floor(((t[0] * 13.7 + t[1] * 7.1) % 3 + 3) % 3)); b.aVolt.setX(i, i % 2 ? 1 : -1);
      });
      gArb.add(b.malla);
    }
  }
  /* ===== 2. Flujos: carriles (los del SVG) =====
     Autos de varios tipos (atlampa-autos.js), a escala real: el motor los realza y los funde con la distancia (G.LOD).
     Cada carril se muestrea y se corta donde el auto caería en un edificio, en el predio o fuera de lo dibujado. */
  const AUT = api.AUTOS, LODU = api.LODU;
  const CARRO_SITIO = 110, CARRO_CTX = 110;   // m de calle por carro
  const cf = (GU.o + GF.o) / 2, cs = (GU.e + GF.e) / 2, cc = (GU.s + GF.s) / 2, ce = (GU.n + GF.n) / 2, VH = (HE[0] + HE[1]) / 2;
  const TRAMOS_SITIO = [
    [[[cf, S.v0], [cf, VH]], [1.8], 0, 'menor'],               // Fresno al sur de Heliotropo: doble
    [[[cf, VH], [cf, S.v1]], [0], 1, 'menor'],                 // Fresno al norte: hacia el norte
    [[[cs, S.v1], [cs, S.v0]], [0], 1, 'menor'],               // Sabino: hacia el sur
    [[[S.u0, cc], [S.u1, cc]], [1.6], 0, 'menor'],             // Clavel: doble
    [[[S.u1, ce], [S.u0, ce]], [-3.6, 0, 3.6], 1, 'mayor']     // Eulalia Guzmán: al poniente, 3 carriles
  ];
  const CARRILES = [];
  const RD = D.rect, EST_AUTOS = { m: 0, malas: 0, cortes: 0, perdidos: 0, tramos: 0 };
  const EDIFS = D.edificios.map(f => pares(f, 1));
  const ocSitio = AUT ? AUT.indiceOcupado(EDIFS, null) : null, ocCtx = AUT ? AUT.indiceOcupado(EDIFS, G.PRED) : null;
  const okSitio = (u, v) => !ocSitio(u, v);
  const okCtx = (u, v) => u > RD.u0 + 2 && u < RD.u1 - 2 && v > RD.v0 + 2 && v < RD.v1 - 2 && !ocCtx(u, v);   // sólo lo dibujado, y calle
  const cualClase = n => /^(Av|Calz|Eje|Circuito|Viaducto|Blvd|Boulevard)/i.test(n) ? 'mayor' : 'media';   // SUPUESTO: los ejes de OSM no traen clase; por el nombre
  function carril(pts, off, dir, cls, semilla, ctx) {
    AUT.armaCarriles(pts, off, dir, cls, semilla, ctx ? CARRO_CTX : CARRO_SITIO, ctx ? okCtx : okSitio, EST_AUTOS, ctx).forEach(c => CARRILES.push(c));
  }
  const MARGEN = { u0: S.u0 - 4, u1: S.u1 + 4, v0: S.v0 - 4, v1: S.v1 + 4 };
  if (AUT) {
    TRAMOS_SITIO.forEach((t, i) => t[1].forEach((o, k) => { carril(t[0], o, 1, t[3], i * 7 + k + 1, false); if (!t[2]) carril(t[0], o, -1, t[3], i * 7 + k + 4, false); }));
    if (GENERAL) (D.flujos || []).forEach((f, i) => fuera(pares(f[2]), MARGEN).forEach((t, k) => {
      const cls = cualClase(f[0]);
      if (f[1]) carril(t, 0, 1, cls, 100 + i * 5 + k, true);
      else { carril(t, 2.4, 1, cls, 100 + i * 5 + k, true); carril(t, 2.4, -1, cls, 200 + i * 5 + k, true); }
    }));
    window.__autosEst = EST_AUTOS;   // para medir (cuántos tramos se cortaron o descartaron)
  }
  const enCarril = AUT ? AUT.enCarril : null;

  const gFlu = new THREE.Group(); gFlu.name = 'flujos'; raizG.add(gFlu);
  // flechas en el piso (chevrones): las del sitio y las del contexto, aparte (LOD: se funden al alejarse)
  const flechas = { s: new Lineas(), c: new Lineas() };
  CARRILES.forEach(c => {
    const esc = c.ctx ? 2.6 : 1, paso = c.ctx ? 70 : 24, z = c.ctx ? 0.1 : 0.06, l = c.ctx ? flechas.c : flechas.s;
    for (let s = paso * 0.5; s < c.L - 3; s += paso) {
      const r = enCarril(c, s), du = r[2], dv = r[3], nu = -dv, nv = du, a = 1.4 * esc, b = 1.0 * esc;
      l.poli([W(r[0] - du * a + nu * b, r[1] - dv * a + nv * b, z), W(r[0] + du * a, r[1] + dv * a, z), W(r[0] - du * a - nu * b, r[1] - dv * a - nv * b, z)]);
    }
  });
  ponLineas(gFlu, flechas.s, 'flecha', 0xffffff, undefined, undefined, { _lod: LODU.detalle });
  const flechasCtx = ponLineas(gFlu, flechas.c, 'flecha-ctx', 0xffffff, undefined, undefined, { _lod: LODU.lineasAuto });
  if (flechasCtx) flechasCtx.visible = false;
  /* Calle en estilo CAD (línea fina, LOD 'detalle': sólo se ve de cerca). SUPUESTO: medidas de croquis, no de levantamiento:
     guarnición con canto (línea a 0.20 m y a nivel de calle, unidas cada 6 m), cebras de 0.6 x 3 m cada 1.2 m a 1.5–4.5 m de las
     esquinas del predio (en las 4 esquinas, a las dos calles), eje punteado de 3 m (3 sí, 3 no) en las calles de doble sentido y
     separadores de carril en Eulalia Guzmán, con 10 m libres en los cruces. */
  {
    const gCad = pieza('calle-cad', null, 0.3), X = { _lod: LODU.detalle };
    const gu = new Lineas(), GUP = G.GUP;
    gu.poli(GUP.map(q => W(q[0], q[1], 0.2)), true);
    gu.poli(GUP.map(q => W(q[0], q[1], 0.03)), true);
    GUP.forEach((p, i) => {
      const q = GUP[(i + 1) % GUP.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let d = 0; d < L; d += 6) { const t = d / L, u = p[0] + (q[0] - p[0]) * t, v = p[1] + (q[1] - p[1]) * t; gu.seg(W(u, v, 0.03), W(u, v, 0.2)); }
    });
    ponLineas(gCad, gu, 'guarnicion', 0xffffff, undefined, undefined, X);
    const ce2 = new Lineas(), b = (a, c) => [Math.min(a, c), Math.max(a, c)];
    const bFresno = [b(GU.o, GF.o), b(GU.e, GF.e)], bCalle = [b(GU.s, GF.s), b(GU.n, GF.n)];
    const franja = (u0, v0, u1, v1) => ce2.poli([W(u0, v0, 0.07), W(u1, v0, 0.07), W(u1, v1, 0.07), W(u0, v1, 0.07)], true);
    [[GU.o, 1, 0], [GU.e, -1, 1]].forEach(([uc, du, ib]) => [[GU.s, 1, 0], [GU.n, -1, 1]].forEach(([vc, dv, jb]) => {
      // a lo largo de la calle norte-sur (Fresno o Sabino): franjas en v, repartidas a lo ancho (u)
      const [a0, a1] = bFresno[ib], va = vc + dv * 1.5, vb = vc + dv * 4.5;
      for (let u = a0 + 0.9; u < a1 - 0.5; u += 1.2) franja(u, Math.min(va, vb), u + 0.6, Math.max(va, vb));
      // y a lo largo de la calle este-oeste (Clavel o Eulalia): franjas en u, repartidas en v
      const [c0, c1] = bCalle[jb], ua = uc + du * 1.5, ub = uc + du * 4.5;
      for (let v = c0 + 0.9; v < c1 - 0.5; v += 1.2) franja(Math.min(ua, ub), v, Math.max(ua, ub), v + 0.6);
    }));
    ponLineas(gCad, ce2, 'cebra', 0xffffff, undefined, undefined, X);
    const ma = new Lineas(), eje = (pts, o) => {
      const a = pts[0], z = pts[1], L = Math.hypot(z[0] - a[0], z[1] - a[1]), du = (z[0] - a[0]) / L, dv = (z[1] - a[1]) / L;
      for (let d = 10; d + 3 < L - 10; d += 6) ma.seg(W(a[0] + du * d - dv * o, a[1] + dv * d + du * o, 0.06), W(a[0] + du * (d + 3) - dv * o, a[1] + dv * (d + 3) + du * o, 0.06));
    };
    TRAMOS_SITIO.forEach(t => { if (!t[2]) eje(t[0], 0); else if (t[1].length > 1) { eje(t[0], 1.8); eje(t[0], -1.8); } });
    ponLineas(gCad, ma, 'marca', 0xffffff, undefined, undefined, X);
  }
  // los autos: un InstancedMesh (y sus aristas) por tipo
  const flota = AUT ? AUT.creaFlota({ THREE, W, Malla, prisma, CEN, material, LOD: LODU }, CARRILES, { z: 0, gris: 0.42, alfa: [0.75, 0.5] }) : null;
  if (flota) gFlu.add(flota.grupo);
  let ultimoMs = 0, lodVivo = true;
  function mueveCarros(ms) {
    ultimoMs = ms;
    if (!flota || !lodVivo) return;
    flota.mueve(ms, ctxVisible);
    pide();
  }
  // LOD: con todo fundido no se dibuja ni se mueve nada (una vez por cuadro)
  function lod() {
    const v = LODU.auto.value.x > 0.002;
    if (flota && flota.grupo.visible !== v) { flota.grupo.visible = v; lodVivo = v; if (v) mueveCarros(ultimoMs); pide(); }
  }

  /* ===== 3. Contexto urbano (sólo la general) =====
     Se arma en tandas (el suelo y las calles; los edificios de 60 en 60), en
     cuanto abre la general, así que al prenderlo ya está listo. Se dibuja a
     mano (el canal 'ctx' del motor) desde el predio hacia afuera mientras la
     cámara se aleja: primero los trazos, luego se rellenan los edificios. */
  let ctx = null, armando = null, ctxVisible = false, xAct = 0, vivo = true;
  const gCtx = new THREE.Group(); gCtx.name = 'contexto'; gCtx.visible = false; raizG.add(gCtx);
  const gCtxEd = new THREE.Group(); gCtx.add(gCtxEd);
  const R = D.rect, DC = api.dib;
  if (DC) {
    DC.uDib.value.set(0, 0, 1, 0); DC.uDibO.value.set(0, 0, 0);   // (el centro del sitio es el origen del mundo)
    DC.uDibV.value.set(45, Math.max(...[[R.u0, R.v0], [R.u1, R.v0], [R.u0, R.v1], [R.u1, R.v1]].map(q => Math.hypot(q[0] - CEN[0], q[1] - CEN[1]))), 0);
  }
  function armaSuelo() {
    // el suelo del bloque menos el del sitio (ese ya está)
    const m = new Malla();
    [rect(R.u0, R.v0, R.u1, S.v0), rect(R.u0, S.v1, R.u1, R.v1), rect(R.u0, S.v0, S.u0, S.v1), rect(S.u1, S.v0, R.u1, S.v1)].forEach(r => tapa(m, r, 0));
    pon(gCtx, m, 'ctxsuelo', null, false);
    const borde = new Lineas(); borde.poli(rect(R.u0, R.v0, R.u1, R.v1).map(q => W(q[0], q[1], 0.02)), true);
    ponLineas(gCtx, borde, 'ctxcalle-borde', 0xffffff);
    // calles: fuera del bloque del sitio (ahí están las del sitio)
    [['menor', 'ctxcalle'], ['mayor', 'ctxavenida']].forEach(tc => {
      const l = new Lineas();
      (D.calles[tc[0]] || []).forEach(f => fuera(pares(f), S).forEach(t => l.poli(t.map(q => W(q[0], q[1], 0.04)))));
      ponLineas(gCtx, l, tc[1], 0xffffff);
    });
    // tren: rieles y durmientes; la espuela fuera del sitio
    const tv = new Lineas();
    (D.calles.tren || []).forEach(f => fuera(pares(f), S).forEach(t => via(tv, t, 0.05, 0.72, 1.3, 4.8)));
    fuera(ESPUELA, S).forEach(t => via(tv, t, 0.05, 0.72, 1.3, 1.6));
    ponLineas(gCtx, tv, 'ctxtren', 0xffffff);
  }
  function armaEdificios(i0, i1) {
    const m = new Malla();
    D.edificios.slice(i0, i1).forEach(f => prisma(m, pares(f, 1), 0, f[0]));
    pon(gCtxEd, m, 'contexto', null, 25);
  }
  function preparaContexto(listo) {
    if (!GENERAL) { if (listo) listo(); return; }
    if (ctx) { if (listo) listo(); return; }
    if (armando) { if (listo) armando.push(listo); return; }
    armando = listo ? [listo] : [];
    // en tandas, una por cuadro, para no trabar nada
    const tandas = [armaSuelo];
    for (let i = 0; i < D.edificios.length; i += 60) { const a = i; tandas.push(() => armaEdificios(a, a + 60)); }
    (function sigue() {
      if (!vivo) return;
      tandas.shift()();
      if (tandas.length) { requestAnimationFrame(sigue); return; }
      ctx = true;
      aplicaEstilo();
      // un cuadro con todo puesto (sin trazar: no se ve) para que la tarjeta de video lo suba ya
      gCtx.visible = true; if (api.calienta) api.calienta();
      vista(xAct);
      const av = armando; armando = null; av.forEach(f => f());
    })();
  }
  // x: 0 sitio → 1 contexto: se traza (radial, desde el predio) mientras la cámara se aleja
  function vista(x) {
    xAct = x;
    const lin = ctx ? Math.max(0, Math.min(1, (x - 0.03) / 0.62)) : 0, rel = ctx ? Math.max(0, Math.min(1, (x - 0.3) / 0.7)) : 0;
    if (DC) { DC.uDib.value.x = lin; DC.uDib.value.y = rel; }
    const antes = ctxVisible;
    ctxVisible = lin > 0;
    gCtx.visible = ctxVisible;
    if (flechasCtx) flechasCtx.visible = ctxVisible;
    if (antes !== ctxVisible && capas.flujos) mueveCarros(ultimoMs || performance.now());
    if (!ctxVisible) alSalir();
    nombresFijos();
    pide();
  }

  /* ===== 4. Nombres de calles: texto tendido en el piso =====
     Un plano por nombre, con la textura del texto (recorte con alphaTest y alpha-to-coverage:
     nada se mezcla, nada transparente) y prueba de profundidad: lo que está delante lo tapa.
     Se orienta al pintar (onBeforeRender) para leerse siempre de izquierda a
     derecha; los del contexto, además, a un tamaño fijo en pantalla. */
  const gNom = new THREE.Group(); gNom.name = 'nombres'; raizG.add(gNom);
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const FAM = () => css('--font-display') || 'sans-serif';
  const PLANO = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const texturas = [];
  function textura(t, color) {
    const cv = document.createElement('canvas'), tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const r = { cv, tex, t, color, asp: 1 };
    dibuja(r); texturas.push(r);
    return r;
  }
  function dibuja(r) {
    const x = r.cv.getContext('2d'), f = '56px ' + FAM();
    x.font = f;
    const w = Math.ceil(x.measureText(r.t).width) + 24;
    r.cv.width = Math.max(4, w); r.cv.height = 84;
    x.font = f; x.fillStyle = x.strokeStyle = css(r.color) || '#9a9a9a'; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.lineWidth = 3; x.lineJoin = 'round';   // un poco más grueso: chico, se sigue leyendo
    x.strokeText(r.t, r.cv.width / 2, 44); x.fillText(r.t, r.cv.width / 2, 44);
    r.asp = r.cv.width / r.cv.height;
    r.tex.dispose(); r.tex.needsUpdate = true;
  }
  // con la fuente propia: redibuja cuando cargue
  if (document.fonts && document.fonts.load) document.fonts.load('56px ' + FAM()).then(() => { texturas.forEach(dibuja); pide(); }, () => {});
  function materialTexto(tx) {
    return new THREE.MeshBasicMaterial({ map: tx.tex, alphaTest: 0.12, alphaToCoverage: true, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  }
  const pv0 = new THREE.Vector3(), pv1 = new THREE.Vector3(), dd = new THREE.Vector3(), pr = new THREE.Vector3();
  /* nombre: o = { p (ancla), d (dirección de la calle, unitaria, en el piso),
     h (alto en m) y/o px (alto mínimo en pantalla), punta (va después de una
     punta, sobre el eje, hacia afuera del tramo: d apunta hacia adentro) } */
  function nombre(tx, o) {
    const me = new THREE.Mesh(PLANO, materialTexto(tx));
    me.frustumCulled = false; me.matrixAutoUpdate = false; me.userData = o; o.tx = tx;
    me.onBeforeRender = (r, sc, cam) => orienta(me, cam);
    gNom.add(me);
    return me;
  }
  function orienta(me, cam) {
    const o = me.userData, h = trabajo.clientHeight || 1;
    let hm = o.h || 0;
    if (o.px) {   // metros por pixel en el ancla; tendido, se acorta con la altura de la cámara
      const dist = cam.position.distanceTo(o.p);
      const mpp = cam.isPerspectiveCamera ? 2 * dist * Math.tan(cam.fov / 2 * Math.PI / 180) / h : (cam.top - cam.bottom) / cam.zoom / h;
      cam.getWorldDirection(pr);
      hm = Math.max(hm, o.px * mpp / Math.max(0.45, Math.abs(pr.y)));   // con h: el alto real, pero nunca menos de px
    }
    const w = hm * o.tx.asp;
    // que se lea de izquierda a derecha en pantalla
    pv0.copy(o.p).project(cam); pv1.copy(o.p).add(o.d).project(cam);
    dd.copy(o.d); if (pv1.x < pv0.x) dd.negate();
    me.position.copy(o.p);
    if (o.punta) me.position.addScaledVector(o.d, -(w / 2 + hm * 0.8));   // justo después de la punta, siguiendo la calle
    me.rotation.set(0, Math.atan2(-dd.z, dd.x), 0);
    me.scale.set(w, 1, hm);
    me.updateMatrix(); me.matrixWorld.multiplyMatrices(me.parent.matrixWorld, me.matrix);
    me.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, me.matrixWorld);
    me.normalMatrix.getNormalMatrix(me.modelViewMatrix);
  }
  // las cuatro calles del predio, al centro de su arroyo
  const um = (PB.u0 + PB.u1) / 2;
  const gSitioNom = [['Calle del Fresno', cf, 440, 0, 1], ['Calle Sabino', cs, 440, 0, 1], ['Calle Clavel', um - 25, cc, 1, 0], ['Av. Profra. Eulalia Guzmán', um, ce, 1, 0]].map(c =>
    nombre(textura(c[0], '--muted'), { p: new THREE.Vector3(...W(c[1], c[2], 0.07)), d: new THREE.Vector3(...W(CEN[0] + c[3], CEN[1] + c[4], 0)).normalize(), h: 2.4, px: 9 }));

  /* contexto: sin nombres fijos; sólo el de la calle bajo el cursor, y esa
     calle se resalta. El nombre va en las dos puntas del tramo resaltado,
     justo después de cada una (no encima del trazo resaltado). Calles con nombre: los ejes de OSM
     (D.flujos), fuera del bloque del sitio. */
  const CALLES = {};
  if (GENERAL) (D.flujos || []).forEach(f => fuera(pares(f[2]), S).forEach(t => {
    (CALLES[f[0]] = CALLES[f[0]] || { n: f[0], tramos: [] }).tramos.push(t.map(q => new THREE.Vector3(...W(q[0], q[1], 0.2))));
  }));
  const LCALLES = Object.values(CALLES);
  /* con Flujos se prenden todos: uno por calle, a la mitad de su tramo más largo */
  const gCalleNom = LCALLES.map(c => {
    let t = c.tramos[0], Lt = 0;
    c.tramos.forEach(x => { let L = 0; for (let i = 1; i < x.length; i++) L += x[i].distanceTo(x[i - 1]); if (L > Lt) { Lt = L; t = x; } });
    if (Lt < 40) return null;
    // el punto a la mitad del largo y la dirección del tramo ahí
    let s = Lt / 2, i = 1;
    for (; i < t.length - 1; i++) { const d = t[i].distanceTo(t[i - 1]); if (s <= d) break; s -= d; }
    const a = t[i - 1], b = t[i], f = Math.min(1, s / (b.distanceTo(a) || 1));
    const me = nombre(textura(c.n, '--muted'), { p: a.clone().lerp(b, f), d: b.clone().sub(a).setY(0).normalize(), px: 10 });
    me.visible = false;
    return me;
  }).filter(Boolean);
  // los del sitio: sin contexto, siempre; con el contexto, sólo con Flujos (si no, el de la calle bajo el cursor)
  function nombresFijos() {
    gSitioNom.forEach(me => { me.visible = !ctxVisible || !!capas.flujos; });
    gCalleNom.forEach(me => { me.visible = ctxVisible && !!capas.flujos; });
  }
  const txHover = textura(' ', '--fg');
  const puntas = [0, 1].map(() => { const me = nombre(txHover, { p: new THREE.Vector3(), d: new THREE.Vector3(1, 0, 0), px: 12, punta: true }); me.visible = false; return me; });
  let hover = null, tramoH = null, resalte = null;
  const gRes = new THREE.Group(); gCtx.add(gRes);
  api.linea('ctxresalta', 0xffffff);   // de una vez: aplicaEstilo le pone su opacidad
  function resalta(c) {
    if (resalte) { gRes.remove(resalte); resalte.geometry.dispose(); resalte = null; }
    if (!c) return;
    // el eje y dos paralelas a ±1.2 m: un trazo más grueso (WebGL no engruesa líneas)
    const l = new Lineas();
    c.tramos.forEach(t => [-1.2, 0, 1.2].forEach(o => {
      for (let i = 1; i < t.length; i++) {
        const a = t[i - 1], b = t[i], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1, nx = -dz / L * o, nz = dx / L * o;
        l.seg([a.x + nx, 0.12, a.z + nz], [b.x + nx, 0.12, b.z + nz]);
      }
    }));
    resalte = ponLineas(gRes, l, 'ctxresalta', 0xffffff);
  }
  const q0 = new THREE.Vector3(), q1 = new THREE.Vector3();
  function bajoCursor(ev) {
    if (!ctxVisible || ev.buttons) return null;
    const cam = api.camara(), rc = trabajo.getBoundingClientRect(), w = rc.width, h = rc.height, mx = ev.clientX - rc.left, my = ev.clientY - rc.top;
    let mejor = null, dm = 8;
    LCALLES.forEach(c => c.tramos.forEach(t => {
      for (let i = 1; i < t.length; i++) {
        q0.copy(t[i - 1]).project(cam); q1.copy(t[i]).project(cam);
        if (q0.z > 1 || q1.z > 1 || q0.z < -1 || q1.z < -1) continue;
        const x0 = (q0.x + 1) / 2 * w, y0 = (1 - q0.y) / 2 * h, x1 = (q1.x + 1) / 2 * w, y1 = (1 - q1.y) / 2 * h;
        const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy || 1, k = Math.max(0, Math.min(1, ((mx - x0) * dx + (my - y0) * dy) / L2));
        const d = Math.hypot(x0 + dx * k - mx, y0 + dy * k - my);
        if (d < dm) { dm = d; mejor = { c, t }; }
      }
    }));
    return mejor;
  }
  function ponHover(m) {
    const c = m ? m.c : null, t = m ? m.t : null;
    if (c === hover && t === tramoH) return;
    if (c !== hover) {
      resalta(c);
      if (c) { txHover.t = c.n; dibuja(txHover); }
    }
    hover = c; tramoH = t;
    if (c) trabajo.dataset.calle = c.n; else delete trabajo.dataset.calle;   // la calle bajo el cursor (para pruebas y capturas)
    puntas.forEach((me, k) => {
      me.visible = !!t;
      if (!t) return;
      // la punta y la dirección hacia adentro del tramo
      const n = t.length, a = k ? t[n - 1] : t[0];
      let b = null;
      for (let i = 1; i < n && !b; i++) { const q = k ? t[n - 1 - i] : t[i]; if (q.distanceTo(a) > 2) b = q; }
      b = b || (k ? t[0] : t[n - 1]);
      me.userData.p.copy(a); me.userData.d.copy(b).sub(a).setY(0).normalize();
    });
    pide();
  }
  let pendiente = null;
  function alMover(ev) {
    if (pendiente) { pendiente = ev; return; }
    pendiente = ev;
    requestAnimationFrame(() => { const e = pendiente; pendiente = null; ponHover(bajoCursor(e)); });
  }
  function alSalir() { ponHover(null); }
  if (GENERAL) { trabajo.addEventListener('pointermove', alMover); trabajo.addEventListener('pointerleave', alSalir); }

  /* ---------- capas ---------- */
  function visibles() {
    gArb.visible = !!capas.arboles;
    gPos.visible = !!capas.postes;
    gFlu.visible = !!capas.flujos;
    nombresFijos();
  }
  function capa(nombre, si) {
    visibles();
    if (nombre === 'flujos' && si) mueveCarros(ultimoMs || performance.now());
    pide();
  }
  function fluye(ms) { if (capas.flujos) mueveCarros(ms); }
  function destruye() {
    vivo = false;
    trabajo.removeEventListener('pointermove', alMover); trabajo.removeEventListener('pointerleave', alSalir);
    texturas.forEach(r => r.tex.dispose()); gNom.children.forEach(me => me.material.dispose());
  }

  visibles();
  mueveCarros(0);
  return { capa, vista, fluye, pinta: () => lod(), preparaContexto, destruye, listo: () => !!ctx, grupoContexto: gCtx };
}
