/**
 * Superficies de agua del embalse y la restitución. Representación visual: el color, el oleaje y la
 * espuma son un dibujo; los niveles y las intensidades salen del balance hídrico calculado.
 */
import * as THREE from 'three';
import { val } from '../data/parametros';
import { GLSL_CIELO, UNIFORMES_CIELO } from './motor';
import { UNIF_CORTE_EXT } from './particulas';
import { azar } from './materiales';
import { Z_SALIDA, Z_TOMA } from './perfil';
import { LIMITE, PASO_VANO, X_ANA_CUA, X_PRINCIPAL, altura, lineas } from './terreno';

const N_U = val('nUnidades');

/** Textura periódica: pendiente de oleaje (RG), espuma celular (B) y manchas suaves (A). */
function texturaAgua(n = 256): THREE.DataTexture {
  const r = azar(41);
  const h = new Float32Array(n * n);
  const ondas = Array.from({ length: 46 }, () => {
    const k = 2 + Math.floor(r() * 22);
    const a = r() * 2 * Math.PI;
    return { kx: Math.round(k * Math.cos(a)), ky: Math.round(k * Math.sin(a)), f: r() * 6.283, amp: 1 / Math.pow(k, 1.15) };
  });
  const man = new Float32Array(n * n);
  const lentas = Array.from({ length: 14 }, () => ({ kx: Math.round((r() - 0.5) * 9), ky: Math.round((r() - 0.5) * 9), f: r() * 6.283 }));
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * 2 * Math.PI;
      const v = (y / n) * 2 * Math.PI;
      let s = 0;
      for (const o of ondas) s += o.amp * Math.sin(o.kx * u + o.ky * v + o.f);
      let m = 0;
      for (const o of lentas) m += Math.sin(o.kx * u + o.ky * v + o.f);
      h[y * n + x] = s;
      man[y * n + x] = m / 14;
    }
  // Espuma: borde entre celdas aleatorias (distancia al segundo punto menos al primero).
  const np = 150;
  const pts = Array.from({ length: np }, () => [r() * n, r() * n]);
  const d = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let d1 = 1e9;
      let d2 = 1e9;
      for (const p of pts) {
        let dx = Math.abs(p[0] - x);
        let dy = Math.abs(p[1] - y);
        if (dx > n / 2) dx = n - dx;
        if (dy > n / 2) dy = n - dy;
        const q = Math.sqrt(dx * dx + dy * dy);
        if (q < d1) { d2 = d1; d1 = q; } else if (q < d2) d2 = q;
      }
      const i = y * n + x;
      const gx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const gy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      d[i * 4] = 128 + Math.max(-127, Math.min(127, gx * 210));
      d[i * 4 + 1] = 128 + Math.max(-127, Math.min(127, gy * 210));
      d[i * 4 + 2] = 255 * Math.pow(Math.max(0, 1 - (d2 - d1) / 9), 1.4);
      d[i * 4 + 3] = 128 + 120 * Math.max(-1, Math.min(1, man[i] * 2.4));
    }
  const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export const TEX_AGUA = { value: null as THREE.DataTexture | null };

export class Agua {
  readonly grupo = new THREE.Group();
  readonly embalse: THREE.Mesh;
  readonly restitucion: THREE.Mesh;
  private readonly uE;
  private readonly uR;
  private readonly qU = new Float32Array(N_U);

  constructor(niebla: THREE.Fog) {
    TEX_AGUA.value = texturaAgua();
    const base = () => ({
      ...UNIFORMES_CIELO,
      tAgua: TEX_AGUA, uT: { value: 0 }, uCorte: UNIF_CORTE_EXT, uAv: { value: 0 },
      uFog: { value: new THREE.Vector2(niebla.near, niebla.far) },
      uTinte: { value: new THREE.Color() }, uSomero: { value: new THREE.Color() },
      uVert: { value: new THREE.Vector4() }, uAna: { value: new THREE.Vector4() },
      uQ: { value: this.qU }, uRest: { value: 0 },
    });
    this.uE = base();
    this.uR = base();
    this.uE.uTinte.value.set(0x85814c);
    this.uE.uSomero.value.set(0xb8955a);
    this.uR.uTinte.value.set(0x97874f);
    this.uR.uSomero.value.set(0xc49c62);
    this.uR.uRest.value = 1;
    const zo = Z_SALIDA + 0.2;
    // x central, semiancho y z inicial de la zona de espuma; w = intensidad 0–1.
    this.uR.uVert.value.set(X_PRINCIPAL - 9 * PASO_VANO, 9 * PASO_VANO, 14, 0);
    this.uR.uAna.value.set(X_ANA_CUA - 8 * PASO_VANO, 8 * PASO_VANO, 14, 0);
    this.embalse = new THREE.Mesh(plano(-LIMITE, Z_TOMA, -1), this.material(this.uE));
    this.restitucion = new THREE.Mesh(plano(-26, LIMITE, 1, zo), this.material(this.uR));
    for (const m of [this.embalse, this.restitucion]) {
      m.frustumCulled = false;
      m.renderOrder = 1;
      this.grupo.add(m);
    }
  }

  private material(uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      uniforms,
      vertexShader: `
        attribute float aFondo; varying vec3 vW; varying float vH;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vH = w.y - aFondo; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `
        varying vec3 vW; varying float vH;
        uniform sampler2D tAgua; uniform float uT, uCorte, uAv, uRest, uQ[${N_U}];
        uniform vec2 uFog; uniform vec3 uTinte, uSomero; uniform vec4 uVert, uAna;
        ${GLSL_CIELO}
        float zona(vec4 v, vec2 p, float ruido){
          if (v.w < .002) return 0.;
          float largo = 70. + 520. * v.w;
          float ancho = v.y + (p.y - v.z) * .13;
          float lx = 1. - smoothstep(ancho * .8, ancho * 1.08 + 8., abs(p.x - v.x) + ruido * 26.);
          float lz = smoothstep(v.z - 4., v.z + 6., p.y) * (1. - smoothstep(largo * .18, largo, p.y - v.z + ruido * 60.));
          return lx * lz * (.35 + .65 * sqrt(v.w));
        }
        void main(){
          if (vW.x > uCorte) discard;
          vec3 V = cameraPosition - vW; float dist = length(V); V /= dist;
          vec2 p = vW.xz;
          vec4 a = texture2D(tAgua, p / 46. + vec2(.013, uAv * .021));
          vec4 b = texture2D(tAgua, p.yx / 131. + vec2(uAv * .008 + .3, -.006 * uT));
          vec4 c = texture2D(tAgua, p / 620. + vec2(.002 * uT, uAv * .0016));
          float lejos = 1. / (1. + dist * .0016);
          vec2 s = (a.xy - .5) * .42 * lejos + (b.xy - .5) * .4 * lejos + (c.xy - .5) * .22;
          vec3 N = normalize(vec3(-s.x, 1., -s.y));
          float F = .03 + .8 * pow(1. - max(dot(N, V), 0.), 4.);
          vec3 R = reflect(-V, N); R.y = abs(R.y);
          float turb = c.a * .6 + b.a * .4;
          vec3 agua = mix(uTinte, uSomero, clamp(smoothstep(6., .2, vH) * .85 + (turb - .5) * .5, 0., 1.));
          agua *= .62 + .38 * max(dot(N, uSol), 0.);
          // Espuma de los vertederos y borboteo a la salida de cada turbina en servicio.
          float e = 0.;
          vec3 espuma = vec3(.86, .82, .7);
          if (uRest > .5) {
            float z1 = max(zona(uVert, p, turb - .5), zona(uAna, p, turb - .5));
            e = z1;
            float u = (p.x + 360.) / 36.;
            if (u > 0. && u < ${N_U}. && p.y < 260.) {
              int k = int(u);
              float q = uQ[k];
              float cx = abs(fract(u) - .5) * 2.;
              e = max(e, q * .3 * (1. - smoothstep(.62, .95, cx + (turb - .5) * .3)) * (1. - smoothstep(30., 70. + 170. * q, p.y - ${Z_SALIDA}. + (turb - .5) * 60.)));
            }
            vec4 f1 = texture2D(tAgua, vec2(p.x / 27., p.y / 74. - uAv * .05));
            vec4 f2 = texture2D(tAgua, vec2(p.x / 61. + .4, p.y / 120. - uAv * .028));
            float trama = f1.b * .65 + f2.b * .6;
            float solida = smoothstep(.62, 1.1, e + (f2.a - .5) * .7);
            e = clamp(smoothstep(1. - e * 1.05, 1.12 - e * .5, trama * .9 + e * .32) + solida * .5, 0., 1.) * step(.01, e);
            espuma = mix(vec3(.56, .51, .37), vec3(.86, .83, .73), clamp(trama * 1.1 + (f2.a - .5) * .5, 0., 1.));
          }
          float orilla = smoothstep(.5, .0, vH) * smoothstep(-.6, .1, vH) * .3 * a.b;
          vec3 col = mix(agua, cielo(R), F);
          col += vec3(1., .86, .6) * pow(max(dot(R, uSol), 0.), 260.) * 2.2 * lejos;
          col += vec3(1., .86, .6) * pow(max(dot(R, uSol), 0.), 18.) * .1;
          col = mix(col, espuma, clamp(e + orilla, 0., .92));
          col = mix(col, uHor, smoothstep(uFog.x, uFog.y, dist));
          gl_FragColor = vec4(col, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
  }

  /** Niveles (y) y caudales calculados. `dt` es tiempo simulado. */
  actualizar(yE: number, yR: number, fP: number, fA: number, caudales: Float32Array, qTotal: number, dt: number): void {
    this.embalse.position.y = yE;
    this.restitucion.position.y = yR;
    this.uE.uT.value = this.uR.uT.value = (this.uR.uT.value + dt) % 10000;
    // El arrastre visible de la superficie acompaña al caudal.
    this.uE.uAv.value = (this.uE.uAv.value + dt * 0.35) % 100000;
    this.uR.uAv.value = (this.uR.uAv.value + dt * (0.35 + Math.min(3, qTotal / 14500))) % 100000;
    this.uR.uVert.value.w += (fP - this.uR.uVert.value.w) * Math.min(1, dt * 0.7);
    this.uR.uAna.value.w += (fA - this.uR.uAna.value.w) * Math.min(1, dt * 0.7);
    this.qU.set(caudales);
  }
}

/** Plano de agua con la cota del fondo por vértice, para teñir los bajos. */
function plano(z0: number, z1: number, lado: 1 | -1, zCasa = 0): THREE.BufferGeometry {
  const xs = lineas(0, 1500, 62, 210, [-LIMITE, -408, 408, LIMITE]);
  const zt = lineas(0, 700, 40, 210, [z0, z1, zCasa]).filter((z) => z >= z0 && z <= z1);
  const nx = xs.length;
  const nz = zt.length;
  const pos = new Float32Array(nx * nz * 3);
  const fondo = new Float32Array(nx * nz);
  const idx: number[] = [];
  for (let j = 0, k = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, k++) {
      const x = xs[i];
      const z = zt[j];
      pos[k * 3] = x;
      pos[k * 3 + 2] = z;
      fondo[k] = altura(x, z);
      if (i + 1 >= nx || j + 1 >= nz) continue;
      // La casa de máquinas interrumpe el plano de restitución.
      const cx = (x + xs[i + 1]) / 2;
      const cz = (z + zt[j + 1]) / 2;
      if (lado > 0 && Math.abs(cx) < 408 && cz < zCasa) continue;
      if (lado > 0 && cx > 408 && cz < 40) continue;
      idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aFondo', new THREE.BufferAttribute(fondo, 1));
  g.setIndex(idx);
  return g;
}
