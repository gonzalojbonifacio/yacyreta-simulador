/** Registro deslizante de variables para los gráficos. Búferes circulares preasignados. */
import type { Planta } from '../physics/planta';

export const VENTANA_S = 120;
const DT_M = 0.25;
export const N_M = VENTANA_S / DT_M;

export class Historial {
  readonly t = new Float32Array(N_M);
  readonly gen = new Float32Array(N_M);
  readonly dem = new Float32Array(N_M);
  readonly frec = new Float32Array(N_M);
  readonly eta: Float32Array;
  readonly q: Float32Array;
  readonly nU: number;
  /** Muestras válidas y posición de la próxima escritura. */
  n = 0;
  i = 0;
  private prox = 0;

  constructor(nU: number) {
    this.nU = nU;
    this.eta = new Float32Array(N_M * nU);
    this.q = new Float32Array(N_M * nU);
  }

  reiniciar(): void {
    this.n = this.i = 0;
    this.prox = 0;
  }

  muestrear(p: Planta): void {
    if (p.t < this.prox) return;
    this.prox = p.t + DT_M;
    const i = this.i;
    this.t[i] = p.t;
    this.gen[i] = p.pGenerada / 1e6;
    this.dem[i] = p.demanda / 1e6;
    this.frec[i] = p.frecuencia;
    for (let u = 0; u < this.nU; u++) {
      this.eta[u * N_M + i] = p.unidades[u].eta * 100;
      this.q[u * N_M + i] = p.unidades[u].q;
    }
    this.i = (i + 1) % N_M;
    if (this.n < N_M) this.n++;
  }

  /** Índice físico de la muestra k (0 = más antigua). */
  idx(k: number): number {
    return (this.i - this.n + k + N_M) % N_M;
  }

  csv(sel: number): string {
    const f = ['t_s;generacion_MW;demanda_MW;frecuencia_Hz;eta_unidad_pct;caudal_unidad_m3s'];
    const d = (v: number, n: number) => v.toFixed(n).replace('.', ',');
    for (let k = 0; k < this.n; k++) {
      const i = this.idx(k);
      f.push([d(this.t[i], 2), d(this.gen[i], 2), d(this.dem[i], 2), d(this.frec[i], 3), d(this.eta[sel * N_M + i], 2), d(this.q[sel * N_M + i], 1)].join(';'));
    }
    return f.join('\r\n');
  }
}
