/* atlampa-guia.js — pantalla de carga, minimapa discreto, «Ver imágenes objetivo» y guía de entrada (2026-12-10)

   Gabriel: al mandar el link, la gente no sabía qué podía hacer. Al usuario promedio le interesa llegar a la imagen
   objetivo (cómo se verá el predio) antes que a lo arquitectónico; y en el celular tiene que funcionar.

   En todas las páginas:
   · Pantalla de carga «de los depas»: la elevación de un tramo de la vivienda (casi ortogonal, cada capa de profundidad
     apenas corrida). Un haz recorre los módulos como serpiente: primero todos los de la capa de más atrás, nivel por
     nivel, y luego la siguiente hacia el frente; lo que ya pasó se queda encendido y se va apagando. Se va cuando el
     modelo está listo (y el haz ya dio al menos una vuelta). Es la misma para todo lo que carga después (la imagen de
     una vista, el contexto, la circulación, otro apartado): window.AtlampaCarga.pon(clave, texto) / quita(clave); sale
     sólo si tarda más de CARGA_ESPERA ms.
   · Minimapa (la brújula): chico y tenue; tocarlo lo abre (fachadas y zoom) y a los segundos se vuelve a encoger.
     Con el render, sólo el norte y la cámara: mínimo, en la esquina.
   En la general:
   · Las imágenes objetivo: el carrete de las vistas está siempre (también sin el render; atlampa-vistas-ia.js); tocar
     una prende el render y vuela a ella. verRenders() abre la aérea (26).
   · Guía de entrada (sólo la primera vez en ese navegador; ?intro la fuerza), ~12 s, de afuera hacia adentro:
       contexto urbano → la cámara baja al predio sin cortes (el contexto se queda) → el corte baja y sube → zoom a
       una persona y la sigue (ahí se va el contexto) → se aleja a la planta con la circulación (todo tenue) →
       una pista sobre el carrete.
     Tocar el modelo o «Saltar» la termina y deja todo como estaba (ese toque no llega al modelo).
   Referencias: NN/g (tutoriales móviles: mejor mostrar que explicar, una sola pista en contexto); el patrón de
   historias (barra segmentada, tocar para saltar).
   Usa window.AtlampaPagina (atlampa-pagina.js). */
(function () {
  'use strict';
  const GENERAL = (document.body.getAttribute('data-escena') || 'general') === 'general';
  const QUIETO = window.matchMedia('(prefers-reduced-motion: reduce)');
  const PRIMERA = '26';           // la vista con la que abre «Ver imágenes objetivo»: la aérea del conjunto
  const CLAVE = 'atlampa-guia-vista';
  const P = () => window.AtlampaPagina;
  const celular = () => window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const lee = () => { try { return localStorage.getItem(CLAVE); } catch (e) { return '1'; } };
  const guarda = () => { try { localStorage.setItem(CLAVE, '1'); } catch (e) { /* sin almacenamiento */ } };
  const VER = (document.currentScript && document.currentScript.src.split('?')[1]) || '';
  const V = VER ? '?' + VER : '';
  const forzada = /[?&]intro\b/.test(location.search);
  const conHash = location.hash.length > 1;   // (las direcciones para capturas no llevan guía)
  const conGuia = () => GENERAL && !QUIETO.matches && (forzada || (!lee() && !conHash));

  /* ================= pantalla de carga ================= */
  const carga = document.createElement('div');
  carga.className = 'guia-carga';
  carga.innerHTML = '<canvas class="guia-carga__lienzo" aria-hidden="true"></canvas>' +
    '<div class="guia-carga__pie"><b>Atlampa</b><span class="guia-carga__t">Cargando el modelo</span></div>';
  document.body.appendChild(carga);
  const lienzo = carga.querySelector('canvas'), ctx = lienzo.getContext('2d'), cargaT = carga.querySelector('.guia-carga__t');
  // los módulos de vivienda en la elevación larga: horizontal = a lo largo de los volúmenes, vertical = nivel,
  // capa = profundidad (de atrás hacia adelante). El haz recorre cada capa en serpentina, nivel por nivel.
  const CELDAS = (function () {
    const M = window.ATLAMPA_MODULOS;
    if (!M || !M.cajas) return null;
    const g = M.giro * Math.PI / 180, c = Math.cos(g), s = Math.sin(g), com = M.tipos.indexOf('comercio');
    const L = M.cajas.filter(k => k[3] !== com).map(k => ({ x: -k[0] * s + k[1] * c, p: k[0] * c + k[1] * s, n: k[2] }));
    if (!L.length) return null;
    const x0 = Math.min(...L.map(q => q.x)), x1 = Math.max(...L.map(q => q.x)) + M.b;
    const p0 = Math.min(...L.map(q => q.p)), p1 = Math.max(...L.map(q => q.p));
    L.forEach(q => { q.capa = Math.round((p1 - q.p) / M.a); q.x -= x0; });   // capa 0 = la de más atrás
    // (2026-12-10, Gabriel: «más pequeña, sólo una parte del volumen») un tramo de TRAMO módulos del primer volumen
    const xs = [...new Set(L.map(q => Math.round(q.x * 10) / 10))].sort((a, b) => a - b);
    let fin = xs[xs.length - 1] + M.b;
    for (let i = 1; i < xs.length; i++) if (xs[i] - xs[i - 1] > M.b * 1.5) { fin = xs[i - 1] + M.b; break; }
    const TRAMO = 9, ancho = Math.min(fin, TRAMO * M.b) - 0.01;
    const T = L.filter(q => q.x + M.b <= ancho + 0.02 + M.b * 0.5 && q.x < ancho);
    const c0 = Math.min(...T.map(q => q.capa));
    T.forEach(q => { q.capa -= c0; });
    const capas = Math.max(...T.map(q => q.capa)) + 1;
    // orden: capa (de atrás al frente), nivel, y en cada nivel de ida y de vuelta
    T.sort((a, b) => a.capa - b.capa || a.n - b.n || ((a.n % 2) ? b.x - a.x : a.x - b.x));
    const alto = Math.max(...T.map(q => q.n)) + 1;
    return { L: T, ancho: Math.max(...T.map(q => q.x)) + M.b, b: M.b, alto, capas };
  })();
  let tCarga0 = performance.now(), rafC = 0, vueltas = 0;
  function pintaCarga(ahora) {
    rafC = 0;
    if (!carga.isConnected) return;
    const r = Math.min(2, window.devicePixelRatio || 1), w = carga.clientWidth, h = carga.clientHeight;
    if (lienzo.width !== Math.round(w * r) || lienzo.height !== Math.round(h * r)) { lienzo.width = Math.round(w * r); lienzo.height = Math.round(h * r); }
    ctx.setTransform(r, 0, 0, r, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (CELDAS) {
      const C = CELDAS, N = C.L.length, VUELTA = 2600;   // ms por vuelta completa
      // casi ortogonal: cada capa hacia el frente se corre un poco a la izquierda y abajo
      const dx = -0.5, dy = 0.35;
      const altoM = C.alto * 3.3 + C.capas * dy * 4;
      // chica: a lo más 280 px de ancho (40 % de la pantalla) y 30 % del alto
      const esc = Math.min(Math.min(280, w * 0.6) / (C.ancho + C.capas * Math.abs(dx) * 4), (h * 0.3) / altoM);
      const cw = C.b * esc, ch = 3.3 * esc, ox = (w - C.ancho * esc) / 2 + C.capas * 2 * Math.abs(dx) * esc;
      const oy = h * 0.46 + C.alto * ch / 2;
      const t = (ahora - tCarga0) / VUELTA, vuelta = Math.floor(t), cab = (t - vuelta) * N;
      if (vuelta > vueltas) vueltas = vuelta;
      for (let i = 0; i < N; i++) {
        const q = C.L[i];
        const x = ox + q.x * esc + q.capa * dx * 4 * esc, y = oy - (q.n + 1) * ch + q.capa * dy * 4 * esc;
        // cuánto hace que pasó el haz (en celdas); lo que no ha pasado en esta vuelta queda con el rastro de la anterior
        const atras = i <= cab ? cab - i : (vuelta ? cab + N - i : Infinity);
        const brillo = atras === Infinity ? 0 : Math.exp(-atras / Math.max(30, N * 0.25));
        const frente = 0.35 + 0.65 * q.capa / Math.max(1, C.capas - 1);   // las capas de enfrente, más presentes
        ctx.fillStyle = 'rgba(12,13,15,.92)';
        ctx.fillRect(x, y, cw - 1, ch - 1);
        if (brillo > 0.01) {
          ctx.fillStyle = 'rgba(255,92,176,' + (0.08 + 0.55 * brillo) * frente + ')';
          ctx.fillRect(x, y, cw - 1, ch - 1);
        }
        ctx.strokeStyle = 'rgba(255,255,255,' + (0.05 + 0.12 * frente + 0.55 * brillo) + ')';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cw - 2, ch - 2);
        if (atras < 1.5) {   // la cabeza del haz
          ctx.save(); ctx.shadowColor = '#fff'; ctx.shadowBlur = 10; ctx.fillStyle = '#fff';
          ctx.fillRect(x, y, cw - 1, ch - 1); ctx.restore();
        }
      }
    }
    if (inicial) {
      const barra = document.querySelector('.ad-carga');
      if (barra && barra.getAttribute('aria-valuenow')) cargaT.textContent = 'Cargando el modelo · ' + barra.getAttribute('aria-valuenow') + ' %';
      else if (!barra) cargaT.textContent = 'Armando el modelo';
    }
    if (!carga.classList.contains('guia-carga--fuera')) rafC = requestAnimationFrame(pintaCarga);
  }
  let inicial = true, tSale = 0;
  rafC = requestAnimationFrame(pintaCarga);
  function quitaCarga() {
    if (!inicial) return;
    inicial = false;
    if (!pedidas.size) escondeCarga();
  }
  function escondeCarga() {
    if (carga.classList.contains('guia-carga--sale') || carga.classList.contains('guia-carga--fuera')) return;
    carga.classList.add('guia-carga--sale');
    clearTimeout(tSale);
    tSale = setTimeout(() => { cancelAnimationFrame(rafC); rafC = 0; carga.classList.add('guia-carga--fuera'); }, 700);
  }
  function muestraCarga(texto) {
    clearTimeout(tSale);
    cargaT.textContent = texto || 'Cargando';
    const fuera = carga.classList.contains('guia-carga--fuera');
    carga.classList.remove('guia-carga--fuera');
    if (fuera) { tCarga0 = performance.now(); void carga.offsetWidth; }
    carga.classList.remove('guia-carga--sale');
    if (!rafC) rafC = requestAnimationFrame(pintaCarga);
  }
  /* lo que carga después: sale sólo si tarda (CARGA_ESPERA) y, ya puesta, se queda un mínimo (no parpadea) */
  const CARGA_ESPERA = 350, CARGA_MIN = 700;
  const pedidas = new Map();
  let tPuesta = 0, tMuestra = 0;
  window.AtlampaCarga = {
    pon(clave, texto, ya) {
      pedidas.set(clave, texto);
      if (inicial || (!ya && document.body.classList.contains('en-guia'))) return;   // (en la guía no: taparía la animación)
      clearTimeout(tMuestra);
      const pon = () => { if (!pedidas.size) return; tPuesta = performance.now(); muestraCarga([...pedidas.values()].pop()); };
      if (ya) pon(); else tMuestra = setTimeout(pon, CARGA_ESPERA);
    },
    quita(clave) {
      if (!pedidas.delete(clave) || pedidas.size || inicial) return;
      clearTimeout(tMuestra);
      if (carga.classList.contains('guia-carga--fuera') || carga.classList.contains('guia-carga--sale')) return;
      setTimeout(() => { if (!pedidas.size) escondeCarga(); }, Math.max(0, CARGA_MIN - (performance.now() - tPuesta)));
    },
    activa: () => !carga.classList.contains('guia-carga--fuera') && !carga.classList.contains('guia-carga--sale')
  };
  // a otro apartado: la pantalla sale de una vez (la página nueva trae la suya)
  document.addEventListener('click', ev => {
    const a = ev.target.closest && ev.target.closest('a[href]');
    if (!a || ev.defaultPrevented || ev.button || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || a.target === '_blank') return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || !/\.html$|\/$/.test(u.pathname) || (u.pathname === location.pathname && u.search === location.search)) return;
    window.AtlampaCarga.pon('pagina', 'Abriendo ' + ((a.textContent || '').trim() || 'el apartado'), true);
  });
  window.addEventListener('pageshow', ev => { if (ev.persisted) window.AtlampaCarga.quita('pagina'); });

  /* ================= minimapa discreto ================= */
  const camara = document.querySelector('.hud-camara');
  let tMini = 0;
  function abreMini(si) {
    if (!camara) return;
    clearTimeout(tMini);
    camara.classList.toggle('hud-camara--abierta', si);
    if (si) tMini = setTimeout(() => abreMini(false), 3500);
  }
  if (camara) {
    // cerrado, el primer toque sólo lo abre (no nortea ni cambia de fachada)
    camara.addEventListener('click', ev => {
      if (document.body.classList.contains('con-render')) return;
      if (!camara.classList.contains('hud-camara--abierta')) { ev.preventDefault(); ev.stopPropagation(); abreMini(true); }
      else abreMini(true);
    }, true);
    camara.addEventListener('pointerenter', ev => { if (ev.pointerType === 'mouse' && !document.body.classList.contains('con-render')) abreMini(true); });
  }

  if (!GENERAL) {
    // (en los apartados no hay guía: la carga se va con el modelo)
    (async function () {
      for (let i = 0; i < 200; i++) { if (document.body.getAttribute('data-visor-estado') !== 'cargando') break; await espera(250); }
      quitaCarga();
    })();
    return;
  }

  /* ================= las imágenes objetivo ================= */
  // (2026-12-10, Gabriel: el menú sin render es el mismo que con render) ya no hay botón aparte: el carrete de las vistas
  // está siempre arriba (celular) o abajo (escritorio); la pista final lo señala
  const pista = document.createElement('p');
  pista.className = 'guia-pista'; pista.setAttribute('role', 'status'); pista.hidden = true;
  document.body.appendChild(pista);
  function verRenders() {
    termina(true);
    quitaPista();
    const p = P();
    if (!p || !p.listo()) return;
    if (p.prendida('contexto')) p.contexto(false, true);
    p.render(true);
    const ia = p.vistasIA();
    if (ia) ia.ir(PRIMERA);
  }

  /* la pista final: una sola, junto al carrete */
  let tPista = 0;
  function muestraPista() {
    if (!document.querySelector('.ia-barra.ia-barra--ver')) return;
    pista.innerHTML = '<b>' + (celular() ? 'Toca' : 'Elige') + ' una imagen</b> para ver cómo se verá.<span>' +
      (celular() ? 'Arrastra para girar · pellizca para acercar · toca un edificio para entrar'
        : 'Arrastra para girar · rueda para acercar · clic en un edificio para entrar') + '</span>';
    pista.hidden = false;
    document.body.classList.add('guia-llama');
    clearTimeout(tPista);
    tPista = setTimeout(quitaPista, 8000);
    setTimeout(() => window.addEventListener('pointerdown', quitaPista, { once: true, capture: true }), 600);
  }
  function quitaPista() { clearTimeout(tPista); pista.hidden = true; document.body.classList.remove('guia-llama'); }

  /* ================= la guía ================= */
  const PASOS = [
    { k: 'Col. Atlampa · Cuauhtémoc, CDMX', t: 'Un predio entre Fresno, Sabino, Clavel y Eulalia Guzmán.' },
    { k: 'El proyecto', t: 'Vivienda, mercado, arte y cultura, industria y paisaje, unidos por el aro.' },
    { k: 'Corte', t: 'Córtalo a cualquier altura.' },
    { k: 'Personas', t: 'Sigue a quien lo habita…' },
    { k: 'Circulación', t: '…y mira por dónde se recorre en tres meses.' }
  ];
  const capa = document.createElement('div');
  capa.className = 'guia';
  capa.innerHTML = '<div class="guia__barras">' + PASOS.map(() => '<i><b></b></i>').join('') + '</div>' +
    '<button class="guia__saltar" type="button">Saltar</button>' +
    '<div class="guia__texto" aria-live="polite"><p class="guia__k"></p><p class="guia__t"></p></div>';
  document.body.appendChild(capa);
  const barras = [...capa.querySelectorAll('.guia__barras i')];
  capa.querySelector('.guia__saltar').addEventListener('click', () => termina());

  let tok = 0, corriendo = false, antes = null;
  function paso(i, ms) {
    capa.querySelector('.guia__k').textContent = PASOS[i].k;
    capa.querySelector('.guia__t').textContent = PASOS[i].t;
    const tx = capa.querySelector('.guia__texto');
    tx.classList.remove('guia__texto--ver'); void tx.offsetWidth; tx.classList.add('guia__texto--ver');
    barras.forEach((b, j) => {
      const r = b.firstChild;
      r.style.transition = 'none';
      r.style.width = j < i ? '100%' : '0%';
      if (j === i) { void r.offsetWidth; r.style.transition = 'width ' + ms + 'ms linear'; r.style.width = '100%'; }
    });
  }
  const suave = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
  // una animación de ms con paso(k, ahora); false si la guía se cortó
  function anima(ms, cada, t) {
    return new Promise(ok => {
      const ini = performance.now();
      (function cuadro(ahora) {
        if (t !== tok) { ok(false); return; }
        const k = Math.min(1, (ahora - ini) / ms);
        cada(k, ahora);
        if (k < 1) requestAnimationFrame(cuadro); else ok(true);
      })(ini);
    });
  }
  // el corte: a la mitad del nivel 4 de la vivienda (misma cuenta que CORTE_LIM de atlampa-3d.js)
  function corteNivel4() {
    const M = window.ATLAMPA_MODULOS;
    if (!M || !M.z0 || !M.alto || !M.paso) return 0.78;
    const arriba = Math.max(14, M.z0 + 8 * M.alto), y = M.z0 + 3 * M.paso + 1.4;
    return Math.max(0, Math.min(1, (y + 14) / (arriba + 14)));
  }
  // deja el modelo como estaba antes de la guía
  function limpia() {
    const p = P();
    if (!p || !antes) return;
    p.capa('circulacion', antes.circulacion);
    p.capa('personas', antes.personas);
    p.restableceCortes();
    if (!antes.contexto && p.prendida('contexto')) p.contexto(false);
    if (antes.cam && p.dib()) p.dib().camaraIA(antes.cam, null);
    antes = null;
  }
  function termina(sinPista) {
    if (!corriendo) return;
    tok++; corriendo = false;
    limpia();
    capa.classList.remove('guia--ver');
    document.body.classList.remove('en-guia');
    quitaCarga();
    guarda();
    if (!sinPista) setTimeout(muestraPista, 400);
  }
  async function guia() {
    const p = P(), d = p && p.dib();
    if (!p || !d || corriendo) return;
    const t = ++tok; corriendo = true;
    const sigue = () => t === tok;
    antes = { contexto: p.prendida('contexto'), personas: p.prendida('personas'), circulacion: p.prendida('circulacion') };
    document.body.classList.add('en-guia');
    // (el encuadre del predio, sin contexto: a donde baja la cámara y a donde se regresa al final)
    if (!antes.contexto) antes.cam = d.camaraEstado();
    // 0. de afuera hacia adentro: el contexto se pone de golpe (todavía tras la pantalla de carga) y ahí empieza
    p.contexto(true, true);
    for (let i = 0; i < 30 && sigue() && d.contextoListo && !d.contextoListo(); i++) await espera(100);
    await espera(250); if (!sigue()) return;
    quitaCarga();
    capa.classList.add('guia--ver');
    // 1. la colonia (1.8 s)
    paso(0, 1800);
    await espera(1800); if (!sigue()) return;
    // 2. baja al predio (1.6 s): sólo la cámara; el contexto se queda (apagarlo rehacía el encuadre: «como si se
    //    volviera a cargar»), y se va más adelante, con la cámara encima de una persona
    paso(1, 1600);
    if (!antes.cam) { p.contexto(false); await espera(1600); if (!sigue()) return; antes.cam = d.camaraEstado(); }
    else {
      const cx = d.camaraEstado(), c1 = antes.cam, daz = ((((c1.az - cx.az) % 360) + 540) % 360) - 180;
      if (!(await anima(1600, k => {
        const s = suave(k);
        d.camaraIA({ c: cx.c.map((v, i) => v + (c1.c[i] - v) * s), h: cx.h * Math.pow(c1.h / cx.h, s), az: cx.az + daz * s, el: cx.el + (c1.el - cx.el) * s }, null);
      }, t))) return;
    }
    // 3. el corte baja hasta el nivel 4 y sube, rápido (1.5 s)
    paso(2, 1500);
    const t4 = corteNivel4();
    if (!(await anima(650, k => p.corte('y', 1 + (t4 - 1) * suave(k)), t))) return;
    await espera(250); if (!sigue()) return;
    if (!(await anima(500, k => p.corte('y', t4 + (1 - t4) * suave(k)), t))) return;
    p.restableceCortes();
    // 4. zoom a una persona y la sigue (~4.2 s)
    paso(3, 4200);
    p.capa('personas', true);
    await espera(120); if (!sigue()) return;
    const donde = d.personaGuia ? d.personaGuia() : null;
    if (donde) {
      const c0 = antes.cam, H = 7, EL = 30;
      let c = donde();
      if (!(await anima(1100, k => {
        c = donde(); const s = suave(k);
        d.camaraIA({ c: [c0.c[0] + (c[0] - c0.c[0]) * s, c0.c[1] + (c[1] + 0.9 - c0.c[1]) * s, c0.c[2] + (c[2] - c0.c[2]) * s],
          h: c0.h * Math.pow(H / c0.h, s), el: c0.el + (EL - c0.el) * s }, null);
      }, t))) return;
      // ya encima de la persona, el contexto se va sin que se note
      if (!antes.contexto && p.prendida('contexto')) p.contexto(false, true);
      // la sigue (con un poco de retraso, como cámara en mano)
      let f = donde();
      if (!(await anima(3100, () => {
        c = donde(); f = f.map((v, i) => v + (c[i] - v) * 0.12);
        d.camaraIA({ c: [f[0], f[1] + 0.9, f[2]], h: H }, null);
      }, t))) return;
    } else { if (!antes.contexto && p.prendida('contexto')) p.contexto(false); await espera(2500); }
    if (!sigue()) return;
    // 5. se aleja y la circulación se acelera: a la planta, todo tenue (~3 s)
    paso(4, 3000);
    const cf = d.camaraEstado(), c0 = antes.cam;
    if (!(await anima(900, k => {
      const s = suave(k);
      d.camaraIA({ c: cf.c.map((v, i) => v + (c0.c[i] - v) * s), h: cf.h * Math.pow(c0.h / cf.h, s), el: cf.el + (c0.el - cf.el) * s }, null);
    }, t))) return;
    p.capa('personas', antes.personas);
    p.capa('circulacion', true);
    await espera(2300); if (!sigue()) return;
    termina();
  }
  // tocar el modelo durante la guía la termina: el usuario ya quiere moverlo él
  // (ese toque no llega al modelo: antes entraba al edificio que estuviera debajo)
  const traga = ev => { ev.stopPropagation(); ev.preventDefault(); };
  document.addEventListener('pointerdown', ev => {
    if (!corriendo || ev.target.closest('.guia')) return;
    termina(); traga(ev);
    ['pointerup', 'click'].forEach(tipo => window.addEventListener(tipo, traga, { capture: true, once: true }));
    setTimeout(() => ['pointerup', 'click'].forEach(tipo => window.removeEventListener(tipo, traga, true)), 700);
  }, true);
  document.addEventListener('keydown', ev => { if (corriendo && ev.key === 'Escape') termina(); });

  /* ================= arranque: cuando el modelo ya se armó ================= */
  (async function () {
    for (let i = 0; i < 180; i++) {   // hasta ~45 s
      const p = P();
      if (document.body.getAttribute('data-visor-estado') === 'falla') { quitaCarga(); return; }
      if (p && p.listo()) break;
      await espera(250);
    }
    if (!P() || !P().listo()) { quitaCarga(); return; }
    // (el haz da al menos una vuelta: la carga se lee)
    while (performance.now() - tCarga0 < 2600) await espera(100);
    document.body.classList.add('guia-lista');
    const p = P();
    if (conGuia() && !p.aislado() && !p.render() && !document.body.classList.contains('modo-presentacion')) guia().catch(e => { console.warn('Guía:', e); termina(true); });
    else { quitaCarga(); if (!lee() && GENERAL) { guarda(); setTimeout(muestraPista, 600); } }
  })();
  window.AtlampaGuia = { guia, termina, verRenders };
})();
