/* ============================================================
   ATLAMPA — conexión de cada página con el dibujo
   Sirve a todas las páginas: la general (index.html) y la de cada apartado
   (estacionamiento.html, comercio.html…). La escena sale de
   <body data-escena="…">; sin ella, la general.

   Cámara (como en Rhino; el minimapa sólo indica)
     arrastrar con el botón derecho (o el izquierdo): orbita alrededor de lo
       que se mira; de lado gira, arriba / abajo la altura
     Shift + arrastrar, botón central o dos dedos: mueve
     rueda o pellizco: zoom hacia lo que está bajo el cursor · doble clic: encuadre
     flechas (con el dibujo enfocado): giran y suben la cámara

   Ir de un apartado a otro no recarga la página: el dibujo se desarma (la
   escena vieja se levanta y se va), se trae el HTML del apartado (ya
   precargado) para la cabeza y la columna lateral, se arma la escena nueva y
   cae a su lugar. La dirección cambia (history.pushState), así que cada
   apartado sigue siendo su propia página: se puede abrir directo, recargar o
   regresar con el botón del navegador. Mientras corre la animación no se
   puede mover la cámara, hacer zoom ni picar nada. Si no se puede traer el
   HTML (abierto como archivo), se navega como siempre y la página nueva se
   arma al llegar.

   Tablero (igual en todas las páginas): menús arriba, minimapa en la
   esquina, ficha del apartado.
     Propuesto  Predio completo y cada parte (vivienda, comercio, industria,
                arte y cultura, aro, paisajismo, estacionamiento, estructura);
                picar una abre su submenú: Inspeccionar (va a su apartado; la
                vivienda se resalta y la estructura se prende) y Ocultar /
                Mostrar. La estructura empieza oculta.
     Capas      Paisaje, Sol, Contexto urbano.
     Diagramas  Accesos, Personas, Flujos, Árboles, Postes.
     Vista      Color, Perspectiva, Mapa Nolli, Estilo, Resaltar.
     Leyenda    Espuela, Banqueta, Agua.
   Lo prendido y lo oculto no cambian al pasar de un apartado a otro.
   Picar una parte del modelo (o Inspeccionar) abre su apartado; en él
   lo demás del predio queda como referencia tenue. Contexto urbano (sólo en
   la general): la cámara se aleja despacio mientras el contexto se arma en
   tandas, y cuando está listo se va de golpe hasta el contexto entero.
   Aislar (doble clic en una parte, o Aislar en Propuesto): se queda sólo ese
   uso (todo lo demás se quita), la vista pasa a axonométrica, se vuelve a
   dibujar a mano y la barra de menús cambia: Partes (cada una se oculta o se
   desplaza; despiece completo), Vista (Color, Perspectiva, Estilo) y Salir
   (o Esc). Un clic en una parte espera un instante por si es doble clic.
   En Comercio, doble clic sobre la nave norte la abre: sólo quedan ella y el
   aro, la cubierta sube y los muros bajan para ver el interior; Esc o doble
   clic en el vacío, todo regresa.
   Las escenas se dibujan como a mano (atlampa-3d.js): al cambiar de apartado
   lo viejo se borra hacia el apartado nuevo, la cámara vuela de un encuadre
   al otro y lo nuevo se traza desde ahí (ya se puede mover mientras).
   Un solo bucle rAF: corre mientras algo se mueve y se detiene solo. Con
   movimiento reducido no hay animaciones: la escena cambia de golpe.
   #contexto, #flujos, #arboles, #postes, #personas, #color, #sinmodulos,
   #resalta=publico, #estructura, #sol, #aisla=comercio, #az=135, #el=20 en la
   dirección (para capturas).
   ============================================================ */
(function () {
  'use strict';

  var svg = document.querySelector('[data-dibujo]');
  if (!svg || !window.AtlampaGeo) return;
  var PAGINAS = { general: 'index.html', estacionamiento: 'estacionamiento.html', comercio: 'comercio.html',
    industria: 'industria.html', cultura: 'cultura.html', aro: 'aro.html', paisajismo: 'paisajismo.html' };
  var NOMBRES = { estacionamiento: 'Estacionamiento', comercio: 'Comercio', industria: 'Industria', cultura: 'Arte y cultura', aro: 'Aro', paisajismo: 'Paisajismo' };
  var ARMA = 1400, DESARMA = 450;   // ms: dibujar la escena nueva y borrar la vieja
  var ESCENA = document.body.getAttribute('data-escena') || 'general', GENERAL = ESCENA === 'general';
  var quieto = window.matchMedia('(prefers-reduced-motion: reduce)');
  var trabajo = svg.parentNode, pagina = document.querySelector('.ad-pagina');
  var zona = trabajo;   // ratón, teclado y tamaño: el contenedor (adentro va el SVG o el lienzo 3D)
  zona.tabIndex = 0;
  // El dibujo: atlampa-3d.js (Three.js); los datos del sitio, atlampa-geo.js.
  var VER = (document.currentScript && document.currentScript.src.split('?')[1]) || '';
  var estiloAct = 'plano', perspAct = false;
  // la vista renderizada (atlampa-render.js): se queda prendida al cambiar de apartado
  var renderAct = (function () { try { return JSON.parse(sessionStorage.getItem('atlampa-render')) === true; } catch (e) { return false; } })();
  var fachadaAct = 'norte', antesElevacion = null;
  var AZ_FACHADA = { norte: 180, sur: 0, este: 270, oeste: 90 };
  var antesNolli = null, NORTE_ARRIBA = -9.96;   // azimut con el norte arriba (el modelo está girado 9.96°)
  function creaDibujo() {
    var d = window.Atlampa3D.crea(svg, { escena: ESCENA, az: azMeta, el: elMeta });
    d.estilo(estiloAct); d.perspectiva(perspAct);
    if (renderAct && d.render) d.render(true);
    return d;
  }
  var dib = null;

  function guarda(k, v) { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* sin almacenamiento */ } }
  function lee(k, borra) { try { var v = sessionStorage.getItem(k); if (borra) sessionStorage.removeItem(k); return v ? JSON.parse(v) : null; } catch (e) { return null; } }
  // (2026-12-01) cortes y cámara sólo pasan de un apartado a otro; al abrir o recargar la página se empieza limpio
  // (antes sobrevivían a la recarga en la misma pestaña y la vista salía cambiada sin que nada lo dijera)
  if (!lee('atlampa-transicion')) { try { sessionStorage.removeItem('atlampa-cortes'); sessionStorage.removeItem('atlampa-camara'); } catch (e) { /* sin almacenamiento */ } }

  /* ---------- Salud del visor (2026-12-01) ----------
     Que nunca quede a medias en silencio: la carga se reintenta y muestra su avance; cualquier falla (de un módulo,
     del trabajo de fondo, de la tarjeta de video) se avisa abajo a la izquierda con «Recargar»; si la tarjeta suelta
     el contexto, la escena se vuelve a armar sola; si una animación no acaba, se termina de golpe. Un aviso aparte dice
     cuando la vista no está como al abrir (algo oculto, sin color, un corte…) y la deja como al abrir con un clic.
     body[data-visor-estado] = cargando | listo | falla, para herramientas/prueba-visor.py.
     Pruebas: ?falla=bin (no baja el modelo), ?falla=fondo (falla una tarea de fondo); en consola, AtlampaSalud. */
  var fallas = [], avisoEl = null, estadoEl = null, cambiosEl = null;
  function ponEstado(e) { document.body.setAttribute('data-visor-estado', e); }
  ponEstado('cargando');
  function caja() {
    if (!estadoEl) {
      estadoEl = document.createElement('div');
      estadoEl.className = 'ad-estado';
      estadoEl.setAttribute('role', 'status');
      estadoEl.setAttribute('aria-live', 'polite');
      document.body.appendChild(estadoEl);
    }
    return estadoEl;
  }
  function recarga() { location.reload(); }
  function avisa(texto, op) {
    op = op || {};
    if (!avisoEl) { avisoEl = document.createElement('div'); avisoEl.className = 'ad-aviso'; caja().insertBefore(avisoEl, caja().firstChild); }
    avisoEl.className = 'ad-aviso' + (op.tipo ? ' ad-aviso--' + op.tipo : '');
    avisoEl.innerHTML = '';
    var t = document.createElement('span'); t.textContent = texto; avisoEl.appendChild(t);
    if (op.recargar) { var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Recargar'; b.addEventListener('click', recarga); avisoEl.appendChild(b); }
    var x = document.createElement('button'); x.type = 'button'; x.className = 'ad-aviso__x'; x.setAttribute('aria-label', 'Cerrar aviso'); x.textContent = '×';
    x.addEventListener('click', quitaAviso); avisoEl.appendChild(x);
  }
  function quitaAviso() { if (avisoEl) { avisoEl.remove(); avisoEl = null; } }
  function reportaFalla(donde, e) {
    var msj = String((e && e.message) || e || '');
    fallas.push({ donde: donde, mensaje: msj, t: Math.round(performance.now()) });
    document.body.setAttribute('data-visor-fallas', String(fallas.length));
    if (document.body.getAttribute('data-visor-estado') !== 'cargando') ponEstado('falla');
    avisa('Una parte del modelo no se armó bien (' + donde + '). Recarga la página para verlo completo.', { tipo: 'falla', recargar: true });
  }
  window.addEventListener('atlampa:falla', function (ev) { reportaFalla(ev.detail.donde, ev.detail.mensaje); });
  // errores sueltos de nuestros scripts (no los de extensiones del navegador)
  window.addEventListener('error', function (ev) {
    if (ev.filename && ev.filename.indexOf(location.origin) === 0) reportaFalla('script', ev.error || ev.message);
  });
  window.addEventListener('unhandledrejection', function (ev) { reportaFalla('tarea', ev.reason); });
  var modoPresentacion = lee('atlampa-modo-presentacion') === true;
  var historiaActiva = false;
  var historiaPresentacionAnterior = null;
  var historiaAviso = document.createElement('div');
  historiaAviso.className = 'ad-historia-espera';
  historiaAviso.setAttribute('role', 'status');
  historiaAviso.setAttribute('aria-live', 'polite');
  // Etapa 1 de la presentación final: por ahora vacía (sin aviso). La preexistencia
  // esquemática de Luis sigue disponible en dib.historiaModo(true) para usarla
  // como slide más adelante; ver PRESENTACION FINAL/CONTEXTO.md.
  historiaAviso.innerHTML = '';
  trabajo.appendChild(historiaAviso);
  var HIST = null;   // la presentación (atlampa-historia.js), al entrar
  function estadoHistoria() {
    var e = HIST && historiaActiva ? HIST.estado() : null;
    return { ok: true, storyMode: historiaActiva, storyStage: historiaActiva ? 'etapa1' : null,
      storyStep: e ? e.slide : null, storySlide: e ? e.id : null, storySlides: HIST ? HIST.total : null,
      storyTransitioning: !!(e && e.volando), sceneReady: !!(e && e.listo), visibleElements: 0,
      storyAvailableActions: historiaActiva ? ['nextSlide', 'previousSlide', 'goToSlide', 'exitStoryMode'] : [] };
  }
  // la cámara la mueve la presentación: la página retoma su giro y su altura
  function sincronizaHistoria() {
    if (!dib || !dib.azimut) return;
    az = azMeta = dib.azimut(); el = elMeta = dib.elevacion();
    if (ponMini) ponMini(az);
    escala();
  }
  // (las vistas de IA del render también mueven la cámara por su cuenta: atlampa-vistas-ia.js)
  window.addEventListener('atlampa-camara', sincronizaHistoria);
  function pasoHistoria(f) {
    if (!historiaActiva || !HIST) return { ok: false, reason: historiaActiva ? 'not_ready' : 'story_mode_inactive' };
    f(HIST);
    return estadoHistoria();
  }
  function entrarHistoria() {
    if (historiaActiva) return { ok: true, alreadyActive: true, ...estadoHistoria() };
    if (!modoPresentacion) return { ok: false, reason: 'requires_presentation_mode' };
    if (!dib || !dib.historiaModo || yendo) return { ok: false, reason: 'not_ready' };
    if (ESCENA !== 'general' || aislado) return { ok: false, reason: 'requires_predio' };
    if (urbanRotationActive) stopUrbanRotation();
    if (prendida('contexto')) ponContexto(false, true);   // la presentación trae su propia colonia
    cierraMenus(); cierraDatos(true); tooltip(null);
    historiaActiva = true;
    if (dib.render) dib.render(false);   // (la presentación va con el dibujo del visor)
    dib.historia().then(function (h) {
      HIST = h;
      if (historiaActiva) h.entra({ mueve: function () { if (ponMini && dib.azimut) ponMini(dib.azimut()); }, fin: sincronizaHistoria });
    }, function (e) { console.error('Modo historia', e); salirHistoria(); });
    document.body.classList.add('modo-historia');
    [].forEach.call(document.querySelectorAll('[data-modo-historia]'), function (b) { b.setAttribute('aria-pressed', 'true'); });
    return estadoHistoria();
  }
  function salirHistoria() {
    if (!historiaActiva) return { ok: true, alreadyInactive: true, ...estadoHistoria() };
    if (dib && dib.historiaModo) dib.historiaModo(false);   // por si una slide encendió la preexistencia
    if (HIST) HIST.sale({ fin: sincronizaHistoria });
    historiaActiva = false;
    if (dib && dib.render && renderAct) dib.render(true);
    document.body.classList.remove('modo-historia');
    [].forEach.call(document.querySelectorAll('[data-modo-historia]'), function (b) { b.setAttribute('aria-pressed', 'false'); });
    historiaPresentacionAnterior = null;
    return estadoHistoria();
  }
  function previsualizaHistoria() {
    if (historiaActiva) {
      var antes = historiaPresentacionAnterior;
      salirHistoria();
      if (antes === false) ponModoPresentacion(false);
      return estadoHistoria();
    }
    var antes = modoPresentacion;
    if (!antes) ponModoPresentacion(true);
    var resultado = entrarHistoria();
    if (resultado.ok) historiaPresentacionAnterior = antes;
    else if (!antes) ponModoPresentacion(false);
    return resultado;
  }
  window.AtlampaHistoria = { enter: entrarHistoria, exit: salirHistoria, preview: previsualizaHistoria, getState: estadoHistoria,
    next: function () { return pasoHistoria(function (h) { h.siguiente(); }); },
    previous: function () { return pasoHistoria(function (h) { h.anterior(); }); },
    goTo: function (n) { return pasoHistoria(function (h) { h.ir(n); }); } };
  document.body.classList.toggle('modo-presentacion', modoPresentacion);
  function ponRender(si) {
    renderAct = !!si;
    if (renderAct) tooltip(null);
    if (dib && dib.render) dib.render(renderAct && !historiaActiva);
    [].forEach.call(document.querySelectorAll('[data-modo-render]'), function (b) { b.setAttribute('aria-pressed', String(renderAct)); });
    guarda('atlampa-render', renderAct);
    document.body.classList.toggle('con-render', renderAct);
  }
  document.body.classList.toggle('con-render', renderAct);
  // (el botón fijo de la barra, al día con lo guardado: el render sigue prendido al recargar)
  [].forEach.call(document.querySelectorAll('[data-modo-render]'), function (b) { b.setAttribute('aria-pressed', String(renderAct)); });
  /* Recorrido de vistas (2026-12-08, Gabriel: «sólo un play y pausa»): play prende el render si hace falta y recorre
     las vistas FR sin fin (5 s cada render); pausa lo detiene y deja el render como está. */
  var recorridoAct = false;
  function alternaRecorrido() {
    var ia = dib && dib.vistasIA && dib.vistasIA();
    if (!ia) return;
    if (ia.enRecorrido()) { ia.paraRecorrido(); return; }
    if (historiaActiva) return;
    if (!renderAct) ponRender(true);
    ia.recorrido();
  }
  window.addEventListener('atlampa-recorrido', function (ev) {
    recorridoAct = !!(ev.detail && ev.detail.activo);
    [].forEach.call(document.querySelectorAll('[data-recorrido]'), function (b) {
      b.setAttribute('aria-pressed', String(recorridoAct));
      b.title = recorridoAct ? 'Pausar el recorrido de vistas' : 'Recorrido de vistas: play / pausa (renderiza cada vista 5 s, sin fin)';
    });
  });
  function ponModoPresentacion(si) {
    if (urbanRotationActive) stopUrbanRotation();
    if (!si && historiaActiva) salirHistoria();
    modoPresentacion = !!si;
    if (modoPresentacion) { cierraMenus(); cierraDatos(true); tooltip(null); }
    document.body.classList.toggle('modo-presentacion', modoPresentacion);
    [].forEach.call(document.querySelectorAll('[data-modo-presentacion]'), function (b) {
      b.setAttribute('aria-pressed', String(modoPresentacion));
    });
    guarda('atlampa-modo-presentacion', modoPresentacion);
    // antes de presentar: si algo falló o la vista no está como al abrir, se dice una vez
    if (modoPresentacion) {
      if (fallas.length) avisa('Ojo antes de presentar: una parte del modelo no se armó bien. Recarga la página.', { tipo: 'falla', recargar: true });
      actualizaCambios();
    }
  }
  // (2026-12-13, Gabriel) en el celular no hay F8: con todo escondido queda un solo botón, tenue, para volver a verlos
  var muestraHud = document.createElement('button');
  muestraHud.type = 'button';
  muestraHud.className = 'hud-muestra';
  muestraHud.setAttribute('aria-label', 'Mostrar los botones');
  muestraHud.title = 'Mostrar los botones';
  muestraHud.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  muestraHud.addEventListener('click', function (ev) { ev.stopPropagation(); ponModoPresentacion(false); });
  document.body.appendChild(muestraHud);
  window.AtlampaPresentacion = {
    activar: function () { ponModoPresentacion(true); },
    desactivar: function () { ponModoPresentacion(false); },
    alternar: function () { ponModoPresentacion(!modoPresentacion); },
    activo: function () { return modoPresentacion; }
  };
  var cortes = lee('atlampa-cortes') || { x: 1, y: 1, z: 1, ix: false, iz: false };
  ['x', 'y', 'z'].forEach(function (eje) { if (typeof cortes[eje] !== 'number') cortes[eje] = 1; });
  cortes.ix = !!cortes.ix; cortes.iz = !!cortes.iz;
  function corteInvertido(eje) { return eje === 'x' ? cortes.ix : eje === 'z' ? cortes.iz : false; }

  function reflejaCorte(eje) {
    var t = Math.max(0, Math.min(1, cortes[eje])), s = document.querySelector('[data-corte-eje="' + eje + '"]');
    var o = document.querySelector('[data-corte-valor="' + eje + '"]');
    if (s) s.value = String(Math.round(t * 100));
    if (o) o.textContent = t >= 0.999 ? 'Completo' : Math.round(t * 100) + '%';
    if (eje === 'x' || eje === 'z') {
      var inv = corteInvertido(eje), nombres = eje === 'z' ? ['Sur', 'Norte'] : ['Este', 'Oeste'];
      if (inv) nombres.reverse();
      var desde = document.querySelector('[data-corte-desde="' + eje + '"]'), hasta = document.querySelector('[data-corte-hasta="' + eje + '"]');
      var nombre = document.querySelector('[data-corte-direccion="' + eje + '"]'), boton = document.querySelector('[data-corte-invierte="' + eje + '"]');
      if (desde) desde.textContent = nombres[0].charAt(0);
      if (hasta) hasta.textContent = nombres[1].charAt(0);
      if (nombre) nombre.textContent = nombres[0] + ' → ' + nombres[1];
      if (boton) boton.setAttribute('aria-pressed', String(inv));
    }
  }
  function aplicaCortes() {
    ['x', 'y', 'z'].forEach(function (eje) { reflejaCorte(eje); if (dib && dib.corta) dib.corta(eje, cortes[eje], corteInvertido(eje)); });
  }
  function ponCorte(eje, t) {
    cortes[eje] = Math.max(0, Math.min(1, t));
    guarda('atlampa-cortes', cortes);
    reflejaCorte(eje);
    if (dib && dib.corta) dib.corta(eje, cortes[eje], corteInvertido(eje));
  }
  function invierteCorte(eje) {
    if (eje === 'x') cortes.ix = !cortes.ix;
    else if (eje === 'z') cortes.iz = !cortes.iz;
    else return;
    guarda('atlampa-cortes', cortes);
    reflejaCorte(eje);
    if (dib && dib.corta) dib.corta(eje, cortes[eje], corteInvertido(eje));
  }
  function restableceCortes() {
    cortes = { x: 1, y: 1, z: 1, ix: false, iz: false };
    guarda('atlampa-cortes', cortes);
    aplicaCortes();
  }

  // --k: unidades del viewBox por píxel; con el dibujo chico se ocultan los rótulos menores
  function escala() {
    var ancho = svg.getBoundingClientRect().width;
    if (!ancho) return;
    svg.style.setProperty('--k', (svg.viewBox.baseVal.width / ancho).toFixed(3));
    svg.classList.toggle('es-chico', ancho < 700);
  }

  /* ---------- Bucle ----------
     x: 0 sitio → 1 contexto, con un recorrido (lista de tramos [hasta, ms, curva]).
     az y el siguen a su meta con inercia; el giro, a lo más VEL °/s, para que
     los módulos de cada sector nuevo se armen mientras gira. */
  var x = 0, tramos = [], tramo = null;
  var cam = lee('atlampa-camara') || {};
  var az = typeof cam.az === 'number' ? cam.az : 20, azMeta = az;
  var el = typeof cam.el === 'number' ? cam.el : 30, elMeta = el;
  var LIM = [6, 70], msAnt = 0;
  var VEL = 40, TAU = 0.35, TAU_EL = 0.09;
  // al arrastrar, la cámara sigue a la mano: más rápida y con menos inercia
  var VEL_MANO = 900, TAU_MANO = 0.06, mano = false, rapido = false;   // rapido: un giro pedido (brújula)
  var flujos = false, personas = false, sol = false, infra = false, visible = true, corriendo = false;
  // 6°/s: una vuelta por minuto, sin aceleración ni salto al reabrir la pestaña.
  var urbanRotationActive = false, URBAN_ROTATION_DEG_PER_SECOND = 6;
  function stopUrbanRotation() {
    var wasActive = urbanRotationActive;
    urbanRotationActive = false;
    return { ok: true, active: false, wasActive: wasActive };
  }
  var CURVAS = {
    suave: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    lenta: function (t) { return Math.sin(t * Math.PI / 2); },          // arranca y se va frenando
    golpe: function (t) { return t * t * t; }                             // arranca lento y se va de golpe
  };
  function recorre(lista) { tramos = lista.slice(); tramo = null; arranca(); }
  function cuadro(ms) {
    var cambia = false, dt = msAnt ? Math.min(0.1, (ms - msAnt) / 1000) : 1 / 60;
    msAnt = ms;
    if (yendo) { corriendo = false; msAnt = 0; return; }   // la animación entre apartados manda
    if (urbanRotationActive) {
      az += URBAN_ROTATION_DEG_PER_SECOND * dt;
      azMeta = az;
      cambia = true;
    }
    if (!tramo && tramos.length) { var t = tramos.shift(); tramo = { de: x, a: t[0], dur: t[1], f: CURVAS[t[2]], t0: ms, espera: t[3] }; }
    if (tramo) {
      if (tramo.espera && !tramo.espera()) tramo.t0 = ms;            // espera a que algo esté listo
      else {
        var k = Math.min(1, (ms - tramo.t0) / tramo.dur);
        x = tramo.de + (tramo.a - tramo.de) * tramo.f(k);
        cambia = true;
        if (k >= 1) tramo = null;
      }
    }
    if (az !== azMeta) {
      var d = azMeta - az, paso = d * (1 - Math.exp(-dt / (mano || rapido ? TAU_MANO : TAU))), vmax = mano || rapido ? VEL_MANO * (rapido ? 0.4 : 1) : VEL;
      paso = Math.max(-vmax * dt, Math.min(vmax * dt, paso));
      az = Math.abs(d) < 0.15 || quieto.matches ? azMeta : az + paso;
      cambia = true;
      if (az === azMeta) { rapido = false; ocioso(); }
    }
    if (el !== elMeta) {
      var de = elMeta - el;
      el = Math.abs(de) < 0.1 || quieto.matches ? elMeta : el + de * (1 - Math.exp(-dt / TAU_EL));
      cambia = true;
    }
    if (cambia) { dib.vista(x, az, el); escala(); if (ponMini) ponMini(az); }
    if ((flujos || infra) && !quieto.matches) dib.fluye(ms);
    if (personas && !quieto.matches) dib.camina(ms);
    if (sol && !quieto.matches) dib.solea(ms);
    corriendo = visible && (urbanRotationActive || !!tramo || tramos.length > 0 || az !== azMeta || el !== elMeta || ((flujos || personas || sol || infra) && !quieto.matches));
    if (corriendo) requestAnimationFrame(cuadro);
    else msAnt = 0;
  }
  // con la cámara quieta, arma de antemano los módulos de los sectores vecinos
  function ocioso() {
    if (window.requestIdleCallback) requestIdleCallback(function () { if (dib && !yendo) dib.precarga(); }, { timeout: 1500 });
    else setTimeout(function () { if (dib && !yendo) dib.precarga(); }, 200);
  }
  function arranca() {
    if (!corriendo && visible && !yendo) { corriendo = true; requestAnimationFrame(cuadro); }
  }

  /* ---------- Capas ---------- */
  var ponMini = null, resAct = '';
  function boton(n) { return document.querySelector('[data-capa="' + n + '"]'); }
  function prendida(n) { var b = boton(n); return !!b && b.getAttribute('aria-pressed') === 'true'; }
  function marca(b, si) {
    if (!b) return;
    var n = b.getAttribute('data-capa');
    // (la barra de aislar repite algunos botones: se marcan todos)
    [].forEach.call(n ? document.querySelectorAll('[data-capa="' + n + '"]') : [b], function (x) { x.setAttribute('aria-pressed', String(si)); });
    // la leyenda muestra sólo lo de las capas prendidas
    if (n) document.body.classList.toggle('sin-' + n, !si);
  }
  // (los postes y el contexto son independientes: uno no apaga al otro)
  function ponContexto(si, inmediato) {
    if (!GENERAL) return;
    marca(boton('contexto'), si);
    dib.reencuadra();
    var listo = false, CG = window.AtlampaCarga;
    if (si) dib.preparaContexto(function () { listo = true; if (CG) CG.quita('contexto'); });
    // (2026-12-10) si el contexto todavía se arma, la pantalla de carga (sólo si tarda: atlampa-guia.js)
    if (si && !listo && CG) CG.pon('contexto', 'Armando el contexto');
    if (!si && CG) CG.quita('contexto');
    if (inmediato || quieto.matches) {
      if (si && !listo) { recorre([[1, 1, 'suave', function () { return listo; }]]); return; }
      x = si ? 1 : 0; tramos = []; tramo = null; dib.vista(x, az, el); escala(); return;
    }
    // Ida: el contexto ya se armó en ratos libres (si no, se espera tantito
    // con la cámara arrancando); la cámara se aleja de un tirón suave mientras
    // el contexto se dibuja del predio hacia afuera. Vuelta: igual, al revés.
    if (si) recorre(listo ? [[1, 1900, 'suave']] : [[0.05, 450, 'lenta'], [1, 1800, 'suave', function () { return listo; }]]);
    else recorre([[0, 1400, 'suave']]);
  }
  var circPlanta = false;
  var elevRenderAntes = null;   // (si el render estaba prendido antes de entrar a elevación)
  function ponCapa(nombre, si, suave) {   // (suave: con el clic, la perspectiva se abre sin salto)
    marca(boton(nombre), si);
    if (si && (nombre === 'planta' || nombre === 'nolli' || nombre === 'corte') && prendida('elevacion')) ponCapa('elevacion', false);
    if (nombre === 'separa') { dib.separa(si); escala(); return; }
    if (nombre === 'elevacion') {
      if (si && !antesElevacion) antesElevacion = { az: azMeta, el: elMeta };
      if (si) ['planta', 'nolli', 'corte'].forEach(function (n) {
        if (prendida(n)) { marca(boton(n), false); dib.capa(n, false); }
      });
      if (dib.elevacionModo) dib.elevacionModo(si, fachadaAct);
      // (2026-12-08, Gabriel) la elevación se ve con la textura del render: al entrar se prende y al salir vuelve como estaba
      if (si && elevRenderAntes === null) { elevRenderAntes = renderAct; if (!renderAct) ponRender(true); }
      else if (!si && elevRenderAntes !== null) { if (!elevRenderAntes && renderAct) ponRender(false); elevRenderAntes = null; }
      document.body.classList.toggle('en-elevacion', si);
      [].forEach.call(document.querySelectorAll('[data-fachada]'), function (b) {
        b.setAttribute('aria-pressed', String(si && b.getAttribute('data-fachada') === fachadaAct));
      });
      if (si) {
        az = azMeta = AZ_FACHADA[fachadaAct]; el = elMeta = 0;
      } else if (antesElevacion) {
        az = azMeta = antesElevacion.az; el = elMeta = antesElevacion.el; antesElevacion = null;
      }
      dib.vista(x, az, el); dib.reencuadra(); escala();
      if (ponMini) ponMini(az);
      return;
    }
    if (nombre === 'perspectiva') { perspAct = si; if (dib.perspectiva) dib.perspectiva(si, suave); return; }
    // Planta y Mapa Nolli: la cámara se va arriba (cenital) con el norte arriba, y al apagar ambos regresa
    if (nombre === 'nolli' || nombre === 'planta' || nombre === 'corte') {
      var arriba = prendida('nolli') || prendida('planta') || prendida('corte');
      if (arriba && !antesNolli) { antesNolli = { az: azMeta, el: elMeta }; azMeta += ((NORTE_ARRIBA - azMeta) % 360 + 540) % 360 - 180; elMeta = LIM[1]; mano = false; arranca(); }
      else if (!arriba && antesNolli) { azMeta = antesNolli.az; elMeta = antesNolli.el; antesNolli = null; arranca(); }
    }
    if (si && (nombre === 'instalacion-electrica' || nombre === 'instalacion-hidraulica')) {
      var otra = nombre === 'instalacion-electrica' ? 'instalacion-hidraulica' : 'instalacion-electrica';
      marca(boton(otra), false);
      dib.capa(otra, false);
    }
    dib.capa(nombre, si);
    // (2026-12-10, Gabriel) la simulación de circulación se ve en planta; al apagarla, la vista regresa si la puso ella
    if (nombre === 'circulacion') {
      if (si && !prendida('planta')) { circPlanta = true; ponCapa('planta', true); }
      else if (!si && circPlanta) { circPlanta = false; if (prendida('planta')) ponCapa('planta', false); }
    }
    if (nombre === 'flujos') { flujos = si; dib.fluye(performance.now()); arranca(); }
    if (nombre === 'personas') { personas = si; arranca(); }
    if (nombre === 'sol') { sol = si; arranca(); }
    if (nombre === 'instalacion-electrica' || nombre === 'instalacion-hidraulica') {
      infra = prendida('instalacion-electrica') || prendida('instalacion-hidraulica');
      document.body.classList.toggle('con-instalacion-electrica', prendida('instalacion-electrica'));
      document.body.classList.toggle('con-instalacion-hidraulica', prendida('instalacion-hidraulica'));
      dib.fluye(performance.now());
      actualizaDatos();
      arranca();
    }
    if (nombre === 'color') document.body.classList.toggle('con-color', si);   // la leyenda también
  }

  /* ---------- Brújula ----------
     El minimapa nortea: un clic (o Enter) gira la cámara hasta dejar el norte
     arriba, por el camino más corto; la altura no cambia. */
  function nortea() {
    if (yendo || !dib) return;
    if (urbanRotationActive) stopUrbanRotation();
    if (prendida('elevacion')) { seleccionaFachada('norte'); return; }
    azMeta += ((NORTE_ARRIBA - azMeta) % 360 + 540) % 360 - 180;
    rapido = true;
    arranca();
  }
  function seleccionaFachada(lado) {
    if (!Object.prototype.hasOwnProperty.call(AZ_FACHADA, lado) || !dib || yendo) return;
    fachadaAct = lado;
    if (lado === 'norte' || lado === 'sur') {
      cortes.iz = lado === 'norte';
      reflejaCorte('z'); dib.corta('z', cortes.z, cortes.iz);
    } else {
      cortes.ix = lado === 'oeste';
      reflejaCorte('x'); dib.corta('x', cortes.x, cortes.ix);
    }
    guarda('atlampa-cortes', cortes);
    ponCapa('elevacion', true);
  }
  var brujula = document.querySelector('[data-minimapa]');
  if (brujula) {
    brujula.addEventListener('click', nortea);
    brujula.addEventListener('keydown', function (ev) { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); nortea(); } });
  }

  /* ---------- Propuesto: ocultar partes ----------
     ocultos: lo escondido, del tablero (sobrevive al cambiar de apartado).
     La estructura es la capa 'estructura' (empieza oculta). */
  var ocultos = { estructura: true };
  var PARTE_DE = { modulos: 'vivienda' };   // clave de resaltar → clave de ocultar
  function aplicaOculta(ap) {
    var si = !!ocultos[ap];
    if (ap === 'estructura') { dib.capa('estructura', !si); if (si && dib.inspeccionaEstructura) dib.inspeccionaEstructura(false); }
    else dib.oculta(ap, si);
  }
  function ponOculta(ap, si) {
    ocultos[ap] = !!si;
    aplicaOculta(ap);
    // lo que se esconde deja de estar resaltado
    if (si && (PARTE_DE[resAct] || resAct) === ap) ponResalta('');
    marcaPartes();
  }
  // cada parte en el menú: tenue si está oculta; el botón dice lo que hará
  function marcaPartes() {
    [].forEach.call(document.querySelectorAll('[data-parte]'), function (d) {
      var ap = d.getAttribute('data-parte');
      d.classList.toggle('es-oculta', !!ocultos[ap]);
      d.classList.toggle('es-actual', ap === ESCENA);
    });
    [].forEach.call(document.querySelectorAll('[data-oculta]'), function (b) { b.textContent = ocultos[b.getAttribute('data-oculta')] ? 'Mostrar' : 'Ocultar'; });
  }
  // (inspeccionar la estructura: lo demás queda en contorno; el aro siempre se ve)
  function inspecciona(ap) {
    if (ocultos[ap]) ponOculta(ap, false);
    if (ap !== 'estructura' && dib.inspeccionaEstructura) dib.inspeccionaEstructura(false);
    if (ap === 'vivienda') aislar('vivienda');   // (no tiene página propia: se abre aislada en el predio)
    else if (ap === 'estructura') { ponResalta(''); if (dib.inspeccionaEstructura) dib.inspeccionaEstructura(true); }
    else ir(ap);
  }

  /* ---------- Resaltar ----------
     Uno a la vez: Público / privado (cada uno con su color, todo a la
     vista), o un programa (vivienda, comercio, arte y cultura,
     industria, aro, paisaje: toma su color y lo demás queda tenue). Resaltar
     algo oculto lo muestra. */
  function ponResalta(v) {
    resAct = v || '';
    if (resAct === 'publico' || resAct === 'privado') resAct = 'espacio';   // (de antes: eran dos botones)
    var esp = resAct === 'espacio';
    if (resAct && dib.inspeccionaEstructura) dib.inspeccionaEstructura(false);
    // (en este orden: seleccion() borra el espacio)
    dib.seleccion(esp || !resAct ? null : resAct);
    dib.espacio(esp ? 'ambos' : null);
    [].forEach.call(document.querySelectorAll('[data-resalta]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-resalta') === resAct)); });
    var ap = PARTE_DE[resAct] || resAct;
    if (ocultos[ap]) ponOculta(ap, false);
    actualizaDatos();
  }


  /* ---------- Aislar un uso ----------
     dib.aisla(ap) deja sólo ese uso y lo vuelve a dibujar; aquí: la vista
     axonométrica, la barra de menús propia (Partes · Vista · Salir) y la
     ficha. Al salir, todo como estaba (perspectiva, resaltado). La vivienda se
     aísla en la general; lo demás, en su apartado (si no se está ahí, se va y
     se aísla al llegar). */
  var aislado = null, antesAislar = null, porAislar = null, fichaAntes = null;
  var detalleV4 = { etapa: 'predio', departamento: null, muro: null, apartamentos: [], muros: [] };
  var detalleUso = { etapa: 'predio', piso: null, zona: null, separacion: 0 };
  var leyendaV4 = null, azAntesMuro = null;
  var NOMBRE_USO = { vivienda: 'Vivienda', comercio: 'Mercado', 'nave-norte': 'Nave norte', industria: 'Industria', cultura: 'Arte y cultura', aro: 'Aro', paisajismo: 'Paisajismo', estacionamiento: 'Estacionamiento' };
  /* (2026-12-15) en el cel, lo aislado (o el apartado) se nombra en chico bajo las imágenes objetivo, con una flecha
     a la izquierda que regresa a todo el proyecto: sin «Salir» ni menú de partes */
  var celularUI = function () { return window.matchMedia('(max-width: 820px)').matches; };
  var regresaTodo = document.createElement('button');
  regresaTodo.type = 'button';
  regresaTodo.className = 'hud-regresa';
  regresaTodo.hidden = true;
  regresaTodo.innerHTML = '<span aria-hidden="true">‹</span><b></b>';
  regresaTodo.addEventListener('click', function () {
    if (yendo) return;
    if (aislado) saleAislado();
    if (ESCENA !== 'general') ir('general');
  });
  document.body.appendChild(regresaTodo);
  function ponRegresa() {
    var que = aislado || (ESCENA !== 'general' ? ESCENA : null);
    var nombre = que === 'vivienda' ? 'Vivienda' : que === 'nave-norte' ? 'Nave norte' : (NOMBRES[que] || null);
    regresaTodo.hidden = !nombre;
    if (nombre) { regresaTodo.querySelector('b').textContent = nombre; regresaTodo.setAttribute('aria-label', 'Volver a todo el proyecto (ahora: ' + nombre + ')'); }
  }
  function escenaDe(ap) { return ap === 'vivienda' ? 'general' : ap === 'nave-norte' ? 'comercio' : PAGINAS[ap] ? ap : null; }
  function aislar(ap) {
    if (!dib || !dib.aisla || yendo) return;
    var esc = escenaDe(ap);
    if (!esc) return;
    if (esc !== ESCENA) { porAislar = ap; ir(esc); return; }
    if (aislado === ap) return;
    if (aislado) saleAislado();
    cierraMenus(); tooltip(null);
    antesAislar = { persp: perspAct, resalta: resAct };
    if (prendida('contexto')) ponContexto(false, true);
    if (resAct) ponResalta('');
    if (ocultos[ap]) ponOculta(ap, false);
    ponCapa('perspectiva', false);   // axonométrica
    // una altura de axonometría (ni casi de lado ni casi en planta)
    if (elMeta < 22 || elMeta > 60) { elMeta = 34; mano = false; arranca(); }
    var partes = dib.aisla(ap);
    if (!partes) { ponCapa('perspectiva', antesAislar.persp); if (antesAislar.resalta) ponResalta(antesAislar.resalta); antesAislar = null; return; }
    aislado = ap;
    if (ap === 'vivienda') detalleV4 = { etapa: 'vivienda', departamento: null, muro: null, apartamentos: [], muros: [] };
    if (['comercio', 'cultura', 'industria'].includes(ap)) detalleUso = { etapa: 'uso', piso: null, zona: null, separacion: 0 };
    document.body.classList.add('aislado');
    // la nave norte se abre de una vez (cubierta arriba, muros abajo)
    if (ap === 'nave-norte') partes = dib.despiece(true);
    barraAislado(ap, partes);
    if (ap === 'vivienda') actualizaMenuV4();
    else actualizaMenuUso();
    pintaPisos();
    actualizaDatos();
    ponRegresa();
  }
  function saleAislado() {
    if (!aislado) return;
    cierraMenus();
    dib.aisla(null);
    if (azAntesMuro !== null) { azMeta = azAntesMuro; azAntesMuro = null; dib.vista(0, azMeta, elMeta); dib.reencuadra(); }
    aislado = null;
    detalleV4 = { etapa: 'predio', departamento: null, muro: null, apartamentos: [], muros: [] };
    detalleUso = { etapa: 'predio', piso: null, zona: null, separacion: 0 };
    if (leyendaV4) { leyendaV4.remove(); leyendaV4 = null; }
    document.body.classList.remove('aislado');
    var a = antesAislar || {}; antesAislar = null;
    var b = document.querySelector('.hud-barra--aislado');
    if (b) b.remove();
    ponCapa('perspectiva', a.persp !== false);
    if (a.resalta) ponResalta(a.resalta);
    var f = document.querySelector('[data-ficha]');
    if (f && fichaAntes !== null) f.innerHTML = fichaAntes;
    fichaAntes = null;
    pintaPisos();
    actualizaDatos();
    ponRegresa();
  }
  function actualizaMenuV4() {
    var panel = document.querySelector('[data-v4-opciones]');
    if (!panel) return;
    var d = detalleV4, h = '<p class="hud-panel__t">Nivel 4 · volumen sur</p>';
    if (d.etapa === 'vivienda') h += '<button class="hud-op" type="button" data-v4-separa>Explotar verticalmente</button>' +
      '<button class="hud-op" type="button" data-v4-piso>Aislar piso 4 · sur</button>';
    if (d.etapa === 'piso') h += '<p class="hud-v4-ayuda">Selecciona un departamento en el modelo o aquí:</p>' +
      d.apartamentos.map(function (id, i) { var f = vivienda4.featuredApartments.find(function (x) { return x.id === id; });
        return '<button class="hud-op" type="button" data-v4-depto="' + esc(id) + '">' +
          esc((i+1) + ' · Departamento ' + f.areaM2 + ' m²') + '</button>'; }).join('');
    if (d.etapa === 'departamento') h += '<p class="hud-v4-ayuda">Selecciona un muro exterior en el modelo o aquí:</p>' +
      d.muros.map(function (id) { return '<button class="hud-op" type="button" data-v4-muro="' + esc(id) + '">Muro ' + esc(id) + '</button>'; }).join('');
    if (d.etapa === 'muro') h += '<button class="hud-op" type="button" data-v4-explota>Explotar muro por capas</button>';
    if (d.etapa !== 'vivienda') h += '<button class="hud-op hud-v4-reinicio" type="button" data-v4-reinicia>Reiniciar al predio</button>';
    panel.innerHTML = h;
    var ficha = document.querySelector('[data-ficha] .hud-ficha__sub');
    if (ficha) ficha.textContent = d.etapa === 'vivienda' ? 'aislado' :
      d.etapa === 'piso' ? 'piso 4 sur' : d.etapa === 'departamento' ? d.departamento :
      d.etapa === 'muro' ? 'muro ' + d.muro : 'capas del muro';
  }
  /* Ver por pisos (2026-11-19): en la ficha del uso (su página o aislado), un botón por
     paso: completo, sin cubierta y cada piso de arriba abajo. Aislado, también la
     leyenda de sus subusos (en la página ya viene en la ficha). */
  function usoPisos() {
    if (!dib || !dib.pisosVer) return null;
    if (aislado) return dib.pisosVer(aislado).length ? aislado : null;
    return dib.pisosVer(ESCENA).length ? ESCENA : null;
  }
  function pintaPisos() {
    var f = document.querySelector('[data-ficha]');
    if (!f) return;
    if (f.dataset.ocultaBase === undefined) f.dataset.ocultaBase = f.hidden ? '1' : '0';
    var viejo = f.querySelector('[data-ver-pisos]');
    if (viejo) viejo.remove();
    var ap = usoPisos();
    f.hidden = ap ? false : f.dataset.ocultaBase === '1';
    if (!ap) return;
    var pasos = dib.pisosVer(ap), d = document.createElement('div');
    d.className = 'hud-pisos'; d.setAttribute('data-ver-pisos', '');
    var ley = dib.subusosLeyenda ? dib.subusosLeyenda(ap) : [];
    d.innerHTML = '<p class="hud-panel__t">Ver por pisos</p><div class="hud-pisos__lista">' + pasos.map(function (p) {
      return '<button class="hud-op hud-op--radio" type="button" data-ver-piso="' + p.id + '" aria-pressed="' + p.activo + '"><span>' + esc(p.nombre) + '</span></button>';
    }).join('') + '</div>' + (ley.length ? '<p class="hud-panel__t">Subusos · pica uno para destacarlo</p><ul class="ad-leyenda">' + ley.map(function (l) {
      var i = '<i style="background:' + l.color + ';border-color:' + l.color + '"></i>';
      return '<li>' + (l.id === 'vivienda' ? i + esc(l.nombre) :
        '<button type="button" data-subuso="' + esc(l.id) + '" aria-pressed="' + !!l.activo + '">' + i + esc(l.nombre) + '</button>') + '</li>';
    }).join('') + '</ul>' : '');
    f.appendChild(d);
  }
  function actualizaMenuUso() {
    var panel = document.querySelector('[data-uso-opciones]');
    if (!panel || !dib || !aislado) return;
    var d = detalleUso, h = '';
    if (d.etapa === 'uso') {
      var pisos = dib.pisosUso(aislado);
      h = pisos.length ? '<button class="hud-op" type="button" data-uso-separa>' +
        (d.separacion ? 'Unir pisos' : 'Explotar verticalmente') + '</button><p class="hud-panel__t">Seleccionar piso</p>' + pisos.map(function (p) {
        return '<button class="hud-op" type="button" data-uso-piso="' + p.id + '">Piso ' + p.id + ' · ' + p.z0 + ' a ' + p.z1 + ' m</button>';
      }).join('') : '<p class="hud-v4-ayuda">Sin pisos BIM identificados.</p>';
    }
    if (d.etapa === 'piso' && (aislado === 'comercio' || aislado === 'cultura')) {
      h = '<p class="hud-panel__t">' + (aislado === 'comercio' ? 'Seleccionar módulo' : 'Seleccionar local') + '</p>' +
        dib.zonasProvisionales(aislado, d.piso).map(function (z) {
          return '<button class="hud-op" type="button" data-uso-zona="' + esc(z.id) + '">' + esc(z.label) + '</button>';
        }).join('');
    }
    if (d.etapa !== 'uso') h += '<button class="hud-op hud-v4-reinicio" type="button" data-v4-reinicia>Reiniciar al predio</button>';
    panel.innerHTML = h;
    var ficha = document.querySelector('[data-ficha] .hud-ficha__sub');
    if (ficha) ficha.textContent = d.etapa === 'uso' ? 'aislado' : d.etapa === 'piso' ? 'piso ' + d.piso : d.zona;
    var datos = document.querySelector('[data-ficha] .ad-datos');
    if (datos) datos.hidden = d.etapa !== 'uso';
  }
  function seleccionaPisoUso(numero) {
    if (!controlListo() || !['comercio', 'cultura', 'industria'].includes(aislado) || detalleUso.etapa !== 'uso')
      return { ok: false, reason: 'use_not_isolated' };
    var r = dib.aislaPisoUso(aislado, Number(numero));
    if (r.ok) { detalleUso = { etapa: 'piso', piso: r.floor, zona: null, separacion: 0 }; actualizaMenuUso(); pintaPisos(); }
    return r;
  }
  function separaPisosUso(progreso) {
    if (!controlListo() || !['comercio', 'cultura', 'industria'].includes(aislado) || detalleUso.etapa !== 'uso')
      return { ok: false, reason: 'use_not_isolated' };
    var r = dib.separaPisosUso(aislado, progreso);
    if (r.ok) { detalleUso.separacion = progreso; actualizaMenuUso(); }
    return r;
  }
  function seleccionaZonaUso(id) {
    if (!controlListo() || !['comercio', 'cultura'].includes(aislado) || detalleUso.etapa !== 'piso')
      return { ok: false, reason: 'floor_not_isolated' };
    var r = dib.aislaZonaProvisional(aislado, detalleUso.piso, String(id));
    if (r.ok) { detalleUso.etapa = 'zona'; detalleUso.zona = r.label; actualizaMenuUso(); }
    return r;
  }
  function reiniciaArbol() {
    if (!controlListo()) return { ok: false, reason: 'not_ready' };
    if (aislado) saleAislado();
    if (prendida('contexto')) ponContexto(false, true);
    var cambiaEscena = ESCENA !== 'general';
    if (cambiaEscena) ir('general');
    return { ok: true, stage: 'predio', pending: cambiaEscena };
  }
  function seleccionaPisoV4() {
    if (!controlListo() || aislado !== 'vivienda' || detalleV4.etapa !== 'vivienda')
      return { ok: false, reason: 'vivienda_no_aislada' };
    var r = dib.aislaPiso4Sur();
    if (r.ok) { detalleV4.etapa = 'piso'; detalleV4.apartamentos = r.apartments; marcaPartesAislado(dib.partes()); actualizaMenuV4(); }
    else console.warn('No se pudo aislar el piso 4 sur:', r);
    return r;
  }
  function seleccionaDepartamentoV4(id) {
    if (!controlListo() || detalleV4.etapa !== 'piso') return { ok: false, reason: 'piso_no_aislado' };
    var r = dib.aislaDepartamento(id);
    if (r.ok) { detalleV4.etapa = 'departamento'; detalleV4.departamento = id; detalleV4.muros = r.wallIds; actualizaMenuV4(); }
    return r;
  }
  function seleccionaMuroV4(id) {
    if (!controlListo() || detalleV4.etapa !== 'departamento') return { ok: false, reason: 'departamento_no_aislado' };
    var r = dib.aislaMuro(String(id));
    if (r.ok) {
      detalleV4.etapa = 'muro'; detalleV4.muro = String(id); actualizaMenuV4();
      if (azAntesMuro === null) azAntesMuro = azMeta;
      azMeta = 45; // oblicuo: se ven el frente y la separación de las capas
      dib.vista(0, azMeta, elMeta);
      dib.reencuadra();
    }
    return r;
  }
  function explotaMuroV4() {
    if (!controlListo() || detalleV4.etapa !== 'muro') return { ok: false, reason: 'muro_no_aislado' };
    var r = dib.explotaMuro();
    if (r.ok) {
      detalleV4.etapa = 'capas'; actualizaMenuV4();
      if (!leyendaV4) { leyendaV4 = document.createElement('aside'); leyendaV4.className = 'hud-v4-capas'; pagina.appendChild(leyendaV4); }
      leyendaV4.innerHTML = '<h2>Muro exterior · capas</h2><ol>' + r.layers.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') +
        '</ol><p>Composición de la imagen de referencia. Espesores ilustrativos.</p>';
    }
    return r;
  }
  function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }

  /* ---------- Datos físicos ----------
     El punto blanco abre una ficha opcional sobre el modelo. Los datos de
     Git mandan; el análisis financiero sólo completa el área verde, ausente
     en programa/programa.json. */
  var catalogoDatos = null, datosAbiertos = false, focoDatos = null;
  var datosBoton = document.createElement('button');
  datosBoton.className = 'hud-dato-punto';
  datosBoton.type = 'button';
  datosBoton.setAttribute('aria-expanded', 'false');
  datosBoton.innerHTML = '<span aria-hidden="true"></span>';
  var datosCapa = document.createElement('div');
  datosCapa.className = 'hud-datos-capa';
  datosCapa.hidden = true;
  datosCapa.innerHTML = '<button class="hud-datos-fondo" type="button" aria-label="Cerrar datos"></button>' +
    '<div class="hud-datos-barrido" aria-hidden="true"></div>' +
    '<section class="hud-datos-panel" role="dialog" aria-modal="true" aria-labelledby="hud-datos-titulo">' +
    '<button class="hud-datos-cerrar" type="button" aria-label="Cerrar">&#215;</button>' +
    '<div data-datos-contenido></div></section>';
  pagina.appendChild(datosBoton);
  // (2026-12-13) la capa de datos va directo en la página, encima de la foto del render (dentro del tablero quedaba
  // detrás de ella: en el celular se «abría» sin verse y picarle otra vez a Datos no hacía nada)
  document.body.appendChild(datosCapa);
  var datosBarrido = datosCapa.querySelector('.hud-datos-barrido');
  for (var dp = 0; dp < 64; dp++) {
    var puntoDatos = document.createElement('i');
    puntoDatos.style.setProperty('--a', (dp * 360 / 64) + 'deg');
    puntoDatos.style.setProperty('--i', dp);
    puntoDatos.style.setProperty('--entra', (dp * 3) + 'ms');
    puntoDatos.style.setProperty('--sale', ((63 - dp) * 2) + 'ms');
    datosBarrido.appendChild(puntoDatos);
  }

  function numero(n) { return new Intl.NumberFormat('es-MX').format(n); }
  function metrica(etiqueta, valor, unidad, complemento) {
    return { etiqueta: etiqueta, valor: numero(valor), unidad: unidad || '', complemento: !!complemento };
  }
  function tabla(titulo, columnas, filas) { return { titulo: titulo, columnas: columnas, filas: filas }; }
  function datosDesdePrograma(doc) {
    var f = doc.figuras, v = f.vivienda, social = v.tipologias.filter(function (t) { return /social/i.test(t.tipo); })
      .reduce(function (n, t) { return n + t.deptos; }, 0);
    var mercado = window.ATLAMPA_MERCADO && window.ATLAMPA_MERCADO.resumen;
    var infraestructura = window.ATLAMPA_INFRAESTRUCTURA || null;
    var elec = infraestructura && infraestructura.electrica, hidro = infraestructura && infraestructura.hidrosanitaria;
    var puestosNorte = mercado && Number.isFinite(mercado.puestos) ? mercado.puestos : f.comercio.puestos;
    var puestosSur = mercado && mercado.sur && Number.isFinite(mercado.sur.puestos) ? mercado.sur.puestos : 0;
    var puestosComercio = puestosNorte + puestosSur;
    var viviendaConstruida = v.m2_vendible + v.amenidades_m2 + v.extra_m2 + v.sin_asignar_m2;
    var potencial = f.potencial.construido_m2;
    var aroK = Object.keys(potencial).filter(function (k) { return /^aro /.test(k); })[0];
    var totalFisico = f.potencial.sobre_piso_m2 + f.potencial.sotanos_m2;
    var fuenteGit = 'Git · programa/programa.json';
    return {
      general: {
        titulo: 'Proyecto completo', subtitulo: 'Magnitudes físicas', fuente: fuenteGit + ' · área verde: Excel, 03_Programa_Usos',
        metricas: [metrica('Predio', f.predio_m2, 'm²'), metrica('Sobre piso', f.potencial.sobre_piso_m2, 'm²'),
          metrica('Con sótanos', totalFisico, 'm²'), metrica('Viviendas', v.deptos),
          metrica('Estacionamiento', f.estacionamiento.cajones_total, 'cajones'), metrica('Área libre', f.publico.libre_m2, 'm²')],
        tablas: [tabla('Programa', ['Uso', 'Dato principal'], [
          ['Vivienda', numero(viviendaConstruida) + ' m² proyectados'],
          ['Comercio', numero(f.comercio.naves_total_m2) + ' m² de naves'],
          ['Industria', numero(f.industria.huella_m2) + ' m² de huella'],
          ['Arte y cultura', numero(f.cultura.construido_m2) + ' m² construidos'],
          ['Aro', numero(potencial[aroK]) + ' m² de losa'],
          ['Área verde', '4,000 m² · complemento Excel']
        ]), tabla('Sistemas preliminares', ['Sistema', 'Capacidad / alcance'], infraestructura ? [
          ['Eléctrico', numero(elec.subestacion.transformador_kva) + ' kVA · ' + numero(elec.subestacion.area_m2) + ' m²'],
          ['Emergencia', numero(elec.subestacion.planta_emergencia_kw) + ' kW'],
          ['Agua potable', numero(hidro.cisterna_potable.volumen_m3) + ' m³'],
          ['Tratamiento', hidro.humedales.length + ' humedales · ' + numero(hidro.humedales.length * 48) + ' m²'],
          ['Biodigestión', '2 × ' + numero(hidro.biodigestores.capacidad_unitaria_m3) + ' m³']
        ] : [])],
        notas: ['El total físico mostrado suma la proyección sobre piso y los sótanos del repositorio.', 'El aro puede traslapar el área de cultura.', 'El área verde programada complementa un campo que no existe con esa definición en Git.']
      },
      vivienda: {
        titulo: 'Vivienda', subtitulo: 'Programa habitacional', fuente: fuenteGit,
        metricas: [metrica('Construcción proyectada', viviendaConstruida, 'm²'), metrica('Viviendas', v.deptos),
          metrica('Social', social), metrica('Media / no social', v.deptos - social)],
        tablas: [tabla('Tipologías', ['Tipo', 'Departamentos', 'm² por unidad', 'm²'], v.tipologias.map(function (t) {
          return [t.tipo, numero(t.deptos), numero(t.m2_c_u), numero(t.m2)];
        })), tabla('Áreas complementarias', ['Concepto', 'm²'], [
          ['Vendible', numero(v.m2_vendible)], ['Amenidades', numero(v.amenidades_m2)],
          ['Área extra', numero(v.extra_m2)], ['Sin asignar', numero(v.sin_asignar_m2)]
        ])],
        notas: ['“Media / no social” es total menos la tipología A social; Git no clasifica expresamente B, C y D como vivienda media.']
      },
      comercio: {
        titulo: 'Comercio', subtitulo: 'Mercado y naves', fuente: fuenteGit + ' · atlampa-mercado.js',
        metricas: [metrica('Naves', f.comercio.naves_total_m2, 'm²'), metrica('Plataformas', f.comercio.plataformas_m2, 'm²'),
          metrica('Puestos', puestosComercio), metrica('Puesto nominal', f.comercio.puesto_nominal_m2, 'm²')],
        tablas: [tabla('Superficies y capacidad', ['Concepto', 'Dato'], [
          ['Nave norte', numero(f.comercio.naves_m2[0]) + ' m²'], ['Nave sur', numero(f.comercio.naves_m2[1]) + ' m²'],
          ['Puestos nave norte', numero(puestosNorte)], ['Puestos nave sur', numero(puestosSur)],
          ['Patios', numero(f.comercio.patios.m2) + ' m²'], ['Jardín', numero(f.comercio.jardin_m2) + ' m²'],
          ['Bancas', numero(f.comercio.patios.bancas)], ['Plazas sentado', numero(f.comercio.patios.plazas_sentado)]
        ])],
        notas: ['El total suma los 31 puestos de la nave norte y los 63 puestos de la planta alta sur registrados en el modelo detallado del mercado.']
      },
      industria: {
        titulo: 'Industria', subtitulo: 'Nave industrial', fuente: fuenteGit,
        metricas: [metrica('Huella', f.industria.huella_m2, 'm²'), metrica('Altura máxima', f.industria.z_m[1], 'm')],
        notas: ['El repositorio considera un nivel para la proyección; los niveles definitivos están por confirmar.']
      },
      cultura: {
        titulo: 'Arte y cultura', subtitulo: 'Pabellones y plaza', fuente: fuenteGit,
        metricas: [metrica('Construcción', f.cultura.construido_m2, 'm²'), metrica('Huella', f.cultura.huella_m2, 'm²'),
          metrica('Plaza cultural', f.cultura.plaza_m2, 'm²'), metrica('Lámina de referencia', f.cultura.lamina_m2, 'm²')]
      },
      aro: {
        titulo: 'Aro', subtitulo: 'Losa elevada', fuente: fuenteGit,
        metricas: [metrica('Losa anular', potencial[aroK], 'm²')],
        notas: ['La superficie puede traslapar el área construida de arte y cultura.']
      },
      paisajismo: {
        titulo: 'Paisajismo', subtitulo: 'Espacio libre y vegetación', fuente: fuenteGit + ' · complemento físico del Excel',
        metricas: [metrica('Área libre', f.publico.libre_m2, 'm²'), metrica('Área libre', f.publico.pct, '%'),
          metrica('Laguna', f.paisaje.laguna_m2, 'm²'), metrica('Árboles', f.arboles.total),
          metrica('Área verde programada', 4000, 'm²', true)],
        notas: ['El área verde programada es el único complemento tomado de 03_Programa_Usos del análisis financiero.']
      },
      estacionamiento: {
        titulo: 'Estacionamiento', subtitulo: 'Dos bloques subterráneos', fuente: fuenteGit,
        metricas: [metrica('Superficie estimada', f.potencial.sotanos_m2, 'm²'), metrica('Cajones', f.estacionamiento.cajones_total),
          metrica('Por sótano', f.estacionamiento.cajones_por_sotano, 'cajones'), metrica('Sótanos', f.estacionamiento.sotanos),
          metrica('Entrepiso', f.estacionamiento.entrepiso_m, 'm')]
      },
      electrica: {
        titulo: 'Instalación eléctrica', subtitulo: 'Esquema técnico preliminar', fuente: 'Git · atlampa-infraestructura.js · NOM-001-SEDE-2012',
        metricas: infraestructura ? [metrica('Subestación', elec.subestacion.area_m2, 'm²'),
          metrica('Transformador', elec.subestacion.transformador_kva, 'kVA'), metrica('Emergencia', elec.subestacion.planta_emergencia_kw, 'kW'),
          metrica('Núcleos atendidos', elec.nucleos_vivienda.length + elec.nucleos_comercio.length),
          metrica('Derivaciones representadas', elec.nucleos_vivienda.reduce(function (n, x) { return n + x.niveles; }, 0) + elec.nucleos_comercio.reduce(function (n, x) { return n + x.niveles; }, 0))] : [],
        tablas: infraestructura ? [tabla('Equipamiento conceptual', ['Elemento', 'Criterio'], elec.subestacion.equipos.map(function (x) { return [x, 'Preliminar']; }))] : [],
        notas: ['La capacidad, los tableros y las trayectorias requieren memoria de cargas, diagrama unifilar, coordinación de protecciones y factibilidad de CFE.', 'La vista representa un alimentador por volumen, montante y una derivación conceptual por nivel; no equivale al número final de circuitos.']
      },
      hidrosanitaria: {
        titulo: 'Instalación hidro-sanitaria y pluvial', subtitulo: 'Esquema técnico preliminar', fuente: 'Git · atlampa-infraestructura.js · Reglamento de Construcciones CDMX',
        metricas: infraestructura ? [metrica('Cisterna potable', hidro.cisterna_potable.volumen_m3, 'm³'),
          metrica('Cuarto de bombas', hidro.bombas.area_m2, 'm²'), metrica('Humedales', hidro.humedales.length),
          metrica('Área de humedales', hidro.humedales.length * 48, 'm²'),
          metrica('Biodigestión total', hidro.biodigestores.capacidad_unitaria_m3 * 2, 'm³'),
          metrica('Laguna funcional', hidro.laguna.area_m2, 'm²')] : [],
        tablas: infraestructura ? [tabla('Paquetes de humedales', ['Ubicación', 'Configuración', 'Servicio'], ['norte', 'oriente', 'central'].map(function (p) {
          var hs = hidro.humedales.filter(function (h) { return h.paquete === p; });
          return [p.charAt(0).toUpperCase() + p.slice(1), '1 vertical + 1 horizontal · 96 m²', hs.map(function (h) { return h.servicio; }).join(' + ')];
        }))] : [],
        notas: ['La red separa agua potable, tratada, pluvial, aguas grises y aguas negras.', 'Las montantes y derivaciones por nivel son conceptuales; diámetros, pendientes, ventilaciones, registros, bombeo y capacidades finales deben resolverse en el proyecto ejecutivo.', 'La laguna funciona como almacenamiento de agua tratada y como parte del paisaje.']
      }
    };
  }
  function claveDatosActual() {
    if (prendida('instalacion-electrica') && catalogoDatos && catalogoDatos.electrica) return 'electrica';
    if (prendida('instalacion-hidraulica') && catalogoDatos && catalogoDatos.hidrosanitaria) return 'hidrosanitaria';
    var a = aislado === 'nave-norte' ? 'comercio' : aislado;
    if (a) return a;
    // En un apartado manda el uso de esa página. El resaltado se conserva al
    // navegar como referencia visual, pero no debe arrastrar su ficha de datos.
    if (ESCENA !== 'general' && catalogoDatos && catalogoDatos[ESCENA]) return ESCENA;
    if (resAct === 'modulos') return 'vivienda';
    if (resAct === 'espacio') return 'paisajismo';
    if (catalogoDatos && catalogoDatos[resAct]) return resAct;
    return catalogoDatos && catalogoDatos[ESCENA] ? ESCENA : 'general';
  }
  function pintaDatos() {
    var c = document.querySelector('[data-datos-contenido]');
    if (!c) return;
    if (!catalogoDatos) {
      c.innerHTML = '<p class="hud-datos-kicker">Datos físicos</p><h2 class="hud-datos-titulo" id="hud-datos-titulo">Cargando datos</h2>';
      return;
    }
    var d = catalogoDatos[claveDatosActual()] || catalogoDatos.general;
    var metricas = d.metricas.map(function (m) {
      return '<div class="hud-datos-metrica' + (m.complemento ? ' es-complemento' : '') + '"><dt>' + esc(m.etiqueta) + '</dt><dd>' + esc(m.valor) + (m.unidad ? '<span>' + esc(m.unidad) + '</span>' : '') + '</dd></div>';
    }).join('');
    var tablas = (d.tablas || []).map(function (t) {
      return '<section class="hud-datos-seccion"><h3>' + esc(t.titulo) + '</h3><div class="hud-datos-tabla-wrap"><table><thead><tr>' +
        t.columnas.map(function (x) { return '<th>' + esc(x) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        t.filas.map(function (fila) { return '<tr>' + fila.map(function (x) { return '<td>' + esc(x) + '</td>'; }).join('') + '</tr>'; }).join('') +
        '</tbody></table></div></section>';
    }).join('');
    var notas = (d.notas || []).map(function (n) { return '<p class="hud-datos-nota">' + esc(n) + '</p>'; }).join('');
    c.innerHTML = '<p class="hud-datos-kicker">' + esc(d.subtitulo) + '</p><h2 class="hud-datos-titulo" id="hud-datos-titulo">' + esc(d.titulo) + '</h2>' +
      '<dl class="hud-datos-metricas">' + metricas + '</dl>' + tablas + notas + '<p class="hud-datos-fuente">Fuente: ' + esc(d.fuente) + '</p>';
  }
  function actualizaDatos() {
    var nombres = { general: 'proyecto completo', vivienda: 'vivienda', comercio: 'comercio', industria: 'industria', cultura: 'arte y cultura', aro: 'aro', paisajismo: 'paisajismo', estacionamiento: 'estacionamiento', electrica: 'instalación eléctrica', hidrosanitaria: 'instalación hidro-sanitaria y pluvial' };
    var nombre = nombres[claveDatosActual()] || 'proyecto completo';
    datosBoton.title = 'Ver datos de ' + nombre;
    datosBoton.setAttribute('aria-label', 'Ver datos de ' + nombre);
    if (datosAbiertos) pintaDatos();
  }
  var datosAnimTimer = null;
  function abreDatos() {
    if (datosAbiertos) return;
    clearTimeout(datosAnimTimer);
    focoDatos = document.activeElement;
    datosAbiertos = true;
    datosCapa.hidden = false;
    datosCapa.classList.remove('saliendo');
    pintaDatos();
    var rb = datosBoton.getBoundingClientRect(), rp = datosCapa.querySelector('.hud-datos-panel').getBoundingClientRect();
    var dx = rb.left + rb.width / 2, dy = rb.top + rb.height / 2;
    var px = dx - rp.left, py = dy - rp.top;
    var radioPanel = Math.max(Math.hypot(px, py), Math.hypot(rp.width - px, py),
      Math.hypot(px, rp.height - py), Math.hypot(rp.width - px, rp.height - py)) + 12;
    var radioVista = Math.max(Math.hypot(dx, dy), Math.hypot(innerWidth - dx, dy),
      Math.hypot(dx, innerHeight - dy), Math.hypot(innerWidth - dx, innerHeight - dy)) + 12;
    datosCapa.style.setProperty('--datos-panel-x', px + 'px');
    datosCapa.style.setProperty('--datos-panel-y', py + 'px');
    datosCapa.style.setProperty('--datos-panel-r', radioPanel + 'px');
    datosBarrido.style.left = dx + 'px';
    datosBarrido.style.top = dy + 'px';
    datosBarrido.style.setProperty('--radio', radioVista + 'px');
    void datosCapa.offsetWidth;
    datosCapa.classList.add('entrando');
    datosCapa.setAttribute('aria-hidden', 'false');
    datosBoton.setAttribute('aria-expanded', 'true');
    document.body.classList.add('con-datos');
    datosCapa.querySelector('.hud-datos-cerrar').focus();
    datosAnimTimer = setTimeout(function () { datosCapa.classList.remove('entrando'); }, 1100);
  }
  function cierraDatos(inmediato) {
    if (!datosAbiertos) return;
    clearTimeout(datosAnimTimer);
    datosAbiertos = false;
    datosBoton.setAttribute('aria-expanded', 'false');
    document.body.classList.remove('con-datos');
    datosCapa.classList.remove('entrando');
    datosCapa.classList.add('saliendo');
    datosCapa.setAttribute('aria-hidden', 'true');
    var terminaCierre = function () { datosCapa.hidden = true; datosCapa.classList.remove('saliendo'); };
    if (inmediato || quieto.matches) terminaCierre();
    else datosAnimTimer = setTimeout(terminaCierre, 720);
    if (focoDatos && focoDatos.focus) focoDatos.focus();
  }
  // el mismo botón abre y cierra; abrir los datos cierra Herramientas (nunca dos paneles encimados)
  datosBoton.addEventListener('click', function () {
    if (datosAbiertos) { cierraDatos(false); return; }
    document.body.classList.remove('menu-abierto');
    abreDatos();
  });
  datosCapa.querySelector('.hud-datos-fondo').addEventListener('click', function () { cierraDatos(false); });
  datosCapa.querySelector('.hud-datos-cerrar').addEventListener('click', function () { cierraDatos(false); });
  fetch('programa/programa.json', { credentials: 'same-origin' }).then(function (r) {
    if (!r.ok) throw new Error(r.status);
    return r.json();
  }).then(function (doc) { catalogoDatos = datosDesdePrograma(doc); actualizaDatos(); }, function () {
    datosBoton.hidden = true;
    console.error('No se pudieron cargar los datos físicos de programa/programa.json');
  });
  actualizaDatos();
  function filasPartes(partes) {
    var mueven = partes.filter(function (pt) { return pt.mueve; });
    var h = mueven.length ? '<button class="hud-op" type="button" data-despiece aria-pressed="' + mueven.every(function (pt) { return pt.desplazado; }) + '">' + iconoOpcion('despiece') + '<span>Despiece (todas)</span></button><p class="hud-panel__t">Cada parte</p>' : '';
    return h + partes.map(function (pt) {
      return '<div class="hud-fila' + (pt.oculto ? ' es-oculta' : '') + '">' +
        '<span class="hud-fila__t">' + iconoOpcion('parte') + '<span>' + esc(pt.nombre) + '</span></span>' +
        '<button class="hud-acc" type="button" data-parte-oculta="' + pt.id + '" aria-pressed="' + pt.oculto + '">' + (pt.oculto ? 'Mostrar' : 'Ocultar') + '</button>' +
        (pt.mueve ? '<button class="hud-acc" type="button" data-parte-mueve="' + pt.id + '" aria-pressed="' + pt.desplazado + '">' + (pt.desplazado ? 'Regresar' : 'Desplazar') + '</button>' : '') + '</div>';
    }).join('');
  }
  function marcaPartesAislado(partes) {
    var panel = document.querySelector('.hud-panel--partes');
    if (panel && partes) panel.innerHTML = filasPartes(partes);
  }
  function iconoMenu(nombre) {
    var p = nombre === 'partes'
      ? '<path d="m12 2 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 17l9 5 9-5"/>'
      : '<path d="M2.1 12a10.8 10.8 0 0 1 19.8 0 10.8 10.8 0 0 1-19.8 0Z"/><circle cx="12" cy="12" r="3"/>';
    return '<svg class="hud-menu__icon" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
  }
  // los botones de modo, sólo con ícono (los mismos trazos que herramientas/paginas.py, ICONOS)
  function iconoModo(nombre) {
    var p = {
      render: '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.4L12 15l-1.8-4.6L5.5 9l4.7-1.4L12 3Z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8L19 15Z"/>',
      historia: '<rect x="3" y="4" width="18" height="13" rx="1.5"/><path d="m10 8 5 2.5-5 2.5V8ZM8 21h8M12 17v4"/>',
      presentacion: '<path d="M3 8V4h4M17 4h4v4M21 16v4h-4M7 20H3v-4"/><path d="m4 4 16 16"/>',
      recorrido: '<path class="ic-play" d="M8 5v14l11-7L8 5Z"/><path class="ic-pausa" d="M8 5v14M16 5v14"/>'
    }[nombre];
    return '<svg class="hud-menu__icon" viewBox="0 0 24 24" aria-hidden="true">' + p + '</svg>';
  }
  function iconoOpcion(nombre) {
    var trazos = {
      color: '<path d="M12 3a9 9 0 1 0 0 18c1.7 0 2.2-1.4 1.2-2.5-.8-.9-.1-2.5 1.2-2.5H17a4 4 0 0 0 4-4c0-5-4-9-9-9Z"/>',
      perspectiva: '<path d="m12 2 9 5v10l-9 5-9-5V7l9-5Z"/><path d="m3 7 9 5 9-5M12 12v10"/>',
      rayado: '<path d="M4 8h16M4 12h16M4 16h16"/><rect x="3" y="3" width="18" height="18" rx="2"/>',
      plano: '<rect x="4" y="4" width="16" height="16"/>',
      despiece: '<path d="m12 3 8 4-8 4-8-4 8-4Z"/><path d="m4 13 8 4 8-4M12 11v6"/>',
      parte: '<path d="M4 4h7v7H4zM13 13h7v7h-7zM14 4h6v6M4 14h6v6"/>'
    };
    return '<svg class="hud-op__icon" viewBox="0 0 24 24" aria-hidden="true">' + trazos[nombre] + '</svg>';
  }
  // la barra de menús del aislado y la ficha (con los datos del uso, si hay)
  function barraAislado(ap, partes) {
    var nav = document.createElement('nav');
    nav.className = 'hud-barra hud-barra--aislado';
    nav.setAttribute('aria-label', 'Menús del aislado');
    var vista = '<button class="hud-op hud-op--color" type="button" data-capa="color" aria-pressed="' + prendida('color') + '">' + iconoOpcion('color') + '<span>Color</span></button>' +
      '<button class="hud-op" type="button" data-capa="perspectiva" aria-pressed="' + perspAct + '">' + iconoOpcion('perspectiva') + '<span>Perspectiva</span></button>' +
      '<div class="hud-oculto"><p class="hud-panel__t">Estilo</p>' +   // (Estilo oculto, Gabriel 2026-12-08)
      ['rayado', 'plano'].map(function (e) { var n = e === 'rayado' ? 'Rayado' : 'Plano'; return '<button class="hud-op hud-op--radio" type="button" data-estilo="' + e + '" aria-pressed="' + (estiloAct === e) + '">' + iconoOpcion(e) + '<span>' + n + '</span></button>'; }).join('') + '</div>';
    nav.innerHTML = (partes.length ? '<details class="hud-menu" name="hud"><summary class="hud-menu__t" title="Partes">' + iconoMenu('partes') + '<span>Partes</span></summary><div class="hud-panel hud-panel--partes">' + filasPartes(partes) + '</div></details>' : '') +
      (ap === 'vivienda' ? '<details class="hud-menu" name="hud" data-v4-menu><summary class="hud-menu__t" title="Detalle">' + iconoMenu('partes') + '<span>Detalle</span></summary><div class="hud-panel hud-panel--v4" data-v4-opciones></div></details>' : '') +
      (['comercio', 'cultura', 'industria'].includes(ap) ? '<details class="hud-menu" name="hud" data-uso-menu><summary class="hud-menu__t" title="Detalle">' + iconoMenu('partes') + '<span>Detalle</span></summary><div class="hud-panel hud-panel--v4" data-uso-opciones></div></details>' : '') +
      '<details class="hud-menu" name="hud"><summary class="hud-menu__t" title="Vista">' + iconoMenu('vista') + '<span>Vista</span></summary><div class="hud-panel">' + vista + '</div></details>' +
      '<button class="hud-presentacion hud-render hud-icono" type="button" data-modo-render aria-pressed="' + renderAct + '" title="Renderizar: vista realista con materiales, sol y sombras">' + iconoModo('render') + '<span class="hud-txt">Renderizar</span></button>' +
      '<button class="hud-presentacion hud-icono hud-recorrido" type="button" data-recorrido aria-pressed="' + recorridoAct + '" title="Recorrido de vistas: play / pausa (renderiza cada vista 5 s, sin fin)">' + iconoModo('recorrido') + '<span class="hud-txt">Recorrido de vistas</span></button>' +
      '<button class="hud-presentacion hud-historia hud-icono" type="button" data-modo-historia aria-pressed="' + historiaActiva + '" aria-keyshortcuts="F9" title="Modo historia (F9)">' + iconoModo('historia') + '<span class="hud-txt">Modo historia (F9)</span></button>' +
      '<button class="hud-presentacion hud-icono" type="button" data-modo-presentacion aria-pressed="' + modoPresentacion + '" aria-keyshortcuts="F8" title="Modo presentación: ocultar todo el HUD (F8)">' + iconoModo('presentacion') + '<span class="hud-txt">Modo presentación (F8)</span></button>' +
      '<button class="hud-salir" type="button" data-aisla-sale>Salir <span aria-hidden="true">✕</span></button>';
    var barra = document.querySelector('.hud-barra');
    barra.parentNode.insertBefore(nav, barra.nextSibling);
    var f = document.querySelector('[data-ficha]');
    if (f) {
      fichaAntes = f.innerHTML;
      var M = window.ATLAMPA_MERCADO, r = M && M.resumen, c = M && M.cinta, datos = [];
      if ((ap === 'comercio' || ap === 'nave-norte') && r) {
        var su = r.sur || {}, lo = r.locales || {};
        var jardinNE = 'Jardín de la esquina NE ' + Math.round(r.jardin_m2) + ' m² (' + Math.round(r.jardin_abierto_m2 || 0) + ' abiertos, alero ' + (r.alero_m || 0).toFixed(2) + ')';
        if (ap === 'nave-norte') {   // (la nave norte sola: no se cuela la sur)
          datos = [r.puestos + ' locales', 'Sobre la retícula de vivienda: isla, portal y calle de las plantas con pórtico', jardinNE, 'Foro bajo el hoyo (con vidrio)'];
        } else {
          var fondas = ((lo.PB_fonda_del_jardin || 0) + (lo.P2_racimos || 0)) / 4 + (su.racimos_pa || 0) + (su.racimos_pb || 0);
          datos = [(r.puestos + (su.puestos_pb || 0) + (su.puestos || 0)) + ' locales (norte ' + r.puestos + ' · sur PB ' + (su.puestos_pb || 0) + ' · sur PA ' + (su.puestos || 0) + ')',
            'Sur: manzanas en aparejo · ' + (su.respiros || 0) + ' respiros (tsuboniwa abajo, puente entre copas arriba) · ' + fondas + ' fondas con barra',
            'Jardín sur: ranura de doble altura sobre la franja (' + Math.round(su.ranura_m2 || 0) + ' m²) y esquina a doble altura (' + Math.round(su.doble_altura_m2 || 0) + ' m²)',
            'Norte sobre la retícula de vivienda: isla, portal y calle de las plantas con pórtico',
            jardinNE + ' · jardín sur ' + Math.round(su.jardin_sur_m2 || 0) + ' m²',
            'Foro bajo el hoyo (con vidrio) · cubierta sur: las dos aguas en módulos a tres alturas' + (su.cubierta_dobleces ? ', ' + su.cubierta_dobleces.canal + ' en canal y ' + su.cubierta_dobleces.lomo + ' en lomo' : '')];
          if (su.acuaponia_m2) datos.push('Acuaponia: vitrina de ' + Math.round(su.acuaponia_m2) + ' m²');
        }
        if (c) datos.push('Cinta del aro: ' + Math.round(c.largo) + ' m al ' + Math.max.apply(null, c.pendientes).toFixed(1) + ' %');
        datos.push('Fachada al aro: vidrio (por definir)');
      }
      f.innerHTML = '<h1 class="hud-ficha__t">' + esc(NOMBRE_USO[ap] || ap) + ' <span class="hud-ficha__sub">aislado</span></h1>' +
        (datos.length ? '<ul class="ad-datos">' + datos.map(function (d) { return '<li>' + esc(d) + '</li>'; }).join('') + '</ul>' : '') +
        '<p class="hud-ficha__nota">Axonometría · ' + (ap === 'nave-norte' ? 'doble clic en el vacío o Esc: cerrar' : 'doble clic: encuadre · Esc: salir') + '</p>';
    }
  }

  /* ---------- Menús ----------
     Desplegables de la barra de arriba (uno abierto a la vez, por el name
     del <details>); se cierran al picar fuera o con Escape. Un solo escucha
     para todos los botones: la ficha del apartado cambia entera. */
  /* ---------- Vista cambiada (2026-12-01) ----------
     Lo que se apaga o se esconde y no salta a la vista (la vivienda oculta, sin color, un corte) se dice abajo a la
     izquierda, con «Restablecer»: la página se abre de nuevo como al principio (el modo presentación se queda). */
  var NOMBRE_PARTE = { vivienda: 'Vivienda', comercio: 'Comercio', industria: 'Industria', cultura: 'Arte y cultura', aro: 'Aro',
    paisajismo: 'Paisajismo', estacionamiento: 'Estacionamiento' };
  function cambiosDeVista() {
    var c = [];
    Object.keys(ocultos).forEach(function (k) { if (ocultos[k] && k !== 'estructura') c.push((NOMBRE_PARTE[k] || k) + ' oculta'); });
    if (boton('modulos') && !prendida('modulos')) c.push('Vivienda apagada (Capas)');
    if (boton('paisaje') && !prendida('paisaje')) c.push('Paisaje apagado');
    if (boton('color') && !prendida('color')) c.push('Sin color');
    if (resAct) c.push('Resaltado: ' + (resAct === 'espacio' ? 'público / privado' : resAct === 'modulos' ? 'vivienda' : resAct));
    if (['x', 'y', 'z'].some(function (e) { return cortes[e] < 0.999; })) c.push('Corte activo');
    return c;
  }
  function actualizaCambios() {
    var c = historiaActiva ? [] : cambiosDeVista();
    if (!c.length) { if (cambiosEl) { cambiosEl.remove(); cambiosEl = null; } return; }
    if (!cambiosEl) {
      cambiosEl = document.createElement('div'); cambiosEl.className = 'ad-cambios';
      cambiosEl.innerHTML = '<span class="ad-cambios__t"></span><button type="button" data-restablece>Restablecer</button>';
      caja().appendChild(cambiosEl);
    }
    cambiosEl.firstChild.textContent = 'Vista cambiada: ' + c.join(' · ');
  }
  function restablece() {
    ['atlampa-cortes', 'atlampa-camara', 'atlampa-tablero', 'atlampa-transicion'].forEach(function (k) { try { sessionStorage.removeItem(k); } catch (e) { /* sin almacenamiento */ } });
    location.replace(location.pathname);
  }
  document.addEventListener('click', function (ev) {
    if (ev.target.closest('[data-restablece]')) { restablece(); return; }
    setTimeout(actualizaCambios, 0);   // después de que el tablero aplicó el clic
  });
  (function () {   // también siempre a la mano, al final del menú Vista
    var pv = document.querySelector('.hud-panel--vista');
    if (!pv) return;
    var t = document.createElement('p'); t.className = 'hud-panel__t'; t.textContent = 'Vista';
    var b = document.createElement('button'); b.className = 'hud-op'; b.type = 'button'; b.setAttribute('data-restablece', '');
    b.innerHTML = '<span>Restablecer como al abrir</span>';
    pv.appendChild(t); pv.appendChild(b);
  })();
  function cierraMenus(salvo) {
    [].forEach.call(document.querySelectorAll('.hud-menu[open]'), function (d) { if (d !== salvo) d.open = false; });
  }
  document.addEventListener('pointerdown', function (ev) {
    if (urbanRotationActive) stopUrbanRotation();
    if (!ev.target.closest('.hud-menu')) cierraMenus();
  });
  document.addEventListener('input', function (ev) {
    var s = ev.target.closest('[data-corte-eje]');
    if (!s || !dib) return;
    if (urbanRotationActive) stopUrbanRotation();
    ponCorte(s.getAttribute('data-corte-eje'), Number(s.value) / 100);
    actualizaCambios();
  });
  // Esc: cierra el menú; aislado, sale
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'F9') { ev.preventDefault(); if (!ev.repeat) previsualizaHistoria(); return; }
    if (ev.key === 'F8') { ev.preventDefault(); if (!ev.repeat) ponModoPresentacion(!modoPresentacion); return; }
    if (historiaActiva) {
      var kh = ev.key;
      if (kh === 'Escape') { ev.preventDefault(); salirHistoria(); }
      else if (HIST && /^(ArrowRight|ArrowDown|PageDown| |Enter)$/.test(kh)) { ev.preventDefault(); if (!ev.repeat) HIST.siguiente(); }
      else if (HIST && /^(ArrowLeft|ArrowUp|PageUp|Backspace)$/.test(kh)) { ev.preventDefault(); if (!ev.repeat) HIST.anterior(); }
      else if (HIST && kh === 'Home') { ev.preventDefault(); HIST.ir(0); }
      else if (HIST && /^[1-9]$/.test(kh)) { ev.preventDefault(); HIST.ir(+kh - 1); }
      return;
    }
    if (ev.key !== 'Escape') return;
    if (urbanRotationActive) stopUrbanRotation();
    if (datosAbiertos) cierraDatos();
    else if (document.querySelector('.hud-menu[open]')) cierraMenus();
    else if (aislado && !yendo) saleAislado();
  });
  document.addEventListener('click', function (ev) {
    var b = ev.target.closest('[data-recorrido], [data-modo-render], [data-modo-historia], [data-modo-presentacion], [data-capa], [data-fachada], [data-resalta], [data-sotano], [data-zoom], [data-ir], [data-estilo], [data-oculta], [data-inspecciona], [data-aisla], [data-aisla-sale], [data-parte-oculta], [data-parte-mueve], [data-despiece], [data-corte-reset], [data-corte-invierte], [data-v4-separa], [data-v4-piso], [data-v4-depto], [data-v4-muro], [data-v4-explota], [data-v4-reinicia], [data-uso-separa], [data-uso-piso], [data-uso-zona], [data-ver-piso], [data-subuso]');
    if (!b) return;
    if (urbanRotationActive) stopUrbanRotation();
    if (b.hasAttribute('data-recorrido')) { alternaRecorrido(); return; }
    if (b.hasAttribute('data-modo-render')) { ponRender(!renderAct); return; }
    if (b.hasAttribute('data-modo-historia')) { previsualizaHistoria(); return; }
    if (b.hasAttribute('data-modo-presentacion')) { ponModoPresentacion(!modoPresentacion); return; }
    if (historiaActiva && !b.hasAttribute('data-zoom')) return;
    if (!dib) return;
    if (b.hasAttribute('data-fachada')) { seleccionaFachada(b.getAttribute('data-fachada')); return; }
    if (b.hasAttribute('data-corte-reset')) { restableceCortes(); return; }
    if (b.hasAttribute('data-corte-invierte')) { invierteCorte(b.getAttribute('data-corte-invierte')); return; }
    if (b.hasAttribute('data-ir')) { ev.preventDefault(); cierraMenus(); if (aislado) saleAislado(); ir(b.getAttribute('data-ir')); return; }
    if (b.hasAttribute('data-v4-reinicia')) { reiniciaArbol(); return; }
    if (yendo) return;
    if (b.hasAttribute('data-v4-separa')) { var sep = window.AtlampaControl.setFloorSeparation(1); if (sep.ok) actualizaMenuV4(); return; }
    if (b.hasAttribute('data-v4-piso')) { seleccionaPisoV4(); return; }
    if (b.hasAttribute('data-v4-depto')) { seleccionaDepartamentoV4(b.getAttribute('data-v4-depto')); return; }
    if (b.hasAttribute('data-v4-muro')) { seleccionaMuroV4(b.getAttribute('data-v4-muro')); return; }
    if (b.hasAttribute('data-v4-explota')) { explotaMuroV4(); return; }
    if (b.hasAttribute('data-uso-separa')) { separaPisosUso(detalleUso.separacion ? 0 : 1); return; }
    if (b.hasAttribute('data-uso-piso')) { seleccionaPisoUso(b.getAttribute('data-uso-piso')); return; }
    if (b.hasAttribute('data-uso-zona')) { seleccionaZonaUso(b.getAttribute('data-uso-zona')); return; }
    if (b.hasAttribute('data-subuso')) { var us = usoPisos(); if (us) { dib.resaltaSubuso(us, b.getAttribute('data-subuso')); pintaPisos(); } return; }
    if (b.hasAttribute('data-ver-piso')) { var up = usoPisos(); if (up) { dib.verPisos(up, Number(b.getAttribute('data-ver-piso'))); pintaPisos(); } return; }
    if (b.hasAttribute('data-aisla')) { cierraMenus(); aislar(b.getAttribute('data-aisla')); }
    else if (b.hasAttribute('data-aisla-sale')) saleAislado();
    else if (b.hasAttribute('data-parte-oculta')) marcaPartesAislado(dib.ponParte(b.getAttribute('data-parte-oculta'), { oculto: b.getAttribute('aria-pressed') !== 'true' }));
    else if (b.hasAttribute('data-parte-mueve')) marcaPartesAislado(dib.ponParte(b.getAttribute('data-parte-mueve'), { desplazado: b.getAttribute('aria-pressed') !== 'true' }));
    else if (b.hasAttribute('data-despiece'))marcaPartesAislado(dib.despiece(b.getAttribute('aria-pressed') !== 'true'));
    else if (b.hasAttribute('data-oculta')) { var o = b.getAttribute('data-oculta'); ponOculta(o, !ocultos[o]); }
    else if (b.hasAttribute('data-inspecciona')) { cierraMenus(); inspecciona(b.getAttribute('data-inspecciona')); }
    else if (b.hasAttribute('data-capa')) {
      var n = b.getAttribute('data-capa'), si = b.getAttribute('aria-pressed') !== 'true';
      if (n === 'contexto') ponContexto(si);
      else ponCapa(n, si, true);
    } else if (b.hasAttribute('data-resalta')) { var v = b.getAttribute('data-resalta'); ponResalta(resAct === v ? '' : v); }
    else if (b.hasAttribute('data-estilo')) { estiloAct = b.getAttribute('data-estilo'); if (dib.estilo) dib.estilo(estiloAct); marcaGrupo('data-estilo', estiloAct); }
    else if (b.hasAttribute('data-sotano')) { var s = +b.getAttribute('data-sotano'); dib.sotano(s); marcaGrupo('data-sotano', s); }
    else if (b.hasAttribute('data-zoom')) {
      var z = b.getAttribute('data-zoom');
      if (z === '0') { dib.reencuadra(); escala(); zona.classList.remove('con-zoom'); }
      else acerca(z === 'mas' ? 1.5 : 1 / 1.5);
    }
  });
  function marcaGrupo(attr, val) {
    [].forEach.call(document.querySelectorAll('[' + attr + ']'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute(attr) === String(val))); });
  }
  // el apartado en el que se está, marcado en el menú
  function marcaApartado() {
    [].forEach.call(document.querySelectorAll('.hud-ir'), function (a) {
      if (a.getAttribute('data-ir') === ESCENA) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    marcaPartes();
  }

  /* ---------- Escena ----------
     monta(): arma el dibujo de la escena actual con lo que esté prendido en
     el tablero (que no cambia de un apartado a otro). */
  function monta() {
    dib = creaDibujo();
    window.AtlampaVista = dib;   // para capturas y frames clave desde la consola
    LIM = dib.limitesElevacion;
    x = 0; tramos = []; tramo = null; flujos = personas = sol = infra = false;
    var mini = document.querySelector('[data-minimapa]');
    ponMini = mini ? dib.minimapa(mini) : null;
    [].forEach.call(document.querySelectorAll('[data-capa]'), function (b) {
      var n = b.getAttribute('data-capa');
      if (n !== 'contexto') ponCapa(n, b.getAttribute('aria-pressed') === 'true');
    });
    aplicaCortes();
    [].forEach.call(document.querySelectorAll('[data-parte]'), function (d) { aplicaOculta(d.getAttribute('data-parte')); });
    ponResalta(resAct);
    marcaApartado();
    var r = zona.getBoundingClientRect();
    if (r.width && r.height) dib.aspecto(r.width / r.height);
    dib.vista(0, az, el);
    if (ponMini) ponMini(az);
    escala();
    pintaPisos();
  }

  /* ---------- Ir a otro apartado ---------- */
  var yendo = false, cache = {};
  function traePagina(esc) {
    if (!cache[esc]) cache[esc] = fetch(PAGINAS[esc], { credentials: 'same-origin' }).then(function (r) {
      if (!r.ok) throw new Error(r.status);
      return r.text();
    }).then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); });
    cache[esc].catch(function () { delete cache[esc]; });
    return cache[esc];
  }
  function precargaPaginas() {
    if (location.protocol === 'file:') return;
    Object.keys(PAGINAS).forEach(function (k) { if (k !== ESCENA) traePagina(k).catch(function () {}); });
  }
  // la cabeza, la columna lateral y los textos del dibujo, de la otra página
  function cambiaDom(doc, esc) {
    document.title = doc.title;
    document.body.setAttribute('data-escena', esc);
    ['[data-ficha]'].forEach(function (s) {
      var viejo = document.querySelector(s), nuevo = doc.querySelector(s);
      if (viejo && nuevo) viejo.parentNode.replaceChild(document.importNode(nuevo, true), viejo);
    });
    ['#ad-titulo-dibujo', '#ad-desc-dibujo', '[data-ruta]'].forEach(function (s) {
      var a = document.querySelector(s), b = doc.querySelector(s);
      if (a && b) a.textContent = b.textContent;
    });
  }
  // (2026-12-01) red de seguridad: si una animación de armado no acaba (pestaña congelada, un error en su
  // callback), a los 8 s se termina de golpe y los controles se sueltan; antes la página se quedaba «armando»
  var vigia = null;
  function bloquea(si) {
    yendo = si;
    trabajo.classList.toggle('armando', si);
    if (pagina) pagina.classList.toggle('armando', si);
    if (si) { dedos = {}; zona.classList.remove('arrastra'); tooltip(null); }
    clearTimeout(vigia);
    if (si) vigia = setTimeout(function () {
      if (!yendo) return;
      console.warn('[Atlampa] el armado no terminó a tiempo: se completa de golpe');
      if (dib && dib.completa) dib.completa();
      termina();
    }, 8000);
  }
  // monta() con un segundo intento; si tampoco, se dice en pantalla
  function montaSeguro() {
    try { monta(); return true; } catch (e) {
      reportaFalla('armar la escena', e);
      try { if (dib && dib.destruye) dib.destruye(); } catch (e2) { /* ya estaba roto */ }
      dib = null;
      try { monta(); quitaAviso(); return true; } catch (e3) {
        reportaFalla('armar la escena, 2.º intento', e3);
        dib = null;
        return false;
      }
    }
  }
  // la tarjeta de video soltó el contexto: se espera a que vuelva y se arma la escena de nuevo con el mismo tablero
  var sinContexto = null;
  window.addEventListener('atlampa:contexto', function (ev) {
    if (ev.detail.perdido) {
      avisa('La tarjeta de video soltó el modelo; recuperándolo…', { tipo: 'info' });
      sinContexto = setTimeout(function () { avisa('La tarjeta de video no devolvió el modelo.', { tipo: 'falla', recargar: true }); }, 6000);
      return;
    }
    clearTimeout(sinContexto);
    if (!dib) return;
    if (historiaActiva) salirHistoria();
    if (aislado) saleAislado();
    try { dib.destruye(); } catch (e) { /* el contexto viejo ya no sirve */ }
    dib = null;
    if (montaSeguro()) { quitaAviso(); if (dib.completa) dib.completa(); termina(); }
  });
  function ir(ap, desdeHistoria) {
    if (yendo || !PAGINAS[ap]) return;
    if (ap === ESCENA) return;
    cierraDatos(true);
    guarda('atlampa-camara', { az: azMeta, el: elMeta });
    if (quieto.matches || location.protocol === 'file:' || !window.fetch || !window.DOMParser) { salta(ap); return; }
    if (aislado) saleAislado();
    var de = ESCENA, doc = traePagina(ap), listo = false, hecho = false;
    // el contexto urbano es sólo de la general: se apaga al salir
    if (prendida('contexto')) marca(boton('contexto'), false);
    bloquea(true);
    document.body.classList.add('cambia-pagina');
    function sigue() {
      if (!listo || !hecho) return;
      doc.then(function (d) {
        var c0 = dib.camara ? dib.camara() : null;
        dib.destruye();
        cambiaDom(d, ap);
        ESCENA = ap; GENERAL = ap === 'general';
        ponRegresa();
        if (!desdeHistoria) history.pushState({ escena: ap }, '', PAGINAS[ap]);
        if (!montaSeguro()) { document.body.classList.remove('cambia-pagina'); bloquea(false); return; }
        document.body.classList.remove('cambia-pagina');
        bloquea(false);   // ya se puede mover mientras se dibuja
        if (porAislar) { var pa = porAislar; porAislar = null; aislar(pa); termina(); return; }
        if (c0) dib.camara(c0);   // del encuadre de antes al de ahora
        dib.arma(GENERAL ? de : null, ARMA, termina);
      });
    }
    doc.then(function () { listo = true; sigue(); }, function () { salta(ap); });
    dib.desarma(ap, DESARMA, function () { hecho = true; sigue(); });
  }
  // sin animación (o sin poder traer la página): se navega como siempre
  function salta(ap) {
    guarda('atlampa-transicion', { de: ESCENA, a: ap });
    var capas = {};
    [].forEach.call(document.querySelectorAll('[data-capa]'), function (b) { capas[b.getAttribute('data-capa')] = b.getAttribute('aria-pressed') === 'true'; });
    guarda('atlampa-tablero', { capas: capas, resalta: resAct, ocultos: ocultos });
    location.href = PAGINAS[ap];
  }
  function termina() {
    bloquea(false);
    ponRegresa();
    if (document.body.getAttribute('data-visor-estado') === 'cargando') ponEstado(fallas.length ? 'falla' : 'listo');
    actualizaCambios();
    ocioso();
    arranca();
    if (GENERAL && dib && dib.preparaContexto) {
      var arma = function () { if (dib && GENERAL) dib.preparaContexto(); };
      if (window.requestIdleCallback) requestIdleCallback(arma, { timeout: 2500 }); else setTimeout(arma, 600);
    }
    // si el navegador cambió de dirección mientras se armaba
    var esc = escenaDeDireccion();
    if (esc && esc !== ESCENA) ir(esc, true);
  }
  function escenaDeDireccion() {
    var f = location.pathname.split('/').pop() || 'index.html';
    for (var k in PAGINAS) if (PAGINAS[k] === f) return k;
    return null;
  }
  window.addEventListener('popstate', function (ev) {
    var esc = (ev.state && ev.state.escena) || escenaDeDireccion();
    if (esc && esc !== ESCENA && !yendo) ir(esc, true);
  });
  // al volver con el botón del navegador, la página puede venir de la caché a medio desarmar
  window.addEventListener('pageshow', function (ev) { if (ev.persisted) location.reload(); });

  /* ---------- Apartados en el modelo (general): se señalan y se pican ---------- */
  var etiqueta = null;
  function tooltip(ap, ev) {
    if (!etiqueta) { etiqueta = document.createElement('div'); etiqueta.className = 'ad-etiqueta'; etiqueta.setAttribute('aria-hidden', 'true'); trabajo.appendChild(etiqueta); }
    // (2026-12-11) la vivienda no tiene página, pero también se abre con un clic: también lleva su etiqueta
    var ok = ap && ap !== ESCENA && (PAGINAS[ap] || (ap === 'vivienda' && GENERAL && !aislado)) && !yendo;
    etiqueta.style.display = ok ? '' : 'none';
    zona.classList.toggle('sobre-ap', !!ok);
    var ad = svg.querySelector('.ad');
    if (ad) ad.setAttribute('data-sobre', ok ? ap : '');
    if (!ok) return;
    var r = trabajo.getBoundingClientRect();
    etiqueta.textContent = (NOMBRES[ap] || 'Vivienda') + ' →';
    etiqueta.style.left = (ev.clientX - r.left + 14) + 'px';
    etiqueta.style.top = (ev.clientY - r.top + 12) + 'px';
  }

  /* ---------- Cámara con el ratón y los dedos ----------
     Arrastrar: orbita (de lado el azimut, arriba / abajo la altura).
     Botón derecho / central o Shift: mueve el dibujo. Dos dedos: pellizco y
     mueve. Un clic sin arrastrar sobre un apartado: lo abre. */
  var GIRO_PX = 0.35, ALTO_PX = 0.22;   // grados por píxel arrastrado
  function enCuadro(ev) {
    var r = zona.getBoundingClientRect();
    return [(ev.clientX - r.left) / r.width, (ev.clientY - r.top) / r.height, r];
  }
  function acerca(f, fx, fy) { if (urbanRotationActive) stopUrbanRotation(); dib.acerca(f, fx, fy); escala(); zona.classList.toggle('con-zoom', dib.aumento() > 1); }
  function orbita(dAz, dEl) {
    if (urbanRotationActive) stopUrbanRotation();
    if (prendida('elevacion')) return;
    azMeta += dAz;
    var lim = dib && dib.dentro && dib.dentro() ? dib.limitesDentro : LIM;   // dentro de la nave se puede mirar hacia arriba
    elMeta = Math.max(lim[0], Math.min(lim[1], elMeta + dEl));
    arranca();
  }
  // Contrato acotado para los gestos de Jarvis. Cada llamada confirma si actuó.
  function controlListo() { return !!dib && !yendo; }
  window.AtlampaControl = {
    version: 4,
    ready: controlListo,
    enterStoryMode: entrarHistoria,
    exitStoryMode: salirHistoria,
    isolateUse: function (ap) {
      if (!controlListo()) return { ok: false, reason: 'not_ready' };
      if (!['vivienda', 'comercio', 'cultura', 'industria', 'aro'].includes(ap))
        return { ok: false, reason: 'use_not_in_tree' };
      if (aislado || ESCENA !== 'general' || prendida('contexto')) return { ok: false, reason: 'requires_predio' };
      aislar(ap);
      return { ok: true, use: ap, pending: ESCENA !== escenaDe(ap) };
    },
    isolateHousing: function () {
      if (!controlListo() || ESCENA !== 'general' || prendida('contexto')) return {ok:false,reason:'requires_general'};
      if (aislado && aislado !== 'vivienda') return {ok:false,reason:'other_isolation'};
      if (!aislado) aislar('vivienda');
      return {ok:aislado === 'vivienda',stage:detalleV4.etapa};
    },
    setUrbanContext: function (enabled) {
      if (!controlListo() || ESCENA !== 'general' || aislado) return { ok: false, reason: 'requires_predio' };
      ponContexto(!!enabled);
      return { ok: true, enabled: !!enabled };
    },
    startUrbanRotation: function () {
      if (!controlListo()) return { ok: false, reason: 'not_ready' };
      if (ESCENA !== 'general' || aislado) return { ok: false, reason: 'requires_predio' };
      if (urbanRotationActive) return { ok: true, active: true, alreadyActive: true };
      azMeta = az;
      mano = rapido = false;
      urbanRotationActive = true;
      arranca();
      return { ok: true, active: true, degreesPerSecond: URBAN_ROTATION_DEG_PER_SECOND };
    },
    stopUrbanRotation: stopUrbanRotation,
    orbit: function (deltaAzDeg, deltaElDeg) {
      if (!controlListo()) return { ok: false, reason: 'not_ready' };
      if (!Number.isFinite(deltaAzDeg) || !Number.isFinite(deltaElDeg)) return { ok: false, reason: 'invalid_delta' };
      var da = Math.max(-30, Math.min(30, deltaAzDeg));
      var de = Math.max(-30, Math.min(30, deltaElDeg));
      if (da) rapido = true; // usa TAU_MANO y la ruta rápida, no las flechas de 15°
      orbita(da, de);
      return { ok: true, azimuth: azMeta, elevation: elMeta, appliedAz: da, appliedEl: de };
    },
    pan: function (dx, dy) {
      if (!controlListo()) return {ok:false,reason:'not_ready'};
      if (prendida('contexto')) return {ok:false,reason:'context_pan_unavailable'};
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || Math.abs(dx) > 0.15 || Math.abs(dy) > 0.15)
        return {ok:false,reason:'invalid_delta'};
      dib.mueve(dx, dy);
      escala();
      return {ok:true,appliedX:dx,appliedY:dy};
    },
    zoom: function (factor) {
      if (!controlListo()) return { ok: false, reason: 'not_ready' };
      if (!Number.isFinite(factor) || factor < 0.8 || factor > 1.25) return { ok: false, reason: 'invalid_factor' };
      acerca(factor);
      return { ok: true, factor: factor };
    },
    setFloorSeparation: function (progress) {
      if (!controlListo()) return { ok: false, reason: 'not_ready' };
      if (!Number.isFinite(progress) || progress < 0 || progress > 1) return { ok: false, reason: 'invalid_progress' };
      if (ESCENA !== 'general') return { ok: false, reason: 'requires_general' };
      if (aislado && aislado !== 'vivienda') return { ok: false, reason: 'other_isolation' };
      if (detalleV4.etapa !== 'predio' && detalleV4.etapa !== 'vivienda') return {ok:false,reason:'detail_active'};
      if (aislado !== 'vivienda' || detalleV4.etapa !== 'vivienda')
        return { ok: false, reason: 'vivienda_no_aislada' };
      if (aislado !== 'vivienda' || !dib.separaPisos) return { ok: false, reason: 'vivienda_unavailable' };
      var estabaSeparado = dib.progresoPisos && dib.progresoPisos() > 0;
      var result = dib.separaPisos(progress);
      if (result.ok && estabaSeparado !== (progress > 0)) marcaPartesAislado(dib.partes());
      return result;
    },
    selectFloor: function (floor, volume) {
      if (['comercio', 'cultura', 'industria'].includes(aislado)) return seleccionaPisoUso(floor);
      if (floor !== 4 || (volume !== undefined && volume !== 'sur')) return {ok:false,reason:'only_floor_4_south_available'};
      return seleccionaPisoV4();
    },
    setUseFloorSeparation: separaPisosUso,
    selectModule: function (id) {
      return aislado === 'comercio' ? seleccionaZonaUso(id) : { ok: false, reason: 'commerce_floor_required' };
    },
    selectLocal: function (id) {
      return aislado === 'cultura' ? seleccionaZonaUso(id) : { ok: false, reason: 'culture_floor_required' };
    },
    selectApartment: seleccionaDepartamentoV4,
    pickApartment: function (clientX, clientY) {
      if (!controlListo() || detalleV4.etapa !== 'piso') return {ok:false,reason:'piso_no_aislado'};
      var id=dib.apartamentoEn({clientX:clientX,clientY:clientY});
      return id ? seleccionaDepartamentoV4(id) : {ok:false,reason:'no_apartment_at_point'};
    },
    selectWall: seleccionaMuroV4,
    pickWall: function (clientX, clientY) {
      if (!controlListo() || detalleV4.etapa !== 'departamento') return {ok:false,reason:'departamento_no_aislado'};
      var id=dib.muroEn({clientX:clientX,clientY:clientY});
      return id ? seleccionaMuroV4(id) : {ok:false,reason:'no_exterior_wall_at_point'};
    },
    explodeWall: explotaMuroV4,
    resetDetail: reiniciaArbol,
    setLateralSeparation: function (progress) {
      if (!controlListo()) return { ok: false, reason: 'not_ready' };
      if (!Number.isFinite(progress) || progress < 0 || progress > 1)
        return { ok: false, reason: 'invalid_progress' };
      if (aislado !== 'vivienda' || detalleV4.etapa !== 'muro')
        return { ok: false, reason: 'wall_not_selected' };
      if (progress === 0) return { ok: true, progress: 0, stage: 'muro' };
      var r = explotaMuroV4();
      return r.ok ? { ok: true, progress: 1, stage: 'capas', layers: r.layers } : r;
    },
    getAvailableActions: function () {
      if (historiaActiva) return { ok: true, stage: 'story_etapa1', storyMode: true, sceneReady: false, actions: ['exitStoryMode'] };
      var comunes = ['orbit', 'pan', 'zoom'];
      if (prendida('contexto')) return { ok: true, stage: 'contexto',
        actions: ['orbit', 'zoom', 'resetDetail', urbanRotationActive ? 'stopUrbanRotation' : 'startUrbanRotation'] };
      if (!aislado && ESCENA !== 'general') return { ok: true, stage: 'apartado_sin_aislar', actions: comunes.concat(['resetDetail']) };
      if (!aislado) return { ok: true, stage: 'predio', actions: comunes.concat(['setUrbanContext', urbanRotationActive ? 'stopUrbanRotation' : 'startUrbanRotation', 'isolateUse', 'resetDetail'], modoPresentacion ? ['enterStoryMode'] : []) };
      if (aislado === 'vivienda') {
        var a = { vivienda: ['setFloorSeparation', 'selectFloor'], piso: ['selectApartment', 'pickApartment'],
          departamento: ['selectWall', 'pickWall'], muro: ['setLateralSeparation', 'explodeWall'], capas: [] };
        return { ok: true, stage: detalleV4.etapa, actions: comunes.concat(a[detalleV4.etapa] || [], ['resetDetail']) };
      }
      var etapas = { uso: ['setUseFloorSeparation', 'selectFloor'], piso: aislado === 'industria' ? [] : [aislado === 'comercio' ? 'selectModule' : 'selectLocal'], zona: [] };
      return { ok: true, stage: detalleUso.etapa === 'predio' ? aislado : detalleUso.etapa,
        actions: comunes.concat(etapas[detalleUso.etapa] || [], ['resetDetail']),
        floors: detalleUso.etapa === 'uso' && dib.pisosUso ? dib.pisosUso(aislado) : [],
        zones: detalleUso.etapa === 'piso' && dib.zonasProvisionales ? dib.zonasProvisionales(aislado, detalleUso.piso) : [] };
    },
    getState: function () {
      return { ok: true, ready: controlListo(), scene: ESCENA, isolated: aislado,
        storyMode: historiaActiva, storyStage: historiaActiva ? 'etapa1' : null, storyStep: null, storyTransitioning: false, sceneReady: false,
        azimuth: azMeta, elevation: elMeta,
        floorProgress: dib && dib.progresoPisos ? dib.progresoPisos() : 0,
        lateralProgress: detalleV4.etapa === 'capas' ? 1 : 0,
        detailStage: aislado === 'vivienda' ? detalleV4.etapa : detalleUso.etapa,
        floor: detalleUso.piso, zone: detalleUso.zona, apartment: detalleV4.departamento, wall: detalleV4.muro,
        urbanContextVisible: prendida('contexto'), urbanRotationActive: urbanRotationActive };
    }
  };
  // La cámara puede detener cualquier gesto reconocido, incluso uno que el
  // árbol rechace. Para voz y otros controles, sólo una acción ejecutada
  // cancela el loop. El giro propio no pasa por estos métodos.
  Object.keys(window.AtlampaControl).forEach(function (name) {
    if (['ready', 'getState', 'getAvailableActions', 'enterStoryMode', 'exitStoryMode'].includes(name)) return;
    var original = window.AtlampaControl[name];
    if (typeof original !== 'function') return;
    window.AtlampaControl[name] = function () {
      if (historiaActiva && !['orbit', 'pan', 'zoom'].includes(name)) return { ok: false, reason: 'story_mode_active' };
      var result = original.apply(this, arguments);
      if (result && result.ok && urbanRotationActive) stopUrbanRotation();
      return result;
    };
  });
  // (2026-12-10) lo que usan la guía de entrada y el botón «Ver renders» (atlampa-guia.js): mismas funciones que los menús
  window.AtlampaPagina = {
    listo: function () { return controlListo() && !historiaActiva; },
    escena: function () { return ESCENA; },
    aislado: function () { return aislado; },
    saleAislado: function () { if (aislado) saleAislado(); },
    vistasIA: function () { return dib && dib.vistasIA ? dib.vistasIA() : null; },
    dib: function () { return dib; },
    render: function (si) { if (si !== undefined && !!si !== renderAct) ponRender(!!si); return renderAct; },
    contexto: function (si, inmediato) {
      if (!dib || !GENERAL || aislado) return false;
      if (prendida('contexto') !== !!si) ponContexto(!!si, inmediato);
      return true;
    },
    capa: function (n, si) { if (!dib || !boton(n)) return false; if (prendida(n) !== !!si) ponCapa(n, !!si); return true; },
    prendida: prendida,
    corte: function (eje, t) { if (dib) ponCorte(eje, t); },
    restableceCortes: function () { if (dib) { restableceCortes(); actualizaCambios(); } },
    encuadre: function () { var b = document.querySelector('[data-zoom="0"]'); if (b) b.click(); },
    gira: function (si) { return si ? window.AtlampaControl.startUrbanRotation() : stopUrbanRotation(); },
    datos: function (si) { if (si !== undefined && !!si !== datosAbiertos) { if (si) abreDatos(); else cierraDatos(false); } return datosAbiertos; }
  };
  var hoverPend = null, ultimaRueda = 0;
  zona.addEventListener('wheel', function (ev) {
    if (!dib) return;   // el motor 3D todavía carga
    ev.preventDefault();
    ultimaRueda = performance.now(); clearTimeout(hoverPend);
    if (yendo) return;
    if (historiaActiva) sincronizaHistoria();
    var c = enCuadro(ev), d = ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY;
    acerca(Math.exp(-d * 0.0018), c[0], c[1]);
  }, { passive: false });
  zona.addEventListener('contextmenu', function (ev) { ev.preventDefault(); });
  var dedos = {}, pell = 0, modo = null, recorrido = 0;
  function distancia() { var k = Object.keys(dedos); return k.length < 2 ? 0 : Math.hypot(dedos[k[0]].x - dedos[k[1]].x, dedos[k[0]].y - dedos[k[1]].y); }
  zona.addEventListener('pointerdown', function (ev) {
    if (!dib) return;   // el motor 3D todavía carga
    if (yendo) return;
    if (historiaActiva) { if (dib.historiaCorta) dib.historiaCorta(); sincronizaHistoria(); }
    dedos[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
    try { zona.setPointerCapture(ev.pointerId); } catch (e) { /* puntero que ya no existe */ }
    // como en Rhino: arrastrar (derecho o izquierdo) orbita; Shift o el botón central mueve
    modo = ev.shiftKey || ev.button === 1 ? 'mueve' : 'orbita';
    if (ev.button === 1) ev.preventDefault();   // sin el desplazamiento automático del botón central
    recorrido = 0;
    pell = distancia();
    zona.classList.add('arrastra', 'arrastra--' + modo);
    tooltip(null);
  });
  zona.addEventListener('pointermove', function (ev) {
    if (!dib) return;   // el motor 3D todavía carga
    var p = dedos[ev.pointerId];
    if (!p) {   // (en el render no se eligen usos)
      // Fluidez (2026-12-08): el uso bajo el cursor cuesta un rayo de ~35 ms; se busca cuando el ratón se detiene
      // (90 ms quieto), no en cada movimiento, y no mientras se hace zoom con la rueda
      clearTimeout(hoverPend);
      if (!historiaActiva && !renderAct && ev.pointerType === 'mouse' && !yendo) {
        var hx = ev.clientX, hy = ev.clientY;
        hoverPend = setTimeout(function () {
          hoverPend = null;
          if (Object.keys(dedos).length || yendo || renderAct || performance.now() - ultimaRueda < 300) return;
          var e2 = { clientX: hx, clientY: hy, pointerType: 'mouse' };
          tooltip(dib.apartadoEn(e2), e2);
        }, 90);
      }
      return;
    }
    if (yendo) return;
    var r = zona.getBoundingClientRect(), n = Object.keys(dedos).length, dx = ev.clientX - p.x, dy = ev.clientY - p.y;
    recorrido += Math.abs(dx) + Math.abs(dy);
    p.x = ev.clientX; p.y = ev.clientY;
    if (n === 1 && modo === 'mueve') { dib.mueve(dx / r.width, dy / r.height); escala(); }
    else if (n === 1 && recorrido > 3) { if (!mano && dib.pivote) dib.pivote(); mano = true; orbita(-dx * GIRO_PX, dy * ALTO_PX); }
    if (n === 2) {
      var d = distancia(), k = Object.keys(dedos), cx = (dedos[k[0]].x + dedos[k[1]].x) / 2, cy = (dedos[k[0]].y + dedos[k[1]].y) / 2;
      if (pell && d) acerca(d / pell, (cx - r.left) / r.width, (cy - r.top) / r.height);
      dib.mueve(dx / 2 / r.width, dy / 2 / r.height);
      pell = d;
    }
  });
  function suelta(ev) {
    var era = dedos[ev.pointerId], uno = Object.keys(dedos).length === 1;
    delete dedos[ev.pointerId];
    pell = distancia();
    if (!Object.keys(dedos).length) { zona.classList.remove('arrastra', 'arrastra--mueve', 'arrastra--orbita'); mano = false; }
    if (historiaActiva) return;
    // un clic (sin arrastrar) sobre un apartado lo abre
    if (era && uno && recorrido < 5 && ev.type === 'pointerup' && ev.button === 0 && !yendo && !historiaActiva) {
      if (detalleV4.etapa === 'piso') { var dep = dib.apartamentoEn(ev); if (dep) seleccionaDepartamentoV4(dep); return; }
      if (detalleV4.etapa === 'departamento') { var muro = dib.muroEn(ev); if (muro) seleccionaMuroV4(muro); return; }
      if (renderAct) return;   // en el render, picarle a un uso no lo abre
      // dentro de un uso: picarle a una de sus partes la destaca (y quita los pisos de arriba)
      var up = usoPisos(), su = up && dib.subusoEn ? dib.subusoEn(ev) : null;
      if (su && su.ap === up) {
        clearTimeout(clicPend);
        clicPend = setTimeout(function () { clicPend = null; if (!yendo) { dib.resaltaSubuso(su.ap, su.s); pintaPisos(); } }, 260);
        return;
      }
      var ap = dib.apartadoEn(ev);
      // (2026-12-15, Gabriel, celular: «si le pico a cualquiera de las cosas, se aísla», con una flecha para regresar)
      if (celularUI() && ap && !aislado && escenaDe(ap)) {
        clearTimeout(clicPend);
        clicPend = setTimeout(function () { clicPend = null; if (!yendo) aislar(ap); }, 260);
        return;
      }
      // la vivienda no tiene página: se abre aislada
      if (ap === 'vivienda' && GENERAL && !aislado) {
        clearTimeout(clicPend);
        clicPend = setTimeout(function () { clicPend = null; if (!yendo) aislar('vivienda'); }, 260);
        return;
      }
      if (ap && ap !== ESCENA && PAGINAS[ap] && !aislado) {
        clearTimeout(clicPend);
        clicPend = setTimeout(function () { clicPend = null; if (!yendo) ir(ap); }, 260);
      }
    }
  }
  zona.addEventListener('pointerup', suelta);
  zona.addEventListener('pointercancel', suelta);
  zona.addEventListener('pointerleave', function () { if (!Object.keys(dedos).length) tooltip(null); });
  // doble clic en una parte: aislarla (cuando se inspecciona, el mercado en Comercio; sobre la nave norte, abrirla);
  // en el vacío o ya aislado: encuadre (con la nave norte abierta, en el vacío la cierra)
  var clicPend = null;
  zona.addEventListener('dblclick', function (ev) {
    if (historiaActiva) return;   // en la presentación el doble clic no reencuadra al proyecto
    if (yendo || !dib) return;
    if (clicPend) { clearTimeout(clicPend); clicPend = null; }
    if (renderAct) { dib.reencuadra(); escala(); zona.classList.remove('con-zoom'); return; }   // (en el render no se aíslan usos)
    if (aislado === 'nave-norte' && !dib.apartadoEn(ev)) { saleAislado(); return; }
    if ((!aislado || aislado === 'comercio') && dib.naveNorteEn && dib.naveNorteEn(ev)) { aislar('nave-norte'); return; }
    var ap = aislado ? null : dib.apartadoEn(ev);
    if (ap && escenaDe(ap)) { aislar(ap); return; }
    dib.reencuadra(); escala(); zona.classList.remove('con-zoom');
  });
  // teclado, con el dibujo enfocado: flechas orbitan, + / − acercan, 0 encuadra
  zona.addEventListener('keydown', function (ev) {
    if (!dib) return;   // el motor 3D todavía carga
    if (yendo) return;
    if (historiaActiva) return;   // las atiende el teclado de la presentación
    var k = ev.key, hecho = true;
    if (/^Arrow/.test(k) && dib.pivote && !prendida('elevacion')) dib.pivote();   // gira sobre lo que está al centro
    if (k === 'ArrowLeft') orbita(15, 0);
    else if (k === 'ArrowRight') orbita(-15, 0);
    else if (k === 'ArrowUp') orbita(0, 5);
    else if (k === 'ArrowDown') orbita(0, -5);
    else if (k === '+' || k === '=') acerca(1.25);
    else if (k === '-') acerca(0.8);
    else if (dib.pasea && /^[wasdqe]$/i.test(k) && !ev.ctrlKey && !ev.metaKey) {   // caminar (dentro de las naves)
      var K = k.toLowerCase();
      dib.pasea(K === 'w' ? 1 : K === 's' ? -1 : 0, K === 'd' ? 1 : K === 'a' ? -1 : 0, K === 'e' ? 1 : K === 'q' ? -1 : 0); escala();
    }
    else if (k === '0') { dib.reencuadra(); escala(); zona.classList.remove('con-zoom'); }
    else hecho = false;
    if (hecho) ev.preventDefault();
  });

  /* ---------- Visibilidad y tamaño ---------- */
  // el encuadre toma la proporción del lienzo, que llena el espacio de trabajo
  function ajusta() {
    var r = zona.getBoundingClientRect();
    if (dib && r.width && r.height) dib.aspecto(r.width / r.height);
    escala();
  }
  if ('ResizeObserver' in window) new ResizeObserver(ajusta).observe(zona);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { visible = e[0].isIntersecting; arranca(); }).observe(zona);
  }
  document.addEventListener('visibilitychange', function () { visible = !document.hidden; arranca(); });
  window.addEventListener('resize', ajusta);
  if (quieto.addEventListener) quieto.addEventListener('change', function () { if (dib) dib.fluye(performance.now()); arranca(); });

  /* ---------- Arranque ----------
     Se traen a la vez el motor (atlampa-3d.js, Three.js de lib/) y los binarios del modelo. (2026-12-01) Cada binario
     se pide hasta 3 veces (el 2.º y 3.º sin caché: una copia rota en caché ya no se queda pegada), se revisa su tamaño
     y se ve su avance; si nada sirve, la pantalla lo dice y ofrece reintentar. */
  var h = location.hash.replace('#', '').split(',');
  var bim = window.ATLAMPA_REVIT;
  var vivienda4 = window.ATLAMPA_VIVIENDA4;
  var PRUEBA_FALLA = (/[?&]falla=([a-z]+)/.exec(location.search) || [])[1] || '';
  var carga = document.createElement('div');
  carga.className = 'ad-carga';
  carga.setAttribute('role', 'progressbar'); carga.setAttribute('aria-label', 'Cargando el modelo');
  carga.innerHTML = '<span class="ad-carga__t">Cargando el modelo</span><span class="ad-carga__barra"><i></i></span>';
  trabajo.appendChild(carga);
  var total = (bim ? bim.bytes : 0) + (vivienda4 ? vivienda4.bytes : 0), llevo = {};
  function avance(clave, n) {
    llevo[clave] = n;
    var s = 0; Object.keys(llevo).forEach(function (k) { s += llevo[k]; });
    var pc = total ? Math.min(100, Math.round(s / total * 100)) : 100;
    carga.querySelector('i').style.width = pc + '%';
    carga.setAttribute('aria-valuenow', String(pc));
  }
  var lenta = setTimeout(function () { carga.querySelector('.ad-carga__t').textContent = 'Cargando el modelo · la conexión va lenta, sigue bajando'; }, 15000);
  function traeBinario(ruta, bytes, nombre) {
    var intento = 0;
    function uno() {
      intento++;
      var url = './' + (PRUEBA_FALLA === 'bin' ? 'no-existe-' : '') + ruta + (VER ? '?' + VER : '');
      return fetch(url, { cache: intento > 1 ? 'reload' : 'default' }).then(function (r) {
        if (!r.ok) throw new Error('No cargó ' + nombre + ' (' + r.status + ')');
        if (!r.body || !r.body.getReader) return r.arrayBuffer();
        var lector = r.body.getReader(), partes = [], n = 0;
        return (function sigue() {
          return lector.read().then(function (p) {
            if (p.done) { var b = new Uint8Array(n), o = 0; partes.forEach(function (x) { b.set(x, o); o += x.length; }); return b.buffer; }
            partes.push(p.value); n += p.value.length; avance(ruta, n);
            return sigue();
          });
        })();
      }).then(function (buffer) {
        if (buffer.byteLength !== bytes) throw new Error(nombre + ' llegó incompleto (' + buffer.byteLength + ' de ' + bytes + ' bytes)');
        return buffer;
      }).catch(function (e) {
        avance(ruta, 0);
        if (intento >= 3) throw e;
        console.warn('[Atlampa] ' + e.message + '; otro intento');
        return new Promise(function (ok) { setTimeout(ok, 700 * intento); }).then(uno);
      });
    }
    return uno();
  }
  var modelo = bim ? traeBinario(bim.archivo, bim.bytes, 'la geometría del Revit').then(function (b) { bim.buffer = b; }) : Promise.resolve();
  var modeloVivienda4 = vivienda4 ? traeBinario(vivienda4.file, vivienda4.bytes, 'el nivel 4 sur').then(function (b) { vivienda4.buffer = b; }) : Promise.resolve();
  var hayWebGL = (function () { try { var c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
  var motor = hayWebGL ? import('./atlampa-3d.js' + (VER ? '?' + VER : '')) : Promise.reject(new Error('sin WebGL'));
  Promise.all([motor, modelo, modeloVivienda4]).then(function () {
    clearTimeout(lenta); carga.remove();
    arranque();
  }, function (e) {
    clearTimeout(lenta); carga.remove();
    console.error('No cargó el visor 3D:', e);
    ponEstado('falla');
    var p = document.createElement('div');
    p.className = 'ad-error';
    var t = document.createElement('p');
    t.textContent = !hayWebGL
      ? 'Este navegador no tiene WebGL encendido: el modelo 3D no puede dibujarse. Prueba con Chrome o Edge actualizados (y la aceleración por hardware encendida).'
      : 'No se pudo cargar el modelo: ' + ((e && e.message) || e) + '. Revisa la conexión y reintenta.';
    var b = document.createElement('button'); b.type = 'button'; b.textContent = 'Reintentar'; b.addEventListener('click', recarga);
    p.appendChild(t); if (hayWebGL) p.appendChild(b);
    trabajo.appendChild(p);
  });
  function arranque() {
  function num(pre) { var s = h.filter(function (v) { return v.indexOf(pre + '=') === 0; })[0]; return s ? parseFloat(s.slice(pre.length + 1)) : null; }
  if (num('az') !== null) az = azMeta = num('az');
  if (num('el') !== null) el = elMeta = num('el');
  // el tablero como se dejó en la página anterior (si se llegó navegando)
  var tab = lee('atlampa-tablero', true);
  if (tab) {
    Object.keys(tab.capas || {}).forEach(function (n) { if (n !== 'contexto') marca(boton(n), tab.capas[n]); });
    resAct = tab.resalta || '';
    if (tab.ocultos) ocultos = tab.ocultos;
  }
  if (!montaSeguro()) { ponEstado('falla'); avisa('El modelo no se pudo armar en este navegador.', { tipo: 'falla', recargar: true }); return; }
  var vistaElevacion = h.filter(function (s) { return /^elevacion=(norte|sur|este|oeste)$/.test(s); })[0];
  if (vistaElevacion) seleccionaFachada(vistaElevacion.slice(10));
  h.forEach(function (s) {
    var q = /^corte-([xyz])=(0(?:\.\d+)?|1(?:\.0+)?)$/.exec(s);
    if (q) ponCorte(q[1], Number(q[2]));
  });
  if (h.indexOf('contexto') >= 0) ponContexto(true, true);
  ['flujos', 'arboles', 'postes', 'personas', 'color', 'sol', 'esquema', 'corte', 'instalacion-electrica', 'instalacion-hidraulica'].forEach(function (n) { if (h.indexOf(n) >= 0) ponCapa(n, true); });
  if (h.indexOf('estructura') >= 0) ponOculta('estructura', false);
  if (h.indexOf('sinmodulos') >= 0) ponOculta('vivienda', true);
  var th = h.filter(function (s) { return /^resalta=/.test(s); })[0];
  if (th) ponResalta(th.slice(8));
  history.replaceState({ escena: ESCENA }, '', location.href);

  // Al abrir la página la escena también se arma (si se llega navegando desde
  // otro apartado, la cámara se abre desde él).
  var tr = lee('atlampa-transicion', true);
  var aisla0 = h.filter(function (s) { return /^aisla=/.test(s); })[0];
  if (aisla0) { aislar(aisla0.slice(6)); termina(); }
  else if (quieto.matches || h.indexOf('contexto') >= 0) { termina(); }
  else {
    bloquea(true);
    dib.arma(tr && tr.a === ESCENA && GENERAL ? tr.de : null, ARMA, termina);
  }
  if (window.requestIdleCallback) requestIdleCallback(precargaPaginas, { timeout: 3000 });
  else setTimeout(precargaPaginas, 1500);
  }
})();
