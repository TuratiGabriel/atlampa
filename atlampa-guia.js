/* atlampa-guia.js — la guía de entrada y el botón «Ver renders» (2026-12-10)

   Gabriel: al mandar el link, la gente no sabía qué podía hacer. Al usuario promedio le interesa llegar a la imagen
   objetivo (cómo se verá el predio) antes que a lo arquitectónico; y en el celular tiene que funcionar.

   1. Botón «Ver renders» siempre a la vista (en el celular, al centro sobre la barra; en escritorio, abajo a la
      izquierda): prende el render y vuela directo a una vista FR. Mientras el render está prendido se esconde
      (ahí ya está la barra con las 18).
   2. Guía de entrada (sólo la primera vez en ese navegador; «?» junto al botón la repite; ?intro la fuerza):
      corta y sin explicar de más, como el modo presentación (sin HUD), en 4 pasos con barra de avance tipo historias:
        contexto urbano → se acerca al predio → el corte baja hasta el nivel 4 → personas y circulación →
      y al final una sola pista sobre el botón. Tocar el modelo o «Saltar» la termina y deja todo como estaba.
   Referencias: NN/g (tutoriales móviles: mejor mostrar que explicar, una sola pista en contexto); el patrón de
   historias (barra segmentada, tocar para saltar).
   Usa window.AtlampaPagina (atlampa-pagina.js); no toca el motor. */
(function () {
  'use strict';
  if ((document.body.getAttribute('data-escena') || 'general') !== 'general') return;   // (la guía, sólo en el predio)
  const QUIETO = window.matchMedia('(prefers-reduced-motion: reduce)');
  const PRIMERA = '26';           // la vista con la que abre «Ver renders»: la aérea del conjunto
  const CLAVE = 'atlampa-guia-vista';
  const P = () => window.AtlampaPagina;
  const celular = () => window.matchMedia('(max-width: 820px), (pointer: coarse)').matches;
  const espera = ms => new Promise(ok => setTimeout(ok, ms));
  const lee = () => { try { return localStorage.getItem(CLAVE); } catch (e) { return '1'; } };
  const guarda = () => { try { localStorage.setItem(CLAVE, '1'); } catch (e) { /* sin almacenamiento */ } };
  const VER = (document.currentScript && document.currentScript.src.split('?')[1]) || '';

  /* ---------- el corte: a la mitad del nivel 4 de la vivienda (misma cuenta que CORTE_LIM de atlampa-3d.js) ---------- */
  function corteNivel4() {
    const M = window.ATLAMPA_MODULOS;
    if (!M || !M.z0 || !M.alto || !M.paso) return 0.78;
    const arriba = Math.max(14, M.z0 + 8 * M.alto), y = M.z0 + 3 * M.paso + 1.4;   // nivel 1 en z0; 1.4 m sobre el piso
    return Math.max(0, Math.min(1, (y + 14) / (arriba + 14)));
  }

  /* ---------- el botón ---------- */
  const cta = document.createElement('div');
  cta.className = 'guia-cta';
  cta.innerHTML =
    '<button class="guia-cta__ver" type="button" data-guia-renders>' +
      '<span class="guia-cta__fotos" aria-hidden="true"><img src="renders-ia/mini/04.jpg' + (VER ? '?' + VER : '') + '" alt=""><img src="renders-ia/mini/' + PRIMERA + '.jpg' + (VER ? '?' + VER : '') + '" alt=""></span>' +
      '<span class="guia-cta__txt"><b>Ver renders</b><small>Cómo se verá · 18 vistas</small></span>' +
    '</button>' +
    '<button class="guia-cta__otra" type="button" data-guia-intro aria-label="Ver la guía de entrada otra vez" title="Ver la guía otra vez">?</button>' +
    '<p class="guia-pista" role="status" hidden></p>';
  document.body.appendChild(cta);
  const pista = cta.querySelector('.guia-pista');

  async function verRenders() {
    termina(true);
    quitaPista();
    const p = P();
    if (!p || !p.listo()) return;
    if (p.prendida('contexto')) p.contexto(false, true);
    p.render(true);
    const ia = p.vistasIA();
    if (ia) ia.ir(PRIMERA);
  }
  cta.querySelector('[data-guia-renders]').addEventListener('click', verRenders);
  cta.querySelector('[data-guia-intro]').addEventListener('click', () => { quitaPista(); guia(); });
  // (mientras el render está prendido, el botón sobra: ahí está la barra con todas las vistas)
  setInterval(() => {
    const p = P();
    document.body.classList.toggle('guia-con-render', !!(p && p.render()));
  }, 400);

  /* ---------- la pista final: una sola, sobre el botón ---------- */
  let tPista = 0;
  function muestraPista() {
    pista.innerHTML = '<b>Empieza aquí:</b> mira cómo se verá.<span>' +
      (celular() ? 'Arrastra para girar · pellizca para acercar · toca un edificio para entrar'
        : 'Arrastra para girar · rueda para acercar · clic en un edificio para entrar') + '</span>';
    pista.hidden = false;
    cta.classList.add('guia-cta--llama');
    clearTimeout(tPista);
    tPista = setTimeout(quitaPista, 9000);
    setTimeout(() => window.addEventListener('pointerdown', quitaPista, { once: true, capture: true }), 600);
  }
  function quitaPista() { clearTimeout(tPista); pista.hidden = true; cta.classList.remove('guia-cta--llama'); }

  /* ---------- la guía ---------- */
  const PASOS = [
    { k: 'Col. Atlampa · Cuauhtémoc, CDMX', t: 'Un predio entre Fresno, Sabino, Clavel y Eulalia Guzmán.' },
    { k: 'El proyecto', t: 'Vivienda, mercado, arte y cultura, industria y paisaje, unidos por el aro.' },
    { k: 'Corte', t: 'Corta el modelo a cualquier altura: aquí, el nivel 4 de la vivienda.' },
    { k: 'Personas y circulación', t: 'Mira quién lo habita y por dónde se recorre.' }
  ];
  const capa = document.createElement('div');
  capa.className = 'guia';
  capa.innerHTML = '<div class="guia__barras">' + PASOS.map(() => '<i><b></b></i>').join('') + '</div>' +
    '<button class="guia__saltar" type="button">Saltar</button>' +
    '<div class="guia__texto" aria-live="polite"><p class="guia__k"></p><p class="guia__t"></p></div>';
  document.body.appendChild(capa);
  const barras = [...capa.querySelectorAll('.guia__barras i')];
  capa.querySelector('.guia__saltar').addEventListener('click', () => termina());

  let tok = 0, corriendo = false;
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
  // el corte baja (o sube) suave, de t0 a t1
  function bajaCorte(t0, t1, ms, t) {
    return new Promise(ok => {
      const ini = performance.now();
      (function cuadro(ahora) {
        if (t !== tok) { ok(false); return; }
        const k = Math.min(1, (ahora - ini) / ms), s = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
        P().corte('y', t0 + (t1 - t0) * s);
        if (k < 1) requestAnimationFrame(cuadro); else ok(true);
      })(ini);
    });
  }
  // zoom suave hasta f (con los pasos del control, de a lo más 1.25)
  async function acerca(f, ms, t) {
    const n = 12, k = Math.pow(f, 1 / n);
    for (let i = 0; i < n && t === tok; i++) { if (window.AtlampaControl) window.AtlampaControl.zoom(k); await espera(ms / n); }
  }
  // deja el modelo como estaba antes de la guía
  let antes = null;
  function limpia() {
    const p = P();
    if (!p || !antes) return;
    p.capa('circulacion', antes.circulacion);
    p.capa('personas', antes.personas);
    p.restableceCortes();
    if (!antes.contexto && p.prendida('contexto')) p.contexto(false);
    p.gira(false);
    if (antes.acerco) p.encuadre();
    antes = null;
  }
  function termina(sinPista) {
    if (!corriendo) return;
    tok++; corriendo = false;
    limpia();
    capa.classList.remove('guia--ver');
    document.body.classList.remove('en-guia');
    guarda();
    if (!sinPista) setTimeout(muestraPista, 500);
  }
  async function guia() {
    const p = P();
    if (!p || corriendo) return;
    if (!p.listo() || p.aislado() || p.render() || document.body.classList.contains('modo-presentacion')) { muestraPista(); return; }
    if (QUIETO.matches) { guarda(); muestraPista(); return; }
    const t = ++tok; corriendo = true;
    antes = { contexto: p.prendida('contexto'), personas: p.prendida('personas'), circulacion: p.prendida('circulacion') };
    document.body.classList.add('en-guia');
    capa.classList.add('guia--ver');
    const sigue = () => t === tok;
    // 1. el contexto: la cámara se aleja hasta la colonia y gira despacio
    paso(0, 3800);
    p.contexto(true);
    p.gira(true);
    await espera(3800); if (!sigue()) return;
    // 2. se acerca al predio
    paso(1, 3000);
    p.contexto(false);
    await espera(3000); if (!sigue()) return;
    // 3. el corte baja hasta el nivel 4
    paso(2, 3200);
    if (!(await bajaCorte(1, corteNivel4(), 1800, t))) return;
    await espera(1400); if (!sigue()) return;
    // 4. personas y circulación (con el corte puesto se ve la planta baja)
    paso(3, 4200);
    p.capa('personas', true);
    p.capa('circulacion', true);
    antes.acerco = true; acerca(1.6, 1500, t);   // (un poco más cerca: que se lea la gente)
    await espera(3400); if (!sigue()) return;
    p.capa('circulacion', antes.circulacion);
    p.capa('personas', antes.personas);
    await bajaCorte(corteNivel4(), 1, 800, t);
    if (!sigue()) return;
    p.encuadre();
    termina();
  }
  // tocar el modelo durante la guía la termina: el usuario ya quiere moverlo él
  document.addEventListener('pointerdown', ev => {
    if (corriendo && !ev.target.closest('.guia')) termina();
  }, true);
  document.addEventListener('keydown', ev => { if (corriendo && ev.key === 'Escape') termina(); });

  /* ---------- arranque: cuando el modelo ya se armó ---------- */
  const forzada = /[?&]intro\b/.test(location.search);
  const conHash = location.hash.length > 1;   // (las direcciones para capturas no llevan guía)
  (async function () {
    for (let i = 0; i < 150; i++) {   // hasta ~45 s
      const p = P();
      if (document.body.getAttribute('data-visor-estado') === 'falla') return;
      if (p && p.listo()) break;
      await espera(300);
    }
    if (!P() || !P().listo()) return;
    await espera(700);
    document.body.classList.add('guia-lista');
    if (forzada || (!lee() && !conHash)) guia();
  })();
  window.AtlampaGuia = { guia, termina, verRenders };
})();
