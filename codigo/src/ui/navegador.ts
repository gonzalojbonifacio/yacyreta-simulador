/** Barra de recorrido: cuatro estaciones y un cursor continuo sobre el mismo mundo. */
import { ESTACIONES } from '../scene/recorrido';
import type { Recorrido } from '../scene/recorrido';
import { el } from './dom';

const ROTULOS = ['Represa', 'Sala de máquinas', 'Corte', 'Turbina'];

export class Navegador {
  readonly raiz: HTMLElement;
  private readonly rec: Recorrido;
  private readonly cursor: HTMLInputElement;
  private readonly botones: HTMLButtonElement[];
  private activo = -1;

  constructor(rec: Recorrido, alMover: () => void) {
    this.rec = rec;
    this.cursor = el('input', {
      type: 'range', min: '0', max: '3', step: '0.002', 'aria-label': 'Recorrido de cámara, de la represa al interior de la turbina',
      input: () => { alMover(); rec.deslizar(Number(this.cursor.value)); },
      change: () => {
        // Al soltar cerca de una estación, se acomoda en ella.
        const v = Number(this.cursor.value);
        const e = Math.round(v);
        if (Math.abs(v - e) < 0.07) rec.deslizar(e);
      },
    });
    this.botones = ROTULOS.map((r, i) =>
      el('button', { type: 'button', title: `${ESTACIONES[i]} (tecla ${i + 1})`, click: () => { alMover(); rec.irA(i); } }, r));
    this.raiz = el('nav', { class: 'sobre nav', 'aria-label': 'Estaciones de cámara' }, el('div', { class: 'carril' }, this.cursor), ...this.botones);
  }

  refrescar(): void {
    const t = this.rec.t;
    if (!this.cursor.matches(':active')) this.cursor.value = String(t);
    this.cursor.style.setProperty('--p', `${((t / 3) * 100).toFixed(2)}%`);
    const e = Math.abs(t - Math.round(t)) < 0.2 ? Math.round(t) : -1;
    if (e !== this.activo) {
      this.activo = e;
      this.botones.forEach((b, i) => b.setAttribute('aria-pressed', String(i === e)));
    }
  }
}
