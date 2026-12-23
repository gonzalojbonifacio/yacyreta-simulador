/** Tablero sinóptico: esquema unifilar de las 20 unidades sobre la barra de 500 kV. */
import { NOMBRE_CAVITACION } from '../physics/cavitacion';
import { P_MAX } from '../physics/constantes';
import { nombreUnidad } from '../physics/planta';
import type { Planta } from '../physics/planta';
import { ETIQUETA_ESTADO } from '../physics/unidad';
import { el, num, poner } from './dom';

interface Celda {
  raiz: HTMLElement;
  inter: HTMLButtonElement;
  boton: HTMLButtonElement;
  mw: HTMLElement;
  barra: HTMLElement;
  cav: HTMLElement;
  clase: string;
}

export interface AccionesSinoptico {
  elegir(i: number): void;
  inspeccionar(i: number): void;
}

export class Sinoptico {
  readonly raiz: HTMLElement;
  private readonly planta: Planta;
  private readonly celdas: Celda[] = [];
  private readonly hz = el('b', { class: 'cifra' });
  private readonly mw = el('b', { class: 'cifra' });
  private readonly bal = el('span', { class: 'bal' });

  constructor(planta: Planta, a: AccionesSinoptico) {
    this.planta = planta;
    const cuerpo = el('div', { class: 'celdas' });
    planta.unidades.forEach((_, i) => {
      const inter = el('button', { type: 'button', class: 'inter', click: () => this.maniobrar(i) }, el('i'));
      const mw = el('span', { class: 'cifra mw' });
      const barra = el('i');
      const cav = el('i', { class: 'cav' });
      const boton = el('button', { type: 'button', class: 'uni', click: () => a.elegir(i), dblclick: () => a.inspeccionar(i) },
        el('span', { class: 'gen', 'aria-hidden': 'true' }, 'G'),
        el('b', {}, nombreUnidad(i)), mw, el('span', { class: 'carga' }, barra), cav);
      const raiz = el('div', { class: 'celda' }, inter, boton);
      cuerpo.append(raiz);
      this.celdas.push({ raiz, inter, boton, mw, barra, cav, clase: '' });
    });
    this.raiz = el('section', { class: 'sinop', 'aria-label': 'Sinóptico de la central' },
      el('div', { class: 'barra500' }, el('span', {}, 'Barra 500 kV'), this.hz, this.mw, this.bal),
      cuerpo,
    );
  }

  /** El interruptor arranca y sincroniza, o para. */
  private maniobrar(i: number): void {
    const p = this.planta;
    const u = p.unidades[i];
    if (u.interruptor || u.estado === 'VACIO' || u.estado === 'ARRANCANDO') p.parar(i);
    else {
      if (u.bloqueada && u.estado === 'DETENIDA') p.habilitar(i);
      p.arrancar(i);
    }
  }

  refrescar(sel: number): void {
    const p = this.planta;
    poner(this.hz, p.barraViva ? `${num(p.frecuencia, 2)} Hz` : 'sin tensión');
    poner(this.mw, `${num(p.pGenerada / 1e6)} MW`);
    const d = (p.pGenerada - p.pCarga) / 1e6;
    poner(this.bal, !p.barraViva ? 'apagón' : Math.abs(d) < 8 ? 'balance en cero' : d > 0 ? `sobran ${num(d)} MW` : `faltan ${num(-d)} MW`);
    this.raiz.classList.toggle('muerta', !p.barraViva);
    for (let i = 0; i < this.celdas.length; i++) {
      const c = this.celdas[i];
      const u = p.unidades[i];
      const fuera = u.bloqueada && u.estado === 'DETENIDA';
      const clase = `celda e-${u.estado}${u.interruptor ? ' cerrado' : ''}${i === sel ? ' sel' : ''}${fuera ? ' fuera' : ''}${u.interruptor && !u.regAuto ? ' man' : ''}`;
      if (clase !== c.clase) {
        c.clase = clase;
        c.raiz.className = clase;
        c.boton.setAttribute('aria-pressed', String(i === sel));
        const accion = u.interruptor || u.estado === 'VACIO' || u.estado === 'ARRANCANDO' ? 'Parar' : fuera ? 'Habilitar y arrancar' : 'Arrancar y sincronizar';
        c.inter.title = `${accion} ${nombreUnidad(i)}`;
        c.inter.setAttribute('aria-label', c.inter.title);
        c.inter.disabled = u.estado === 'DISPARO' || u.estado === 'PARANDO';
      }
      const est = fuera ? 'Fuera de servicio' : ETIQUETA_ESTADO[u.estado];
      poner(c.mw, u.interruptor ? num(u.pEl / 1e6) : u.estado === 'DETENIDA' ? '—' : `${num(u.rpm)} rpm`);
      c.barra.style.transform = `scaleX(${Math.min(1, Math.max(0, u.pEl / P_MAX)).toFixed(3)})`;
      const cv = `cav n${u.q > 1 ? u.nivel : 0}`;
      if (c.cav.className !== cv) c.cav.className = cv;
      const t = `${nombreUnidad(i)}: ${est}, ${num(u.pEl / 1e6)} MW, cavitación ${NOMBRE_CAVITACION[u.nivel].toLowerCase()}. Doble clic para ver el corte.`;
      if (c.boton.title !== t) c.boton.title = t;
    }
  }
}
