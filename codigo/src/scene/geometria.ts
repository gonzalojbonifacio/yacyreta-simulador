/** Geometría procedural de la máquina y del pasaje hidráulico (BufferGeometry por código). */
import * as THREE from 'three';
import {
  ASP, N_ASP, N_PLANTA, PARED, R_ANILLO, R_CUBO, R_PALA, Y_ANILLO_INF, Y_ANILLO_SUP, Z_CAMARA, Z_TOMA,
  pisoCamara, pisoToma, semiAnchoToma, superelipse, techoCamara, techoToma,
} from './perfil';

/** Malla rectangular nu × nv a partir de una función de posición. */
export function malla(
  nu: number, nv: number, f: (u: number, v: number, p: THREE.Vector3) => void, escalaUV: [number, number] = [1, 1], cerrarU = false,
): THREE.BufferGeometry {
  const pos = new Float32Array((nu + 1) * (nv + 1) * 3);
  const uv = new Float32Array((nu + 1) * (nv + 1) * 2);
  const idx: number[] = [];
  const p = new THREE.Vector3();
  let k = 0;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++, k++) {
      f(i / nu, j / nv, p);
      pos[k * 3] = p.x;
      pos[k * 3 + 1] = p.y;
      pos[k * 3 + 2] = p.z;
      uv[k * 2] = (i / nu) * escalaUV[0];
      uv[k * 2 + 1] = (j / nv) * escalaUV[1];
      if (i < nu && j < nv) {
        const a = k;
        const b = k + 1;
        const c = k + nu + 1;
        const d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (cerrarU) {
    // Promedia normales en la costura para que no se vea la unión.
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    for (let j = 0; j <= nv; j++) {
      const a = j * (nu + 1);
      const b = a + nu;
      p.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
      n.setXYZ(a, p.x, p.y, p.z);
      n.setXYZ(b, p.x, p.y, p.z);
    }
  }
  return g;
}

/** Une geometrías indexadas o no en una sola (posición, normal, uv). */
export function unir(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const partes = gs.map((g) => (g.index ? g.toNonIndexed() : g));
  const n = partes.reduce((s, g) => s + g.getAttribute('position').count, 0);
  const pos = new Float32Array(n * 3);
  const nor = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of partes) {
    const c = g.getAttribute('position').count;
    pos.set(g.getAttribute('position').array as Float32Array, o * 3);
    nor.set(g.getAttribute('normal').array as Float32Array, o * 3);
    const u = g.getAttribute('uv');
    if (u) uv.set(u.array as Float32Array, o * 2);
    o += c;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}

/** Caja con UV en metros, para que la textura de hormigón conserve escala. */
export function caja(w: number, h: number, d: number, x = 0, y = 0, z = 0, esc = 16): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  const n = g.getAttribute('normal');
  for (let i = 0; i < uv.count; i++) {
    const su = Math.abs(n.getX(i)) > 0.5 ? d : w;
    const sv = Math.abs(n.getY(i)) > 0.5 ? d : h;
    uv.setXY(i, (uv.getX(i) * su) / esc, (uv.getY(i) * sv) / esc);
  }
  g.translate(x, y, z);
  return g;
}

/** β de referencia con el que se talla la pala; el servo gira la pieza respecto de este ángulo. */
export const BETA_REF = 28;

/**
 * Pala Kaplan con torsión hidrodinámica: el ángulo respecto del plano de rotación baja del cubo a
 * la punta según el triángulo de velocidades. Los bordes caen sobre esferas concéntricas, así la
 * pala puede pivotar sin tocar ni el cubo ni la garganta. El eje de giro es +X local.
 */
export function geometriaPala(nr: number, nc: number): THREE.BufferGeometry {
  const cara = (signo: number) =>
    malla(nc, nr, (u, v, p) => {
      const ro = R_CUBO * 0.93 + (R_PALA - R_CUBO * 0.93) * v;
      const vr = (ro - R_CUBO) / (R_PALA - R_CUBO);
      // Ángulo de flujo: tan γ = V_m/(ω·r), con V_m ≈ 14 m/s y ω = 7,48 rad/s.
      const gam = Math.atan(18.2 / (7.48 * Math.max(ro, 1.9)));
      const cuerda = 2.75 + 2.75 * Math.pow(Math.max(0, vr), 0.85);
      const redondeo = 1 - 0.13 * Math.pow(Math.max(0, vr), 8);
      const c = (u - 0.5) * cuerda * redondeo;
      const t = u;
      const esp = (0.3 - 0.2 * Math.max(0, vr)) * 2.6 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t * t * t - 0.1036 * t ** 4);
      const comba = 0.055 * cuerda * 4 * t * (1 - t);
      const h = -c * Math.sin(gam) + (comba + signo * esp) * Math.cos(gam);
      const s = c * Math.cos(gam) + (comba + signo * esp) * Math.sin(gam) * 0.4;
      const a = s / ro;
      p.set(Math.cos(a) * ro, h, Math.sin(a) * ro).setLength(ro);
    }, [2, 2]);
  return unir([cara(1), cara(-1)]);
}

/** Álabe directriz: perfil simétrico con cuerda sobre +X y pivote en el origen. */
export function geometriaDirectriz(alto: number, cuerda: number, espesor: number, n = 14): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const e = (t: number) => espesor * 2.9 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1015 * t ** 4);
  for (let i = 0; i <= n; i++) {
    const t = (i / n) ** 1.6;
    const x = (t - 0.46) * cuerda;
    if (i === 0) s.moveTo(x, 0);
    else s.lineTo(x, e(t));
  }
  for (let i = n - 1; i > 0; i--) {
    const t = (i / n) ** 1.6;
    s.lineTo((t - 0.46) * cuerda, -e(t));
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: alto, bevelEnabled: false, curveSegments: 1 });
  g.rotateX(-Math.PI / 2);
  g.translate(0, -alto / 2, 0);
  return g;
}

/** Superficies interiores del pasaje: toma, cámara semiespiral y tubo de aspiración. */
export function geometriaPasaje(): THREE.BufferGeometry {
  const partes: THREE.BufferGeometry[] = [];
  const nz = 16;
  const zt = (u: number) => Z_TOMA + (Z_CAMARA - Z_TOMA) * u;
  partes.push(
    malla(nz, 1, (u, v, p) => p.set((v * 2 - 1) * semiAnchoToma(zt(u)), techoToma(zt(u)), zt(u)), [1.5, 1.8]),
    malla(nz, 1, (u, v, p) => p.set((1 - v * 2) * semiAnchoToma(zt(u)), pisoToma(zt(u)), zt(u)), [1.5, 1.8]),
    malla(nz, 1, (u, v, p) => p.set(-semiAnchoToma(zt(u)), pisoToma(zt(u)) + (techoToma(zt(u)) - pisoToma(zt(u))) * v, zt(u)), [1.5, 1]),
    malla(nz, 1, (u, v, p) => p.set(semiAnchoToma(zt(u)), techoToma(zt(u)) + (pisoToma(zt(u)) - techoToma(zt(u))) * v, zt(u)), [1.5, 1]),
  );
  const pared = (u: number, p: THREE.Vector3) => {
    const f = u * N_PLANTA;
    const k = Math.min(N_PLANTA - 1, Math.floor(f));
    const t = f - k;
    p.x = PARED[k * 2] + (PARED[k * 2 + 2] - PARED[k * 2]) * t;
    p.z = PARED[k * 2 + 1] + (PARED[k * 2 + 3] - PARED[k * 2 + 1]) * t;
  };
  partes.push(
    malla(N_PLANTA, 2, (u, v, p) => {
      pared(u, p);
      p.y = pisoCamara(p.z) + (techoCamara(p.z) - pisoCamara(p.z)) * v;
    }, [4, 0.5]),
  );
  // Piso y techo: lazo exterior (pared + borde de la toma) hacia el anillo del predistribuidor.
  for (const techo of [true, false]) {
    partes.push(
      malla(96, 6, (u, v, p) => {
        if (u < 0.78) pared(u / 0.78, p);
        else {
          p.x = 13 - ((u - 0.78) / 0.22) * 26;
          p.z = Z_CAMARA;
        }
        const th = Math.atan2(p.z, p.x);
        const ye = techo ? techoCamara(p.z) : pisoCamara(p.z);
        const yi = techo ? Y_ANILLO_SUP : Y_ANILLO_INF;
        p.x += (R_ANILLO * Math.cos(th) - p.x) * v;
        p.z += (R_ANILLO * Math.sin(th) - p.z) * v;
        p.y = ye + (yi - ye) * v;
      }, [5, 0.7]),
    );
  }
  // Tubo de aspiración: barrido de superelipses a lo largo del codo.
  partes.push(
    malla(48, N_ASP, (u, v, p) => {
      const o = Math.round(v * N_ASP) * 7;
      const psi = u * 2 * Math.PI;
      const f = superelipse(psi, ASP[o + 6]);
      const n = f * ASP[o + 4] * Math.sin(psi);
      p.set(f * ASP[o + 5] * Math.cos(psi), ASP[o + 1] + ASP[o + 2] * n, ASP[o] - ASP[o + 3] * n);
    }, [4, 5], true),
  );
  return unir(partes);
}

/** Tajamar con nariz redondeada, extruido en vertical entre dos curvas de piso y techo. */
export function geometriaTajamar(
  x: number, z0: number, z1: number, esp: number, piso: (z: number) => number, techo: (z: number) => number,
): THREE.BufferGeometry {
  const n = 18;
  const ancho = (t: number) => (esp / 2) * Math.min(1, Math.sqrt(Math.min(1, t * 9)), 0.25 + 0.75 * Math.min(1, (1 - t) * 6));
  const lado = (s: number) =>
    malla(n, 1, (u, v, p) => {
      const z = z0 + (z1 - z0) * u;
      p.set(x + s * ancho(u), piso(z) + (techo(z) - piso(z)) * (s > 0 ? v : 1 - v), z);
    }, [1.4, 0.8]);
  return unir([lado(1), lado(-1)]);
}

/** Malla plana en el plano x = 0 a partir de un contorno (z, y), con UV en metros. */
export function geometriaCorte(contornos: Array<Array<[number, number]>>, escala = 9): THREE.BufferGeometry {
  const gs = contornos.map((c) => {
    const s = new THREE.Shape(c.map(([z, y]) => new THREE.Vector2(z, y)));
    const g = new THREE.ShapeGeometry(s, 1);
    const p = g.getAttribute('position') as THREE.BufferAttribute;
    const n = g.getAttribute('normal') as THREE.BufferAttribute;
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const z = p.getX(i);
      const y = p.getY(i);
      p.setXYZ(i, 0, y, z);
      n.setXYZ(i, 1, 0, 0);
      uv.setXY(i, z / escala, y / escala);
    }
    return g;
  });
  return unir(gs);
}
