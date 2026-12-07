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
  estres: { base: -0.003, sube: { calorX: 0.008, ruido: 0.004, gente: 0.004, demanda: 0.004 }, baja: { verde: 0.010, agua: 0.008, refugio: 0.006 } },
  atencion: { base: -0.002, sube: { demanda: 0.010, ruido: 0.004 }, baja: { verde: 0.008, agua: 0.006 } },
  fatiga: { base: 0.0, sube: { marcha: 0.004, carrera: 0.012, calorX: 0.004 }, baja: { asiento: 0.03, refugio: 0.004, quieto: 0.004 } },
  hambre: { base: 0.0015, sube: { carrera: 0.002 }, baja: { comida: 0.08 } },
  sueno: { base: 0.0008, sube: {}, baja: { recamara: 0.05 } },
};

// ESTRATEGIAS = MEDALLAS. zona: dónde actúa; estado: qué debe mejorar; umbral: caída mínima dentro de la zona.
// Lugar en coordenadas del prototipo (x este, z sur; esquemático).
export const ESTRATEGIAS = [
  { id: 'sombra-arbolada', estado: 'calorCorp', umbral: 0.25, zona: { x0: -20, x1: -16, z0: -110, z1: 110 }, mueve: 'calor↓ en banqueta por fresnos' },
  { id: 'portal-umbral', estado: 'estres', umbral: 0.10, zona: { x0: 29, x1: 44, z0: -6, z1: 6 }, mueve: 'ruido↓ refugio↑ al cruzar el pasaje' },
  { id: 'pergola', estado: 'calorCorp', umbral: 0.20, zona: { x0: -10, x1: 6, z0: -4, z1: 4 }, mueve: 'calor↓ sombra parcial, refugio↑' },
  { id: 'espejo-agua', estado: 'estres', umbral: 0.12, zona: { x0: -3, x1: 21, z0: -24, z1: -5 }, mueve: 'agua↑ calor↓ evaporación' },
  { id: 'jardin-restaurador', estado: 'atencion', umbral: 0.15, zona: { x0: -15, x1: 29, z0: 4, z1: 30 }, mueve: 'verde↑ demanda↓' },
  { id: 'mercado', estado: 'hambre', umbral: 0.40, zona: null, mueve: 'comida (pendiente: falta el mercado en el mundo)' },
  { id: 'depa-fresco', estado: 'sueno', umbral: 0.40, zona: null, mueve: 'recámara fresca y oscura (pendiente: falta el interior)' },
];

export class Neuro {
  constructor() {
    // inicio: mediodía caluroso, saliendo de la calle
    this.e = { calorCorp: 0.7, estres: 0.55, atencion: 0.5, fatiga: 0.3, hambre: 0.45, sueno: 0.35 };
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
      if (!s.zona || this.medallas.has(s.id)) continue;
      const Z = s.zona, dentro = x > Z.x0 && x < Z.x1 && z > Z.z0 && z < Z.z1;
      if (dentro && this.entrada[s.id] === undefined) this.entrada[s.id] = Math.max(e[s.estado], this.pico(s.estado));
      if (!dentro) { delete this.entrada[s.id]; continue; }
      if (this.entrada[s.id] - e[s.estado] >= s.umbral) { this.medallas.add(s.id); this.alGanar && this.alGanar(s); }
    }
    this._pico = this._pico || {};
    for (const k of ESTADOS) this._pico[k] = Math.max(e[k], (this._pico[k] || 0) * Math.exp(-dt / 20)); // memoria ~20 s del peor valor reciente
  }

  pico(k) { return (this._pico && this._pico[k]) || 0; }
}
