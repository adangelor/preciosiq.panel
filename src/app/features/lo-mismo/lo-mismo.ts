import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BranchListItem } from '../../core/business-account.models';
import { GestionContextoService } from '../../core/gestion-contexto';
import { CategoriasRespuesta, ConRadio, HuecosRespuesta, LoMismoService, TeGananRespuesta } from '../../core/lo-mismo';
import { LoadingBarComponent } from '../../layout/loading-bar/loading-bar';

type Pestana = 'te-ganan' | 'categorias' | 'huecos';

// BP-403 (9-dic-2026, bloque 5) -- "Lo mismo en tu zona": la sucursal contra "lo mismo" de otras marcas en su radio (el del
// último Asesor de esa sucursal, o 3.000 m). Tres pestañas:
//   - Te ganan en lo mismo (desde Inicial): productos 15 % o más arriba de la mediana de lo mismo en el radio, con un
//     ejemplo más barato (es lo que la app le muestra al consumidor en la ficha: "Lo mismo, más barato").
//   - Por categoría (desde Inicial): la diferencia contra la zona por tipo de producto (casi todo el catálogo).
//   - Huecos (desde Avanzado): lo que tiene la mitad de la competencia del radio y la sucursal no.
// Solo cadenas: los otros comercios de la red no aparecen nunca. Los cálculos tardan unos segundos la primera vez.
@Component({
  selector: 'app-lo-mismo',
  standalone: true,
  imports: [RouterLink, LoadingBarComponent],
  templateUrl: './lo-mismo.html',
  styleUrls: ['../gestion/gestion.scss', './lo-mismo.scss'],
})
export class LoMismoComponent implements OnInit {
  private readonly gestion = inject(GestionContextoService);
  private readonly loMismo = inject(LoMismoService);
  private readonly route = inject(ActivatedRoute);

  protected readonly cuenta = signal<number | null>(null);
  protected readonly sucursales = signal<BranchListItem[]>([]);
  protected readonly sucursal = signal<string | null>(null);
  protected readonly pestana = signal<Pestana>('te-ganan');
  protected readonly sinCuenta = signal(false);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  /** 402: el plan no lo trae (con el plan desde el que viene). */
  protected readonly candado = signal<string | null>(null);
  protected readonly apagado = signal(false);

  protected readonly teGanan = signal<ConRadio<TeGananRespuesta> | null>(null);
  protected readonly categorias = signal<ConRadio<CategoriasRespuesta> | null>(null);
  protected readonly huecos = signal<ConRadio<HuecosRespuesta> | null>(null);
  protected readonly q = signal('');
  protected readonly orden = signal<'caras' | 'baratas'>('caras');

  protected readonly conUbicacion = computed(() => this.sucursales().filter((s) => s.latitude != null && s.longitude != null));

  protected readonly teGananFiltrados = computed(() => {
    const d = this.teGanan()?.datos;
    if (!d) return [];
    const q = this.q().trim().toLowerCase();
    return q ? d.items.filter((i) => i.ean.startsWith(q) || i.producto.toLowerCase().includes(q) || (i.categoria ?? '').toLowerCase().includes(q)) : d.items;
  });

  protected readonly categoriasOrdenadas = computed(() => {
    const d = this.categorias()?.datos;
    if (!d) return [];
    const s = this.orden() === 'baratas' ? 1 : -1;
    return [...d.items].sort((a, b) => Number(a.pocosParaComparar) - Number(b.pocosParaComparar) || s * (a.diferenciaPct - b.diferenciaPct));
  });

  ngOnInit(): void {
    const p = this.route.snapshot.queryParamMap.get('ver');
    if (p === 'categorias' || p === 'huecos') this.pestana.set(p);
    this.gestion.load().subscribe({
      next: (g) => {
        if (!g) {
          this.sinCuenta.set(true);
          return;
        }
        this.cuenta.set(g.businessAccountId);
        this.sucursales.set(g.branches);
        const primera = g.branches.find((s) => s.latitude != null && s.longitude != null);
        this.sucursal.set(this.route.snapshot.queryParamMap.get('sucursal') ?? primera?.branchId ?? null);
        this.cargar();
      },
      error: () => this.error.set('No pudimos cargar tu cuenta. Probá recargar la página.'),
    });
  }

  protected elegirSucursal(ev: Event): void {
    this.sucursal.set((ev.target as HTMLSelectElement).value);
    this.teGanan.set(null);
    this.categorias.set(null);
    this.huecos.set(null);
    this.cargar();
  }

  protected verPestana(p: Pestana): void {
    this.pestana.set(p);
    this.cargar();
  }

  protected onBuscar(ev: Event): void {
    this.q.set((ev.target as HTMLInputElement).value);
  }

  private cargar(): void {
    const cuenta = this.cuenta();
    const suc = this.sucursal();
    if (!cuenta || !suc) return;
    const p = this.pestana();
    if ((p === 'te-ganan' && this.teGanan()) || (p === 'categorias' && this.categorias()) || (p === 'huecos' && this.huecos())) return;
    this.cargando.set(true);
    this.error.set(null);
    this.candado.set(null);
    const fallo = (e: HttpErrorResponse) => {
      this.cargando.set(false);
      if (e.status === 402) this.candado.set(p === 'huecos' ? 'Avanzado' : 'Inicial');
      else if (e.status === 404) this.apagado.set(true);
      else this.error.set(e.error?.error ?? 'No pudimos calcularlo. Probá de nuevo en un rato.');
    };
    if (p === 'te-ganan')
      this.loMismo.teGanan(cuenta, suc).subscribe({ next: (r) => { this.cargando.set(false); this.teGanan.set(r); }, error: fallo });
    else if (p === 'categorias')
      this.loMismo.categorias(cuenta, suc).subscribe({ next: (r) => { this.cargando.set(false); this.categorias.set(r); }, error: fallo });
    else this.loMismo.huecos(cuenta, suc).subscribe({ next: (r) => { this.cargando.set(false); this.huecos.set(r); }, error: fallo });
  }

  protected pesos(v: number | null | undefined): string {
    if (v == null) return '—';
    return '$ ' + v.toLocaleString('es-AR', { maximumFractionDigits: v >= 100 ? 0 : 2 });
  }

  protected metros(m: number): string {
    return m >= 1000 ? `${(m / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 })} km` : `${m} m`;
  }

  protected pct(v: number): string {
    return `${v > 0 ? '+' : ''}${v.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
  }
}
