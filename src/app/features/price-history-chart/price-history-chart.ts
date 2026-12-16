import { Component, computed, input } from '@angular/core';
import { PriceHistoryPoint } from '../../core/price-history.models';

const WIDTH = 680;
const HEIGHT = 280;
// Margenes del area del grafico: a la izquierda los precios del eje, abajo las fechas, arriba lugar para las burbujas.
const M = { izq: 72, der: 20, arr: 34, aba: 30 };
const DIA = 86_400_000;
/** Con más cambios que esto, las burbujas con el precio van solo en el primero, el último, el mínimo y el máximo. */
const MAX_BURBUJAS = 14;

const SOURCE_COLOR: Record<string, string> = {
  sepa: '#8a8a8a',
  self_reported: '#2e5aac',
  crowd: '#d98a15',
};

interface PlottedPoint {
  x: number;
  y: number;
  price: number;
  date: string;
  source: string;
  color: string;
  /** La burbuja con el precio (null = sin burbuja, solo el punto). */
  burbuja: { x: number; y: number; ancho: number; texto: string } | null;
}

interface Marca {
  pos: number;
  texto: string;
}

// E7.4 -- grafico de evolucion de precio, en SVG puro (sin libreria de charts). 16-dic-2026: ejes con precios y fechas,
// lineas guia, el precio en escalon (vale hasta el cambio siguiente, y el ultimo hasta hoy) y burbujas con el precio en
// cada cambio; antes era solo la linea con puntitos de 4 px y el rango abajo.
@Component({
  selector: 'app-price-history-chart',
  standalone: true,
  templateUrl: './price-history-chart.html',
  styleUrl: './price-history-chart.scss',
})
export class PriceHistoryChartComponent {
  readonly points = input<PriceHistoryPoint[]>([]);

  protected readonly width = WIDTH;
  protected readonly height = HEIGHT;
  protected readonly area = { x0: M.izq, x1: WIDTH - M.der, y0: M.arr, y1: HEIGHT - M.aba };

  /** Los puntos con precio (una baja trae precio 0: no es un precio) y en orden. */
  private readonly validos = computed(() =>
    this.points()
      .filter((p) => p.listPrice > 0)
      .map((p) => ({ ...p, t: new Date(p.capturedAt).getTime() }))
      .sort((a, b) => a.t - b.t),
  );

  private readonly escalas = computed(() => {
    const pts = this.validos();
    if (pts.length === 0) return null;
    const precios = pts.map((p) => p.listPrice);
    // Un poco de aire arriba y abajo, así el mínimo no queda pegado al eje.
    const aire = (Math.max(...precios) - Math.min(...precios)) * 0.08;
    const yTicks = marcasDePrecio(Math.min(...precios) - aire, Math.max(...precios) + aire);
    const pMin = yTicks[0];
    const pMax = yTicks[yTicks.length - 1];
    // El tiempo va del primer cambio a hoy (el último precio sigue vigente), con un día de aire a cada lado.
    const tMin = pts[0].t - DIA;
    const tMax = Math.max(Date.now(), pts[pts.length - 1].t) + DIA / 2;
    const { x0, x1, y0, y1 } = this.area;
    return {
      x: (t: number) => x0 + ((t - tMin) / (tMax - tMin)) * (x1 - x0),
      y: (p: number) => y1 - ((p - pMin) / (pMax - pMin)) * (y1 - y0),
      yTicks,
      tMin,
      tMax,
    };
  });

  protected readonly plotted = computed<PlottedPoint[]>(() => {
    const pts = this.validos();
    const e = this.escalas();
    if (!e || pts.length === 0) return [];
    const precios = pts.map((p) => p.listPrice);
    const iMin = precios.indexOf(Math.min(...precios));
    const iMax = precios.indexOf(Math.max(...precios));
    const conBurbuja = (i: number) =>
      pts.length <= MAX_BURBUJAS || i === 0 || i === pts.length - 1 || i === iMin || i === iMax;
    return pts.map((p, i) => {
      const x = e.x(p.t);
      const y = e.y(p.listPrice);
      const texto = pesos(p.listPrice);
      const ancho = texto.length * 6.6 + 12;
      // La burbuja va arriba del punto; si no entra (el punto está arriba de todo), abajo.
      const by = y - 26 < 2 ? y + 10 : y - 26;
      const bx = Math.min(Math.max(x - ancho / 2, this.area.x0 - 8), WIDTH - ancho - 2);
      return {
        x,
        y,
        price: p.listPrice,
        date: new Date(p.t).toLocaleDateString('es-AR'),
        source: p.source,
        color: SOURCE_COLOR[p.source] ?? '#555',
        burbuja: conBurbuja(i) ? { x: bx, y: by, ancho, texto } : null,
      };
    });
  });

  /** El precio en escalón: cada precio vale hasta el cambio siguiente; el último, hasta hoy. */
  protected readonly pathD = computed(() => {
    const pts = this.plotted();
    const e = this.escalas();
    if (!e || pts.length === 0) return '';
    let d = `M${f(pts[0].x)},${f(pts[0].y)}`;
    for (let i = 1; i < pts.length; i++) d += ` H${f(pts[i].x)} V${f(pts[i].y)}`;
    d += ` H${f(e.x(Math.max(Date.now(), this.validos()[pts.length - 1].t)))}`;
    return d;
  });

  protected readonly marcasY = computed<Marca[]>(() => {
    const e = this.escalas();
    return e ? e.yTicks.map((p) => ({ pos: e.y(p), texto: pesos(p) })) : [];
  });

  protected readonly marcasX = computed<Marca[]>(() => {
    const e = this.escalas();
    if (!e) return [];
    const n = 5;
    const out: Marca[] = [];
    for (let k = 0; k < n; k++) {
      const t = e.tMin + DIA / 2 + ((e.tMax - e.tMin - DIA) * k) / (n - 1);
      const d = new Date(t);
      const anios = new Date(e.tMin).getFullYear() !== new Date(e.tMax).getFullYear();
      const texto = d.toLocaleDateString('es-AR', anios ? { day: '2-digit', month: '2-digit', year: '2-digit' } : { day: '2-digit', month: '2-digit' });
      out.push({ pos: e.x(t), texto });
    }
    return out;
  });

  protected readonly minPriceLabel = computed(() => {
    const pts = this.validos();
    return pts.length ? pesos(Math.min(...pts.map((p) => p.listPrice))) : '';
  });

  protected readonly maxPriceLabel = computed(() => {
    const pts = this.validos();
    return pts.length ? pesos(Math.max(...pts.map((p) => p.listPrice))) : '';
  });

  protected readonly pesos = pesos;
}

function f(n: number): string {
  return n.toFixed(1);
}

/** "$1.580" o "$1.572,50". */
function pesos(n: number): string {
  const entero = Math.abs(n - Math.round(n)) < 0.005;
  return n.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: entero ? 0 : 2, maximumFractionDigits: entero ? 0 : 2 });
}

/** 4 o 5 marcas "redondas" (de a 1, 2, 2,5 o 5 por potencia de 10) que cubren el rango, con aire si es un solo precio. */
export function marcasDePrecio(min: number, max: number): number[] {
  if (max - min < Math.max(1, max * 0.02)) {
    const aire = Math.max(1, max * 0.1);
    min -= aire;
    max += aire;
  }
  const crudo = (max - min) / 4;
  const pot = Math.pow(10, Math.floor(Math.log10(crudo)));
  const paso = [1, 2, 2.5, 5, 10].map((m) => m * pot).find((p) => p >= crudo) ?? 10 * pot;
  const desde = Math.max(0, Math.floor(min / paso) * paso);
  const hasta = Math.ceil(max / paso) * paso;
  const out: number[] = [];
  for (let v = desde; v <= hasta + paso / 1000; v += paso) out.push(Math.round(v * 100) / 100);
  return out;
}
