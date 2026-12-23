/** Relieve y recorrido de cámara: sin valores inválidos, sin atravesar terreno ni muros. */
import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Recorrido, xUnidad } from '../src/scene/recorrido';
import { altura, lineas } from '../src/scene/terreno';

describe('Relieve', () => {
  it('es finito, queda debajo del coronamiento cerca de la obra y sumergido frente a la toma', () => {
    for (let x = -3600; x <= 3600; x += 93) for (let z = -3600; z <= 3600; z += 97) expect(Number.isFinite(altura(x, z))).toBe(true);
    for (let i = 0; i < 20; i++) {
      expect(altura(xUnidad(i), -39)).toBeLessThan(-12);
      expect(altura(xUnidad(i), 43)).toBeLessThan(-24);
      expect(altura(xUnidad(i), 200)).toBeLessThan(-10);
    }
  });
  it('la grilla incluye los quiebres exactos en orden creciente', () => {
    const g = lineas(0, 700, 20, 170, [-38, 42]);
    expect([...g]).toContain(-38);
    expect([...g]).toContain(42);
    for (let i = 1; i < g.length; i++) expect(g[i]).toBeGreaterThan(g[i - 1]);
  });
});

describe('Recorrido de cámara', () => {
  it('es continuo de 0 a 3 y no se mete bajo tierra, para la primera y la última unidad', () => {
    for (const unidad of [0, 10, 19]) {
      const cam = new THREE.PerspectiveCamera();
      const r = new Recorrido(cam);
      const prev = new THREE.Vector3();
      for (let k = 0; k <= 1500; k++) {
        const t = (k / 1500) * 3;
        r.ubicar(t, unidad);
        r.actualizar(0);
        const p = cam.position;
        expect(Number.isFinite(p.x + p.y + p.z + cam.fov)).toBe(true);
        if (t < 0.8) expect(p.y).toBeGreaterThan(altura(p.x, p.z) + 3);
        // Un milésimo de recorrido nunca es un salto de cámara.
        if (k > 0) expect(p.distanceTo(prev)).toBeLessThan(16);
        prev.copy(p);
      }
    }
  });
  it('dentro de la nave la órbita no atraviesa piso, techo ni muros', () => {
    const cam = new THREE.PerspectiveCamera();
    const r = new Recorrido(cam);
    r.ubicar(1, 9);
    for (const [dx, dy] of [[9, 0], [-9, 0], [0, 9], [0, -9], [5, 5], [-5, -5]]) {
      r.orbitar(dx, dy);
      for (let i = 0; i < 90; i++) r.actualizar(0.05);
      expect(cam.position.y).toBeGreaterThan(10.4);
      expect(cam.position.y).toBeLessThan(30.5);
      expect(Math.abs(cam.position.z)).toBeLessThan(12.4);
    }
  });
});
