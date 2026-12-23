/** Modo "Cómo funciona": ficha paso a paso y rótulos anclados a las piezas del mundo 3D. */
import * as THREE from 'three';
import { GUIA } from '../modes/guia';
import type { ClaveMando } from '../modes/guia';
import type { Recorrido } from '../scene/recorrido';
import { el, poner, tecla } from './dom';

export class PanelGuia {
  readonly ficha: HTMLElement;
  readonly rotulos = el('div', { class: 'rotulos', 'aria-hidden': 'true' });
  paso = -1;

  private readonly rec: Recorrido;
  private readonly resaltar: (k: ClaveMando | null) => void;
  private readonly cuenta = el('small');
  private readonly titulo = el('h2', { class: 'titulo' });
  private readonly texto = el('p');
  private readonly proba = el('p', { class: 'aviso suave' });
  private readonly bAntes: HTMLButtonElement;
  private readonly bSigue: HTMLButtonElement;
  private marcas: HTMLElement[] = [];
  private readonly v = new THREE.Vector3();

  constructor(rec: Recorrido, resaltar: (k: ClaveMando | null) => void, salir: () => void) {
    this.rec = rec;
    this.resaltar = resaltar;
    this.bAntes = tecla('Anterior', () => this.ir(this.paso - 1));
    this.bSigue = tecla('Siguiente', () => (this.paso === GUIA.length - 1 ? salir() : this.ir(this.paso + 1)), 'principal');
    this.ficha = el('section', { class: 'sobre guia', 'aria-label': 'Cómo funciona', 'aria-live': 'polite', hidden: true },
      this.cuenta, this.titulo, this.texto, this.proba,
      el('div', { class: 'fila' }, this.bAntes, this.bSigue));
    this.rotulos.hidden = true;
  }

  get activa(): boolean {
    return this.paso >= 0;
  }

  ir(i: number): void {
    const p = GUIA[i];
    if (!p) return;
    this.paso = i;
    poner(this.cuenta, `Paso ${i + 1} de ${GUIA.length}`);
    poner(this.titulo, p.titulo);
    poner(this.texto, p.texto);
    poner(this.proba, p.proba);
    this.bAntes.disabled = i === 0;
    poner(this.bSigue, i === GUIA.length - 1 ? 'Terminar' : 'Siguiente');
    this.marcas = p.marcadores.map((m) => el('span', { class: 'marca3d fuera' }, m.texto));
    this.rotulos.replaceChildren(...this.marcas);
    this.ficha.hidden = this.rotulos.hidden = false;
    this.rec.irA(p.t);
    if (p.foco) this.rec.enfocar(p.foco);
    this.resaltar(p.mando);
  }

  salir(): void {
    if (!this.activa) return;
    this.paso = -1;
    this.ficha.hidden = this.rotulos.hidden = true;
    this.resaltar(null);
    this.rec.enfocar(null);
  }

  /** Proyecta los marcadores en pantalla; se ocultan mientras la cámara viaja o si quedan fuera de cuadro. */
  proyectar(ancho: number, alto: number): void {
    if (!this.activa) return;
    const p = GUIA[this.paso];
    const llego = Math.abs(this.rec.t - p.t) < 0.12;
    this.marcas.forEach((n, i) => {
      const [x, y, z] = p.marcadores[i].pos;
      const v = this.v.set(x + (p.relativo ? this.rec.xs : 0), y, z).project(this.rec.camara);
      const visible = llego && v.z < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.95;
      n.classList.toggle('fuera', !visible);
      if (visible) n.style.transform = `translate(${(((v.x + 1) / 2) * ancho).toFixed(1)}px, ${(((1 - v.y) / 2) * alto).toFixed(1)}px)`;
    });
  }
}
