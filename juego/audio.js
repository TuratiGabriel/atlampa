// Sonido ambiente procedural (WebAudio, sin archivos): cada capa sigue a un estímulo del modelo neuro.
//  tránsito ← ruido · agua ← agua · pájaros y hojas ← verde · latido ← estrés · ventilador ← recámara.
// El navegador exige un gesto: arranca con la primera tecla, clic o botón del mando.
export class Ambiente {
  constructor() {
    this.ok = false;
    const arranca = () => { if (!this.ok) this.inicia(); };
    addEventListener('keydown', arranca); addEventListener('pointerdown', arranca);
    this.revisaMando = () => { const g = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null; if (g && g.buttons.some((b) => b && b.pressed)) arranca(); };
  }

  inicia() {
    const A = this.ac = new (window.AudioContext || window.webkitAudioContext)(); this.ok = true;
    const ruido = (seg, tipo) => { // blanco o café
      const b = A.createBuffer(1, A.sampleRate * seg, A.sampleRate), d = b.getChannelData(0); let u = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (tipo === 'cafe') { u = (u + 0.02 * w) / 1.02; d[i] = u * 3.5; } else d[i] = w; }
      return b;
    };
    const fuente = (buf) => { const s = A.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };
    this.master = A.createGain(); this.master.gain.value = 0.55; this.master.connect(A.destination);
    const capa = (src, ...nodos) => { const g = A.createGain(); g.gain.value = 0; let n = src; for (const x of nodos) { n.connect(x); n = x; } n.connect(g); g.connect(this.master); return g; };
    // tránsito: rumor grave + soplido medio
    const lp = A.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    this.trafico = capa(fuente(ruido(4, 'cafe')), lp);
    const bp = A.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 0.4;
    this.trafico2 = capa(fuente(ruido(3)), bp);
    // agua: ruido en banda con modulación lenta (borboteo)
    const ba = A.createBiquadFilter(); ba.type = 'bandpass'; ba.frequency.value = 2200; ba.Q.value = 0.9;
    this.agua = capa(fuente(ruido(3)), ba);
    const lfo = A.createOscillator(), lg = A.createGain(); lfo.frequency.value = 3.1; lg.gain.value = 700; lfo.connect(lg); lg.connect(ba.frequency); lfo.start();
    // hojas: siseo agudo suave
    const hp = A.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4500;
    this.hojas = capa(fuente(ruido(3)), hp);
    // ventilador: zumbido grave
    const ov = A.createOscillator(); ov.type = 'triangle'; ov.frequency.value = 58; ov.start();
    const lv = A.createBiquadFilter(); lv.type = 'lowpass'; lv.frequency.value = 200;
    this.vent = capa(ov, lv);
    this.tPajaro = 0; this.tLatido = 0;
  }

  pio(fuerza) { // un trino: 3–6 notas rápidas con barrido
    const A = this.ac, t0 = A.currentTime, n = 3 + ((Math.random() * 4) | 0), f0 = 2600 + Math.random() * 2200;
    for (let k = 0; k < n; k++) {
      const o = A.createOscillator(), g = A.createGain(), t = t0 + k * (0.07 + Math.random() * 0.05);
      o.type = 'sine'; o.frequency.setValueAtTime(f0 * (1 + 0.15 * Math.sin(k)), t); o.frequency.exponentialRampToValueAtTime(f0 * (0.7 + Math.random() * 0.6), t + 0.06);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05 * fuerza, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.08);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.1);
    }
  }

  late(fuerza) { // latido doble grave
    const A = this.ac, t0 = A.currentTime;
    for (const [dt, k] of [[0, 1], [0.16, 0.7]]) {
      const o = A.createOscillator(), g = A.createGain(), t = t0 + dt;
      o.frequency.setValueAtTime(70, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.12);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5 * fuerza * k, t + 0.015); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.2);
    }
  }

  actualiza(dt, est, e, lugar, silencio) {
    this.revisaMando();
    if (!this.ok) return;
    const A = this.ac, t = A.currentTime, fija = (g, v) => g.gain.setTargetAtTime(v, t, 0.4);
    const dentro = lugar === 'depa';
    const m = silencio ? 0 : 1;
    fija(this.trafico, m * (dentro ? 0.02 : 0.05 + 0.5 * est.ruido));
    fija(this.trafico2, m * (dentro ? 0 : 0.12 * est.ruido * est.ruido));
    fija(this.agua, m * (dentro ? 0 : 0.18 * est.agua));
    fija(this.hojas, m * (dentro ? 0 : 0.035 * est.verde));
    fija(this.vent, m * (dentro ? 0.05 : 0));
    // pájaros donde hay verde y poco ruido
    this.tPajaro -= dt;
    if (!dentro && this.tPajaro <= 0) { const p = est.verde * (1 - est.ruido); if (Math.random() < p) this.pio(0.6 + p); this.tPajaro = 0.6 + Math.random() * 2.5; }
    // latido audible cuando el estrés es alto
    this.tLatido -= dt;
    if (e.estres > 0.55 && this.tLatido <= 0) { this.late(m * (e.estres - 0.45)); this.tLatido = 60 / (70 + 60 * e.estres); }
  }
}
