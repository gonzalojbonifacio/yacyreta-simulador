/**
 * Misiones: guion, métricas y evaluación. Lógica pura sobre la planta simulada, sin DOM ni 3D,
 * para que la dificultad se pueda probar en forma automática.
 */
import { val } from '../data/parametros';
import { limitar } from '../physics/constantes';
import { PRESETS } from '../physics/planta';
import type { Planta } from '../physics/planta';

export type ClaveMetrica = 'servida' | 'banda' | 'fmin' | 'cota' | 'agua' | 'cavitacion' | 'eta' | 'vertido';

export interface Criterio {
  clave: ClaveMetrica;
  texto: string;
  /** Valor que cumple y valor a partir del cual no suma nada. */
  bien: number;
  mal: number;
  unidad: string;
  dec: number;
  peso: number;
  explica: { bien: string; mal: string };
}

export interface Suceso {
  t: number;
  texto: string;
  accion?: (p: Planta) => void;
}

export interface Mision {
  id: string;
  nombre: string;
  resumen: string;
  briefing: string[];
  consejos: string[];
  /** Duración en segundos simulados. */
  duracion: number;
  /** Sin vertido automático: las compuertas se operan a mano. */
  vertidoManual?: boolean;
  preparar(p: Planta): void;
  /** Evolución de río y demanda; `t` en segundos desde el inicio. */
  evolucionar(p: Planta, t: number): void;
  sucesos: Suceso[];
  criterios: Criterio[];
  fisica: string;
}

const rampa = (t: number, t0: number, t1: number, a: number, b: number): number => {
  const x = limitar((t - t0) / (t1 - t0), 0, 1);
  return a + (b - a) * x * x * (3 - 2 * x);
};
/** Variación rápida de la demanda, determinista. */
const temblor = (t: number): number => Math.sin(t * 0.31) * 0.5 + Math.sin(t * 0.83 + 1) * 0.3 + Math.sin(t * 1.7 + 2) * 0.2;

export const BANDA = 0.2;
export const COTA_CRECIDA: readonly [number, number] = [82.5, 83.6];

const SERVIDA = (bien: number, mal: number, peso: number): Criterio => ({
  clave: 'servida', texto: 'Energía entregada sobre la pedida', bien, mal, unidad: '%', dec: 1, peso,
  explica: {
    bien: 'La potencia en barra acompañó a la demanda casi todo el tiempo.',
    mal: 'Faltó potencia sincronizada. Cuando la generación no alcanza, la frecuencia cae y el alivio de carga desconecta usuarios para evitar el apagón.',
  },
});
const EN_BANDA = (bien: number, mal: number, peso: number): Criterio => ({
  clave: 'banda', texto: 'Tiempo con la frecuencia entre 49,8 y 50,2 Hz', bien, mal, unidad: '%', dec: 0, peso,
  explica: {
    bien: 'Hubo reserva rodante para que los reguladores corrigieran cada desvío.',
    mal: 'La frecuencia se apartó de 50 Hz porque los reguladores ya no tenían apertura disponible. Con más unidades en línea cada una guarda margen para subir.',
  },
});

export const MISIONES: Mision[] = [
  {
    id: 'calor',
    nombre: 'Pico de demanda en una ola de calor',
    resumen: 'La demanda casi se duplica en cinco minutos. Hay que adelantarse al pico.',
    briefing: [
      'Son las 14 en el litoral y el pronóstico marca 41 °C. Los equipos de aire van a llevar la demanda de 1.500 a 2.900 MW en unos cuatro minutos.',
      'Tenés 12 unidades en línea y 8 detenidas. Cada una necesita cerca de un minuto para acelerar y sincronizar.',
    ],
    consejos: ['Arrancá unidades antes de que las que están en línea lleguen a 160 MW.', 'Mirá las barras del sinóptico: si están llenas, no queda reserva.'],
    duracion: 300,
    preparar: (p) => p.aplicarPreset({ ...PRESETS.normal, nombre: 'Ola de calor', unidades: 12, demanda: 1500e6 }),
    evolucionar: (p, t) => {
      p.demanda = (rampa(t, 15, 235, 1500, 2900) + 22 * temblor(t) * limitar(t / 20, 0, 1)) * 1e6;
      p.rio.caudal = 14500;
    },
    sucesos: [
      { t: 12, texto: 'La demanda empieza a subir.' },
      { t: 122, texto: 'La demanda ya superó los 2.100 MW y todavía falta la mitad de la subida.' },
      { t: 235, texto: 'Pico del día. Sostené la frecuencia hasta el final.' },
    ],
    criterios: [
      SERVIDA(99.5, 95, 40),
      EN_BANDA(90, 55, 35),
      {
        clave: 'cavitacion', texto: 'Tiempo de unidad con cavitación moderada o crítica', bien: 40, mal: 500, unidad: 's', dec: 0, peso: 25,
        explica: {
          bien: 'Las unidades trabajaron con margen de Thoma suficiente.',
          mal: 'Al forzar pocas unidades cerca de su caudal máximo sube σ crítico y aparece cavitación. Repartir la carga entre más máquinas baja el caudal de cada una.',
        },
      },
    ],
    fisica: 'La energía del pico sale de los rotores durante los primeros segundos y de los álabes guía después. El regulador abre el distribuidor a velocidad limitada, así que la reserva tiene que estar girando y sincronizada antes de que haga falta.',
  },
  {
    id: 'bajante',
    nombre: 'Bajante del Paraná',
    resumen: 'El río trae poca agua y cada metro cúbico cuenta.',
    briefing: [
      `El caudal del río cae hasta ${val('caudalBajante').toLocaleString('es-AR')} m³/s, el promedio de junio de 2021. La demanda pedida es de 1.150 MW y no va a aflojar.`,
      'Recibís la central con 15 unidades a carga parcial y los vertederos abiertos a mano al 5 %. Cuidá la cota del embalse: es la energía de mañana.',
    ],
    consejos: ['Cerrá las compuertas o pasalas a vertido automático.', 'Menos unidades, cargadas cerca de su mejor rendimiento, usan menos agua para la misma potencia.'],
    duracion: 280,
    preparar: (p) => {
      p.aplicarPreset({ ...PRESETS.bajante, nombre: 'Bajante', unidades: 15, demanda: 1150e6, caudal: 9000, cota: 82 });
      p.rio.vertidoAuto = false;
      p.rio.consignaVertido = p.rio.apPrincipal = p.rio.apAnaCua = 0.05;
      p.rio.consigna = 82;
    },
    evolucionar: (p, t) => {
      p.demanda = (1150 + 12 * temblor(t)) * 1e6;
      p.rio.caudal = rampa(t, 0, 90, 9000, val('caudalBajante'));
    },
    sucesos: [
      { t: 8, texto: 'El vertido sigue abierto: el embalse está bajando.' },
      { t: 90, texto: `El río llegó a ${val('caudalBajante').toLocaleString('es-AR')} m³/s.` },
    ],
    criterios: [
      {
        clave: 'cota', texto: 'Cota final del embalse', bien: 81.8, mal: 80.6, unidad: 'msnm', dec: 2, peso: 40,
        explica: {
          bien: 'Conservaste el embalse. Más cota es más salto, y más salto es más potencia por cada metro cúbico.',
          mal: 'El balance dio negativo: salió más agua de la que trajo el río. Cada metro de cota perdido resta cerca de 4 % de potencia con el mismo caudal.',
        },
      },
      {
        clave: 'eta', texto: 'Rendimiento hidráulico medio de la central', bien: 93.6, mal: 90, unidad: '%', dec: 1, peso: 30,
        explica: {
          bien: 'Las unidades en servicio trabajaron cerca de la cima de la curva de rendimiento.',
          mal: 'Muchas unidades a carga parcial quedan a la izquierda de la curva: para la misma potencia turbinan más agua. Conviene parar las que sobran.',
        },
      },
      SERVIDA(99.5, 95, 30),
    ],
    fisica: 'La potencia es ρ·g·Q·H·η. Con el caudal fijado por el río, solo quedan dos palancas: conservar el salto y subir el rendimiento. Verter agua en una bajante es perder las dos.',
  },
  {
    id: 'crecida',
    nombre: 'Crecida del Paraná',
    resumen: 'Sobra agua y, aun así, cada turbina entrega menos.',
    briefing: [
      'Una onda de crecida lleva el río de 16.000 a 42.000 m³/s. El vertido automático está en mantenimiento: las compuertas las manejás vos.',
      `Mantené el embalse entre ${COTA_CRECIDA[0].toLocaleString('es-AR')} y ${COTA_CRECIDA[1].toLocaleString('es-AR')} msnm y no dejes de entregar 2.350 MW.`,
    ],
    consejos: ['Abrí las compuertas de a poco y seguí la cota: un segundo de simulación equivale a una hora de embalse.', 'El nivel de restitución sube y el salto cae. Vas a necesitar más unidades para la misma potencia.'],
    duracion: 300,
    vertidoManual: true,
    preparar: (p) => {
      p.aplicarPreset({ ...PRESETS.normal, nombre: 'Crecida', unidades: 17, demanda: 2350e6, caudal: 16000 });
      p.rio.vertidoAuto = false;
      const ap = (p.rio.apPrincipal * 18 + p.rio.apAnaCua * 16) / 34;
      p.rio.apPrincipal = p.rio.apAnaCua = p.rio.consignaVertido = ap;
    },
    evolucionar: (p, t) => {
      p.demanda = (2350 + 15 * temblor(t)) * 1e6;
      p.rio.caudal = rampa(t, 10, 190, 16000, 42000);
    },
    sucesos: [
      { t: 10, texto: 'Llega el frente de la crecida: el caudal afluente empieza a subir.' },
      { t: 120, texto: 'La restitución sube y el salto cae. Mirá la potencia máxima de cada unidad.' },
      { t: 190, texto: 'El río se estabiliza en 42.000 m³/s.' },
    ],
    criterios: [
      {
        clave: 'vertido', texto: 'Tiempo con la cota dentro del rango pedido', bien: 88, mal: 45, unidad: '%', dec: 0, peso: 45,
        explica: {
          bien: 'El vertido siguió a la crecida y el embalse quedó en su franja.',
          mal: 'El embalse integra la diferencia entre lo que entra y lo que sale: si las compuertas van detrás del río, la cota se escapa. Hay que igualar caudales, no perseguir niveles.',
        },
      },
      SERVIDA(99, 93, 35),
      EN_BANDA(85, 50, 20),
    ],
    fisica: 'En crecida el nivel aguas abajo sube varios metros porque el cauce tiene que evacuar mucho más caudal. El salto se achica y la potencia máxima de cada Kaplan cae con H elevado a 1,5, aunque el río venga lleno.',
  },
  {
    id: 'salida',
    nombre: 'Salida de servicio de una turbina',
    resumen: 'Una unidad dispara a plena carga. La segunda no va a esperar.',
    briefing: [
      'Operación normal: 17 unidades entregan 2.420 MW. En cualquier momento una protección puede sacar una máquina de servicio.',
      'Sostené la frecuencia y recuperá reserva antes de la próxima falla. No hay dos disparos iguales.',
    ],
    consejos: ['Tras un disparo, arrancá enseguida una unidad detenida.', 'Una unidad disparada queda bloqueada: se habilita recién cuando se detiene.'],
    duracion: 240,
    preparar: (p) => p.aplicarPreset({ ...PRESETS.normal, nombre: 'Salida de servicio', unidades: 17, demanda: 2420e6 }),
    evolucionar: (p, t) => {
      p.demanda = (rampa(t, 60, 130, 2420, 2500) + 14 * temblor(t)) * 1e6;
      p.rio.caudal = 14500;
    },
    sucesos: [
      { t: 22, texto: 'U08 disparó por temperatura en el cojinete de empuje.', accion: (p) => p.disparar(7, 'temperatura de cojinete') },
      { t: 125, texto: 'U03 disparó por protección diferencial.', accion: (p) => p.disparar(2, 'protección diferencial') },
    ],
    criterios: [
      {
        clave: 'fmin', texto: 'Frecuencia mínima alcanzada', bien: 49.5, mal: 48.7, unidad: 'Hz', dec: 2, peso: 35,
        explica: {
          bien: 'La inercia de los rotores y la reserva rodante frenaron la caída.',
          mal: 'La caída inicial depende de la potencia perdida y de la inercia girando. La profundidad depende de cuánta reserva quede para reponerla.',
        },
      },
      SERVIDA(99.8, 97, 35),
      EN_BANDA(88, 55, 30),
    ],
    fisica: 'Al disparar una unidad la barra pierde su potencia de golpe. Durante ese instante J·ω·dω/dt cubre la diferencia y la frecuencia cae. Después el estatismo abre los álabes de las demás y la regulación secundaria devuelve los 50 Hz.',
  },
];

export interface ResultadoCriterio {
  criterio: Criterio;
  valor: number;
  puntos: number;
  estado: 'cumplido' | 'parcial' | 'no';
}

export interface Resultado {
  puntaje: number;
  veredicto: string;
  criterios: ResultadoCriterio[];
}

/** Ejecución de una misión: acumula métricas paso a paso. */
export class SesionMision {
  readonly mision: Mision;
  readonly planta: Planta;
  t = 0;
  terminada = false;
  /** Último suceso anunciado. */
  aviso = '';
  nAvisos = 0;

  private pedida = 0;
  private noServida = 0;
  private tBanda = 0;
  private tCota = 0;
  private fMin = 50;
  private tCav = 0;
  private hid = 0;
  private util = 0;
  private proximo = 0;

  constructor(m: Mision, p: Planta) {
    this.mision = m;
    this.planta = p;
    m.preparar(p);
    m.evolucionar(p, 0);
  }

  /** Se llama antes de cada paso físico. */
  paso(dt: number): void {
    if (this.terminada) return;
    const { mision: m, planta: p } = this;
    this.t += dt;
    m.evolucionar(p, this.t);
    if (m.vertidoManual) p.rio.vertidoAuto = false;
    while (this.proximo < m.sucesos.length && this.t >= m.sucesos[this.proximo].t) {
      const s = m.sucesos[this.proximo++];
      s.accion?.(p);
      this.aviso = s.texto;
      this.nAvisos++;
    }
    this.pedida += p.demanda * dt;
    this.noServida += p.demanda * (p.barraViva ? p.corte : 1) * dt;
    if (Math.abs(p.frecuencia - 50) <= BANDA) this.tBanda += dt;
    if (p.rio.zEmbalse >= COTA_CRECIDA[0] && p.rio.zEmbalse <= COTA_CRECIDA[1]) this.tCota += dt;
    this.fMin = Math.min(this.fMin, p.frecuencia);
    for (const u of p.unidades) {
      if (u.nivel >= 2 && u.interruptor) this.tCav += dt;
      if (u.interruptor && u.q > 1) {
        const h = u.q * u.h * dt;
        this.hid += h;
        this.util += h * u.eta;
      }
    }
    if (this.t >= m.duracion) this.terminada = true;
  }

  valor(c: ClaveMetrica): number {
    const t = Math.max(this.t, 1e-6);
    switch (c) {
      case 'servida': return this.pedida > 0 ? 100 * (1 - this.noServida / this.pedida) : 100;
      case 'banda': return (100 * this.tBanda) / t;
      case 'vertido': return (100 * this.tCota) / t;
      case 'fmin': return this.fMin;
      case 'cota': return this.planta.rio.zEmbalse;
      case 'cavitacion': return this.tCav;
      case 'eta': return this.hid > 0 ? (100 * this.util) / this.hid : 0;
      case 'agua': return this.planta.qTurbinado + this.planta.rio.qVertido;
    }
  }

  evaluar(): Resultado {
    const criterios = this.mision.criterios.map((criterio): ResultadoCriterio => {
      const valor = this.valor(criterio.clave);
      const f = limitar((valor - criterio.mal) / (criterio.bien - criterio.mal), 0, 1);
      return { criterio, valor, puntos: Math.round(f * criterio.peso), estado: f >= 1 ? 'cumplido' : f > 0.4 ? 'parcial' : 'no' };
    });
    const puntaje = criterios.reduce((s, c) => s + c.puntos, 0);
    const veredicto = puntaje >= 95 ? 'Operación impecable' : puntaje >= 75 ? 'Misión cumplida' : puntaje >= 50 ? 'Cumplida con reparos' : 'Misión no cumplida';
    return { puntaje, veredicto, criterios };
  }
}
