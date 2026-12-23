/** Renderizador, cielo, iluminación, calidad gráfica ajustable y pasada final de imagen. */
import * as THREE from 'three';

export type NivelCalidad = 'baja' | 'media' | 'alta';

export interface Calidad {
  nombre: string;
  /** Escala de resolución sobre píxeles CSS y tope por densidad de pantalla. */
  escala: number;
  topeDpr: number;
  sombras: number;
  msaa: number;
  /** Fracción del presupuesto de partículas. */
  particulas: number;
  /** Factor de distancia para el cambio de detalle. */
  lod: number;
  /** Subdivisión del relieve. */
  finura: number;
  arboles: number;
}

export const CALIDADES: Record<NivelCalidad, Calidad> = {
  baja: { nombre: 'Baja', escala: 0.72, topeDpr: 1, sombras: 0, msaa: 0, particulas: 0.3, lod: 0.55, finura: 0.6, arboles: 0.3 },
  media: { nombre: 'Media', escala: 1, topeDpr: 1, sombras: 1024, msaa: 2, particulas: 0.65, lod: 1, finura: 1, arboles: 0.65 },
  alta: { nombre: 'Alta', escala: 1, topeDpr: 1.5, sombras: 2048, msaa: 4, particulas: 1, lod: 1.6, finura: 1.4, arboles: 1 },
};

export const SOL = new THREE.Vector3(0.56, 0.62, 0.46).normalize();
export const COLOR_HORIZONTE = new THREE.Color(0xd3d6cc);
const COLOR_CENIT = new THREE.Color(0x1f6fae);

/** Función GLSL del cielo, compartida con el reflejo del agua. */
export const GLSL_CIELO = /* glsl */ `
  uniform vec3 uSol; uniform vec3 uHor; uniform vec3 uCen;
  vec3 cielo(vec3 d){
    float h = max(d.y, 0.);
    vec3 c = mix(uHor, uCen, pow(smoothstep(-.02, .5, h), .56));
    float s = max(dot(d, uSol), 0.);
    c += vec3(1.,.82,.52) * (pow(s, 7.) * .2 + pow(s, 90.) * .35);
    return c;
  }`;

export const UNIFORMES_CIELO = {
  uSol: { value: SOL },
  uHor: { value: COLOR_HORIZONTE },
  uCen: { value: COLOR_CENIT },
};

export class Motor3D {
  readonly renderer: THREE.WebGLRenderer;
  readonly escena = new THREE.Scene();
  readonly camara = new THREE.PerspectiveCamera(42, 1, 0.3, 9000);
  readonly sol = new THREE.DirectionalLight(0xffe6bd, 4.6);
  readonly hemisferio = new THREE.HemisphereLight(0xcfdce0, 0x8a6a48, 1.9);
  /** Luz que acompaña a la cámara en el corte y el interior. */
  readonly faro = new THREE.DirectionalLight(0xfff2dc, 0);
  nivel: NivelCalidad = 'media';
  /** Ajuste fino de resolución del usuario (0,5–1,5). */
  ajusteResolucion = 1;
  alCambiarCalidad: ((c: Calidad) => void) | null = null;

  private readonly cielo: THREE.Mesh;
  private rt: THREE.WebGLRenderTarget | null = null;
  private readonly escenaFinal = new THREE.Scene();
  private readonly camFinal = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly matFinal: THREE.ShaderMaterial;
  private ancho = 1;
  private alto = 1;
  private cuadro = 0;
  private readonly foco = new THREE.Vector3();

  constructor(lienzo: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.localClippingEnabled = true;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 0.96;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.shadowMap.autoUpdate = false;
    r.info.autoReset = false;

    this.escena.fog = new THREE.Fog(COLOR_HORIZONTE, 1700, 5200);
    this.cielo = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        depthTest: false,
        fog: false,
        uniforms: UNIFORMES_CIELO,
        vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
        fragmentShader: `varying vec3 vD; ${GLSL_CIELO}
          float hs(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
          float rs(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(hs(i), hs(i+vec2(1,0)), f.x), mix(hs(i+vec2(0,1)), hs(i+vec2(1,1)), f.x), f.y); }
          float fb(vec2 p){ return rs(p)*.5 + rs(p*2.03+3.1)*.26 + rs(p*4.1-7.7)*.14 + rs(p*8.3+1.9)*.1; }
          void main(){
            vec3 d = normalize(vD);
            vec3 c = cielo(d);
            if (d.y > .015) {
              // Cúmulos chatos de tarde de verano.
              vec2 p = d.xz / (d.y + .16) * 2.1 + vec2(4.7, 1.3);
              float n = fb(p), g = fb(p + uSol.xz * .22);
              float m = smoothstep(.5, .66, n) * smoothstep(.015, .1, d.y) * (1. - smoothstep(.5, .95, d.y) * .5);
              vec3 nube = mix(vec3(1.02, .97, .88), vec3(.62, .63, .64), smoothstep(-.02, .16, g - n + .1) * .75);
              c = mix(c, nube, m * .85);
            }
            c = mix(c, uHor * vec3(.62,.58,.5), smoothstep(0., -.25, d.y));
            c += smoothstep(.99965, .9998, dot(d, uSol)) * 6.;
            gl_FragColor = vec4(c, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.cielo.frustumCulled = false;
    this.cielo.renderOrder = -100;
    this.escena.add(this.cielo, this.sol, this.sol.target, this.hemisferio, this.faro, this.faro.target);
    this.sol.shadow.bias = -0.0006;
    this.sol.shadow.normalBias = 0.35;
    this.crearEntorno();

    this.matFinal = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { tImg: { value: null } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `uniform sampler2D tImg; varying vec2 vUv;
        void main(){
          vec3 c = texture2D(tImg, vUv).rgb;
          vec2 q = vUv - .5;
          c *= 1. - dot(q, q) * .42;
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const tri = new THREE.BufferGeometry();
    tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    tri.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    const m = new THREE.Mesh(tri, this.matFinal);
    m.frustumCulled = false;
    this.escenaFinal.add(m);
    this.aplicarCalidad('media');
  }

  /** Reflejos de los metales: un entorno mínimo generado por código. */
  private crearEntorno(): void {
    const s = new THREE.Scene();
    const domo = new THREE.Mesh(
      new THREE.SphereGeometry(50, 24, 16),
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        uniforms: UNIFORMES_CIELO,
        vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec3 vD; ${GLSL_CIELO}
          void main(){
            vec3 d = normalize(vD);
            vec3 c = d.y > 0. ? cielo(d) * 1.1 : mix(uHor * .5, vec3(.13,.1,.07), smoothstep(0., -.5, d.y));
            c += smoothstep(.93, .97, abs(sin(d.x * 5.))) * smoothstep(.3, .7, d.y) * 1.6;
            gl_FragColor = vec4(c, 1.);
          }`,
      }),
    );
    s.add(domo);
    const p = new THREE.PMREMGenerator(this.renderer);
    this.escena.environment = p.fromScene(s, 0.03).texture;
    this.escena.environmentIntensity = 0.75;
    p.dispose();
    domo.geometry.dispose();
    (domo.material as THREE.Material).dispose();
  }

  get calidad(): Calidad {
    return CALIDADES[this.nivel];
  }

  aplicarCalidad(n: NivelCalidad): void {
    this.nivel = n;
    const c = this.calidad;
    this.renderer.shadowMap.enabled = c.sombras > 0;
    this.sol.castShadow = c.sombras > 0;
    if (c.sombras > 0 && this.sol.shadow.mapSize.x !== c.sombras) {
      this.sol.shadow.mapSize.set(c.sombras, c.sombras);
      this.sol.shadow.map?.dispose();
      this.sol.shadow.map = null;
    }
    // Encender o apagar sombras cambia los programas compilados.
    this.escena.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!mat) return;
      if (Array.isArray(mat)) mat.forEach((x) => (x.needsUpdate = true));
      else mat.needsUpdate = true;
    });
    this.dimensionar(this.ancho, this.alto);
    this.alCambiarCalidad?.(c);
  }

  get pixelRatio(): number {
    const c = this.calidad;
    return Math.max(0.35, Math.min(window.devicePixelRatio || 1, c.topeDpr) * c.escala * this.ajusteResolucion);
  }

  dimensionar(w: number, h: number): void {
    this.ancho = Math.max(1, w);
    this.alto = Math.max(1, h);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.ancho, this.alto, false);
    this.camara.aspect = this.ancho / this.alto;
    this.camara.updateProjectionMatrix();
    this.rt?.dispose();
    this.rt = null;
    const c = this.calidad;
    if (c.msaa > 0) {
      const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
      this.rt = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, samples: c.msaa, stencilBuffer: false });
      this.matFinal.uniforms.tImg.value = this.rt.texture;
    }
  }

  /** Centra la cámara de sombras en la zona visible, con un tamaño acorde a la escala. */
  enfocarSol(objetivo: THREE.Vector3, radio: number, faro: number): void {
    const s = this.sol;
    this.foco.copy(objetivo);
    s.target.position.copy(this.foco);
    s.position.copy(SOL).multiplyScalar(radio * 2.2).add(this.foco);
    s.target.updateMatrixWorld();
    const c = s.shadow.camera;
    if (Math.abs(c.right - radio) > 0.01) {
      c.left = c.bottom = -radio;
      c.right = c.top = radio;
      c.near = 1;
      c.far = radio * 5;
      c.updateProjectionMatrix();
      s.shadow.normalBias = Math.min(0.8, radio * 0.0022);
    }
    this.faro.intensity = faro;
    this.faro.position.copy(this.camara.position);
    this.faro.target.position.copy(objetivo);
    this.faro.target.updateMatrixWorld();
  }

  dibujar(): void {
    const r = this.renderer;
    // Las sombras se refrescan un cuadro de cada tres: el ahorro es grande y no se nota.
    if (r.shadowMap.enabled && this.cuadro++ % 3 === 0) r.shadowMap.needsUpdate = true;
    r.info.reset();
    if (this.rt) {
      r.setRenderTarget(this.rt);
      r.render(this.escena, this.camara);
      r.setRenderTarget(null);
      r.render(this.escenaFinal, this.camFinal);
    } else {
      r.render(this.escena, this.camara);
    }
  }
}
