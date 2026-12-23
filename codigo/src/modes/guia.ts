/** Guion del modo "Cómo funciona": el camino del agua hasta la red, con puntos anclados al mundo 3D. */
import { val } from '../data/parametros';
import type { Foco } from '../scene/recorrido';
import { R_DIR, YD0, YD1, Y_RODETE } from '../scene/perfil';

export type ClaveMando = 'caudal' | 'salto' | 'demanda' | 'vertedero' | 'apertura' | 'beta' | 'disparo';

export interface Marcador {
  texto: string;
  /** Posición en metros; en las estaciones de la unidad, x es relativa a su eje. */
  pos: [number, number, number];
}

export interface PasoGuia {
  titulo: string;
  texto: string;
  /** Qué tocar para ver el efecto. */
  proba: string;
  mando: ClaveMando;
  /** Estación del recorrido (0 a 3). */
  t: number;
  foco?: Foco;
  /** Los marcadores acompañan a la unidad elegida. */
  relativo: boolean;
  marcadores: Marcador[];
}

const n = (k: Parameters<typeof val>[0]): string => val(k).toLocaleString('es-AR');

export const GUIA: PasoGuia[] = [
  {
    titulo: 'El desnivel es la energía',
    texto: 'La presa mantiene el Paraná más alto de un lado que del otro. Esa diferencia es el salto: poco más de 20 metros. Es bajo, así que la potencia sale de mover muchísima agua.',
    proba: 'Bajá el salto bruto y mirá cómo cae la potencia que puede dar cada unidad.',
    mando: 'salto', t: 0, relativo: false,
    marcadores: [{ texto: 'Embalse', pos: [-150, 23, -260] }, { texto: 'Casa de máquinas', pos: [0, 36, 0] }, { texto: 'Aguas abajo', pos: [-200, 1, 130] }],
  },
  {
    titulo: 'El agua que sobra se vierte',
    texto: 'Yacyretá es una central de pasada: casi no guarda agua. Lo que el río trae y las turbinas no usan sale por los vertederos.',
    proba: 'Subí el caudal del río y mirá cómo se abren las compuertas.',
    mando: 'caudal', t: 0, relativo: false,
    marcadores: [{ texto: 'Vertedero principal', pos: [-600, 34, 0] }, { texto: 'Casa de máquinas', pos: [0, 36, 0] }],
  },
  {
    titulo: 'La toma y la semiespiral',
    texto: 'El agua entra por la toma y la semiespiral la reparte alrededor de la turbina, para que llegue pareja desde todos los costados.',
    proba: 'Abrí los álabes guía y mirá cómo se acelera el agua.',
    mando: 'apertura', t: 2, relativo: true,
    marcadores: [{ texto: 'Toma de agua', pos: [0, -4, -28] }, { texto: 'Semiespiral', pos: [0, -8, -11.5] }],
  },
  {
    titulo: 'Los álabes guía regulan el caudal',
    texto: 'Son como persianas alrededor de la turbina. El regulador las abre para dar más potencia y las cierra para dar menos.',
    proba: 'Mové la apertura: la unidad pasa a manual y la potencia la sigue.',
    mando: 'apertura', t: 2.5, relativo: true,
    foco: { pos: [22, -3.5, 8], mira: [0, -7.5, 0], relativo: true },
    marcadores: [{ texto: 'Álabes guía', pos: [0, (YD0 + YD1) / 2, -R_DIR] }, { texto: 'Rodete', pos: [0, Y_RODETE, 2.6] }],
  },
  {
    titulo: 'El rodete Kaplan',
    texto: `Es una hélice de ${n('diametroRodete')} metros de diámetro con ${n('nPalas')} palas que cambian de ángulo mientras gira. Por eso rinde bien con mucha o con poca agua.`,
    proba: 'Cambiá el ángulo de palas a mano: lejos del óptimo, el rendimiento cae.',
    mando: 'beta', t: 3, relativo: true,
    marcadores: [{ texto: 'Pala móvil', pos: [0, Y_RODETE, 3.6] }, { texto: 'Cubo', pos: [0, Y_RODETE - 1.6, 0] }],
  },
  {
    titulo: 'El tubo de aspiración',
    texto: 'Debajo de la turbina el conducto se ensancha. El agua se frena y así se recupera parte de la energía de velocidad que todavía llevaba.',
    proba: 'Bajá el salto o forzá la apertura y seguí el riesgo de cavitación en el panel de la unidad.',
    mando: 'apertura', t: 2, relativo: true,
    marcadores: [{ texto: 'Tubo de aspiración', pos: [0, -27.5, 18] }, { texto: 'Rodete', pos: [0, Y_RODETE, 0] }],
  },
  {
    titulo: 'El generador',
    texto: `El eje gira a solo ${n('rpmNominal')} vueltas por minuto. Para llegar a 50 Hz con tan poca velocidad, el rotor lleva ${val('paresPolos') * 2} polos magnéticos.`,
    proba: 'Dispará la unidad: se desconecta, se acelera un instante y se frena.',
    mando: 'disparo', t: 2, relativo: true,
    foco: { pos: [40, 15, 11], mira: [0, 2.5, 0], relativo: true },
    marcadores: [{ texto: 'Rotor', pos: [0, 4, 5] }, { texto: 'Estator', pos: [0, 4, -9] }, { texto: 'Eje', pos: [0, -1.8, 0] }],
  },
  {
    titulo: 'Los 50 Hz se sostienen entre todos',
    texto: 'Las unidades conectadas giran a la vez. Si la demanda sube, todas se frenan un poco, la frecuencia baja y los reguladores abren los álabes para volver a 50 Hz.',
    proba: 'Subí la demanda de golpe y mirá la frecuencia de red.',
    mando: 'demanda', t: 1, relativo: true,
    marcadores: [{ texto: 'Generador de la unidad', pos: [0, 10, 0] }],
  },
];
