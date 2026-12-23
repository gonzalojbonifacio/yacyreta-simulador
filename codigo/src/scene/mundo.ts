/** Arma el mundo 3D y lo sincroniza con el estado calculado por la planta. */
import * as THREE from 'three';
import { val } from '../data/parametros';
import { Q_N } from '../physics/constantes';
import type { Planta } from '../physics/planta';
import { aY } from './perfil';
import { Agua } from './agua';
import { crearMateriales } from './materiales';
import type { Materiales } from './materiales';
import { FlujoUnidad } from './flujo';
import { Motor3D } from './motor';
import type { Calidad } from './motor';
import { Paisaje } from './paisaje';
import { UNIF_CORTE, UNIF_CORTE_EXT, fijarPantalla } from './particulas';
import { Recorrido } from './recorrido';
import { Represa } from './represa';
import { Sala } from './sala';
import { UnidadDetalle } from './unidadDetalle';

const mez = (a: number, b: number, t: number): number => a + (b - a) * t;
const lim = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const CAP_P = val('capVertPrincipal');
const CAP_A = val('capVertAnaCua');

export class Mundo {
  readonly motor: Motor3D;
  readonly recorrido: Recorrido;
  readonly mat: Materiales;
  readonly detalle: UnidadDetalle;
  readonly flujo = new FlujoUnidad();
  readonly sala: Sala;
  readonly paisaje: Paisaje;
  readonly represa: Represa;
  readonly agua: Agua;
  private readonly exterior = new THREE.Group();
  private readonly qRel: Float32Array;

  constructor(lienzo: HTMLCanvasElement, nUnidades: number) {
    this.motor = new Motor3D(lienzo);
    this.recorrido = new Recorrido(this.motor.camara);
    this.qRel = new Float32Array(nUnidades);
    this.mat = crearMateriales();
    this.detalle = new UnidadDetalle(this.mat);
    this.sala = new Sala(this.mat);
    this.agua = new Agua(this.motor.escena.fog as THREE.Fog);
    this.paisaje = new Paisaje(this.mat);
    this.represa = new Represa(this.mat);
    this.exterior.add(this.paisaje.grupo, this.represa.grupo, this.agua.grupo);
    this.motor.escena.add(this.exterior, this.sala.grupo, this.detalle.maquina, this.detalle.pasaje, this.detalle.corte, this.flujo.grupo);
    this.motor.alCambiarCalidad = (c) => this.fijarCalidad(c);
    this.fijarCalidad(this.motor.calidad);
  }

  private fijarCalidad(c: Calidad): void {
    this.flujo.fijarPresupuesto(c.particulas);
    this.paisaje.fijarCalidad(c.finura, c.arboles);
  }

  /** `dtVis` es el tiempo simulado transcurrido, para que el agua respete la velocidad elegida. */
  actualizar(planta: Planta, sel: number, dt: number, dtVis: number): void {
    const r = this.recorrido;
    r.actualizar(dt);
    const u = planta.unidades[sel];
    const rio = planta.rio;
    const yE = aY(rio.zEmbalse);
    const yR = aY(rio.zRestitucion);
    const cam = this.motor.camara;
    fijarPantalla(this.motor.renderer.domElement.height, cam.aspect, (cam.fov * Math.PI) / 180);

    const d = this.detalle;
    const t = r.t;
    const dentro = r.seccion > 0;
    // El agua exterior se corta en el plano; las partículas acompañan a la máquina, que sobresale.
    UNIF_CORTE_EXT.value = r.xCorte;
    UNIF_CORTE.value = r.xCorte + 14;
    d.maquina.visible = d.pasaje.visible = d.corte.visible = this.flujo.grupo.visible = dentro;
    if (dentro) {
      d.maquina.position.x = d.pasaje.position.x = this.flujo.grupo.position.x = r.xs;
      d.corte.position.x = r.xCorte;
      d.actualizar(u.theta, u.a, u.beta, yE, yR);
      this.flujo.actualizar(u, yE, yR, dtVis, lim(t - 2));
    }

    // El interior de la nave no se ve desde lejos y el paisaje no se ve desde la turbina.
    this.sala.interior.visible = t > 0.45;
    if (this.sala.interior.visible) this.sala.actualizar(planta, sel, r.xs, dt);
    this.exterior.visible = t < 2.72;
    if (this.exterior.visible) {
      for (let i = 0; i < this.qRel.length; i++) this.qRel[i] = Math.min(1, planta.unidades[i].q / Q_N);
      this.agua.actualizar(
        yE, yR, Math.min(1, (rio.qPrincipal / CAP_P) * 1.6), Math.min(1, (rio.qAnaCua / CAP_A) * 1.6), this.qRel, planta.qTurbinado + rio.qVertido, dtVis,
      );
      this.represa.actualizar(rio.apPrincipal, rio.apAnaCua, rio.qPrincipal, rio.qAnaCua, yR, dtVis, this.motor.calidad.particulas);
    }

    const radio = t < 1 ? mez(700, 70, lim(t * 1.05)) : t < 2 ? mez(70, 62, t - 1) : mez(62, 16, t - 2);
    this.motor.enfocarSol(r.objetivo, radio, 2.1 * lim((t - 1) * 1.4));
    this.motor.dibujar();
  }
}