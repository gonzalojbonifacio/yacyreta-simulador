/**
 * Primitivas de dibujo para partículas: trazos orientados y puntos suaves. Los búferes se reservan
 * una sola vez y se reescriben en el lugar; no hay asignaciones por cuadro.
 */
import * as THREE from 'three';

/** Plano de corte para las partículas de la unidad y para el agua exterior. */
export const UNIF_CORTE = { value: 1e6 };
export const UNIF_CORTE_EXT = { value: 1e6 };
const UNIF_PX = { value: 800 };
const UNIF_ASPECTO = { value: 1 };

/** Actualiza la escala de pantalla compartida por todas las partículas. */
export function fijarPantalla(altoPx: number, aspecto: number, fovRad: number): void {
  UNIF_PX.value = altoPx / (2 * Math.tan(fovRad / 2));
  UNIF_ASPECTO.value = aspecto;
}

function dinamico(a: Float32Array, n: number): THREE.InstancedBufferAttribute {
  const b = new THREE.InstancedBufferAttribute(a, n);
  b.setUsage(THREE.DynamicDrawUsage);
  return b;
}

/** Trazos: cada partícula es un segmento desde su posición previa (cola) a la actual (punta). */
export class Trazos {
  readonly malla: THREE.Mesh;
  readonly a: Float32Array;
  readonly b: Float32Array;
  /** Por partícula: opacidad, tinte 0–1 (lento → rápido) y ancho en metros. */
  readonly c: Float32Array;
  readonly max: number;
  private readonly geo = new THREE.InstancedBufferGeometry();
  private readonly atr: THREE.InstancedBufferAttribute[];

  constructor(max: number, lento: number, rapido: number, recorta: boolean) {
    this.max = max;
    this.a = new Float32Array(max * 3);
    this.b = new Float32Array(max * 3);
    this.c = new Float32Array(max * 3);
    this.geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0]), 3));
    this.geo.setIndex([0, 1, 2, 0, 2, 3]);
    this.atr = [dinamico(this.a, 3), dinamico(this.b, 3), dinamico(this.c, 3)];
    this.geo.setAttribute('aA', this.atr[0]);
    this.geo.setAttribute('aB', this.atr[1]);
    this.geo.setAttribute('aC', this.atr[2]);
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: {
        uPx: UNIF_PX, uAsp: UNIF_ASPECTO, uCorte: recorta ? UNIF_CORTE : { value: 1e9 },
        uLento: { value: new THREE.Color(lento) }, uRapido: { value: new THREE.Color(rapido) },
      },
      vertexShader: `
        attribute vec3 aA; attribute vec3 aB; attribute vec3 aC;
        uniform float uPx, uAsp, uCorte;
        varying vec2 vQ; varying float vA; varying float vT;
        void main(){
          vec4 wa = modelMatrix * vec4(aA, 1.), wb = modelMatrix * vec4(aB, 1.);
          vec4 a = projectionMatrix * viewMatrix * wa, b = projectionMatrix * viewMatrix * wb;
          vQ = position.xy; vA = aC.x; vT = aC.y;
          if (min(a.w, b.w) < .15 || aC.x <= .002 || max(wa.x, wb.x) > uCorte) { gl_Position = vec4(2., 2., 2., 1.); return; }
          vec2 k = vec2(uAsp, 1.);
          vec2 d = (b.xy / b.w - a.xy / a.w) * k;
          float l = length(d);
          d = l > 1e-5 ? d / l : vec2(0., 1.);
          vec4 p = mix(a, b, position.x);
          float px = aC.z * uPx / p.w;
          // Bajo un píxel se conserva la energía bajando la opacidad.
          vA *= clamp(px / 1.1, .25, 1.);
          px = clamp(px, 1.1, 26.);
          vec2 n = vec2(-d.y, d.x) * position.y + d * (position.x * 2. - 1.);
          p.xy += n / k * (px / uPx) * p.w * (projectionMatrix[1][1]);
          gl_Position = p;
        }`,
      fragmentShader: `
        uniform vec3 uLento, uRapido;
        varying vec2 vQ; varying float vA; varying float vT;
        void main(){
          float borde = 1. - vQ.y * vQ.y;
          float cola = smoothstep(0., .55, vQ.x) * smoothstep(1., .9, vQ.x);
          gl_FragColor = vec4(mix(uLento, uRapido, vT), vA * borde * cola);
          if (gl_FragColor.a < .004) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.malla = new THREE.Mesh(this.geo, mat);
    this.malla.frustumCulled = false;
    this.malla.renderOrder = 5;
  }

  /** Publica los primeros `n` trazos. */
  subir(n: number): void {
    this.geo.instanceCount = n;
    this.malla.visible = n > 0;
    if (n === 0) return;
    for (const t of this.atr) {
      t.clearUpdateRanges();
      t.addUpdateRange(0, n * 3);
      t.needsUpdate = true;
    }
  }
}

/** Puntos suaves: burbujas, espuma y bruma. */
export class Puntos {
  readonly malla: THREE.Points;
  readonly p: Float32Array;
  /** Por punto: diámetro (m) y opacidad. */
  readonly t: Float32Array;
  readonly max: number;
  private readonly geo = new THREE.BufferGeometry();
  private readonly atr: THREE.BufferAttribute[];

  constructor(max: number, color: number, nitidez: number, recorta: boolean) {
    this.max = max;
    this.p = new Float32Array(max * 3);
    this.t = new Float32Array(max * 2);
    this.atr = [new THREE.BufferAttribute(this.p, 3), new THREE.BufferAttribute(this.t, 2)];
    this.atr.forEach((a) => a.setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('position', this.atr[0]);
    this.geo.setAttribute('aT', this.atr[1]);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uPx: UNIF_PX, uCorte: recorta ? UNIF_CORTE : { value: 1e9 }, uColor: { value: new THREE.Color(color) }, uNit: { value: nitidez } },
      vertexShader: `
        attribute vec2 aT; uniform float uPx, uCorte; varying float vA;
        void main(){
          vec4 w = modelMatrix * vec4(position, 1.);
          vec4 v = viewMatrix * w;
          gl_Position = projectionMatrix * v;
          float px = aT.x * uPx / max(.1, -v.z);
          vA = aT.y * clamp(px / 1.5, .15, 1.);
          gl_PointSize = clamp(px, 1.5, 190.);
          if (w.x > uCorte || aT.y <= .002) gl_Position = vec4(2., 2., 2., 1.);
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uNit; varying float vA;
        void main(){
          float r = length(gl_PointCoord - .5) * 2.;
          float a = smoothstep(1., uNit, r);
          a *= mix(1., .55 + .45 * smoothstep(.2, .9, r), uNit);
          gl_FragColor = vec4(uColor, vA * a);
          if (gl_FragColor.a < .004) discard;
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.malla = new THREE.Points(this.geo, mat);
    this.malla.frustumCulled = false;
    this.malla.renderOrder = 6;
    this.geo.setDrawRange(0, 0);
  }

  subir(n: number): void {
    this.geo.setDrawRange(0, n);
    this.malla.visible = n > 0;
    if (n === 0) return;
    this.atr[0].clearUpdateRanges();
    this.atr[0].addUpdateRange(0, n * 3);
    this.atr[1].clearUpdateRanges();
    this.atr[1].addUpdateRange(0, n * 2);
    this.atr.forEach((a) => (a.needsUpdate = true));
  }
}
