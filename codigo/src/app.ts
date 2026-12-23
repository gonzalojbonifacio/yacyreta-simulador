/** Aplicación: une física, escena e interfaz. */
import { val } from './data/parametros';
import { SesionMision } from './modes/misiones';
import type { Mision } from './modes/misiones';
import { PRESETS, Planta } from './physics/planta';
import type { Preset } from './physics/planta';
import { DT, Reloj } from './physics/reloj';
import { Mundo } from './scene/mundo';
import { Barra } from './ui/barra';
import type { Modo } from './ui/barra';
import { Dialogos } from './ui/dialogos';
import { el, num, poner } from './ui/dom';
import { PanelGuia } from './ui/guia';
import { Instrumentos } from './ui/instrumentos';
import { Mandos } from './ui/mandos';
import { PanelMisiones } from './ui/misiones';
import { Navegador } from './ui/navegador';
import { Sinoptico } from './ui/sinoptico';

export class App {
  readonly planta = new Planta();
  readonly mundo: Mundo;
  readonly reloj = new Reloj();
  seleccion = 4;
  fps = 60;

  private readonly raiz: HTMLElement;
  private readonly barra: Barra;
  private readonly mandos: Mandos;
  private readonly instr: Instrumentos;
  private readonly sinop: Sinoptico;
  private readonly nav: Navegador;
  private readonly dialogos = new Dialogos();
  private readonly guia: PanelGuia;
  private readonly misiones: PanelMisiones;
  private sesion: SesionMision | null = null;
  /** Rendimiento del dibujo en pantalla: solo con ?ritmo en la dirección. */
  private readonly conRitmo = new URLSearchParams(location.search).has('ritmo');
  private readonly lienzo = el('canvas', { id: 'lienzo', 'aria-label': 'Vista 3D de la central. Arrastrá para girar, usá la rueda para acercar y hacé clic en un generador para elegirlo.' });
  private readonly ritmo = el('div', { class: 'sobre ritmo' });
  private readonly vista: HTMLElement;
  private previo = 0;
  private tUI = 0;
  private tFps = 0;
  private nFps = 0;

  constructor(raiz: HTMLElement) {
    this.raiz = raiz;
    this.planta.aplicarPreset(PRESETS.normal);
    this.mandos = new Mandos(this.planta, (p) => this.aplicar(p));
    this.instr = new Instrumentos(this.planta);
    this.sinop = new Sinoptico(this.planta, {
      elegir: (i) => this.elegir(i),
      inspeccionar: (i) => { this.elegir(i); this.mundo.recorrido.irA(2); },
    });
    this.barra = new Barra({
      modo: (m) => this.cambiarModo(m),
      velocidad: (v) => { this.reloj.velocidad = v; },
      calidad: (n) => this.mundo.motor.aplicarCalidad(n),
      resolucion: (f) => {
        this.mundo.motor.ajusteResolucion = f;
        this.redimensionar();
      },
      fuentes: () => this.dialogos.abrir('VERIFICADO'),
      paneles: () => this.alternarPaneles(),
    });
    this.mundo = new Mundo(this.lienzo, this.planta.unidades.length);
    this.nav = new Navegador(this.mundo.recorrido, () => undefined);
    this.guia = new PanelGuia(this.mundo.recorrido, (k) => this.mandos.resaltar(k), () => this.cambiarModo('libre'));
    this.misiones = new PanelMisiones({ empezar: (m) => this.empezarMision(m), salir: () => this.cambiarModo('libre') });
    this.vista = el('main', { class: 'vista' },
      this.lienzo,
      this.ritmo,
      el('button', { type: 'button', class: 'sobre origen', title: 'Ver el detalle de qué se calcula y qué se representa', click: () => this.dialogos.abrir('metodo') },
        el('span', {}, el('b', {}, 'Calculado'), 'potencia, η, rpm, Hz, niveles, σ'),
        el('span', {}, el('b', {}, 'Visual'), 'partículas, burbujas, espuma, paisaje')),
      this.guia.rotulos, this.guia.ficha, this.misiones.tablero,
      this.nav.raiz,
    );
    raiz.append(this.barra.raiz, this.mandos.raiz, this.vista, this.instr.raiz, this.sinop.raiz, this.dialogos.raiz, this.misiones.ficha);
    // En pantallas táctiles se arranca con menos carga gráfica.
    if (matchMedia('(max-width: 900px)').matches) {
      this.barra.cal.fijar('baja');
      this.mundo.motor.aplicarCalidad('baja');
    }
    this.mundo.recorrido.ubicar(0, this.seleccion);
    this.conectarCamara();
    this.conectarTeclado();
    new ResizeObserver(() => this.redimensionar()).observe(this.vista);
    this.redimensionar();
    requestAnimationFrame(this.cuadro);
  }

  elegir(i: number): void {
    this.seleccion = i;
    this.mundo.recorrido.elegirUnidad(i);
  }

  /** Lleva la central a una situación conocida, con la regulación en sus valores de partida. */
  private aplicar(p: Preset): void {
    this.regulacionDePartida();
    this.planta.aplicarPreset(p);
    this.instr.historial.reiniciar();
  }

  private regulacionDePartida(): void {
    this.planta.reg.estatismo = val('estatismo');
    this.planta.reg.secundaria = true;
    this.planta.alivioActivo = true;
  }

  private cambiarModo(m: Modo): void {
    const enMision = this.sesion !== null;
    this.sesion = null;
    this.mandos.enMision(false);
    this.guia.salir();
    this.misiones.salir();
    if (enMision) this.aplicar(PRESETS.normal);
    this.barra.modo.fijar(m);
    this.raiz.classList.toggle('en-guia', m === 'guia');
    if (m === 'misiones') this.misiones.elegir();
    if (m === 'guia') this.guia.ir(0);
    this.redimensionar();
  }

  private empezarMision(m: Mision): void {
    this.regulacionDePartida();
    this.sesion = new SesionMision(m, this.planta);
    this.instr.historial.reiniciar();
    this.reloj.velocidad = 1;
    this.barra.vel.fijar('1');
    this.mandos.enMision(true, m.vertidoManual);
    this.misiones.iniciar(this.sesion);
  }

  private redimensionar(): void {
    const w = this.vista.clientWidth;
    const h = this.vista.clientHeight;
    // En pantallas chicas la ficha de la guía ocupa la mitad de abajo: la escena se corre hacia arriba.
    const cam = this.mundo.motor.camara;
    if (this.guia.activa && matchMedia('(max-width: 900px)').matches) cam.setViewOffset(w, h, 0, h * 0.24, w, h);
    else cam.clearViewOffset();
    this.mundo.motor.dimensionar(w, h);
  }

  private alternarPaneles(): void {
    const c = this.raiz.classList;
    const ocultar = !c.contains('sin-mandos');
    c.toggle('sin-mandos', ocultar);
    c.toggle('sin-instr', ocultar);
  }

  /** Unidad bajo el cursor; solo tiene sentido con la nave a la vista. */
  private apuntar(e: PointerEvent): number {
    const r = this.mundo.recorrido;
    if (r.t < 0.8 || r.t > 2.2) return -1;
    const b = this.lienzo.getBoundingClientRect();
    return this.mundo.sala.elegir(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2, this.mundo.motor.camara, r.xCorte);
  }

  private conectarCamara(): void {
    const c = this.lienzo;
    const r = this.mundo.recorrido;
    let id = -1;
    let x = 0;
    let y = 0;
    let recorrido = 0;
    c.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      x = e.clientX;
      y = e.clientY;
      recorrido = 0;
      c.setPointerCapture(id);
    });
    c.addEventListener('pointermove', (e) => {
      if (id === -1) {
        const i = this.apuntar(e);
        this.mundo.sala.senalada = i;
        c.style.cursor = i >= 0 ? 'pointer' : '';
        return;
      }
      if (e.pointerId !== id) return;
      recorrido += Math.abs(e.clientX - x) + Math.abs(e.clientY - y);
      r.orbitar((e.clientX - x) * 0.006, (e.clientY - y) * 0.005);
      x = e.clientX;
      y = e.clientY;
    });
    const soltar = () => { id = -1; };
    c.addEventListener('pointerup', (e) => {
      soltar();
      if (recorrido > 5) return;
      const i = this.apuntar(e);
      if (i < 0) return;
      // Primer clic: elige. Segundo clic sobre la misma unidad: entra al corte.
      if (i === this.seleccion && r.t < 1.5) r.irA(2);
      else this.elegir(i);
    });
    c.addEventListener('pointercancel', soltar);
    c.addEventListener('pointerleave', () => { this.mundo.sala.senalada = -1; });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      r.zoom(Math.exp(e.deltaY * 0.0011));
    }, { passive: false });
  }

  private conectarTeclado(): void {
    window.addEventListener('keydown', (e) => {
      const n = e.target as HTMLElement;
      if (e.ctrlKey || e.metaKey || e.altKey || n.closest('input, select, dialog')) return;
      const r = this.mundo.recorrido;
      if (e.key >= '1' && e.key <= '4') r.irA(Number(e.key) - 1);
      else if (e.key === 'ArrowLeft') this.elegir(Math.max(0, this.seleccion - 1));
      else if (e.key === 'ArrowRight') this.elegir(Math.min(this.planta.unidades.length - 1, this.seleccion + 1));
      else if (e.key === '0') r.centrar();
      else return;
      e.preventDefault();
    });
  }

  private readonly pasoFisico = (dt: number): void => {
    if (this.sesion?.terminada) return;
    this.sesion?.paso(dt);
    this.planta.paso(dt);
    this.instr.historial.muestrear(this.planta);
  };

  private readonly cuadro = (t: number): void => {
    requestAnimationFrame(this.cuadro);
    const dt = Math.min(0.25, (t - this.previo) / 1000 || 0);
    this.previo = t;
    const pasos = this.misiones.abierta ? 0 : this.reloj.avanzar(dt, this.pasoFisico);
    if (this.sesion?.terminada) {
      const s = this.sesion;
      this.sesion = null;
      this.misiones.evaluar(s);
    }
    this.mundo.actualizar(this.planta, this.seleccion, dt, pasos * DT);
    this.guia.proyectar(this.vista.clientWidth, this.vista.clientHeight);
    this.instr.animar(dt);
    this.tFps += dt;
    this.nFps++;
    if (this.tFps >= 1) {
      this.fps = this.nFps / this.tFps;
      this.tFps = this.nFps = 0;
      const i = this.mundo.motor.renderer.info.render;
      if (this.conRitmo) poner(this.ritmo, `${num(this.fps)} FPS, ${num(i.calls)} llamadas, ${num(i.triangles / 1000)} mil triángulos`);
    }
    this.tUI += dt;
    if (this.tUI > 0.1) {
      this.tUI = 0;
      this.mandos.refrescar(this.seleccion);
      this.instr.refrescar(this.seleccion);
      this.sinop.refrescar(this.seleccion);
      this.nav.refrescar();
      this.misiones.refrescar();
    }
  };
}
