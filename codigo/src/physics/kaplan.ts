/**
 * Hidráulica de una turbina Kaplan de doble regulación. Funciones puras, unidades SI.
 *
 * Convenciones: `a` es la apertura del distribuidor en por unidad (0–1), `beta` el ángulo de palas
 * en grados desde la posición más cerrada, `hBruto` la diferencia entre embalse y restitución.
 */
import { val } from '../data/parametros';
import { ETA_MAX, G, H_N, K_PERDIDA, OMEGA_N, Q_MAX, Q_N, RHO, limitar } from './constantes';

export const BETA_MIN = val('betaMin');
export const BETA_MAX = val('betaMax');
const BETA_PLENA = val('betaPlena');
const A_LEVA = val('aInicioLeva');
const SIGMA_OFF = val('sigmaOffCam');
const EXP_SALTO = val('expSaltoLeva');
const R0 = val('conductanciaRodeteMin');
const X_EMB = val('embalamiento');

/** Por debajo de este salto la máquina no trabaja (evita singularidades). */
export const H_MIN = 0.05;

/** Ecuación fundamental: P = ρ·g·Q·H·η, en W. */
export function potenciaHidraulica(q: number, h: number, eta: number, rho = RHO, g = G): number {
  if (q <= 0 || h <= 0 || eta <= 0) return 0;
  return rho * g * q * h * eta;
}

// Conductancias: K tal que Q = K·√H. A plena apertura conjugada dan 830 m³/s con 21,3 m.
const K_TOTAL = Q_MAX / Math.sqrt(H_N);
const K_PARCIAL = K_TOTAL * Math.SQRT2;

/** Curva de conjugación (leva) a salto nominal. */
function betaLevaNominal(a: number): number {
  if (a <= A_LEVA) return 0;
  return BETA_PLENA * Math.pow((a - A_LEVA) / (1 - A_LEVA), 1.05);
}

/** Curva de conjugación Kaplan β_opt(a, H), en grados. */
export function betaOptimo(a: number, h: number): number {
  const hr = limitar(h / H_N, 0.05, 1.6);
  return limitar(betaLevaNominal(limitar(a, 0, 1)) * Math.pow(hr, EXP_SALTO), BETA_MIN, BETA_MAX);
}

/** Conductancia combinada distribuidor + rodete (m^2.5/s): resistencias hidráulicas en serie. */
export function conductancia(a: number, beta: number): number {
  const ac = limitar(a, 0, 1);
  if (ac <= 0) return 0;
  const kd = K_PARCIAL * ac * (1.25 - 0.25 * ac);
  const kr = K_PARCIAL * (R0 + ((1 - R0) * limitar(beta, BETA_MIN, BETA_MAX)) / BETA_PLENA);
  return (kd * kr) / Math.sqrt(kd * kd + kr * kr);
}

export interface PuntoHidraulico {
  /** Caudal turbinado (m³/s). */
  q: number;
  /** Salto neto efectivo (m). */
  h: number;
}

/**
 * Caudal y salto neto, resolviendo en forma cerrada Q = K·√(H_b − k·Q²).
 * `racion` (0–1) representa el estrangulamiento en la toma cuando el río no alcanza: reduce
 * el caudal y, con él, la caída aprovechada en la turbina.
 */
export function resolverCaudal(
  a: number,
  beta: number,
  hBruto: number,
  racion: number,
  out: PuntoHidraulico,
): PuntoHidraulico {
  const k = conductancia(a, beta);
  if (k <= 0 || !(hBruto > H_MIN)) {
    out.q = 0;
    out.h = Math.max(0, hBruto || 0);
    return out;
  }
  const q = k * Math.sqrt(hBruto / (1 + K_PERDIDA * k * k)) * limitar(racion, 0, 1);
  out.q = q;
  out.h = (q / k) * (q / k);
  return out;
}

// Envolvente de rendimiento conjugado en función del caudal específico q = Q/(Q_n·√(H/H_n)).
// Forma típica de Kaplan (meseta amplia); pasa por 0,928 a caudal nominal, que sí es dato EBY.
const QT = [0, 0.09, 0.12, 0.16, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.25, 1.5];
const ET = [0, 0.0, 0.3, 0.56, 0.71, 0.852, 0.9, 0.922, 0.935, 0.9425, ETA_MAX, 0.94, 0.928, 0.9, 0.83, 0.68];

// Pendientes monótonas de Fritsch–Carlson para interpolar sin sobrepasos.
const PEND = (() => {
  const n = QT.length;
  const d = new Float64Array(n - 1);
  const m = new Float64Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (ET[i + 1] - ET[i]) / (QT[i + 1] - QT[i]);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) {
    const h0 = QT[i] - QT[i - 1];
    const h1 = QT[i + 1] - QT[i];
    m[i] = d[i - 1] * d[i] <= 0 ? 0 : (3 * (h0 + h1)) / ((2 * h1 + h0) / d[i - 1] + (h1 + 2 * h0) / d[i]);
  }
  return m;
})();

/** Rendimiento máximo alcanzable (máquina conjugada) para un caudal específico dado. */
export function etaEnvolvente(q: number): number {
  if (!(q > 0)) return 0;
  const n = QT.length;
  if (q >= QT[n - 1]) return ET[n - 1];
  let i = 0;
  while (q > QT[i + 1]) i++;
  const h = QT[i + 1] - QT[i];
  const t = (q - QT[i]) / h;
  const t2 = t * t;
  const t3 = t2 * t;
  const e =
    (2 * t3 - 3 * t2 + 1) * ET[i] +
    (t3 - 2 * t2 + t) * h * PEND[i] +
    (-2 * t3 + 3 * t2) * ET[i + 1] +
    (t3 - t2) * h * PEND[i + 1];
  return limitar(e, 0, ETA_MAX);
}

/** Caudal específico adimensional, independiente del salto por semejanza. */
export function caudalEspecifico(q: number, h: number): number {
  return h > H_MIN && q > 0 ? q / (Q_N * Math.sqrt(h / H_N)) : 0;
}

/** Penalización por trabajar fuera de la curva de conjugación (0–1]. */
export function factorConjugacion(deltaBeta: number): number {
  const x = deltaBeta / SIGMA_OFF;
  return Math.exp(-x * x);
}

/** Velocidad angular óptima para un salto dado: ω_opt = ω_n·√(H/H_n). */
export function omegaOptima(h: number): number {
  return OMEGA_N * Math.sqrt(Math.max(h, H_MIN) / H_N);
}

/**
 * Factor de velocidad x·(X_E − x)/(X_E − 1) con x = ω/ω_opt: vale 1 en la velocidad óptima, 0 con
 * rotor detenido y 0 en embalamiento. Con X_E = 2 es el producto ω·τ(ω) de un par lineal.
 */
export function factorVelocidad(omega: number, h: number): number {
  const x = omega / omegaOptima(h);
  return limitar((x * (X_EMB - x)) / (X_EMB - 1), 0, 1);
}

/** Rendimiento hidráulico total η(Q, H, a, β, ω), acotado en [0, η_máx]. */
export function rendimiento(q: number, h: number, a: number, beta: number, omega = OMEGA_N): number {
  if (!(q > 0) || !(h > H_MIN)) return 0;
  const e =
    etaEnvolvente(caudalEspecifico(q, h)) *
    factorConjugacion(beta - betaOptimo(a, h)) *
    factorVelocidad(omega, h);
  return limitar(e, 0, ETA_MAX);
}

/**
 * Par hidráulico (N·m). Se calcula sin dividir por ω, de modo que es finito con rotor detenido y
 * cumple exactamente τ·ω = ρ·g·Q·H·η para todo ω entre 0 y el embalamiento.
 */
export function parHidraulico(q: number, h: number, a: number, beta: number, omega: number): number {
  if (!(q > 0) || !(h > H_MIN)) return 0;
  const wOpt = omegaOptima(h);
  const base =
    RHO * G * q * h * etaEnvolvente(caudalEspecifico(q, h)) * factorConjugacion(beta - betaOptimo(a, h));
  const x = omega / wOpt;
  return Math.max(0, (base * (X_EMB - x)) / ((X_EMB - 1) * wOpt));
}

/**
 * Índice de remolino residual en el tubo de aspiración (0–1). Crece con el desacople de palas y,
 * en menor medida, con la carga parcial. Es un índice ingenieril que guía la visualización.
 */
export function indiceRemolino(q: number, h: number, deltaBeta: number): number {
  const qe = caudalEspecifico(q, h);
  if (qe <= 0.02) return 0;
  const parcial = 0.22 * limitar((0.55 - qe) / 0.4, 0, 1);
  const x = deltaBeta / 9;
  return limitar(0.06 + parcial + (1 - Math.exp(-x * x)) * 0.9, 0, 1);
}
