/** Riesgo de cavitación por coeficiente de Thoma. Funciones puras. */
import { val } from '../data/parametros';
import { H_N, limitar } from './constantes';
import { H_MIN, caudalEspecifico } from './kaplan';

export type NivelCavitacion = 0 | 1 | 2 | 3;
export const NOMBRE_CAVITACION = ['Seguro', 'Incipiente', 'Moderado', 'Crítico'] as const;

export const UMBRAL_INCIPIENTE = 1.2;
export const UMBRAL_MODERADO = 1.05;
export const UMBRAL_CRITICO = 0.9;
/** Margen que se informa cuando no hay caudal (sin riesgo). */
export const MARGEN_SIN_CAUDAL = 9.99;

const H_ATM = val('hAtm');
const H_VAP = val('hVapor');
const Z_RODETE = val('cotaRodete');
const S0 = val('sigmaBase');
const SQ = val('sigmaCaudal');
const SB = val('sigmaDesacople');
const SH = val('sigmaSalto');

/** σ_inst = (H_atm − H_v − H_s)/H_neto, con H_s = z_rodete − z_restitución. */
export function sigmaInstalacion(zRestitucion: number, h: number): number {
  const hs = Z_RODETE - zRestitucion;
  return Math.max(0, H_ATM - H_VAP - hs) / Math.max(h, 1);
}

/** σ_crít crece con el caudal específico, el desacople de palas y el salto fuera de diseño. */
export function sigmaCritico(q: number, h: number, deltaBeta: number): number {
  const qe = caudalEspecifico(q, h);
  const db = deltaBeta / 10;
  const dh = (h - H_N) / H_N;
  return S0 + SQ * qe * qe + SB * db * db + SH * dh * dh;
}

export function margenCavitacion(q: number, h: number, deltaBeta: number, zRestitucion: number): number {
  if (!(q > 1) || !(h > H_MIN)) return MARGEN_SIN_CAUDAL;
  return limitar(sigmaInstalacion(zRestitucion, h) / sigmaCritico(q, h, deltaBeta), 0, MARGEN_SIN_CAUDAL);
}

export function nivelCavitacion(margen: number): NivelCavitacion {
  if (margen >= UMBRAL_INCIPIENTE) return 0;
  if (margen >= UMBRAL_MODERADO) return 1;
  if (margen >= UMBRAL_CRITICO) return 2;
  return 3;
}

/** Severidad continua 0–1 para guiar la densidad de microburbujas. */
export function severidadCavitacion(margen: number): number {
  return limitar((UMBRAL_INCIPIENTE - margen) / 0.5, 0, 1);
}
