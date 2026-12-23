/** Cada misión se tiene que poder ganar operando bien y perder si no se hace nada. */
import { describe, expect, it } from 'vitest';
import { MISIONES, SesionMision } from '../src/modes/misiones';
import type { Resultado } from '../src/modes/misiones';
import { Planta } from '../src/physics/planta';
import { DT } from '../src/physics/reloj';

type Operador = (p: Planta, t: number) => void;

function jugar(id: string, op?: Operador): Resultado {
  const p = new Planta();
  const s = new SesionMision(MISIONES.find((m) => m.id === id)!, p);
  let k = 0;
  while (!s.terminada) {
    if (op && k % 25 === 0) op(p, s.t);
    s.paso(DT);
    p.paso(DT);
    if (++k > 100000) throw new Error('la misión no termina');
  }
  for (const c of s.evaluar().criterios) expect(Number.isFinite(c.valor), c.criterio.clave).toBe(true);
  return s.evaluar();
}

const buenas: Record<string, Operador> = {
  calor: (p, t) => {
    for (let i = 12; i < 20; i++) if (t > 5 + (i - 12) * 14 && p.unidades[i].estado === 'DETENIDA') p.arrancar(i);
  },
  bajante: (p, t) => {
    if (t > 6) { p.rio.vertidoAuto = false; p.rio.consignaVertido = 0; }
    for (let i = 8; i < 15; i++) if (t > 8 + (i - 8) * 9 && p.unidades[i].interruptor && p.unidades[i].estado === 'EN_LINEA') p.parar(i);
  },
  crecida: (p, t) => {
    // Iguala caudales: apertura proporcional al excedente, con una corrección suave por nivel.
    const cap = 55000 * Math.pow((p.rio.zEmbalse - 63.5) / 21, 1.5) + 40000 * Math.pow((p.rio.zEmbalse - 66.5) / 18, 1.5);
    p.rio.consignaVertido = Math.min(1, Math.max(0, (p.rio.caudal - p.qTurbinado + (p.rio.zEmbalse - 83) * 6000) / cap));
    for (let i = 17; i < 20; i++) if (t > 10 && p.unidades[i].estado === 'DETENIDA') p.arrancar(i);
  },
  salida: (p, t) => {
    for (let i = 17; i < 20; i++) if (t > 26 + (i - 17) * 10 && p.unidades[i].estado === 'DETENIDA') p.arrancar(i);
  },
};

describe('Misiones', () => {
  for (const m of MISIONES) {
    it(`${m.nombre}: los criterios suman 100 y los sucesos entran en la duración`, () => {
      expect(m.criterios.reduce((s, c) => s + c.peso, 0)).toBe(100);
      for (const s of m.sucesos) expect(s.t).toBeLessThan(m.duracion);
    });
    it(`${m.nombre}: una operación correcta la cumple`, () => {
      const r = jugar(m.id, buenas[m.id]);
      expect(r.puntaje, JSON.stringify(r.criterios.map((c) => [c.criterio.clave, c.valor, c.puntos]))).toBeGreaterThanOrEqual(90);
    });
    it(`${m.nombre}: sin intervenir no alcanza`, () => {
      const r = jugar(m.id);
      expect(r.puntaje, JSON.stringify(r.criterios.map((c) => [c.criterio.clave, c.valor, c.puntos]))).toBeLessThan(60);
    });
  }
});
