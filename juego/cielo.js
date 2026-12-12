// Luz de cielo con oclusión por mapa de alturas (técnica de mundo abierto tipo Far Cry / Assassin's Creed:
// un mapa cenital de alturas oscurece la luz indirecta bajo losas, entre edificios y bajo copas).
// Rejilla 1 m del proyecto: R = zmin, G = zmax (edificios, losas, aro), B/A = fondo/tope de copas.
// En cada fragmento se buscan, en N rumbos, los ángulos de horizonte (lo que sube del suelo) y de techo
// (voladizos); la banda de cielo abierta entre ambos da la visibilidad. Sólo afecta luz indirecta:
// el sol directo ya lo resuelve el mapa de sombras. Donde no hay cielo entra rebote cálido del suelo.
import * as THREE from 'three';

// rebote cálido del suelo: el ciclo solar (motor.js) lo apaga de noche
export const REBOTE = { value: new THREE.Color(0.30, 0.25, 0.19) };

export function crearCieloVis(mundo, copas, CEN) {
  const zn = mundo.zmin, zx = mundo.zmax, nu = zn.nu, nv = zn.nv, h = zn.h;
  const d = new Float32Array(nu * nv * 4);
  for (let k = 0; k < nu * nv; k++) {
    const a = zn.a[k], b = zx.a[k], vacio = !(b > 0.05) || a > 1e8;
    d[k * 4] = vacio ? 60 : Math.max(0, a); d[k * 4 + 1] = vacio ? 0 : b;
    d[k * 4 + 2] = 60; d[k * 4 + 3] = 0;
  }
  for (const c of copas) { // copa: elipsoide aplastado, fondo y tope en cada celda
    const u0 = c.x + CEN[0], v0 = CEN[1] - c.z, R = c.r;
    for (let j = Math.floor((v0 - R - zn.v0) / h); j <= Math.floor((v0 + R - zn.v0) / h); j++)
      for (let i = Math.floor((u0 - R - zn.u0) / h); i <= Math.floor((u0 + R - zn.u0) / h); i++) {
        if (i < 0 || j < 0 || i >= nu || j >= nv) continue;
        const du = zn.u0 + (i + 0.5) * h - u0, dv = zn.v0 + (j + 0.5) * h - v0, q = 1 - (du * du + dv * dv) / (R * R);
        if (q <= 0) continue;
        const s = Math.sqrt(q), k = (j * nu + i) * 4;
        d[k + 2] = Math.min(d[k + 2], c.y - R * 0.55 * s); d[k + 3] = Math.max(d[k + 3], c.y + R * 0.7 * s);
      }
  }
  const tex = new THREE.DataTexture(d, nu, nv, THREE.RGBAFormat, THREE.FloatType);
  // flotante de 32 bits con filtro lineal no siempre se puede: se pasa a medio flotante
  const hf = new Uint16Array(d.length); for (let k = 0; k < d.length; k++) hf[k] = THREE.DataUtils.toHalfFloat(d[k]);
  tex.image.data = hf; tex.type = THREE.HalfFloatType;
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const U = {
    tCV: { value: tex },
    uCVr: { value: new THREE.Vector4(zn.u0 - CEN[0], CEN[1] - zn.v0, nu * h, nv * h) },
    uRebote: REBOTE,
    uCVk: { value: 1 },
  };

  const pars = (dirs, pasos) => `
uniform sampler2D tCV; uniform vec4 uCVr; uniform vec3 uRebote; uniform float uCVk;
float cvBanda(float eL, float eH, float ny){
  eH = max(eH, eL);
  float a = sin(eH)*sin(eH) - sin(eL)*sin(eL);
  float b = (eH - eL + sin(eH)*cos(eH) - sin(eL)*cos(eL))/1.5707963;
  return mix(b, a, abs(ny));
}
float visCielo(vec3 p, vec3 n){
  vec2 tc = vec2((p.x - uCVr.x)/uCVr.z, (uCVr.y - p.z)/uCVr.w);
  if (tc.x < 0. || tc.y < 0. || tc.x > 1. || tc.y > 1.) return 1.;
  vec3 q = p + n*vec3(0.9, 0.3, 0.9); float y = q.y + 0.2;
  float tot = 0., ws = 0.;
  for (int k = 0; k < ${dirs}; k++){
    float a = float(k)*6.2831853/${dirs}.0 + 0.39;
    vec2 dd = vec2(cos(a), sin(a));
    float lo = 0., hi = 1e4, lo2 = 0., hi2 = 1e4, s = 0.6;
    for (int j = 0; j < ${pasos}; j++){
      vec2 xz = q.xz + dd*s;
      vec4 c = textureLod(tCV, vec2((xz.x - uCVr.x)/uCVr.z, (uCVr.y - xz.y)/uCVr.w), 0.); // sin derivadas en el bucle (aviso X3595)
      if (c.g > y) { if (c.r <= y) lo = max(lo, (c.g - y)/s); else hi = min(hi, (c.r - y)/s); }
      if (c.a > y) { if (c.b <= y) lo2 = max(lo2, (c.a - y)/s); else hi2 = min(hi2, (c.b - y)/s); }
      s *= ${pasos > 6 ? '1.72' : '2.05'};
    }
    float f = cvBanda(atan(lo), atan(hi), n.y);
    float f2 = cvBanda(atan(max(lo, lo2)), atan(min(hi, hi2)), n.y);
    float w = max(0., 1. + 1.5*dot(n.xz, dd));
    tot += w*mix(f, f2, 0.62); ws += w;
  }
  return ws > 0. ? tot/ws : 1.;
}`;
  const aplica = `
{
  vec3 cvP = (vec4(-vViewPosition, 0.)*viewMatrix).xyz + cameraPosition;
  vec3 cvN = normalize((vec4(geometryNormal, 0.)*viewMatrix).xyz);
  float cv = visCielo(cvP, cvN);
  float cvk = mix(1., cv, uCVk);
  reflectedLight.indirectDiffuse *= cvk;
  reflectedLight.indirectSpecular *= mix(1., cv*cv, uCVk);
  // rebote: fuerte en cañón de calle (suelo al sol cerca); bajo una losa profunda el suelo vecino
  // también está en sombra y casi no rebota (antes las columnas de la planta libre brillaban)
  float cvR = (1. - cv)*mix(mix(0.12, 0.4, max(-cvN.y, 0.)), 1., smoothstep(0.04, 0.42, cv)); // el plafón sí recibe el rebote del piso
  reflectedLight.indirectDiffuse += diffuseColor.rgb*uRebote*cvR*uCVk*(0.65 - 0.35*cvN.y);
}`;

  const hechos = new WeakSet();
  function parcha(m, barato) {
    if (!m || hechos.has(m) || !(m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return;
    hechos.add(m);
    const previo = m.onBeforeCompile;
    const llave = (m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey ? m.customProgramCacheKey() : previo.toString()) + (barato ? '|cv4' : '|cv8');
    m.onBeforeCompile = (s, r) => {
      previo.call(m, s, r);
      Object.assign(s.uniforms, U);
      s.fragmentShader = s.fragmentShader
        .replace('#include <aomap_pars_fragment>', '#include <aomap_pars_fragment>\n' + (barato ? pars(4, 5) : pars(8, 8)))
        .replace('#include <aomap_fragment>', '#include <aomap_fragment>\n' + aplica);
    };
    m.customProgramCacheKey = () => llave;
    m.needsUpdate = true;
  }
  function recorre(raiz) {
    raiz.traverse((o) => {
      if (!o.isMesh) return;
      const barato = (o.isInstancedMesh && o.count > 1500) || (!Array.isArray(o.material) && o.material.userData.cvBarato);
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) parcha(m, barato);
    });
  }
  return { U, recorre, tex };
}
