/**
 * Obra civil exterior: casa de máquinas por módulos, vertedero principal (18 vanos), vertedero Aña
 * Cuá (16 vanos) con compuertas que siguen la apertura calculada, y esclusa de navegación.
 */
import * as THREE from 'three';
import { val } from '../data/parametros';
import { aY, PASO, Y_CORONA, Y_PLATAFORMA, Z_SALIDA, Z_TOMA } from './perfil';
import { caja, malla, unir } from './geometria';
import { azar } from './materiales';
import type { Materiales } from './materiales';
import { TEX_AGUA } from './agua';
import { Puntos, Trazos, UNIF_CORTE_EXT } from './particulas';
import { ACCESO, ESCLUSA, MEDIA_CASA, PASO_VANO, X_ANA_CUA, X_PRINCIPAL } from './terreno';
import { xUnidad } from './recorrido';

const N_U = val('nUnidades');
const RAD = Math.PI / 180;
/** Compuerta radial: pivote y radio de la hoja. */
const PIV = { y: 13, z: 5 };
const R_COMP = 18.3;

/** Perfil vertedor tipo Creager y cuenco disipador, en función de la cresta. */
const perfilVertedor = (yc: number): Array<[number, number]> => [
  [-26, -16], [-24.5, yc - 9], [-21.5, yc - 2.4], [-17, yc - 0.35], [-13, yc], [-9, yc - 0.4], [-4, yc - 1.9], [1, yc - 4.6], [6, yc - 8],
  [11, -8 + (yc - 3.5) * 0.4], [16, -9.6], [24, -10], [44, -10], [47, -8.2], [52, -8.2],
];

/** Lámina, espuma y bruma de un vertedero. */
class Vertedero {
  readonly grupo = new THREE.Group();
  private readonly hojas: THREE.InstancedMesh;
  private readonly lamina: THREE.InstancedMesh;
  private readonly uLam;
  private readonly bruma: Puntos;
  private readonly gotas: Trazos;
  private readonly sem: Float32Array;
  private readonly m4 = new THREE.Matrix4();
  private readonly tr = new THREE.Matrix4();
  private readonly n: number;
  private readonly x0: number;
  private apPrevia = -1;
  private fase = 0;

  constructor(mat: Materiales, n: number, x0: number, cresta: number) {
    this.n = n;
    this.x0 = x0;
    const yc = aY(cresta);
    const xs = Array.from({ length: n }, (_, i) => x0 - PASO_VANO * (i + 0.5));
    const prof = perfilVertedor(yc);
    const nP = prof.length - 1;
    const cimacio = malla(1, nP, (u, v, p) => {
      const [z, y] = prof[Math.round(v * nP)];
      p.set((0.5 - u) * PASO_VANO, y, z);
    }, [1.1, 5]);
    // Pilas con nariz, puente de maniobra y puente vial.
    const e = PASO_VANO - val('anchoCompuerta');
    const pilaS = new THREE.Shape([[-30, -16], [-30, Y_CORONA + 0.5], [-4, Y_CORONA + 0.5], [2, 17.5], [13, 15.5], [22, 5], [30, 3], [30, -10], [-30, -16]].map(([z, y]) => new THREE.Vector2(z, y)));
    const pila = new THREE.ExtrudeGeometry(pilaS, { depth: e, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(e / 2 - PASO_VANO / 2, 0, 0);
    const uv = pila.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 16, uv.getY(i) / 16);
    const nariz = new THREE.CylinderGeometry(e / 2, e / 2, Y_CORONA + 16.5, 14, 1, false, Math.PI / 2, Math.PI).translate(-PASO_VANO / 2, (Y_CORONA - 15.5) / 2, -30);
    const obra = unir([cimacio, pila, nariz]);
    const im = new THREE.InstancedMesh(obra, mat.hormigonExt, n);
    const puente = new THREE.InstancedMesh(
      unir([
        caja(PASO_VANO, 1.5, 9, 0, Y_CORONA + 1.2, -22), caja(PASO_VANO, 1, 0.4, 0, Y_CORONA + 2.4, -26.3), caja(PASO_VANO, 1, 0.4, 0, Y_CORONA + 2.4, -17.7),
        caja(PASO_VANO, 1.1, 4.4, 0, Y_CORONA + 0.9, -7.5), caja(4.4, 3, 3.4, -PASO_VANO / 2, Y_CORONA + 2.9, -7.5),
      ]), mat.hormigonExt, n,
    );
    xs.forEach((x, i) => {
      im.setMatrixAt(i, this.m4.makeTranslation(x, 0, 0));
      puente.setMatrixAt(i, this.m4);
    });
    // Pila de cierre en el extremo derecho.
    const cierre = new THREE.Mesh(unir([pila.clone(), nariz.clone(), caja(8, Y_CORONA + 16, 60, -PASO_VANO / 2 - 5.5, (Y_CORONA - 16) / 2, 0)]), mat.hormigonExt);
    cierre.position.x = x0 - PASO_VANO * n;
    const estribo = new THREE.Mesh(caja(20, Y_CORONA + 16, 60, x0 + 9.5, (Y_CORONA - 16) / 2, 0), mat.hormigonExt);
    for (const m of [im, puente, cierre, estribo]) {
      m.castShadow = m.receiveShadow = true;
      this.grupo.add(m);
    }

    // Hoja radial con brazos, construida cerrada; se instancia girada alrededor del pivote.
    const a0 = Math.asin((yc - 0.1 - PIV.y) / R_COMP);
    const a1 = Math.asin((24.6 - PIV.y) / R_COMP);
    const ancho = val('anchoCompuerta') - 0.2;
    const hoja = malla(1, 12, (u, v, p) => {
      const a = a0 + (a1 - a0) * v;
      p.set((u - 0.5) * ancho, R_COMP * Math.sin(a), -R_COMP * Math.cos(a));
    }, [2, 3]);
    const brazos = [-5.4, 5.4].flatMap((x) => [0.2, 0.8].map((f) => {
      const a = a0 + (a1 - a0) * f;
      return new THREE.BoxGeometry(0.7, 0.7, R_COMP - 0.4).translate(0, 0, -R_COMP / 2).rotateX(a).translate(x, 0, 0);
    }));
    this.hojas = new THREE.InstancedMesh(unir([hoja, ...brazos]), mat.compuerta, n);
    this.hojas.castShadow = true;
    this.hojas.frustumCulled = false;
    this.grupo.add(this.hojas);

    // Lámina vertida: la forma sigue el cimacio y se funde con el nivel de restitución calculado.
    const nz = 30;
    const zLam = (v: number) => -8 + 74 * v;
    const yPerfil = (z: number) => {
      let k = 0;
      while (k < nP - 1 && prof[k + 1][0] < z) k++;
      const t = Math.min(1, Math.max(0, (z - prof[k][0]) / (prof[k + 1][0] - prof[k][0])));
      return prof[k][1] + (prof[k + 1][1] - prof[k][1]) * t;
    };
    const lam = malla(3, nz, (u, v, p) => p.set((u - 0.5) * PASO_VANO, yPerfil(zLam(v)), zLam(v)));
    this.uLam = {
      tAgua: TEX_AGUA, uCorte: UNIF_CORTE_EXT, uEsp: { value: 0 }, uF: { value: 0 }, uAv: { value: 0 }, uT: { value: 0 }, uR: { value: 0 },
    };
    this.lamina = new THREE.InstancedMesh(lam, new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      uniforms: this.uLam,
      vertexShader: `
        uniform float uEsp, uF, uT, uR; varying vec3 vP; varying float vV;
        void main(){
          vec4 w = instanceMatrix * vec4(position, 1.);
          float libre = position.y + uEsp * (1. - .35 * smoothstep(-8., 10., position.z));
          float oleaje = sin(w.x * .37 + uT * 2.1) * sin(w.z * .29 - uT * 2.7) + .6 * sin(w.x * .83 - uT * 3.3 + w.z * .5);
          float rodillo = uR + .25 + uF * (1.1 + 1.5 * exp(-pow((w.z - 16.) / 13., 2.)) + oleaje * .9);
          w.y = max(libre, rodillo);
          vP = w.xyz; vV = smoothstep(-8., 66., position.z);
          gl_Position = projectionMatrix * modelViewMatrix * w;
        }`,
      fragmentShader: `
        uniform sampler2D tAgua; uniform float uAv, uF, uCorte; varying vec3 vP; varying float vV;
        void main(){
          if (vP.x > uCorte || uF < .002) discard;
          float a = texture2D(tAgua, vec2(vP.x / 11., vP.z / 58. - uAv)).b;
          float b = texture2D(tAgua, vec2(vP.x / 24. + .37, vP.z / 90. - uAv * .7)).b;
          float m = texture2D(tAgua, vec2(vP.x / 70., vP.z / 130. - uAv * .3)).a;
          float blanco = clamp(.36 + .85 * a * b + .34 * m + .22 * smoothstep(.1, .35, vV), 0., 1.);
          vec3 c = mix(vec3(.24, .20, .10), vec3(.80, .77, .67), blanco * blanco);
          float al = min(1., .72 + uF) * (1. - smoothstep(.62, 1., vV + (1. - m) * .16));
          gl_FragColor = vec4(c, al);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), n);
    xs.forEach((x, i) => this.lamina.setMatrixAt(i, this.m4.makeTranslation(x, 0, 0)));
    this.lamina.frustumCulled = false;
    this.lamina.renderOrder = 2;
    this.grupo.add(this.lamina);

    this.bruma = new Puntos(420, 0xf3ead4, 0, true);
    this.gotas = new Trazos(1100, 0xd9cda8, 0xfff9e8, true);
    this.grupo.add(this.bruma.malla, this.gotas.malla);
    const r = azar(n * 31);
    this.sem = Float32Array.from({ length: 1100 * 4 }, () => r());
    this.fijarApertura(0);
  }

  private fijarApertura(ap: number): void {
    if (Math.abs(ap - this.apPrevia) < 5e-4) return;
    this.apPrevia = ap;
    for (let i = 0; i < this.n; i++) {
      this.m4.makeTranslation(this.x0 - PASO_VANO * (i + 0.5), PIV.y, PIV.z).multiply(this.tr.makeRotationX(ap * 52 * RAD));
      this.hojas.setMatrixAt(i, this.m4);
    }
    this.hojas.instanceMatrix.needsUpdate = true;
  }

  /** `q` y `qMax` en m³/s; la intensidad visual sale de esa relación. */
  actualizar(ap: number, q: number, qMax: number, yR: number, dt: number, presupuesto: number): void {
    this.fijarApertura(ap);
    const f = Math.min(1, q / qMax);
    // Raíz: con poco caudal la espuma ya se nota, como ocurre en la obra real.
    const i = f > 0.0008 ? Math.sqrt(f) : 0;
    const u = this.uLam;
    u.uF.value = i;
    u.uEsp.value = 0.25 + 7 * ap;
    u.uR.value = yR;
    u.uT.value = (u.uT.value + dt) % 1000;
    u.uAv.value = (u.uAv.value + dt * 0.28) % 1000;
    this.lamina.visible = i > 0;
    this.fase = (this.fase + dt) % 3600;

    const largo = this.n * PASO_VANO;
    const s = this.sem;
    const nB = Math.floor(this.bruma.max * presupuesto * Math.min(1, i * 1.5));
    const { p, t } = this.bruma;
    for (let k = 0; k < nB; k++) {
      const vida = 7 + 6 * s[k * 4 + 3];
      const e = (this.fase / vida + s[k * 4 + 2]) % 1;
      p[k * 3] = this.x0 - largo * s[k * 4] + e * 8;
      p[k * 3 + 1] = yR + 1 + (6 + 34 * i) * e * (0.4 + 0.6 * s[k * 4 + 1]);
      p[k * 3 + 2] = 12 + 46 * s[k * 4 + 1] + e * 40;
      t[k * 2] = (13 + 30 * e) * (0.6 + 0.7 * i);
      t[k * 2 + 1] = 0.2 * i * Math.sin(Math.PI * e) * (0.5 + 0.5 * s[k * 4 + 3]);
    }
    this.bruma.subir(nB);

    const nG = Math.floor(this.gotas.max * presupuesto * Math.min(1, i * 1.6));
    const { a, b, c } = this.gotas;
    for (let k = 0; k < nG; k++) {
      const vy = (4 + 9 * s[k * 4 + 1]) * (0.45 + i);
      const vz = 5 + 9 * s[k * 4 + 2];
      const vida = (2 * vy) / 9.81;
      const e = ((this.fase / vida + s[k * 4 + 3] * 7) % 1) * vida;
      const x = this.x0 - largo * s[k * 4];
      const z0 = 6 + 22 * s[k * 4 + 1];
      const o = k * 3;
      const g = Math.max(0, e - 0.09);
      b[o] = a[o] = x;
      b[o + 1] = yR + 0.6 + vy * e - 4.905 * e * e;
      b[o + 2] = z0 + vz * e;
      a[o + 1] = yR + 0.6 + vy * g - 4.905 * g * g;
      a[o + 2] = z0 + vz * g;
      c[o] = 0.55 * Math.min(1, i * 2) * Math.sin((Math.PI * e) / vida);
      c[o + 1] = 0.8;
      c[o + 2] = 0.42;
    }
    this.gotas.subir(nG);
  }
}

export class Represa {
  readonly grupo = new THREE.Group();
  readonly principal: Vertedero;
  readonly anaCua: Vertedero;

  constructor(mat: Materiales) {
    this.casa(mat);
    this.esclusa(mat);
    this.principal = new Vertedero(mat, val('vanosPrincipal'), X_PRINCIPAL, val('crestaPrincipal'));
    this.anaCua = new Vertedero(mat, val('vanosAnaCua'), X_ANA_CUA, val('crestaAnaCua'));
    this.grupo.add(this.principal.grupo, this.anaCua.grupo);
  }

  private sumar(m: THREE.Mesh): void {
    m.castShadow = m.receiveShadow = true;
    this.grupo.add(m);
  }

  private casa(mat: Materiales): void {
    const h = PASO / 2;
    const zd = 15.5;
    // Un módulo por unidad: toma con pilas y tajamares, coronamiento, plataforma y frente de descarga.
    const g = unir([
      caja(PASO, 1.6, 26.5, 0, Y_CORONA - 0.8, -zd - 13.25), caja(PASO, 17, 1.6, 0, 16.7, Z_TOMA + 0.9),
      caja(6, 47, 8, -h, 2.5, Z_TOMA - 3.9), new THREE.CylinderGeometry(3, 3, 47, 14, 1, false, Math.PI / 2, Math.PI).translate(-h, 2.5, Z_TOMA - 7.9),
      caja(1.8, 46, 5, -4.9, 2, Z_TOMA - 2.4), caja(1.8, 46, 5, 4.9, 2, Z_TOMA - 2.4),
      caja(PASO, 1.1, 0.35, 0, Y_CORONA + 0.5, Z_TOMA + 0.4),
      // Plataforma aguas abajo y muro de descarga con contrafuertes.
      caja(PASO, 1.6, Z_SALIDA - zd, 0, Y_PLATAFORMA - 0.8, (Z_SALIDA + zd) / 2),
      caja(PASO, 34, 1.6, 0, -2, Z_SALIDA - 0.9),
      caja(3.4, 34, 3.4, -h, -2, Z_SALIDA + 1.5), caja(1.7, 34, 2.4, -4.7, -2, Z_SALIDA + 1), caja(1.7, 34, 2.4, 4.7, -2, Z_SALIDA + 1),
      caja(PASO, 1.1, 0.35, 0, Y_PLATAFORMA + 0.5, Z_SALIDA - 0.4),
      // Cubierta: lucernario y ventilación.
      caja(PASO - 5, 1.5, 6.5, 0, 34.6, -4), caja(4, 2, 4, 11, 34.8, 9),
    ]);
    const im = new THREE.InstancedMesh(g, mat.hormigonExt, N_U + 2);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < N_U; i++) im.setMatrixAt(i, m4.makeTranslation(xUnidad(i), 0, 0));
    const lado = MEDIA_CASA - (N_U * PASO) / 2;
    [-1, 1].forEach((s, k) => im.setMatrixAt(N_U + k, m4.makeScale(lado / PASO, 1, 1).setPosition(s * (MEDIA_CASA - lado / 2), 0, 0)));
    this.sumar(im);
    // Rejas de la toma y compuertas de servicio.
    const rejas: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 17; k++) rejas.push(new THREE.BoxGeometry(0.22, 13, 0.22).translate(-14 + k * 1.75, 19.4, Z_TOMA - 0.4));
    const ir = new THREE.InstancedMesh(unir(rejas), mat.oscuroExt, N_U);
    for (let i = 0; i < N_U; i++) ir.setMatrixAt(i, m4.makeTranslation(xUnidad(i), 0, 0));
    this.grupo.add(ir);

    // Transformadores de bloque con pórtico de salida: uno cada dos unidades (esquemático).
    const tra = unir([
      new THREE.BoxGeometry(9, 5, 4.6).translate(0, Y_PLATAFORMA + 3, 25), new THREE.BoxGeometry(1.4, 4.2, 6).translate(-6, Y_PLATAFORMA + 2.7, 25), new THREE.BoxGeometry(1.4, 4.2, 6).translate(6, Y_PLATAFORMA + 2.7, 25),
      new THREE.CylinderGeometry(1, 1, 6, 12).rotateZ(Math.PI / 2).translate(0, Y_PLATAFORMA + 7, 25),
      ...[-3, 0, 3].map((x) => new THREE.CylinderGeometry(0.16, 0.42, 3.4, 8).translate(x, Y_PLATAFORMA + 7.4, 27)),
    ]);
    const it = new THREE.InstancedMesh(tra, mat.carcasa, N_U / 2);
    const port = unir([new THREE.BoxGeometry(0.7, 18, 0.7).translate(-13, Y_PLATAFORMA + 9, 33), new THREE.BoxGeometry(0.7, 18, 0.7).translate(13, Y_PLATAFORMA + 9, 33), new THREE.BoxGeometry(27, 1, 0.9).translate(0, Y_PLATAFORMA + 18, 33)]);
    const ip = new THREE.InstancedMesh(port, mat.aceroCivil, N_U / 2);
    for (let i = 0; i < N_U / 2; i++) {
      m4.makeTranslation((xUnidad(i * 2) + xUnidad(i * 2 + 1)) / 2, 0, 0);
      it.setMatrixAt(i, m4);
      ip.setMatrixAt(i, m4);
    }
    this.sumar(it);
    this.sumar(ip);

    // Pórticos grúa sobre el coronamiento.
    for (const x of [-210, 96, 330]) {
      const p = new THREE.Mesh(unir([
        ...[-5.5, 5.5].flatMap((a) => [-36, -19].map((z) => new THREE.BoxGeometry(1.2, 15, 1.2).translate(a, Y_CORONA + 7.5, z))),
        new THREE.BoxGeometry(12.6, 1.8, 1.8).translate(0, Y_CORONA + 15, -36), new THREE.BoxGeometry(12.6, 1.8, 1.8).translate(0, Y_CORONA + 15, -19),
        new THREE.BoxGeometry(1.8, 2.2, 26).translate(-5.5, Y_CORONA + 16, -30), new THREE.BoxGeometry(1.8, 2.2, 26).translate(5.5, Y_CORONA + 16, -30),
        new THREE.BoxGeometry(9, 3.6, 6).translate(0, Y_CORONA + 18.4, -27),
      ]), mat.grua);
      p.position.x = x;
      this.sumar(p);
    }

    // Explanada de acceso y muro de ala hacia la esclusa.
    const { x0, x1, z0, z1, y } = ACCESO;
    this.sumar(new THREE.Mesh(unir([
      caja(x1 - x0, 3, z1 - z0 - 26, (x0 + x1) / 2, y - 1.5, (z0 + z1) / 2 + 13),
      caja(x1 - x0 + 12, Y_CORONA + 20, 26, (x0 + x1) / 2 + 6, (Y_CORONA - 20) / 2, z0 + 13),
      caja(x1 - x0, 32, 2.4, (x0 + x1) / 2, -1.2, z1), caja(4, 32, z1 - Z_SALIDA, x0 + 2, -1.2, (z1 + Z_SALIDA) / 2),
      // Muro de ala entre la casa y el vertedero principal.
      caja(24, Y_CORONA + 20, 78, -MEDIA_CASA - 12, (Y_CORONA - 20) / 2, 1),
      caja(5, 22, 96, -MEDIA_CASA - 11, -5, 86),
    ]), mat.hormigonExt));
    // Edificio de mando en la cabecera.
    this.sumar(new THREE.Mesh(unir([caja(30, 13, 16, 452, y + 6.5, 44), caja(31, 1, 17, 452, y + 13.4, 44)]), mat.hormigonExt));
    const v = new THREE.InstancedMesh(new THREE.BoxGeometry(2.6, 1.7, 0.2), mat.oscuroExt, 18);
    for (let i = 0; i < 18; i++) v.setMatrixAt(i, m4.makeTranslation(440 + (i % 6) * 4.8, y + 2.6 + Math.floor(i / 6) * 4, 52.1));
    this.grupo.add(v);
  }

  private esclusa(mat: Materiales): void {
    const { x, luz, z0, z1 } = ESCLUSA;
    const l = z1 - z0;
    const zc = (z0 + z1) / 2;
    const m = luz / 2;
    this.sumar(new THREE.Mesh(unir([
      caja(11, Y_CORONA + 16, l, x - m - 5.5, (Y_CORONA - 16) / 2, zc), caja(11, Y_CORONA + 16, l, x + m + 5.5, (Y_CORONA - 16) / 2, zc),
      caja(luz, 14, 12, x, -6, z0 + 30),
      caja(8, 9, 10, x - m - 6, Y_CORONA + 4.5, z0 + 30), caja(8, 9, 10, x + m + 6, Y_CORONA + 4.5, z0 + 30),
      caja(8, 9, 10, x - m - 6, Y_CORONA + 4.5, z1 - 22), caja(8, 9, 10, x + m + 6, Y_CORONA + 4.5, z1 - 22),
    ]), mat.hormigonExt));
    // Puertas mitra.
    const hoja = (s: number, z: number, y0: number, y1: number) =>
      new THREE.BoxGeometry(m * 1.06, y1 - y0, 1.4).translate(-m * 0.53, 0, 0).rotateY(s * 0.32).scale(s > 0 ? 1 : -1, 1, 1).translate(x + s * m, (y0 + y1) / 2, z);
    const puertas = new THREE.Mesh(unir([hoja(1, z0 + 30, 0, 25), hoja(-1, z0 + 30, 0, 25), hoja(1, z1 - 22, -12, 25), hoja(-1, z1 - 22, -12, 25)]), mat.compuerta);
    this.sumar(puertas);
  }

  actualizar(apP: number, apA: number, qP: number, qA: number, yR: number, dt: number, presupuesto: number): void {
    this.principal.actualizar(apP, qP, val('capVertPrincipal'), yR, dt, presupuesto);
    this.anaCua.actualizar(apA, qA, val('capVertAnaCua'), yR, dt, presupuesto * 0.7);
  }
}
