/* ATLAMPA — la vista renderizada («Renderizar», 2026-12-01, Diego: «que sea lo más fotorrealista posible sin que se
   trabe y que jale fluido»; de lejos fotorrealista, de cerca sin exagerar).

   No es otro estilo del visor: cambia, mientras está prendida, los materiales de cada pieza por materiales físicos
   (MeshStandardMaterial) y pone la luz de un día: el sol con sombras, el cielo como luz ambiental (IBL), la neblina de
   la distancia y el tono de cámara (ACES). Al apagarla todo vuelve a como estaba.

   Para que no se trabe:
   - las texturas se dibujan aquí (canvas), una vez: ladrillo, lámina engargolada, concreto (liso y de cimbra),
     adoquín, pasto, asfalto y grava; se aplican por la posición en el mundo (las piezas de Revit no traen UV);
   - un solo sol y su mapa de sombras sólo se recalcula cuando la cámara se detiene (al maniobrar se usa el último);
   - al quedarse quieta la cámara, un cuadro afinado: las sombras al día y la oclusión ambiental (ver «Quieto»);
   - un prepase de profundidad: el sombreado pesado corre una vez por pixel y no ~4 (ver «Prepase»); la sombra del sol
     sólo se lee en las caras que miran al sol; una sola lectura de textura donde basta. Nada de esto cambia la imagen
     (comparado pixel por pixel). Medido en la Vega 10 a 1920 × 1080: de cerca 77 → 33 ms por cuadro, vista media
     53 → 32 ms, general 17 → 13 ms (2026-12-01).

   Materiales (Diego): el aro amarillo; la vivienda, lámina medio plateada, con el control solar de las ventanas en
   amarillo; el mercado, muros de ladrillo y la cubierta alternando lámina y vidrio; la industria, concreto aparente
   con marcos y puertas amarillos; arte y cultura blanca, con la plataforma del aro y las escaleras amarillas y las
   columnas y las sombrillas blancas. Lo demás (paisaje, calles, contexto, autos), a criterio: ver RECETAS. */
(function () {
  'use strict';

  /* ---------- PROPUESTA: todo lo que se afina a ojo ---------- */
  const AJUSTE = {
    exposicion: 0.86,
    sol: { dir: [-0.45, 0.8, 0.55], color: '#ffefd6', fuerza: 4.2, mapa: 4096, caja: 150 },   // (la misma luz que el visor)
    cielo: { cenit: '#6f9bd0', horizonte: '#dfe6eb', suelo: '#b9bbb2' },
    luzCielo: { cenit: '#a9bdd6', horizonte: '#e4e6e6', suelo: '#a3a49c' },   // el cielo con que se alumbra (menos azul: las sombras no se van a azul)
    // el fondo (2026-12-01, Diego: «que el fondo tenga un tono azulado como el cielo de la imagen»): un degradado en pantalla,
    // de arriba a abajo, con los colores medidos en el cielo de la foto de referencia. Sin suelo alrededor (Diego: «quita el
    // suelo»): el predio queda sobre el fondo, como maqueta
    fondo: ['#1f5c7b', '#4f7598', '#6a86a8', '#959bb0'],
    // el cielo que refleja la lámina de vivienda («gran parte del tono azulado de esos edificios es el reflejo del cielo»).
    // Abajo también es azul: el visor ve los muros desde arriba y, si no, reflejarían el piso gris
    cieloViv: { cenit: '#5a88a4', horizonte: '#c4d6e2', suelo: '#a6bccc' },
    niebla: [150, 2400],     // m más allá de la distancia de la cámara al centro
    ambiente: 0.6,           // cuánto alumbra el cielo (IBL)
    hemiK: 1.45,             // (el hemisferio que la sustituye en lo rugoso: ver hazHemi)
    quieto: 220,             // ms sin mover la cámara para afinar el cuadro
    // oclusión ambiental del cuadro quieto (m, 0…1). Apagada (2026-12-01, Diego: «quítale el efecto de sombreado de las
    // esquinas… y abajo de los árboles, sin quitarle la sombra normal»); el sol y sus sombras siguen igual
    oa: { radio: 2.2, fuerza: 0 },
    // resolución mientras se mueve la cámara (× la del visor; al detenerse vuelve a la completa). En 1: completa siempre
    // (2026-12-01, Diego: en Chrome «se pone borrosa hasta que lo dejo de mover»; medido, casi no ganaba fluidez)
    resMov: 1,
    // resolución del render (× la del visor): con menos de 1, la escena se pinta a esa fracción y se reescala con un
    // afilado adaptativo al contraste (ver pintaEscalado; afilado: 0 suave … 1 máximo). Se probó 0.85 (2026-12-01: ~9 %
    // más rápido en vista media, ~17 % de cerca) y Diego pidió regresarla a la normal: «sí bajó mucho». En 1 no se usa
    escala: 1, afilado: 0.55,
    // prepase de profundidad (2026-12-01, fluidez; la imagen sale idéntica, pixel por pixel): primero sólo la profundidad
    // de lo opaco y luego el cuadro, que ya sólo sombrea la superficie que se ve. Ver prepase
    prepase: true, prepaseFiltro: true,
    sombraCara: true, unaTex: true,   // (ahorros del sombreador que no cambian la imagen: ver LUCES_INICIO y receta)
    vidrio: 0.42           // opacidad del vidrio (Diego: «ligeramente más transparentes», 0.72 → 0.6; «aún más», → 0.42)
  };
  // los colores (sRGB, como se ven) y el acabado de cada cosa
  const C = {
    // (2026-12-01, Diego, con una foto de referencia: el aro, arte y cultura, la industria y el control solar de vivienda,
    // amarillos como sus arcos (en la foto, #dea204 al sol; el control solar pasó por naranja y volvió al amarillo); y la
    // lámina de vivienda, como sus paneles: casi blanca, metálica, con un subtono azul. Los valores están ajustados para que
    // en pantalla, con el sol y el tono ACES, se vean así: el amarillo da #deb146 al sol, el mismo tono de la foto (42°; más
    // saturado no se puede: ACES aclara los colores fuertes). La lámina («más azulada, lisa y
    // metálica»): plata casi blanca con 90 % de metal, que toma el azul del reflejo de su cielo (AJUSTE.cieloViv); de lado se
    // ve #8a9ba6 (204°, azul / rojo 1.20), dentro de lo que miden los paneles de la foto (#7c929e a #97a7ac))
    amarillo: '#c88a00', blanco: '#e9e8e3', plata: '#e6eaec', antracita: '#3a3d40', vidrio: '#7f949e',
    ladrillo: '#a2563b', concreto: '#bcb8b0', concretoClaro: '#cdc9c1', acero: '#4b5054', adoquin: '#c6c2ba',
    banqueta: '#c2beb6', asfalto: '#55595b', pasto: '#5f7d3c', tierra: '#6e5640', agua: '#1d3a42', humedal: '#45533a',
    follaje: '#46652f', tronco: '#4f3e30'
  };
  // los pétreos y suelos del boceto: el color del visor (papelTenido) → el del material
  const TENIDO = {
    'tezontle~ff8a66': ['grava', '#8a3a29'], 'tezontle~a8a29c': ['grava', '#3c3836'], 'tezontle~ffffff': ['grava', '#e6e3dc'],
    'tezontle~d6d9d4': ['grava', '#8f918b'], 'tezontle~f2eee6': ['concreto', '#c9c5bd'],
    'verde~c8e07a': ['pasto', '#6b8a3f'], 'verde~e0aa78': ['tierra', '#6a4f38'], 'agua~8fd0ff': ['agua', C.agua]
  };
  /* El contexto urbano (2026-12-01, Diego, con dos vistas de Google Earth de la colonia: «que el contexto se parezca más en
     colores y apariencia de los edificios» a Atlampa, sin detallarlo y sin perder fluidez). En la foto aérea las azoteas
     son ~35 % lámina clara (las naves), ~30 % impermeabilizante rojo y el resto concreto y lámina vieja; los muros de las
     naves, concreto, aplanado, block y ladrillo. Nave: huella de naveArea m² o más y menos de naveAlto m. probNave y
     probOtro, acumulados: lámina clara, impermeabilizante, concreto (lo que sobra, lámina vieja). La lámina lleva franjas
     a lo largo de la nave (cada franja m, contraste franjaK) y su onda (cada onda m), que se funden al alejarse. */
  const CTX = {
    techos: ['#a7a29d', '#6c4a46', '#6b605d', '#4b4547'],   // lámina clara, impermeabilizante (apagado, como en la foto), concreto, lámina vieja
    murosNave: ['#bdb6ab', '#d4cbbb', '#e3dfd7', '#8f4d3e'],
    probNave: [0.52, 0.66, 0.9, 1], probOtro: [0.2, 0.6, 0.93, 1],
    naveArea: 600, naveAlto: 12,
    franja: 7, franjaK: 0.12, onda: 0.8, ondaK: 0.05
  };
  const PALETA_CTX = ['#e8e2d6', '#ddd4c4', '#e5dac8', '#d8d4cc', '#eee7dc', '#cfc5b3', '#e1d0bd', '#cbd0d0', '#d6c7b4', '#ece4d5',
    '#c78d6a', '#a7b5a6', '#d7b78e', '#b9a79a'];

  function crea(THREE, api) {
    const renderer = api.renderer, escena = api.escena, pide = api.pide;
    const ANISO = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    let on = false, antes = null, env = null, cielo = null, sol = null, niebla = null, fondo = null, bgVisor = null, hemi = null;
    const MATS = {}, guardados = [];

    /* ---------- texturas (canvas, una vez) ---------- */
    const azar = s => () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    function lienzo(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; }
    function textura(c, color) {
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
      t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace; return t;
    }
    function ruido(x, w, h, n, a, r0, r1, col, s) {   // manchas suaves (n círculos de alfa a)
      const R = azar(s || 7);
      for (let i = 0; i < n; i++) {
        const cx = R() * w, cy = R() * h, r = r0 + R() * (r1 - r0), g = x.createRadialGradient(cx, cy, 0, cx, cy, r), c = col(R);
        g.addColorStop(0, c.replace('A', a)); g.addColorStop(1, c.replace('A', 0)); x.fillStyle = g;
        for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { x.save(); x.translate(dx, dy); x.fillRect(cx - r, cy - r, 2 * r, 2 * r); x.restore(); }
      }
    }
    function grano(x, w, h, n, a, s) { const R = azar(s || 3); for (let i = 0; i < n; i++) { const v = Math.floor(R() * 255); x.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',' + a + ')'; x.fillRect(R() * w, R() * h, 1 + R() * 1.5, 1 + R() * 1.5); } }
    const TEX = {};
    function tex(n) {
      if (TEX[n]) return TEX[n];
      let c, color = true;
      // (2026-12-01, Diego: «las bancas de PB hazlas de madera»): duelas de 12 cm con su veta, a lo largo de x
      if (n === 'madera') c = lienzo(256, 256, (x, w, h) => {   // 1.2 × 1.2 m: diez duelas
        const R = azar(23); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h);
        for (let k = 0; k < 10; k++) {
          const y0 = k * h / 10, t = 0.86 + 0.22 * R();
          x.fillStyle = 'rgb(' + Math.round(255 * t) + ',' + Math.round(236 * t) + ',' + Math.round(214 * t) + ')'; x.fillRect(0, y0, w, h / 10);
          for (let v = 0; v < 7; v++) {   // la veta: líneas onduladas, más oscuras
            x.strokeStyle = 'rgba(90,55,30,' + (0.08 + 0.1 * R()) + ')'; x.lineWidth = 0.6 + R(); x.beginPath();
            const yb = y0 + 2 + R() * (h / 10 - 4), f = 1 + R() * 2, A = 0.6 + R() * 1.2;
            for (let px = 0; px <= w; px += 8) { const yy = yb + Math.sin(px / w * Math.PI * 2 * f + v) * A; if (px) x.lineTo(px, yy); else x.moveTo(px, yy); }
            x.stroke();
          }
          x.fillStyle = 'rgba(40,25,15,0.55)'; x.fillRect(0, y0, w, 1.5);   // (la junta entre duelas)
        }
      });
      else if (n === 'ladrillo') c = lienzo(512, 512, (x, w, h) => {   // 0.96 × 0.98 m: soga de 24 × 7 cm, junta de 1 cm
        const R = azar(11); x.fillStyle = '#c9c1b5'; x.fillRect(0, 0, w, h);
        const fila = h / 14, lad = w / 4, j = 5;
        for (let f = 0; f < 14; f++) for (let k = -1; k < 5; k++) {
          const x0 = k * lad + (f % 2) * lad / 2, t = R(), l = 0.82 + 0.3 * t;
          x.fillStyle = 'rgb(' + Math.round(196 * l) + ',' + Math.round(112 * l * (0.92 + 0.12 * R())) + ',' + Math.round(82 * l) + ')';
          x.fillRect(x0 + j / 2, f * fila + j / 2, lad - j, fila - j);
        }
        grano(x, w, h, 9000, 0.12, 5);
      });
      // (2026-12-02, el zócalo de las naves, como en la foto de Clavel): mampostería de recinto, piedra volcánica oscura en
      // hiladas irregulares con su junta clara
      else if (n === 'recinto') c = lienzo(512, 512, (x, w, h) => {   // 1.6 × 1.6 m
        const R = azar(41); x.fillStyle = '#8e897f'; x.fillRect(0, 0, w, h);
        const alt = []; let tot = 0; while (tot < 1.6) { const a = 0.17 + 0.15 * R(); alt.push(a); tot += a; }
        let y0 = 0;
        alt.forEach(a => {
          const fh = a / tot * h, x0 = R() * w * 0.3; let xx = x0;
          while (xx < x0 + w - 2) {
            let pw = (0.24 + 0.34 * R()) / 1.6 * w; if (x0 + w - (xx + pw) < 0.15 / 1.6 * w) pw = x0 + w - xx;
            const j = 2.5, q = () => R() * 3.5;
            const pts = [[xx + j + q(), y0 + j + q()], [xx + pw * 0.5, y0 + j * 0.5 + q()], [xx + pw - j - q(), y0 + j + q()], [xx + pw - j * 0.5 - q(), y0 + fh * 0.5],
              [xx + pw - j - q(), y0 + fh - j - q()], [xx + pw * 0.5, y0 + fh - j * 0.5 - q()], [xx + j + q(), y0 + fh - j - q()], [xx + j * 0.5 + q(), y0 + fh * 0.5]];
            const l = 0.72 + 0.55 * R(), t = (R() - 0.5) * 0.16;
            x.fillStyle = 'rgb(' + Math.round(74 * l * (1 + t)) + ',' + Math.round(70 * l) + ',' + Math.round(66 * l * (1 - t)) + ')';
            for (const dx of [-w, 0, w]) { x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px + dx, py) : x.moveTo(px + dx, py))); x.closePath(); x.fill(); }
            xx += pw;
          }
          y0 += fh;
        });
        ruido(x, w, h, 50, 0.1, 10, 40, () => 'rgba(28,26,24,A)', 13);
        grano(x, w, h, 14000, 0.16, 17);
      });
      else if (n === 'ladrilloAlto') { color = false; c = lienzo(512, 512, (x, w, h) => {
        x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff';
        const fila = h / 14, lad = w / 4, j = 5;
        for (let f = 0; f < 14; f++) for (let k = -1; k < 5; k++) x.fillRect(k * lad + (f % 2) * lad / 2 + j / 2, f * fila + j / 2, lad - j, fila - j);
      }); }
      else if (n === 'lamina') { color = false; c = lienzo(256, 64, (x, w, h) => {   // 0.45 m: la junta engargolada al centro
        const g = x.createLinearGradient(0, 0, w, 0);
        g.addColorStop(0, '#9a9a9a'); g.addColorStop(0.08, '#b4b4b4'); g.addColorStop(0.46, '#a8a8a8'); g.addColorStop(0.49, '#ffffff'); g.addColorStop(0.515, '#3a3a3a'); g.addColorStop(0.56, '#a0a0a0'); g.addColorStop(1, '#9a9a9a');
        x.fillStyle = g; x.fillRect(0, 0, w, h);
      }); }
      // (2026-12-01, Diego: «que sí tenga las juntas entre paneles… pero no esa textura no metálica»: sólo la junta, sin ruido)
      else if (n === 'laminaJuntaAlto') { color = false; c = lienzo(256, 16, (x, w, h) => {   // 0.45 m: plano, con la junta al centro
        x.fillStyle = '#a0a0a0'; x.fillRect(0, 0, w, h);
        const g = x.createLinearGradient(w * 0.47, 0, w * 0.53, 0);
        g.addColorStop(0, '#a0a0a0'); g.addColorStop(0.35, '#ffffff'); g.addColorStop(0.6, '#3a3a3a'); g.addColorStop(1, '#a0a0a0');
        x.fillStyle = g; x.fillRect(w * 0.47, 0, w * 0.06, h);
      }); }
      else if (n === 'laminaJunta') c = lienzo(256, 16, (x, w, h) => {   // 0.45 m: la sombra de la junta, nada más
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
        x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(w * 0.485, 0, 3, h); x.fillStyle = 'rgba(40,40,45,0.5)'; x.fillRect(w * 0.485 + 3, 0, 3, h);
      });
      else if (n === 'laminaColor') c = lienzo(256, 256, (x, w, h) => {   // 0.45 × 0.45 m: un panel, con su junta al centro
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); ruido(x, w, h, 30, 0.06, 30, 90, R => 'rgba(120,120,130,A)', 4);
        const g = x.createLinearGradient(0, 0, w, 0); g.addColorStop(0, 'rgba(0,0,0,0.05)'); g.addColorStop(0.5, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.05)');
        x.fillStyle = g; x.fillRect(0, 0, w, h);
        x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(w * 0.485, 0, 3, h); x.fillStyle = 'rgba(40,40,45,0.55)'; x.fillRect(w * 0.485 + 3, 0, 3, h);
      });
      else if (n === 'corrugado') { color = false; c = lienzo(64, 64, (x, w, h) => {   // 7.6 cm
        const g = x.createLinearGradient(0, 0, w, 0); [0, 0.25, 0.5, 0.75, 1].forEach((t, i) => g.addColorStop(t, i % 2 ? '#ffffff' : '#000000'));
        x.fillStyle = g; x.fillRect(0, 0, w, h);
      }); }
      else if (n === 'aplanado') c = lienzo(512, 512, (x, w, h) => {   // 3 m: aplanado claro, apenas manchado
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
        ruido(x, w, h, 60, 0.05, 30, 140, R => R() < 0.6 ? 'rgba(150,145,135,A)' : 'rgba(255,255,250,A)', 23);
        grano(x, w, h, 9000, 0.05, 12);
      });
      else if (n === 'concreto') c = lienzo(512, 512, (x, w, h) => {   // 2 m
        x.fillStyle = '#bab6ae'; x.fillRect(0, 0, w, h);
        ruido(x, w, h, 70, 0.1, 20, 110, R => R() < 0.5 ? 'rgba(110,105,95,A)' : 'rgba(250,248,240,A)', 9);
        grano(x, w, h, 14000, 0.1, 2);
      });
      else if (n === 'cimbra') c = lienzo(512, 512, (x, w, h) => {   // 2.4 × 2.4 m: tablas de 20 cm
        x.fillStyle = '#ada89f'; x.fillRect(0, 0, w, h);
        const R = azar(21), t = h / 12;
        for (let i = 0; i < 12; i++) { const l = 0.94 + 0.1 * R(); x.fillStyle = 'rgba(' + Math.round(178 * l) + ',' + Math.round(173 * l) + ',' + Math.round(165 * l) + ',0.7)'; x.fillRect(0, i * t, w, t); x.fillStyle = 'rgba(70,66,60,0.35)'; x.fillRect(0, i * t, w, 1.5); }
        ruido(x, w, h, 50, 0.08, 20, 90, R => 'rgba(100,95,88,A)', 13);
        grano(x, w, h, 12000, 0.1, 8);
      });
      else if (n === 'adoquin') c = lienzo(512, 512, (x, w, h) => {   // 2.4 m: piezas de 40 × 40 cm
        const R = azar(31), p = w / 6; x.fillStyle = '#8f8b84'; x.fillRect(0, 0, w, h);
        for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) { const l = 0.92 + 0.12 * R(); x.fillStyle = 'rgb(' + Math.round(196 * l) + ',' + Math.round(192 * l) + ',' + Math.round(185 * l) + ')'; x.fillRect(i * p + 2, k * p + 2, p - 4, p - 4); }
        grano(x, w, h, 12000, 0.08, 6);
      });
      else if (n === 'adoquinAlto') { color = false; c = lienzo(512, 512, (x, w, h) => { const p = w / 6; x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; for (let i = 0; i < 6; i++) for (let k = 0; k < 6; k++) x.fillRect(i * p + 3, k * p + 3, p - 6, p - 6); }); }
      else if (n === 'pasto') c = lienzo(512, 512, (x, w, h) => {   // 4 m
        x.fillStyle = '#a7b27f'; x.fillRect(0, 0, w, h);
        ruido(x, w, h, 90, 0.18, 20, 90, R => R() < 0.6 ? 'rgba(70,95,40,A)' : 'rgba(170,165,95,A)', 17);
        const R = azar(5); for (let i = 0; i < 26000; i++) { const g = 90 + R() * 90; x.fillStyle = 'rgba(' + Math.round(g * 0.6) + ',' + Math.round(g) + ',' + Math.round(g * 0.35) + ',0.35)'; x.fillRect(R() * w, R() * h, 1, 2 + R() * 2); }
      });
      else if (n === 'asfalto') c = lienzo(512, 512, (x, w, h) => { x.fillStyle = '#8c8c8a'; x.fillRect(0, 0, w, h); ruido(x, w, h, 60, 0.12, 30, 120, R => R() < 0.5 ? 'rgba(60,60,60,A)' : 'rgba(170,170,165,A)', 19); grano(x, w, h, 30000, 0.15, 4); });
      else if (n === 'grava') c = lienzo(256, 256, (x, w, h) => {   // 1 m (se tiñe con el color de la piedra)
        x.fillStyle = '#c8c8c8'; x.fillRect(0, 0, w, h); const R = azar(41);
        for (let i = 0; i < 2600; i++) { const v = 120 + Math.floor(R() * 135); x.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; x.beginPath(); x.arc(R() * w, R() * h, 0.8 + R() * 2.2, 0, 6.283); x.fill(); }
      });
      else if (n === 'hoja') c = lienzo(256, 256, (x, w, h) => {   // una tarjeta de la copa: un racimo de hojas sobre transparente
        const R = azar(83);
        for (let i = 0; i < 150; i++) {
          const r = Math.sqrt(R()) * w * 0.4, t = R() * 6.283, l = 150 + R() * 105, k = R();
          x.save(); x.translate(w / 2 + Math.cos(t) * r, h / 2 + Math.sin(t) * r); x.rotate(R() * 6.283);
          x.fillStyle = 'rgb(' + Math.round(l * (0.88 + 0.1 * k)) + ',' + Math.round(l) + ',' + Math.round(l * (0.74 + 0.14 * k)) + ')';   // (el verde lo da el árbol)
          x.beginPath(); x.ellipse(0, 0, 7 + R() * 7, 3 + R() * 2.5, 0, 0, 6.283); x.fill();
          x.fillStyle = 'rgba(40,50,30,0.35)'; x.fillRect(-6, -0.5, 12, 1);   // (la vena)
          x.restore();
        }
      });
      else if (n === 'follaje' || n === 'follajeAlto') { color = n === 'follaje'; c = lienzo(512, 512, (x, w, h) => {   // 1.2 m: hojas apretadas (arbustos y setos)
        x.fillStyle = color ? '#8a8a8a' : '#000'; x.fillRect(0, 0, w, h); const R = azar(89);
        for (let i = 0; i < 3200; i++) {
          const cx = R() * w, cy = R() * h, a = R() * 6.283, l = 110 + R() * 145, k = R(), rx = 5 + R() * 6, ry = 2.5 + R() * 2.5;
          x.fillStyle = color ? 'rgb(' + Math.round(l * (0.8 + 0.12 * k)) + ',' + Math.round(l) + ',' + Math.round(l * (0.6 + 0.15 * k)) + ')' : 'rgb(' + Math.round(l) + ',' + Math.round(l) + ',' + Math.round(l) + ')';
          for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { x.beginPath(); x.ellipse(cx + dx, cy + dy, rx, ry, a, 0, 6.283); x.fill(); }
        }
      }); }
      else if (n === 'blanco') c = lienzo(4, 4, (x, w, h) => { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); });
      TEX[n] = textura(c, color);
      return TEX[n];
    }

    /* ---------- el material: físico, con texturas por la posición en el mundo ----------
       r: { color, rough, metal, (lo de las caras horizontales:) colorH, roughH, metalH,
            mapa / mapaH (textura de color, multiplica), esc / escH ([m, m] que cubre la textura),
            alto ([textura, fuerza en las caras verticales, en las horizontales]): relieve (juntas, engargolado),
            tipo: 'techo' (lámina y vidrio alternados), 'ctx' (aplanados y ventanas del contexto),
                  'vegetal' (copa y tronco), 'ventanaInd' (marco amarillo y vidrio), 'auto' (color por auto) } */
    const blancoV = new THREE.Color(1, 1, 1);
    /* (fluidez, sin cambio en la imagen) La sombra del sol sólo se lee en las caras que miran al sol: en las otras su luz
       directa ya es cero (dot(N, L) ≤ 0), así que la sombra no cambia nada. Para que la tarjeta de verdad se salte la
       lectura (y no ejecute las dos ramas), el mapa de sombras se lee con textureLod (no tiene mipmaps: da lo mismo). */
    const LUCES_INICIO = (() => {
      const s = THREE.ShaderChunk.lights_fragment_begin, re = /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? (getShadow\( directionalShadowMap\[ i \][^;]*\)) : 1\.0;/;
      return re.test(s) ? s.replace(re, 'if ( directLight.visible && receiveShadow && dot( geometryNormal, directLight.direction ) > 0.0 ) directLight.color *= $1;') : s;
    })();
    const SOMBRA_PARS = THREE.ShaderChunk.shadowmap_pars_fragment.replace(/texture2D\( depths, uv \)/g, 'textureLod( depths, uv, 0.0 )').replace(/texture2D\( shadow, uv \)/g, 'textureLod( shadow, uv, 0.0 )');
    // (prepase: lo delgado o chico casi no tapa y sólo cuesta vértices y llamadas: barandales, marcos, bancas, rieles, autos)
    const PRE_NO = /^(barandal|marco|madera|riel|durmiente|auto)$/;
    function receta(clave, r) {
      if (MATS[clave]) return MATS[clave];
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: r.rough != null ? r.rough : 0.8, metalness: r.metal || 0, side: THREE.DoubleSide, envMapIntensity: AJUSTE.ambiente * (r.env || 1) });
      if (r.alto) { m.bumpMap = tex(r.alto[0]); m.bumpScale = 1; }
      // el vidrio deja pasar un poco la vista; la cubierta y las ventanas de industria sólo en sus franjas de vidrio (rParcial)
      if (r.opacidad != null) { m.transparent = true; m.opacity = r.opacidad; m.depthWrite = false; m.forceSinglePass = true; }
      if (r.tipo === 'techo' || r.tipo === 'ventanaInd') { m.transparent = true; m.forceSinglePass = true; m.userData.rParcial = true; }
      // (entra al prepase lo opaco con la posición normal; no lo que recorta por alfa —hojas, la sombra plana del visor—)
      m.userData.rPre = !m.transparent && r.tipo !== 'arbol' && r.tipo !== 'vegetal';
      m.userData.rOcl = m.userData.rPre && !PRE_NO.test(clave.split('|')[0]);   // (y sólo lo que tapa: ver PRE_NO)
      if (r.cielo === 'viv') m.envMap = envViv();     // (refleja su propio cielo: ver AJUSTE.cieloViv)
      // (fluidez: la luz del cielo de lo rugoso la da el hemisferio, ver hazHemi; el reflejo del cielo (IBL), sólo en lo
      // metálico, lo brillante y el vidrio, donde sí se ve)
      else if ((r.metal || 0) >= 0.4 || (r.rough != null ? r.rough : 0.8) < 0.45 || r.opacidad != null || /^(techo|ventanaInd|auto)$/.test(r.tipo || '')) m.envMap = env || (env = hazAmbiente());
      const H = r.colorH != null;
      const u = {
        uColV: { value: new THREE.Color(r.color || '#ffffff') }, uColH: { value: new THREE.Color(H ? r.colorH : (r.color || '#ffffff')) },
        uRoughV: { value: r.rough != null ? r.rough : 0.8 }, uRoughH: { value: r.roughH != null ? r.roughH : (r.rough != null ? r.rough : 0.8) },
        uMetalV: { value: r.metal || 0 }, uMetalH: { value: r.metalH != null ? r.metalH : (r.metal || 0) },
        uMapaV: { value: tex(r.mapa || 'blanco') }, uMapaH: { value: tex(r.mapaH || r.mapa || 'blanco') },
        uEscV: { value: new THREE.Vector2(...(r.esc || [1, 1]).map(v => 1 / v)) }, uEscH: { value: new THREE.Vector2(...(r.escH || r.esc || [1, 1]).map(v => 1 / v)) },
        uAltoV: { value: r.alto ? r.alto[1] : 0 }, uAltoH: { value: r.alto ? r.alto[2] : 0 },
        uDirT: { value: new THREE.Vector2(1, 0) }, uAnchoT: { value: 3.0 },
        uAmarillo: { value: new THREE.Color(r.marco || C.amarillo) }, uVidrio: { value: new THREE.Color(C.vidrio) }
      };
      if (r.tipo === 'ctx') Object.assign(u, {
        uPaleta: { value: PALETA_CTX.map(c => new THREE.Color(c)) },
        uTecho: { value: CTX.techos.map(c => new THREE.Color(c)) }, uMuroN: { value: CTX.murosNave.map(c => new THREE.Color(c)) },
        uProbN: { value: new THREE.Vector4(...CTX.probNave) }, uProbO: { value: new THREE.Vector4(...CTX.probOtro) }
      });
      m.userData.rU = u; m.userData.receta = clave;
      const T = r.tipo || '';
      // (fluidez, sin cambio en la imagen: si las caras verticales y las horizontales usan la misma textura, una sola lectura;
      // si es la blanca, ninguna)
      // (se decide al compilar, igual que la llave del programa: si no, dos materiales con la misma llave compartirían un código
      // que no es el suyo)
      const mV = r.mapa || 'blanco', mH = r.mapaH || r.mapa || 'blanco';
      const lecturaTex = () => mV !== mH || !AJUSTE.unaTex ? 'rH > 0.5 ? texture2D(uMapaH, rUV).rgb : texture2D(uMapaV, rUV).rgb' : mV === 'blanco' ? 'vec3(1.0)' : 'texture2D(uMapaV, rUV).rgb';
      m.customProgramCacheKey = () => 'atl-render-' + T + (r.alto ? '-b' : '') + (r.cielo ? '-c' : '') + (m.envMap ? '-e' : '') + (AJUSTE.sombraCara ? '-s' : '') + (AJUSTE.unaTex ? (mV !== mH ? '-2t' : mV === 'blanco' ? '-0t' : '-1t') : '');
      m.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        const VERT_DEC = 'varying vec3 vRMundo; varying vec3 vRNormal;' +
          (T === 'vegetal' ? 'attribute float aPart; attribute vec3 aCol; attribute vec3 aNs; varying float vRPart; varying vec3 vRCol;' : '') +
          (T === 'ventanaInd' ? 'attribute float aVid; varying float vRVid;' : '') +
          (T === 'ctx' ? 'attribute float aEd; attribute vec4 aCtx; varying float vREd; varying vec4 vRCtx;' : '') +
          (T === 'arbol' ? 'attribute float aHoja; attribute vec2 aUvH; attribute float aTint; varying float vRHoja; varying vec2 vRUvH; varying float vRTint;' : '') + '\n';
        sh.vertexShader = VERT_DEC + sh.vertexShader
          .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + (T === 'vegetal' ? 'if (aPart > 0.5) objectNormal = aNs;' : ''))
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec4 rM = vec4(transformed, 1.0); vec3 rNo = objectNormal;
            #ifdef USE_INSTANCING
              rM = instanceMatrix * rM; rNo = mat3(instanceMatrix) * rNo;
            #endif
            rM = modelMatrix * rM; vRMundo = rM.xyz; vRNormal = normalize(mat3(modelMatrix) * rNo);` +
            (T === 'vegetal' ? 'vRPart = aPart; vRCol = aCol;' : '') + (T === 'ventanaInd' ? 'vRVid = aVid;' : '') + (T === 'ctx' ? 'vREd = aEd; vRCtx = aCtx;' : '') +
            (T === 'arbol' ? 'vRHoja = aHoja; vRUvH = aUvH; vRTint = aTint;' : ''));
        const FRAG_DEC = `varying vec3 vRMundo; varying vec3 vRNormal;
          uniform vec3 uColV; uniform vec3 uColH; uniform float uRoughV; uniform float uRoughH; uniform float uMetalV; uniform float uMetalH;
          uniform sampler2D uMapaV; uniform sampler2D uMapaH; uniform vec2 uEscV; uniform vec2 uEscH; uniform float uAltoV; uniform float uAltoH;
          uniform vec2 uDirT; uniform float uAnchoT; uniform vec3 uAmarillo; uniform vec3 uVidrio;
          float rRough; float rMetal; float rAltoK; float rA;` +
          (T === 'vegetal' ? 'varying float vRPart; varying vec3 vRCol;' : '') + (T === 'ventanaInd' ? 'varying float vRVid;' : '') +
          (T === 'ctx' ? 'varying float vREd; varying vec4 vRCtx; uniform vec3 uPaleta[' + PALETA_CTX.length + ']; uniform vec3 uTecho[4]; uniform vec3 uMuroN[4]; uniform vec4 uProbN; uniform vec4 uProbO;' : '') +
          (T === 'arbol' ? 'varying float vRHoja; varying vec2 vRUvH; varying float vRTint;' : '') + '\n';
        let f = FRAG_DEC + sh.fragmentShader;
        // el relieve: la textura de alto en el UV del mundo (ver bumpmap_pars_fragment)
        f = f.replace('#include <bumpmap_pars_fragment>', 'vec2 rUVg;\n#define vBumpMapUv rUVg\n' +
          THREE.ShaderChunk.bumpmap_pars_fragment.replace('uniform float bumpScale;', 'uniform float bumpScale;\n#define bumpScale (bumpScale * rAltoK)'));
        f = f.replace('#include <color_fragment>', '');
        // (las tarjetas de hojas: la normal hacia afuera de la copa por los dos lados; no se voltea en la cara de atrás)
        if (T === 'arbol') f = f.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (vRHoja > 1.5) normal = normalize(vNormal);');
        f = f.replace('#include <map_fragment>', `
          vec3 rn = normalize(vRNormal), an = abs(rn); float rH = step(0.7, an.y);
          vec2 uvV = vec2(an.x > an.z ? vRMundo.z * sign(rn.x) : -vRMundo.x * sign(rn.z), vRMundo.y), uvH = vec2(vRMundo.x, -vRMundo.z);
          vec2 rUV = rH > 0.5 ? uvH * uEscH : uvV * uEscV; rUVg = rUV;
          vec3 rTx = ${lecturaTex()};
          vec3 rCol = mix(uColV, uColH, rH) * rTx;
          rRough = mix(uRoughV, uRoughH, rH); rMetal = mix(uMetalV, uMetalH, rH); rAltoK = mix(uAltoV, uAltoH, rH); rA = 1.0;
          ` + (T === 'lamina' ? `
          if (rH < 0.5) {   // cada panel de lámina, con su tono (como en la foto de referencia)
            float hv = fract(sin(floor(uvV.x / 0.45) * 91.7 + floor(vRMundo.y / 2.9) * 17.3) * 43758.5453);
            rCol *= 0.92 + 0.14 * hv; rRough *= 0.8 + 0.45 * hv;
          }` : '') + (T === 'techo' ? `
          if (rH > 0.5 || an.y > 0.3) {   // la cubierta: una franja de lámina, una de vidrio
            float s = floor(dot(vRMundo.xz, uDirT) / uAnchoT);
            if (mod(s, 2.0) > 0.5) { rCol = uVidrio; rRough = 0.05; rMetal = 0.9; rAltoK = 0.0; rA = ${AJUSTE.vidrio.toFixed(2)}; }
          }` : '') + (T === 'ventanaInd' ? `
          if (vRVid > 0.5) { rCol = uVidrio; rRough = 0.05; rMetal = 0.9; rA = ${AJUSTE.vidrio.toFixed(2)}; } else { rCol = uAmarillo; rRough = uRoughV; rMetal = uMetalV; }` : '') + (T === 'vegetal' ? `
          if (vRPart > 1.5) discard;   // (la sombra plana del visor: aquí la da el sol)
          float rT = 1.0;
          #ifdef USE_COLOR
            rT = vColor.x;
          #endif
          rCol = vRPart < 0.5 ? uColH : uColV * mix(vec3(1.0), vRCol, 0.35) * (0.75 + 0.25 * rT); rAltoK = 0.0;` : '') + (T === 'ctx' ? `
          // (la colonia como en la foto aérea, ver CTX: cada edificio, su azotea —lámina clara, impermeabilizante rojo,
          // concreto, lámina vieja— según sea nave o no; las naves con muros de concreto, block o ladrillo y casi sin ventanas)
          float rE = vREd > 0.0 ? vREd : floor(vRMundo.x / 23.0) * 31.0 + floor(vRMundo.z / 23.0) * 17.0;
          float rAz = fract(sin(rE * 12.9898) * 43758.5453), rBz = fract(sin(rE * 78.233 + 1.7) * 24634.6345);
          bool rNave = vRCtx.x > 0.5; float rAlto = vRCtx.w;
          // (las franjas de la lámina, a lo largo de la nave; fuera de las ramas: usan derivadas)
          float rU = dot(vRMundo.xz, vec2(-vRCtx.z, vRCtx.y)), rF = rU / ${CTX.franja.toFixed(1)}, rWf = fwidth(rF), rG = rU / ${CTX.onda.toFixed(2)}, rWg = fwidth(rG);
          float rBanda = mix(1.0 - ${CTX.franjaK.toFixed(2)} * smoothstep(0.5 - rWf, 0.5 + rWf, fract(rF)), 1.0 - ${(CTX.franjaK / 2).toFixed(3)}, clamp(rWf * 2.0, 0.0, 1.0));
          float rOnda = mix(1.0 - ${CTX.ondaK.toFixed(2)} * (0.5 + 0.5 * cos(6.2831 * rG)), 1.0 - ${(CTX.ondaK / 2).toFixed(3)}, clamp(rWg * 1.5, 0.0, 1.0));
          if (rH > 0.5) {
            vec4 rPr = rNave ? uProbN : uProbO;
            vec3 c = uTecho[3]; bool lam = true;
            if (rBz < rPr.x) c = uTecho[0];
            else if (rBz < rPr.y) { c = uTecho[1]; lam = false; }
            else if (rBz < rPr.z) { c = uTecho[2]; lam = false; }
            c *= 0.9 + 0.2 * fract(rAz * 7.0);   // (cada azotea, su tono)
            rCol = lam ? c * rBanda * rOnda : c * rTx;
            rRough = lam ? 0.6 : 0.9;
          } else if (rNave) {
            int i = int(floor(rAz * 4.0));
            vec3 c = uMuroN[0]; if (i == 1) c = uMuroN[1]; else if (i == 2) c = uMuroN[2]; else if (i == 3) c = uMuroN[3];
            rCol = c * rTx * (vRMundo.y < 0.6 ? 0.82 : 1.0);   // (el rodapié, más sucio)
            // una franja de ventanas altas en algunas
            if (rBz > 0.55 && rAlto > 6.0 && vRMundo.y > rAlto - 2.2 && vRMundo.y < rAlto - 0.9) { rCol = vec3(0.16, 0.19, 0.21); rRough = 0.15; }
          } else {
            int rI = int(floor(rAz * ` + PALETA_CTX.length + `.0));
            vec3 rP = uPaleta[0];
            for (int i = 0; i < ` + PALETA_CTX.length + `; i++) if (i == rI) rP = uPaleta[i];
            rCol = rP * rTx * 0.72;
            // las ventanas: pisos de 3 m, una cada 2.6 m, del primer piso hasta abajo del pretil (en los de un piso, ninguna)
            vec2 q = vec2(fract(uvV.x / 2.6 + rAz), fract((vRMundo.y - 0.4) / 3.0));
            if (rAlto > 5.0 && vRMundo.y > 2.6 && vRMundo.y < rAlto - 0.5 && q.x > 0.3 && q.x < 0.75 && q.y > 0.3 && q.y < 0.82) { rCol = vec3(0.16, 0.19, 0.21); rRough = 0.12; rMetal = 0.7; }
          }` : '') + (T === 'auto' ? `
          #ifdef USE_COLOR
            rCol = vColor;
          #endif
          ` : '') + (T === 'arbol' ? `
          // el árbol del render (ver geoArbol): 0 tronco, 1 el núcleo de la copa (en penumbra), 2 las tarjetas de hojas
          float rT = 1.0, rZ = 0.5;
          #ifdef USE_COLOR
            rT = vColor.x; rZ = vColor.z;
          #endif
          vec3 rArb = uColV * (0.9 + 0.2 * rT) * mix(vec3(0.94, 1.0, 1.04), vec3(1.07, 1.0, 0.88), rZ);   // (cada árbol, su tono)
          rMetal = 0.0; rAltoK = 0.0;
          if (vRHoja < 0.5) { rCol = uColH; rRough = 0.9; }
          else if (vRHoja < 1.5) { rCol = rArb * 0.4 * vRTint; rRough = 0.9; }
          else {
            vec4 rHj = texture2D(uMapaV, vRUvH);
            // (de lejos el mipmap promedia el alfa y las hojas se borrarían: se compensa con el nivel del mipmap)
            float rLod = max(0.0, log2(max(length(dFdx(vRUvH)), length(dFdy(vRUvH))) * 256.0));
            if (rHj.a * (1.0 + 0.45 * rLod) < 0.5) discard;
            rCol = rArb * rHj.rgb * vRTint; rRough = 0.72;
          }` : '') + `
          diffuseColor.rgb *= rCol; diffuseColor.a *= rA;`);
        if (AJUSTE.sombraCara) f = f.replace('#include <shadowmap_pars_fragment>', SOMBRA_PARS).replace('#include <lights_fragment_begin>', LUCES_INICIO);
        f = f.replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRough;');
        f = f.replace('#include <metalnessmap_fragment>', 'float metalnessFactor = rMetal;');
        // (el brillo del sol en lo casi espejo —vidrio, agua— pasa de 65 504 y el búfer de media precisión del reescalado
        // lo guarda como infinito: con el tono sale negro. Se topa antes; con ACES, 512 ya es blanco)
        f = f.replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = min(gl_FragColor.rgb, vec3(512.0));');
        // (con su cielo azul, las caras horizontales —losas y azoteas, de concreto— se iban a azul marino: su luz del cielo, gris)
        // (la luz difusa del cielo ya la da el hemisferio (hazHemi): de la IBL sólo queda el reflejo; en la lámina, sus caras
        // verticales conservan la de su cielo azul)
        if (r.cielo) f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nif (rH > 0.5) iblIrradiance = vec3(0.0);');
        else if (m.envMap) f = f.replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance = vec3(0.0);');
        sh.fragmentShader = f;
      };
      return (MATS[clave] = m);
    }
    // las recetas (ver C para los colores)
    const R = {
      amarillo: { color: C.amarillo, rough: 0.8, metal: 0, env: 0.5 },   // (mate, como la pintura de los arcos de la foto)
      // la madera de las bancas; la espuela: rieles de acero gastado (brillan arriba) y durmientes de madera oscura
      madera: { color: '#b07a4a', rough: 0.7, mapa: 'madera', esc: [1.2, 1.2] },
      riel: { color: '#6a625a', rough: 0.35, metal: 0.85, env: 1.3 },
      durmiente: { color: '#5a4434', rough: 0.9, mapa: 'madera', esc: [1.2, 1.2] },
      blanco: { color: C.blanco, rough: 0.6, mapa: 'aplanado', esc: [3, 3], env: 0.9 },
      blancoConcreto: { color: '#e4e2dc', rough: 0.8, mapa: 'aplanado', esc: [2, 2] },
      // (2026-12-01, Diego: «parece concreto, hazla más blanca pero que siga siendo metálica»; los peraltes de las losas,
      // del mismo color: ver clase)
      // (2026-12-01, Diego: «más azulado, liso sin textura y metálico»; luego «que sí tenga las juntas entre paneles, las líneas
      // verticales»: lámina lisa con su junta cada 0.45 m, sin ruido ni tono por panel; el azul lo da sobre todo el reflejo de
      // su cielo, como en la foto)
      lamina: { color: C.plata, rough: 0.2, metal: 0.9, mapa: 'laminaJunta', esc: [0.45, 0.45], alto: ['laminaJuntaAlto', 3, 0], colorH: '#bdbab3', roughH: 0.85, metalH: 0, mapaH: 'concreto', escH: [2, 2], env: 1.2, cielo: 'viv' },
      puerta: { color: C.antracita, rough: 0.45, metal: 0.5 },
      marco: { color: C.antracita, rough: 0.4, metal: 0.6 },
      // (Diego: «transparentes pero no al 100: que sí se vea que hay un vidrio, que dejen pasar la vista muy ligeramente»)
      vidrio: { color: C.vidrio, rough: 0.06, metal: 0.85, env: 1.3, opacidad: AJUSTE.vidrio },
      ladrillo: { color: '#a39389', rough: 0.85, mapa: 'ladrillo', esc: [0.96, 0.98], alto: ['ladrilloAlto', 1.4, 0], colorH: C.concreto, mapaH: 'concreto', escH: [2, 2] },
      recinto: { color: '#ffffff', rough: 0.9, mapa: 'recinto', esc: [1.6, 1.6] },   // (el zócalo de las naves)
      techo: { color: '#b8bcbf', rough: 0.42, metal: 0.7, mapa: 'blanco', alto: ['corrugado', 0.6, 0.6], esc: [0.076, 1], escH: [0.076, 1], tipo: 'techo' },
      pisoPulido: { color: '#c4c0b8', rough: 0.35, mapa: 'concreto', esc: [2, 2] },
      acero: { color: C.acero, rough: 0.45, metal: 0.6 },
      concreto: { color: '#ffffff', rough: 0.85, mapa: 'concreto', esc: [2, 2] },
      cimbra: { color: '#ffffff', rough: 0.88, mapa: 'cimbra', esc: [2.4, 2.4], colorH: '#ffffff', mapaH: 'concreto', escH: [2, 2] },
      ventanaInd: { color: '#ffffff', tipo: 'ventanaInd' },
      // las puertas de vivienda: puerta-ventana (el tablero, vidrio; lo demás, marco de aluminio). Sólidas se leían como vanos
      puertaViv: { color: '#ffffff', tipo: 'ventanaInd', marco: C.antracita, rough: 0.45, metal: 0.5 },
      barandal: { color: '#d7d8d4', rough: 0.4, metal: 0.6 },
      adoquin: { color: '#ffffff', rough: 0.8, mapa: 'adoquin', esc: [2.4, 2.4], alto: ['adoquinAlto', 0, 1.0] },
      plaza: { color: '#f2ece2', rough: 0.8, mapa: 'adoquin', esc: [2.4, 2.4], alto: ['adoquinAlto', 0, 1.0] },
      banqueta: { color: '#f0ede6', rough: 0.85, mapa: 'concreto', esc: [1.5, 1.5] },
      asfalto: { color: '#7a7d7f', rough: 0.95, mapa: 'asfalto', esc: [4, 4] },
      pasto: { color: '#ffffff', rough: 0.95, mapa: 'pasto', esc: [4, 4] },
      tierra: { color: C.tierra, rough: 0.95, mapa: 'grava', esc: [1.2, 1.2] },
      agua: { color: C.agua, rough: 0.04, metal: 0.0, env: 1.6 },
      humedal: { color: C.humedal, rough: 0.55, mapa: 'grava', esc: [2, 2] },
      follaje: { color: C.follaje, rough: 0.85, mapa: 'follaje', esc: [1.2, 1.2], alto: ['follajeAlto', 2.2, 2.2], env: 0.8 },
      vegetal: { color: C.follaje, colorH: C.tronco, rough: 0.85, tipo: 'vegetal' },
      arbol: { color: C.follaje, colorH: C.tronco, rough: 0.8, mapa: 'hoja', tipo: 'arbol', env: 0.8 },
      ctx: { color: '#ffffff', rough: 0.85, mapa: 'aplanado', esc: [3, 3], tipo: 'ctx' },
      auto: { color: '#ffffff', rough: 0.3, metal: 0.55, tipo: 'auto', env: 1.2 },
      neutro: { color: '#cdcbc5', rough: 0.8 }
    };
    const mat = (k, extra) => {
      if (!extra) return receta(k, R[k] || R.neutro);
      return receta(k + '|' + JSON.stringify(extra), Object.assign({}, R[k] || R.neutro, extra));
    };

    /* ---------- qué es cada pieza ---------- */
    function nombres(o) { const n = []; for (let p = o.parent; p && p !== escena; p = p.parent) if (p.name) n.push(p.name); return n; }
    function clase(o) {
      const m = Array.isArray(o.material) ? null : o.material; if (!m) return null;
      const d = m.userData || {}, papelT = d.papel || '', papel = papelT.split('~')[0], ns = nombres(o);
      // (el follaje del boceto, más oscuro y natural: bajo el sol los verdes del dibujo se ven de plástico)
      // (los árboles del visor, con su geometría por partes: en el render, copa de hojas; ver geoArbol)
      if (d.veg && o.geometry && o.geometry.attributes.aNs && o.geometry.attributes.aPart) {
        const c = d.rColor ? new THREE.Color(d.rColor).lerp(new THREE.Color(C.follaje), 0.6) : new THREE.Color(o.userData.veg === 'arbusto' ? '#4f6e3a' : C.follaje);
        return ['arbol', { color: '#' + c.getHexString() }];
      }
      if (d.veg) return d.rColor ? ['vegetal',{ color: '#' + new THREE.Color(d.rColor).lerp(new THREE.Color(C.follaje), 0.6).getHexString() }] : o.userData.veg === 'arbusto' ? ['vegetal', { color: '#4f6e3a' }] : ['vegetal'];
      if (o.name && /^autos-/.test(o.name)) return /contorno/.test(o.name) ? 'ocultar' : ['auto'];
      if (o.userData.persona) return o.userData.rPersona ? ['persona'] : o.userData.personaContorno ? 'ocultar' : null;   // (ver matPersona)
      if (o.name === 'personas-flechas') return 'ocultar';   // (el flujo de la lámina es diagrama)
      if (o.userData.columnaViv) return ['blancoConcreto'];   // (las columnas de la vivienda, como las del aro)
      if (o.userData.banca) return ['madera'];
      if (o.userData.espuela) return o.userData.espuela === 'riel' ? ['riel'] : o.userData.espuela === 'durmiente' ? ['durmiente'] : ['tierra', { color: '#7a746c' }];   // (el paso, de balasto)
      if (ns.includes('vivienda-ventanas-v7') || /^ventanas-v7|^control-solar/.test(o.name || '')) {
        if (o.name === 'ventanas-v7-vidrios') return ['vidrio'];
        if (o.name === 'ventanas-v7-marcos') return ['marco'];
        return ['amarillo'];   // el control solar y sus tapas (Diego: otra vez amarillo)
      }
      const rv = ns.find(n => /^revit-/.test(n));
      if (rv) {
        const [, prog, cat] = rv.split('-');
        if (prog === 'vivienda') return cat === 'walls' || cat === 'floors' ? ['lamina'] : cat === 'windows' ? ['vidrio'] : cat === 'doors' ? ['puertaViv'] : ['puerta'];
        if (prog === 'comercio') return cat === 'walls' ? ['ladrillo'] : cat === 'roofs' ? ['techo'] : cat === 'floors' ? ['pisoPulido'] : cat === 'curtainPanels' ? ['vidrio'] : ['acero'];
        if (prog === 'industria') return cat === 'doors' ? ['amarillo'] : cat === 'windows' ? ['ventanaInd'] : /curtain/.test(cat) ? ['vidrio'] : ['cimbra'];
        if (prog === 'cultura') {
          // (la losa del aro: también si el render se prendió antes de que el visor repartiera los subusos en el fondo —entonces
          // la pieza «aro» del Revit todavía no trae su subuso y se quedaba blanca—)
          if (cat === 'floors') return d.subuso === 'aro' || /-aro$/.test(rv) ? ['amarillo'] : ['blanco'];
          if (/^stairs/.test(cat)) return ['amarillo'];
          if (cat === 'railings' || cat === 'topRails') return ['barandal'];
          if (cat === 'curtainPanels') return ['vidrio'];
          return ['blanco'];
        }
        if (prog === 'estacionamiento') return ['concreto'];
      }
      if (TENIDO[papelT]) { const [k, c] = TENIDO[papelT]; return [k, k === 'pasto' || k === 'concreto' ? null : { color: c }]; }
      if (papel === 'agua' && papelT.includes('~')) return ['humedal'];   // (los jardines inundables)
      if (papel === 'arbusto') return ['follaje', papelT.includes('~') ? { color: '#' + papelT.split('~')[1] } : null];
      switch (papel) {
        case 'aro': return d.estr || m.userData.estr ? ['blancoConcreto'] : ['amarillo'];
        case 'modulo': case 'social': case 'modcom': return ['lamina'];
        case 'nave': return ns.includes('mercado-acero') ? ['acero'] : ['concreto'];
        case 'industria': return ['cimbra'];
        case 'cultura': return ['blanco'];
        case 'predio': return ['adoquin'];
        case 'plaza': return ['plaza'];
        case 'verde': return ['pasto'];
        case 'tezontle': return ['tierra', { color: '#8a3a29' }];
        case 'agua': return ['agua'];
        case 'filtro': return ['humedal'];
        case 'copa': return ['follaje'];
        case 'suelo': case 'calle': case 'ctxsuelo': return ['asfalto'];
        case 'banqueta': return ['banqueta'];
        case 'contexto': return ['ctx'];
        case 'proyecto': case 'est': case 'rampa': return ['concreto'];
        case 'carro': return ['auto'];
      }
      if (/^vidrio/.test(papel)) return ['vidrio'];
      return m.isShaderMaterial || m.isLineBasicMaterial ? ['neutro'] : null;
    }
    // las líneas que se quedan: la vegetación (pastos, juncos, flores) y las marcas de la calle
    const LINEA_QUEDA = /^(pasto|junco|flor|cebra|marca)/;
    /* De cada edificio del contexto (aEd), una vez: si es nave (huella grande y baja, ver CTX), la dirección de su lado
       largo (el eje mayor de su azotea: por ahí corren las franjas de la lámina) y su altura. → aCtx = [nave, dx, dz, alto] */
    function atributoCtx(o) {
      o.updateWorldMatrix(true, false);
      const g = o.geometry, e = o.matrixWorld.elements, P = g.attributes.position.array, ID = g.attributes.aEd.array, I = g.index ? g.index.array : null;
      const nV = g.attributes.position.count, nI = I ? I.length : nV, out = new Float32Array(nV * 4), ed = new Map(), q = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
      const mundo = (i, d) => { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; d[0] = e[0] * x + e[4] * y + e[8] * z + e[12]; d[1] = e[1] * x + e[5] * y + e[9] * z + e[13]; d[2] = e[2] * x + e[6] * y + e[10] * z + e[14]; };
      for (let t = 0; t + 2 < nI; t += 3) {
        const i0 = I ? I[t] : t; let d = ed.get(ID[i0]);
        if (!d) ed.set(ID[i0], d = { a: 0, x: 0, z: 0, xx: 0, zz: 0, xz: 0, alto: 0 });
        for (let j = 0; j < 3; j++) mundo(I ? I[t + j] : t + j, q[j]);
        d.alto = Math.max(d.alto, q[0][1], q[1][1], q[2][1]);
        if (Math.abs(q[0][1] - q[1][1]) > 0.01 || Math.abs(q[0][1] - q[2][1]) > 0.01 || q[0][1] < 0.3) continue;   // (sólo la azotea)
        const area = Math.abs((q[1][0] - q[0][0]) * (q[2][2] - q[0][2]) - (q[1][2] - q[0][2]) * (q[2][0] - q[0][0])) / 2;
        const sx = q[0][0] + q[1][0] + q[2][0], sz = q[0][2] + q[1][2] + q[2][2];
        d.a += area; d.x += area * sx / 3; d.z += area * sz / 3;
        // (el segundo momento exacto del triángulo: A/12 · (Σ v vᵀ + s sᵀ))
        d.xx += area / 12 * (q[0][0] ** 2 + q[1][0] ** 2 + q[2][0] ** 2 + sx * sx);
        d.zz += area / 12 * (q[0][2] ** 2 + q[1][2] ** 2 + q[2][2] ** 2 + sz * sz);
        d.xz += area / 12 * (q[0][0] * q[0][2] + q[1][0] * q[1][2] + q[2][0] * q[2][2] + sx * sz);
      }
      ed.forEach(d => {
        const A = d.a || 1, mx = d.x / A, mz = d.z / A, cxx = d.xx / A - mx * mx, czz = d.zz / A - mz * mz, cxz = d.xz / A - mx * mz, th = 0.5 * Math.atan2(2 * cxz, cxx - czz);
        d.v = [d.a >= CTX.naveArea && d.alto < CTX.naveAlto ? 1 : 0, Math.cos(th), Math.sin(th), d.alto];
      });
      for (let i = 0; i < nV; i++) { const d = ed.get(ID[i]); if (d) out.set(d.v, i * 4); }
      return out;
    }
    // atributos que pide la receta (una vez por geometría)
    function prepara(o, k) {
      const g = o.geometry; if (!g || !g.attributes.position) return;
      // (las ventanas v7 y su control solar no traen normales —su material del visor no las usa—; sin ellas la luz del
      // material físico da valores inválidos: vidrios negros o blancos)
      if (!g.attributes.normal) g.computeVertexNormals();
      if ((k === 'ventanaInd' || k === 'puertaViv') && !g.attributes.aVid) {   // el vidrio: los triángulos grandes y verticales; lo demás, marco
        const P = g.attributes.position.array, n = P.length / 3, a = new Float32Array(n), A = new THREE.Vector3(), B = new THREE.Vector3(), Cc = new THREE.Vector3(), N = new THREE.Vector3();
        for (let i = 0; i + 2 < n; i += 3) {
          A.fromArray(P, i * 3); B.fromArray(P, i * 3 + 3); Cc.fromArray(P, i * 3 + 6);
          N.subVectors(B, A).cross(Cc.clone().sub(A)); const area = N.length() / 2; N.normalize();
          const v = area > 0.12 && Math.abs(N.y) < 0.3 ? 1 : 0; a[i] = a[i + 1] = a[i + 2] = v;
        }
        g.setAttribute('aVid', new THREE.BufferAttribute(a, 1));
      }
      if (k === 'ctx' && !g.attributes.aEd) g.setAttribute('aEd', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count), 1));
      if (k === 'ctx' && !g.attributes.aCtx) g.setAttribute('aCtx', new THREE.BufferAttribute(atributoCtx(o), 4));
      if (k === 'auto' && o.isInstancedMesh && !o.userData.rColores) {
        const pal = ['#f2f2f0', '#c9ccce', '#1e2124', '#8d9196', '#7a1e1e', '#22406b', '#e8e2d0', '#4a4f53', '#a33a2a', '#f2f2f0'], az = azar(57), c = new THREE.Color();
        const n = o.instanceMatrix.count;   // (todos los lugares, aunque ahora haya menos autos)
        for (let i = 0; i < n; i++) o.setColorAt(i, c.set(pal[Math.floor(az() * pal.length)]));
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
        o.userData.rColores = true;
      }
      if (k === 'techo' && !MATS._dirT) {   // la cubierta alterna a lo largo de la nave (su lado largo)
        g.computeBoundingBox(); const b = g.boundingBox, dx = b.max.x - b.min.x, dz = b.max.z - b.min.z;
        MATS._dirT = true; const mt = mat('techo'); mt.userData.rU.uDirT.value.set(dx >= dz ? 1 : 0, dx >= dz ? 0 : 1);
      }
    }
    // cambia los materiales de lo que todavía no se ha cambiado (también lo que se arma después: el contexto, las líneas
    // de Revit, los autos)
    // (las líneas se apagan con un material invisible y no con .visible: el visor vuelve a prender sus aristas en cada
    // aplicaEstilo; 2026-12-01, Diego: quitar las naranjas de las bancas, las trabes del mercado y la celosía)
    const SIN_LINEA = new THREE.LineBasicMaterial({ visible: false });

    /* ---------- los árboles del render (2026-12-01, Diego: la vegetación «todavía se ve de caricatura») ----------
       La copa del visor (lóbulos facetados, ver atlampa-3d-veg.js) se queda como núcleo, un poco adentro y en penumbra;
       alrededor, tarjetas con un racimo de hojas (textura 'hoja', con alfa) repartidas por la superficie de la copa y
       hacia adentro, de giro al azar, con la normal de la copa (la luz las ve como un volumen). La sombra la hacen el
       núcleo y las hojas (DEPTH_ARBOL recorta por el alfa). Una geometría por especie, compartida por sus instancias:
       la fresno queda en ~2,100 triángulos. Atributos: aHoja (0 tronco, 1 núcleo, 2 hojas), aUvH, aTint (tono). */
    const ARBOLES = new Map();
    function geoArbol(g, arbusto) {
      if (ARBOLES.has(g)) return ARBOLES.get(g);
      const P = g.attributes.position.array, N = g.attributes.normal.array, NS = g.attributes.aNs.array, PA = g.attributes.aPart.array;
      const pos = [], nor = [], hoja = [], uvh = [], tin = [], az = azar(97 + (P.length % 1000));
      const V = (p, n, h, u, v, t) => { pos.push(p[0], p[1], p[2]); nor.push(n[0], n[1], n[2]); hoja.push(h); uvh.push(u, v); tin.push(t); };
      const nrm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
      const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const copa = []; let total = 0;
      const enc = arbusto ? 0.14 : 0.05;   // cuánto se mete el núcleo (alto 1)
      for (let i = 0; i + 2 < P.length / 3; i += 3) {
        const part = PA[i]; if (part > 1.5) continue;   // (la sombra plana del visor: aquí la da el sol)
        const A = [0, 1, 2].map(k => [P[(i + k) * 3], P[(i + k) * 3 + 1], P[(i + k) * 3 + 2]]);
        if (part < 0.5) { [0, 1, 2].forEach(k => V(A[k], [N[(i + k) * 3], N[(i + k) * 3 + 1], N[(i + k) * 3 + 2]], 0, 0, 0, 1)); continue; }
        const S = [0, 1, 2].map(k => [NS[(i + k) * 3], NS[(i + k) * 3 + 1], NS[(i + k) * 3 + 2]]);
        [0, 1, 2].forEach(k => V([A[k][0] - S[k][0] * enc, A[k][1] - S[k][1] * enc, A[k][2] - S[k][2] * enc], S[k], 1, 0, 0, 1));
        const e1 = [A[1][0] - A[0][0], A[1][1] - A[0][1], A[1][2] - A[0][2]], e2 = [A[2][0] - A[0][0], A[2][1] - A[0][1], A[2][2] - A[0][2]], c = cruz(e1, e2);
        total += Math.hypot(c[0], c[1], c[2]) / 2; copa.push({ A, S, acc: total });
      }
      const nH = copa.length ? (arbusto ? 220 : 700) : 0;
      for (let h = 0; h < nH; h++) {
        const x = az() * total; let lo = 0, hi = copa.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (copa[m].acc < x) lo = m + 1; else hi = m; }
        const T = copa[lo]; let a = az(), b = az(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const w = 1 - a - b;
        const p = [0, 1, 2].map(k => T.A[0][k] * w + T.A[1][k] * a + T.A[2][k] * b), ns = nrm([0, 1, 2].map(k => T.S[0][k] * w + T.S[1][k] * a + T.S[2][k] * b));
        const prof = az(), d = (arbusto ? 0.22 : 0.1) * prof * prof - 0.012, q = [p[0] - ns[0] * d, p[1] - ns[1] * d, p[2] - ns[2] * d];
        const s = (arbusto ? 0.37 : 0.135) * (0.7 + 0.6 * az()) / 2;
        // de giro al azar, algo hacia afuera (que de fuera se vean de frente)
        const cn = nrm([az() * 2 - 1 + ns[0] * 0.9, az() * 2 - 1 + ns[1] * 0.9, az() * 2 - 1 + ns[2] * 0.9]);
        const t1 = nrm(cruz(cn, Math.abs(cn[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), t2 = cruz(cn, t1), r = az() * 6.283, cr = Math.cos(r), sr = Math.sin(r);
        const u = [0, 1, 2].map(k => (t1[k] * cr + t2[k] * sr) * s), v = [0, 1, 2].map(k => (t2[k] * cr - t1[k] * sr) * s);
        const nl = nrm([ns[0] + cn[0] * 0.3, ns[1] + cn[1] * 0.3, ns[2] + cn[2] * 0.3]), tono = 0.8 + 0.3 * az() - 0.28 * prof;
        const E = [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]].map(([i, j, uu, vv]) => [[q[0] + u[0] * i + v[0] * j, q[1] + u[1] * i + v[1] * j, q[2] + u[2] * i + v[2] * j], uu, vv]);
        [0, 1, 2, 0, 2, 3].forEach(k => V(E[k][0], nl, 2, E[k][1], E[k][2], tono));
      }
      const r = new THREE.BufferGeometry(), at = (k, a, n) => r.setAttribute(k, new THREE.Float32BufferAttribute(a, n));
      at('position', pos, 3); at('normal', nor, 3); at('aHoja', hoja, 1); at('aUvH', uvh, 2); at('aTint', tin, 1);
      r.computeBoundingSphere(); r.userData.rArbol = true;
      ARBOLES.set(g, r); return r;
    }
    /* ---------- las personas del render (2026-12-01, Diego: «siguen en estilo CAD») ----------
       El relleno plano y el contorno de atlampa-personas.js se cambian por un material físico (sol, sombras, cielo) que
       reusa su animación (ANIMA): ropa, piel, pelo y zapatos por zonas de la figura (parte articulada y altura) con
       colores al azar por persona; lo que cargan (bolsa, bici, carriola, bastón) con su color. Su sombra, aparte: la misma
       figura aplastada en el piso en la dirección del sol (camina con ella; el mapa de sombras sólo se recalcula con la
       cámara quieta), y sólo donde el piso no está ya a la sombra de un edificio. */
    const hexGL = h => { const c = new THREE.Color(h); return 'vec3(' + c.r.toFixed(4) + ', ' + c.g.toFixed(4) + ', ' + c.b.toFixed(4) + ')'; };
    const paleta = (n, L) => 'vec3 ' + n + '(float s) { int i = int(min(floor(s * ' + L.length + '.0), ' + (L.length - 1) + '.0)); vec3 c = ' + hexGL(L[0]) + ';' +
      L.slice(1).map((h, i) => ' if (i == ' + (i + 1) + ') c = ' + hexGL(h) + ';').join('') + ' return c; }\n';
    const ROPA = paleta('rPiel', ['#e0b48f', '#c99470', '#a8734f', '#8a5a3c', '#6e4630']) +
      paleta('rPelo', ['#1b1714', '#2b211b', '#3d2c21', '#5a4030', '#1f1c1a']) +
      paleta('rArriba', ['#f2f0ea', '#d9dde0', '#9fb7cf', '#2d3e5c', '#b23a32', '#d8a23a', '#4d6b4a', '#3a3a3c', '#c97f93', '#e0d3b8']) +
      paleta('rAbajo', ['#3c4d6b', '#2b3346', '#26272a', '#8f8470', '#5b5f63', '#6f4e3a']) +
      paleta('rBolsa', ['#b5332e', '#2f6db5', '#d9a521', '#3f8f4f']) + paleta('rBici', ['#d0d3d5', '#1e2124', '#7a1e1e', '#22406b']) +
      'float rBayer(vec2 p) { vec2 q = mod(floor(p), 4.0); int i = int(q.x + q.y * 4.0); float t[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0); return (t[i] + 0.5) / 16.0; }\n';
    const PERS = new Map();
    function matPersona(o) {
      const P = o.userData.rPersona, U0 = P.uniforms; if (PERS.has(U0)) return PERS.get(U0);
      const me = P.meta || { s: 1, cab: 1, hy: 1.63, hz: 0.02, falda: false };
      const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0, side: THREE.DoubleSide, envMapIntensity: AJUSTE.ambiente });
      const u = { uS: { value: me.s }, uCab: { value: me.cab || 1 }, uHy: { value: me.hy }, uHz: { value: me.hz }, uFalda: { value: me.falda ? 1 : 0 }, uTipoT: { value: P.tipo }, uModoT: { value: P.modo } };
      m.onBeforeCompile = sh => {
        ['uRutas', 'uTime', 'uMod', 'uModo', 'uVert', 'uK', 'uOp'].forEach(k => { sh.uniforms[k] = U0[k]; });   // (las del visor: el reloj, las rutas, el fundido)
        Object.assign(sh.uniforms, u);
        sh.vertexShader = P.anima + '\nvarying float vRId; varying vec3 vRPl; varying float vRSeed; varying float vRK;\n' + sh.vertexShader
          .replace('#include <beginnormal_vertex>', 'vec3 rW, rNw; vec4 rPiso; vec2 rF; anima(rW, rNw, rPiso, rF);\n#include <beginnormal_vertex>\nobjectNormal = rNw;')
          .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\ntransformedNormal = normalize(mat3(viewMatrix) * rNw);')
          .replace('#include <project_vertex>', `#include <project_vertex>
            mvPosition = viewMatrix * vec4(rW, 1.0); gl_Position = projectionMatrix * mvPosition;
            vRId = aJ.x; vRPl = position; vRSeed = fract(sin(aMov.w * 91.7 + aRuta * 7.31 + aMov.x * 0.0137) * 43758.5453); vRK = mix(uVert, 1.0, rPiso.a);`)
          .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
            #if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
              worldPosition = vec4(rW, 1.0);
            #endif`);
        sh.fragmentShader = 'uniform float uK; uniform float uOp; uniform float uS; uniform float uCab; uniform float uHy; uniform float uHz; uniform float uFalda; uniform float uTipoT; uniform float uModoT;\n' +
          'varying float vRId; varying vec3 vRPl; varying float vRSeed; varying float vRK; float rRoughP = 0.85;\n' + ROPA + sh.fragmentShader
          .replace('#include <map_fragment>', `
            float rKp = uK * uOp * vRK; if (rKp < 0.999 && rKp <= rBayer(gl_FragCoord.xy)) discard;   // (el fundido del visor)
            float yn = vRPl.y / uS, zn = vRPl.z / uS, id = floor(vRId + 0.5);
            float s1 = vRSeed, s2 = fract(s1 * 13.71), s3 = fract(s1 * 29.37), s4 = fract(s1 * 51.13), s5 = fract(s1 * 77.79), s6 = fract(s1 * 7.31);
            vec3 piel = rPiel(s1), pelo = uTipoT > 2.5 && uTipoT < 3.5 ? ${hexGL('#a9a49c')} : rPelo(s2), arriba = rArriba(s3), abajo = rAbajo(s4);
            vec3 zap = s5 < 0.4 ? ${hexGL('#e6e5e1')} : ${hexGL('#2a2a2b')};
            vec3 c = arriba;
            bool corta = s6 > 0.45;   // (manga corta)
            if (id > 19.5) { c = ${hexGL('#1d1d1e')}; rRoughP = 0.7; }                                   // llantas
            else if (uModoT > 2.5) { c = uTipoT < 8.5 ? ${hexGL('#d5d7d8')} : uTipoT < 9.5 ? ${hexGL('#62676b')} : ${hexGL('#3a3f44')}; rRoughP = 0.5; }   // Ecobici
            else if (id > 6.5) { if (yn < 0.9 || corta) { c = piel; rRoughP = 0.6; } }                    // antebrazo y mano
            else if (id > 4.5) { c = arriba; }
            else if (id > 0.5) { c = yn < 0.085 ? zap : (uFalda > 0.5 && yn < 0.62 && s2 > 0.35) ? piel : abajo; }
            else if (yn > 1.47) {                                                                       // cuello y cabeza
              bool cab = yn > uHy + 0.06 * uCab || zn < uHz - 0.015 * uCab;
              c = cab ? pelo : piel; rRoughP = cab ? 0.75 : 0.6;
            }
            else if (yn > 0.86) { c = arriba; }
            else if (uFalda > 0.5) { c = abajo; }
            else if (uModoT > 0.5 && uModoT < 1.5) { c = rBici(s5); rRoughP = 0.45; }
            else if (uTipoT > 3.5 && uTipoT < 4.5) { c = rBolsa(s6); }
            else if (uTipoT > 2.5 && uTipoT < 3.5) { c = ${hexGL('#3a2f28')}; }                          // el bastón
            else { c = ${hexGL('#2b2e33')}; rRoughP = 0.7; }                                            // carriola, silla
            diffuseColor.rgb *= c;`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rRoughP;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = 0.0;');
      };
      m.customProgramCacheKey = () => 'atl-render-persona';
      m.userData.receta = 'persona';
      PERS.set(U0, m); return m;
    }
    function sombraPersona(o) {
      const P = o.userData.rPersona, U0 = P.uniforms;
      const u = { uSolDir: { value: dirSol }, uSombraT: { value: null }, uSombraM: { value: new THREE.Matrix4() }, uHay: { value: 0 }, uTinte: { value: new THREE.Color(0.5, 0.52, 0.58) } };   // (multiplica: como la sombra de los edificios, un poco azul)
      const m = new THREE.ShaderMaterial({
        uniforms: Object.assign({ uRutas: U0.uRutas, uTime: U0.uTime, uMod: U0.uMod, uModo: U0.uModo, uVert: U0.uVert, uK: U0.uK, uOp: U0.uOp }, u),
        vertexShader: 'precision highp sampler2D;\n' + P.anima + `
          uniform vec3 uSolDir; uniform mat4 uSombraM; varying vec4 vRSc; varying float vRK;
          void main() {
            vec3 w, nw; vec4 piso; vec2 f; anima(w, nw, piso, f);
            float yf = piso.y + 0.09; vec3 L = normalize(uSolDir);   // (un poco arriba de la ruta: las banquetas quedan más altas que ella)
            vec3 ws = w - L * ((w.y - yf) / max(L.y, 0.2)); ws.y = yf;
            vRSc = uSombraM * vec4(ws, 1.0); vRK = mix(uVert, 1.0, piso.a);
            gl_Position = projectionMatrix * viewMatrix * vec4(ws, 1.0);
          }`,
        fragmentShader: `#include <packing>
          uniform sampler2D uSombraT; uniform float uHay; uniform vec3 uTinte; uniform float uK; uniform float uOp;
          varying vec4 vRSc; varying float vRK;
          float rBayer(vec2 p) { vec2 q = mod(floor(p), 4.0); int i = int(q.x + q.y * 4.0); float t[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0); return (t[i] + 0.5) / 16.0; }
          void main() {
            float k = uK * uOp * vRK; if (k < 0.999 && k <= rBayer(gl_FragCoord.xy)) discard;
            if (uHay > 0.5) {   // donde ya hay sombra del edificio no se oscurece dos veces
              vec3 c = vRSc.xyz / vRSc.w;
              if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0 && c.z < 1.0 && c.z > unpackRGBAToDepth(texture2D(uSombraT, c.xy)) + 0.0006) discard;
            }
            gl_FragColor = vec4(uTinte, 1.0);
            // (las capas de la figura aplastada están en el mismo plano: con la profundidad redondeada empatan, y con
            // depthFunc Less sólo la primera oscurece; si no, donde se enciman brazos y piernas sale más oscuro)
            gl_FragDepth = floor(gl_FragCoord.z * 262144.0) / 262144.0;
          }`,
        transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, depthWrite: true, depthFunc: THREE.LessDepth,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide, fog: false
      });
      // (la figura aplastada se pinta una vez por pixel: depthFunc Less no deja que sus capas se oscurezcan dos veces)
      const s = new THREE.Mesh(o.geometry, m); s.name = 'render-sombra-persona'; s.frustumCulled = false; s.renderOrder = 8;
      s.userData.rHecho = true; s.userData.rPropio = true;
      s.onBeforeRender = () => {
        const mp = sol && sol.shadow.map; u.uHay.value = mp ? 1 : 0;
        if (mp) { u.uSombraT.value = mp.texture; u.uSombraM.value.copy(sol.shadow.matrix); }
      };
      return s;
    }

    let DEPTH_ARBOL = null;   // la sombra de los árboles: las hojas recortadas por su alfa
    function depthArbol() {
      if (DEPTH_ARBOL) return DEPTH_ARBOL;
      const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
      m.onBeforeCompile = sh => {
        sh.uniforms.uHojaT = { value: tex('hoja') };
        sh.vertexShader = 'attribute float aHoja; attribute vec2 aUvH; varying float vRHoja; varying vec2 vRUvH;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRHoja = aHoja; vRUvH = aUvH;');
        sh.fragmentShader = 'uniform sampler2D uHojaT; varying float vRHoja; varying vec2 vRUvH;\n' + sh.fragmentShader.replace('void main() {', 'void main() {\nif (vRHoja > 1.5 && texture2D(uHojaT, vRUvH).a < 0.5) discard;');
      };
      m.customProgramCacheKey = () => 'atl-render-sombra-arbol';
      return (DEPTH_ARBOL = m);
    }

    /* ---------- el barandal del aro ----------
       El visor lo dibuja con líneas (pasamanos y balaustres, que el render apaga); aquí va en 3D, como el de arte y cultura:
       pasamanos de 5 cm, postes cada 1.2 m y vidrio entre los dos (2026-12-01, Diego: «agrégale el barandal a todo el aro»).
       Los datos los arma el aro (ARO_BARANDAL en atlampa-3d.js); las geometrías se hacen una vez. */
    const GEO_BAR = {};   // por pieza: 'aro' y 'cinta' (la rampa que baja al mercado, con el mismo barandal)
    function geoBarandal(clave) {
      if (GEO_BAR[clave]) return GEO_BAR[clave];
      const d = api.aroBarandal && api.aroBarandal(clave); if (!d || !d.rieles.length) return null;
      return (GEO_BAR[clave] = armaBarandal(d));
    }
    // pasamanos, postes y vidrio de { rieles: [[a, b, sinVidrio]], postes: [[abajo, arriba]], alto }; también para las
    // terrazas de vivienda (ver buscaTerrazas). met / vid: las geometrías de metal y de vidrio, en el mundo
    function armaBarandal(d) {
      const met = [], vid = [], A = new THREE.Vector3(), B = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
      const q = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], r = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      const tri = (P, a, b, c) => P.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
      const cuad = (P, a, b, c, e) => { tri(P, a, b, c); tri(P, a, c, e); };
      // una barra de sección w × w de a a b (sin tapas: los cabos no se ven)
      const barra = (a, b, w) => {
        T.subVectors(b, a); const L = T.length(); if (L < 1e-4) return; T.divideScalar(L);
        N.crossVectors(T, Y); if (N.lengthSq() < 1e-6) N.set(1, 0, 0); N.normalize(); S.crossVectors(N, T).normalize();
        const h = w / 2, esq = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
        esq.forEach(([i, j], k) => { q[k].copy(a).addScaledVector(N, i * h).addScaledVector(S, j * h); r[k].copy(b).addScaledVector(N, i * h).addScaledVector(S, j * h); });
        for (let k = 0; k < 4; k++) { const k2 = (k + 1) % 4; cuad(met, q[k], r[k], r[k2], q[k2]); }
      };
      for (const [a, b, sinVidrio] of d.rieles) {
        A.fromArray(a); B.fromArray(b); barra(A, B, 0.05);
        if (!sinVidrio) {   // el vidrio, del piso al pasamanos (no en los cabos que bajan a las escaleras)
          cuad(vid, q[0].set(A.x, A.y - d.alto + 0.06, A.z), r[0].set(B.x, B.y - d.alto + 0.06, B.z), r[1].set(B.x, B.y - 0.04, B.z), q[1].set(A.x, A.y - 0.04, A.z));
        }
      }
      for (const [a, b] of d.postes) barra(A.fromArray(a), B.fromArray(b), 0.04);
      const hazGeo = P => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; };
      return { met: hazGeo(met), vid: hazGeo(vid) };
    }
    function barandalAro(clave) {
      const g = geoBarandal(clave); if (!g) return null;
      const grupo = new THREE.Group(); grupo.name = 'render-barandal-aro'; grupo.userData.rHecho = true;
      const m = new THREE.Mesh(g.met, mat('barandal')); m.castShadow = true; m.receiveShadow = true;
      const v = new THREE.Mesh(g.vid, mat('vidrio')); v.receiveShadow = true;
      m.userData.rHecho = v.userData.rHecho = true; grupo.add(m, v);
      return grupo;
    }

    /* ---------- la cancelería de los vanos de vivienda ----------
       (2026-12-01, Diego: «toda la fachada este no tiene cancelería, se ven muchos vanos… parece que está en obra negra»)
       Las ventanas v7 (atlampa-ventanas.js) casi no traen la fachada este, y el Revit de vivienda trae los muros con sus
       vanos pero no las ventanas. Aquí se buscan los vanos: por cada plano de muro (losas incluidas, con sus peraltes),
       una retícula de 10 cm; lo que queda vacío y encerrado, y no lo tapa una ventana v7 ni una puerta, es un vano. Se le
       pone un cancel: marco de aluminio de 5 cm y vidrio, con parteluces a no más de 1.2 m. Se calcula una vez por sesión,
       en rebanadas (sin trabar el cuadro), y cada cancel cuelga del grupo de muros de su nivel (se prende y apaga con él). */
    const CAN = { estado: 0, porGrupo: new Map(), descartes: [] };   // estado: 0 nada, 1 calculando, 2 listo (descartes: para revisar)
    const CAN_CEL = 0.1, CAN_DIST = 0.45;
    function trisDe(o, dest) {   // los triángulos de la malla, en el mundo ([ax, ay, az, bx, …])
      o.updateWorldMatrix(true, false);
      const e = o.matrixWorld.elements, g = o.geometry, P = g.attributes.position.array, I = g.index ? g.index.array : null, n = I ? I.length : P.length / 3;
      for (let k = 0; k + 2 < n; k += 3) {
        const t = new Float64Array(9);
        for (let j = 0; j < 3; j++) {
          const i = I ? I[k + j] : k + j, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
          t[j * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; t[j * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; t[j * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
        }
        dest.push(t);
      }
    }
    function* buscaVanos() {
      const muro = [], ocupa = [], grupos = [], mallas = [];
      let tR = performance.now(); const tarde = () => performance.now() - tR > 10;
      escena.traverse(o => {
        if (/^revit-vivienda-walls-/.test(o.name || '')) { o.updateWorldMatrix(true, true); grupos.push({ nombre: o.name, caja: new THREE.Box3().setFromObject(o) }); }
        if (!o.isMesh || o.userData.rPropio) return;
        let rv = null; for (let p = o.parent; p && !rv; p = p.parent) if (/^revit-vivienda-/.test(p.name || '')) rv = p.name;
        if (rv && /^revit-vivienda-(walls|floors)-/.test(rv)) mallas.push([o, muro]);
        else if ((rv && /^revit-vivienda-doors-/.test(rv)) || /^ventanas-v7-(vidrios|marcos)/.test(o.name || '')) mallas.push([o, ocupa]);
      });
      if (!grupos.length) return null;
      for (const [o, dest] of mallas) { trisDe(o, dest); if (tarde()) { yield; tR = performance.now(); } }
      // los planos: caras verticales por ángulo (1°) y distancia (se juntan si están a menos de 1.5 cm)
      const porAng = new Map(); let k9 = 0;
      for (const t of muro) {
        if (++k9 % 4096 === 0 && tarde()) { yield; tR = performance.now(); }
        const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], wx = t[6] - t[0], wy = t[7] - t[1], wz = t[8] - t[2];
        const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, L = Math.hypot(nx, ny, nz);
        if (L < 1e-7 || Math.abs(ny) > 0.05 * L) continue;
        const a = Math.round(Math.atan2(nz, nx) * 180 / Math.PI); let m = porAng.get(a); if (!m) porAng.set(a, m = []); m.push(t);
      }
      // los ejes: los ángulos con más caras, sin otro a menos de 2° (cada uno junta su ±1°)
      const ejes = [];
      for (const [a, l] of [...porAng.entries()].sort((p, q) => q[1].length - p[1].length)) {
        if (l.length < 200) break;
        if (!ejes.some(b => Math.abs(((a - b) % 360 + 540) % 360 - 180) <= 2)) ejes.push(a);
      }
      const planos = [];
      for (let ie = 0; ie < ejes.length; ie++) { const a = ejes[ie];
        const r = a * Math.PI / 180, nx = Math.cos(r), nz = Math.sin(r), lista = [];
        for (const a2 of [a - 1, a, a + 1]) for (const t of (porAng.get(a2) || [])) lista.push([nx * t[0] + nz * t[2], t]);
        lista.sort((p, q) => p[0] - q[0]);
        let cur = null;
        for (const [d, t] of lista) { if (!cur || d - cur.d1 > 0.015) { cur = { nx, nz, ie, d0: d, d1: d, t: [] }; planos.push(cur); } cur.d1 = d; cur.t.push(t); }
        yield; tR = performance.now();
      }
      // lo que ya tapa un vano (puertas y ventanas v7), por eje y distancia (cubetas de 0.5 m; llave = eje·1e6 + cubeta)
      const cub = new Map(), cosE = ejes.map(a => Math.cos(a * Math.PI / 180)), sinE = ejes.map(a => Math.sin(a * Math.PI / 180));
      const llave = (ie, o) => ie * 1e6 + 5e5 + Math.floor(o / 0.5);
      k9 = 0;
      for (const t of ocupa) {
        if (++k9 % 4096 === 0 && tarde()) { yield; tR = performance.now(); }
        const cx = (t[0] + t[3] + t[6]) / 3, cz = (t[2] + t[5] + t[8]) / 3;
        for (let ie = 0; ie < ejes.length; ie++) { const o = cosE[ie] * cx + sinE[ie] * cz, k = llave(ie, o); let b = cub.get(k); if (!b) cub.set(k, b = []); b.push([o, t]); }
      }
      yield; tR = performance.now();
      const vanos = []; let pila = new Int32Array(1 << 16);
      const plano2 = (p, t) => { const tx = -p.nz, tz = p.nx; return [tx * t[0] + tz * t[2], t[1], tx * t[3] + tz * t[5], t[4], tx * t[6] + tz * t[8], t[7]]; };
      // las islas de un plano: intervalos que se tocan (a menos de 0.3 m), primero en s y luego en y
      const corta = (items, k, gap) => { items.sort((p, q) => p.m[k] - q.m[k]); const out = []; let cur = null, fin = -1e9; for (const it of items) { if (!cur || it.m[k] > fin + gap) { cur = []; out.push(cur); fin = -1e9; } cur.push(it); fin = Math.max(fin, it.M[k]); } return out; };
      for (const p of planos) {
        if (p.t.length < 4) continue;
        const d = (p.d0 + p.d1) / 2, ie = p.ie;
        const items = p.t.map(t => { const Q = plano2(p, t); return { Q, m: [Math.min(Q[0], Q[2], Q[4]), Math.min(Q[1], Q[3], Q[5])], M: [Math.max(Q[0], Q[2], Q[4]), Math.max(Q[1], Q[3], Q[5])] }; });
        const ocP = [];
        for (let k = llave(ie, d - CAN_DIST); k <= llave(ie, d + CAN_DIST); k++) for (const [o, t] of (cub.get(k) || [])) if (Math.abs(o - d) <= CAN_DIST) ocP.push(plano2(p, t));
        for (const gs of corta(items, 0, 0.3)) for (const isla of corta(gs, 1, 0.3)) {
          let s0 = 1e9, s1 = -1e9, y0 = 1e9, y1 = -1e9;
          for (const it of isla) { s0 = Math.min(s0, it.m[0]); s1 = Math.max(s1, it.M[0]); y0 = Math.min(y0, it.m[1]); y1 = Math.max(y1, it.M[1]); }
          if (s1 - s0 < 0.6 || y1 - y0 < 0.6) continue;
          const W = Math.ceil((s1 - s0) / CAN_CEL) + 2, H = Math.ceil((y1 - y0) / CAN_CEL) + 2, N = W * H; if (N > 4e6) continue;
          if (pila.length < N) pila = new Int32Array(N);
          const g = new Uint8Array(N);
          // (la celda i va de s0 + (i-1)·CEL a s0 + i·CEL: queda un borde vacío de una celda alrededor)
          const pinta = Q => {
            const ar = (Q[2] - Q[0]) * (Q[5] - Q[1]) - (Q[3] - Q[1]) * (Q[4] - Q[0]); if (Math.abs(ar) < 1e-9) return;
            const i0 = Math.max(0, Math.floor((Math.min(Q[0], Q[2], Q[4]) - s0) / CAN_CEL)), i1 = Math.min(W - 1, Math.ceil((Math.max(Q[0], Q[2], Q[4]) - s0) / CAN_CEL) + 1);
            const j0 = Math.max(0, Math.floor((Math.min(Q[1], Q[3], Q[5]) - y0) / CAN_CEL)), j1 = Math.min(H - 1, Math.ceil((Math.max(Q[1], Q[3], Q[5]) - y0) / CAN_CEL) + 1);
            for (let j = j0; j <= j1; j++) { const y = y0 + (j - 0.5) * CAN_CEL; for (let i = i0; i <= i1; i++) { const x = s0 + (i - 0.5) * CAN_CEL;
              const w0 = ((Q[2] - x) * (Q[5] - y) - (Q[3] - y) * (Q[4] - x)) / ar, w1 = ((Q[4] - x) * (Q[1] - y) - (Q[5] - y) * (Q[0] - x)) / ar;
              if (w0 >= -1e-6 && w1 >= -1e-6 && 1 - w0 - w1 >= -1e-6) g[j * W + i] = 1; } }
          };
          for (const it of isla) pinta(it.Q);
          for (const Q of ocP) if (Q[0] > s0 - 4 && Q[0] < s1 + 4) pinta(Q);
          // se inunda desde el borde; lo vacío que no se alcanza está encerrado
          let n = 0; const llena = (k, v) => { g[k] = v; pila[n++] = k; };
          for (let i = 0; i < W; i++) { if (!g[i]) llena(i, 2); if (!g[N - W + i]) llena(N - W + i, 2); }
          for (let j = 0; j < H; j++) { if (!g[j * W]) llena(j * W, 2); if (!g[j * W + W - 1]) llena(j * W + W - 1, 2); }
          while (n) { const k = pila[--n], i = k % W; if (i > 0 && !g[k - 1]) llena(k - 1, 2); if (i < W - 1 && !g[k + 1]) llena(k + 1, 2); if (k >= W && !g[k - W]) llena(k - W, 2); if (k < N - W && !g[k + W]) llena(k + W, 2); }
          for (let k0 = 0; k0 < N; k0++) if (!g[k0]) {
            let i0 = 1e9, i1 = -1, j0 = 1e9, j1 = -1, c = 0; llena(k0, 3);
            while (n) { const k = pila[--n], i = k % W, j = (k / W) | 0; c++; if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
              if (i > 0 && !g[k - 1]) llena(k - 1, 3); if (i < W - 1 && !g[k + 1]) llena(k + 1, 3); if (k >= W && !g[k - W]) llena(k - W, 3); if (k < N - W && !g[k + W]) llena(k + W, 3); }
            const v = { nx: p.nx, nz: p.nz, d, s: s0 + (i0 - 1) * CAN_CEL, y: y0 + (j0 - 1) * CAN_CEL, w: (i1 - i0 + 1) * CAN_CEL, h: (j1 - j0 + 1) * CAN_CEL };
            // sólo lo que parece ventana: rectangular y de 0.3 × 0.3 a 3.8 × 2.9 m
            // sólo lo rectangular, de 0.3 m de alto a un piso (2.9 m) y de hasta 6 m de ancho. Las rendijas de menos de 30 cm
            // (juntas abiertas entre muros, de piso a techo) no son ventanas: se tapan con la misma lámina
            const lleno = c / ((i1 - i0 + 1) * (j1 - j0 + 1));
            v.tapa = v.w < 0.3;
            if (lleno < 0.85 || v.h < 0.3 || v.w > 6 || v.h > 2.9) { if (CAN.descartes.length < 3000) CAN.descartes.push({ w: v.w, h: v.h, lleno, c: [v.nx * d - v.nz * (v.s + v.w / 2), v.y + v.h / 2, v.nz * d + v.nx * (v.s + v.w / 2)] }); continue; }
            // las orillas, al vértice del muro más cercano (la retícula da ±5 cm)
            const snap = (x, eje, lo, hi) => { let b = x, bd = 0.08; for (const it of isla) for (let q = 0; q < 6; q += 2) { const a = it.Q[q + eje], o = it.Q[q + 1 - eje]; if (o < lo || o > hi) continue; const dd = Math.abs(a - x); if (dd < bd) { bd = dd; b = a; } } return b; };
            const sa = snap(v.s, 0, v.y - 0.1, v.y + v.h + 0.1), sb = snap(v.s + v.w, 0, v.y - 0.1, v.y + v.h + 0.1);
            const ya = snap(v.y, 1, v.s - 0.1, v.s + v.w + 0.1), yb = snap(v.y + v.h, 1, v.s - 0.1, v.s + v.w + 0.1);
            v.s = sa; v.w = sb - sa; v.y = ya; v.h = yb - ya;
            if (v.w > (v.tapa ? 0.02 : 0.25) && v.h > 0.25) vanos.push(v);
          }
          if (tarde()) { yield; tR = performance.now(); }
        }
      }
      // el mismo vano visto desde las dos caras del muro: uno solo, a media distancia
      const cen = v => { const tx = -v.nz, tz = v.nx, sc = v.s + v.w / 2; return [v.nx * v.d + tx * sc, v.y + v.h / 2, v.nz * v.d + tz * sc]; };
      const unicos = [];
      for (const v of vanos) {
        const c = cen(v); let par = null;
        for (const u of unicos) if (!u.tapa === !v.tapa && Math.abs(u.nx * v.nx + u.nz * v.nz) > 0.99 && Math.hypot(u.c[0] - c[0], u.c[2] - c[2]) < 0.6 && Math.abs(u.c[1] - c[1]) < 0.2 && Math.abs(u.w - v.w) < 0.25 && Math.abs(u.h - v.h) < 0.25) { par = u; break; }
        if (par) { par.c = par.c.map((x, i) => (x + c[i]) / 2); par.doble = true; } else unicos.push({ nx: v.nx, nz: v.nz, w: v.w, h: v.h, c, tapa: v.tapa || undefined });
      }
      // a qué nivel pertenece cada uno: el grupo de muros más chico que lo contiene
      const porGrupo = new Map(), P = new THREE.Vector3();
      for (const u of unicos) {
        if (!u.doble) { u.c[0] -= u.nx * 0.08; u.c[2] -= u.nz * 0.08; }   // (de una sola cara: 8 cm adentro del paño)
        P.set(u.c[0], u.c[1], u.c[2]); let mejor = null, vol = Infinity;
        for (const gr of grupos) { if (!gr.caja.clone().expandByScalar(0.3).containsPoint(P)) continue; const s = gr.caja.getSize(new THREE.Vector3()), vv = s.x * s.y * s.z; if (vv < vol) { vol = vv; mejor = gr.nombre; } }
        if (!mejor) continue;
        let l = porGrupo.get(mejor); if (!l) porGrupo.set(mejor, l = []); l.push(u);
      }
      return porGrupo;
    }
    // el cancel de cada vano: marco perimetral, parteluces y el vidrio (en el mundo; se pasa al grupo al colgarlo)
    function geoCanceles(lista) {
      const met = [], vid = [], tap = [], o = new THREE.Vector3(), T = new THREE.Vector3(), N = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0), q = new THREE.Vector3();
      const pt = (s, y, n) => q.copy(o).addScaledVector(T, s).addScaledVector(Y, y).addScaledVector(N, n).toArray();
      const caja = (s0, s1, y0, y1, n0, n1) => {   // una barra (las seis caras)
        const v = [pt(s0, y0, n0), pt(s1, y0, n0), pt(s1, y1, n0), pt(s0, y1, n0), pt(s0, y0, n1), pt(s1, y0, n1), pt(s1, y1, n1), pt(s0, y1, n1)];
        for (const [a, b, c, d] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]) met.push(...v[a], ...v[b], ...v[c], ...v[a], ...v[c], ...v[d]);
      };
      for (const u of lista) {
        o.set(u.c[0], u.c[1], u.c[2]); N.set(u.nx, 0, u.nz); T.set(-u.nz, 0, u.nx);
        const w = u.w / 2, h = u.h / 2, f = 0.05, e = 0.035, pm = 0.04;
        if (u.tapa) { const a = pt(-w, -h, 0), b = pt(w, -h, 0), c = pt(w, h, 0), d = pt(-w, h, 0); tap.push(...a, ...b, ...c, ...a, ...c, ...d); continue; }
        caja(-w, w, h - f, h, -e, e); caja(-w, w, -h, -h + f, -e, e); caja(-w, -w + f, -h + f, h - f, -e, e); caja(w - f, w, -h + f, h - f, -e, e);
        const nP = Math.max(1, Math.ceil(u.w / 1.2));
        for (let k = 1; k < nP; k++) { const s = -w + k * u.w / nP; caja(s - pm / 2, s + pm / 2, -h + f, h - f, -e * 0.8, e * 0.8); }
        const a = pt(-w + f, -h + f, 0), b = pt(w - f, -h + f, 0), c = pt(w - f, h - f, 0), d = pt(-w + f, h - f, 0);
        vid.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
      const hazGeo = P => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; };
      return { met: hazGeo(met), vid: hazGeo(vid), tap: tap.length ? hazGeo(tap) : null };
    }
    // (lo encontrado se guarda en localStorage con la versión del sitio y la página: al recargar no se vuelve a buscar)
    const CAN_LLAVE = 'atlampa-render-canceles';
    const canVersion = () => { const s = [...document.scripts].find(x => /atlampa-render\.js/.test(x.src || '')); return (s ? s.src.split('v=')[1] || '' : '') + '|' + location.pathname; };
    function calculaCanceles() {
      if (CAN.estado) return; CAN.estado = 1;
      const listos = (porGrupo, t0) => {
        let n = 0; for (const [nombre, lista] of porGrupo) { CAN.porGrupo.set(nombre, geoCanceles(lista)); n += lista.length; }
        CAN.estado = 2; CAN.n = n; CAN.ms = Math.round(performance.now() - t0);
        if (on) { barre(); sucio = true; pide(); }
      };
      try {
        const g = JSON.parse(localStorage.getItem(CAN_LLAVE) || 'null');
        if (g && g.v === canVersion() && Array.isArray(g.grupos)) { listos(new Map(g.grupos), performance.now()); CAN.guardado = true; return; }
      } catch (e) { /* (sin localStorage: se busca) */ }
      const it = buscaVanos(), t0 = performance.now();
      const paso = () => {
        let r; try { r = it.next(); } catch (err) { console.warn('render: canceles', err); CAN.estado = 2; return; }
        if (!r.done) { setTimeout(paso, 0); return; }
        if (!r.value) { CAN.estado = 0; return; }   // (todavía no carga el Revit: se vuelve a intentar)
        try { localStorage.setItem(CAN_LLAVE, JSON.stringify({ v: canVersion(), grupos: [...r.value].map(([k, l]) => [k, l.map(u => ({ nx: +u.nx.toFixed(5), nz: +u.nz.toFixed(5), w: +u.w.toFixed(3), h: +u.h.toFixed(3), c: u.c.map(x => +x.toFixed(3)) }))]) })); } catch (e) { /* (lleno: no se guarda) */ }
        listos(r.value, t0);
      };
      setTimeout(paso, 0);
    }
    function cancelesDe(grupo) {
      const g = CAN.porGrupo.get(grupo.name); if (!g) return null;
      grupo.updateWorldMatrix(true, false);
      const inv = grupo.matrixWorld.clone().invert(), ident = inv.equals(new THREE.Matrix4());
      const c = new THREE.Group(); c.name = 'render-canceles'; c.userData.rHecho = true;
      const m = new THREE.Mesh(ident ? g.met : g.met.clone().applyMatrix4(inv), mat('marco')); m.castShadow = true; m.receiveShadow = true;
      const v = new THREE.Mesh(ident ? g.vid : g.vid.clone().applyMatrix4(inv), mat('vidrio')); v.receiveShadow = true;
      m.userData.rHecho = v.userData.rHecho = m.userData.rPropio = v.userData.rPropio = true; c.add(m, v);
      if (g.tap) {   // (las rendijas, tapadas con la lámina de los muros)
        const t = new THREE.Mesh(ident ? g.tap : g.tap.clone().applyMatrix4(inv), mat('lamina')); t.castShadow = true; t.receiveShadow = true;
        t.userData.rHecho = t.userData.rPropio = true; c.add(t);
      }
      return c;
    }

    /* ---------- los muros interiores de la industria, amarillos ----------
       (2026-12-01, Diego: «que los muros interiores de industria sean amarillos, pero solo los interiores»)
       En planta (retícula de 25 cm) se marca la huella de todos los muros de la industria y se inunda desde afuera: la cara
       de muro que mira a lo inundado es fachada (sigue de concreto); las demás —los muros de adentro, la cara interior de la
       fachada y los patios cerrados— van amarillas. Cada malla se parte en dos; al apagar el render se regresa. */
    let IND_FUERA = null;
    function fueraIndustria() {
      if (IND_FUERA) return IND_FUERA;
      const tris = [];
      escena.traverse(o => { if (!o.isMesh || o.userData.rPropio) return; for (let p = o.parent; p; p = p.parent) if (/^revit-industria-walls-/.test(p.name || '')) { trisDe(o, tris); break; } });
      if (!tris.length) return null;
      let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      for (const t of tris) for (let j = 0; j < 9; j += 3) { x0 = Math.min(x0, t[j]); x1 = Math.max(x1, t[j]); z0 = Math.min(z0, t[j + 2]); z1 = Math.max(z1, t[j + 2]); }
      const C = 0.25; x0 -= 1; z0 -= 1; x1 += 1; z1 += 1;
      const W = Math.ceil((x1 - x0) / C) + 1, H = Math.ceil((z1 - z0) / C) + 1, g = new Uint8Array(W * H);
      const marca = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); if (i >= 0 && j >= 0 && i < W && j < H) g[j * W + i] = 1; };
      for (const t of tris) for (const [a, b] of [[0, 3], [3, 6], [6, 0]]) {
        const L = Math.hypot(t[b] - t[a], t[b + 2] - t[a + 2]), n = Math.max(1, Math.ceil(L / (C * 0.5)));
        for (let s = 0; s <= n; s++) marca(t[a] + (t[b] - t[a]) * s / n, t[a + 2] + (t[b + 2] - t[a + 2]) * s / n);
      }
      const pila = new Int32Array(W * H); let n = 0; const mete = k => { if (!g[k]) { g[k] = 2; pila[n++] = k; } };
      for (let i = 0; i < W; i++) { mete(i); mete((H - 1) * W + i); } for (let j = 0; j < H; j++) { mete(j * W); mete(j * W + W - 1); }
      while (n) { const k = pila[--n], i = k % W; if (i > 0) mete(k - 1); if (i < W - 1) mete(k + 1); if (k >= W) mete(k - W); if (k < W * H - W) mete(k + W); }
      return (IND_FUERA = (x, z) => { const i = Math.floor((x - x0) / C), j = Math.floor((z - z0) / C); return i < 0 || j < 0 || i >= W || j >= H || g[j * W + i] === 2; });
    }
    const PARTE_IND = new Map();   // (por geometría: { ext, int } o null)
    function parteIndustria(o) {
      const g0 = o.geometry; if (PARTE_IND.has(g0.uuid)) return PARTE_IND.get(g0.uuid);
      const fuera = fueraIndustria(); if (!fuera) return null;
      o.updateWorldMatrix(true, false);
      const e = o.matrixWorld.elements, P = g0.attributes.position.array, I = g0.index ? g0.index.array : null, n = I ? I.length : P.length / 3;
      const ext = [], int = [], w = [0, 0, 0, 0, 0, 0, 0, 0, 0];
      for (let k = 0; k + 2 < n; k += 3) {
        for (let j = 0; j < 3; j++) { const i = I ? I[k + j] : k + j, x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; w[j * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; w[j * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; w[j * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
        const ux = w[3] - w[0], uy = w[4] - w[1], uz = w[5] - w[2], vx = w[6] - w[0], vy = w[7] - w[1], vz = w[8] - w[2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.hypot(nx, ny, nz);
        let dest = ext;
        if (L > 1e-8 && Math.abs(ny) < 0.5 * L) {   // (cara vertical: ¿mira hacia afuera? por los dos lados, por si la normal viene al revés)
          nx /= L; nz /= L; const cx = (w[0] + w[3] + w[6]) / 3, cz = (w[2] + w[5] + w[8]) / 3;
          const fa = fuera(cx + nx * 0.3, cz + nz * 0.3), fb = fuera(cx - nx * 0.3, cz - nz * 0.3);
          // adentro por los dos lados: muro interior; afuera por un lado: cara de fachada, exterior sólo si mira hacia afuera
          // (la otra cara de ese muro es la de adentro)
          if (!fa && !fb) dest = int; else if (fa !== fb) dest = fa ? ext : int;
        }
        for (let j = 0; j < 3; j++) { const i = I ? I[k + j] : k + j; dest.push(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]); }
      }
      const mk = A => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; };
      const r = int.length ? { ext: mk(ext), int: mk(int) } : null;
      PARTE_IND.set(g0.uuid, r); return r;
    }

    /* ---------- las terrazas y azoteas de vivienda ----------
       (2026-12-01, Diego: «agrega barandales en las terrazas de los edificios de vivienda y en las azoteas un pretil pequeño»)
       Por nivel (revit-vivienda-floors-N), en planta y en la retícula de los módulos (girada como sus muros), a 10 cm: la
       losa (su cara de arriba), la huella de los muros que suben de ella (de cualquier nivel: los loft son de dos pisos) y lo
       que esos muros encierran (los módulos). La losa que queda afuera es terraza si tiene un módulo encima (el balcón
       techado) o si da a un cuarto de su nivel (las escalonadas); si no, es azotea (las de hasta arriba). Sus orillas libres llevan barandal (0.95 m: pasamanos, postes y vidrio, como el del aro) o un pretil de 0.45 m de
       la misma lámina. Una vez por sesión, en rebanadas, y se guarda en localStorage (como la cancelería). */
    const TER = { estado: 0, porGrupo: new Map() };
    const TER_CEL = 0.1, TER_LLAVE = 'atlampa-render-terrazas';
    function* buscaTerrazas() {
      const grupos = [], mallas = [];
      let tR = performance.now(); const tarde = () => performance.now() - tR > 10;
      escena.traverse(o => {
        if (/^revit-vivienda-floors-/.test(o.name || '')) { o.updateWorldMatrix(true, true); grupos.push({ nombre: o.name, nivel: +o.name.split('-')[3], caja: new THREE.Box3().setFromObject(o) }); }
        if (!o.isMesh || o.userData.rPropio) return;
        let rv = null; for (let p = o.parent; p && !rv; p = p.parent) if (/^revit-vivienda-(floors|walls)-/.test(p.name || '')) rv = p.name;
        if (rv) mallas.push([o, rv]);
      });
      if (!grupos.length) return null;
      const losas = new Map(), muros = [], angs = new Map();   // losas: nivel → [{t, y}]; muros: {y0, y1, a: [x, z], b: [x, z]}
      for (const [o, rv] of mallas) {
        const L = []; trisDe(o, L); const esLosa = /-floors-/.test(rv), niv = +rv.split('-')[3];
        for (const t of L) {
          const ux = t[3] - t[0], uy = t[4] - t[1], uz = t[5] - t[2], wx = t[6] - t[0], wy = t[7] - t[1], wz = t[8] - t[2];
          const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, Ln = Math.hypot(nx, ny, nz); if (Ln < 1e-7) continue;
          if (esLosa && Math.abs(ny) > 0.9 * Ln) { let l = losas.get(niv); if (!l) losas.set(niv, l = []); l.push({ t, y: (t[1] + t[4] + t[7]) / 3 }); }
          else if (!esLosa && Math.abs(ny) < 0.1 * Ln) {
            // la huella en planta: la arista más larga vista desde arriba
            let a = 0, b = 3, best = -1; for (const [p, q] of [[0, 3], [3, 6], [6, 0]]) { const d = Math.hypot(t[q] - t[p], t[q + 2] - t[p + 2]); if (d > best) { best = d; a = p; b = q; } }
            muros.push({ y0: Math.min(t[1], t[4], t[7]), y1: Math.max(t[1], t[4], t[7]), a: [t[a], t[a + 2]], b: [t[b], t[b + 2]] });
            const ang = ((Math.round(Math.atan2(nz, nx) * 180 / Math.PI) % 90) + 90) % 90; angs.set(ang, (angs.get(ang) || 0) + Ln);
          }
        }
        if (tarde()) { yield; tR = performance.now(); }
      }
      let a0 = 0, mejor = -1; for (const [a, v] of angs) if (v > mejor) { mejor = v; a0 = a; }
      const ca = Math.cos(a0 * Math.PI / 180), sa = Math.sin(a0 * Math.PI / 180), C = TER_CEL;
      const rot = (x, z) => [x * ca + z * sa, -x * sa + z * ca], mundo = (p, q) => [p * ca - q * sa, p * sa + q * ca];
      // lo que hay arriba de cada punto (todas las losas, cada 0.5 m): para saber si una terraza está techada
      const ARR = new Map(), CA = 0.5, KA = (x, z) => (Math.floor(x / CA) + 50000) * 100000 + (Math.floor(z / CA) + 50000);
      for (const L of losas.values()) for (const { t, y } of L) {
        const d = (t[3] - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (t[5] - t[2]); if (Math.abs(d) < 1e-9) continue;
        const x0 = Math.floor(Math.min(t[0], t[3], t[6]) / CA), x1 = Math.floor(Math.max(t[0], t[3], t[6]) / CA), z0 = Math.floor(Math.min(t[2], t[5], t[8]) / CA), z1 = Math.floor(Math.max(t[2], t[5], t[8]) / CA);
        for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
          const px = (i + 0.5) * CA, pz = (j + 0.5) * CA, u = ((px - t[0]) * (t[8] - t[2]) - (t[6] - t[0]) * (pz - t[2])) / d, v = ((t[3] - t[0]) * (pz - t[2]) - (px - t[0]) * (t[5] - t[2])) / d;
          if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) { const k = KA(px, pz), l = ARR.get(k); if (l) l.push(y); else ARR.set(k, [y]); }
        }
      }
      yield; tR = performance.now();
      const porNivel = new Map();
      for (const [niv, L] of [...losas.entries()].sort((p, q) => p[0] - q[0])) {
        const ys = L.map(l => l.y).sort((p, q) => p - q), yL = ys[ys.length >> 1];
        const T = L.filter(l => Math.abs(l.y - yL) < 0.6); if (!T.length) continue;
        // la retícula (girada) y la losa: la altura más alta de cada celda (la cara de arriba)
        let p0 = 1e9, p1 = -1e9, q0 = 1e9, q1 = -1e9; const T2 = T.map(l => { const Q = [rot(l.t[0], l.t[2]), rot(l.t[3], l.t[5]), rot(l.t[6], l.t[8])]; for (const [p, q] of Q) { p0 = Math.min(p0, p); p1 = Math.max(p1, p); q0 = Math.min(q0, q); q1 = Math.max(q1, q); } return { Q, y: l.y }; });
        p0 -= 1; q0 -= 1; p1 += 1; q1 += 1;
        const W = Math.ceil((p1 - p0) / C), H = Math.ceil((q1 - q0) / C), N = W * H; if (N > 6e6) continue;
        const S = new Float32Array(N).fill(-1e9), F = new Uint8Array(N);   // F: 1 muro, 2 afuera (inundado), 4 abierta
        const vp = [], vq = [];   // los vértices de la losa (para ajustar las orillas)
        for (const { Q, y } of T2) {
          const [A, B, D] = Q, ar = (B[0] - A[0]) * (D[1] - A[1]) - (B[1] - A[1]) * (D[0] - A[0]); if (Math.abs(ar) < 1e-9) continue;
          for (const v of Q) { vp.push(v); vq.push(v); }
          const i0 = Math.max(0, Math.floor((Math.min(A[0], B[0], D[0]) - p0) / C)), i1 = Math.min(W - 1, Math.floor((Math.max(A[0], B[0], D[0]) - p0) / C));
          const j0 = Math.max(0, Math.floor((Math.min(A[1], B[1], D[1]) - q0) / C)), j1 = Math.min(H - 1, Math.floor((Math.max(A[1], B[1], D[1]) - q0) / C));
          for (let j = j0; j <= j1; j++) { const y2 = q0 + (j + 0.5) * C; for (let i = i0; i <= i1; i++) { const x2 = p0 + (i + 0.5) * C;
            const w0 = ((B[0] - x2) * (D[1] - y2) - (B[1] - y2) * (D[0] - x2)) / ar, w1 = ((D[0] - x2) * (A[1] - y2) - (D[1] - y2) * (A[0] - x2)) / ar;
            if (w0 >= -1e-6 && w1 >= -1e-6 && 1 - w0 - w1 >= -1e-6 && y > S[j * W + i]) S[j * W + i] = y; } }
        }
        // los muros que suben de esta losa (hasta el dintel: así las ventanas de piso a techo no abren la huella)
        for (const m of muros) {
          if (m.y0 > yL + 2.9 || m.y1 < yL + 0.3) continue;
          const A = rot(m.a[0], m.a[1]), B = rot(m.b[0], m.b[1]), L = Math.hypot(B[0] - A[0], B[1] - A[1]), n = Math.max(1, Math.ceil(L / (C * 0.5)));
          for (let s = 0; s <= n; s++) { const i = Math.floor((A[0] + (B[0] - A[0]) * s / n - p0) / C), j = Math.floor((A[1] + (B[1] - A[1]) * s / n - q0) / C); if (i >= 0 && j >= 0 && i < W && j < H) F[j * W + i] |= 1; }
        }
        yield; tR = performance.now();
        // se inunda desde el borde: lo que no se alcanza está adentro de un módulo
        const pila = new Int32Array(N); let n = 0; const mete = k => { if (!(F[k] & 3)) { F[k] |= 2; pila[n++] = k; } };
        for (let i = 0; i < W; i++) { mete(i); mete(N - W + i); } for (let j = 0; j < H; j++) { mete(j * W); mete(j * W + W - 1); }
        while (n) { const k = pila[--n], i = k % W; if (i > 0) mete(k - 1); if (i < W - 1) mete(k + 1); if (k >= W) mete(k - W); if (k < N - W) mete(k + W); }
        for (let k = 0; k < N; k++) if (S[k] > -1e8 && (F[k] & 3) === 2) F[k] |= 4;
        // (2026-12-01, Diego: «los únicos que llevan pretil son las azoteas de hasta arriba; todas las demás, que están
        // escalonadas y frente a habitaciones, son terrazas y llevan barandal»): terraza es la losa abierta techada (con un
        // módulo encima) o la que da a un cuarto de su nivel (pasando el muro, adentro, hay piso a su altura: no un cubo de
        // elevador ni un muro de doble altura); lo demás es azotea, con pretil
        const techada = k => { const i = k % W, j = (k / W) | 0, w = mundo(p0 + (i + 0.5) * C, q0 + (j + 0.5) * C), y = S[k]; return (ARR.get(KA(w[0], w[1])) || []).some(h => h > y + 2.2 && h < y + 8); };
        const cuarto = (k, y) => !(F[k] & 3) && S[k] > -1e8 && Math.abs(S[k] - y) < 0.4;   // (adentro de un módulo, con su piso)
        const comp = new Int32Array(N).fill(-1), frente = [];
        for (let k0 = 0; k0 < N; k0++) {
          if (!(F[k0] & 4) || comp[k0] >= 0) continue;
          const id = frente.length; let da = false; comp[k0] = id; pila[n++] = k0;
          while (n) {
            const k = pila[--n], i = k % W, j = (k / W) | 0;
            for (const [di, dj] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
              const i2 = i + di, j2 = j + dj; if (i2 < 0 || j2 < 0 || i2 >= W || j2 >= H) continue;
              const k2 = j2 * W + i2;
              if (F[k2] & 4) { if (comp[k2] < 0) { comp[k2] = id; pila[n++] = k2; } continue; }
              if (da) continue;
              // del otro lado del muro (hasta 60 cm), ¿un cuarto?
              for (let s = 0; s <= 6 && !da; s++) {
                const i3 = i2 + di * s, j3 = j2 + dj * s; if (i3 < 0 || j3 < 0 || i3 >= W || j3 >= H) break;
                const k3 = j3 * W + i3; if (cuarto(k3, S[k])) da = true; else if (!(F[k3] & 1)) break;   // (sólo a través del muro)
              }
            }
          }
          frente.push(da);
          if (tarde()) { yield; tR = performance.now(); }
        }
        yield; tR = performance.now();
        // las orillas: losa abierta junto al vacío (ni muro, ni módulo, ni losa), en tramos rectos
        const vacio = k => !(F[k] & 1) && (F[k] & 2) && !(F[k] & 4) && S[k] < -1e8;
        const ord = (V, e) => V.slice().sort((u, v) => u[e] - v[e]);
        const VP = ord(vp, 0), VQ = ord(vq, 1);
        const ajusta = (V, e, x, lo, hi) => {   // el vértice de la losa más cercano a la orilla (±8 cm), dentro del tramo
          let a = 0, b = V.length; while (a < b) { const m = (a + b) >> 1; if (V[m][e] < x - 0.08) a = m + 1; else b = m; }
          let r = x, bd = 0.08; for (let k = a; k < V.length && V[k][e] <= x + 0.08; k++) { const o = V[k][1 - e]; if (o < lo - 0.3 || o > hi + 0.3) continue; const d = Math.abs(V[k][e] - x); if (d < bd) { bd = d; r = V[k][e]; } }
          return r;
        };
        const segs = [];
        for (const [di, dj] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
          const largo = dj !== 0, nA = largo ? H : W, nB = largo ? W : H;
          for (let A = 0; A < nA; A++) {
            let ini = -1, y = 0, cnt = 0, t = false;
            const cierra = B => {   // el tramo de ini a B (sin B), si mide 0.5 m o más
              if (ini >= 0 && (B - ini) * C >= 0.5) {
                const s0 = (largo ? p0 : q0) + ini * C, s1 = (largo ? p0 : q0) + B * C;
                let fijo = (largo ? q0 : p0) + (A + ((largo ? dj : di) > 0 ? 1 : 0)) * C;
                fijo = largo ? ajusta(VQ, 1, fijo, s0, s1) : ajusta(VP, 0, fijo, s0, s1);
                const a = largo ? mundo(s0, fijo) : mundo(fijo, s0), b = largo ? mundo(s1, fijo) : mundo(fijo, s1), nn = mundo(di, dj), yy = y / cnt;
                segs.push({ t: t ? 'b' : 'p', a: [+a[0].toFixed(3), +yy.toFixed(3), +a[1].toFixed(3)], b: [+b[0].toFixed(3), +yy.toFixed(3), +b[1].toFixed(3)], n: [+nn[0].toFixed(4), +nn[1].toFixed(4)] });
              }
              ini = -1;
            };
            for (let B = 0; B <= nB; B++) {
              let ok = false, k = -1;
              if (B < nB) { const i = largo ? B : A, j = largo ? A : B, i2 = i + di, j2 = j + dj; k = j * W + i; ok = (F[k] & 4) && i2 >= 0 && j2 >= 0 && i2 < W && j2 < H && vacio(j2 * W + i2); }
              if (ok) {
                const tk = frente[comp[k]] || techada(k);
                if (ini >= 0 && tk !== t) cierra(B);   // (de techada a descubierta: otro tramo)
                if (ini < 0) { ini = B; y = 0; cnt = 0; t = tk; }
                y += S[k]; cnt++; continue;
              }
              cierra(B);
            }
            if (tarde()) { yield; tR = performance.now(); }
          }
        }
        porNivel.set(niv, segs);
      }
      // a qué grupo de losas va cada tramo (el de su nivel que lo contiene)
      const porGrupo = new Map(), P = new THREE.Vector3();
      for (const [niv, segs] of porNivel) for (const s of segs) {
        P.set((s.a[0] + s.b[0]) / 2, s.a[1], (s.a[2] + s.b[2]) / 2);
        const cand = grupos.filter(g => g.nivel === niv); let g = cand.find(c => c.caja.clone().expandByScalar(0.5).containsPoint(P)) || cand[0];
        if (!g) continue; let l = porGrupo.get(g.nombre); if (!l) porGrupo.set(g.nombre, l = []); l.push(s);
      }
      return porGrupo;
    }
    // la geometría de los tramos (en el mundo): barandal (metal y vidrio) y pretil (lámina)
    function geoTerrazas(lista) {
      const bar = { rieles: [], postes: [], alto: 0.95 }, pre = [];
      const V = (p, n, k, y) => [p[0] - n[0] * k, p[1] + y, p[2] - n[1] * k];
      for (const s of lista) {
        const L = Math.hypot(s.b[0] - s.a[0], s.b[2] - s.a[2]);
        if (s.t === 'b') {   // a 5 cm de la orilla, hacia la terraza
          bar.rieles.push([V(s.a, s.n, 0.05, 0.95), V(s.b, s.n, 0.05, 0.95)]);
          const np = Math.max(1, Math.ceil(L / 1.2));
          for (let k = 0; k <= np; k++) { const f = k / np, p = [s.a[0] + (s.b[0] - s.a[0]) * f, s.a[1], s.a[2] + (s.b[2] - s.a[2]) * f]; bar.postes.push([V(p, s.n, 0.05, 0), V(p, s.n, 0.05, 0.95)]); }
        } else {   // el pretil: 15 cm de ancho, 45 de alto, al paño de la orilla
          const a0 = V(s.a, s.n, 0, 0), b0 = V(s.b, s.n, 0, 0), a1 = V(s.a, s.n, 0.15, 0), b1 = V(s.b, s.n, 0.15, 0), h = 0.45, up = p => [p[0], p[1] + h, p[2]];
          const q = (a, b, c, d) => pre.push(...a, ...b, ...c, ...a, ...c, ...d);
          q(a0, b0, up(b0), up(a0)); q(b1, a1, up(a1), up(b1)); q(up(a0), up(b0), up(b1), up(a1)); q(a1, a0, up(a0), up(a1)); q(b0, b1, up(b1), up(b0));
        }
      }
      const g = bar.rieles.length ? armaBarandal(bar) : null;
      let gp = null; if (pre.length) { gp = new THREE.BufferGeometry(); gp.setAttribute('position', new THREE.Float32BufferAttribute(pre, 3)); gp.computeVertexNormals(); gp.computeBoundingSphere(); }
      return { met: g && g.met, vid: g && g.vid, pre: gp };
    }
    function calculaTerrazas() {
      if (TER.estado) return; TER.estado = 1;
      const listos = (porGrupo, t0) => {
        let n = 0; for (const [nombre, lista] of porGrupo) { TER.porGrupo.set(nombre, geoTerrazas(lista)); n += lista.length; }
        TER.estado = 2; TER.n = n; TER.ms = Math.round(performance.now() - t0);
        if (on) { barre(); sucio = true; pide(); }
      };
      try {
        const g = JSON.parse(localStorage.getItem(TER_LLAVE) || 'null');
        if (g && g.v === canVersion() && Array.isArray(g.grupos)) { listos(new Map(g.grupos), performance.now()); TER.guardado = true; return; }
      } catch (e) { /* (sin localStorage: se busca) */ }
      const it = buscaTerrazas(), t0 = performance.now();
      const paso = () => {
        let r; try { r = it.next(); } catch (err) { console.warn('render: terrazas', err); TER.estado = 2; return; }
        if (!r.done) { setTimeout(paso, 0); return; }
        if (!r.value) { TER.estado = 0; return; }   // (todavía no carga el Revit)
        try { localStorage.setItem(TER_LLAVE, JSON.stringify({ v: canVersion(), grupos: [...r.value] })); } catch (e) { /* (lleno) */ }
        listos(r.value, t0);
      };
      setTimeout(paso, 0);
    }
    function terrazasDe(grupo) {
      const g = TER.porGrupo.get(grupo.name); if (!g) return null;
      grupo.updateWorldMatrix(true, false);
      const inv = grupo.matrixWorld.clone().invert(), ident = inv.equals(new THREE.Matrix4()), loc = x => (ident ? x : x.clone().applyMatrix4(inv));
      const c = new THREE.Group(); c.name = 'render-terrazas'; c.userData.rHecho = true;
      const pon = (geo, m, sombra) => { if (!geo) return; const o = new THREE.Mesh(loc(geo), m); o.castShadow = sombra; o.receiveShadow = true; o.userData.rHecho = o.userData.rPropio = true; c.add(o); };
      pon(g.met, mat('barandal'), true); pon(g.vid, mat('vidrio'), false); pon(g.pre, mat('lamina'), true);
      return c;
    }

    /* ---------- las fachadas de las naves ----------
       (2026-12-02, Diego, con una foto de Street View de las naves de Calle del Clavel: «la fachada de las naves no tiene esos
       detalles, inclúyeselos, sin los portones ni los grafitis»). Sólo en el render, sobre la cara de afuera de los muros del
       Revit (revit-comercio-walls): zócalo de recinto, pilastras de ladrillo (las de las esquinas, más anchas), cornisa de
       hiladas voladas con dentellones, una ventana alta de acero con su marco de concreto en cada entreeje y, en los testeros
       (las fachadas a Clavel y a Eulalia Guzmán), un frontón por cada nave de la cubierta (de valle a valle), por encima de
       ella, con su cornisa escalonada y su óculo. Cada plano de muro se lee en una cuadrícula de 10 cm: así sólo se pone algo
       donde el muro es macizo (los vanos del proyecto se respetan). Una vez por sesión. */
    const NAV = { geo: undefined };
    const NV = { cel: 0.1, zoc: 1.0, sep: 5.0, pil: 0.65, esq: 0.9, valle: 0.8, grueso: 0.45, pend: Math.tan(16 * Math.PI / 180), pendMax: Math.tan(35 * Math.PI / 180) };
    const CARAS = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
    function geoNaves() {
      const MER = window.ATLAMPA_MERCADO, GEO = window.AtlampaGeo, CEN = GEO && GEO.CEN ? GEO.CEN : [503.6, 402.05];
      if (!MER || !MER.naves) return null;
      const rects = MER.naves.map(n => [n[0] - CEN[0], CEN[1] - n[3], n[2] - CEN[0], CEN[1] - n[1]]);   // [x0, z0, x1, z1]
      const adentro = (x, z) => rects.some(r => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
      const muros = [], techos = [], v = new THREE.Vector3();
      escena.traverse(o => {
        if (!o.isMesh || o.userData.rPropio || !o.parent) return;
        const p = o.parent.name || '', l = /^revit-comercio-walls-/.test(p) ? muros : /^revit-comercio-roofs-/.test(p) ? techos : null;
        if (!l) return;
        o.updateWorldMatrix(true, false);
        const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
        for (let t = 0; t + 2 < n; t += 3) {
          const q = []; for (let j = 0; j < 3; j++) { v.fromBufferAttribute(P, I ? I.getX(t + j) : t + j).applyMatrix4(o.matrixWorld); q.push(v.x, v.y, v.z); }
          l.push(q);
        }
      });
      if (!muros.length) return null;
      const techoEn = (x, z) => {   // la cubierta más alta en (x, z); −1 si no hay
        let h = -1;
        for (const q of techos) {
          const ax = q[0], az = q[2], bx = q[3], bz = q[5], cx = q[6], cz = q[8], d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
          if (Math.abs(d) < 1e-9) continue;
          const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
          if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
          h = Math.max(h, l1 * q[1] + l2 * q[4] + l3 * q[7]);
        }
        return h;
      };
      // 1. las caras de afuera: verticales, a ejes, con la nave detrás y nada delante (a 0.6 m); por plano
      const planos = new Map(), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), N = new THREE.Vector3(), E = new THREE.Vector3();
      for (const q of muros) {
        A.fromArray(q, 0); B.fromArray(q, 3); D.fromArray(q, 6);
        N.subVectors(B, A).cross(E.subVectors(D, A)); const area = N.length() / 2; if (area < 1e-4) continue; N.normalize();
        const nx = Math.abs(N.x) > 0.985 ? Math.sign(N.x) : 0, nz = !nx && Math.abs(N.z) > 0.985 ? Math.sign(N.z) : 0;
        if (!nx && !nz) continue;
        const gx = (A.x + B.x + D.x) / 3, gz = (A.z + B.z + D.z) / 3;
        if (adentro(gx + nx * 0.6, gz + nz * 0.6) || !adentro(gx - nx * 0.6, gz - nz * 0.6)) continue;
        const dd = nx * gx + nz * gz, k = nx + ',' + nz + ',' + Math.round(dd * 10) / 10;
        let pl = planos.get(k); if (!pl) planos.set(k, pl = { nx, nz, dA: 0, area: 0, tris: [] });
        pl.dA += dd * area; pl.area += area;
        pl.tris.push([A, B, D].map(p => [-nz * p.x + nx * p.z, p.y]));   // (s, y): s = T · (x, z), T = (−nz, nx)
      }
      const L = { lad: [], pie: [], con: [], fon: [], vid: [], mar: [] }, cel = NV.cel;
      for (const pl of planos.values()) {
        if (pl.area < 6) continue;
        const { nx, nz } = pl, d = pl.dA / pl.area;
        let s0 = 1e9, s1 = -1e9, yM = 0;
        pl.tris.forEach(t => t.forEach(([s, y]) => { s0 = Math.min(s0, s); s1 = Math.max(s1, s); yM = Math.max(yM, y); }));
        // (donde la cubierta sale más allá del paño —en el testero a Eulalia Guzmán, 25 cm—, su canto se veía sobre el ladrillo:
        // ahí la fachada engruesa hacia afuera, con una piel de ladrillo sobre el muro macizo, y todo lo demás sale con ella)
        let vuelo = 0;
        for (const q of techos) for (let t = 0; t < 9; t += 3) {
          const e = nx * q[t] + nz * q[t + 2] - d, s = -nz * q[t] + nx * q[t + 2];
          if (e > vuelo && e < 1 && s > s0 - 0.5 && s < s1 + 0.5) vuelo = e;
        }
        const kf = vuelo > 0.01 ? vuelo + 0.03 : 0;
        const P = (s, y, k) => [nx * (d + kf) - nz * s + nx * k, y, nz * (d + kf) + nx * s + nz * k];   // (k: hacia afuera)
        const cajaQ = (l, sA, sB, yA0, yA1, yB0, yB1, k0, k1) => {   // caja de s = sA a sB (su alto puede inclinarse)
          if (sB - sA < 1e-3) return;
          const q = [P(sA, yA0, k0), P(sB, yB0, k0), P(sB, yB1, k0), P(sA, yA1, k0), P(sA, yA0, k1), P(sB, yB0, k1), P(sB, yB1, k1), P(sA, yA1, k1)];
          for (const [a, b, c, e] of CARAS) l.push(...q[a], ...q[b], ...q[c], ...q[a], ...q[c], ...q[e]);
        };
        const caja = (l, sA, sB, y0, y1, k0, k1) => { if (y1 - y0 > 1e-3) cajaQ(l, sA, sB, y0, y1, y0, y1, k0, k1); };
        const cara = (l, sA, sB, y0, y1, k) => { const a = P(sA, y0, k), b = P(sB, y0, k), c = P(sB, y1, k), e = P(sA, y1, k); l.push(...a, ...b, ...c, ...a, ...c, ...e); };
        const disco = (l, sc, yc, r, k, n) => { for (let i = 0; i < n; i++) { const a0 = i / n * 2 * Math.PI, a1 = (i + 1) / n * 2 * Math.PI; l.push(...P(sc, yc, k), ...P(sc + r * Math.cos(a0), yc + r * Math.sin(a0), k), ...P(sc + r * Math.cos(a1), yc + r * Math.sin(a1), k)); } };
        // 2. la cuadrícula: qué celdas (s, y) tienen muro
        const nS = Math.round((s1 - s0) / cel), nY = Math.ceil(yM / cel) + 1, cov = new Uint8Array(nS * nY);
        for (const [[ax, ay], [bx, by], [cx, cy]] of pl.tris) {
          const o = Math.sign((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)); if (!o) continue;
          const ed = (x0, y0, x1, y1, px, py) => o * ((x1 - x0) * (py - y0) - (y1 - y0) * (px - x0)) / Math.hypot(x1 - x0, y1 - y0);
          const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - s0) / cel)), i1 = Math.min(nS - 1, Math.floor((Math.max(ax, bx, cx) - s0) / cel));
          const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy) / cel)), j1 = Math.min(nY - 1, Math.floor(Math.max(ay, by, cy) / cel));
          for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
            const px = s0 + (i + 0.5) * cel, py = (j + 0.5) * cel;
            if (ed(ax, ay, bx, by, px, py) > -0.02 && ed(bx, by, cx, cy, px, py) > -0.02 && ed(cx, cy, ax, ay, px, py) > -0.02) cov[i * nY + j] = 1;
          }
        }
        const C = (i, j) => i >= 0 && i < nS && j >= 0 && j < nY && cov[i * nY + j] === 1;
        const top = new Int16Array(nS);
        for (let i = 0; i < nS; i++) { let t = -1; for (let j = nY - 1; j >= 0; j--) if (C(i, j)) { t = j; break; } top[i] = t; }
        const Sx = i => s0 + i * cel, Ix = s => Math.floor((s - s0) / cel + 1e-6), Hc = i => (top[i] + 1) * cel;
        const macizo = (sa, sb, ya, yb) => {
          for (let i = Ix(sa); i <= Ix(sb - 1e-4); i++) for (let j = Math.max(0, Math.floor(ya / cel)); j <= Math.floor((yb - 1e-4) / cel); j++) if (!C(i, j)) return false;
          return true;
        };
        const hMin = (sa, sb) => { let h = 1e9; for (let i = Math.max(0, Ix(sa)); i <= Math.min(nS - 1, Ix(sb - 1e-4)); i++) h = Math.min(h, Hc(i)); return h; };
        if (kf) {   // la piel: el muro macizo en rectángulos (columnas seguidas con los mismos tramos de muro)
          const tramosEn = i => { const r = []; for (let j = 0; j < nY;) { if (!C(i, j)) { j++; continue; } let m = j; while (m + 1 < nY && C(i, m + 1)) m++; r.push(j, m); j = m + 1; } return r.join(','); };
          for (let i = 0; i < nS;) {
            const t = tramosEn(i); let m = i; while (m + 1 < nS && tramosEn(m + 1) === t) m++;
            const r = t ? t.split(',').map(Number) : [];
            for (let q = 0; q < r.length; q += 2) caja(L.lad, Sx(i), Sx(m + 1), r[q] * cel, (r[q + 1] + 1) * cel, -kf, 0);
            i = m + 1;
          }
        }
        // 3. el zócalo de recinto (con su remate de concreto), donde el muro llega al piso
        for (let i = 0; i < nS;) {
          if (!(C(i, 1) && C(i, 5) && C(i, 9))) { i++; continue; }
          let k = i; while (k + 1 < nS && C(k + 1, 1) && C(k + 1, 5) && C(k + 1, 9)) k++;
          caja(L.pie, Sx(i), Sx(k + 1), -0.02, NV.zoc, 0, 0.05); caja(L.con, Sx(i), Sx(k + 1), NV.zoc, NV.zoc + 0.06, 0, 0.08);
          i = k + 1;
        }
        // 4. por tramo de muro (columnas seguidas con 3 m o más de muro: sobre los vanos hay dintel)
        for (let i = 0; i < nS;) {
          if (top[i] < 30) { i++; continue; }
          let k = i; while (k + 1 < nS && top[k + 1] >= 30) k++;
          const sa = Sx(i), sb = Sx(k + 1); i = k + 1;
          if (sb - sa < 1.5) continue;
          // los frontones: en los testeros (perpendiculares a las cumbreras, que corren a lo largo de z), de valle a valle
          const bahias = [];
          if (nz && sb - sa >= 12 && techos.length) {
            const perf = [];
            for (let s = sa + 0.25; s < sb - 0.2; s += 0.5) { const q = P(s, 0, -1.2); perf.push([s, techoEn(q[0], q[2])]); }
            if (perf.filter(p => p[1] > 0).length > perf.length * 0.7) {
              let cortes = [];
              for (let j = 2; j < perf.length - 2; j++) {
                const h = perf[j][1];
                if (h > 0 && h <= perf[j - 1][1] && h <= perf[j + 1][1] && h < perf[j - 2][1] - 0.04 && h < perf[j + 2][1] - 0.04) cortes.push(perf[j][0]);
              }
              const junta = []; cortes.forEach(s => { if (junta.length && s - junta[junta.length - 1][1] < 2) junta[junta.length - 1][1] = s; else junta.push([s, s]); });
              cortes = [sa, ...junta.map(([a, b]) => (a + b) / 2).filter(s => s - sa > 6 && sb - s > 6), sb];
              for (let j = 0; j + 1 < cortes.length; j++) {
                const b0 = cortes[j], b1 = cortes[j + 1], sm = (b0 + b1) / 2, hw = (b1 - b0) / 2, ht = hMin(b0, b1);
                const enB = perf.filter(p => p[0] >= b0 && p[0] <= b1 && p[1] > 0); if (!enB.length) continue;
                const orilla = Math.max(...enB.filter(p => hw - Math.abs(p[0] - sm) < 1.5).map(p => p[1]), 0);
                const ye = Math.max(ht, orilla + 0.35);
                let kp = NV.pend; enB.forEach(p => { const dx = hw - Math.abs(p[0] - sm); if (dx > 0.5) kp = Math.max(kp, (p[1] + 0.45 - ye) / dx); });
                kp = Math.min(kp, NV.pendMax);
                bahias.push({ b0, b1, sm, hw, ht, ye, k: kp, apex: ye + kp * hw });
              }
            }
          }
          const bahiaEn = s => bahias.find(b => s >= b.b0 - 1e-6 && s <= b.b1 + 1e-6);
          // las pilastras: en los extremos (de esquina), en los valles y, entre ellas, a cada ~5 m
          const fijas = [sa, ...bahias.slice(1).map(b => b.b0), sb], pil = [];
          for (let j = 0; j + 1 < fijas.length; j++) {
            const a = fijas[j], b = fijas[j + 1], nb = Math.max(1, Math.round((b - a) / NV.sep));
            for (let m = 0; m <= nb; m++) {
              if (m === nb && j + 2 < fijas.length) continue;   // (el valle lo pone el tramo siguiente)
              const s = a + (b - a) * m / nb, extremo = (j === 0 && m === 0) || (j + 2 === fijas.length && m === nb), valle = !extremo && m === 0;
              const w = extremo ? NV.esq : valle ? NV.valle : NV.pil, c0 = extremo ? (m === 0 ? s + w / 2 : s - w / 2) : s;
              pil.push({ c: c0, w, fija: extremo || valle });
            }
          }
          // (y en los muros con vanos —el de la nave norte a Sabino—, una en cada machón entre vano y vano)
          const lleno = j => { for (let y = 0; y <= top[j]; y++) if (!C(j, y)) return false; return top[j] >= 30; };
          for (let j = Ix(sa); j <= Ix(sb - 1e-4);) {
            if (!lleno(j)) { j++; continue; }
            let m = j; while (m + 1 <= Ix(sb - 1e-4) && lleno(m + 1)) m++;
            const ra = Sx(j), rb = Sx(m + 1), rw = rb - ra; j = m + 1;
            if (rw >= 0.45 && rw <= 3 && rb - ra < sb - sa - 0.5) pil.push({ c: (ra + rb) / 2, w: Math.min(NV.pil, rw - 0.06), fija: false, machon: true });
          }
          const pilOk = [];
          const orden = p => (p.fija ? 0 : p.machon ? 1 : 2);
          pil.sort((x, y) => orden(x) - orden(y)).forEach(p => {
            for (const dsh of p.machon ? [0] : [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
              const c = p.c + dsh, hp = hMin(c - p.w / 2, c + p.w / 2);
              if (c - p.w / 2 < sa - 1e-6 || c + p.w / 2 > sb + 1e-6) continue;
              if (!p.fija && pilOk.some(q => Math.abs(q.c - c) < (q.w + p.w) / 2 + (p.machon ? 0.4 : 1.4))) continue;
              if (hp > 3 && macizo(c - p.w / 2, c + p.w / 2, 0.05, hp - 0.05)) { pilOk.push({ c, w: p.w, fija: p.fija, h: hp }); return; }
            }
          });
          pilOk.forEach(p => {
            const b = bahiaEn(p.c), sube = p.fija && b && b.ye > p.h - 0.01;   // (las de esquina y de valle suben al arranque del frontón)
            const hp = sube ? b.ye + 0.55 : p.h - 0.62, sal = p.fija ? 0.15 : 0.12;
            caja(L.lad, p.c - p.w / 2, p.c + p.w / 2, NV.zoc + 0.06, hp, sube ? -NV.grueso : 0, sal);
            caja(L.pie, p.c - p.w / 2 - 0.05, p.c + p.w / 2 + 0.05, -0.02, NV.zoc, 0, sal + 0.05);
            caja(L.con, p.c - p.w / 2 - 0.05, p.c + p.w / 2 + 0.05, NV.zoc, NV.zoc + 0.08, 0, sal + 0.08);
            if (sube) caja(L.con, p.c - p.w / 2 - 0.08, p.c + p.w / 2 + 0.08, hp, hp + 0.16, -NV.grueso - 0.08, sal + 0.08);
          });
          // la cornisa (hiladas voladas, dentellones y remate) a lo alto del muro; en los frontones que arrancan más arriba,
          // ahí va la cornisa y al remate del muro, una imposta
          const cornisa = (a, b, H, ea, eb) => {
            caja(L.lad, a, b, H - 0.62, H - 0.5, 0, 0.05);
            for (let s = a + 0.17; s < b - 0.1; s += 0.33) caja(L.lad, s - 0.065, s + 0.065, H - 0.5, H - 0.34, 0, 0.1);
            caja(L.lad, a - ea * 0.15, b + eb * 0.15, H - 0.34, H - 0.2, 0, 0.15);
            caja(L.lad, a - ea * 0.21, b + eb * 0.21, H - 0.2, H - 0.08, 0, 0.21);
            caja(L.con, a - ea * 0.26, b + eb * 0.26, H - 0.08, H + 0.04, -NV.grueso - 0.05, 0.26);
          };
          const imposta = (a, b, H) => { caja(L.lad, a, b, H - 0.3, H - 0.18, 0, 0.06); caja(L.lad, a, b, H - 0.18, H - 0.04, 0, 0.11); };
          for (let j = Ix(sa); j < Ix(sb - 1e-4) + 1;) {
            const H = Hc(j); let m = j; while (m + 1 <= Ix(sb - 1e-4) && Math.abs(Hc(m + 1) - H) < 0.15) m++;
            const a = Sx(j), b = Sx(m + 1); j = m + 1;
            if (H < 3) continue;
            // (partido por bahías: en las que el frontón arranca arriba del muro, imposta)
            const cortesB = [a, ...bahias.map(x => x.b0).filter(s => s > a && s < b), ...bahias.map(x => x.b1).filter(s => s > a && s < b), b].sort((x, y) => x - y);
            for (let q = 0; q + 1 < cortesB.length; q++) {
              const qa = cortesB[q], qb = cortesB[q + 1], bh = bahiaEn((qa + qb) / 2);
              if (qb - qa < 0.05) continue;
              if (bh && bh.ye > H + 0.3) imposta(qa, qb, H);
              else cornisa(qa, qb, H, Math.abs(qa - sa) < 0.05 ? 1 : 0, Math.abs(qb - sb) < 0.05 ? 1 : 0);
            }
          }
          // los frontones: el muro que sube (de ladrillo, del grueso del muro), su cornisa al arranque, la escalonada de los
          // faldones con dentellones y el óculo
          bahias.forEach(b => {
            const ptsF = [[b.b0, b.ht], [b.b1, b.ht], [b.b1, b.ye], [b.sm, b.apex], [b.b0, b.ye]];
            const f0 = ptsF.map(([s, y]) => P(s, y, 0)), f1 = ptsF.map(([s, y]) => P(s, y, -NV.grueso));
            for (let t = 1; t + 1 < f0.length; t++) { L.lad.push(...f0[0], ...f0[t], ...f0[t + 1], ...f1[0], ...f1[t + 1], ...f1[t]); }
            for (let t = 1; t < f0.length; t++) { const u = (t + 1) % f0.length; L.lad.push(...f0[t], ...f1[t], ...f1[u], ...f0[t], ...f1[u], ...f0[u]); }
            if (b.ye > b.ht + 0.3) cornisa(b.b0, b.b1, b.ye, 0, 0);
            const yT = s => b.ye + b.k * (b.hw - Math.abs(s - b.sm));
            [[b.b0 - 0.12, b.sm], [b.sm, b.b1 + 0.12]].forEach(([a, c]) => {
              cajaQ(L.lad, a, c, yT(a) - 0.26, yT(a) + 0.06, yT(c) - 0.26, yT(c) + 0.06, 0, 0.14);
              cajaQ(L.con, a, c, yT(a) + 0.06, yT(a) + 0.13, yT(c) + 0.06, yT(c) + 0.13, -NV.grueso - 0.05, 0.19);
            });
            for (let s = b.b0 + 0.6; s < b.sm - 0.3; s += 0.32) [s, 2 * b.sm - s].forEach(x => caja(L.lad, x - 0.06, x + 0.06, yT(x) - 0.43, yT(x) - 0.26, 0, 0.09));
            // el óculo: en el frontón si cabe; si no, en el muro que sube
            const alto = b.apex - b.ye, r = Math.min(0.7, Math.max(0.45, alto * 0.26));
            const yo = alto >= 1.6 ? b.ye + alto * 0.4 : b.ye - b.ht >= 1.8 ? (b.ht + b.ye) / 2 : null;
            if (yo != null && yT(b.sm + r + 0.16) - 0.45 > yo + r + 0.16) {
              const n = 32, ra = r + 0.16;
              for (let t = 0; t < n; t++) {
                const a0 = t / n * 2 * Math.PI, a1 = (t + 1) / n * 2 * Math.PI, c0 = Math.cos(a0), z0 = Math.sin(a0), c1 = Math.cos(a1), z1 = Math.sin(a1);
                const p = (rr, cc, ss, k) => P(b.sm + rr * cc, yo + rr * ss, k);
                L.con.push(...p(r, c0, z0, 0.09), ...p(ra, c0, z0, 0.09), ...p(ra, c1, z1, 0.09), ...p(r, c0, z0, 0.09), ...p(ra, c1, z1, 0.09), ...p(r, c1, z1, 0.09));
                L.con.push(...p(ra, c0, z0, 0), ...p(ra, c1, z1, 0), ...p(ra, c1, z1, 0.09), ...p(ra, c0, z0, 0), ...p(ra, c1, z1, 0.09), ...p(ra, c0, z0, 0.09));
                L.con.push(...p(r, c0, z0, 0), ...p(r, c0, z0, 0.09), ...p(r, c1, z1, 0.09), ...p(r, c0, z0, 0), ...p(r, c1, z1, 0.09), ...p(r, c1, z1, 0));
              }
              disco(L.fon, b.sm, yo, r, 0.012, n); disco(L.vid, b.sm, yo, r, 0.035, n);
              caja(L.mar, b.sm - 0.025, b.sm + 0.025, yo - r, yo + r, 0.015, 0.05); caja(L.mar, b.sm - r, b.sm + r, yo - 0.025, yo + 0.025, 0.015, 0.05);
              [-0.5, 0.5].forEach(f => { const w = r * Math.sqrt(1 - f * f); caja(L.mar, b.sm - w, b.sm + w, yo + f * r - 0.02, yo + f * r + 0.02, 0.015, 0.045); });
            }
          });
          // 5. las ventanas altas, de acero, con su marco, dintel y repisón de concreto (2026-12-02, Diego: «no son tantas: de
          // frente sólo tiene dos y por los lados muchas menos»): en los testeros, dos por frontón; en los costados, una cada
          // tercer entreeje
          pilOk.sort((x, y) => x.c - y.c);
          const ventana = (c, ww) => {
            const H = hMin(c - ww / 2, c + ww / 2), y1 = H - 1.0, y0 = Math.max(1.9, y1 - 2.1);
            if (y1 - y0 < 1.2 || !macizo(c - ww / 2 - 0.35, c + ww / 2 + 0.35, y0 - 0.3, y1 + 0.35)) return false;
            const e = ww / 2;
            caja(L.con, c - e - 0.2, c + e + 0.2, y1, y1 + 0.22, 0, 0.07);
            caja(L.con, c - e - 0.2, c - e, y0, y1, 0, 0.07); caja(L.con, c + e, c + e + 0.2, y0, y1, 0, 0.07);
            caja(L.con, c - e - 0.3, c + e + 0.3, y0 - 0.14, y0, 0, 0.14);
            cara(L.fon, c - e, c + e, y0, y1, 0.012); cara(L.vid, c - e, c + e, y0, y1, 0.035);
            caja(L.mar, c - e, c + e, y1 - 0.05, y1, 0.012, 0.05); caja(L.mar, c - e, c + e, y0, y0 + 0.05, 0.012, 0.05);
            caja(L.mar, c - e, c - e + 0.05, y0 + 0.05, y1 - 0.05, 0.012, 0.05); caja(L.mar, c + e - 0.05, c + e, y0 + 0.05, y1 - 0.05, 0.012, 0.05);
            const nv = Math.max(2, Math.round(ww / 0.42)), nh = Math.max(2, Math.round((y1 - y0) / 0.4));
            for (let t = 1; t < nv; t++) { const s = c - e + t * ww / nv; caja(L.mar, s - 0.015, s + 0.015, y0 + 0.05, y1 - 0.05, 0.015, 0.045); }
            for (let t = 1; t < nh; t++) { const y = y0 + t * (y1 - y0) / nh; caja(L.mar, c - e + 0.05, c + e - 0.05, y - 0.015, y + 0.015, 0.015, 0.045); }
            return true;
          };
          if (bahias.length) bahias.forEach(b => {   // (en los dos entreejes junto al centro del frontón, uno de cada lado)
            const ent = [];
            for (let j = 0; j + 1 < pilOk.length; j++) {
              const a = pilOk[j].c + pilOk[j].w / 2, c = pilOk[j + 1].c - pilOk[j + 1].w / 2, m = (a + c) / 2;
              if (m > b.b0 && m < b.b1) ent.push({ a, c, m });
            }
            [-1, 1].forEach(sg => {
              const lado = ent.filter(e => sg * (e.m - b.sm) > 0.5).sort((x, y) => Math.abs(x.m - b.sm) - Math.abs(y.m - b.sm));
              for (const e of lado) { const ww = Math.min(2.2, e.c - e.a - 1.6); if (ww >= 1.0 && ventana(e.m, ww)) break; }
            });
          });
          else for (let j = 1; j + 1 < pilOk.length; j += 3) {
            const a = pilOk[j].c + pilOk[j].w / 2, b = pilOk[j + 1].c - pilOk[j + 1].w / 2, ww = Math.min(2.4, b - a - 1.6);
            if (ww >= 1.0) ventana((a + b) / 2, ww);
          }
        }
      }
      const hazGeo = p => { if (!p.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g; };
      const out = {}; Object.keys(L).forEach(k => { out[k] = hazGeo(L[k]); });
      out.n = Object.values(L).reduce((t, p) => t + p.length / 9, 0);
      return out;
    }
    function navesDe(grupo) {
      if (NAV.geo === undefined) { try { NAV.geo = geoNaves(); } catch (err) { console.warn('render: naves', err); NAV.geo = null; } }
      const g = NAV.geo; if (!g) return null;
      grupo.updateWorldMatrix(true, false);
      const inv = grupo.matrixWorld.clone().invert(), ident = inv.equals(new THREE.Matrix4()), loc = x => (ident ? x : x.clone().applyMatrix4(inv));
      const c = new THREE.Group(); c.name = 'render-naves'; c.userData.rHecho = true;
      const pon = (geo, m, sombra) => { if (!geo) return; const o = new THREE.Mesh(loc(geo), m); o.castShadow = sombra; o.receiveShadow = true; o.userData.rHecho = o.userData.rPropio = true; c.add(o); };
      pon(g.lad, mat('ladrillo'), true); pon(g.pie, mat('recinto'), true); pon(g.con, mat('concreto'), true);
      pon(g.fon, mat('acero', { color: '#1d2023', rough: 0.95, metal: 0 }), false); pon(g.vid, mat('vidrio'), false); pon(g.mar, mat('marco'), true);
      return c;
    }

    function barre() {
      let n0 = 0;
      if (CAN.estado === 0) calculaCanceles();
      if (TER.estado === 0 && CAN.estado === 2) calculaTerrazas();   // (una búsqueda a la vez)
      escena.traverse(o => {
        if (o === cielo || o.userData.rHecho) return;
        if (CAN.estado === 2 && !o.userData.rCancel && /^revit-vivienda-walls-/.test(o.name || '')) {
          const c = cancelesDe(o); if (c) { o.add(c); o.userData.rCancel = c; guardados.push(o); n0++; }
        }
        if (!o.userData.rNaves && /^revit-comercio-walls-/.test(o.name || '')) {
          const c = navesDe(o); if (c) { o.add(c); o.userData.rNaves = c; guardados.push(o); n0++; }
        }
        if (TER.estado === 2 && !o.userData.rTerraza && /^revit-vivienda-floors-/.test(o.name || '')) {
          const c = terrazasDe(o); if (c) { o.add(c); o.userData.rTerraza = c; guardados.push(o); n0++; }
        }
        if (o.isLineSegments || o.isLine || o.isPoints) {
          const n = (o.material && o.material.userData && o.material.userData.nombre) || '';
          o.userData.rHecho = true;
          // (las líneas extra del aro son su barandal: en el render va en 3D, junto a ellas)
          if (o.userData.exceso && o.material && o.material.userData && o.material.userData.papel === 'aro' && o.parent && (o.parent.name === 'aro' || o.parent.name === 'cinta')) {
            const b = barandalAro(o.parent.name); if (b) { o.parent.add(b); o.userData.rBarandal = b; }
          }
          if (!LINEA_QUEDA.test(n)) { o.userData.rMat = o.material; o.material = SIN_LINEA; guardados.push(o); n0++; }
          return;
        }
        if (!o.isMesh) return;
        const k = clase(o); o.userData.rHecho = true;
        if (k == null) return;
        o.userData.rVis = o.visible; o.userData.rMat = o.material; o.userData.rSombra = [o.castShadow, o.receiveShadow];
        guardados.push(o); n0++;
        if (k === 'ocultar') { o.visible = false; return; }
        if (k[0] === 'persona') {   // (la figura recibe sombra de los edificios; la suya va aparte, en el piso)
          o.material = matPersona(o); o.castShadow = false; o.receiveShadow = true;
          if (o.parent) { const s = sombraPersona(o); o.parent.add(s); o.userData.rSombraP = s; }
          return;
        }
        prepara(o, k[0]);
        if (k[0] === 'arbol') {
          o.userData.rGeo = o.geometry; o.userData.rDepth = o.customDepthMaterial;
          o.geometry = geoArbol(o.geometry, o.userData.veg === 'arbusto'); o.customDepthMaterial = depthArbol();
        }
        if (k[0] === 'cimbra' && o.parent && /^revit-industria-walls-/.test(o.parent.name || '')) {   // (sus caras de adentro, amarillas)
          const pr = parteIndustria(o);
          if (pr) {
            o.userData.rGeo = o.geometry; o.geometry = pr.ext;
            const mi = new THREE.Mesh(pr.int, mat('amarillo')); mi.castShadow = mi.receiveShadow = true; mi.userData.rHecho = mi.userData.rPropio = true;
            o.add(mi); o.userData.rInt = mi;
          }
        }
        o.material = mat(k[0], k[1]);
        const piso = /^(asfalto|adoquin|plaza|banqueta|pasto|tierra|agua|humedal)$/.test(k[0]);
        o.castShadow = !piso && k[0] !== 'auto' && k[0] !== 'vidrio'; o.receiveShadow = true;
      });
      return n0;
    }
    function regresa() {
      guardados.splice(0).forEach(o => {
        if (o.userData.rMat) o.material = o.userData.rMat;
        if (o.userData.rSombra) { o.castShadow = o.userData.rSombra[0]; o.receiveShadow = o.userData.rSombra[1]; }
        if (o.userData.rVis !== undefined) o.visible = o.userData.rVis;
        if (o.userData.rGeo) { o.geometry = o.userData.rGeo; o.customDepthMaterial = o.userData.rDepth; }
        if (o.userData.rSombraP) { const s = o.userData.rSombraP; if (s.parent) s.parent.remove(s); s.material.dispose(); delete o.userData.rSombraP; }
        if (o.userData.rBarandal) { const b = o.userData.rBarandal; if (b.parent) b.parent.remove(b); delete o.userData.rBarandal; }
        if (o.userData.rCancel) { o.remove(o.userData.rCancel); delete o.userData.rCancel; }
        if (o.userData.rTerraza) { o.remove(o.userData.rTerraza); delete o.userData.rTerraza; }
        if (o.userData.rNaves) { o.remove(o.userData.rNaves); delete o.userData.rNaves; }
        if (o.userData.rInt) { o.remove(o.userData.rInt); delete o.userData.rInt; }
        delete o.userData.rMat; delete o.userData.rSombra; delete o.userData.rVis; delete o.userData.rHecho; delete o.userData.rGeo; delete o.userData.rDepth;
      });
      escena.traverse(o => { delete o.userData.rHecho; });
    }

    /* ---------- el cielo, la luz y la neblina ---------- */
    const dirSol = new THREE.Vector3(...AJUSTE.sol.dir).normalize();
    function hazCielo(col) {
      col = col || AJUSTE.cielo;
      const g = new THREE.SphereGeometry(4500, 48, 24);
      const m = new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
        uniforms: { uCenit: { value: new THREE.Color(col.cenit) }, uHorizonte: { value: new THREE.Color(col.horizonte) }, uSuelo: { value: new THREE.Color(col.suelo) }, uSol: { value: dirSol } },
        vertexShader: 'varying vec3 vD; void main() { vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 uCenit; uniform vec3 uHorizonte; uniform vec3 uSuelo; uniform vec3 uSol; varying vec3 vD;
          void main() {
            vec3 d = normalize(vD); float y = d.y;
            vec3 c = y > 0.0 ? mix(uHorizonte, uCenit, pow(y, 0.55)) : mix(uHorizonte, uSuelo, pow(-y, 0.4));
            float s = max(dot(d, normalize(uSol)), 0.0);
            c += vec3(1.0, 0.92, 0.8) * (pow(s, 900.0) * 18.0 + pow(s, 24.0) * 0.18);
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`
      });
      const o = new THREE.Mesh(g, m); o.renderOrder = -1e6; o.frustumCulled = false; o.name = 'render-cielo';
      return o;
    }
    function hazFondo() {   // el degradado del fondo (sRGB: el visor no le aplica el tono)
      const c = lienzo(4, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); AJUSTE.fondo.forEach((col, i) => g.addColorStop(i / (AJUSTE.fondo.length - 1), col)); x.fillStyle = g; x.fillRect(0, 0, w, h); });
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
    }
    let ENV_VIV = null;   // el cielo azul que refleja la lámina de vivienda (ver AJUSTE.cieloViv)
    const envViv = () => ENV_VIV || (ENV_VIV = hazAmbiente(AJUSTE.cieloViv));
    function ponCieloViv(col) {   // (para afinarlo desde la consola: renderAjuste().ponCieloViv({ horizonte: '#…' }))
      Object.assign(AJUSTE.cieloViv, col || {}); if (ENV_VIV) ENV_VIV.dispose(); ENV_VIV = null;
      if (MATS.lamina) MATS.lamina.envMap = envViv();
      pide();
    }
    function hazAmbiente(col) {   // el cielo (con un suelo) como luz ambiental
      const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), c = hazCielo(col || AJUSTE.luzCielo);
      c.material.depthTest = true; s.add(c);
      const tm = renderer.toneMapping; renderer.toneMapping = THREE.NoToneMapping;
      const rt = pm.fromScene(s, 0.02, 1, 6000);
      renderer.toneMapping = tm; pm.dispose(); c.geometry.dispose(); c.material.dispose();
      return rt.texture;
    }
    /* ---------- Resolución 85 % nítida (2026-12-01, fluidez) ----------
       Medido en la Vega 10: el cuadro del render es sobre todo sombreado por pixel. La escena se pinta en un búfer al
       AJUSTE.escala de los pixeles (con su antialias de 4 muestras, en lineal y sin tono) y se pasa a la pantalla con un
       afilado adaptativo al contraste (como el CAS de AMD): siempre igual, quieta o moviéndose, así que no se nota un cambio.
       El tono (ACES) y el fondo (que no lleva tono) se ponen en ese último paso. */
    const ESCALA = { rt: null, mat: null, esc: null, cam: null, orig: null, tam: null };
    function pintaEscalado(s, c) {
      const E = ESCALA;
      if (!E.mat) {
        E.tam = new THREE.Vector2();
        E.mat = new THREE.ShaderMaterial({
          uniforms: { tE: { value: null }, tF: { value: null }, uTx: { value: new THREE.Vector2() }, uAf: { value: AJUSTE.afilado } },
          vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
          fragmentShader: `uniform sampler2D tE; uniform sampler2D tF; uniform vec2 uTx; uniform float uAf; varying vec2 vUv;
            vec3 tm(vec4 t) { return t.a > 1e-4 ? toneMapping(t.rgb / t.a) : vec3(0.0); }
            void main() {
              vec4 c0 = texture2D(tE, vUv);
              vec3 c = tm(c0), a = tm(texture2D(tE, vUv - vec2(0.0, uTx.y))), b = tm(texture2D(tE, vUv - vec2(uTx.x, 0.0))),
                   d = tm(texture2D(tE, vUv + vec2(uTx.x, 0.0))), e = tm(texture2D(tE, vUv + vec2(0.0, uTx.y)));
              vec3 mn = min(min(min(a, b), min(c, d)), e), mx = max(max(max(a, b), max(c, d)), e);
              vec3 amp = sqrt(clamp(min(mn, 2.0 - mx) / max(mx, vec3(1e-4)), 0.0, 1.0));
              vec3 w = amp * (-1.0 / mix(8.0, 5.0, uAf));
              vec3 r = clamp((c + (a + b + d + e) * w) / (1.0 + 4.0 * w), 0.0, 1.0);
              vec3 f = texture2D(tF, vec2(0.5, vUv.y)).rgb;   // (el fondo, sin tono)
              gl_FragColor = linearToOutputTexel(vec4(mix(f, r, clamp(c0.a, 0.0, 1.0)), 1.0));
            }`,
          depthTest: false, depthWrite: false, toneMapped: true
        });
        E.esc = new THREE.Scene(); E.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
        const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), E.mat); q.frustumCulled = false; E.esc.add(q);
      }
      renderer.getDrawingBufferSize(E.tam);
      const w = Math.max(1, Math.round(E.tam.x * AJUSTE.escala)), h = Math.max(1, Math.round(E.tam.y * AJUSTE.escala));
      if (!E.rt || E.rt.width !== w || E.rt.height !== h) {
        if (E.rt) E.rt.dispose();
        const tipo = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float') ? THREE.HalfFloatType : THREE.UnsignedByteType;
        E.rt = new THREE.WebGLRenderTarget(w, h, { type: tipo, samples: 4, depthBuffer: true });
      }
      const bg = s.background, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
      s.background = null; renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(E.rt); renderer.clear(); pintaConPrepase(s, c);
      renderer.setRenderTarget(null); s.background = bg; renderer.setClearColor(cc, ca);
      E.mat.uniforms.tE.value = E.rt.texture; E.mat.uniforms.tF.value = fondo; E.mat.uniforms.uTx.value.set(1 / w, 1 / h); E.mat.uniforms.uAf.value = AJUSTE.afilado;
      E.orig.call(renderer, E.esc, E.cam);
    }
    function ponEscala(si) {
      const E = ESCALA;
      if (si && !E.orig) {
        E.orig = renderer.render;
        renderer.render = function (s, c) {
          // (sólo la escena del visor, a la pantalla; los pases propios —sombra, oclusión— pasan tal cual)
          if (!on || s !== escena || renderer.getRenderTarget() !== null) return E.orig.call(this, s, c);
          if (AJUSTE.escala < 1) pintaEscalado(s, c); else pintaConPrepase(s, c);
        };
      } else if (!si && E.orig) { renderer.render = E.orig; E.orig = null; if (E.rt) { E.rt.dispose(); E.rt = null; } }
    }

    /* ---------- Prepase de profundidad (2026-12-01, fluidez; sin cambio en la imagen) ----------
       Medido en la Vega 10: en la vista media cada pixel se sombreaba 4.4 veces (lo de atrás —interiores, losas, el
       suelo bajo los edificios— se pinta completo y luego lo tapa lo de enfrente; three ordena primero por material y
       sólo después por distancia). Con un pase previo que sólo escribe la profundidad de lo opaco, el sombreado pesado
       (sol, sombras, reflejos, relieve) corre ~1 vez por pixel: de cerca el cuadro baja ~50 % y en la vista media ~30 %,
       a cambio de ~2 ms de vértices. El prepase usa la misma posición que el material y queda un poco detrás
       (polygonOffset +1), así que la imagen sale igual: lo transparente, las hojas, la gente y las líneas no entran (se
       pintan igual que antes, contra la profundidad ya puesta). El mapa de sombras no se toca en el prepase. */
    const PRE = new Map(), PRE_CAMBIA = [], PRE_FUERA = [];
    function matPre(m) {   // (uno por lado y desfase: el del material más uno)
      const f = m.polygonOffset ? m.polygonOffsetFactor : 0, u = m.polygonOffset ? m.polygonOffsetUnits : 0, k = m.side + '|' + f + '|' + u;
      let p = PRE.get(k);
      if (!p) { p = new THREE.MeshBasicMaterial({ colorWrite: false, side: m.side, fog: false, polygonOffset: true, polygonOffsetFactor: f + 1, polygonOffsetUnits: u + 1 }); PRE.set(k, p); }
      return p;
    }
    function prepase(s, c) {
      const cambia = PRE_CAMBIA, fuera = PRE_FUERA; cambia.length = 0; fuera.length = 0;
      s.traverseVisible(o => {
        if (o.isMesh) {
          const m = o.material;
          if (m && !Array.isArray(m) && m.userData.rPre && !m.transparent && m.depthWrite && m.depthTest && m.colorWrite && !o.userData.persona &&
            (!AJUSTE.prepaseFiltro || (m.userData.rOcl && !o.isInstancedMesh))) { cambia.push(o, m); o.material = matPre(m); }
          else fuera.push(o);
        } else if (o.isLine || o.isPoints || o.isSprite) fuera.push(o);
      });
      for (let i = 0; i < fuera.length; i++) fuera[i].visible = false;
      const bg = s.background, nu = renderer.shadowMap.needsUpdate;
      s.background = null; renderer.shadowMap.needsUpdate = false;
      try { E_orig(s, c); } finally {
        s.background = bg; renderer.shadowMap.needsUpdate = nu;
        for (let i = 0; i < fuera.length; i++) fuera[i].visible = true;
        for (let i = 0; i < cambia.length; i += 2) cambia[i].material = cambia[i + 1];
        cambia.length = 0; fuera.length = 0;
      }
    }
    const E_orig = (s, c) => ESCALA.orig.call(renderer, s, c);
    function pintaConPrepase(s, c) {   // (al destino que esté puesto)
      if (!AJUSTE.prepase) return E_orig(s, c);
      prepase(s, c);
      // (el prepase ya puso al día las matrices de la escena: ~1.6 ms que no se repiten)
      const ac = renderer.autoClear, mw = s.matrixWorldAutoUpdate; renderer.autoClear = false; s.matrixWorldAutoUpdate = false;
      try { E_orig(s, c); } finally { renderer.autoClear = ac; s.matrixWorldAutoUpdate = mw; }
    }

    /* La luz del cielo de lo rugoso (2026-12-01, fluidez): la IBL costaba ~17 % del cuadro y en lo mate sólo da la luz
       difusa del cielo, que es casi un hemisferio (arriba el cenit con algo de horizonte, abajo el suelo). La misma luz con
       una HemisphereLight; su fuerza = π × ambiente (lo que suma la IBL en three) × AJUSTE.hemiK (calibrado en pantalla). */
    function hazHemi() {
      // (calibrado contra la IBL, leyendo el cuadro: cenit 45 % y suelo 65 % con el horizonte, hemiK 1.45 → 99–100 %)
      const L = AJUSTE.luzCielo, c = new THREE.Color(L.horizonte).lerp(new THREE.Color(L.cenit), 0.45), s = new THREE.Color(L.horizonte).lerp(new THREE.Color(L.suelo), 0.65);
      const h = new THREE.HemisphereLight(c, s, Math.PI * AJUSTE.ambiente * AJUSTE.hemiK); h.name = 'render-luz-cielo'; return h;
    }
    function hazSol() {
      const l = new THREE.DirectionalLight(AJUSTE.sol.color, AJUSTE.sol.fuerza), S = AJUSTE.sol.caja;
      l.position.copy(dirSol).multiplyScalar(400); l.target.position.set(0, 0, 0);
      l.castShadow = true; l.shadow.mapSize.set(Math.min(AJUSTE.sol.mapa, renderer.capabilities.maxTextureSize), Math.min(AJUSTE.sol.mapa, renderer.capabilities.maxTextureSize));
      Object.assign(l.shadow.camera, { left: -S, right: S, top: S, bottom: -S, near: 10, far: 900 });
      l.shadow.camera.updateProjectionMatrix(); l.shadow.bias = -0.0004; l.shadow.normalBias = 0.04; l.name = 'render-sol';
      return l;
    }

    /* ---------- Oclusión ambiental (sólo en el cuadro quieto) ----------
       Al detenerse la cámara: un pase con la normal y la profundidad (a media resolución), la oclusión de cada pixel
       (16 muestras en su hemisferio, AJUSTE.oa.radio en metros) y se multiplica sobre el cuadro ya pintado, con un
       desenfoque de 4 × 4. Mientras la cámara está quieta se reusa; al moverla se quita y se vuelve a calcular al parar. */
    const OA = { rtN: null, rtA: null, matN: null, matA: null, matC: null, quad: null, camQ: null, escQ: null, listo: false, pend: false, t0: 0 };
    function preparaOA(w, h) {
      const flotante = renderer.extensions.has('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType;
      if (!OA.rtN || OA.rtN.width !== w || OA.rtN.height !== h) {
        if (OA.rtN) { OA.rtN.dispose(); OA.rtA.dispose(); }
        OA.rtN = new THREE.WebGLRenderTarget(w, h, { type: flotante, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
        OA.rtA = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false });
      }
      if (OA.matN) return;
      OA.matN = new THREE.ShaderMaterial({   // la normal (vista) y la distancia a la cámara
        side: THREE.DoubleSide,
        vertexShader: `varying vec3 vN; varying float vZ;
          void main() { vec4 p = vec4(position, 1.0); vec3 n = normal;
            #ifdef USE_INSTANCING
              p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
            #endif
            vec4 mv = modelViewMatrix * p; vZ = -mv.z; vN = normalize(normalMatrix * n); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `varying vec3 vN; varying float vZ;
          void main() { vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0); gl_FragColor = vec4(n, vZ); }`
      });
      const K = []; const az = azar(77);
      for (let i = 0; i < 16; i++) {   // el núcleo: puntos en el hemisferio, más cerca del centro
        let v = new THREE.Vector3(az() * 2 - 1, az() * 2 - 1, az()); v.normalize(); const s = (i + 1) / 16; v.multiplyScalar(0.15 + 0.85 * s * s); K.push(v);
      }
      OA.matA = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: { tN: { value: null }, uP: { value: new THREE.Vector4() }, uRadio: { value: AJUSTE.oa.radio }, uK: { value: K }, uOrto: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D tN; uniform vec4 uP; uniform float uRadio; uniform vec3 uK[16]; uniform float uOrto; varying vec2 vUv;
          // (el visor usa casi siempre la cámara ortogonal: ahí x, y no dependen de la distancia)
          vec3 pos(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uP.zw * mix(z, 1.0, uOrto), -z); }
          vec2 pantalla(vec3 S) { return (S.xy / mix(-S.z, 1.0, uOrto)) / uP.zw * 0.5 + 0.5; }
          void main() {
            vec4 d = texture2D(tN, vUv); float z = d.a;
            if (z <= 0.0) { gl_FragColor = vec4(1.0); return; }
            vec3 P = pos(vUv, z), N = normalize(d.xyz);
            float a = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831;
            vec3 r = normalize(vec3(cos(a), sin(a), 0.0)), T = normalize(r - N * dot(r, N)), B = cross(N, T);
            float oc = 0.0, sesgo = 0.05 + z * 0.00008;
            for (int i = 0; i < 16; i++) {
              vec3 S = P + (T * uK[i].x + B * uK[i].y + N * uK[i].z) * uRadio;
              vec2 q = pantalla(S);
              if (q.x < 0.0 || q.x > 1.0 || q.y < 0.0 || q.y > 1.0) continue;
              float zs = texture2D(tN, q).a; if (zs <= 0.0) continue;
              float rango = smoothstep(0.0, 1.0, uRadio / abs(z - zs));
              oc += (zs < -S.z - sesgo ? 1.0 : 0.0) * rango;
            }
            gl_FragColor = vec4(vec3(1.0 - oc / 16.0), 1.0);
          }`
      });
      OA.matC = new THREE.ShaderMaterial({   // se multiplica sobre el cuadro (desenfocada 4 × 4)
        depthTest: false, depthWrite: false, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, toneMapped: false,
        uniforms: { tA: { value: null }, uTx: { value: new THREE.Vector2() }, uF: { value: AJUSTE.oa.fuerza } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: `uniform sampler2D tA; uniform vec2 uTx; uniform float uF; varying vec2 vUv;
          void main() { float s = 0.0; for (int i = -2; i < 2; i++) for (int j = -2; j < 2; j++) s += texture2D(tA, vUv + (vec2(float(i), float(j)) + 0.5) * uTx).r;
            float o = mix(1.0, s / 16.0, uF); gl_FragColor = vec4(vec3(o), 1.0); }`
      });
      OA.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), OA.matA); OA.quad.frustumCulled = false;
      OA.escQ = new THREE.Scene(); OA.escQ.add(OA.quad); OA.camQ = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    }
    function calculaOA(cam) {
      const tam = renderer.getDrawingBufferSize(new THREE.Vector2()), w = Math.max(2, Math.floor(tam.x / 2)), h = Math.max(2, Math.floor(tam.y / 2));
      preparaOA(w, h);
      // fuera del pase: el cielo, las líneas y los puntos, las personas (se mueven en su sombreador) y lo transparente
      const fuera = [];
      escena.traverse(o => { if (o.visible && (o === cielo || o.isLineSegments || o.isLine || o.isPoints || o.isSprite || o.userData.persona || (o.material && !Array.isArray(o.material) && o.material.transparent && !o.material.userData.rParcial))) { fuera.push(o); o.visible = false; } });
      const ov = escena.overrideMaterial, fog = escena.fog, rt = renderer.getRenderTarget(), ac = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(), sm = renderer.shadowMap.enabled;
      escena.overrideMaterial = OA.matN; escena.fog = null; renderer.shadowMap.enabled = false;
      renderer.setRenderTarget(OA.rtN); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; renderer.clear();
      renderer.render(escena, cam);
      escena.overrideMaterial = ov; escena.fog = fog; renderer.shadowMap.enabled = sm;
      fuera.forEach(o => { o.visible = true; });
      const P = cam.projectionMatrix.elements;
      OA.matA.uniforms.tN.value = OA.rtN.texture; OA.matA.uniforms.uP.value.set(0, 0, 1 / P[0], 1 / P[5]); OA.matA.uniforms.uRadio.value = AJUSTE.oa.radio;
      OA.matA.uniforms.uOrto.value = cam.isOrthographicCamera ? 1 : 0;
      OA.quad.material = OA.matA; renderer.setRenderTarget(OA.rtA); renderer.render(OA.escQ, OA.camQ);
      renderer.setRenderTarget(rt); renderer.setClearColor(cc, ca); renderer.autoClear = ac;
      OA.matC.uniforms.tA.value = OA.rtA.texture; OA.matC.uniforms.uTx.value.set(1 / w, 1 / h);
    }
    function despuesDePintar(cam) {
      if (!on || AJUSTE.oa.fuerza <= 0) return;
      if (moviendo) { OA.listo = false; return; }
      if (OA.pend) { OA.pend = false; calculaOA(cam); OA.listo = true; OA.t0 = performance.now(); }
      if (!OA.listo) return;
      const k = Math.min(1, (performance.now() - OA.t0) / 260);   // (entra suave)
      OA.matC.uniforms.uF.value = AJUSTE.oa.fuerza * k;
      const ac = renderer.autoClear; renderer.autoClear = false; OA.quad.material = OA.matC; renderer.render(OA.escQ, OA.camQ); renderer.autoClear = ac;
      if (k < 1) pide();
    }

    /* ---------- Quieto: al detener la cámara, las sombras al día ---------- */
    const ultimo = new Float64Array(32); let moviendo = false, tQuieto = 0, sucio = true, prBase = 0, restaura = false;   // (64 bits: la cámara está a ~1.5 km)
    function antesDePintar(cam) {
      if (!on) return;
      // (el fondo azul: el visor vuelve a poner su color en cada aplicaEstilo; se guarda el suyo para regresarlo)
      if (escena.background !== fondo) { bgVisor = escena.background; escena.background = fondo; }
      // el cielo, con la cámara y dentro de su plano lejano; la neblina empieza pasando el predio (el visor ve de lejos,
      // con lente larga: a la distancia de la cámara se le suma la de la neblina)
      if (cielo) { cielo.position.copy(cam.position); cielo.scale.setScalar(Math.max(10, (cam.far || 6000) * 0.9) / 4500); }
      if (niebla) { const d = cam.position.length(); niebla.near = d + AJUSTE.niebla[0]; niebla.far = d + AJUSTE.niebla[1]; }
      const a = cam.matrixWorld.elements, b = cam.projectionMatrix.elements; let cambio = false;
      for (let i = 0; i < 16; i++) { if (Math.abs(a[i] - ultimo[i]) > 1e-6 || Math.abs(b[i] - ultimo[16 + i]) > 1e-6) cambio = true; ultimo[i] = a[i]; ultimo[16 + i] = b[i]; }
      // (resolución dinámica: al moverse, menos pixeles; se cambia aquí, antes de pintar, para que el lienzo no se vea vacío)
      if (restaura && !cambio) { restaura = false; if (prBase) { renderer.setPixelRatio(prBase); prBase = 0; } }
      if (cambio) {
        moviendo = true; OA.listo = false; clearTimeout(tQuieto); restaura = false;
        if (!prBase && AJUSTE.resMov < 1) { prBase = renderer.getPixelRatio(); renderer.setPixelRatio(Math.max(0.6, prBase * AJUSTE.resMov)); }
        // (al soltarla, el mapa de sombras sólo se rehace si cambió lo que proyecta sombra: ver firmaSombra)
        tQuieto = setTimeout(() => { moviendo = false; if (barre() || firmaSombra() !== firmaHecha) sucio = true; OA.pend = true; restaura = true; pide(); }, AJUSTE.quieto);
      } else if (!moviendo && barre()) { sucio = true; OA.listo = false; OA.pend = true; }   // (lo que el visor armó con la cámara quieta; ~0.5 ms)
      renderer.shadowMap.needsUpdate = sucio && !moviendo;
      if (renderer.shadowMap.needsUpdate) { sucio = false; firmaHecha = firmaSombra(); }
    }
    /* (2026-12-01, fluidez) El encuadre del sol es fijo (±AJUSTE.sol.caja alrededor del predio): el mapa de sombras no
       depende de la cámara. Antes se rehacía cada vez que se soltaba la cámara (un tirón de 50 a 120 ms); ahora sólo si
       cambia lo que proyecta sombra (algo aparece, se va o cambia de detalle con la distancia). */
    let firmaHecha = '';
    function firmaSombra() {
      let s = 0, n = 0;
      escena.traverseVisible(o => { if (o.castShadow && o.isMesh) { s = (s * 31 + o.id * 7 + (o.isInstancedMesh ? o.count : 0) + (o.geometry ? o.geometry.id : 0)) % 2147483647; n++; } });
      return s + ':' + n;
    }

    function activa(si) {
      si = !!si; if (si === on) return on;
      on = si;
      if (on) {
        antes = { tm: renderer.toneMapping, ex: renderer.toneMappingExposure, sm: renderer.shadowMap.enabled, st: renderer.shadowMap.type, au: renderer.shadowMap.autoUpdate, env: escena.environment, fog: escena.fog };
        renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = AJUSTE.exposicion;
        renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
        if (!env) env = hazAmbiente();
        if (!fondo) fondo = hazFondo();   // (el fondo ya no es la cúpula del cielo: el degradado en pantalla, ver AJUSTE.fondo)
        if (!sol) sol = hazSol();
        if (!niebla) niebla = new THREE.Fog(AJUSTE.fondo[AJUSTE.fondo.length - 1], AJUSTE.niebla[0], AJUSTE.niebla[1]);
        bgVisor = escena.background; escena.background = fondo;
        if (!hemi) hemi = hazHemi();
        escena.add(sol, sol.target, hemi);
        escena.environment = null; escena.fog = niebla;   // (la IBL va por material: ver receta)
        ponEscala(true);
        barre(); sucio = true;
      } else {
        clearTimeout(tQuieto); restaura = false; moviendo = false;
        if (prBase) { renderer.setPixelRatio(prBase); prBase = 0; }
        regresa();
        escena.remove(sol, sol.target, hemi);
        ponEscala(false);
        if (escena.background === fondo) escena.background = bgVisor;
        escena.environment = antes.env; escena.fog = antes.fog;
        renderer.toneMapping = antes.tm; renderer.toneMappingExposure = antes.ex;
        renderer.shadowMap.enabled = antes.sm; renderer.shadowMap.type = antes.st; renderer.shadowMap.autoUpdate = antes.au;
      }
      pide();
      return on;
    }
    function destruye() {
      if (on) activa(false);
      Object.keys(MATS).forEach(k => { if (MATS[k] && MATS[k].dispose) MATS[k].dispose(); });
      if (env) env.dispose(); if (cielo) { cielo.geometry.dispose(); cielo.material.dispose(); }
      if (ENV_VIV) ENV_VIV.dispose(); if (fondo) fondo.dispose();
      if (sol) sol.shadow.dispose();
      ARBOLES.forEach(g => g.dispose()); ARBOLES.clear(); if (DEPTH_ARBOL) DEPTH_ARBOL.dispose();
      PERS.forEach(m => m.dispose()); PERS.clear();
      if (OA.rtN) { OA.rtN.dispose(); OA.rtA.dispose(); }
    }
    return { activa, activo: () => on, antesDePintar, despuesDePintar, destruye, AJUSTE, C, materiales: MATS, barre, renderer, sol: () => sol, pide, oa: OA, canceles: CAN, terrazas: TER, ponCieloViv, escala: ESCALA };
  }
  window.AtlampaRender = { crea };
})();
