// graba-intro.js — graba la intro del visor (intro/*.mp4, 10 s, 30 cps) cuadro por cuadro (2026-12-13).
// Volver a correrlo cuando cambie el modelo; la toma termina en el encuadre con que abre el visor.
// Requiere Node, `npm i playwright-core` (en cualquier carpeta fuera del repo, con NODE_PATH apuntando a ella),
// Edge instalado y el visor servido en http://localhost:8170 (herramientas/servidor.py 8170). Sin texto, sin HUD.
//   node graba-intro.js 390 844 2 cuadros-movil      → ffmpeg -framerate 30 -i cuadros-movil/%04d.jpg -vf scale=540:1168
//   node graba-intro.js 1280 720 1.5 cuadros-esc        -c:v libx264 -preset veryslow -crf 30 -pix_fmt yuv420p
//                                                        -movflags +faststart -an intro/intro-movil.mp4  (y su .jpg del cuadro 0)
// El reloj falso de Playwright avanza 1/30 s por cuadro: la toma sale igual de fluida aunque cada cuadro tarde.
const { chromium } = require('playwright-core');
const fs = require('fs');
const [W, H, DPR, OUT] = [+process.argv[2], +process.argv[3], +process.argv[4], process.argv[5]];
const FPS = 30, DUR = 10, N = FPS * DUR;
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const b = await chromium.launch({ headless: true, channel: 'msedge', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR });
  await ctx.addInitScript(() => { try { localStorage.setItem('atlampa-guia-vista', '1'); } catch (e) {} });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('ERR', e.message));
  await page.clock.install();
  await page.goto('http://localhost:8170/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.AtlampaPagina && AtlampaPagina.listo(), null, { timeout: 120000 });
  await page.addStyleTag({ content: `
    body > *:not(.ad-pagina){ display:none !important; }
    .hud-cabeza,.hud-barra,.hud-ficha,.hud-camara,.hud-dato-punto,.ad-ayuda,.ad-etiqueta,.ad-cambios,.ad-estado,.ad-carga,.circ-hud,.ia-capa{ display:none !important; }` });
  // preparación, en tiempo real: el encuadre del predio, personas y contexto cargados
  await page.evaluate(async () => {
    const esp = ms => new Promise(r => setTimeout(r, ms));
    const p = AtlampaPagina, d = p.dib();
    const G = window.__G = {};
    G.P = d.camaraEstado();
    p.capa('personas', true);
    await esp(1500);
    p.contexto(true, true);
    for (let i = 0; i < 100 && d.contextoListo && !d.contextoListo(); i++) await esp(100);
    await esp(1500);
    // (el contexto no mueve la cámara: el arranque es una toma alta y girada sobre el mismo centro)
    G.A = { c: G.P.c.slice(), h: G.P.h * 3.2, az: G.P.az - 35, el: Math.min(70, G.P.el + 24) };
    const M = window.ATLAMPA_MODULOS, arriba = Math.max(14, M.z0 + 8 * M.alto), y = M.z0 + 3 * M.paso + 1.4;
    G.t4 = Math.max(0, Math.min(1, (y + 14) / (arriba + 14)));
    d.camaraIA(G.A, null);
  });
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1000));
  // la coreografía: una sola toma, sin cortes; cada fase empieza antes de que acabe la anterior
  await page.evaluate(({ DUR }) => {
    const p = AtlampaPagina, d = p.dib(), G = window.__G;
    const donde = d.personaGuia ? d.personaGuia() : null;
    const io = k => k <= 0 ? 0 : k >= 1 ? 1 : (1 - Math.cos(Math.PI * k)) / 2;           // seno, entra y sale suave
    const fase = (t, a, b) => io((t - a) / (b - a));
    const dAz = (a, b) => ((((b - a) % 360) + 540) % 360) - 180;
    const mezcla = (x, y, s) => ({ c: x.c.map((v, i) => v + (y.c[i] - v) * s), h: x.h * Math.pow(y.h / x.h, s),
      az: x.az + dAz(x.az, y.az) * s, el: x.el + (y.el - x.el) * s });
    let f = null, ctxFuera = false, cortado = false;
    const ini = performance.now();
    (function cuadro(ahora) {
      const t = Math.min(DUR, (ahora - ini) / 1000);
      // 1. de la colonia al predio (0–3.4 s), girando apenas
      let cam = mezcla(G.A, G.P, fase(t, 0, 3.4));
            // 2. el corte baja al nivel 4 y sube, mientras la cámara llega (1.8–4.4 s)
      if (t >= 1.8 && t <= 4.4) p.corte('y', 1 - (1 - G.t4) * Math.sin(Math.PI * (t - 1.8) / 2.6) ** 2);
      else if (t > 4.4 && !cortado) { cortado = true; p.restableceCortes(); }
      // 3. a una persona y la sigue, rodeándola (3.6–8 s)
      if (donde) {
        const q = donde(), obj = [q[0], q[1] + 0.9, q[2]];
        f = f ? f.map((v, i) => v + (obj[i] - v) * 0.12) : obj;
        const sigue = { c: f, h: 15, el: 40, az: G.P.az + 14 * io((t - 3.6) / 6) };
        cam = mezcla(cam, sigue, fase(t, 3.6, 5.6));
        // 4. se aleja al encuadre del predio, el mismo con que abre el visor (7.6–10 s)
        cam = mezcla(cam, G.P, fase(t, 7.6, DUR));
        if (!ctxFuera && t > 5.2) { ctxFuera = true; p.contexto(false, true); }
      }
      // en los dos tránsitos (clavado y regreso) la cámara mira más desde arriba: la vivienda no se atraviesa
      cam.el += 26 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 3.4) / 2.6))) + 26 * Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 7.4) / 2.6)));
      d.camaraIA(cam, null);
      if (t < DUR) requestAnimationFrame(cuadro);
    })(ini);
  }, { DUR });
  const cdp = await ctx.newCDPSession(page);
  for (let i = 0; i < N; i++) {
    await page.clock.runFor(i % 3 === 2 ? 34 : 33);
    const r = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
    fs.writeFileSync(OUT + '/' + String(i).padStart(4, '0') + '.jpg', Buffer.from(r.data, 'base64'));
    if (i % 30 === 0) console.log('cuadro', i);
  }
  await b.close();
})();
