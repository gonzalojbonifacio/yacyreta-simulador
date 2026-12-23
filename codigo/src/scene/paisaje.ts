/** Paisaje del Alto Paraná: relieve laterítico, monte ribereño, presas de tierra y líneas de 500 kV. */
import * as THREE from 'three';
import { Y_CORONA, Z_SALIDA, Z_TOMA } from './perfil';
import { malla, unir } from './geometria';
import { PLANO_CIVIL, azar, texturaSuelo } from './materiales';
import type { Materiales } from './materiales';
import { ACCESO, ESCLUSA, LIMITE, PASO_VANO, X_ANA_CUA, X_PRINCIPAL, altura, despejado, enCasa, fractal, lineas, zPresa } from './terreno';

const N_ARBOLES = 5200;
const N_PALMERAS = 900;

const TONOS = {
  lecho: new THREE.Color(0x5d4a2c), arena: new THREE.Color(0xc7a56d), pasto: new THREE.Color(0x7c8243), seco: new THREE.Color(0xa99252),
  monte: new THREE.Color(0x4b5a2e), tierra: new THREE.Color(0xa8522d), escollera: new THREE.Color(0x857c6b), camino: new THREE.Color(0xb96a42),
};

export class Paisaje {
  readonly grupo = new THREE.Group();
  private readonly terreno: THREE.Mesh;
  private readonly arboles: THREE.InstancedMesh[] = [];
  private readonly totales: number[] = [];
  private finura = 0;

  constructor(mat: Materiales) {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: texturaSuelo(), roughness: 1, clippingPlanes: [PLANO_CIVIL], envMapIntensity: 0.4 });
    this.terreno = new THREE.Mesh(new THREE.BufferGeometry(), m);
    this.terreno.receiveShadow = true;
    this.grupo.add(this.terreno);
    this.presas(m);
    this.vegetacion();
    this.lineasElectricas(mat);
    this.poblado();
    this.fijarCalidad(1, 0.65);
  }

  /** `finura` controla la subdivisión del relieve y `arboles` la fracción de vegetación. */
  fijarCalidad(finura: number, arboles: number): void {
    if (finura !== this.finura) {
      this.finura = finura;
      this.terreno.geometry.dispose();
      this.terreno.geometry = mallaTerreno(finura);
    }
    this.arboles.forEach((a, i) => { a.count = Math.floor(this.totales[i] * arboles); });
  }

  private presas(m: THREE.Material): void {
    // Sección: taludes con escollera del lado del embalse, camino de coronamiento y césped aguas abajo.
    const sec: Array<[number, number, THREE.Color]> = [
      [-125, -16, TONOS.escollera], [-14, Y_CORONA - 3, TONOS.escollera], [-6, Y_CORONA, TONOS.escollera], [-5.9, Y_CORONA, TONOS.camino],
      [6, Y_CORONA, TONOS.camino], [6.1, Y_CORONA, TONOS.pasto], [42, 12.5, TONOS.pasto], [48, 12.5, TONOS.seco], [84, -1, TONOS.pasto],
    ];
    const tramo = (x0: number, x1: number, n: number) => {
      const g = malla(sec.length - 1, n, (u, v, p) => {
        const k = Math.round(u * (sec.length - 1));
        const x = x0 + (x1 - x0) * v;
        const z = zPresa(x);
        const d = (zPresa(x + 1) - zPresa(x - 1)) / 2;
        const l = Math.hypot(1, d);
        p.set(x - (d / l) * sec[k][0], sec[k][1], z + sec[k][0] / l);
      }, [3, Math.abs(x1 - x0) / 60]);
      // Color por franja de la sección.
      const c = new Float32Array((n + 1) * sec.length * 3);
      for (let j = 0; j <= n; j++) for (let i = 0; i < sec.length; i++) sec[i][2].toArray(c, (j * sec.length + i) * 3);
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    };
    const dos = m.clone();
    dos.side = THREE.DoubleSide;
    for (const [a, b, n] of [[ESCLUSA.x + 26, LIMITE, 70], [X_ANA_CUA + 12, X_PRINCIPAL - 18 * PASO_VANO - 8, 12], [-LIMITE, X_ANA_CUA - 16 * PASO_VANO - 8, 60]]) {
      const p = new THREE.Mesh(tramo(a, b, n), dos);
      p.receiveShadow = true;
      this.grupo.add(p);
    }
  }

  private vegetacion(): void {
    const r = azar(303);
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const eje = new THREE.Vector3(0, 1, 0);
    const pos = new THREE.Vector3();
    const esc = new THREE.Vector3();
    const col = new THREE.Color();
    const copa = (det: number) => {
      const g = new THREE.IcosahedronGeometry(1, det).toNonIndexed();
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = 0.86 + 0.3 * fractal(p.getX(i) * 2.3 + 5, p.getZ(i) * 2.3 + p.getY(i) * 1.7);
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.78 + 1.25, p.getZ(i) * k);
      }
      g.computeVertexNormals();
      return g;
    };
    const tronco = new THREE.CylinderGeometry(0.09, 0.14, 0.9, 5, 1, true).translate(0, 0.4, 0);
    const arbol = conColor(unir([copa(0), copa(0).rotateY(0.9).scale(0.72, 0.8, 0.72).translate(0.62, 0.05, 0.3), tronco]), (y) => (y < 0.55 ? 0.42 : 0.72 + 0.4 * Math.min(1, (y - 0.5) / 1.4)));
    const hojas: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 9; i++) {
      const g = new THREE.PlaneGeometry(1, 0.2, 2, 1).rotateX(-Math.PI / 2).translate(0.5, 0, 0);
      const p = g.getAttribute('position') as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) p.setY(k, 0.32 * p.getX(k) - 0.62 * p.getX(k) ** 2);
      g.computeVertexNormals();
      hojas.push(g.rotateY((i / 9) * 2 * Math.PI + (i % 2) * 0.2).translate(0, 2.6, 0));
    }
    const palma = conColor(unir([...hojas, new THREE.CylinderGeometry(0.05, 0.08, 2.6, 5, 1, true).translate(0, 1.3, 0)]), (y) => (y < 2.1 ? 0.5 : 0.95));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide, clippingPlanes: [PLANO_CIVIL], clipShadows: true, envMapIntensity: 0.35 });

    const sembrar = (g: THREE.BufferGeometry, n: number, umbral: number, hMin: number, tam: [number, number], tonos: [number, number]) => {
      const im = new THREE.InstancedMesh(g, mat, n);
      const a = new THREE.Color(tonos[0]);
      const b = new THREE.Color(tonos[1]);
      let k = 0;
      for (let t = 0; t < n * 40 && k < n; t++) {
        const cerca = r() < 0.72;
        const x = cerca ? -1900 + r() * 3700 : -LIMITE + r() * 2 * LIMITE;
        const z = cerca ? 40 + r() * 1700 : -2900 + r() * 5600;
        if (despejado(x, z) || fractal(x / 260 + 9, z / 260 + 4) < umbral + (r() - 0.5) * 0.16) continue;
        const y = altura(x, z);
        const isla = z < 0 && zPresa(x) - z > 60;
        if (y < (isla ? 25.5 : hMin)) continue;
        const s = tam[0] + (tam[1] - tam[0]) * r() ** 1.6;
        pos.set(x, y - 0.4, z);
        esc.set(s * (0.85 + r() * 0.4), s * (0.8 + r() * 0.5), s * (0.85 + r() * 0.4));
        im.setMatrixAt(k, m4.compose(pos, q.setFromAxisAngle(eje, r() * 6.283), esc));
        im.setColorAt(k, col.copy(a).lerp(b, r()));
        k++;
      }
      im.count = k;
      im.castShadow = true;
      im.frustumCulled = false;
      this.arboles.push(im);
      this.totales.push(k);
      this.grupo.add(im);
    };
    sembrar(arbol, N_ARBOLES, 0.47, 3.4, [4.2, 9], [0x5d6e33, 0x8a8a41]);
    sembrar(palma, N_PALMERAS, 0.4, 3.2, [3.2, 5], [0x7f8a42, 0xa29a4e]);
  }

  /** Playa de 500 kV y corredor de líneas hacia la margen izquierda. */
  private lineasElectricas(mat: Materiales): void {
    const patas = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => new THREE.CylinderGeometry(0.16, 0.3, 40, 4).rotateZ(a * 0.075).rotateX(-b * 0.075).translate(a * 2.6, 20, b * 2.6));
    const torre = unir([
      ...patas,
      ...[8, 16, 24, 31].flatMap((y) => { const w = 7.8 * (1 - y / 52); return [new THREE.BoxGeometry(w, 0.2, 0.2).translate(0, y, w / 2), new THREE.BoxGeometry(w, 0.2, 0.2).translate(0, y, -w / 2), new THREE.BoxGeometry(0.2, 0.2, w).translate(w / 2, y, 0), new THREE.BoxGeometry(0.2, 0.2, w).translate(-w / 2, y, 0)]; }),
      new THREE.BoxGeometry(0.5, 0.9, 27).translate(0, 39, 0), new THREE.BoxGeometry(1.2, 6, 1.2).translate(0, 42, 0), new THREE.BoxGeometry(0.4, 0.5, 16).translate(0, 45, 0),
    ]);
    const cad = [[700, 175], [980, 300], [1310, 430], [1690, 560], [2110, 660], [2560, 750], [3060, 840]];
    const im = new THREE.InstancedMesh(torre, mat.aceroCivil, cad.length * 2);
    const m4 = new THREE.Matrix4();
    const pts: number[] = [];
    const catenaria = (a: THREE.Vector3, b: THREE.Vector3, f: number) => {
      const n = 14;
      for (let i = 0; i < n; i++)
        for (const t of [i / n, (i + 1) / n]) pts.push(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t - 4 * f * t * (1 - t), a.z + (b.z - a.z) * t);
    };
    const A = new THREE.Vector3();
    const B = new THREE.Vector3();
    for (let c = 0; c < 2; c++) {
      const dz = c * 62;
      const giro = Math.atan2(-(cad[2][1] - cad[0][1]), cad[2][0] - cad[0][0]);
      cad.forEach(([x, z], i) => {
        const y = altura(x, z + dz);
        im.setMatrixAt(c * cad.length + i, m4.makeRotationY(giro).setPosition(x, y, z + dz));
        if (i === 0) return;
        const [x0, z0] = cad[i - 1];
        for (const s of [-12.5, 0, 12.5]) {
          catenaria(A.set(x0, altura(x0, z0 + dz) + 36, z0 + dz + s), B.set(x, y + 36, z + dz + s), 11);
        }
      });
      // Tramo desde los pórticos de la plataforma de transformadores.
      for (const s of [-12.5, 0, 12.5]) catenaria(A.set(392, 33, 27 + s * 0.3), B.set(cad[0][0], altura(cad[0][0], cad[0][1] + dz) + 36, cad[0][1] + dz + s), 9);
    }
    im.castShadow = true;
    this.grupo.add(im);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const l = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x4a463a, transparent: true, opacity: 0.7, clippingPlanes: [PLANO_CIVIL] }));
    this.grupo.add(l);

    // Estación transformadora esquemática en la margen izquierda.
    const portico = unir([new THREE.BoxGeometry(0.7, 17, 0.7).translate(0, 8.5, -11), new THREE.BoxGeometry(0.7, 17, 0.7).translate(0, 8.5, 11), new THREE.BoxGeometry(0.9, 1.1, 23).translate(0, 17, 0), new THREE.BoxGeometry(5, 4, 4).translate(8, 2, -5), new THREE.BoxGeometry(5, 4, 4).translate(8, 2, 5)]);
    const est = new THREE.InstancedMesh(portico, mat.aceroCivil, 24);
    for (let i = 0; i < 24; i++) {
      const x = 760 + (i % 6) * 26;
      const z = 60 + Math.floor(i / 6) * 25;
      est.setMatrixAt(i, m4.makeTranslation(x, Math.max(6, altura(x, z)), z));
    }
    est.castShadow = true;
    this.grupo.add(est);
  }

  private poblado(): void {
    const r = azar(17);
    const n = 130;
    const casa = unir([new THREE.BoxGeometry(11, 3.4, 8).translate(0, 1.7, 0), new THREE.ConeGeometry(7.6, 2.6, 4, 1).rotateY(Math.PI / 4).scale(1.05, 1, 0.8).translate(0, 4.6, 0)]);
    const im = new THREE.InstancedMesh(casa, new THREE.MeshStandardMaterial({ roughness: 0.95, clippingPlanes: [PLANO_CIVIL] }), n);
    const m4 = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const x = 1560 + (i % 13) * 58 + r() * 20;
      const z = 940 + Math.floor(i / 13) * 62 + r() * 18;
      im.setMatrixAt(i, m4.makeRotationY(r() < 0.5 ? 0 : Math.PI / 2).setPosition(x, altura(x, z), z));
      im.setColorAt(i, c.set([0xd9c9a6, 0xc58d63, 0xe5dcc4, 0xb0593a][Math.floor(r() * 4)]));
    }
    this.grupo.add(im);
  }
}

/** Agrega un factor de luminosidad por vértice en función de la altura. */
function conColor(g: THREE.BufferGeometry, f: (y: number) => number): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  const c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) c.fill(f(p.getY(i)), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function mallaTerreno(finura: number): THREE.BufferGeometry {
  const xs = lineas(-250, 1500, 25 / finura, 170 / finura, [-408, 408, ACCESO.x1, ESCLUSA.x - 34, ESCLUSA.x + 34, -LIMITE, LIMITE]);
  const zs = lineas(60, 700, 20 / finura, 170 / finura, [Z_TOMA, Z_SALIDA, ACCESO.z1, ACCESO.z0 - 0.5, 66, 120, -LIMITE, LIMITE]);
  const nx = xs.length;
  const nz = zs.length;
  const pos = new Float32Array(nx * nz * 3);
  const col = new Float32Array(nx * nz * 3);
  const uv = new Float32Array(nx * nz * 2);
  const idx: number[] = [];
  const c = new THREE.Color();
  for (let j = 0, k = 0; j < nz; j++)
    for (let i = 0; i < nx; i++, k++) {
      const x = xs[i];
      const z = zs[j];
      // En los bordes del bloque se toma la altura de afuera, para que el hueco quede limpio.
      const y = altura(x, z === Z_TOMA && Math.abs(x) <= 408 ? z - 1 : z === Z_SALIDA && Math.abs(x) <= 408 ? z + 1 : z);
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = z;
      uv[k * 2] = x / 85;
      uv[k * 2 + 1] = z / 85;
      const n = fractal(x / 170 + 9, z / 170 + 4);
      const f = fractal(x / 46, z / 46);
      const rel = z < zPresa(x) - 40 ? y - 23 : y;
      if (rel < 0.4) c.copy(TONOS.lecho);
      else if (rel < 2.6) c.copy(TONOS.arena).lerp(TONOS.seco, Math.max(0, (rel - 1.4) / 1.2));
      else {
        c.copy(TONOS.pasto).lerp(TONOS.seco, Math.min(1, Math.max(0, (f - 0.32) * 1.9)));
        c.lerp(TONOS.monte, Math.min(0.85, Math.max(0, (n - 0.45) * 5)));
        c.lerp(TONOS.tierra, Math.min(0.9, Math.max(0, (fractal(x / 95 + 31, z / 95 - 8) - 0.6) * 9)));
      }
      if (x > 408 && x < 1000 && z > -40 && z < 300 && y > 4) c.lerp(TONOS.tierra, 0.55 + 0.35 * f);
      c.toArray(col, k * 3);
      if (i + 1 >= nx || j + 1 >= nz) continue;
      if (enCasa((x + xs[i + 1]) / 2, (z + zs[j + 1]) / 2)) continue;
      idx.push(k, k + nx, k + 1, k + 1, k + nx, k + nx + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
