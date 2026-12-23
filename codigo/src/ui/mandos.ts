/** Panel izquierdo: río, demanda y mando de la unidad inspeccionada. */
import { val } from '../data/parametros';
import { BETA_MAX, BETA_MIN } from '../physics/kaplan';
import { PRESETS, nombreUnidad } from '../physics/planta';
import type { Planta, Preset } from '../physics/planta';
import { ETIQUETA_ESTADO } from '../physics/unidad';
import { deslizador, el, llave, num, poner, tecla } from './dom';

export class Mandos {
  readonly raiz: HTMLElement;
  private readonly planta: Planta;
  private sel = 0;

  private readonly caudal;
  private readonly salto;
  private readonly demanda;
  private readonly vertModo;
  private readonly vertAp;
  private readonly regModo;
  private readonly apertura;
  private readonly palasModo;
  private readonly beta;
  private readonly titulo = document.createTextNode('');
  private readonly estado = el('span', { class: 'estado' });
  private readonly bArrancar: HTMLButtonElement;
  private readonly bParar: HTMLButtonElement;
  private readonly bDisparo: HTMLButtonElement;
  private readonly bServicio: HTMLButtonElement;
  private readonly bloqueGrupo: HTMLElement;
  private readonly bloquePresets: HTMLElement;
  private readonly bloqueRed: HTMLElement;
  private readonly estatismo;
  private readonly secundaria;
  private readonly alivio;

  constructor(planta: Planta, alAplicar: (p: Preset) => void) {
    this.planta = planta;
    const p = planta;

    this.caudal = deslizador({
      etiqueta: 'Caudal del río', unidad: 'm³/s', min: 4000, max: 55000, paso: 100, exp: 1.9, color: 'var(--rio)',
      alMover: (v) => { p.rio.caudal = v; },
    });
    this.salto = deslizador({
      etiqueta: 'Salto bruto', unidad: 'm', min: 12, max: val('saltoMaximo'), dec: 1, color: 'var(--rio)',
      alMover: (v) => { p.rio.fijarSalto(v); },
    });
    this.demanda = deslizador({
      etiqueta: 'Demanda eléctrica', unidad: 'MW', min: 0, max: 3200, paso: 10,
      alMover: (v) => { p.demanda = v * 1e6; },
    });
    this.vertModo = llave('Vertederos', [['auto', 'Vertido automático'], ['manual', 'Manual']] as const, (m) => {
      p.rio.vertidoAuto = m === 'auto';
      p.rio.consignaVertido = p.rio.apPrincipal;
      p.rio.consigna = Math.min(p.rio.zEmbalse, val('cotaNormal'));
    });
    this.vertAp = deslizador({
      etiqueta: 'Compuertas de vertederos', unidad: '%', min: 0, max: 100, color: 'var(--rio)',
      alMover: (v) => { p.rio.vertidoAuto = false; p.rio.consignaVertido = v / 100; },
    });

    this.regModo = llave('Regulador de velocidad', [['auto', 'Auto 50 Hz'], ['manual', 'Manual']] as const, (m) =>
      p.fijarReguladorAuto(this.sel, m === 'auto'));
    this.apertura = deslizador({
      etiqueta: 'Apertura de álabes guía', unidad: '%', min: 0, max: 100, dec: 1,
      alMover: (v) => p.fijarApertura(this.sel, v / 100),
    });
    this.palasModo = llave('Conjugación de palas', [['auto', 'Auto-conjugadas'], ['manual', 'Manual']] as const, (m) =>
      p.fijarPalasAuto(this.sel, m === 'auto'));
    this.beta = deslizador({
      etiqueta: 'Ángulo de palas', unidad: '°', min: BETA_MIN, max: BETA_MAX, dec: 1,
      alMover: (v) => p.fijarBeta(this.sel, v),
    });

    this.bArrancar = tecla('Arrancar y sincronizar', () => p.arrancar(this.sel), 'principal');
    this.bParar = tecla('Parar', () => p.parar(this.sel));
    this.bDisparo = tecla('Disparo', () => p.disparar(this.sel), 'peligro');
    this.bServicio = tecla('Sacar de servicio', () => {
      if (p.unidades[this.sel].bloqueada) p.habilitar(this.sel);
      else p.sacarDeServicio(this.sel);
    });

    const enLinea = (f: (i: number) => void) => p.unidades.forEach((u, i) => u.interruptor && f(i));
    this.bloqueGrupo = el('section', { class: 'bloque' },
      el('h2', {}, 'Acciones de conjunto'),
      el('div', { class: 'fila' },
        tecla('Copiar consignas de esta unidad a todas las sincronizadas', () => {
          const o = p.unidades[this.sel];
          enLinea((i) => {
            if (i === this.sel) return;
            if (o.regAuto) p.fijarReguladorAuto(i, true);
            else p.fijarApertura(i, o.aManual);
            if (o.palasAuto) p.fijarPalasAuto(i, true);
            else p.fijarBeta(i, o.betaManual);
          });
        }),
        tecla('Todas a Auto', () => p.unidades.forEach((_, i) => { p.fijarReguladorAuto(i, true); p.fijarPalasAuto(i, true); })),
        tecla('Arrancar todas', () => p.unidades.forEach((u, i) => { if (!u.bloqueada) p.arrancar(i); })),
      ),
    );
    // Las teclas largas pueden partirse en dos renglones.
    this.bloqueGrupo.querySelectorAll<HTMLElement>('.tecla').forEach((b) => (b.style.whiteSpace = 'normal'));
    this.bloqueGrupo.hidden = p.unidades.length < 2;

    this.bloquePresets = el('section', { class: 'bloque' },
      el('h2', {}, 'Situaciones'),
      el('div', { class: 'fila' }, ...Object.values(PRESETS).map((x) => {
        const b = tecla(x.nombre, () => alAplicar(x));
        b.title = x.descripcion;
        return b;
      })),
    );
    this.estatismo = deslizador({
      etiqueta: 'Estatismo', unidad: '%', min: 3, max: 8, dec: 1,
      alMover: (v) => { p.reg.estatismo = v / 100; },
    });
    this.secundaria = llave('Regulación secundaria', [['si', 'Activa'], ['no', 'Inactiva']] as const, (v) => { p.reg.secundaria = v === 'si'; });
    this.alivio = llave('Alivio de carga', [['si', 'Activo'], ['no', 'Inactivo']] as const, (v) => { p.alivioActivo = v === 'si'; });
    this.bloqueRed = el('section', { class: 'bloque' },
      el('h2', {}, 'Regulación de la red'),
      this.estatismo.raiz,
      el('div', { class: 'opcion', title: 'Devuelve la frecuencia a 50 Hz después de un desvío' }, el('span', { class: 'rotulo' }, 'Regulación secundaria'), this.secundaria.raiz),
      el('div', { class: 'opcion', title: 'Desconecta demanda si la frecuencia cae demasiado, para evitar el apagón' }, el('span', { class: 'rotulo' }, 'Alivio de carga'), this.alivio.raiz),
    );

    this.raiz = el('aside', { class: 'panel mandos', 'aria-label': 'Mandos' },
      this.bloquePresets,
      el('section', { class: 'bloque', 'data-guia': 'rio' },
        el('h2', {}, 'Río y demanda'),
        this.demanda.raiz, this.caudal.raiz, this.salto.raiz,
        el('div', { class: 'fila' }, this.vertModo.raiz),
        this.vertAp.raiz,
      ),
      el('section', { class: 'bloque', 'data-guia': 'unidad' },
        el('h2', {}, this.titulo, this.estado),
        el('div', { class: 'fila' }, this.bArrancar, this.bParar),
        el('div', { class: 'fila' }, this.bDisparo, this.bServicio),
        el('div', { class: 'fila', style: 'margin-top:12px' }, this.regModo.raiz),
        this.apertura.raiz,
        el('div', { class: 'fila', style: 'margin-top:12px' }, this.palasModo.raiz),
        this.beta.raiz,
      ),
      this.bloqueGrupo,
      this.bloqueRed,
    );
  }

  /** Resalta los controles que propone el modo "Cómo funciona". */
  resaltar(clave: string | null): void {
    const mapa: Record<string, HTMLElement> = {
      caudal: this.caudal.raiz, salto: this.salto.raiz, demanda: this.demanda.raiz, vertedero: this.vertAp.raiz,
      apertura: this.apertura.raiz, beta: this.beta.raiz, disparo: this.bDisparo,
    };
    for (const [k, n] of Object.entries(mapa)) n.classList.toggle('resaltado', k === clave);
    // En pantallas chicas los mandos quedan debajo de la vista: no se mueve la página.
    if (clave && mapa[clave] && !matchMedia('(max-width: 900px)').matches) mapa[clave].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  /** En una misión, el río, el salto y la demanda los fija el guion. */
  enMision(si: boolean, vertidoManual = false): void {
    this.bloquePresets.hidden = this.bloqueRed.hidden = si;
    for (const d of [this.caudal, this.salto, this.demanda]) d.habilitar(!si);
    this.vertModo.raiz.hidden = si && vertidoManual;
    if (si) this.raiz.scrollTop = 0;
  }

  refrescar(sel: number): void {
    this.sel = sel;
    const p = this.planta;
    const u = p.unidades[sel];
    const r = p.rio;
    this.caudal.fijar(r.caudal);
    this.salto.fijar(r.saltoBruto);
    this.demanda.fijar(p.demanda / 1e6);
    this.estatismo.fijar(p.reg.estatismo * 100);
    this.secundaria.fijar(p.reg.secundaria ? 'si' : 'no');
    this.alivio.fijar(p.alivioActivo ? 'si' : 'no');
    this.vertModo.fijar(r.vertidoAuto ? 'auto' : 'manual');
    const ap = r.vertidoAuto ? (r.apPrincipal * 18 + r.apAnaCua * 16) / 34 : r.consignaVertido;
    this.vertAp.fijar(ap * 100);
    this.caudal.nota(
      r.deficit > 50
        ? `Se turbinan ${num(r.deficit)} m³/s más de lo que entra: el embalse baja ${num(-r.dzRealPorHora * 100, 1)} cm por hora${r.racion < 0.999 ? ' y la toma ya limita el caudal' : ''}.`
        : '',
    );

    poner(this.titulo, `Unidad ${nombreUnidad(sel)}`);
    poner(this.estado, u.bloqueada && u.estado === 'DETENIDA' ? 'Fuera de servicio' : ETIQUETA_ESTADO[u.estado]);
    this.estado.className = `estado e-${u.estado}`;
    this.regModo.fijar(u.regAuto ? 'auto' : 'manual');
    this.palasModo.fijar(u.palasAuto ? 'auto' : 'manual');
    this.apertura.fijar(u.a * 100);
    this.apertura.testigo(u.regAuto ? null : u.aManual * 100);
    this.beta.fijar(u.beta);
    this.beta.testigo(u.q > 1 ? u.betaOpt : null);
    this.beta.nota(!u.palasAuto && u.q > 1 ? `Óptimo ${num(u.betaOpt, 1)}°; desacople ${num(u.deltaBeta, 1)}°.` : '');
    const parada = u.estado === 'DETENIDA' || u.estado === 'PARANDO';
    this.bArrancar.disabled = u.bloqueada || u.interruptor || u.quiereSincronizar;
    this.bParar.disabled = parada || u.estado === 'DISPARO';
    this.bDisparo.disabled = parada || u.estado === 'DISPARO';
    poner(this.bServicio, u.bloqueada ? 'Habilitar' : 'Sacar de servicio');
    this.bServicio.disabled = u.bloqueada && u.estado !== 'DETENIDA';
    this.apertura.habilitar(!u.bloqueada);
  }
}
