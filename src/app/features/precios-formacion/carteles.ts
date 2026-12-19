import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BusinessContextService } from '../../core/business-context';
import { mensajeDeError } from '../../core/articulos-form';
import { FormacionService } from '../../core/formacion';
import {
  TAMANOS,
  TamanoDeCartel,
  enHojas,
  precioPartido,
  presentacionTexto,
  promoDelCartel,
  referenciaDelCartel,
  sinImpuestosDelCartel,
  tamanoDelPrecio,
} from '../../core/formacion-form';
import { CodigoDeBarras, codigoDeBarras } from '../../core/codigo-barras';
import { CartelItem, CartelesOrigen, CartelesResponse } from '../../core/formacion.models';

const CLAVE_TAMANO = 'preciosiq.carteles.tamano';

/**
 * BP-181 (21-oct-2026) -- carteles de góndola para imprimir en A4, FUERA del shell (como el cartel de la tienda). Entra con
 * ?batchId= o ?groupId= (lo que cambió en esa carga: la formación de precios o cualquier carga masiva) o con ?eans=
 * (una selección). Con un grupo se elige la sucursal (?branchId=), porque cada sucursal puede tener otro precio.
 * Cada cartel: descripción, marca, presentación, precio grande, precio por kilo o litro si aporta, la promo vigente con
 * el texto de la caja (promo-calculator), el código y la fecha.
 * 25-oct-2026: lo que pide la Res. 4/2025 (precio por unidad de medida y "PRECIO SIN IMPUESTOS NACIONALES", los dos más
 * chicos que el precio), el código de barras dibujado (BP-190), el grande en A4 apaisada y el precio que se achica
 * para entrar en el ancho.
 */
@Component({
  selector: 'app-carteles-gondola',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="barra no-imprimir">
      @if (deUnaSeleccion()) {
        <a routerLink="/carteles">← Carteles de góndola</a>
      } @else {
        <a routerLink="/precios/importaciones">← Importaciones</a>
      }
      @if (datos(); as d) {
        <span class="barra__titulo">{{ d.titulo }} · {{ d.items.length }} {{ d.items.length === 1 ? 'cartel' : 'carteles' }}</span>
        @if (d.sucursales.length > 1) {
          <label>Precios de
            <select (change)="elegirSucursal($any($event.target).value)">
              @for (s of d.sucursales; track s.branchId) {
                <option [value]="s.branchId" [selected]="s.branchId === d.sucursal.branchId">{{ s.nombre }}</option>
              }
            </select>
          </label>
        } @else {
          <span>{{ d.sucursal.nombre }}</span>
        }
        <label>Tamaño
          <select (change)="elegirTamano($any($event.target).value)">
            @for (t of tamanos; track t.clave) {
              <option [value]="t.clave" [selected]="t.clave === tamano()">{{ t.etiqueta }}</option>
            }
          </select>
        </label>
        @if (d.items.length > 0) {
          <button type="button" (click)="imprimir()">Imprimir o guardar como PDF</button>
        }
      }
    </div>

    @if (error()) {
      <p class="aviso no-imprimir">{{ error() }}</p>
    } @else if (cargando()) {
      <p class="aviso no-imprimir">Armando los carteles…</p>
    } @else if (datos(); as d) {
      @if (d.items.length === 0) {
        <p class="aviso no-imprimir">
          Esta carga no tiene precios para cartelear: no cambió ningún precio, o se deshizo.
        </p>
      }
      <!-- 4-dic-2026 -- "PRECIO SIN IMPUESTOS NACIONALES" con el 21 % supuesto: si el producto va al 10,5 % sale mal. -->
      @if (sinAlicuota() > 0) {
        <p class="aviso no-imprimir">
          {{ sinAlicuota() }} {{ sinAlicuota() === 1 ? 'cartel calcula' : 'carteles calculan' }} el precio sin impuestos
          nacionales con un IVA del 21 %, porque no tenemos su alícuota. Si alguno va al 10,5 % (frutas, verduras, carne, pan,
          entre otros), sumá la columna de IVA en la <a routerLink="/precios/carga-masiva">carga masiva</a> y volvé a armarlos.
        </p>
      }
      @if (d.noEstan.length > 0) {
        <p class="aviso no-imprimir">
          {{ d.noEstan.length }} {{ d.noEstan.length === 1 ? 'código no tiene' : 'códigos no tienen' }} precio en {{ d.sucursal.nombre }}:
          {{ d.noEstan.slice(0, 10).join(', ') }}{{ d.noEstan.length > 10 ? '…' : '' }}
        </p>
      }
      @for (hoja of hojas(); track $index) {
        <!-- BP-443: los lee el cliente en la góndola: en castellano aunque el panel esté en chino. -->
        <section class="hoja" [class]="'hoja hoja--' + tamano()" translate="no">
          @for (c of hoja; track c.codigo) {
            <article class="cartel" [class.cartel--promo]="!!c.promo">
              <div class="cartel__desc">{{ c.descripcion }}</div>
              <div class="cartel__sub">
                @if (c.marca) { <span>{{ c.marca }}</span> }
                @if (presentacion(c)) { <span>{{ presentacion(c) }}</span> }
              </div>
              @if (promo(c); as p) {
                <div class="cartel__promo">{{ p.texto }}</div>
              }
              <div class="cartel__precio" [style.font-size.mm]="tamanoPrecio(c)">
                <span class="cartel__signo">$</span>{{ partido(c).enteros }}@if (partido(c).centavos) {<sup>{{ partido(c).centavos }}</sup>}
              </div>
              @if (referencia(c)) { <div class="cartel__ref">{{ referencia(c) }}</div> }
              @if (sinImpuestos(c); as s) { <div class="cartel__legal">{{ s }}</div> }
              @if (promo(c)?.ejemplo; as ej) { <div class="cartel__ej">{{ ej }}</div> }
              <div class="cartel__pie">
                @if (barras().get(c.codigo); as b) {
                  <div class="cartel__codigo">
                    <svg class="cartel__barras" [attr.viewBox]="'0 0 ' + b.ancho + ' 40'" preserveAspectRatio="none"
                         shape-rendering="crispEdges" role="img" [attr.aria-label]="'Código ' + c.codigo">
                      @for (r of b.barras; track r.x) { <rect [attr.x]="r.x" y="0" [attr.width]="r.w" height="40" /> }
                    </svg>
                    <span>{{ c.codigo }}</span>
                  </div>
                } @else {
                  <span>{{ c.codigo }}</span>
                }
                <span>{{ fecha }}</span>
              </div>
            </article>
          }
        </section>
      }
    }
  `,
  styles: `
    :host { display: block; background: #e5e7eb; color: #111; min-height: 100vh; font-family: Arial, Helvetica, sans-serif; }
    .barra { display: flex; flex-wrap: wrap; align-items: center; gap: 0.6rem 1.2rem; padding: 0.9rem 1.5rem; background: #fff; border-bottom: 1px solid #d1d5db; }
    .barra__titulo { font-weight: 700; }
    .barra select { margin-left: 0.35rem; padding: 0.3rem; }
    .barra button { margin-left: auto; padding: 0.55rem 1.2rem; border: 0; border-radius: 6px; background: #4f46e5; color: #fff; font-size: 0.95rem; cursor: pointer; }
    .aviso { max-width: 210mm; margin: 1rem auto; padding: 0.75rem 1rem; background: #fff7ed; border: 1px solid #fdba74; border-radius: 8px; }

    /* Una hoja A4 por sección; en pantalla, como hojas sobre la mesa. */
    .hoja { width: 210mm; min-height: 297mm; margin: 1rem auto; padding: 6mm; box-sizing: border-box; background: #fff;
            display: grid; align-content: start; gap: 0; box-shadow: 0 1px 4px rgba(0,0,0,.15); }
    .hoja--chico { grid-template-columns: repeat(3, 66mm); grid-auto-rows: 35.6mm; }
    .hoja--mediano { grid-template-columns: repeat(2, 99mm); grid-auto-rows: 57mm; }
    /* El grande va en A4 APAISADA: 2 x 2 de 142,5 x 99 mm (el tamaño de un cartel de oferta). */
    .hoja--grande { width: 297mm; min-height: 210mm; grid-template-columns: repeat(2, 142.5mm); grid-auto-rows: 99mm; page: apaisada; }

    .cartel { box-sizing: border-box; border: 0.3mm dashed #9ca3af; padding: 2mm 3mm; display: flex; flex-direction: column; overflow: hidden; }
    .cartel__desc { font-weight: 700; text-transform: uppercase; line-height: 1.1; font-size: 3mm;
                    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .cartel__sub { display: flex; gap: 2mm; font-size: 2.4mm; color: #374151; margin-top: 0.5mm; }
    .cartel__promo { align-self: flex-start; background: #dc2626; color: #fff; font-weight: 700; font-size: 3mm; padding: 0.4mm 1.5mm; border-radius: 1mm; margin-top: 1mm; }
    .cartel__precio { font-weight: 800; font-size: 11mm; line-height: 1; margin-top: auto; letter-spacing: -0.3mm; }
    .cartel__precio sup { font-size: 0.45em; vertical-align: 0.9em; margin-left: 0.3mm; }
    .cartel__signo { font-size: 0.55em; vertical-align: 0.55em; margin-right: 0.5mm; }
    .cartel__ref { font-size: 2.4mm; color: #374151; }
    .cartel__ej { font-size: 2.3mm; color: #b91c1c; font-weight: 700; }
    .cartel__legal { font-size: 1.9mm; color: #374151; letter-spacing: 0.05mm; }
    .cartel__pie { display: flex; justify-content: space-between; align-items: flex-end; font-size: 2mm; color: #6b7280; margin-top: 0.8mm; }
    .cartel__codigo { display: flex; flex-direction: column; align-items: center; color: #111; line-height: 1.1; }
    .cartel__barras { display: block; width: 30mm; height: 5mm; fill: #000; }
    /* Ningún renglón se aplasta para hacerle lugar a otro (la descripción quedaba cortada a la mitad en el chico). */
    .cartel > * { flex-shrink: 0; }
    /* En el chico (36 mm de alto) el número va al costado de las barras, no abajo. */
    .hoja--chico .cartel__codigo { flex-direction: row; align-items: flex-end; gap: 1mm; font-size: 1.8mm; }
    .hoja--chico .cartel__barras { width: 28mm; height: 4mm; }
    .hoja--chico .cartel__legal { font-size: 1.7mm; }
    .cartel--promo { border-color: #dc2626; }

    .hoja--mediano .cartel__desc { font-size: 4mm; }
    .hoja--mediano .cartel__sub, .hoja--mediano .cartel__ref { font-size: 3mm; }
    .hoja--mediano .cartel__promo { font-size: 4mm; }
    .hoja--mediano .cartel__precio { font-size: 18mm; }
    .hoja--mediano .cartel__ej { font-size: 3mm; }
    .hoja--mediano .cartel__pie { font-size: 2.5mm; }
    .hoja--mediano .cartel__legal { font-size: 2.4mm; }
    .hoja--mediano .cartel__barras { width: 38mm; height: 8mm; }

    .hoja--grande .cartel { padding: 5mm 6mm; }
    .hoja--grande .cartel__desc { font-size: 6.5mm; -webkit-line-clamp: 2; }
    .hoja--grande .cartel__sub, .hoja--grande .cartel__ref { font-size: 4.2mm; }
    .hoja--grande .cartel__promo { font-size: 6.5mm; padding: 0.8mm 3mm; margin-top: 2mm; }
    .hoja--grande .cartel__ej { font-size: 4.2mm; }
    .hoja--grande .cartel__legal { font-size: 3.2mm; }
    .hoja--grande .cartel__pie { font-size: 3.2mm; }
    .hoja--grande .cartel__barras { width: 46mm; height: 11mm; }

    /* Página con nombre: solo las hojas del tamaño grande salen apaisadas. */
    @page apaisada { size: A4 landscape; margin: 0; }

    @media print {
      @page { size: A4 portrait; margin: 0; }
      :host { background: #fff; }
      .no-imprimir { display: none !important; }
      .hoja { margin: 0; box-shadow: none; page-break-after: always; break-after: page; }
      .hoja:last-of-type { page-break-after: auto; break-after: auto; }
      .cartel__promo { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    }
  `,
})
export class CartelesGondolaComponent implements OnInit {
  private readonly context = inject(BusinessContextService);
  private readonly api = inject(FormacionService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  protected readonly cargando = signal(true);
  protected readonly error = signal<string | null>(null);
  protected readonly datos = signal<CartelesResponse | null>(null);
  /** Carteles cuyo IVA no sale de la ficha (21 % supuesto). Un backend viejo no manda ivaDeLaFicha: no se avisa. */
  protected readonly sinAlicuota = computed(
    () => this.datos()?.items.filter((c) => c.ivaDeLaFicha === false && c.precioSinImpuestos != null).length ?? 0,
  );
  /** Vino de "Carteles de góndola" (una lista de códigos): el enlace de volver lleva ahí, no a Importaciones. */
  protected readonly deUnaSeleccion = signal(false);
  protected readonly tamano = signal<TamanoDeCartel>(leerTamano());
  protected readonly hojas = computed(() => enHojas(this.datos()?.items ?? [], TAMANOS[this.tamano()].porHoja));
  protected readonly tamanos = (Object.keys(TAMANOS) as TamanoDeCartel[]).map((clave) => ({ clave, etiqueta: TAMANOS[clave].etiqueta }));
  protected readonly fecha = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric' });
  private readonly hoy = (() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  })();
  private cuenta: number | null = null;

  ngOnInit(): void {
    this.context.load().subscribe({
      next: (ctx) => {
        if (!ctx) {
          this.cargando.set(false);
          this.error.set('Todavía no tenés un comercio dado de alta.');
          return;
        }
        this.cuenta = ctx.account.businessAccountId;
        this.route.queryParamMap.subscribe((q) => {
          const o = origenDe(q.get('batchId'), q.get('groupId'), q.get('eans'), q.get('branchId'));
          this.deUnaSeleccion.set(!!o?.eans?.length);
          this.cargar(o);
        });
      },
      error: () => {
        this.cargando.set(false);
        this.error.set('No pudimos cargar tu cuenta. Probá recargar la página.');
      },
    });
  }

  private cargar(o: CartelesOrigen | null): void {
    if (this.cuenta == null) return;
    if (!o) {
      this.cargando.set(false);
      this.error.set('Elegí los productos en Carteles de góndola, o abrí los de una carga desde Importaciones.');
      return;
    }
    this.cargando.set(true);
    this.error.set(null);
    this.api.carteles(this.cuenta, o).subscribe({
      next: (r) => {
        this.cargando.set(false);
        this.datos.set(r);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(mensajeDeError(err, 'No pudimos armar los carteles. Probá recargar la página.'));
      },
    });
  }

  protected elegirSucursal(branchId: string): void {
    this.router.navigate([], { relativeTo: this.route, queryParams: { branchId }, queryParamsHandling: 'merge' });
  }

  protected elegirTamano(t: TamanoDeCartel): void {
    this.tamano.set(t);
    try {
      localStorage.setItem(CLAVE_TAMANO, t);
    } catch {
      /* no importa */
    }
  }

  protected imprimir(): void {
    window.print();
  }

  protected presentacion(c: CartelItem): string {
    return presentacionTexto(c.presentacionCantidad, c.presentacionUnidad);
  }

  protected referencia(c: CartelItem): string | null {
    return referenciaDelCartel(c);
  }

  protected promo(c: CartelItem): { texto: string; ejemplo: string | null } | null {
    return promoDelCartel(c, this.hoy);
  }

  protected partido(c: CartelItem): { enteros: string; centavos: string | null } {
    return precioPartido(c.precio);
  }

  protected tamanoPrecio(c: CartelItem): number {
    return tamanoDelPrecio(c.precio, this.tamano());
  }

  protected sinImpuestos(c: CartelItem): string | null {
    return sinImpuestosDelCartel(c);
  }

  /** Las barras de cada código, calculadas una vez por carga (no en cada vuelta del template). */
  protected readonly barras = computed(() => {
    const m = new Map<string, CodigoDeBarras>();
    for (const c of this.datos()?.items ?? []) {
      const b = codigoDeBarras(c.codigo);
      if (b) m.set(c.codigo, b);
    }
    return m;
  });
}

/** Los query params como origen de los carteles, o null si no hay ninguno válido. */
export function origenDe(batchId: string | null, groupId: string | null, eans: string | null, branchId: string | null): CartelesOrigen | null {
  const b = Number(batchId);
  const g = Number(groupId);
  const lista = (eans ?? '').split(/[,;\s]+/).map((x) => x.trim()).filter(Boolean);
  if (batchId && Number.isInteger(b) && b > 0) return { batchId: b, branchId };
  if (groupId && Number.isInteger(g) && g > 0) return { groupId: g, branchId };
  if (lista.length > 0) return { eans: lista, branchId };
  return null;
}

function leerTamano(): TamanoDeCartel {
  try {
    const t = localStorage.getItem(CLAVE_TAMANO);
    return t === 'chico' || t === 'mediano' || t === 'grande' ? t : 'chico';
  } catch {
    return 'chico';
  }
}
