import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { Subject, catchError, debounceTime, distinctUntilChanged, map, of, switchMap } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { environment } from '../../../environments/environment';

// BP-431 (19-dic-2026) -- "¿Qué cadena vende tu marca más barata?" en la landing. Público, sin sesión: por cadena, cuánto
// más barata o más cara vende la marca contra el precio típico de las cadenas. Solo números por cadena (decisión de
// Andrés): ningún precio de producto. El backend frena a 5 búsquedas por minuto y 20 por día por IP, y las marcas de los
// clientes no se pueden buscar. El mismo archivo vive en preciosiq.panel (cambian los textos por `producto`).
//
//   GET /api/public/marcas/sugerir?q=      mientras se escribe
//   GET /api/public/marcas/cadenas?marca=  al buscar

interface Sugerida { marca: string; productos: number; cadenas: number; }
interface Fila { cadena: string; productos: number; diferenciaPct: number; }
interface Resultado { marca: string; fecha: string; productos: number; cadenas: Fila[]; }

@Component({
  selector: 'app-marca-por-cadena',
  standalone: true,
  template: `
    <div class="mc">
      <form class="mc-busca" (submit)="buscar($event)" role="search">
        <label class="mc-oculto" for="mc-marca">Marca</label>
        <input id="mc-marca" type="search" autocomplete="off" maxlength="80"
               [placeholder]="producto() === 'PreciosIQ' ? 'Escribí una marca: Arcor, Dove, Nivea…' : 'Escribí tu marca: Arcor, Dove, Nivea…'"
               [value]="texto()" (input)="escribir($any($event.target).value)"
               (keydown.escape)="sugeridas.set([])" (blur)="cerrarLuego()" />
        <button type="submit" [disabled]="buscando() || texto().trim().length < 2">{{ buscando() ? 'Buscando…' : 'Comparar' }}</button>
        @if (sugeridas().length > 0) {
          <ul class="mc-sug" role="listbox">
            @for (s of sugeridas(); track s.marca) {
              <li role="option" (mousedown)="elegir(s.marca)">
                <b>{{ s.marca }}</b><span>{{ s.productos }} {{ s.productos === 1 ? 'producto' : 'productos' }} · {{ s.cadenas }} cadenas</span>
              </li>
            }
          </ul>
        }
      </form>

      @if (mensaje(); as m) {
        <div class="mc-aviso">
          <p>{{ m }}</p>
          <a href="#demo" class="mc-cta" (click)="pedirDemo($event)">Pedí una demo</a>
        </div>
      }

      @if (resultado(); as r) {
        <div class="mc-res">
          <h3>{{ r.marca }}: cadena por cadena</h3>
          <p class="mc-nota">Contra el precio típico de las cadenas. A la izquierda, más barata; a la derecha, más cara.</p>
          <ul class="mc-filas">
            @for (f of r.cadenas; track f.cadena) {
              <li>
                <span class="mc-cad">{{ f.cadena }}<small>{{ f.productos }} {{ f.productos === 1 ? 'producto' : 'productos' }}</small></span>
                <span class="mc-eje" aria-hidden="true">
                  <i [class.mc-barata]="f.diferenciaPct < -0.5" [class.mc-cara]="f.diferenciaPct > 0.5"
                     [style.width.%]="ancho(f.diferenciaPct)"
                     [style.left.%]="f.diferenciaPct < 0 ? 50 - ancho(f.diferenciaPct) : 50"></i>
                </span>
                <b class="mc-pct" [class.mc-barata]="f.diferenciaPct < -0.5" [class.mc-cara]="f.diferenciaPct > 0.5">{{ leyenda(f.diferenciaPct) }}</b>
              </li>
            }
          </ul>
          <p class="mc-pie">
            Comparamos {{ r.productos }} productos de {{ r.marca }} en {{ r.cadenas.length }} cadenas, con los precios de lista
            de sus sucursales del {{ fecha(r.fecha) }}. El precio típico de cada producto es el del medio entre las cadenas que
            lo venden.
          </p>
          <div class="mc-final">
            <p>{{ producto() === 'PreciosIQ'
                  ? '¿Querés verlo producto por producto, contra las sucursales que tenés cerca?'
                  : '¿Querés verlo producto por producto y sucursal por sucursal, todos los días?' }}</p>
            <a href="#demo" class="mc-cta" (click)="pedirDemo($event)">Pedí una demo</a>
          </div>
        </div>
      }
    </div>
  `,
  styles: [`
    :host { display: block; }
    .mc { max-width: 760px; margin: 30px auto 0; text-align: left; }
    .mc-oculto { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
    .mc-busca { position: relative; display: flex; gap: 10px; }
    .mc-busca input { flex: 1; min-width: 0; font: inherit; font-size: 17px; padding: 14px 18px; border-radius: 14px;
      border: 1px solid var(--line, #e1e6f0); background: #fff; color: var(--navy, #1b2440); }
    .mc-busca input:focus { outline: 2px solid var(--blue, #2e5aac); outline-offset: 1px; }
    .mc-busca button { font: inherit; font-weight: 700; padding: 0 22px; border: 0; border-radius: 14px; cursor: pointer;
      background: var(--blue, #2e5aac); color: #fff; }
    .mc-busca button:disabled { opacity: .55; cursor: default; }
    .mc-sug { position: absolute; z-index: 5; top: calc(100% + 6px); left: 0; right: 0; margin: 0; padding: 6px; list-style: none;
      background: #fff; border: 1px solid var(--line, #e1e6f0); border-radius: 14px; box-shadow: 0 14px 30px rgba(27, 36, 64, .12); }
    .mc-sug li { display: flex; justify-content: space-between; gap: 12px; padding: 10px 12px; border-radius: 10px; cursor: pointer; }
    .mc-sug li:hover { background: var(--sky, #e8eef9); }
    .mc-sug span { color: var(--ink-3, #6a7590); font-size: 13px; }
    .mc-aviso, .mc-res { margin-top: 22px; padding: 22px 24px; border-radius: 18px; background: #fff;
      border: 1px solid var(--line, #e1e6f0); }
    .mc-aviso p { margin: 0 0 12px; color: var(--ink-2, #4a5568); }
    .mc-res h3 { margin: 0 0 4px; font-size: 20px; color: var(--navy, #1b2440); }
    .mc-nota { margin: 0 0 14px; color: var(--ink-3, #6a7590); font-size: 14px; }
    .mc-filas { margin: 0; padding: 0; list-style: none; }
    .mc-filas li { display: grid; grid-template-columns: minmax(120px, 1.2fr) 2fr 128px; align-items: center;
      gap: 12px; padding: 7px 0; border-top: 1px solid var(--border-soft, #edf1f7); }
    .mc-cad { font-weight: 600; color: var(--navy, #1b2440); }
    .mc-cad small { display: block; font-weight: 400; font-size: 12px; color: var(--ink-3, #6a7590); }
    .mc-eje { position: relative; height: 10px; border-radius: 5px; background: var(--bg, #f5f7fb); }
    .mc-eje::after { content: ''; position: absolute; left: 50%; top: -3px; bottom: -3px; width: 1px; background: var(--border-strong, #c9d3e4); }
    .mc-eje i { position: absolute; top: 0; bottom: 0; min-width: 2px; border-radius: 5px; background: var(--text-3, #8f9bb3); }
    .mc-eje i.mc-barata { background: var(--green, #2e8b57); }
    .mc-eje i.mc-cara { background: var(--red, #d64545); }
    .mc-pct { text-align: right; font-size: 14px; color: var(--ink-2, #4a5568); white-space: nowrap; }
    .mc-pct.mc-barata { color: var(--green, #2e8b57); }
    .mc-pct.mc-cara { color: var(--red, #d64545); }
    .mc-pie { margin: 14px 0 0; font-size: 13px; color: var(--ink-3, #6a7590); }
    .mc-final { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 18px;
      padding-top: 16px; border-top: 1px solid var(--line, #e1e6f0); }
    .mc-final p { margin: 0; font-weight: 600; color: var(--navy, #1b2440); }
    .mc-cta { display: inline-block; padding: 11px 20px; border-radius: 12px; font-weight: 700; text-decoration: none;
      background: var(--orange, #f2a33a); color: var(--navy, #1b2440); }
    @media (max-width: 560px) {
      .mc-busca { flex-direction: column; }
      .mc-busca button { padding: 12px; }
      .mc-filas li { grid-template-columns: 1fr auto; }
      .mc-eje { grid-column: 1 / -1; grid-row: 2; }
    }
  `],
})
export class MarcaPorCadenaComponent {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}public/marcas/`;

  /** Cambia los textos: la marca propia (DistribucionIQ) o cualquier marca de la góndola (PreciosIQ). */
  readonly producto = input<'DistribucionIQ' | 'PreciosIQ'>('DistribucionIQ');
  /** Al tocar "Pedí una demo": la landing lleva al formulario con la marca en el mensaje. */
  readonly demo = output<{ evento: Event; marca: string }>();

  protected readonly texto = signal('');
  protected readonly sugeridas = signal<Sugerida[]>([]);
  protected readonly buscando = signal(false);
  protected readonly resultado = signal<Resultado | null>(null);
  protected readonly mensaje = signal<string | null>(null);
  private readonly escrito = new Subject<string>();
  /** Lo que ya se buscó: si sus sugerencias llegan tarde (Enter antes de los 250 ms), no se abren encima del resultado. */
  private sinSugerencias = '';

  constructor() {
    this.escrito.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap(q => q.trim().length < 2
        ? of({ q, lista: [] as Sugerida[] })
        : this.http.get<Sugerida[]>(`${this.base}sugerir`, { params: { q: q.trim() } }).pipe(
            map(lista => ({ q, lista })),
            catchError(() => of({ q, lista: [] as Sugerida[] })))),
      takeUntilDestroyed(inject(DestroyRef)),
    ).subscribe(({ q, lista }) => this.sugeridas.set(q.trim() === this.sinSugerencias ? [] : lista));
  }

  protected escribir(v: string): void {
    if (v.trim() !== this.sinSugerencias) this.sinSugerencias = '';
    this.texto.set(v);
    this.escrito.next(v);
  }

  /** Al salir del buscador se cierra la lista (con una pausa: el click en una sugerencia llega después del blur). */
  protected cerrarLuego(): void {
    setTimeout(() => this.sugeridas.set([]), 150);
  }

  protected elegir(marca: string): void {
    this.sinSugerencias = marca.trim();
    this.texto.set(marca);
    this.sugeridas.set([]);
    this.consultar(marca);
  }

  protected buscar(e: Event): void {
    e.preventDefault();
    this.sinSugerencias = this.texto().trim();
    this.sugeridas.set([]);
    this.consultar(this.texto());
  }

  private consultar(marca: string): void {
    const m = marca.trim();
    if (m.length < 2 || this.buscando()) return;
    this.buscando.set(true);
    this.mensaje.set(null);
    this.http.get<Resultado>(`${this.base}cadenas`, { params: { marca: m } }).subscribe({
      next: r => { this.resultado.set(r); this.buscando.set(false); },
      error: (err: HttpErrorResponse) => {
        this.resultado.set(null);
        this.buscando.set(false);
        this.mensaje.set((err.error as { mensaje?: string } | null)?.mensaje
          ?? 'No pudimos buscar ahora. Probá de nuevo en un rato.');
      },
    });
  }

  protected pedirDemo(e: Event): void {
    this.demo.emit({ evento: e, marca: this.resultado()?.marca ?? this.texto().trim() });
  }

  /** Media barra = 25 % de diferencia (lo de más se corta en el borde). */
  protected ancho(pct: number): number {
    return Math.min(50, Math.abs(pct) * 2);
  }

  protected leyenda(pct: number): string {
    if (Math.abs(pct) <= 0.5) return 'igual';
    const n = Math.abs(pct).toLocaleString('es-AR', { maximumFractionDigits: 0 });
    return pct < 0 ? `${n} % más barata` : `${n} % más cara`;
  }

  protected fecha(iso: string): string {
    const [a, m, d] = iso.split('-');
    return d && m && a ? `${d}/${m}/${a}` : iso;
  }
}
