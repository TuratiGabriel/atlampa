// Motor: render HDR + posproceso propio (oclusión ambiental, bloom, atmósfera, calima, gradación, ACES).
import * as THREE from 'three';
import { caja } from './cuadro.js';
import { REBOTE } from './cielo.js';

const VS = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';
const pase = (frag, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false });

const COMUN = `
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
float ruido(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x), mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x), f.y); }`;

const F_AO = `
uniform sampler2D tDepth; uniform mat4 uProj, uProjInv; uniform vec2 uPx; uniform vec3 uK[16]; uniform float uRadio;
varying vec2 vUv;
vec3 vpos(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 v = uProjInv*vec4(uv*2.-1., d*2.-1., 1.); return v.xyz/v.w; }
float h21(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  if (texture2D(tDepth, vUv).x >= 0.99999) { gl_FragColor = vec4(1.); return; }
  vec3 P = vpos(vUv);
  vec3 pr = vpos(vUv+vec2(uPx.x,0.)), pl = vpos(vUv-vec2(uPx.x,0.)), pu = vpos(vUv+vec2(0.,uPx.y)), pd = vpos(vUv-vec2(0.,uPx.y));
  vec3 dx = abs(pr.z-P.z) < abs(P.z-pl.z) ? pr-P : P-pl;
  vec3 dy = abs(pu.z-P.z) < abs(P.z-pd.z) ? pu-P : P-pd;
  vec3 N = normalize(cross(dx, dy));
  float a = h21(gl_FragCoord.xy)*6.2831853;
  vec3 rv = vec3(cos(a), sin(a), 0.);
  vec3 T = normalize(rv - N*dot(rv, N)); vec3 B = cross(N, T); mat3 TBN = mat3(T, B, N);
  float occ = 0.;
  for (int i = 0; i < 16; i++) {
    vec3 S = P + TBN*uK[i]*uRadio;
    vec4 o = uProj*vec4(S, 1.); vec2 suv = o.xy/o.w*.5+.5;
    float sz = vpos(suv).z;
    float rc = smoothstep(0., 1., uRadio/abs(P.z - sz));
    occ += (sz >= S.z + 0.025 ? 1. : 0.)*rc;
  }
  float ao = 1. - occ/16.;
  ao = mix(1., ao, 1. - smoothstep(50., 110., -P.z));
  gl_FragColor = vec4(vec3(ao), 1.);
}`;

const F_AOB = `
uniform sampler2D tAO; uniform vec2 uPx; varying vec2 vUv;
void main(){ float s = 0.; for (int x=-2; x<2; x++) for (int y=-2; y<2; y++) s += texture2D(tAO, vUv + (vec2(x,y)+.5)*uPx).r;
  gl_FragColor = vec4(vec3(s/16.), 1.); }`;

const F_BRILLO = `
uniform sampler2D tSrc; uniform float uUmbral; varying vec2 vUv;
void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b));
  float k = smoothstep(uUmbral, uUmbral*1.6, l)*max(l-uUmbral, 0.)/max(l, 1e-4);
  gl_FragColor = vec4(min(c*k, vec3(30.)), 1.); }`;

const F_BAJA = `
uniform sampler2D tSrc; uniform vec2 uPx; varying vec2 vUv;
void main(){ vec4 s = texture2D(tSrc, vUv)*4.;
  s += texture2D(tSrc, vUv-uPx) + texture2D(tSrc, vUv+uPx) + texture2D(tSrc, vUv+vec2(uPx.x,-uPx.y)) + texture2D(tSrc, vUv-vec2(uPx.x,-uPx.y));
  gl_FragColor = s/8.; }`;

const F_SUBE = `
uniform sampler2D tSrc, tSuma; uniform vec2 uPx; varying vec2 vUv;
void main(){ vec2 p = uPx;
  vec4 s = texture2D(tSrc, vUv+vec2(-p.x*2.,0.)) + texture2D(tSrc, vUv+vec2(p.x*2.,0.)) + texture2D(tSrc, vUv+vec2(0.,p.y*2.)) + texture2D(tSrc, vUv+vec2(0.,-p.y*2.));
  s += 2.*(texture2D(tSrc, vUv+vec2(-p.x,p.y)) + texture2D(tSrc, vUv+vec2(p.x,p.y)) + texture2D(tSrc, vUv+vec2(p.x,-p.y)) + texture2D(tSrc, vUv+vec2(-p.x,-p.y)));
  gl_FragColor = s/12. + texture2D(tSuma, vUv); }`;


// rayos de sol (luz que se cuela entre copas y bordes): desenfoque radial de lo que es cielo, hacia el sol
const F_RAYOS = `
uniform sampler2D tEsc, tDepth; uniform vec2 uSolPx; uniform float uAsp; varying vec2 vUv;
${COMUN}
void main(){
  vec2 d = (uSolPx - vUv)/40.; vec2 uv = vUv + d*h21(gl_FragCoord.xy);
  float acc = 0., w = 1.;
  for (int i = 0; i < 40; i++) {
    if (uv.x > 0. && uv.y > 0. && uv.x < 1. && uv.y < 1. && texture2D(tDepth, uv).x >= 0.99999) {
      vec2 r = (uv - uSolPx)*vec2(uAsp, 1.);
      acc += w*min(dot(texture2D(tEsc, uv).rgb, vec3(.3,.6,.1)), 6.)*exp(-dot(r, r)*9.);
    }
    w *= 0.97; uv += d;
  }
  gl_FragColor = vec4(vec3(acc/40.), 1.);
}`;

// adaptación del ojo: luminancia media (log) que se acerca poco a poco a la escena
const F_LUM = `
uniform sampler2D tEsc, tPrev; uniform float uDt; varying vec2 vUv;
void main(){
  float s = 0.;
  for (int i = 0; i < 8; i++) for (int j = 0; j < 8; j++) {
    vec2 uv = mix(vec2(.12, .18), vec2(.88, .82), (vec2(i, j) + .5)/8.);
    s += log(max(dot(texture2D(tEsc, uv).rgb, vec3(.2126,.7152,.0722)), 1e-3));
  }
  float L = exp(s/64.), p = texture2D(tPrev, vec2(.5)).r;
  if (!(p > 0.) || p > 1e4) p = L;
  gl_FragColor = vec4(vec3(mix(p, L, 1. - exp(-uDt/(L > p ? 0.7 : 1.6)))), 1.);
}`;

const F_FINAL = `
uniform sampler2D tEsc, tDepth, tAO, tBloom, tRayos, tLum, tPrev; uniform mat4 uProjInv; uniform mat3 uCamRot; uniform vec3 uSol; uniform vec2 uPx;
uniform float uT, uCalor, uExpo, uBloom, uDensN, uAO, uEstres, uMedalla, uCamY, uRayos, uClave, uAdapta, uTM, uPS2, uTrail, uTexel; uniform vec3 uNiebla;
varying vec2 vUv;
${COMUN}
vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0., 1.); }
vec3 srgb(vec3 c){ return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-0.055, step(0.0031308, c)); }
// AgX (Troy Sobotka / Blender) con «look» contrastado
vec3 agxCurva(vec3 x){ vec3 x2 = x*x, x4 = x2*x2; return 15.5*x4*x2 - 40.14*x4*x + 31.96*x4 - 6.868*x2*x + 0.4298*x2 + 0.1191*x - 0.00232; }
vec3 agx(vec3 v){
  const mat3 M = mat3(0.842479062253094, 0.0423282422610123, 0.0423756549057051, 0.0784335999999992, 0.878468636469772, 0.0784336, 0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  const mat3 Mi = mat3(1.19687900512017, -0.0528968517574562, -0.0529716355144438, -0.0980208811401368, 1.15190312990417, -0.0980434501171241, -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  v = clamp(log2(max(M*v, 1e-10)), -12.47393, 4.026069); v = (v + 12.47393)/16.500999;
  v = agxCurva(v);
  float l = dot(v, vec3(.2126,.7152,.0722)); v = pow(max(v, 0.), vec3(1.32)); v = l + 1.38*(v - l);
  return Mi*v; // ya en espacio de pantalla (gamma)
}
// tramado ordenado 4x4 (color de 15 bits, como las consolas de 2004)
float bayer2(vec2 a){ a = floor(a); return fract(a.x/2. + a.y*a.y*.75); }
float bayer4(vec2 a){ return bayer2(.5*a)*.25 + bayer2(a); }
vec3 vdir(vec2 uv, float d){ vec4 v = uProjInv*vec4(uv*2.-1., d*2.-1., 1.); return v.xyz/v.w; }
void main(){
  vec2 uv = vUv;
  float dz = texture2D(tDepth, uv).x, D = dz >= 0.99999 ? 1e5 : length(vdir(uv, dz));
  // calima: el aire caliente ondula lo lejano y lo bajo
  float hz = uCalor*smoothstep(6., 45., D)*(1.-smoothstep(300., 2000., D))*(0.4+0.6*smoothstep(0.75, 0.3, vUv.y));
  vec2 n = vec2(ruido(uv*vec2(50.,110.)+vec2(0.,-uT*2.2)), ruido(uv*vec2(50.,110.)+vec2(7.3,-uT*2.6))) - .5;
  uv += n*hz*0.005;
  vec2 q = vUv - .5;
  float ca = 0.0016*dot(q,q)*4.;
  vec3 c = vec3(texture2D(tEsc, uv+q*ca).r, texture2D(tEsc, uv).g, texture2D(tEsc, uv-q*ca).b);
  // nitidez adaptativa (tipo CAS): realza el detalle fino que el submuestreo y el MSAA aplanan
  vec3 nb = texture2D(tEsc, uv+vec2(uPx.x,0.)).rgb + texture2D(tEsc, uv-vec2(uPx.x,0.)).rgb + texture2D(tEsc, uv+vec2(0.,uPx.y)).rgb + texture2D(tEsc, uv-vec2(0.,uPx.y)).rgb;
  float lc = dot(c, vec3(.3,.6,.1)), ln = dot(nb, vec3(.3,.6,.1))*.25;
  c = max(c + (c - nb*.25)*0.45*(1. - max(uPS2, uTexel))/(1. + abs(lc - ln)*3.), 0.);
  c *= mix(1., texture2D(tAO, uv).r, uAO);
  // perspectiva aérea: niebla de altura con dispersión hacia el sol
  vec3 Vw = normalize(uCamRot*vdir(vUv, min(dz, 0.9999)));
  float mu = max(dot(Vw, uSol), 0.)*smoothstep(-0.1, 0.05, uSol.y), diaS = smoothstep(-0.1, 0.2, uSol.y);
  vec3 solC = mix(vec3(1.25, 1.02, 0.78), vec3(1.3, 0.62, 0.3)*0.5, 1. - smoothstep(0.03, 0.3, uSol.y)); // el sol bajo tiñe naranja y pierde fuerza (extinción)
  if (D < 1e5) {
    float H = 70., e0 = exp(-max(uCamY, 0.)/H), dy = Vw.y*D;
    float col = abs(dy) > 0.05 ? (e0 - exp(-max(uCamY + dy, 0.)/H))*H/dy : e0;
    float f = 1. - exp(-uDensN*D*col);
    vec3 ins = mix(uNiebla, solC, pow(mu, 5.)*0.7);
    c = mix(c, ins, f*0.92);
  }
  // smog chilango: corta la vista a unos cientos de metros (distancia de dibujo de época) y tiñe el horizonte
  if (uPS2 > .5) {
    vec3 smog = vec3(1.18, 0.93, 0.62)*mix(0.05, 1., diaS);
    float fs = D < 1e5 ? smoothstep(30., 360., D)*0.88 : pow(1. - clamp(Vw.y, 0., 1.), 4.)*0.8;
    c = mix(c, smog, fs);
  }
  // estilo texel: bruma de distancia que toma el color del cielo y se enciende hacia el sol (aire denso, rayos)
  if (uTexel > .5) {
    vec3 br = mix(uNiebla*vec3(1.08, 1.0, 0.9), solC*vec3(1.08, 1.03, 0.92), pow(mu, 3.)*0.8);
    float fb = D < 1e5 ? smoothstep(50., 700., D)*0.45 : pow(1. - clamp(Vw.y, 0., 1.), 10.)*0.35; // cerca, aire limpio (como los renders); lejos, bruma
    c = mix(c, br, fb);
  }
  c += texture2D(tBloom, uv).rgb*uBloom;
  c += texture2D(tRayos, vUv).r*vec3(1.0, 0.86, 0.62)*uRayos;
  float Lad = texture2D(tLum, vec2(.5)).r;
  c *= uExpo*mix(1., clamp(pow(uClave/max(Lad, 1e-3), 0.65), 0.6, 1.9), uAdapta);
  c *= mix(vec3(0.95,1.0,1.06), vec3(1.08,1.0,0.88), uCalor);
  c = uTM > 0.5 ? clamp(agx(c), 0., 1.) : srgb(aces(c));
  // gradación: sombras frías, altas cálidas (separación de tonos)
  float l = dot(c, vec3(.2126,.7152,.0722));
  c += mix(vec3(-0.012, 0.004, 0.022), vec3(0.022, 0.008, -0.018), smoothstep(0.15, 0.8, l));
  c = mix(vec3(l), c, 1.06 + 0.3*uPS2 + 0.2*uTexel - 0.1*uCalor - 0.35*uEstres);
  if (uTexel > .5) { // sombras verde azuladas, luces doradas, contraste en S suave
    c += mix(vec3(-0.035, 0.0, 0.03), vec3(0.03, 0.012, -0.035), smoothstep(0.1, 0.75, l));
    c = mix(c, c*c*(3. - 2.*c), 0.35);
  }
  if (uPS2 > .5) { c *= vec3(1.05, 1.0, 0.88); c = (c - .5)*1.08 + .5; c = c*0.96 + vec3(0.02, 0.012, 0.0); }
  c += vec3(0.08, 0.03, 0.)*uCalor*smoothstep(0.08, 0.5, dot(q,q));
  // estrés: túnel de visión que late a ritmo cardiaco (más rápido con más estrés)
  float lat = 0.5 + 0.5*sin(uT*6.2832*(1.0 + 0.9*uEstres));
  float tunel = smoothstep(0.55 - 0.3*uEstres*(0.9 + 0.1*lat), 0.95, length(q*vec2(1.25, 1.)));
  c *= 1. - tunel*uEstres*0.85;
  // medalla: halo dorado que respira desde los bordes y se apaga
  c += vec3(1.0, 0.78, 0.35)*uMedalla*0.35*smoothstep(0.15, 0.6, dot(q,q)*2.);
  c *= 1. - dot(q,q)*0.55;
  if (uPS2 > .5) {
    c = mix(c, texture2D(tPrev, vUv).rgb, uTrail); // estela: el cuadro anterior se queda un instante
    c = floor(clamp(c, 0., 1.)*31. + bayer4(gl_FragCoord.xy))/31.;
  } else c += (h21(vUv*1024. + fract(uT)*91.) - .5)*0.018*(1. - uTexel);
  gl_FragColor = vec4(c, 1.);
}`;

// ---------- sol geolocalizado: Atlampa (AtlampaGeo.solEn: 19.458 N, 99.159 O, huso −6) a la hora real de CDMX ----------
// ?hora=15.5 (o 15:30) y ?dia=132 lo fijan. Mueve en sitio el vector SOL que el juego ya usa para sombras, calor y cielo.
let solJuego = null;
function ahoraCDMX() {
  const p = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Mexico_City', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric', hour12: false }).formatToParts(new Date());
  const v = (t) => +p.find((x) => x.type === t).value;
  return { dia: Math.round((Date.UTC(v('year'), v('month') - 1, v('day')) - Date.UTC(v('year'), 0, 1)) / 864e5) + 1, hora: (v('hour') % 24) + v('minute') / 60 + v('second') / 3600 };
}
const qsSol = new URLSearchParams(location.search);
function horaFija() {
  const h = qsSol.get('hora'); if (h == null) return null;
  const [a, b] = h.split(':'); return +a + (b ? +b / 60 : 0);
}
// luna de baja precisión (~1°; Meeus simplificado, como SunCalc) y fase por mes sinódico
function lunaEn(ms, lat, lon) {
  const R = Math.PI / 180, d = (ms - 946728000000) / 864e5, e = 23.4397 * R;
  const L = R * (218.316 + 13.176396 * d), M = R * (134.963 + 13.064993 * d), F = R * (93.272 + 13.22935 * d);
  const l = L + R * 6.289 * Math.sin(M), b = R * 5.128 * Math.sin(F);
  const ra = Math.atan2(Math.sin(l) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(l)), de = Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(l));
  const H = R * (280.16 + 360.9856235 * d) + lon * R - ra, fi = lat * R;
  const alt = Math.asin(Math.sin(fi) * Math.sin(de) + Math.cos(fi) * Math.cos(de) * Math.cos(H));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(fi) - Math.tan(de) * Math.cos(fi)) + Math.PI; // desde el norte
  const edad = (((ms - 947182440000) / 864e5) % 29.530588853 + 29.530588853) % 29.530588853;
  return { alt, az, luz: (1 - Math.cos(2 * Math.PI * edad / 29.530588853)) / 2 };
}
const ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const F_COPIA = 'uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tSrc, vUv); }';

export class Motor {
  constructor(canvas, q) {
    this.q = q;
    // por omisión: estilo texel (resolución nativa, texturas de texel grande); ?estilo=ps2 = parodia de 2004
    this.texel = q.estilo === 'ps2' && !/[?&]estilo=ps2(&|$)/.test(location.search);
    if (this.texel) { q.lineas = 0; q.pr = Math.min(q.pr, 1); }
    const ps2 = q.estilo === 'ps2' && !this.texel;
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.setPixelRatio(Math.min(devicePixelRatio, q.pr));
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    this.fsCam = new THREE.Camera(); this.fsEsc = new THREE.Scene();
    this.fs = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.fs.frustumCulled = false; this.fsEsc.add(this.fs);
    const K = [];
    for (let i = 0; i < 16; i++) {
      const v = new THREE.Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random()).normalize();
      const s = i / 16; v.multiplyScalar((0.1 + 0.9 * s * s) * (0.5 + Math.random() * 0.5)); K.push(v);
    }
    this.mAO = pase(F_AO, { tDepth: { value: null }, uProj: { value: new THREE.Matrix4() }, uProjInv: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() }, uK: { value: K }, uRadio: { value: 0.8 } });
    this.mAOB = pase(F_AOB, { tAO: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.mBri = pase(F_BRILLO, { tSrc: { value: null }, uUmbral: { value: 2.2 } });
    this.mBaja = pase(F_BAJA, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.mSube = pase(F_SUBE, { tSrc: { value: null }, tSuma: { value: null }, uPx: { value: new THREE.Vector2() } });
    this.mRayos = pase(F_RAYOS, { tEsc: { value: null }, tDepth: { value: null }, uSolPx: { value: new THREE.Vector2() }, uAsp: { value: 1 } });
    this.mLum = pase(F_LUM, { tEsc: { value: null }, tPrev: { value: null }, uDt: { value: 0.016 } });
    const l1 = { type: THREE.HalfFloatType, depthBuffer: false };
    this.lum = [new THREE.WebGLRenderTarget(1, 1, l1), new THREE.WebGLRenderTarget(1, 1, l1)];
    this.sol = new THREE.Vector3(0, 1, 0); this._v = new THREE.Vector3();
    this.mFin = pase(F_FINAL, {
      tEsc: { value: null }, tDepth: { value: null }, tAO: { value: null }, tBloom: { value: null }, tRayos: { value: null }, tLum: { value: null },
      uProjInv: { value: new THREE.Matrix4() }, uCamRot: { value: new THREE.Matrix3() }, uSol: { value: this.sol }, uPx: { value: new THREE.Vector2() },
      uCamY: { value: 0 }, uRayos: { value: 0 }, uClave: { value: 0.55 }, uAdapta: { value: ps2 ? 0.15 : this.texel ? 0.3 : 0.4 }, uTM: { value: 0 },
      tPrev: { value: null }, uPS2: { value: ps2 ? 1 : 0 }, uTrail: { value: 0.32 }, uTexel: { value: this.texel ? 1 : 0 },
      uT: { value: 0 }, uCalor: { value: 0 }, uEstres: { value: 0 }, uMedalla: { value: 0 }, uExpo: { value: 1 }, uBloom: { value: this.texel ? 0.12 : 0.07 }, uDensN: { value: this.texel ? 0.0018 : 0.0016 }, uAO: { value: 0.8 },
      uNiebla: { value: new THREE.Color(0.62, 0.70, 0.80) },
    });
    this.mCopia = pase(F_COPIA, { tSrc: { value: null } });
    this.tamano(); addEventListener('resize', () => this.tamano());
  }

  tamano() {
    const r = this.r;
    // tamaño = el marco 16:9 (cuadro.js), no la ventana
    if (this.q.lineas) r.setPixelRatio(this.q.lineas / caja.h); // resolución de época: pocas líneas, el navegador la estira
    r.setSize(caja.w, caja.h);
    const W = Math.floor(caja.w * r.getPixelRatio()), H = Math.floor(caja.h * r.getPixelRatio());
    for (const t of [this.rtE, this.rtAO, this.rtAO2, this.rtRayos, ...(this.rtF || []), ...(this.baja || []), ...(this.sube || [])]) t && t.dispose();
    const dt = new THREE.DepthTexture(W, H); dt.type = THREE.UnsignedIntType;
    this.rtE = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: this.q.msaa, depthTexture: dt });
    const ao = { type: THREE.UnsignedByteType, depthBuffer: false };
    this.rtAO = new THREE.WebGLRenderTarget(W >> 1, H >> 1, ao); this.rtAO2 = new THREE.WebGLRenderTarget(W >> 1, H >> 1, ao);
    this.rtF = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, { depthBuffer: false }));
    this.rtRayos = new THREE.WebGLRenderTarget(W >> 1, H >> 1, { type: THREE.HalfFloatType, depthBuffer: false });
    this.baja = []; this.sube = [];
    let w = W >> 1, h = H >> 1;
    for (let i = 0; i < 5; i++) {
      const o = { type: THREE.HalfFloatType, depthBuffer: false };
      this.baja.push(new THREE.WebGLRenderTarget(Math.max(w, 1), Math.max(h, 1), o));
      this.sube.push(new THREE.WebGLRenderTarget(Math.max(w, 1), Math.max(h, 1), o));
      w >>= 1; h >>= 1;
    }
    this.W = W; this.H = H;
    if (this.cam) {
      this.cam.aspect = caja.w / caja.h;
      // FOV «Hor+»: horizontal fijo (cam.userData.fovH) y el vertical se deduce, acotado 50–70° (pantalla vertical)
      const fh = this.cam.userData.fovH;
      if (fh) this.cam.fov = Math.min(70, Math.max(50, 2 * Math.atan(Math.tan(fh * Math.PI / 360) / this.cam.aspect) * 180 / Math.PI));
      this.cam.updateProjectionMatrix();
    }
  }

  // actualiza sol, luz directa, luz de cielo y emisivos nocturnos (cada 5 s; el sol avanza 0.25° por minuto)
  // hora y día de la historia (null = hora real); ?hora= y ?dia= mandan sobre todo. Al cambiar, se recalcula ya.
  get horaJuego() { return this._horaJuego ?? null; }
  set horaJuego(h) { this._horaJuego = h ?? null; this._tSol = 0; }
  get diaJuego() { return this._diaJuego ?? null; }
  set diaJuego(d) { this._diaJuego = d ?? null; this._tSol = 0; }

  cicloSol(esc) {
    const G = window.AtlampaGeo, ahora = performance.now();
    if (!G || !solJuego || (this._tSol && ahora - this._tSol < 5000)) return;
    this._tSol = ahora;
    const real = ahoraCDMX(), hf = horaFija();
    this.hora = hf ?? this._horaJuego ?? real.hora; this.dia = +(qsSol.get('dia') || this._diaJuego || real.dia);
    const so = G.solEn(this.dia, this.hora), alt = so.alt * Math.PI / 180, az = so.az * Math.PI / 180;
    const e = Math.sin(az) * Math.cos(alt), n = Math.cos(az) * Math.cos(alt), cg = Math.cos(G.GIRO), sg = Math.sin(G.GIRO);
    solJuego.set(e * cg - n * sg, Math.sin(alt), -(e * sg + n * cg)).normalize(); this.sol.copy(solJuego);
    // instante (UTC) de esa hora en CDMX (huso −6, sin horario de verano desde 2022)
    const ms = Date.UTC(new Date().getUTCFullYear(), 0, 1) + (this.dia - 1) * 864e5 + (this.hora + 6) * 36e5;
    const lu = lunaEn(ms, 19.4582, -99.1589), le = Math.sin(lu.az) * Math.cos(lu.alt), ln = Math.cos(lu.az) * Math.cos(lu.alt);
    (this.luna ||= new THREE.Vector3()).set(le * cg - ln * sg, Math.sin(lu.alt), -(le * sg + ln * cg)).normalize();
    this.luzLuna = lu.luz * ss(-0.02, 0.25, this.luna.y);
    const y = solJuego.y, dia = ss(-0.1, 0.2, y), luzSol = ss(-0.02, 0.18, y), ocaso = (1 - ss(0.03, 0.35, y)) * ss(-0.12, 0, y);
    this.noche = 1 - dia;
    if (!this._sol) esc.traverse((o) => { if (o.isDirectionalLight && o.castShadow) this._sol = o; });
    if (this._sol) {
      // de día el sol; de noche la luna (fase real), azulada, con sus propias sombras
      this.usaLuna = luzSol < 0.02 && this.luzLuna > 0.02;
      if (this.usaLuna) { this._sol.intensity = 0.9 * this.luzLuna; this._sol.color.setRGB(0.62, 0.72, 1.0); } else {
        this._sol.intensity = 9 * Math.pow(luzSol, 0.8);
        this._sol.color.setRGB(1.0, 0.86, 0.68).lerp(this._cOcaso || (this._cOcaso = new THREE.Color(1.0, 0.5, 0.24)), ocaso * 0.8);
      }
    }
    esc.environmentIntensity = 0.42 * (4 - 3 * dia); // el cielo nocturno es muy oscuro: se le da más peso
    REBOTE.value.setRGB(0.30, 0.25, 0.19).multiplyScalar(0.05 + 0.95 * luzSol);
    const f = this.mFin.uniforms;
    f.uNiebla.value.setRGB(0.06, 0.08, 0.14).lerp(this._nDia || (this._nDia = new THREE.Color(0.62, 0.70, 0.80)), dia);
    f.uNiebla.value.lerp(this._nOc || (this._nOc = new THREE.Color(0.85, 0.52, 0.36)), ocaso * 0.5);
    f.uAdapta.value = (this.texel ? 0.3 : 0.15) + 0.5 * this.noche * this.noche;
    // luz de cielo (IBL): se rehace cuando el sol se movió más de ~2°
    if (!this._solIBL || this._solIBL.dot(solJuego) < 0.9994) {
      (this._solIBL ||= new THREE.Vector3()).copy(solJuego);
      if (!this._iblEsc) {
        this._iblEsc = new THREE.Scene(); this._pm = new THREE.PMREMGenerator(this.r);
        this._iblEsc.add(new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), materialCielo(solJuego, 0)));
        this._piso = new THREE.Mesh(new THREE.CircleGeometry(90, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.30, 0.27) }));
        this._piso.position.y = -2; this._iblEsc.add(this._piso);
      }
      this._piso.material.color.setRGB(0.32, 0.30, 0.27).multiplyScalar(0.06 + 0.94 * dia);
      const viejo = this._env; this._env = this._pm.fromScene(this._iblEsc, 0.02, 0.1, 500);
      esc.environment = this._env.texture; if (viejo) viejo.dispose();
    }
    // emisivos: userData.noche = intensidad máxima de noche (ventanas, locales); userData.dia = sólo de día (luz que atraviesa hojas)
    esc.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
        if (m.userData.noche) { m.emissiveIntensity = m.userData.noche * ss(0.15, 0.85, this.noche); if (m.userData.soloNoche) m.visible = m.emissiveIntensity > 0.01; }
        else if (m.userData.dia) m.emissiveIntensity = m.userData.dia * (1 - this.noche);
      }
    });
  }

  pasa(mat, rt) { this.fs.material = mat; this.r.setRenderTarget(rt); this.r.render(this.fsEsc, this.fsCam); }

  render(esc, cam, u) {
    if (this.cam !== cam) { this.cam = cam; this.tamano(); } // primera vez: aplica el FOV Hor+
    this.cicloSol(esc);
    // juego.js coloca la luz sobre SOL cada cuadro: de noche se reubica sobre la luna
    if (this.usaLuna && this._sol) this._sol.position.copy(this._sol.target.position).addScaledVector(this.luna, 200);
    // mapa de sombras a medio ritmo: se rehace si la luz se movió (cámara de sombra que sigue al jugador, sol)
    // y si no, cada 2 cuadros (autos y gente). Ahorra ~0.5–1 ms.
    const r0 = this.r, sl = this._sol;
    if (sl) {
      r0.shadowMap.autoUpdate = false;
      const mov = !this._sp || !this._sp.equals(sl.position) || this._sc !== sl.shadow.camera.right;
      this._fr = (this._fr || 0) + 1;
      if (mov || this._fr % 2 === 0) r0.shadowMap.needsUpdate = true;
      (this._sp ||= new THREE.Vector3()).copy(sl.position); this._sc = sl.shadow.camera.right;
    }
    const r = this.r;
    r.setRenderTarget(this.rtE); r.render(esc, cam);
    // oclusión ambiental
    const a = this.mAO.uniforms;
    a.tDepth.value = this.rtE.depthTexture; a.uProj.value.copy(cam.projectionMatrix); a.uProjInv.value.copy(cam.projectionMatrixInverse);
    a.uPx.value.set(1 / this.W, 1 / this.H);
    this.pasa(this.mAO, this.rtAO);
    this.mAOB.uniforms.tAO.value = this.rtAO.texture; this.mAOB.uniforms.uPx.value.set(2 / this.W, 2 / this.H);
    this.pasa(this.mAOB, this.rtAO2);
    // bloom (filtro dual)
    this.mBri.uniforms.tSrc.value = this.rtE.texture; this.pasa(this.mBri, this.baja[0]);
    for (let i = 1; i < 5; i++) {
      const s = this.baja[i - 1]; this.mBaja.uniforms.tSrc.value = s.texture; this.mBaja.uniforms.uPx.value.set(1 / s.width, 1 / s.height);
      this.pasa(this.mBaja, this.baja[i]);
    }
    let src = this.baja[4];
    for (let i = 3; i >= 0; i--) {
      const m = this.mSube.uniforms; m.tSrc.value = src.texture; m.tSuma.value = this.baja[i].texture; m.uPx.value.set(1 / src.width, 1 / src.height);
      this.pasa(this.mSube, this.sube[i]); src = this.sube[i];
    }
    // rayos de sol: sólo si el sol cae cerca o dentro del encuadre
    const sp = this._v.copy(this.sol).multiplyScalar(1000).add(cam.position).project(cam);
    const fr = cam.getWorldDirection(this._d || (this._d = new THREE.Vector3())).dot(this.sol);
    const rayos = fr > 0 ? Math.max(0, 1 - Math.max(Math.abs(sp.x), Math.abs(sp.y)) / 1.6) : 0;
    if (rayos > 0) {
      const g = this.mRayos.uniforms; g.tEsc.value = this.rtE.texture; g.tDepth.value = this.rtE.depthTexture;
      g.uSolPx.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5); g.uAsp.value = this.W / this.H;
      this.pasa(this.mRayos, this.rtRayos);
    }
    // adaptación de exposición
    const lm = this.mLum.uniforms; lm.tEsc.value = this.rtE.texture; lm.tPrev.value = this.lum[0].texture; lm.uDt.value = u.dt || 0.016;
    this.pasa(this.mLum, this.lum[1]); this.lum.reverse();
    // composición
    const f = this.mFin.uniforms;
    f.tRayos.value = this.rtRayos.texture; f.tLum.value = this.lum[0].texture; f.uRayos.value = rayos * (this.texel ? 1.5 : 0.9) * (1 - (this.noche || 0));
    f.uCamRot.value.setFromMatrix4(cam.matrixWorld); f.uCamY.value = cam.position.y; f.uPx.value.set(1 / this.W, 1 / this.H);
    f.tEsc.value = this.rtE.texture; f.tDepth.value = this.rtE.depthTexture; f.tAO.value = this.rtAO2.texture; f.tBloom.value = this.sube[0].texture;
    f.uProjInv.value.copy(cam.projectionMatrixInverse);
    f.uT.value = u.t; f.uCalor.value = u.calor; f.uExpo.value = u.expo; f.uEstres.value = u.estres || 0; f.uMedalla.value = u.medalla || 0;
    if (f.uPS2.value > 0.5) {
      f.tPrev.value = this.rtF[0].texture; this.pasa(this.mFin, this.rtF[1]);
      this.mCopia.uniforms.tSrc.value = this.rtF[1].texture; this.pasa(this.mCopia, null); this.rtF.reverse();
    } else this.pasa(this.mFin, null);
  }
}

// Cielo: degradado con calima, sol HDR y cúmulos dispersos
export function materialCielo(solDir, disco = 1) {
  if (disco && !solJuego) solJuego = solDir; // el vector SOL del juego: el ciclo solar lo mueve en sitio
  return new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSol: { value: solDir }, uT: { value: 0 }, uDisco: { value: disco } },
    vertexShader: 'varying vec3 vDir; void main(){ vec4 w = modelMatrix*vec4(position,1.); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix*viewMatrix*w; gl_Position.z = gl_Position.w*0.99999; }',
    fragmentShader: `
uniform vec3 uSol; uniform float uT, uDisco; varying vec3 vDir;
${COMUN}
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s += a*ruido(p); p = p*2.03 + 1.7; a *= .5; } return s; }
void main(){
  vec3 d = normalize(vDir);
  float h = max(d.y, 0.);
  // día / ocaso / noche según la altura del sol verdadero (uSol puede estar bajo el horizonte)
  float dia = smoothstep(-0.12, 0.22, uSol.y), ocaso = (1. - smoothstep(0.03, 0.3, uSol.y))*smoothstep(-0.16, -0.01, uSol.y);
  float haciaSol = pow(max(dot(normalize(d.xz + 1e-4), normalize(uSol.xz + 1e-4)), 0.)*0.5 + 0.5, 3.);
  vec3 zen = mix(vec3(0.007, 0.013, 0.04), vec3(0.045, 0.19, 0.60), dia), hor = mix(vec3(0.075, 0.055, 0.05), vec3(0.50, 0.66, 0.88), dia); // de noche: resplandor naranja de la ciudad
  hor = mix(hor, vec3(1.15, 0.5, 0.2), ocaso*0.85*haciaSol); zen = mix(zen, vec3(0.16, 0.12, 0.3), ocaso*0.5);
  vec3 c = mix(hor, zen, pow(h, 0.42));
  float s = max(dot(d, uSol), 0.);
  c += (vec3(1., .85, .6)*pow(s, 6.)*0.45 + vec3(1., .92, .75)*pow(s, 90.)*1.2)*smoothstep(-0.1, 0.05, uSol.y);
  if (d.y > 0.) {
    vec2 p = d.xz/(d.y + 0.08)*1.4 + vec2(uT*0.006, 0.);
    float cob = smoothstep(0.58, 0.82, fbm(p));
    float luz = 0.75 + 0.6*pow(s, 3.);
    vec3 nube = mix(vec3(0.05, 0.06, 0.1), mix(vec3(1.02, 1.0, 0.97), vec3(1.3, 0.62, 0.38), ocaso*haciaSol)*luz*1.5, dia);
    c = mix(c, nube, cob*smoothstep(0.02, 0.25, d.y)*0.9);
    // estrellas (sólo de noche; la ciudad deja ver pocas)
    vec2 ce = floor(d.xz/(d.y + 0.25)*260.);
    c += vec3(0.9, 0.95, 1.)*step(0.9975, h21(ce))*(1. - dia)*(1. - cob)*0.5*smoothstep(0.1, 0.4, d.y);
  } else c = mix(hor*0.85, vec3(0.42, 0.40, 0.37)*mix(0.06, 1., dia), clamp(-d.y*4., 0., 1.));
  c *= 1.65;
  c += vec3(1., .96, .88)*smoothstep(0.99955, 0.9998, s)*60.*uDisco*smoothstep(-0.01, 0.01, d.y)*mix(vec3(1.), vec3(1., 0.55, 0.3), ocaso);
  gl_FragColor = vec4(c, 1.);
}`,
  });
}
