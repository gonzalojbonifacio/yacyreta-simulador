/** Casos 1 a 6 del enunciado: una unidad y sus funciones puras. */
import { describe, expect, it } from 'vitest';
import {
  ETA_MAX, F_N, H_N, J_UNIDAD, OMEGA_N, PARES_POLOS, P_MAX, Q_MAX, Q_N, RPM_N, rpmAHz,
} from '../src/physics/constantes';
import {
  betaOptimo, etaEnvolvente, parHidraulico, potenciaHidraulica, rendimiento, resolverCaudal,
} from '../src/physics/kaplan';
import { margenCavitacion, sigmaCritico } from '../src/physics/cavitacion';
import { Planta } from '../src/physics/planta';
import { DT, Reloj } from '../src/physics/reloj';
import { Unidad } from '../src/physics/unidad';

const caudal = (a: number, b: number, h: number) => resolverCaudal(a, b, h, 1, { q: 0, h: 0 });

/** Una unidad en línea, equilibrada con la demanda, a 50 Hz. */
function unaUnidad(mw: number): Planta {
  const p = new Planta(1);
  p.aplicarPreset({ nombre: 't', descripcion: '', unidades: 1, demanda: mw * 1e6, caudal: 14500, cota: 83 });
  return p;
}
const correr = (p: Planta, s: number) => {
  for (let i = 0; i < Math.round(s / DT); i++) p.paso(DT);
};

describe('Caso 1 — exactitud de potencia', () => {
  it('P = ρ·g·Q·H·η con valores conocidos', () => {
    // 1000 · 9,81 · 700 · 21 · 0,92 = 132.670.440 W. El enunciado pedía 132,68616 MW, que difiere
    // un 0,012 % del producto exacto: se verifica contra el valor aritméticamente correcto.
    const p = potenciaHidraulica(700, 21, 0.92, 1000, 9.81);
    expect(Math.abs(p - 132_670_440) / 132_670_440).toBeLessThan(1e-6);
  });

  it('el punto nominal del modelo reproduce los 154 MW publicados', () => {
    const p = potenciaHidraulica(Q_N, H_N, etaEnvolvente(1));
    expect(Math.abs(p / 154e6 - 1)).toBeLessThan(0.005);
  });

  it('a plena apertura conjugada y salto nominal circulan 830 m³/s', () => {
    // Se compensa la pérdida en conducción para imponer 21,3 m netos.
    const b = betaOptimo(1, H_N);
    const k = 0.5 / (Q_N * Q_N);
    const r = caudal(1, b, H_N + k * Q_MAX * Q_MAX);
    expect(r.h).toBeCloseTo(H_N, 6);
    expect(r.q).toBeCloseTo(Q_MAX, 6);
  });
});

describe('Caso 2 — fronteras y estabilidad', () => {
  it('P = 0 si Q, H o a son nulos', () => {
    expect(potenciaHidraulica(0, 21, 0.9)).toBe(0);
    expect(potenciaHidraulica(700, 0, 0.9)).toBe(0);
    expect(caudal(0, 15, 22).q).toBe(0);
    expect(caudal(0.8, 15, 0).q).toBe(0);
    expect(caudal(0.8, 15, -3).q).toBe(0);
    expect(rendimiento(0, 21, 0.5, 12)).toBe(0);
    expect(rendimiento(500, 0, 0.5, 12)).toBe(0);
  });

  it('0 ≤ η < 1 y todo finito en un barrido exhaustivo', () => {
    for (let a = 0; a <= 1.0001; a += 0.05)
      for (let b = 0; b <= 34; b += 2)
        for (const h of [0, 0.01, 0.1, 1, 5, 12, 21.3, 24.1, 40])
          for (const x of [0, 0.01, 0.5, 1, 1.5, 2.5]) {
            const r = caudal(a, b, h);
            const e = rendimiento(r.q, r.h, a, b, x * OMEGA_N);
            const t = parHidraulico(r.q, r.h, a, b, x * OMEGA_N);
            expect(Number.isFinite(r.q) && Number.isFinite(r.h) && Number.isFinite(t)).toBe(true);
            expect(e).toBeGreaterThanOrEqual(0);
            expect(e).toBeLessThanOrEqual(ETA_MAX);
            expect(ETA_MAX).toBeLessThan(1);
          }
  });

  it('el par es finito con rotor detenido y cumple τ·ω = ρ·g·Q·H·η', () => {
    const b = betaOptimo(0.6, 21);
    const r = caudal(0.6, b, 21);
    const t0 = parHidraulico(r.q, r.h, 0.6, b, 0);
    expect(t0).toBeGreaterThan(0);
    expect(Number.isFinite(t0)).toBe(true);
    for (const x of [0.2, 0.7, 1, 1.4]) {
      const w = x * OMEGA_N;
      const pEje = parHidraulico(r.q, r.h, 0.6, b, w) * w;
      const pHid = potenciaHidraulica(r.q, r.h, rendimiento(r.q, r.h, 0.6, b, w));
      expect(Math.abs(pEje / pHid - 1)).toBeLessThan(1e-9);
    }
  });

  it('soporta cambios bruscos de todos los controles sin NaN', () => {
    const p = unaUnidad(120);
    let s = 12345;
    const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 30000; i++) {
      if (i % 50 === 0) {
        p.rio.caudal = azar() * 55000;
        p.demanda = azar() * 3200e6;
        p.rio.fijarSalto(azar() * 24.1);
        p.habilitar(0);
        const q = azar();
        if (q < 0.3) p.fijarApertura(0, azar());
        else if (q < 0.5) p.fijarBeta(0, azar() * 34);
        else if (q < 0.6) p.disparar(0);
        else if (q < 0.9) p.arrancar(0);
        else p.parar(0);
      }
      p.paso(DT);
      const u = p.unidades[0];
      for (const v of [u.a, u.beta, u.omega, u.q, u.h, u.eta, u.pMec, u.pEl, u.margen, p.omegaRed, p.rio.zEmbalse, p.rio.zRestitucion])
        if (!Number.isFinite(v)) throw new Error(`valor no finito en el paso ${i}`);
      if (u.eta < 0 || u.eta >= 1) throw new Error('η fuera de rango');
    }
  });
});

describe('Caso 3 — conjugación Kaplan', () => {
  it('η(β_opt) supera a β_opt ± 12° con la misma apertura y salto', () => {
    for (const a of [0.35, 0.5, 0.65, 0.8])
      for (const h of [15, 21.3, 23]) {
        const eta = (b: number) => {
          const r = caudal(a, b, h);
          return rendimiento(r.q, r.h, a, b);
        };
        const b0 = betaOptimo(a, caudal(a, betaOptimo(a, h), h).h);
        expect(eta(b0)).toBeGreaterThan(eta(b0 + 12));
        expect(eta(b0)).toBeGreaterThan(eta(b0 - 12));
      }
  });

  it('conjugada conserva una meseta amplia; con palas fijas se comporta como hélice', () => {
    const eta = (a: number, b: number) => {
      const r = caudal(a, b, 22);
      return rendimiento(r.q, r.h, a, b);
    };
    for (const a of [0.45, 0.6, 0.8, 1]) expect(eta(a, betaOptimo(a, 21.6))).toBeGreaterThan(0.9);
    const bPlena = betaOptimo(1, 21.6);
    expect(eta(0.5, bPlena)).toBeLessThan(0.6);
  });
});

describe('Caso 4 — inercia y equilibrio rotacional', () => {
  it('la velocidad sincrónica da exactamente 50 Hz con 42 pares de polos', () => {
    expect(PARES_POLOS).toBe(42);
    expect(rpmAHz(RPM_N)).toBeCloseTo(50, 12);
    expect(RPM_N).toBeCloseTo(71.4286, 3);
  });

  it('en equilibrio a 50 Hz, |df/dt| < 1e-6', () => {
    const p = unaUnidad(120);
    // La bisección iguala P_el con la demanda; se ajusta la demanda al valor exacto.
    p.demanda = p.pGenerada;
    p.paso(DT);
    expect(Math.abs(p.dfdt)).toBeLessThan(1e-6);
    expect(p.frecuencia).toBeCloseTo(F_N, 9);
  });

  it('un escalón de demanda con regulador bloqueado da df/dt = −f·ΔP/(J·ω²)', () => {
    const p = unaUnidad(120);
    p.demanda = p.pGenerada;
    p.fijarApertura(0, p.unidades[0].a);
    const dP = 10e6;
    p.demanda += dP;
    p.paso(DT);
    const teorica = (-F_N * dP) / (J_UNIDAD * OMEGA_N * OMEGA_N);
    expect(p.dfdt).toBeLessThan(0);
    expect(Math.abs(p.dfdt / teorica - 1)).toBeLessThan(1e-6);
  });

  it('un rechazo de carga da df/dt > 0', () => {
    const p = unaUnidad(150);
    p.demanda = 75e6;
    p.paso(DT);
    expect(p.dfdt).toBeGreaterThan(0);
  });

  it('un disparo a plena carga embala el rotor de forma acotada y luego frena', () => {
    const p = unaUnidad(155);
    p.disparar(0);
    const u = p.unidades[0];
    correr(p, 12);
    expect(u.picoVelocidad).toBeGreaterThan(1.15);
    expect(u.picoVelocidad).toBeLessThan(1.6);
    correr(p, 700);
    expect(u.omega).toBe(0);
    expect(u.estado).toBe('DETENIDA');
  });

  it('arranca desde reposo, sincroniza y toma carga', () => {
    const p = new Planta(1);
    p.aplicarPreset({ nombre: 't', descripcion: '', unidades: 0, demanda: 60e6, caudal: 14500, cota: 83 });
    p.arrancar(0);
    correr(p, 180);
    const u = p.unidades[0];
    expect(u.estado).toBe('EN_LINEA');
    correr(p, 200);
    expect(p.corte).toBeLessThan(0.01);
    expect(Math.abs(p.frecuencia - 50)).toBeLessThan(0.1);
    expect(u.pEl).toBeGreaterThan(55e6);
  });

  it('el servomotor respeta su velocidad máxima', () => {
    const p = unaUnidad(80);
    p.fijarApertura(0, 1);
    let ant = p.unidades[0].a;
    for (let i = 0; i < 1000; i++) {
      p.paso(DT);
      expect(Math.abs(p.unidades[0].a - ant)).toBeLessThanOrEqual(0.125 * DT + 1e-12);
      ant = p.unidades[0].a;
    }
  });
});

describe('Caso 5 — regulación a 50 Hz', () => {
  it('converge tras un escalón moderado, sin oscilación divergente', () => {
    const p = unaUnidad(100);
    correr(p, 5);
    p.demanda += 12e6;
    let nadir = 50;
    const picos: number[] = [];
    let a = p.frecuencia;
    let b = a;
    for (let i = 0; i < 180 / DT; i++) {
      p.paso(DT);
      const f = p.frecuencia;
      nadir = Math.min(nadir, f);
      if ((b - a) * (f - b) < 0) picos.push(Math.abs(b - 50));
      a = b;
      b = f;
    }
    expect(nadir).toBeLessThan(50);
    expect(nadir).toBeGreaterThan(48.8);
    expect(Math.abs(p.frecuencia - 50)).toBeLessThan(0.05);
    if (picos.length > 2) expect(picos[picos.length - 1]).toBeLessThan(picos[0]);
  });

  it('sin regulación secundaria queda el error propio del estatismo', () => {
    const p = unaUnidad(100);
    p.reg.secundaria = false;
    p.demanda += 12e6;
    correr(p, 120);
    expect(p.frecuencia).toBeLessThan(49.99);
    expect(p.frecuencia).toBeGreaterThan(49.3);
  });

  it('el limitador sostiene la unidad en 160 MW', () => {
    const p = unaUnidad(150);
    p.alivioActivo = true;
    p.demanda = 175e6;
    correr(p, 120);
    expect(p.unidades[0].pEl).toBeLessThan(P_MAX * 1.02);
  });
});

describe('Caso 6 — cavitación', () => {
  it('σ_crít crece con la sobrecarga de caudal', () => {
    let ant = 0;
    for (let q = 100; q <= 1000; q += 50) {
      const s = sigmaCritico(q, 21.3, 0);
      expect(s).toBeGreaterThan(ant);
      ant = s;
    }
  });
  it('el margen baja al alejarse de la conjugación, en ambos sentidos', () => {
    for (const signo of [1, -1]) {
      let ant = Infinity;
      for (let d = 0; d <= 20; d += 2) {
        const m = margenCavitacion(700, 22, signo * d, 60);
        expect(m).toBeLessThan(ant);
        ant = m;
      }
    }
  });
  it('el margen baja al perder sumergencia', () => {
    let ant = Infinity;
    for (let z = 64; z >= 54; z -= 1) {
      const m = margenCavitacion(700, 22, 0, z);
      expect(m).toBeLessThan(ant);
      ant = m;
    }
  });
  it('en operación nominal conjugada la unidad queda en zona segura', () => {
    const p = unaUnidad(130);
    expect(p.unidades[0].nivel).toBe(0);
  });
});

describe('Reloj de paso fijo', () => {
  it('el resultado no depende de los FPS', () => {
    const simular = (fps: number) => {
      const p = unaUnidad(100);
      const r = new Reloj();
      p.demanda += 10e6;
      let pasos = 0;
      while (pasos < 1000) pasos += r.avanzar(1 / fps, (dt) => (p.t < 999 * DT + 1e-9 ? p.paso(dt) : undefined));
      return p.frecuencia;
    };
    expect(simular(30)).toBe(simular(144));
  });
  it('una unidad nueva arranca en reposo y en condición segura', () => {
    const u = new Unidad(0);
    expect(u.omega).toBe(0);
    expect(u.nivel).toBe(0);
  });
});
