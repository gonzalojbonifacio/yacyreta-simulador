/**
 * Unidad inspeccionada en detalle: rodete Kaplan con palas articuladas, 24 directrices, eje,
 * generador de 84 polos, superficies del pasaje y cara de corte del bloque de hormigón.
 * Es una sola instancia que se traslada a la unidad elegida (las otras 19 se simulan sin dibujar
 * su interior).
 */
import * as THREE from 'three';
import { val } from '../data/parametros';
import {
  LUZ, R_ANILLO, R_CUBO, R_DIR, R_FIJO0, R_FIJO1, R_GARGANTA, R_PALA, YD0, YD1, Y_ANILLO_INF, Y_ANILLO_SUP, Y_BASE, Y_CORONA,
  Y_PISO_SALA, Y_PLATAFORMA, Y_RODETE, Y_TECHO, Z_CAMARA, Z_SALIDA, Z_TOMA, anguloDirectriz, contornoAspiracion,
  pisoCamara, pisoToma, techoCamara, techoToma,
} from './perfil';
import { BETA_REF, geometriaCorte, geometriaDirectriz, geometriaPala, geometriaPasaje, geometriaTajamar, unir } from './geometria';
import type { Materiales } from './materiales';

const N_DIR = val('nDirectrices');
const N_PALAS = val('nPalas');
const N_POLOS = val('paresPolos') * 2;
const Y_ROTOR = 4.0;
const R_ROTOR = val('diametroRotor') / 2;
const R_ESTATOR = val('diametroEstator') / 2;

export class UnidadDetalle {
  /** Máquina: acompaña a la unidad elegida. */
  readonly maquina = new THREE.Group();
  /** Pasaje hidráulico: acompaña a la unidad elegida. */
  readonly pasaje = new THREE.Group();
  /** Cara de corte: acompaña al plano de seccionamiento. */
  readonly corte = new THREE.Group();

  private readonly rotor = new THREE.Group();
  private readonly palas: THREE.Object3D[] = [];
  private readonly directrices: THREE.InstancedMesh;
  private readonly manivelas: THREE.InstancedMesh;
  private readonly bielas: THREE.InstancedMesh;
  private readonly anilloReg: THREE.Mesh;
  private readonly aguaCorte: THREE.Mesh;
  private readonly aguaArriba: THREE.Mesh;
  private readonly aguaAbajo: THREE.Mesh;
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly eje = new THREE.Vector3(0, 1, 0);
  private readonly pos = new THREE.Vector3();
  private readonly esc = new THREE.Vector3(1, 1, 1);
  private aPrevio = -1;

  constructor(mat: Materiales) {
    this.armarRotor(mat);
    this.armarFijos(mat);

    // Distribuidor articulado.
    const gDir = geometriaDirectriz(YD1 - YD0, 1.86, 0.3);
    this.directrices = new THREE.InstancedMesh(gDir, mat.directriz, N_DIR);
    const munon = new THREE.CylinderGeometry(0.17, 0.17, 1.7, 10).translate(0, YD1 + 0.8, 0);
    const palanca = new THREE.BoxGeometry(1.0, 0.22, 0.34).translate(0.42, YD1 + 1.55, 0);
    this.manivelas = new THREE.InstancedMesh(unir([munon, palanca]), mat.acero, N_DIR);
    this.bielas = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.13, 0.17), mat.bronce, N_DIR);
    this.anilloReg = new THREE.Mesh(
      new THREE.LatheGeometry([[4.25, -0.2], [4.75, -0.2], [4.75, 0.24], [4.25, 0.24], [4.25, -0.2]].map(([r, y]) => new THREE.Vector2(r, y)), 64),
      mat.grua,
    );
    this.anilloReg.position.y = YD1 + 1.55;
    this.maquina.add(this.directrices, this.manivelas, this.bielas, this.anilloReg);
    this.directrices.frustumCulled = this.manivelas.frustumCulled = this.bielas.frustumCulled = false;
    this.fijarApertura(0);

    // Pasaje hidráulico y tajamares.
    const caras = new THREE.Mesh(geometriaPasaje(), mat.pasaje);
    const supAsp = contornoAspiracion(1);
    const infAsp = contornoAspiracion(-1);
    const interp = (c: Array<[number, number]>, z: number): number => {
      for (let i = c.length - 1; i > 0; i--)
        if (z >= c[i - 1][0] && z <= c[i][0]) {
          const t = (z - c[i - 1][0]) / (c[i][0] - c[i - 1][0] || 1);
          return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * t;
        }
      return c[c.length - 1][1];
    };
    const taj = unir([
      geometriaTajamar(-4.9, Z_TOMA, -15.5, 1.8, pisoToma, techoToma),
      geometriaTajamar(4.9, Z_TOMA, -15.5, 1.8, pisoToma, techoToma),
      geometriaTajamar(-4.7, 17, Z_SALIDA, 1.7, (z) => interp(infAsp, z), (z) => interp(supAsp, z)),
      geometriaTajamar(4.7, 17, Z_SALIDA, 1.7, (z) => interp(infAsp, z), (z) => interp(supAsp, z)),
    ]);
    this.pasaje.add(caras, new THREE.Mesh(taj, mat.pasaje));

    // Cara de corte del bloque.
    const { solidos, agua } = contornosCorte(supAsp, infAsp);
    const cara = new THREE.Mesh(geometriaCorte(solidos), mat.corte);
    cara.receiveShadow = true;
    const linea = new THREE.LineBasicMaterial({ color: 0x3b3022 });
    for (const c of solidos) {
      const g = new THREE.BufferGeometry().setFromPoints([...c, c[0]].map(([z, y]) => new THREE.Vector3(0.05, y, z)));
      this.corte.add(new THREE.Line(g, linea));
    }
    const mAgua = new THREE.MeshBasicMaterial({ color: 0x6d6a3e, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false });
    this.aguaCorte = new THREE.Mesh(geometriaCorte([agua]), mAgua);
    this.aguaCorte.position.x = -0.05;
    // Masas de agua y lecho a ambos lados: el corte se lee como una lámina de proyecto.
    const mMasa = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vU;
        void main(){
          vec3 c = mix(vec3(.085,.08,.034), vec3(.27,.235,.11), smoothstep(.0,1.,vU.y));
          c += smoothstep(.985,1.,vU.y)*vec3(.22,.2,.12);
          gl_FragColor = vec4(c, .96);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const plano = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2).translate(0, 0.5, -0.5);
    this.aguaArriba = new THREE.Mesh(plano, mMasa);
    this.aguaAbajo = new THREE.Mesh(plano, mMasa);
    const mSuelo = new THREE.MeshStandardMaterial({ color: 0x6e3f28, roughness: 1, side: THREE.DoubleSide });
    const suelo = new THREE.Mesh(
      geometriaCorte([
        [[-460, -20], [Z_TOMA, -20], [Z_TOMA, Y_BASE], [Z_SALIDA, Y_BASE], [Z_SALIDA, -32], [66, -30], [120, -16], [460, -15], [460, -90], [-460, -90]],
      ], 30),
      mSuelo,
    );
    suelo.position.x = -0.02;
    // Fosa de restitución bajo la masa de agua: mismo tono que su fondo.
    const fosa = new THREE.Mesh(
      geometriaCorte([[[Z_SALIDA, -32], [66, -30], [120, -16], [460, -15.2], [460, -15.5], [Z_SALIDA, -15.5]]]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(0.085, 0.08, 0.034), side: THREE.DoubleSide }),
    );
    fosa.position.x = 0.01;
    this.corte.add(fosa);
    this.corte.add(cara, this.aguaCorte, this.aguaArriba, this.aguaAbajo, suelo);
    this.corte.visible = false;
  }

  private armarRotor(mat: Materiales): void {
    const lat = (pts: Array<[number, number]>, n = 48) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
    // Cubo esférico en la zona de palas y ogiva: 4,245 m de altura total, dato EBY.
    const cubo: Array<[number, number]> = [[0, Y_RODETE + 1.72], [1.55, Y_RODETE + 1.72], [1.85, Y_RODETE + 1.5]];
    for (let i = 0; i <= 12; i++) {
      const a = 0.72 - (i / 12) * 1.5;
      cubo.push([R_CUBO * Math.cos(a) + 0.06, Y_RODETE + R_CUBO * 1.05 * Math.sin(a)]);
    }
    cubo.push([1.28, Y_RODETE - 1.75], [0.92, Y_RODETE - 2.1], [0.5, Y_RODETE - 2.38], [0, Y_RODETE - 2.525]);
    cubo.reverse();
    this.rotor.add(new THREE.Mesh(lat(cubo, 56), mat.cubo));

    const gPala = geometriaPala(18, 26);
    const gMunon = new THREE.CylinderGeometry(0.72, 0.86, 0.34, 28).rotateZ(-Math.PI / 2).translate(R_CUBO + 0.02, 0, 0);
    for (let i = 0; i < N_PALAS; i++) {
      const base = new THREE.Group();
      base.position.y = Y_RODETE;
      base.rotation.y = (i / N_PALAS) * 2 * Math.PI;
      const pala = new THREE.Group();
      const m = new THREE.Mesh(gPala, mat.rodete);
      m.castShadow = true;
      pala.add(m, new THREE.Mesh(gMunon, mat.bronce));
      base.add(pala);
      this.rotor.add(base);
      this.palas.push(pala);
    }

    // Eje hueco: por dentro corre el aceite que mueve las palas.
    const yEje = Y_RODETE + 1.7;
    this.rotor.add(
      new THREE.Mesh(
        lat([[1.55, yEje], [1.55, yEje + 0.5], [1.0, yEje + 0.8], [1.0, -3.4], [1.6, -3.2], [1.6, -2.6], [1.0, -2.4], [1.0, 1.4], [1.75, 1.7], [1.75, 2.3], [1.1, 2.6], [1.1, 7.6], [0.55, 7.8], [0.55, 10.4], [0, 10.4]], 40),
        mat.acero,
      ),
    );

    // Rotor del generador: araña, llanta y 84 polos.
    const llanta = lat([[7.05, Y_ROTOR - 1.2], [7.55, Y_ROTOR - 1.2], [7.55, Y_ROTOR + 1.2], [7.05, Y_ROTOR + 1.2], [7.05, Y_ROTOR - 1.2]], 84);
    const brazos: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 2 * Math.PI;
      brazos.push(new THREE.BoxGeometry(6, 1.5, 0.28).translate(4.1, Y_ROTOR - 0.1, 0).rotateY(a));
      brazos.push(new THREE.BoxGeometry(6, 0.14, 0.9).translate(4.1, Y_ROTOR + 0.7, 0).rotateY(a));
    }
    this.rotor.add(new THREE.Mesh(llanta, mat.acero), new THREE.Mesh(unir(brazos), mat.carcasa));
    const polos = new THREE.InstancedMesh(new THREE.BoxGeometry(R_ROTOR - 7.55, 2.3, 0.36), mat.polo, N_POLOS);
    for (let i = 0; i < N_POLOS; i++) {
      const a = (i / N_POLOS) * 2 * Math.PI;
      this.m4.makeRotationY(a);
      this.m4.setPosition(((R_ROTOR + 7.55) / 2) * Math.cos(a), Y_ROTOR, -((R_ROTOR + 7.55) / 2) * Math.sin(a));
      polos.setMatrixAt(i, this.m4);
    }
    polos.frustumCulled = false;
    this.rotor.add(polos);
    // Marca de referencia: permite contar vueltas a simple vista.
    const marca = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.16, 0.5).translate(7.3, Y_ROTOR + 1.28, 0), new THREE.MeshBasicMaterial({ color: 0xe8a33a }));
    this.rotor.add(marca);
    this.maquina.add(this.rotor);
  }

  private armarFijos(mat: Materiales): void {
    const lat = (pts: Array<[number, number]>, n = 72) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), n);
    const g = new THREE.Group();
    // Anillo de descarga y garganta.
    g.add(new THREE.Mesh(lat([[R_FIJO1, Y_ANILLO_INF - 0.25], [R_FIJO1, Y_ANILLO_INF], [R_FIJO0 - 0.4, YD0], [5.35, YD0], [5.0, YD0 - 0.35], [R_GARGANTA, YD0 - 1.05], [R_GARGANTA, Y_RODETE - 1.4], [R_GARGANTA + 0.28, Y_RODETE - 1.4], [R_GARGANTA + 0.28, YD0 - 1.2], [5.6, YD0 - 0.5], [R_FIJO1, Y_ANILLO_INF - 0.25]]), mat.aceroCivil));
    // Tapa superior y cono interior que guía el agua hacia el rodete.
    g.add(new THREE.Mesh(lat([[1.12, Y_RODETE + 1.95], [2.02, Y_RODETE + 1.72], [2.25, Y_RODETE + 2.6], [3.3, YD1 - 0.75], [5.0, YD1], [R_FIJO0 - 0.4, YD1], [R_FIJO1, Y_ANILLO_SUP], [R_FIJO1, Y_ANILLO_SUP + 0.3], [6.3, YD1 + 0.5], [5.0, YD1 + 0.4], [3.1, YD1 - 0.35], [1.6, Y_RODETE + 3.4], [1.12, Y_RODETE + 3.2]]), mat.aceroCivil));
    // Predistribuidor.
    const gf = geometriaDirectriz(Y_ANILLO_SUP - Y_ANILLO_INF, 1.55, 0.24);
    const fijos = new THREE.InstancedMesh(gf, mat.aceroCivil, N_DIR);
    for (let i = 0; i < N_DIR; i++) {
      this.matrizAlabe((i + 0.5) / N_DIR, (R_FIJO0 + R_FIJO1) / 2, 0.85, (YD0 + YD1) / 2);
      fijos.setMatrixAt(i, this.m4);
    }
    fijos.frustumCulled = false;
    g.add(fijos);
    // Blindaje de los pozos de turbina y de generador.
    g.add(new THREE.Mesh(lat([[6.4, YD1 + 0.5], [6.4, -0.5], [9.6, -0.5], [9.6, Y_PISO_SALA - 0.1]]), mat.chapa));
    // Estator con bobinado.
    g.add(new THREE.Mesh(lat([[R_ROTOR + 0.06, Y_ROTOR - 1.25], [R_ESTATOR, Y_ROTOR - 1.25], [R_ESTATOR, Y_ROTOR + 1.25], [R_ROTOR + 0.06, Y_ROTOR + 1.25], [R_ROTOR + 0.06, Y_ROTOR - 1.25]], 96), mat.chapa));
    const bob = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 3.4, 0.13), mat.cobre, 168);
    for (let i = 0; i < 168; i++) {
      const a = (i / 168) * 2 * Math.PI;
      this.m4.makeRotationY(a);
      this.m4.setPosition((R_ROTOR + 0.34) * Math.cos(a), Y_ROTOR, -(R_ROTOR + 0.34) * Math.sin(a));
      bob.setMatrixAt(i, this.m4);
    }
    bob.frustumCulled = false;
    g.add(bob);
    // Crucetas inferior (cojinete de empuje) y superior.
    const cruz: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const a = ((i + 0.5) / 6) * 2 * Math.PI;
      cruz.push(new THREE.BoxGeometry(6.6, 0.9, 0.36).translate(5.6, 0.35, 0).rotateY(a));
      cruz.push(new THREE.BoxGeometry(7.4, 0.8, 0.32).translate(5.4, 7.3, 0).rotateY(a));
    }
    g.add(new THREE.Mesh(unir(cruz), mat.aceroCivil));
    g.add(new THREE.Mesh(lat([[1.06, -0.2], [2.5, -0.2], [2.5, 1.2], [1.8, 1.55], [1.06, 1.55]]), mat.aceroCivil));
    g.add(new THREE.Mesh(lat([[1.16, 6.7], [2.1, 6.7], [2.1, 7.9], [1.16, 7.9]]), mat.aceroCivil));
    this.pasaje.add(g);
  }

  /** Coloca en `m4` un álabe del anillo: fracción de vuelta, radio, ángulo desde la tangente y altura. */
  private matrizAlabe(frac: number, radio: number, alfa: number, y: number): number {
    const th = frac * 2 * Math.PI;
    // Dirección del flujo: tangencial en sentido de giro, con componente hacia el eje.
    const dx = Math.cos(alfa) * Math.sin(th) - Math.sin(alfa) * Math.cos(th);
    const dz = -Math.cos(alfa) * Math.cos(th) - Math.sin(alfa) * Math.sin(th);
    const giro = Math.atan2(-dz, dx);
    this.q.setFromAxisAngle(this.eje, giro);
    this.pos.set(radio * Math.cos(th), y, radio * Math.sin(th));
    this.esc.set(1, 1, 1);
    this.m4.compose(this.pos, this.q, this.esc);
    return giro;
  }

  /** Pivotea las 24 directrices, sus palancas y el anillo de regulación. */
  fijarApertura(a: number): void {
    if (Math.abs(a - this.aPrevio) < 2e-4) return;
    this.aPrevio = a;
    const alfa = anguloDirectriz(a);
    const giroAnillo = (a - 0.5) * 0.16;
    this.anilloReg.rotation.y = giroAnillo;
    for (let i = 0; i < N_DIR; i++) {
      const giro = this.matrizAlabe(i / N_DIR, R_DIR, alfa, (YD0 + YD1) / 2);
      this.directrices.setMatrixAt(i, this.m4);
      this.m4.setPosition(this.pos.x, 0, this.pos.z);
      this.manivelas.setMatrixAt(i, this.m4);
      // Biela entre la punta de la palanca y el anillo de regulación.
      const px = this.pos.x + Math.cos(giro) * 0.86;
      const pz = this.pos.z - Math.sin(giro) * 0.86;
      const th = (i / N_DIR) * 2 * Math.PI - giroAnillo - 0.2;
      const ex = 4.5 * Math.cos(th);
      const ez = 4.5 * Math.sin(th);
      const l = Math.hypot(ex - px, ez - pz);
      this.q.setFromAxisAngle(this.eje, Math.atan2(-(ez - pz), ex - px));
      this.pos.set((px + ex) / 2, YD1 + 1.75, (pz + ez) / 2);
      this.esc.set(l, 1, 1);
      this.m4.compose(this.pos, this.q, this.esc);
      this.bielas.setMatrixAt(i, this.m4);
    }
    this.directrices.instanceMatrix.needsUpdate = true;
    this.manivelas.instanceMatrix.needsUpdate = true;
    this.bielas.instanceMatrix.needsUpdate = true;
  }

  /** Estado mecánico calculado por el motor físico. */
  actualizar(theta: number, a: number, beta: number, yEmbalse: number, yRestitucion: number): void {
    this.rotor.rotation.y = theta;
    const g = ((beta - BETA_REF) * Math.PI) / 180;
    for (const p of this.palas) p.rotation.x = g;
    this.fijarApertura(a);
    this.aguaArriba.position.set(0, -20, Z_TOMA);
    this.aguaArriba.scale.set(1, Math.max(0.1, yEmbalse + 20), 420);
    this.aguaAbajo.position.set(0, -15.5, Z_SALIDA + 418);
    this.aguaAbajo.scale.set(1, Math.max(0.1, yRestitucion + 15.5), 418);
  }
}

/** Contornos (z, y) de las masas de hormigón y del agua en el plano de simetría de la unidad. */
function contornosCorte(sup: Array<[number, number]>, inf: Array<[number, number]>): {
  solidos: Array<Array<[number, number]>>;
  agua: Array<[number, number]>;
} {
  const m = LUZ / 2;
  const nz = 14;
  const techo: Array<[number, number]> = [];
  const piso: Array<[number, number]> = [];
  for (let i = 0; i <= nz; i++) {
    const z = Z_TOMA + ((Z_CAMARA - Z_TOMA) * i) / nz;
    techo.push([z, techoToma(z)]);
    piso.push([z, pisoToma(z)]);
  }
  const garg = R_GARGANTA + 0.28;
  const izquierda: Array<[number, number]> = [
    [Z_TOMA, Y_CORONA], ...techo, [-R_FIJO1, Y_ANILLO_SUP], [-R_FIJO1, Y_ANILLO_SUP + 0.3], [-6.4, YD1 + 0.5], [-6.4, -0.5], [-9.6, -0.5],
    [-9.6, Y_PISO_SALA], [-m, Y_PISO_SALA], [-m, Y_TECHO], [m, Y_TECHO], [m, Y_TECHO + 1.8], [-m - 2, Y_TECHO + 1.8], [-m - 2, Y_CORONA],
  ];
  const zc = 10.3;
  const derecha: Array<[number, number]> = [
    [m, Y_PISO_SALA], [9.6, Y_PISO_SALA], [9.6, -0.5], [6.4, -0.5], [6.4, YD1 + 0.5], [R_FIJO1, Y_ANILLO_SUP + 0.3], [R_FIJO1, Y_ANILLO_SUP],
    [zc, techoCamara(zc)], [zc, pisoCamara(zc)], [R_FIJO1, Y_ANILLO_INF], [R_FIJO1, Y_ANILLO_INF - 0.25], [5.6, YD0 - 0.5], [garg, YD0 - 1.2],
    [garg, Y_RODETE - 1.4], ...sup, [Z_SALIDA, Y_PLATAFORMA], [m + 2, Y_PLATAFORMA], [m + 2, Y_TECHO - 0.02], [m, Y_TECHO - 0.02],
  ];
  const abajo: Array<[number, number]> = [
    ...piso, [-R_FIJO1, Y_ANILLO_INF], [-R_FIJO1, Y_ANILLO_INF - 0.25], [-5.6, YD0 - 0.5], [-garg, YD0 - 1.2], [-garg, Y_RODETE - 1.4], ...inf,
    [Z_SALIDA, Y_BASE], [Z_TOMA, Y_BASE],
  ];
  const agua: Array<[number, number]> = [
    ...techo, [-R_ANILLO, Y_ANILLO_SUP], [-5, YD1], [-3.3, YD1 - 0.75], [-2.2, Y_RODETE + 2.4], [2.2, Y_RODETE + 2.4], [3.3, YD1 - 0.75], [5, YD1],
    [R_ANILLO, Y_ANILLO_SUP], [zc, techoCamara(zc)], [zc, pisoCamara(zc)], [R_ANILLO, Y_ANILLO_INF], [R_PALA + 0.05, YD0 - 1.05], ...sup,
    ...[...inf].reverse(), [-R_PALA - 0.05, YD0 - 1.05], [-R_ANILLO, Y_ANILLO_INF], ...[...piso].reverse(),
  ];
  return { solidos: [izquierda, derecha, abajo], agua };
}
