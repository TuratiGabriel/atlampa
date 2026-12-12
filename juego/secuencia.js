// Tramos de "video" dentro del juego (sin texto): cámara en riel dentro del motor, franjas de cine y fundidos.
import { enMarco } from './cuadro.js';
// Si hay un clip en juego/video/<nombre>.mp4 (p. ej. generado con Wan), se reproduce en lugar del riel.
// Durante un tramo el control se suspende; cualquier botón / tecla lo acelera ×4.
import * as THREE from 'three';

export class Secuencia {
  constructor(cam, ctl) {
    this.cam = cam; this.ctl = ctl; this.activo = null; this.rapido = false;
    const div = (css) => { const d = document.createElement('div'); Object.assign(d.style, { position: 'fixed', left: '0', right: '0', pointerEvents: 'none', background: '#000', zIndex: '5', transition: 'height .8s ease, opacity .6s ease' }, css); enMarco(d); return d; };
    this.arriba = div({ top: '0', height: '0' }); this.abajo = div({ bottom: '0', height: '0' });
    this.velo = div({ top: '0', bottom: '0', opacity: '1' }); // arranca en negro; juego.js lo abre
    this.video = document.createElement('video');
    Object.assign(this.video.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', objectFit: 'cover', opacity: '0', transition: 'opacity .6s ease', pointerEvents: 'none', background: '#000', zIndex: '4' });
    this.video.muted = true; this.video.playsInline = true; enMarco(this.video);
    const acelera = () => { if (this.activo) this.rapido = true; };
    addEventListener('keydown', acelera);
  }

  franjas(on) { const h = on ? '11%' : '0'; this.arriba.style.height = h; this.abajo.style.height = h; }
  async fundido(o, ms = 600) { this.velo.style.transition = `opacity ${ms}ms ease`; this.velo.style.opacity = String(o); await new Promise((r) => setTimeout(r, ms)); }

  // video/clips.json: lista de nombres de clip disponibles (sin .mp4)
  async hayVideo(nombre) {
    if (!this.clips) { try { this.clips = await (await fetch('./video/clips.json')).json(); } catch { this.clips = []; } }
    return this.clips.includes(nombre);
  }

  // riel: [{p:[x,y,z], m:[x,y,z]}], dur (s). Devuelve cuando termina.
  // corte: al final funde a negro y regresa la cámara al jugador como estaba
  // desde (0..1): el riel corre en el motor hasta esa fracción y ahí entra el clip (que cubre el resto del riel)
  async cine(riel, dur, { video, alFinal, corte, desde = 0 } = {}) {
    if (this.activo) return;
    this.rapido = false;
    const P = new THREE.CatmullRomCurve3(riel.map((k) => new THREE.Vector3(...k.p)), false, 'centripetal');
    const Mi = new THREE.CatmullRomCurve3(riel.map((k) => new THREE.Vector3(...k.m)), false, 'centripetal');
    const A = this.activo = { P, Mi, dur, t: 0, pausa: !!video, corte, yaw: this.ctl.yaw, pitch: this.ctl.pitch };
    this.franjas(true);
    if (video && await this.hayVideo(video)) {
      if (desde > 0) { A.pausa = false; await new Promise((r) => { const mira = () => (A.t >= desde * dur ? r() : setTimeout(mira, 30)); mira(); }); A.pausa = true; }
      this.video.src = `./video/${video}.mp4`; this.video.load();
      await this.fundido(1, 350);
      this.video.style.opacity = '1'; this.velo.style.opacity = '0';
      await this.video.play().catch(() => {});
      await new Promise((r) => { this.video.onended = r; setTimeout(r, Math.max(1000, (this.video.duration || dur) * 1000 + 500)); const s = setInterval(() => { if (this.rapido || !this.activo) { clearInterval(s); r(); } }, 100); this.video.addEventListener('ended', () => clearInterval(s), { once: true }); });
      this.video.pause();
      this.video.style.opacity = '0'; this.fundido(0, 500);
      A.t = dur; // salta al final del riel
    }
    A.pausa = false;
    await new Promise((r) => { A.fin = r; });
    alFinal && alFinal();
  }

  // cada cuadro: true si el tramo de cine tiene la cámara
  actualiza(dt) {
    const A = this.activo; if (!A) return false;
    if (A.pausa) return true;
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find(Boolean) : null;
    if (g && g.buttons.some((b) => b && b.pressed)) this.rapido = true;
    A.t += dt * (this.rapido ? 4 : 1);
    const u = Math.min(1, A.t / A.dur), e = u * u * (3 - 2 * u); // suave al entrar y salir
    this.cam.position.copy(A.P.getPointAt(e));
    this.cam.lookAt(A.Mi.getPointAt(e));
    if (A.corte && u > 0.93 && !A.fundiendo) { A.fundiendo = true; this.fundido(1, 450); }
    if (u >= 1) {
      this.activo = null; this.franjas(false);
      if (A.corte) { this.ctl.yaw = A.yaw; this.ctl.pitch = A.pitch; this.fundido(0, 700); A.fin && A.fin(); return true; }
      // la cámara vuelve al jugador mirando hacia donde terminó el riel
      const d = new THREE.Vector3(); this.cam.getWorldDirection(d);
      this.ctl.yaw = Math.atan2(-d.x, -d.z); this.ctl.pitch = Math.asin(Math.max(-1, Math.min(1, d.y))) * 0.5;
      A.fin && A.fin();
    }
    return true;
  }
}
