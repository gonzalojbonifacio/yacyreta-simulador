/**
 * Agua dentro de la unidad inspeccionada: visualización cinemática guiada por las variables
 * calculadas (caudal, apertura, índice de remolino y margen de cavitación).
 */
import * as THREE from 'three';
import { Q_N } from '../physics/constantes';
import { severidadCavitacion } from '../physics/cavitacion';
import type { Unidad } from '../physics/unidad';
import { ASP, N_ASP, R_CUBO, R_PALA, Transito, Y_RODETE, anguloDirectriz } from './perfil';
import type { AmbienteFlujo } from './perfil';
import { BETA_REF } from './geometria';
import { Puntos, Trazos } from './particulas';
import { azar } from './materiales';

const N_GENERAL = 2400;
const N_DETALLE = 4600;
const N_TRENZA = 520;
const N_BURB = 1500;
const DOSPI = Math.PI * 2;

export class FlujoUnidad {
  readonly grupo = new THREE.Group();
  /** Partículas dibujadas en el último cuadro. */
  activas = 0;

  private readonly general = new Trazos(N_GENERAL, 0x9c9460, 0xf4ecd4, true);
  private readonly detalle = new Trazos(N_DETALLE, 0xa59c66, 0xfaf4e2, true);
  private readonly trenza = new Trazos(N_TRENZA, 0xe9ddb6, 0xffffff, true);
  private readonly burbujas = new Puntos(N_BURB, 0xffffff, 0.75, true);
  // Recorrido completo y tramo semiespiral–codo, con más densidad donde interesa mirar.
  private readonly trGeneral = new Transito(0, 7);
  private readonly trDetalle = new Transito(2, 6, 0.55);
  private readonly sem: Float32Array;
  private readonly amb: AmbienteFlujo = { alfa: 0.5, remolino: 0, yEmbalse: 23, yRestitucion: 0 };
  private faseG = 0;
  private faseD = 0;
  private faseT = 0;
  private precesion = 0;
  private presupuesto = 1;
  // Burbujas: pala, radio, cuerda, edad, vida, ángulo de nacimiento y tamaño.
  private readonly bub = new Float32Array(N_BURB * 7);
  private readonly rnd = azar(77);

  constructor() {
    const r = azar(11);
    this.sem = Float32Array.from({ length: N_DETALLE * 3 }, () => r());
    for (let i = 0; i < N_BURB; i++) this.bub[i * 7 + 4] = 0;
    this.grupo.add(this.general.malla, this.detalle.malla, this.trenza.malla, this.burbujas.malla);
  }

  fijarPresupuesto(f: number): void {
    this.presupuesto = f;
  }

  private poblar(t: Trazos, tr: Transito, n: number, fase: number, q: number, expo: number, ancho: number, brillo: number): void {
    const s = this.sem;
    const du = (q * expo) / tr.volumen;
    const { a, b, c } = t;
    for (let i = 0; i < n; i++) {
      let u = s[i * 3] + fase;
      u -= Math.floor(u);
      const xi = s[i * 3 + 1] * 1.92 - 0.96;
      const eta = 0.03 + s[i * 3 + 2] * 0.94;
      const o = i * 3;
      tr.ubicar(u, xi, eta, this.amb, b, o);
      tr.ubicar(u - du, xi, eta, this.amb, a, o);
      const l = Math.hypot(b[o] - a[o], b[o + 1] - a[o + 1], b[o + 2] - a[o + 2]);
      const v = l / expo;
      const borde = Math.min(1, u * 26, (1 - u) * 26);
      c[o] = brillo * borde;
      c[o + 1] = Math.min(1, v / 15);
      c[o + 2] = ancho * (0.7 + 0.6 * s[i * 3 + 2]);
    }
    t.subir(n);
  }

  /** `cerca` 0–1 indica cuánto detalle interior mostrar según la cámara. */
  actualizar(u: Unidad, yEmbalse: number, yRestitucion: number, dt: number, cerca: number): void {
    const amb = this.amb;
    amb.alfa = anguloDirectriz(u.a);
    amb.remolino += (u.remolino - amb.remolino) * Math.min(1, dt * 4);
    amb.yEmbalse = yEmbalse;
    amb.yRestitucion = yRestitucion;
    const q = u.q;
    const rel = Math.min(1.1, q / Q_N);
    this.faseG = (this.faseG + (q * dt) / this.trGeneral.volumen) % 1;
    this.faseD = (this.faseD + (q * dt) / this.trDetalle.volumen) % 1;

    // Densidad y brillo acompañan al caudal; con la unidad cerrada queda agua casi quieta.
    const f = this.presupuesto * (0.22 + 0.78 * Math.min(1, rel));
    const nG = Math.floor(N_GENERAL * f);
    const nD = Math.floor(N_DETALLE * f * (0.35 + 0.65 * cerca));
    this.poblar(this.general, this.trGeneral, nG, this.faseG, q, 0.32, 0.13, 0.34 + 0.4 * rel);
    this.poblar(this.detalle, this.trDetalle, nD, this.faseD, q, 0.085, 0.035 + 0.03 * (1 - cerca), 0.3 + 0.42 * rel);

    const nT = this.dibujarTrenza(u, dt);
    const nB = this.dibujarBurbujas(u, dt);
    this.activas = nG + nD + nT + nB;
  }

  /** Remolino residual: trenza helicoidal con precesión en el cono de aspiración. */
  private dibujarTrenza(u: Unidad, dt: number): number {
    const rem = this.amb.remolino;
    const inten = Math.min(1, Math.max(0, (rem - 0.2) / 0.5)) * Math.min(1, u.q / 120);
    this.precesion = (this.precesion + u.omega * 0.3 * dt) % DOSPI;
    this.faseT = (this.faseT + (u.q / 6000) * dt) % 1;
    const n = inten > 0.02 ? Math.floor(N_TRENZA * this.presupuesto) : 0;
    const { a, b, c } = this.trenza;
    const s = this.sem;
    for (let i = 0; i < n; i++) {
      let w = s[i * 3] + this.faseT;
      w -= Math.floor(w);
      const jr = 0.1 + 0.34 * s[i * 3 + 1] * (0.4 + w);
      const jt = s[i * 3 + 2] * DOSPI;
      const o = i * 3;
      this.puntoTrenza(w, jr, jt, rem, b, o);
      this.puntoTrenza(Math.max(0, w - 0.03), jr, jt, rem, a, o);
      c[o] = 0.6 * inten * Math.min(1, w * 12, (1 - w) * 3);
      c[o + 1] = 1 - w;
      c[o + 2] = 0.07;
    }
    this.trenza.subir(n);
    return n;
  }

  private puntoTrenza(w: number, jr: number, jt: number, rem: number, out: Float32Array, o: number): void {
    const v = (0.04 + w * 0.4) * N_ASP;
    const k = Math.min(N_ASP - 1, v | 0);
    const t = v - k;
    const p = k * 7;
    const m = (d: number) => ASP[p + d] + (ASP[p + 7 + d] - ASP[p + d]) * t;
    const r = (0.15 + 2.5 * w) * (0.35 + 0.65 * rem);
    const th = this.precesion - w * 9.5;
    const x = r * Math.cos(th) + jr * Math.cos(jt);
    const n = r * Math.sin(th) + jr * Math.sin(jt);
    out[o] = x;
    out[o + 1] = m(1) + m(2) * n;
    out[o + 2] = m(0) - m(3) * n;
  }

  /** Microburbujas sobre la cara de succión y las puntas de pala cuando baja el margen de Thoma. */
  private dibujarBurbujas(u: Unidad, dt: number): number {
    const sev = u.q > 60 ? severidadCavitacion(u.margen) : 0;
    const n = Math.floor(N_BURB * Math.max(0.25, this.presupuesto));
    const activos = Math.floor(n * (sev > 0 ? 0.12 + 0.88 * sev : 0));
    const g = this.bub;
    const { p, t } = this.burbujas;
    const giroB = ((u.beta - BETA_REF) * Math.PI) / 180;
    const cb = Math.cos(giroB);
    const sb = Math.sin(giroB);
    const vel = 4 + 9 * Math.min(1, u.q / Q_N);
    let vivos = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 7;
      g[o + 3] += dt;
      if (g[o + 3] >= g[o + 4]) {
        if (i >= activos) {
          g[o + 4] = 0;
          t[i * 2 + 1] = 0;
          continue;
        }
        const punta = this.rnd() < 0.55;
        g[o] = Math.floor(this.rnd() * 5);
        g[o + 1] = punta ? R_PALA - 0.03 - this.rnd() * 0.22 : R_CUBO + 0.9 + this.rnd() * (R_PALA - R_CUBO - 1);
        g[o + 2] = punta ? this.rnd() : 0.05 + this.rnd() * 0.55;
        g[o + 3] = 0;
        g[o + 4] = 0.08 + this.rnd() * (0.16 + 0.3 * sev);
        g[o + 5] = u.theta;
        g[o + 6] = 0.03 + this.rnd() * (0.07 + 0.09 * sev);
      }
      // Punto sobre la cara inferior de la pala, igual que en su geometría.
      const ro = g[o + 1];
      const vr = Math.max(0, (ro - R_CUBO) / (R_PALA - R_CUBO));
      const gam = Math.atan(18.2 / (7.48 * ro));
      const cuerda = 2.75 + 2.75 * Math.pow(vr, 0.85);
      const cc = (g[o + 2] - 0.5) * cuerda;
      const h = -cc * Math.sin(gam) - 0.1;
      const ang = (cc * Math.cos(gam)) / ro;
      const lx = Math.cos(ang) * ro;
      const lz = Math.sin(ang) * ro;
      const y = h * cb - lz * sb;
      const z = h * sb + lz * cb;
      const edad = g[o + 3];
      // La estela gira algo más lento que el rodete y es arrastrada aguas abajo.
      const th = g[o + 5] + u.omega * 0.86 * edad + (g[o] / 5) * DOSPI;
      const c = Math.cos(th);
      const s = Math.sin(th);
      p[i * 3] = lx * c + z * s;
      p[i * 3 + 1] = Y_RODETE + y - vel * edad * 0.55;
      p[i * 3 + 2] = -lx * s + z * c;
      const f = edad / g[o + 4];
      t[i * 2] = g[o + 6] * (0.6 + 0.9 * f);
      t[i * 2 + 1] = 0.85 * Math.sin(Math.PI * Math.min(1, f * 0.9 + 0.1));
      vivos = i + 1;
    }
    this.burbujas.subir(vivos);
    return activos;
  }
}
