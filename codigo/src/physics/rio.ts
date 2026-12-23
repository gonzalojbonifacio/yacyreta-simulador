/**
 * Balance hídrico del Paraná: embalse, restitución y vertederos. Sin Three.js ni DOM.
 *
 * Conservación de masa: A·dz/dt = Q_río − ΣQ_turbinas − Q_vertido, con el tiempo del embalse
 * comprimido por un factor declarado (ver `aceleracionEmbalse`).
 */
import { val } from '../data/parametros';
import { limitar } from './constantes';

export const COTA_NORMAL = val('cotaNormal');
export const COTA_MAX = val('cotaMaxima');
export const COTA_MIN = val('cotaMinima');
export const TOPE_ANA_CUA = val('topeAnaCua');
const AREA = val('areaEmbalse');
const ACEL = val('aceleracionEmbalse');
const Z0 = val('restZ0');
const RA = val('restA');
const RB = val('restB');
const TAU_REST = val('restTau');

const CRESTA_P = val('crestaPrincipal');
const CRESTA_A = val('crestaAnaCua');
const L_P = val('vanosPrincipal') * val('anchoCompuerta');
const L_A = val('vanosAnaCua') * val('anchoCompuerta');
const C_P = val('capVertPrincipal') / (L_P * Math.pow(COTA_MAX - CRESTA_P, 1.5));
const C_A = val('capVertAnaCua') / (L_A * Math.pow(COTA_MAX - CRESTA_A, 1.5));

/** Franja sobre la cota mínima en la que la toma se estrangula progresivamente (m). */
const FRANJA = 0.4;
/** Velocidad máxima de maniobra de compuertas (fracción de apertura por segundo). */
const VEL_COMPUERTA = 0.05;

/** Cota de restitución de equilibrio para un caudal total erogado (msnm). */
export function cotaRestitucion(q: number): number {
  const x = Math.max(0, q);
  return Z0 + RA * x + RB * x * x;
}

/** Capacidad del vertedero principal a compuertas abiertas para una cota de embalse. */
export function capacidadPrincipal(z: number): number {
  return C_P * L_P * Math.pow(Math.max(0, z - CRESTA_P), 1.5);
}
export function capacidadAnaCua(z: number): number {
  return C_A * L_A * Math.pow(Math.max(0, z - CRESTA_A), 1.5);
}

export class Rio {
  /** Caudal afluente al embalse (m³/s). */
  caudal = val('caudalMedio');
  /** Cota del embalse (msnm). */
  zEmbalse = COTA_NORMAL;
  /** Cota de restitución (msnm). */
  zRestitucion = cotaRestitucion(val('caudalMedio'));
  /** Cota que sostiene el vertido automático (msnm). */
  consigna = COTA_NORMAL;
  vertidoAuto = true;
  /** Apertura de compuertas 0–1. */
  apPrincipal = 0;
  apAnaCua = 0;
  /** Consigna manual conjunta 0–1. */
  consignaVertido = 0;

  qPrincipal = 0;
  qAnaCua = 0;
  qVertido = 0;
  /** Agua que rebalsa el tope del embalse: garantiza la conservación de masa (m³/s). */
  qDesborde = 0;
  /** Lo que las turbinas tomarían sin restricción menos lo que aporta el río, si es positivo. */
  deficit = 0;
  /** Factor de racionamiento en la toma, 0–1. */
  racion = 1;
  /** Velocidad real de variación del nivel, sin compresión temporal (m/h). */
  dzRealPorHora = 0;
  /** Volúmenes acumulados para auditar la masa (m³, en tiempo comprimido). */
  volEntrante = 0;
  volSaliente = 0;

  get saltoBruto(): number {
    return Math.max(0, this.zEmbalse - this.zRestitucion);
  }

  /** Fija el salto bruto moviendo la cota del embalse. Devuelve el salto realmente alcanzado. */
  fijarSalto(h: number): number {
    this.zEmbalse = limitar(this.zRestitucion + h, COTA_MIN, COTA_MAX);
    this.consigna = this.zEmbalse;
    return this.saltoBruto;
  }

  /** Calcula el racionamiento antes de mover las turbinas. `qPedido` es el caudal sin restricción. */
  calcularRacion(qPedido: number): number {
    this.deficit = Math.max(0, qPedido - this.caudal);
    if (this.deficit <= 0 || qPedido <= 0) {
      this.racion = 1;
      return 1;
    }
    const sostenible = this.caudal / qPedido;
    const s = limitar((this.zEmbalse - COTA_MIN) / FRANJA, 0, 1);
    this.racion = sostenible + (1 - sostenible) * s;
    return this.racion;
  }

  paso(dt: number, qTurbinado: number): void {
    const capP = capacidadPrincipal(this.zEmbalse);
    const capA = capacidadAnaCua(this.zEmbalse);
    let objP = this.consignaVertido;
    let objA = this.consignaVertido;
    if (this.vertidoAuto) {
      // Regla documentada por la UNLP: el excedente va primero a Aña Cuá y luego al principal.
      const excedente = Math.max(0, this.caudal - qTurbinado + (this.zEmbalse - this.consigna) * 9000);
      const alAnaCua = Math.min(excedente, TOPE_ANA_CUA, capA);
      const alPrincipal = Math.min(excedente - alAnaCua, capP);
      const resto = excedente - alAnaCua - alPrincipal;
      objA = capA > 0 ? limitar((alAnaCua + resto) / capA, 0, 1) : 0;
      objP = capP > 0 ? limitar(alPrincipal / capP, 0, 1) : 0;
    }
    const dMax = VEL_COMPUERTA * dt;
    this.apPrincipal += limitar(objP - this.apPrincipal, -dMax, dMax);
    this.apAnaCua += limitar(objA - this.apAnaCua, -dMax, dMax);
    this.qPrincipal = this.apPrincipal * capP;
    this.qAnaCua = this.apAnaCua * capA;
    this.qVertido = this.qPrincipal + this.qAnaCua;

    const neto = this.caudal - qTurbinado - this.qVertido;
    this.dzRealPorHora = (neto / AREA) * 3600;
    const dtH = dt * ACEL;
    let z = this.zEmbalse + (neto / AREA) * dtH;
    this.qDesborde = 0;
    if (z > COTA_MAX) {
      this.qDesborde = ((z - COTA_MAX) * AREA) / dtH;
      z = COTA_MAX;
    }
    this.zEmbalse = z;
    const salida = qTurbinado + this.qVertido + this.qDesborde;
    this.volEntrante += this.caudal * dtH;
    this.volSaliente += salida * dtH;

    const zEq = cotaRestitucion(salida);
    this.zRestitucion += (zEq - this.zRestitucion) * Math.min(1, dt / TAU_REST);
  }
}
