/** Transparencia en pantalla: qué se calcula, qué es visual y de dónde sale cada número. */
import { CALCULADO_VS_VISUAL, FUENTES, PARAMETROS } from '../data/parametros';
import type { Estado, Parametro } from '../data/parametros';
import { el, llave, num } from './dom';

/** Presenta el valor SI en la unidad habitual del oficio. */
export function mostrarValor(p: Parametro): string {
  const v = p.valor;
  const ent = (x: number) => num(x, Number.isInteger(x) ? 0 : 1);
  switch (p.unidad) {
    case 'W': return `${ent(v / 1e6)} MW`;
    case 'VA': return `${ent(v / 1e6)} MVA`;
    case 'V': return `${ent(v / 1e3)} kV`;
    case 'kg': return `${ent(v / 1e3)} t`;
    case 'm²': return `${ent(v / 1e6)} km²`;
  }
  if (Math.abs(v) < 0.001 && v !== 0) {
    const e = Math.floor(Math.log10(Math.abs(v)));
    const sup = String(e).replace(/[-\d]/g, (c) => '⁻⁰¹²³⁴⁵⁶⁷⁸⁹'['-0123456789'.indexOf(c)]);
    return `${num(v / 10 ** e, 2)}·10${sup} ${p.unidad}`;
  }
  return `${num(v, p.dec ?? 2)}${p.unidad === '—' ? '' : ` ${p.unidad}`}`;
}

type Hoja = 'metodo' | Estado;

export class Dialogos {
  readonly raiz: HTMLDialogElement;
  private readonly cuerpo = el('div', { class: 'cuerpo' });
  private readonly sel;

  constructor() {
    this.sel = llave<Hoja>('Contenido', [['metodo', 'Calculado y visual'], ['VERIFICADO', 'Datos reales con fuente'], ['ESTIMADO', 'Parámetros estimados']], (h) => this.mostrar(h));
    this.raiz = el('dialog', { class: 'ficha', 'aria-label': 'Transparencia del modelo' },
      el('div', { class: 'cab-ficha' }, this.sel.raiz, el('button', { type: 'button', class: 'tecla', click: () => this.raiz.close() }, 'Cerrar')),
      this.cuerpo);
    this.raiz.addEventListener('click', (e) => { if (e.target === this.raiz) this.raiz.close(); });
  }

  abrir(h: Hoja): void {
    this.mostrar(h);
    if (!this.raiz.open) this.raiz.showModal();
  }

  private mostrar(h: Hoja): void {
    this.sel.fijar(h);
    this.cuerpo.replaceChildren(h === 'metodo' ? this.metodo() : this.tabla(h));
    this.cuerpo.scrollTop = 0;
  }

  private metodo(): HTMLElement {
    const lista = (t: string, cl: string, filas: ReadonlyArray<readonly string[]>) =>
      el('section', { class: cl }, el('h3', {}, t), el('dl', {}, ...filas.flatMap(([a, b]) => [el('dt', {}, a), el('dd', {}, b)])));
    return el('div', {},
      el('p', {}, 'El agua que ves es una visualización cinemática: sigue trayectorias prefijadas y toma su velocidad, densidad y remolino de las variables calculadas. No se resuelve el flujo en cada punto del espacio.'),
      el('div', { class: 'dos' }, lista('Cálculo físico', 'calc', CALCULADO_VS_VISUAL.calculado), lista('Representación visual', 'visu', CALCULADO_VS_VISUAL.visual)),
      el('h3', {}, 'Simplificaciones que conviene tener presentes'),
      el('ul', {}, ...CALCULADO_VS_VISUAL.limites.map((x) => el('li', {}, x))));
  }

  private tabla(e: Estado): HTMLElement {
    const ps = Object.values(PARAMETROS).filter((p) => p.estado === e) as Parametro[];
    const cuerpo = el('tbody');
    let grupo = '';
    for (const p of ps) {
      if (p.grupo !== grupo) {
        grupo = p.grupo;
        cuerpo.append(el('tr', { class: 'grupo' }, el('th', { colspan: '4', scope: 'colgroup' }, grupo)));
      }
      const f = FUENTES[p.fuente];
      cuerpo.append(el('tr', {},
        el('th', { scope: 'row' }, p.nombre),
        el('td', { class: 'cifra' }, mostrarValor(p)),
        el('td', {}, f.url ? el('a', { href: f.url, target: '_blank', rel: 'noopener noreferrer' }, `${f.organismo}: ${f.documento}`) : 'ESTIMADO (modelo ingenieril)'),
        el('td', {}, p.criterio)));
    }
    const intro = e === 'VERIFICADO'
      ? 'Valores leídos en la fuente citada el 22/12/2026. Cuando dos publicaciones no coinciden, el criterio dice cuál se adoptó.'
      : 'ESTIMADO (modelo ingenieril): no son datos oficiales. Son valores físicamente consistentes con grandes turbinas Kaplan de bajo salto, o ajustes propios sobre series publicadas.';
    return el('div', {}, el('p', {}, intro),
      el('div', { class: 'desborde' }, el('table', {}, el('thead', {}, el('tr', {}, ...['Parámetro', 'Valor', 'Fuente', 'Criterio'].map((t) => el('th', { scope: 'col' }, t)))), cuerpo)));
  }
}
