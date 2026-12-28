// Control en primera persona: mando de Xbox (Gamepad API, mapeo estándar) o teclado + ratón.
// Pies sobre la geometría real (colision.js): escalones ≤ 0.45 m, losas de varios niveles, gravedad; muros empujan.
import { ESCALON, RADIO, PEGA } from './colision.js';

const ZM = 0.16;
const zona = (x, y) => { const m = Math.hypot(x, y); if (m < ZM) return [0, 0]; const k = Math.min(1, (m - ZM) / (1 - ZM)) ** 1.6 / m; return [x * k, y * k]; };

export class Control {
  constructor(canvas, cam, mundo) {
    this.cam = cam; this.mundo = mundo;
    this.x = -32; this.z = 0; this.y = 0.15; this.yaw = -Math.PI / 2; this.pitch = 0.02;
    this.vx = 0; this.vz = 0; this.paso = 0; this.vel = 0; this.mando = false;
    this.dm = [0, 0];
    this.accion = false; this._acc = false; this.ojo = 1.62; this.sentado = null; // acción: A / Cruz, E, Espacio o Intro
    // teclas: sostenidas + tocadas en este cuadro (un toque más corto que un cuadro también cuenta)
    this.tocadas = new Set();
    this.teclas = { has: (k) => this._sost.has(k) || this.tocadas.has(k) }; this._sost = new Set();
    addEventListener('keydown', (e) => { this._sost.add(e.code); this.tocadas.add(e.code); if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); });
    addEventListener('keyup', (e) => this._sost.delete(e.code));
    addEventListener('blur', () => this._sost.clear());
    // ratón: bloqueo de puntero; donde el navegador no lo permite (panel incrustado) se mira arrastrando
    canvas.addEventListener('click', () => { try { const p = canvas.requestPointerLock && canvas.requestPointerLock(); p && p.catch && p.catch(() => {}); } catch {} });
    addEventListener('mousemove', (e) => { if (document.pointerLockElement === canvas || (e.buttons & 1)) { this.dm[0] += e.movementX; this.dm[1] += e.movementY; } });
    addEventListener('gamepadconnected', () => (this.mando = true));
  }

  vibra(fuerza = 0.5, ms = 200) {
    const g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
    g && g.vibrationActuator && g.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: fuerza, weakMagnitude: fuerza });
  }

  actualiza(dt) {
    let mx = 0, mz = 0, lx = 0, ly = 0, corre = false;
    const g = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(Boolean);
    if (g) {
      [mx, mz] = zona(g.axes[0] || 0, g.axes[1] || 0);
      [lx, ly] = zona(g.axes[2] || 0, g.axes[3] || 0);
      corre = (g.buttons[10] && g.buttons[10].pressed) || (g.buttons[5] && g.buttons[5].pressed) || (g.buttons[7] && g.buttons[7].value > 0.5);
    }
    const T = this.teclas;
    if (T.has('KeyW') || T.has('ArrowUp')) mz -= 1; if (T.has('KeyS') || T.has('ArrowDown')) mz += 1;
    if (T.has('KeyA')) mx -= 1; if (T.has('KeyD')) mx += 1;
    if (T.has('ArrowLeft')) lx -= 0.8; if (T.has('ArrowRight')) lx += 0.8;
    if (T.has('ShiftLeft') || T.has('ShiftRight')) corre = true;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    const b = (g && g.buttons[0] && g.buttons[0].pressed) || T.has('KeyE') || T.has('Space') || T.has('Enter');
    this.accion = b && !this._acc; this._acc = b;
    // sentado: no camina; empujar el stick o una tecla de marcha lo levanta
    if (this.sentado) { if (ml > 0.5) this.sentado = null; else { mx = 0; mz = 0; } }
    if (this.congelado) { mx = 0; mz = 0; } // en el elevador: W/S eligen piso, no caminan
    // mirada
    this.yaw -= lx * 2.3 * dt + this.dm[0] * 0.0022;
    this.pitch -= ly * 1.7 * dt + this.dm[1] * 0.0022;
    this.dm = [0, 0];
    this.pitch = Math.max(-1.35, Math.min(1.35, this.pitch));
    // marcha con inercia
    const fat = this.cansancio || 0; // fatiga del modelo neuro: paso más corto y lento
    const v = (corre ? 3.6 - 1.4 * fat : 1.45) * (1 - 0.3 * fat);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const tx = (fx * -mz + rx * mx) * v, tz = (fz * -mz + rz * mx) * v;
    const k = 1 - Math.exp(-dt * 7);
    this.vx += (tx - this.vx) * k; this.vz += (tz - this.vz) * k;
    if (!this.sentado) this.mueve(this.vx * dt, this.vz * dt); else { this.vx = this.vz = 0; this.x += (this.sentado.x - this.x) * Math.min(1, dt * 4); this.z += (this.sentado.z - this.z) * Math.min(1, dt * 4); }
    this.vel = Math.hypot(this.vx, this.vz);
    this.paso += this.vel * dt * 4.2;
    this.vertical(dt);
    // cámara: ojo a 1.62 m con balanceo de paso
    this.ojo += ((this.sentado ? 1.12 : 1.62) - this.ojo) * Math.min(1, dt * 3);
    const bob = Math.min(1, this.vel / 1.45) * (1 + 0.6 * (this.cansancio || 0));
    const c = this.cam;
    c.position.set(this.x + Math.cos(this.yaw) * Math.sin(this.paso * 0.5) * 0.025 * bob, this.y + this.ojo + Math.abs(Math.sin(this.paso * 0.5)) * 0.04 * bob, this.z);
    c.rotation.set(this.pitch + Math.sin(this.paso) * 0.004 * bob, this.yaw, Math.sin(this.paso * 0.5) * 0.006 * bob, 'YXZ');
  }

  // se sienta en la banca b {x, z, ang}: mira hacia el frente del asiento
  sienta(b) { this.sentado = b; this.yaw = b.ang + Math.PI; this.pitch = -0.05; }

  // piso bajo los pies: terreno o el triángulo transitable más alto que no pase de pies + ESCALON
  piso(x, z, y = this.y) {
    const W = this.mundo, t = W.alturaPiso(x, z);
    return W.col ? Math.max(t, W.col.pisoBajo(x, z, y + ESCALON)) : t;
  }

  vertical(dt) {
    const s = this.piso(this.x, this.z);
    this.vy = this.vy || 0;
    if (s >= this.y - PEGA && this.vy <= 0) { // apoyado: sube el escalón suave, baja pegado
      this.y = s > this.y ? this.y + (s - this.y) * Math.min(1, dt * 14) : s; this.vy = 0; this.enAire = false;
    } else { // cae (G = 20 m/s², algo más que 9.8: se siente menos flotado; ver investigacion/juego-threejs.md)
      this.vy -= 20 * dt; this.y += this.vy * dt; this.enAire = true;
      if (this.y <= s) { this.y = s; this.vy = 0; }
    }
  }

  mueve(dx, dz) {
    const R = RADIO;
    const W = this.mundo, L = W.limites;
    const choca = (x, z) => {
      if (x < L.x0 || x > L.x1 || z < L.z0 || z > L.z1) return true;
      if (this.y > 1.2) return false; // arriba sólo cuentan los muros reales (colisión 3D)
      for (const [ox, oz] of [[0, 0], [R, 0], [-R, 0], [0, R], [0, -R]]) if (W.bloqueado(x + ox, z + oz)) return true;
      for (const c of W.circulos) if (Math.abs(x - c.x) < 2 && Math.abs(z - c.z) < 2 && Math.hypot(x - c.x, z - c.z) < c.r + R) return true;
      return false;
    };
    // sub-pasos de ≤ 0.15 m para no atravesar muros delgados al correr
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
    for (let k = 0; k < n; k++) {
      if (!choca(this.x + dx / n, this.z)) this.x += dx / n;
      if (!choca(this.x, this.z + dz / n)) this.z += dz / n;
      if (W.col) for (let it = 0; it < 2; it++) for (const h of [ESCALON + R, 1.35]) {
        const [sx, sz] = W.col.empuja(this.x, this.y + h, this.z, R, this.y); this.x += sx; this.z += sz;
      }
    }
  }
}
