/**
 * Perfil hidráulico de una unidad: única fuente de forma para el corte de hormigón, las
 * superficies del pasaje y las trayectorias visuales del agua. Matemática pura, sin Three.js.
 *
 * Ejes locales de la unidad (metros): x a lo largo de la presa, y vertical con y = cota − 60,
 * z en el sentido del río. El eje de la turbina es la recta x = z = 0.
 */
import { val } from '../data/parametros';

export const DATUM = 60;
export const aY = (msnm: number): number => msnm - DATUM;

export const R_PALA = val('diametroRodete') / 2;
export const R_CUBO = 2.1;
export const R_GARGANTA = R_PALA + 0.05;
export const Y_RODETE = aY(val('cotaRodete'));
/** Distribuidor: piso, techo y radio de pivotes de los álabes directrices. */
export const YD0 = Y_RODETE + 2.4;
export const YD1 = Y_RODETE + 6.2;
export const R_DIR = 5.95;
/** Predistribuidor (álabes fijos). */
export const R_FIJO0 = 7.3;
export const R_FIJO1 = 8.6;
export const R_ANILLO = 7.0;

export const Z_TOMA = -38;
export const Z_CAMARA = -14;
export const Z_SALIDA = 42;
export const Y_PISO_SALA = 9;
export const Y_CORONA = aY(val('cotaCoronamiento'));
export const Y_PLATAFORMA = 15;
export const Y_TECHO = 32;
export const Y_BASE = -38;
export const LUZ = val('luzPuente');
export const PASO = val('anchoUnidad');

const mez = (a: number, b: number, t: number): number => a + (b - a) * t;
const suave = (t: number): number => {
  const x = t < 0 ? 0 : t > 1 ? 1 : t;
  return x * x * (3 - 2 * x);
};

// ————————————————————————————————————————————————— Toma de agua
const tz = (z: number): number => Math.min(1, Math.max(0, (z - Z_TOMA) / (Z_CAMARA - Z_TOMA)));
export const techoToma = (z: number): number => -3.2 + 11.2 * Math.pow(1 - tz(z), 1.7);
export const pisoToma = (z: number): number => -12 - 4 * Math.pow(1 - tz(z), 1.3);
export const semiAnchoToma = (z: number): number => 15 - 2 * tz(z);

// ————————————————————————————————————————————————— Semiespiral (planta)
/** Pared exterior de la cámara en planta (x, z), desde el borde izquierdo de la toma al derecho. */
const PLANTA: ReadonlyArray<readonly [number, number]> = [
  [-13, -14], [-12.95, -7], [-12.6, 0], [-11, 5.5], [-7, 9.1], [0, 10.3], [6.2, 7.8], [9.2, 2.6], [10, -3], [11.6, -8.6], [13, -14],
];
export const N_PLANTA = 64;
/** Pared suavizada: N_PLANTA+1 pares (x, z). */
export const PARED: Float32Array = (() => {
  const out = new Float32Array((N_PLANTA + 1) * 2);
  const n = PLANTA.length - 1;
  for (let i = 0; i <= N_PLANTA; i++) {
    const u = (i / N_PLANTA) * n;
    const k = Math.min(n - 1, Math.floor(u));
    const t = u - k;
    for (let c = 0; c < 2; c++) {
      const p0 = PLANTA[Math.max(0, k - 1)][c];
      const p1 = PLANTA[k][c];
      const p2 = PLANTA[k + 1][c];
      const p3 = PLANTA[Math.min(n, k + 2)][c];
      out[i * 2 + c] =
        0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
    }
  }
  return out;
})();

/** Radio de la pared por ángulo recorrido desde el borde izquierdo (en sentido de giro del agua). */
const TABLA_R = (() => {
  const n = 180;
  const r = new Float32Array(n + 1).fill(0);
  const ini = Math.atan2(-14, -13);
  for (let k = 0; k <= n; k++) {
    const th = ini - (k / n) * 2 * Math.PI;
    let mejor = 14;
    let dm = 1e9;
    for (let i = 0; i <= N_PLANTA; i++) {
      const x = PARED[i * 2];
      const z = PARED[i * 2 + 1];
      let d = Math.atan2(z, x) - th;
      d = Math.abs(Math.atan2(Math.sin(d), Math.cos(d)));
      if (d < dm) {
        dm = d;
        mejor = Math.hypot(x, z);
      }
    }
    r[k] = dm < 0.12 ? mejor : 19;
  }
  return r;
})();
const TH_INI = Math.atan2(-14, -13);
export function radioPared(theta: number): number {
  let d = (TH_INI - theta) / (2 * Math.PI);
  d -= Math.floor(d);
  const u = d * 180;
  const k = Math.min(179, Math.floor(u));
  return mez(TABLA_R[k], TABLA_R[k + 1], u - k);
}

export const techoCamara = (z: number): number => mez(techoToma(Z_CAMARA), -4.9, suave((z + 14) / 18));
export const pisoCamara = (z: number): number => mez(pisoToma(Z_CAMARA), -10.7, suave((z + 14) / 18));
export const Y_ANILLO_INF = YD0 - 0.35;
export const Y_ANILLO_SUP = YD1 + 0.35;

// ————————————————————————————————————————————————— Tubo de aspiración
/** Secciones clave: z, y del centro, ángulo de avance (rad, 0 = +z, −π/2 = hacia abajo), semialto, semiancho, exponente. */
const SEC: ReadonlyArray<readonly [number, number, number, number, number, number]> = [
  [0, Y_RODETE - 1.4, -Math.PI / 2, R_GARGANTA, R_GARGANTA, 2],
  [0, -17, -Math.PI / 2, 5.2, 5.2, 2],
  [0.15, -20.4, -Math.PI / 2 + 0.06, 5.55, 5.8, 2.05],
  [1.5, -24.3, -1.12, 5.25, 7.0, 2.4],
  [5.4, -27.5, -0.5, 4.5, 8.7, 3.2],
  [12, -28.7, 0.0, 4.15, 10.8, 5],
  [22, -27.9, 0.1, 4.75, 12.3, 7],
  [32, -26.8, 0.1, 5.6, 13.4, 9],
  [Z_SALIDA, -25.5, 0.1, 6.5, 14.2, 11],
];
export const N_ASP = 48;
/** Por sección: z, y, cosφ, senφ, semialto, semiancho, exponente. */
export const ASP: Float32Array = (() => {
  const out = new Float32Array((N_ASP + 1) * 7);
  const n = SEC.length - 1;
  const cr = (c: number, k: number, t: number): number => {
    const p1 = SEC[k][c];
    const p2 = SEC[k + 1][c];
    const p0 = k > 0 ? SEC[k - 1][c] : 2 * p1 - p2;
    const p3 = k < n - 1 ? SEC[k + 2][c] : 2 * p2 - p1;
    return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  };
  for (let i = 0; i <= N_ASP; i++) {
    const u = (i / N_ASP) * n;
    const k = Math.min(n - 1, Math.floor(u));
    const t = u - k;
    const ang = cr(2, k, t);
    const o = i * 7;
    out[o] = cr(0, k, t);
    out[o + 1] = cr(1, k, t);
    out[o + 2] = Math.cos(ang);
    out[o + 3] = Math.sin(ang);
    out[o + 4] = cr(3, k, t);
    out[o + 5] = cr(4, k, t);
    out[o + 6] = Math.max(2, cr(5, k, t));
  }
  return out;
})();

/** Factor radial de la superelipse en la dirección ψ. */
export function superelipse(psi: number, n: number): number {
  const c = Math.abs(Math.cos(psi));
  const s = Math.abs(Math.sin(psi));
  return Math.pow(Math.pow(c, n) + Math.pow(s, n), -1 / n);
}

/** Contorno en x = 0: lado +1 = superior/interior del codo, −1 = inferior/exterior. */
export function contornoAspiracion(lado: 1 | -1): Array<[number, number]> {
  const pts: Array<[number, number]> = [];
  for (let i = 0; i <= N_ASP; i++) {
    const o = i * 7;
    const hh = ASP[o + 4] * lado;
    // Normal = avance girado +90° en el plano (z, y).
    pts.push([ASP[o] - ASP[o + 3] * hh, ASP[o + 1] + ASP[o + 2] * hh]);
  }
  return pts;
}

// ————————————————————————————————————————————————— Trayectorias del agua (cinemáticas)
export const SEGMENTOS = ['aproximación', 'toma', 'semiespiral', 'distribuidor', 'giro', 'rodete', 'aspiración', 'restitución'] as const;

export interface AmbienteFlujo {
  /** Ángulo de los álabes directrices respecto de la tangente (rad). */
  alfa: number;
  /** Índice de remolino residual 0–1. */
  remolino: number;
  /** Niveles locales de embalse y restitución (y). */
  yEmbalse: number;
  yRestitucion: number;
}

export const anguloDirectriz = (a: number): number => ((6 + 44 * a) * Math.PI) / 180;

const Y_RUN0 = Y_RODETE + 1.3;
const Y_RUN1 = Y_RODETE - 1.4;
const R3 = 7.6;
const R4 = 5.1;

function cotSegura(alfa: number): number {
  const a = alfa < 0.24 ? 0.24 : alfa;
  return Math.cos(a) / Math.sin(a);
}

/** Ángulo de llegada de un filete al anillo, según su posición lateral ξ en la toma. */
function anguloAnillo(xi: number): number {
  return Math.atan2(Z_CAMARA, 12.9 * xi) - 0.35 - ((1 - xi) / 2) * (2 * Math.PI - 1.5);
}

/**
 * Posición de un filete de agua. `xi` ∈ (−1, 1) es la posición lateral en la toma y `eta` ∈ (0, 1)
 * la relativa en altura. Escribe x, y, z en `out[o..o+2]`.
 */
export function posicionFlujo(
  seg: number, p: number, xi: number, eta: number, amb: AmbienteFlujo, out: Float32Array, o: number,
): void {
  let x: number;
  let y: number;
  let z: number;
  if (seg <= 1) {
    if (seg === 0) {
      const e = suave(p);
      z = mez(-84, Z_TOMA, p);
      x = xi * mez(17.6, 14.7, e);
      y = mez(mez(-19.4, pisoToma(Z_TOMA) + 0.4, e), mez(amb.yEmbalse - 1.2, techoToma(Z_TOMA) - 0.4, e), eta);
    } else {
      z = mez(Z_TOMA, Z_CAMARA, p);
      const w = mez(14.7, 12.9, p);
      // Los dos tajamares dividen la toma en tres vanos.
      const cv = (2 * w) / 3;
      const c = Math.min(2, Math.max(0, Math.floor((xi + 1) * 1.5)));
      const l = (xi + 1) * 1.5 - c - 0.5;
      const angosta = 1 - 0.24 * Math.min(1, Math.min(p, 1 - p) * 9);
      x = (c - 1) * cv + l * cv * angosta;
      y = mez(pisoToma(z) + 0.4, techoToma(z) - 0.4, eta);
    }
  } else if (seg <= 5) {
    const thF = anguloAnillo(xi);
    const yd = mez(YD0 + 0.25, YD1 - 0.25, eta);
    let th: number;
    let r: number;
    const cot = cotSegura(amb.alfa);
    if (seg === 2) {
      const xe = 12.9 * xi;
      const th0 = Math.atan2(Z_CAMARA, xe);
      const r0 = Math.hypot(xe, Z_CAMARA);
      th = mez(th0, thF, Math.pow(p, 0.92));
      r = R3 + (r0 - R3) * Math.pow(1 - p, 1.35);
      const rp = radioPared(th) - 0.6;
      if (r > rp && p > 0.02) r = rp < R3 ? R3 : mez(r, rp, Math.min(1, p * 12));
      const e = suave(p);
      y = mez(mez(pisoToma(Z_CAMARA) + 0.4, techoToma(Z_CAMARA) - 0.4, eta), yd, e);
    } else {
      const th3 = thF - cot * Math.log(R3 / R4) * 0.8;
      const rn = Math.sqrt(R_CUBO * R_CUBO * 1.16 + (1 - eta) * (R_PALA * R_PALA * 0.95 - R_CUBO * R_CUBO * 1.16));
      if (seg === 3) {
        r = mez(R3, R4, p);
        th = thF - cot * Math.log(R3 / r) * 0.8;
        y = yd;
      } else if (seg === 4) {
        // Giro meridiano de radial a axial: Bézier cuadrática con vértice en (rn, yd).
        const q = 1 - p;
        r = q * q * R4 + 2 * q * p * rn + p * p * rn;
        y = q * q * yd + 2 * q * p * mez(yd, Y_RUN0, 0.35) + p * p * Y_RUN0;
        th = th3 - 0.42 * cot * p;
      } else {
        r = rn;
        y = mez(Y_RUN0, Y_RUN1, p);
        th = th3 - 0.42 * cot - 0.3 * cot * (p - 0.5 * p * p);
      }
    }
    x = r * Math.cos(th);
    z = r * Math.sin(th);
  } else {
    const cot = cotSegura(amb.alfa);
    const rn = Math.sqrt(R_CUBO * R_CUBO * 1.16 + (1 - eta) * (R_PALA * R_PALA * 0.95 - R_CUBO * R_CUBO * 1.16));
    // El hueco que deja el cubo se cierra aguas abajo del cono.
    const s = seg === 6 ? p : 1;
    const lleno = Math.sqrt(1 - eta) * 0.97;
    const rr = mez(rn / R_GARGANTA, lleno, suave(s * 3));
    const psi =
      anguloAnillo(xi) - cot * Math.log(R3 / R4) * 0.8 - 0.42 * cot - 0.15 * cot -
      (amb.remolino * 11 + 0.25) * (1 - Math.exp(-3.2 * s));
    const u = s * N_ASP;
    const k = Math.min(N_ASP - 1, Math.floor(u));
    const t = u - k;
    const a = k * 7;
    const b = a + 7;
    const hh = mez(ASP[a + 4], ASP[b + 4], t);
    const hw = mez(ASP[a + 5], ASP[b + 5], t);
    const f = superelipse(psi, mez(ASP[a + 6], ASP[b + 6], t)) * rr;
    const cy = mez(ASP[a + 2], ASP[b + 2], t);
    const sy = mez(ASP[a + 3], ASP[b + 3], t);
    const n = f * hh * Math.sin(psi);
    x = f * hw * Math.cos(psi);
    z = mez(ASP[a], ASP[b], t) - sy * n;
    y = mez(ASP[a + 1], ASP[b + 1], t) + cy * n;
    if (seg === 7) {
      const e = suave(p);
      z += p * 85;
      x *= 1 + 0.3 * p;
      y = mez(y, mez(-22, amb.yRestitucion - 0.5, 0.5 + 0.5 * Math.sin(psi) * rr), e);
    }
  }
  out[o] = x;
  out[o + 1] = y;
  out[o + 2] = z;
}

/** Volumen de cada segmento (m³): define el tiempo de tránsito para un caudal dado. */
const VOL_SEG = (() => {
  const v = [46 * 30 * 28, 0, 3300, Math.PI * (R3 * R3 - R4 * R4) * (YD1 - YD0), 400, 57 * 2.7, 0, 85 * 700];
  for (let i = 0; i < 40; i++) {
    const z = mez(Z_TOMA, Z_CAMARA, (i + 0.5) / 40);
    v[1] += 2 * semiAnchoToma(z) * (techoToma(z) - pisoToma(z)) * (24 / 40);
  }
  for (let i = 0; i < N_ASP; i++) v[6] += areaAsp(i) * largoAsp(i);
  return v;
})();
function areaAsp(i: number): number {
  const o = i * 7;
  const n = ASP[o + 6];
  const k = n <= 2.01 ? Math.PI / 4 : Math.min(0.985, Math.PI / 4 + (1 - Math.PI / 4) * (1 - 2 / n));
  return 4 * ASP[o + 4] * ASP[o + 5] * k;
}
function largoAsp(i: number): number {
  const o = i * 7;
  return Math.hypot(ASP[o + 7] - ASP[o], ASP[o + 8] - ASP[o + 1]);
}

/**
 * Reloj de tránsito: convierte una coordenada de volumen u ∈ [0, 1) en (segmento, avance).
 * Como el volumen recorrido por unidad de tiempo es Q, todas las partículas avanzan igual en u y
 * su velocidad en cada sección resulta Q/A, sin integrar partícula por partícula.
 */
export class Transito {
  readonly volumen: number;
  readonly seg: Uint8Array;
  readonly ini: Float32Array;
  readonly fin: Float32Array;
  readonly n: number;

  constructor(segIni: number, segFin: number, finUltimo = 1, n = 512) {
    this.n = n;
    this.seg = new Uint8Array(n);
    this.ini = new Float32Array(n);
    this.fin = new Float32Array(n);
    const trozos: Array<{ s: number; a: number; b: number; v: number }> = [];
    for (let s = segIni; s <= segFin; s++) {
      const m = s === 6 ? N_ASP : 16;
      const lim = s === segFin ? finUltimo : 1;
      for (let i = 0; i < m; i++) {
        const a = i / m;
        const b = (i + 1) / m;
        if (a >= lim - 1e-9) break;
        let v = VOL_SEG[s] / m;
        if (s === 6) v = areaAsp(i) * largoAsp(i);
        else if (s === 1) {
          const z = mez(Z_TOMA, Z_CAMARA, (a + b) / 2);
          v = (2 * semiAnchoToma(z) * (techoToma(z) - pisoToma(z)) * 24) / m;
        }
        trozos.push({ s, a, b, v });
      }
    }
    this.volumen = trozos.reduce((q, t) => q + t.v, 0);
    let k = 0;
    let acc = 0;
    const loc = (v: number): [number, number] => {
      while (k < trozos.length - 1 && acc + trozos[k].v < v) acc += trozos[k++].v;
      const t = trozos[k];
      return [t.s, t.a + (t.b - t.a) * Math.min(1, Math.max(0, (v - acc) / t.v))];
    };
    for (let i = 0; i < n; i++) {
      const [s0, p0] = loc((i / n) * this.volumen);
      this.seg[i] = s0;
      this.ini[i] = p0;
    }
    for (let i = 0; i < n; i++) {
      const j = i + 1;
      this.fin[i] = j < n && this.seg[j] === this.seg[i] ? this.ini[j] : j < n ? 1 : finUltimo;
    }
  }

  ubicar(u: number, xi: number, eta: number, amb: AmbienteFlujo, out: Float32Array, o: number): number {
    const v = u <= 0 ? 0 : u >= 0.99999 ? 0.99999 * this.n : u * this.n;
    const k = v | 0;
    const s = this.seg[k];
    posicionFlujo(s, this.ini[k] + (this.fin[k] - this.ini[k]) * (v - k), xi, eta, amb, out, o);
    return s;
  }
}
