/* atlampa-circulacion.js — Diagramas › Circulación: la simulación de 3 meses en el modelo (2026-12-08)

   Gabriel: «la nuevísima simulación de 3 meses de las circulaciones del sitio», con el paisaje (Boceto 01d), el mercado
   v13, los límites y las entradas de los edificios, las circulaciones verticales y los accesos del sitio.
   Datos: circulacion/circulacion.json (herramientas/prepara-circulacion.py, desde ../simulacion/salida/tres_meses).

   Un solo play (DURACION s = 13 semanas):
   · el piso de la planta baja se gasta semana a semana por donde pisa la gente (de nada a ámbar y a rojo);
   · la gente: una muestra de los viajes (3 %), acelerada: cada viaje recorre su ruta en VIAJE s, con el color de su perfil;
   · al terminar queda el rojo de lo pelado (a 0.5 m) y los ejes de circulación en tres grosores (blanco cálido);
   · siempre: accesos del sitio (verde), entradas de los edificios (blanco) y circulaciones verticales (triángulo).
   El HUD va en el cuerpo de la página (no dentro de .ad-trabajo, que captura el puntero). */
(function () {
  'use strict';
  const DURACION = 30;          // s del play completo
  const VIAJE = 1.4;            // s que tarda en pantalla cada viaje
  const Z = { piso: 0.34, ejes: 0.42, gente: 1.1, puntos: 0.9 };   // m sobre el suelo del visor (la PB va en +0.20)
  const ANCHO_EJE = [0.6, 1.1, 1.8];
  const MAX_GENTE = 6000;
  const DIAS = { lun: 'lunes', mar: 'martes', 'mié': 'miércoles', jue: 'jueves', vie: 'viernes', 'sáb': 'sábado', dom: 'domingo' };
  // mientras corre, la vivienda se apaga (tapa la planta baja) y al salir se deja como estaba
  let viviendaEra = null;
  function vivienda(si) {
    const b = document.querySelector('[data-capa="modulos"]');
    if (!b) return;
    if (si === null) { if (viviendaEra !== null && (b.getAttribute('aria-pressed') === 'true') !== viviendaEra) b.click(); viviendaEra = null; return; }
    if (viviendaEra === null) viviendaEra = b.getAttribute('aria-pressed') === 'true';
    if ((b.getAttribute('aria-pressed') === 'true') !== si) b.click();
  }

  // rampa del desgaste: 0 transparente → ámbar → rojo
  function color(g, out, k) {
    const t = g / 255;
    const a = Math.min(1, Math.max(0, (t - 0.08) / 0.75));
    const r = 255, gg = Math.round(200 - 170 * Math.min(1, t * 1.25)), b = Math.round(60 - 50 * Math.min(1, t * 1.25));
    out[k] = r; out[k + 1] = gg; out[k + 2] = b; out[k + 3] = Math.round(200 * a);
  }

  function crea(THREE, api) {
    const { escena, pide, W } = api;
    const g = new THREE.Group(); g.name = 'circulacion'; g.visible = false; escena.add(g);
    let D = null, cargando = null, activo = false;
    let t = 0, jugando = false, ultimo = 0;
    let lienzo, ctx, img, texPiso, matPiso, lienzoF, texFin, matFin, ejes, gente, posG, colG, rutas, largo, orden;
    let hud = null;

    function carga() {
      if (!cargando) {
        cargando = fetch('circulacion/circulacion.json' + (api.VER ? '?' + api.VER : ''))
          .then(r => { if (!r.ok) throw new Error('circulacion.json ' + r.status); return r.json(); })
          .then(d => { D = d; arma(); });
      }
      return cargando;
    }

    function plano(R, mat) {
      const w = R.nx * R.paso, h = R.ny * R.paso;
      const geo = new THREE.PlaneGeometry(w, h); geo.rotateX(-Math.PI / 2);
      const c = W(R.u0 + w / 2, R.v0 + h / 2, 0);
      const m = new THREE.Mesh(geo, mat); m.position.set(c[0], 0, c[2]); m.renderOrder = 5;
      return m;
    }
    function textura(cv) {
      const tx = new THREE.CanvasTexture(cv);
      tx.colorSpace = THREE.SRGBColorSpace; tx.magFilter = THREE.LinearFilter; tx.minFilter = THREE.LinearFilter;
      tx.generateMipmaps = false;
      return tx;
    }
    function matTransp(map) {
      return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, polygonOffset: true,
        polygonOffsetFactor: -4, polygonOffsetUnits: -4, toneMapped: false });
    }

    function arma() {
      const R = D.rejilla;
      // el piso que se gasta (1 m)
      lienzo = document.createElement('canvas'); lienzo.width = R.nx; lienzo.height = R.ny;
      ctx = lienzo.getContext('2d'); img = ctx.createImageData(R.nx, R.ny);
      texPiso = textura(lienzo); matPiso = matTransp(texPiso);
      const mp = plano(R, matPiso); mp.position.y = Z.piso; g.add(mp);
      // el cierre (0.5 m)
      const F = D.final;
      lienzoF = document.createElement('canvas'); lienzoF.width = F.nx; lienzoF.height = F.ny;
      const cf = lienzoF.getContext('2d'), imf = cf.createImageData(F.nx, F.ny);
      F.idx.forEach((ix, k) => {
        const i = Math.floor(ix / F.nx), j = ix % F.nx, p = ((F.ny - 1 - i) * F.nx + j) * 4;
        const v = F.v[k]; if (v < 150) return;              // sólo lo pelado (desgaste > 0.6)
        const a = Math.min(1, (v - 150) / 80);
        imf.data[p] = 214; imf.data[p + 1] = 38; imf.data[p + 2] = 30; imf.data[p + 3] = Math.round(225 * a);
      });
      cf.putImageData(imf, 0, 0);
      texFin = textura(lienzoF); matFin = matTransp(texFin); matFin.opacity = 0;
      const mf = plano(F, matFin); mf.position.y = Z.piso + 0.02; mf.renderOrder = 6; g.add(mf);

      // los ejes: cintas planas de tres grosores
      const pos = [], idx = [];
      D.ejes.forEach((segs, k) => {
        const a = ANCHO_EJE[k] / 2;
        for (let s = 0; s < segs.length; s += 4) {
          const [u0, v0, u1, v1] = [segs[s], segs[s + 1], segs[s + 2], segs[s + 3]];
          const dx = u1 - u0, dy = v1 - v0, L = Math.hypot(dx, dy) || 1, nx = -dy / L * a, ny = dx / L * a;
          // se alarga medio ancho por punta para que los codos cierren
          const ex = dx / L * a, ey = dy / L * a;
          const b = pos.length / 3;
          [[u0 - ex + nx, v0 - ey + ny], [u0 - ex - nx, v0 - ey - ny], [u1 + ex - nx, v1 + ey - ny], [u1 + ex + nx, v1 + ey + ny]]
            .forEach(([u, v]) => pos.push(...W(u, v, Z.ejes + k * 0.01)));
          idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
      });
      const ge = new THREE.BufferGeometry();
      ge.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); ge.setIndex(idx);
      ejes = new THREE.Mesh(ge, new THREE.MeshBasicMaterial({ color: 0xfff1d6, transparent: true, opacity: 0, depthWrite: false,
        side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, toneMapped: false }));
      ejes.renderOrder = 7; g.add(ejes);

      // la gente
      rutas = D.rutas.map(r => {
        const n = r.length / 2, cum = new Float32Array(n); let L = 0;
        for (let i = 1; i < n; i++) { L += Math.hypot(r[2 * i] - r[2 * i - 2], r[2 * i + 1] - r[2 * i - 1]); cum[i] = L; }
        return { r, cum, L };
      });
      const dias = D.dias.length;
      orden = D.gente.map(x => ({ t0: (x[0] + x[1] / 24) / dias * DURACION, ruta: x[2], inv: x[3], p: x[4] }))
        .sort((a, b) => a.t0 - b.t0);
      largo = orden.length;
      posG = new Float32Array(MAX_GENTE * 3); colG = new Float32Array(MAX_GENTE * 3);
      const gg = new THREE.BufferGeometry();
      gg.setAttribute('position', new THREE.BufferAttribute(posG, 3).setUsage(THREE.DynamicDrawUsage));
      gg.setAttribute('color', new THREE.BufferAttribute(colG, 3).setUsage(THREE.DynamicDrawUsage));
      gg.setDrawRange(0, 0);
      const pt = document.createElement('canvas'); pt.width = pt.height = 32;
      const pc = pt.getContext('2d'); pc.fillStyle = '#fff'; pc.beginPath(); pc.arc(16, 16, 13, 0, 7); pc.fill();
      // tamaño fijo en pantalla (px): en Planta la cámara es ortográfica y ahí no hay perspectiva que escale
      gente = new THREE.Points(gg, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, map: textura(pt),
        alphaTest: 0.4, transparent: true, depthWrite: false, toneMapped: false }));
      gente.frustumCulled = false; gente.renderOrder = 8; g.add(gente);
      const cols = (D.colores || []).map(c => new THREE.Color(c));
      orden.forEach(o => { o.c = cols[o.p] || new THREE.Color('#ffffff'); });

      // accesos, entradas y circulaciones verticales
      const pun = D.puntos;
      const marcas = (lista, col, tam, forma) => {
        const p = [];
        lista.forEach(x => p.push(...W(x.p[0], x.p[1], Z.puntos)));
        const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        const cv = document.createElement('canvas'); cv.width = cv.height = 64;
        const c2 = cv.getContext('2d'); c2.fillStyle = col; c2.strokeStyle = '#111'; c2.lineWidth = 6; c2.beginPath();
        if (forma === 'tri') { c2.moveTo(32, 6); c2.lineTo(58, 54); c2.lineTo(6, 54); c2.closePath(); }
        else if (forma === 'cuad') c2.rect(8, 8, 48, 48);
        else c2.arc(32, 32, 24, 0, 7);
        c2.fill(); c2.stroke();
        const m = new THREE.Points(geo, new THREE.PointsMaterial({ size: tam, sizeAttenuation: false, map: textura(cv),
          alphaTest: 0.3, transparent: true, depthWrite: false, toneMapped: false }));
        m.renderOrder = 9; g.add(m);
      };
      marcas(pun.accesos.filter(a => !a.v), '#3fbf6a', 14, 'circ');
      marcas(pun.accesos.filter(a => a.v), '#3f7fbf', 13, 'cuad');
      marcas(pun.entradas, '#f4f1e8', 8, 'circ');
      marcas(pun.verticales, '#f2c230', 11, 'tri');
      pintaPiso(0);
    }

    function pintaPiso(sem) {   // sem: semanas con decimales (0–13)
      const R = D.rejilla, S = D.semanas, w0 = Math.min(S.length - 1, Math.floor(sem)), w1 = Math.min(S.length - 1, w0 + 1);
      const f = sem - w0, a = S[w0], b = S[w1], px = img.data;
      px.fill(0);
      R.mascara.forEach((ix, k) => {
        const v = a[k] + (b[k] - a[k]) * f;
        if (v < 8) return;
        const i = Math.floor(ix / R.nx), j = ix % R.nx;
        color(v, px, ((R.ny - 1 - i) * R.nx + j) * 4);
      });
      ctx.putImageData(img, 0, 0); texPiso.needsUpdate = true;
    }

    function mueveGente() {
      let n = 0;
      // los que empezaron en [t − VIAJE, t]: búsqueda binaria del primero
      let lo = 0, hi = largo;
      while (lo < hi) { const m = (lo + hi) >> 1; if (orden[m].t0 < t - VIAJE) lo = m + 1; else hi = m; }
      for (let k = lo; k < largo && orden[k].t0 <= t && n < MAX_GENTE; k++) {
        const o = orden[k], R = rutas[o.ruta]; if (!R || R.L <= 0) continue;
        let s = (t - o.t0) / VIAJE; if (o.inv) s = 1 - s;
        const d = s * R.L, c = R.cum;
        let i = 1; while (i < c.length - 1 && c[i] < d) i++;
        const f = c[i] > c[i - 1] ? (d - c[i - 1]) / (c[i] - c[i - 1]) : 0;
        const u = R.r[2 * i - 2] + (R.r[2 * i] - R.r[2 * i - 2]) * f, v = R.r[2 * i - 1] + (R.r[2 * i + 1] - R.r[2 * i - 1]) * f;
        const p = W(u, v, Z.gente);
        posG[3 * n] = p[0]; posG[3 * n + 1] = p[1]; posG[3 * n + 2] = p[2];
        colG[3 * n] = o.c.r; colG[3 * n + 1] = o.c.g; colG[3 * n + 2] = o.c.b;
        n++;
      }
      const geo = gente.geometry;
      geo.setDrawRange(0, n); geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
    }

    function ponTiempo(nt) {
      t = Math.max(0, Math.min(DURACION, nt));
      const sem = t / DURACION * 13;
      pintaPiso(sem);
      mueveGente();
      // el cierre: en los últimos 3 s sale el rojo final y los ejes
      const fin = Math.max(0, Math.min(1, (t - (DURACION - 3)) / 3));
      matFin.opacity = fin; ejes.material.opacity = 0.95 * fin; matPiso.opacity = 1 - 0.8 * fin;
      gente.material.opacity = 1 - fin;
      if (hud) {
        const dia = Math.min(D.dias.length - 1, Math.floor(t / DURACION * D.dias.length));
        const x = D.dias[dia];
        hud.barra.style.setProperty('--avance', (t / DURACION * 100).toFixed(2) + '%');
        hud.fecha.textContent = t >= DURACION ? '13 semanas · lo más pisado y los ejes'
          : 'Semana ' + x.s + ' · ' + (DIAS[x.n] || x.n) + (x.ll ? ' · lluvia' : '') + (x.ev && x.ev.length ? ' · ' + x.ev.join(', ') : '');
        hud.cifra.textContent = t >= DURACION ? '' : x.p.toLocaleString('es-MX') + ' personas-viaje' +
          (x.um != null ? ' · mercado al ' + Math.round(x.um * 100) + ' % · cultura al ' + Math.round(x.uc * 100) + ' %' : '');
        hud.play.setAttribute('aria-label', jugando ? 'Pausa' : 'Reproducir');
        hud.play.classList.toggle('circ-hud__play--pausa', jugando);
      }
      pide();
    }

    function armaHud() {
      const el = document.createElement('div'); el.className = 'circ-hud';
      const c = D.cifras;
      el.innerHTML = `
        <div class="circ-hud__fila">
          <button class="circ-hud__play" type="button" aria-label="Reproducir"></button>
          <div class="circ-hud__txt"><b>Circulación · 3 meses</b><span class="circ-hud__fecha"></span><span class="circ-hud__cifra"></span></div>
        </div>
        <div class="circ-hud__barra" role="slider" aria-label="Tiempo" tabindex="0"><i></i></div>
        <ul class="circ-hud__ley">
          <li><i class="circ-l circ-l--gasto"></i>Piso gastado (poco → pelado)</li>
          <li><i class="circ-l circ-l--eje"></i>Ejes de circulación (3 grosores)</li>
          <li><i class="circ-l circ-l--acc"></i>Acceso peatonal <i class="circ-l circ-l--accv"></i>vehicular</li>
          <li><i class="circ-l circ-l--ent"></i>Entrada a edificio</li>
          <li><i class="circ-l circ-l--ver"></i>Circulación vertical (núcleo, escalera)</li>
        </ul>
        <p class="circ-hud__nota">${c.personas_dia.toLocaleString('es-MX')} personas-viaje al día en promedio · se dibuja el ${Math.round(c.muestra * 100)} %.
        Paisaje Boceto 01d, mercado v13, muros y puertas del modelo. Población y rutinas: supuestos.</p>`;
      document.body.appendChild(el);
      hud = { el, play: el.querySelector('.circ-hud__play'), barra: el.querySelector('.circ-hud__barra'),
        fecha: el.querySelector('.circ-hud__fecha'), cifra: el.querySelector('.circ-hud__cifra') };
      hud.play.addEventListener('click', () => {
        if (t >= DURACION) t = 0;
        jugando = !jugando; ultimo = performance.now(); ponTiempo(t);
      });
      const salta = e => {
        const r = hud.barra.getBoundingClientRect();
        jugando = false; ponTiempo((e.clientX - r.left) / r.width * DURACION);
      };
      hud.barra.addEventListener('pointerdown', e => { salta(e); hud.barra.setPointerCapture(e.pointerId); });
      hud.barra.addEventListener('pointermove', e => { if (e.buttons) salta(e); });
      hud.barra.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { jugando = false; ponTiempo(t + (e.key === 'ArrowRight' ? 1 : -1) * DURACION / 13); }
      });
    }

    function activa(si) {
      activo = !!si;
      if (!activo) {
        g.visible = false; jugando = false; if (hud) hud.el.classList.remove('circ-hud--ver'); vivienda(null); pide(); return;
      }
      carga().then(() => {
        if (!activo) return;
        if (!hud) armaHud();
        g.visible = true; hud.el.classList.add('circ-hud--ver'); vivienda(false);
        jugando = true; ultimo = performance.now(); ponTiempo(t >= DURACION ? 0 : t);
      }).catch(e => { console.warn('Sin circulación:', e); });
    }

    function pinta() {
      if (!activo || !jugando || !D) return;
      const ahora = performance.now(), dt = Math.min(0.1, (ahora - ultimo) / 1000); ultimo = ahora;
      if (t + dt >= DURACION) { jugando = false; ponTiempo(DURACION); return; }
      ponTiempo(t + dt);
    }

    return { activa, pinta, grupo: g };
  }

  window.AtlampaCirculacion = { crea };
})();
