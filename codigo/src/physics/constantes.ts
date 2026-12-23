/** Constantes derivadas del registro de parámetros. Todo en unidades SI. Módulo puro. */
import { val } from '../data/parametros';

export const RHO = val('rho');
export const G = val('g');

export const N_UNIDADES = val('nUnidades');
export const F_N = val('frecuenciaNominal');
export const PARES_POLOS = val('paresPolos');

/** Velocidad sincrónica exacta para 50 Hz con 42 pares de polos: 71,4286 rpm. */
export const RPM_N = (60 * F_N) / PARES_POLOS;
export const OMEGA_N = (2 * Math.PI * RPM_N) / 60;

export const H_N = val('saltoNominal');
export const Q_N = val('caudalNominal');
export const Q_MAX = val('caudalMaximo');
export const P_N = val('potenciaNominal');
export const P_MAX = val('potenciaMaxima');
export const ETA_MAX = val('etaMax');
export const ETA_GEN = val('etaGenerador');

/** Par nominal de la turbina, base de las pérdidas en por unidad (N·m). */
export const TAU_N = P_N / OMEGA_N;

/** Momento de inercia del conjunto rotante (kg·m²), estimado con masas y diámetros publicados. */
export const J_UNIDAD = (() => {
  const rRotor = (val('diametroRotor') / 2) * val('radioGiroRotor');
  const rRodete = (val('diametroRodete') / 2) * val('radioGiroRodete');
  const solido = val('masaRotor') * rRotor * rRotor + val('masaRodete') * rRodete * rRodete;
  return solido * (1 + val('masaAgregada'));
})();

/** Coeficiente de pérdida de carga en conducción, h = K_PERDIDA·Q² (s²/m⁵). */
export const K_PERDIDA = val('perdidaConduccion') / (Q_N * Q_N);

export const omegaARpm = (w: number): number => (w * 60) / (2 * Math.PI);
export const rpmAOmega = (n: number): number => (n * 2 * Math.PI) / 60;
/** f = n·p/60 */
export const rpmAHz = (n: number): number => (n * PARES_POLOS) / 60;
export const omegaAHz = (w: number): number => (w * PARES_POLOS) / (2 * Math.PI);
export const hzAOmega = (f: number): number => (f * 2 * Math.PI) / PARES_POLOS;

export const limitar = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
