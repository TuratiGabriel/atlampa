/* ============================================================
   ATLAMPA — textos 3D «hundidos» (utilidad compartida)
   creaTexto({ THREE, trabajo, pide }) → { textura, plano, arco, quita, htmlVuelta, vuelta, destruye }

   Un texto es un plano (o una tira curva, el arco) con la textura del texto en un canvas, con
   prueba de profundidad: lo que está delante lo tapa, y sigue «hundido» en el contexto.
   Se orienta al pintar (onBeforeRender), con la cámara de ese cuadro:
     · se lee siempre de izquierda a derecha en pantalla;
     · gira sobre el eje de su calle y su cara se inclina hacia la cámara según la elevación
       (desde arriba queda tendido; con la cámara baja se levanta hasta casi vertical); la base se
       queda sobre el piso;
     · alto mínimo en pantalla (px) medido por proyección real, no por una fórmula.

   Voltear para proyección: clic en la esquina superior derecha (en pantalla) de un texto, 3D o
   rótulo HTML. Ciclo normal → girado 180° → espejo → normal; se guarda en localStorage por texto.
   El indicador sólo aparece al pasar el cursor por la esquina y no toma el arrastre: orbitar sigue igual.
   ============================================================ */
const LS = 'atlampa.textoVuelta';
const INCLINA = 0.88;           // qué tanto se inclina hacia la cámara (1 = de frente a ella)
const TH_MAX = 78 * Math.PI / 180;   // SUPUESTO: nunca del todo vertical (sigue «hundido» en el piso)
const ZONA = 13;                // px alrededor de la esquina que activan el indicador

export function creaTexto({ THREE, trabajo, pide }) {
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const FAM = () => css('--font-display') || 'sans-serif';
  const UP = new THREE.Vector3(0, 1, 0);
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), vv = new THREE.Vector3(), Rr = new THREE.Vector3(), Aa = new THREE.Vector3(),
    Uu = new THREE.Vector3(), Nn = new THREE.Vector3(), Cc = new THREE.Vector3(), bx = new THREE.Vector3(), by = new THREE.Vector3(),
    Rt = new THREE.Vector3(), Ut = new THREE.Vector3(), oo = new THREE.Vector3(), pp = new THREE.Vector3(), qq = new THREE.Vector3();

  /* ---------- voltear: estado por texto ---------- */
  let guardado = {};
  try { guardado = JSON.parse(localStorage.getItem(LS) || '{}') || {}; } catch (e) { guardado = {}; }
  const vuelta = k => (k && guardado[k]) || 0;   // 0 normal · 1 girado 180° · 2 espejo
  const escuchas = new Set();
  function giraVuelta(k) {
    const n = (vuelta(k) + 1) % 3;
    if (n) guardado[k] = n; else delete guardado[k];
    try { localStorage.setItem(LS, JSON.stringify(guardado)); } catch (e) { /* sin almacenamiento: queda en la sesión */ }
    escuchas.forEach(f => f(k, n));
    pide();
  }
  const objetivos = new Set();   // { esquina(): [x, y] (px en el trabajo) | null, clave(), alt? }
  const ind = document.createElement('button');
  ind.type = 'button'; ind.className = 'texto-vuelta'; ind.hidden = true; ind.setAttribute('aria-label', 'Voltear texto para proyección');
  ind.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 6.5A5 5 0 0 1 12.2 5M13 9.5A5 5 0 0 1 3.8 11" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M12.6 2v3.4H9.2M3.4 14v-3.4h3.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  trabajo.appendChild(ind);
  let sobre = null;
  function ponInd(t, xy) {
    sobre = t;
    if (!t) { ind.hidden = true; return; }
    ind.hidden = false;
    ind.style.transform = 'translate(' + (xy[0] - 9).toFixed(1) + 'px,' + (xy[1] - 9).toFixed(1) + 'px)';
  }
  function alMover(ev) {
    if (ev.buttons && ev.target !== ind) { if (sobre) ponInd(null); return; }
    const rc = trabajo.getBoundingClientRect(), mx = ev.clientX - rc.left, my = ev.clientY - rc.top;
    let mejor = null, xy = null, dm = ZONA;
    objetivos.forEach(t => {
      const e = t.esquina(); if (!e) return;
      const d = Math.hypot(e[0] - mx, e[1] - my);
      if (d < dm) { dm = d; mejor = t; xy = e; }
    });
    if (!mejor && sobre && ev.target === ind) return;   // sobre el propio indicador: se queda
    ponInd(mejor, xy);
  }
  // el indicador toma sólo su clic (el arrastre empieza en otro lado); no inicia la órbita
  ind.addEventListener('pointerdown', ev => { ev.stopPropagation(); });
  ind.addEventListener('wheel', ev => { ev.stopPropagation(); }, { passive: true });
  ind.addEventListener('click', ev => {
    ev.stopPropagation(); ev.preventDefault();
    if (sobre) { giraVuelta(sobre.clave()); ponInd(null); }
  });
  trabajo.addEventListener('pointermove', alMover, { passive: true });
  trabajo.addEventListener('pointerleave', ev => { if (ev.relatedTarget !== ind) ponInd(null); });

  /* ---------- textura ---------- */
  const texturas = [];
  /* opciones: color ('--var' o '#hex'), px (tamaño de la fuente en el canvas), trazo (grosor del contorno),
     mayus (mayúsculas), espacio (px entre letras), peso (CSS font-weight) */
  function textura(t, op) {
    op = op || {};
    const cv = document.createElement('canvas'), tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const r = { cv, tex, t, color: op.color || '--muted', px: op.px || 56, trazo: op.trazo == null ? 3 : op.trazo, mayus: !!op.mayus, espacio: op.espacio || 0, peso: op.peso || '', asp: 1 };
    dibuja(r); texturas.push(r);
    return r;
  }
  function dibuja(r) {
    const x = r.cv.getContext('2d'), f = (r.peso ? r.peso + ' ' : '') + r.px + 'px ' + FAM(), s = r.mayus ? String(r.t).toUpperCase() : r.t;
    x.font = f; if ('letterSpacing' in x) x.letterSpacing = r.espacio + 'px';
    const pad = Math.round(r.px * 0.43), w = Math.ceil(x.measureText(s).width) + pad, hh = Math.round(r.px * 1.5);
    r.cv.width = Math.max(4, w); r.cv.height = hh;
    x.font = f; if ('letterSpacing' in x) x.letterSpacing = r.espacio + 'px';
    const col = r.color.charAt(0) === '#' ? r.color : css(r.color) || '#9a9a9a';
    x.fillStyle = x.strokeStyle = col; x.textBaseline = 'middle'; x.textAlign = 'center';
    x.lineWidth = r.trazo; x.lineJoin = 'round';   // un poco más grueso: chico, se sigue leyendo
    const cx = r.cv.width / 2 + (r.espacio ? r.espacio / 2 : 0);
    if (r.trazo) x.strokeText(s, cx, hh * 0.52);
    x.fillText(s, cx, hh * 0.52);
    r.asp = r.cv.width / r.cv.height;
    r.tex.dispose(); r.tex.needsUpdate = true;
  }
  function ponTexto(r, t) { if (r.t === t) return; r.t = t; dibuja(r); }
  if (document.fonts && document.fonts.load) document.fonts.load('56px ' + FAM()).then(() => { texturas.forEach(dibuja); pide(); }, () => {});
  /* fade: el material admite opacidad (para fundir con la presentación); si no, recorte con alphaTest y
     alpha-to-coverage: nada se mezcla */
  function material(tx, fade) {
    const m = new THREE.MeshBasicMaterial(fade
      ? { map: tx.tex, transparent: true, opacity: 0, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }
      : { map: tx.tex, alphaTest: 0.12, alphaToCoverage: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    return m;
  }

  /* ---------- orientación común ---------- */
  // del ancla a la cámara (unitario en vv), metros por píxel ahí
  function vista(cam, p, H) {
    let mpp;
    if (cam.isPerspectiveCamera) { vv.copy(cam.position).sub(p); const d = vv.length() || 1; vv.divideScalar(d); mpp = 2 * d * Math.tan(cam.fov * Math.PI / 360) / H; }
    else { cam.getWorldDirection(vv); vv.negate(); mpp = (cam.top - cam.bottom) / cam.zoom / H; }
    return mpp;
  }
  const pantalla = (P, cam, W, H, o) => { qq.copy(P).project(cam); o[0] = (qq.x + 1) / 2 * W; o[1] = (1 - qq.y) / 2 * H; return o; };
  const xy0 = [0, 0], xy1 = [0, 0];
  // la esquina superior derecha, en pantalla, de una lista de puntos
  function esquinaSup(pts, cam, W, H, dst) {
    let mj = -1e9;
    pts.forEach(P => { pantalla(P, cam, W, H, xy0); const s = xy0[0] - xy0[1]; if (s > mj) { mj = s; dst[0] = xy0[0]; dst[1] = xy0[1]; } });
    return dst;
  }
  const alto_px = (a, b, cam, W, H) => { pantalla(a, cam, W, H, xy0); pantalla(b, cam, W, H, xy1); return Math.hypot(xy1[0] - xy0[0], xy1[1] - xy0[1]); };
  const dentroArbol = me => { for (let o = me; o; o = o.parent) if (!o.visible) return false; return true; };

  function registra(me) {
    const o = me.userData;
    o.pant = [NaN, NaN];
    const t = { esquina: () => (me.visible && dentroArbol(me) && o.vivo && isFinite(o.pant[0]) && (!me.material || me.material.opacity > 0.15) ? o.pant : null), clave: () => o.clave || (o.tx && o.tx.t) };
    objetivos.add(t); o.objetivo = t;
  }

  /* ---------- plano: texto recto sobre el eje de su calle ----------
     o = { p (ancla, base del texto), d (dirección de la calle, unitaria, en el piso), h (alto en m) y/o px (alto mínimo
     en pantalla), punta (va después de una punta, sobre el eje, hacia afuera: d apunta hacia adentro),
     fuera (vector horizontal unitario) + sepPx: se corre hacia allá, sin tapar la línea, clave (para voltear) } */
  const PLANO = new THREE.PlaneGeometry(1, 1);
  function plano(tx, o, grupo, fade) {
    const me = new THREE.Mesh(PLANO, material(tx, fade));
    me.frustumCulled = false; me.matrixAutoUpdate = false; me.userData = o; o.tx = tx; o.vivo = true;
    me.onBeforeRender = (r, sc, cam) => orientaPlano(me, cam);
    (grupo || trabajo).add(me); registra(me);
    return me;
  }
  function orientaPlano(me, cam) {
    const o = me.userData, W = trabajo.clientWidth || 1, H = trabajo.clientHeight || 1, p = o.p, st = vuelta(o.clave || o.tx.t);
    const mpp = vista(cam, p, H);
    let hm = Math.max(o.h || 0, (o.px || 0) * mpp);
    // que se lea de izquierda a derecha en pantalla
    pantalla(p, cam, W, H, xy0); v1.copy(p).add(o.d); pantalla(v1, cam, W, H, xy1);
    Rr.copy(o.d); if (xy1[0] < xy0[0]) Rr.negate();
    Aa.crossVectors(UP, Rr);   // el «hacia el fondo» de ese sentido de lectura (arriba del texto, tendido)
    let th = Math.atan2(Math.max(0, -vv.dot(Aa)), Math.max(1e-3, vv.y));
    th = Math.min(TH_MAX, th * INCLINA);
    const c = Math.cos(th), s = Math.sin(th);
    Uu.copy(Aa).multiplyScalar(c).addScaledVector(UP, s);
    // alto mínimo en pantalla, por proyección real del alto del texto
    const centro = () => Cc.copy(p).addScaledVector(UP, hm * 0.5 * s);
    if (o.px) {
      centro(); v1.copy(Cc).addScaledVector(Uu, -hm / 2); v2.copy(Cc).addScaledVector(Uu, hm / 2);
      const m = alto_px(v1, v2, cam, W, H);
      if (m < o.px) hm *= Math.min(4, o.px / Math.max(m, 0.5));
    }
    centro();
    const w = hm * o.tx.asp;
    if (o.punta) Cc.addScaledVector(o.d, -(w / 2 + hm * 0.8));   // justo después de la punta, siguiendo la calle
    if (o.fuera) {
      const half = hm / 2 * c * Math.abs(Aa.dot(o.fuera)) + w / 2 * Math.abs(Rr.dot(o.fuera));
      Cc.addScaledVector(o.fuera, (o.sepPx || 0) * mpp + half);
    }
    // girado 180° (R y U al revés) o espejo (sólo R): la textura queda igual, el plano se voltea
    Rt.copy(Rr); Ut.copy(Uu);
    if (st === 1) { Rt.negate(); Ut.negate(); } else if (st === 2) Rt.negate();
    Nn.crossVectors(Rr, Uu);
    bx.copy(Rt).multiplyScalar(w); by.copy(Ut).multiplyScalar(hm);
    me.matrix.makeBasis(bx, by, Nn).setPosition(Cc);
    ensamblaMatriz(me, cam);
    // la esquina superior derecha, en pantalla
    const pts = [];
    for (let i = 0; i < 4; i++) pts.push(new THREE.Vector3().copy(Cc).addScaledVector(Rt, (i & 1 ? 0.5 : -0.5) * w).addScaledVector(Ut, (i & 2 ? 0.5 : -0.5) * hm));
    esquinaSup(pts, cam, W, H, o.pant);
    if (sobre && sobre === o.objetivo) ponInd(sobre, o.pant);
  }
  function ensamblaMatriz(me, cam) {
    me.matrixWorld.multiplyMatrices(me.parent.matrixWorld, me.matrix);
    me.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, me.matrixWorld);
    me.normalMatrix.getNormalMatrix(me.modelViewMatrix);
  }

  /* ---------- arco: el texto a lo largo de una curva (círculo) ----------
     o = { c (centro, Vector3), R (radio, m), fi (ángulo del centro del texto, rad, en x-z), y, px, gapPx, clave }
     Las letras siguen el arco por FUERA de la línea (R + separación), a su misma curvatura. */
  const NSEG = 48;
  function arco(tx, o, grupo, fade) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((NSEG + 1) * 2 * 3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((NSEG + 1) * 2 * 2), 2));
    const idx = [];
    for (let i = 0; i < NSEG; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    const me = new THREE.Mesh(g, material(tx, fade));
    me.frustumCulled = false; me.matrixAutoUpdate = false; me.userData = o; o.tx = tx; o.vivo = true;
    me.onBeforeRender = (r, sc, cam) => orientaArco(me, cam);
    (grupo || trabajo).add(me); registra(me);
    return me;
  }
  function orientaArco(me, cam) {
    const o = me.userData, W = trabajo.clientWidth || 1, H = trabajo.clientHeight || 1, st = vuelta(o.clave || o.tx.t), y0 = o.y == null ? 0.8 : o.y;
    oo.set(Math.cos(o.fi), 0, Math.sin(o.fi));
    pp.copy(o.c).addScaledVector(oo, o.R); pp.y = y0;
    const mpp = vista(cam, pp, H);
    let hm = (o.px || 20) * mpp;
    const gap = (o.gapPx || 0) * mpp;
    // sentido de lectura (de izquierda a derecha) y a qué lado queda lo alto de las letras
    v1.set(-oo.z, 0, oo.x).multiplyScalar(Math.max(20, mpp * 20)).add(pp);
    pantalla(pp, cam, W, H, xy0); pantalla(v1, cam, W, H, xy1);
    let sgn = xy1[0] >= xy0[0] ? 1 : -1;
    Rr.set(-oo.z, 0, oo.x).multiplyScalar(sgn);
    Aa.crossVectors(UP, Rr);
    let sigma = oo.dot(Aa) >= 0 ? 1 : -1;
    Aa.copy(oo).multiplyScalar(sigma);
    let th = Math.atan2(Math.max(0, -vv.dot(Aa)), Math.max(1e-3, vv.y));
    th = Math.min(TH_MAX, th * INCLINA);
    const c = Math.cos(th), s = Math.sin(th);
    Uu.copy(Aa).multiplyScalar(c).addScaledVector(UP, s);
    const base = () => sigma > 0 ? gap : gap + hm * c;   // radio extra del borde de abajo de las letras
    if (o.px) {
      v1.copy(pp).addScaledVector(oo, base()); v2.copy(v1).addScaledVector(Uu, hm);
      const m = alto_px(v1, v2, cam, W, H);
      if (m < o.px) hm *= Math.min(4, o.px / Math.max(m, 0.5));
    }
    const L = hm * o.tx.asp, Rm = o.R + gap + hm * 0.5 * c, ur = st === 2;
    if (st === 1) { sgn = -sgn; sigma = -sigma; }
    const pos = me.geometry.attributes.position, uv = me.geometry.attributes.uv, esq = [];
    for (let i = 0; i <= NSEG; i++) {
      const k = i / NSEG, fi = o.fi + sgn * (k - 0.5) * L / Rm, ox = Math.cos(fi), oz = Math.sin(fi);
      for (let j = 0; j < 2; j++) {
        const rad = o.R + (sigma > 0 ? gap + j * hm * c : gap + (1 - j) * hm * c), n = i * 2 + j;
        pos.setXYZ(n, o.c.x + ox * rad, y0 + j * hm * s, o.c.z + oz * rad);
        uv.setXY(n, ur ? 1 - k : k, j);
        if (j && (i === 0 || i === NSEG)) esq.push(new THREE.Vector3(o.c.x + ox * rad, y0 + hm * s, o.c.z + oz * rad));
        if (!j && (i === 0 || i === NSEG)) esq.push(new THREE.Vector3(o.c.x + ox * rad, y0, o.c.z + oz * rad));
      }
    }
    pos.needsUpdate = true; uv.needsUpdate = true;
    me.matrix.identity(); ensamblaMatriz(me, cam);
    esquinaSup(esq, cam, W, H, o.pant);
    if (sobre && sobre === o.objetivo) ponInd(sobre, o.pant);
  }

  function quita(me) {
    if (!me) return;
    me.userData.vivo = false; objetivos.delete(me.userData.objetivo);
    if (sobre === me.userData.objetivo) ponInd(null);
    if (me.parent) me.parent.remove(me);
    me.material.dispose(); if (me.geometry !== PLANO) me.geometry.dispose();
    const tx = me.userData.tx, i = texturas.indexOf(tx);
    if (tx && !tx.compartida && i >= 0) { texturas.splice(i, 1); tx.tex.dispose(); }
  }

  /* ---------- rótulos HTML: la misma vuelta ----------
     htmlVuelta(el, caja, clave): caja es el elemento cuya esquina superior derecha (en pantalla) activa el indicador;
     al cambiar el estado se pone rotate/scale al elemento. Devuelve { quita }. */
  function aplicaHtml(el, k) {
    const st = vuelta(k);
    el.style.rotate = st === 1 ? '180deg' : ''; el.style.scale = st === 2 ? '-1 1' : '';
  }
  function htmlVuelta(el, caja, clave) {
    aplicaHtml(el, clave);
    const f = k => { if (k === clave) aplicaHtml(el, clave); };
    escuchas.add(f);
    const t = {
      clave: () => clave,
      esquina: () => {
        if (!el.isConnected || getComputedStyle(el).display === 'none') return null;
        const rc = caja.getBoundingClientRect(), tr = trabajo.getBoundingClientRect();
        if (rc.width < 2 || +getComputedStyle(el).opacity < 0.2) return null;
        return [rc.right - tr.left, rc.top - tr.top];
      }
    };
    objetivos.add(t);
    return { quita() { objetivos.delete(t); escuchas.delete(f); if (sobre === t) ponInd(null); } };
  }

  function destruye() {
    trabajo.removeEventListener('pointermove', alMover);
    ind.remove(); objetivos.clear(); escuchas.clear();
    texturas.forEach(r => r.tex.dispose());
  }
  return { textura, ponTexto, plano, arco, quita, htmlVuelta, vuelta, destruye, dibuja, giraVuelta };
}
