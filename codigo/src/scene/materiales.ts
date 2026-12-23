/** Texturas procedurales (Canvas 2D) y materiales compartidos. Sin archivos de imagen. */
import * as THREE from 'three';

/** Plano que corta la obra civil: se conserva x ≤ constante. */
export const PLANO_CIVIL = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6);
/** Plano de la máquina: deja sobresalir rodete, eje y rotor respecto del corte. */
export const PLANO_MAQUINA = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 1e6);
const CIVIL = [PLANO_CIVIL];
const MAQ = [PLANO_MAQUINA];

/** Generador pseudoaleatorio determinista para que el mundo sea siempre el mismo. */
export function azar(semilla: number): () => number {
  let s = semilla | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lienzo(w: number, h: number, dibujar: (c: CanvasRenderingContext2D) => void): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  dibujar(cv.getContext('2d')!);
  return cv;
}

function textura(cv: HTMLCanvasElement, rep = 1, srgb = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rep, rep);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Ruido de valor periódico, para manchas que no muestren la costura. */
function ruidoPeriodico(n: number, celdas: number, semilla: number): Float32Array {
  const r = azar(semilla);
  const g = Float32Array.from({ length: celdas * celdas }, () => r());
  const out = new Float32Array(n * n);
  const s = (t: number) => t * t * (3 - 2 * t);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x / n) * celdas;
      const v = (y / n) * celdas;
      const i = u | 0;
      const j = v | 0;
      const a = g[j * celdas + i];
      const b = g[j * celdas + ((i + 1) % celdas)];
      const c = g[((j + 1) % celdas) * celdas + i];
      const d = g[((j + 1) % celdas) * celdas + ((i + 1) % celdas)];
      const fu = s(u - i);
      const fv = s(v - j);
      out[y * n + x] = (a + (b - a) * fu) * (1 - fv) + (c + (d - c) * fu) * fv;
    }
  return out;
}

function pintarRuido(c: CanvasRenderingContext2D, n: number, base: [number, number, number], amp: number, capas: number[], semilla: number): void {
  const img = c.createImageData(n, n);
  const cs = capas.map((k, i) => ruidoPeriodico(n, k, semilla + i * 17));
  const r = azar(semilla + 99);
  for (let i = 0; i < n * n; i++) {
    let v = 0;
    let w = 1;
    let tot = 0;
    for (const k of cs) {
      v += k[i] * w;
      tot += w;
      w *= 0.62;
    }
    v = (v / tot - 0.5) * 2 * amp + (r() - 0.5) * amp * 0.5;
    img.data[i * 4] = base[0] + v;
    img.data[i * 4 + 1] = base[1] + v * 0.98;
    img.data[i * 4 + 2] = base[2] + v * 0.92;
    img.data[i * 4 + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}

/** Hormigón brutalista: juntas de encofrado, chorreaduras de humedad y pasadores. */
const cvHormigon = () =>
  lienzo(512, 512, (c) => {
    pintarRuido(c, 512, [186, 180, 166], 30, [5, 12, 40, 110], 7);
    const r = azar(21);
    for (let i = 0; i < 26; i++) {
      const x = r() * 512;
      const g = c.createLinearGradient(0, 0, 0, 200 + r() * 260);
      g.addColorStop(0, `rgba(78,74,58,${0.1 + r() * 0.14})`);
      g.addColorStop(1, 'rgba(78,74,58,0)');
      c.fillStyle = g;
      c.fillRect(x, 0, 3 + r() * 16, 512);
    }
    c.strokeStyle = 'rgba(84,80,68,.42)';
    c.lineWidth = 1.4;
    for (let y = 0; y <= 512; y += 128) c.strokeRect(-2, y, 516, 128);
    for (let x = 0; x <= 512; x += 256) c.strokeRect(x, -2, 256, 516);
    c.fillStyle = 'rgba(70,66,56,.5)';
    for (let y = 64; y < 512; y += 128) for (let x = 64; x < 512; x += 128) c.fillRect(x, y, 4, 4);
  });

/** Hormigón en corte según convención de dibujo técnico: rayado a 45° y árido. */
const cvCorte = () =>
  lienzo(512, 512, (c) => {
    c.fillStyle = '#b9ae98';
    c.fillRect(0, 0, 512, 512);
    const r = azar(5);
    for (let i = 0; i < 520; i++) {
      const v = 120 + r() * 70;
      c.fillStyle = `rgba(${v},${v - 8},${v - 26},.55)`;
      c.beginPath();
      const s = 1.5 + r() * 5;
      c.ellipse(r() * 512, r() * 512, s, s * (0.5 + r() * 0.5), r() * 3, 0, 7);
      c.fill();
    }
    c.strokeStyle = 'rgba(72,60,42,.5)';
    c.lineWidth = 2;
    c.beginPath();
    for (let i = -512; i < 1024; i += 64) {
      c.moveTo(i, 512);
      c.lineTo(i + 512, 0);
    }
    c.stroke();
  });

const cvMetal = () =>
  lienzo(256, 256, (c) => {
    pintarRuido(c, 256, [214, 212, 206], 14, [4, 9], 3);
    const r = azar(4);
    for (let i = 0; i < 700; i++) {
      c.strokeStyle = `rgba(${r() > 0.5 ? 255 : 70},${r() > 0.5 ? 250 : 70},${r() > 0.5 ? 240 : 66},${r() * 0.12})`;
      const y = r() * 256;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(256, y + (r() - 0.5) * 3);
      c.stroke();
    }
  });

const cvPiso = () =>
  lienzo(512, 512, (c) => {
    pintarRuido(c, 512, [128, 122, 108], 14, [6, 24, 90], 31);
    c.strokeStyle = 'rgba(52,48,40,.7)';
    c.lineWidth = 2;
    for (let i = 0; i <= 512; i += 128) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i, 512);
      c.moveTo(0, i);
      c.lineTo(512, i);
      c.stroke();
    }
  });

/** Grano del suelo: casi blanco, multiplica al color por vértice. */
export const texturaSuelo = (): THREE.CanvasTexture =>
  textura(lienzo(512, 512, (c) => {
    pintarRuido(c, 512, [214, 210, 200], 46, [9, 26, 70, 160], 57);
    const r = azar(58);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = r() < 0.6 ? 'rgba(70,78,40,.22)' : 'rgba(170,96,56,.2)';
      const s = 1 + r() * 4;
      c.beginPath();
      c.ellipse(r() * 512, r() * 512, s, s * 0.7, r() * 3, 0, 7);
      c.fill();
    }
  }));

export interface Materiales {
  hormigon: THREE.MeshStandardMaterial;
  hormigonExt: THREE.MeshStandardMaterial;
  hormigonLiso: THREE.MeshStandardMaterial;
  corte: THREE.MeshStandardMaterial;
  pasaje: THREE.MeshStandardMaterial;
  piso: THREE.MeshStandardMaterial;
  aceroCivil: THREE.MeshStandardMaterial;
  acero: THREE.MeshStandardMaterial;
  rodete: THREE.MeshStandardMaterial;
  cubo: THREE.MeshStandardMaterial;
  directriz: THREE.MeshStandardMaterial;
  bronce: THREE.MeshStandardMaterial;
  polo: THREE.MeshStandardMaterial;
  cobre: THREE.MeshStandardMaterial;
  chapa: THREE.MeshStandardMaterial;
  carcasa: THREE.MeshStandardMaterial;
  grua: THREE.MeshStandardMaterial;
  oscuro: THREE.MeshStandardMaterial;
  oscuroExt: THREE.MeshStandardMaterial;
  compuerta: THREE.MeshStandardMaterial;
  vidrio: THREE.MeshStandardMaterial;
  luz: THREE.MeshBasicMaterial;
}

export function crearMateriales(): Materiales {
  const std = (o: THREE.MeshStandardMaterialParameters, planos: THREE.Plane[] | null = CIVIL) =>
    new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, clippingPlanes: planos, clipShadows: true, ...o });
  const tH = textura(cvHormigon());
  const tC = textura(cvCorte());
  const tM = textura(cvMetal());
  const tP = textura(cvPiso());
  return {
    hormigon: std({ map: tH, bumpMap: tH, bumpScale: 0.6, roughness: 0.93 }),
    hormigonExt: std({ map: tH, color: 0xcfcdc6, roughness: 0.95, envMapIntensity: 0.7 }),
    hormigonLiso: std({ color: 0xb6afa0, roughness: 0.92 }),
    corte: std({ map: tC, roughness: 1, side: THREE.DoubleSide, envMapIntensity: 0.5 }, null),
    pasaje: std({ map: tH, color: 0x8b8a6c, roughness: 0.8, side: THREE.DoubleSide }),
    piso: std({ map: tP, roughness: 0.55, metalness: 0.05 }),
    aceroCivil: std({ color: 0x7d7a70, map: tM, metalness: 0.65, roughness: 0.48, side: THREE.DoubleSide }),
    acero: std({ color: 0xc9c6bd, map: tM, metalness: 0.85, roughness: 0.3 }, MAQ),
    rodete: std({ color: 0xd8d2c2, map: tM, metalness: 0.88, roughness: 0.24, side: THREE.DoubleSide }, MAQ),
    cubo: std({ color: 0xa98a57, map: tM, metalness: 0.8, roughness: 0.36 }, MAQ),
    directriz: std({ color: 0xa9ada3, map: tM, metalness: 0.75, roughness: 0.36 }, MAQ),
    bronce: std({ color: 0xa57b41, map: tM, metalness: 0.85, roughness: 0.34 }, MAQ),
    polo: std({ color: 0x9a4b2c, metalness: 0.35, roughness: 0.5 }, MAQ),
    cobre: std({ color: 0xb06a3a, map: tM, metalness: 0.7, roughness: 0.42, side: THREE.DoubleSide }),
    chapa: std({ color: 0x55584f, metalness: 0.5, roughness: 0.55, side: THREE.DoubleSide }),
    carcasa: std({ color: 0x8d9a80, roughness: 0.52, metalness: 0.12 }),
    grua: std({ color: 0xc78a22, roughness: 0.55, metalness: 0.2 }),
    oscuro: std({ color: 0x3a3a33, roughness: 0.7, metalness: 0.3 }),
    oscuroExt: std({ color: 0x2c2c26, roughness: 0.6, metalness: 0.3 }),
    compuerta: std({ color: 0xa2512f, roughness: 0.6, metalness: 0.25, side: THREE.DoubleSide }),
    vidrio: std({ color: 0x38433c, roughness: 0.18, metalness: 0.4 }),
    luz: new THREE.MeshBasicMaterial({ color: 0xfff0cf, clippingPlanes: CIVIL }),
  };
}
