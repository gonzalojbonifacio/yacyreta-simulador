/**
 * Recorrido continuo de cámara: un parámetro t ∈ [0, 3] enlaza las cuatro escalas en un mismo
 * mundo. 0 = vista aérea, 1 = sala de máquinas, 2 = corte de la unidad, 3 = interior de la turbina.
 */
import * as THREE from 'three';
import { PASO } from './perfil';
import { PLANO_CIVIL, PLANO_MAQUINA } from './materiales';
import { altura } from './terreno';

export const ESTACIONES = ['Paraná y represa', 'Sala de máquinas', 'Corte de la unidad', 'Turbina Kaplan'] as const;
export const xUnidad = (i: number): number => (i - 9.5) * PASO;

interface Clave {
  t: number;
  /** Posición: x = p[0] + kp·x_unidad. */
  p: [number, number, number];
  kp: number;
  /** Punto mirado: x = m[0] + km·x_unidad. */
  m: [number, number, number];
  km: number;
  fov: number;
}

const CLAVES: Clave[] = [
  { t: 0, p: [450, 205, 540], kp: 0, m: [-350, 12, -60], km: 0, fov: 42 },
  { t: 0.42, p: [790, 165, 390], kp: 0, m: [170, 5, 0], km: 0, fov: 42 },
  { t: 0.7, p: [585, 54, 84], kp: 0, m: [380, 18, 0], km: 0, fov: 46 },
  { t: 0.86, p: [428, 20.5, 1], kp: 0, m: [330, 14, 0], km: 0, fov: 54 },
  { t: 1, p: [35, 20.4, 7.6], kp: 1, m: [-3, 9.6, -1.4], km: 1, fov: 56 },
  { t: 1.5, p: [74, 13, 8], kp: 1, m: [0, 1, 1], km: 1, fov: 47 },
  { t: 2, p: [106, 4, 12], kp: 1, m: [0, -2.5, 2.5], km: 1, fov: 42 },
  { t: 2.5, p: [44, -4, 9], kp: 1, m: [0, -7.5, 1], km: 1, fov: 43 },
  { t: 3, p: [17.2, -11.6, 8.2], kp: 1, m: [0, -10.4, 0], km: 1, fov: 47 },
];

const limitar = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const suave = (t: number): number => {
  const x = limitar(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Media armónica de pendientes vecinas; nula si cambia el signo. */
const pendiente = (a: number, b: number): number => (a * b <= 0 ? 0 : (2 * a * b) / (a + b));

/** Foco opcional: el modo "Cómo funciona" acerca la cámara a una pieza sin salir del recorrido. */
export interface Foco {
  pos: [number, number, number];
  mira: [number, number, number];
  relativo: boolean;
}

export class Recorrido {
  readonly camara: THREE.PerspectiveCamera;
  /** Posición actual y objetivo sobre el recorrido. */
  t = 0;
  tObj = 0;
  /** Unidad inspeccionada, suavizada para que el corte se deslice de una a otra. */
  xs = xUnidad(0);
  xObj = xUnidad(0);
  /** Avance del seccionado (0 = entero, 1 = plano en el eje de la unidad). */
  seccion = 0;
  xCorte = 1e6;
  /** Límite inferior del recorrido habilitado. */
  tMin = 0;

  private guinada = 0;
  private cabeceo = 0;
  private acerca = 1;
  private guinadaObj = 0;
  private cabeceoObj = 0;
  private acercaObj = 1;
  private vel = 0;
  /** Velocidad máxima del recorrido: alta mientras se arrastra el cursor. */
  private vMax = 0.46;
  private foco: Foco | null = null;
  private pesoFoco = 0;
  private readonly fPos = new THREE.Vector3();
  private readonly fMira = new THREE.Vector3();
  private readonly pos = new THREE.Vector3();
  private readonly mira = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly esf = new THREE.Spherical();

  constructor(camara: THREE.PerspectiveCamera) {
    this.camara = camara;
  }

  get objetivo(): THREE.Vector3 {
    return this.mira;
  }
  get distancia(): number {
    return this.d.length();
  }
  /** Estación más cercana. */
  get estacion(): number {
    return Math.round(this.t);
  }
  get viajando(): boolean {
    return Math.abs(this.tObj - this.t) > 0.01 || Math.abs(this.xObj - this.xs) > 0.5;
  }

  /** Sigue de cerca al cursor de la barra de recorrido. */
  deslizar(t: number): void {
    this.irA(t);
    this.vMax = 2.4;
  }
  irA(t: number): void {
    this.vMax = 0.46;
    this.tObj = limitar(t, this.tMin, 3);
    this.foco = null;
    this.centrar();
  }
  /** Salta sin animación (estado inicial). */
  ubicar(t: number, unidad: number): void {
    this.t = this.tObj = t;
    this.xs = this.xObj = xUnidad(unidad);
  }
  elegirUnidad(i: number): void {
    this.xObj = xUnidad(i);
  }
  centrar(): void {
    this.guinadaObj = this.cabeceoObj = 0;
    this.acercaObj = 1;
  }
  enfocar(f: Foco | null, t?: number): void {
    if (t !== undefined) this.tObj = limitar(t, this.tMin, 3);
    this.foco = f;
    this.centrar();
  }
  orbitar(dx: number, dy: number): void {
    const lejos = this.t < 0.6;
    this.guinadaObj = limitar(this.guinadaObj - dx, lejos ? -Math.PI : -1.25, lejos ? Math.PI : 1.25);
    this.cabeceoObj = limitar(this.cabeceoObj - dy, -1.2, 1.2);
  }
  zoom(f: number): void {
    this.acercaObj = limitar(this.acercaObj * f, 0.32, this.t < 0.6 ? 2.2 : 1.7);
  }

  private interpolar(t: number): void {
    const n = CLAVES.length - 1;
    let k = 0;
    while (k < n - 1 && t > CLAVES[k + 1].t) k++;
    const a = CLAVES[k];
    const b = CLAVES[k + 1];
    const h = b.t - a.t;
    const u = limitar((t - a.t) / h, 0, 1);
    const c0 = CLAVES[Math.max(0, k - 1)];
    const c3 = CLAVES[Math.min(n, k + 2)];
    const u2 = u * u;
    const u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    // Hermite monótona: entre dos claves la cámara nunca se pasa de largo ni retrocede.
    const eje = (g: (c: Clave) => number): number => {
      const s = (g(b) - g(a)) / h;
      const ma = k === 0 ? 0 : pendiente((g(a) - g(c0)) / (a.t - c0.t), s);
      const mb = k + 1 === n ? 0 : pendiente(s, (g(c3) - g(b)) / (c3.t - b.t));
      return h00 * g(a) + h10 * ma * h + h01 * g(b) + h11 * mb * h;
    };
    const x = this.xs;
    this.pos.set(eje((c) => c.p[0] + c.kp * x), eje((c) => c.p[1]), eje((c) => c.p[2]));
    this.mira.set(eje((c) => c.m[0] + c.km * x), eje((c) => c.m[1]), eje((c) => c.m[2]));
    this.camara.fov = eje((c) => c.fov);
  }

  actualizar(dt: number): void {
    const k = Math.min(dt, 0.1);
    // Avance con velocidad acotada y frenado suave.
    const vObj = limitar((this.tObj - this.t) * (this.vMax > 1 ? 6 : 2.2), -this.vMax, this.vMax);
    this.vel += (vObj - this.vel) * Math.min(1, k * (this.vMax > 1 ? 14 : 5));
    this.t = limitar(this.t + this.vel * k, this.tMin, 3);
    if (Math.abs(this.tObj - this.t) < 1e-4 && Math.abs(this.vel) < 1e-3) this.t = this.tObj;

    const dx = this.xObj - this.xs;
    this.xs += limitar(dx * Math.min(1, k * 3.2), -260 * k, 260 * k);
    if (Math.abs(dx) < 0.01) this.xs = this.xObj;

    if (Math.abs(this.tObj - this.t) > 0.25) this.centrar();
    const s = 1 - Math.exp(-k * 7);
    this.guinada += (this.guinadaObj - this.guinada) * s;
    this.cabeceo += (this.cabeceoObj - this.cabeceo) * s;
    this.acerca += (this.acercaObj - this.acerca) * s;

    this.interpolar(this.t);

    // Foco de una pieza: se mezcla con la vista de la estación.
    const f = this.foco;
    this.pesoFoco += ((f ? 1 : 0) - this.pesoFoco) * (1 - Math.exp(-k * 2.6));
    if (f) {
      const o = f.relativo ? this.xs : 0;
      this.fPos.set(f.pos[0] + o, f.pos[1], f.pos[2]);
      this.fMira.set(f.mira[0] + o, f.mira[1], f.mira[2]);
    }
    if (this.pesoFoco > 0.001) {
      this.pos.lerp(this.fPos, suave(this.pesoFoco));
      this.mira.lerp(this.fMira, suave(this.pesoFoco));
    }

    // Órbita amortiguada alrededor del punto mirado.
    this.d.subVectors(this.pos, this.mira);
    this.esf.setFromVector3(this.d);
    this.esf.theta += this.guinada;
    this.esf.phi = limitar(this.esf.phi + this.cabeceo, 0.12, this.t < 0.6 ? 1.5 : 2.4);
    this.esf.radius *= this.acerca;
    this.d.setFromSpherical(this.esf);
    this.pos.addVectors(this.mira, this.d);
    // Dentro de la nave la cámara no atraviesa muros ni piso.
    const enSala = suave(1 - Math.abs(this.t - 1) / 0.12);
    if (enSala > 0) {
      const y = limitar(this.pos.y, 11, 29.5);
      const z = limitar(this.pos.z, -11.6, 11.6);
      this.pos.y += (y - this.pos.y) * enSala;
      this.pos.z += (z - this.pos.z) * enSala;
    }
    if (this.t < 0.6) this.pos.y = Math.max(this.pos.y, 14, altura(this.pos.x, this.pos.z) + 9);

    const cam = this.camara;
    cam.position.copy(this.pos);
    cam.lookAt(this.mira);
    const dist = this.d.length();
    cam.near = limitar(dist * 0.02, 0.12, 6);
    cam.far = this.t < 1.6 ? 9000 : 5000;
    cam.updateProjectionMatrix();

    // El plano de corte avanza desde atrás de la cámara hasta el eje de la unidad.
    this.seccion = suave((this.t - 1.06) / 0.72);
    this.xCorte = this.seccion > 0 ? this.xs + (1 - this.seccion) * 92 : 1e6;
    PLANO_CIVIL.constant = this.xCorte;
    PLANO_MAQUINA.constant = this.seccion > 0 ? this.xCorte + 13 : 1e6;
  }
}
