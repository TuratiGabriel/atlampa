/* atlampa-vistas-ia.js — las vistas renderizadas con IA, dentro del modo render (2026-12-02)

   Diego pasó por ChatGPT 18 de las vistas del visor (RENDERS IA/vistas: 2560 × 1440, sacadas con el render,
   el contexto y las personas, sin rótulos). Cada render (renders-ia/NN.jpg, 1672 × 941) conserva la cámara de
   su vista (RENDERS IA/camaras_vistas.json): P (cámara), T (a dónde mira), fov vertical, s (lente desplazada
   hacia arriba con setViewOffset: las verticales quedan rectas) y horiz (mira horizontal). Medidos contra su
   vista cuadran a 0–5 px; lo poco que ChatGPT movió (escala y desplazamiento, aj) se corrige al pintarlo.

   En el render (en pantalla se llaman «Vistas FR»):
   · cada toma siempre a la vista, como un punto blanco (el de los datos del visor); a ~200 m crece hasta la
     camarita con su haz (varias a la vez); al pasar el cursor la camarita dispara: el lente cierra, sale un anillo
     y las rayas del haz barren de lo cercano a lo lejano, como la transición;
   · abajo, la barra con las 18;
   · si se viene de la axonométrica, primero se abre en perspectiva sin salto (perspectiva(si, suave) del visor);
   · al elegir una, la cámara vuela por el modelo hasta la toma exacta y el modelo se vuelve el render: se
     desintegra en migajas (celdas del espacio, como «Ver por pisos»), de lo cercano a lo lejano y con azar, con el
     rayado del visor al frente, y en su lugar se arma el render;
   · arrastrar, la rueda o Esc lo deshacen y se queda uno en el modelo en ese punto (a la altura del peatón,
     mirando alrededor como en la calle); ← → pasan a la anterior o la siguiente: render → modelo → vuelo → render.
   Con el render a pantalla completa el modelo no se pinta (pinta() del visor le pregunta a tapa()).
   Cómo se lee el render desde la cámara de ahora: su cámara está en P; si sólo gira (o cambia el lente), cada pixel
   es un rayo desde P que se proyecta con la cámara de la imagen completa (una homografía: no hay paralaje). */
(function () {
  'use strict';
  const RAD = Math.PI / 180;
  const ASP_IMG = 2560 / 1440;   // la vista del visor y el render de ChatGPT (1672 × 941): 16:9
  // número, nombre, P, T, fov vertical, s (lente), horiz, ajuste del render contra su vista: [escala, dx, dy]
  // en px del render (medido el 2026-12-02 con la correlación de bordes; el render se lee en p − d, escalado al centro)
  const DATOS = [
    ['01', 'Vivienda sur · Calle Clavel, acceso sur', [-30, 1.6, 84.5], [0, 25, 35], 55, 0.42, true, [1.001, -0.6, 0.1]],
    ['02', 'Vivienda sur · Esquina Clavel y Sabino', [63, 1.6, 87], [0, 25, 40], 50, 0.38, true, [0.994, 0.6, 0.8]],
    ['04', 'Vivienda sur · Explanada central', [38, 1.6, -4], [-5, 30, 40], 60, 0.45, true, [0.999, -0.3, -0.4]],
    ['06', 'Vivienda norte · Eulalia Guzmán, poniente', [-70, 1.6, -96], [30, 25, -35], 50, 0.38, true, [0.996, -0.8, -2.4]],
    ['07', 'Vivienda norte · Esquina Eulalia Guzmán y Sabino', [62, 1.6, -96], [15, 25, -45], 52, 0.4, true, [0.997, -0.6, -0.4]],
    ['09', 'Vivienda norte · Explanada central', [-22, 1.6, -2], [20, 30, -50], 60, 0.45, true, [0.998, -0.5, -0.2]],
    ['11', 'Mercado · Fachada oriente', [64, 1.6, -45], [30, 5, -45], 55, 0.35, true, [0.999, -0.2, -1.5]],
    ['13', 'Mercado · Acceso oriente desde Sabino', [66, 1.6, 1], [0, 8, -3], 50, 0.3, true, [0.998, -0.5, -2.2]],
    ['15', 'Industria · Esquina Fresno y Clavel', [-66, 1.6, 86], [-35, 5, 40], 50, 0.3, true, [1.001, -0.6, -0.4]],
    ['17', 'Industria · Jardín sur interior', [-30, 1.6, 75], [-40, 5, 35], 55, 0.25, true, [0.994, 0.9, -2.3]],
    ['19', 'Arte y cultura · Dron sobre el jardín', [-100, 30, -110], [-25, 6, -25], 40, 0, false, [0.993, -0.6, -1.5]],
    ['20', 'Arte y cultura · Terraza de las sombrillas, sobre el aro', [-40.6, 11.65, 3.9], [-27, 11.65, -39.2], 55, 0.15, true, [0.998, -0.2, -0.4]],
    ['22', 'Arte y cultura · Frente norte desde el jardín', [-30, 1.6, -76], [-30, 6, -30], 55, 0.3, true, [1.004, 1.9, -1.7]],
    ['23', 'Arte y cultura · Desde la espuela', [-22, 1.6, 4], [-35, 6, -40], 55, 0.3, true, [0.998, -0.5, -1.9]],
    ['24', 'Aro · Sobre la cubierta', [32.6, 11.65, 23.4], [45.2, 11.65, -7], 55, 0.12, true, [1.001, 0.2, -0.6]],
    ['25', 'Aro · Patio bajo el aro', [-5, 1.6, -15], [40, 12, 5], 55, 0.3, true, [1.001, -0.1, -1.7]],
    ['26', 'Aro · Aérea desde el noroeste', [-120, 115, -75], [0, 8, -10], 35, 0, false, [0.993, -3.0, -4.8]],
    ['27', 'Aro · Espuela bajo el aro', [-40, 1.6, 4], [40, 6, -1], 55, 0.3, true, [0.999, -0.3, -1.1]]
  ];
  // (2026-12-10, Gabriel: «que ya no tenga número; sólo un texto libre de dónde estás o qué estás viendo»)
  const LUGAR = {
    '01': 'En Calle Clavel, llegando a la vivienda sur', '02': 'Esquina de Clavel y Sabino',
    '04': 'En la explanada central, bajo la vivienda sur', '06': 'Sobre Eulalia Guzmán, frente a la vivienda norte',
    '07': 'Esquina de Eulalia Guzmán y Sabino', '09': 'En la explanada central, bajo la vivienda norte',
    '11': 'Frente al mercado, por Sabino', '13': 'Entrando al mercado desde Sabino',
    '15': 'Esquina de Fresno y Clavel, junto a la industria', '17': 'En el jardín sur de la industria',
    '19': 'Sobre el jardín de arte y cultura', '20': 'En la terraza de las sombrillas, sobre el aro',
    '22': 'Desde el jardín, frente a arte y cultura', '23': 'Desde la espuela, hacia arte y cultura',
    '24': 'Sobre la cubierta del aro', '25': 'En el patio bajo el aro',
    '26': 'El conjunto desde el aire', '27': 'Junto a la espuela, bajo el aro'
  };
  // los usos (como los apartados del visor): cada vista es de uno, por su nombre; el carrete va en este orden
  const USOS = [['vivienda', 'Vivienda'], ['comercio', 'Mercado'], ['industria', 'Industria'], ['cultura', 'Arte y cultura'], ['aro', 'Aro']];
  const usoDe = nombre => /^Vivienda/.test(nombre) ? 'vivienda' : /^Mercado/.test(nombre) ? 'comercio' : /^Industria/.test(nombre) ? 'industria'
    : /^Arte y cultura/.test(nombre) ? 'cultura' : /^Aro/.test(nombre) ? 'aro' : null;
  const NOMBRE_USO = { general: 'El predio', vivienda: 'Vivienda', comercio: 'Comercio', industria: 'Industria', cultura: 'Arte y cultura', aro: 'Aro',
    paisajismo: 'Paisajismo', estacionamiento: 'Estacionamiento' };
  const AJUSTE = {
    entra: 1500,      // ms: el modelo se vuelve render
    sale: 1100,       // ms: el render se deshace (y la cámara se suelta)
    cambia: 800,      // ms: el render se deshace para volar a otra vista
    banda: 0.2,       // ancho del frente (de 0 a 1 del barrido): ahí va el rayado
    azar: 0.26,       // cuánto del turno de cada migaja es azar (el resto, la distancia)
    quieto: 380,      // ms de cámara quieta antes de transformar (las sombras del render se rehacen a los 220)
    prof: [1024, 576] // la profundidad de la toma (para las migajas)
  };
  const FRAG = /* glsl */`
    uniform sampler2D tImg; uniform sampler2D tProf;
    uniform mat4 uInvCur; uniform mat4 uVPimg; uniform mat4 uInvImg;
    uniform vec3 uP; uniform vec2 uRes; uniform vec4 uAj; uniform float uT; uniform float uCelda; uniform vec2 uRango;
    uniform float uPx; uniform float uBanda; uniform float uAzar; uniform vec3 uF0; uniform vec3 uF1; uniform vec3 uF2; uniform vec3 uF3;
    float azar(vec3 q) { return fract(sin(dot(q, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    vec3 fondo(float y) {   // el degradado del render (de arriba hacia abajo)
      float t = clamp((1.0 - y) * 3.0, 0.0, 3.0);
      return t < 1.0 ? mix(uF0, uF1, t) : t < 2.0 ? mix(uF1, uF2, t - 1.0) : mix(uF2, uF3, t - 2.0);
    }
    void main() {
      // el rayo de este pixel desde P, visto por la cámara de la imagen completa
      vec2 ndc = gl_FragCoord.xy / uRes * 2.0 - 1.0;
      vec4 w = uInvCur * vec4(ndc, 1.0, 1.0);
      vec3 dir = normalize(w.xyz / w.w - uP);
      vec4 q = uVPimg * vec4(uP + dir * 10.0, 1.0);
      if (q.w <= 0.0) discard;
      vec2 uv = q.xy / q.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) discard;
      vec2 uvR = 0.5 + (uv - uAj.yz - 0.5) / uAj.x;
      vec3 img = texture2D(tImg, clamp(uvR, 0.0, 1.0)).rgb;
      if (uT >= 1.0) { gl_FragColor = vec4(img, 1.0); return; }
      // el turno de la migaja: de lo cercano a lo lejano (en logaritmo de la distancia), con azar; el cielo al final
      float s, z = texture2D(tProf, uv).r;
      if (z >= 0.999999) s = 0.8 + 0.2 * azar(floor(dir * 55.0));
      else {
        vec4 p = uInvImg * vec4(uv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0); vec3 W = p.xyz / p.w;
        float sw = clamp((log(length(W - uP)) - uRango.x) / (uRango.y - uRango.x), 0.0, 1.0);
        s = (1.0 - uAzar) * sw + uAzar * azar(floor(W / uCelda));
      }
      float f = clamp((uT * (1.0 + uBanda) - s) / uBanda, 0.0, 1.0);
      if (f <= 0.0) discard;
      if (f >= 1.0) { gl_FragColor = vec4(img, 1.0); return; }
      // al frente, la migaja se desintegra con el rayado del visor y se transforma: del modelo queda su rayado
      // (entre las rayas, el fondo) y luego el render llega rayado
      float raya = step(0.42, fract((gl_FragCoord.x - gl_FragCoord.y) / (4.5 * uPx)));
      vec3 fo = fondo(gl_FragCoord.y / uRes.y);
      if (f < 0.5) { if (raya > 0.5) discard; gl_FragColor = vec4(fo, 1.0); return; }
      gl_FragColor = vec4(raya > 0.5 ? img : fo, 1.0);
    }`;
  const FRAG_LEE = /* glsl */`
    uniform sampler2D tProf; uniform mat4 uInvImg; uniform vec3 uP; varying vec2 vUv;
    void main() {
      float z = texture2D(tProf, vUv).r;
      if (z >= 0.999999) { gl_FragColor = vec4(0.0); return; }
      vec4 p = uInvImg * vec4(vUv * 2.0 - 1.0, z * 2.0 - 1.0, 1.0);
      float e = clamp(log(max(0.05, length(p.xyz / p.w - uP))) / log(8000.0), 0.0, 1.0);
      gl_FragColor = vec4(e, fract(e * 255.0), 0.0, 1.0);
    }`;
  // la profundidad de la vista del visor para las camaritas: a lo largo de la mira (en perspectiva, en logaritmo)
  const FRAG_VIS = /* glsl */`
    uniform sampler2D tProf; uniform vec3 uNF; varying vec2 vUv;
    void main() {
      float z = texture2D(tProf, vUv).r;
      if (z >= 0.999999) { gl_FragColor = vec4(1.0); return; }
      float n = uNF.x, f = uNF.y, e = uNF.z > 0.5 ? z : clamp(log(max(0.05, n * f / (f - z * (f - n)))) / log(8000.0), 0.0, 0.999);
      gl_FragColor = vec4(e, fract(e * 255.0), 0.0, 1.0);
    }`;
  const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  /* Las camaritas se dibujan en un lienzo 2D encima del modelo (como elementos de la página, moverlas en cada cuadro
     costaba de 2 a 9 ms de estilo y maquetación en la Vega con todas a la vista; en el lienzo, una fracción de ms).
     De lejos, el punto blanco de los datos del visor; de cerca, el aro con la camarita de trazo (como los íconos del
     menú, 24 × 24) y el haz: el ángulo de la toma (el horizontal de la imagen, de 18° a 40° por lado), rayado de
     través y desvanecido hacia lo lejos. Al pasar el cursor dispara: el lente cierra y abre, sale un anillo y las
     rayas barren de lo cercano a lo lejano, como la transición. */
  const CAM_CUERPO = 'M3.5 8.6h3.4l1.6-2.5h7l1.6 2.5h3.4v10.3h-17z', CAM_LENTE = [12, 13.6, 3.3];
  const L_HAZ = 64, T_HOVER = 320, T_DISPARO = 1600, T_BARRE = 550;
  const medioHaz = v => Math.max(18, Math.min(40, Math.atan(Math.tan(v.fov / 2 * RAD) * ASP_IMG) / RAD)) * RAD;

  function crea(THREE, op) {
    const { renderer, escena, trabajo, render: R } = op;
    const VER = op.VER ? '?' + op.VER : '';
    const V3 = a => new THREE.Vector3(a[0], a[1], a[2]);
    const dirDe = (az, el) => { const a = az * RAD, e = el * RAD; return new THREE.Vector3(Math.sin(a) * Math.cos(e), -Math.sin(e), -Math.cos(a) * Math.cos(e)); };
    const azDe = d => ((Math.atan2(d.x, -d.z) / RAD) % 360 + 360) % 360;
    const elDe = d => -Math.asin(Math.max(-1, Math.min(1, d.y))) / RAD;
    const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const suave = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    const FOV_BASE = op.estadoIA().fov;

    const VISTAS = DATOS.map(([n, nombre, P, T, fov, s, horiz, aj], i) => {
      const P3 = V3(P), d = V3(T).sub(P3); if (horiz) d.y = 0; d.normalize();
      const v = { i, n, nombre, lugar: LUGAR[n] || nombre, uso: usoDe(nombre), P: P3, d, fov, s, horiz, aj, az: azDe(d), el: elDe(d), calle: P[1] < 20 };
      v.toma = { P: P3, d, fov, s, aspecto: ASP_IMG, recorte: 1, near: 0.3, lod: 100 };
      // la cámara de la imagen completa: lee el render y su profundidad desde cualquier giro en P
      const c = new THREE.PerspectiveCamera(2 * Math.atan(Math.tan(fov / 2 * RAD) * (1 + 2 * s)) / RAD, ASP_IMG / (1 + 2 * s), 0.3, 6000);
      c.position.copy(P3); c.up.set(0, 1, 0); c.lookAt(P3.clone().add(d));
      if (s > 0) c.setViewOffset(ASP_IMG * 1000, 1000 * (1 + 2 * s), 0, 0, ASP_IMG * 1000, 1000);
      c.updateProjectionMatrix(); c.updateMatrixWorld(true);
      v.camImg = c;
      return v;
    });

    /* ---------- la transición: un cuadro encima del modelo ---------- */
    const fondoHex = (R.AJUSTE && R.AJUSTE.fondo) || ['#1f5c7b', '#4f7598', '#6a86a8', '#959bb0'];
    const U = {
      tImg: { value: null }, tProf: { value: null }, uInvCur: { value: new THREE.Matrix4() }, uVPimg: { value: new THREE.Matrix4() },
      uInvImg: { value: new THREE.Matrix4() }, uP: { value: new THREE.Vector3() }, uRes: { value: new THREE.Vector2(1, 1) },
      uAj: { value: new THREE.Vector4(1, 0, 0, 0) }, uT: { value: 0 }, uCelda: { value: 0.6 }, uRango: { value: new THREE.Vector2(0, 6) },
      uPx: { value: 1 }, uBanda: { value: AJUSTE.banda }, uAzar: { value: AJUSTE.azar },
      uF0: { value: new THREE.Color(fondoHex[0]) }, uF1: { value: new THREE.Color(fondoHex[1]) },
      uF2: { value: new THREE.Color(fondoHex[2]) }, uF3: { value: new THREE.Color(fondoHex[fondoHex.length - 1]) }
    };
    const matQ = new THREE.ShaderMaterial({ uniforms: U, vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false });
    const matLee = new THREE.ShaderMaterial({ uniforms: { tProf: U.tProf, uInvImg: U.uInvImg, uP: U.uP }, vertexShader: VERT, fragmentShader: FRAG_LEE, depthTest: false, depthWrite: false, toneMapped: false });
    const matZ = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), matQ); quad.frustumCulled = false;
    const escQ = new THREE.Scene(); escQ.add(quad);
    const camQ = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const rtProf = new THREE.WebGLRenderTarget(AJUSTE.prof[0], AJUSTE.prof[1], { depthBuffer: true });
    rtProf.depthTexture = new THREE.DepthTexture(AJUSTE.prof[0], AJUSTE.prof[1]);
    const LW = 128, LH = 72, rtLee = new THREE.WebGLRenderTarget(LW, LH, { depthBuffer: false }), lee = new Uint8Array(LW * LH * 4);
    const tmpM = new THREE.Matrix4(), tmpS = new THREE.Vector2();
    // ¿se ve cada camarita? con la cámara quieta, la profundidad del modelo en chico (256 × 144, con un solo
    // material) contra la de la camarita: si un edificio la tapa, no sale
    const VW = 256, VH = 144, rtVis = new THREE.WebGLRenderTarget(VW, VH, { depthBuffer: true });
    rtVis.depthTexture = new THREE.DepthTexture(VW, VH);
    const rtVisLee = new THREE.WebGLRenderTarget(VW, VH, { depthBuffer: false }), visLee = new Uint8Array(VW * VH * 4);
    const UV = { tProf: { value: rtVis.depthTexture }, uNF: { value: new THREE.Vector3(1, 1000, 0) } };
    const matVis = new THREE.ShaderMaterial({ uniforms: UV, vertexShader: VERT, fragmentShader: FRAG_VIS, depthTest: false, depthWrite: false, toneMapped: false });
    function haceVis(cam) {
      const ac = renderer.autoClear, rt = renderer.getRenderTarget(), ov = escena.overrideMaterial, conSombra = renderer.shadowMap.enabled;
      renderer.autoClear = true; escena.overrideMaterial = matZ; renderer.shadowMap.enabled = false;
      renderer.setRenderTarget(rtVis); renderer.render(escena, cam);
      escena.overrideMaterial = ov; renderer.shadowMap.enabled = conSombra;
      UV.uNF.value.set(cam.near, cam.far, cam.isOrthographicCamera ? 1 : 0);
      quad.material = matVis; renderer.setRenderTarget(rtVisLee); renderer.render(escQ, camQ); quad.material = matQ;
      renderer.readRenderTargetPixels(rtVisLee, 0, 0, VW, VH, visLee);
      renderer.setRenderTarget(rt); renderer.autoClear = ac;
      cam.updateMatrixWorld();
      const n = cam.near, f = cam.far, orto = cam.isOrthographicCamera;
      VISTAS.forEach(v => {
        tv.copy(v.P).project(cam);
        if (Math.abs(tv.x) > 1.05 || Math.abs(tv.y) > 1.05) { v.tapada = false; return; }
        const px = Math.round((tv.x + 1) / 2 * VW - 0.5), py = Math.round((tv.y + 1) / 2 * VH - 0.5);
        let lejos = -Infinity;   // lo más lejano en 3 × 3: con que se asome, se ve
        for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
          const x = Math.max(0, Math.min(VW - 1, px + i)), y = Math.max(0, Math.min(VH - 1, py + j)), k = (y * VW + x) * 4;
          if (visLee[k + 3] > 250 && visLee[k] === 255 && visLee[k + 1] === 255) { lejos = Infinity; continue; }   // (cielo)
          const e = visLee[k] / 255 + visLee[k + 1] / 255 / 255;
          lejos = Math.max(lejos, orto ? n + e * (f - n) : Math.exp(e * Math.log(8000)));
        }
        const d = -tw.copy(v.P).applyMatrix4(cam.matrixWorldInverse).z;
        v.tapada = d > lejos * 1.03 + 0.8;
      });
    }
    function pintaQuad(cam) {
      cam.updateMatrixWorld();
      U.uInvCur.value.multiplyMatrices(cam.projectionMatrix, tmpM.copy(cam.matrixWorld).invert()).invert();
      renderer.getDrawingBufferSize(U.uRes.value); U.uPx.value = renderer.getPixelRatio();
      const ac = renderer.autoClear, rt = renderer.getRenderTarget();
      renderer.autoClear = false; renderer.setRenderTarget(null);
      quad.material = matQ; renderer.render(escQ, camQ);
      renderer.autoClear = ac; renderer.setRenderTarget(rt);
    }
    // la profundidad de la toma y de ahí la distancia de las migajas (en el logaritmo, del 4 % al 96 % de lo que no
    // es cielo) y su tamaño (según la distancia a la mitad: ~0.6 m a pie de calle, como las del visor; más en las aéreas)
    function profundidad(v) {
      const c = v.camImg;
      U.uVPimg.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
      U.uInvImg.value.copy(U.uVPimg.value).invert();
      U.uP.value.copy(v.P);
      const ac = renderer.autoClear, rt = renderer.getRenderTarget(), ov = escena.overrideMaterial, conSombra = renderer.shadowMap.enabled;
      renderer.autoClear = true;
      // (con un solo material: pintar los del render en un búfer aparte los recompilaría todos —sin el tono de la
      // pantalla—, unos 2.5 s en la Vega; las hojas quedan como sus tarjetas enteras, que para las migajas basta)
      escena.overrideMaterial = matZ; renderer.shadowMap.enabled = false;
      renderer.setRenderTarget(rtProf); renderer.render(escena, c);
      escena.overrideMaterial = ov; renderer.shadowMap.enabled = conSombra;
      U.tProf.value = rtProf.depthTexture;
      quad.material = matLee; renderer.setRenderTarget(rtLee); renderer.render(escQ, camQ); quad.material = matQ;
      renderer.readRenderTargetPixels(rtLee, 0, 0, LW, LH, lee);
      renderer.setRenderTarget(rt); renderer.autoClear = ac;
      const ds = [];
      for (let i = 0; i < LW * LH; i++) if (lee[i * 4 + 3] > 128) ds.push(Math.exp((lee[i * 4] / 255 + lee[i * 4 + 1] / 255 / 255) * Math.log(8000)));
      ds.sort((a, b) => a - b);
      const q = f => ds.length ? ds[Math.min(ds.length - 1, Math.floor(f * ds.length))] : 50;
      const d0 = Math.max(0.5, q(0.04)), d1 = Math.max(d0 * 2, q(0.96));
      U.uRango.value.set(Math.log(d0), Math.log(d1));
      U.uCelda.value = Math.max(0.55, Math.min(3.2, q(0.5) * 0.022));
      return { d0, d1, med: q(0.5), celda: U.uCelda.value, n: ds.length };
    }

    /* ---------- los renders ---------- */
    const cargador = new THREE.TextureLoader(), TEX = new Map();
    function textura(v) {
      if (TEX.has(v.n)) { const t = TEX.get(v.n); TEX.delete(v.n); TEX.set(v.n, t); return t; }   // (el último usado va al final)
      const p = cargador.loadAsync('renders-ia/' + v.n + '.jpg' + VER).then(t => {
        t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
        return t;
      });
      TEX.set(v.n, p);
      while (TEX.size > 3) { const [k, t] = TEX.entries().next().value; TEX.delete(k); t.then(x => x.dispose()); }
      return p;
    }

    /* ---------- la interfaz ---------- */
    const capa = document.createElement('div'); capa.className = 'ia-capa'; trabajo.appendChild(capa);
    const velo = document.createElement('div'); velo.className = 'ia-velo'; trabajo.appendChild(velo);
    // las camaritas, en su lienzo (ver arriba): ponCamaras pone dónde va cada una y las dibuja con el modelo; al
    // pasar el cursor, su animación corre sola en el lienzo (sin volver a pintar el modelo)
    const lienzo = document.createElement('canvas'); lienzo.className = 'ia-lienzo'; capa.appendChild(lienzo);
    const ctx = lienzo.getContext('2d');
    const FUENTE = (getComputedStyle(document.documentElement).getPropertyValue('--font-display') || '').trim() || 'Inter, system-ui, sans-serif';
    const cuerpoCam = new Path2D(CAM_CUERPO), QUIETO = window.matchMedia('(prefers-reduced-motion: reduce)');   // (sin la animación del disparo)
    const MARCAS = VISTAS.map(v => ({ v, a: medioHaz(v), ver: false, x: 0, y: 0, o: 0, k: 0, s: 1, g: 0, D: 0, tapada: false, hv: 0, t0: 0, tU: 0 }));
    const degrada = c => { const g = ctx.createLinearGradient(0, 0, L_HAZ, 0); g.addColorStop(0.1, 'rgb(' + c + ')'); g.addColorStop(1, 'rgba(' + c + ',0)'); return g; };
    const G_BLANCO = degrada('255,255,255'), G_NEGRO = degrada('0,0,0');
    const cl = x => x < 0 ? 0 : x > 1 ? 1 : x;
    const tramo = (f, a, b, va, vb) => va + (vb - va) * suave((f - a) / (b - a));
    const obtura = f => f < 0.09 ? tramo(f, 0, 0.09, 1, 0.3) : f < 0.22 ? tramo(f, 0.09, 0.22, 0.3, 1.15) : f < 0.34 ? tramo(f, 0.22, 0.34, 1.15, 1) : 1;
    let wL = 0, hL = 0, yaDibujo = 0, encima = null;
    function dibuja(w, h) {
      const r = Math.min(2, window.devicePixelRatio || 1), W = Math.round(w * r), H = Math.round(h * r);
      if (lienzo.width !== W || lienzo.height !== H) { lienzo.width = W; lienzo.height = H; }
      wL = w; hL = h; yaDibujo = performance.now();
      ctx.setTransform(r, 0, 0, r, 0, 0); ctx.clearRect(0, 0, w, h);
      if (!activo || estado !== 'libre') return;
      const ahora = performance.now();
      // (las lejanas primero; la que tiene el cursor, encima de todas)
      MARCAS.filter(m => m.ver).sort((a, b) => (a === encima) - (b === encima) || b.D - a.D).forEach(m => dibujaMarca(m, ahora));
      ctx.globalAlpha = 1;
    }
    function dibujaMarca(m, ahora) {
      const hv = suave(m.hv), kk = Math.max(m.k, hv), s = m.s + (1 - m.s) * hv, e = s * (0.3 + 0.7 * kk), R = 16 * e, o = m.o;
      const fase = hv > 0 && !QUIETO.matches ? ((ahora - m.t0) / T_DISPARO) % 1 : 0, PI2 = 2 * Math.PI;
      ctx.save(); ctx.translate(m.x, m.y);
      // el haz
      const aH = cl(kk * 1.25 - 0.25) * o;
      if (aH > 0.01) {
        const L = L_HAZ, cx = Math.cos(m.a) * L, sy = Math.sin(m.a) * L;
        ctx.save(); ctx.rotate(m.g); ctx.scale(e, e);
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, L, -m.a, m.a); ctx.closePath();
        ctx.globalAlpha = aH * (0.07 + 0.05 * hv); ctx.fillStyle = G_BLANCO; ctx.fill();
        ctx.save(); ctx.clip();
        const barre = hv > 0 && !QUIETO.matches ? (ahora / T_BARRE % 1) * 5 : 0;
        ctx.beginPath(); for (let x = 4 + barre; x < L; x += 5) { ctx.moveTo(x, -L); ctx.lineTo(x, L); }
        ctx.lineWidth = 1 / e; ctx.globalAlpha = aH * (0.34 + 0.28 * hv); ctx.strokeStyle = G_BLANCO; ctx.stroke();
        ctx.restore();
        ctx.beginPath(); ctx.moveTo(cx, -sy); ctx.lineTo(0, 0); ctx.lineTo(cx, sy); ctx.lineJoin = 'round';
        ctx.lineWidth = 2.6 / e; ctx.globalAlpha = aH * 0.35; ctx.strokeStyle = G_NEGRO; ctx.stroke();   // (que se lea sobre lo claro)
        ctx.lineWidth = 1 / e; ctx.globalAlpha = aH * 0.9; ctx.strokeStyle = G_BLANCO; ctx.stroke();
        ctx.restore();
      }
      // el anillo que sale al disparar
      if (hv > 0 && fase > 0.08 && fase < 0.72) {
        const u = (fase - 0.08) / 0.64, a = fase < 0.12 ? (fase - 0.08) / 0.04 : 1 - (fase - 0.12) / 0.6;
        ctx.beginPath(); ctx.arc(0, 0, R * (1 + 1.3 * (1 - Math.pow(1 - u, 3))) - 0.5, 0, PI2);
        ctx.lineWidth = 1; ctx.globalAlpha = 0.85 * cl(a) * hv; ctx.strokeStyle = '#fff'; ctx.stroke();
      }
      // el punto, de lejos (tapado por el modelo: sin el anillo claro)
      const aP = cl(1 - kk * 1.6) * o;
      if (aP > 0.01) {
        ctx.globalAlpha = aP;
        if (!m.tapada) { ctx.beginPath(); ctx.arc(0, 0, 7.5, 0, PI2); ctx.fillStyle = 'rgba(255,255,255,.24)'; ctx.fill(); }
        ctx.beginPath(); ctx.arc(0, 0, 6.5, 0, PI2); ctx.fillStyle = m.tapada ? 'rgba(8,9,11,.3)' : 'rgba(8,9,11,.42)'; ctx.fill();
        ctx.beginPath(); ctx.arc(0, 0, 3.5, 0, PI2); ctx.fillStyle = '#fff'; ctx.fill();
      }
      // el aro y la camarita, de cerca
      const aA = cl(kk * 2.2 - 0.2) * Math.max(o, hv);
      if (aA > 0.01) {
        ctx.globalAlpha = aA; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.arc(0, 0, R + 0.5, 0, PI2); ctx.strokeStyle = 'rgba(255,255,255,.16)'; ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, R - 0.5, 0, PI2); ctx.fillStyle = 'rgba(8,9,11,' + (0.5 + 0.18 * hv).toFixed(3) + ')'; ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,.92)'; ctx.stroke();
      }
      const aI = cl(kk * 2.2 - 1.2) * Math.max(o, hv);
      if (aI > 0.01) {
        const si = s * (0.5 + 0.5 * kk) * 0.75, lente = 1 + (obtura(fase) - 1) * hv;   // (24 → 18 px)
        ctx.save(); ctx.translate(0, -0.5); ctx.scale(si, si); ctx.translate(-12, -12);
        ctx.globalAlpha = aI; ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = '#fff';
        ctx.stroke(cuerpoCam);
        ctx.beginPath(); ctx.arc(CAM_LENTE[0], CAM_LENTE[1], CAM_LENTE[2] * lente, 0, PI2); ctx.stroke();
        ctx.restore();
      }
      // el número (ya crecida) y, con el cursor, el nombre con su aura, como los rótulos del visor
      ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      const aN = cl(m.k * 2.5 - 1.5) * o * (1 - hv);
      if (aN > 0.01) {
        const nx = R * 0.7 + 2, ny = -R * 0.7 - 12;
        ctx.font = '500 10px ' + FUENTE; ctx.letterSpacing = '1.2px';
        ctx.globalAlpha = aN; ctx.lineWidth = 3; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.5)'; ctx.strokeText(m.v.n, nx, ny);
        ctx.fillStyle = '#fff'; ctx.fillText(m.v.n, nx, ny);
      }
      if (hv > 0.01) {
        const lx = R + 8 - 4 * (1 - hv), ly = -31, t1 = ('Vista FR · ' + m.v.n).toUpperCase();
        ctx.font = '400 9.5px ' + FUENTE; ctx.letterSpacing = '1.14px'; const w1 = ctx.measureText(t1).width;
        ctx.font = '400 13px ' + FUENTE; ctx.letterSpacing = '0px'; const w2 = ctx.measureText(m.v.nombre).width;
        const ew = Math.max(w1, w2) + 48, eh = 59;
        ctx.save(); ctx.translate(lx - 26 + ew / 2, ly - 12 + eh / 2); ctx.scale(ew / 2, eh / 2);
        const au = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        au.addColorStop(0, 'rgba(4,4,4,.66)'); au.addColorStop(0.55, 'rgba(4,4,4,.46)'); au.addColorStop(1, 'rgba(4,4,4,0)');
        ctx.globalAlpha = hv; ctx.fillStyle = au; ctx.beginPath(); ctx.arc(0, 0, 1, 0, PI2); ctx.fill();
        ctx.restore();
        ctx.globalAlpha = hv; ctx.shadowColor = '#000'; ctx.shadowBlur = 6;
        ctx.font = '400 9.5px ' + FUENTE; ctx.letterSpacing = '1.14px'; ctx.fillStyle = 'rgba(255,255,255,.66)'; ctx.fillText(t1, lx, ly);
        ctx.font = '400 13px ' + FUENTE; ctx.letterSpacing = '0px'; ctx.fillStyle = '#fff'; ctx.fillText(m.v.nombre, lx, ly + 14);
        ctx.shadowBlur = 0; ctx.shadowColor = 'rgba(0,0,0,0)';
      }
      ctx.restore();
    }
    // el cursor: se prueba contra cada camarita (la más cercana a él gana); encima, crece entera y dispara
    let rafH = 0, abajo = null, cursorAntes = null;
    function cuadroHover(ahora) {
      rafH = 0;
      let sigue = !!encima;
      MARCAS.forEach(m => {
        const meta = m === encima ? 1 : 0, dt = Math.max(0, ahora - m.tU) / T_HOVER;
        if (m.hv !== meta) { m.hv = meta ? Math.min(1, m.hv + dt) : Math.max(0, m.hv - dt); sigue = true; }
        m.tU = ahora;
      });
      if (ahora - yaDibujo > 4) dibuja(wL || trabajo.clientWidth || 1, hL || trabajo.clientHeight || 1);   // (si el modelo no lo hizo ya)
      if (sigue && activo && estado === 'libre') rafH = requestAnimationFrame(cuadroHover);
    }
    function pideHover() { if (!rafH) { const t = performance.now(); MARCAS.forEach(m => { m.tU = t; }); rafH = requestAnimationFrame(cuadroHover); } }
    function marcaEn(ev) {
      const r = trabajo.getBoundingClientRect(), px = ev.clientX - r.left, py = ev.clientY - r.top;
      let mejor = null, dm = Infinity;
      MARCAS.forEach(m => {
        if (!m.ver) return;
        const hv = suave(m.hv), e = (m.s + (1 - m.s) * hv) * (0.3 + 0.7 * Math.max(m.k, hv)), d = Math.hypot(px - m.x, py - m.y);
        if (d < Math.max(13, 16 * e + 3) && d < dm) { mejor = m; dm = d; }
      });
      return mejor;
    }
    function ponEncima(m) {
      if (m === encima) return;
      encima = m;
      const c = renderer.domElement;
      if (m) { m.t0 = performance.now(); if (cursorAntes === null) cursorAntes = c.style.cursor; c.style.cursor = 'pointer'; }
      else if (cursorAntes !== null) { c.style.cursor = cursorAntes; cursorAntes = null; }
      pideHover();
    }
    // (en la captura de la ventana: lo que cae en una camarita no le llega al visor —no gira ni selecciona lo de atrás—)
    const libre = () => activo && estado === 'libre';
    const sobre = ev => libre() && ev.target === renderer.domElement ? marcaEn(ev) : null;
    const alMover = ev => ponEncima(ev.buttons ? null : sobre(ev));
    const alBajar = ev => { const m = sobre(ev); if (!m) return; abajo = m; ev.stopPropagation(); ev.preventDefault(); };
    const alSubir = ev => { if (!abajo) return; const a = abajo; abajo = null; if (ev.target !== renderer.domElement) return; ev.stopPropagation(); if (sobre(ev) === a) ir(a.v); };
    const alClic = ev => { if (sobre(ev)) { ev.stopPropagation(); ev.preventDefault(); } };
    const alSalir = () => ponEncima(null);
    window.addEventListener('pointermove', alMover, { capture: true, passive: true });
    window.addEventListener('pointerdown', alBajar, true);
    window.addEventListener('pointerup', alSubir, true);
    window.addEventListener('click', alClic, true);
    window.addEventListener('dblclick', alClic, true);
    trabajo.addEventListener('pointerleave', alSalir);
    const barra = document.createElement('nav');
    barra.className = 'ia-barra'; barra.setAttribute('aria-label', 'Vistas FR');
    let plegada = false; try { plegada = sessionStorage.getItem('atlampa-vistas-ia-barra') === 'plegada'; } catch (e) { /* sin almacenamiento */ }
    barra.innerHTML = '<button class="ia-barra__tirador" type="button" aria-expanded="true">Vistas FR</button><div class="ia-barra__carril">' +
      '<button class="ia-barra__flecha ia-barra__flecha--izq" type="button" aria-label="Vistas anteriores"></button><div class="ia-barra__lista"></div>' +
      '<button class="ia-barra__flecha ia-barra__flecha--der" type="button" aria-label="Vistas siguientes"></button></div>';
    const lista = barra.querySelector('.ia-barra__lista'), tirador = barra.querySelector('.ia-barra__tirador');
    // las flechas: si no caben todas, recorren la barra de a casi un ancho (y la rueda del ratón también la recorre);
    // en cada punta, la flecha de ese lado se apaga
    const [izq, der] = barra.querySelectorAll('.ia-barra__flecha');
    function ponTopes() { izq.disabled = lista.scrollLeft <= 2; der.disabled = lista.scrollLeft + lista.clientWidth >= lista.scrollWidth - 2; }
    function ponFlechas() {
      if (!barra.classList.contains('ia-barra--ver') || plegada) return;
      barra.classList.remove('ia-barra--desborda');   // (se mide sin ellas: con ellas la lista queda más angosta)
      const desborda = lista.scrollWidth > lista.clientWidth + 2;
      barra.classList.toggle('ia-barra--desborda', desborda);
      if (desborda) ponTopes();
    }
    // (con su propio paso de 0.38 s: el desplazamiento suave del navegador tardaba de 1.5 a 2 s; dos clics seguidos suman)
    let rafB = 0, metaB = null;
    function recorre(s) {
      const de = lista.scrollLeft, max = lista.scrollWidth - lista.clientWidth;
      const a = Math.max(0, Math.min(max, (metaB === null ? de : metaB) + s * Math.max(80, lista.clientWidth * 0.8)));
      cancelAnimationFrame(rafB); metaB = a;
      if (QUIETO.matches) { lista.scrollLeft = a; metaB = null; return; }
      const t0 = performance.now();
      (function paso(t) {
        const k = Math.min(1, (t - t0) / 380);
        lista.scrollLeft = de + (a - de) * (1 - Math.pow(1 - k, 3));
        if (k < 1) rafB = requestAnimationFrame(paso); else metaB = null;
      })(t0);
    }
    izq.addEventListener('click', () => recorre(-1));
    der.addEventListener('click', () => recorre(1));
    lista.addEventListener('scroll', ponTopes, { passive: true });
    lista.addEventListener('wheel', ev => {
      const d = Math.abs(ev.deltaY) > Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
      if (!d || lista.scrollWidth <= lista.clientWidth + 2) return;
      ev.preventDefault(); cancelAnimationFrame(rafB); metaB = null; lista.scrollLeft += d;
    }, { passive: false });
    window.addEventListener('resize', ponFlechas);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(ponFlechas);
    /* (2026-12-11) Predio → uso → imagen: el carrete va agrupado por uso; en un apartado o con un uso aislado sólo
       quedan las de ese uso (‹ › y las flechas recorren lo que se ve). Al detener el ratón sobre una miniatura, la
       imagen se empieza a bajar: al elegirla ya está. */
    const grupos = {};
    let tPre = 0;
    const minis = VISTAS.map(v => {
      if (v.uso && !grupos[v.uso]) {
        const g = document.createElement('span');
        g.className = 'ia-grupo'; g.textContent = (USOS.find(u => u[0] === v.uso) || [0, ''])[1];
        lista.appendChild(g); grupos[v.uso] = g;
      }
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'ia-mini'; b.title = v.lugar; b.setAttribute('aria-label', v.lugar);
      const primera = v.uso && !grupos[v.uso].dataset.lleno;
      if (primera) grupos[v.uso].dataset.lleno = '1';
      b.innerHTML = '<img src="renders-ia/mini/' + v.n + '.jpg' + VER + '" alt="" loading="lazy" decoding="async">' +
        (primera ? '<em class="ia-mini__uso">' + grupos[v.uso].textContent + '</em>' : '');
      // (2026-12-10) el carrete está también sin el render: tocar una imagen lo prende y vuela a ella
      b.addEventListener('click', () => {
        const p = window.AtlampaPagina;
        if (galeriaCel() && !activo) { abreGaleria(v); return; }   // (cel: la foto directo, sin armar el render)
        if (p && p.aislado && p.aislado() && p.saleAislado) p.saleAislado();
        if (!activo && p) { p.render(true); renderPorVista = true; }
        ir(v);
      });
      b.addEventListener('pointerenter', ev => { if (ev.pointerType !== 'mouse') return; clearTimeout(tPre); tPre = setTimeout(() => textura(v), 160); });
      b.addEventListener('pointerleave', () => clearTimeout(tPre));
      lista.appendChild(b);
      return b;
    });
    function pliega(si) {
      plegada = !!si; barra.classList.toggle('plegada', plegada); tirador.setAttribute('aria-expanded', String(!plegada));
      try { sessionStorage.setItem('atlampa-vistas-ia-barra', plegada ? 'plegada' : 'abierta'); } catch (e) { /* sin almacenamiento */ }
      ponFlechas();
    }
    tirador.addEventListener('click', () => pliega(!plegada));
    // (2026-12-10, Gabriel) sin «Vistas FR» ni flechas: el carrete siempre abierto, chico, y se apaga si no se toca
    pliega(false);
    let tViva = 0;
    const despierta = () => { barra.classList.add('ia-barra--viva'); clearTimeout(tViva); tViva = setTimeout(() => barra.classList.remove('ia-barra--viva'), 2600); };
    ['pointerdown', 'pointermove', 'focusin'].forEach(t => barra.addEventListener(t, despierta, { passive: true }));
    lista.addEventListener('scroll', despierta, { passive: true });
    document.body.appendChild(barra);
    const rotulo = document.createElement('div');
    rotulo.className = 'ia-rotulo';
    // (2026-12-10) ‹ › a la vista en el rótulo: en el celular no hay flechas del teclado y en escritorio se descubren solas
    /* (2026-12-10, Gabriel) el mismo menú con y sin render: abajo, dónde estás (texto libre, sin número), ‹ › y
       volver; «Herramientas» abre la barra de menús de siempre (body.menu-abierto). El nombre de la vista sale ya
       con el render armado, no mientras vuela o carga. */
    rotulo.innerHTML = '<div class="ia-rotulo__texto"><span></span></div>' +
      '<div class="ia-rotulo__nav"><button class="ia-paso" type="button" data-ia-paso="-1" aria-label="Vista anterior">‹</button>' +
      '<button class="ia-paso" type="button" data-ia-paso="1" aria-label="Vista siguiente">›</button></div>' +
      '<button class="ia-volver" type="button">Volver<kbd>Esc</kbd></button>' +
      '<button class="ia-datos" type="button" title="Datos de lo que estás viendo">Datos</button>' +
      '<button class="ia-mas" type="button" aria-expanded="false" title="Herramientas">Herramientas</button>';
    const volver = rotulo.querySelector('.ia-volver'), mas = rotulo.querySelector('.ia-mas'), datos = rotulo.querySelector('.ia-datos');
    // «Volver»: a donde se estaba antes de la primera imagen, como se estaba (si el render lo prendió el carrete, se apaga)
    volver.addEventListener('click', () => {
      if (galeria) { cierraGaleria(); return; }
      if (estado === 'render') vuelve();
      else if (estado === 'libre' && antes) vuelve();
      else if (estado === 'libre' && activo && window.AtlampaPagina) window.AtlampaPagina.render(false);
    });
    // los datos de donde se está: el mismo panel del punto blanco (atlampa-pagina.js), que aquí ya no se ve suelto
    datos.addEventListener('click', () => { const d = document.querySelector('.hud-dato-punto'); if (d) d.click(); });
    // (2026-12-13) un panel a la vez: cualquier botón del rótulo que no sea Datos cierra los datos antes de actuar
    rotulo.addEventListener('click', ev => {
      const b = ev.target.closest('button');
      if (b && b !== datos && window.AtlampaPagina && window.AtlampaPagina.datos) window.AtlampaPagina.datos(false);
    }, true);
    mas.addEventListener('click', () => {
      const si = !document.body.classList.contains('menu-abierto');
      document.body.classList.toggle('menu-abierto', si); mas.setAttribute('aria-expanded', String(si));
    });
    rotulo.querySelectorAll('[data-ia-paso]').forEach(b => b.addEventListener('click', () => { paraRecorrido(); paso(+b.getAttribute('data-ia-paso')); }));
    document.body.appendChild(rotulo);
    document.body.classList.add('menu-simple');
    // (entrar o salir de un uso aislado cambia lo que muestra el carrete)
    const obs = new MutationObserver(() => { filtra(); if (estado === 'libre') ponRotulo(null); });
    obs.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    // (qué se ve sin vista: el predio o el apartado, del título de la página: «Atlampa · Industria»)
    const ESCENA = document.body.getAttribute('data-escena') || 'general';
    function que() {
      const p = window.AtlampaPagina, a = p && p.aislado ? p.aislado() : null;
      return NOMBRE_USO[a || ESCENA] || ((document.title.split('·')[1] || '').trim() || 'El modelo');
    }
    function ponRotulo(v) {
      if (galeria && !v) v = actual;
      const libre = estado === 'libre', n = visibles().length;
      const txt = v ? v.lugar : libre ? (antes && activo ? 'Explorando desde la imagen' : que() + ' · ' + n + (n === 1 ? ' imagen objetivo' : ' imágenes objetivo')) : '';
      rotulo.querySelector('span').textContent = txt;
      rotulo.classList.toggle('ia-rotulo--texto', !!txt);
      rotulo.classList.toggle('ia-rotulo--vista', !!v);
      rotulo.classList.toggle('ia-rotulo--libre', libre);
      volver.firstChild.textContent = v || (libre && antes) ? 'Volver' : 'Quitar render';
      volver.hidden = !(v || (libre && (antes || activo)));
      const dp = document.querySelector('.hud-dato-punto');
      datos.hidden = !dp || dp.hidden;
      rotulo.classList.add('ia-rotulo--ver');
    }
    // el uso de donde se está (un apartado o el uso aislado); sin vistas propias, todas
    let usoAhora = null, renderPorVista = false;
    function usoActual() {
      const p = window.AtlampaPagina, a = p && p.aislado ? p.aislado() : null;
      const u = a || (ESCENA !== 'general' ? ESCENA : null);
      return u && VISTAS.some(v => v.uso === u) ? u : null;
    }
    const visibles = () => usoAhora ? VISTAS.filter(v => v.uso === usoAhora) : VISTAS;
    function filtra() {
      const u = usoActual();
      if (u === usoAhora && filtra.hecho) return;
      usoAhora = u; filtra.hecho = true;
      minis.forEach((b, i) => { b.hidden = !!u && VISTAS[i].uso !== u; });
      Object.keys(grupos).forEach(k => { grupos[k].hidden = !!u && k !== u; });
      barra.classList.toggle('ia-barra--uso', !!u);
      if (estado === 'libre') ponRotulo(null);
    }
    function paso(s) {
      const L = visibles(), v = pendiente || actual, j = v ? L.indexOf(v) : -1;
      const k = j < 0 ? (s > 0 ? 0 : L.length - 1) : (j + s + L.length) % L.length;
      if (galeria) { abreGaleria(L[k], s); return; }
      ir(L[k]);
      const sig = L[(k + s + L.length) % L.length]; if (sig) setTimeout(() => textura(sig), 2500);   // (la que sigue, ya bajando)
    }

    /* ---------- la foto en pantallas angostas: una ventana que se mueve con el celular (2026-12-10) ----------
       El render es 16:9; en un celular vertical la toma (que llena el alto) dejaba ver sólo el tercio del centro.
       Ya armado el render, encima va la misma imagen como foto, un poco más cerrada que la toma (LENTE: de ~35 a ~40 mm
       equivalentes en vertical, un lente normal) para tener margen arriba y abajo; arrastrar mueve el punto de mira por
       la imagen (2026-12-10: sin giroscopio). Deslizar rápido a los lados = otra vista; tocar = la
       foto completa (y otra vez, de vuelta); en la completa, deslizar hacia abajo = volver al modelo. Al girar el celular
       a horizontal la foto se va y queda la toma a pantalla completa, como en escritorio. */
    const LENTE = 1.15;
    const foto = document.createElement('div');
    foto.className = 'ia-foto';
    foto.innerHTML = '<div class="ia-foto__fondo"></div><div class="ia-foto__marco"><img class="ia-foto__img" alt="" draggable="false"></div>' +
      '<p class="ia-foto__pista"></p>';
    document.body.appendChild(foto);
    const fotoImg = foto.querySelector('.ia-foto__img'), fotoFondo = foto.querySelector('.ia-foto__fondo'), fotoPista = foto.querySelector('.ia-foto__pista');
    let fotoV = null, completa = false, ox = 0, oy = 0, mx = 0, my = 0, rafF = 0;
    const angosta = () => (trabajo.clientWidth || 1) / (trabajo.clientHeight || 1) < ASP_IMG * 0.82;
    const W_ = () => trabajo.clientWidth || 1, H_ = () => trabajo.clientHeight || 1;
    // escala de la toma (la imagen llena el alto) contra la foto completa (llena el ancho)
    const escalaToma = () => (H_() * ASP_IMG) / W_();
    const escalaVer = () => completa ? 1 : escalaToma() * LENTE;
    const lim = () => { const s = escalaVer(); return [Math.max(0, (W_() * s - W_()) / 2), Math.max(0, (W_() * s / ASP_IMG - H_()) / 2)]; };
    function ponFoto(s, x, y, anima) {
      fotoImg.style.transition = anima ? 'transform .55s cubic-bezier(.2,.7,.2,1)' : 'none';
      fotoImg.style.transform = 'translate3d(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px,0) scale(' + s.toFixed(4) + ')';
    }
    // el punto de mira sigue a su meta con un poco de inercia
    function sigueMira() {
      rafF = 0;
      if (!fotoV || completa) return;
      const [lx, ly] = lim();
      mx = Math.max(-lx, Math.min(lx, mx)); my = Math.max(-ly, Math.min(ly, my));
      ox += (mx - ox) * 0.18; oy += (my - oy) * 0.18;
      ponFoto(escalaVer(), ox, oy, false);
      if (Math.abs(mx - ox) > 0.3 || Math.abs(my - oy) > 0.3) rafF = requestAnimationFrame(sigueMira);
    }
    const pideMira = () => { if (!rafF) rafF = requestAnimationFrame(sigueMira); };
    // (2026-12-10, Gabriel: «quita eso de navegar con el movimiento del cel»: sin giroscopio; se arrastra)
    const ponPista = () => {
      fotoPista.textContent = completa ? 'Toca para acercar · desliza hacia abajo para volver al modelo'
        : 'Arrastra para mirar · desliza rápido para otra vista · toca para verla completa';
    };
    function muestraFoto(v) {
      if (!v || !angosta()) { quitaFoto(false); return; }
      const src = 'renders-ia/' + v.n + '.jpg' + VER;
      fotoV = v; completa = galeria; ox = oy = mx = my = 0; foto.classList.toggle('ia-foto--completa', galeria);
      fotoFondo.style.backgroundImage = 'url("' + src + '")';
      const pon = () => {
        if (fotoV !== v) return;
        if (!galeria) ponFoto(escalaToma(), 0, 0, false);   // (igual que la toma que está debajo: no se nota el cambio)
        foto.classList.add('ia-foto--ver'); document.body.classList.add('ia-foto-ver');
        ponPista();
        requestAnimationFrame(() => requestAnimationFrame(() => { if (fotoV === v) { ponFoto(galeria ? 1 : escalaVer(), 0, 0, !QUIETO.matches); foto.classList.add('ia-foto--abierta'); } }));
      };
      if (fotoImg.getAttribute('src') === src && fotoImg.complete) pon();
      else { fotoImg.onload = pon; fotoImg.src = src; }
    }
    // al salir regresa al tamaño de la toma, para que el render que se deshace debajo siga sin salto
    function quitaFoto(anima) {
      if (!fotoV) return;
      fotoV = null; fotoImg.onload = null; cancelAnimationFrame(rafF); rafF = 0;
      foto.classList.remove('ia-foto--abierta'); document.body.classList.remove('ia-foto-ver');
      if (anima && !QUIETO.matches) {
        ponFoto(escalaToma(), 0, 0, true);
        setTimeout(() => { if (!fotoV) foto.classList.remove('ia-foto--ver'); }, 420);
      } else foto.classList.remove('ia-foto--ver');
    }
    /* ---------- la galería del cel (2026-12-14, Gabriel: «una interfaz mucho más simple para las imágenes») ----------
       En un celular (táctil y angosto), tocar una miniatura abre la foto directo, completa, sin prender el render
       ni volar: armar el render costaba 14–18 s de página trabada en un cel de gama media. Deslizar a los lados =
       otra foto; tocar = acercar (y arrastrar para recorrerla); deslizar abajo o «Volver» = de vuelta al modelo, tal
       como estaba. Con el render ya prendido (desde Herramientas) sigue el camino de siempre. */
    let galeria = false;
    const galeriaCel = () => window.matchMedia('(pointer: coarse)').matches && angosta();
    function abreGaleria(v, dir) {
      if (!v) return;
      galeria = true; actual = v;
      minis.forEach((b, i) => b.classList.toggle('activa', VISTAS[i] === v));
      document.body.classList.add('ia-galeria', 'ia-en-vista');
      fotoV = null;   // (para que muestraFoto la ponga aunque ya hubiera una)
      muestraFoto(v);
      completa = true; foto.classList.add('ia-foto--completa'); ponPista();
      if (dir) { fotoImg.style.transition = 'none'; fotoImg.style.transform = 'translate3d(' + (dir > 0 ? 40 : -40) + 'px,0,0) scale(1)'; }
      ponRotulo(v);
      // la siguiente ya bajando
      const L = visibles(), j = L.indexOf(v), sig = L[(j + 1) % L.length];
      if (sig) { const im = new Image(); im.src = 'renders-ia/' + sig.n + '.jpg' + VER; }
    }
    function cierraGaleria() {
      if (!galeria) return;
      galeria = false; actual = null;
      quitaFoto(true);
      minis.forEach(b => b.classList.remove('activa'));
      document.body.classList.remove('ia-galeria', 'ia-en-vista');
      ponRotulo(null);
    }
    function alternaCompleta() {
      completa = !completa;
      foto.classList.toggle('ia-foto--completa', completa);
      if (completa) ponFoto(1, 0, 0, true);
      else { ox = oy = mx = my = 0; ponFoto(escalaVer(), 0, 0, true); }
      ponPista();
    }
    const alCambiarTam = () => {
      if (estado !== 'render') return;
      if (!angosta()) quitaFoto(false);
      else if (!fotoV) muestraFoto(actual);
      else { ponFoto(escalaVer(), completa ? 0 : ox, completa ? 0 : oy, false); pideMira(); }
    };
    window.addEventListener('resize', alCambiarTam);
    // los gestos sobre la foto
    let toque = null;
    foto.addEventListener('pointerdown', ev => {
      if (!fotoV) return;
      toque = { x: ev.clientX, y: ev.clientY, t: performance.now(), mx, my, id: ev.pointerId };
      try { foto.setPointerCapture(ev.pointerId); } catch (e) { /* (sin captura) */ }
    });
    foto.addEventListener('pointermove', ev => {
      if (!toque || ev.pointerId !== toque.id) return;
      const dx = ev.clientX - toque.x, dy = ev.clientY - toque.y;
      if (completa) { ponFoto(1, dx * 0.3, Math.max(0, dy) * 0.4, false); return; }
      mx = toque.mx + dx; my = toque.my + dy; pideMira();
    });
    const sueltaToque = ev => {
      if (!toque || ev.pointerId !== toque.id) return;
      const dx = ev.clientX - toque.x, dy = ev.clientY - toque.y, dt = Math.max(1, performance.now() - toque.t);
      toque = null;
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10 && dt < 350) { alternaCompleta(); return; }
      const rapido = Math.abs(dx) > 90 && Math.abs(dx) / dt > 0.9;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) && (completa || rapido)) { paraRecorrido(); paso(dx < 0 ? 1 : -1); return; }
      if (completa && dy > 90 && Math.abs(dy) > Math.abs(dx)) { paraRecorrido(); if (galeria) cierraGaleria(); else salir(); return; }
      if (completa) ponFoto(1, 0, 0, true); else ponFoto(escalaVer(), ox, oy, true);
    };
    foto.addEventListener('pointerup', sueltaToque);
    foto.addEventListener('pointercancel', sueltaToque);
    // el velo: mientras se vuela o se ve un render, el ratón no llega al visor; en el render, moverse lo deshace
    const corta = ev => { ev.preventDefault(); ev.stopPropagation(); };
    velo.addEventListener('pointerdown', ev => { corta(ev); paraRecorrido(); if (estado === 'render') salir(); });
    velo.addEventListener('wheel', ev => { corta(ev); paraRecorrido(); if (estado === 'render') salir(); }, { passive: false });
    ['dblclick', 'click', 'contextmenu', 'pointermove', 'pointerup'].forEach(t => velo.addEventListener(t, corta));
    window.addEventListener('keydown', ev => {
      if (estado === 'libre' || !activo) return;
      if (ev.key === 'Escape') { corta(ev); paraRecorrido(); if (estado === 'render') vuelve(); else suelta(); }
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowLeft') {
        corta(ev);
        paso(ev.key === 'ArrowRight' ? 1 : -1);
      }
    }, true);

    /* ---------- estados ---------- */
    let activo = false, estado = 'libre', actual = null, pendiente = null, tok = 0, firmaHecha = '', etiquetas = null;
    function marcaUI() {
      const viendo = estado !== 'libre';
      velo.classList.toggle('ia-velo--ver', viendo);
      trabajo.classList.toggle('ia-viendo', viendo);
      minis.forEach((b, i) => b.classList.toggle('activa', viendo && actual === VISTAS[i]));
      if (viendo && actual) despierta();
      if (viendo && actual) { const b = minis[actual.i], l = lista; if (b.offsetLeft < l.scrollLeft || b.offsetLeft + b.offsetWidth > l.scrollLeft + l.clientWidth) l.scrollTo({ left: b.offsetLeft - (l.clientWidth - b.offsetWidth) / 2, behavior: 'smooth' }); }
      capa.classList.toggle('ia-capa--ver', activo && !viendo);
      barra.classList.toggle('ia-barra--ver', true);   // (2026-12-10: también sin el render)
      document.body.classList.toggle('ia-en-vista', viendo);
      filtra();
      ponRotulo(estado === 'render' ? actual : null);
      ponFlechas();
      if (viendo || !activo) { ponEncima(null); abajo = null; MARCAS.forEach(m => { m.hv = 0; }); dibuja(wL || 1, hL || 1); }
      op.pide();   // (de vuelta en libre, un cuadro más pone las camaritas donde van aunque la cámara no se mueva)
    }
    // los rótulos de las calles se ocultan (las vistas se sacaron sin ellos) y vuelven al salir
    function ocultaEtiquetas() {
      if (etiquetas) return;
      etiquetas = [];
      escena.traverse(o => { if (o.name === 'nombres' && o.visible) { etiquetas.push(o); o.visible = false; } });
    }
    function regresaEtiquetas() { if (etiquetas) etiquetas.forEach(o => { o.visible = true; }); etiquetas = null; }
    const avisaPagina = () => window.dispatchEvent(new Event('atlampa-camara'));
    const espera = ms => new Promise(r => setTimeout(r, ms));
    function anima(dur, paso, t) {   // paso(k 0…1) cada cuadro; false si otro turno lo cortó
      return new Promise(res => {
        const t0 = performance.now();
        (function cuadro(ms) {
          if (t !== tok) { res(false); return; }
          const k = Math.min(1, Math.max(0, (ms - t0) / dur));
          paso(k); op.pide();
          if (k < 1) requestAnimationFrame(cuadro); else res(true);
        })(t0);
      });
    }
    // a la perspectiva; si se viene de la axonométrica se abre sin salto (perspectiva(si, suave) del visor) y se
    // vuela cuando acaba
    async function perspectiva(t) {
      if (op.camara() !== op.camP || op.estadoIA().morf < 1) {
        const b = document.querySelector('[data-capa="perspectiva"]');
        if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
      }
      if (op.morfListo) await op.morfListo();
      return t === tok && op.camara() === op.camP && op.estadoIA().morf === 1;
    }
    // la cámara de ahora como { E, D, fov, s, r (recorte), R (distancia al punto que mira) }
    function camaraAhora() {
      const cam = op.camP, e = op.estadoIA(), D = new THREE.Vector3();
      cam.updateMatrixWorld(); cam.getWorldDirection(D);
      if (e.toma) return { E: cam.position.clone(), D, fov: e.toma.fov, s: e.toma.s || 0, r: e.toma.recorte === undefined ? 1 : e.toma.recorte, R: e.toma.lod || 100 };
      return { E: cam.position.clone(), D, fov: e.fov, s: 0, r: 0, R: e.h / Math.tan(e.fov / 2 * RAD) };
    }
    // vuela por el modelo de la cámara de ahora a otra { E, D, fov, s, r, R }: el punto que se mira, la distancia
    // (con el salto de los vuelos del visor), el giro, el fov, la lente y el recorte de la imagen llegan juntos
    function vuelo(b, t) {
      const a = camaraAhora(), az1 = azDe(b.D), el1 = elDe(b.D);
      const C0 = a.E.clone().addScaledVector(a.D, a.R), C1 = b.E.clone().addScaledVector(b.D, b.R), C = new THREE.Vector3();
      const az0 = azDe(a.D), el0 = elDe(a.D), daz = ((((az1 - az0) % 360) + 540) % 360) - 180;
      const h0 = a.R * Math.tan(a.fov / 2 * RAD), h1 = b.R * Math.tan(b.fov / 2 * RAD);
      const salto = Math.min(0.55, C0.distanceTo(C1) / (2.5 * Math.max(h0, h1)));
      const dur = Math.max(1600, Math.min(3400, 1400 + 520 * Math.log2(1 + a.E.distanceTo(b.E) / 40)));
      return anima(dur, k0 => {
        const k = suave(k0);
        C.lerpVectors(C0, C1, k);
        const Rk = a.R * Math.pow(b.R / a.R, k) * (1 + salto * Math.sin(Math.PI * k));
        const az = az0 + daz * k, el = el0 + (el1 - el0) * k, D = dirDe(az, el);
        const fov = a.fov + (b.fov - a.fov) * k, s = a.s + (b.s - a.s) * sm(0.45, 1, k), r = a.r + (b.r - a.r) * sm(0.1, 0.9, k);
        op.camaraIA({ c: C.toArray(), h: Rk * Math.tan(fov / 2 * RAD), az, el, fov },
          { P: C.clone().addScaledVector(D, -Rk), d: D, fov, s, aspecto: ASP_IMG, recorte: r, near: Math.max(0.3, Math.min(Rk * 0.01, 20)), lod: Rk });
      }, t);
    }
    // a la toma exacta de la vista
    async function vuela(v, t) {
      if (!(await perspectiva(t))) return false;
      if (!(await vuelo({ E: v.P, D: v.d, fov: v.fov, s: v.s, r: 1, R: 100 }, t))) return false;
      // la toma exacta; el giro queda como cuando se sacó la vista (lo que se mira a 100 m, el ≥ EL_MIN)
      const elO = Math.max(op.EL_MIN + 0.01, v.el), cO = v.P.clone().addScaledVector(dirDe(v.az, elO), 100);
      op.camaraIA({ c: cO.toArray(), h: 100 * Math.tan(v.fov / 2 * RAD), az: v.az, el: elO, fov: v.fov }, v.toma);
      avisaPagina();
      return true;
    }
    // la cámara libre al salir de la vista: desde P, mirando por el centro del lienzo, sin lente ni recorte y con
    // el fov que ve lo mismo de alto. A la altura del peatón (o del aro) se queda adentro: girar es mirar alrededor
    function camaraLibre() {
      const cam = op.camP, t = op.estadoIA().toma;
      cam.updateMatrixWorld();
      const P = cam.position.clone(), Dc = new THREE.Vector3(0, 0, 0.5).unproject(cam).sub(P).normalize();
      if (!t) return { giro: null, toma: null };
      const w = trabajo.clientWidth || 1, hh = trabajo.clientHeight || 1, r = t.recorte === undefined ? 1 : t.recorte;
      const Hc = (w / hh > ASP_IMG ? w : hh * ASP_IMG) / ASP_IMG, Hi = hh + (Hc - hh) * r;
      const fov = 2 * Math.atan(Math.tan(t.fov / 2 * RAD) * hh / Hi) / RAD, az = azDe(Dc), el = elDe(Dc);
      if (P.y < 20) {
        const h = op.H_INT, dist = h / Math.tan(fov / 2 * RAD), c = P.clone().addScaledVector(Dc, dist);
        return { giro: { c: c.toArray(), h, az, el, fov }, toma: { P, d: Dc, fov, s: 0, aspecto: ASP_IMG, recorte: 0, near: 0.3, lod: dist } };
      }
      const elO = Math.max(op.EL_MIN + 0.01, el), D = dirDe(az, elO), c = P.clone().addScaledVector(D, 100);
      return { giro: { c: c.toArray(), h: 100 * Math.tan(fov / 2 * RAD), az, el: elO, fov }, toma: { P, d: D, fov, s: 0, aspecto: ASP_IMG, recorte: 0, near: 0.3, lod: 100 } };
    }
    // de regreso: ya en el modelo, a pie de calle, la rueda hacia atrás vuela a donde se estaba antes de la primera
    // vista (alejarse de espaldas a la altura del ojo atravesaba los edificios); si se venía de la ortogonal, vuelve a ella
    let antes = null;
    function guardaAntes() {
      const e = op.estadoIA();
      if (!antes || !e.dentro) antes = { c: e.c.clone(), h: e.h, az: e.az, el: Math.max(op.EL_MIN, e.el), fov: e.dentro ? FOV_BASE : e.fov, persp: e.persp };
    }
    function alAlejar() {
      if (!activo || estado !== 'libre' || !antes || !op.estadoIA().dentro || op.camara() !== op.camP) return false;
      regresa();
      return true;
    }
    async function regresa() {
      const t = ++tok, a0 = antes;
      antes = null; estado = 'vuela'; marcaUI();
      const R = a0.h / Math.tan(a0.fov / 2 * RAD), D = dirDe(a0.az, a0.el);
      const ok = await vuelo({ E: a0.c.clone().addScaledVector(D, -R), D, fov: a0.fov, s: 0, r: 0, R }, t);
      if (!ok) return;
      op.camaraIA({ c: a0.c.toArray(), h: a0.h, az: a0.az, el: a0.el, fov: a0.fov }, null);
      estado = 'libre';
      if (renderPorVista && activo && window.AtlampaPagina) { renderPorVista = false; window.AtlampaPagina.render(false); }
      marcaUI();
      if (!a0.persp) { const b = document.querySelector('[data-capa="perspectiva"]'); if (b && b.getAttribute('aria-pressed') === 'true') b.click(); }
      avisaPagina();
    }
    function mezclaToma(a, b, k) {
      return { P: a.P, d: a.d.clone().lerp(b.d, k).normalize(), fov: a.fov + (b.fov - a.fov) * k, s: a.s + (b.s - a.s) * k,
        aspecto: ASP_IMG, recorte: a.recorte + (b.recorte - a.recorte) * k, near: a.near + (b.near - a.near) * k, lod: b.lod };
    }
    async function prepara(v, t) {
      estado = 'entra'; U.uT.value = 0;
      const tex = await textura(v);
      if (t !== tok) return false;
      renderer.initTexture(tex);   // (sube a la tarjeta ya, con la cámara quieta, y no en el primer cuadro de la transición)
      await espera(AJUSTE.quieto);
      if (t !== tok) return false;
      U.tImg.value = tex;
      U.uAj.value.set(v.aj[0], v.aj[1] / 1672, -v.aj[2] / 941, 0);
      profundidad(v);
      return true;
    }
    async function ir(v) {
      if (!activo || !v) return;
      if (estado === 'vuela' || estado === 'entra' || estado === 'sale') { pendiente = v; return; }
      if (estado === 'render' && actual === v) return;
      if (estado === 'libre') guardaAntes();
      const t = ++tok;
      if (estado === 'render') {
        estado = 'sale'; ponRotulo(null); quitaFoto(true);
        if (!(await anima(AJUSTE.cambia, k => { U.uT.value = 1 - k; }, t))) return;
        U.uT.value = 0;
      }
      actual = v; pendiente = null;
      textura(v);   // (la imagen se baja mientras vuela)
      estado = 'vuela'; ocultaEtiquetas(); marcaUI();
      if (!(await vuela(v, t))) { if (t === tok) suelta(); return; }
      const C = window.AtlampaCarga;
      if (C) C.pon('vista', 'Cargando la imagen');
      const ok = await prepara(v, t);
      if (C) C.quita('vista');
      if (!ok) return;
      if (!(await anima(AJUSTE.entra, k => { U.uT.value = k; }, t))) return;
      U.uT.value = 1; estado = 'render'; firmaHecha = ''; op.pide();
      ponRotulo(v);
      muestraFoto(v);
      if (pendiente) { const p = pendiente; pendiente = null; if (p !== v) ir(p); }
    }
    // «Volver»: se deshace el render y la cámara regresa a donde se estaba antes de la primera imagen; si el render lo
    // prendió el carrete, se apaga: se queda todo como estaba
    async function vuelve() {
      paraRecorrido();
      if (estado === 'render') { const t = tok; await salir(); if (tok !== t + 1 || estado !== 'libre') return; }
      if (estado !== 'libre') return;
      if (antes) { const t = tok; await regresa(); if (tok !== t + 1 || estado !== 'libre') return; }
      if (renderPorVista && activo && window.AtlampaPagina) { renderPorVista = false; window.AtlampaPagina.render(false); }
      ponRotulo(null);
    }
    // el render se deshace de lo lejano a lo cercano y la cámara se suelta en el mismo punto
    async function salir() {
      if (estado !== 'render') return;
      const t = ++tok, v = actual, fin = camaraLibre(), de = v.toma;
      estado = 'sale'; ponRotulo(null); pendiente = null; quitaFoto(true);
      const ok = await anima(AJUSTE.sale, k => {
        U.uT.value = 1 - k;
        op.camaraIA(null, mezclaToma(de, fin.toma, sm(0.35, 1, k)));
      }, t);
      if (!ok) return;
      U.uT.value = 0;
      op.camaraIA(fin.giro, null);
      estado = 'libre'; actual = null; regresaEtiquetas(); marcaUI(); avisaPagina();
    }
    // sin animación (se apagó el render, o Esc a medio vuelo)
    function suelta() {
      tok++;
      if (estado === 'libre') return;
      const fin = camaraLibre();
      op.camaraIA(fin.giro, null);
      U.uT.value = 0; estado = 'libre'; actual = null; pendiente = null; antes = null; quitaFoto(false);
      regresaEtiquetas(); ponRotulo(null); marcaUI(); avisaPagina();
    }

    /* ---------- cada cuadro del visor ---------- */
    // con el render a pantalla completa, el modelo no se pinta; el render se vuelve a pintar sólo si cambió el
    // tamaño o la cámara (si no, el lienzo se queda como está)
    function tapa(cam) {
      if (estado !== 'render' || cam !== op.camP) return false;
      renderer.getDrawingBufferSize(tmpS);
      const e = cam.matrixWorld.elements, p = cam.projectionMatrix.elements;
      const firma = tmpS.x + 'x' + tmpS.y + ':' + e.join(',') + ':' + p.join(',');
      if (firma !== firmaHecha) { pintaQuad(cam); firmaHecha = firma; }
      return true;
    }
    let fovTween = null;
    function pinta(cam) {
      if ((estado === 'entra' || estado === 'sale') && U.uT.value > 0 && cam === op.camP) pintaQuad(cam);
      if (estado === 'libre') { ponCamaras(cam); vuelveFov(); }
    }
    // pasada la vista, la perspectiva regresa a su fov de siempre en cuanto uno se aleja de la calle (sin
    // salto: con la misma media altura, la cámara se aleja mientras el fov se cierra)
    function vuelveFov() {
      const e = op.estadoIA();
      if (fovTween || Math.abs(e.fov - FOV_BASE) < 0.05 || e.dentro || e.h < 60 || !op.fovIA) return;
      const f0 = e.fov, t0 = performance.now();
      fovTween = true;
      (function paso(ms) {
        if (estado !== 'libre') { fovTween = null; return; }
        const k = Math.min(1, (ms - t0) / 900);
        op.fovIA(f0 + (FOV_BASE - f0) * sm(0, 1, k));
        if (k < 1) requestAnimationFrame(paso); else fovTween = null;
      })(t0);
    }
    // las camaritas: siempre a la vista, como un punto; desde ~200 m de la toma crecen hasta la camarita con su haz
    // (varias a la vez; --ia-k de 0 a 1). Si el modelo la tapa, se queda el punto, tenue. El haz apunta a donde mira
    // la vista. (La distancia es desde el ojo: en la axonométrica, donde estaría la perspectiva)
    const CERCA = [240, 160];   // m: empieza a crecer, ya completa
    const tv = new THREE.Vector3(), tw = new THREE.Vector3();
    function planta() { return !!document.querySelector('[data-capa="planta"][aria-pressed="true"], [data-capa="nolli"][aria-pressed="true"], [data-capa="corte"][aria-pressed="true"]'); }
    let firmaCam = '', tVis = 0;
    function ponCamaras(cam, yaVista) {
      if (!activo || estado !== 'libre') return;
      const w = trabajo.clientWidth || 1, h = trabajo.clientHeight || 1, nada = planta(), E = op.estadoIA().ojo;
      cam.updateMatrixWorld();
      let candidatas = 0;
      MARCAS.forEach(m => {
        const v = m.v, D = E.distanceTo(v.P);
        let o = nada ? 0 : sm(3, 9, D);   // (parado en la toma, no)
        if (o > 0.02 && cam.isPerspectiveCamera && tv.copy(v.P).applyMatrix4(cam.matrixWorldInverse).z > -0.5) o = 0;   // (detrás)
        let x = 0, y = 0;
        if (o > 0.02) {
          tv.copy(v.P).project(cam); x = (tv.x + 1) / 2 * w; y = (1 - tv.y) / 2 * h;
          if (x < -60 || x > w + 60 || y < -60 || y > h + 60) o = 0;
        }
        m.ver = o > 0.02;
        if (!m.ver) { if (m === encima) ponEncima(null); return; }
        candidatas++;
        m.k = v.tapada ? 0 : sm(CERCA[0], CERCA[1], D);
        // (y ya crecida, más grande mientras más cerca: a pie de calle todas caen en el horizonte y así se leen en fondo)
        m.s = 1 - 0.32 * m.k * (1 - sm(CERCA[1], 25, D));
        m.o = v.tapada ? o * 0.45 : o; m.tapada = !!v.tapada; m.x = x; m.y = y; m.D = D;
        // el haz, sobre el piso de la toma (a la altura del ojo todo cae en el horizonte): hacia arriba si la vista
        // mira hacia el fondo, hacia abajo si mira hacia uno
        tw.set(v.P.x, v.P.y - 1.6, v.P.z).project(cam);
        const gx = tw.x, gy = tw.y;
        tw.set(v.P.x + v.d.x * 8, v.P.y - 1.6, v.P.z + v.d.z * 8).project(cam);
        m.g = Math.atan2(-(tw.y - gy) * h, (tw.x - gx) * w);
      });
      dibuja(w, h);
      // con la cámara quieta (240 ms) se revisa qué camaritas tapa el modelo
      if (yaVista) return;
      const firma = cam.matrixWorld.elements.join(',') + cam.projectionMatrix.elements.join(',');
      if (firma === firmaCam) return;
      firmaCam = firma; clearTimeout(tVis);
      if (candidatas) tVis = setTimeout(() => { const c = op.camara(); if (activo && estado === 'libre') { haceVis(c); ponCamaras(c, true); } }, 240);
    }
    // (los sombreadores propios se compilan con el visor quieto, poco después de prender el render: si no, el primer
    // uso daba un tirón de ~70 ms)
    let calentado = false, tCal = 0;
    function calienta() {
      if (calentado || !activo || estado !== 'libre') return;
      calentado = true;
      // (cada uno para donde se pinta: la pantalla o su búfer, que cambia la salida del color)
      const rt = renderer.getRenderTarget();
      quad.material = matQ; renderer.setRenderTarget(null); renderer.compile(escQ, camQ);
      quad.material = matLee; renderer.setRenderTarget(rtLee); renderer.compile(escQ, camQ);
      renderer.setRenderTarget(rt); quad.material = matQ;
      haceVis(op.camara());   // (matZ y matVis)
    }
    /* ---------- recorrido (2026-12-08, Gabriel): play / pausa; entra a una vista, la renderiza, la deja RECORRIDO_S
       segundos, la apaga y pasa a la siguiente, sin fin hasta que se pausa (o se mueve el ratón sobre el render, Esc
       o se apaga el render). F8 oculta el botón con todo el HUD; el recorrido sigue. ---------- */
    const RECORRIDO_S = 5;
    let enRecorrido = false, recTok = 0;
    // (el botón es uno solo, en la barra principal de la página: [data-recorrido]; aquí sólo se avisa el estado)
    function marcaRec() { window.dispatchEvent(new CustomEvent('atlampa-recorrido', { detail: { activo: enRecorrido } })); }
    function paraRecorrido() { if (!enRecorrido) return; enRecorrido = false; recTok++; marcaRec(); }
    async function recorrido() {
      const t = ++recTok; enRecorrido = true; marcaRec();
      let k = actual ? (actual.i + 1) % VISTAS.length : 0;
      while (enRecorrido && t === recTok && activo) {
        await ir(VISTAS[k]);
        if (!enRecorrido || t !== recTok) break;
        if (estado !== 'render') { await espera(400); if (estado !== 'render') continue; }
        await espera(RECORRIDO_S * 1000);
        if (!enRecorrido || t !== recTok) break;
        await salir();
        k = (k + 1) % VISTAS.length;
      }
    }
    function conRender(si) {
      activo = !!si;
      if (!activo) renderPorVista = false;
      if (!activo) { paraRecorrido(); suelta(); }
      else if (!calentado) { clearTimeout(tCal); tCal = setTimeout(() => (window.requestIdleCallback || setTimeout)(calienta), 2500); }
      marcaUI();
      op.pide();
    }
    function destruye() {
      suelta(); ponEncima(null); cancelAnimationFrame(rafH);
      window.removeEventListener('pointermove', alMover, { capture: true }); window.removeEventListener('pointerdown', alBajar, true);
      window.removeEventListener('pointerup', alSubir, true); window.removeEventListener('click', alClic, true);
      window.removeEventListener('dblclick', alClic, true); trabajo.removeEventListener('pointerleave', alSalir);
      window.removeEventListener('resize', ponFlechas); window.removeEventListener('resize', alCambiarTam);
      obs.disconnect(); capa.remove(); velo.remove(); barra.remove(); rotulo.remove(); foto.remove(); document.body.classList.remove('ia-foto-ver');
      clearTimeout(tVis); clearTimeout(tCal);
      rtProf.dispose(); rtProf.depthTexture.dispose(); rtLee.dispose(); rtVis.dispose(); rtVis.depthTexture.dispose(); rtVisLee.dispose();
      matQ.dispose(); matLee.dispose(); matZ.dispose(); matVis.dispose(); quad.geometry.dispose();
      TEX.forEach(t => t.then(x => x.dispose())); TEX.clear();
    }
    conRender(R.activo());
    return {
      tapa, pinta, suelta, conRender, destruye, alAlejar, recorrido, paraRecorrido, enRecorrido: () => enRecorrido, ir: n => ir(VISTAS.find(v => v.n === String(n).padStart(2, '0'))), salir,
      estado: () => ({ estado, vista: actual ? actual.n : null, uT: U.uT.value }), VISTAS, AJUSTE, U, profundidad, vis: () => haceVis(op.camara()),
      marcas: () => MARCAS.filter(m => m.ver).map(m => ({ n: m.v.n, x: Math.round(m.x), y: Math.round(m.y), k: +m.k.toFixed(2), hv: +m.hv.toFixed(2), tapada: m.tapada })),
      // (para revisar: deja la vista actual a la mitad de la transición, k de 0 a 1, con el modelo en vivo debajo)
      prueba: k => { if (!actual || (estado !== 'render' && estado !== 'entra')) return false; estado = k >= 1 ? 'render' : 'entra'; U.uT.value = k; firmaHecha = ''; op.pide(); return true; }
    };
  }
  window.AtlampaVistasIA = { crea, DATOS };
})();
