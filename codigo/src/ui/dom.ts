/** Utilidades mínimas de DOM y controles propios del tablero. */

type Hijo = Node | string | null | undefined;

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, attrs: Record<string, string | boolean | ((e: Event) => void)> = {}, ...hijos: Hijo[]
): HTMLElementTagNameMap[K] {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === 'function') n.addEventListener(k, v);
    else if (typeof v === 'boolean') n.toggleAttribute(k, v);
    else n.setAttribute(k, v);
  }
  for (const h of hijos) if (h !== null && h !== undefined) n.append(h);
  return n;
}

const formatos = new Map<number, Intl.NumberFormat>();
/** Número con separadores argentinos y cantidad fija de decimales. */
export function num(v: number, dec = 0): string {
  let f = formatos.get(dec);
  if (!f) {
    f = new Intl.NumberFormat('es-AR', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    formatos.set(dec, f);
  }
  // Evita el "−0" de los redondeos.
  const r = Math.abs(v) < 0.5 * 10 ** -dec ? 0 : v;
  return f.format(r);
}

/** Escribe texto solo si cambió: evita trabajo de layout en cada refresco. */
export function poner(n: Node, s: string): void {
  if (n.textContent !== s) n.textContent = s;
}

export interface Deslizador {
  raiz: HTMLElement;
  fijar(v: number): void;
  testigo(v: number | null): void;
  habilitar(b: boolean): void;
  nota(s: string): void;
  readonly valor: number;
}

let serie = 0;

/** Regla graduada. `exp` > 1 estira la parte baja de la escala (útil para caudales). */
export function deslizador(o: {
  etiqueta: string;
  unidad: string;
  min: number;
  max: number;
  dec?: number;
  paso?: number;
  exp?: number;
  color?: string;
  conTestigo?: boolean;
  alMover: (v: number) => void;
}): Deslizador {
  const id = `regla-${serie++}`;
  const N = 1000;
  const e = o.exp ?? 1;
  const dec = o.dec ?? 0;
  const paso = o.paso ?? 10 ** -dec;
  const aPos = (v: number) => Math.round(N * Math.pow(Math.min(1, Math.max(0, (v - o.min) / (o.max - o.min))), 1 / e));
  const aVal = (p: number) => Math.round((o.min + (o.max - o.min) * Math.pow(p / N, e)) / paso) * paso;
  const cifra = document.createTextNode('');
  const salida = el('output', { for: id }, cifra, el('i', {}, o.unidad));
  const entrada = el('input', { id, type: 'range', min: '0', max: String(N), step: '1' });
  const testigo = el('span', { class: 'testigo', hidden: true });
  const via = el('div', { class: 'via' }, testigo, entrada);
  const nota = el('div', { class: 'nota', hidden: true });
  const raiz = el('div', { class: 'regla' }, el('div', { class: 'cab' }, el('label', { for: id }, o.etiqueta), salida), via, nota);
  if (o.color) via.style.setProperty('--color', o.color);
  let actual = o.min;
  let hasta = 0;
  const pintar = (v: number, mover: boolean) => {
    actual = v;
    const p = aPos(v);
    if (mover) entrada.value = String(p);
    via.style.setProperty('--p', `${(p / N) * 100}%`);
    poner(cifra, num(v, dec));
    entrada.setAttribute('aria-valuetext', `${num(v, dec)} ${o.unidad}`);
  };
  entrada.addEventListener('input', () => {
    hasta = performance.now() + 500;
    const v = aVal(Number(entrada.value));
    pintar(v, false);
    o.alMover(v);
  });
  pintar(o.min, true);
  return {
    raiz,
    get valor() {
      return actual;
    },
    fijar(v) {
      // Mientras la persona arrastra, manda la mano y no la simulación.
      if (performance.now() < hasta || entrada.matches(':active')) return;
      if (Math.abs(v - actual) > paso * 0.3 || entrada.value !== String(aPos(v))) pintar(v, true);
    },
    testigo(v) {
      testigo.hidden = v === null;
      if (v !== null) testigo.style.setProperty('--m', `calc(${(aPos(v) / N) * 100}% - 1px)`);
    },
    habilitar(b) {
      entrada.disabled = !b;
    },
    nota(s) {
      nota.hidden = s === '';
      poner(nota, s);
    },
  };
}

export interface Llave<T extends string> {
  raiz: HTMLElement;
  fijar(v: T): void;
}

/** Selector de posiciones excluyentes. */
export function llave<T extends string>(nombre: string, ops: ReadonlyArray<readonly [T, string]>, alElegir: (v: T) => void): Llave<T> {
  const raiz = el('div', { class: 'llave', role: 'group', 'aria-label': nombre });
  const bs = new Map<T, HTMLButtonElement>();
  let actual: T | null = null;
  const fijar = (v: T) => {
    if (v === actual) return;
    actual = v;
    bs.forEach((b, k) => b.setAttribute('aria-pressed', String(k === v)));
  };
  for (const [v, t] of ops) {
    const b = el('button', { type: 'button', 'aria-pressed': 'false', click: () => { fijar(v); alElegir(v); } }, t);
    bs.set(v, b);
    raiz.append(b);
  }
  return { raiz, fijar };
}

export interface Lectura {
  raiz: HTMLElement;
  fijar(s: string, clase?: string): void;
}

/** Lectura numérica con rótulo y unidad. */
export function lectura(rotulo: string, unidad = ''): Lectura {
  const t = document.createTextNode('—');
  const b = el('b', {}, t, unidad ? el('i', {}, unidad) : null);
  const raiz = el('div', { class: 'lectura' }, el('span', {}, rotulo), b);
  let cl = '';
  return {
    raiz,
    fijar(s, clase = '') {
      poner(t, s);
      if (clase !== cl) {
        cl = clase;
        b.className = clase;
      }
    },
  };
}

export function tecla(texto: string, alPulsar: () => void, clase = ''): HTMLButtonElement {
  return el('button', { type: 'button', class: `tecla ${clase}`.trim(), click: alPulsar }, texto);
}
