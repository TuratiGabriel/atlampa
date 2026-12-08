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
//
// SALIDA SIN TEXTO (regla v1): cada estado se ve o se siente, nunca se lee.
//  calorCorp → calima, balance cálido, brillo en bordes (ya en motor.js).
//  estres    → túnel de visión (viñeta) + desaturación + pulso del mando a ritmo cardiaco.
//  atencion  → la periferia pierde nitidez (pendiente).
//  fatiga    → paso más lento y cabeceo más pesado.
//  hambre    → (pendiente) el mercado “llama”: olor = partículas de vapor, color cálido.
//  sueno     → parpadeo lento, viñeta oscura al final del día (pendiente).

export const ESTADOS = ['calorCorp', 'estres', 'atencion', 'fatiga', 'hambre', 'sueno'];

// por segundo de juego; sube[k] multiplica el estímulo, baja[k] el alivio; base < 0 = recuperación propia en calma
// calorX = calor por encima de confort (0.35 ≈ límite UTCI 'sin estrés térmico' en esta escala, supuesto)
const DIN = {
  estres: { base: -0.002, sube: { calorX: 0.008, ruido: 0.004, gente: 0.004, demanda: 0.004 }, baja: { verde: 0.007, agua: 0.006, refugio: 0.005 } },
  atencion: { base: -0.002, sube: { demanda: 0.010, ruido: 0.004 }, baja: { verde: 0.008, agua: 0.006 } },
  fatiga: { base: 0.0, sube: { marcha: 0.004, carrera: 0.012, calorX: 0.004 }, baja: { asiento: 0.03, refugio: 0.004, quieto: 0.004 } },
  hambre: { base: 0.0015, sube: { carrera: 0.002 }, baja: { comida: 0.08 } },
  sueno: { base: 0.0008, sube: {}, baja: { recamara: 0.05 } },
};

// MEDALLAS = 4 CATEGORÍAS del proyecto (Gabriel, 2026-12-07): espacio público, paisajismo, bioclimática, funciones.
// Cada LOGRO suma a una categoría. Los de zona se ganan solos (estado que mejora estando dentro, umbral = caída mínima);
// los de acción (sentarse, comer) los otorga juego.js con neuro.otorga(id).
export const CATEGORIAS = ['espacio-publico', 'paisajismo', 'bioclimatica', 'funciones'];
export const ESTRATEGIAS = [
  // historia del residente que vuelve a casa (orden del recorrido)
  { id: 'primeros-pasos', cat: 'espacio-publico', estado: 'calorCorp', umbral: 0.15, mueve: 'plaza que el aro le cortó a las naves: quieta, fresca, arbolada' },
  { id: 'banca', cat: 'paisajismo', accion: true, mueve: 'sentarse bajo la copa: parpadeo lento, estrés −25 %' },
  { id: 'comer', cat: 'funciones', accion: true, mueve: 'comprar y comer en un local del mercado: hambre↓, humor a amarillo' },
  { id: 'depa-fresco', cat: 'bioclimatica', estado: 'sueno', umbral: 0.3, mueve: 'recámara al oriente, fresca y en penumbra: se duerme' },
  // libres, en cualquier historia (SUPUESTO de categoría)
  { id: 'sombra-arbolada', cat: 'paisajismo', estado: 'calorCorp', umbral: 0.2, mueve: 'calor↓ bajo copas' },
  { id: 'aro-sombra', cat: 'bioclimatica', estado: 'calorCorp', umbral: 0.25, mueve: 'calor↓ refugio↑ bajo el aro (losa a +10 m)' },
  { id: 'planta-libre', cat: 'bioclimatica', estado: 'estres', umbral: 0.12, mueve: 'refugio↑ calor↓ bajo los módulos sobre columnas' },
  { id: 'laguna', cat: 'paisajismo', estado: 'estres', umbral: 0.15, mueve: 'agua↑ calor↓ evaporación, vista abierta' },
  { id: 'jardin-restaurador', cat: 'paisajismo', estado: 'atencion', umbral: 0.15, mueve: 'verde↑ demanda↓ ruido↓' },
];

export class Neuro {
  constructor() {
    // inicio: mediodía caluroso, saliendo de la calle
    this.e = { calorCorp: 0.7, estres: 0.55, atencion: 0.5, fatiga: 0.3, hambre: 0.6, sueno: 0.35 };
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
      if (s.accion || !s.en || this.medallas.has(s.id)) continue;
      const dentro = s.en(x, z);
      if (dentro && this.entrada[s.id] === undefined) this.entrada[s.id] = Math.max(e[s.estado], this.pico(s.estado));
      if (!dentro) { delete this.entrada[s.id]; continue; }
      if (this.entrada[s.id] - e[s.estado] >= s.umbral) { this.medallas.add(s.id); this.alGanar && this.alGanar(s); }
    }
    this.humor += (this.humorMeta - this.humor) * Math.min(1, dt * 0.8);
    this._pico = this._pico || {};
    for (const k of ESTADOS) this._pico[k] = Math.max(e[k], (this._pico[k] || 0) * Math.exp(-dt / 20)); // memoria ~20 s del peor valor reciente
  }

  otorga(id) { if (this.medallas.has(id)) return; const s = ESTRATEGIAS.find((q) => q.id === id); this.medallas.add(id); this.alGanar && this.alGanar(s); }

  pico(k) { return (this._pico && this._pico[k]) || 0; }
}
