/** Paso fijo con acumulador: la física es determinista y no depende de los FPS del renderizador. */
export const DT = 0.02;

export class Reloj {
  /** Factor de velocidad de la simulación (0 = pausa). */
  velocidad = 1;
  /** Pasos ejecutados en el último avance. */
  pasos = 0;
  private acumulado = 0;
  private readonly maxPasos: number;

  constructor(maxPasos = 60) {
    this.maxPasos = maxPasos;
  }

  /** Avanza `dtReal` segundos de pared llamando a `paso(DT)` las veces que haga falta. */
  avanzar(dtReal: number, paso: (dt: number) => void): number {
    if (!(dtReal > 0) || this.velocidad <= 0) {
      this.pasos = 0;
      return 0;
    }
    this.acumulado += Math.min(dtReal, 0.25) * this.velocidad;
    let n = 0;
    while (this.acumulado >= DT && n < this.maxPasos) {
      paso(DT);
      this.acumulado -= DT;
      n++;
    }
    // Si el equipo no da abasto se descarta el atraso en lugar de entrar en espiral.
    if (n === this.maxPasos) this.acumulado = 0;
    this.pasos = n;
    return n;
  }
}
