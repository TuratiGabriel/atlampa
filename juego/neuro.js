// Modelo neuro del juego: ESTÍMULOS del lugar → ESTADOS del cuerpo → MEDALLAS (= estrategias).
// Fuentes = dirección del efecto (respaldada). Coeficientes = SUPUESTO DE JUEGO, calibrables; no son datos clínicos.
// Estrategias = SUPUESTO: derivadas del prototipo; Gabriel confirma cuáles son las formales del proyecto.
//
// ESTÍMULOS (0..1, medidos en la posición del jugador cada cuadro)
//  calor      carga térmica exterior ~ UTCI (Bröde et al. 2012): asfalto/sol pleno ≈ estrés fuerte; sombra+verde ≈ sin estrés.
//  ruido      nivel sonoro relativo; calle ≈ 70 dB(A) → 1, patio interior ≈ 50 → 0.3 (OMS 2018: tránsito > 53 dB Lden daña).
//  verde      vista verde/biofilia: fracción de copas y pasto en el entorno (Ulrich 1984, 1991 SRT).
//  agua       cercanía a agua visible y audible (Völker y Kistemann 2011, "blue space").
//  refugio    prospecto-refugio: cubierta o espalda protegida con vista larga (Appleton 1975; Dosen y Ostwald 2016).
//  gente      aglomeración percibida, personas a < 4 m (Evans y Wener 2007, densidad → estrés).
//  demanda    exigencia de atención dirigida: tráfico, cruce, bordes peligrosos (Kaplan 1995 ART).
//  comida     alcance a puesto de comida del mercado.
//  asiento    banca o lugar de estancia a mano.
//
// ESTADOS (0 = bien … 1 = mal), dinámica de primer orden: dE/dt = Σ subida·estímulo − bajada·alivio
//  calorCorp  temperatura corporal sentida; sigue al calor exterior con retardo (τ ≈ 2 s ya en juego.js).
//  estres     eje HPA, proxy cortisol salival/VFC. Sube con calor, ruido, gente; baja con verde, agua, refugio.
//             (Hunter et al. 2019: 20–30 min en naturaleza → mayor caída de cortisol; aquí comprimido a minutos de juego.)
//  atencion   fatiga de atención dirigida (ART). Sube con demanda y ruido; la restaura "fascinación suave": verde, agua.
//             (Berman et al. 2008: caminar en parque mejora la atención dirigida frente a calle.)
//  fatiga     física: sube al caminar/correr y con calor; baja sentado o a la sombra.
//  hambre     sube con el tiempo y el esfuerzo; baja al comer en el mercado.
//  sueno      presión homeostática (Borbély 1982, proceso S): sube con el día; sólo baja en la recámara fresca y oscura.
//  actividad  actividad física acumulada (al revés: 0 = nada … 1 = mucha, es BUENO). Sube al correr (Gabriel) y,
//             poco, al caminar; no baja en el día. Tasas SUPUESTO: una vuelta corriendo bajo el aro ≈ 0.9.
//
// SALIDA SIN TEXTO (regla v1): cada estado se ve o se siente, nunca se lee.
//  calorCorp → calima, balance cálido, brillo en bordes (ya en motor.js).
//  estres    → túnel de visión (viñeta) + desaturación + pulso del mando a ritmo cardiaco.
//  atencion  → la periferia pierde nitidez (pendiente).
//  fatiga    → paso más lento y cabeceo más pesado.
//  hambre    → (pendiente) el mercado “llama”: olor = partículas de vapor, color cálido.
//  sueno     → parpadeo lento, viñeta oscura al final del día (pendiente).

export const ESTADOS = ['calorCorp', 'estres', 'atencion', 'fatiga', 'hambre', 'sueno', 'actividad'];
export const POSITIVOS = new Set(['actividad']); // estados donde más es mejor

// por segundo de juego; sube[k] multiplica el estímulo, baja[k] el alivio; base < 0 = recuperación propia en calma
// calorX = calor por encima de confort (0.35 ≈ límite UTCI 'sin estrés térmico' en esta escala, supuesto)
const DIN = {
  estres: { base: -0.002, sube: { calorX: 0.008, ruido: 0.004, gente: 0.004, demanda: 0.004 }, baja: { verde: 0.007, agua: 0.006, refugio: 0.005 } },
  atencion: { base: -0.002, sube: { demanda: 0.010, ruido: 0.004 }, baja: { verde: 0.008, agua: 0.006 } },
  fatiga: { base: 0.0, sube: { marcha: 0.004, carrera: 0.012, calorX: 0.004 }, baja: { asiento: 0.03, refugio: 0.004, quieto: 0.004 } },
  hambre: { base: 0.0015, sube: { carrera: 0.002 }, baja: { comida: 0.08 } },
  sueno: { base: 0.0008, sube: {}, baja: { recamara: 0.05 } },
  actividad: { base: 0, sube: { marcha: 0.001, carrera: 0.012 }, baja: {} },
};

// MEDALLAS = 7 CATEGORÍAS del proyecto (Gabriel, 2026-12-07): espacio público, paisajismo, bioclimática, funciones,
// arte y cultura, conectividad (2 Ecobici junto al predio, llegada desde Buenavista) y ocio (se gana cuando se acumulan varias).
// Cada LOGRO suma a una categoría. Los de zona se ganan solos (estado que mejora estando dentro, umbral = caída mínima);
// los de acción o paso de historia los otorga juego.js con neuro.otorga(id). h = historias donde aparece (sin h = en todas).
export const CATEGORIAS = ['espacio-publico', 'paisajismo', 'bioclimatica', 'funciones', 'arte-cultura', 'conectividad', 'ocio'];
export const ESTRATEGIAS = [
  // residente que vuelve a casa
  { id: 'primeros-pasos', cat: 'espacio-publico', h: ['residente'], estado: 'calorCorp', umbral: 0.15, mueve: 'plaza que el aro le cortó a las naves: quieta, fresca, arbolada' },
  { id: 'banca', cat: 'paisajismo', h: ['residente', 'oficinista'], accion: true, mueve: 'sentarse bajo la copa: parpadeo lento, estrés −25 %' },
  { id: 'comer', cat: 'funciones', h: ['residente', 'oficinista'], accion: true, mueve: 'comprar y comer en un local del mercado: hambre↓, humor a amarillo' },
  { id: 'depa-fresco', cat: 'bioclimatica', h: ['residente'], estado: 'sueno', umbral: 0.3, mueve: 'recámara al oriente, fresca y en penumbra: se duerme' },
  // deportista: llega en Ecobici a correr al aro (SUPUESTO de recorrido según Gabriel)
  { id: 'bici-llega', cat: 'conectividad', h: ['deportista'], accion: true, mueve: 'deja la Ecobici en la estación junto al predio' },
  { id: 'vuelta-aro', cat: 'espacio-publico', h: ['deportista'], accion: true, mueve: 'una vuelta corriendo bajo el aro: actividad física↑, fatiga↑' },
  { id: 'locales', cat: 'funciones', h: ['deportista'], accion: true, mueve: 'pasa frente a los locales comerciales de la vivienda' },
  { id: 'horticultura', cat: 'paisajismo', h: ['deportista'], accion: true, mueve: 'huertos en la planta baja de la nave sur' },
  { id: 'despensa', cat: 'funciones', h: ['deportista'], accion: true, mueve: 'hace la despensa en el mercado' },
  { id: 'bici-sale', cat: 'conectividad', h: ['deportista', 'oficinista'], accion: true, mueve: 'toma una Ecobici para irse a casa' },
  // oficinista: llega desde Buenavista, trabaja en la nave industrial, baja al lunch, regresa y se va en Ecobici
  { id: 'buenavista', cat: 'conectividad', h: ['oficinista'], accion: true, mueve: 'llega caminando desde Buenavista por Clavel (SUPUESTO de ruta)' },
  { id: 'oficina', cat: 'funciones', h: ['oficinista'], accion: true, mueve: 'jornada en la nave industrial (oficinas)' },
  // libres
  { id: 'cultura', cat: 'arte-cultura', accion: true, mueve: 'pasa por los pabellones de arte y cultura bajo el aro' },
  { id: 'ocio', cat: 'ocio', accion: true, mueve: 'se acumulan comida, espacio público, cultura, paisaje y conexión (≥ 3 categorías)' },
  { id: 'sombra-arbolada', cat: 'paisajismo', estado: 'calorCorp', umbral: 0.2, mueve: 'calor↓ bajo copas' },
  { id: 'aro-sombra', cat: 'bioclimatica', estado: 'calorCorp', umbral: 0.25, mueve: 'calor↓ refugio↑ bajo el aro (losa a +10 m)' },
  { id: 'planta-libre', cat: 'bioclimatica', estado: 'estres', umbral: 0.12, mueve: 'refugio↑ calor↓ bajo los módulos sobre columnas' },
  { id: 'laguna', cat: 'paisajismo', estado: 'estres', umbral: 0.15, mueve: 'agua↑ calor↓ evaporación, vista abierta' },
  { id: 'jardin-restaurador', cat: 'paisajismo', estado: 'atencion', umbral: 0.15, mueve: 'verde↑ demanda↓ ruido↓' },
];
export const enHistoria = (s, h) => !s.h || s.h.includes(h);
// ocio (SUPUESTO): cuando en una misma partida hay logros de 3 o más de estas categorías
const OCIO = ['funciones', 'espacio-publico', 'arte-cultura', 'paisajismo', 'conectividad'];

export class Neuro {
  constructor() {
    // inicio: mediodía caluroso, saliendo de la calle
    this.e = { calorCorp: 0.7, estres: 0.55, atencion: 0.5, fatiga: 0.3, hambre: 0.6, sueno: 0.35, actividad: 0 };
    // humor: 0 rojo (llega de la calle) → 0.5 amarillo (comió) → 1 verde (en casa). Sube por hitos de la historia (SUPUESTO)
    this.humor = 0; this.humorMeta = 0;
    this.medallas = new Set();
    this.entrada = {}; // valor del estado al entrar a la zona de cada estrategia
    this.alGanar = null; // callback(estrategia)
  }

  // est: estímulos 0..1 + { marcha, carrera, recamara }; calor ya suavizado viene de juego.js
  actualiza(dt, est, x, z) {
    const e = this.e;
    e.calorCorp = est.calor;
    est.calorX = Math.max(0, (est.calor - 0.35) / 0.65);
    est.quieto = 1 - Math.min(1, (est.marcha || 0) + (est.carrera || 0));
    for (const [k, d] of Object.entries(DIN)) {
      let v = d.base;
      for (const [s, c] of Object.entries(d.sube)) v += c * (est[s] || 0);
      for (const [s, c] of Object.entries(d.baja)) v -= c * (est[s] || 0);
      e[k] = Math.max(0, Math.min(1, e[k] + v * dt));
    }
    for (const s of ESTRATEGIAS) {
      if (s.accion || !s.en || this.medallas.has(s.id) || (this.historia && !enHistoria(s, this.historia))) continue;
      const dentro = s.en(x, z);
      if (dentro && this.entrada[s.id] === undefined) this.entrada[s.id] = Math.max(e[s.estado], this.pico(s.estado));
      if (!dentro) { delete this.entrada[s.id]; continue; }
      if (this.entrada[s.id] - e[s.estado] >= s.umbral) { this.medallas.add(s.id); this.alGanar && this.alGanar(s); this.revisaOcio(); }
    }
    this.humor += (this.humorMeta - this.humor) * Math.min(1, dt * 0.8);
    this._pico = this._pico || {};
    for (const k of ESTADOS) this._pico[k] = Math.max(e[k], (this._pico[k] || 0) * Math.exp(-dt / 20)); // memoria ~20 s del peor valor reciente
  }

  otorga(id) {
    if (this.medallas.has(id)) return; const s = ESTRATEGIAS.find((q) => q.id === id); this.medallas.add(id); this.alGanar && this.alGanar(s);
    this.revisaOcio();
  }
  revisaOcio() {
    if (this.medallas.has('ocio')) return;
    const cats = new Set([...this.medallas].map((id) => ESTRATEGIAS.find((q) => q.id === id).cat).filter((c) => OCIO.includes(c)));
    if (cats.size >= 3) setTimeout(() => this.otorga('ocio'), 1800);
  }

  pico(k) { return (this._pico && this._pico[k]) || 0; }
}
