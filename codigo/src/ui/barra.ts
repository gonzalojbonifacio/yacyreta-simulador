/** Placa superior: modo de uso, velocidad de simulación, calidad gráfica y transparencia. */
import type { NivelCalidad } from '../scene/motor';
import { el, llave, tecla } from './dom';
import type { Llave } from './dom';

export type Modo = 'libre' | 'misiones' | 'guia';

export interface AccionesBarra {
  modo(m: Modo): void;
  velocidad(v: number): void;
  calidad(n: NivelCalidad): void;
  resolucion(f: number): void;
  fuentes(): void;
  paneles(): void;
}

export class Barra {
  readonly raiz: HTMLElement;
  readonly modo: Llave<Modo>;
  readonly vel: Llave<string>;
  readonly cal: Llave<NivelCalidad>;

  constructor(a: AccionesBarra) {
    this.modo = llave<Modo>('Modo de uso', [['libre', 'Modo libre'], ['misiones', 'Misiones'], ['guia', 'Cómo funciona']], a.modo);
    this.vel = llave('Velocidad de simulación', [['0', 'Pausa'], ['1', '1×'], ['4', '4×'], ['10', '10×']], (v) => a.velocidad(Number(v)));
    this.cal = llave<NivelCalidad>('Calidad gráfica', [['baja', 'Baja'], ['media', 'Media'], ['alta', 'Alta']], a.calidad);
    const res = el('input', {
      type: 'range', min: '50', max: '150', step: '10', value: '100', class: 'fino', 'aria-label': 'Resolución de dibujo',
      title: 'Resolución de dibujo: 50 a 150 %',
      input: (e) => a.resolucion(Number((e.target as HTMLInputElement).value) / 100),
    });
    this.raiz = el('header', { class: 'placa' },
      el('h1', { class: 'marca' }, 'Yacyretá: ', el('span', {}, 'simulador')),
      this.modo.raiz,
      el('div', { class: 'hueco' }),
      el('div', { class: 'grupo' }, el('span', { class: 'rotulo' }, 'Tiempo'), this.vel.raiz),
      el('div', { class: 'grupo' }, el('span', { class: 'rotulo' }, 'Calidad'), this.cal.raiz, res),
      tecla('Datos y fuentes', a.fuentes),
      tecla('Paneles', a.paneles, 'plana paneles'),
    );
    this.modo.fijar('libre');
    this.vel.fijar('1');
    this.cal.fijar('media');
  }
}
