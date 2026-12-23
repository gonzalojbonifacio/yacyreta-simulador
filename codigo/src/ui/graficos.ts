/** Gráficos en Canvas 2D: registros deslizantes, curva de rendimiento y frecuencímetro de lengüetas. */
import { betaOptimo, rendimiento, resolverCaudal } from '../physics/kaplan';
import type { PuntoHidraulico } from '../physics/kaplan';
import type { Unidad } from '../physics/unidad';
import { el, num } from './dom';
import { N_M, VENTANA_S } from './historial';
import type { Historial } from './historial';

export const TINTA = {
  fondo: '#191813', grilla: '#35332a', eje: '#6a6554', texto: '#b3ab96', claro: '#e8e0cd',
  gen: '#c98a28', dem: '#5b8fd0', frec: '#8cc265', eta: '#c98a28', banda: 'rgba(140,194,101,.13)',
};
const F_CIFRA = "11px 'Chivo Mono', Consolas, monospace";

/** Lienzo nítido que se ajusta a su contenedor y a la densidad de pantalla. */
class Lienzo {
  readonly cv = el('canvas');
  readonly c = this.cv.getContext('2d')!;
  w = 0;
  h = 0;
  private dpr = 0;
  constructor(alto: number, etiqueta: string) {
    this.cv.style.cssText = `display:block;width:100%;height:${alto}px`;
    this.cv.setAttribute('role', 'img');
    this.cv.setAttribute('aria-label', etiqueta);
    this.h = alto;
  }
  preparar(): boolean {
    const w = this.cv.clientWidth;
    if (w < 20) return false;
    const d = Math.min(2, window.devicePixelRatio || 1);
    if (w !== this.w || d !== this.dpr) {
      this.w = w;
      this.dpr = d;
      this.cv.width = Math.round(w * d);
      this.cv.height = Math.round(this.h * d);
    }
    this.c.setTransform(d, 0, 0, d, 0, 0);
    this.c.fillStyle = TINTA.fondo;
    this.c.fillRect(0, 0, w, this.h);
    return true;
  }
}

function escalaLinda(min: number, max: number, n: number): number {
  const b = (max - min) / n;
  const p = 10 ** Math.floor(Math.log10(b));
  const r = b / p;
  return p * (r < 1.5 ? 1 : r < 3.5 ? 2 : r < 7.5 ? 5 : 10);
}

export interface Serie {
  nombre: string;
  color: string;
  datos: (h: Historial) => Float32Array;
  desfase?: (h: Historial, sel: number) => number;
  punteada?: boolean;
}

/** Serie temporal deslizante de 120 s con cursor de lectura. */
export class Registro {
  readonly raiz: HTMLElement;
  private readonly l: Lienzo;
  private lo = 0;
  private hi = 1;
  private mx = -1;
  private readonly lee: HTMLElement;
  private readonly o: { titulo: string; unidad: string; dec: number; alto: number; minRango: number; series: Serie[]; banda?: [number, number]; centro?: number; tope?: [number, number] };

  constructor(o: Registro['o']) {
    this.o = o;
    this.l = new Lienzo(o.alto, `${o.titulo}: últimos ${VENTANA_S} segundos de simulación`);
    this.lee = el('small', { class: 'lee' });
    const clave = o.series.length > 1
      ? el('div', { class: 'clave' }, ...o.series.map((s) => el('span', {}, el('i', { style: `background:${s.color}` }), s.nombre)))
      : null;
    this.raiz = el('figure', { class: 'graf' }, el('figcaption', {}, el('span', {}, o.titulo), this.lee), this.l.cv, clave);
    this.l.cv.addEventListener('pointermove', (e) => { this.mx = e.offsetX; });
    this.l.cv.addEventListener('pointerleave', () => { this.mx = -1; });
  }

  dibujar(h: Historial, sel: number): void {
    if (!this.l.preparar()) return;
    const { c, w, h: H } = this.l;
    const o = this.o;
    const x0 = 40;
    const x1 = w - 6;
    const y0 = 6;
    const y1 = H - 6;
    let a = Infinity;
    let b = -Infinity;
    for (const s of o.series) {
      const d = s.datos(h);
      const off = s.desfase?.(h, sel) ?? 0;
      for (let k = 0; k < h.n; k++) {
        const v = d[off + h.idx(k)];
        if (v < a) a = v;
        if (v > b) b = v;
      }
    }
    if (!Number.isFinite(a)) { a = 0; b = 1; }
    if (o.centro !== undefined) { a = Math.min(a, o.centro); b = Math.max(b, o.centro); }
    const med = (a + b) / 2;
    const medio = Math.max(o.minRango / 2, (b - a) * 0.58);
    a = med - medio;
    b = med + medio;
    if (o.tope) {
      if (a < o.tope[0]) { b += o.tope[0] - a; a = o.tope[0]; }
      if (b > o.tope[1]) { a = Math.max(o.tope[0], a - (b - o.tope[1])); b = o.tope[1]; }
    }
    // La escala se acomoda suave para que las curvas no salten.
    const k0 = Math.abs(this.hi - b) > (b - a) * 3 ? 1 : 0.3;
    this.lo += (a - this.lo) * k0;
    this.hi += (b - this.hi) * k0;
    const lo = this.lo;
    const hi = this.hi;
    const Y = (v: number) => y1 - ((v - lo) / (hi - lo)) * (y1 - y0);
    const X = (k: number) => x1 - ((h.n - 1 - k) / (N_M - 1)) * (x1 - x0);

    c.font = F_CIFRA;
    c.textBaseline = 'middle';
    c.textAlign = 'right';
    if (o.banda) {
      const ya = Math.max(y0, Y(o.banda[1]));
      const yb = Math.min(y1, Y(o.banda[0]));
      if (yb > ya) { c.fillStyle = TINTA.banda; c.fillRect(x0, ya, x1 - x0, yb - ya); }
    }
    const paso = escalaLinda(lo, hi, 3);
    c.lineWidth = 1;
    for (let v = Math.ceil(lo / paso) * paso; v <= hi; v += paso) {
      const y = Math.round(Y(v)) + 0.5;
      if (y < y0 || y > y1) continue;
      c.strokeStyle = o.centro !== undefined && Math.abs(v - o.centro) < paso * 0.01 ? TINTA.eje : TINTA.grilla;
      c.beginPath();
      c.moveTo(x0, y);
      c.lineTo(x1, y);
      c.stroke();
      c.fillStyle = TINTA.texto;
      c.fillText(num(v, paso < 0.1 ? 2 : paso < 1 ? 1 : 0), x0 - 5, y);
    }
    c.save();
    c.beginPath();
    c.rect(x0, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
    c.clip();
    for (const s of o.series) {
      const d = s.datos(h);
      const off = s.desfase?.(h, sel) ?? 0;
      c.strokeStyle = s.color;
      c.lineWidth = 2;
      c.lineJoin = 'round';
      c.setLineDash(s.punteada ? [5, 3] : []);
      c.beginPath();
      for (let k = 0; k < h.n; k++) {
        const y = Y(d[off + h.idx(k)]);
        if (k === 0) c.moveTo(X(k), y);
        else c.lineTo(X(k), y);
      }
      c.stroke();
    }
    c.setLineDash([]);
    c.restore();

    // Cursor de lectura.
    let texto = `${VENTANA_S} s`;
    if (this.mx >= x0 && h.n > 1) {
      const k = Math.round(h.n - 1 - ((x1 - Math.min(this.mx, x1)) / (x1 - x0)) * (N_M - 1));
      if (k >= 0) {
        const i = h.idx(k);
        c.strokeStyle = TINTA.eje;
        c.beginPath();
        c.moveTo(X(k), y0);
        c.lineTo(X(k), y1);
        c.stroke();
        texto = o.series
          .map((s) => {
            const v = s.datos(h)[(s.desfase?.(h, sel) ?? 0) + i];
            c.fillStyle = s.color;
            c.beginPath();
            c.arc(X(k), Y(v), 3.5, 0, 7);
            c.fill();
            return `${o.series.length > 1 ? `${s.nombre} ` : ''}${num(v, o.dec)}`;
          })
          .join(' · ');
        texto = `${texto} ${o.unidad} (hace ${num(h.t[h.idx(h.n - 1)] - h.t[i], 0)} s)`;
      }
    }
    if (this.lee.textContent !== texto) this.lee.textContent = texto;
  }
}

const pt: PuntoHidraulico = { q: 0, h: 0 };

/** Punto de trabajo sobre las curvas η(Q): máquina conjugada y palas fijas en el β actual. */
export class CurvaRendimiento {
  readonly raiz: HTMLElement;
  private readonly l = new Lienzo(138, 'Curva de rendimiento en función del caudal, con el punto de trabajo actual');
  private readonly lee = el('small', { class: 'lee' });

  constructor() {
    this.raiz = el('figure', { class: 'graf' },
      el('figcaption', {}, el('span', {}, 'Rendimiento según el caudal (m³/s)'), this.lee),
      this.l.cv,
      el('div', { class: 'clave' },
        el('span', {}, el('i', { style: `background:${TINTA.eta}` }), 'Palas conjugadas'),
        el('span', {}, el('i', { style: `background:${TINTA.dem}` }), 'Palas fijas en el ángulo actual')),
    );
  }

  dibujar(u: Unidad, hBruto: number, hist: Historial, sel: number): void {
    if (!this.l.preparar()) return;
    const { c, w, h: H } = this.l;
    const x0 = 40;
    const x1 = w - 8;
    const y0 = 8;
    const y1 = H - 20;
    const X = (q: number) => x0 + (q / 900) * (x1 - x0);
    const Y = (e: number) => y1 - (e / 100) * (y1 - y0);
    c.font = F_CIFRA;
    c.lineWidth = 1;
    c.textAlign = 'right';
    c.textBaseline = 'middle';
    for (const e of [0, 25, 50, 75, 100]) {
      c.strokeStyle = TINTA.grilla;
      c.beginPath();
      c.moveTo(x0, Math.round(Y(e)) + 0.5);
      c.lineTo(x1, Math.round(Y(e)) + 0.5);
      c.stroke();
      c.fillStyle = TINTA.texto;
      c.fillText(`${e} %`, x0 - 5, Y(e));
    }
    c.textAlign = 'center';
    for (const q of [200, 400, 600, 800]) c.fillText(String(q), X(q), y1 + 11);

    const curva = (fija: boolean, color: string) => {
      c.strokeStyle = color;
      c.lineWidth = 2;
      c.beginPath();
      for (let k = 0; k <= 60; k++) {
        const a = 0.03 + (k / 60) * 0.97;
        let b = u.beta;
        if (!fija) {
          b = betaOptimo(a, hBruto);
          resolverCaudal(a, b, hBruto, 1, pt);
          b = betaOptimo(a, pt.h);
        }
        resolverCaudal(a, b, hBruto, 1, pt);
        const e = rendimiento(pt.q, pt.h, a, b) * 100;
        if (k === 0) c.moveTo(X(pt.q), Y(e));
        else c.lineTo(X(pt.q), Y(e));
      }
      c.stroke();
    };
    if (hBruto > 0.5) {
      curva(false, TINTA.eta);
      if (!u.palasAuto || Math.abs(u.deltaBeta) > 1) curva(true, TINTA.dem);
    }
    // Estela de los últimos 20 s.
    c.fillStyle = 'rgba(232,224,205,.32)';
    for (let k = Math.max(0, hist.n - 80); k < hist.n; k += 2) {
      const i = sel * N_M + hist.idx(k);
      if (hist.q[i] > 1) c.fillRect(X(hist.q[i]) - 1, Y(hist.eta[i]) - 1, 2, 2);
    }
    c.fillStyle = TINTA.claro;
    c.strokeStyle = TINTA.fondo;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(X(u.q), Y(u.eta * 100), 5, 0, 7);
    c.fill();
    c.stroke();
    const s = `${num(u.eta * 100, 1)} % con ${num(u.q)} m³/s`;
    if (this.lee.textContent !== s) this.lee.textContent = s;
  }
}

/**
 * Frecuencímetro de lengüetas vibrantes: cada lengüeta resuena en su frecuencia y la que coincide
 * con la barra vibra con mayor amplitud, igual que en los tableros electromecánicos.
 */
export class Lenguetas {
  readonly l = new Lienzo(74, 'Frecuencímetro de lengüetas, de 47 a 53 hertz');
  private fase = 0;

  dibujar(f: number, dt: number): void {
    if (!this.l.preparar()) return;
    const { c, w, h: H } = this.l;
    this.fase += dt;
    const n = 25;
    const x0 = 13;
    const paso = (w - 26) / (n - 1);
    const y = 30;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = F_CIFRA;
    for (let i = 0; i < n; i++) {
      const fi = 47 + i * 0.25;
      const d = (f - fi) / 0.17;
      const amp = f > 1 ? 1 / Math.sqrt(1 + d * d * d * d) : 0;
      const alto = 5 + 40 * amp;
      const x = x0 + i * paso;
      const an = Math.max(3, paso * 0.56);
      const enBanda = Math.abs(fi - 50) < 0.26;
      // El borroneo de la vibración: velo tenue y extremos marcados.
      c.fillStyle = enBanda ? 'rgba(140,194,101,.26)' : 'rgba(232,224,205,.2)';
      c.fillRect(x - an / 2, y - alto / 2, an, alto);
      c.fillStyle = amp > 0.35 ? (enBanda ? '#a6db7e' : '#e0a13c') : '#8f8874';
      const osc = Math.sin(this.fase * 46 + i) * (alto / 2 - 2.5) * (amp > 0.04 ? 1 : 0);
      c.fillRect(x - an / 2, y + osc - 2, an, 4);
      if (amp > 0.12) {
        c.fillRect(x - an / 2, y - alto / 2, an, 2.5);
        c.fillRect(x - an / 2, y + alto / 2 - 2.5, an, 2.5);
      }
      if (i % 4 === 0) {
        c.fillStyle = fi === 50 ? TINTA.claro : TINTA.texto;
        c.fillText(String(fi), x, H - 5);
      }
    }
  }
}
