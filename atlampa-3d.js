/* ============================================================
   ATLAMPA — el dibujo en 3D (Three.js, WebGL)
   crea(svg, {escena}) → vista, capa, acerca… (la interfaz que usa el
   tablero, atlampa-pagina.js). La geometría se arma UNA vez
   en coordenadas del mundo y la tarjeta de video sólo mueve la cámara: girar
   no recalcula nada. Las líneas ocultas las resuelve el depth buffer.

   Datos y cálculos del sitio: atlampa-geo.js (window.AtlampaGeo): naves
   recortadas por el aro, plantas, árboles, sol, laguna, minimapa…

   Mundo: x = u − CEN.u (este-oeste del modelo), y = z (arriba),
          z = −(v − CEN.v). La cámara usa el mismo azimut y altura que el SVG.

   Estilos: cada cosa tiene un papel (suelo, predio, verde, agua, proyecto,
   módulos, vegetación…). Un estilo es una tabla papel → relleno, rayado y
   arista; cambiar de estilo es cambiar uniforms, no geometría.
     rayado  como la referencia: sin grises, el tono es la densidad de un
             rayado fino (más luz = más rayas); aristas blancas; perspectiva.
     plano   el de siempre: rellenos grises con luz y sombra, aristas.

   Fase 1: sitio, naves, industria, cultura, aro, módulos,
   paisaje, estructura, estacionamiento (en rayos X) y sol. Pendiente:
   contexto urbano, personas, flujos, árboles de banqueta, rótulos de calles.
   ============================================================ */
import * as THREE from 'three';

const G = window.AtlampaGeo;
// Extras (fase 2: contexto urbano, árboles de banqueta, postes, flujos,
// rótulos de calles) en su propio archivo; si no está, el motor sigue igual.
const ESC_AUTO = 1;   // Gabriel (2026-11-30): autos a escala estricta también de lejos
const VER = import.meta.url.split('?')[1] || '';
// los módulos se piden a la vez, no uno tras otro (2026-11-30: carga más corta)
// (2026-12-01) toda falla se reporta a la página (atlampa-pagina.js la muestra y la cuenta): nada se pierde en silencio
const falla = (donde, e) => {
  console.error('[Atlampa] ' + donde, e);
  window.dispatchEvent(new CustomEvent('atlampa:falla', { detail: { donde, mensaje: String((e && e.message) || e) } }));
};
// la última vez que la mano tocó, giró o hizo zoom (lo usa el trabajo de fondo para no estorbar; 2026-12-14)
let tMano = -1e9;
['pointerdown', 'pointermove', 'wheel', 'touchstart', 'touchmove', 'keydown'].forEach(t => window.addEventListener(t, ev => {
  if (t !== 'pointermove' || ev.buttons || ev.pointerType === 'touch') tMano = performance.now();
}, { capture: true, passive: true }));
const imp = (f, fin, aviso) => import('./' + f + (VER ? '?' + VER : '')).then(fin || (m => m), e => { falla(aviso || ('No cargó ' + f), e); return null; });
const [TEXTO_MOD, AUTOS, EXTRAS, VIVIENDA4_MOD, CULTURA_DET, PERSONAS_MOD, PERSONAS_DAT] = await Promise.all([
  imp('atlampa-texto.js'),   // textos 3D hundidos (utilidad compartida)
  imp('atlampa-autos.js', null, 'Sin autos:'),
  imp('atlampa-3d-ctx.js'),
  imp('atlampa-3d-vivienda4.js', null, 'Sin detalle de vivienda 4:'),
  // Arte y cultura detallado (arte_y_cultura_concepto.html, por herramientas/prepara-cultura.py): va en todas las escenas, en lugar de los pabellones simples.
  imp('atlampa-3d-cultura.js', null, 'Sin arte y cultura detallado:'),
  imp('atlampa-personas.js', null, 'Sin personas 3D:'),
  imp('atlampa-personas-datos.js', m => m.default, 'Sin rutas de personas:')
]);
const { PB, GU, GF, S, HE, CEN, PIEZAS, ANILLO, CORTE, COLUMNAS, ESPUELA, ESP_FIN, CULTURA, PLAZA_C, GIRO, MOD, EST, PAI, MEX, MEY } = G;
// El mercado de Gabriel (Rhino, por herramientas/prepara-mercado.py): sólo en el apartado Comercio
const MERC = window.ATLAMPA_MERCADO || null;
// La estructura de acero de la vivienda (ponerestructura_LRFD_v2.3dm, por herramientas/prepara-estructura.py): capa Estructura
const ESTR = window.ATLAMPA_ESTRUCTURA || null;
// La industria del usuario (Rhino: industry_geometry/upload, por herramientas/prepara-industria.py): reemplaza el prisma simple
const IND = window.ATLAMPA_INDUSTRIA || null;
const INFRA = window.ATLAMPA_INFRAESTRUCTURA || null;
// Los binarios se cargan en paralelo al módulo. Conservamos las referencias
// del manifiesto; `crea` se llama cuando Promise.all ya completó las cargas.
const BIM = window.ATLAMPA_REVIT || null;
const VIVIENDA4 = window.ATLAMPA_VIVIENDA4 || null;
const RAD = Math.PI / 180;
// caja [u0, v0, u1, v1] menos otra caja: las (hasta 4) cajas que quedan
function menosCaja(c, h) {
  if (h[0] >= c[2] || h[2] <= c[0] || h[1] >= c[3] || h[3] <= c[1]) return [c];
  const r = [], v0 = Math.max(c[1], h[1]), v1 = Math.min(c[3], h[3]);
  if (h[1] > c[1]) r.push([c[0], c[1], c[2], h[1]]);
  if (h[3] < c[3]) r.push([c[0], h[3], c[2], c[3]]);
  if (h[0] > c[0]) r.push([c[0], v0, h[0], v1]);
  if (h[2] < c[2]) r.push([h[2], v0, c[2], v1]);
  return r.filter(q => q[2] - q[0] > 1e-3 && q[3] - q[1] > 1e-3);
}

/* ---------- Coordenadas ---------- */
const W = (u, v, z) => [u - CEN[0], z, -(v - CEN[1])];

/* ---------- Estilos ---------- */
const ESTILOS = {
  clay: {
    // Maqueta editorial: masas mate, luz difusa y un solo protagonista azul.
    // El contexto se mantiene cálido, simplificado y casi monocromático.
    fondo: '#f7f7f4', cielo: '#fbfbf9', perspectiva: false,
    papel: {
      suelo: { modo: 1, gris: 0.28, arista: 0.08 }, calle: { modo: 1, gris: 0.56, grano: 0.018, arista: 0.16 },
      banqueta: { modo: 1, gris: 0.48, grano: 0.008, arista: 0.18 }, predio: { modo: 1, gris: 0.42, arista: 0.3 },
      plaza: { modo: 1, gris: 0.5, grano: 0.008, arista: 0.22 }, verde: { modo: 1, gris: 0.6, arista: 0.08 },
      tezontle: { modo: 1, gris: 0.58, grano: 0.014, arista: 0.08 }, agua: { modo: 1, gris: 0.68, arista: 0.2 },
      filtro: { modo: 1, gris: 0.62, arista: 0.16 }, nave: { modo: 1, gris: 0.96, arista: 0.72 },
      industria: { modo: 1, gris: 0.96, arista: 0.72 }, cultura: { modo: 1, gris: 0.96, arista: 0.72 },
      aro: { modo: 1, gris: 0.96, arista: 0.76 }, modulo: { modo: 1, gris: 0.96, arista: 0.68 },
      modcom: { modo: 1, gris: 0.96, arista: 0.72 }, arbusto: { modo: 1, gris: 0.7, arista: 0.08 },
      copa: { modo: 1, gris: 0.68, arista: 0.06 }, est: { modo: 1, gris: 0.66, arista: 0.28 },
      rampa: { modo: 1, gris: 0.68, arista: 0.22 }, proyecto: { modo: 1, gris: 0.96, arista: 0.72 },
      vidrio: { modo: 3, gris: 0.18, arista: 0.42 }
    },
    lineas: { pasto: 0.36, flor: 0.5, junco: 0.34, tronco: 0.46, sendero: 0.32, rayo: 0.18, columna: 0.5, est: 0.34, rampa: 0.58, sol: 0.4, vidrio: 0.42 }
  },
  rayado: {
    // Croquis + rayado (lo que escogió Gabriel): los volúmenes sólo con sus
    // aristas a mano (un trazo delgado que se pasa de las esquinas), las caras
    // negras sin relleno; el piso con el rayado horizontal, tenue; el blanco,
    // bajado (blanco: lo que pesan las aristas).
    fondo: '#000000', perspectiva: true, blanco: 0.72,
    papel: {
      suelo: { tono: 0.13, paso: 2.6, arista: 0.2 }, calle: { tono: 0.06, paso: 3.4, arista: 0.25 }, banqueta: { tono: 0.18, paso: 2.2, arista: 0.4 },
      predio: { tono: 0.18, paso: 2.4, arista: 0.7 }, plaza: { tono: 0.25, paso: 2, arista: 0.5 }, verde: { tono: 0.16, paso: 2.6, arista: 0 },
      tezontle: { tono: 0.25, paso: 1.8, arista: 0 }, agua: { tono: 0.08, paso: 5, arista: 0.6 }, filtro: { tono: 0.2, paso: 2.2, arista: 0.4 },
      nave: { modo: 2, tono: 0, gris: 0.02, arista: 0.9 }, industria: { modo: 2, tono: 0, gris: 0.02, arista: 0.9 },
      cultura: { modo: 2, tono: 0, gris: 0.02, arista: 0.9 }, aro: { modo: 2, tono: 0, gris: 0.025, arista: 0.95 },
      modulo: { modo: 2, tono: 0, gris: 0.02, arista: 0.8 }, modcom: { modo: 2, tono: 0, gris: 0.02, arista: 0.9 }, arbusto: { tono: 0.5, paso: 2.2, grueso: 0.35, arista: 0 },
      copa: { tono: 0.5, paso: 2.4, grueso: 0.35, arista: 0 }, est: { tono: 0.1, paso: 6, arista: 0.4 }, rampa: { tono: 0.3, paso: 2.2, arista: 0 }, proyecto: { modo: 2, tono: 0, gris: 0.02, arista: 0.9 },
      vidrio: { modo: 3, gris: 0.07, arista: 0.55 }
    },
    lineas: { pasto: 0.36, flor: 0.85, junco: 0.34, tronco: 0.45, sendero: 0.3, rayo: 0.14, columna: 0.4, est: 0.3, rampa: 0.75, sol: 0.45, vidrio: 0.5 }
  },
  plano: {
    fondo: '#000000', perspectiva: false,
    // modo 1: relleno gris con luz. Más brillo (2026-12-08, Jarocho: «desde que se quitaron los bordes dejó de brillar»):
    // los volúmenes ×1.7 y el suelo del proyecto ×1.3; antes: nave 0.17, industria y cultura 0.18, aro 0.24, módulo 0.55,
    // modcom y proyecto 0.17, banqueta 0.075, predio 0.065, plaza 0.1, agua 0.04, filtro 0.09
    papel: {
      suelo: { gris: 0.045, arista: 0.15 }, calle: { gris: 0.02, arista: 0.2 }, banqueta: { gris: 0.095, arista: 0.32 }, predio: { gris: 0.085, arista: 0.75 },
      plaza: { gris: 0.13, arista: 0.4 }, verde: { gris: 0.07, arista: 0 }, tezontle: { gris: 0.1, arista: 0 }, agua: { gris: 0.055, arista: 0.5 },
      filtro: { gris: 0.12, arista: 0.35 }, nave: { gris: 0.29, arista: 0.95 }, industria: { gris: 0.3, arista: 0.85 }, cultura: { gris: 0.3, arista: 0.95 },
      aro: { gris: 0.4, arista: 1 }, modulo: { gris: 0.85, arista: 0.6 }, modcom: { gris: 0.29, arista: 0.95 }, arbusto: { gris: 0.12, arista: 0 }, copa: { gris: 0.1, arista: 0 },
      est: { gris: 0.05, arista: 0.4 }, rampa: { gris: 0.12, arista: 0 }, proyecto: { gris: 0.29, arista: 1 }, vidrio: { modo: 3, gris: 0.09, arista: 0.6 }
    },
    lineas: { pasto: 0.32, flor: 0.85, junco: 0.3, tronco: 0.4, sendero: 0.3, rayo: 0.15, columna: 0.4, est: 0.3, rampa: 0.75, sol: 0.45, vidrio: 0.5 }
  }
};
// El vidrio BIM conserva el acabado de vidrio, pero pertenece a su programa.
for (const e of Object.values(ESTILOS)) {
  ['vidrio-vivienda', 'vidrio-industria', 'vidrio-cultura'].forEach(p => { e.papel[p] = { ...e.papel.vidrio }; });
}
// colores del programa (lámina de usos), para el modo Color
// (en tonos claros: sobre el fondo negro tienen que leerse)
const PROGRAMA = { vivienda: '#ff5cb0', comercio: '#8a98ff', industria: '#d2d4d8', publico: '#ff6f63', cultura: '#c9a6ff', verde: '#a8e063', agua: '#8fd0ff', tez: '#ff9a6b', est: '#d2d4d8', aro: '#f2c14e', social: '#e8ff5a' };
const CLAY_PROGRAMA = {
  vivienda: '#dc3e8d', comercio: '#4056b5', industria: '#9da1a7', publico: '#dd554d', cultura: '#9271c9',
  verde: '#77a350', agua: '#63a2bd', tez: '#b87855', est: '#9da1a7', aro: '#d1a536', social: '#a7b94a'
};
const CLAY_TINTA = {
  suelo: '#deded9', calle: '#cfd1d0', banqueta: '#dedfdb', predio: '#e6e5df', plaza: '#deded9',
  verde: '#b7bbb5', tezontle: '#c4c2bc', agua: '#aebbc1', filtro: '#b7bbb5', arbusto: '#9ea49e', copa: '#979d98',
  est: '#b8bbbd', rampa: '#b8bbbd', contexto: '#e7e4dc', ctxsuelo: '#dadbd8', carro: '#aeb2b5'
};
// Subusos (Diego, 2026-11-19): tonos del mismo uso; el aro, con su amarillo. [color, clay]
const SUBUSO_COLOR = {
  'cul-comercio': ['#9466f0', '#6d48b0'], 'cul-galeria': ['#c9a6ff', '#9271c9'], 'cul-social': ['#efe2ff', '#c7b5e6'], aro: ['#f2c14e', '#d1a536'],
  'viv-comercio': ['#fff0f8', '#f7c6de'],
  'com-mercado': ['#8a98ff', '#4056b5'], 'com-libre': ['#cdd4ff', '#9aa6dc'], 'com-banos': ['#5468ff', '#22308a'],
  'com-acuaponia': ['#72c6ff', '#3f8fc0'], 'com-descarga': ['#4c56a8', '#2a3270']
};
const SUBUSO_NOMBRE = {
  'cul-comercio': 'Comercio (PB y N1)', 'cul-galeria': 'Galería (N2)', 'cul-social': 'Social (azotea)', aro: 'Aro y pista',
  'viv-comercio': 'Módulos de comercio', 'com-mercado': 'Mercado', 'com-libre': 'Área libre', 'com-banos': 'Baños',
  'com-acuaponia': 'Acuaponia', 'com-descarga': 'Zona de descarga'
};
// qué programa / espacio es cada papel
const PROG_DE = { social: 'social', nave: 'comercio', vidrio: 'comercio', 'vidrio-vivienda': 'vivienda', 'vidrio-industria': 'industria', 'vidrio-cultura': 'cultura', industria: 'industria', cultura: 'cultura', modulo: 'vivienda', modcom: 'comercio', aro: 'aro', predio: 'publico', plaza: 'publico', verde: 'verde', agua: 'agua', filtro: 'agua', tezontle: 'tez', arbusto: 'verde', copa: 'verde', est: 'est', rampa: 'est' };
// Público / privado (un solo botón, dos colores): privado, los volúmenes de
// vivienda y la industria; lo demás del proyecto, público (también los módulos
// que se abren al aro, que son comercio). Lo que no es del proyecto (calles,
// contexto, estacionamiento) no se colorea.
const ESPACIO_DE = { modulo: 'privado', 'vidrio-vivienda': 'privado', industria: 'privado', 'vidrio-industria': 'privado' };
const ESPACIO_COLOR = { publico: '#35d0c4', privado: '#ff7a3d' };
const DEL_PROYECTO = ['predio', 'plaza', 'verde', 'tezontle', 'agua', 'filtro', 'banqueta', 'nave', 'vidrio', 'vidrio-vivienda', 'vidrio-industria', 'vidrio-cultura', 'industria', 'cultura', 'aro', 'modulo', 'social', 'modcom', 'arbusto', 'copa', 'proyecto'];
const espacioDe = papel => DEL_PROYECTO.indexOf(papel) >= 0 ? (ESPACIO_DE[papel] || 'publico') : null;
// qué papeles resalta cada opción de Resaltar (y las líneas de plantas van con el paisaje)
const RESALTA_PAPELES = { modulos: ['modulo', 'social', 'vidrio-vivienda'], comercio: ['nave', 'modcom', 'vidrio'], cultura: ['cultura', 'plaza', 'vidrio-cultura'], industria: ['industria', 'vidrio-industria'], aro: ['aro'],
  paisajismo: ['verde', 'tezontle', 'agua', 'filtro', 'arbusto', 'copa'], estacionamiento: ['est', 'rampa'] };
const LINEAS_PAISAJE = ['pasto', 'flor', 'junco', 'tronco', 'sendero', 'rayo'];
// papeles teñidos (el paisaje del boceto, ver papelTenido): papel → su color propio
const COLOR_PAPEL = {};
// los árboles que se plantan con el proyecto son jóvenes (Gabriel: «no tienen tanto tiempo ahí»): 60 % del porte
// de antes; los de banqueta (existentes) no cambian
const ARBOL_JOVEN = 0.6;

/* Corte en planta: un plano horizontal a CORTE_ALTO m (la planta baja, a la
   altura de la vista). Lo de arriba se descarta; donde el corte abre un sólido
   se ve su interior (las caras de atrás) en un gris liso, y el contorno del
   corte (donde el plano cruza cada cara) en blanco, como una sección; las
   columnas que lo cruzan, un cuadrito. Las líneas se recortan con el plano
   de la cámara (clippingPlanes). */
const CORTE_ALTO = 1.75;
// Los tres controles comparten uniforms para que todo material del modelo se
// recorte en el mismo sitio. x/z son los ejes del predio; y es la altura.
const CORTE_POS = { value: new THREE.Vector3(1e5, 1e5, 1e5) };
const CORTE_ACT = { value: new THREE.Vector3(0, 0, 0) };
const CORTE_DIR = { value: new THREE.Vector3(1, 1, 1) };
const PISO_RANGO = { value: new THREE.Vector2(-1e5, 1e5) };
// ver por pisos: alto de la banda que se desintegra bajo el corte mientras se mueve (0: sin banda)
const PISO_BANDA = { value: 0 };
const DETALLE_MIN = { value: new THREE.Vector2(-1e5, -1e5) };
const DETALLE_MAX = { value: new THREE.Vector2(1e5, 1e5) };
const ELEV_ACT = { value: 0 };
/* LOD (G.LOD/G.lodK): lo chico se funde con la distancia de la cámara. Se calcula una vez por cambio de cámara (ponCamara)
   y se aplica en shader: auto = (fundido, realce de escala) de los autos; detalle = fundido de líneas finas (postes, flechas, calle CAD). */
const LODU = { auto: { value: new THREE.Vector2(1, 1) }, detalle: { value: 1 }, lineasAuto: { value: 1 }, dist: 0 };
const UNO = { value: 1 };
const ELEV_ORIG = { value: new THREE.Vector3() };
const ELEV_DIR = { value: new THREE.Vector3(0, 0, 1) };

/* Dibujar como a mano (las transiciones): cada arista se traza desde una de
   sus puntas, en un orden que mezcla un barrido (desde un punto, radial, o en
   una dirección), el largo (primero los trazos largos, como al encajar un
   croquis) y un poco de azar; después las caras se rellenan con el mismo
   barrido: al frente del relleno va una banda de rayado, como si se sombreara.
   Mientras las caras no se rellenan, se ve a través: primero el croquis en
   alambre, luego tapa lo de atrás. Todo en la tarjeta de video (uniforms):
     uDib  x: avance de las líneas (0…1) · y: del relleno · z: 0 dirección, 1 radial
     uDibO origen del barrido (mundo) · uDibV dirección / largo (o r0, r1 si es radial)
   Hay un canal para el sitio ('base') y otro para el contexto urbano ('ctx'). */
const DIB_GLSL = /* glsl */`
  uniform vec4 uDib; uniform vec3 uDibO; uniform vec3 uDibV;
  float dibBarrido(vec3 p) {
    if (uDib.z > 0.5) return clamp((length(p.xz - uDibO.xz) - uDibV.x) / max(1.0, uDibV.y - uDibV.x), 0.0, 1.0);
    return clamp(dot(p - uDibO, uDibV), 0.0, 1.0);
  }
  float dibAzar(vec3 p) { return fract(sin(dot(p.xz + p.y * 0.37, vec2(12.9898, 78.233))) * 43758.5453); }
  // cuándo empieza (0…0.9) y cuánto dura el trazo de largo L con centro en m
  float dibInicio(vec3 m, float L) { return (0.62 * dibBarrido(m) + 0.24 * (1.0 - smoothstep(0.5, 14.0, L)) + 0.14 * dibAzar(m)) * 0.9; }
  float dibDura(float L) { return 0.1 * clamp(L / 18.0, 0.2, 1.0); }`;
// las líneas: el extremo que no es el de inicio corre hacia su lugar (aOtro: la
// otra punta del segmento; aLado: 1 inicio, 2 final; sin ellos, la línea va entera)
const DIB_LINEA = /* glsl */`
  vec3 transformed = vec3(position);
  if (uDib.x < 0.999 && aLado > 0.5) {
    vec3 dS = aLado < 1.5 ? position : aOtro, dE = aLado < 1.5 ? aOtro : position;
    vec3 dM = (modelMatrix * vec4((dS + dE) * 0.5, 1.0)).xyz;
    float dL = length((modelMatrix * vec4(dE - dS, 0.0)).xyz);
    float dk = clamp((uDib.x - dibInicio(dM, dL)) / dibDura(dL), 0.0, 1.0);
    transformed = aLado < 1.5 ? dS : mix(dS, dE, dk);
  }`;
function dibujable(mat, U) {   // un LineBasicMaterial que se dibuja con el canal U
  mat._dibUniforms = U;
  mat.onBeforeCompile = sh => {
    sh.uniforms.uLodK = mat._lod || UNO;
    Object.assign(sh.uniforms, { uPisoRango: PISO_RANGO, uPisoBanda: PISO_BANDA, uDetalleMin: DETALLE_MIN, uDetalleMax: DETALLE_MAX, uElevacion: ELEV_ACT, uElevOrigen: ELEV_ORIG, uElevDir: ELEV_DIR }, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aOtro; attribute float aLado; varying vec3 vDetalleW; varying float vElevDist; uniform vec3 uElevOrigen, uElevDir;' + DIB_GLSL)
      .replace('#include <begin_vertex>', DIB_LINEA)
      .replace('#include <project_vertex>', '#include <project_vertex>\n vDetalleW = (modelMatrix * vec4(transformed, 1.0)).xyz; vElevDist = dot(vDetalleW - uElevOrigen, uElevDir);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLodK; varying vec3 vDetalleW; varying float vElevDist; uniform vec2 uPisoRango; uniform float uPisoBanda; uniform vec2 uDetalleMin; uniform vec2 uDetalleMax; uniform float uElevacion;')
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n if (vDetalleW.y < uPisoRango.x || vDetalleW.y > uPisoRango.y || vDetalleW.x < uDetalleMin.x || vDetalleW.x > uDetalleMax.x || vDetalleW.z < uDetalleMin.y || vDetalleW.z > uDetalleMax.y) discard;\n if (uPisoBanda > 0.0 && vDetalleW.y > uPisoRango.y - uPisoBanda) { vec3 q = floor(vDetalleW * 1.7); if (fract(sin(dot(q.xz + q.y * 0.37, vec2(12.9898, 78.233))) * 43758.5453) > (uPisoRango.y - vDetalleW.y) / uPisoBanda) discard; }')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= uLodK;\nif (uElevacion > 0.5) { diffuseColor.rgb = vec3(0.08); diffuseColor.a *= mix(0.95, 0.5, smoothstep(9.0, 11.0, vElevDist)); }');
  };
  mat.customProgramCacheKey = () => 'dib-detail-lod';
  return mat;
}
function canalDib() { return { uDib: { value: new THREE.Vector4(1, 1, 1, 0) }, uDibO: { value: new THREE.Vector3() }, uDibV: { value: new THREE.Vector3(0, 300, 0) } }; }
// a cada segmento, su pareja: la otra punta y cuál es (para dibujarlo)
function pareja(g) {
  if (g.attributes.aOtro) return g;
  const p = g.attributes.position.array, n = p.length / 3, o = new Float32Array(p.length), l = new Float32Array(n);
  for (let i = 0; i + 1 < n; i += 2) {
    o[i * 3] = p[i * 3 + 3]; o[i * 3 + 1] = p[i * 3 + 4]; o[i * 3 + 2] = p[i * 3 + 5];
    o[i * 3 + 3] = p[i * 3]; o[i * 3 + 4] = p[i * 3 + 1]; o[i * 3 + 5] = p[i * 3 + 2];
    l[i] = 1; l[i + 1] = 2;
  }
  g.setAttribute('aOtro', new THREE.BufferAttribute(o, 3)); g.setAttribute('aLado', new THREE.BufferAttribute(l, 1));
  return g;
}

/* Un solo lienzo y un solo renderer para todas las escenas: cambiar de
   apartado no crea otro contexto WebGL ni recompila los shaders. Y lo que no
   depende de la escena (el aro, arte y cultura, los módulos, el mercado) se
   arma una vez por sesión: CACHE (clave → geometrías; no se liberan al destruir). */
let RENDERER = null, LIENZO = null;
const CACHE = new Map();
// los tramos del pasamanos del aro ([u, v] por pares, del sistema del visor): los arma el aro, una vez por sesión como
// su geometría, y los usa el Revit de arte y cultura para no repetir ese barandal (ver sobreBarandalAro)
let ARO_PASAMANOS = null;
// el mismo barandal para el render (que apaga las líneas y lo dibuja con pasamanos, postes y vidrio): { rieles: [[a, b]],
// postes: [[abajo, arriba]], alto }, en coordenadas de la escena (W)
let ARO_BARANDAL = null, CINTA_BARANDAL = null;   // (y el de la cinta, del mismo modo)
function fijas(c) {   // marca (en todo lo que contenga) las geometrías de la CACHE
  if (!c || typeof c !== 'object' || ArrayBuffer.isView(c)) return c;
  if (c.isBufferGeometry) c.userData.fija = true;
  else if (!c.isObject3D) Object.values(c).forEach(fijas);
  return c;
}
const VERT = /* glsl */`
  varying vec3 vN; varying vec3 vW;
  #ifdef FADE_INST
    attribute vec3 iAtr; varying vec2 vIA; uniform vec2 uAuto;   // autos: iAtr (fundido, tono), uAuto (LOD, escala)
  #endif
  void main() {
    mat4 m = modelMatrix;
    #ifdef USE_INSTANCING
      m = m * instanceMatrix;
    #endif
    #ifdef FADE_INST
      vIA = iAtr.xy * vec2(uAuto.x, 1.0);
      vec4 w = m * vec4(position * uAuto.y, 1.0);
    #else
    vec4 w = m * vec4(position, 1.0);
    #endif
    vW = w.xyz; vN = normalize(mat3(m) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }`;
const FRAG = /* glsl */`
  uniform vec3 uFondo; uniform vec3 uTinta; uniform float uModo; uniform float uTono; uniform float uPaso; uniform float uMundo;
  uniform float uGris; uniform float uGrano; uniform float uOpacidad; uniform vec3 uLuz; uniform float uPx; uniform float uBrillo; uniform float uGrueso; uniform vec3 uCortePos; uniform vec3 uCorteAct; uniform vec3 uCorteDir; uniform vec2 uPisoRango; uniform float uPisoBanda; uniform vec2 uDetalleMin; uniform vec2 uDetalleMax; uniform float uElevacion; uniform vec3 uElevOrigen; uniform vec3 uElevDir;
  varying vec3 vN; varying vec3 vW;
  #ifdef FADE_INST
    varying vec2 vIA;
  #endif` + DIB_GLSL + `
  // una raya cada periodo de c (antialias con fwidth; si es muy denso, el promedio)
  float raya(float c, float grueso) {
    float w = fwidth(c);
    float d = abs(fract(c + 0.5) - 0.5);
    float r = 1.0 - smoothstep(grueso * 0.5 - w * 0.5, grueso * 0.5 + w * 0.75, d);
    return mix(r, grueso * 1.4, smoothstep(0.25, 0.6, w));
  }
  void main() {
    if (vW.y < uPisoRango.x || vW.y > uPisoRango.y) discard;
    // ver por pisos: bajo el corte que se mueve, lo que se va (o llega) se desmorona en migajas con el rayado del dibujo
    if (uPisoBanda > 0.0 && vW.y > uPisoRango.y - uPisoBanda) {
      float k = (uPisoRango.y - vW.y) / uPisoBanda;
      if (dibAzar(floor(vW * 1.7)) > k) discard;
      if (k < 0.75) {
        if (raya((gl_FragCoord.x - gl_FragCoord.y) / (4.5 * uPx), 0.3) < 0.4) discard;
        gl_FragColor = vec4(mix(uFondo, uTinta, 0.42 * uBrillo), uOpacidad); return;
      }
    }
    if (vW.x < uDetalleMin.x || vW.x > uDetalleMax.x || vW.z < uDetalleMin.y || vW.z > uDetalleMax.y) discard;
    #ifdef FADE_INST
      // fundido por instancia sin transparencia: malla de puntos ordenada (Bayer 4x4)
      { vec2 q = mod(floor(gl_FragCoord.xy), 4.0); float b = (mod(q.x * 2.0 + q.y * 5.0, 8.0) + mod(q.x * 3.0 + q.y, 4.0) * 0.25 + 0.5) / 9.0;
        if (vIA.x < 0.999 && vIA.x <= b) discard; }
    #endif
    if ((uCorteAct.x > 0.5 && (vW.x - uCortePos.x) * uCorteDir.x > 0.0) ||
        (uCorteAct.y > 0.5 && (vW.y - uCortePos.y) * uCorteDir.y > 0.0) ||
        (uCorteAct.z > 0.5 && (vW.z - uCortePos.z) * uCorteDir.z > 0.0)) discard;
    // dibujándose: lo que no se ha rellenado no tapa; al frente del relleno, una banda de rayado
    if (uDib.y < 0.999) {
      float s = dibBarrido(vW) * 0.82 + 0.18 * dibAzar(floor(vW * 0.6));
      if (s > uDib.y) discard;
      if (s > uDib.y - 0.12) {
        if (raya((gl_FragCoord.x - gl_FragCoord.y) / (4.5 * uPx), 0.3) < 0.4) discard;
        gl_FragColor = vec4(mix(uFondo, uTinta, 0.42 * uBrillo), uOpacidad); return;
      }
    }
    if (uElevacion > 0.5) {
      float lejos = smoothstep(9.0, 11.0, dot(vW - uElevOrigen, uElevDir));
      gl_FragColor = vec4(mix(vec3(0.70), vec3(0.84), lejos), uOpacidad); return;
    }
    // lo cortado: el interior del sólido, liso (poché)
    if (dot(uCorteAct, vec3(1.0)) > 0.5 && !gl_FrontFacing) { gl_FragColor = vec4(uTinta * 0.2 * uBrillo, uOpacidad); return; }
    // normal plana de la cara (de las derivadas): el rayado no hace anillos en las esferas
    vec3 n = normalize(cross(dFdx(vW), dFdy(vW)));
    if (dot(n, vN) < 0.0) n = -n;
    float lam = clamp(dot(n, normalize(uLuz)) * 0.5 + 0.5, 0.0, 1.0);
    #ifdef FADE_INST
      lam = 0.78;   // autos (2026-11-30): relleno plano, sin luz; la forma la da el contorno (atlampa-autos.js)
    #endif
    vec3 col;
    // vidrio: se ve a través (lo único transparente); más reflejo de canto
    if (uModo > 2.5) {
      vec3 ver = normalize(cameraPosition - vW);
      float f = pow(1.0 - abs(dot(n, ver)), 2.0);
      gl_FragColor = vec4(uTinta * (0.55 + 0.45 * f) * uBrillo, (uGris + 0.22 * f) * uOpacidad); return;
    }
    if (uModo < 0.5) {
      // más luz, más rayas: el periodo se cierra en las caras iluminadas
      float k = mix(1.7, 0.75, lam);
      float r;
      if (abs(n.y) > 0.55 || uMundo <= 0.0) r = raya(gl_FragCoord.y / (uPaso * uPx * k), uGrueso);
      else r = raya(vW.y / (uMundo * k), uGrueso * 0.9);
      col = mix(uFondo, uTinta, clamp(r * uTono * uBrillo, 0.0, 1.0));
    } else if (uModo > 1.5) {
      // croquis: relleno oscuro y, sólo en lo que no ve la luz, un rayado
      // diagonal a mano (la raya se tuerce un poco con el lugar)
      float sombra = smoothstep(0.66, 0.38, lam);
      float mano = sin(vW.x * 1.7 + vW.z * 2.3) * 0.22 + sin(vW.y * 3.1 + vW.x * 0.7) * 0.14;
      float c = (gl_FragCoord.x + gl_FragCoord.y) / (uPaso * uPx * 1.6) + mano;
      float r = raya(c, 0.17) * sombra;
      col = mix(uFondo, uTinta, clamp((uGris + r * uTono) * uBrillo, 0.0, 1.0));
    } else {
      col = mix(uFondo, uTinta, clamp(uGris * mix(0.55, 1.15, lam) * uBrillo, 0.0, 1.0));
      float ruido = fract(sin(dot(floor(gl_FragCoord.xy * 0.55), vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      col += ruido * uGrano;
    }
    #ifdef FADE_INST
      col *= vIA.y;
    #endif
    gl_FragColor = vec4(col, uOpacidad);
  }`;

/* ---------- Geometría: acumuladores ---------- */
class Malla {   // triángulos sueltos (normales planas)
  constructor() { this.p = []; }
  tri(a, b, c) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]); }   // (sin «...»: 2026-12-14, más rápido en el cel)
  quad(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.computeVertexNormals();
    return g;
  }
}
class Lineas {
  constructor() { this.p = []; }
  seg(a, b) { this.p.push(a[0], a[1], a[2], b[0], b[1], b[2]); }
  poli(pts, cerrada) { for (let i = 1; i < pts.length; i++) this.seg(pts[i - 1], pts[i]); if (cerrada && pts.length > 2) this.seg(pts[pts.length - 1], pts[0]); }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); return g; }
}
function ccw(pol) { let s = 0; for (let i = 0; i < pol.length; i++) { const a = pol[i], b = pol[(i + 1) % pol.length]; s += a[0] * b[1] - b[0] * a[1]; } return s >= 0 ? pol : pol.slice().reverse(); }
// tapa horizontal de un polígono (u, v) a la altura z, o con altura por punto zf(u, v)
function tapa(m, pol, z, zf, abajo) {
  pol = ccw(pol);
  const tris = THREE.ShapeUtils.triangulateShape(pol.map(q => new THREE.Vector2(q[0], q[1])), []);
  const P = q => W(q[0], q[1], zf ? zf(q[0], q[1]) : z);
  tris.forEach(t => { const a = P(pol[t[0]]), b = P(pol[t[1]]), c = P(pol[t[2]]); if (abajo) m.tri(a, c, b); else m.tri(a, b, c); });
}
// tapa con un hueco (el hueco, todo adentro del polígono)
function tapaHueco(m, pol, hueco, z) {
  pol = ccw(pol); hueco = ccw(hueco).reverse();
  const todos = pol.concat(hueco);
  THREE.ShapeUtils.triangulateShape(pol.map(q => new THREE.Vector2(q[0], q[1])), [hueco.map(q => new THREE.Vector2(q[0], q[1]))])
    .forEach(t => m.tri(...t.map(k => W(todos[k][0], todos[k][1], z))));
}
// muros de un polígono de z0 a z1 (o hasta zf(u, v)); filtro(a, b): qué lados
function muros(m, pol, z0, z1, zf, filtro) {
  pol = ccw(pol);
  for (let i = 0; i < pol.length; i++) {
    const a = pol[i], b = pol[(i + 1) % pol.length];
    if (filtro && !filtro(a, b)) continue;
    const ta = zf ? zf(a[0], a[1]) : z1, tb = zf ? zf(b[0], b[1]) : z1;
    m.quad(W(a[0], a[1], z0), W(b[0], b[1], z0), W(b[0], b[1], tb), W(a[0], a[1], ta));
  }
}
function prisma(m, pol, z0, z1) { muros(m, pol, z0, z1); tapa(m, pol, z1); tapa(m, pol, z0, null, true); }
const rect = (u0, v0, u1, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
const circ = (c, r, n) => Array.from({ length: n }, (_, i) => [c[0] + Math.cos(i / n * 2 * Math.PI) * r, c[1] + Math.sin(i / n * 2 * Math.PI) * r]);

/* ---------- Sol ---------- */
const R_SOL = 150, CICLO_SOL = 24000;

/* ---------- Figuras que miran a la cámara (personas, árboles) ----------
   Un atlas de cols × filas cuadros; cada instancia: su base (aPos), tamaño en
   m (aEsc), columna (aTile), fila (aPose) y si se voltea (aVolt). Quedan
   derechas en pantalla y se tapan con lo que tengan delante (depth). */
// (U: canal de dibujo; dibujándose, cada figura aparece de abajo hacia arriba)
function matAtlas(tex, cols, filas, U) {
  return new THREE.ShaderMaterial({
    uniforms: Object.assign({ uMapa: { value: tex }, uN: { value: cols }, uP: { value: filas }, uTinta: { value: new THREE.Color(1, 1, 1) }, uPlano: { value: 0 }, uOpacidad: { value: 1 }, uCortePos: CORTE_POS, uCorteAct: CORTE_ACT, uCorteDir: CORTE_DIR }, U || canalDib()),
    vertexShader: /* glsl */`
      attribute vec3 aPos; attribute vec2 aEsc; attribute float aTile; attribute float aVolt; attribute float aPose;
      uniform float uN; uniform float uP; varying vec2 vUv; varying vec3 vW; varying float vK; varying float vAlto;` + DIB_GLSL + `
      void main() {
        vW = aPos + vec3(0.0, position.y * aEsc.y, 0.0);
        vec4 c = viewMatrix * vec4(aPos, 1.0);
        c.xy += position.xy * aEsc;
        gl_Position = projectionMatrix * c;
        float u = aVolt < 0.0 ? 1.0 - uv.x : uv.x;
        vUv = vec2((aTile + u) / uN, (uP - 1.0 - aPose + uv.y) / uP);
        vAlto = uv.y;
        vK = uDib.x < 0.999 ? clamp((uDib.x - dibInicio(aPos, 6.0)) / 0.09, 0.0, 1.0) : 1.0;
      }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uMapa; uniform vec3 uTinta; uniform float uPlano; uniform float uOpacidad; uniform vec3 uCortePos; uniform vec3 uCorteAct; uniform vec3 uCorteDir; varying vec2 vUv; varying vec3 vW; varying float vK; varying float vAlto;
      void main() {
        if ((uCorteAct.x > 0.5 && (vW.x - uCortePos.x) * uCorteDir.x > 0.0) ||
            (uCorteAct.y > 0.5 && (vW.y - uCortePos.y) * uCorteDir.y > 0.0) ||
            (uCorteAct.z > 0.5 && (vW.z - uCortePos.z) * uCorteDir.z > 0.0) || vAlto > vK) discard;
        vec4 t = texture2D(uMapa, vUv);
        if (t.a < 0.5) discard;
        gl_FragColor = vec4(mix(t.rgb * uTinta, uTinta, uPlano), uOpacidad);
      }`
  });
}
function mallaAtlas(n, mat) {
  const g = new THREE.InstancedBufferGeometry().copy(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0));
  g.instanceCount = n;
  const at = {};
  [['aPos', 3], ['aEsc', 2], ['aTile', 1], ['aVolt', 1], ['aPose', 1]].forEach(([k, d]) => {
    at[k] = new THREE.InstancedBufferAttribute(new Float32Array(n * d), d);
    at[k].setUsage(THREE.DynamicDrawUsage);
    g.setAttribute(k, at[k]);
  });
  for (let i = 0; i < n; i++) at.aVolt.setX(i, 1);
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false;
  return Object.assign({ malla: m }, at);
}
/* Vegetación 3D (atlampa-3d-veg.js): árboles por especie, arbustos y su LOD; estilo y variantes en PROPUESTA. */
const VEGM = await import('./atlampa-3d-veg.js' + (VER ? '?' + VER : ''));
const VEG = VEGM.construye({ THREE, G, DIB_GLSL, CORTE_POS, CORTE_ACT, CORTE_DIR, LUZ: new THREE.Vector3(-0.45, 0.8, 0.55).normalize() });
// especie por lugar (reparto fijo, sin azar por carga): fresno, jacaranda, liquidámbar y trueno
const ESCENAS_EST = new Set();   // (aplicaEstilo de cada escena viva: para cambiar de PROPUESTA en caliente)
const ESP_URBANA = ['fresno', 'trueno', 'jacaranda', 'fresno', 'liquidambar', 'trueno', 'fresno', 'jacaranda'];
const especieEn = (u, v, i) => ESP_URBANA[Math.floor((((u * 13.7 + v * 7.1 + (i || 0) * 0.37) % 8) + 8) % 8)];


/* ============================================================ */
function crea(svg, op) {
  op = op || {};
  const ESC = op.escena || 'general', GENERAL = ESC === 'general';
  /* El mercado de Rhino, completo en todas las vistas (2026-10-13: lo que se sube va con todo su detalle;
     antes iba ligero en la general y como naves simples en los otros apartados). */
  const MERCADO = MERC;
  const trabajo = svg.parentNode;
  svg.style.display = 'none';
  // el lienzo y el renderer son de la sesión (ver RENDERER): la escena vieja se
  // queda pintada hasta que la nueva pinta su primer cuadro
  if (!RENDERER) {
    LIENZO = document.createElement('canvas');
    LIENZO.className = 'ad-3d';
    RENDERER = new THREE.WebGLRenderer({ canvas: LIENZO, antialias: true, alpha: false, powerPreference: 'high-performance' });
    RENDERER.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // la tarjeta de video puede soltar el contexto (suspender, cambio de GPU con batería, otra pestaña pesada):
    // la página vuelve a armar la escena al recuperarlo
    const avisaContexto = perdido => window.dispatchEvent(new CustomEvent('atlampa:contexto', { detail: { perdido } }));
    LIENZO.addEventListener('webglcontextlost', ev => { ev.preventDefault(); avisaContexto(true); });
    LIENZO.addEventListener('webglcontextrestored', () => avisaContexto(false));
  }
  const lienzo = LIENZO, renderer = RENDERER;
  if (lienzo.parentNode !== trabajo) trabajo.insertBefore(lienzo, svg);
  const lienzoSeccion = document.createElement('canvas');
  lienzoSeccion.className = 'ad-3d-seccion';
  trabajo.insertBefore(lienzoSeccion, svg);
  renderer.clippingPlanes = [];
  CORTE_POS.value.set(1e5, 1e5, 1e5);
  CORTE_ACT.value.set(0, 0, 0);
  CORTE_DIR.value.set(1, 1, 1);
  ELEV_ACT.value = 0;
  const CORTE_LIM = {
    x: [S.u0 - CEN[0], S.u1 - CEN[0]],
    y: [-14, Math.max(14, MOD ? MOD.z0 + 8 * MOD.alto : 14)],
    z: [-(S.v1 - CEN[1]), -(S.v0 - CEN[1])]
  };
  const cortes = { x: 1, y: 1, z: 1 };
  const cortesInvertidos = { x: false, z: false };
  let corteFijo = false;
  let elevacionAct = false, fachadaAct = 'norte', seccionPendiente = true;
  function actualizaElevacion() {
    const norte = fachadaAct === 'norte', sur = fachadaAct === 'sur', este = fachadaAct === 'este';
    ELEV_DIR.value.set(fachadaAct === 'oeste' ? 1 : este ? -1 : 0, 0, norte ? 1 : sur ? -1 : 0);
    const eje = norte || sur ? 'z' : 'x', lado = norte || fachadaAct === 'oeste' ? 0 : 1;
    ELEV_ORIG.value.set(0, 0, 0);
    ELEV_ORIG.value[eje] = CORTE_ACT.value[eje] ? CORTE_POS.value[eje] : CORTE_LIM[eje][lado];
    seccionPendiente = true;
  }
  function actualizaCortes() {
    const ax = cortes.x < 0.999, ay = corteFijo || cortes.y < 0.999, az = cortes.z < 0.999;
    const valor = (eje, t) => cortesInvertidos[eje]
      ? CORTE_LIM[eje][1] - (CORTE_LIM[eje][1] - CORTE_LIM[eje][0]) * t
      : CORTE_LIM[eje][0] + (CORTE_LIM[eje][1] - CORTE_LIM[eje][0]) * t;
    const px = valor('x', cortes.x), py = corteFijo ? CORTE_ALTO : valor('y', cortes.y), pz = valor('z', cortes.z);
    const dx = cortesInvertidos.x ? -1 : 1, dz = cortesInvertidos.z ? -1 : 1;
    CORTE_POS.value.set(px, py, pz);
    CORTE_ACT.value.set(ax ? 1 : 0, ay ? 1 : 0, az ? 1 : 0);
    CORTE_DIR.value.set(dx, 1, dz);
    renderer.clippingPlanes = [];
    if (ax) renderer.clippingPlanes.push(new THREE.Plane(new THREE.Vector3(-dx, 0, 0), dx * px));
    if (ay) renderer.clippingPlanes.push(new THREE.Plane(new THREE.Vector3(0, -1, 0), py));
    if (az) renderer.clippingPlanes.push(new THREE.Plane(new THREE.Vector3(0, 0, -dz), dz * pz));
    if (elevacionAct) actualizaElevacion();
    pide();
  }
  function corta(eje, t, invertido) {
    if (!Object.prototype.hasOwnProperty.call(cortes, eje)) return;
    cortes[eje] = Math.max(0, Math.min(1, Number(t)));
    if (eje === 'x' || eje === 'z') cortesInvertidos[eje] = !!invertido;
    actualizaCortes();
  }
  // los canales del dibujo a mano (ver DIB_GLSL): el sitio y el contexto urbano; el Modo historia pide
  // canales propios por papel (canalPropio) para dibujar o borrar sólo eso (la demolición, el corte del aro)
  const DIB = { base: canalDib(), ctx: canalDib() }, DIB_PROPIO = {};
  const canalDe = n => DIB_PROPIO[n.replace(/(-ref)?(-estr)?$/, '')] || (/^(ctx|contexto|carro|flecha-ctx)/.test(n) ? DIB.ctx : DIB.base);
  const canalPropio = papel => DIB_PROPIO[papel] || (DIB_PROPIO[papel] = canalDib());
  // una copia de las piezas del proyecto (por nombre) que se dibuja con el canal U, para que el Modo historia la
  // arme sola (como la separación por pisos: materiales clonados, las líneas con su propio canal)
  function copiaConCanal(nombres, U) {   // nombres: de piezas del visor, u objetos ya armados (con pon)
    const g = new THREE.Group(); g.name = 'copia-' + nombres.map(n => typeof n === 'string' ? n : n.name).join('-');
    raizG.children.filter(o => nombres.includes(o.name)).concat(nombres.filter(n => typeof n !== 'string')).forEach(o => {
      const c = o.clone(true); c.visible = true;
      c.traverse(x => {
        if (!x.material) return;
        if (x.material.isShaderMaterial) { const m = x.material.clone(); Object.assign(m.uniforms, U); m.userData = Object.assign({}, x.material.userData); VEG.religa(m); x.material = m; }
        else if (x.material._dibUniforms) { const b = x.material, m = dibujable(b.clone(), Object.assign({}, b._dibUniforms, U)); m.userData = Object.assign({}, b.userData); x.material = m; }
      });
      g.add(c);
    });
    return g;
  }
  const capaRot = document.createElement('div');
  capaRot.className = 'ad-3d-rotulos';
  trabajo.insertBefore(capaRot, svg);
  const lienzoEsq = document.createElement('canvas');   // el esquema compositivo (2D, encima)
  lienzoEsq.className = 'ad-3d-esquema';
  trabajo.insertBefore(lienzoEsq, svg);

  const escena = new THREE.Scene();
  let estilo = ESTILOS.plano;
  escena.background = new THREE.Color(estilo.cielo || estilo.fondo);

  const camO = new THREE.OrthographicCamera(-1, 1, 1, -1, -2000, 4000);
  const camP = new THREE.PerspectiveCamera(30, 1, 1, 6000);
  let cam = estilo.perspectiva ? camP : camO;

  /* ----- materiales: uno por (papel, programa) ----- */
  const MATS = {};      // clave → ShaderMaterial
  const ARISTAS = {};   // clave → LineBasicMaterial
  const LINEAS = {};    // nombre → LineBasicMaterial (plantas, columnas…)
  let conColor = true, resalta = null, espacioAct = null, conEsquema = false, infraAct = null, estiloPers = null, ultimoPers = 0;
  let resaltado = null, techoFuera = null, verPiso = null, animPisos = null;   // subuso destacado y ver por pisos (ver transitaPisos)
  // con el esquema compositivo, el modelo entero queda muy tenue (pero se lee: no se va a negro)
  const TENUE_ESQ = 0.32;
  let tenueCirc = false;   // (2026-12-10) con la simulación de circulación, todo tenue como con el esquema
  /* PROPUESTA — todo editable (2026-11-30, Gabriel: «que las curvas no se pasen de los planos o de las
     superficies, que tengan menor opacidad, menor grosor»). aMano: el trazo de croquis (se pasa de las
     esquinas y va un poco chueco); apagado = aristas exactas, al paño. opacidad: factor sobre todas las
     aristas y líneas. grueso: factor sobre el rayado de las caras. WebGL dibuja las líneas a 1 px: más
     delgado que eso no se puede; lo que se baja es su peso (opacidad) y el del rayado. */
  // 2026-12-01, Diego: «regresa los vectores de mi versión pasada» (el contorno brillante de las volumetrías):
  // vuelve el trazo de croquis a opacidad plena; el rayado de Rayado se queda más delgado.
  const TRAZO = { aMano: true, opacidad: 1, grueso: 0.7 };
  /* Sin líneas en Plano (2026-11-30, Gabriel: «quítalas»): los volúmenes son superficies cerradas con relleno y luz, sus
     aristas no hacen falta. Se quedan donde sin ellas no se lee nada: Rayado (caras negras), Clay, inspeccionar la
     estructura (lo demás va sólo en aristas), la elevación y el estacionamiento en rayos X.
     2026-12-01, Diego: en Plano vuelven las aristas (LINEAS_EN_PLANO = false las quita otra vez). */
  const LINEAS_EN_PLANO = true;
  const sinLineas = () => !LINEAS_EN_PLANO && estilo === ESTILOS.plano && !enEstr && !elevacionAct;
  let lineasListas = false;
  // Inspeccionando la estructura (no sólo mostrándola): de lo demás sólo
  // quedan los contornos (las aristas; las caras no se dibujan, no tapan), y
  // la estructura se ve entera por dentro de los volúmenes. El aro, con su
  // color, se queda siempre que se inspecciona algo: todo se conecta con él.
  let enEstr = false;
  let aisl = null;   // lo aislado (ver aisla): { ap, grupos, partes, caja }
  const conAro = () => enEstr || !!resalta || !GENERAL;
  for (const e of Object.values(ESTILOS)) if (e.papel && e.papel.modulo) e.papel.social = e.papel.modulo;
const luz = new THREE.Vector3(-0.45, 0.8, 0.55).normalize();
  function material(papel) {
    if (MATS[papel]) return MATS[papel];
    const m = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, defines: papel === 'carro' ? { FADE_INST: 1 } : {},
      polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
      uniforms: Object.assign({ uFondo: { value: new THREE.Color(0, 0, 0) }, uTinta: { value: new THREE.Color(1, 1, 1) }, uModo: { value: 0 }, uTono: { value: 0.5 },
        uPaso: { value: 3 }, uMundo: { value: 0 }, uGris: { value: 0.1 }, uGrano: { value: 0 }, uOpacidad: { value: 1 }, uLuz: { value: luz }, uPx: { value: renderer.getPixelRatio() },
        uBrillo: { value: 1 }, uGrueso: { value: 0.22 }, uCortePos: CORTE_POS, uCorteAct: CORTE_ACT, uCorteDir: CORTE_DIR,
        uPisoRango: PISO_RANGO, uPisoBanda: PISO_BANDA, uDetalleMin: DETALLE_MIN, uDetalleMax: DETALLE_MAX,
        uElevacion: ELEV_ACT, uElevOrigen: ELEV_ORIG, uElevDir: ELEV_DIR }, papel === 'carro' ? { uAuto: LODU.auto } : {}, canalDe(papel))
    });
    m.userData.papel = papel;
    return (MATS[papel] = m);
  }
  function arista(papel) {
    if (ARISTAS[papel]) return ARISTAS[papel];
    return (ARISTAS[papel] = Object.assign(dibujable(new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true }), canalDe(papel)), { userData: { papel } }));
  }
  function linea(nombre, color) {
    if (LINEAS[nombre]) return LINEAS[nombre];
    const m = dibujable(new THREE.LineBasicMaterial({ color: color || 0xffffff, transparent: true }), canalDe(nombre));
    m.userData = { nombre, color: color || 0xffffff };
    return (LINEAS[nombre] = m);
  }
  const blanco = new THREE.Color(1, 1, 1);
  function tinta(papel) {
    if (estilo === ESTILOS.clay && !espacioAct) {
      if (papel === 'vidrio') return new THREE.Color(conColor ? PROGRAMA.agua : '#789dc9');
      const uso = PROG_DE[papel];
      if (uso) return new THREE.Color(conColor ? PROGRAMA[uso] : CLAY_PROGRAMA[uso]);
      return new THREE.Color(CLAY_TINTA[papel] || '#aeb1af');
    }
    // El vidrio del comercio conserva su azul; el BIM toma el color de su uso.
    if (papel === 'vidrio' && !espacioAct) return new THREE.Color(conColor ? PROGRAMA.agua : '#cfeaff');
    if (papel.startsWith('vidrio-') && !espacioAct) return conColor
      ? new THREE.Color(PROGRAMA[PROG_DE[papel]]).lerp(blanco, 0.5)
      : new THREE.Color('#dce3ed');
    if (espacioAct) { const e = espacioDe(papel); return e ? new THREE.Color(ESPACIO_COLOR[e]) : blanco; }
    if (papel === 'aro' && conAro()) return new THREE.Color(PROGRAMA.aro);
    if (COLOR_PAPEL[papel]) return conColor ? new THREE.Color(COLOR_PAPEL[papel]) : blanco;   // (papelTenido)
    const pr = PROG_DE[papel];
    if (!conColor || !pr) return blanco;
    return new THREE.Color(PROGRAMA[pr]).lerp(blanco, 0.15);
  }
  const esResaltado = d => d.subuso === resaltado.s || (resaltado.s === 'aro' && d.papel === 'aro');
  // Subusos (ver SUBUSOS): dentro de su uso, el tono de su parte; fuera, el de siempre.
  function tintaSub(d, actual) {
    const c = d.subuso && SUBUSO_COLOR[d.subuso];
    if (!c || espacioAct || !subusoActivo(d.subAp)) return actual;
    const clay = estilo === ESTILOS.clay;
    if (!conColor && !clay) return actual;
    const col = new THREE.Color(clay && !conColor ? c[1] : c[0]);
    return d.papel.startsWith('vidrio') ? col.lerp(blanco, 0.5) : clay ? col : col.lerp(blanco, 0.15);
  }
  // Al seleccionar un uso, los demás quedan visibles y translúcidos al 15 %.
  function apagado(papel) {
    if (!resalta || espacioAct) return false;
    return (RESALTA_PAPELES[resalta] || []).indexOf(papel) < 0;
  }
  function apagadaLinea(base) {
    if (!resalta || espacioAct) return false;
    return !(resalta === 'paisajismo' && LINEAS_PAISAJE.indexOf(base) >= 0) && !(resalta === 'estacionamiento' && (base === 'est' || base === 'rampa'));
  }
  const TENUE = 0.15;
  /* Sin nada elegido manda la planta baja: el paisaje, la plaza y lo que se desplanta
     en el piso suben; los módulos (arriba) bajan. */
  const PLANTA_BAJA = ['predio', 'plaza', 'verde', 'tezontle', 'agua', 'filtro', 'arbusto', 'copa', 'nave', 'cultura', 'industria'];
  /* Un papel teñido: se porta como su papel base (estilo, Clay, Resaltar, Público / privado, planta baja) y, con Color,
     toma su color propio en vez del de su programa (el paisaje del boceto: cada franja y cada especie con el suyo). */
  function papelTenido(base, color) {
    const p = base + '~' + color.replace('#', '').toLowerCase();
    if (!COLOR_PAPEL[p]) {
      COLOR_PAPEL[p] = color;
      Object.values(ESTILOS).forEach(e => { if (e.papel && e.papel[base]) e.papel[p] = e.papel[base]; });
      if (PROG_DE[base]) PROG_DE[p] = PROG_DE[base];
      if (DEL_PROYECTO.indexOf(base) >= 0) DEL_PROYECTO.push(p);
      Object.values(RESALTA_PAPELES).forEach(l => { if (l.indexOf(base) >= 0) l.push(p); });
    }
    if (PLANTA_BAJA.indexOf(base) >= 0 && PLANTA_BAJA.indexOf(p) < 0) PLANTA_BAJA.push(p);
    return p;
  }
  // Inspeccionando un apartado, lo demás casi desaparece (REF)
  const REF = 0.1;
  function enfasis(papel, ref) {
    if (aisl) return 1;   // aislado: lo que queda se ve entero
    if (ref) return REF;
    if (apagado(papel)) return 1;
    if (estilo === ESTILOS.clay) return 1;
    if (!resalta && !espacioAct) {
      if (papel === 'modulo' || papel === 'social') return 0.5;
      if (PLANTA_BAJA.indexOf(papel) >= 0) return 1.3;
    }
    return 1;
  }
  function aplicaEstilo() {
    if (lineasListas) lineasRevit();   // (Rayado, Clay, estructura o elevación: las de Revit, en el fondo)
    escena.background = new THREE.Color(elevacionAct ? '#f2ffff' : estilo.cielo || estilo.fondo);
    const nada = !resalta && !espacioAct;
    Object.keys(MATS).forEach(k => {
      const m = MATS[k], e = estilo.papel[m.userData.papel] || estilo.papel.proyecto, u = m.uniforms;
      u.uModo.value = e.modo !== undefined ? e.modo : estilo === ESTILOS.plano ? 1 : 0;
      // con Color, más tinta: que contraste con el negro
      u.uFondo.value.set(estilo.fondo); u.uTono.value = (e.tono || 0.4) * (conColor ? 1.35 : 1); u.uPaso.value = e.paso || 3; u.uGrueso.value = (e.grueso || 0.22) * (conColor ? 1.3 : 1) * TRAZO.grueso; u.uMundo.value = e.mundo || 0; u.uGris.value = e.gris || 0.1; u.uGrano.value = e.grano || 0;
      u.uTinta.value = tintaSub(m.userData, tinta(m.userData.papel));
      // Público / privado: las áreas se llenan de su color (el croquis sólo tenía aristas)
      if (espacioAct && espacioDe(m.userData.papel)) {
        if (u.uModo.value > 1.5) { u.uGris.value = Math.max(u.uGris.value, 0.2); u.uTono.value = Math.max(u.uTono.value, 0.45); }
        else u.uTono.value = Math.min(1, u.uTono.value * 2.2);
      }
      u.uBrillo.value = enfasis(m.userData.papel, m.userData.ref) * ((conEsquema || tenueCirc) ? TENUE_ESQ : 1) * (resaltado && !esResaltado(m.userData) ? 0.22 : 1);
      const ap = apagado(m.userData.papel), vid = m.userData.papel.startsWith('vidrio'), inf = !!infraAct;
      u.uOpacidad.value = (ap ? TENUE : 1) * (inf ? 0.09 : 1); m.transparent = ap || vid || inf; m.depthWrite = !ap && !vid && !inf;
      // inspeccionando la estructura: de lo demás, sólo el contorno (menos el aro)
      m.visible = !(enEstr && !m.userData.estr && m.userData.papel !== 'aro');
      if (enEstr && m.userData.estr) { u.uBrillo.value = 1; u.uModo.value = 0; u.uGris.value = 0.5; }
      m.needsUpdate = true;
    });
    Object.keys(ARISTAS).forEach(k => {
      const m = ARISTAS[k], e = estilo.papel[m.userData.papel] || estilo.papel.proyecto;
      m.color.copy(tintaSub(m.userData, tinta(m.userData.papel)));
      m.opacity = Math.min(1, (elevacionAct ? Math.max(0.55, e.arista || 0) : e.arista || 0) * enfasis(m.userData.papel, m.userData.ref)) * (apagado(m.userData.papel) ? TENUE : 1) * (resaltado && !esResaltado(m.userData) ? 0.2 : 1) * (estilo.blanco || 1) * ((conEsquema || tenueCirc) ? TENUE_ESQ : 1) * (infraAct ? 0.09 : 1) * TRAZO.opacidad;
      if (enEstr && m.userData.papel !== 'aro' && m.opacity > 0.001) m.opacity = 0.42;
      m.visible = m.opacity > 0.001 && !(sinLineas() && !/^est/.test(m.userData.papel || ''));
    });
    Object.keys(LINEAS).forEach(k => {
      const m = LINEAS[k], base = m.userData.nombre.split('-')[0];
      const pb = nada && ['pasto', 'flor', 'junco', 'tronco', 'sendero', 'rayo'].indexOf(base) >= 0 ? 1.3 : 1;
      m.opacity = Math.min(1, (elevacionAct ? 0.42 : estilo.lineas[base] !== undefined ? estilo.lineas[base] : 0.4) * (m.userData.ref ? REF : pb)) * (apagadaLinea(base) ? TENUE : 1) * ((conEsquema || tenueCirc) ? TENUE_ESQ : 1) * (infraAct ? 0.09 : 1) * TRAZO.opacidad;
      if (enEstr) { const est = m.userData.nombre === 'columna'; m.opacity = est ? 1 : m.opacity * 0.6; m.depthTest = !est; m.renderOrder = est ? 5 : 0; }
      else { m.depthTest = true; m.renderOrder = 0; }
      if (espacioAct && LINEAS_PAISAJE.indexOf(base) >= 0) m.color.set(ESPACIO_COLOR.publico);
      else if (conColor && m.userData.colorColor) m.color.set(m.userData.colorColor);
      else if (estilo === ESTILOS.clay) m.color.set(base.indexOf('ctx') === 0 ? '#a9adae' : '#717779');
      else m.color.set(m.userData.color);
    });
    // árboles de croquis: con Color, verde claro; tenues como referencia o si se resalta otra cosa
    const refArb = !GENERAL && ESC !== 'paisajismo', apArb = apagadaLinea('pasto');
    VEG.aplica(MATS_VEG, { clay: estilo === ESTILOS.clay, fondo: estilo.fondo, brillo: (refArb ? REF : 1) * ((conEsquema || tenueCirc) ? TENUE_ESQ : 1), espacio: espacioAct ? ESPACIO_COLOR.publico : null, color: conColor, tenue: apArb, infra: !!infraAct, estr: enEstr });
    // los árboles del boceto: con Color, el follaje de su especie
    if (conColor && estilo !== ESTILOS.clay && !espacioAct) VEG_TINTA.forEach(t => t.m.uniforms.uTinta.value.set(t.c));
    if (estiloPers) estiloPers();
    ajustaLod(true);
    suelos.forEach(o => { o.visible = !elevacionAct; });
    escena.traverse(o => { if (o.userData.exceso) o.visible = !elevacionAct; });
    pide();
  }

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), suelos = [];
  function visiblesPicables() { return picables.filter(m => { let o = m; while (o) { if (!o.visible) return false; o = o.parent; } return true; }); }
  /* ----- piezas: grupos que se arman / desarman y que se pican ----- */
  const raizG = new THREE.Group(); escena.add(raizG);
  const piezas = [];     // { g, z (orden de armado 0…1), ap }
  const picables = [];   // mallas con userData.ap
  function pieza(nombre, ap, orden) {
    const g = new THREE.Group(); g.name = nombre; g.userData.ap = ap; raizG.add(g);
    piezas.push({ g, z: orden || 0, ap });
    return g;
  }
  /* Partes de cada uso, para aislarlo (ver aisla): cada una se oculta sola y,
     si tiene hacia dónde, se desplaza (despiece). objs: los grupos que mueve;
     dir: [x, y, z] en m (mundo) o, por grupo, en su userData.dir. */
  const PARTES = {};
  function parte(ap, id, nombre, objs, dir, oculta, grupo) {
    (PARTES[ap] = PARTES[ap] || []).push({ id, nombre, objs, dir: dir || null, oculta: !!oculta, oculto: !!oculta, desplazado: false, k: 0, grupo: !!grupo });
  }
  // (2026-10-12, Gabriel: «poder apagar toda la cubierta de una y todas las paredes de una»): una parte-grupo junta
  // grupos que también tienen su parte propia; sólo se oculta (no se desplaza) y basta con que una de las dos esté oculta
  const parteGrupo = (ap, id, nombre, objs) => { if (objs.length) parte(ap, id, nombre, objs, null, false, true); };
  // Aristas de croquis: cada arista en dos trazos a mano (un poco chuecos, con
  // un quiebre a la mitad) que se pasan de las esquinas, como en un dibujo.
  const CROQUIS = ['nave', 'industria', 'cultura', 'aro', 'modulo', 'social', 'modcom', 'proyecto', 'vidrio'];
  function aristasCroquis(eg) {
    if (!TRAZO.aMano) return eg;   // aristas exactas: no se pasan de las esquinas
    const p = eg.attributes.position.array, l = new Lineas(), azar = G.aleatorio(31);
    const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    for (let i = 0; i < p.length; i += 6) {
      const a = new THREE.Vector3(p[i], p[i + 1], p[i + 2]), b = new THREE.Vector3(p[i + 3], p[i + 4], p[i + 5]), d = b.clone().sub(a), L = d.length();
      if (L < 0.05) continue;
      d.normalize();
      const n = Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0), m = new THREE.Vector3().crossVectors(d, n).normalize();
      for (let k = 0; k < 1; k++) {   // un solo trazo: delgado
        const pasa = Math.min(0.6, L * 0.08) * (0.6 + azar()), j = () => (azar() - 0.5) * Math.min(0.12, L * 0.02) * (k + 1);
        const a2 = a.clone().addScaledVector(d, -pasa * (k ? 0.4 : 1)).addScaledVector(m, j()), b2 = b.clone().addScaledVector(d, pasa * (k ? 1 : 0.4)).addScaledVector(m, j());
        const mid = a2.clone().lerp(b2, 0.4 + azar() * 0.2).addScaledVector(m, j() * 1.5).addScaledVector(n, j());
        l.seg(a2.toArray(), mid.toArray()); l.seg(mid.toArray(), b2.toArray());
      }
    }
    return l.geo();
  }
  /* malla + sus aristas (las que doblan más de umbral grados). geos(): las
     geometrías (la malla, sus aristas y las extra), que no dependen de la
     escena; ponGeos(): las pone con los materiales de esta escena. pon() hace
     las dos; con fija(clave, …) las geometrías se arman una vez por sesión. */
  function geos(malla, papel, umbral, extraAristas, exactas) {
    const g = malla.geo ? malla.geo() : malla, c = { g };
    if (umbral !== false) {
      let eg = new THREE.EdgesGeometry(g, umbral || 25);
      if (!exactas && CROQUIS.indexOf(papel) >= 0) eg = aristasCroquis(eg);
      c.eg = pareja(eg);
    }
    if (extraAristas) {
      const eg = extraAristas.isBufferGeometry ? extraAristas : extraAristas.geo();
      c.ex = pareja(!exactas && CROQUIS.indexOf(papel) >= 0 ? aristasCroquis(eg) : eg);
    }
    return c;
  }
  // arma(): las geometrías (geos o {g, eg, ex}); sólo corre si no están en la CACHE
  function fija(clave, arma) {
    if (!CACHE.has(clave)) CACHE.set(clave, fijas(arma()));
    return CACHE.get(clave);
  }
  function ponGeos(grupo, c, papel, ap, estr, soloAristas) {
    const ref = !GENERAL && ap !== ESC && ap !== 'aro';   // inspeccionando: todo lo ajeno, hasta el piso (el aro no: siempre se ve)
    const clave = papel + (ref ? '-ref' : '') + (estr ? '-estr' : '');
    let me = null;
    if (!soloAristas) {
      const mat = material(clave); mat.userData.papel = papel; mat.userData.ref = ref; mat.userData.estr = !!estr;
      me = new THREE.Mesh(c.g, mat);
      me.userData.ap = ap; me.userData.estr = !!estr;
      grupo.add(me);
      if (ap) picables.push(me);
    }
    [c.eg, c.ex].forEach(eg => {
      if (!eg) return;
      const am = arista(clave); am.userData.papel = papel; am.userData.ref = ref;
      const ar = new THREE.LineSegments(eg, am);
      ar.userData.exceso = eg === c.ex;
      grupo.add(ar);
    });
    return me;
  }
  function pon(grupo, malla, papel, ap, umbral, extraAristas, estr) { return ponGeos(grupo, geos(malla, papel, umbral, extraAristas), papel, ap, estr); }
  // Preexistencia, primer corte: Luis confirmó que las dos naves orientales
  // son las mismas que ya figuran en el levantamiento de Contexto.3dm.
  // Se construyen completas, sin el recorte del aro propuesto.
  const historiaGrupo = new THREE.Group();
  historiaGrupo.name = 'historia-preexistencia-confirmada';
  historiaGrupo.visible = false;
  escena.add(historiaGrupo);
  historiaGrupo.add(new THREE.AmbientLight(0xffffff, 0.7));
  const historiaLuz = new THREE.DirectionalLight(0xffffff, 0.7);
  historiaLuz.position.set(-50, 90, 40);
  historiaGrupo.add(historiaLuz);
  const historiaBlanco = new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide });
  const historiaPiso = new THREE.MeshBasicMaterial({ color: 0x151515, side: THREE.DoubleSide });
  const historiaContorno = new THREE.LineBasicMaterial({ color: 0xffffff });
  function ponHistoria(grupo, malla, piso) {
    const geometria = malla.geo();
    grupo.add(new THREE.Mesh(geometria, piso ? historiaPiso : historiaBlanco));
    grupo.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometria, 12), historiaContorno));
  }
  const historiaSuelo = new Malla();
  tapa(historiaSuelo, rect(PB.u0, PB.v0, PB.u1, PB.v1), -0.02);
  ponHistoria(historiaGrupo, historiaSuelo, true);
  function naveHistoria(grupo, nv) {
    const g = new THREE.Group(), m = new Malla();
    grupo.add(g);
    const paso = (nv.u1 - nv.u0) / nv.n;
    for (let j = 0; j < nv.n; j++) {
      const u0 = nv.u0 + j * paso, u1 = u0 + paso, um = (u0 + u1) / 2;
      const v0 = nv.v0, v1 = nv.v1, a = nv.alero, c = nv.cumbre;
      const altura = u => a + (c - a) * Math.max(0, 1 - Math.abs(u - um) / (paso / 2));
      muros(m, rect(u0, v0, u1, v1), 0, 0, altura);
      m.tri(W(u0, v0, a), W(um, v0, c), W(u1, v0, a));
      m.tri(W(u1, v1, a), W(um, v1, c), W(u0, v1, a));
      m.quad(W(u0, v0, a), W(u0, v1, a), W(um, v1, c), W(um, v0, c));
      m.quad(W(um, v0, c), W(um, v1, c), W(u1, v1, a), W(u1, v0, a));
    }
    ponHistoria(g, m, false);
  }
  G.NAVES.forEach((nv, i) => {
    const g = new THREE.Group();
    g.name = i ? 'nave-oriente-norte' : 'nave-oriente-sur';
    historiaGrupo.add(g); naveHistoria(g, nv);
  });
  // La vista de Earth muestra dos conjuntos al oeste, separados de las naves
  // del este y por un callejón transversal. Sus subdivisiones y alturas son
  // aproximaciones de lectura, no datos constructivos medidos.
  function bloqueHistoria(grupo, id, planta, z0, z1) {
    const g = new THREE.Group(), m = new Malla();
    g.name = id; grupo.add(g);
    prisma(m, rect(planta[0], planta[1], planta[2], planta[3]), z0, z1);
    ponHistoria(g, m, false);
  }
  function cobertizoHistoria(grupo, id, planta, altoOeste, altoEste) {
    const [u0, v0, u1, v1] = planta, g = new THREE.Group(), m = new Malla();
    g.name = id; grupo.add(g);
    muros(m, rect(u0, v0, u1, v1), 0, 0, u => altoOeste + (altoEste - altoOeste) * (u - u0) / (u1 - u0));
    m.quad(W(u0, v0, altoOeste), W(u1, v0, altoEste), W(u1, v1, altoEste), W(u0, v1, altoOeste));
    ponHistoria(g, m, false);
  }
  const noroeste = new THREE.Group();
  noroeste.name = 'conjunto-noroeste-earth'; historiaGrupo.add(noroeste);
  // Cobertizo largo de Fresno: la cubierta baja hacia el patio interior.
  cobertizoHistoria(noroeste, 'cubierta-fresno-inclinada', [449, 419, 469, 487], 7.2, 5.5);
  bloqueHistoria(noroeste, 'ala-norte', [469, 468, 491, 487], 0, 5.2);
  bloqueHistoria(noroeste, 'anexo-suroeste', [469, 419, 478, 441], 0, 5.8);
  // Tres naves cortas separadas por juntas; las dos mayores del este vienen de G.NAVES.
  naveHistoria(noroeste, { u0: 479, u1: 496, v0: 419, v1: 458, n: 1, alero: 6.3, cumbre: 7.6 });
  naveHistoria(noroeste, { u0: 498, u1: 509, v0: 419, v1: 458, n: 1, alero: 5.9, cumbre: 7.5 });
  naveHistoria(noroeste, { u0: 510, u1: 521, v0: 419, v1: 458, n: 1, alero: 5.9, cumbre: 7.5 });
  bloqueHistoria(noroeste, 'ala-patio-oeste', [492, 462, 499, 487], 0, 5.0);
  bloqueHistoria(noroeste, 'ala-patio-norte', [499, 479, 522, 487], 0, 5.2);
  bloqueHistoria(noroeste, 'ala-patio-este', [516, 462, 522, 479], 0, 5.0);

  const suroeste = new THREE.Group();
  suroeste.name = 'conjunto-suroeste-earth'; historiaGrupo.add(suroeste);
  bloqueHistoria(suroeste, 'cubierta-principal', [449, 345, 484, 395], 0, 6.0);
  bloqueHistoria(suroeste, 'franja-sur-dos-niveles', [449, 324, 503, 345], 0, 9.0);
  bloqueHistoria(suroeste, 'ala-hacia-naves', [484, 372, 503, 395], 0, 5.5);
  bloqueHistoria(suroeste, 'monitor-de-cubierta', [452, 349, 459, 376], 6.0, 6.8);
  // Reutiliza el eje ferroviario ESPUELA del visor, al nivel original del suelo;
  // la pasarela elevada del proyecto queda oculta durante Historia.
  const rielesHistoria = new Lineas(), ejeVias = ESPUELA[ESPUELA.length - 1][1];
  for (const lado of [-0.72, 0.72]) rielesHistoria.seg(W(PB.u0, ejeVias + lado, 0.12), W(ESP_FIN, ejeVias + lado, 0.12));
  for (let u = PB.u0 + 0.5; u < ESP_FIN; u += 1.6) rielesHistoria.seg(W(u, ejeVias - 1.3, 0.1), W(u, ejeVias + 1.3, 0.1));
  const viasHistoria = new THREE.LineSegments(rielesHistoria.geo(), historiaContorno);
  viasHistoria.name = 'vias-existentes-eje-espuela'; historiaGrupo.add(viasHistoria);
  function portonHistoria(id, u) {
    const lineas = new Lineas(), v0 = 396.6, v1 = 417.5, alto = 3.2;
    for (const v of [v0, v1]) lineas.seg(W(u, v, 0.1), W(u, v, alto));
    for (const h of [0.2, alto]) lineas.seg(W(u, v0, h), W(u, v1, h));
    for (let v = v0 + 1.2; v < v1; v += 1.2) lineas.seg(W(u, v, 0.2), W(u, v, alto));
    const puerta = new THREE.LineSegments(lineas.geo(), historiaContorno);
    puerta.name = id; historiaGrupo.add(puerta);
  }
  portonHistoria('porton-fresno', PB.u0 + 0.4);
  portonHistoria('porton-sabino', PB.u1 - 0.4);
  let historiaActiva3D = false, historiaVisibleAntes = null, historiaRaizAntes = null, historiaFondoAntes = null;
  function historiaModo(si) {
    if (!!si === historiaActiva3D) return;
    historiaActiva3D = !!si;
    if (si) {
      historiaVisibleAntes = new Map(escena.children.filter(o => o !== historiaGrupo).map(o => [o, o.visible]));
      historiaRaizAntes = new Map(raizG.children.map(o => [o, o.visible]));
      historiaFondoAntes = escena.background;
      historiaVisibleAntes.forEach((visible, o) => { o.visible = false; });
      historiaRaizAntes.forEach((visible, o) => { if (o !== ext.grupoContexto) o.visible = false; });
      // El contexto urbano es el mismo grupo del proyecto, sin duplicar edificios.
      raizG.visible = true;
      historiaGrupo.visible = true;
      escena.background = new THREE.Color('#08090b');
    } else {
      historiaGrupo.visible = false;
      if (historiaRaizAntes) historiaRaizAntes.forEach((visible, o) => { if (o !== ext.grupoContexto) o.visible = visible; });
      if (historiaVisibleAntes) historiaVisibleAntes.forEach((visible, o) => { o.visible = visible; });
      if (ext.vista) ext.vista(X);
      escena.background = historiaFondoAntes;
      historiaVisibleAntes = historiaRaizAntes = historiaFondoAntes = null;
    }
    pide();
  }
  // lin: Lineas o una BufferGeometry de segmentos
  function ponLineas(grupo, lin, nombre, color, colorColor, ap, extra) {
    if (lin.isBufferGeometry ? !lin.attributes.position.count : !lin.p.length) return null;
    const ref = !GENERAL && ap !== ESC && ap !== 'aro' && nombre.indexOf('sol') !== 0;   // (el sol no se apaga)
    const m = linea(nombre + (ref ? '-ref' : ''), color);
    m.userData.ref = ref; if (colorColor) m.userData.colorColor = colorColor;
    Object.assign(m, extra || {});
    const l = new THREE.LineSegments(pareja(lin.isBufferGeometry ? lin : lin.geo()), m);
    grupo.add(l);
    return l;
  }

  const matArbol = VEG.matVeg(DIB.base), matArbusto = VEG.matVeg(DIB.base, { suave: 1, encoge: 1, lod: 'arbustos' }), MATS_VEG = [matArbol, matArbusto];
  const VEG_TINTA = [];   // { m, c }: materiales de árbol con el color de su especie (el paisaje del boceto)
  ESCENAS_EST.add(aplicaEstilo);
  // LOD de lo que son líneas y puntos (pasto, flores, juncos): se funden con la distancia cámara–objetivo (G.LOD.pastos)
  const LOD_LINEAS = ['pasto', 'flor', 'junco'];
  function ajustaLod(fresco) {
    const k = G.lodK('pastos', MORF < 1 && cam === camP && !TOMA ? DIST_OJO : camP.position.distanceTo(base.c));
    Object.keys(LINEAS).forEach(n => {
      const m = LINEAS[n], b = m.userData.nombre.split('-')[0]; if (LOD_LINEAS.indexOf(b) < 0) return;
      if (fresco || m.userData.op0 === undefined) m.userData.op0 = m.opacity;
 m.opacity = m.userData.op0 * k; m.visible = k > 0.01;
    });
  }
  // Arte y cultura detallado: el paisaje sólo se quita donde estorba de verdad
  // (los módulos de planta baja; el foso del auditorio se quitó en la v35); los árboles, además,
  // bajo la losa del nivel 1. Lo demás del suelo sigue debajo del edificio.
  // (se arma una vez: ya trasladado al diagrama y con sus aristas)
  const CD = CULTURA_DET ? fija('cultura', () => {
    const cd = CULTURA_DET.construye(), d = [CULTURA_DET.DX - CEN[0], CULTURA_DET.DZ, -(CULTURA_DET.DY - CEN[1])], r = { cd };
    Object.keys(cd.mallas).forEach(k => { const g = cd.mallas[k]; g.translate(d[0], d[1], d[2]); g.computeVertexNormals(); r['m-' + k] = geos(g, 'cultura', k === 'acero' ? false : 20); });
    Object.keys(cd.lineas).forEach(k => { r['l-' + k] = pareja(cd.lineas[k].translate(d[0], d[1], d[2])); });
    Object.values(r).forEach(x => { if (x.g) fijas(x); });
    return r;
  }).cd : null;
  const CDG = CD ? CACHE.get('cultura') : null;
  // el aro se ensancha sobre la azotea de arte y cultura (son uno)
  if (CD) G.ponPlataforma(CD.azotea);
  // el paisaje del Boceto 01d (el de la presentación; ver paisajeBoceto). Con él no hay laguna y lo que no lleva
  // franja (la plaza y los andadores) es piso, no área verde
  const BOC = window.ATLAMPA_HISTORIA_PAISAJE || null;
  const pisado = (u, v) => !!CD && CD.pisa.some(q => G.dentro(u, v, q));
  const bajoLosa = (u, v) => !!CD && G.dentro(u, v, CD.losa1);
  // Comercio: la huella de la nave norte trae su propio piso (con la zanja y el
  // jardín hundidos), así que el suelo y el predio se recortan ahí
  const CAJA_N = MERCADO && MERCADO.paso3 ? MERCADO.cajaN : null;
  function conHuecoN(c, z, m, recorte) {
    menosCaja(c, CAJA_N).forEach(q => {
      const r = recorte ? G.recortaConvexo(q, recorte) : rect(q[0], q[1], q[2], q[3]);
      if (!r) return;
      tapa(m, r, z);   // (sin el hueco del foso de arte y cultura: el auditorio se quitó en la v35)
    });
  }

  /* ===== 1. Sitio =====
     La banqueta usa el perímetro de SITE_PLANTILLA en Revit; el predio interior
     conserva la planta ajustada para ese encaje. Las calles exteriores siguen
     el contexto existente (GF) hasta que se cotejen sus ejes en Revit. */
  const gSitio = pieza('sitio', null, 0);
  const PRED = G.PRED, GUP = G.GUP;
  // un lado de la guarnición del predio, prolongado (eje 1: u en función de v; eje 0: v en función de u)
  const enLinea = (a, b, t, eje) => a[1 - eje] + (b[1 - eje] - a[1 - eje]) * (t - a[eje]) / (b[eje] - a[eje]);
  {
    // el suelo del bloque; en el estacionamiento, con el hueco del predio (se ve la excavación)
    const m = new Malla();
    if (ESC === 'estacionamiento') tapaHueco(m, rect(S.u0, S.v0, S.u1, S.v1), PRED, 0);
    else if (CAJA_N) conHuecoN([S.u0, S.v0, S.u1, S.v1], 0, m);   // Comercio: sin suelo bajo la nave norte (zanja y jardín hundidos)
    else tapa(m, rect(S.u0, S.v0, S.u1, S.v1), 0);
    suelos.push(pon(gSitio, m, 'suelo', null));
    const [SW, SE, NE, NW] = [[GU.o, GU.s], [GU.e, GU.s], [GU.e, GU.n], [GU.o, GU.n]];
    const uO = v => enLinea(SW, NW, v, 1), uE = v => enLinea(SE, NE, v, 1), vS = u => enLinea(SW, SE, u, 0), vN = u => enLinea(NW, NE, u, 0);
    // calles: Fresno, Sabino, Clavel y Eulalia Guzmán (de lado a lado del bloque)
    const ar = new Malla();
    [[[GF.o, S.v0], [uO(S.v0), S.v0], [uO(S.v1), S.v1], [GF.o, S.v1]],
      [[uE(S.v0), S.v0], [GF.e, S.v0], [GF.e, S.v1], [uE(S.v1), S.v1]],
      [[S.u0, GF.s], [S.u1, GF.s], [S.u1, vS(S.u1)], [S.u0, vS(S.u0)]],
      [[S.u0, vN(S.u0)], [S.u1, vN(S.u1)], [S.u1, GF.n], [S.u0, GF.n]]].forEach(q => tapa(ar, q, 0.02));
    pon(gSitio, ar, 'calle', null, false);
    // banquetas de enfrente (y las esquinas)
    const bq = new Malla();
    [[[S.u0, vS(S.u0)], [GF.o, vS(GF.o)], [GF.o, vN(GF.o)], [S.u0, vN(S.u0)]],
      [[GF.e, vS(GF.e)], [S.u1, vS(S.u1)], [S.u1, vN(S.u1)], [GF.e, vN(GF.e)]],
      [[uO(S.v0), S.v0], [uE(S.v0), S.v0], [uE(GF.s), GF.s], [uO(GF.s), GF.s]],
      [[uO(GF.n), GF.n], [uE(GF.n), GF.n], [uE(S.v1), S.v1], [uO(S.v1), S.v1]],
      rect(S.u0, S.v0, GF.o, GF.s), rect(GF.e, S.v0, S.u1, GF.s), rect(S.u0, GF.n, GF.o, S.v1), rect(GF.e, GF.n, S.u1, S.v1)].forEach(r => prisma(bq, r, 0, 0.15));
    // la banqueta del predio (Rhino): el anillo entre su guarnición y el predio, a ras (+0.20)
    tapaHueco(bq, GUP, PRED, 0.2);
    muros(bq, GUP, 0, 0.2);
    pon(gSitio, bq, 'banqueta', null, 30);
  }
  // predio, área verde, plaza y la espuela (Heliotropo ya no es calle: es predio)
  const gPredio = pieza('predio', null, 0.02);
  {
    const m = new Malla();
    if (CAJA_N) conHuecoN([PB.u0, PB.v0, PB.u1, PB.v1], 0.2, m, PRED);   // Comercio: la nave norte trae su propio piso
    else tapa(m, PRED, 0.2);
    // el área verde es del paisaje (se queda en su apartado) pero no se pica: picar el piso no abre nada
    const verde = pon(gPredio, m, PAI && !BOC ? 'verde' : 'predio', PAI || BOC ? 'paisajismo' : null, 1);
    picables.splice(picables.indexOf(verde), 1);
    suelos.push(verde);
    // plaza cultural: rectángulo menos el aro (con su chipote): el borde de
    // afuera del aro entre donde cruza el lado oriente (u1) y el sur (v0) de la plaza
    const P = PLAZA_C, borde = t => G.aroPunto(t, ANILLO.re);
    const corta = (f, a, b) => { for (let k = 0; k < 50; k++) { const m = (a + b) / 2; if ((f(a) > 0) === (f(m) > 0)) a = m; else b = m; } return (a + b) / 2; };
    const aN = corta(t => borde(t)[0] - P.u1, 60, 135), aS = corta(t => borde(t)[1] - P.v0, 135, 200), pl = [[P.u0, P.v1], [P.u1, P.v1]];
    for (let i = 0; i <= 60; i++) pl.push(borde(aN + (aS - aN) * i / 60));
    pl.push([P.u0, P.v0]);
    const mp = new Malla(); tapa(mp, pl, 0.22); pon(gPredio, mp, 'plaza', 'cultura', 1);
    {
    /* La espuela por Heliotropo ya no lleva tren: es un paso peatonal (Gabriel,
       2026-10-09) de 4 m sobre el que se siguen viendo los rieles y los
       durmientes. Donde cruza la laguna sube a un puente (+1.45, ≈ 1.2 m sobre el
       agua) por rampas al ≤ 8 % con descansos de 1.20 a cada 6 m (NTC 2.2.2.4) y
       barandal de 0.90 donde el vacío pasa de 0.30. */
    const VH = (HE[0] + HE[1]) / 2, Z0 = 0.27, ZP = 1.45, MED = 2.0, u0 = GU.o;
    const perfil = [[u0, Z0]];
    const LG = PAI && !BOC && PAI.laguna, dv = LG ? VH - LG.c[1] : 0;   // (con el boceto no hay laguna: el paso va a nivel)
    if (LG && Math.abs(dv) < LG.borde) {
      const x = Math.sqrt(LG.borde * LG.borde - dv * dv), p0 = LG.c[0] - x - 1, p1 = LG.c[0] + x + 1;
      const nr = Math.ceil((ZP - Z0) / 0.48 - 1e-9), dz = (ZP - Z0) / nr, LR = nr * 6 + (nr - 1) * 1.2;
      const rampa = (ua, sentido) => {   // de ua, subiendo hacia el puente (sentido +1: hacia +u)
        let u = ua, z = Z0;
        for (let k = 0; k < nr; k++) { u += 6 * sentido; z += dz; perfil.push([u, z]); if (k < nr - 1) { u += 1.2 * sentido; perfil.push([u, z]); } }
      };
      perfil.push([p0 - LR, Z0]); rampa(p0 - LR, 1);
      perfil.push([p1, ZP]);
      const baja = []; { let u = p1, z = ZP; for (let k = 0; k < nr; k++) { u += 6; z -= dz; baja.push([u, z]); if (k < nr - 1) { u += 1.2; baja.push([u, z]); } } }
      perfil.push(...baja);
    }
    perfil.push([ESP_FIN, Z0]);
    const zEn = u => { for (let i = 1; i < perfil.length; i++) if (u <= perfil[i][0]) { const a = perfil[i - 1], b = perfil[i]; return a[1] + (b[1] - a[1]) * (u - a[0]) / ((b[0] - a[0]) || 1); } return Z0; };
    // (los rieles y los durmientes van en mallas aparte, marcadas: el render los pinta de acero y madera; 2026-12-01, Diego:
    // «que se vea más la espuela»)
    const m = new Malla(), mR = new Malla(), mD = new Malla(), le = new Lineas();
    const caja = (ua, ub, va, vb, za0, za1, zb0, zb1, M) => {   // caja inclinada a lo largo de u (z en ua y en ub)
      const P = [[ua, va, za0], [ub, va, zb0], [ub, vb, zb0], [ua, vb, za0], [ua, va, za1], [ub, va, zb1], [ub, vb, zb1], [ua, vb, za1]].map(q => W(q[0], q[1], q[2]));
      [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]].forEach(f => (M || m).quad(P[f[0]], P[f[1]], P[f[2]], P[f[3]]));
    };
    for (let i = 1; i < perfil.length; i++) {
      const [ua, za] = perfil[i - 1], [ub, zb] = perfil[i];
      if (ub - ua < 1e-3) continue;
      const alto = Math.max(za, zb) - Z0 > 0.05;
      caja(ua, ub, VH - MED, VH + MED, za - (alto ? 0.3 : 0.03), za, zb - (alto ? 0.3 : 0.03), zb);   // la losa del paso
      // los rieles (sobre los durmientes)
      [-0.72, 0.72].forEach(o => caja(ua, ub, VH + o - 0.035, VH + o + 0.035, za + 0.08, za + 0.2, zb + 0.08, zb + 0.2, mR));
      // barandal donde el paso va en alto
      if (alto) [-MED, MED].forEach(o => {
        [0.1, 0.5, 0.9].forEach(h => le.seg(W(ua, VH + o, za + h), W(ub, VH + o, zb + h)));
        for (let u = ua; u < ub; u += 0.3) le.seg(W(u, VH + o, zEn(u)), W(u, VH + o, zEn(u) + 0.9));
      });
    }
    // durmientes a cada metro
    for (let u = u0 + 0.5; u < ESP_FIN - 0.3; u += 1.0) { const z = zEn(u); caja(u - 0.11, u + 0.11, VH - 1.3, VH + 1.3, z, z + 0.08, z, z + 0.08, mD); }
    // pilas bajo el puente y las rampas, a cada 6 m
    for (let u = perfil[1] ? perfil[1][0] + 3 : u0; u < ESP_FIN; u += 6) {
      const z = zEn(u);
      if (z - Z0 > 0.5) [-1.5, 1.5].forEach(o => caja(u - 0.15, u + 0.15, VH + o - 0.15, VH + o + 0.15, 0.2, z - 0.3, 0.2, z - 0.3));
    }
    const mp = pon(gPredio, m, 'proyecto', null, 30); if (mp) mp.userData.espuela = 'paso';
    [[mR, 'riel'], [mD, 'durmiente']].forEach(([M, k]) => { const o = pon(gPredio, M, 'proyecto', null, 30); if (o) o.userData.espuela = k; });
    ponLineas(gPredio, le, 'columna-espuela', 0xffffff);
    }
  }

  /* ===== 2. Paisaje ===== */
  const gPai = pieza('paisaje', 'paisajismo', 0.08);
  const gPlantas = pieza('plantas', 'paisajismo', 0.3);
  /* El Boceto 01d de Atlampa Landscape (2026-12-01, Diego: «ya está en la presentación, que ese paisajismo también esté
     en el visualizador normal»): el mismo de la presentación (atlampa-historia.js, 3j), con el estilo del visor. Cada
     franja con su relleno y su contorno del color del boceto (con Color; sin él, en blanco; en Clay, sus tonos): los
     jardines inundables y los espejos de agua con su fondo, las guarniciones, el pasto navajita, los cuatro pétreos y
     la tierra de las arbustivas. Las arbustivas, los magueyes y las cañas como masas en su verde, con sus puntitos de
     flor; los pastos, juncos y espigas en trazo; los árboles 3D por especie. Queda como en el boceto (sin el paso del
     año, que es sólo de la presentación). Datos: atlampa-historia-paisaje.js (herramientas/prepara-paisaje-historia.py). */
  function paisajeBoceto(P) {
    const pares = G.pares, ESP = P.especies, ZQ = 0.34, ZI = 0.27, ZA = 0.24, azar = G.aleatorio(28), AP = 'paisajismo';
    const ref = !GENERAL && ESC !== AP, Y = new THREE.Vector3(0, 1, 0);
    // un polígono [ext, hoyo, …] (anillos planos [u, v, …]) como tapa a la altura z, con sus costados y su contorno
    const tapaPol = (m, pol, z, lin, alto) => {
      const [ext, ...hoyos] = pol.map(r => pares(r)), e = ccw(ext), todos = e.concat(...hoyos);
      THREE.ShapeUtils.triangulateShape(e.map(q => new THREE.Vector2(q[0], q[1])), hoyos.map(h => h.map(q => new THREE.Vector2(q[0], q[1]))))
        .forEach(t => m.tri(...t.map(k => W(todos[k][0], todos[k][1], z))));
      [e].concat(hoyos).forEach(r => { if (alto) muros(m, r, z - alto, z); if (lin) lin.poli(r.map(q => W(q[0], q[1], z + 0.01)), true); });
    };
    // una capa de polígonos: relleno con su papel teñido y contorno (líneas de sendero) de su color
    const capa = (nombre, pols, z, base, cara, linea, alto) => {
      if (!pols.length) return;
      const m = new Malla(), l = new Lineas();
      pols.forEach(p => tapaPol(m, p, z, l, alto));
      pon(gPai, m, papelTenido(base, cara), AP, false);
      ponLineas(gPai, l, 'sendero-' + nombre, 0xffffff, linea, AP);
    };
    const claro = c => '#' + new THREE.Color(c).lerp(new THREE.Color(1, 1, 1), 0.16).getHexString();   // (los puntitos, un poco más claros)
    const flores = (nombre, pts, c, px) => {
      if (!pts.length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const m = new THREE.PointsMaterial({ color: 0xffffff, size: px, sizeAttenuation: false, transparent: true });
      m.userData = { nombre: 'flor-' + nombre, color: 0xffffff, colorColor: claro(c) };
      LINEAS['flor-' + nombre] = m;
      const o = new THREE.Points(g, m); o.frustumCulled = false; gPlantas.add(o);
    };
    // 1 · el agua: los anillos inundables (en tonos de agua), los espejos y su fondo
    const AGUA = { 'E-009': '#a9b8ff', 'E-005': '#6fb6ff', 'E-013': '#9fd8ff', 'E-065': '#c4e6ff' };
    Object.keys(AGUA).forEach(id => capa('inundable-' + id, P.manchas.filter(m => m.id === id).flatMap(m => m.pol), ZI, 'agua', AGUA[id], AGUA[id], 0.12));
    capa('espejos', P.agua.flatMap(a => a.pol), ZA, 'agua', '#8fd0ff', '#bfe6ff', 0.1);
    const lf = new Lineas(); (P.fondos || []).forEach(r => lf.poli(pares(r).map(q => W(q[0], q[1], ZA + 0.012)), true));
    ponLineas(gPai, lf, 'rayo-fondo', 0xffffff, '#5e9fc6', AP);
    // 2 · los pisos: las guarniciones y el suelo de cada franja (la plaza y los andadores, sin franja: el piso del predio)
    capa('guarniciones', P.guarniciones, ZQ + 0.08, 'tezontle', '#f2eee6', '#cfcac0', 0.3);
    const SUELO = { 'E-060': ['#c8e07a', 'verde'], 'PT-1': ['#ff8a66', 'tezontle'], 'PT-2': ['#a8a29c', 'tezontle'], 'PT-3': ['#ffffff', 'tezontle'], 'PT-4': ['#d6d9d4', 'tezontle'] };
    const TIERRA = ['#e0aa78', 'verde'], porSuelo = {};
    P.manchas.forEach(m => { if (!AGUA[m.id]) (porSuelo[m.id] = porSuelo[m.id] || []).push(...m.pol); });
    Object.keys(porSuelo).forEach(k => {
      const [c, base] = SUELO[k] || TIERRA, lin = SUELO[k] ? c : (ESP[k] && ESP[k].boceto) || c;
      capa('suelo-' + k, porSuelo[k], ZQ, base, c, lin, false);
    });
    // 3 · la vegetación: cada especie en su franja, con su forma y sus flores
    const hojas = (n, alto, ancho, abre) => {   // n hojas que salen del centro (alto, ancho y apertura relativos a 1)
      const p = [];
      for (let i = 0; i < n; i++) {
        const a = i / n * 2 * Math.PI + (i % 2) * 0.3, h = alto[i % alto.length], ca = Math.cos(a), sa = Math.sin(a), w = ancho, mx = ca * abre * 0.55, mz = sa * abre * 0.55;
        p.push(0, 0, 0, mx - sa * w, h * 0.5, mz + ca * w, ca * abre, h, sa * abre);
        p.push(0, 0, 0, ca * abre, h, sa * abre, mx + sa * w, h * 0.5, mz - ca * w);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
    };
    const GEO = { domo: VEG.ESPECIES.arbusto, roseta: hojas(10, [1, 0.62], 0.12, 1), cana: hojas(5, [1, 0.8, 0.9], 0.2, 0.42) };
    const M4 = new THREE.Matrix4(), Q4 = new THREE.Quaternion(), S4 = new THREE.Vector3(), P4 = new THREE.Vector3();
    Object.keys(P.plantas).forEach(id => {
      const e = ESP[id], L = P.plantas[id], n = L.length / 3; if (!e || !n) return;
      const z0 = AGUA[id] ? ZI : ZQ, fl = [], florece = e.m.split('').some(c => c !== '.');
      if (GEO[e.forma]) {   // masas en su verde (el color lo dan los puntitos de las flores)
        const p = papelTenido('arbusto', e.follaje), mat = material(p + (ref ? '-ref' : '')); mat.userData.papel = p; mat.userData.ref = ref;
        const im = new THREE.InstancedMesh(GEO[e.forma], mat, n); im.frustumCulled = false;
        for (let i = 0, j = 0; i < L.length; i += 3, j++) {
          const u = L[i], v = L[i + 1], s = L[i + 2], r = e.sep * (e.forma === 'domo' ? 0.6 : 0.5) * s, h = e.alto * s, w = W(u, v, z0);
          Q4.setFromAxisAngle(Y, azar() * Math.PI * 2);
          M4.compose(P4.set(w[0], w[1], w[2]), Q4, S4.set(r, h, r)); im.setMatrixAt(j, M4);
          // las flores: puntitos sobre la copa del domo
          if (e.forma === 'domo') for (let q = 0; q < 7; q++) { const a = azar() * Math.PI * 2, rr = r * 0.85 * Math.sqrt(azar()); fl.push(...W(u + Math.cos(a) * rr, v + Math.sin(a) * rr, z0 + h * Math.sqrt(Math.max(0, 1 - rr * rr / (r * r))) + 0.04)); }
        }
        im.instanceMatrix.needsUpdate = true; im.userData.ap = AP; gPlantas.add(im); picables.push(im);
      } else {   // pastos, juncos y espigas: trazos del color del boceto
        const l = new Lineas(), hojasN = e.forma === 'pasto' ? 5 : e.forma === 'junco' ? 4 : 3;
        for (let i = 0; i < L.length; i += 3) {
          const u = L[i], v = L[i + 1], s = L[i + 2], h = e.alto * s, w = e.sep * (e.forma === 'pasto' ? 0.38 : 0.16);
          for (let b = 0; b < hojasN; b++) {
            const a = azar() * Math.PI * 2, r = w * (0.4 + 0.6 * azar()), tu = u + Math.cos(a) * r, tv = v + Math.sin(a) * r, tz = z0 + h * (0.72 + 0.28 * azar());
            l.seg(W(u + Math.cos(a) * r * 0.15, v + Math.sin(a) * r * 0.15, z0), W(tu, tv, tz));
            if (e.forma === 'espiga' || (e.forma === 'junco' && b === 0) || (e.forma === 'pasto' && b < 2)) fl.push(...W(tu, tv, tz + 0.04));
          }
        }
        ponLineas(gPlantas, l, (AGUA[id] ? 'junco-' : 'pasto-') + id, 0xffffff, e.boceto || e.follaje, AP);
      }
      if (florece) flores(id, fl, e.boceto || e.flor, e.forma === 'domo' ? 2.8 : 2.4);
    });
    // los árboles: 3D por especie, con el follaje de su especie
    const TIPO = { 'E-046': 'tepozan', 'E-047': 'capulin', 'E-052': 'tejocote' };
    Object.keys(TIPO).forEach(id => {
      const L = P.arboles.filter(a => a.id === id); if (!L.length || !VEG.ESPECIES[TIPO[id]]) return;
      const mat = VEG.matVeg(DIB.base), cF = (ESP[id] && ESP[id].follaje) || '#a8e063';
      mat.userData.rColor = cF;   // (el follaje también en la vista renderizada)
      MATS_VEG.push(mat); VEG_TINTA.push({ m: mat, c: cF });
      VEG.poblar(gPlantas, L.map(t => ({ e: TIPO[id], p: W(t.c[0], t.c[1], ZQ), h: ((ESP[id] && ESP[id].alto) || 6) * (0.9 + 0.2 * azar()) })), mat);
    });
  }
  if (BOC) paisajeBoceto(BOC);
  else if (PAI) {
    const Z = 0.25, pares = G.pares;
    const tz = new Malla(); PAI.tezontle.forEach(t => tapa(tz, pares(t), Z)); pon(gPai, tz, 'tezontle', 'paisajismo', false);
    const fi = new Malla(); PAI.filtros.forEach(t => tapa(fi, pares(t), Z + 0.01)); pon(gPai, fi, 'filtro', 'paisajismo', 1);
    // agua: estanques, guía, estanque de la nave y la laguna (orilla orgánica)
    const ag = new Malla();
    PAI.estanques.forEach(t => tapa(ag, pares(t), Z + 0.02));
    tapa(ag, pares(PAI.rio), Z + 0.015);
    const en = PAI.estanqueNave; tapa(ag, circ([en[0], en[1]], en[2], 32), Z + 0.02);
    tapa(ag, G.laguna(1), Z + 0.03);
    pon(gPai, ag, 'agua', 'paisajismo', 1);
    const fo = new Lineas(); [0.74, 0.5, 0.27].forEach(k => fo.poli(G.laguna(k, [-1.6, 1.1]).map(q => W(q[0], q[1], Z + 0.04)), true));
    fo.poli(G.laguna(PAI.laguna.borde / PAI.laguna.r).map(q => W(q[0], q[1], Z + 0.01)), true);
    ponLineas(gPai, fo, 'rayo-fondo', 0xffffff, PROGRAMA.agua, 'paisajismo');
    const se = new Lineas(); PAI.senderos.forEach(s => se.seg(W(s[0], s[1], Z + 0.01), W(s[2], s[3], Z + 0.01)));
    ponLineas(gPai, se, 'sendero', 0xffffff, null, 'paisajismo');
    const ry = new Lineas(), L = PAI.laguna, R = L.borde / L.r;
    PAI.rayos.forEach(y => {
      const a = y[0], r0 = Math.max(y[1], L.r * R * G.orilla(a) + 0.8), r1 = y[2] + r0 - y[1], c = Math.cos(a), s = Math.sin(a);
      ry.seg(W(L.c[0] + c * r0, L.c[1] + s * r0, Z), W(L.c[0] + c * r1, L.c[1] + s * r1, Z));
    });
    ponLineas(gPai, ry, 'rayo', 0xffffff, null, 'paisajismo');

    // plantas: todo estático
    const pasto = new Lineas(), tallo = new Lineas(), junco = new Lineas(), flores = [[], [], []];
    const arb = [];
    G.plantasDe(2).forEach(c => {   // completas en todas las vistas (antes, fuera de Paisajismo, un tercio)
      let a = c.pasto;
      for (let i = 0; i < a.length; i += 4) {
        const u = a[i], v = a[i + 1], h = a[i + 2], w = a[i + 3] * h, b = W(u, v, Z), ang = (u * 7.3 + v * 3.1) % Math.PI;
        if (pisado(u, v)) continue;
        const du = Math.cos(ang) * w, dv = Math.sin(ang) * w;
        pasto.seg(b, W(u - du, v - dv, Z + h * 0.8)); pasto.seg(b, W(u + du * 0.2, v + dv * 0.2, Z + h)); pasto.seg(b, W(u + du, v + dv, Z + h * 0.8));
      }
      a = c.agave;
      for (let i = 0; i < a.length; i += 4) {
        const u = a[i], v = a[i + 1], r = a[i + 2], b = W(u, v, Z);
        if (pisado(u, v)) continue;
        for (let k = 0; k < 6; k++) { const t = k / 6 * 2 * Math.PI; pasto.seg(b, W(u + Math.cos(t) * r, v + Math.sin(t) * r, Z + r * 0.9)); }
      }
      a = c.arbusto;
      for (let i = 0; i < a.length; i += 4) if (!pisado(a[i], a[i + 1])) arb.push([a[i], a[i + 1], a[i + 2], a[i + 3]]);
      ['flor', 'junco'].forEach(tipo => {
        const a = c[tipo];
        for (let i = 0; i < a.length; i += 7) {
          const u = a[i], v = a[i + 1], h = a[i + 2], tu = u + a[i + 4], tv = v + a[i + 5], top = W(tu, tv, Z + h);
          if (pisado(u, v)) continue;
          (tipo === 'junco' ? junco : tallo).seg(W(u, v, Z), top);
          if (tipo === 'junco') junco.seg(W(tu, tv, Z + h * 0.7), top);
          else flores[a[i + 6]].push(...top);
        }
      });
    });
    ponLineas(gPlantas, pasto, 'pasto', 0xffffff, PROGRAMA.verde, 'paisajismo');
    ponLineas(gPlantas, tallo, 'pasto-tallo', 0xffffff, PROGRAMA.verde, 'paisajismo');
    ponLineas(gPlantas, junco, 'junco', 0xffffff, PROGRAMA.agua, 'paisajismo');
    ['#ff9ccb', '#ffe066', '#d9b8ff'].forEach((cc, k) => {
      if (!flores[k].length) return;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(flores[k], 3));
      const m = new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true });
      m.userData = { nombre: 'flor-' + k, color: 0xffffff, colorColor: cc };
      LINEAS['flor-' + k] = m;
      gPlantas.add(new THREE.Points(g, m));
    });
    // arbustos: masas suaves instanciadas (atlampa-3d-veg.js)
    if (arb.length) VEG.poblar(gPlantas, arb.map(q => ({ e: 'arbusto', p: W(q[0], q[1], Z), h: q[3], w: q[2] })), matArbusto).forEach(im => { im.userData.ap = 'paisajismo'; picables.push(im); });
    // árboles 3D por especie (los de acento, en las manchas de tezontle, son jacarandas de copa ancha)
    const ar = G.arbolesPai().filter(t => !pisado(t[0], t[1]) && !bajoLosa(t[0], t[1]));
    if (ar.length) VEG.poblar(gPlantas, ar.map((t, i) => ({ e: t[4] ? 'jacaranda' : especieEn(t[0], t[1], i), p: W(t[0], t[1], Z), h: (t[2] + t[3] * 0.25) * ARBOL_JOVEN * 1.25 })), matArbol);
  }

  /* ===== 3. Naves (cortadas por el aro) =====
     Inspeccionando Comercio van las de Gabriel en Rhino (perímetro y
     cubiertas, atlampa-mercado.js) en lugar de las naves simples. */
  if (MERCADO) {
    // las geometrías, una vez por sesión (ver CACHE)
    const MG = fija('mercado', () => {
      const geo = a => {
        const p = new Float32Array(a.length);
        for (let i = 0; i < a.length; i += 3) { const w = W(a[i], a[i + 1], a[i + 2]); p[i] = w[0]; p[i + 1] = w[1]; p[i + 2] = w[2]; }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals();
        return g;
      };
      // las aristas vienen de la malla original de Rhino (sin las costuras del recorte por el aro)
      const lineas = a => { const l = new Lineas(); for (let i = 0; i < a.length; i += 3) l.p.push(...W(a[i], a[i + 1], a[i + 2])); return l; };
      // reparte triángulos (n = 9) o segmentos (n = 6) según dónde cae su centro (u, v)
      const reparte = (a, n, clave) => {
        const r = {}, k = n / 3;
        for (let i = 0; i < a.length; i += n) {
          let u = 0, v = 0;
          for (let j = 0; j < n; j += 3) { u += a[i + j] / k; v += a[i + j + 1] / k; }
          const c = clave(u, v);
          (r[c] = r[c] || []).push(...a.slice(i, i + n));
        }
        return r;
      };
      const r = {};
      /* muros perimetrales, por nave y por lado (cada uno se pica, se mueve y se
         oculta solo): en el despiece cada lado sale hacia afuera (dir en el mundo: x = u, z = −v) */
      const LADO = { o: [-1, 0, 0], e: [1, 0, 0], n: [0, 0, -1], s: [0, 0, 1] };
      const LADO_N = { o: 'oeste', e: 'este', n: 'norte', s: 'sur' }, NAVE_N = { n: 'nave norte', s: 'nave sur' };
      const naveDe = v => v > HE[1] - 4 ? 'n' : 's';
      const ladoDe = (u, v) => naveDe(v) + (naveDe(v) === 'n'
        ? (u < 523.5 ? 'o' : u > 557.5 ? 'e' : v > 487 ? 'n' : 's')       // nave norte
        : (u > 557.5 ? 'e' : v > 396 ? 'n' : u < 505.5 ? 'o' : 's'));     // nave sur (su muro norte da a Heliotropo)
      const mt = reparte(MERCADO.perimetro, 9, ladoDe), ml = reparte(MERCADO.perimetroL, 6, ladoDe);
      r.muros = Object.keys(mt).sort().map(k => ({ id: 'muro-' + k, nombre: 'Muro ' + LADO_N[k[1]] + ' · ' + NAVE_N[k[0]], dir: LADO[k[1]], c: geos(geo(mt[k]), 'nave', false, ml[k] ? lineas(ml[k]) : null) }));
      /* cubiertas, por nave y por faldón: los faldones se leen de la geometría.
         Las cumbreras corren a lo largo de v; donde la pendiente cambia de lado
         (la normal pasa de −u a +u o al revés) hay una cumbrera o un valle. Cada
         triángulo (y cada arista) va al faldón en el que cae su centro. */
      const C = MERCADO.cubierta, faldon = {};
      ['n', 's'].forEach(nv => {
        const inclinados = [];   // [u del centro, lado (−1 cae al oeste, +1 al este), área]
        for (let i = 0; i < C.length; i += 9) {
          if (naveDe((C[i + 1] + C[i + 4] + C[i + 7]) / 3) !== nv) continue;
          const a = [C[i + 3] - C[i], C[i + 4] - C[i + 1], C[i + 5] - C[i + 2]], b = [C[i + 6] - C[i], C[i + 7] - C[i + 1], C[i + 8] - C[i + 2]];
          const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], L = Math.hypot(n[0], n[1], n[2]);
          if (!L) continue;
          const nu = n[0] / L * Math.sign(n[2] || 1);   // la normal hacia arriba
          if (Math.abs(nu) > 0.15 && Math.abs(nu) < 0.6) inclinados.push([(C[i] + C[i + 3] + C[i + 6]) / 3, nu > 0 ? 1 : -1, L / 2]);
        }
        // por franjas de 1 m: de qué lado cae la mayor parte; los cortes, donde cambia
        const franja = {};
        inclinados.forEach(([u, s, A]) => { const k = Math.floor(u); franja[k] = (franja[k] || 0) + s * A; });
        const ks = Object.keys(franja).map(Number).filter(k => Math.abs(franja[k]) > 0.5).sort((x, y) => x - y), cortes = [], lados = [];
        ks.forEach((k, j) => {
          const s = Math.sign(franja[k]);
          if (!j) { lados.push(s); return; }
          if (s === lados[lados.length - 1]) return;
          // el corte fino: entre el último centro del lado que acaba y el primero del que empieza
          const k0 = ks[j - 1], de = inclinados.filter(t => t[0] >= k0 && t[0] < k + 1);
          const fin = Math.max(...de.filter(t => t[1] !== s).map(t => t[0])), ini = Math.min(...de.filter(t => t[1] === s).map(t => t[0]));
          cortes.push(isFinite(fin) && isFinite(ini) && ini > fin ? (fin + ini) / 2 : k);
          lados.push(s);
        });
        faldon[nv] = { cortes, lados };
      });
      const faldonDe = (u, v) => { const nv = naveDe(v), f = faldon[nv]; let j = 0; while (j < f.cortes.length && u >= f.cortes[j]) j++; return nv + j; };
      const ct = reparte(C, 9, faldonDe), cl = reparte(MERCADO.cubiertaL, 6, faldonDe);
      r.cubiertas = Object.keys(ct).sort().map(k => {
        const j = +k.slice(1), s = faldon[k[0]].lados[j];
        return { id: 'cubierta-' + k, nombre: 'Cubierta · ' + NAVE_N[k[0]] + ' · faldón ' + (j + 1) + (s ? ' (cae al ' + (s < 0 ? 'oeste' : 'este') + ')' : ''), c: geos(geo(ct[k]), 'nave', false, cl[k] ? lineas(cl[k]) : null) };
      });
      if (MERCADO.acero) r.acero = geos(geo(MERCADO.acero), 'nave', false, lineas(MERCADO.aceroL));
      if (MERCADO.aceroS) r.aceroS = geos(geo(MERCADO.aceroS), 'nave', false, lineas(MERCADO.aceroSL));   // acero de la cubierta de la nave sur (si el generador lo trae)
      // tragaluces de la nave norte (2026-10-12): vidrio sobre la cubierta, en el lenguaje del hoyo
      if (MERCADO.tragaluz && MERCADO.tragaluz.length) r.tragaluz = geos(geo(MERCADO.tragaluz), 'vidrio', false, lineas(MERCADO.tragaluzL));
      // (2026-10-13) la cubierta nueva de la nave sur: franjas de vidrio de los escalones y módulos altos translúcidos
      if (MERCADO.tragaluz_s && MERCADO.tragaluz_s.length) r.tragaluz_s = geos(geo(MERCADO.tragaluz_s), 'vidrio', false, lineas(MERCADO.tragaluz_sL));
      if (MERCADO.vivienda && MERCADO.vivienda.length) r.vivienda = geos(geo(MERCADO.vivienda), 'modulo', false, lineas(MERCADO.viviendaL));
      // la planta alta de la nave sur (Rhino): ahí llega el descanso de la cinta del aro
      if (MERCADO.pa && MERCADO.pa.length) r.pa = geos(geo(MERCADO.pa), 'nave', false, lineas(MERCADO.paL));
      // la cara curva del corte del aro (vidrio): un arco por nave; en el despiece se va hacia el centro del aro
      if (MERCADO.vidrio) {
        const nave = (u, v) => v > HE[0] ? 'n' : 's';
        const vt = reparte(MERCADO.vidrio, 9, nave), vl = reparte(MERCADO.vidrioL, 6, nave), vr = reparte(MERCADO.vidrioR || [], 6, nave);
        r.vidrio = Object.keys(vt).map(k => {
          const a = vt[k]; let u = 0, v = 0;
          for (let i = 0; i < a.length; i += 3) { u += a[i]; v += a[i + 1]; }
          u /= a.length / 3; v /= a.length / 3;
          const du = ANILLO.u - u, dv = ANILLO.v - v, L = Math.hypot(du, dv);
          return { dir: [du / L, 0, -dv / L], c: geos(geo(a), 'vidrio', false, vl[k] ? lineas(vl[k]) : null), r: vr[k] ? lineas(vr[k]).geo() : null };
        });
      }
      // paso 3: el piso (con la zanja, el canal y el jardín inundable hundidos), las
      // plataformas de lámina (con parches de rejilla), locales, baños, escaleras y la vegetación
      const P3 = MERCADO.paso3;
      if (P3) {
        r.p3 = {};
        [['piso', 'predio', 30], ['resto', 'predio', 30], ['zanja', 'filtro', 30], ['jardin', 'tezontle', 30], ['agua', 'agua', 1],
          ['plataforma', 'nave', 30], ['escalera', 'nave', 30], ['local', 'modcom', 30], ['mesa', 'nave', 30], ['banca', 'nave', 30], ['humedal', 'nave', 30], ['agua_p', 'agua', 1], ['arriate', 'tezontle', 30]].forEach(([k, papel, umbral]) => {
          if (P3[k]) r.p3[k] = geos(geo(P3[k]), papel, P3[k + 'L'] ? false : umbral, P3[k + 'L'] ? lineas(P3[k + 'L']) : null);
        });
        ['lamina', 'baranda', 'junco', 'pasto'].forEach(k => { if (P3[k + 'L']) r.p3[k] = lineas(P3[k + 'L']).geo(); });
      }
      // nave sur (mercado_sur): PB de carga, biodigestor y acuaponia; PA con puestos, comedores, tarimas y baños
      const SU = MERCADO.sur;
      if (SU) {
        r.sur = {};
        [['piso', 'predio'], ['anden', 'nave'], ['bio', 'filtro'], ['tanque', 'nave'], ['cama', 'nave'], ['agua', 'agua'], ['pa', 'nave'], ['local', 'modcom'],
          ['mesa', 'nave'], ['muro', 'modcom'], ['tarima', 'nave'], ['maceta', 'tezontle'], ['columna', 'nave'], ['escalera', 'nave'], ['cubo', 'modcom'], ['local_pb', 'modcom'], ['mesa_pb', 'nave'], ['jardinera', 'tezontle'], ['jardin', 'tezontle']].forEach(([k, papel]) => {
          if (SU[k]) r.sur[k] = geos(geo(SU[k]), papel, SU[k + 'L'] ? false : (k === 'agua' ? 1 : 30), SU[k + 'L'] ? lineas(SU[k + 'L']) : null);
        });
        ['baranda', 'pasto', 'planta'].forEach(k => { if (SU[k + 'L']) r.sur[k + 'Lin'] = lineas(SU[k + 'L']).geo(); });
      }
      return r;
    });
    const sub = (padre, dir) => { const g = new THREE.Group(); g.userData.dir = dir; padre.add(g); return g; };
    // (userData.norte: es de la nave norte, ver naveNorteEn)
    const gMur = pieza('mercado-perimetro', 'comercio', 0.35);
    const murosG = MG.muros.map(m => { const g = sub(gMur, m.dir.map(x => x * 7)); g.userData.norte = m.id[5] === 'n'; ponGeos(g, m.c, 'nave', 'comercio'); return g; });
    const gCub = pieza('mercado-cubierta', 'comercio', 0.4);
    const cubG = MG.cubiertas.map(m => { const g = sub(gCub, [0, 9, 0]); g.userData.norte = m.id[9] === 'n'; ponGeos(g, m.c, 'nave', 'comercio'); return g; });
    const tragG = MG.tragaluz ? sub(gCub, [0, 9, 0]) : null;
    if (tragG) { tragG.userData.norte = true; ponGeos(tragG, MG.tragaluz, 'vidrio', 'comercio'); }
    const tragSG = MG.tragaluz_s ? sub(gCub, [0, 9, 0]) : null;
    if (tragSG) ponGeos(tragSG, MG.tragaluz_s, 'vidrio', 'comercio');
    // la retícula de acero que rigidiza la nave norte (y sobre la que va la cubierta)
    const gAce = MG.acero ? pieza('mercado-acero', 'comercio', 0.38) : null;
    if (gAce) ponGeos(gAce, MG.acero, 'nave', 'comercio', true);
    // y el de la nave sur: las columnas de la planta alta siguen hasta la cubierta propuesta
    const gAceS = MG.aceroS ? pieza('mercado-sur-acero', 'comercio', 0.39) : null;
    if (gAceS) ponGeos(gAceS, MG.aceroS, 'nave', 'comercio', true);
    // las columnas de la vivienda que cruzan el mercado (independientes: de referencia)
    const gViv = MG.vivienda ? pieza('mercado-vivienda', 'vivienda', 0.37) : null;
    if (gViv) ponGeos(gViv, MG.vivienda, 'modulo', 'vivienda');
    const gPA = MG.pa ? pieza('mercado-pa', 'comercio', 0.34) : null;
    if (gPA) ponGeos(gPA, MG.pa, 'nave', 'comercio');
    // la fachada al aro: vidrio (por ahora), con sus parteluces y el reflejo
    const gVid = MG.vidrio ? pieza('mercado-vidrio', 'comercio', 0.36) : null;
    const vidG = gVid ? MG.vidrio.map(v => {
      const g = sub(gVid, v.dir.map(x => x * 7));
      ponGeos(g, v.c, 'vidrio', 'comercio');
      if (v.r) ponLineas(g, v.r, 'vidrio-reflejo', 0xffffff, PROGRAMA.agua, 'comercio');
      return g;
    }) : [];
    let gP = null, gA = null, gL = null, gV = null, gT = null;
    if (MG.p3) {
      const Q = MG.p3;
      gP = pieza('mercado-piso', 'comercio', 0.05); gA = pieza('mercado-plataformas', 'comercio', 0.3); gL = pieza('mercado-locales', 'comercio', 0.33); gV = pieza('mercado-verde', 'comercio', 0.5);
      const pone = (g, k, papel, ap) => Q[k] ? ponGeos(g, Q[k], papel, ap) : null;
      const piso = pone(gP, 'piso', 'predio', 'comercio'); if (piso) suelos.push(piso);
      pone(gP, 'resto', 'predio', null);   // lo de la huella que cae dentro del aro (patios, pendiente)
      pone(gP, 'zanja', 'filtro', 'comercio');
      pone(gP, 'jardin', 'tezontle', 'comercio');
      pone(gP, 'agua', 'agua', 'comercio');
      pone(gA, 'plataforma', 'nave', 'comercio');
      pone(gA, 'escalera', 'nave', 'comercio');   // (las contrahuellas)
      pone(gL, 'local', 'modcom', 'comercio');     // puestos y baños
      pone(gL, 'mesa', 'nave', 'comercio');        // barras, bancos de las fondas y barras-mirador
      pone(gL, 'arriate', 'tezontle', 'comercio'); // arriates y la jardinera de la orilla de la P2
      // patios del aro: bancas, bordillo del estanque y su agua
      if (Q.banca || Q.humedal) { gT = pieza('mercado-patios', 'comercio', 0.06); { const bc = pone(gT, 'banca', 'nave', 'comercio'); if (bc) bc.userData.banca = true; } pone(gT, 'humedal', 'nave', 'comercio'); pone(gT, 'agua_p', 'agua', 'comercio'); }
      const pl = (k, nombre, color, colorColor, g) => { if (Q[k]) ponLineas(g, Q[k], nombre, color, colorColor, 'comercio'); };
      pl('lamina', 'rayo-lamina', 0xffffff, null, gA);
      pl('baranda', 'columna-baranda', 0xffffff, null, gA);
      pl('junco', 'junco', 0xffffff, PROGRAMA.agua, gV);
      pl('pasto', 'pasto', 0xffffff, PROGRAMA.verde, gA);   // (al pie de los escalones: van con las plataformas)
      // árboles: los de la hoja de árboles (su propio material: no se apagan como
      // los del paisaje); los del jardín y los de maceta (van con las plataformas)
      const A = MERCADO.arboles || [];
      [[gV, A.filter(t => t[2] < 0.3)], [gA, A.filter(t => t[2] >= 0.3)]].forEach(([g, lista]) => {
        if (!lista.length) return;
        VEG.poblar(g, lista.map((t, i) => ({ e: ['jacaranda', 'trueno', 'fresno'][i % 3], p: W(t[0], t[1], t[2]), h: t[3] * 0.9 })), matArbol);
      });
    }
    // aislando el mercado: sus partes (las que se desplazan, hacia dónde)
    // cada cubierta (por nave y faldón) y cada muro (por nave y lado), sueltos
    parteGrupo('comercio', 'cubierta-toda', 'Toda la cubierta (con tragaluces)', cubG.concat(tragG ? [tragG] : [], tragSG ? [tragSG] : []));
    parteGrupo('comercio', 'muros-todos', 'Todos los muros (y el vidrio del aro)', murosG.concat(vidG));
    MG.cubiertas.forEach((m, i) => parte('comercio', m.id, m.nombre, [cubG[i]]));
    if (tragG) parte('comercio', 'tragaluces', 'Tragaluces (vidrio)', [tragG]);
    if (tragSG) parte('comercio', 'tragaluces-sur', 'Cubierta sur: franjas de vidrio y módulos translúcidos', [tragSG]);
    MG.muros.forEach((m, i) => parte('comercio', m.id, m.nombre, [murosG[i]]));
    if (vidG.length) parte('comercio', 'vidrio', 'Fachada al aro (vidrio)', vidG);
    if (gAce) parte('comercio', 'acero', 'Estructura de acero', [gAce], [0, 4.5, 0]);
    if (gAceS) parte('comercio', 'acero-sur', 'Estructura de acero · nave sur', [gAceS], [0, 4.5, 0]);
    if (gA) parte('comercio', 'plataformas', 'Plataformas, escaleras y barandales', [gA], [0, 2.2, 0]);
    if (gL) parte('comercio', 'puestos', 'Puestos, comedores y baños', [gL], [0, 2.2, 0]);
    if (gPA) parte('comercio', 'pa', 'Planta alta de la nave sur', [gPA]);
    if (gP) parte('comercio', 'piso', 'Piso, zanja y jardín', [gP]);
    if (gV) parte('comercio', 'verde', 'Vegetación', [gV]);
    if (gT) parte('comercio', 'patios', 'Patios del aro (bancas y estanques)', [gT]);
    // nave sur: la PB (carga, biodigestor, acuaponia) y la PA (una plataforma), cada una suelta
    if (MG.sur) {
      const Q = MG.sur, pb = pieza('mercado-sur-pb', 'comercio', 0.07), pa = pieza('mercado-sur-pa', 'comercio', 0.32);
      const pon = (g, k, papel) => Q[k] ? ponGeos(g, Q[k], papel, 'comercio') : null;
      const piso = pon(pb, 'piso', 'predio'); if (piso) suelos.push(piso);
      [['anden', 'nave'], ['bio', 'filtro'], ['tanque', 'nave'], ['cama', 'nave'], ['agua', 'agua'], ['columna', 'nave'], ['escalera', 'nave'], ['cubo', 'modcom'], ['local_pb', 'modcom'], ['mesa_pb', 'nave'], ['jardinera', 'tezontle'], ['jardin', 'tezontle']].forEach(([k, papel]) => pon(pb, k, papel));
      [['pa', 'nave'], ['local', 'modcom'], ['mesa', 'nave'], ['muro', 'modcom'], ['tarima', 'nave'], ['maceta', 'tezontle']].forEach(([k, papel]) => pon(pa, k, papel));
      if (Q.barandaLin) ponLineas(pa, Q.barandaLin, 'columna-baranda', 0xffffff, null, 'comercio');
      if (Q.pastoLin) ponLineas(pa, Q.pastoLin, 'pasto', 0xffffff, PROGRAMA.verde, 'comercio');
      if (Q.plantaLin) ponLineas(pb, Q.plantaLin, 'pasto', 0xffffff, PROGRAMA.verde, 'comercio');
      parte('comercio', 'sur-pa', 'Nave sur · planta alta (locales, fondas, terraza, baños)', [pa], [0, 5, 0]);
      parte('comercio', 'sur-pb', 'Nave sur · planta baja (mercado, patio de luz, servicio, vitrina de acuaponia)', [pb]);
    }
    if (gViv) parte('comercio', 'vivienda', 'Columnas de la vivienda', [gViv], null, true);

    /* abriendo la nave norte (doble clic sobre ella, ver aisla('nave-norte')):
       sólo quedan ella y el aro; la cubierta sube y los muros bajan hasta
       dejar un antepecho, para ver el interior. Lo de la nave sur, oculto. */
    const SUBE_CUBIERTA = 8;     // m que sube la cubierta
    const ANTEPECHO = 0.9;       // m de muro que quedan sobre su desplante
    [gAce, gA, gL, gV, gP].forEach(g => { if (g) g.userData.norte = true; });   // (paso 3 y acero: todo de la nave norte)
    vidG.forEach(g => { g.userData.norte = g.userData.dir[2] > 0; });          // (el vidrio norte se va hacia el sur, al centro del aro: +z)
    const caja3 = new THREE.Box3();
    parteGrupo('nave-norte', 'cubierta-toda', 'Toda la cubierta (con tragaluces)', cubG.filter(g => g.userData.norte).concat(tragG ? [tragG] : []));
    parteGrupo('nave-norte', 'muros-todos', 'Todos los muros (y el vidrio del aro)', murosG.filter(g => g.userData.norte).concat(vidG.filter(g => g.userData.norte)));
    MG.cubiertas.forEach((m, i) => { if (cubG[i].userData.norte) parte('nave-norte', m.id, m.nombre, [cubG[i]], [0, SUBE_CUBIERTA, 0]); });
    if (tragG) parte('nave-norte', 'tragaluces', 'Tragaluces (vidrio)', [tragG], [0, SUBE_CUBIERTA, 0]);
    MG.muros.forEach((m, i) => {
      if (!murosG[i].userData.norte) return;
      caja3.setFromObject(murosG[i]);
      parte('nave-norte', m.id, m.nombre, [murosG[i]], [0, -Math.max(0, caja3.max.y - caja3.min.y - ANTEPECHO), 0]);
    });
    const vidN = vidG.filter(g => g.userData.norte);
    if (vidN.length) parte('nave-norte', 'vidrio', 'Fachada al aro (vidrio)', vidN, [0, -Math.max(0, caja3.setFromObject(vidN[0]).max.y - caja3.min.y - ANTEPECHO), 0]);
    if (gAce) parte('nave-norte', 'acero', 'Estructura de acero', [gAce]);
    if (gA) parte('nave-norte', 'plataformas', 'Plataformas, escaleras y barandales', [gA]);
    if (gL) parte('nave-norte', 'puestos', 'Puestos, comedores y baños', [gL]);
    if (gP) parte('nave-norte', 'piso', 'Piso, zanja y jardín', [gP]);
    if (gV) parte('nave-norte', 'verde', 'Vegetación', [gV]);
    const sur = murosG.filter(g => !g.userData.norte).concat(cubG.filter(g => !g.userData.norte), vidG.filter(g => !g.userData.norte), tragSG ? [tragSG] : []);
    if (sur.length) parte('nave-norte', 'nave-sur', 'Nave sur', sur, null, true);
  } else NAVESG: {
    // la cara curva del corte del aro no es muro: va de vidrio (por ahora), con un parteluz en cada quiebre
    const porNave = new Map();
    PIEZAS.forEach(pz => {
      const nv = pz.nv, L = pz.L;
      if (!porNave.has(nv)) porNave.set(nv, { m: new Malla(), vid: new Malla(), lv: new Lineas() });
      const { m, vid, lv } = porNave.get(nv);
      const zf = (u) => nv.alero + (nv.cumbre - nv.alero) * Math.max(0, 1 - Math.abs(u - pz.um) / pz.run);
      [true, false].forEach(izq => {
        const h = G.cortaU(pz.pol, pz.um, izq);
        if (!h) return;
        tapa(m, h, 0, (u) => zf(u));
        const e = 1e-3;
        muros(m, h, 0, 0, (u) => zf(u), (a, b) =>
          (Math.abs(a[0] - L.u0) < e && Math.abs(b[0] - L.u0) < e) || (Math.abs(a[0] - L.u1) < e && Math.abs(b[0] - L.u1) < e) ||
          (Math.abs(a[1] - L.v0) < e && Math.abs(b[1] - L.v0) < e) || (Math.abs(a[1] - L.v1) < e && Math.abs(b[1] - L.v1) < e));
        const corte = (a, b) => a[2] && b[2];
        muros(vid, h, 0, 0, (u) => zf(u) - 0.02, corte);
        ccw(h).forEach((a, k, q) => { const b = q[(k + 1) % q.length]; if (corte(a, b)) { lv.seg(W(a[0], a[1], 0), W(a[0], a[1], zf(a[0]))); lv.seg(W(b[0], b[1], 0), W(b[0], b[1], zf(b[0]))); } });
      });
    });
    let i = 0;
    porNave.forEach((q, nv) => {
      const g = pieza('nave' + i, 'comercio', 0.35 + 0.05 * i++);
      pon(g, q.m, 'nave', 'comercio', 12);
      if (q.vid.p.length) pon(g, q.vid, 'vidrio', 'comercio', 12, q.lv);
    });
  }

  /* ===== 4. Industria (la chimenea existente ya no va) ===== */
  if (MOD && MOD.industria) {
    const g = pieza('industria', 'industria', 0.4), I = MOD.industria;
    if (IND) {
      // La geometría de Rhino, por partes (para aislar: muros y celosías por nivel, losas, cantos, chacuacos, chimenea).
      // El despiece las sube por niveles.
      const SUBE = k => /_PB$/.test(k) ? 0 : /_N1$/.test(k) ? 2.5 : /_N2$/.test(k) ? 5 : k === 'losa_azotea' ? 7.5 : k === 'cantos' ? 3 : 10;
      Object.keys(IND.partes).forEach(k => {
        const p = IND.partes[k], m = new Malla(), sg = new THREE.Group();
        for (let i = 0; i < p.tris.length; i += 9) m.tri(W(p.tris[i], p.tris[i + 1], p.tris[i + 2]), W(p.tris[i + 3], p.tris[i + 4], p.tris[i + 5]), W(p.tris[i + 6], p.tris[i + 7], p.tris[i + 8]));
        g.add(sg); pon(sg, m, 'industria', 'industria', 20);
        parte('industria', k, p.nombre, [sg], SUBE(k) ? [0, SUBE(k), 0] : null);
      });
    } else {
      const m = new Malla();
      prisma(m, G.pares(I.planta), I.z0, I.z1); pon(g, m, 'industria', 'industria', 20);
    }
  }


  /* ===== 5. Arte y cultura ===== */
  {
    const g = pieza('cultura', 'cultura', 0.42), m = new Malla(), ln = new Lineas(), CZ = ANILLO.z - ANILLO.canto;
    CULTURA.pabellones.forEach(pb => {
      const n = 40, pol = [];
      for (let i = 0; i <= n; i++) { const t = (pb[0] + (pb[1] - pb[0]) * i / n) * RAD; pol.push([ANILLO.u + Math.cos(t) * CULTURA.r1, ANILLO.v + Math.sin(t) * CULTURA.r1]); }
      for (let i = n; i >= 0; i--) { const t = (pb[0] + (pb[1] - pb[0]) * i / n) * RAD; pol.push([ANILLO.u + Math.cos(t) * CULTURA.r0, ANILLO.v + Math.sin(t) * CULTURA.r0]); }
      prisma(m, pol, 0, CZ);
      // entrepiso: la línea a media altura
      ln.poli(pol.map(q => W(q[0], q[1], CZ / 2)), true);
    });
    pon(g, m, 'cultura', 'cultura', 20, ln);
  }

  /* ===== 6. Aro =====
     Con la cinta (atlampa-mercado.js, cinta): una franja de 2 m del borde de
     afuera se desprende y baja de +10.03 a la planta alta de la nave sur (+4.28)
     y a las plataformas de la norte (+2.40). Entre th0 y th1 el aro queda
     2 m más angosto (de ahí salió la cinta), con su barandal en el borde nuevo;
     las columnas de afuera de ese tramo cargan la cinta (llegan a su lecho). */
  const CINTA = MERC && MERC.cinta ? MERC.cinta : null;
  const enCinta = t => { if (!CINTA) return false; const d = ((t - CINTA.th0) % 360 + 360) % 360; return d < CINTA.th1 - CINTA.th0; };
  const zCinta = t => {   // la altura de la cinta en el ángulo t (°)
    const P = CINTA.perfil, d = ((t - CINTA.th0) % 360 + 360) % 360 + CINTA.th0;
    for (let i = 1; i < P.length; i++) if (d <= P[i][0]) { const a = P[i - 1], b = P[i]; return b[0] > a[0] ? a[1] + (b[1] - a[1]) * (d - a[0]) / (b[0] - a[0]) : b[1]; }
    return P[P.length - 1][1];
  };
  // (2026-10-14) el corte del aro ya no es de golpe: crece suave desde donde se une la cinta y se cierra suave
  // después de que la cinta llega al piso (CINTA.corte: [t, metros]); CINTA.banda: [t, ri, re] de la cinta
  const tabla = (T, t) => { const d = ((t - T[0][0]) % 360 + 360) % 360 + T[0][0]; if (d > T[T.length - 1][0]) return null;
    for (let i = 1; i < T.length; i++) if (d <= T[i][0]) { const a = T[i - 1], b = T[i], f = b[0] > a[0] ? (d - a[0]) / (b[0] - a[0]) : 1; return a.map((v, k) => v + (b[k] - v) * f); } return null; };
  const corteEn = t => { if (!CINTA) return 0; if (!CINTA.corte) return enCinta(t) ? CINTA.re - CINTA.ri : 0; const q = tabla(CINTA.corte, t); return q ? q[1] : 0; };
  const bandaEn = t => { if (!CINTA) return null; if (!CINTA.banda) return enCinta(t) ? [CINTA.ri, CINTA.re] : null; const q = tabla(CINTA.banda, t); return q ? [q[1], q[2]] : null; };
  {
    const g = pieza('aro', 'aro', 0.6), n = 720, z1 = ANILLO.z, z0 = z1 - ANILLO.canto;
    ponGeos(g, fija('aro', () => {
    const m = new Malla(), ln = new Lineas(), zb = z1 + ANILLO.baranda, pasa = [];
    const bar = { rieles: [], postes: [], alto: ANILLO.baranda };
    // ángulos: cada medio grado y, si hay cinta, justo donde empieza y donde acaba
    const ts = Array.from({ length: n }, (_, i) => i / n * 360);
    if (CINTA) ts.push(((CINTA.th0 % 360) + 360) % 360, ((CINTA.th1 % 360) + 360) % 360);
    ts.sort((a, b) => a - b);
    const R = t => [G.aroPunto(t, ANILLO.ri), G.aroPunto(t, ANILLO.re)];
    const P = (t, r) => [ANILLO.u + Math.cos(t * RAD) * r, ANILLO.v + Math.sin(t * RAD) * r];
    let antes = null;
    const cabos = [[], []];   // por borde (adentro, afuera): cada tramo y si va abierto
    ts.forEach((t, k) => {
      const t2 = k + 1 < ts.length ? ts[k + 1] : ts[0] + 360;
      if (t2 - t < 1e-6) return;
      const cin = enCinta((t + t2) / 2);   // este tramo, ¿junto a la cinta?
      // el borde de afuera, recortado lo que diga corteEn (donde el aro se ensancha sobre arte y cultura manda la plataforma)
      const corta = (q, tt) => { const c = corteEn(tt); return c > 1e-3 && Math.hypot(q[0] - ANILLO.u, q[1] - ANILLO.v) <= ANILLO.re + 0.01 ? P(tt, ANILLO.re - c) : q; };
      const [a, A0] = R(t), [b, B0] = R(t2), A = corta(A0, t), B = corta(B0, t2);
      m.quad(W(a[0], a[1], z1), W(b[0], b[1], z1), W(B[0], B[1], z1), W(A[0], A[1], z1));
      m.quad(W(a[0], a[1], z0), W(A[0], A[1], z0), W(B[0], B[1], z0), W(b[0], b[1], z0));
      m.quad(W(A[0], A[1], z0), W(A[0], A[1], z1), W(B[0], B[1], z1), W(B[0], B[1], z0));
      m.quad(W(a[0], a[1], z0), W(b[0], b[1], z0), W(b[0], b[1], z1), W(a[0], a[1], z1));
      // (el ancho cambia suave: ya no hay cara de orilla de un radio al otro)
      antes = cin;
      // barandal (pasamanos) por los dos bordes; en el tramo angosto, en el borde nuevo
      // sólo donde la cinta ya bajó más de 0.30 (antes es el mismo piso)
      // (2026-10-14) donde llegan las escaleras de arte y cultura (X3, X6) el barandal se abre
      const abierto = (p, q) => !!CD && !!CD.aberturas && CD.aberturas.some(P => G.dentro((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, P));
      const oi = abierto(a, b), oe = abierto(A, B);
      if (!oi) { ln.seg(W(a[0], a[1], zb), W(b[0], b[1], zb)); pasa.push(a, b); bar.rieles.push([W(a[0], a[1], zb), W(b[0], b[1], zb)]); }
      if ((!cin || z1 - zCinta((t + t2) / 2) > 0.3) && !oe) { ln.seg(W(A[0], A[1], zb), W(B[0], B[1], zb)); pasa.push(A, B); bar.rieles.push([W(A[0], A[1], zb), W(B[0], B[1], zb)]); }
      cabos[0].push({ p: a, o: oi }); cabos[1].push({ p: A, o: oe });
    });
    // (2026-10-14, v26) donde el barandal del aro se abre para una escalera, su cabo se une con el final del barandal
    // de la escalera (CD.bocas), el más cercano y a menos de 0.6 m: así no queda cortado y nunca cruza la escalera
    if (CD && CD.bocas) for (const S of cabos) for (let i = 0; i < S.length; i++) {
      const s = S[i], prev = S[(i - 1 + S.length) % S.length]; if (s.o === prev.o) continue;
      let b = null, bd = 0.6; for (const q of CD.bocas) { const dd = Math.hypot(q[0] - s.p[0], q[1] - s.p[1]); if (dd < bd) { bd = dd; b = q; } }
      if (b && bd > 0.03) { ln.seg(W(s.p[0], s.p[1], zb), W(b[0], b[1], z1 + 0.95)); bar.rieles.push([W(s.p[0], s.p[1], zb), W(b[0], b[1], z1 + 0.95), true]); }   // (sin vidrio)
    }
    // balaustres cada 2.4 m a lo largo de cada borde (y los postes del render, cada 1.2 m)
    [r => R(r)[0], r => R(r)[1]].forEach((borde, lado) => {
      let d = 0, d2 = 0, q = null;
      for (let i = 0; i <= 1440; i++) {
        const t = i / 4, b0 = borde(t), cin = lado === 1 && enCinta(t), c = lado === 1 ? corteEn(t) : 0, p = c > 1e-3 && Math.hypot(b0[0] - ANILLO.u, b0[1] - ANILLO.v) <= ANILLO.re + 0.01 ? P(t, ANILLO.re - c) : b0;
        if (q) { const s = Math.hypot(p[0] - q[0], p[1] - q[1]); d -= s; d2 -= s; }
        const libre = (!cin || z1 - zCinta(t) > 0.3) && !(CD && CD.aberturas && CD.aberturas.some(P => G.dentro(p[0], p[1], P)));
        if (d <= 0 && libre) { ln.seg(W(p[0], p[1], z1), W(p[0], p[1], zb)); d += 2.4; }
        if (d2 <= 0 && libre) { bar.postes.push([W(p[0], p[1], z1), W(p[0], p[1], zb)]); d2 += 1.2; }
        q = p;
      }
    });
    ARO_PASAMANOS = pasa; ARO_BARANDAL = bar;
    return geos(m, 'aro', 30, ln);
    }), 'aro', 'aro');
    // columnas (las que no caen dentro de un pabellón); las de afuera en el tramo
    // de la cinta llegan a su lecho (la cargan)
    const col = new THREE.CylinderGeometry(0.4, 0.4, 1, 10, 1).translate(0, 0.5, 0), cs = COLUMNAS.filter(c => !G.enEdificio(c[0], c[1]));
    const mcol = material('aro-estr'); mcol.userData.papel = 'aro'; mcol.userData.estr = true;
    const im = new THREE.InstancedMesh(col, mcol, cs.length), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Vector3(), V = new THREE.Vector3();
    cs.forEach((c, i) => {
      const t = Math.atan2(c[1] - ANILLO.v, c[0] - ANILLO.u) / RAD, r = Math.hypot(c[0] - ANILLO.u, c[1] - ANILLO.v);
      // bajo el aro (con su corte) llega al aro; si no, y queda bajo la cinta, la carga; si no carga nada, no va
      const bd = bandaEn(t), bajoAro = r - 0.4 <= ANILLO.re - corteEn(t) + 0.01, bajoCinta = !!bd && r + 0.4 > bd[0] && r - 0.4 < bd[1];
      const h = bajoAro ? z0 : bajoCinta ? zCinta(t) - CINTA.canto : 0.001, p = W(c[0], c[1], 0);
      M.compose(V.set(p[0], p[1], p[2]), Q, E.set(1, h, 1)); im.setMatrixAt(i, M);
    });
    im.userData.ap = 'aro'; im.userData.estr = true; g.add(im); picables.push(im);
  }
  // la cinta: el mismo objeto que el aro (mismo canto, mismo barandal)
  if (CINTA && CINTA.tris) {
    const gC = pieza('cinta', 'aro', 0.62);
    ponGeos(gC, fija('cinta', () => {
      const a = CINTA.tris, p = new Float32Array(a.length);
      for (let i = 0; i < a.length; i += 3) { const w = W(a[i], a[i + 1], a[i + 2]); p[i] = w[0]; p[i + 1] = w[1]; p[i + 2] = w[2]; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals();
      const l = new Lineas(), b = CINTA.lineas;
      for (let i = 0; i < b.length; i += 3) l.p.push(...W(b[i], b[i + 1], b[i + 2]));
      // el barandal para el render (ver ARO_BARANDAL): el pasamanos es la línea que tiene su zoclo 0.80 abajo
      // (prepara-mercado.py los dibuja a +0.10 y +0.90); postes cada 1.2 m a lo largo de cada tramo
      const bar = { rieles: [], postes: [], alto: ANILLO.baranda }, cl = (x, y) => Math.round(x * 50) + ',' + Math.round(y * 50);
      const zs = new Map();
      for (let i = 0; i + 5 < b.length; i += 6) { const k = cl(b[i], b[i + 1]) + '|' + cl(b[i + 3], b[i + 4]); let q = zs.get(k); if (!q) zs.set(k, q = []); q.push(b[i + 2]); }
      let ult = null, falta = 0;
      for (let i = 0; i + 5 < b.length; i += 6) {
        const z0 = b[i + 2], z1 = b[i + 5], k = cl(b[i], b[i + 1]) + '|' + cl(b[i + 3], b[i + 4]);
        if (Math.hypot(b[i + 3] - b[i], b[i + 4] - b[i + 1]) < 0.02 || !zs.get(k).some(z => Math.abs(z - (z0 - 0.8)) < 0.02)) continue;
        bar.rieles.push([W(b[i], b[i + 1], z0), W(b[i + 3], b[i + 4], z1)]);
        if (!ult || Math.hypot(b[i] - ult[0], b[i + 1] - ult[1]) > 0.05) falta = 0;   // (tramo nuevo: poste al arrancar)
        if (falta <= 0) { bar.postes.push([W(b[i], b[i + 1], z0 - ANILLO.baranda), W(b[i], b[i + 1], z0)]); falta = 1.2; }
        falta -= Math.hypot(b[i + 3] - b[i], b[i + 4] - b[i + 1]); ult = [b[i + 3], b[i + 4]];
      }
      CINTA_BARANDAL = bar;
      return geos(g, 'aro', false, l);
    }), 'aro', 'aro');
    if (MERCADO) parte('comercio', 'cinta', 'Cinta del aro', [gC]);
  }

  /* ===== 6b. Arte y cultura (el concepto detallado) =====
     Reemplaza a los pabellones simples en todas las escenas: un edificio de
     tres niveles (sin auditorio desde la v35), escaleras en X, fachada de diagonales
     y parasoles a +12, bajo el aro de siempre (el suyo, más chico, no va).
     Viene en el sistema de Rhino: se traslada como los módulos. Los vidrios
     no se dibujan (nada transparente): la fachada se lee por sus parteluces. */
  if (CD) {
    piezas.forEach(p => { if (p.g.name === 'cultura') p.g.userData.oculto = true; });
    // por partes (para aislarlo: cada una se oculta sola)
    const g = pieza('cultura-detalle', 'cultura', 0.45);
    // en su apartado se ve por dentro (muros, vidrios como marcos y mobiliario); en las demás escenas, módulos y núcleos como cajas
    const PARTES_CD = [['losa', 'Losas', ['m-losa', 'l-borde']], ['acero', 'Estructura de acero', ['m-acero']],
      ['escalera', 'Escaleras', ['m-escalera', 'l-huella']], ['aro', 'Sombrillas', ['m-aro']], ['fachada', 'Fachada (parteluces)', ['l-parteluz']]]
      .concat(ESC === 'cultura' ? [['interior', 'Muros interiores', ['m-muro']], ['vidrio', 'Vidrios (marcos)', ['l-vidrio']], ['mobiliario', 'Mobiliario', ['m-mueble']]]
        : [['modulos', 'Módulos', ['m-modulo']], ['nucleo', 'Núcleos', ['m-nucleo']]]);
    PARTES_CD.forEach(([id, nombre, ks]) => {
      const sg = new THREE.Group(); sg.name = 'cultura-' + id; g.add(sg);
      ks.forEach(k => {
        const c = CDG[k];
        if (!c) return;
        if (c.isBufferGeometry) ponLineas(sg, c, 'columna-' + k.slice(2), 0xffffff, PROGRAMA.cultura, 'cultura');
        else ponGeos(sg, c, 'cultura', 'cultura', k === 'm-acero');
      });
      if (sg.children.length) parte('cultura', id, nombre, [sg]);
    });
  }

  /* ===== 7. Módulos de vivienda ===== */
  const gMods = [];
  if (MOD) {
    // (las geometrías, una vez por sesión: por nivel, y aparte los de comercio)
    const NIVELES = fija('modulos', () => {
    const A = MOD.a / 2, Bm = MOD.b / 2, porNivel = {}, COM = MOD.tipos.indexOf('comercio'), SOC = MOD.tipos.indexOf('44SOC');
    MOD.cajas.forEach(r => {
      const nivel = r[2], z0 = MOD.z0 + nivel * (MOD.paso || MOD.alto), z1 = z0 + MOD.alto, com = r[3] === COM, soc = r[3] === SOC, clave = (com ? 'c' : '') + (soc ? 's' : '') + nivel;
      if (!porNivel[clave]) porNivel[clave] = { m: new Malla(), l: new Lineas(), com, soc, nivel };
      const { m, l } = porNivel[clave];
      const P = (x, y, z) => W(r[0] + MEX[0] * x + MEY[0] * y, r[1] + MEX[1] * x + MEY[1] * y, z);
      const junta = {};
      if (r[9]) r[9].forEach(j => { if (typeof j === 'number') junta[j] = true; else junta[j[0]] = j.slice(1); });
      function aristaM(cod, a, b) {
        const j = junta[cod];
        if (j === true) return;
        const t = j || [0, 1];
        for (let k = 0; k < t.length; k += 2) {
          const f = (s) => P(a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s, a[2] + (b[2] - a[2]) * s);
          l.seg(f(t[k]), f(t[k + 1]));
        }
      }
      // los de comercio (junto al aro): la caja entera, sin la cara que se abre
      // al paso (r[10]); de esa sólo queda el marco
      const abre = r[10] || [];
      if (com) r = r.slice(0, 4).concat([1, 1, 1, 1], r.slice(8, 9), [0]);
      [[0, -Bm, A], [1, A, Bm], [0, Bm, A], [1, -A, Bm]].forEach((lado, i) => {
        const mm = r[4 + i];
        if (!mm) return;
        if (abre.indexOf(i) >= 0) {
          const a = lado[0] ? [lado[1], -lado[2]] : [-lado[2], lado[1]], b = lado[0] ? [lado[1], lado[2]] : [lado[2], lado[1]];
          [[a, z0, b, z0], [b, z0, b, z1], [b, z1, a, z1], [a, z1, a, z0]].forEach(e => l.seg(P(e[0][0], e[0][1], e[1]), P(e[2][0], e[2][1], e[3])));
          return;
        }
        const t = mm === 1 ? [-lado[2], lado[2]] : mm;
        for (let k = 0; k < t.length; k += 2) {
          const a = lado[0] ? [lado[1], t[k]] : [t[k], lado[1]], b = lado[0] ? [lado[1], t[k + 1]] : [t[k + 1], lado[1]];
          m.quad(P(a[0], a[1], z0), P(b[0], b[1], z0), P(b[0], b[1], z1), P(a[0], a[1], z1));
          const c = [[a[0], a[1], z0], [b[0], b[1], z0], [b[0], b[1], z1], [a[0], a[1], z1]];
          for (let e = 0; e < 4; e++) aristaM(i * 100 + 2 * k + e, c[e], c[(e + 1) % 4]);
        }
      });
      let tp = r[8], na = 0;
      if (tp === 1) tp = [[-A, -Bm, A, -Bm, A, Bm, -A, Bm]];
      if (tp) tp.forEach(q => {
        const pol = [];
        for (let k = 0; k < q.length; k += 2) {
          pol.push([q[k], q[k + 1]]);
          const s = (k + 2) % q.length;
          aristaM(400 + na++, [q[k], q[k + 1], z1], [q[s], q[s + 1], z1]);
        }
        const tris = THREE.ShapeUtils.triangulateShape(ccw(pol).map(p => new THREE.Vector2(p[0], p[1])), []), cp = ccw(pol);
        tris.forEach(t => m.tri(P(cp[t[0]][0], cp[t[0]][1], z1), P(cp[t[1]][0], cp[t[1]][1], z1), P(cp[t[2]][0], cp[t[2]][1], z1)));
      });
      // fondo de la caja (se ve desde abajo y en los volados)
      m.quad(P(-A, -Bm, z0), P(-A, Bm, z0), P(A, Bm, z0), P(A, -Bm, z0));
    });
    // El entrepiso del Rhino (0.60 entre un nivel y otro, y la losa de azotea): losas con hueco, del archivo de la
    // estructura (atlampa-estructura.js). Cada una va con los módulos del nivel que lleva encima (la de azotea, con el último).
    if (ESTR && ESTR.entrepiso) {
      const paso = MOD.paso || MOD.alto, nMax = Math.max(...MOD.cajas.map(q => q[2]));
      ESTR.entrepiso.forEach(e => {
        const nivel = Math.min(nMax, Math.max(0, Math.round((e[1] - MOD.z0) / paso))), clave = String(nivel);
        if (!porNivel[clave]) porNivel[clave] = { m: new Malla(), l: new Lineas(), com: false, soc: false, nivel };
        const { m, l } = porNivel[clave], z0 = e[0], z1 = e[1];
        const cont = ccw(G.pares(e[2])), huecos = e.slice(3).map(h => ccw(G.pares(h)).reverse()), todos = cont.concat(...huecos);
        const tr = THREE.ShapeUtils.triangulateShape(cont.map(q => new THREE.Vector2(q[0], q[1])), huecos.map(h => h.map(q => new THREE.Vector2(q[0], q[1]))));
        tr.forEach(t => {
          m.tri(...t.map(k => W(todos[k][0], todos[k][1], z1)));
          m.tri(...t.slice().reverse().map(k => W(todos[k][0], todos[k][1], z0)));
        });
        muros(m, cont, z0, z1);
        l.poli(cont.map(q => W(q[0], q[1], z0)), true); l.poli(cont.map(q => W(q[0], q[1], z1)), true);
        cont.forEach(q => l.seg(W(q[0], q[1], z0), W(q[0], q[1], z1)));
      });
    }
    const r = {};
    Object.keys(porNivel).forEach(k => { const p = porNivel[k]; r[k] = { com: p.com, soc: p.soc, nivel: p.nivel, c: fijas(geos(p.m, p.com ? 'modcom' : p.soc ? 'social' : 'modulo', false, p.l)) }; });
    return r;
    });
    const porPiso = {};   // la vivienda de cada nivel (media y social juntas, para el despiece)
    Object.values(NIVELES).sort((a, b) => a.nivel - b.nivel).forEach(p => {
      const n = p.nivel;
      if (p.com) {   // comercio: se queda aunque se apaguen los módulos (es parte del comercio)
        const g = pieza('modcomercio' + n, 'comercio', 0.62 + n * 0.05);
        ponGeos(g, p.c, 'modcom', 'comercio');
        return;
      }
      const g = pieza('modulos' + n + (p.soc ? 's' : ''), 'vivienda', 0.6 + n * 0.05);
      g.userData.capa = 'modulos';
      ponGeos(g, p.c, p.soc ? 'social' : 'modulo', 'vivienda');
      gMods.push(g);
      (porPiso[n] = porPiso[n] || []).push(g);
    });
    // aislando la vivienda: cada nivel se oculta solo, y el despiece los separa
    Object.keys(porPiso).forEach(n => parte('vivienda', 'n' + n, 'Nivel ' + (+n + 1), porPiso[n], [0, n * 2.4, 0]));
  }

  /* ===== 8. Estructura: columnas que llegan al piso ===== */
  const gCol = pieza('estructura', 'paisajismo', 0.5);
  gCol.userData.capa = 'estructura';
  if (PAI && !ESTR) {
    const l = new Lineas();
    PAI.columnas.forEach(c => {
      l.seg(W(c[0], c[1], 0.24), W(c[0], c[1], c[2]));
      const s = 0.175; l.poli(rect(c[0] - s, c[1] - s, c[0] + s, c[1] + s).map(q => W(q[0], q[1], 0.25)), true);
    });
    ponLineas(gCol, l, 'columna', 0xffffff, null, null);
  }

  // La estructura de acero de la vivienda (ponerestructura_LRFD_v2.3dm, por herramientas/prepara-estructura.py):
  // cada miembro como caja de aristas, de su eje y su sección (ancho horizontal, peralte ⟂ al eje; en las columnas el
  // ancho va en el eje u de la retícula girada). Con ella no se dibujan las columnas del PDF. Sólo en la capa Estructura.
  // (2026-10-13, Gabriel: «hazla superficie para que no se vea lo de atrás»): miembros y losas también con caras opacas;
  // los volúmenes de escalera siguen sólo en aristas (taparían el acero de su núcleo).
  const gEstr = pieza('estructura-acero', 'paisajismo', 0.5);
  gEstr.userData.capa = 'estructura';
  if (ESTR) {
    let caras = null;   // la malla de las caras (sólo la primera vez: va a la CACHE)
    const carasCaja = (c0, c1) => {
      if (!caras) return;
      caras.quad(c0[0], c0[3], c0[2], c0[1]); caras.quad(c1[0], c1[1], c1[2], c1[3]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; caras.quad(c0[i], c0[j], c1[j], c1[i]); }
    };
    // (f0, f1: las caras, si no van en las aristas)
    const aristasCaja = (l, c0, c1, f0, f1) => { l.poli(c0, true); l.poli(c1, true); for (let i = 0; i < 4; i++) l.seg(c0[i], c1[i]); if (l !== lin.cubos) carasCaja(f0 || c0, f1 || c1); };
    const esq = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
    const miembroCaja = (l, m) => {
      let a = [m[3] - m[0], m[4] - m[1], m[5] - m[2]]; const L = Math.hypot(a[0], a[1], a[2]); if (L < 1e-6) return;
      a = a.map(x => x / L);
      let s, n;
      if (Math.abs(a[2]) > 0.999) { s = [MEX[0], MEX[1], 0]; n = [MEY[0], MEY[1], 0]; }
      else {
        const k = Math.hypot(a[0], a[1]); s = [-a[1] / k, a[0] / k, 0];
        n = [a[1] * s[2] - a[2] * s[1], a[2] * s[0] - a[0] * s[2], a[0] * s[1] - a[1] * s[0]];
      }
      const hw = m[6] / 2, hh = m[7] / 2;
      const C = p => esq.map(q => W(p[0] + s[0] * q[0] * hw + n[0] * q[1] * hh, p[1] + s[1] * q[0] * hw + n[1] * q[1] * hh, p[2] + s[2] * q[0] * hw + n[2] * q[1] * hh));
      aristasCaja(l, C([m[0], m[1], m[2]]), C([m[3], m[4], m[5]]));
    };
    const cajaGirada = (l, u, v, z0, z1, du, dv) => {
      const P = (z, e) => esq.map(q => W(u + MEX[0] * q[0] * (du / 2 - e) + MEY[0] * q[1] * (dv / 2 - e), v + MEX[1] * q[0] * (du / 2 - e) + MEY[1] * q[1] * (dv / 2 - e), z));
      // las caras de la losa, 1 cm adentro: su cara de arriba es la del entrepiso de los módulos (no pelean)
      aristasCaja(l, P(z0, 0), P(z1, 0), P(z0 + 0.01, 0.01), P(z1 - 0.01, 0.01));
    };
    const GRUPOS = {   // [nombre, color, tipos]
      columnas: ['estr-columnas', 0xffffff, ['columna', 'cubo_columna']],
      trabes: ['estr-trabes', 0xdfe4e8, ['trabe_u', 'trabe_v', 'cubo_trabe']],
      viguetas: ['estr-viguetas', 0x9aa3aa, ['vigueta']],
      amarres: ['estr-amarres', 0x7d868d, ['amarre']],
      diagonales: ['estr-diagonales', 0xffffff, ['cubo_diag']],
    };
    const lin = { losas: new Lineas(), cubos: new Lineas() };
    Object.keys(GRUPOS).forEach(k => { lin[k] = new Lineas(); });
    if (!CACHE.has('estructura-caras')) caras = new Malla();
    Object.values(ESTR.bloques).forEach(b => {
      Object.keys(GRUPOS).forEach(k => GRUPOS[k][2].forEach(t => (b.miembros[t] || []).forEach(m => miembroCaja(lin[k], m))));
      (b.losas || []).forEach(r => cajaGirada(lin.losas, r[0], r[1], r[2], r[3], r[4], r[5]));
      (b.cubos || []).forEach(r => cajaGirada(lin.cubos, r[1], r[2], r[3], r[4], r[5], r[6]));
    });
    // las caras: opacas, del color del fondo (como todo volumen); inspeccionando la estructura se quedan (estr)
    ponGeos(gEstr, fija('estructura-caras', () => geos(caras, 'proyecto', false)), 'proyecto', null, true);
    Object.keys(GRUPOS).forEach(k => ponLineas(gEstr, lin[k], GRUPOS[k][0], GRUPOS[k][1], null, null));
    ponLineas(gEstr, lin.losas, 'estr-losas', 0x6f7a82, null, null);
    ponLineas(gEstr, lin.cubos, 'estr-cubos', 0xffffff, null, null);
  }
  // (2026-12-02, Diego: «faltan las columnas que van debajo de vivienda, ahorita está volada»; luego: «varias partes de la
  // estructura no están conectadas o no cuadran, porque actualizamos vivienda y no la estructura… que cuadre y que conecte, y
  // métele travesaños entre columnas, para los movimientos laterales»). Las columnas que arrancan en planta baja, macizas, con
  // su sección girada con la retícula: las de atlampa-estructura.js, cada una del piso hasta el lecho de la vivienda que de
  // verdad tiene encima (la del Revit, que es la actual). Las que ya no tienen vivienda encima, o la tienen a más de 17.5 m, se
  // quitan. (Diego, después: «no le pongas contraventeos; en todo caso sólo travesaños, pero muy pocos, y columnas sí, todas
  // las que necesite»): además, una columna en cada nodo de la retícula de su bloque (11 × 8 m) que tenga vivienda encima,
  // salvo junto a otra columna o a un núcleo, sobre el aro o sobre la espuela; y un solo travesaño por vivienda y dirección,
  // a media altura. Van con la vivienda (no sólo en la capa Estructura); en el render, blancas como las del aro.
  const gColViv = pieza('vivienda-columnas', 'vivienda', 0.5);
  if (ESTR) {
    const CV = fija('vivienda-columnas', () => {
      // el lecho de la vivienda en (u, v): la losa más baja que lo cubre (losas del Revit, repartidas en celdas de 4 m)
      const CEL = 4, celdas = new Map(), losas = [], nucleos = [];
      if (BIM && BIM.buffer) BIM.grupos.forEach(r => {
        if (r.programa !== 'vivienda' || (r.categoria !== 'floors' && !(r.categoria === 'walls' && r.nivel === 0))) return;
        const s = new Float32Array(BIM.buffer, r.offset, r.floats), o = BIM.origen;
        for (let i = 0; i + 8 < s.length; i += 9) {
          const t = [s[i] + o[0], s[i + 1] + o[1], s[i + 2] + o[2], s[i + 3] + o[0], s[i + 4] + o[1], s[i + 5] + o[2], s[i + 6] + o[0], s[i + 7] + o[1], s[i + 8] + o[2]];
          if (r.categoria === 'walls') { for (let j = 0; j < 9; j += 3) if (t[j + 2] < 0.6) nucleos.push([t[j], t[j + 1]]); continue; }   // (los núcleos llegan al piso)
          const d = (t[4] - t[7]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[1] - t[7]); if (Math.abs(d) < 1e-6) continue;   // (de canto)
          t.push(d); const k = losas.push(t) - 1;
          for (let a = Math.floor(Math.min(t[0], t[3], t[6]) / CEL); a <= Math.floor(Math.max(t[0], t[3], t[6]) / CEL); a++)
            for (let b = Math.floor(Math.min(t[1], t[4], t[7]) / CEL); b <= Math.floor(Math.max(t[1], t[4], t[7]) / CEL); b++) {
              const kk = a + ',' + b; if (!celdas.has(kk)) celdas.set(kk, []); celdas.get(kk).push(k);
            }
        }
      });
      const lecho1 = (u, v) => {
        let z = Infinity;
        for (const k of celdas.get(Math.floor(u / CEL) + ',' + Math.floor(v / CEL)) || []) {
          const t = losas[k], d = t[9];
          const l1 = ((t[4] - t[7]) * (u - t[6]) + (t[6] - t[3]) * (v - t[7])) / d, l2 = ((t[7] - t[1]) * (u - t[6]) + (t[0] - t[6]) * (v - t[7])) / d, l3 = 1 - l1 - l2;
          if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
          const h = l1 * t[2] + l2 * t[5] + l3 * t[8]; if (h > 5 && h < z) z = h;
        }
        return z;
      };
      const lecho = (u, v) => Math.min(lecho1(u, v), ...[[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => lecho1(u + (MEX[0] * i + MEY[0] * j) * 0.15, v + (MEX[1] * i + MEY[1] * j) * 0.15)));
      const sirve = z => z >= 8 && z <= 17.5;
      // 1. las de la estructura, hasta su lecho (algunas vienen dos veces, a 10.84 y a 12.04: una)
      const cols = [], vistas = new Set();
      Object.values(ESTR.bloques).forEach(b => (b.miembros.columna || []).forEach(c => {
        const k = Math.round(c[0] * 20) + ',' + Math.round(c[1] * 20);
        if (Math.min(c[2], c[5]) > 1 || vistas.has(k)) return; vistas.add(k);
        const z = lecho(c[0], c[1]); if (sirve(z)) cols.push({ u: c[0], v: c[1], z1: z, hu: c[6] / 2, hv: c[7] / 2 });
      }));
      // 2. las que faltan: una en cada nodo de la retícula de su bloque con vivienda encima
      const aEspuela = (u, v) => {
        let d = Infinity;
        for (let k = 0; k + 1 < (ESPUELA || []).length; k++) {
          const [ax, ay] = ESPUELA[k], [bx, by] = ESPUELA[k + 1], L2 = (bx - ax) ** 2 + (by - ay) ** 2;
          const t = L2 ? Math.max(0, Math.min(1, ((u - ax) * (bx - ax) + (v - ay) * (by - ay)) / L2)) : 0;
          d = Math.min(d, Math.hypot(u - ax - t * (bx - ax), v - ay - t * (by - ay)));
        }
        return d;
      };
      Object.values(ESTR.bloques).forEach(b => {
        const todas = b.miembros.columna || []; if (!todas.length) return;
        const o = todas[0], q = c => [((c[0] - o[0]) * MEX[0] + (c[1] - o[1]) * MEX[1]) / 11, ((c[0] - o[0]) * MEY[0] + (c[1] - o[1]) * MEY[1]) / 8];
        const ij = todas.map(q), i0 = Math.floor(Math.min(...ij.map(p => p[0]))) - 2, i1 = Math.ceil(Math.max(...ij.map(p => p[0]))) + 2;
        const j0 = Math.floor(Math.min(...ij.map(p => p[1]))) - 2, j1 = Math.ceil(Math.max(...ij.map(p => p[1]))) + 2;
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
          const u = o[0] + MEX[0] * 11 * i + MEY[0] * 8 * j, v = o[1] + MEX[1] * 11 * i + MEY[1] * 8 * j, z = lecho(u, v);
          if (!sirve(z) || cols.some(c => Math.hypot(c.u - u, c.v - v) < 4) || nucleos.some(p => Math.hypot(p[0] - u, p[1] - v) < 3)) continue;
          const r = Math.hypot(u - ANILLO.u, v - ANILLO.v);
          if (r > ANILLO.ri - 0.6 && r < ANILLO.re + 0.6 && z > ANILLO.z - 0.5) continue;   // (no atraviesa el aro)
          if (aEspuela(u, v) < 2) continue;   // (ni la vía)
          cols.push({ u, v, z1: z, hu: 0.175, hv: 0.175, nueva: true });
        }
      });
      const m = new Malla();
      cols.forEach(({ u, v, z1, hu, hv }) => prisma(m, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) =>
        [u + MEX[0] * i * hu + MEY[0] * j * hv, v + MEX[1] * i * hu + MEY[1] * j * hv]), 0, z1));
      // 3. los travesaños: entre vecinas de la retícula (a 11 m sobre MEX o a 8 m sobre MEY), afuera de los edificios y con
      // el lecho a la misma altura; uno por vivienda y dirección (el más cerca del centro del aro: se ve desde la explanada)
      const barra = (p0, p1, w) => {
        const A = W(...p0), B = W(...p1), d = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], L = Math.hypot(...d); if (L < 0.1) return;
        let s = [d[2], 0, -d[0]]; const ls = Math.hypot(...s); s = s.map(x => x / ls);
        const n = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]].map(x => x / L);
        const c = (P, i, j) => [P[0] + (s[0] * i + n[0] * j) * w / 2, P[1] + (s[1] * i + n[1] * j) * w / 2, P[2] + (s[2] * i + n[2] * j) * w / 2];
        const E = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (let k = 0; k < 4; k++) { const a = E[k], b = E[(k + 1) % 4]; m.quad(c(A, ...a), c(A, ...b), c(B, ...b), c(B, ...a)); }
      };
      const pares = [];
      for (let a = 0; a < cols.length; a++) for (let b = a + 1; b < cols.length; b++) {
        const A = cols[a], B = cols[b], du = B.u - A.u, dv = B.v - A.v, x = du * MEX[0] + dv * MEX[1], y = du * MEY[0] + dv * MEY[1];
        const dir = Math.abs(Math.abs(x) - 11) < 0.6 && Math.abs(y) < 0.6 ? 'x' : Math.abs(Math.abs(y) - 8) < 0.6 && Math.abs(x) < 0.6 ? 'y' : null;
        if (!dir || Math.abs(A.z1 - B.z1) > 0.4 || G.enEdificio(A.u, A.v) || G.enEdificio(B.u, B.v)) continue;
        pares.push({ A, B, dir, viv: (A.v + B.v) / 2 > 410 ? 'n' : 's', c: [(A.u + B.u) / 2, (A.v + B.v) / 2] });
      }
      ['n', 's'].forEach(vv => ['x', 'y'].forEach(dir => {
        const lista = pares.filter(p => p.viv === vv && p.dir === dir), elegidos = [];
        while (elegidos.length < 1 && lista.length) {
          let mejor = null, dm = -Infinity;
          lista.forEach(p => { const dd = elegidos.length ? Math.min(...elegidos.map(e => Math.hypot(e.c[0] - p.c[0], e.c[1] - p.c[1]))) : -Math.hypot(p.c[0] - ANILLO.u, p.c[1] - ANILLO.v); if (dd > dm) { dm = dd; mejor = p; } });
          if (elegidos.length && dm < 12) break;
          elegidos.push(mejor); lista.splice(lista.indexOf(mejor), 1);
        }
        elegidos.forEach(({ A, B }) => { const z0 = Math.min(A.z1, B.z1) / 2; barra([A.u, A.v, z0], [B.u, B.v, z0], 0.22); });
      }));
      return geos(m, 'modulo', 30);
    });
    const me = ponGeos(gColViv, CV, 'modulo', 'vivienda');
    if (me) me.userData.columnaViv = true;
  }

  /* Los dos accesos siguen las bocas reales de las helicoidales. Se comparten
     entre la vista general (pavimento) y el diagrama de estacionamiento
     (flechas), para que ambas lecturas siempre coincidan. */
  function rutasAccesoEstacionamiento(bahia) {
    if (!EST) return [];
    const arco = (c, r, a0, a1) => Array.from({ length: 25 }, (_, i) => { const a = (a0 + (a1 - a0) * i / 24) * RAD; return [c[0] + Math.cos(a) * r, c[1] + Math.sin(a) * r]; });
    const angV = (c, r, v) => Math.asin(Math.max(-1, Math.min(1, (v - c[1]) / r))) / RAD;
    const rn = EST.rampas.find(r => r.bloque === 'norte'), rs = EST.rampas.find(r => r.bloque === 'sur');
    const ri = 6.7, re = 10.95, rutas = [];
    const calleN = bahia ? GU.n + 2.4 : (GU.n + GF.n) / 2;
    const calleS = bahia ? GU.s - 2.4 : (GU.s + GF.s) / 2;
    if (rn) {
      const c = rn.c, vb = c[1] + 5.3;
      const cA = [c[0] + ri - re, vb], ent = arco(cA, re, angV(cA, re, GU.n), 0);
      rutas.push({ bloque: 'norte', puntos: [[ent[0][0], calleN], ...ent, [c[0] + ri, c[1]]].reverse() });
      const cB = [c[0] + 2 * re, vb], sal = arco(cB, re, 180, 180 - angV(cB, re, GU.n));
      rutas.push({ bloque: 'norte', puntos: [[c[0] + re, c[1]], [c[0] + re, vb], ...sal, [sal[sal.length - 1][0], calleN]].reverse() });
    }
    if (rs) {
      const c = rs.c, vb = c[1] - 5.2;
      const cA = [c[0] + 2 * re, vb], ent = arco(cA, re, 180 - angV(cA, re, GU.s), 180);
      rutas.push({ bloque: 'sur', puntos: [[ent[0][0], calleS], ...ent, [c[0] + re, c[1]]] });
      const cB = [c[0] + ri - re, vb], sal = arco(cB, re, 0, angV(cB, re, GU.s));
      rutas.push({ bloque: 'sur', puntos: [[c[0] + ri, c[1]], [c[0] + ri, vb], ...sal, [sal[sal.length - 1][0], calleS]] });
    }
    return rutas;
  }

  /* En la vista completa sólo asoman las llegadas: dos bahías que cortan la
     banqueta y el arranque de cada helicoidal. Los sótanos siguen ocultos. */
  const gEstEntradas = pieza('entradas-estacionamiento', 'estacionamiento', 0.045);
  if (EST && GENERAL) {
    const m = new Malla(), l = new Lineas(), ancho = 3.8;
    const predN = (PRED[2][1] + PRED[3][1]) / 2, predS = (PRED[0][1] + PRED[1][1]) / 2;
    const altura = (v, bloque) => {
      if (bloque === 'norte') {
        if (v >= GU.n) return 0.04;
        if (v <= predN) return 0.255;
        return 0.04 + (GU.n - v) / (GU.n - predN) * 0.215;
      }
      if (v <= GU.s) return 0.04;
      if (v >= predS) return 0.255;
      return 0.04 + (v - GU.s) / (predS - GU.s) * 0.215;
    };
    const cinta = (ruta) => {
      const p = ruta.puntos, nr = p.map((q, i) => {
        const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], du = b[0] - a[0], dv = b[1] - a[1], d = Math.hypot(du, dv) || 1;
        return [-dv / d, du / d];
      });
      const iz = p.map((q, i) => W(q[0] + nr[i][0] * ancho / 2, q[1] + nr[i][1] * ancho / 2, altura(q[1], ruta.bloque)));
      const de = p.map((q, i) => W(q[0] - nr[i][0] * ancho / 2, q[1] - nr[i][1] * ancho / 2, altura(q[1], ruta.bloque)));
      for (let i = 1; i < p.length; i++) m.quad(de[i - 1], de[i], iz[i], iz[i - 1]);
      l.poli(iz); l.poli(de); l.seg(iz[0], de[0]);
    };
    rutasAccesoEstacionamiento(true).forEach(cinta);

    // El primer arco hace legible la continuidad con la rampa sin descubrir el sótano.
    const PASOS = 18, VUELTA = 0.18;
    EST.rampas.forEach(r => {
      const giro = r.bloque === 'norte' ? -1 : 1;
      const en = (rad, t) => { const a = giro * t * 2 * Math.PI; return W(r.c[0] + Math.cos(a) * rad, r.c[1] + Math.sin(a) * rad, 0.255 - t * 0.28); };
      (r.carriles || [r.r]).forEach(cr => {
        for (let i = 0; i < PASOS; i++) {
          const t0 = VUELTA * i / PASOS, t1 = VUELTA * (i + 1) / PASOS;
          m.quad(en(cr[0], t0), en(cr[1], t0), en(cr[1], t1), en(cr[0], t1));
          l.seg(en(cr[0], t0), en(cr[0], t1)); l.seg(en(cr[1], t0), en(cr[1], t1));
        }
        l.seg(en(cr[0], 0), en(cr[1], 0));
        l.seg(en(cr[0], VUELTA), en(cr[1], VUELTA));
      });
    });
    pon(gEstEntradas, m, 'rampa', 'estacionamiento', false);
    ponLineas(gEstEntradas, l, 'rampa-superficie', 0x4e5357, PROGRAMA.est, 'estacionamiento');
  }

  /* ===== 9. Estacionamiento: en rayos X (se ve a través del piso) ===== */
  const gEst = pieza('estacionamiento', 'estacionamiento', 0.05);
  let estNivel = 0, elevTope = 0;   // elevTope: hasta dónde suben los elevadores (para el encuadre)
  const estLineas = [], estRampas = [];
  if (EST) {
    const N = EST.sotanos, e = EST.entrepiso, xray = {};
    for (let k = 1; k <= N; k++) {
      const l = new Lineas(), z = -k * e;
      EST.bloques.forEach(b => {
        l.poli(G.pares(b.planta).map(q => W(q[0], q[1], z)), true);
        if (ESC === 'estacionamiento') b.cajones.forEach(c => l.poli((c.length === 8 ? G.pares(c) : rect(c[0], c[1], c[2], c[3])).map(q => W(q[0], q[1], z)), true));
      });
      const ob = ponLineas(gEst, l, 'est-' + k, 0xffffff, PROGRAMA.est, 'estacionamiento', xray);
      if (ob) estLineas.push(ob);
    }
    // aristas que bajan y las helicoidales (una vuelta por sótano)
    const l = new Lineas(), fondo = -N * e;
    EST.bloques.forEach(b => G.pares(b.planta).forEach(q => l.seg(W(q[0], q[1], 0.2), W(q[0], q[1], fondo))));
    ponLineas(gEst, l, 'est-baja', 0xffffff, PROGRAMA.est, 'estacionamiento', xray);
    /* helicoidales dobles: en cada rampa, dos losas helicoidales concéntricas
       (el carril de adentro y el de afuera: uno baja y el otro sube), una
       vuelta por sótano, con sus bordes y el muro del centro. Arrancan en 0°,
       donde llega el acceso, y giran en el mismo sentido: la norte (se entra
       desde el norte) baja en el sentido del reloj; la sur, al revés. Una
       vuelta por sótano en su propio grupo, para separar los niveles. */
    for (let k = 1; k <= N; k++) {
      const m = new Malla(), lr = new Lineas(), PASOS = 64;
      EST.rampas.forEach(r => {
        const giro = r.bloque === 'norte' ? -1 : 1, en = (rad, t) => { const a = giro * (k - 1 + t) * 2 * Math.PI; return W(r.c[0] + Math.cos(a) * rad, r.c[1] + Math.sin(a) * rad, -(k - 1 + t) * e); };
        (r.carriles || [r.r]).forEach(cr => {
          for (let i = 0; i < PASOS; i++) {
            const t0 = i / PASOS, t1 = (i + 1) / PASOS;
            m.quad(en(cr[0], t0), en(cr[1], t0), en(cr[1], t1), en(cr[0], t1));
            lr.seg(en(cr[0], t0), en(cr[0], t1)); lr.seg(en(cr[1], t0), en(cr[1], t1));
          }
          lr.seg(en(cr[0], 0), en(cr[1], 0));   // dónde empieza la vuelta
        });
        // el muro del centro: unas verticales
        for (let i = 0; i < 12; i++) { const a = i / 12 * 2 * Math.PI, u = r.c[0] + Math.cos(a) * r.r[0], v = r.c[1] + Math.sin(a) * r.r[0]; lr.seg(W(u, v, -(k - 1) * e), W(u, v, -k * e)); }
      });
      const g = new THREE.Group(); gEst.add(g);
      pon(g, m, 'rampa', 'estacionamiento', false);
      ponLineas(g, lr, 'rampa-borde', 0xffffff, PROGRAMA.est, 'estacionamiento');
      estRampas.push(g);
    }
    /* Elevadores: el desplante del CAD (EST.elevadores) sube desde el último sótano, cruza todo el conjunto hasta el nivel
       más alto del edificio (la azotea: la losa de entrepiso de la estructura, si está, o la tapa del último nivel de los
       módulos) y, encima, su espacio reglamentario (EST.espacioElevador: SUPUESTO sin verificar, ver prepara-estacionamiento.py). */
    if (EST.elevadores && EST.elevadores.length) {
      const paso = MOD ? (MOD.paso || MOD.alto) : 3, nMax = MOD ? Math.max(...MOD.cajas.map(q => q[2])) : 7, ES = window.ATLAMPA_ESTRUCTURA;
      const zMod = MOD ? MOD.z0 + nMax * paso + MOD.alto : 24, zLosa = ES && ES.entrepiso && ES.entrepiso.length ? Math.max(...ES.entrepiso.map(q => q[1])) : 0;
      const zTope = Math.max(BIM ? BIM.viviendaMaxZ : zMod, zLosa), zEsp = zTope + (EST.espacioElevador || 0), fondo = -N * e;
      const niveles = [fondo];
      for (let k = N - 1; k >= 1; k--) niveles.push(-k * e);
      niveles.push(0.2);
      if (BIM) for (let k = 0; k < 12; k++) niveles.push(10.6431 + k * 3.3);
      else if (MOD) for (let k = 0; k <= nMax; k++) niveles.push(MOD.z0 + k * paso);
      niveles.push(zTope);
      const ls = new Lineas(), le = new Lineas();
      EST.elevadores.forEach(el => {
        const pol = G.pares(el.pol);
        niveles.forEach(z => ls.poli(pol.map(q => W(q[0], q[1], z)), true));
        pol.forEach(q => { ls.seg(W(q[0], q[1], fondo), W(q[0], q[1], zTope)); le.seg(W(q[0], q[1], zTope), W(q[0], q[1], zEsp)); });
        le.poli(pol.map(q => W(q[0], q[1], zEsp)), true);
        le.seg(W(pol[0][0], pol[0][1], zEsp), W(pol[2][0], pol[2][1], zEsp)); le.seg(W(pol[1][0], pol[1][1], zEsp), W(pol[3][0], pol[3][1], zEsp));   // la tapa del espacio, en X
        le.seg(W(pol[0][0], pol[0][1], zTope), W(pol[2][0], pol[2][1], zEsp)); le.seg(W(pol[1][0], pol[1][1], zTope), W(pol[3][0], pol[3][1], zEsp));   // y diagonales: se lee como volumen distinto del cubo
      });
      ponLineas(gEst, ls, 'elevador', 0xffffff, PROGRAMA.est, 'estacionamiento');
      ponLineas(gEst, le, 'elevador-espacio', 0xf2a33a, '#f2a33a', 'estacionamiento');
      elevTope = zEsp;
    }
  }

  // fuera de su apartado el estacionamiento no se ve (está bajo el piso); en
  // él, se quita el piso del predio para ver la excavación
  if (ESC !== 'estacionamiento') gEst.userData.oculto = true;
  else gPredio.userData.oculto = gPai.userData.oculto = gPlantas.userData.oculto = true;

  /* ===== Fachadas del coordinado Revit =====
     Las caras conservan los vértices extraídos del modelo. Sólo se aplica la
     misma traslación de sistema de coordenadas a todos los vínculos. */
  /* Trabajo de fondo (2026-11-30, «optimiza la carga»): lo que no hace falta para el primer cuadro (las aristas de Revit,
     repartir por subuso) se hace por pedazos de ~12 ms después de abrir. Si algo lo necesita antes (entrar a un uso),
     fondoYa() lo termina de una vez. */
  const FONDO = [];
  let fondoEstilo = false;
  // una tarea que falla se reporta y la cola sigue: si no, lo que viene detrás (y el estilo final) nunca se aplica
  const corre = t => { try { t(); } catch (e) { falla('Trabajo de fondo', e); } };
  if (/[?&]falla=fondo\b/.test(location.search)) FONDO.push(() => { throw new Error('falla de prueba (?falla=fondo)'); });
  function fondoYa() { while (FONDO.length) corre(FONDO.shift()); if (!fondoEstilo) { fondoEstilo = true; queueMicrotask(() => { fondoEstilo = false; aplicaEstilo(); pide(); }); } }
  /* (2026-12-14, celular) mientras se toca, se gira o se hace zoom, el fondo espera: en un cel cada tarea cuesta
     0.4–0.8 s y, en medio de un giro, eso es un tirón. Sigue cuando la mano lleva FONDO_QUIETO ms quieta. */
  const FONDO_QUIETO = 900;   // (tMano: arriba, uno solo para todas las escenas)
  // un solo reloj para la cola (varias tareas que la despiertan a la vez no la corren en paralelo)
  let tFondo = 0;
  const agendaFondo = ms => { if (tFondo) return; tFondo = setTimeout(() => { tFondo = 0; fondoPedazo(); }, ms); };
  function fondoPedazo() {
    if (muerto || !FONDO.length) return;
    const quieto = performance.now() - tMano;
    if (quieto < FONDO_QUIETO) { agendaFondo(FONDO_QUIETO - quieto + 30); return; }
    const hasta = performance.now() + 12;
    while (FONDO.length && performance.now() < hasta) corre(FONDO.shift());
    pide();
    if (FONDO.length) agendaFondo(0); else aplicaEstilo();
  }
  agendaFondo(300);
  /* Revit sin líneas (2026-11-30, Gabriel: «si tienes pura superficie que se une de manera cerrada no hacen falta las
     líneas»): en Plano las caras ya tienen relleno y luz, y las líneas costaban ~5 s al abrir (1.3 millones de
     triángulos). Sólo en Rayado (caras negras: sin líneas no se ve nada) se calculan, en el fondo, al elegirlo. */
  const REVIT_SIN_LINEAS = [], CON_LINEAS = () => !sinLineas();
  let reparteSub = null;   // (lo pone la sección de subusos: las líneas nuevas también se tiñen por subuso)
  /* Barandales (2026-12-01, Diego: en arte y cultura y en el aro «son muchos vectores y saturan la vista»). El Revit da
     cada balaustre como una barra con 4 aristas verticales y 8 cortitas en sus tapas: unos 40 trazos por metro de
     barandal. Se quitan las de las tapas y queda una sola vertical cada BALAUSTRE_PASO m (más grande = menos líneas). */
  const BALAUSTRE_PASO = 0.6;   // (Diego, 2026-12-01: 0.3 → 0.6, «bájalo aún más»)
  /* El barandal del aro, una sola vez (2026-12-01, Diego: «el barandal del arte y cultura se duplica con el del aro»):
     el Revit de arte y cultura trae también el barandal del aro, a menos de 20 cm del pasamanos que dibuja el visor.
     Donde un barandal o pasamanos del Revit corre a menos de ARO_DUPLICADO m de ese pasamanos, y a su altura, se quita
     y queda el del aro, parejo en toda la vuelta. Los demás barandales de arte y cultura no cambian. */
  const ARO_DUPLICADO = 0.45;
  let gridAro = null;
  function sobreBarandalAro(u, v, z) {
    if (!ARO_PASAMANOS || z < ANILLO.z - 0.4 || z > ANILLO.z + ANILLO.baranda + 0.5) return false;
    if (!gridAro) {
      gridAro = new Map();
      for (let i = 0; i + 1 < ARO_PASAMANOS.length; i += 2) {
        const a = ARO_PASAMANOS[i], b = ARO_PASAMANOS[i + 1], k = Math.floor((a[0] + b[0]) / 2) + ',' + Math.floor((a[1] + b[1]) / 2);
        if (!gridAro.has(k)) gridAro.set(k, []); gridAro.get(k).push([a, b]);
      }
    }
    const cu = Math.floor(u), cv = Math.floor(v);
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (const [a, b] of gridAro.get((cu + x) + ',' + (cv + y)) || []) {
      const du = b[0] - a[0], dv = b[1] - a[1], t = Math.max(0, Math.min(1, ((u - a[0]) * du + (v - a[1]) * dv) / (du * du + dv * dv || 1)));
      if (Math.hypot(u - a[0] - t * du, v - a[1] - t * dv) < ARO_DUPLICADO) return true;
    }
    return false;
  }
  function raleaBalaustres(eg) {
    const P = eg.attributes.position.array, out = [], celdas = new Map(), S = BALAUSTRE_PASO;
    for (let i = 0; i < P.length; i += 6) {
      const dx = P[i + 3] - P[i], dy = P[i + 4] - P[i + 1], dz = P[i + 5] - P[i + 2], L = Math.hypot(dx, dy, dz);
      if (L < 0.08) continue;   // las tapas de los balaustres
      if (Math.abs(dy) < 0.9 * L) { for (let j = 0; j < 6; j++) out.push(P[i + j]); continue; }   // lo que no es balaustre, igual
      const x = (P[i] + P[i + 3]) / 2, z = (P[i + 2] + P[i + 5]) / 2, y = Math.min(P[i + 1], P[i + 4]);
      const cx = Math.floor(x / S), cz = Math.floor(z / S), cy = Math.round(y / 0.5);
      let cerca = false;   // ¿ya quedó una vertical a menos de S, a la misma altura?
      for (let a = -1; a <= 1 && !cerca; a++) for (let b = -1; b <= 1 && !cerca; b++) for (let h = -1; h <= 1 && !cerca; h++) {
        const ya = celdas.get((cx + a) + ',' + (cz + b) + ',' + (cy + h));
        if (ya) cerca = ya.some(q => Math.hypot(q[0] - x, q[1] - z) < S && Math.abs(q[2] - y) < 0.5);
      }
      if (cerca) continue;
      const k = cx + ',' + cz + ',' + cy; if (!celdas.has(k)) celdas.set(k, []); celdas.get(k).push([x, z, y]);
      for (let j = 0; j < 6; j++) out.push(P[i + j]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(out), 3));
    return g;
  }
  /* (2026-12-14, celular) Las aristas de cada grupo del Revit se calculan en otro hilo (atlampa-aristas-hilo.js):
     en un cel de gama media cada grupo costaba 0.6–1.1 s seguidos y, ya «listo» el modelo, la página se trababa
     ~10 s a ratos justo cuando uno empieza a girar. El resultado es el mismo EdgesGeometry (35°); si el hilo no
     existe o falla, se calcula aquí como antes. */
  let hiloAristas = null, hiloN = 0;
  const hiloEspera = new Map();
  try {
    hiloAristas = new Worker(new URL('./atlampa-aristas-hilo.js' + (VER ? '?' + VER : ''), import.meta.url), { type: 'module' });
    hiloAristas.onmessage = ev => { const f = hiloEspera.get(ev.data.id); hiloEspera.delete(ev.data.id); if (f) f(ev.data.out); };
    hiloAristas.onerror = () => { hiloAristas = null; const f = [...hiloEspera.values()]; hiloEspera.clear(); f.forEach(x => x(null)); };
  } catch (e) { hiloAristas = null; }
  function aristasEnHilo(geo, listo) {
    if (!hiloAristas) { listo(null); return; }
    const pos = geo.attributes.position, ix = geo.index;
    const p = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) { p[i * 3] = pos.getX(i); p[i * 3 + 1] = pos.getY(i); p[i * 3 + 2] = pos.getZ(i); }
    const idx = ix ? new Uint32Array(ix.array) : null, id = ++hiloN;
    hiloEspera.set(id, listo);
    hiloAristas.postMessage({ id, pos: p, idx, ang: 35 }, idx ? [p.buffer, idx.buffer] : [p.buffer]);
  }
  let aristasPend = 0;
  function lineasRevit() {
    if (!CON_LINEAS() || !REVIT_SIN_LINEAS.length) return;
    REVIT_SIN_LINEAS.splice(0).forEach(({ c, g, papel, ap }) => {
      const pon = () => {
        ponGeos(g, { eg: c.eg }, papel, ap, false, true);
        const ar = g.children[g.children.length - 1];
        if (reparteSub && SUBUSOS[ap] && ar && ar.isLineSegments) reparteSub(ar, SUBUSOS[ap], g.name, ap);
      };
      const arma = eg => {
        if (/^revit-[a-z]+-railings-/.test(g.name)) { const r = raleaBalaustres(eg); eg.dispose(); eg = r; }
        c.eg = pareja(eg); c.eg.userData.fija = true;
      };
      if (c.eg || !hiloAristas) {
        FONDO.push(() => { if (!c.eg) arma(new THREE.EdgesGeometry(c.g, 35)); pon(); });
        return;
      }
      aristasPend++;
      // (el resultado también se arma en la cola de fondo: así espera, como lo demás, a que la mano esté quieta)
      FONDO.push(() => aristasEnHilo(c.g, out => { if (muerto) return; FONDO.push(() => {
        try {
          if (!c.eg) {
            let eg;
            if (out) { eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.BufferAttribute(out, 3)); }
            else eg = new THREE.EdgesGeometry(c.g, 35);
            arma(eg);
          }
          pon();
        } catch (e) { falla('Aristas del Revit', e); }
        if (--aristasPend === 0) aplicaEstilo();
        pide();
      }); agendaFondo(0); }));
    });
    agendaFondo(0);
  }
  const gBIM = {};
  if (BIM) {
    ['vivienda', 'comercio', 'industria', 'cultura'].forEach(ap => { delete PARTES[ap]; });
    piezas.forEach(({ g }) => {
      if (/^modulos\d|^industria$|^cultura$|^cultura-detalle$|^nave\d|^mercado-(perimetro|cubierta|vidrio|pa|sur-pa|sur-acero|vivienda)$/.test(g.name))
        g.userData.oculto = true;
    });
    const gruposPorNivel = {}, gruposPorCategoria = {}, gruposSur4 = [];
    const rol = { vivienda: 'modulo', comercio: 'nave', industria: 'industria', cultura: 'cultura', estacionamiento: 'est' };
    BIM.grupos.forEach(r => {
      if (r.programa === 'sitio') return; // el plano del solar se arma en la sección Sitio
      if (r.programa === 'estacionamiento' && ESC !== 'estacionamiento') return;
      const papel = r.categoria === 'windows' || r.categoria === 'curtainPanels'
        ? ({ vivienda: 'vidrio-vivienda', industria: 'vidrio-industria', cultura: 'vidrio-cultura' }[r.programa] || 'vidrio')
        : rol[r.programa];
      // En el cuarto nivel los volúmenes sur y norte son disjuntos. El vacío
      // entre y=405 y y=415 permite separarlos sin cortar ningún triángulo.
      const src = new Float32Array(BIM.buffer, r.offset, r.floats);
      const sectores = r.programa === 'vivienda' && r.nivel === 3
        ? { sur: [], norte: [] } : { entero: src };
      if (sectores.sur) for (let i = 0; i < src.length; i += 9) {
        const y = (src[i + 1] + src[i + 4] + src[i + 7]) / 3 + BIM.origen[1];
        const destino = y < 410 ? sectores.sur : sectores.norte;
        for (let j = 0; j < 9; j++) destino.push(src[i + j]);
      }
      Object.entries(sectores).forEach(([sector, vertices]) => {
        if (!vertices.length) return;
        const clave = `revit-${r.programa}-${r.categoria}-${r.nivel}-${sector}${r.piezaId ? '-' + r.piezaId : ''}`;
        const c = fija(clave, () => {
          const o = BIM.origen;
          if (r.programa === 'cultura' && (r.categoria === 'railings' || r.categoria === 'topRails')) {   // (sin el barandal del aro: ver sobreBarandalAro)
            const q = [];
            for (let i = 0; i < vertices.length; i += 9) {
              const u = (vertices[i] + vertices[i + 3] + vertices[i + 6]) / 3 + o[0], v = (vertices[i + 1] + vertices[i + 4] + vertices[i + 7]) / 3 + o[1], z = (vertices[i + 2] + vertices[i + 5] + vertices[i + 8]) / 3 + o[2];
              if (!sobreBarandalAro(u, v, z)) for (let j = 0; j < 9; j++) q.push(vertices[i + j]);
            }
            vertices = q;
          }
          const pos = new Float32Array(vertices.length);
          for (let i = 0; i < vertices.length; i += 3) {
            pos[i] = vertices[i] + o[0] - CEN[0];
            pos[i + 1] = vertices[i + 2] + o[2];
            pos[i + 2] = CEN[1] - vertices[i + 1] - o[1];
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
          geo.computeVertexNormals();
          return geos(geo, papel, false, null, true);   // sin líneas (ver REVIT_SIN_LINEAS)
        });
        const g = pieza(clave, r.programa, 0.5 + r.nivel * 0.01);
        g.userData.capa = r.programa === 'vivienda' ? 'modulos' : null;
        g.userData.sector = sector;
        ponGeos(g, c, papel, r.programa);
        if (!c.eg) REVIT_SIN_LINEAS.push({ c, g, papel, ap: r.programa });   // (si ya estaban en la CACHE, ponGeos las puso)
        (gBIM[r.programa] ||= []).push(g);
        if (r.programa === 'vivienda') {
          (gruposPorNivel[r.nivel + (sector === 'entero' ? '' : '-' + sector)] ||= []).push(g);
          if (sector === 'sur') gruposSur4.push(g);
        } else {
          const cats = (gruposPorCategoria[r.programa] ||= {});
          (cats[r.categoria] ||= []).push(g);
        }
      });
    });
    Object.keys(gruposPorNivel).forEach(k => {
      const n = Number(k.split('-')[0]), sector = k.endsWith('-sur') ? ' · sur' : k.endsWith('-norte') ? ' · norte' : '';
      parte('vivienda', 'bim-n' + k, 'Nivel ' + (n + 1) + sector, gruposPorNivel[k], [0, n * 2.4, 0]);
    });
    // Se usa después de separar la vivienda: sólo el cuarto piso del sur.
    gBIM.viviendaSur4 = gruposSur4;
    const nombres = { walls: 'Muros', floors: 'Losas', doors: 'Puertas', windows: 'Ventanas', curtainPanels: 'Paneles de fachada', curtainMullions: 'Montantes', roofs: 'Cubiertas', chacuacos: 'Chacuacos', chimeneas: 'Chimeneas', columns: 'Columnas', stairsRuns: 'Escaleras · tramos', stairsLandings: 'Escaleras · descansos', railings: 'Barandales', topRails: 'Pasamanos' };
    Object.entries(gruposPorCategoria).forEach(([ap, cats]) => Object.entries(cats).forEach(([cat, grupos]) =>
      parte(ap, 'bim-' + cat, nombres[cat] || cat, grupos)));
  }
  lineasRevit();   // por si se abre ya en Rayado
  lineasListas = true;

  // ventanas v7 + control solar (Rhino: forrevit 002 - ventanas v7 control solar.3dm → herramientas/prepara-ventanas.py)
  // (la vivienda del visor ya es la de ese mismo .3dm: actualiza_vinculo.py marca viviendaFuente 'rhino' y van exactas)
  const VENT = window.ATLAMPA_VENTANAS ? (() => { const g = pieza('vivienda-ventanas-v7', 'vivienda', 0.62);
    const v = window.ATLAMPA_VENTANAS.monta(THREE, g, { CEN, calce: BIM && BIM.viviendaFuente === 'rhino' ? 'rhino' : 'revit', corte: { uCortePos: CORTE_POS, uCorteAct: CORTE_ACT, uCorteDir: CORTE_DIR } });
    (gBIM.vivienda ||= []).push(g); parte('vivienda', 'v7-ventanas', 'Ventanas v7', [v.ventanas]); parte('vivienda', 'v7-cs', 'Control solar', [v.controlSolar]); return v; })() : null;

  const detalle4 = VIVIENDA4_MOD && VIVIENDA4?.buffer ? VIVIENDA4_MOD.creaVivienda4({
    THREE, data: VIVIENDA4, CEN, pieza, geos, ponGeos, pide, ray, cam: () => cam, lienzo
  }) : null;
  let etapaVivienda4 = 'predio';
  /* ===== Subusos: al entrar a un uso (su página o aislado), cada parte con su tono =====
     (Diego, 2026-11-19). Cada triángulo y cada arista se reparte por dónde cae; la
     geometría no cambia, sólo se separa en mallas con su propio material. Fuera del
     uso, las mallas se ven igual que antes (sin tono propio). */
  const enZona = (u, v, pol) => {
    let d = false;
    for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
      const [ui, vi] = pol[i], [uj, vj] = pol[j];
      if ((vi > v) !== (vj > v) && u < (uj - ui) * (v - vi) / (vj - vi) + ui) d = !d;
    }
    return d;
  };
  const cercaTri = (u, v, t, tol) => {   // dentro del triángulo (u,v)×3, o a menos de tol
    const s = (a, b, c, d, e, f) => (a - e) * (d - f) - (c - e) * (b - f);
    const d1 = s(u, v, t[0], t[1], t[2], t[3]), d2 = s(u, v, t[2], t[3], t[4], t[5]), d3 = s(u, v, t[4], t[5], t[0], t[1]);
    if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true;
    for (let k = 0; k < 6; k += 2) {
      const ax = t[k], ay = t[k + 1], bx = t[(k + 2) % 6], by = t[(k + 3) % 6], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
      const q = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / L));
      if (Math.hypot(u - ax - q * dx, v - ay - q * dy) < tol) return true;
    }
    return false;
  };
  // Zonas del mercado: de las plantas que mandó Gabriel (2026-11-19), en (u, v) del predio.
  const ZONAS_MERCADO = [
    ['com-banos', [[540.6, 440.9], [553.8, 440.9], [553.8, 418.7], [540.6, 418.7]], 0, 7.5],
    ['com-banos', [[499.6, 344.6], [536.1, 344.6], [536.1, 326.1], [499.6, 326.1]], 4, 7.8],   // planta alta de la nave sur
    ['com-descarga', [[516.8, 342], [557.3, 342], [557.3, 323.4], [516.8, 323.4]], -9, 4],
    // acuaponia: la esquina SO de la PB sur, donde están sus tanques y camas (atlampa-mercado.js: sur.tanque, sur.cama)
    ['com-acuaponia', [[499.6, 338], [516.5, 338], [516.5, 323.4], [499.6, 323.4]], -9, 4]
  ];
  const COMERCIO_VIV = BIM && BIM.subusos && BIM.subusos.vivienda;
  const SUBUSOS = {
    // arte y cultura: PB y N1 comercio, N2 galería, azotea social; el aro y la pista (y la cinta que baja), aparte
    cultura: (u, v, z0, zc, nz, dz, nombre) => {
      // sobre los pabellones (al poniente, entre 105° y 185° desde el centro del aro) el aro
      // son las piezas que actualiza_vinculo.py marca por elemento (la pista, sus acabados y
      // su barandal); en el resto del círculo, todo lo que cae en la banda del aro (su vidrio,
      // la cinta que baja y sus dos filas de columnas), a cualquier altura
      if (/-aro$/.test(nombre)) return 'aro';
      const r = Math.hypot(u - ANILLO.u, v - ANILLO.v), a = Math.atan2(v - ANILLO.v, u - ANILLO.u) * 180 / Math.PI;
      if (!(a >= 105 && a <= 185) && r >= 38.9 && r <= 47) return 'aro';
      return z0 < 6.1 ? 'cul-comercio' : z0 < 9.3 ? 'cul-galeria' : 'cul-social';
    },
    // vivienda: los módulos sueltos de VIV-N1 junto al aro son comercio
    vivienda: COMERCIO_VIV ? (u, v, z0, zc, nz, dz, nombre) => {
      if (!/^revit-/.test(nombre) || z0 < COMERCIO_VIV.z[0] || z0 >= COMERCIO_VIV.z[1]) return null;
      return COMERCIO_VIV.comercio.some(t => cercaTri(u, v, t, 0.3)) ? 'viv-comercio' : null;
    } : null,
    comercio: (u, v, z0, zc) => {
      for (const [s, pol, za, zb] of ZONAS_MERCADO) if (zc >= za && zc < zb && enZona(u, v, pol)) return s;
      // área libre: los dos patios del aro, que son lo del mercado que queda dentro del círculo
      return Math.hypot(u - ANILLO.u, v - ANILLO.v) < ANILLO.ri ? 'com-libre' : 'com-mercado';
    }
  };
  // (2026-11-30) repartir los triángulos por subuso tardaba ~10 s al abrir: ahora se hace por pedazos después del
  // primer cuadro (ver colaSub); si se entra a un uso antes de que termine, se termina en ese momento
  const subusoActivo = ap => { const a = !!SUBUSOS[ap] && (ESC === ap || (!!aisl && aisl.ap === ap)); if (a && FONDO.length) fondoYa(); return a; };
  {
    const claveDe = (tabla, m) => Object.keys(tabla).find(k => tabla[k] === m);
    // Un triángulo grande que cruza el borde de una zona se parte en cuatro (hasta 6 veces)
    // para que el límite siga la zona; sólo donde las zonas son polígonos en planta.
    const SUBDIVIDE = { comercio: true };
    const reparte = (o, fn, nombre, ap) => {
      const g0 = o.geometry, g = g0.index ? g0.toNonIndexed() : g0, paso = o.isMesh ? 3 : 2;
      const atts = Object.entries(g.attributes).map(([nom, at]) => ({ nom, n: at.itemSize, a: at.array })), ip = atts.findIndex(t => t.nom === 'position');
      const cubetas = new Map(), parte = o.isMesh && SUBDIVIDE[ap];
      const clasifica = V => {
        let x = 0, y = 0, z = 0, zmin = 1e9, zmax = -1e9;
        V.forEach(vt => { const q = vt[ip]; x += q[0]; y += q[1]; z += q[2]; zmin = Math.min(zmin, q[1]); zmax = Math.max(zmax, q[1]); });
        let nz = 0;
        if (V.length === 3) {   // la normal del triángulo, para la pendiente de la cinta
          const [a, b, c] = V.map(vt => vt[ip]), ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
          const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
          nz = cy / (Math.hypot(cx, cy, cz) || 1);
        }
        return fn(x / V.length + CEN[0], CEN[1] - z / V.length, zmin, y / V.length, nz, zmax - zmin, nombre);
      };
      const mete = (s, V) => {
        let c = cubetas.get(s);
        if (!c) cubetas.set(s, c = atts.map(() => []));
        V.forEach(vt => vt.forEach((val, k) => { for (let j = 0; j < val.length; j++) c[k].push(val[j]); }));
      };
      const medio = (A, B) => A.map((val, k) => val.map((x, j) => (x + B[k][j]) / 2));
      const divide = (V, prof) => {
        const s = clasifica(V);
        if (parte && prof < 6) {
          const [a, b, c] = V.map(vt => vt[ip]);
          const area = Math.hypot((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
          if (area > 0.05 && V.some(vt => clasifica([vt]) !== s)) {
            const [A, B, C] = V, ab = medio(A, B), bc = medio(B, C), ca = medio(C, A);
            [[A, ab, ca], [ab, B, bc], [ca, bc, C], [ab, bc, ca]].forEach(T => divide(T, prof + 1));
            return;
          }
        }
        mete(s, V);
      };
      const cuenta = g.attributes.position.count;
      for (let i = 0; i < cuenta; i += paso) {
        const V = [];
        for (let k = 0; k < paso; k++) V.push(atts.map(t => t.a.subarray((i + k) * t.n, (i + k + 1) * t.n)));
        divide(V, 0);
      }
      if (cubetas.size === 1 && cubetas.has(null)) return;
      const tabla = o.isMesh ? MATS : ARISTAS, clave = claveDe(tabla, o.material);
      if (!clave) return;
      cubetas.forEach((c, s) => {
        const ng = new THREE.BufferGeometry();
        atts.forEach((t, k) => ng.setAttribute(t.nom, new THREE.BufferAttribute(new t.a.constructor(c[k]), t.n)));
        const mat = s ? (o.isMesh ? material : arista)(clave + '@' + s) : o.material;
        if (s) Object.assign(mat.userData, o.material.userData, { subuso: s, subAp: ap });
        const nuevo = o.isMesh ? new THREE.Mesh(ng, mat) : new THREE.LineSegments(ng, mat);
        Object.assign(nuevo.userData, o.userData);
        o.parent.add(nuevo);
        if (o.isMesh && picables.includes(o)) picables.push(nuevo);
      });
      const k = picables.indexOf(o); if (k >= 0) picables.splice(k, 1);
      o.parent.remove(o);
      if (!g0.userData.fija) g0.dispose();
      if (g !== g0) g.dispose();
    };
    reparteSub = reparte;
    // en el fondo: se juntan los objetos y cada uno es una tarea
    FONDO.push(() => piezas.forEach(({ g, ap }) => {
      const fn = SUBUSOS[ap]; if (!fn) return;
      g.traverse(o => { if ((o.isMesh || o.isLineSegments) && o.geometry?.attributes?.position && (MATS[claveDe(MATS, o.material)] || ARISTAS[claveDe(ARISTAS, o.material)])) FONDO.push(() => { if (o.parent) reparte(o, fn, g.name, ap); }); });
    }));
  }
  // Los cortes de piso son sólo de presentación. Conservan intactos los
  // triángulos leídos de Revit y se retiran al salir del uso aislado.
  const PISOS_USO = {
    comercio: [[0, 3.88], [3.88, 9.5]],
    // v35 (lectura 2026-11-19): sin el foso del auditorio; PB, N1 y N2 + azotea.
    cultura: [[-0.55, 3.32], [3.32, 6.32], [6.32, 15.72]],
    industria: [[0, 3.06], [3.06, 10.9]]
  };
  /* Ver por pisos (Diego, 2026-11-19): se quita la cubierta y luego cada piso, de
     arriba abajo, para ver el interior. Es un corte horizontal (el mismo uniform que
     usa aislaPisoUso), así que sirve en la página del uso y aislado. */
  const VER_PISOS = {
    // [nombre, sin cubierta, corte en m]: cada corte, justo bajo la losa del piso de arriba
    comercio: [['Completo'], ['Sin cubierta', 1], ['Planta baja', 1, 3.5]],
    cultura: [['Completo'], ['Sin cubierta', 1], ['Nivel 2', 1, 9.4], ['Nivel 1', 1, 5.9], ['Planta baja', 1, 2.9]],
    industria: [['Completo'], ['Sin cubierta', 1, 5.7], ['Planta baja', 1, 2.7]],
    // (2026-12-08, Gabriel: sólo la planta 4, la única amueblada: lámina 20, S04; las demás no se ofrecen)
    vivienda: [['Completo'], ['Planta 4', 0, 10.64 + 3.3 * 4 - 0.25]]
  };
  const ES_TECHO = /^revit-[a-z]+-(roofs|chacuacos|chimeneas)-/;
  function pisosVer(ap) { return (VER_PISOS[ap] || []).map((p, i) => ({ id: i, nombre: p[0], activo: !resaltado && (verPiso ? verPiso.i : 0) === i })); }
  const cajaDe = gs => { const b = new THREE.Box3(); gs.forEach(g => b.expandByObject(g)); return b; };
  const techosDe = ap => piezas.filter(p => p.ap === ap && ES_TECHO.test(p.g.name)).map(p => p.g);
  // termina de una vez la animación de pisos que esté a medias (los techos vuelven a su material)
  function paraAnimPisos() {
    if (!animPisos) return;
    const a = animPisos; animPisos = null; a.fin();
  }
  /* De un estado a otro (techo fuera / corte z): el corte baja o sube animado y, bajo él,
     lo que se va o llega se desmorona con el rayado del dibujo (PISO_BANDA); los techos
     se desintegran igual, con un corte propio, y al final se ocultan. */
  function transitaPisos(ap, techo, z, dur) {
    paraAnimPisos();
    limpiaExplosionUso();
    DETALLE_MIN.value.set(-1e5, -1e5); DETALLE_MAX.value.set(1e5, 1e5);
    const tope = cajaDe(gruposDe(ap)).max.y + 0.5;
    const za = PISO_RANGO.value.y < 1e4 ? PISO_RANGO.value.y : tope, zb = z === null ? tope : z;
    const antesTecho = techoFuera === ap, cambiaTecho = antesTecho !== techo;
    const techos = cambiaTecho ? techosDe(ap) : [], tmp = [];
    let rT = null, rU = null, bU = null;
    if (techos.length) {
      const b = cajaDe(techos); rT = [b.min.y - 0.2, b.max.y + 0.2];
      rU = { value: new THREE.Vector2(-1e5, techo ? rT[1] : rT[0]) }; bU = { value: 0 };
      techos.forEach(g => g.traverse(o => {
        if (!(o.isMesh || o.isLineSegments) || !o.material) return;
        const base = o.material;
        const m = o.isMesh ? base.clone() : dibujable(base.clone(), { ...base._dibUniforms, uPisoRango: rU, uPisoBanda: bU });
        if (o.isMesh) { m.uniforms.uPisoRango = rU; m.uniforms.uPisoBanda = bU; }
        m.userData = base.userData; o.material = m; tmp.push([o, base, m]);
      }));
      techoFuera = null; visibles();
    }
    const fin = () => {
      tmp.forEach(([o, base, m]) => { o.material = base; m.dispose(); });
      PISO_RANGO.value.set(-1e5, z === null ? 1e5 : z); PISO_BANDA.value = 0;
      techoFuera = techo ? ap : null;
      visibles(); pide();
    };
    animPisos = { fin };
    if (za === zb && !techos.length) { paraAnimPisos(); return; }
    const suave = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const banda = t => 2.8 * (1 - Math.max(0, (t - 0.85) / 0.15));
    anima(dur || 1300, t => {
      const e = suave(t), tt = techos.length ? Math.min(1, t * 1.6) : 0, te = suave(tt);
      if (techos.length) {   // primero se van (o al final llegan) los techos
        const a = techo ? rT[1] : rT[0], b = techo ? rT[0] : rT[1], k = techo ? te : suave(Math.max(0, t * 1.6 - 0.6));
        rU.value.y = a + (b - a) * k; bU.value = 2.2 * (1 - Math.max(0, (k - 0.85) / 0.15));
      }
      const tz = techos.length && techo ? Math.max(0, (t - 0.3) / 0.7) : techos.length ? Math.min(1, t / 0.7) : t, ez = suave(tz);
      PISO_RANGO.value.set(-1e5, za + (zb - za) * ez); PISO_BANDA.value = za === zb ? 0 : banda(tz);
    }, () => { if (animPisos && animPisos.fin === fin) { animPisos = null; fin(); } });
  }
  function verPisos(ap, i) {
    const lista = VER_PISOS[ap], paso = lista && lista[i];
    if (!paso) return { ok: false, reason: 'sin_pisos' };
    verPiso = i > 0 ? { ap, i } : null;
    if (ap === 'vivienda') visibles();   // (las ventanas se van desde que empieza el corte)
    if (resaltado) { resaltado = null; aplicaEstilo(); }
    transitaPisos(ap, i > 0 && !!paso[1], i > 0 && paso[2] !== undefined ? paso[2] : null);
    return { ok: true, use: ap, step: i, name: paso[0] };
  }
  /* Picarle a un subuso (en la ficha o en el modelo): se quitan los pisos de arriba y
     se destaca; lo demás queda tenue. [sin cubierta, corte] */
  const VISTA_SUBUSO = {
    'cul-comercio': [1, 5.9], 'cul-galeria': [1, 9.4], 'cul-social': [1, null], aro: [0, null],
    'viv-comercio': [0, 13.69],
    'com-mercado': [1, null], 'com-libre': [0, null], 'com-banos': [1, null], 'com-acuaponia': [1, 3.5], 'com-descarga': [1, 3.5]
  };
  function resaltaSubuso(ap, s) {
    if (!subusoActivo(ap)) return { ok: false, reason: 'use_not_active' };
    if (!s || (resaltado && resaltado.s === s)) {   // de nuevo el mismo: se suelta
      resaltado = null; verPiso = null; aplicaEstilo(); transitaPisos(ap, false, null);
      return { ok: true, use: ap, subuse: null };
    }
    const v = VISTA_SUBUSO[s] || [0, null];
    resaltado = { ap, s }; verPiso = null;
    aplicaEstilo(); transitaPisos(ap, !!v[0], v[1]);
    return { ok: true, use: ap, subuse: s, name: SUBUSO_NOMBRE[s] };
  }
  function subusoEn(ev) {
    if (!ev || ev.clientX === undefined) return null;
    const r = lienzo.getBoundingClientRect();
    ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(visiblesPicables(), false)
      .find(h => h.point.y <= PISO_RANGO.value.y && !(h.object.material.userData.papel || '').startsWith('vidrio'));
    const d = hit && hit.object.material.userData;
    // el aro del conjunto (su propia pieza) cuenta como el aro de arte y cultura
    if (hit && hit.object.userData.ap === 'aro' && subusoActivo('cultura')) return { ap: 'cultura', s: 'aro' };
    return d && d.subuso && subusoActivo(d.subAp) ? { ap: d.subAp, s: d.subuso } : null;
  }
  function subusosLeyenda(ap) {
    const vistos = new Set();
    raizG.traverse(o => { const d = o.isMesh && o.material && o.material.userData; if (d && d.subuso && d.subAp === ap) vistos.add(d.subuso); });
    const r = Object.keys(SUBUSO_COLOR).filter(k => vistos.has(k)).map(k => ({ id: k, nombre: SUBUSO_NOMBRE[k], color: SUBUSO_COLOR[k][0], activo: !!resaltado && resaltado.s === k }));
    if (ap === 'vivienda' && r.length) r.unshift({ id: 'vivienda', nombre: 'Vivienda', color: PROGRAMA.vivienda });   // (lo demás no se reparte)
    return r;
  }
  function limpiaCorteUso() {
    paraAnimPisos();
    if (resaltado) { resaltado = null; aplicaEstilo(); }
    techoFuera = null; verPiso = null; PISO_BANDA.value = 0;
    PISO_RANGO.value.set(-1e5, 1e5);
    DETALLE_MIN.value.set(-1e5, -1e5);
    DETALLE_MAX.value.set(1e5, 1e5);
  }
  function pisosUso(ap) { return BIM && PISOS_USO[ap] ? PISOS_USO[ap].map((r, i) => ({ id: i + 1, z0: r[0], z1: r[1] })) : []; }
  let explosionUso = null;
  function limpiaExplosionUso() {
    if (!explosionUso) return;
    explosionUso.raices.forEach(g => {
      g.traverse(o => { if ((o.isMesh || o.isLineSegments) && o.material) o.material.dispose(); });
      raizG.remove(g);
    });
    if (aisl) aisl.grupos = explosionUso.original;
    explosionUso = null;
  }
  function separaPisosUso(ap, progreso) {
    if (!aisl || aisl.ap !== ap || !PISOS_USO[ap]) return { ok: false, reason: 'use_not_isolated' };
    if (!Number.isFinite(progreso) || progreso < 0 || progreso > 1) return { ok: false, reason: 'invalid_progress' };
    if (!BIM) return { ok: false, reason: 'bim_unavailable' };
    if (!explosionUso && progreso > 0) {
      const original = new Set(aisl.grupos), raices = [];
      PISOS_USO[ap].forEach((r, i) => {
        const raiz = new THREE.Group(); raiz.name = 'piso-' + ap + '-' + (i + 1);
        const materiales = [];
        original.forEach(g => {
          const copia = g.clone(true);
          copia.traverse(o => {
            if (o.isMesh && o.material?.uniforms) {
              o.material = o.material.clone();
              o.material.uniforms.uPisoRango = { value: new THREE.Vector2(r[0], r[1]) };
              materiales.push(o.material.uniforms.uPisoRango);
            } else if (o.isLineSegments && o.material) {
              const base = o.material;
              const pisoUniform = { value: new THREE.Vector2(r[0], r[1]) };
              o.material = dibujable(base.clone(), { ...base._dibUniforms,
                uPisoRango: pisoUniform });
              materiales.push(pisoUniform);
            }
          });
          raiz.add(copia);
        });
        raiz.userData.materialesPiso = materiales;
        raizG.add(raiz); raices.push(raiz);
      });
      explosionUso = { original, raices };
      aisl.grupos = new Set(raices);
      visibles();
    }
    if (explosionUso) {
      explosionUso.raices.forEach((g, i) => {
        const offset = i * 14 * progreso, r = PISOS_USO[ap][i];
        g.position.y = offset;
        g.userData.materialesPiso.forEach(u => u.value.set(r[0] + offset, r[1] + offset));
      });
      if (progreso === 0) { limpiaExplosionUso(); visibles(); }
    }
    aisl.caja = cajaAislado(); vuelaA(700); pide();
    return { ok: true, progress: progreso, floors: pisosUso(ap) };
  }
  function aislaPisoUso(ap, numero) {
    if (!aisl || aisl.ap !== ap || !PISOS_USO[ap]) return { ok: false, reason: 'use_not_isolated' };
    const rango = PISOS_USO[ap][numero - 1];
    if (!BIM || !rango) return { ok: false, reason: 'floor_unavailable', floors: pisosUso(ap) };
    limpiaExplosionUso();
    limpiaCorteUso();
    PISO_RANGO.value.set(rango[0], rango[1]);
    visibles();
    aisl.caja = cajaAislado();
    aisl.caja[4] = rango[0]; aisl.caja[5] = rango[1];
    vuelaA(850); pide();
    return { ok: true, use: ap, floor: numero, elevation: rango.slice() };
  }
  function zonasProvisionales(ap, numero) {
    const rango = PISOS_USO[ap]?.[numero - 1];
    if (!rango || !gBIM[ap]) return [];
    const celdas = new Map(), paso = 12;
    function cuenta(categoria) { gBIM[ap].filter(g => g.name.includes('-' + categoria + '-')).forEach(g => g.traverse(o => {
      if (!o.isMesh || !o.geometry?.attributes?.position) return;
      const a = o.geometry.attributes.position.array;
      for (let i = 0; i < a.length; i += 9) {
        const y = (a[i + 1] + a[i + 4] + a[i + 7]) / 3;
        if (y < rango[0] || y > rango[1]) continue;
        const x = (a[i] + a[i + 3] + a[i + 6]) / 3;
        const z = (a[i + 2] + a[i + 5] + a[i + 8]) / 3;
        const ix = Math.floor(x / paso), iz = Math.floor(z / paso), key = ix + ',' + iz;
        celdas.set(key, (celdas.get(key) || 0) + 1);
      }
    })); }
    cuenta('curtainPanels');
    if (!celdas.size) cuenta('walls');
    const elegidas = [];
    [...celdas].sort((a, b) => b[1] - a[1]).forEach(([key, n]) => {
      if (elegidas.length >= 3 || n < 10) return;
      const [ix, iz] = key.split(',').map(Number);
      if (elegidas.some(e => Math.abs(e.ix - ix) < 2 && Math.abs(e.iz - iz) < 2)) return;
      elegidas.push({ id: 'zona-' + (elegidas.length + 1), label: (ap === 'comercio' ? 'Módulo ' : 'Local ') +
        String.fromCharCode(65 + elegidas.length) + ' · provisional', ix, iz, count: n });
    });
    return elegidas;
  }
  function aislaZonaProvisional(ap, numero, id) {
    if (!aisl || aisl.ap !== ap || PISO_RANGO.value.x < -1e4) return { ok: false, reason: 'floor_not_isolated' };
    const zona = zonasProvisionales(ap, numero).find(z => z.id === id);
    if (!zona) return { ok: false, reason: 'zone_unavailable' };
    // Ventana amplia alrededor de una fachada real: el recorte es provisional,
    // no representa límites oficiales del módulo o local.
    const x0 = zona.ix * 12 - 9, x1 = x0 + 30, z0 = zona.iz * 12 - 9, z1 = z0 + 30;
    DETALLE_MIN.value.set(x0, z0); DETALLE_MAX.value.set(x1, z1);
    aisl.caja = [x0 + CEN[0], x1 + CEN[0], CEN[1] - z1, CEN[1] - z0, PISO_RANGO.value.x, PISO_RANGO.value.y];
    vuelaA(850); pide();
    return { ok: true, use: ap, floor: numero, id, label: zona.label, provisional: true };
  }

  /* ===== 10. Sol: la bóveda ===== */
  const gSol = new THREE.Group(); gSol.visible = false; escena.add(gSol);
  const HOY = new Date(), DIA_HOY = G.diaDelAno(HOY);
  const DIAS = { verano: G.diaDelAno(new Date(HOY.getFullYear(), 5, 21)), equinoccio: G.diaDelAno(new Date(HOY.getFullYear(), 2, 20)), invierno: G.diaDelAno(new Date(HOY.getFullYear(), 11, 21)) };
  const cg = Math.cos(GIRO), sg = Math.sin(GIRO);
  function enCielo(alt, az, r) {
    const ca = Math.cos(alt * RAD), E = ca * Math.sin(az * RAD), N = ca * Math.cos(az * RAD);
    return W(CEN[0] + r * (E * cg - N * sg), CEN[1] + r * (E * sg + N * cg), r * Math.sin(alt * RAD));
  }
  function recorrido(dia, paso) { const r = []; for (let h = 4; h <= 21; h += paso) { const q = G.solEn(dia, h); if (q.alt > 0) r.push([h, enCielo(q.alt, q.az, R_SOL)]); } return r; }
  const HOY_P = recorrido(DIA_HOY, 1 / 30), rotSol = [];
  {
    const hz = new Lineas(), ar = new Lineas(), hr = new Lineas(), hoy = new Lineas();
    hz.poli(Array.from({ length: 97 }, (_, i) => enCielo(0, i / 96 * 360, R_SOL)));
    [0, 90, 180, 270].forEach(a => hz.seg(enCielo(0, a, R_SOL - 6), enCielo(0, a, R_SOL + 6)));
    const arcos = {};
    Object.keys(DIAS).forEach(n => { arcos[n] = recorrido(DIAS[n], 1 / 12).map(q => q[1]); ar.poli(arcos[n]); });
    for (let h = 6; h <= 18; h++) hr.poli(Object.keys(DIAS).map(n => { const q = G.solEn(DIAS[n], h); return q.alt > 0 ? enCielo(q.alt, q.az, R_SOL) : null; }).filter(Boolean));
    hoy.poli(HOY_P.map(q => q[1]));
    ponLineas(gSol, hz, 'sol-horizonte', 0xffffff);
    ponLineas(gSol, ar, 'sol-arco', 0xffffff, '#ffcf6b');
    ponLineas(gSol, hr, 'sol-hora', 0x888888);
    ponLineas(gSol, hoy, 'sol-hoy', 0xffffff, '#ffcf6b');
    // ventana solar: el velo entre los solsticios
    // una banda: los dos arcos remuestreados al mismo número de puntos
    const remuestrea = (a, n) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n * (a.length - 1), k = Math.min(a.length - 2, Math.floor(t)), f = t - k;
      return [0, 1, 2].map(j => a[k][j] + (a[k + 1][j] - a[k][j]) * f); });
    const v = remuestrea(arcos.verano, 80), w = remuestrea(arcos.invierno, 80), vm = new Malla();
    for (let i = 0; i < 80; i++) vm.quad(v[i], v[i + 1], w[i + 1], w[i]);
    const velo = new THREE.Mesh(vm.geo(), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.035, side: THREE.DoubleSide, depthWrite: false }));
    velo.userData.velo = true; gSol.add(velo);
    // rótulos
    [['N', 0], ['E', 90], ['S', 180], ['O', 270]].forEach(r => rotSol.push({ t: r[0], p: enCielo(0, r[1], R_SOL + 16), c: 'ad-3d-rot ad-3d-rot--rumbo' }));
    for (let h = 6; h <= 18; h += 2) { const q = G.solEn(DIAS.invierno, h); if (q.alt > 2) rotSol.push({ t: h + ' h', p: enCielo(q.alt - 3, q.az, R_SOL), c: 'ad-3d-rot' }); }
    [['21 jun', DIAS.verano], ['21 dic', DIAS.invierno]].forEach(r => { const q = G.solEn(r[1], 12); rotSol.push({ t: r[0], p: enCielo(q.alt + 4, q.az, R_SOL), c: 'ad-3d-rot' }); });
  }
  const discoTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.arc(32, 32, 30, 0, 7); x.fill();
    x.strokeStyle = 'rgba(255,255,255,.4)'; x.lineWidth = 1.5; x.stroke();
    x.fillStyle = '#fff'; x.beginPath(); x.arc(32, 32, 14, 0, 7); x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const sol = new THREE.Sprite(new THREE.SpriteMaterial({ map: discoTex, transparent: true, depthWrite: false, sizeAttenuation: false }));
  sol.scale.set(0.05, 0.05, 1); gSol.add(sol);
  const horaSol = { t: '', p: [0, 0, 0], c: 'ad-3d-rot ad-3d-rot--hoy' }; rotSol.push(horaSol);
  rotSol.forEach(r => { r.el = document.createElement('span'); r.el.className = r.c; r.el.textContent = r.t; capaRot.appendChild(r.el); });

  /* ===== Flechas de diagrama (de la lámina de flechas de Gabriel) =====
     doble: cinta de contorno blanco y relleno negro, con punta abierta (la
     cuarta); punteada: trazos gruesos y punta llena (la primera).
     pts: [u, v, z]; puntas: [al final, al inicio]. */
  function suaviza(p, n) {   // Chaikin, sin mover las puntas
    for (let k = 0; k < n; k++) {
      const q = [p[0]];
      for (let i = 0; i < p.length - 1; i++) {
        const a = p[i], b = p[i + 1];
        q.push(a.map((x, j) => x * 0.75 + b[j] * 0.25), a.map((x, j) => x * 0.25 + b[j] * 0.75));
      }
      q.push(p[p.length - 1]); p = q;
    }
    return p;
  }
  // recorta la polilínea a [d0, L - d1] (deja sitio a las puntas)
  function recorta(p, d0, d1) {
    const acc = [0];
    for (let i = 1; i < p.length; i++) acc.push(acc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const L = acc[acc.length - 1];
    const en = s => { let i = 1; while (i < p.length - 1 && acc[i] < s) i++; const f = (s - acc[i - 1]) / ((acc[i] - acc[i - 1]) || 1); return p[i - 1].map((x, j) => x + (p[i][j] - x) * f); };
    const r = [en(d0)];
    p.forEach((q, i) => { if (acc[i] > d0 && acc[i] < L - d1) r.push(q); });
    r.push(en(L - d1));
    return r;
  }
  function normales(p) {   // normal (a la izquierda) por vértice, promediada
    return p.map((q, i) => {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv) || 1;
      return [-dv / L, du / L];
    });
  }
  function punta(p, alFinal) {   // [la punta, dirección hacia ella]
    const n = p.length, a = alFinal ? p[n - 1] : p[0];
    let b = null;
    for (let i = 1; i < n && !b; i++) { const q = alFinal ? p[n - 1 - i] : p[i]; if (Math.hypot(q[0] - a[0], q[1] - a[1]) > 1.5) b = q; }
    b = b || (alFinal ? p[0] : p[n - 1]);
    const du = a[0] - b[0], dv = a[1] - b[1], L = Math.hypot(du, dv) || 1;
    return [a, du / L, dv / L];
  }
  function flechaDoble(m, l, pts, o) {
    const w = o.ancho / 2, wp = o.ancho * 1.35, lp = o.ancho * 2.1, z = q => q[2] + 0.02;
    let p = suaviza(pts, 3);
    const pf = o.puntas[0] ? punta(p, true) : null, pi = o.puntas[1] ? punta(p, false) : null;
    p = recorta(p, pi ? lp : 0, pf ? lp : 0);
    const nr = normales(p);
    const iz = p.map((q, i) => [q[0] + nr[i][0] * w, q[1] + nr[i][1] * w, z(q)]), de = p.map((q, i) => [q[0] - nr[i][0] * w, q[1] - nr[i][1] * w, z(q)]);
    for (let i = 1; i < p.length; i++) m.quad(W(...de[i - 1]), W(...de[i]), W(...iz[i]), W(...iz[i - 1]));
    l.poli(iz.map(q => W(...q))); l.poli(de.map(q => W(...q)));
    // puntas abiertas (contorno) con relleno; la cinta entra por la base
    [[pf, iz.length - 1], [pi, 0]].forEach(([t, k]) => {
      if (!t) { l.seg(W(...iz[k]), W(...de[k])); return; }
      const [a, du, dv] = t, b = p[k], nu = -dv, nv = du, zz = z(b);
      const L1 = [b[0] + nu * wp, b[1] + nv * wp, zz], R1 = [b[0] - nu * wp, b[1] - nv * wp, zz], T = [a[0], a[1], zz];
      m.tri(W(...R1), W(...T), W(...L1));
      const lI = Math.hypot(iz[k][0] - L1[0], iz[k][1] - L1[1]) < Math.hypot(iz[k][0] - R1[0], iz[k][1] - R1[1]);
      const aI = lI ? L1 : R1, aD = lI ? R1 : L1;
      l.seg(W(...iz[k]), W(...aI)); l.seg(W(...aI), W(...T)); l.seg(W(...T), W(...aD)); l.seg(W(...aD), W(...de[k]));
    });
  }
  function flechaPunteada(m, pts, o) {
    const w = o.ancho / 2, wp = o.ancho * 1.5, lp = o.ancho * 2.4, tr = o.ancho * 1.6, hueco = o.ancho * 0.9;
    let p = suaviza(pts, 3);
    const pf = punta(p, true);
    p = recorta(p, 0, lp);
    const nr = normales(p), lado = (q, n, s) => W(q[0] + n[0] * w * s, q[1] + n[1] * w * s, q[2] + 0.02);
    // trazos de tr, huecos de hueco
    let d = 0, lleno = true, ini = 0;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i];
      if (lleno) m.quad(lado(a, nr[i - 1], 1), lado(b, nr[i], 1), lado(b, nr[i], -1), lado(a, nr[i - 1], -1));
      d += Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (d - ini > (lleno ? tr : hueco)) { lleno = !lleno; ini = d; }
    }
    const [a, du, dv] = pf, b = p[p.length - 1], nu = -dv, nv = du, zz = b[2] + 0.02;
    m.tri(W(b[0] - nu * wp, b[1] - nv * wp, zz), W(a[0], a[1], zz), W(b[0] + nu * wp, b[1] + nv * wp, zz));
  }

  /* ===== 11. Personas =====
     (2026-11-30) Figuras humanas 3D low-poly a escala real, estilo CAD (atlampa-personas.js: una geometría fusionada por
     tipología, caminata y recorrido en el shader). Las rutas salen de la retícula de navegación de la simulación de
     circulación (atlampa-personas-datos.js, por herramientas/prepara-personas.py): entran por los accesos y las puertas, esquivan
     columnas, núcleos, laguna, muros, el mobiliario del mercado y las jardineras, y suben por los núcleos (escalera o elevador: sólo se ven si el núcleo se muestra).
     LOD: escala real y fundido por G.lodK('personas'): desde la vista general del predio ya no se ven. */
  const gPers = new THREE.Group(); gPers.visible = false; escena.add(gPers);
  const RUTAS_PEAT = [];   // las circulaciones peatonales de la lámina (sólo las flechas; la gente va por la retícula)
  let flotaP = null, flotaP2 = null, tP2 = 0, t0P2 = 0;   // (flotaP2: la gente del aro y los interiores, ver armaPersonasExtra)
  {
    const img = (r, x, y) => [PB.u0 + (x - r[0]) / (r[2] - r[0]) * (PB.u1 - PB.u0), PB.v1 - (y - r[1]) / (r[3] - r[1]) * (PB.v1 - PB.v0)];
    const dentro = q => [Math.max(GU.o + 0.6, Math.min(GU.e - 0.6, q[0])), Math.max(GU.s + 0.6, Math.min(GU.n - 0.6, q[1]))];
    const R3 = [543, 121, 677, 322];
    [[[527, 140], [548, 138], [575, 140], [600, 150], [622, 165], [640, 185], [658, 205], [678, 216], [702, 219]],
      [[625, 106], [624, 130], [622, 160], [616, 200], [612, 230], [610, 255], [600, 280], [580, 295], [560, 308], [552, 330], [551, 355]],
      [[556, 210], [575, 205], [592, 190], [605, 170], [620, 160], [632, 158]]].forEach(p => RUTAS_PEAT.push(p.map(q => dentro(img(R3, q[0], q[1])))));
    if (PERSONAS_MOD && PERSONAS_DAT) {
      // (2026-12-01, Diego: «pon las personas también en el aro y en los interiores, pero tampoco te excedas… mejor
      // distribuye las que ya están y agrega pocas»): unas 100 menos caminando en planta baja; las del aro y los interiores
      // van en una segunda flota (ver armaPersonasExtra)
      const pob = PERSONAS_MOD.poblacion(PERSONAS_DAT, W, G.aleatorio(77), null, { escala: { comprador: 0.65, cultura: 0.7, industria: 0.7, ninos: 0.65, paseo: 0.65, lamina: 0.6 }, quietas: 16 });
      flotaP = PERSONAS_MOD.flota(pob.rutas, pob.personas, { padre: gPers, corte: { pos: CORTE_POS, act: CORTE_ACT, dir: CORTE_DIR } });
      estiloPers = () => {
        const clay = estilo === ESTILOS.clay, k = (conEsquema || tenueCirc) ? TENUE_ESQ : 1;
        [flotaP, flotaP2].forEach(f => {
          if (!f) return;
          if (clay) f.estilo('#ebe8e1', '#a9acaa', '#3c4144'); else f.estilo('#000000', '#000000', '#' + new THREE.Color(1, 1, 1).multiplyScalar(0.72 * k).getHexString());
        });
      };
      estiloPers();
    }
  }
  // el flujo de personas de la lámina: flechas dobles (cinta y punta abierta) en
  // los dos sentidos; la tercera es un ramal: sólo la punta de afuera
  {
    const m = new Malla(), l = new Lineas();
    RUTAS_PEAT.forEach((r, k) => flechaDoble(m, l, (k === 2 ? r.slice().reverse() : r).map(q => [q[0], q[1], 0.3]), { ancho: 2.2, puntas: [true, k !== 2] }));
    const fl = new THREE.Mesh(m.geo(), new THREE.MeshBasicMaterial({ color: 0x000000, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    fl.name = 'personas-flechas'; gPers.add(fl);   // (el render las quita: es diagrama)
    gPers.add(new THREE.LineSegments(l.geo(), new THREE.LineBasicMaterial({ color: 0xffffff })));
  }
  // ¿se están mostrando los núcleos / elevadores por donde suben? (si no, la persona que los usa se funde al entrar)
  // (en el render no: los núcleos de las rutas, B1 a B8, son los del modelo anterior y no los del Revit; la gente que sube
  // por ellos se veía volando junto a la fachada sur del edificio norte. Ahí se funde al entrar)
  const nucleosVisibles = () => !(window.AtlampaVista && window.AtlampaVista.renderActivo && window.AtlampaVista.renderActivo()) && ((capas.modulos && !ocultos.has('vivienda')) || gEst.visible);
  // (2026-12-10) la guía de entrada sigue a una persona: una que camina en planta baja, con una ruta larga, cerca del centro;
  // devuelve () => [x, y, z] en el mundo (la misma cuenta que el sombreador), o null
  function personaGuia() {
    if (!flotaP || !flotaP.ubica) return null;
    const i = flotaP.elige(q => q[1] < 1.5 && Math.hypot(q[0], q[2]) < 70);
    return i < 0 ? null : () => flotaP.ubica(i);
  }
  function camina(ms) {
    if (!capas.personas || !flotaP) return;
    ultimoPers = ms;
    if (!flotaP2 && ms - tP2 > 1500) {
      tP2 = ms;
      try { armaPersonasExtra(ms); } catch (e) { tP2 = Infinity; console.warn('Sin personas en el aro ni en los interiores:', e); }
    }
    const dEq = PERSONAS_MOD.distEq(base.h), lod = d => G.lodK('personas', d);
    const a = flotaP.actualiza(ms, dEq, conEsquema ? 0.5 : 1, nucleosVisibles(), lod), b = flotaP2 && flotaP2.actualiza(ms, dEq, conEsquema ? 0.5 : 1, nucleosVisibles(), lod);
    if (a || b) pide();
  }
  /* La gente del aro y de los interiores (2026-12-01), cuando ya cargó el Revit. Una retícula de 0.5 m con los pisos (la
     cara de arriba de las losas de Revit y del aro) y lo que estorba (muros, cancelería, columnas, barandales, escaleras,
     mobiliario: su huella en planta, con su altura). Aro: tres carriles (como en la historia) donde hay losa, uno por
     cada 40 m. Interiores (arte y cultura, la industria y el piso de arriba del comercio): paseos cortos, de 3 a 12 m,
     que no se acercan a menos de 0.5 m de un borde ni cruzan lo que estorba; una persona por paseo (3 de cada 10, de pie). */
  function armaPersonasExtra(ms) {
    if (!t0P2) t0P2 = ms;
    const C = 0.5, K = (x, z) => (Math.floor(x / C) + 50000) * 100000 + (Math.floor(z / C) + 50000);
    const PISO = new Map(), ARO = new Map(), MURO = new Map(), TECHO = new Map(), progs = new Set(), pisos = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), n = new THREE.Vector3();
    const mete = (M, k, v) => { const L = M.get(k); if (L) L.push(v); else M.set(k, [v]); };
    const lista = [];
    escena.updateMatrixWorld();
    escena.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || !o.geometry || !o.geometry.attributes.position || o.userData.persona) return;
      let rv = null, enAro = false;
      for (let p = o; p && p !== escena; p = p.parent) { if (!rv && p.name && /^revit-/.test(p.name)) rv = p.name; if (p.name === 'aro') enAro = true; }
      const m0 = o.userData.rMat || o.material, papel = m0 && m0.userData ? m0.userData.papel : '';
      let tipo = null, prog = null;
      if (rv) {
        const q = rv.split('-'); prog = q[1];
        if (!['cultura', 'industria', 'comercio', 'vivienda'].includes(prog)) return;
        progs.add(prog);
        if (q[2] === 'floors') tipo = /-aro$/.test(rv) ? 'aro' : 'piso';
        else if (/^(roofs|ceilings)/.test(q[2])) tipo = 'techo';
        else if (!/^doors/.test(q[2])) tipo = 'muro';
      } else if (enAro && papel === 'aro') tipo = 'aro';
      if (tipo) lista.push([o, tipo, prog]);
    });
    // (sin el Revit de los cuatro usos, se vuelve a intentar; a los 20 s, con lo que haya)
    if ((progs.size < 4 && ms - t0P2 < 20000) || !progs.size) return;
    lista.forEach(([o, tipo, prog]) => {
      const geo = o.userData.rGeo || o.geometry;   // (la geometría del visor, aunque el render la haya cambiado)
      const P = geo.attributes.position, I = geo.index, nt = (I ? I.count : P.count) / 3;
      for (let t = 0; t < nt; t++) {
        a.fromBufferAttribute(P, I ? I.getX(t * 3) : t * 3).applyMatrix4(o.matrixWorld);
        b.fromBufferAttribute(P, I ? I.getX(t * 3 + 1) : t * 3 + 1).applyMatrix4(o.matrixWorld);
        c.fromBufferAttribute(P, I ? I.getX(t * 3 + 2) : t * 3 + 2).applyMatrix4(o.matrixWorld);
        n.crossVectors(e1.subVectors(b, a), e2.subVectors(c, a)); const A2 = n.length(); if (A2 < 1e-6) continue; n.multiplyScalar(1 / A2);
        if (tipo === 'muro') {   // su huella: en planta, cada 0.25 m, con la altura del triángulo
          if (Math.abs(n.y) > 0.5) continue;
          const y0 = Math.min(a.y, b.y, c.y), y1 = Math.max(a.y, b.y, c.y);
          // (un triángulo vertical cae en planta sobre una sola línea: basta su arista más larga vista desde arriba)
          let p = a, q = b, L = Math.hypot(b.x - a.x, b.z - a.z);
          for (const [p2, q2] of [[b, c], [c, a]]) { const L2 = Math.hypot(q2.x - p2.x, q2.z - p2.z); if (L2 > L) { p = p2; q = q2; L = L2; } }
          const m = Math.max(1, Math.ceil(L / 0.25));
          for (let s = 0; s <= m; s++) mete(MURO, K(p.x + (q.x - p.x) * s / m, p.z + (q.z - p.z) * s / m), [y0, y1]);
          continue;
        }
        if (tipo === 'techo' ? Math.abs(n.y) < 0.3 : n.y < 0.9) continue;   // de las losas, sólo la cara de arriba
        const y = (a.y + b.y + c.y) / 3, M = tipo === 'aro' ? ARO : tipo === 'techo' ? TECHO : PISO;
        const x0 = Math.floor(Math.min(a.x, b.x, c.x) / C), x1 = Math.floor(Math.max(a.x, b.x, c.x) / C), z0 = Math.floor(Math.min(a.z, b.z, c.z) / C), z1 = Math.floor(Math.max(a.z, b.z, c.z) / C);
        const d = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z); if (Math.abs(d) < 1e-9) continue;
        for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
          const px = (i + 0.5) * C, pz = (j + 0.5) * C, u = ((px - a.x) * (c.z - a.z) - (c.x - a.x) * (pz - a.z)) / d, v = ((b.x - a.x) * (pz - a.z) - (px - a.x) * (b.z - a.z)) / d;
          if (u >= -0.02 && v >= -0.02 && u + v <= 1.02) mete(M, K(px, pz), y);
        }
        if (tipo === 'piso' && !(prog === 'comercio' && y < 1.5)) pisos.push({ a: a.clone(), b: b.clone(), c: c.clone(), area: A2 / 2, prog });   // (la planta baja del mercado ya tiene su gente)
      }
    });
    const libre = (M, x, z, y0) => {
      const L = M.get(K(x, z)); if (!L) return null;
      let y = null; for (const v of L) if (Math.abs(v - y0) < 0.3) { y = v; break; }
      if (y == null) return null;
      const B = MURO.get(K(x, z)); if (B) for (const r of B) if (r[0] < y + 1.9 && r[1] > y + 0.2) return null;
      return y;
    };
    // ¿bajo techo? (la cubierta o la losa de arriba; en el comercio y la industria, para no pasearse por las azoteas)
    const cubierto = (x, z, y) => [TECHO, PISO].some(M => (M.get(K(x, z)) || []).some(v => v > y + 2.2 && v < y + 25));
    const holgado = (M, x, z, y0) => { const y = libre(M, x, z, y0); return y != null && libre(M, x + C, z, y) != null && libre(M, x - C, z, y) != null && libre(M, x, z + C, y) != null && libre(M, x, z - C, y) != null ? y : null; };
    const az = G.aleatorio(91), rutas = [], personas = [];
    // el aro: tres carriles donde hay losa (tramos de 10 m o más)
    const A = G.ANILLO;
    if (A && ARO.size) [A.ri + 1.4, (A.ri + A.re) / 2, A.re - 1.4].forEach(r => {
      const N = Math.ceil(2 * Math.PI * r), tramo = [];
      const cierra = () => {
        if (tramo.length >= 11) {
          const L = tramo.length - 1, i = rutas.length; rutas.push({ pts: tramo.slice(), p: 'paseo' });
          for (let k = 0, nk = Math.max(1, Math.round(L / 40)); k < nk; k++) { const q = PERSONAS_MOD.persona(az, i, L, 'paseo', (az() - 0.5) * 1.2); q.vel *= 0.9; personas.push(q); }
        }
        tramo.length = 0;
      };
      for (let k = 0; k <= N; k++) {
        const th = k / N * Math.PI * 2, w = W(A.u + r * Math.cos(th), A.v + r * Math.sin(th), A.z), y = libre(ARO, w[0], w[2], w[1]);
        if (y == null) cierra(); else tramo.push([w[0], y + 0.02, w[2], 1]);
      }
      cierra();
    });
    // los interiores: paseos cortos (por uso, para que no se los lleve todos el que tiene más piso)
    const META = { cultura: 18, industria: 12, comercio: 8 };
    Object.keys(META).forEach(pr => {
      const T = pisos.filter(t => t.prog === pr); if (!T.length) return;
      let tot = 0; const acc = T.map(t => (tot += t.area));
      const bajoTecho = pr !== 'cultura';
      for (let hechos = 0, intentos = 0; hechos < META[pr] && intentos < META[pr] * 80; intentos++) {
        const x = az() * tot; let lo = 0, hi = acc.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (acc[m] < x) lo = m + 1; else hi = m; }
        const t = T[lo]; let u = az(), v = az(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        let px = t.a.x + (t.b.x - t.a.x) * u + (t.c.x - t.a.x) * v, pz = t.a.z + (t.b.z - t.a.z) * u + (t.c.z - t.a.z) * v, py = holgado(PISO, px, pz, t.a.y);
        if (py == null || (bajoTecho && !cubierto(px, pz, py))) continue;
        const pts = [[px, py, pz, 1]], Lmax = 3 + az() * 9; let th = az() * Math.PI * 2, L = 0, gira = false;
        while (L < Lmax) {
          if (!gira && L >= Lmax / 2) { th += (az() - 0.5) * 2; gira = true; }   // (una vuelta a la mitad)
          // sigue el espacio libre: si topa, gira un poco (los pisos de arte y cultura son franjas curvas con barandal)
          let paso = null;
          for (const dt of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
            const t2 = th + dt, nx = px + Math.cos(t2) * 0.5, nz = pz + Math.sin(t2) * 0.5, ny = holgado(PISO, nx, nz, py);
            if (ny != null && (!bajoTecho || cubierto(nx, nz, ny))) { paso = [nx, nz, ny, t2]; break; }
          }
          if (!paso) break;
          [px, pz, py, th] = paso; L += 0.5; pts.push([px, py, pz, 1]);
        }
        if (L < 2.5) continue;
        const i = rutas.length; rutas.push({ pts, p: pr === 'comercio' ? 'comprador' : pr });
        const q = PERSONAS_MOD.persona(az, i, L, pr === 'comercio' ? 'comprador' : pr === 'industria' ? 'industria' : 'cultura', 0);
        if (az() < 0.3) { q.vel = 0; q.s0 = az() * L; } else q.vel *= 0.75;   // (adentro se camina más despacio)
        personas.push(q); hechos++;
      }
    });
    // vivienda (2026-12-01, Diego: «que las personas estén en todos lados, para que se vea vivo… dentro de las habitaciones
    // de vivienda, en las terrazas»; luego «no pongas personas en las azoteas, solo en las terrazas»): adentro de los
    // departamentos, paseos de 1 a 4 m (la mitad, de pie); en las terrazas (techadas, con el vacío a menos de 2 m sin un
    // muro de por medio), de 0.5 a 3 m, casi todas de pie. En lo que da al cielo (las azoteas), nadie
    const aire = (x, z, y) => {   // ¿se llega al vacío (sin losa) en menos de 2 m, sin cruzar un muro?
      for (const [dx, dz] of [[C, 0], [-C, 0], [0, C], [0, -C]]) for (let s = 1; s <= 4; s++) {
        const px = x + dx * s, pz = z + dz * s, B = MURO.get(K(px, pz));
        if (B && B.some(r => r[0] < y + 1.9 && r[1] > y + 0.2)) break;
        if (!(PISO.get(K(px, pz)) || []).some(v => Math.abs(v - y) < 0.3)) return true;
      }
      return false;
    };
    // (las terrazas escalonadas dan al cielo pero están frente a un cuarto: a menos de 3 m, sobre la misma losa, un muro
    // que sube desde su piso; las azoteas de hasta arriba no: ahí nadie)
    const frente = (x, z, y) => {
      for (const [dx, dz] of [[C, 0], [-C, 0], [0, C], [0, -C]]) for (let s = 1; s <= 6; s++) {
        const px = x + dx * s, pz = z + dz * s, B = MURO.get(K(px, pz));
        if (B && B.some(r => Math.abs(r[0] - y) < 0.4 && r[1] > y + 1.5)) return true;
        if (!(PISO.get(K(px, pz)) || []).some(v => Math.abs(v - y) < 0.3)) break;
      }
      return false;
    };
    const lugar = (x, z, y) => cubierto(x, z, y) ? (aire(x, z, y) ? 'terraza' : 'adentro') : frente(x, z, y) ? 'terraza' : null;
    const TV = pisos.filter(t => t.prog === 'vivienda');
    if (TV.length) {
      let tot = 0; const acc = TV.map(t => (tot += t.area));
      [['adentro', 110, 1, 3, 0.5], ['terraza', 60, 0.5, 2.5, 0.7]].forEach(([donde, meta, L0, dL, quietas]) => {
        for (let hechos = 0, intentos = 0; hechos < meta && intentos < meta * 120; intentos++) {
          const x = az() * tot; let lo = 0, hi = acc.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (acc[m] < x) lo = m + 1; else hi = m; }
          const t = TV[lo]; let u = az(), v = az(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
          let px = t.a.x + (t.b.x - t.a.x) * u + (t.c.x - t.a.x) * v, pz = t.a.z + (t.b.z - t.a.z) * u + (t.c.z - t.a.z) * v, py = holgado(PISO, px, pz, t.a.y);
          if (py == null || lugar(px, pz, py) !== donde) continue;
          const pts = [[px, py, pz, 1]], Lmax = L0 + az() * dL; let th = az() * Math.PI * 2, L = 0;
          while (L < Lmax) {
            let paso = null;
            for (const dt of [0, 0.5, -0.5, 1.1, -1.1, 1.7, -1.7]) {
              const t2 = th + dt, nx = px + Math.cos(t2) * 0.5, nz = pz + Math.sin(t2) * 0.5, ny = holgado(PISO, nx, nz, py);
              if (ny != null && lugar(nx, nz, ny) === donde) { paso = [nx, nz, ny, t2]; break; }
            }
            if (!paso) break;
            [px, pz, py, th] = paso; L += 0.5; pts.push([px, py, pz, 1]);
          }
          if (pts.length < 2) continue;
          const i = rutas.length; rutas.push({ pts, p: 'paseo' });
          const q = PERSONAS_MOD.persona(az, i, L, 'quieta', 0);   // (sin bicis, carriolas ni sillas: es su casa)
          if (az() < quietas) { q.vel = 0; q.s0 = az() * L; } else q.vel *= 0.6;
          personas.push(q); hechos++;
        }
      });
    }
    if (!rutas.length) return;
    flotaP2 = PERSONAS_MOD.flota(rutas, personas, { padre: gPers, corte: { pos: CORTE_POS, act: CORTE_ACT, dir: CORTE_DIR } });
    if (estiloPers) estiloPers();
  }

  /* ===== 12. Accesos (lámina): peatonales en rojo, vehiculares en azul =====
     Un triángulo sobre la banqueta, apuntando hacia adentro del predio. */
  const gAcc = new THREE.Group(); gAcc.visible = false; escena.add(gAcc);
  const gEstAcc = new THREE.Group(); gEstAcc.visible = false; escena.add(gEstAcc);
  {
    const img = (r, x, y) => [PB.u0 + (x - r[0]) / (r[2] - r[0]) * (PB.u1 - PB.u0), PB.v1 - (y - r[1]) / (r[3] - r[1]) * (PB.v1 - PB.v0)];
    // [x, y de la lámina, hacia adentro (du, dv)]
    const peat = [[150, 99, 0, -1], [229, 155, -1, 0], [229, 215, -1, 0], [50, 220, 1, 0], [106, 328, 0, 1]].map(a => [img([76, 115, 210, 316], a[0], a[1]), a[2], a[3]]);
    // vehiculares: la lámina corregida (marco x 26–160, y 76–277): norte, oriente (junto a la esquina sur) y sur
    const veh = [[49, 60, 0, -1], [168, 261, -1, 0], [84, 291, 0, 1]].map(a => [img([26, 76, 160, 277], a[0], a[1]), a[2], a[3]]);
    function flechas(lista, color) {
      const m = new Malla(), l = new Lineas(), z0 = 0.3, z1 = 0.9, L = 3.6, A = 2.2;
      lista.forEach(([q, du, dv]) => {
        // la punta toca la fachada; la base, sobre la banqueta
        const u = Math.max(PB.u0, Math.min(PB.u1, q[0])), v = Math.max(PB.v0, Math.min(PB.v1, q[1]));
        const sur = G.PRED[0][1] + (G.PRED[1][1] - G.PRED[0][1]) * (u - G.PRED[0][0]) / (G.PRED[1][0] - G.PRED[0][0]);
        const pu = du ? (du > 0 ? PB.u0 : PB.u1) : u, pv = dv ? (dv > 0 ? sur : PB.v1) : v;
        const tri = [[pu, pv], [pu - du * L - dv * A, pv - dv * L + du * A], [pu - du * L + dv * A, pv - dv * L - du * A]];
        prisma(m, tri, z0, z1);
        l.poli(tri.map(p => W(p[0], p[1], z1 + 0.01)), true);
      });
      const me = new THREE.Mesh(m.geo(), new THREE.MeshBasicMaterial({ color }));
      gAcc.add(me);
      gAcc.add(new THREE.LineSegments(l.geo(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8 })));
    }
    flechas(peat, 0xe0393e);
    flechas(veh, 0x1f5fb4);
    if (EST && ESC === 'estacionamiento') {
      // el acceso al estacionamiento: el camino de los carros de la calle a la
      // boca de la helicoidal (entrada) y de vuelta (salida), en flechas
      // punteadas; la bajada ya la dibuja la helicoidal. Con la circulación de la derecha: se entra por
      // el carril de la derecha. (Las bocas de las rampas no coinciden con los
      // triángulos de la lámina, que siguen en Accesos.)
      const m = new Malla(), z0 = 0.3;
      rutasAccesoEstacionamiento(false).forEach(r => flechaPunteada(m, r.puntos.map(q => [q[0], q[1], z0]), { ancho: 1.1 }));
      // en rayos X, como el estacionamiento: la bajada se ve a través del piso
      const me = new THREE.Mesh(m.geo(), new THREE.MeshBasicMaterial({ color: 0x3d7fe0, side: THREE.DoubleSide, depthTest: false }));
      me.renderOrder = 5; gEstAcc.add(me);
    }
  }

  /* ===== 13. Infraestructura técnica conceptual =====
     Los trazos explican el sistema; no sustituyen planos ejecutivos. Los
     cuartos de sótano se dibujan por encima del depth buffer para poder leerlos
     a través del proyecto atenuado. */
  const gInfraElec = new THREE.Group(), gInfraHidro = new THREE.Group(), INFRA_RUTAS = [];
  gInfraElec.visible = gInfraHidro.visible = false;
  escena.add(gInfraElec, gInfraHidro);
  const INFRA_COLOR = {
    electrica: 0xb88725, potable: 0x4b82a8, pluvial: 0x76b5c7, gris: 0x8c9394,
    negra: 0x504844, tratada: 0x4d9788, riego: 0x78945f, solidos: 0x8b7868
  };
  function materialInfra(color, opacidad) {
    return new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.02, transparent: true,
      opacity: opacidad === undefined ? 0.9 : opacidad, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
  }
  function cajaInfra(grupo, caja, z0, z1, color, opacidad) {
    const m = new Malla(); prisma(m, rect(...caja), z0, z1);
    const g = m.geo(), me = new THREE.Mesh(g, materialInfra(color, opacidad)); me.renderOrder = 7; grupo.add(me);
    const ar = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, depthTest: false }));
    ar.renderOrder = 8; grupo.add(ar); return me;
  }
  function rotuloInfra(grupo, texto, p, color) {
    const c = document.createElement('canvas'), x = c.getContext('2d'), pr = 2; c.width = 360 * pr; c.height = 58 * pr;
    x.scale(pr, pr); x.font = '600 16px Inter, sans-serif'; const w = Math.min(330, x.measureText(texto).width + 28);
    x.fillStyle = 'rgba(250,250,247,.94)'; x.strokeStyle = 'rgba(20,20,20,.25)'; x.lineWidth = 1;
    x.beginPath(); x.roundRect((360 - w) / 2, 6, w, 40, 5); x.fill(); x.stroke();
    x.fillStyle = '#' + new THREE.Color(color).getHexString(); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(texto, 180, 26);
    const t = new THREE.CanvasTexture(c), s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false }));
    s.position.set(...W(...p)); s.scale.set(18, 2.9, 1); s.renderOrder = 12; grupo.add(s); return s;
  }
  function trazoInfra(grupo, puntos, color, radio, opacidad) {
    const curva = new THREE.CatmullRomCurve3(puntos.map(q => new THREE.Vector3(...W(...q))), false, 'centripetal');
    const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, Math.max(12, puntos.length * 10), radio || 0.1, 6, false),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: opacidad === undefined ? 0.7 : opacidad, depthTest: false, depthWrite: false }));
    tubo.renderOrder = 9; grupo.add(tubo);
    return { curva, tubo };
  }
  function tuberia(grupo, puntos, color, velocidad, cantidadFlechas) {
    const trazo = trazoInfra(grupo, puntos, color, 0.1, 0.7), curva = trazo.curva;
    const flechas = [];
    const cantidad = cantidadFlechas === undefined ? 3 : cantidadFlechas;
    for (let i = 0; i < cantidad; i++) {
      const f = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.9, 8), new THREE.MeshBasicMaterial({ color, depthTest: false, depthWrite: false }));
      f.renderOrder = 11; grupo.add(f); flechas.push({ m: f, fase: i / cantidad });
    }
    INFRA_RUTAS.push({ grupo, curva, flechas, velocidad: velocidad || 0.025 });
  }
  function ramalesPorNivel(grupo, nucleo, color, desplazamiento, lado, largo, opacidad, radio) {
    const a = (nucleo.azimut || 0) * RAD, dx = Math.cos(a) * (largo || 2.4) * lado, dy = Math.sin(a) * (largo || 2.4) * lado;
    const u = nucleo.centro[0] + desplazamiento[0], v = nucleo.centro[1] + desplazamiento[1];
    for (let i = 0; i < nucleo.niveles; i++) {
      const z = 9.35 + i * 3;
      trazoInfra(grupo, [[u, v, z], [u + dx, v + dy, z]], color, radio || 0.055, opacidad || 0.62);
    }
  }
  function redElectricaNucleo(nucleo) {
    const u = nucleo.centro[0], v = nucleo.centro[1], cima = 9.35 + (nucleo.niveles - 1) * 3;
    tuberia(gInfraElec, [nucleo.origen, [u, v, 1], [u, v, 8.1]], INFRA_COLOR.electrica, 0.02, 1);
    tuberia(gInfraElec, [[u, v, 8.1], [u, v, cima]], INFRA_COLOR.electrica, 0.022, 2);
    ramalesPorNivel(gInfraElec, nucleo, INFRA_COLOR.electrica, [0, 0], 1, 2.7, 0.82, 0.072);
  }
  function redHidraulicaNucleo(nucleo) {
    const u = nucleo.centro[0], v = nucleo.centro[1], cima = 9.35 + (nucleo.niveles - 1) * 3;
    const pot = [u - 0.34, v], tra = [u + 0.34, v], gri = [u, v - 0.34], neg = [u, v + 0.34];
    tuberia(gInfraHidro, [nucleo.origen, [pot[0], pot[1], 1], [pot[0], pot[1], 8.1]], INFRA_COLOR.potable, 0.019, 1);
    tuberia(gInfraHidro, [[pot[0], pot[1], 8.1], [pot[0], pot[1], cima]], INFRA_COLOR.potable, 0.022, 2);
    tuberia(gInfraHidro, [[tra[0], tra[1], 8.1], [tra[0], tra[1], cima]], INFRA_COLOR.tratada, 0.021, 2);
    tuberia(gInfraHidro, [[gri[0], gri[1], cima], [gri[0], gri[1], 8.1]], INFRA_COLOR.gris, 0.021, 2);
    tuberia(gInfraHidro, [[neg[0], neg[1], cima], [neg[0], neg[1], 8.1]], INFRA_COLOR.negra, 0.02, 2);
    trazoInfra(gInfraHidro, [nucleo.origen, [tra[0], tra[1], 1], [tra[0], tra[1], 8.1]], INFRA_COLOR.tratada, 0.065, 0.48);
    trazoInfra(gInfraHidro, [[gri[0], gri[1], 8.1], [gri[0], gri[1], 1], nucleo.origen], INFRA_COLOR.gris, 0.06, 0.42);
    trazoInfra(gInfraHidro, [[neg[0], neg[1], 8.1], [neg[0], neg[1], 1], nucleo.origen], INFRA_COLOR.negra, 0.06, 0.42);
    ramalesPorNivel(gInfraHidro, nucleo, INFRA_COLOR.potable, [-0.34, 0], -1, 1.65, 0.58);
    ramalesPorNivel(gInfraHidro, nucleo, INFRA_COLOR.tratada, [0.34, 0], 1, 1.65, 0.58);
    ramalesPorNivel(gInfraHidro, nucleo, INFRA_COLOR.gris, [0, -0.34], -1, 1.35, 0.5);
    ramalesPorNivel(gInfraHidro, nucleo, INFRA_COLOR.negra, [0, 0.34], 1, 1.35, 0.5);
  }
  function rawGeo(a) {
    const p = new Float32Array(a.length);
    for (let i = 0; i < a.length; i += 3) { const w = W(a[i], a[i + 1], a[i + 2]); p[i] = w[0]; p[i + 1] = w[1]; p[i + 2] = w[2]; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.computeVertexNormals(); return g;
  }
  if (INFRA) {
    const E = INFRA.electrica, SUE = E.subestacion;
    cajaInfra(gInfraElec, SUE.caja, SUE.nivel, SUE.nivel + SUE.altura, INFRA_COLOR.electrica, 0.3);
    cajaInfra(gInfraElec, [511.5, 472.5, 514.2, 475.8], -3.25, -0.85, 0xb88b32, 0.88);
    cajaInfra(gInfraElec, [514.8, 472.5, 519.8, 473.6], -3.25, -1.0, 0xd0b05f, 0.88);
    cajaInfra(gInfraElec, [516.8, 474.4, 520.3, 478.3], -3.25, -1.0, 0x9c8352, 0.88);
    rotuloInfra(gInfraElec, 'CFE · acometida norte', E.acometida, INFRA_COLOR.electrica);
    rotuloInfra(gInfraElec, 'Subestación · 1,500 kVA preliminar', [516, 475.5, -0.1], INFRA_COLOR.electrica);
    rotuloInfra(gInfraElec, 'Planta de emergencia · 500 kW', [518.5, 476.5, -1], INFRA_COLOR.electrica);
    E.postes.forEach((p, i) => {
      const q = W(p[0], p[1], 0.25), poste = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.13, p[2], 8), materialInfra(INFRA_COLOR.electrica, 0.88));
      poste.position.set(q[0], q[1] + p[2] / 2, q[2]); poste.renderOrder = 8; gInfraElec.add(poste);
      if (!i) rotuloInfra(gInfraElec, 'Alumbrado del paisaje', [p[0], p[1], p[2] + 0.8], INFRA_COLOR.electrica);
    });
    E.rutas.forEach(r => tuberia(gInfraElec, r.puntos, INFRA_COLOR.electrica, r.tipo === 'red' ? 0.018 : 0.028));
    E.nucleos_vivienda.concat(E.nucleos_comercio).forEach(redElectricaNucleo);

    const H = INFRA.hidrosanitaria, CP = H.cisterna_potable, B = H.bombas;
    cajaInfra(gInfraHidro, CP.caja, CP.nivel - CP.profundidad, CP.nivel, INFRA_COLOR.potable, 0.34);
    cajaInfra(gInfraHidro, B.caja, B.nivel, B.nivel + B.altura, 0x648da5, 0.54);
    rotuloInfra(gInfraHidro, 'Cisterna potable · 550 m³', [464, 355, -3.2], INFRA_COLOR.potable);
    rotuloInfra(gInfraHidro, 'Cuarto de bombas · 40 m²', [478, 352, -0.2], 0x648da5);
    H.humedales.forEach(h => {
      const vertical = h.tipo === 'vertical', color = vertical ? INFRA_COLOR.gris : INFRA_COLOR.tratada;
      cajaInfra(gInfraHidro, h.caja, -1.1, 0.4, color, 0.44);
      if (vertical) rotuloInfra(gInfraHidro, 'Paquete ' + h.paquete + ' · V + H · 96 m²', [(h.caja[0] + h.caja[2]) / 2, (h.caja[1] + h.caja[3]) / 2, 1.25], color);
    });
    const lago = new THREE.Mesh(new THREE.CylinderGeometry(10.5, 10.5, 0.18, 48), materialInfra(INFRA_COLOR.tratada, 0.42));
    lago.position.set(...W(H.laguna.centro[0], H.laguna.centro[1], H.laguna.centro[2])); lago.renderOrder = 8; gInfraHidro.add(lago);
    rotuloInfra(gInfraHidro, 'Laguna · almacenamiento de agua tratada', [490.9, 405, 2.2], INFRA_COLOR.tratada);
    if (MERC && MERC.sur && MERC.sur.bio) {
      const base = rawGeo(MERC.sur.bio), mat = materialInfra(INFRA_COLOR.negra, 0.78);
      const b1 = new THREE.Mesh(base, mat), b2 = new THREE.Mesh(base.clone(), mat.clone());
      b1.renderOrder = b2.renderOrder = 8;
      b2.geometry.translate(H.biodigestores.desplazamiento_segundo[0], H.biodigestores.desplazamiento_segundo[2], -H.biodigestores.desplazamiento_segundo[1]);
      gInfraHidro.add(b1, b2);
      rotuloInfra(gInfraHidro, '2 biodigestores · 35.8 m³ c/u', [527.5, 330.6, 2.1], INFRA_COLOR.negra);
    }
    rotuloInfra(gInfraHidro, 'Suministro público', H.toma_publica, INFRA_COLOR.potable);
    H.rutas.forEach(r => tuberia(gInfraHidro, r.puntos, INFRA_COLOR[r.agua], r.agua === 'pluvial' ? 0.034 : 0.024));
    H.nucleos.forEach(redHidraulicaNucleo);
  }
  function mueveInfra(ms) {
    const eje = new THREE.Vector3(0, 1, 0);
    INFRA_RUTAS.forEach(r => {
      if (!r.grupo.visible) return;
      r.flechas.forEach(f => {
        const t = (f.fase + ms * 0.001 * r.velocidad) % 1, p = r.curva.getPointAt(t), d = r.curva.getTangentAt(Math.min(0.999, t)).normalize();
        f.m.position.copy(p); f.m.quaternion.setFromUnitVectors(eje, d);
      });
    });
    if (gInfraElec.visible || gInfraHidro.visible) pide();
  }

  /* ===== 14. Mapa Nolli =====
     La planta baja como figura y fondo, con lo que hay ahora: el espacio
     público en blanco (calles, banquetas, el piso libre, la plaza, el interior
     de las naves y de arte y cultura) y lo construido o privado en negro: los
     edificios del contexto y la industria, llenos; los muros de naves y de
     arte y cultura como bandas negras; la estructura (columnas del aro, de
     arte y cultura y las que bajan de los módulos) en puntos y cuadros. Lo que
     pasa por arriba (el aro, la losa de arte y cultura), punteado.
     Grosor: un muro de 20 cm no se lee a esta escala; se dibuja de MURO (el
     mínimo que se alcanza a ver). La cámara se va a planta, norte arriba. */
  const gNolli = new THREE.Group(); gNolli.visible = false; escena.add(gNolli);
  let nolliHecho = false;
  const MURO = 0.8;
  function armaNolli() {
    if (nolliHecho) return;
    nolliHecho = true;
    const D = G.D, R = D.rect, blanco = new THREE.MeshBasicMaterial({ color: 0xeeeeea }), negro = new THREE.MeshBasicMaterial({ color: 0x0a0a0a });
    const piso = new Malla(); tapa(piso, rect(R.u0, R.v0, R.u1, R.v1), -0.05);
    gNolli.add(new THREE.Mesh(piso.geo(), blanco));
    const ed = new Malla(), z = 0.06;
    // los edificios del contexto (no los que caen en el predio: ahí manda el proyecto)
    D.edificios.forEach(f => {
      const pol = G.pares(f, 1), cu = pol.reduce((a, q) => a + q[0], 0) / pol.length, cv = pol.reduce((a, q) => a + q[1], 0) / pol.length;
      if (!(cu > GU.o && cu < GU.e && cv > GU.s && cv < GU.n)) tapa(ed, pol, 0.05);
    });
    // la industria: privada, llena
    if (MOD && MOD.industria) tapa(ed, G.pares(MOD.industria.planta), z);
    // muros: una banda de MURO por dentro de cada lado del polígono
    function muro(pol, t) {
      const p = ccw(pol);
      for (let k = 0; k < p.length; k++) {
        const a = p[k], b = p[(k + 1) % p.length], du = b[0] - a[0], dv = b[1] - a[1], L = Math.hypot(du, dv);
        if (L < 1e-3) continue;
        const nu = -dv / L * t, nv = du / L * t;   // hacia adentro (a la izquierda, en sentido antihorario)
        ed.quad(W(a[0], a[1], z), W(b[0], b[1], z), W(b[0] + nu, b[1] + nv, z), W(a[0] + nu, a[1] + nv, z));
      }
    }
    // naves: su planta (recortada a las fachadas y por el círculo del aro)
    G.NAVES.forEach(nv => { const pol = G.menosCirculo(rect(nv.L.u0, nv.L.v0, nv.L.u1, nv.L.v1), [ANILLO.u, ANILLO.v], CORTE); if (pol) muro(pol, MURO); });
    // arte y cultura: los módulos de planta baja (núcleos, oficinas…); desde la v35 ya no hay foso del auditorio
    if (CD) CD.pisa.forEach(pol => muro(pol, MURO));
    // estructura: columnas del aro (Ø 0.8), de arte y cultura (Ø 0.6) y las que bajan de los módulos (□ 0.5, exageradas un poco)
    const punto = (u, v, r) => { const c = circ([u, v], r, 12); for (let k = 0; k < 12; k++) ed.tri(W(u, v, z), W(c[k][0], c[k][1], z), W(c[(k + 1) % 12][0], c[(k + 1) % 12][1], z)); };
    COLUMNAS.forEach(c => punto(c[0], c[1], 0.45));
    if (CD) CD.cols.forEach(c => punto(c[0], c[1], 0.35));
    if (PAI) PAI.columnas.forEach(c => tapa(ed, rect(c[0] - 0.25, c[1] - 0.25, c[0] + 0.25, c[1] + 0.25), z));
    gNolli.add(new THREE.Mesh(ed.geo(), negro));
    // lo de arriba, punteado: el aro (sus dos bordes) y la losa de arte y cultura; y el límite del predio
    const l = new Lineas();
    [ANILLO.ri, ANILLO.re].forEach(r => l.poli(G.aroPoli(r, 720).map(q => W(q[0], q[1], 0.08)), true));
    if (CD) l.poli(CD.losa1.map(q => W(q[0], q[1], 0.08)), true);
    const lineas = new THREE.LineSegments(l.geo(), new THREE.LineDashedMaterial({ color: 0x555555, dashSize: 1.2, gapSize: 0.9 }));
    lineas.computeLineDistances();
    gNolli.add(lineas);
    const lp = new Lineas(); lp.poli(G.PRED.map(q => W(q[0], q[1], 0.08)), true);
    gNolli.add(new THREE.LineSegments(lp.geo(), new THREE.LineBasicMaterial({ color: 0x777777 })));
  }

  /* ===== 14. Esquema compositivo =====
     Sólo lo que se levantó (vivienda, naves, industria, arte y cultura y el
     aro), reducido a geometrías: el aro es el círculo que genera todo; cada
     masa, su envolvente más simple (cada volumen de vivienda es una franja
     diagonal de dos barras escalonadas: un rectángulo a lo largo de ella con
     la azotea que baja de un extremo al otro; el prisma de las naves cortadas
     por el círculo, el de la industria y el de arte y cultura). Las dos
     franjas son paralelas: sus ejes, punteados.
     Lo que se encontró en el modelo: los centros de los dos volúmenes de
     vivienda caen sobre el aro (a ~42 y ~47 m del centro) y casi opuestos (su
     recta pasa a ~2 m del centro): ese diámetro es el eje principal, el
     acento. Las naves (oriente) contra la industria y arte y cultura
     (poniente) dan el segundo eje; todas las masas giran alrededor del
     círculo (el polígono que une sus centros). El aro lleva el chipote del
     concepto de arte y cultura: el círculo de base, punteado, y el eje del
     chipote (hacia la plaza cultural).
     Se dibuja en 2D sobre la imagen (el mismo grueso en pantalla, encima de
     todo), proyectando los puntos 3D: al orbitar se mueve con el modelo. Los
     ejes y los centros, en el plano del aro (+10.03): ahí las relaciones son
     exactas y una recta en 3D sigue siendo recta en la imagen. */
  const ESQ = (() => {
    const zc = ANILLO.z, masas = [];
    const centroide = pol => {
      let a = 0, cu = 0, cv = 0;
      for (let i = 0; i < pol.length; i++) {
        const p = pol[i], q = pol[(i + 1) % pol.length], k = p[0] * q[1] - q[0] * p[1];
        a += k; cu += (p[0] + q[0]) * k; cv += (p[1] + q[1]) * k;
      }
      return { c: [cu / (3 * a), cv / (3 * a)], area: Math.abs(a / 2) };
    };
    // vivienda: los módulos (sin los de comercio) en dos grupos (k-medias), cada uno con su caja en la retícula de los módulos
    if (MOD) {
      const COM = MOD.tipos.indexOf('comercio'), cs = MOD.cajas.filter(r => r[3] !== COM);
      let g = [cs.filter(r => r[1] < ANILLO.v), cs.filter(r => r[1] >= ANILLO.v)];
      for (let it = 0; it < 12; it++) {
        const c = g.map(x => [x.reduce((s, r) => s + r[0], 0) / x.length, x.reduce((s, r) => s + r[1], 0) / x.length]);
        g = [[], []];
        cs.forEach(r => g[Math.hypot(r[0] - c[0][0], r[1] - c[0][1]) <= Math.hypot(r[0] - c[1][0], r[1] - c[1][1]) ? 0 : 1].push(r));
      }
      // cada volumen es una franja diagonal (dos barras escalonadas) que baja
      // de un extremo al otro: un rectángulo a lo largo de la franja (su eje
      // principal) con la azotea inclinada entre la altura de cada extremo
      g.forEach(x => {
        const c = [x.reduce((s, r) => s + r[0], 0) / x.length, x.reduce((s, r) => s + r[1], 0) / x.length];
        let suu = 0, svv = 0, suv = 0;
        x.forEach(r => { const du = r[0] - c[0], dv = r[1] - c[1]; suu += du * du; svv += dv * dv; suv += du * dv; });
        const t = 0.5 * Math.atan2(2 * suv, suu - svv), ea = [Math.cos(t), Math.sin(t)], eb = [-ea[1], ea[0]];
        // esquinas de las cajas en ese marco
        const pts = [];
        x.forEach(r => [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(q => {
          const u = r[0] + MEX[0] * q[0] * MOD.a / 2 + MEY[0] * q[1] * MOD.b / 2, v = r[1] + MEX[1] * q[0] * MOD.a / 2 + MEY[1] * q[1] * MOD.b / 2;
          pts.push([(u - c[0]) * ea[0] + (v - c[1]) * ea[1], (u - c[0]) * eb[0] + (v - c[1]) * eb[1], MOD.z0 + r[2] * (MOD.paso || MOD.alto) + MOD.alto]);
        }));
        const a0 = Math.min(...pts.map(p => p[0])), a1 = Math.max(...pts.map(p => p[0])), b0 = Math.min(...pts.map(p => p[1])), b1 = Math.max(...pts.map(p => p[1]));
        // la altura de cada extremo: la más alta en su cuarto de la franja
        const alto = lado => Math.max(...pts.filter(p => lado < 0 ? p[0] < a0 + (a1 - a0) * 0.25 : p[0] > a1 - (a1 - a0) * 0.25).map(p => p[2]));
        const z0a = alto(-1), z1a = alto(1), aUV = (p, q) => [c[0] + ea[0] * p + eb[0] * q, c[1] + ea[1] * p + eb[1] * q];
        const pol = [aUV(a0, b0), aUV(a1, b0), aUV(a1, b1), aUV(a0, b1)], ztop = [z0a, z1a, z1a, z0a];
        masas.push({ n: 'vivienda', c, peso: x.length * MOD.a * MOD.b, pol, z0: MOD.z0, ztop, eje: [aUV(a0, 0), aUV(a1, 0)] });
      });
    }
    // naves (cortadas por el círculo), industria y arte y cultura
    G.NAVES.forEach(nv => {
      const pol = G.menosCirculo(rect(nv.L.u0, nv.L.v0, nv.L.u1, nv.L.v1), [ANILLO.u, ANILLO.v], CORTE);
      if (!pol) return;
      const p = pol.map(q => [q[0], q[1]]), m = centroide(ccw(p));
      masas.push({ n: 'nave', c: m.c, peso: m.area, pol: p, z0: 0, z1: 9 });
    });
    if (MOD && MOD.industria) { const p = G.pares(MOD.industria.planta), m = centroide(ccw(p)); masas.push({ n: 'industria', c: m.c, peso: m.area, pol: p, z0: IND ? IND.bbox[0][2] : MOD.industria.z0, z1: IND ? IND.bbox[1][2] : MOD.industria.z1 }); }
    if (CD) { const p = CD.losa1.map(q => [q[0], q[1]]), m = centroide(ccw(p)); masas.push({ n: 'cultura', c: m.c, peso: m.area, pol: p, z0: 0, z1: ANILLO.z - 0.35 }); }
    // los ejes: el diámetro de la vivienda; y el de las naves contra la industria + arte y cultura
    const pesa = l => { const P = l.reduce((s, m) => s + m.peso, 0); return [l.reduce((s, m) => s + m.c[0] * m.peso, 0) / P, l.reduce((s, m) => s + m.c[1] * m.peso, 0) / P]; };
    const viv = masas.filter(m => m.n === 'vivienda');
    const ejes = [];
    if (viv.length === 2) ejes.push({ a: viv[0].c, b: viv[1].c, acento: true });
    const este = masas.filter(m => m.n === 'nave'), oeste = masas.filter(m => m.n === 'industria' || m.n === 'cultura');
    if (este.length && oeste.length) ejes.push({ a: pesa(este), b: pesa(oeste) });
    // el polígono de los centros, en orden alrededor del aro
    const giro = masas.map(m => m.c).sort((p, q) => Math.atan2(p[1] - ANILLO.v, p[0] - ANILLO.u) - Math.atan2(q[1] - ANILLO.v, q[0] - ANILLO.u));
    const P3 = (u, v, z) => new THREE.Vector3(...W(u, v, z));
    return {
      masas: masas.map(m => ({ pts: m.pol.flatMap((q, i) => [P3(q[0], q[1], m.z0), P3(q[0], q[1], m.ztop ? m.ztop[i] : m.z1)]), c: P3(m.c[0], m.c[1], zc) })),
      // los ejes de las dos franjas de vivienda (paralelas)
      franjas: masas.filter(m => m.eje).map(m => m.eje.map(q => P3(q[0], q[1], zc))),
      ejes: ejes.map(e => ({ a: P3(e.a[0], e.a[1], zc), b: P3(e.b[0], e.b[1], zc), acento: e.acento })),
      orbita: giro.map(c => P3(c[0], c[1], zc)),
      circulo: G.aroPoli((ANILLO.ri + ANILLO.re) / 2, 240).map(q => P3(q[0], q[1], zc)),
      centro: P3(ANILLO.u, ANILLO.v, zc)
    };
  })();
  const vC = new THREE.Vector3();
  // a pantalla (px); null si queda detrás de la cámara
  function enPantalla(p, w, h) {
    vC.copy(p).applyMatrix4(cam.matrixWorldInverse);
    if (cam.isPerspectiveCamera && vC.z > -cam.near) return null;
    vC.applyMatrix4(cam.projectionMatrix);
    return [(vC.x + 1) / 2 * w, (1 - vC.y) / 2 * h];
  }
  function envolvente(p) {   // cadena monótona
    p = p.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const x = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], hi = [];
    p.forEach(q => { while (lo.length > 1 && x(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); });
    p.slice().reverse().forEach(q => { while (hi.length > 1 && x(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop(); hi.push(q); });
    return lo.slice(0, -1).concat(hi.slice(0, -1));
  }
  // una recta de la imagen, de borde a borde
  function recta(x, a, b, w, h) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
    if (L < 1e-6) return;
    const k = (w + h) * 2 / L;
    x.beginPath(); x.moveTo(a[0] - dx * k, a[1] - dy * k); x.lineTo(b[0] + dx * k, b[1] + dy * k); x.stroke();
  }
  let esqLimpio = true;
  function dibujaEsquema() {
    const pr = renderer.getPixelRatio(), w = lienzo.clientWidth, h = lienzo.clientHeight;
    if (lienzoEsq.width !== Math.round(w * pr) || lienzoEsq.height !== Math.round(h * pr)) { lienzoEsq.width = Math.round(w * pr); lienzoEsq.height = Math.round(h * pr); }
    const x = lienzoEsq.getContext('2d');
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, lienzoEsq.width, lienzoEsq.height);
    esqLimpio = !conEsquema;
    if (!conEsquema) return;
    x.setTransform(pr, 0, 0, pr, 0, 0);
    x.lineJoin = 'round'; x.lineCap = 'round';
    x.shadowColor = 'rgba(0,0,0,.6)'; x.shadowBlur = 3;   // halo: se leen también sobre el cielo claro
    const B = '#ffffff', ACENTO = '#ff3b30', S = p => enPantalla(p, w, h);
    // las masas: su envolvente en la imagen
    x.strokeStyle = B; x.lineWidth = 1.2;
    ESQ.masas.forEach(m => {
      const p = m.pts.map(S).filter(Boolean);
      if (p.length < 3) return;
      const e = envolvente(p);
      x.beginPath(); e.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); x.stroke();
    });
    // el aro: el círculo generador
    const curva = (pts, cierra) => { x.beginPath(); let ab = false; (cierra ? pts.concat([pts[0]]) : pts).forEach(p => { const q = S(p); if (!q) { ab = false; return; } if (ab) x.lineTo(q[0], q[1]); else { x.moveTo(q[0], q[1]); ab = true; } }); x.stroke(); };
    x.lineWidth = 1.4; curva(ESQ.circulo, true);
    // la órbita: el polígono de los centros de las masas
    const o = ESQ.orbita.map(S);
    if (o.every(Boolean)) { x.lineWidth = 0.9; x.setLineDash([6, 5]); x.beginPath(); o.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); x.closePath(); x.stroke(); x.setLineDash([]); }
    // las franjas de vivienda: sus ejes, paralelos, de borde a borde
    x.lineWidth = 0.8; x.setLineDash([2, 4]);
    ESQ.franjas.forEach(f => { const a = S(f[0]), b = S(f[1]); if (a && b) recta(x, a, b, w, h); });
    x.setLineDash([]);
    // los ejes, de borde a borde (el principal, en rojo)
    ESQ.ejes.forEach(e => {
      const a = S(e.a), b = S(e.b);
      if (!a || !b) return;
      x.strokeStyle = e.acento ? ACENTO : B; x.lineWidth = e.acento ? 2 : 1;
      recta(x, a, b, w, h);
    });
    // los centros: de las masas (círculos) y el del aro (una cruz)
    x.strokeStyle = B; x.lineWidth = 1.2;
    ESQ.masas.forEach(m => { const q = S(m.c); if (q) { x.beginPath(); x.arc(q[0], q[1], 3.5, 0, Math.PI * 2); x.stroke(); } });
    const c = S(ESQ.centro);
    if (c) { x.strokeStyle = ACENTO; x.lineWidth = 1.6; x.beginPath(); x.moveTo(c[0] - 7, c[1]); x.lineTo(c[0] + 7, c[1]); x.moveTo(c[0], c[1] - 7); x.lineTo(c[0], c[1] + 7); x.stroke(); }
  }

  /* ----- capas ----- */
  let CIRC = null;   // Diagramas › Circulación (atlampa-circulacion.js), se crea más abajo
  const capas = { modulos: !!MOD, paisaje: !!PAI, estructura: false, sol: false, flujos: false, circulacion: false, arboles: false, postes: false, personas: false, accesos: false,
    nolli: false, planta: false, corte: false, esquema: false, 'instalacion-electrica': false, 'instalacion-hidraulica': false };
  function visibles() {
    seccionPendiente = true;
    // Nolli: sólo la figura y fondo (más los accesos y las personas, si están)
    const n = capas.nolli;
    piezas.forEach(p => { p.g.visible = !n && !p.g.userData.oculto; });
    // inspeccionando algo (un apartado), los módulos se van
    gMods.forEach(g => { g.visible = !n && GENERAL && capas.modulos && !ocultos.has('vivienda') && !g.userData.oculto; });
    if (BIM && gBIM.vivienda) gBIM.vivienda.forEach(g => {
      g.visible = !n && GENERAL && capas.modulos && !ocultos.has('vivienda');
    });
    gColViv.visible = !n && GENERAL && capas.modulos && !ocultos.has('vivienda') && !gColViv.userData.oculto;
    // en un corte de la vivienda (Ver por pisos) no se ven las ventanas: flotarían sobre lo cortado (Gabriel, 2026-12-08)
    if (VENT) { const corte = !!(verPiso && verPiso.ap === 'vivienda'); VENT.ventanas.visible = capas.ventanas !== false && !corte; VENT.controlSolar.visible = capas['control-solar'] !== false && !corte; }
    gPai.visible = gPlantas.visible = !n && capas.paisaje && !gPai.userData.oculto;
    gCol.visible = gEstr.visible = !n && capas.estructura;
    // (en elevación con la textura del render no va el estacionamiento en rayos X: se veía la helicoidal bajo el suelo)
    const renderOn = !!(window.AtlampaVista && window.AtlampaVista.renderActivo && window.AtlampaVista.renderActivo());
    gEst.visible = !n && (ESC === 'estacionamiento' || (elevacionAct && !renderOn)) && !ocultos.has('estacionamiento');
    gEstEntradas.visible = !n && GENERAL && !ocultos.has('estacionamiento');
    gSol.visible = !n && capas.sol;
    gPers.visible = capas.personas;
    gAcc.visible = capas.accesos;
    gEstAcc.visible = !n && ESC === 'estacionamiento' && !ocultos.has('estacionamiento');
    gInfraElec.visible = !n && !!capas['instalacion-electrica'];
    gInfraHidro.visible = !n && !!capas['instalacion-hidraulica'];
    gNolli.visible = n;
    // lo que se ocultó desde el menú de lo propuesto
    piezas.forEach(p => { if (ocultos.has(p.ap)) p.g.visible = false; });
    gPers.visible = capas.personas && !ocultos.has('personas');
    capaRot.classList.toggle('con-sol', capas.sol && !n);
    // sin paisaje, el predio es predio (no área verde)
    if (MATS.verde) MATS.verde.userData.papel = capas.paisaje ? 'verde' : 'predio';
    // inspeccionando cualquier cosa, el aro no se oculta
    if (conAro()) piezas.forEach(p => { if (p.ap === 'aro') p.g.visible = !n; });
    aislaVisibles();
    if (techoFuera) piezas.forEach(p => { if (p.ap === techoFuera && ES_TECHO.test(p.g.name)) p.g.visible = false; });
    if (capas.corte && !enCorte) { enCorte = true; armaCorte(); enCorte = false; }   // el contorno sigue lo que se ve
  }
  let enCorte = false;
  // aislado: sólo queda lo aislado (con sus partes, ocultas o no); lo demás se quita
  function aislaVisibles() {
    if (!aisl) return;
    raizG.children.forEach(o => { o.visible = aisl.grupos.has(o); });
    const apagados = new Set();
    aisl.partes.forEach(pt => { if (pt.oculto) pt.objs.forEach(o => apagados.add(o)); });
    aisl.partes.forEach(pt => pt.objs.forEach(o => { o.visible = !apagados.has(o); }));
    if (VENT && verPiso && verPiso.ap === 'vivienda') { VENT.ventanas.visible = false; VENT.controlSolar.visible = false; }   // (sin ventanas en el corte)
    [gSol, gPers, gAcc, gEstAcc, gInfraElec, gInfraHidro, gNolli, gCorte].forEach(g => { g.visible = false; });
    capaRot.classList.remove('con-sol');
  }

  /* ===== Cámara =====
     Libre, como en Rhino: gira alrededor del punto al que mira (base.c), se
     mueve sin topes y el zoom se acerca de verdad hacia lo que está bajo el
     cursor (el punto que mira se va con él). base.h es la media altura de lo
     que se ve a la distancia de ese punto (en perspectiva da la distancia).
     El encuadre de la caja (encuadra) sólo se usa al abrir, con doble clic y
     al prender el sol. */
  const EL_MIN = 2, EL_MAX = 89, H_MIN = 1.5, H_MAX = 3000, H_INT = 3;   // H_INT: desde ahí, inspeccionando, el zoom camina
  // (la cámara arranca con la altura y el giro del tablero: el primer encuadre ya es el bueno)
  let AZ = typeof op.az === 'number' ? ((op.az % 360) + 360) % 360 : 20, EL = typeof op.el === 'number' ? Math.max(2, Math.min(89, op.el)) : 30, X = -1, ASP = 1;
  let base = { c: new THREE.Vector3(), h: 100 }, eje = null;   // eje: el punto sobre el que se gira (ver pivote)
  // FOV: el de la perspectiva (30°; una vista de IA lo cambia). TOMA: la cámara exacta de una vista de IA (ver tomaEnCamara)
  let FOV = camP.fov, TOMA = null;
  const T_MIRA = new THREE.Vector3();
  // MORF: el paso de la axonométrica a la perspectiva (ver perspectiva()): 1 es la perspectiva de siempre; menos,
  // la lente se cierra hacia la axonométrica y la cámara se aleja (con la misma media altura en el punto que mira)
  let MORF = 1, DIST_OJO = 0;
  const TAN_ORTO = Math.tan(0.25 * RAD), T_OJO = new THREE.Vector3();
  function caja() {   // [u0, u1, v0, v1, z0, z1] de lo que se encuadra
    if (aisl) return aisl.caja;
    if (capas.nolli) return [S.u0 - 110, S.u1 + 110, S.v0 - 90, S.v1 + 90, 0, 1];
    if (capas.sol) return [CEN[0] - R_SOL, CEN[0] + R_SOL, CEN[1] - R_SOL, CEN[1] + R_SOL, 0, R_SOL];
    if (GENERAL) return [S.u0, S.u1, S.v0, S.v1, elevacionAct ? -14 : 0, BIM ? BIM.viviendaMaxZ : MOD ? MOD.z0 + 7 * (MOD.paso || MOD.alto) + MOD.alto : 14];
    return cajaAp(ESC);
  }
  function cajaAp(ap) {
    if (BIM && BIM.bounds[ap]) {
      const b = BIM.bounds[ap], o = BIM.origen;
      return [b[0][0] + o[0], b[1][0] + o[0], b[0][1] + o[1], b[1][1] + o[1], b[0][2] + o[2], b[1][2] + o[2]];
    }
    const us = [], vs = []; let z0 = 0, z1 = 10;
    const mete = q => { us.push(q[0]); vs.push(q[1]); };
    if (ap === 'estacionamiento' && EST) { EST.bloques.forEach(b => G.pares(b.planta).forEach(mete)); z0 = -EST.sotanos * EST.entrepiso; z1 = elevTope; }
    else if (ap === 'comercio') { G.NAVES.forEach(nv => { mete([nv.L.u0, nv.L.v0]); mete([nv.L.u1, nv.L.v1]); }); if (MERC) MERC.naves.forEach(h => { mete([h[0], h[1]]); mete([h[2], h[3]]); }); z1 = 9; }
    else if (ap === 'industria' && MOD && MOD.industria) { G.pares(MOD.industria.planta).forEach(mete); z1 = IND ? IND.bbox[1][2] : MOD.industria.z1; }
    else if (ap === 'cultura') { [[PLAZA_C.u0, PLAZA_C.v0], [PLAZA_C.u1, PLAZA_C.v1]].forEach(mete); mete([ANILLO.u - ANILLO.re, ANILLO.v - ANILLO.re]); z1 = ANILLO.z; }
    else if (ap === 'aro') { G.aroPoli(ANILLO.re, 72).forEach(mete); z1 = ANILLO.z + 1; }
    else { mete([PB.u0, PB.v0]); mete([PB.u1, PB.v1]); z1 = 2; }
    return [Math.min(...us), Math.max(...us), Math.min(...vs), Math.max(...vs), z0, z1];
  }
  function direccion() {   // de la cámara hacia el centro, en el mundo
    const a = AZ * RAD, e = EL * RAD, st = Math.sin(a), ct = Math.cos(a);
    return new THREE.Vector3(st * Math.cos(e), -Math.sin(e), -ct * Math.cos(e));
  }
  // encuadra la caja: centro y media altura en el plano de vista
  function encuadra() {
    eje = null;
    const k = caja(), d = direccion(), up = new THREE.Vector3(0, 1, 0), r = new THREE.Vector3().crossVectors(d, up).normalize(), u = new THREE.Vector3().crossVectors(r, d).normalize();
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const c0 = new THREE.Vector3(...W((k[0] + k[1]) / 2, (k[2] + k[3]) / 2, (k[4] + k[5]) / 2));
    [k[0], k[1]].forEach(uu => [k[2], k[3]].forEach(vv => [k[4], k[5]].forEach(zz => {
      const p = new THREE.Vector3(...W(uu, vv, zz)).sub(c0), px = p.dot(r), py = p.dot(u);
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    })));
    const aire = etapaVivienda4 === 'muro' || etapaVivienda4 === 'capas' ? 1.55 :
      GENERAL || capas.sol ? 1.06 : 1.25;
    let h = (y1 - y0) / 2 * aire, w = (x1 - x0) / 2 * aire;
    if (w / h > ASP) h = w / ASP;
    base = { c: c0.add(r.clone().multiplyScalar((x0 + x1) / 2)).add(u.clone().multiplyScalar((y0 + y1) / 2)), h };
    // en perspectiva lo cercano crece: se ajusta proyectando las esquinas con
    // la cámara de verdad (unas vueltas: centro y tamaño)
    if (cam === camP) {
      const esq = [];
      [k[0], k[1]].forEach(uu => [k[2], k[3]].forEach(vv => [k[4], k[5]].forEach(zz => esq.push(new THREE.Vector3(...W(uu, vv, zz))))));
      for (let it = 0; it < 4; it++) {
        ponCamara(true);
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        esq.forEach(p => { const q = p.clone().project(camP); a0 = Math.min(a0, q.x); a1 = Math.max(a1, q.x); b0 = Math.min(b0, q.y); b1 = Math.max(b1, q.y); });
        base.c.add(r.clone().multiplyScalar((a0 + a1) / 2 * base.h * ASP)).add(u.clone().multiplyScalar((b0 + b1) / 2 * base.h));
        base.h *= Math.max((a1 - a0) / 2, (b1 - b0) / 2) * aire;
      }
    }
    // Deja la ficha de capas a la izquierda sin tapar el muro aislado.
    if (etapaVivienda4 === 'capas') base.c.addScaledVector(r, -base.h * 0.50);
    // contexto (x): se aleja hasta ~450 m de media altura
    base.h = base.h * Math.pow(Math.max(1, 450 / base.h), Math.max(0, X));
  }
  function ponCamara() {
    const d = direccion(), up = new THREE.Vector3(0, 1, 0), r = new THREE.Vector3().crossVectors(d, up).normalize(), u = new THREE.Vector3().crossVectors(r, d).normalize();
    const h = base.h, c = base.c;
    camO.left = -h * ASP; camO.right = h * ASP; camO.top = h; camO.bottom = -h;
    camO.position.copy(c).addScaledVector(d, -1500); camO.up.set(0, 1, 0); camO.lookAt(c); camO.updateProjectionMatrix();
    camP.fov = FOV;
    // (a media transición a la axonométrica la cámara está lejísimos: el detalle, la vegetación y el pasto se quedan
    // como en la perspectiva de llegada, para que nada brinque)
    const tf = Math.tan(FOV / 2 * RAD), tm = MORF < 1 && cam === camP ? TAN_ORTO + (tf - TAN_ORTO) * MORF : tf;
    if (tm !== tf) camP.fov = 2 * Math.atan(tm) / RAD;
    const dist = h / tm; DIST_OJO = h / tf;
    const lod = TOMA && TOMA.lod ? TOMA.lod : DIST_OJO;
    // LOD: una vez por cambio de cámara. Realce de autos: real hasta 600 m, hasta ESC_AUTO a 2 km (SUPUESTO, para que el flujo se lea a escala colonia)
    // (con una toma de las vistas de IA, la distancia del LOD es la de la toma: como cuando se sacaron)
    LODU.dist = lod; LODU.auto.value.set(G.lodK('autos', lod), 1 + (ESC_AUTO - 1) * Math.max(0, Math.min(1, (lod - 600) / 1400)));
    LODU.detalle.value = G.lodK('detalle', lod); LODU.lineasAuto.value = G.lodK('autos', lod);
    camP.aspect = ASP; camP.position.copy(c).addScaledVector(d, -dist); camP.up.set(0, 1, 0); camP.lookAt(c);
    camP.near = dist < 100 ? Math.max(0.05, dist * 0.01) : Math.max(1, dist * 0.05);   // de cerca casi nada se recorta (se puede estar adentro)
    camP.far = Math.max(dist * 20, 3000);
    if (TOMA) tomaEnCamara(TOMA); else if (camP.view && camP.view.enabled) camP.clearViewOffset();
    camP.updateProjectionMatrix();
    VEG.ponLod(tm !== tf && !TOMA ? T_OJO.copy(c).addScaledVector(d, -DIST_OJO) : camP.position); ajustaLod();
    pide();
  }
  /* ----- vistas de IA (atlampa-vistas-ia.js): la cámara exacta de una toma -----
     TOMA = { P, d (hacia dónde mira, unitario), fov (vertical, de la imagen), s (lente desplazada hacia
     arriba: las verticales quedan rectas), aspecto (de la imagen, 16:9), recorte (0…1), near, lod }.
     Es la cámara con la que se sacaron las vistas (RENDERS IA/camaras_vistas.json): la imagen llena el
     lienzo y lo que sobra se recorta parejo (recorte 1); con recorte 0 es una cámara normal del lienzo
     (para empezar un vuelo sin salto). El estado de giro (base, AZ, EL, FOV) lo sigue poniendo camaraIA. */
  function tomaEnCamara(t) {
    camP.position.copy(t.P); camP.up.set(0, 1, 0); camP.lookAt(T_MIRA.copy(t.P).add(t.d));
    const w = trabajo.clientWidth || 1, hh = trabajo.clientHeight || 1, ia = t.aspecto || 16 / 9, s = t.s || 0;
    const r = t.recorte === undefined ? 1 : t.recorte, Wc = ASP > ia ? w : hh * ia;
    const Wi = w + (Wc - w) * r, Hi = hh + (Wc / ia - hh) * r;
    camP.fov = 2 * Math.atan(Math.tan(t.fov / 2 * RAD) * (1 + 2 * s)) / RAD;
    camP.aspect = Wi / (Hi * (1 + 2 * s));
    camP.setViewOffset(Wi, Hi * (1 + 2 * s), (Wi - w) / 2, (Hi - hh) / 2, w, hh);
    camP.near = t.near || 0.3; camP.far = 6000;
  }
  // el estado de giro { c, h, az, el, fov } (lo que falte se queda) y la toma (null la suelta)
  function camaraIA(a, toma) {
    if (a) {
      if (a.c) base = { c: new THREE.Vector3(a.c[0], a.c[1], a.c[2]), h: a.h || base.h };
      if (a.fov) FOV = a.fov;
      if (a.az !== undefined) AZ = ((a.az % 360) + 360) % 360;
      if (a.el !== undefined) EL = base.h <= H_INT + 1e-6 ? Math.max(EL_DENTRO[0], Math.min(EL_DENTRO[1], a.el)) : Math.max(EL_MIN, Math.min(EL_MAX, a.el));
    }
    TOMA = toma || null;
    eje = null; vueloTok++; histTok++;
    ponCamara();
  }
  function estadoIA() {
    // ojo: de dónde se ve (en la axonométrica y a media transición, donde estaría la perspectiva)
    const ojo = TOMA ? camP.position.clone() : base.c.clone().addScaledVector(direccion(), -base.h / Math.tan(FOV / 2 * RAD));
    return { c: base.c.clone(), h: base.h, az: AZ, el: EL, fov: FOV, persp: cam === camP, dentro: dentro(), toma: TOMA, ASP, morf: MORF, ojo };
  }
  // sólo el fov (sin cortar el giro que va a la mitad): la cámara se aleja o se acerca con la misma media altura
  function fovIA(f) { FOV = f; ponCamara(); }

  /* ===== Pintado (sólo cuando algo cambió) ===== */
  let pedido = false, muerto = false;
  function pide() { if (!pedido && !muerto) { pedido = true; requestAnimationFrame(pinta); } }
  const tmp = new THREE.Vector3();
  let secciones = [];
  function armaSeccion() {
    seccionPendiente = false; secciones = [];
    if (!elevacionAct) return;
    const eje = fachadaAct === 'norte' || fachadaAct === 'sur' ? 'z' : 'x';
    if (!CORTE_ACT.value[eje]) return;
    const h = CORTE_POS.value[eje], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), mat = new THREE.Matrix4();
    const clave = p => Math.round(p.x * 50) + ',' + Math.round(p.y * 50) + ',' + Math.round(p.z * 50);
    escena.updateMatrixWorld(true);
    escena.traverse(o => {
      if (!o.isMesh || !o.material.uniforms || !o.material.uniforms.uCortePos || suelos.includes(o)) return;
      for (let p = o; p; p = p.parent) if (!p.visible || p === gCorte || p === gNolli) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
      const enlaces = [], vecinos = new Map();
      const cuenta = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < cuenta; k++) {
        if (o.isInstancedMesh) { o.getMatrixAt(k, mat); mat.premultiply(o.matrixWorld); } else mat.copy(o.matrixWorld);
        for (let i = 0; i < n; i += 3) {
          a.fromBufferAttribute(pos, idx ? idx.getX(i) : i).applyMatrix4(mat);
          b.fromBufferAttribute(pos, idx ? idx.getX(i + 1) : i + 1).applyMatrix4(mat);
          c.fromBufferAttribute(pos, idx ? idx.getX(i + 2) : i + 2).applyMatrix4(mat);
          const vs = [a, b, c], pts = [];
          for (let j = 0; j < 3; j++) {
            const p = vs[j], q = vs[(j + 1) % 3], d = p[eje] - h, e = q[eje] - h;
            if (d * e < 0) pts.push(p.clone().lerp(q, -d / (e - d)));
          }
          if (pts.length !== 2) continue;
          const id = enlaces.length, ka = clave(pts[0]), kb = clave(pts[1]);
          enlaces.push({ pts, ka, kb });
          for (const kk of [ka, kb]) { if (!vecinos.has(kk)) vecinos.set(kk, []); vecinos.get(kk).push(id); }
        }
      }
      const usados = new Set(), curvas = [];
      enlaces.forEach((seg, inicio) => {
        if (usados.has(inicio)) return;
        usados.add(inicio);
        const puntos = [seg.pts[0], seg.pts[1]], origen = seg.ka;
        let fin = seg.kb;
        while (fin !== origen && puntos.length < enlaces.length + 1) {
          const siguiente = (vecinos.get(fin) || []).find(id => !usados.has(id));
          if (siguiente === undefined) break;
          usados.add(siguiente);
          const s = enlaces[siguiente], cambia = s.ka === fin;
          puntos.push(s.pts[cambia ? 1 : 0]); fin = cambia ? s.kb : s.ka;
        }
        if (fin === origen && puntos.length >= 4) curvas.push(puntos);
      });
      if (curvas.length) secciones.push(curvas);
    });
  }
  function dibujaSeccion() {
    const ctx = lienzoSeccion.getContext('2d'), dpr = renderer.getPixelRatio();
    const w = lienzoSeccion.width / dpr, h = lienzoSeccion.height / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    if (!elevacionAct) return;
    if (seccionPendiente) armaSeccion();
    const suelo = new THREE.Vector3(0, 0, 0).project(cam), ySuelo = (1 - suelo.y) * h / 2;
    ctx.fillStyle = 'rgba(45,48,49,.035)'; ctx.fillRect(0, ySuelo, w, h - ySuelo);
    const proy = p => { const q = p.clone().project(cam); return [(q.x + 1) * w / 2, (1 - q.y) * h / 2]; };
    secciones.forEach(curvas => {
      const path = new Path2D();
      curvas.forEach(puntos => { puntos.forEach((p, i) => { const q = proy(p); if (i) path.lineTo(q[0], q[1]); else path.moveTo(q[0], q[1]); }); path.closePath(); });
      ctx.fillStyle = '#54585a'; ctx.fill(path, 'evenodd');
      ctx.save(); ctx.clip(path, 'evenodd'); ctx.strokeStyle = '#3c4042'; ctx.lineWidth = 1;
      for (let x = -h; x < w + h; x += 8) { ctx.beginPath(); ctx.moveTo(x, h); ctx.lineTo(x + h, 0); ctx.stroke(); }
      ctx.restore();
      ctx.strokeStyle = '#141617'; ctx.lineWidth = 2; ctx.stroke(path);
    });
    ctx.strokeStyle = '#141617'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(0, ySuelo); ctx.lineTo(w, ySuelo); ctx.stroke();
  }
  function pinta() {
    pedido = false;
    if (muerto) return;
    // (vistas de IA) con su render tapando todo el lienzo, el modelo no se pinta: la tarjeta descansa
    if (IA && IA.tapa(cam)) return;
    if (VENT) VENT.lod(base.h);
    if (RENDER) RENDER.antesDePintar(cam);
    renderer.render(escena, cam);
    if (RENDER) RENDER.despuesDePintar(cam);
    if (IA) IA.pinta(cam);
    dibujaSeccion();
    if (ext.pinta) ext.pinta(cam);
    if (CIRC) CIRC.pinta();
    if (histPinta) histPinta(cam);
    if (conEsquema || !esqLimpio) dibujaEsquema();
    if (capas.sol) {
      const w = lienzo.clientWidth, h = lienzo.clientHeight;
      rotSol.forEach(r => {
        tmp.set(r.p[0], r.p[1], r.p[2]).project(cam);
        r.el.style.transform = 'translate(' + ((tmp.x + 1) / 2 * w).toFixed(1) + 'px,' + ((1 - tmp.y) / 2 * h).toFixed(1) + 'px) translate(-50%,-50%)';
      });
    }
  }
  function tamano() {
    const w = trabajo.clientWidth, h = trabajo.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    const dpr = renderer.getPixelRatio();
    lienzoSeccion.width = Math.round(w * dpr); lienzoSeccion.height = Math.round(h * dpr);
    Object.keys(MATS).forEach(k => { MATS[k].uniforms.uPx.value = renderer.getPixelRatio(); });
    ASP = w / h;
  }

  /* ===== Interfaz (la misma que el motor SVG) ===== */
  // dentro (de cerca, en perspectiva): girar es mirar alrededor desde la cámara, no orbitar
  const dentro = () => cam === camP && base.h <= H_INT + 1e-6;
  const EL_DENTRO = [-60, 85];
  function vista(x, az, el) {
    histTok++;   // mover a mano corta el vuelo de una slide
    const fija = dentro() ? camP.position.clone() : null;
    const antes = !fija && eje && !elevacionAct ? marco() : null;
    if (az !== undefined) AZ = elevacionAct ? { norte: 180, sur: 0, este: 270, oeste: 90 }[fachadaAct] : ((az % 360) + 360) % 360;
    if (el !== undefined) EL = elevacionAct ? 0 : fija ? Math.max(EL_DENTRO[0], Math.min(EL_DENTRO[1], el)) : Math.max(EL_MIN, Math.min(EL_MAX, el));
    if (fija) base.c.copy(fija).addScaledVector(direccion(), base.h / Math.tan(FOV / 2 * RAD));
    else if (antes) {   // orbita alrededor del eje: base.c guarda su posición relativa en el marco de la cámara
      const k = base.c.clone().sub(eje), m = marco();
      base.c.copy(eje).addScaledVector(m.r, k.dot(antes.r)).addScaledVector(m.u, k.dot(antes.u)).addScaledVector(m.d, k.dot(antes.d));
    }
    const nx = GENERAL ? Math.max(0, Math.min(1, x || 0)) : 0;
    if (nx !== X) { X = nx; encuadra(); if (ext.vista) ext.vista(X); }   // al abrir (y con el contexto)
    ponCamara();
  }
  // el punto del modelo bajo el cursor (o del piso; o el que se mira)
  /* Fluidez (2026-12-08): un rayo contra el modelo cuesta ~35–40 ms (≈630 mil triángulos sin índice). En un gesto de
     rueda el punto bajo el cursor no cambia (el zoom lo deja quieto en pantalla), así que se calcula una vez y se reusa
     mientras siguen llegando golpes (< 300 ms entre uno y otro) con el cursor en el mismo lugar. */
  let puntoCache = null;
  function puntoEn(fx, fy) {
    const ahora = performance.now(), pc = puntoCache;
    if (pc && ahora - pc.t < 300 && Math.abs(pc.fx - fx) < 0.003 && Math.abs(pc.fy - fy) < 0.003) { pc.t = ahora; return pc.p.clone(); }
    ndc.set(fx * 2 - 1, -(fy * 2 - 1));
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(visiblesPicables().concat(suelos), false)[0];
    let p;
    if (hit) p = hit.point;
    else { p = new THREE.Vector3(); if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), p)) p = base.c.clone(); }
    puntoCache = { t: ahora, fx, fy, p: p.clone() };
    return p;
  }
  // Eje del giro. Con el zoom hacia el cursor y el paneo, base.c (lo que se
  // mira) se queda flotando, lejos del modelo o junto a la cámara, y girar
  // alrededor de él sacaba el proyecto de cuadro. Al empezar a girar se fija
  // el eje en el modelo que está al centro de la vista o, si ahí no hay nada,
  // en el centro del proyecto; vista() hace orbitar la cámara alrededor de ese
  // punto (se queda quieto en pantalla). Se suelta al mover, acercar o encuadrar.
  function marco() {
    const d = direccion(), r = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize();
    return { d, r, u: new THREE.Vector3().crossVectors(r, d).normalize() };
  }
  function pivote() {
    eje = null;
    if (dentro() || elevacionAct) return false;   // dentro de una nave girar es mirar alrededor
    ndc.set(0, 0); ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(visiblesPicables().concat(suelos), false)[0];
    if (hit) eje = hit.point.clone();
    else { const k = caja(); eje = new THREE.Vector3(...W((k[0] + k[1]) / 2, (k[2] + k[3]) / 2, (k[4] + k[5]) / 2)); }
    return true;
  }
  function acerca(f, fx, fy) {
    // (vistas de IA: a pie de calle después de una vista, alejarse regresa a donde se estaba antes)
    if (f < 1 && IA && IA.alAlejar()) return;
    histTok++;
    eje = null;
    if (fx === undefined) { fx = 0.5; fy = 0.5; }
    // al llegar al tope del zoom la cámara sigue de frente: lo que mira avanza con ella y se mete al interior
    if (f > 1 && base.h / f < H_INT) {
      vueloTok++;
      const paso = Math.min(1.2, Math.max(0.3, Math.log(f) * 2.5));   // (m por golpe de rueda: se camina, no se salta)
      if (base.h > H_INT) { const P = puntoEn(fx, fy); base.c.sub(P).multiplyScalar(H_INT / base.h).add(P); base.h = H_INT; }
      // hacia donde apunta el cursor (en perspectiva) o al frente
      ndc.set(fx * 2 - 1, -(fy * 2 - 1)); ray.setFromCamera(ndc, cam);
      const dir = cam === camP ? ray.ray.direction.clone() : direccion();
      base.c.addScaledVector(dir, paso);
      alOjo();
      ponCamara(); return;
    }
    const h = Math.max(H_MIN, Math.min(H_MAX, base.h / f)), k = h / base.h;
    if (k === 1) return;
    const sobrePiso = camP.position.y >= 1.5;
    // el punto bajo el cursor se queda quieto: la cámara y lo que mira se le acercan
    const P = puntoEn(fx, fy);
    vueloTok++;   // la mano manda: se corta el vuelo
    base.c.sub(P).multiplyScalar(k).add(P);
    base.h = h;
    // saliendo de adentro con la mira hacia arriba (p. ej. desde una vista de IA), la mira baja poco a poco a la
    // elevación mínima mientras uno se aleja (llega a los 4 × H_INT): si no, la cámara se metía debajo del piso
    if (EL < EL_MIN && h > H_INT) {
      EL += (EL_MIN - EL) * Math.min(1, (h - H_INT) / (3 * H_INT));
      if (h >= 4 * H_INT) EL = EL_MIN;
      window.dispatchEvent(new Event('atlampa-camara'));
    }
    // (y al alejarse desde la calle mirando una fachada alta, el punto que se mira bajaba y la cámara con él: en
    // perspectiva el ojo no baja de 1.6 m, como adentro; si ya estaba bajo el piso —el sótano—, se deja)
    if (k > 1 && cam === camP && sobrePiso) alOjo();
    ponCamara();
  }
  function mueve(dfx, dfy) {
    histTok++;
    vueloTok++; eje = null;
    const d = direccion(), r = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(r, d).normalize();
    base.c.addScaledVector(r, -dfx * 2 * base.h * ASP).addScaledVector(u, dfy * 2 * base.h);
    ponCamara();
  }
  // dentro, la cámara no se hunde bajo el piso: el ojo queda a ≥ 1.6 m del suelo del predio
  function alOjo() {
    const camY = base.c.y - direccion().y * base.h / Math.tan(FOV / 2 * RAD);
    if (camY < 1.6) base.c.y += 1.6 - camY;
  }
  // caminar (WASD / Q E): adelante y de lado en horizontal, arriba en vertical; dentro, a pasos de 0.5 m
  function pasea(adelante, lado, arriba) {
    vueloTok++; eje = null;
    const d = direccion(), f = new THREE.Vector3(d.x, 0, d.z).normalize(), r = new THREE.Vector3().crossVectors(f, new THREE.Vector3(0, 1, 0));
    const paso = dentro() ? 0.5 : base.h * 0.1;
    base.c.addScaledVector(f, adelante * paso).addScaledVector(r, lado * paso).addScaledVector(new THREE.Vector3(0, 1, 0), arriba * paso);
    if (dentro()) alOjo();
    ponCamara();
  }
  function reencuadra() { vuelaA(); }
  function aspecto(a) { tamano(); if (a) ASP = a; ponCamara(); }
  let ultimoMs = 0;
  function capa(nombre, si) {
    const era = capas[nombre];
    capas[nombre] = !!si;
    if (nombre === 'instalacion-electrica' || nombre === 'instalacion-hidraulica') {
      infraAct = si ? nombre : (infraAct === nombre ? null : infraAct);
      visibles(); aplicaEstilo(); mueveInfra(ultimoMs || performance.now()); return;
    }
    if (nombre === 'color') { conColor = !!si; aplicaEstilo(); return; }
    if (nombre === 'esquema') { conEsquema = !!si; aplicaEstilo(); return; }
    if (nombre === 'estructura' && !si && enEstr) { enEstr = false; aplicaEstilo(); }
    if (nombre === 'corte') {
      corteFijo = !!si;
      actualizaCortes();
      camaraSegun(); if (era !== capas.corte) vuelaA();
      visibles(); gCorte.visible = !!si; if (si) armaCorte(); pide(); return;
    }
    visibles();
    if (nombre === 'paisaje') aplicaEstilo();
    if (nombre === 'sol' && era !== capas.sol) { solea(ultimoMs || performance.now()); vuelaA(); }
    if (nombre === 'personas' && si) camina(ultimoMs || performance.now());
    // (2026-12-10, Gabriel) con la circulación todo el modelo queda tenue (la vivienda se ve, pero no tapa la planta baja)
    if (nombre === 'circulacion' && CIRC) { CIRC.activa(!!si); if (tenueCirc !== !!si) { tenueCirc = !!si; aplicaEstilo(); } }
    if (nombre === 'nolli' && era !== capas.nolli) { if (si) armaNolli(); camaraSegun(); vuelaA(); }
    // Planta: la misma escena, vista desde arriba en ortográfica (la página pone la cámara cenital, norte arriba)
    if (nombre === 'planta' && era !== capas.planta) { camaraSegun(); vuelaA(); }
    if (ext.capa) ext.capa(nombre, !!si);
    aislaVisibles();
    pide();
  }
  // el contorno del corte: donde el plano y = CORTE_ALTO cruza cada triángulo de lo que se ve
  const gCorte = new THREE.Group(); gCorte.visible = false; escena.add(gCorte);
  function armaCorte() {
    while (gCorte.children.length) { const o = gCorte.children.pop(); o.geometry.dispose(); o.material.dispose(); }
    const h = CORTE_ALTO, y = h - 0.02, seg = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), M = new THREE.Matrix4(), P = [];
    const corta = (p, q, r) => {
      const v = [p, q, r], pts = [];
      for (let i = 0; i < 3; i++) {
        const u = v[i], w = v[(i + 1) % 3];
        if ((u.y - h) * (w.y - h) < 0) { const t = (h - u.y) / (w.y - u.y); pts.push(u.x + (w.x - u.x) * t, u.z + (w.z - u.z) * t); }
      }
      if (pts.length === 4) seg.push(pts[0], y, pts[1], pts[2], y, pts[3]);
    };
    escena.updateMatrixWorld(true);
    escena.traverse(o => {
      if (!o.isMesh || !o.material.uniforms || !o.material.uniforms.uCortePos || o.geometry.isInstancedBufferGeometry) return;
      for (let p = o; p; p = p.parent) if (!p.visible || p === gCorte || p === gNolli) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count;
      const n0 = o.isInstancedMesh ? o.count : 1;
      for (let k = 0; k < n0; k++) {
        if (o.isInstancedMesh) { o.getMatrixAt(k, M); M.premultiply(o.matrixWorld); } else M.copy(o.matrixWorld);
        for (let i = 0; i < n; i += 3) {
          const i0 = idx ? idx.getX(i) : i, i1 = idx ? idx.getX(i + 1) : i + 1, i2 = idx ? idx.getX(i + 2) : i + 2;
          a.fromBufferAttribute(pos, i0).applyMatrix4(M); b.fromBufferAttribute(pos, i1).applyMatrix4(M); c.fromBufferAttribute(pos, i2).applyMatrix4(M);
          if (Math.min(a.y, b.y, c.y) < h && Math.max(a.y, b.y, c.y) > h) corta(a, b, c);
        }
      }
    });
    // columnas (líneas verticales que cruzan el plano): un cuadrito de 0.5 m
    gCol.traverse(o => {
      if (!o.isLineSegments) return;
      const pos = o.geometry.attributes.position;
      for (let i = 0; i + 1 < pos.count; i += 2) {
        a.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, i + 1).applyMatrix4(o.matrixWorld);
        if (Math.hypot(a.x - b.x, a.z - b.z) < 0.01 && Math.min(a.y, b.y) < h && Math.max(a.y, b.y) > h) {
          const q = 0.25, s4 = [[-q, -q], [q, -q], [q, q], [-q, q]];
          for (let j = 0; j < 4; j++) { const u = s4[j], w = s4[(j + 1) % 4]; seg.push(a.x + u[0], y, a.z + u[1], a.x + w[0], y, a.z + w[1]); }
        }
      }
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(seg, 3));
    const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true }));
    m.renderOrder = 6; m.frustumCulled = false; gCorte.add(m);
  }
  // la cámara se va al encuadre nuevo (sol prendido o apagado) en 0.9 s
  /* La cámara vuela al encuadre (de la caja que toque) en dur ms. El zoom va
     en escala logarítmica (parejo a la vista) y, si el centro se mueve lejos
     para lo que se ve, la cámara sube un poco a medio camino (se ve de dónde
     viene y a dónde va). Zoom o mover con la mano cortan el vuelo. */
  let vueloTok = 0;
  function vuelaA(dur) {
    const de = { c: base.c.clone(), h: base.h };
    // (adentro se puede mirar hacia arriba; encuadrando, la mira vuelve a la elevación mínima en el vuelo: con la
    // mira hacia arriba, al alejarse la cámara se metía debajo del piso)
    const el0 = EL, el1 = Math.max(EL_MIN, EL);
    EL = el1;
    encuadra();
    const a = { c: base.c.clone(), h: base.h }, t0 = performance.now(), tok = ++vueloTok;
    dur = dur || 900;
    const salto = Math.min(0.9, de.c.distanceTo(a.c) / (2.5 * Math.max(de.h, a.h)));
    const suave = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    base = { c: de.c.clone(), h: de.h };
    (function paso(ms) {
      if (muerto || tok !== vueloTok) return;
      const t = Math.min(1, (ms - t0) / dur), k = suave(t);
      base = { c: de.c.clone().lerp(a.c, k), h: de.h * Math.pow(a.h / de.h, k) * (1 + salto * Math.sin(Math.PI * k)) };
      EL = el0 + (el1 - el0) * k;
      ponCamara();
      if (t < 1) requestAnimationFrame(paso); else { base = a; EL = el1; ponCamara(); if (el1 !== el0) window.dispatchEvent(new Event('atlampa-camara')); }
    })(t0);
  }
  // la cámara de otra escena (al cambiar de apartado): se arranca de ella y se vuela al encuadre
  function camara(c) {
    if (!c) return { c: base.c.toArray(), h: base.h };
    base = { c: new THREE.Vector3().fromArray(c.c), h: c.h };
    ponCamara();
    vuelaA(1300);
  }
  // Ocultar una parte de lo propuesto ('vivienda', 'comercio', 'industria',
  // 'cultura', 'aro', 'paisajismo', 'estacionamiento'); oculta(ap) sin si: ¿está oculta?
  const ocultos = new Set();
  function oculta(ap, si) {
    if (si === undefined) return ocultos.has(ap);
    if (si) ocultos.add(ap); else ocultos.delete(ap);
    visibles(); pide();
  }
  function seleccion(t) { resalta = t; espacioAct = null; aplicaEstilo(); visibles(); }
  // inspeccionar la estructura: lo demás en contorno (mostrarla nada más no cambia lo demás)
  function inspeccionaEstructura(si) { enEstr = !!si; aplicaEstilo(); visibles(); pide(); }
  function espacio(e) { espacioAct = e; if (e) resalta = null; aplicaEstilo(); }
  function solea(ms) {
    ultimoMs = ms;
    if (!capas.sol || !HOY_P.length) return;
    const h0 = HOY_P[0][0], h1 = HOY_P[HOY_P.length - 1][0], h = h0 + (h1 - h0) * ((ms % CICLO_SOL) / CICLO_SOL), q = G.solEn(DIA_HOY, h);
    const p = enCielo(Math.max(0, q.alt), q.az, R_SOL);
    sol.position.set(p[0], p[1], p[2]);
    const hh = Math.floor(h), mm = Math.floor((h - hh) * 60);
    horaSol.el.textContent = 'hoy ' + hh + ':' + (mm < 10 ? '0' : '') + mm;
    horaSol.p = [p[0], p[1] + 9, p[2]];
    pide();
  }
  // el estacionamiento: un sótano resaltado (0: todos)
  function sotano(k) {
    estNivel = k;
    estLineas.forEach((l, i) => { l.material = l.material.clone(); l.material.opacity = !k || k === i + 1 ? (k ? 0.9 : 0.4) : 0.08; });
    pide();
  }
  // Separar niveles del estacionamiento: cada sótano baja 6 m más que el de arriba
  function separa(si) {
    estLineas.forEach((l, i) => { l.position.y = si ? -(i + 1) * 6 : 0; });
    estRampas.forEach((g, i) => { g.position.y = si ? -(i + 1) * 6 : 0; });
    if (ESC === 'estacionamiento') { encuadra(); ponCamara(); }
    pide();
  }
  function apartadoEn(ev) {
    if (!ev || ev.clientX === undefined) return null;
    const r = lienzo.getBoundingClientRect();
    ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(visiblesPicables(), false)[0];
    return hit ? hit.object.userData.ap : null;
  }

  /* ----- armar y desarmar: se dibuja como a mano (ver DIB_GLSL) -----
     Una animación a la vez (la nueva corta a la anterior). arma: las líneas se
     trazan y luego las caras se rellenan, en un barrido radial que empieza en
     el apartado (o de donde se viene); desarma: al revés, de lo lejano hacia
     el apartado al que se va. */
  let animTok = 0;
  function anima(dur, f, listo) {
    const tok = ++animTok;
    // con la pestaña oculta no hay cuadros (requestAnimationFrame se detiene): se termina de una vez
    if (document.hidden) { f(1); pide(); if (listo) listo(); return; }
    const t0 = performance.now();
    (function paso(ms) {
      if (muerto || tok !== animTok) return;
      const t = Math.min(1, Math.max(0, (ms - t0) / dur));
      f(t); pide();
      if (t < 1) requestAnimationFrame(paso); else if (listo) listo();
    })(t0);
  }
  // barrido: { radial, O (mundo), V } → el canal U; luego se traza (o se borra) en dur ms
  function dibuja(U, b, dur, listo, borra) {
    U.uDib.value.z = b.radial ? 1 : 0; U.uDibO.value.copy(b.O); U.uDibV.value.copy(b.V);
    const avance = a => { U.uDib.value.x = Math.min(1, a / 0.7); U.uDib.value.y = Math.max(0, Math.min(1, (a - 0.32) / 0.68)); };
    avance(borra ? 1 : 0);
    anima(dur, t => avance(borra ? 1 - t : t), () => { avance(borra ? 0 : 1); if (listo) listo(); });
  }
  // radial desde el centro de la caja k [u0, u1, v0, v1, …] hasta la esquina más lejana del bloque
  function barridoDesde(k) {
    const cu = (k[0] + k[1]) / 2, cv = (k[2] + k[3]) / 2;
    const r1 = Math.max(...[[S.u0, S.v0], [S.u1, S.v0], [S.u0, S.v1], [S.u1, S.v1]].map(q => Math.hypot(q[0] - cu, q[1] - cv)));
    return { radial: true, O: new THREE.Vector3(...W(cu, cv, 0)), V: new THREE.Vector3(Math.min(r1 * 0.12, 12), r1, 0) };
  }
  // de abajo hacia arriba (y un poco en diagonal) sobre la caja k: como se dibuja una axonometría
  function barridoSube(k) {
    const O = new THREE.Vector3(k[0] - CEN[0], k[4], -(k[3] - CEN[1])), t = new THREE.Vector3(k[1] - k[0], k[5] - k[4], k[3] - k[2]);
    const w = new THREE.Vector3(0.3, 1, 0.3);
    return { radial: false, O, V: w.multiplyScalar(1 / Math.max(1, w.dot(t))) };
  }
  // termina de golpe cualquier armado a medias (la página lo pide si la animación no acabó a tiempo)
  function completa() { animTok++; DIB.base.uDib.value.x = 1; DIB.base.uDib.value.y = 1; pide(); }
  function arma(desde, dur, listo) { dibuja(DIB.base, barridoDesde(desde ? cajaAp(desde) : caja()), dur || 1400, listo); }
  function desarma(ap, dur, listo) { dibuja(DIB.base, barridoDesde(ap ? cajaAp(ap) : caja()), dur || 450, listo, true); }

  /* ----- aislar un uso -----
     aisla(ap): se queda sólo ese uso (todo lo demás se quita), la cámara vuela
     a encuadrarlo y se dibuja de nuevo, de abajo hacia arriba. Sus partes
     (PARTES[ap]) se ocultan o se desplazan (despiece) por separado.
     aisla(null): todo regresa y se vuelve a dibujar desde lo que estaba aislado.
     (La página pone la axonometría: perspectiva(false).) */
  function gruposDe(ap) {
    if (BIM && gBIM[ap]) {
      if (ap === 'estacionamiento') return [gEst, ...gBIM[ap]];
      // el mercado: la envolvente de Revit y, dentro, lo del Rhino (puestos, plataformas, patios, PB sur)
      if (ap === 'comercio') return gBIM[ap].concat(piezas.filter(p => p.ap === 'comercio' && /^mercado-/.test(p.g.name) && !p.g.userData.oculto).map(p => p.g));
      return gBIM[ap].slice();
    }
    if (ap === 'comercio' && MERCADO) return piezas.filter(p => /^mercado-|^cinta$/.test(p.g.name)).map(p => p.g);
    // la nave norte abierta: el mercado sin la nave sur (ni su planta baja, planta alta y acero) ni las columnas de la vivienda, y el aro (sin la cinta)
    if (ap === 'nave-norte' && MERCADO) return piezas.filter(p => (/^mercado-/.test(p.g.name) && !/^mercado-(pa|vivienda|sur-.*)$/.test(p.g.name)) || (p.ap === 'aro' && p.g.name !== 'cinta')).map(p => p.g);
    if (ap === 'vivienda') return gMods.slice();
    if (ap === 'paisajismo') return [gPai, gPlantas];
    if (ap === 'estacionamiento') return [gEst];
    return piezas.filter(p => p.ap === ap && !p.g.userData.oculto).map(p => p.g);
  }
  const mueve3 = pt => !pt.grupo && !!(pt.dir || pt.objs.some(o => o.userData.dir));
  // (la de la parte manda: un mismo grupo se mueve distinto en el mercado y en la nave norte abierta)
  function dirDe(pt, o) { return pt.dir || o.userData.dir || [0, 0, 0]; }
  // dónde va cada grupo de una parte: el despiece (dir · k)
  function coloca(pt, o, k) { const d = dirDe(pt, o); o.position.set(d[0] * k, d[1] * k, d[2] * k); }
  // la caja (u, v, z) de lo que se ve de lo aislado (con las partes donde estén o donde van a quedar)
  function cajaAislado(final) {
    const b = new THREE.Box3(), bb = new THREE.Box3(), guarda = [];
    if (final) aisl.partes.forEach(pt => { if (!pt.grupo) pt.objs.forEach(o => { guarda.push([o, o.position.clone()]); coloca(pt, o, pt.desplazado ? 1 : 0); }); });
    aisl.grupos.forEach(g => {
      g.updateMatrixWorld(true);
      g.traverse(o => {
        if (!o.geometry || o.geometry.isInstancedBufferGeometry || o.isInstancedMesh) return;
        for (let p = o; p && p !== raizG; p = p.parent) if (!p.visible) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        b.union(bb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld));
      });
    });
    guarda.forEach(([o, p]) => { o.position.copy(p); o.updateMatrixWorld(true); });
    if (b.isEmpty()) return cajaAp(aisl.ap);
    return [b.min.x + CEN[0], b.max.x + CEN[0], CEN[1] - b.max.z, CEN[1] - b.min.z, b.min.y, b.max.y];
  }
  function partes() {
    return aisl ? aisl.partes.map(pt => ({ id: pt.id, nombre: pt.nombre, oculto: pt.oculto, desplazado: pt.desplazado, mueve: mueve3(pt) })) : null;
  }
  // todo a su lugar (sin despiece)
  function reiniciaPartes(ocultas) {
    aisl.partes.forEach(pt => { pt.desplazado = false; pt.k = 0; pt.oculto = ocultas ? pt.oculta : false; pt.objs.forEach(o => o.position.set(0, 0, 0)); });
  }
  function aisla(ap) {
    if (!ap) {
      if (!aisl) return null;
      limpiaExplosionUso();
      limpiaCorteUso();
      const k = aisl.caja;
      reiniciaPartes(false);
      aisl = null; despTok++;
      etapaVivienda4 = 'predio';
      aplicaEstilo(); visibles();
      vuelaA(1100);
      dibuja(DIB.base, barridoDesde(k), 1400);
      return null;
    }
    const grupos = gruposDe(ap);
    if (!grupos.length) return null;
    limpiaExplosionUso();
    limpiaCorteUso();
    if (aisl) reiniciaPartes(false);   // (de un aislado a otro: lo movido regresa)
    aisl = { ap, grupos: new Set(grupos), partes: PARTES[ap] || [] };
    etapaVivienda4 = ap === 'vivienda' ? 'vivienda' : 'predio';
    reiniciaPartes(true);
    aplicaEstilo(); visibles();
    aisl.caja = cajaAislado();
    vuelaA(1000);
    dibuja(DIB.base, barridoSube(aisl.caja), 1700);
    return partes();
  }
  /* una parte: { oculto, desplazado }; despiece(si): todas las que se mueven.
     El desplazamiento se anima (750 ms); con el despiece completo la cámara
     se abre para que quepa todo. */
  let despTok = 0;
  function despliega(encuadrar) {
    if (!aisl) return;
    const tok = ++despTok, t0 = performance.now(), de = aisl.partes.map(pt => pt.k);
    if (encuadrar) { aisl.caja = cajaAislado(true); vuelaA(800); }
    (function paso(ms) {
      if (muerto || tok !== despTok || !aisl) return;
      const t = Math.min(1, (ms - t0) / 750), e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      aisl.partes.forEach((pt, i) => {
        if (pt.grupo) return;
        pt.k = de[i] + ((pt.desplazado ? 1 : 0) - de[i]) * e;
        pt.objs.forEach(o => coloca(pt, o, pt.k));
      });
      pide();
      if (t < 1) requestAnimationFrame(paso);
      else if (!encuadrar) aisl.caja = cajaAislado();
    })(t0);
  }
  function ponParte(id, c) {
    const pt = aisl && aisl.partes.find(p => p.id === id);
    if (!pt) return partes();
    if (c.oculto !== undefined) { pt.oculto = !!c.oculto; visibles(); pide(); }
    if (c.desplazado !== undefined && mueve3(pt)) { pt.desplazado = !!c.desplazado; despliega(false); }
    return partes();
  }
  function despiece(si) {
    if (!aisl) return null;
    aisl.partes.forEach(pt => { if (mueve3(pt)) pt.desplazado = !!si; });
    despliega(true);
    return partes();
  }
  // Progreso continuo del despiece de los niveles reales de vivienda.
  // Reutiliza los grupos por piso y sus direcciones; no cambia la geometría fuente.
  function separaPisos(progreso) {
    if (!aisl || aisl.ap !== 'vivienda') return { ok: false, reason: 'vivienda_no_aislada' };
    const pisos = aisl.partes.filter(pt => BIM ? /^bim-n\d+(?:-(?:sur|norte))?$/.test(pt.id) : /^n[0-7]$/.test(pt.id));
    if (new Set(pisos.map(pt => BIM ? Number(pt.id.match(/^bim-n(\d+)/)[1]) : Number(pt.id.slice(1)))).size !== (BIM ? 12 : 8))
      return { ok: false, reason: 'niveles_incompletos', levels: pisos.map(pt => pt.id) };
    const antes = pisos.some(pt => pt.k > 0);
    ++despTok; // interrumpe una animación previa del botón Despiece
    pisos.forEach(pt => {
      pt.k = progreso;
      pt.desplazado = progreso > 0;
      pt.objs.forEach(o => coloca(pt, o, progreso));
    });
    if (progreso > 0 && !antes) { aisl.caja = cajaAislado(true); vuelaA(800); }
    else if (progreso === 0 && antes) { aisl.caja = cajaAislado(); vuelaA(800); }
    pide();
    return { ok: true, progress: progreso, levels: pisos.map(pt => pt.id) };
  }
  function progresoPisos() {
    if (!aisl || aisl.ap !== 'vivienda') return 0;
    const pisos = aisl.partes.filter(pt => BIM ? /^bim-n\d+(?:-(?:sur|norte))?$/.test(pt.id) : /^n[0-7]$/.test(pt.id));
    return pisos.length ? Math.max(...pisos.map(pt => pt.k)) : 0;
  }

  function aislaPiso4Sur() {
    if (!detalle4 || !BIM || !gBIM.viviendaSur4 || gBIM.viviendaSur4.length !== 4)
      return { ok: false, reason: 'piso_sur_no_disponible', hasDetail: !!detalle4,
        hasBim: !!BIM, groupCount: gBIM.viviendaSur4?.length || 0 };
    if (!aisl || aisl.ap !== 'vivienda') return { ok: false, reason: 'vivienda_no_aislada' };
    ++despTok;
    reiniciaPartes(false);
    aisl.grupos = new Set(detalle4.floorGroups());
    aisl.partes = [];
    etapaVivienda4 = 'piso';
    visibles();
    aisl.caja = cajaAislado();
    vuelaA(900);
    pide();
    return { ok: true, floor: 4, volume: 'sur', elevation: 20.5431,
      apartments: detalle4.apartmentIds() };
  }
  function enfocaDetalle(grupos, etapa) {
    aisl.grupos = new Set(grupos);
    aisl.partes = [];
    etapaVivienda4 = etapa;
    visibles();
    aisl.caja = cajaAislado();
    vuelaA(850);
    pide();
  }
  function aislaDepartamento(id) {
    if (!aisl || aisl.ap !== 'vivienda' || etapaVivienda4 !== 'piso')
      return {ok:false,reason:'piso_no_aislado'};
    const r=detalle4.selectApartment(id);
    if (r.ok) enfocaDetalle(r.groups,'departamento');
    return r.ok ? {ok:true,id:r.id,wallIds:r.wallIds} : r;
  }
  function aislaMuro(id) {
    if (!aisl || etapaVivienda4 !== 'departamento')
      return {ok:false,reason:'departamento_no_aislado'};
    const r=detalle4.selectWall(id);
    if (r.ok) enfocaDetalle(r.groups,'muro');
    return r.ok ? {ok:true,id:r.id,name:r.name} : r;
  }
  function explotaMuro() {
    if (!aisl || etapaVivienda4 !== 'muro') return {ok:false,reason:'muro_no_aislado'};
    const r=detalle4.explodeWall();
    if (r.ok) enfocaDetalle(r.groups,'capas');
    return r.ok ? {ok:true,id:r.id,layers:r.layers} : r;
  }

  // Aparta los programas del proyecto hacia ambos lados de la vista.
  // Se mueven grupos de representación; los vértices fuente permanecen intactos.
  let lateral = null, progresoLateral = 0;
  function separaLados(progreso) {
    if (ESC !== 'general' || aisl) return { ok: false, reason: 'requires_general_unisolated' };
    if (!Number.isFinite(progreso) || progreso < 0 || progreso > 1)
      return { ok: false, reason: 'invalid_progress' };
    if (!lateral && progreso > 0) {
      cam.updateMatrixWorld(true);
      const derecha = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      derecha.y = 0; derecha.normalize();
      const programas = ['vivienda', 'comercio', 'industria', 'cultura', 'aro'];
      const entradas = programas.map(ap => {
        const grupos = piezas.filter(p => p.ap === ap && p.g.visible && !p.g.userData.oculto).map(p => p.g);
        const cajaGrupo = new THREE.Box3();
        grupos.forEach(g => cajaGrupo.expandByObject(g));
        return { ap, grupos, centro: cajaGrupo.isEmpty() ? null : cajaGrupo.getCenter(new THREE.Vector3()) };
      }).filter(e => e.centro && e.grupos.length);
      if (entradas.length < 2) return { ok: false, reason: 'insufficient_programs' };
      entradas.sort((a, b) => a.centro.dot(derecha) - b.centro.dot(derecha));
      lateral = entradas.map((e, i) => ({ ap: e.ap,
        grupos: e.grupos.map(g => ({ g, posicion: g.position.clone() })),
        desplazamiento: (i - (entradas.length - 1) / 2) * 12,
        derecha: derecha.clone() }));
    }
    if (lateral) lateral.forEach(e => e.grupos.forEach(({ g, posicion }) =>
      g.position.copy(posicion).addScaledVector(e.derecha, e.desplazamiento * progreso)));
    progresoLateral = progreso;
    pide();
    const programas = lateral ? lateral.map(e => e.ap) : [];
    if (progreso === 0) lateral = null;
    return { ok: true, progress: progreso, programs: programas };
  }

  /* ----- la nave norte bajo el cursor -----
     ¿El rayo toca primero algo de la nave norte del mercado (userData.norte en
     él o en sus grupos)? El doble clic la abre (aisla('nave-norte')). */
  function naveNorteEn(ev) {
    if (!MERCADO || !ev || ev.clientX === undefined) return false;
    const r = lienzo.getBoundingClientRect();
    ndc.set((ev.clientX - r.left) / r.width * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects(visiblesPicables(), false)[0];
    for (let o = hit ? hit.object : null; o; o = o.parent) if (o.userData.norte) return true;
    return false;
  }
  function destruye() {
    muerto = true; ESCENAS_EST.delete(aplicaEstilo);
    if (IA) IA.destruye();
    if (RENDER) RENDER.destruye();
    if (ext.destruye) ext.destruye();
    if (texto) texto.destruye();
    // (las geometrías de la CACHE se quedan para la próxima escena; el lienzo y el renderer, también)
    escena.traverse(o => {
      if (o.geometry && !o.geometry.userData.fija) o.geometry.dispose();
      if (o.material) [].concat(o.material).forEach(m => m.dispose());
    });
    Object.values(MATS).forEach(m => m.dispose()); Object.values(ARISTAS).forEach(m => m.dispose()); Object.values(LINEAS).forEach(m => m.dispose());
    renderer.renderLists.dispose();
    capaRot.remove(); lienzoEsq.remove(); lienzoSeccion.remove();
  }
  function cambiaEstilo(n) {
    if (!ESTILOS[n]) return;
    estilo = ESTILOS[n];
    aplicaEstilo();
    lineasRevit();
  }
  let persp = true;
  // en planta y en el Nolli, siempre ortográfica
  function camaraSegun() { cam = elevacionAct || capas.nolli || capas.planta || capas.corte ? camO : persp ? camP : camO; }
  /* De la axonométrica a la perspectiva (y de regreso) sin salto, con suave: la perspectiva arranca lejísimos y con
     lente larguísima (se ve igual que la axonométrica) y se acerca mientras la lente se abre, con la misma media
     altura en el punto que mira (el «vértigo» del cine). MORF reparte la tangente del fov: así lo que crece lo de
     cerca va parejo. Al revés, se cierra y al final pasa a la axonométrica. Devuelve cuándo acaba (morfListo). */
  let morfTok = 0, morfP = Promise.resolve();
  const MORF_MS = 950;
  function perspectiva(si, suave) {
    si = !!si;
    const tok = ++morfTok, fija = elevacionAct || capas.nolli || capas.planta || capas.corte;
    const de = cam === camP ? MORF : 0, a = si ? 1 : 0;
    if (!suave || fija || de === a) { persp = si; MORF = 1; camaraSegun(); ponCamara(); morfP = Promise.resolve(); return morfP; }
    persp = true; camaraSegun();
    const dur = MORF_MS * Math.abs(a - de), t0 = performance.now();
    const e = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    morfP = new Promise(res => {
      (function paso(ms) {
        if (muerto || tok !== morfTok) { res(); return; }
        const k = Math.min(1, Math.max(0, (ms - t0) / dur));
        MORF = de + (a - de) * e(k);
        if (k < 1) { ponCamara(); requestAnimationFrame(paso); return; }
        MORF = 1; persp = si; camaraSegun(); ponCamara(); res();
      })(t0);
    });
    return morfP;
  }
  function elevacionModo(si, lado) {
    elevacionAct = !!si;
    if (['norte', 'sur', 'este', 'oeste'].includes(lado)) fachadaAct = lado;
    ELEV_ACT.value = elevacionAct ? 1 : 0;
    lienzoSeccion.style.display = elevacionAct ? '' : 'none';
    actualizaElevacion(); camaraSegun(); visibles(); aplicaEstilo(); encuadra(); ponCamara();
  }

  /* ----- extras (atlampa-3d-ctx.js) -----
     ext = EXTRAS.crea(api): lo que el motor les presta (herramientas de
     geometría, piezas, materiales, capas, cámara, el canal de dibujo del
     contexto). Devuelve, si quiere:
       capa(nombre, si)  · vista(x) (0 sitio → 1 contexto) · fluye(ms)
       preparaContexto(listo) · listo() · pinta(cam) (rótulos HTML) · destruye() */
  /* ----- la vista renderizada (atlampa-render.js): «Renderizar» en el menú ----- */
  const RENDER = window.AtlampaRender ? window.AtlampaRender.crea(THREE, { renderer, escena, pide, aroBarandal: k => (k === 'cinta' ? CINTA_BARANDAL : ARO_BARANDAL) }) : null;
  /* ----- las vistas de IA (atlampa-vistas-ia.js): sólo con el render ----- */
  const IA = window.AtlampaVistasIA && RENDER ? window.AtlampaVistasIA.crea(THREE, {
    renderer, escena, pide, trabajo, render: RENDER, camara: () => cam, camP, camaraIA, estadoIA, fovIA, morfListo: () => morfP, H_INT, EL_MIN, VER
  }) : null;
  /* ----- Diagramas › Circulación (atlampa-circulacion.js): la simulación de 3 meses ----- */
  CIRC = window.AtlampaCirculacion ? window.AtlampaCirculacion.crea(THREE, { escena, pide, W, VER }) : null;
  const texto = TEXTO_MOD ? TEXTO_MOD.creaTexto({ THREE, trabajo, pide }) : null;
  const ext = EXTRAS && EXTRAS.crea ? EXTRAS.crea({
    THREE, G, W, rect, circ, ccw, Malla, Lineas, tapa, muros, prisma, pieza, pon, ponLineas, material, arista, linea,
    escena, raizG, capaRot, trabajo, capas, pide, aplicaEstilo, ESTILOS, PROGRAMA, GENERAL, ESC,
    matAtlas, mallaAtlas, veg: VEG, matArbol, matArbusto, especieEn, dib: DIB.ctx,
    // pinta un cuadro ya (para que la tarjeta de video suba lo recién armado antes de usarlo)
    calienta: () => { if (!muerto) renderer.render(escena, cam); },
    camara: () => cam, X: () => X, texto, AUTOS, LODU
  }) || {} : {};

  /* ----- Modo historia (atlampa-historia.js): se carga al entrar -----
     La presentación vuela la cámara entre estados {c (mundo), h, az, el}, con
     la misma curva y el mismo «salto» que vuelaA; cualquier movimiento a mano
     (vista, acerca, mueve) corta el vuelo. */
  let HIST = null, histPinta = null, histTok = 0;
  function camaraEstado() { return { c: [base.c.x, base.c.y, base.c.z], h: base.h, az: AZ, el: EL }; }
  function camaraA(a, dur, listo) {
    eje = null; vueloTok++;
    const tok = ++histTok, de = { c: base.c.clone(), h: base.h, az: AZ, el: EL };
    const c1 = new THREE.Vector3(a.c[0], a.c[1], a.c[2]), h1 = a.h, el1 = Math.max(EL_MIN, Math.min(EL_MAX, a.el));
    const daz = ((((a.az - de.az) % 360) + 540) % 360) - 180;
    dur = dur || 1600;
    const salto = Math.min(0.55, de.c.distanceTo(c1) / (2.5 * Math.max(de.h, h1)));
    const suave = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2, t0 = performance.now();
    (function paso(ms) {
      if (muerto || tok !== histTok) return;
      const t = Math.min(1, Math.max(0, (ms - t0) / dur)), k = suave(t);
      base = { c: de.c.clone().lerp(c1, k), h: de.h * Math.pow(h1 / de.h, k) * (1 + salto * Math.sin(Math.PI * k)) };
      AZ = (((de.az + daz * k) % 360) + 360) % 360; EL = de.el + (el1 - de.el) * k;
      ponCamara();
      if (t < 1) requestAnimationFrame(paso); else if (listo) listo();
    })(t0);
  }
  async function historia() {
    if (!HIST) {
      const mod = await import('./atlampa-historia.js' + (VER ? '?' + VER : ''));
      HIST = await mod.crea({
        THREE, G, W, CEN, rect, ccw, Malla, Lineas, tapa, tapaHueco, muros, prisma, pon, ponLineas, material, linea, arista, canalPropio, copiaConCanal,
        raizG, escena, trabajo, pide, aplicaEstilo, ESTILOS, dib: DIB.ctx, personas: PERSONAS_MOD && PERSONAS_DAT ? { mod: PERSONAS_MOD, datos: PERSONAS_DAT } : null, matAtlas, mallaAtlas, veg: VEG,
        camara: () => cam, camaraEstado, camaraA, alPintar: f => { histPinta = f; }, texto, AUTOS, LODU
      });
    }
    return HIST;
  }

  // arranque
  tamano();
  visibles();
  aplicaEstilo();
  vista(0, AZ, EL);

  return {
    vista, solea, desarma, arma, completa, fondoPendiente: () => FONDO.length, destruye, apartadoEn, oculta, sotano, acerca, mueve, pivote, reencuadra, aspecto, capa, seleccion, espacio, inspeccionaEstructura, elevacionModo, historiaModo,
    historia, camaraEstado, camaraA, camaraIA, personaGuia, historiaCorta: () => { histTok++; },
    aisla, partes, ponParte, despiece, aislado: () => aisl ? aisl.ap : null, camara, corta,
    naveNorteEn, apartamentoEn: ev => etapaVivienda4 === 'piso' ? detalle4.apartmentAt(ev) : null,
    muroEn: ev => etapaVivienda4 === 'departamento' ? detalle4.wallAt(ev) : null,
    aislaDepartamento, aislaMuro, explotaMuro, etapaDetalle: () => etapaVivienda4,
    depura: () => ({ info: renderer.info.render, lod: LODU, escena, capas, elevacion: elevacionAct, fachada: fachadaAct, camaraOrtogonal: cam === camO }),
    preparaContexto(listo) { if (ext.preparaContexto) ext.preparaContexto(listo); else if (listo) listo(); },
    contextoListo: () => !ext.listo || ext.listo(), separa, separaPisos, progresoPisos, aislaPiso4Sur,
    pisosVer, verPisos, subusosLeyenda, resaltaSubuso, subusoEn, subusoResaltado: () => resaltado,
    subusos: () => { const r = {}; raizG.traverse(o => { const d = o.isMesh && o.material && o.material.userData; if (d && d.subuso) { const k = d.subAp + '/' + d.subuso; r[k] = (r[k] || 0) + o.geometry.attributes.position.count / 3; } }); return r; },
    separaLados, progresoLateral: () => progresoLateral, pisosUso, aislaPisoUso, separaPisosUso, zonasProvisionales, aislaZonaProvisional,
    fluye(ms) { mueveInfra(ms); if (ext.fluye) ext.fluye(ms); }, camina, precarga() {}, suelo() {},
    minimapa: G.minimapa, limitesElevacion: [EL_MIN, EL_MAX], limitesDentro: EL_DENTRO, dentro, pasea, escena: ESC, tipos: MOD ? MOD.tipos : [],
    aumento: () => 1, azimut: () => AZ, elevacion: () => EL, estilo: cambiaEstilo, perspectiva, estilos: Object.keys(ESTILOS), motor: '3d',
    // (2026-12-02: el render se prende con el fondo ya terminado —el reparto por subuso cambia las mallas del Revit; si el
    // render las tomaba antes, el aro del Revit de cultura se quedaba blanco encima del aro—)
    render: si => { if (si && RENDER && FONDO.length) { while (FONDO.length) FONDO.shift()(); aplicaEstilo(); } if (!si && IA) IA.suelta(); const r = RENDER ? RENDER.activa(si) : false; if (IA) IA.conRender(r); visibles(); pide(); return r; },
    renderActivo: () => !!(RENDER && RENDER.activo()), renderAjuste: () => RENDER, vistasIA: () => IA
  };
}

window.Atlampa3D = { crea, ESTILOS, VEG, vegPropuesta: k => { VEGM.ponActiva(k); ESCENAS_EST.forEach(f => f()); return VEGM.PROPUESTA[VEGM.activa()].nombre; } };   // (VEG: para revisar la vegetación desde la consola)
