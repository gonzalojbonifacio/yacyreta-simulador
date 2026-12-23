/** Pantallas de las misiones: elección, briefing, tablero en vivo y evaluación final. */
import { MISIONES } from '../modes/misiones';
import type { Criterio, Mision, SesionMision } from '../modes/misiones';
import { el, num, poner, tecla } from './dom';

export interface AccionesMision {
  empezar(m: Mision): void;
  salir(): void;
}

const conUnidad = (v: number, c: Criterio): string => `${num(v, c.dec)} ${c.unidad}`;
const meta = (c: Criterio): string => `${c.bien > c.mal ? 'desde' : 'hasta'} ${conUnidad(c.bien, c)}`;
export const reloj = (s: number): string => {
  const t = Math.max(0, Math.floor(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
};

export class PanelMisiones {
  /** Ficha modal: elección, briefing y evaluación. Con la ficha abierta la simulación espera. */
  readonly ficha: HTMLDialogElement;
  /** Tablero sobre la vista 3D durante la misión. */
  readonly tablero: HTMLElement;

  private readonly acc: AccionesMision;
  private readonly cuerpo = el('div', { class: 'cuerpo' });
  private readonly titulo = el('h2', { class: 'titulo' });
  private readonly nombre = el('b');
  private readonly resta = el('span', { class: 'cifra' });
  private readonly avance = el('i');
  private readonly lista = el('dl');
  private readonly aviso = el('p', { 'aria-live': 'polite' });
  private filas: Array<{ dd: HTMLElement; c: Criterio }> = [];
  private sesion: SesionMision | null = null;

  constructor(acc: AccionesMision) {
    this.acc = acc;
    this.ficha = el('dialog', { class: 'ficha mision', 'aria-label': 'Misiones' },
      el('div', { class: 'cab-ficha' }, this.titulo, tecla('Volver al modo libre', () => acc.salir())),
      this.cuerpo);
    this.ficha.addEventListener('cancel', (e) => { e.preventDefault(); acc.salir(); });
    this.tablero = el('section', { class: 'sobre tablero', 'aria-label': 'Misión en curso', hidden: true },
      el('div', { class: 'fila entre' }, this.nombre, this.resta),
      el('div', { class: 'avance' }, this.avance),
      this.lista, this.aviso,
      tecla('Abandonar', () => acc.salir(), 'plana'));
  }

  get abierta(): boolean {
    return this.ficha.open;
  }

  private mostrar(titulo: string, ...n: HTMLElement[]): void {
    poner(this.titulo, titulo);
    this.cuerpo.replaceChildren(...n);
    this.cuerpo.scrollTop = 0;
    if (!this.ficha.open) this.ficha.showModal();
  }

  elegir(): void {
    this.cerrarTablero();
    this.mostrar('Elegí una misión',
      el('ul', { class: 'elegir' }, ...MISIONES.map((m) => el('li', {},
        el('button', { type: 'button', click: () => this.briefing(m) },
          el('b', {}, m.nombre), el('span', {}, m.resumen), el('small', {}, `Dura ${reloj(m.duracion)}`))))));
  }

  private briefing(m: Mision): void {
    this.mostrar(m.nombre,
      ...m.briefing.map((t) => el('p', {}, t)),
      el('h3', {}, 'Cómo se evalúa'),
      el('ul', {}, ...m.criterios.map((c) => el('li', {}, `${c.texto}: ${meta(c)} (${c.peso} puntos)`))),
      el('h3', {}, 'Consejos'),
      el('ul', {}, ...m.consejos.map((t) => el('li', {}, t))),
      el('div', { class: 'fila' }, tecla('Empezar', () => this.acc.empezar(m), 'principal'), tecla('Elegir otra', () => this.elegir())));
  }

  iniciar(s: SesionMision): void {
    this.sesion = s;
    this.ficha.close();
    poner(this.nombre, s.mision.nombre);
    this.filas = s.mision.criterios.map((c) => ({ dd: el('dd', { class: 'cifra' }), c }));
    this.lista.replaceChildren(...this.filas.flatMap(({ dd, c }) => [el('dt', {}, c.texto, el('small', {}, meta(c))), dd]));
    this.tablero.hidden = false;
    this.refrescar();
  }

  cerrarTablero(): void {
    this.sesion = null;
    this.tablero.hidden = true;
  }

  salir(): void {
    this.cerrarTablero();
    if (this.ficha.open) this.ficha.close();
  }

  refrescar(): void {
    const s = this.sesion;
    if (!s) return;
    poner(this.resta, `Quedan ${reloj(Math.ceil(s.mision.duracion - s.t))}`);
    this.avance.style.width = `${Math.min(100, (s.t / s.mision.duracion) * 100)}%`;
    const r = s.t > 0 ? s.evaluar().criterios : null;
    this.filas.forEach(({ dd, c }, i) => {
      poner(dd, r ? conUnidad(r[i].valor, c) : '—');
      dd.className = `cifra r-${r ? r[i].estado : 'cumplido'}`;
    });
    this.aviso.hidden = !s.aviso;
    poner(this.aviso, s.aviso);
  }

  evaluar(s: SesionMision): void {
    const r = s.evaluar();
    this.cerrarTablero();
    this.mostrar(`${r.veredicto}: ${r.puntaje} de 100`,
      el('ul', { class: 'notas' }, ...r.criterios.map((c) => el('li', { class: `r-${c.estado}` },
        el('div', { class: 'fila entre' }, el('b', {}, c.criterio.texto), el('span', { class: 'cifra' }, `${c.puntos} de ${c.criterio.peso}`)),
        el('p', {}, `Lograste ${conUnidad(c.valor, c.criterio)}; la meta era ${meta(c.criterio)}. ${c.estado === 'cumplido' ? c.criterio.explica.bien : c.criterio.explica.mal}`)))),
      el('h3', {}, 'La física detrás'),
      el('p', {}, s.mision.fisica),
      el('div', { class: 'fila' }, tecla('Repetir', () => this.acc.empezar(s.mision), 'principal'), tecla('Elegir otra', () => this.elegir())));
  }
}
