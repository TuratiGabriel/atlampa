// Colisión del personaje contra la GEOMETRÍA REAL del BIM (no contra una rejilla plana).
// Técnica estándar de controlador de personaje "2.5D" (la de los juegos en primera persona sin motor de física):
//  · PISO: rayo vertical contra triángulos transitables (normal casi vertical) → el más alto que quede bajo
//    pies + ESCALON. Así se suben escalones y rampas, y se camina sobre losas encima de otras (varios niveles).
//  · MUROS: dos esferas (rodilla y pecho) contra triángulos de muro; se empuja en horizontal. Todo lo que quede por
//    debajo de pies + ESCALON no estorba (es un escalón, no un muro).
//  · GRAVEDAD: si el piso queda abajo, cae; al bajar escaleras se "pega" al piso si está a menos de PEGA.
// Las puertas NO colisionan (se entra por ellas). Rejilla espacial en planta de CELDA m: cada consulta mira ~4 celdas.
// Escrito para este juego (sin addons: three/addons local sólo trae utils).

// ESCALON 0.52 (Source ≈ 0.46): la primera contrahuella de las escaleras de cultura mide 0.49 en el BIM
export const ESCALON = 0.52, RADIO = 0.3, PEGA = 0.35, CELDA = 2;

export class Colision {
  constructor(x0, z0, x1, z1) {
    this.x0 = x0; this.z0 = z0; this.nx = Math.ceil((x1 - x0) / CELDA); this.nz = Math.ceil((z1 - z0) / CELDA);
    this.piso = []; this.muro = []; // listas temporales de Float32Array(9)
    this.listo = false;
  }

  // pos: Float32Array de triángulos (x,y,z × 3) en coordenadas del juego; tipo 'piso' | 'muro'
  agrega(pos, tipo) {
    for (let i = 0; i + 8 < pos.length; i += 9) {
      const ax = pos[i], ay = pos[i + 1], az = pos[i + 2], bx = pos[i + 3], by = pos[i + 4], bz = pos[i + 5], cx = pos[i + 6], cy = pos[i + 7], cz = pos[i + 8];
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-6) continue;
      const nyn = Math.abs(ny / nl);
      // un piso de canto (borde de losa, peralte) es muro; la cara superior de un muro bajo es piso
      if (nyn > 0.7 && ny > 0) this.piso.push(pos.slice(i, i + 9));
      if (nyn < 0.7) this.muro.push(pos.slice(i, i + 9));
    }
  }

  // índice espacial: por celda, los triángulos cuya caja en planta la toca
  cierra() {
    const arma = (lista) => {
      const tri = new Float32Array(lista.length * 9); lista.forEach((t, k) => tri.set(t, k * 9));
      const celdas = Array.from({ length: this.nx * this.nz }, () => []);
      for (let k = 0; k < lista.length; k++) {
        const o = k * 9, xs = [tri[o], tri[o + 3], tri[o + 6]], zs = [tri[o + 2], tri[o + 5], tri[o + 8]];
        const m = tipoMargen;
        const i0 = Math.max(0, Math.floor((Math.min(...xs) - m - this.x0) / CELDA)), i1 = Math.min(this.nx - 1, Math.floor((Math.max(...xs) + m - this.x0) / CELDA));
        const j0 = Math.max(0, Math.floor((Math.min(...zs) - m - this.z0) / CELDA)), j1 = Math.min(this.nz - 1, Math.floor((Math.max(...zs) + m - this.z0) / CELDA));
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) celdas[j * this.nx + i].push(k);
      }
      return { tri, celdas: celdas.map((c) => Int32Array.from(c)) };
    };
    let tipoMargen = 0; this.P = arma(this.piso);
    tipoMargen = RADIO; this.M = arma(this.muro);
    this.nPiso = this.piso.length; this.nMuro = this.muro.length;
    this.piso = this.muro = null; this.listo = true;
  }

  celda(x, z) { const i = Math.floor((x - this.x0) / CELDA), j = Math.floor((z - this.z0) / CELDA); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }

  // altura del piso BIM más alto bajo (x, z) que no pase de yMax; -Infinity si no hay
  pisoBajo(x, z, yMax) {
    const c = this.celda(x, z); if (c < 0) return -Infinity;
    const T = this.P.tri; let mejor = -Infinity;
    for (const k of this.P.celdas[c]) {
      const o = k * 9, ax = T[o], az = T[o + 2], bx = T[o + 3], bz = T[o + 5], cx = T[o + 6], cz = T[o + 8];
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(d) < 1e-9) continue;
      const l1 = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d, l2 = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const y = l1 * T[o + 1] + l2 * T[o + 4] + l3 * T[o + 7];
      if (y <= yMax && y > mejor) mejor = y;
    }
    return mejor;
  }

  // empuja en horizontal una esfera (x, y, z, r) fuera de los muros; devuelve [dx, dz].
  // pies: los triángulos que no pasan de pies + ESCALON son escalones, no muros
  empuja(x, y, z, r, pies = -Infinity) {
    const c = this.celda(x, z); if (c < 0) return [0, 0];
    const T = this.M.tri; let sx = 0, sz = 0;
    const q = [0, 0, 0];
    for (const k of this.M.celdas[c]) {
      const o = k * 9;
      // descarte rápido por caja
      const tope = Math.max(T[o + 1], T[o + 4], T[o + 7]);
      if (Math.min(T[o + 1], T[o + 4], T[o + 7]) > y + r || tope < y - r || tope <= pies + ESCALON + 0.02) continue;
      masCercano(x + sx, y, z + sz, T, o, q);
      const dx = x + sx - q[0], dy = y - q[1], dz = z + sz - q[2], d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= r * r) continue;
      const dh = Math.hypot(dx, dz);
      if (dh < 1e-5) continue; // centro sobre el muro: lo resuelve el paso siguiente
      const pen = Math.sqrt(r * r - dy * dy) - dh; // penetración medida en horizontal
      if (pen > 0) { sx += dx / dh * pen; sz += dz / dh * pen; }
    }
    return [sx, sz];
  }
}

// punto del triángulo más cercano a p (Ericson, Real-Time Collision Detection §5.1.5)
function masCercano(px, py, pz, T, o, out) {
  const ax = T[o], ay = T[o + 1], az = T[o + 2], bx = T[o + 3], by = T[o + 4], bz = T[o + 5], cx = T[o + 6], cy = T[o + 7], cz = T[o + 8];
  const abx = bx - ax, aby = by - ay, abz = bz - az, acx = cx - ax, acy = cy - ay, acz = cz - az;
  const apx = px - ax, apy = py - ay, apz = pz - az;
  const d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  if (d1 <= 0 && d2 <= 0) { out[0] = ax; out[1] = ay; out[2] = az; return; }
  const bpx = px - bx, bpy = py - by, bpz = pz - bz;
  const d3 = abx * bpx + aby * bpy + abz * bpz, d4 = acx * bpx + acy * bpy + acz * bpz;
  if (d3 >= 0 && d4 <= d3) { out[0] = bx; out[1] = by; out[2] = bz; return; }
  const vc = d1 * d4 - d3 * d2;
  if (vc <= 0 && d1 >= 0 && d3 <= 0) { const v = d1 / (d1 - d3); out[0] = ax + abx * v; out[1] = ay + aby * v; out[2] = az + abz * v; return; }
  const cpx = px - cx, cpy = py - cy, cpz = pz - cz;
  const d5 = abx * cpx + aby * cpy + abz * cpz, d6 = acx * cpx + acy * cpy + acz * cpz;
  if (d6 >= 0 && d5 <= d6) { out[0] = cx; out[1] = cy; out[2] = cz; return; }
  const vb = d5 * d2 - d1 * d6;
  if (vb <= 0 && d2 >= 0 && d6 <= 0) { const w = d2 / (d2 - d6); out[0] = ax + acx * w; out[1] = ay + acy * w; out[2] = az + acz * w; return; }
  const va = d3 * d6 - d5 * d4;
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / ((d4 - d3) + (d5 - d6)); out[0] = bx + (cx - bx) * w; out[1] = by + (cy - by) * w; out[2] = bz + (cz - bz) * w; return; }
  const den = 1 / (va + vb + vc), v = vb * den, w = vc * den;
  out[0] = ax + abx * v + acx * w; out[1] = ay + aby * v + acy * w; out[2] = az + abz * v + acz * w;
}
