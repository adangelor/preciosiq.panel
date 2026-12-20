import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { BranchListItem } from '../../core/business-account.models';
import { GestionContextoService } from '../../core/gestion-contexto';
import {
  BajoDeVerdadRespuesta, BajoDeVerdadService, CLASES, CadenaDelProducto, ClaseEvento, nombreClase, precio, variacion,
} from '../../core/bajo-de-verdad';
import { LoadingBarComponent } from '../../layout/loading-bar/loading-bar';

// BP-430 bloque 2 (20-dic-2026) -- "¿BAJÓ DE VERDAD?": en cada evento (Hot Sale, CyberMonday, Black Friday, Navidad), qué
// hicieron las cadenas con sucursal cerca (1, 3, 5 o 10 km) con lo que vende la sucursal: lo bajaron de verdad (contra un
// mes antes), lo inflaron antes de "bajarlo", lo subieron o no lo tocaron. Es lo que hizo cada bandera en el país.
// Desde Inicial (como el historial). Textos en chino: core/idioma-zh-eventos.ts (BP-443).

interface Fila {
  ean: string;
  producto: string | null;
  c: CadenaDelProducto;
}

@Component({
  selector: 'app-bajo-de-verdad',
  standalone: true,
  imports: [RouterLink, LoadingBarComponent],
  templateUrl: './bajo-de-verdad.html',
  styleUrls: ['../gestion/gestion.scss', './bajo-de-verdad.scss'],
})
export class BajoDeVerdadComponent implements OnInit {
  private readonly gestion = inject(GestionContextoService);
  private readonly svc = inject(BajoDeVerdadService);
  private readonly route = inject(ActivatedRoute);

  protected readonly cuenta = signal<number | null>(null);
  protected readonly sucursales = signal<BranchListItem[]>([]);
  protected readonly sucursal = signal<string | null>(null);
  protected readonly radios = [1, 3, 5, 10];
  protected readonly radioKm = signal(3);
  protected readonly sinCuenta = signal(false);
  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly candado = signal(false);
  protected readonly datos = signal<BajoDeVerdadRespuesta | null>(null);
  protected readonly cadena = signal<string | null>(null);
  protected readonly clase = signal<ClaseEvento | null>(null);
  protected readonly texto = signal('');
  protected readonly cuantas = signal(50);
  private evento: number | null = null;

  protected readonly clases = CLASES;
  protected readonly precio = precio;
  protected readonly variacion = variacion;
  protected readonly nombre = nombreClase;

  protected readonly conUbicacion = computed(() => this.sucursales().filter((s) => s.latitude != null && s.longitude != null));
  protected readonly eventoActual = computed(() => this.datos()?.resultado?.evento.eventoId ?? null);

  private readonly filas = computed<Fila[]>(() =>
    (this.datos()?.resultado?.productos ?? []).flatMap((p) => p.cadenas.map((c) => ({ ean: p.ean, producto: p.producto, c }))));

  protected readonly filtradas = computed(() => {
    const cad = this.cadena();
    const cl = this.clase();
    const q = this.texto().trim().toLowerCase();
    return this.filas().filter((f) =>
      (!cad || f.c.cadena === cad) && (!cl || f.c.clase === cl) && (!q || `${f.producto ?? ''} ${f.ean}`.toLowerCase().includes(q)));
  });
  protected readonly visibles = computed(() => this.filtradas().slice(0, this.cuantas()));

  ngOnInit(): void {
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
    this.cargar();
  }

  protected cambiarRadio(ev: Event): void {
    const km = Number((ev.target as HTMLSelectElement).value);
    if (!this.radios.includes(km) || km === this.radioKm()) return;
    this.radioKm.set(km);
    this.cargar();
  }

  protected elegirEvento(id: number): void {
    if (id === this.eventoActual()) return;
    this.evento = id;
    this.cargar();
  }

  protected verCadena(c: string): void {
    this.cadena.set(this.cadena() === c ? null : c);
    this.cuantas.set(50);
  }

  protected elegirCadena(ev: Event): void {
    this.cadena.set((ev.target as HTMLSelectElement).value || null);
    this.cuantas.set(50);
  }

  protected elegirClase(ev: Event): void {
    this.clase.set(((ev.target as HTMLSelectElement).value || null) as ClaseEvento | null);
    this.cuantas.set(50);
  }

  protected onBuscar(ev: Event): void {
    this.texto.set((ev.target as HTMLInputElement).value);
    this.cuantas.set(50);
  }

  protected verMas(): void {
    this.cuantas.update((n) => n + 50);
  }

  protected ayuda(c: ClaseEvento): string {
    return CLASES.find((x) => x.clase === c)?.ayuda ?? '';
  }

  /** "2026-11-27" -> "27/11/2026". */
  protected fecha(iso: string | null | undefined): string {
    if (!iso) return '—';
    const [a, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${a}`;
  }

  private cargar(): void {
    const cuenta = this.cuenta();
    const suc = this.sucursal();
    if (cuenta === null || !suc) return;
    this.cargando.set(true);
    this.error.set(null);
    this.candado.set(false);
    this.svc.leer(cuenta, suc, this.radioKm(), this.evento).subscribe({
      next: (r) => {
        this.datos.set(r);
        this.cadena.set(null);
        this.clase.set(null);
        this.cuantas.set(50);
        this.cargando.set(false);
      },
      error: (e: HttpErrorResponse) => {
        this.cargando.set(false);
        if (e.status === 402) this.candado.set(true);
        else this.error.set(e.error?.error ?? 'No pudimos ver qué hicieron las cadenas de cerca.');
      },
    });
  }
}
