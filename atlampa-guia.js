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
  /* (2026-12-13, Gabriel: «súper simplificada… quitar layers, cubitos, más pequeña y que cargue menos») un tramo de
     6 × 3 módulos, una sola capa, hecho sólo con CSS: el haz rosa recorre en serpentina con animaciones de opacidad
     que corre la tarjeta gráfica, así que no le quita tiempo al modelo que se está armando. Ya no hay vuelta mínima:
     se va en cuanto el modelo está listo. */
  const carga = document.createElement('div');
  carga.className = 'guia-carga';
  const COLS = 6, FILAS = 3, N_CEL = COLS * FILAS;
  let celdas = '';
  for (let f = 0; f < FILAS; f++) for (let c = 0; c < COLS; c++) {
    // orden del haz: de abajo hacia arriba, de ida y de vuelta
    const fila = FILAS - 1 - f, i = fila * COLS + (fila % 2 ? COLS - 1 - c : c);
    celdas += '<i style="--i:' + i + '"></i>';
  }
  carga.innerHTML = '<div class="guia-carga__mod" aria-hidden="true" style="--n:' + N_CEL + '">' + celdas + '</div>' +
    '<div class="guia-carga__pie"><b>Atlampa</b><span class="guia-carga__t">Cargando</span></div>';
  document.body.appendChild(carga);
  const cargaT = carga.querySelector('.guia-carga__t');
  // el avance de la carga inicial (lo lee de la barra de siempre, que queda debajo), sin cuadro por cuadro
  const tAvance = setInterval(() => {
    if (!inicial) { clearInterval(tAvance); return; }
    const barra = document.querySelector('.ad-carga'), v = barra && barra.getAttribute('aria-valuenow');
    cargaT.textContent = v ? 'Cargando · ' + v + ' %' : barra ? 'Cargando' : 'Armando el modelo';
  }, 300);
  let inicial = true, tSale = 0;
  function quitaCarga() {
    if (!inicial) return;
    inicial = false;
    if (!pedidas.size) escondeCarga();
  }
  function escondeCarga() {
    if (carga.classList.contains('guia-carga--sale') || carga.classList.contains('guia-carga--fuera')) return;
    carga.classList.add('guia-carga--sale');
    clearTimeout(tSale);
    tSale = setTimeout(() => carga.classList.add('guia-carga--fuera'), 450);
  }
  function muestraCarga(texto) {
    clearTimeout(tSale);
    cargaT.textContent = texto || 'Cargando';
    carga.classList.remove('guia-carga--fuera');
    void carga.offsetWidth;
    carga.classList.remove('guia-carga--sale');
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
    terminaIntro();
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

  /* ================= la intro: un video de 10 s ================= */
  /* (2026-12-13, Gabriel: «sin nada de texto… una animación completamente fluida de principio a fin, de 10 s, y
     pregrabada para que no se anime todo y no pese») una sola toma, grabada del mismo visor con
     herramientas/graba-intro.js: de la colonia al predio, el corte baja y sube, a una persona en el aro y de regreso
     al encuadre con que abre el visor (por eso el paso al modelo no se nota). Corre mientras el modelo carga detrás;
     si al terminar todavía no está, queda la pantalla de carga. Hay dos tomas: vertical (celular) y horizontal.
     Tocar o Esc la termina. */
  const INTRO = window.matchMedia('(orientation: portrait)').matches ? 'intro/intro-movil' : 'intro/intro-escritorio';
  let intro = null, pistaPendiente = false;
  function terminaIntro() {
    if (!intro) return;
    const v = intro; intro = null;
    guarda();
    document.body.classList.remove('en-guia');
    v.classList.add('guia-video--sale');
    setTimeout(() => { const vid = v.querySelector('video'); if (vid) vid.pause(); v.remove(); }, 450);
    // si el modelo ya está, la carga se va; si no, se queda hasta que esté (el arranque la quita)
    if (P() && P().listo()) { quitaCarga(); setTimeout(muestraPista, 600); } else pistaPendiente = true;
  }
  if (conGuia()) {
    intro = document.createElement('div');
    intro.className = 'guia-video';
    intro.innerHTML = '<video muted playsinline autoplay preload="auto" disablepictureinpicture poster="' + INTRO + '.jpg' + V + '">' +
      '<source src="' + INTRO + '.mp4' + V + '" type="video/mp4"></video>';
    document.body.appendChild(intro);
    document.body.classList.add('en-guia');
    const vid = intro.querySelector('video');
    vid.addEventListener('ended', terminaIntro);
    vid.addEventListener('error', terminaIntro, true);
    const pr = vid.play();
    if (pr && pr.catch) pr.catch(terminaIntro);   // (sin reproducción automática: directo al modelo)
    // si la red no la deja empezar en 3 s, no se espera
    setTimeout(() => { if (intro && vid.currentTime < 0.05) terminaIntro(); }, 3000);
    // tocar en cualquier lugar la termina (ese toque no llega al modelo)
    const traga = ev => { ev.stopPropagation(); ev.preventDefault(); };
    intro.addEventListener('pointerdown', ev => {
      traga(ev); terminaIntro();
      ['pointerup', 'click'].forEach(tipo => window.addEventListener(tipo, traga, { capture: true, once: true }));
      setTimeout(() => ['pointerup', 'click'].forEach(tipo => window.removeEventListener(tipo, traga, true)), 700);
    });
  }
  document.addEventListener('keydown', ev => { if (intro && ev.key === 'Escape') terminaIntro(); });

  /* ================= arranque: cuando el modelo ya se armó ================= */
  (async function () {
    for (let i = 0; i < 180; i++) {   // hasta ~45 s
      const p = P();
      if (document.body.getAttribute('data-visor-estado') === 'falla') { terminaIntro(); quitaCarga(); return; }
      if (p && (p.listo() || document.body.getAttribute('data-visor-estado') === 'listo')) break;   // (también si ya se entró a la historia)
      await espera(250);
    }
    document.body.classList.add('guia-lista');
    if (intro) return;   // (la intro, al terminar, quita la carga)
    quitaCarga();
    if ((pistaPendiente || !lee()) && P() && P().listo()) { guarda(); setTimeout(muestraPista, 600); }
  })();
  window.AtlampaGuia = { termina: terminaIntro, verRenders };
})();
