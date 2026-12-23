/** Caso 7 y balance hídrico: central completa de 20 unidades. */
import { describe, expect, it } from 'vitest';
import { PARAMETROS, SERIE_COTA_83, val } from '../src/data/parametros';
import { F_N, J_UNIDAD, OMEGA_N } from '../src/physics/constantes';
import { PRESETS, Planta } from '../src/physics/planta';
import { DT } from '../src/physics/reloj';
import { COTA_MAX, COTA_NORMAL, capacidadAnaCua, capacidadPrincipal, cotaRestitucion } from '../src/physics/rio';

const nueva = (k: keyof typeof PRESETS) => {
  const p = new Planta();
  p.aplicarPreset(PRESETS[k]);
  return p;
};
const correr = (p: Planta, s: number, cada?: () => void) => {
  for (let i = 0; i < Math.round(s / DT); i++) {
    p.paso(DT);
    cada?.();
  }
};

describe('Caso 7 — planta de 20 unidades', () => {
  it('la potencia en barra es exactamente la suma de las sincronizadas', () => {
    const p = nueva('normal');
    expect(p.unidades).toHaveLength(20);
    correr(p, 3);
    p.fijarApertura(2, 0.4);
    p.arrancar(18);
    p.disparar(7);
    correr(p, 40, () => {
      let s = 0;
      for (const u of p.unidades) {
        if (u.interruptor || u.pEl !== 0) s += u.pEl;
      }
      expect(Math.abs(s - p.pGenerada)).toBeLessThan(1);
    });
    expect(p.unidades[7].pEl).toBe(0);
  });

  it('un disparo produce el escalón exacto de déficit y la caída de frecuencia que fija la inercia', () => {
    const p = nueva('normal');
    p.demanda = p.pGenerada;
    p.paso(DT);
    const perdida = p.unidades[0].pEl;
    expect(perdida).toBeGreaterThan(100e6);
    p.disparar(0);
    p.paso(DT);
    expect(Math.abs((p.pCarga - p.pGenerada) / perdida - 1)).toBeLessThan(2e-3);
    const teorica = (-F_N * perdida) / (15 * J_UNIDAD * OMEGA_N * OMEGA_N);
    expect(Math.abs(p.dfdt / teorica - 1)).toBeLessThan(5e-3);
    let nadir = 50;
    correr(p, 90, () => { nadir = Math.min(nadir, p.frecuencia); });
    expect(nadir).toBeLessThan(49.9);
    expect(nadir).toBeGreaterThan(48.8);
    expect(Math.abs(p.frecuencia - 50)).toBeLessThan(0.02);
  });

  it('cada unidad se controla por separado', () => {
    const p = nueva('normal');
    p.fijarApertura(3, 0.3);
    p.fijarBeta(5, 30);
    correr(p, 25);
    expect(p.unidades[3].a).toBeCloseTo(0.3, 2);
    expect(p.unidades[5].beta).toBeCloseTo(30, 1);
    expect(p.unidades[4].regAuto && p.unidades[4].palasAuto).toBe(true);
    expect(Math.abs(p.unidades[4].deltaBeta)).toBeLessThan(0.5);
    expect(p.unidades[5].eta).toBeLessThan(p.unidades[4].eta - 0.1);
  });

  it('una unidad nueva sincroniza y el conjunto reparte la carga', () => {
    const p = nueva('normal');
    p.arrancar(19);
    correr(p, 200);
    expect(p.nEnLinea).toBe(17);
    const ps = p.unidades.filter((u) => u.interruptor).map((u) => u.pEl);
    expect(Math.max(...ps) - Math.min(...ps)).toBeLessThan(4e6);
    expect(Math.abs(p.pGenerada - p.demanda) / p.demanda).toBeLessThan(0.005);
  });

  it('arranque en negro: la primera unidad energiza la barra y se repone la demanda', () => {
    const p = nueva('negro');
    expect(p.barraViva).toBe(false);
    for (let i = 0; i < 8; i++) p.arrancar(i);
    correr(p, 420);
    expect(p.nEnLinea).toBe(8);
    expect(p.corte).toBeLessThan(0.01);
    expect(Math.abs(p.frecuencia - 50)).toBeLessThan(0.1);
  });

  it('el alivio de carga evita el colapso ante un déficit enorme', () => {
    const p = nueva('normal');
    p.demanda = 3200e6;
    let f = 50;
    correr(p, 60, () => { f = Math.min(f, p.frecuencia); });
    expect(p.barraViva).toBe(true);
    expect(f).toBeGreaterThan(47);
    expect(p.corte).toBeGreaterThan(0.05);
  });

  it('sobrevive a 15 minutos de maniobras aleatorias sin valores no finitos', () => {
    const p = nueva('pleno');
    let s = 99;
    const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < 45000; k++) {
      if (k % 40 === 0) {
        const i = Math.floor(azar() * 20);
        const r = azar();
        if (r < 0.15) p.disparar(i);
        else if (r < 0.35) { p.habilitar(i); p.arrancar(i); }
        else if (r < 0.45) p.parar(i);
        else if (r < 0.6) p.fijarApertura(i, azar());
        else if (r < 0.7) p.fijarBeta(i, azar() * 34);
        else if (r < 0.8) { p.fijarReguladorAuto(i, true); p.fijarPalasAuto(i, true); }
        else if (r < 0.87) p.demanda = azar() * 3200e6;
        else if (r < 0.94) p.rio.caudal = 4000 + azar() * 51000;
        else { p.rio.vertidoAuto = azar() < 0.5; p.rio.consignaVertido = azar(); }
      }
      p.paso(DT);
      if (![p.omegaRed, p.pGenerada, p.qTurbinado, p.corte, p.rio.zEmbalse, p.rio.zRestitucion, p.rio.qVertido].every(Number.isFinite))
        throw new Error(`no finito en ${k}`);
      // Tope de sobrevelocidad admisible al rechazar carga: 1,40 p.u. = 70 Hz.
      if (p.frecuencia > 70) throw new Error(`frecuencia fuera de rango: ${p.frecuencia}`);
    }
    for (const u of p.unidades) expect(u.eta >= 0 && u.eta < 1 && Number.isFinite(u.margen)).toBe(true);
  });
});

describe('Balance hídrico del Paraná', () => {
  it('conserva la masa: A·Δz = ∫(entra − sale)', () => {
    const p = nueva('normal');
    p.rio.vertidoAuto = false;
    p.rio.consignaVertido = 0.05;
    const z0 = p.rio.zEmbalse;
    correr(p, 120, () => { p.rio.caudal += 20; });
    const dV = (p.rio.zEmbalse - z0) * val('areaEmbalse');
    const balance = p.rio.volEntrante - p.rio.volSaliente;
    expect(Math.abs(dV - balance)).toBeLessThan(1e-6 * p.rio.volEntrante);
  });

  it('la curva de restitución reproduce el salto publicado por la EBY a cota 83', () => {
    let e2 = 0;
    for (const m of SERIE_COTA_83) {
      const salto = 83 - cotaRestitucion(m.caudal);
      e2 += (salto - m.salto) ** 2;
      expect(Math.abs(salto - m.salto)).toBeLessThan(0.25);
    }
    expect(Math.sqrt(e2 / SERIE_COTA_83.length)).toBeLessThan(0.12);
  });

  it('en crecida sube la restitución y cae el salto', () => {
    const normal = nueva('normal').rio;
    const crecida = nueva('crecida').rio;
    expect(crecida.zRestitucion).toBeGreaterThan(normal.zRestitucion + 2);
    expect(crecida.saltoBruto).toBeLessThan(normal.saltoBruto - 2);
  });

  it('con poco río el caudal turbinado queda limitado por lo que entra', () => {
    const p = nueva('pleno');
    p.rio.caudal = 6000;
    p.rio.zEmbalse = p.rio.consigna = 79;
    correr(p, 900);
    expect(p.limNivel).toBeLessThan(0.98);
    expect(p.rio.zEmbalse).toBeGreaterThan(76);
    expect(p.qTurbinado).toBeLessThan(6000 * 1.03);
    // La regulación por nivel conserva el salto: se aprovecha la mayor parte de la energía del río.
    const teorica = 1000 * 9.81 * 6000 * p.rio.saltoBruto;
    expect(p.pGenerada / teorica).toBeGreaterThan(0.75);
    expect(Math.abs(p.frecuencia - 50)).toBeLessThan(1);
  });

  it('el vertido automático sostiene la cota y llena primero Aña Cuá', () => {
    const p = nueva('crecida');
    correr(p, 200);
    expect(Math.abs(p.rio.zEmbalse - COTA_NORMAL)).toBeLessThan(0.3);
    expect(p.rio.qAnaCua).toBeGreaterThan(7500);
    expect(p.rio.qPrincipal).toBeGreaterThan(10000);
    const q = nueva('normal');
    correr(q, 60);
    expect(q.rio.qPrincipal).toBeLessThan(50);
    expect(q.rio.qAnaCua).toBeGreaterThan(1000);
  });

  it('los vertederos entregan su capacidad publicada a cota 84,5', () => {
    expect(capacidadPrincipal(COTA_MAX)).toBeCloseTo(55000, 3);
    expect(capacidadAnaCua(COTA_MAX)).toBeCloseTo(40000, 3);
  });
});

describe('Registro de parámetros', () => {
  it('todo parámetro declara unidad, estado y fuente; los verificados tienen URL', async () => {
    const { FUENTES } = await import('../src/data/parametros');
    for (const [k, p] of Object.entries(PARAMETROS)) {
      expect(p.unidad.length, k).toBeGreaterThan(0);
      expect(Number.isFinite(p.valor), k).toBe(true);
      const f = FUENTES[p.fuente];
      expect(f, k).toBeDefined();
      if (p.estado === 'VERIFICADO') expect(f.url, k).toMatch(/^https:\/\//);
    }
  });
});
