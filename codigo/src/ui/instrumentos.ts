/** Panel derecho: frecuencímetro, totales de central, unidad inspeccionada y registros. */
import { NOMBRE_CAVITACION, UMBRAL_CRITICO, UMBRAL_INCIPIENTE, UMBRAL_MODERADO } from '../physics/cavitacion';
import { nombreUnidad } from '../physics/planta';
import type { Planta } from '../physics/planta';
import { Q_N } from '../physics/constantes';
import { val } from '../data/parametros';
import { el, lectura, num, poner, tecla } from './dom';
import { CurvaRendimiento, Lenguetas, Registro, TINTA } from './graficos';
import { Historial, N_M } from './historial';
import { reloj } from './misiones';

export class Instrumentos {
  readonly raiz: HTMLElement;
  readonly historial: Historial;
  private readonly planta: Planta;
  private readonly leng = new Lenguetas();
  private readonly hz = document.createTextNode('');
  private readonly hzN = el('b', { class: 'cifra hz' }, this.hz, el('i', {}, 'Hz'));
  private readonly dfdt = el('span', { class: 'rotulo' });
  private readonly aviso = el('p', { class: 'aviso', hidden: true });

  private readonly c = {
    p: lectura('Generada', 'MW'), d: lectura('Demanda', 'MW'), e: lectura('Rend. medio', '%'),
    q: lectura('Turbinado', 'm³/s'), v: lectura('Vertido', 'm³/s'), h: lectura('Salto bruto', 'm'),
    z: lectura('Embalse', 'msnm'), y: lectura('Restitución', 'msnm'), n: lectura('En línea'),
  };
  private readonly u = {
    p: lectura('Potencia', 'MW'), e: lectura('Rendimiento', '%'), n: lectura('Velocidad', 'rpm'),
    q: lectura('Caudal', 'm³/s'), h: lectura('Salto neto', 'm'), f: lectura('Frecuencia', 'Hz'),
  };
  private readonly eventos = el('ol', { class: 'eventos' });
  private nEventos = -1;
  private readonly tituloU = document.createTextNode('');
  private readonly cavNivel = el('b');
  private readonly cavMargen = el('span', { class: 'cifra' });
  private readonly cavAguja = el('i', { class: 'aguja' });
  private readonly parcial = el('p', { class: 'aviso suave', hidden: true });

  private readonly gPot = new Registro({
    titulo: 'Potencia generada y demanda (MW)', unidad: 'MW', dec: 0, alto: 104, minRango: 60, tope: [0, 3600],
    series: [
      { nombre: 'Demanda', color: TINTA.dem, datos: (h) => h.dem, punteada: true },
      { nombre: 'Generada', color: TINTA.gen, datos: (h) => h.gen },
    ],
  });
  private readonly gFrec = new Registro({
    titulo: 'Frecuencia de red (Hz)', unidad: 'Hz', dec: 2, alto: 88, minRango: 0.7, centro: 50, banda: [49.8, 50.2], tope: [0, 60],
    series: [{ nombre: 'Frecuencia', color: TINTA.frec, datos: (h) => h.frec }],
  });
  private readonly gEta = new Registro({
    titulo: 'Rendimiento de la unidad (%)', unidad: '%', dec: 1, alto: 72, minRango: 12, tope: [0, 100],
    series: [{ nombre: 'η', color: TINTA.eta, datos: (h) => h.eta, desfase: (_, s) => s * N_M }],
  });
  private readonly gCurva = new CurvaRendimiento();

  constructor(planta: Planta) {
    this.planta = planta;
    this.historial = new Historial(planta.unidades.length);
    const zona = (a: number, b: number, cl: string) => el('i', { class: cl, style: `left:${pc(a)}%;width:${pc(b) - pc(a)}%` });
    this.raiz = el('aside', { class: 'panel instr', 'aria-label': 'Instrumentos' },
      el('section', { class: 'bloque' },
        el('h2', {}, 'Frecuencia de red', this.dfdt),
        el('div', { class: 'frecuencimetro' }, this.leng.l.cv, this.hzN),
        this.aviso),
      el('section', { class: 'bloque' },
        el('h2', {}, 'Central'),
        el('div', { class: 'lecturas' }, ...Object.values(this.c).map((l) => l.raiz))),
      el('section', { class: 'bloque' },
        el('h2', {}, this.tituloU),
        el('div', { class: 'lecturas' }, ...Object.values(this.u).map((l) => l.raiz)),
        el('div', { class: 'cavit' },
          el('div', { class: 'fila entre' }, el('span', { class: 'rotulo' }, 'Riesgo de cavitación ', this.cavNivel), this.cavMargen),
          el('div', { class: 'escala', role: 'presentation' },
            zona(0.6, UMBRAL_CRITICO, 'z3'), zona(UMBRAL_CRITICO, UMBRAL_MODERADO, 'z2'), zona(UMBRAL_MODERADO, UMBRAL_INCIPIENTE, 'z1'), zona(UMBRAL_INCIPIENTE, 2, 'z0'),
            this.cavAguja)),
        this.parcial),
      el('section', { class: 'bloque' }, el('h2', {}, 'Eventos'), this.eventos),
      el('section', { class: 'bloque' },
        el('h2', {}, 'Registros', tecla('Descargar CSV', () => this.descargar(), 'plana')),
        this.gPot.raiz, this.gFrec.raiz, this.gCurva.raiz, this.gEta.raiz),
    );
  }

  private sel = 0;
  private descargar(): void {
    const url = URL.createObjectURL(new Blob(['\ufeff', this.historial.csv(this.sel)], { type: 'text/csv' }));
    el('a', { href: url, download: `yacyreta-${nombreUnidad(this.sel)}.csv` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  /** Animación del frecuencímetro: se dibuja en cada cuadro porque es liviana. */
  animar(dt: number): void {
    this.leng.dibujar(this.planta.frecuencia, dt);
  }

  refrescar(sel: number): void {
    this.sel = sel;
    const p = this.planta;
    const r = p.rio;
    const f = p.frecuencia;
    poner(this.hz, num(f, 2));
    const df = Math.abs(f - 50);
    this.hzN.className = `cifra hz ${df < 0.2 ? 'c0' : df < 0.6 ? 'c2' : 'c3'}`;
    poner(this.dfdt, p.barraViva ? `${p.dfdt >= 0 ? '+' : '−'}${num(Math.abs(p.dfdt), 2)} Hz/s` : 'barra sin tensión');
    this.aviso.hidden = p.corte < 0.003;
    if (p.corte >= 0.003) poner(this.aviso, p.barraViva
      ? `Alivio de carga activo: ${num((p.corte * p.demanda) / 1e6)} MW sin servicio.`
      : 'Barra sin tensión. Arrancá y sincronizá una unidad para reponer el servicio.');

    this.c.p.fijar(num(p.pGenerada / 1e6));
    this.c.d.fijar(num(p.demanda / 1e6));
    this.c.q.fijar(num(p.qTurbinado));
    this.c.v.fijar(num(r.qVertido + r.qDesborde));
    this.c.z.fijar(num(r.zEmbalse, 1));
    this.c.y.fijar(num(r.zRestitucion, 1));
    this.c.h.fijar(num(r.saltoBruto, 1));
    this.c.n.fijar(`${p.nEnLinea} de ${p.unidades.length}`);
    this.c.e.fijar(num(p.etaMedia * 100, 1));

    if (p.nEventos !== this.nEventos) {
      this.nEventos = p.nEventos;
      this.eventos.replaceChildren(...p.eventos.slice(-6).reverse().map((e) =>
        el('li', { class: `s-${e.sev}` }, el('span', { class: 'cifra' }, reloj(e.t)), e.texto)));
    }

    const u = p.unidades[sel];
    poner(this.tituloU, `Unidad ${nombreUnidad(sel)}`);
    this.u.p.fijar(num(u.pEl / 1e6, 1), u.pEl > val('potenciaMaxima') * 1.02 ? 'c3' : '');
    this.u.e.fijar(num(u.eta * 100, 1));
    this.u.n.fijar(num(u.rpm, 1));
    this.u.f.fijar(num(u.frecuencia, 2));
    this.u.q.fijar(num(u.q));
    this.u.h.fijar(num(u.h, 2));
    poner(this.cavNivel, NOMBRE_CAVITACION[u.nivel]);
    this.cavNivel.className = `c${u.nivel}`;
    poner(this.cavMargen, u.margen > 9 ? 'sin caudal' : `σ/σ crít = ${num(u.margen, 2)}`);
    this.cavAguja.style.left = `${pc(u.margen)}%`;
    const bajo = u.interruptor && u.q < val('caudalMinimo') && u.q > 1;
    const sobre = u.interruptor && u.q > Q_N * 1.06;
    this.parcial.hidden = !bajo && !sobre;
    if (bajo) poner(this.parcial, `Debajo del caudal mínimo por turbina que publica la EBY (${num(val('caudalMinimo'))} m³/s).`);
    if (sobre) poner(this.parcial, 'Sobrecarga: caudal por encima del máximo de diseño.');

    this.gPot.dibujar(this.historial, sel);
    this.gFrec.dibujar(this.historial, sel);
    this.gEta.dibujar(this.historial, sel);
    this.gCurva.dibujar(u, r.saltoBruto, this.historial, sel);
  }
}

/** Posición porcentual del margen de Thoma en la escala 0,6–2. */
const pc = (m: number): number => Math.min(100, Math.max(0, ((m - 0.6) / 1.4) * 100));
