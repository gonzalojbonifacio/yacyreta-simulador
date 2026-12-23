/** El recorrido visual del agua tiene que ser continuo y quedar dentro del pasaje. */
import { describe, expect, it } from 'vitest';
import {
  R_GARGANTA, SEGMENTOS, Transito, Y_RODETE, anguloDirectriz, contornoAspiracion, posicionFlujo,
} from '../src/scene/perfil';

const amb = { alfa: anguloDirectriz(0.8), remolino: 0.3, yEmbalse: 23, yRestitucion: 0 };

describe('perfil hidráulico', () => {
  it('las trayectorias son continuas entre segmentos', () => {
    const a = new Float32Array(3);
    const b = new Float32Array(3);
    for (let s = 0; s < SEGMENTOS.length - 1; s++)
      for (const xi of [-0.95, -0.5, 0.02, 0.4, 0.95])
        for (const eta of [0.05, 0.5, 0.95]) {
          posicionFlujo(s, 1, xi, eta, amb, a, 0);
          posicionFlujo(s + 1, 0, xi, eta, amb, b, 0);
          const d = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
          expect(d, `${SEGMENTOS[s]} → ${SEGMENTOS[s + 1]} ξ=${xi} η=${eta}`).toBeLessThan(0.35);
        }
  });

  it('en el rodete el agua pasa entre cubo y garganta', () => {
    const a = new Float32Array(3);
    for (let i = 0; i <= 20; i++) {
      posicionFlujo(5, i / 20, i / 10 - 1, i / 20, amb, a, 0);
      const r = Math.hypot(a[0], a[2]);
      expect(r).toBeGreaterThan(2.1);
      expect(r).toBeLessThan(R_GARGANTA);
      expect(Math.abs(a[1] - Y_RODETE)).toBeLessThan(2);
    }
  });

  it('el tránsito no produce valores no finitos', () => {
    const t = new Transito(0, 7);
    const o = new Float32Array(3);
    for (let i = 0; i < 4000; i++) {
      t.ubicar(i / 4000, Math.sin(i), 0.5 + 0.49 * Math.cos(i * 1.7), amb, o, 0);
      expect(o.every(Number.isFinite)).toBe(true);
    }
    expect(t.volumen).toBeGreaterThan(50000);
  });

  it('el contorno superior del codo queda por encima del inferior', () => {
    const sup = contornoAspiracion(1);
    const inf = contornoAspiracion(-1);
    const n = sup.length - 1;
    expect(sup[n][1]).toBeGreaterThan(inf[n][1] + 10);
    expect(sup[0][0]).toBeGreaterThan(inf[0][0] + 9);
  });
});
