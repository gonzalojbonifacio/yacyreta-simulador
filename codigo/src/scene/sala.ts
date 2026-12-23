/**
 * Sala de máquinas: nave de 816 m con 20 generadores, tablero en vivo por unidad y selección por
 * clic. Todo lo repetido se dibuja con InstancedMesh.
 */
import * as THREE from 'three';
import { val } from '../data/parametros';
import type { Planta } from '../physics/planta';
import { nombreUnidad } from '../physics/planta';
import { ETIQUETA_ESTADO } from '../physics/unidad';
import type { EstadoUnidad } from '../physics/unidad';
import { P_MAX } from '../physics/constantes';
import { LUZ, PASO, R_CUBO, Y_PISO_SALA, Y_PLATAFORMA, Y_TECHO } from './perfil';
import { caja, geometriaPala, unir } from './geometria';
import { PLANO_CIVIL, azar } from './materiales';
import type { Materiales } from './materiales';
import { xUnidad } from './recorrido';

const LARGO = val('largoCasa');
const N = val('nUnidades');
const M = LUZ / 2;
const MOD = 12;
const N_MOD = Math.round(LARGO / MOD);
const PISO = Y_PISO_SALA;

const COLOR_ESTADO: Record<EstadoUnidad, number> = {
  EN_LINEA: 0x9be06a, VACIO: 0xf2b040, ARRANCANDO: 0xf2b040, PARANDO: 0xf2b040, DETENIDA: 0x6a6656, DISPARO: 0xf0552c,
};

export class Sala {
  readonly grupo = new THREE.Group();
  /** Piso, equipos y tableros: solo hacen falta con la cámara cerca. */
  readonly interior = new THREE.Group();
  /** Unidad bajo el cursor, −1 si no hay. */
  senalada = -1;

  private readonly tapas: THREE.InstancedMesh;
  private readonly puntas: THREE.InstancedMesh;
  private readonly aros: THREE.InstancedMesh;
  private readonly marca: THREE.Mesh;
  private readonly lienzo = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly huella: string[] = Array.from({ length: N }, () => '');
  private readonly m4 = new THREE.Matrix4();
  private readonly color = new THREE.Color();
  private readonly rayo = new THREE.Raycaster();
  private readonly punto = new THREE.Vector2();
  private obraLista = false;
  private tTablero = 0;
  private reloj = 0;

  constructor(mat: Materiales) {
    this.grupo.add(this.interior);
    this.nave(mat);
    this.obraLista = true;
    this.piso(mat);
    this.equipos(mat);

    // Cubiertas de los generadores.
    const tapa = new THREE.LatheGeometry(
      [[10.4, 0], [10.4, 0.8], [10, 1.0], [9.8, 1.9], [9.1, 2.25], [3.4, 2.8], [3.4, 3.6], [3.1, 3.85], [0, 3.85]].map(([r, y]) => new THREE.Vector2(r, y + PISO)), 48,
    );
    const nervios: THREE.BufferGeometry[] = [tapa];
    for (let i = 0; i < 12; i++) {
      const g = new THREE.BoxGeometry(6.0, 0.22, 0.34).rotateZ(-0.095).translate(6.4, PISO + 2.62, 0).rotateY((i / 12) * 2 * Math.PI);
      nervios.push(g, new THREE.BoxGeometry(0.5, 0.95, 0.9).translate(10.05, PISO + 1.4, 0).rotateY(((i + 0.5) / 12) * 2 * Math.PI));
    }
    const mTapa = mat.carcasa.clone();
    mTapa.clippingPlanes = [PLANO_CIVIL];
    mTapa.side = THREE.DoubleSide;
    this.tapas = new THREE.InstancedMesh(unir(nervios), mTapa, N);
    // Extremo del eje a la vista: gira con la velocidad calculada de cada unidad.
    this.puntas = new THREE.InstancedMesh(
      unir([
        new THREE.CylinderGeometry(1.7, 1.9, 0.42, 28).translate(0, 0.21, 0),
        new THREE.BoxGeometry(3.2, 0.16, 0.42).translate(0, 0.5, 0),
        new THREE.CylinderGeometry(0.4, 0.4, 0.5, 14).translate(0, 0.6, 0),
      ]),
      mat.bronce, N,
    );
    const mAro = new THREE.MeshBasicMaterial({ clippingPlanes: [PLANO_CIVIL] });
    this.aros = new THREE.InstancedMesh(new THREE.TorusGeometry(10.12, 0.16, 6, 72).rotateX(Math.PI / 2).translate(0, PISO + 0.92, 0), mAro, N);
    for (let i = 0; i < N; i++) {
      this.m4.makeTranslation(xUnidad(i), 0, 0);
      this.tapas.setMatrixAt(i, this.m4);
      this.aros.setMatrixAt(i, this.m4);
      this.aros.setColorAt(i, this.color.set(COLOR_ESTADO.DETENIDA));
      this.puntas.setMatrixAt(i, this.m4.makeTranslation(xUnidad(i), PISO + 3.85, 0));
    }
    this.tapas.castShadow = this.tapas.receiveShadow = true;
    this.puntas.frustumCulled = false;

    // Aro de selección pintado en el piso.
    this.marca = new THREE.Mesh(
      new THREE.RingGeometry(11.1, 11.7, 72).rotateX(-Math.PI / 2).translate(0, PISO + 0.05, 0),
      new THREE.MeshBasicMaterial({ color: 0xf2b040, clippingPlanes: [PLANO_CIVIL], polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.interior.add(this.tapas, this.puntas, this.aros, this.marca);

    // Tableros: un atlas de 4 × 5 celdas para las 20 unidades.
    this.lienzo.width = 1024;
    this.lienzo.height = 640;
    this.ctx = this.lienzo.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(this.lienzo);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.tex.generateMipmaps = true;
    this.tableros(mat);
  }

  private instancias(g: THREE.BufferGeometry, m: THREE.Material, xs: number[], sombra = true): THREE.InstancedMesh {
    const im = new THREE.InstancedMesh(g, m, xs.length);
    xs.forEach((x, i) => im.setMatrixAt(i, this.m4.makeTranslation(x, 0, 0)));
    im.castShadow = sombra;
    im.receiveShadow = true;
    (this.obraLista ? this.interior : this.grupo).add(im);
    return im;
  }

  private nave(mat: Materiales): void {
    const xs = Array.from({ length: N_MOD }, (_, i) => -LARGO / 2 + MOD * (i + 0.5));
    const h = Y_TECHO - PISO;
    const obra = unir([
      // Muro aguas arriba y muro aguas abajo con ventanal vertical.
      caja(MOD, h, 2, 0, PISO + h / 2, -M - 1),
      caja(MOD, 17 - PISO, 2, 0, (17 + PISO) / 2, M + 1),
      caja(MOD, Y_TECHO - 27, 2, 0, (Y_TECHO + 27) / 2, M + 1),
      caja(3.4, 10, 2, -4.3, 22, M + 1),
      caja(3.4, 10, 2, 4.3, 22, M + 1),
      // Pilastras y viga del puente grúa.
      caja(1.5, 14.4, 1.3, 0, PISO + 7.2, -M + 0.65),
      caja(1.5, 14.4, 1.3, 5.25, PISO + 7.2, M - 0.65),
      caja(MOD, 1.5, 1.3, 0, 24, -M + 0.65),
      caja(MOD, 1.5, 1.3, 0, 24, M - 0.65),
      // Cubierta con nervios.
      caja(MOD, 1.8, LUZ + 4, 0, Y_TECHO + 0.9, 0),
      caja(1.1, 1.9, LUZ, 0, Y_TECHO - 0.95, 0),
    ]);
    const revoque = mat.hormigon.clone();
    revoque.color.set(0xf3ead6);
    revoque.bumpScale = 0.25;
    this.instancias(obra, revoque, xs);
    // Friso pintado: tierra colorada, como el paisaje de Ituzaingó y Ayolas.
    this.instancias(
      unir([caja(MOD, 3.6, 0.12, 0, PISO + 1.8, -M + 0.04), caja(MOD, 3.6, 0.12, 0, PISO + 1.8, M - 0.04), caja(1.56, 3.6, 1.36, 0, PISO + 1.8, -M + 0.66), caja(1.56, 3.6, 1.36, 5.25, PISO + 1.8, M - 0.66)]),
      new THREE.MeshStandardMaterial({ color: 0x93492c, roughness: 0.75, clippingPlanes: [PLANO_CIVIL], clipShadows: true }), xs, false,
    );
    this.instancias(unir([caja(0.16, 10, 0.3, -1.3, 22, M + 1), caja(0.16, 10, 0.3, 1.3, 22, M + 1), caja(5.2, 0.16, 0.3, 0, 20.4, M + 1), caja(5.2, 0.16, 0.3, 0, 23.6, M + 1), caja(MOD, 0.22, 0.2, 0, 24.86, -M + 0.7), caja(MOD, 0.22, 0.2, 0, 24.86, M - 0.7)]), mat.oscuro, xs, false);
    this.instancias(unir([caja(6.4, 0.22, 0.7, 0, Y_TECHO - 2.1, -5.4), caja(6.4, 0.22, 0.7, 0, Y_TECHO - 2.1, 5.4)]), mat.luz, xs, false).receiveShadow = false;
    // Muros de los extremos; el del este tiene el portón por donde entra la cámara.
    const y0 = Y_PLATAFORMA;
    const ext = unir([
      caja(2, h, LUZ + 4, -LARGO / 2 - 1, PISO + h / 2, 0),
      caja(2, h, 5.5, LARGO / 2 + 1, PISO + h / 2, -M + 0.75),
      caja(2, h, 5.5, LARGO / 2 + 1, PISO + h / 2, M - 0.75),
      caja(2, y0 - PISO, LUZ, LARGO / 2 + 1, (y0 + PISO) / 2, 0),
      caja(2, Y_TECHO - 28.5, LUZ, LARGO / 2 + 1, (Y_TECHO + 28.5) / 2, 0),
    ]);
    const m = new THREE.Mesh(ext, mat.hormigon);
    m.castShadow = m.receiveShadow = true;
    this.grupo.add(m);
  }

  private piso(mat: Materiales): void {
    // Una losa por unidad con el hueco del pozo, para que el corte muestre el generador.
    const s = new THREE.Shape([[-PASO / 2, -M], [PASO / 2, -M], [PASO / 2, M], [-PASO / 2, M]].map(([x, z]) => new THREE.Vector2(x, z)));
    s.holes.push(new THREE.Path().absarc(0, 0, 9.7, 0, 2 * Math.PI, true));
    const g = new THREE.ShapeGeometry(s, 40).rotateX(-Math.PI / 2).translate(0, PISO, 0);
    const uv = g.getAttribute('uv') as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / 12, uv.getY(i) / 12);
    this.instancias(g, mat.piso, Array.from({ length: N }, (_, i) => xUnidad(i)), false);
    const lado = (LARGO - N * PASO) / 2;
    const c = (LARGO - lado) / 2;
    const mont = new THREE.Mesh(unir([caja(lado, 0.6, LUZ, -c, PISO - 0.3, 0, 12), caja(lado, 0.6, LUZ, c, PISO - 0.3, 0, 12)]), mat.piso);
    mont.receiveShadow = true;
    this.interior.add(mont);
    // Senda peatonal demarcada.
    const senda = new THREE.Mesh(
      unir([caja(LARGO - 4, 0.04, 0.22, 0, PISO + 0.03, 10.95), caja(LARGO - 4, 0.04, 0.22, 0, PISO + 0.03, 12.35)]),
      new THREE.MeshStandardMaterial({ color: 0xd1a037, roughness: 0.8, clippingPlanes: [PLANO_CIVIL] }),
    );
    this.interior.add(senda);
  }

  private equipos(mat: Materiales): void {
    // Gabinetes de excitación y regulación contra el muro aguas arriba.
    const gab: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 5; k++) gab.push(new THREE.BoxGeometry(1.5, 2.5, 1.1).translate(-18 + k * 1.58, PISO + 1.25, -11.4));
    this.instancias(unir(gab), mat.chapa, Array.from({ length: N }, (_, i) => xUnidad(i) + 3.2));
    // Acumuladores aire-aceite del regulador.
    const ac = [0, 1].flatMap((k) => [
      new THREE.CylinderGeometry(0.95, 0.95, 4, 18).translate(10.9 + k * 2.3, PISO + 2.5, -11),
      new THREE.SphereGeometry(0.95, 18, 8, 0, 7, 0, Math.PI / 2).translate(10.9 + k * 2.3, PISO + 4.5, -11),
    ]);
    this.instancias(unir(ac), mat.grua, Array.from({ length: N }, (_, i) => xUnidad(i)));

    // Puentes grúa.
    for (const x of [-126, 252]) {
      const p = unir([
        caja(1.6, 2.4, LUZ - 1.6, -2.7, 26.4, 0), caja(1.6, 2.4, LUZ - 1.6, 2.7, 26.4, 0),
        caja(9, 1.3, 1.3, 0, 25.6, -M + 1), caja(9, 1.3, 1.3, 0, 25.6, M - 1),
        caja(5.4, 1.6, 3.6, 0, 28.1, 2.5), caja(2.2, 2.4, 2.4, -4.6, 24.2, 9),
      ]);
      const m = new THREE.Mesh(p, mat.grua);
      m.position.x = x;
      m.castShadow = true;
      const g = new THREE.Mesh(unir([caja(0.12, 6, 0.12, -0.5, 24.4, 2.5), caja(0.12, 6, 0.12, 0.5, 24.4, 2.5), caja(1.6, 1.5, 0.9, 0, 21, 2.5)]), mat.oscuro);
      g.position.x = x;
      this.interior.add(m, g);
    }

    // Rodete de repuesto en la playa de montaje: da la escala real de los 9,5 m.
    const pala = geometriaPala(12, 16);
    const palas: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 5; i++) palas.push(pala.clone().rotateY((i / 5) * 2 * Math.PI));
    const rod = new THREE.Mesh(unir(palas), mat.rodete);
    const cubo = new THREE.Mesh(
      new THREE.LatheGeometry([[0, -2.4], [0.9, -2.1], [1.7, -1.2], [R_CUBO, 0], [1.9, 1], [1.5, 1.9], [0, 1.9]].map(([r, y]) => new THREE.Vector2(r, y)), 36),
      mat.cubo,
    );
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2, 2.6, 1, 24).translate(0, -2.7, 0), mat.oscuro);
    for (const m of [rod, cubo, base]) {
      m.position.set(378, PISO + 3.2, -2.5);
      m.castShadow = true;
      this.interior.add(m);
    }

    // Personas con casco, para la escala.
    const r = azar(8);
    const n = 26;
    const cuerpo = new THREE.InstancedMesh(unir([new THREE.CapsuleGeometry(0.24, 0.75, 3, 8).translate(0, 1.05, 0), new THREE.CylinderGeometry(0.14, 0.17, 0.8, 8).translate(0, 0.4, 0)]), new THREE.MeshStandardMaterial({ color: 0xa4532f, roughness: 0.9, clippingPlanes: [PLANO_CIVIL] }), n);
    const casco = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8).translate(0, 1.72, 0), new THREE.MeshStandardMaterial({ color: 0xeae3cf, roughness: 0.5, clippingPlanes: [PLANO_CIVIL] }), n);
    for (let i = 0; i < n; i++) {
      this.m4.makeTranslation(-380 + (i + r() * 0.9) * 29.5, PISO, r() < 0.7 ? 11.65 : -7.5 - r() * 2);
      cuerpo.setMatrixAt(i, this.m4);
      casco.setMatrixAt(i, this.m4);
    }
    cuerpo.castShadow = true;
    this.interior.add(cuerpo, casco);
  }

  private tableros(mat: Materiales): void {
    const w = 6.4;
    const h = 3.2;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const giro = 0.3;
    const dx = Math.sin(giro);
    const dz = -Math.cos(giro);
    for (let i = 0; i < N; i++) {
      const cx = xUnidad(i) + 16;
      const cz = -8.4;
      const cy = PISO + 5.6;
      const col = i % 4;
      const fil = Math.floor(i / 4);
      const esquina = (a: number, b: number) => {
        pos.push(cx + dx * a * (w / 2) + 0.2, cy + b * (h / 2), cz + dz * a * (w / 2));
        nor.push(Math.cos(giro), 0, Math.sin(giro));
        uv.push((col + (a + 1) / 2) / 4, 1 - (fil + (1 - b) / 2) / 5);
      };
      esquina(-1, -1); esquina(1, -1); esquina(1, 1);
      esquina(-1, -1); esquina(1, 1); esquina(-1, 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const pantallas = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: this.tex, clippingPlanes: [PLANO_CIVIL] }));
    this.interior.add(pantallas);
    const marco = unir([
      new THREE.BoxGeometry(0.3, h + 0.4, w + 0.4).translate(0, PISO + 5.6, 0),
      new THREE.BoxGeometry(0.3, 4, 0.35).translate(0, PISO + 2, -2),
      new THREE.BoxGeometry(0.3, 4, 0.35).translate(0, PISO + 2, 2),
    ]);
    const im = new THREE.InstancedMesh(marco, mat.oscuro, N);
    for (let i = 0; i < N; i++) im.setMatrixAt(i, this.m4.makeRotationY(-giro).setPosition(xUnidad(i) + 16, 0, -8.4));
    im.castShadow = true;
    this.interior.add(im);
  }

  private pintarCelda(i: number, planta: Planta): boolean {
    const u = planta.unidades[i];
    const mw = Math.round(u.pEl / 1e6);
    const seg = Math.round((Math.max(0, u.pEl) / P_MAX) * 20);
    const h = `${mw}|${u.estado}|${u.nivel}|${seg}|${Math.round(u.rpm)}`;
    if (h === this.huella[i]) return false;
    this.huella[i] = h;
    const c = this.ctx;
    const x = (i % 4) * 256;
    const y = Math.floor(i / 4) * 128;
    const col = `#${COLOR_ESTADO[u.estado].toString(16).padStart(6, '0')}`;
    c.fillStyle = '#17160f';
    c.fillRect(x, y, 256, 128);
    c.fillStyle = '#efe6d0';
    c.font = "700 50px 'Saira Condensed', 'Arial Narrow', sans-serif";
    c.textBaseline = 'alphabetic';
    c.textAlign = 'left';
    c.fillText(nombreUnidad(i), x + 12, y + 50);
    c.fillStyle = col;
    c.font = "600 27px 'Saira Condensed', 'Arial Narrow', sans-serif";
    c.fillText(ETIQUETA_ESTADO[u.estado], x + 12, y + 84);
    c.textAlign = 'right';
    c.fillStyle = '#efe6d0';
    c.font = "500 50px 'Chivo Mono', Consolas, monospace";
    c.fillText(String(mw), x + 210, y + 52);
    c.font = "400 20px 'Archivo', sans-serif";
    c.fillStyle = '#b3ab96';
    c.fillText('MW', x + 246, y + 52);
    c.fillText(`${Math.round(u.rpm)} rpm`, x + 246, y + 84);
    for (let k = 0; k < 20; k++) {
      c.fillStyle = k < seg ? '#e0a13c' : '#343227';
      c.fillRect(x + 12 + k * 11.7, y + 98, 9, 18);
    }
    return true;
  }

  /** Devuelve la unidad bajo el punto (coordenadas normalizadas de pantalla) o −1. */
  elegir(nx: number, ny: number, camara: THREE.Camera, xCorte: number): number {
    if (!this.interior.visible) return -1;
    this.rayo.setFromCamera(this.punto.set(nx, ny), camara);
    const hit = this.rayo.intersectObject(this.tapas, false).find((h) => h.point.x <= xCorte);
    return hit?.instanceId ?? -1;
  }

  actualizar(planta: Planta, sel: number, xs: number, dt: number): void {
    this.reloj += dt;
    this.marca.position.x = xs;
    const parpadeo = 0.35 + 0.65 * (this.reloj % 0.8 < 0.45 ? 1 : 0);
    for (let i = 0; i < N; i++) {
      const u = planta.unidades[i];
      this.m4.makeRotationY(u.theta).setPosition(xUnidad(i), PISO + 3.85, 0);
      this.puntas.setMatrixAt(i, this.m4);
      this.color.set(COLOR_ESTADO[u.estado]);
      if (u.estado === 'DISPARO') this.color.multiplyScalar(parpadeo);
      else if (u.nivel === 3 && u.interruptor) this.color.set(0xf0552c).multiplyScalar(0.5 + 0.5 * parpadeo);
      if (i === this.senalada && i !== sel) this.color.lerp(BLANCO, 0.55);
      this.aros.setColorAt(i, this.color);
    }
    this.puntas.instanceMatrix.needsUpdate = true;
    if (this.aros.instanceColor) this.aros.instanceColor.needsUpdate = true;
    this.tTablero += dt;
    if (this.tTablero > 0.4) {
      this.tTablero = 0;
      let cambio = false;
      for (let i = 0; i < N; i++) cambio = this.pintarCelda(i, planta) || cambio;
      if (cambio) this.tex.needsUpdate = true;
    }
  }
}

const BLANCO = new THREE.Color(0xffffff);
