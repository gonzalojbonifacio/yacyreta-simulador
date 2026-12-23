/**
 * Central completa: N unidades, barra eléctrica común de 50 Hz y balance hídrico del Paraná.
 * Módulo puro: corre igual en Node, en un worker o en el navegador.
 */
import { val } from '../data/parametros';
import {
  ETA_GEN, F_N, J_UNIDAD, N_UNIDADES, OMEGA_N, P_MAX, hzAOmega, limitar, omegaAHz,
} from './constantes';
import { BETA_MAX, BETA_MIN } from './kaplan';
import { COTA_MIN, COTA_NORMAL, Rio, cotaRestitucion } from './rio';
import { Unidad } from './unidad';
import type { ParametrosRegulador } from './unidad';

const K_CARGA = val('amortiguamientoCarga');
const COTA_PROTEGIDA = COTA_MIN + val('margenNivel');

export type Severidad = 'info' | 'aviso' | 'alarma';
export interface Evento {
  t: number;
  texto: string;
  sev: Severidad;
}

export interface Preset {
  nombre: string;
  descripcion: string;
  unidades: number;
  demanda: number;
  caudal: number;
  cota: number;
}

export const PRESETS: Record<string, Preset> = {
  normal: { nombre: 'Operación normal', descripcion: 'Río medio, 16 unidades', unidades: 16, demanda: 2200e6, caudal: 14500, cota: 83 },
  pleno: { nombre: 'Plena carga', descripcion: '20 unidades cerca del máximo', unidades: 20, demanda: 3000e6, caudal: 17500, cota: 83 },
  bajante: { nombre: 'Bajante 2021', descripcion: 'Río en 6.200 m³/s, 8 unidades', unidades: 8, demanda: 1150e6, caudal: 6200, cota: 82.5 },
  crecida: { nombre: 'Gran crecida', descripcion: 'Río en 39.800 m³/s, vertederos abiertos', unidades: 20, demanda: 2300e6, caudal: 39800, cota: 83 },
  negro: { nombre: 'Arranque en negro', descripcion: 'Barra sin tensión, todo detenido', unidades: 0, demanda: 800e6, caudal: 14500, cota: 83 },
};

/** Frecuencias de actuación de protecciones (Hz). ESTIMADO (modelo ingenieril). */
export const F_ALIVIO = 48.8;
export const F_ALIVIO_LENTO = 49.5;
export const F_SOBRE = 52.5;
export const F_COLAPSO = 46.5;

export class Planta {
  readonly unidades: Unidad[] = [];
  readonly rio = new Rio();
  readonly reg: ParametrosRegulador = {
    estatismo: val('estatismo'),
    kSecundaria: val('kSecundaria'),
    secundaria: true,
  };

  t = 0;
  /** Demanda eléctrica pedida a 50 Hz (W). */
  demanda = 0;
  /** Fracción de demanda desconectada por alivio de carga (0–1). */
  corte = 0;
  alivioActivo = true;

  /** Velocidad angular mecánica equivalente de la barra (rad/s); 0 = barra sin tensión. */
  omegaRed = 0;
  /** df/dt instantáneo de la barra (Hz/s). */
  dfdt = 0;

  pGenerada = 0;
  pMecanica = 0;
  /** Carga efectivamente alimentada, incluida su dependencia con la frecuencia (W). */
  pCarga = 0;
  qTurbinado = 0;
  nEnLinea = 0;
  etaMedia = 0;
  /** Tope común de apertura por nivel de embalse (1 = sin restricción). */
  limNivel = 1;
  /** Energías acumuladas (J). */
  energia = 0;
  energiaNoServida = 0;

  readonly eventos: Evento[] = [];
  /** Se incrementa con cada evento nuevo: la UI lo usa para refrescar sin comparar listas. */
  nEventos = 0;

  private pedido = 0;
  private avisoNivel = false;
  private tBaja = 0;
  private tAlta = 0;
  private refMedia = 0;

  constructor(n = N_UNIDADES) {
    for (let i = 0; i < n; i++) this.unidades.push(new Unidad(i));
  }

  get frecuencia(): number {
    return omegaAHz(this.omegaRed);
  }
  get barraViva(): boolean {
    return this.omegaRed > 0;
  }
  /** Potencia que las unidades en automático podrían sumar (W, aproximada por apertura). */
  get reservaRodante(): number {
    let r = 0;
    for (const u of this.unidades) if (u.interruptor && u.regAuto) r += Math.max(0, P_MAX - u.pEl);
    return r;
  }

  registrar(texto: string, sev: Severidad = 'info'): void {
    this.eventos.push({ t: this.t, texto, sev });
    if (this.eventos.length > 60) this.eventos.shift();
    this.nEventos++;
  }

  // ————————————————————————————————————————————————— Estado inicial
  aplicarPreset(p: Preset): void {
    this.t = 0;
    this.corte = p.unidades === 0 ? 1 : 0;
    this.energia = this.energiaNoServida = 0;
    this.demanda = p.demanda;
    this.tBaja = this.tAlta = 0;
    this.limNivel = 1;
    this.avisoNivel = false;
    const r = this.rio;
    r.caudal = p.caudal;
    r.zEmbalse = p.cota;
    r.consigna = Math.min(p.cota, COTA_NORMAL);
    r.vertidoAuto = true;
    r.consignaVertido = 0;
    r.volEntrante = r.volSaliente = 0;
    r.zRestitucion = cotaRestitucion(p.caudal);

    const n = Math.min(p.unidades, this.unidades.length);
    this.omegaRed = n > 0 ? OMEGA_N : 0;
    // Bisección sobre la apertura común que equilibra generación y demanda.
    let lo = 0.1;
    let hi = 1;
    const u0 = this.unidades[0];
    for (let k = 0; k < 40 && n > 0; k++) {
      const a = 0.5 * (lo + hi);
      u0.fijarRegimen(true, a, r.saltoBruto);
      u0.resolver(r.saltoBruto, 1, r.zRestitucion);
      if (u0.pEl * n < p.demanda && u0.pEl < P_MAX) lo = a;
      else hi = a;
    }
    const a = 0.5 * (lo + hi);
    this.unidades.forEach((u, i) => u.fijarRegimen(i < n, a, r.saltoBruto));

    // Vertederos ya abiertos en equilibrio.
    this.resolverHidraulica();
    r.apAnaCua = r.apPrincipal = 0;
    for (let k = 0; k < 2000; k++) r.paso(0.05, this.qTurbinado);
    r.zEmbalse = p.cota;
    r.volEntrante = r.volSaliente = 0;
    this.resolverHidraulica();
    this.refMedia = a;
    this.eventos.length = 0;
    this.registrar(`Estado inicial: ${p.nombre}`);
  }

  // ————————————————————————————————————————————————— Física
  private resolverHidraulica(): void {
    const r = this.rio;
    const hb = r.saltoBruto;
    let pedido = 0;
    for (const u of this.unidades) pedido += u.preparar(hb);
    this.pedido = pedido;
    const racion = r.calcularRacion(pedido);
    let q = 0;
    let pe = 0;
    let pm = 0;
    let n = 0;
    let hid = 0;
    for (const u of this.unidades) {
      u.resolver(hb, racion, r.zRestitucion);
      q += u.q;
      if (u.interruptor) {
        pe += u.pEl;
        n++;
      }
      pm += u.pMec;
      hid += u.q * u.h;
    }
    this.qTurbinado = q;
    this.pGenerada = pe;
    this.pMecanica = pm;
    this.nEnLinea = n;
    this.etaMedia = hid > 1 ? pm / (val('rho') * val('g') * hid) : 0;
  }

  /** Carga alimentada a la frecuencia actual (W). */
  private cargaActual(): number {
    if (!this.barraViva) return 0;
    const e = (this.frecuencia - F_N) / F_N;
    return Math.max(0, this.demanda * (1 - this.corte) * (1 + K_CARGA * e));
  }

  /** df/dt (Hz/s) que corresponde a un desbalance dado: J_tot·ω·dω/dt = ΣP − P_carga. */
  derivadaFrecuencia(desbalance: number): number {
    if (this.nEnLinea === 0 || !this.barraViva) return 0;
    return omegaAHz(desbalance / (this.nEnLinea * J_UNIDAD * this.omegaRed));
  }

  /** Avanza un paso fijo `dt` (s). */
  paso(dt: number): void {
    this.t += dt;
    this.resolverHidraulica();
    this.pCarga = this.cargaActual();

    // Barra común: todas las unidades sincronizadas comparten velocidad.
    if (this.nEnLinea > 0) {
      const desb = this.pGenerada - this.pCarga;
      this.dfdt = this.derivadaFrecuencia(desb);
      const w2 = this.omegaRed * this.omegaRed + (2 * desb * dt) / (this.nEnLinea * J_UNIDAD);
      this.omegaRed = w2 > 0 ? Math.sqrt(w2) : 0;
    } else {
      this.dfdt = 0;
      if (this.barraViva) this.apagon();
    }

    let suma = 0;
    let nAuto = 0;
    for (const u of this.unidades) {
      if (u.interruptor) u.omega = this.omegaRed;
      else u.integrarRotorLibre(dt);
      if (u.estado === 'EN_LINEA' && u.regAuto) {
        suma += u.ref;
        nAuto++;
      }
    }
    this.refMedia = nAuto > 0 ? suma / nAuto : 0;

    this.regularNivel(dt);
    const f = this.frecuencia;
    for (const u of this.unidades) {
      u.controlar(dt, f, this.reg, this.refMedia, this.limNivel);
      u.acumular(dt);
      this.secuencias(u);
    }
    this.protecciones(dt);
    this.rio.paso(dt, this.qTurbinado);

    this.energia += Math.max(0, this.pGenerada) * dt;
    this.energiaNoServida += this.demanda * (this.barraViva ? this.corte : 1) * dt;
  }

  /**
   * Regulación por nivel, propia de una central de pasada: cerca de la cota mínima, el conjunto en
   * automático cierra hasta turbinar lo que entra. Así el salto se conserva y no se malgasta agua.
   */
  private regularNivel(dt: number): void {
    const r = this.rio;
    const sobre = r.zEmbalse - COTA_PROTEGIDA;
    if (sobre > 0.4 || this.pedido < 1) {
      this.limNivel = Math.min(1, this.limNivel + 0.04 * dt);
    } else {
      const permitido = Math.max(0, r.caudal + sobre * 9000);
      const e = limitar(permitido / this.pedido - 1, -0.6, 0.25);
      this.limNivel = limitar(this.limNivel + 0.35 * e * dt, 0.08, 1);
    }
    const activo = this.limNivel < 0.98;
    if (activo && !this.avisoNivel && this.nEnLinea > 0) {
      this.registrar('Regulación por nivel: se turbina sólo lo que trae el río', 'aviso');
    }
    if (activo || this.limNivel >= 1) this.avisoNivel = activo;
  }

  private secuencias(u: Unidad): void {
    if (u.listaParaSincronizar) {
      if (!this.barraViva) {
        this.omegaRed = u.omega;
        this.corte = 1;
        this.registrar(`${nombreUnidad(u.id)} energiza la barra`, 'aviso');
      } else {
        // El acople conserva la energía cinética del conjunto.
        const n = this.nEnLinea;
        this.omegaRed = Math.sqrt((n * this.omegaRed * this.omegaRed + u.omega * u.omega) / (n + 1));
        this.registrar(`${nombreUnidad(u.id)} sincronizada`);
      }
      u.omega = this.omegaRed;
      u.cerrarInterruptor();
      this.nEnLinea++;
    } else if (u.estado === 'PARANDO' && u.interruptor && u.pEl < 3e6) {
      u.abrirInterruptor();
      this.registrar(`${nombreUnidad(u.id)} fuera de línea`);
    } else if (u.enPotenciaInversa) {
      u.volverAVacio();
      this.registrar(`${nombreUnidad(u.id)}: abre por potencia inversa`, 'aviso');
    } else if (u.enSobrevelocidad) {
      u.disparar();
      this.registrar(`${nombreUnidad(u.id)}: disparo por sobrevelocidad`, 'alarma');
    }
  }

  private protecciones(dt: number): void {
    if (!this.barraViva) return;
    const f = this.frecuencia;

    // Alivio de carga por subfrecuencia: rápido debajo de 48,8 Hz, lento si f queda baja.
    this.tBaja = f < F_ALIVIO_LENTO ? this.tBaja + dt : 0;
    if (this.alivioActivo) {
      const antes = this.corte;
      if (f < F_ALIVIO) this.corte += 2.5 * limitar((F_ALIVIO - f) / 0.8, 0, 1) * dt;
      else if (this.tBaja > 8) this.corte += 0.012 * dt;
      else if (f > 49.93 && this.corte > 0) {
        // La reconexión nunca supera la reserva disponible.
        const cupo = this.reservaRodante / Math.max(this.demanda, 1);
        if (cupo > 0.01) this.corte -= Math.min(0.02, 0.15 * cupo) * dt;
      }
      this.corte = limitar(this.corte, 0, 1);
      if (antes < 0.005 && this.corte >= 0.005) this.registrar('Alivio de carga por subfrecuencia', 'alarma');
      if (antes >= 0.005 && this.corte < 0.005) this.registrar('Demanda totalmente repuesta');
    }

    if (f > F_SOBRE) {
      // Un rechazo de carga devuelve a todas las unidades al regulador de velocidad.
      for (const u of this.unidades) {
        if (!u.interruptor || u.regAuto) continue;
        this.fijarReguladorAuto(u.id, true);
        this.registrar(`${nombreUnidad(u.id)}: el regulador retoma el mando por sobrefrecuencia`, 'aviso');
      }
      this.tAlta += dt;
      if (this.tAlta > 0.4) {
        this.tAlta = 0;
        let peor: Unidad | null = null;
        for (const u of this.unidades) {
          if (!u.interruptor) continue;
          if (!peor || (peor.regAuto && !u.regAuto) || (peor.regAuto === u.regAuto && u.pEl > peor.pEl)) peor = u;
        }
        if (peor && this.nEnLinea > 1) this.disparar(peor.id, 'sobrefrecuencia');
      }
    } else this.tAlta = 0;

    if (f < F_COLAPSO) {
      for (const u of this.unidades) if (u.interruptor) u.volverAVacio();
      this.apagon();
    }
  }

  private apagon(): void {
    this.omegaRed = 0;
    this.nEnLinea = 0;
    this.pGenerada = 0;
    this.pCarga = 0;
    this.corte = 1;
    this.registrar('Barra sin tensión: apagón', 'alarma');
  }

  // ————————————————————————————————————————————————— Órdenes de operación
  arrancar(i: number, sincronizar = true): void {
    const u = this.unidades[i];
    if (u.bloqueada) {
      this.registrar(`${nombreUnidad(i)} está fuera de servicio: habilitala primero`, 'aviso');
      return;
    }
    if (u.interruptor) return;
    const estabaQuieta = u.estado === 'DETENIDA' || u.estado === 'PARANDO';
    u.arrancar();
    if (sincronizar) u.quiereSincronizar = true;
    if (estabaQuieta) this.registrar(`${nombreUnidad(i)}: secuencia de arranque`);
  }

  parar(i: number): void {
    const u = this.unidades[i];
    if (u.estado === 'DETENIDA' || u.estado === 'PARANDO' || u.estado === 'DISPARO') return;
    u.parar();
    this.registrar(`${nombreUnidad(i)}: parada normal`);
  }

  disparar(i: number, causa = 'orden manual'): void {
    const u = this.unidades[i];
    if (u.estado === 'DISPARO') return;
    const p = u.pEl;
    if (u.interruptor) this.nEnLinea--;
    u.disparar();
    this.registrar(`${nombreUnidad(i)}: disparo por ${causa} (${(p / 1e6).toFixed(0)} MW)`, 'alarma');
  }

  sacarDeServicio(i: number): void {
    const u = this.unidades[i];
    u.bloqueada = true;
    u.quiereSincronizar = false;
    if (u.estado !== 'DETENIDA') u.parar();
    this.registrar(`${nombreUnidad(i)}: fuera de servicio`, 'aviso');
  }

  habilitar(i: number): void {
    const u = this.unidades[i];
    if (!u.bloqueada) return;
    u.bloqueada = false;
    this.registrar(`${nombreUnidad(i)}: habilitada`);
  }

  /** Mover la apertura pasa la unidad a manual sin salto: el servo respeta su velocidad. */
  fijarApertura(i: number, a: number): void {
    const u = this.unidades[i];
    if (u.bloqueada) return;
    u.regAuto = false;
    u.aManual = limitar(a, 0, 1);
  }

  fijarReguladorAuto(i: number, auto: boolean): void {
    const u = this.unidades[i];
    if (auto === u.regAuto) return;
    if (auto) u.ref = u.a;
    else u.aManual = u.a;
    u.regAuto = auto;
  }

  fijarBeta(i: number, beta: number): void {
    const u = this.unidades[i];
    u.palasAuto = false;
    u.betaManual = limitar(beta, BETA_MIN, BETA_MAX);
  }

  fijarPalasAuto(i: number, auto: boolean): void {
    const u = this.unidades[i];
    if (!auto) u.betaManual = u.beta;
    u.palasAuto = auto;
  }

  /** Potencia máxima que la central podría sostener ahora con las unidades en línea (W). */
  get potenciaDisponible(): number {
    const r = this.rio;
    const porRio = val('rho') * val('g') * r.caudal * Math.max(0, r.saltoBruto - 0.5) * 0.93 * ETA_GEN;
    return Math.min(this.nEnLinea * P_MAX, porRio);
  }

  /** Fija la frecuencia de barra (para pruebas y presets). */
  fijarFrecuencia(f: number): void {
    this.omegaRed = hzAOmega(f);
    for (const u of this.unidades) if (u.interruptor) u.omega = this.omegaRed;
  }
}

export const nombreUnidad = (i: number): string => `U${String(i + 1).padStart(2, '0')}`;
