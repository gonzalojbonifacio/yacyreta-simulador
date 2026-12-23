/**
 * Relieve esquemático alrededor de la presa: función pura de altura, sin Three.js.
 * Mirando aguas abajo (+z), −x es la margen derecha (Paraguay) y +x la izquierda (Argentina).
 * Las distancias entre obras están comprimidas; los niveles sí son cotas reales (y = msnm − 60).
 */
import { Y_CORONA, Z_SALIDA, Z_TOMA } from './perfil';

export const MEDIA_CASA = 408;
/** Vertedero principal y vertedero Aña Cuá: borde derecho (x mayor) y paso entre vanos. */
export const PASO_VANO = 19.2;
export const X_PRINCIPAL = -432;
export const X_ANA_CUA = -1252;
export const LIMITE = 3600;
/** Explanada de acceso y esclusa, junto a la cabecera este de la casa de máquinas. */
export const ACCESO = { x0: 408, x1: 520, z0: -38, z1: 62, y: 15 };
export const ESCLUSA = { x: 556, luz: 27, z0: -70, z1: 236 };

const suave = (a: number, b: number, x: number): number => {
  const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
  return t * t * (3 - 2 * t);
};

function mezcla(i: number, j: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
/** Ruido de valor 2D en [0, 1]. */
export function ruido(x: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = suave(0, 1, x - i);
  const v = suave(0, 1, z - j);
  const a = mezcla(i, j) + (mezcla(i + 1, j) - mezcla(i, j)) * u;
  const b = mezcla(i, j + 1) + (mezcla(i + 1, j + 1) - mezcla(i, j + 1)) * u;
  return a + (b - a) * v;
}
export const fractal = (x: number, z: number): number =>
  ruido(x, z) * 0.55 + ruido(x * 2.1 + 7, z * 2.1 - 3) * 0.28 + ruido(x * 4.3 - 11, z * 4.3 + 5) * 0.17;

/** Eje de las presas de tierra: rectas en el centro y curvadas hacia el embalse en los extremos. */
export function zPresa(x: number): number {
  if (x > 1300) return -20 - 0.00042 * (x - 1300) ** 2;
  if (x < -2100) return -20 - 0.0005 * (x + 2100) ** 2;
  return -20;
}

const ISLAS: ReadonlyArray<readonly [number, number, number, number]> = [
  [150, 980, 80, 260], [-330, 1560, 120, 420], [-560, 760, 46, 150], [330, 1700, 90, 330],
];
const ISLAS_EMBALSE: ReadonlyArray<readonly [number, number, number, number]> = [
  [-1100, -1500, 420, 190], [900, -2200, 520, 240], [-2300, -2600, 600, 260], [250, -1250, 170, 80],
];

/** Distancia aproximada hacia adentro del cauce más cercano (positiva = agua). */
function dentroCauce(x: number, z: number): number {
  const izq = 604 + 0.1 * z + 60 * Math.sin(z / 420);
  const der = -806 - 0.12 * z - 60 * Math.sin(z / 350);
  const principal = Math.min(x - der, izq - x);
  const xc = X_ANA_CUA - 154 - 0.1 * z + 55 * Math.sin(z / 310);
  const anaCua = 184 + 0.02 * z - Math.abs(x - xc);
  let d = Math.max(principal, anaCua);
  for (const [cx, cz, rx, rz] of ISLAS) {
    const e = Math.sqrt(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2);
    d = Math.min(d, (e - 1) * rx);
  }
  return d;
}

/** Altura del terreno (m, y = msnm − 60). */
export function altura(x: number, z: number): number {
  const { x0, x1, z0, z1, y } = ACCESO;
  if (x >= x0 && x <= x1 && z >= z0 && z <= z1) return y - 0.6;
  if (Math.abs(x - ESCLUSA.x) < 34 && z > ESCLUSA.z0 && z < ESCLUSA.z1 + 20) return -13;
  const lado = z - zPresa(x);
  const n1 = fractal(x / 420 + 3, z / 420);
  const n2 = fractal(x / 70, z / 70);
  let lecho = -19 + 3 * n2;
  for (const [cx, cz, rx, rz] of ISLAS_EMBALSE) {
    const e = Math.sqrt(((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2) + (n2 - 0.5) * 0.5;
    lecho += (28 + 5 * n1 - lecho) * (1 - suave(0.8, 1.12, e));
  }
  // Costa lejana del embalse.
  const costa = suave(2900, 3500, Math.abs(x) + 220 * n1) + suave(2900, 3500, -z + 260 * n1);
  lecho += (30 + 10 * n1 - lecho) * Math.min(1, costa);
  if (lado < -30 || (x > X_ANA_CUA - 16 * PASO_VANO - 30 && x < X_PRINCIPAL + 24 && z < 0 && dentroCauce(x, 0) > 40)) return lecho;

  const tierra = 6.5 + 9 * n1 + 2.4 * n2;
  const d = dentroCauce(x, Math.max(z, 0)) + (n2 - 0.5) * 60 * suave(120, 400, z);
  let fondo = -15 - 2 * n2;
  // Fosa de restitución al pie de la casa de máquinas.
  if (Math.abs(x) < MEDIA_CASA) {
    if (z < 66) fondo = -32 + 2 * suave(Z_SALIDA, 66, z);
    else if (z < 120) fondo = -30 + 14 * ((z - 66) / 54);
  }
  let h = tierra + (fondo - tierra) * suave(-26, 44, d);
  if (lado < 30) h = lecho + (h - lecho) * suave(-30, 30, lado);
  return Math.min(h, Y_CORONA - 4);
}

/** Hueco que ocupa el bloque de la casa de máquinas: ahí no hay terreno. */
export const enCasa = (x: number, z: number): boolean => Math.abs(x) < MEDIA_CASA && z > Z_TOMA && z < Z_SALIDA;

/** Zonas de obra donde no crecen árboles. */
export function despejado(x: number, z: number): boolean {
  if (z < zPresa(x) + 74 && z > zPresa(x) - 130) return true;
  if (x > 380 && x < 1250 && z > -140 && z < 330) return true;
  return false;
}

/** Coordenadas de grilla: paso fino cerca del centro, creciente hacia afuera, con quiebres exactos. */
export function lineas(centro: number, medio: number, fino: number, grueso: number, exactas: number[]): Float32Array {
  const v: number[] = [];
  for (const s of [1, -1]) {
    let x = centro;
    while (s * x < LIMITE) {
      v.push(x);
      const lejos = Math.max(0, Math.abs(x - centro) - medio);
      x += s * Math.min(grueso, fino + lejos * 0.075);
    }
    v.push(s * LIMITE);
  }
  for (const e of exactas) v.push(e);
  v.sort((a, b) => a - b);
  const out = v.filter((x, i) => i === 0 || x - v[i - 1] > 0.01);
  // Un quiebre exacto reemplaza a la línea fina que le quede pegada.
  const lim = out.filter((x) => exactas.includes(x) || exactas.every((e) => Math.abs(e - x) > fino * 0.3));
  return Float32Array.from(lim);
}
