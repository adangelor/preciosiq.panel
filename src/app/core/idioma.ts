// BP-443 (19-dic-2026) -- EL PANEL EN CHINO (y la puerta para otros idiomas).
//
// El panel no tiene un sistema de idiomas: los textos están escritos en castellano en cada plantilla y en el TS. En vez
// de marcar miles de textos a mano, esto traduce LO QUE SE VE: recorre la página, cambia cada texto que esté en el
// diccionario (core/idioma-zh.ts) y queda mirando con un MutationObserver lo que Angular agrega o cambia después.
//
// - En castellano (lo de siempre) no corre NADA: ni observador ni diccionario. El riesgo para el panel de hoy es cero.
// - Solo se cambia el valor del nodo de texto (nodeValue) y algunos atributos (placeholder, title, aria-label, alt):
//   Angular conserva sus nodos y los sigue actualizando; cuando lo hace, el observador traduce el valor nuevo.
// - Lo que no está en el diccionario queda en castellano, nunca roto. En chino, window.piqFaltan() lista lo que se vio
//   sin traducir, para ir completando el diccionario pantalla por pantalla.
// - Los números, precios y fechas siguen con formato argentino (113 lugares lo fijan en 'es-AR'): son pesos argentinos.
// - Los nombres de productos, marcas y cadenas no se traducen: vienen de la base y no están en el diccionario.
// - Para que algo NO se traduzca nunca: translate="no" o la clase notranslate en el elemento.
//
// Se elige con el selector (layout/selector-idioma) o entrando con ?idioma=zh (para mandar el link ya en chino).

export type Idioma = 'es' | 'zh';

const CLAVE = 'piq-idioma';
const IDIOMAS: readonly Idioma[] = ['es', 'zh'];

/** El idioma elegido: ?idioma= en la URL (y se recuerda), si no el guardado, si no castellano. */
export function idiomaActual(): Idioma {
  try {
    const pedido = new URLSearchParams(location.search).get('idioma') ?? new URLSearchParams(location.search).get('lang');
    if (pedido && (IDIOMAS as readonly string[]).includes(pedido)) {
      localStorage.setItem(CLAVE, pedido);
      return pedido as Idioma;
    }
    const guardado = localStorage.getItem(CLAVE);
    return guardado && (IDIOMAS as readonly string[]).includes(guardado) ? (guardado as Idioma) : 'es';
  } catch {
    return 'es';
  }
}

/** Cambia el idioma y recarga: así todo arranca de cero en el idioma nuevo (no quedan textos a medio cambiar). */
export function cambiarIdioma(idioma: Idioma): void {
  try {
    localStorage.setItem(CLAVE, idioma);
  } catch {
    /* sin localStorage: queda lo de la URL */
  }
  const url = new URL(location.href);
  url.searchParams.delete('idioma');
  url.searchParams.delete('lang');
  location.replace(url.toString());
}

// ─── El traductor de la pantalla ────────────────────────────────────────────

export interface Diccionario {
  /** Texto exacto (con los espacios juntados) -> traducción. */
  exactos: Record<string, string>;
  /**
   * Textos con partes que cambian: "Te ganan en {0} productos" -> "有 {0} 个商品比你便宜". {0}, {1}... toman cualquier
   * cosa; el orden de las partes en la traducción puede ser otro.
   */
  conPartes: Record<string, string>;
}

interface Patron {
  re: RegExp;
  destino: string;
}

const ETIQUETAS_SIN_TRADUCIR = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'MAT-ICON', 'svg', 'SVG']);
const ATRIBUTOS = ['placeholder', 'title', 'aria-label', 'alt'] as const;
/** Parece castellano si tiene una palabra de 3 letras o más... */
const LETRAS = /[A-Za-zÁÉÍÓÚÑáéíóúñ¿¡]{3,}/;
/** ...y ningún carácter chino (un texto ya traducido puede tener "BuscaPrecios" o "CSV" adentro). */
const CHINO = /[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/;
/** Después de . ! ? viene espacio y mayúscula: empieza otra oración ("$ 3.850. De 3"; el 3.850 no corta). */
const CORTE_DE_ORACION = /(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÑ¿¡])/;
const PARECE_CASTELLANO = { test: (s: string) => LETRAS.test(s) && !CHINO.test(s) };

/** Junta los espacios como los junta el navegador al mostrar el texto. */
export function juntarEspacios(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

function escaparRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * "Te ganan en {0} productos" -> /^Te ganan en (.*?) productos$/. En el origen:
 * - {0}, {1}...: cualquier cosa (un número, un nombre).
 * - {~0}: solo lo que no son letras (la flechita de orden de una columna: "Producto ▲"), para no comerse otras frases.
 * - {s}: la terminación del plural ("producto{s}", "tiene{s}"): s, es o n, o nada. No se pasa al destino.
 * En el destino, {0}, {1}... van donde los pida el chino (el orden puede ser otro).
 */
export function patronDe(origen: string, destino: string): Patron & { literal: number } {
  let re = '^';
  const orden: number[] = [];
  let ultimo = 0;
  let literal = 0;
  for (const m of origen.matchAll(/\{(~?)(\d+)\}|\{s\}/g)) {
    const fijo = origen.slice(ultimo, m.index);
    re += escaparRe(fijo);
    literal += fijo.length;
    if (m[0] === '{s}') re += '(?:s|es|n)?';
    else {
      orden.push(Number(m[2]));
      re += m[1] === '~' ? '([^A-Za-zÁÉÍÓÚÑáéíóúñ]*)' : '(.*?)';
    }
    ultimo = m.index! + m[0].length;
  }
  re += escaparRe(origen.slice(ultimo)) + '$';
  literal += origen.length - ultimo;
  const dest = destino.replace(/\{~?(\d+)\}/g, (_, n: string) => `$${orden.indexOf(Number(n)) + 1}`);
  return { re: new RegExp(re, 's'), destino: dest, literal };
}

export class TraductorDePantalla {
  private readonly exactos: Map<string, string>;
  private readonly patrones: Patron[];
  private readonly faltan = new Set<string>();
  private observador: MutationObserver | null = null;

  constructor(dic: Diccionario) {
    this.exactos = new Map(Object.entries(dic.exactos).map(([k, v]) => [juntarEspacios(k), v]));
    // Los más largos primero: "Producto{~0}" no tiene que ganarle a "Productos con tu precio {0}".
    this.patrones = Object.entries(dic.conPartes)
      .map(([k, v]) => patronDe(juntarEspacios(k), v))
      .sort((a, b) => b.literal - a.literal);
  }

  /**
   * La traducción de un texto, o null si no está en el diccionario. Si el texto entero no está, se prueba oración por
   * oración: el backend junta varias en un mismo texto ("Hace un mes costaba $ 3.850. De 3 cadenas cerca, la mitad…") y
   * así alcanza con tener cada oración una vez. Si solo algunas están, las otras quedan en castellano.
   */
  traducir(texto: string): string | null {
    const limpio = juntarEspacios(texto);
    if (!limpio) return null;
    const entera = this.unaFrase(limpio);
    if (entera !== null) return entera;
    const oraciones = limpio.split(CORTE_DE_ORACION);
    const trad = oraciones.length < 2 ? [] : oraciones.map((o) => this.unaFrase(o));
    if (trad.some((t) => t !== null)) {
      return trad.map((t, i) => (t === null ? (i > 0 ? ' ' : '') + oraciones[i] + ' ' : t)).join('').trim();
    }
    // Ninguna oración sola: el "corte" era parte de un nombre ("SH. Pantene Detox"), así que vale el patrón entero.
    return this.unaFrase(limpio, false, true);
  }

  private unaFrase(limpio: string, adentro = false, conCortes = false): string | null {
    const exacto = this.exactos.get(limpio);
    if (exacto !== undefined) return exacto;
    if (adentro && !PARECE_CASTELLANO.test(limpio)) return null;
    for (const p of this.patrones) {
      const m = p.re.exec(limpio);
      if (!m) continue;
      // Una parte que se traga otra oración entera ("Hace un mes costaba {0}." con "$ 3.850. De 3 cadenas…" adentro)
      // no vale: mejor que traducir() lo corte en oraciones.
      if (!conCortes && m.slice(1).some((g) => g && CORTE_DE_ORACION.test(g))) continue;
      // Las partes que cambian también pueden ser textos del diccionario ("Hace {0}" con "un rato" adentro), o
      // frases con partes propias ("En {0}, a…" con "Maxi (misma cadena)"): un nivel nomás, para no dar vueltas.
      return p.destino.replace(/\$(\d+)/g, (_, n: string) => {
        const g = m[Number(n)] ?? '';
        const limpia = juntarEspacios(g);
        if (!limpia) return g;
        return (adentro ? this.exactos.get(limpia) : this.unaFrase(limpia, true)) ?? g;
      });
    }
    return null;
  }

  /** Lo que se vio en pantalla sin traducción (solo lo que parece castellano). */
  faltantes(): string[] {
    return [...this.faltan].sort();
  }

  empezar(raiz: Node = document.documentElement): void {
    this.recorrer(raiz);
    this.observador = new MutationObserver((cambios) => {
      for (const c of cambios) {
        if (c.type === 'characterData') this.texto(c.target as Text);
        else if (c.type === 'attributes') this.atributo(c.target as Element, c.attributeName!);
        else c.addedNodes.forEach((n) => this.recorrer(n));
      }
    });
    this.observador.observe(raiz, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATRIBUTOS],
    });
  }

  parar(): void {
    this.observador?.disconnect();
    this.observador = null;
  }

  private recorrer(n: Node): void {
    if (n.nodeType === Node.TEXT_NODE) {
      this.texto(n as Text);
      return;
    }
    if (n.nodeType !== Node.ELEMENT_NODE) return;
    const el = n as Element;
    if (this.saltear(el)) return;
    for (const a of ATRIBUTOS) if (el.hasAttribute(a)) this.atributo(el, a);
    for (let h = el.firstChild; h; h = h.nextSibling) this.recorrer(h);
  }

  private saltear(el: Element): boolean {
    if (ETIQUETAS_SIN_TRADUCIR.has(el.tagName)) return true;
    if (el.getAttribute('translate') === 'no' || el.classList.contains('notranslate')) return true;
    if (el.classList.contains('material-icons') || el.classList.contains('material-symbols-outlined')) return true;
    return (el as HTMLElement).isContentEditable === true;
  }

  private dentroDeAlgoQueNo(n: Node): boolean {
    for (let p = n.parentElement; p; p = p.parentElement) if (this.saltear(p)) return true;
    return false;
  }

  /** Exactos siempre (también "y", "o", "de"); con partes, solo si parece castellano (los números no pagan 100 regex). */
  private buscar(valor: string): string | null {
    const exacto = this.exactos.get(juntarEspacios(valor));
    if (exacto !== undefined) return exacto;
    return PARECE_CASTELLANO.test(valor) ? this.traducir(valor) : null;
  }

  private texto(t: Text): void {
    const valor = t.nodeValue ?? '';
    if (!valor.trim() || this.dentroDeAlgoQueNo(t)) return;
    const trad = this.buscar(valor);
    if (trad === null) {
      if (PARECE_CASTELLANO.test(valor)) this.faltan.add(juntarEspacios(valor));
      return;
    }
    // Se conservan los espacios de los bordes: separan el texto de lo que tiene al lado ("12 productos").
    const antes = /^\s/.test(valor) ? ' ' : '';
    const despues = /\s$/.test(valor) ? ' ' : '';
    const nuevo = antes + trad + despues;
    if (nuevo !== valor) t.nodeValue = nuevo;
  }

  private atributo(el: Element, nombre: string): void {
    const valor = el.getAttribute(nombre);
    if (!valor || !PARECE_CASTELLANO.test(valor) || this.saltear(el)) return;
    const trad = this.buscar(valor);
    if (trad === null) {
      this.faltan.add(juntarEspacios(valor));
      return;
    }
    if (trad !== valor) el.setAttribute(nombre, trad);
  }
}

/**
 * Arranca el idioma elegido antes de que Angular dibuje nada (main.ts). En castellano no hace nada. En chino baja el
 * diccionario (un chunk aparte: quien usa el panel en castellano no lo descarga) y traduce desde el primer dibujo.
 */
export async function arrancarIdioma(): Promise<void> {
  const idioma = idiomaActual();
  document.documentElement.lang = idioma === 'zh' ? 'zh-CN' : 'es';
  if (idioma === 'es') return;
  document.documentElement.classList.add('idioma-zh');
  const { DICCIONARIO_ZH } = await import('./idioma-zh');
  const traductor = new TraductorDePantalla(DICCIONARIO_ZH);
  traductor.empezar();
  (window as unknown as { piqFaltan: () => string[] }).piqFaltan = () => traductor.faltantes();
}
