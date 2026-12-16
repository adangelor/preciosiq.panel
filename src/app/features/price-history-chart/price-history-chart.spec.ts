import { TestBed } from '@angular/core/testing';
import { PriceHistoryPoint } from '../../core/price-history.models';
import { PriceHistoryChartComponent, marcasDePrecio } from './price-history-chart';

function punto(diasAtras: number, precio: number, source = 'sepa'): PriceHistoryPoint {
  return {
    capturedAt: new Date(Date.now() - diasAtras * 86_400_000).toISOString(),
    listPrice: precio,
    prevListPrice: null,
    priceDelta: null,
    source,
    changeType: 'UPDATE',
  };
}

describe('PriceHistoryChartComponent (16-dic: ejes y burbujas)', () => {
  function dibujar(points: PriceHistoryPoint[]): HTMLElement {
    const f = TestBed.createComponent(PriceHistoryChartComponent);
    f.componentRef.setInput('points', points);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  }

  it('dibuja ejes, precios del eje, fechas, un punto y una burbuja por cambio', () => {
    const el = dibujar([punto(60, 1450), punto(40, 1520, 'self_reported'), punto(20, 1490), punto(5, 1610, 'crowd')]);
    expect(el.querySelectorAll('line.axis').length).toBe(2);
    expect(el.querySelectorAll('text.tick--y').length).toBeGreaterThanOrEqual(3);
    expect(el.querySelectorAll('text.tick--x').length).toBe(5);
    expect(el.querySelectorAll('circle').length).toBe(4);
    const burbujas = Array.from(el.querySelectorAll('.burbuja text')).map((t) => t.textContent?.replace(/\s/g, ' '));
    expect(burbujas.length).toBe(4);
    expect(burbujas[0]).toContain('1.450');
    console.log('SVG_DEL_GRAFICO ' + el.querySelector('svg')!.outerHTML);
  });

  it('con muchos cambios, burbujas solo en el primero, el último, el mínimo y el máximo', () => {
    const pts = Array.from({ length: 30 }, (_, i) => punto(60 - i * 2, 1000 + ((i * 37) % 200)));
    const el = dibujar(pts);
    expect(el.querySelectorAll('circle').length).toBe(30);
    expect(el.querySelectorAll('.burbuja').length).toBeLessThanOrEqual(4);
  });

  it('un solo precio también se ve (con aire arriba y abajo) y las bajas en cero no cuentan', () => {
    const el = dibujar([punto(10, 999), punto(3, 0)]);
    expect(el.querySelectorAll('circle').length).toBe(1);
    expect(el.querySelectorAll('text.tick--y').length).toBeGreaterThanOrEqual(3);
  });

  it('sin puntos, el aviso', () => {
    expect(dibujar([]).textContent).toContain('Todavía no hay historial');
  });

  it('marcas redondas que cubren el rango', () => {
    const m = marcasDePrecio(1450, 1610);
    expect(m[0]).toBeLessThanOrEqual(1450);
    expect(m[m.length - 1]).toBeGreaterThanOrEqual(1610);
    expect(m.length).toBeGreaterThanOrEqual(3);
    expect(m.length).toBeLessThanOrEqual(7);
  });
});
