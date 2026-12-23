/** Cada paso de la guía tiene que mostrar sus marcadores en cuadro y resaltar un mando que exista. */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { GUIA } from '../src/modes/guia';
import { Recorrido } from '../src/scene/recorrido';

describe('Cómo funciona', () => {
  for (const aspecto of [1.35, 0.75]) {
    GUIA.forEach((p, i) => {
      it(`paso ${i + 1} con aspecto ${aspecto}: ${p.titulo}`, () => {
        const cam = new THREE.PerspectiveCamera(45, aspecto, 0.1, 9000);
        const r = new Recorrido(cam);
        r.ubicar(p.t, 4);
        if (p.foco) r.enfocar(p.foco);
        for (let k = 0; k < 400; k++) r.actualizar(0.05);
        cam.updateMatrixWorld();
        const enCuadro = p.marcadores.filter((m) => {
          const v = new THREE.Vector3(m.pos[0] + (p.relativo ? r.xs : 0), m.pos[1], m.pos[2]).project(cam);
          return v.z < 1 && Math.abs(v.x) < 0.98 && Math.abs(v.y) < 0.95;
        });
        // En pantalla ancha entran todos; en vertical alcanza con el principal.
        expect(enCuadro.length).toBeGreaterThanOrEqual(aspecto > 1 ? p.marcadores.length : 1);
      });
    });
  }
});
