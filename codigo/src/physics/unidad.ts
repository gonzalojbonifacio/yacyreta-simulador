/**
 * Una unidad turbina-generador: hidráulica, rotor con inercia, regulador de velocidad y servos.
 * Módulo puro, unidades SI (ángulo de palas en grados, aperturas en por unidad).
 */
import { val } from '../data/parametros';
import {
  ETA_GEN, F_N, J_UNIDAD, OMEGA_N, P_MAX, TAU_N, limitar, omegaAHz, omegaARpm,
} from './constantes';
import {
  BETA_MAX, BETA_MIN, betaOptimo, caudalEspecifico, indiceRemolino, parHidraulico, rendimiento, resolverCaudal,
} from './kaplan';
import type { PuntoHidraulico } from './kaplan';
import {
  MARGEN_SIN_CAUDAL, margenCavitacion, nivelCavitacion, sigmaCritico, sigmaInstalacion,
} from './cavitacion';
import type { NivelCavitacion } from './cavitacion';

export type EstadoUnidad = 'DETENIDA' | 'ARRANCANDO' | 'VACIO' | 'EN_LINEA' | 'PARANDO' | 'DISPARO';

export const ETIQUETA_ESTADO: Record<EstadoUnidad, string> = {
  DETENIDA: 'Detenida',
  ARRANCANDO: 'Arrancando',
  VACIO: 'En vacío',
  EN_LINEA: 'En línea',
  PARANDO: 'Parando',
  DISPARO: 'Disparo',
};

const TAU_SERVO = val('tauServo');
const V_ABRE = val('velApertura');
const V_CIERRA = val('velCierre');
const V_PALAS = val('velPalas');
const PERD = val('parPerdidas');
const ARRASTRE = val('arrastreCerrado');
const FRENO = val('parFreno');

/** Apertura usada para acelerar el rotor desde reposo. */
const A_ARRANQUE = 0.22;
/** Ventana de sincronismo (Hz) y permanencia requerida (s). */
export const VENTANA_SINC = 0.12;
const T_SINC = 1.0;
/** Protección de sobrevelocidad (p.u.). */
const SOBREVELOCIDAD = 1.55;

export interface ParametrosRegulador {
  estatismo: number;
  kSecundaria: number;
  secundaria: boolean;
}

const tmp: PuntoHidraulico = { q: 0, h: 0 };

export class Unidad {
  readonly id: number;
  estado: EstadoUnidad = 'DETENIDA';
  /** Interruptor de máquina cerrado: comparte la frecuencia de la barra. */
  interruptor = false;
  bloqueada = false;
  /** Pedido de sincronizar en cuanto entre en ventana. */
  quiereSincronizar = false;

  regAuto = true;
  palasAuto = true;
  /** Consignas manuales. */
  aManual = 0;
  betaManual = 0;
  /** Referencia de carga del regulador (p.u. de apertura). */
  ref = 0;

  a = 0;
  beta = 0;
  omega = 0;
  /** Ángulo del rotor (rad), integrado para la visualización. */
  theta = 0;

  /** Caudal sin racionar (m³/s). */
  qLibre = 0;
  q = 0;
  h = 0;
  eta = 0;
  /** Potencia mecánica en el eje, ρ·g·Q·H·η (W). */
  pMec = 0;
  /** Potencia eléctrica en bornes (W). */
  pEl = 0;
  parMec = 0;
  parPerdidas = 0;
  betaOpt = 0;
  sigmaInst = 0;
  sigmaCrit = 0;
  margen = MARGEN_SIN_CAUDAL;
  nivel: NivelCavitacion = 0;
  remolino = 0;
  /** Energía entregada (J). */
  energia = 0;
  /** Horas-equivalentes de cavitación moderada o crítica (s). */
  tCavitacion = 0;
  /** Máxima velocidad alcanzada desde el último disparo (p.u.). */
  picoVelocidad = 0;

  private limA = 1;
  private integral = 0;
  private tVentana = 0;
  private tInversa = 0;
  private frenando = false;

  constructor(id: number) {
    this.id = id;
  }

  get rpm(): number {
    return omegaARpm(this.omega);
  }
  get frecuencia(): number {
    return omegaAHz(this.omega);
  }
  get deltaBeta(): number {
    return this.beta - this.betaOpt;
  }
  get caudalEsp(): number {
    return caudalEspecifico(this.q, this.h);
  }
  /** Límite de apertura vigente por potencia máxima (p.u.). */
  get limiteApertura(): number {
    return this.limA;
  }

  /** Par resistente propio (N·m): cojinetes, ventilación y arrastre con distribuidor cerrado. */
  private calcularPerdidas(): number {
    const x = this.omega / OMEGA_N;
    if (x <= 0) return 0;
    const sinAgua = 1 - limitar(this.q / 80, 0, 1);
    let t = PERD * (0.4 + 0.6 * x * x) + ARRASTRE * sinAgua * x * x;
    if (this.frenando && x < 0.3) t += FRENO;
    return TAU_N * t;
  }

  /** Primera pasada: caudal que tomaría sin restricción de río. */
  preparar(hBruto: number): number {
    resolverCaudal(this.a, this.beta, hBruto, 1, tmp);
    this.qLibre = tmp.q;
    return tmp.q;
  }

  /** Resuelve la hidráulica y los pares con el estado actual. */
  resolver(hBruto: number, racion: number, zRestitucion: number): void {
    resolverCaudal(this.a, this.beta, hBruto, racion, tmp);
    this.q = tmp.q;
    this.h = tmp.h;
    this.betaOpt = betaOptimo(this.a, this.h);
    const db = this.beta - this.betaOpt;
    this.eta = rendimiento(this.q, this.h, this.a, this.beta, this.omega);
    this.parMec = parHidraulico(this.q, this.h, this.a, this.beta, this.omega);
    this.pMec = this.parMec * this.omega;
    this.parPerdidas = this.calcularPerdidas();
    const neta = this.pMec - this.parPerdidas * this.omega;
    this.pEl = this.interruptor ? (neta >= 0 ? neta * ETA_GEN : neta / ETA_GEN) : 0;
    this.sigmaInst = sigmaInstalacion(zRestitucion, this.h);
    this.sigmaCrit = sigmaCritico(this.q, this.h, db);
    this.margen = margenCavitacion(this.q, this.h, db, zRestitucion);
    this.nivel = nivelCavitacion(this.margen);
    this.remolino = indiceRemolino(this.q, this.h, db);
  }

  /** Aceleración angular con el interruptor abierto: J·dω/dt = τ_mec − τ_pérdidas. */
  get aceleracionLibre(): number {
    return (this.parMec - this.parPerdidas) / J_UNIDAD;
  }

  /** Rotor aislado de la barra. */
  integrarRotorLibre(dt: number): void {
    const w = this.omega + this.aceleracionLibre * dt;
    this.omega = w > 0 ? w : 0;
    this.picoVelocidad = Math.max(this.picoVelocidad, this.omega / OMEGA_N);
  }

  // ————————————————————————————————————————————————— Regulador, servos y secuencias
  /**
   * Avanza regulador y servos.
   * @param fRed frecuencia de barra (Hz), 0 si la barra está sin tensión
   * @param refMedia referencia media de las unidades en automático, para repartir carga
   * @param limNivel tope de apertura que impone la regulación por nivel de embalse
   */
  controlar(dt: number, fRed: number, reg: ParametrosRegulador, refMedia: number, limNivel = 1): void {
    let obj = 0;
    let vAbre = V_ABRE;
    let vCierra = V_CIERRA;
    this.frenando = false;

    switch (this.estado) {
      case 'DETENIDA':
        obj = 0;
        if (!this.regAuto && !this.bloqueada && this.aManual > 0.005) {
          obj = this.aManual;
          if (this.omega > 0.02 * OMEGA_N) this.estado = 'VACIO';
        } else if (this.omega > 0) this.frenando = true;
        break;

      case 'ARRANCANDO':
        obj = A_ARRANQUE;
        if (this.omega > 0.9 * OMEGA_N) {
          this.estado = 'VACIO';
          this.integral = 0.1;
        }
        break;

      case 'VACIO': {
        if (this.regAuto) {
          const fObj = (fRed > 1 ? fRed : F_N) + 0.02;
          const e = (fObj - this.frecuencia) / F_N;
          const u = this.integral + 1.2 * e;
          if ((u < 0.35 || e < 0) && (u > 0 || e > 0)) this.integral += 0.12 * e * dt;
          this.integral = limitar(this.integral, 0, 0.3);
          obj = limitar(this.integral + 1.2 * e, 0, 0.35);
        } else {
          obj = this.aManual;
        }
        const enVentana = Math.abs(this.frecuencia - (fRed > 1 ? fRed : F_N)) < VENTANA_SINC;
        this.tVentana = enVentana ? this.tVentana + dt : 0;
        break;
      }

      case 'EN_LINEA': {
        const e = (fRed - F_N) / F_N;
        // Limitador de potencia: 160 MW en bornes (dato EBY).
        const exceso = this.pEl / P_MAX - 1;
        if (exceso > 0) this.limA = Math.min(this.limA, this.a) - 1.5 * exceso * dt;
        else if (exceso < -0.004) this.limA += 0.05 * dt;
        this.limA = limitar(this.limA, 0.3, 1);
        if (this.regAuto) {
          if (reg.secundaria) this.ref -= reg.kSecundaria * e * dt;
          this.ref += (refMedia - this.ref) * 0.06 * dt;
          const tope = Math.min(this.limA, limNivel);
          this.ref = limitar(this.ref, 0.05, tope);
          obj = limitar(this.ref - e / reg.estatismo, 0, tope);
        } else {
          obj = this.aManual;
          this.ref = this.a;
        }
        // Protección de potencia inversa: evita que la unidad quede motorizando.
        this.tInversa = this.pEl < -0.2e6 ? this.tInversa + dt : 0;
        break;
      }

      case 'PARANDO':
        obj = 0;
        vCierra = this.interruptor ? 0.06 : V_CIERRA;
        this.frenando = !this.interruptor;
        if (!this.interruptor && this.omega <= 0) this.estado = 'DETENIDA';
        break;

      case 'DISPARO':
        obj = 0;
        this.frenando = true;
        if (this.omega <= 0) this.estado = 'DETENIDA';
        break;
    }

    // Servomotor del distribuidor: primer orden con velocidad limitada (|da/dt| acotada).
    const v = limitar((obj - this.a) / TAU_SERVO, -vCierra, vAbre);
    this.a = limitar(this.a + v * dt, 0, 1);
    if (this.a < 1e-4 && obj === 0) this.a = 0;

    const bObj = this.palasAuto ? betaOptimo(this.a, this.h > 1 ? this.h : 21.3) : this.betaManual;
    const vb = limitar((bObj - this.beta) / 0.4, -V_PALAS, V_PALAS);
    this.beta = limitar(this.beta + vb * dt, BETA_MIN, BETA_MAX);
  }

  /** Verdadero cuando pidió sincronizar y lleva 1 s dentro de la ventana de frecuencia. */
  get listaParaSincronizar(): boolean {
    return this.estado === 'VACIO' && this.quiereSincronizar && this.tVentana >= T_SINC;
  }
  get enPotenciaInversa(): boolean {
    return this.estado === 'EN_LINEA' && this.tInversa > 8;
  }
  get enSobrevelocidad(): boolean {
    return !this.interruptor && this.estado !== 'DISPARO' && this.omega > SOBREVELOCIDAD * OMEGA_N;
  }

  acumular(dt: number): void {
    this.theta = (this.theta + this.omega * dt) % (2 * Math.PI);
    if (this.pEl > 0) this.energia += this.pEl * dt;
    if (this.nivel >= 2) this.tCavitacion += dt;
  }

  // ————————————————————————————————————————————————— Órdenes
  cerrarInterruptor(): void {
    this.interruptor = true;
    this.estado = 'EN_LINEA';
    this.quiereSincronizar = false;
    this.ref = Math.max(this.a, 0.12);
    this.limA = 1;
    this.tInversa = 0;
    this.tVentana = 0;
  }

  abrirInterruptor(): void {
    this.interruptor = false;
    this.pEl = 0;
    this.picoVelocidad = this.omega / OMEGA_N;
  }

  arrancar(): boolean {
    if (this.bloqueada || this.interruptor) return false;
    if (this.estado === 'VACIO' || this.estado === 'ARRANCANDO') return true;
    this.regAuto = true;
    this.estado = this.omega > 0.9 * OMEGA_N ? 'VACIO' : 'ARRANCANDO';
    this.integral = 0.1;
    this.picoVelocidad = 0;
    return true;
  }

  parar(): void {
    if (this.estado === 'DETENIDA' || this.estado === 'DISPARO') return;
    this.quiereSincronizar = false;
    this.aManual = 0;
    this.regAuto = true;
    this.estado = 'PARANDO';
  }

  disparar(): void {
    this.abrirInterruptor();
    this.quiereSincronizar = false;
    this.aManual = 0;
    this.regAuto = true;
    this.estado = 'DISPARO';
    this.bloqueada = true;
  }

  volverAVacio(): void {
    this.abrirInterruptor();
    this.estado = 'VACIO';
    this.regAuto = true;
    this.integral = Math.min(this.a, 0.1);
    this.tVentana = 0;
  }

  /** Lleva la unidad a un régimen permanente dado, sin transitorio (para presets). */
  fijarRegimen(enLinea: boolean, a: number, hBruto: number, omega = OMEGA_N): void {
    this.bloqueada = false;
    this.regAuto = true;
    this.palasAuto = true;
    this.quiereSincronizar = false;
    this.tVentana = this.tInversa = this.integral = 0;
    this.limA = 1;
    this.energia = this.tCavitacion = this.picoVelocidad = 0;
    this.interruptor = enLinea;
    this.estado = enLinea ? 'EN_LINEA' : 'DETENIDA';
    this.a = enLinea ? a : 0;
    this.ref = this.a;
    this.aManual = this.a;
    this.omega = enLinea ? omega : 0;
    this.beta = betaOptimo(this.a, hBruto);
    // Dos pasadas: β_opt depende del salto neto y éste del caudal.
    for (let i = 0; i < 6; i++) {
      resolverCaudal(this.a, this.beta, hBruto, 1, tmp);
      this.beta = betaOptimo(this.a, tmp.h);
    }
    this.betaManual = this.beta;
  }
}
