import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Subject, Subscription, firstValueFrom, of } from 'rxjs';
import { catchError, debounceTime } from 'rxjs/operators';
import { AdvisorService } from '../../core/advisor';
import { PriceZoneItem } from '../../core/advisor.models';
import { ArticulosService } from '../../core/articulos';
import { mensajeDeError, numeroONull, opcionesDeRubro } from '../../core/articulos-form';
import { Proveedor, Rubro } from '../../core/articulos.models';
import { BranchListItem } from '../../core/business-account.models';
import { FormacionService } from '../../core/formacion';
import {
  AVISOS,
  AVISOS_FILTRO,
  PrecioElegido,
  claveDeReferencia,
  competenciaTexto,
  diferenciaPct,
  diferenciaTexto,
  filasExcelSugeridos,
  margenDelPrecio,
  margenUsado,
  nombreDeReferencia,
  pesos,
  referenciaDeClave,
  resumenDeAplicar,
  resumenTexto,
  textoDeRegla,
} from '../../core/formacion-form';
import {
  AjusteDeCostosResponse,
  AplicarPreciosResponse,
  Aviso,
  CadenaCerca,
  DebajoDelCosto,
  DestinoDePrecios,
  ModoSugerido,
  ReglaCompetencia,
  SugeridoItem,
  SugeridosResponse,
  TopeDeRegla,
} from '../../core/formacion.models';
import { GestionContextoService } from '../../core/gestion-contexto';
import { LoadingBarComponent } from '../../layout/loading-bar/loading-bar';

type TipoDestino = 'sucursal' | 'zona' | 'todas';

// BP-181 (21-oct-2026) -- Precios → Formación de precios. Para cada artículo con costo: costo + margen (del artículo, de
// su rubro o el de la cuenta), redondeado, y al lado lo que cobra la competencia de la zona. Se tildan los que se quieren
// mover, se puede corregir el sugerido a mano y "Aplicar" los escribe como una carga masiva más (Importaciones,
// deshacer). Después, los carteles de góndola de lo que cambió. La primera consulta tarda unos segundos (la competencia
// es el mismo cálculo del Asesor); el servidor la guarda 10 minutos, así que filtrar después es rápido.
@Component({
  selector: 'app-formacion-precios',
  standalone: true,
  imports: [RouterLink, LoadingBarComponent],
  templateUrl: './formacion.html',
  styleUrls: ['../gestion/gestion.scss', './formacion.scss'],
})
export class FormacionPreciosComponent implements OnInit, OnDestroy {
  private readonly gestion = inject(GestionContextoService);
  private readonly api = inject(FormacionService);
  private readonly articulos = inject(ArticulosService);
  private readonly advisor = inject(AdvisorService);

  protected readonly cargandoCuenta = signal(true);
  protected readonly sinCuenta = signal(false);
  protected readonly sinPlan = signal(false);
  protected readonly errorCuenta = signal<string | null>(null);
  private readonly cuenta = signal<number | null>(null);

  protected readonly branches = signal<BranchListItem[]>([]);
  protected readonly zonas = signal<PriceZoneItem[]>([]);
  protected readonly rubros = signal<Rubro[]>([]);
  protected readonly proveedores = signal<Proveedor[]>([]);
  protected readonly opcionesRubro = computed(() => opcionesDeRubro(this.rubros()));

  // ---- destino
  protected readonly destinoTipo = signal<TipoDestino>('todas');
  protected readonly branchId = signal<string>('');
  protected readonly zonaId = signal<number | null>(null);

  // ---- filtros
  protected readonly q = signal('');
  protected readonly rubroId = signal<number | null>(null);
  protected readonly proveedorId = signal<number | null>(null);
  protected readonly soloCambios = signal(true);
  protected readonly aviso = signal<Aviso | null>(null);
  protected readonly pagina = signal(1);
  protected readonly tamPagina = 100;

  protected readonly cargando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly datos = signal<SugeridosResponse | null>(null);
  protected readonly paginas = computed(() => {
    const d = this.datos();
    return d ? Math.max(1, Math.ceil(d.total / d.pageSize)) : 1;
  });

  // ---- selección: código → fila; el precio a aplicar es el editado o el sugerido
  protected readonly elegidos = signal<Map<string, SugeridoItem>>(new Map());
  protected readonly editados = signal<Map<string, number>>(new Map());
  protected readonly cantidadElegidos = computed(() => this.elegidos().size);

  // ---- aplicar
  protected readonly confirmando = signal(false);
  protected readonly aplicando = signal(false);
  protected readonly aplicado = signal<AplicarPreciosResponse | null>(null);
  /** Cuántos artículos se mandaron a aplicar (con varias sucursales, `aplicados` cuenta un cambio por sucursal). */
  protected readonly articulosAplicados = signal(0);
  protected readonly resumen = computed(() => resumenDeAplicar(this.preciosElegidos()));

  // ---- ajuste de costos
  protected readonly ajusteAbierto = signal(false);
  protected readonly ajustePor = signal<'proveedor' | 'rubro'>('proveedor');
  protected readonly ajusteId = signal<number | null>(null);
  protected readonly ajustePct = signal<string>('');
  protected readonly ajusteDesde = signal<string>(hoyIso());
  protected readonly ajusteVista = signal<AjusteDeCostosResponse | null>(null);
  protected readonly ajusteListo = signal<AjusteDeCostosResponse | null>(null);
  protected readonly ajustando = signal(false);
  protected readonly ajusteError = signal<string | null>(null);

  protected readonly exportando = signal(false);

  // ---- BP-434: cómo sale el sugerido (costo y margen, o la regla contra la competencia)
  protected readonly reglaAbierta = signal(false);
  protected readonly modoEdit = signal<ModoSugerido>('costo');
  protected readonly sentido = signal<'menos' | 'igual' | 'mas'>('menos');
  protected readonly reglaPct = signal('10');
  protected readonly baseClave = signal('');
  protected readonly topesEdit = signal<{ tipo: TopeDeRegla['tipo']; clave: string }[]>([]);
  protected readonly radioEdit = signal(3000);
  protected readonly guardandoRegla = signal(false);
  protected readonly errorRegla = signal<string | null>(null);
  private reglaLeida = false;
  protected readonly RADIOS = [1000, 2000, 3000, 5000, 10000];
  /** Las cadenas cerca, más la de la regla guardada si en este destino no aparece (así el select la muestra). */
  protected readonly cadenasCerca = computed<CadenaCerca[]>(() => this.datos()?.cadenasCerca ?? []);
  /** La regla de lo que hay en el formulario, o el error. */
  protected readonly reglaArmada = computed<{ r: ReglaCompetencia } | { error: string }>(() => {
    const base = referenciaDeClave(this.baseClave(), this.cadenasCerca());
    if (!base) return { error: 'Elegí contra qué cadena se compara.' };
    let pct = 0;
    if (this.sentido() !== 'igual') {
      const n = numeroONull(this.reglaPct());
      if (n == null || n <= 0 || n > (this.sentido() === 'menos' ? 90 : 500)) return { error: 'Escribí el porcentaje (por ejemplo 5).' };
      pct = this.sentido() === 'menos' ? -n : n;
    }
    const topes: TopeDeRegla[] = [];
    for (const t of this.topesEdit()) {
      const ref = referenciaDeClave(t.clave, this.cadenasCerca());
      if (!ref) return { error: 'Elegí la cadena de cada tope (o sacalo).' };
      topes.push({ tipo: t.tipo, referencia: ref, pct: 0 });
    }
    return { r: { base, pct, topes, radio: this.radioEdit() } };
  });
  protected readonly reglaTexto = computed(() => {
    const a = this.reglaArmada();
    return 'error' in a ? a.error : textoDeRegla(a.r);
  });

  // ---- BP-434: debajo del costo (lo dice el servidor al aplicar)
  protected readonly debajoDelCosto = signal<{ lista: DebajoDelCosto[]; cantidad: number; error: string } | null>(null);
  /** Los tildados que quedan debajo del costo con el precio a aplicar (aviso antes de confirmar). */
  protected readonly elegidosDebajo = computed(() =>
    this.preciosElegidos().filter((f) => f.item.costoEnGondola != null && f.precio < f.item.costoEnGondola).length);
  protected readonly textoDeRegla = textoDeRegla;
  protected readonly nombreDeReferencia = nombreDeReferencia;

  protected readonly AVISOS = AVISOS;
  protected readonly AVISOS_FILTRO = AVISOS_FILTRO;
  protected readonly pesos = pesos;
  protected readonly diferenciaTexto = diferenciaTexto;
  protected readonly margenUsado = margenUsado;
  protected readonly competenciaTexto = competenciaTexto;
  protected readonly resumenTexto = resumenTexto;

  private readonly busqueda$ = new Subject<void>();
  private sub: Subscription | null = null;

  ngOnInit(): void {
    this.sub = this.busqueda$.pipe(debounceTime(350)).subscribe(() => {
      this.pagina.set(1);
      this.cargar();
    });
    this.gestion.load().subscribe({
      next: (g) => {
        this.cargandoCuenta.set(false);
        if (!g) {
          this.sinCuenta.set(true);
          return;
        }
        if (!g.formacionPrecios) {
          this.sinPlan.set(true);
          return;
        }
        this.cuenta.set(g.businessAccountId);
        this.branches.set(g.branches);
        this.restaurarDestino(g.businessAccountId, g.branches);
        this.cargar();
        this.articulos.rubros(g.businessAccountId).subscribe({ next: (r) => this.rubros.set(r), error: () => {} });
        this.articulos.proveedores(g.businessAccountId).subscribe({ next: (p) => this.proveedores.set(p), error: () => {} });
        // Las zonas tienen su propia compuerta de plan: si fallan, la opción "zona" no aparece.
        this.advisor.getPriceZones(g.businessAccountId).pipe(catchError(() => of(null))).subscribe((z) => {
          this.zonas.set(z?.tablaLista ? z.zonas.filter((x) => x.sucursales.length > 0) : []);
          if (this.destinoTipo() === 'zona' && !this.zonas().some((x) => x.id === this.zonaId())) this.elegirDestino('todas');
        });
      },
      error: () => {
        this.cargandoCuenta.set(false);
        this.errorCuenta.set('No pudimos cargar tu cuenta. Probá recargar la página.');
      },
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  // ------------------------------------------------------------------ destino (se recuerda por cuenta)
  private claveDestino(id: number): string {
    return `preciosiq.formacion.destino.${id}`;
  }

  private restaurarDestino(id: number, branches: BranchListItem[]): void {
    this.branchId.set(branches[0]?.branchId ?? '');
    if (branches.length <= 1) this.destinoTipo.set(branches.length === 1 ? 'sucursal' : 'todas');
    try {
      const g = JSON.parse(localStorage.getItem(this.claveDestino(id)) ?? 'null') as { tipo: TipoDestino; branchId?: string; zonaId?: number } | null;
      if (!g) return;
      if (g.tipo === 'sucursal' && g.branchId && branches.some((b) => b.branchId === g.branchId)) {
        this.destinoTipo.set('sucursal');
        this.branchId.set(g.branchId);
      } else if (g.tipo === 'zona' && g.zonaId != null) {
        this.destinoTipo.set('zona');
        this.zonaId.set(g.zonaId);
      } else if (g.tipo === 'todas') this.destinoTipo.set('todas');
    } catch {
      /* sin localStorage: arranca en "todas" */
    }
  }

  private guardarDestino(): void {
    const id = this.cuenta();
    if (id == null) return;
    try {
      localStorage.setItem(this.claveDestino(id), JSON.stringify({ tipo: this.destinoTipo(), branchId: this.branchId(), zonaId: this.zonaId() }));
    } catch {
      /* no importa */
    }
  }

  protected destino(): DestinoDePrecios | null {
    switch (this.destinoTipo()) {
      case 'sucursal': return this.branchId() ? { tipo: 'sucursal', branchId: this.branchId() } : null;
      case 'zona': {
        const z = this.zonaId();
        return z == null ? null : { tipo: 'zona', priceZoneId: z };
      }
      default: return { tipo: 'todas' };
    }
  }

  protected elegirDestino(tipo: TipoDestino): void {
    this.destinoTipo.set(tipo);
    if (tipo === 'zona' && this.zonaId() == null) this.zonaId.set(this.zonas()[0]?.id ?? null);
    this.cambioDeDestino();
  }

  protected onSucursal(e: Event): void {
    this.branchId.set((e.target as HTMLSelectElement).value);
    this.cambioDeDestino();
  }

  protected onZona(e: Event): void {
    this.zonaId.set(Number((e.target as HTMLSelectElement).value));
    this.cambioDeDestino();
  }

  /** Otro destino = otros precios actuales: la selección se descarta. */
  private cambioDeDestino(): void {
    this.guardarDestino();
    this.limpiarSeleccion();
    this.aplicado.set(null);
    this.pagina.set(1);
    this.cargar();
  }

  // ------------------------------------------------------------------ carga
  protected cargar(): void {
    const id = this.cuenta();
    const d = this.destino();
    if (id == null || !d) return;
    this.cargando.set(true);
    this.error.set(null);
    this.api.sugeridos(id, d, {
      q: this.q(), rubroId: this.rubroId(), proveedorId: this.proveedorId(), soloCambios: this.soloCambios(), aviso: this.aviso(),
      page: this.pagina(), pageSize: this.tamPagina,
    }).subscribe({
      next: (r) => {
        this.cargando.set(false);
        this.datos.set(r);
        if (!this.reglaLeida) this.ponerRegla(r);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(mensajeDeError(err, 'No pudimos calcular los precios sugeridos. Probá de nuevo en un minuto.'));
      },
    });
  }

  protected onBuscar(e: Event): void {
    this.q.set((e.target as HTMLInputElement).value);
    this.busqueda$.next();
  }

  protected onRubro(e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    this.rubroId.set(v ? Number(v) : null);
    this.recargarDesdeElPrincipio();
  }

  protected onProveedor(e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    this.proveedorId.set(v ? Number(v) : null);
    this.recargarDesdeElPrincipio();
  }

  protected onSoloCambios(e: Event): void {
    this.soloCambios.set((e.target as HTMLInputElement).checked);
    this.recargarDesdeElPrincipio();
  }

  protected elegirAviso(a: Aviso | null): void {
    this.aviso.set(this.aviso() === a ? null : a);
    this.recargarDesdeElPrincipio();
  }

  private recargarDesdeElPrincipio(): void {
    this.pagina.set(1);
    this.cargar();
  }

  protected irA(p: number): void {
    if (p < 1 || p > this.paginas()) return;
    this.pagina.set(p);
    this.cargar();
  }

  // ------------------------------------------------------------------ selección y edición
  protected precioDe(i: SugeridoItem): number | null {
    return this.editados().get(i.codigo) ?? i.sugerido;
  }

  protected editado(i: SugeridoItem): boolean {
    return this.editados().has(i.codigo);
  }

  protected elegido(i: SugeridoItem): boolean {
    return this.elegidos().has(i.codigo);
  }

  /** Se puede tildar si hay un precio (sugerido o escrito a mano) distinto del actual. */
  /** La diferencia contra el actual con el precio a aplicar: si se corrigió a mano, la del precio corregido. */
  protected difDe(i: SugeridoItem): number | null {
    return this.editado(i) ? diferenciaPct(this.precioDe(i), i.precioActual) : i.diferenciaPct;
  }

  /** BP-434: el sugerido salió de la regla contra la competencia (no de costo + margen). */
  protected porRegla(i: SugeridoItem): boolean {
    return !!i.regla && !i.avisos.includes('sin_base') && i.sugerido != null;
  }

  /**
   * El margen que deja el precio a aplicar cuando no es el de costo + margen: corregido a mano o salido de la regla contra la
   * competencia (null si no, o si no hay costo).
   */
  protected margenEditado(i: SugeridoItem): number | null {
    const d = this.datos();
    const p = this.precioDe(i);
    if (!(this.editado(i) || this.porRegla(i)) || !d || p == null) return null;
    const discrimina = (d.condicionIva ?? 'ri') === 'ri';
    return margenDelPrecio(p, i.costoNeto, i.costoConIva, i.ivaAlicuota, i.impuestosInternosPct, d.configuracion.baseMargen, discrimina);
  }

  protected pctTexto(n: number): string {
    return `${n.toLocaleString('es-AR', { maximumFractionDigits: 1 })} %`;
  }

  /** BP-434: el precio a aplicar queda debajo de lo que cuesta en la góndola. */
  protected debajo(i: SugeridoItem): boolean {
    const p = this.precioDe(i);
    return p != null && i.costoEnGondola != null && p < i.costoEnGondola;
  }

  protected tildable(i: SugeridoItem): boolean {
    const p = this.precioDe(i);
    return p != null && p > 0 && p !== i.precioActual;
  }

  protected alternar(i: SugeridoItem, e: Event): void {
    const on = (e.target as HTMLInputElement).checked;
    const m = new Map(this.elegidos());
    if (on && this.tildable(i)) m.set(i.codigo, i);
    else m.delete(i.codigo);
    this.elegidos.set(m);
    this.confirmando.set(false);
  }

  protected tildarTodasLasQueCambian(): void {
    const m = new Map(this.elegidos());
    for (const i of this.datos()?.items ?? []) if (this.tildable(i)) m.set(i.codigo, i);
    this.elegidos.set(m);
    this.confirmando.set(false);
  }

  protected limpiarSeleccion(): void {
    this.elegidos.set(new Map());
    this.editados.set(new Map());
    this.confirmando.set(false);
  }

  /** El precio escrito a mano: vacío vuelve al sugerido. Escribir un precio tilda la fila. */
  protected onEditar(i: SugeridoItem, e: Event): void {
    const v = numeroONull((e.target as HTMLInputElement).value);
    const ed = new Map(this.editados());
    if (v == null || v <= 0 || v === i.sugerido) ed.delete(i.codigo);
    else ed.set(i.codigo, Math.round(v * 100) / 100);
    this.editados.set(ed);
    const m = new Map(this.elegidos());
    if (this.tildable(i)) m.set(i.codigo, i);
    else m.delete(i.codigo);
    this.elegidos.set(m);
    this.confirmando.set(false);
  }

  private preciosElegidos(): PrecioElegido[] {
    const out: PrecioElegido[] = [];
    for (const i of this.elegidos().values()) {
      const p = this.precioDe(i);
      if (p != null && p > 0) out.push({ item: i, precio: p });
    }
    return out;
  }

  // ------------------------------------------------------------------ aplicar
  protected pedirConfirmacion(): void {
    if (this.cantidadElegidos() === 0) return;
    this.debajoDelCosto.set(null);
    this.confirmando.set(true);
  }

  /** BP-434: la primera vez sin confirmar lo de debajo del costo; si el servidor lo frena, se muestra en rojo y se confirma. */
  protected aplicar(confirmarDebajoDelCosto = false): void {
    const id = this.cuenta();
    const d = this.destino();
    if (id == null || !d || this.aplicando()) return;
    const filas = this.preciosElegidos().map((f) => ({ ean: f.item.codigo, precio: f.precio }));
    if (filas.length === 0) return;
    this.aplicando.set(true);
    this.error.set(null);
    this.api.aplicar(id, d, filas, confirmarDebajoDelCosto).subscribe({
      next: (r) => {
        this.aplicando.set(false);
        this.confirmando.set(false);
        this.debajoDelCosto.set(null);
        this.aplicado.set(r);
        this.articulosAplicados.set(Math.min(filas.length, r.aplicados));
        this.limpiarSeleccion();
        this.cargar();
      },
      error: (err) => {
        this.aplicando.set(false);
        const cuerpo = err?.error as { debajoDelCosto?: DebajoDelCosto[]; cantidad?: number; error?: string } | null;
        if (err?.status === 409 && cuerpo?.debajoDelCosto) {
          this.confirmando.set(false);
          this.debajoDelCosto.set({ lista: cuerpo.debajoDelCosto, cantidad: cuerpo.cantidad ?? cuerpo.debajoDelCosto.length, error: cuerpo.error ?? '' });
          return;
        }
        this.error.set(mensajeDeError(err, 'No pudimos aplicar los precios. No se cambió nada; probá de nuevo.'));
      },
    });
  }

  /** Los query params de /precios/carteles para lo recién aplicado. */
  protected cartelesDeLoAplicado(r: AplicarPreciosResponse): Record<string, number> {
    return r.groupId != null ? { groupId: r.groupId } : { batchId: r.batchId };
  }

  // ------------------------------------------------------------------ BP-434: la regla contra la competencia
  private ponerRegla(r: SugeridosResponse): void {
    this.reglaLeida = true;
    const c = r.configuracion;
    this.modoEdit.set(c.modo === 'competencia' && c.regla ? 'competencia' : 'costo');
    const regla = c.regla;
    if (!regla) {
      // Sin regla guardada: arranca con la cadena que más productos tiene cerca, 5 % más barato.
      const primera = r.cadenasCerca?.[0];
      this.baseClave.set(primera ? `cadena:${primera.cadena}` : 'mas_barata');
      this.sentido.set('menos');
      this.reglaPct.set('5');
      this.topesEdit.set([]);
      this.radioEdit.set(3000);
      return;
    }
    this.baseClave.set(claveDeReferencia(regla.base));
    this.sentido.set(regla.pct === 0 ? 'igual' : regla.pct < 0 ? 'menos' : 'mas');
    this.reglaPct.set(regla.pct === 0 ? '5' : Math.abs(regla.pct).toLocaleString('es-AR', { maximumFractionDigits: 2, useGrouping: false }));
    this.topesEdit.set((regla.topes ?? []).map((t) => ({ tipo: t.tipo, clave: claveDeReferencia(t.referencia) })));
    this.radioEdit.set(regla.radio || 3000);
  }

  /** Las opciones de cadenas para los select: las de cerca, más las que use la regla guardada y acá no estén. */
  protected opcionesDeCadena(): { clave: string; etiqueta: string }[] {
    const out: { clave: string; etiqueta: string }[] = [];
    for (const c of this.cadenasCerca()) {
      out.push({ clave: `cadena:${c.cadena}`, etiqueta: `${c.cadena} (${c.productos.toLocaleString('es-AR')} productos)` });
    }
    const regla = this.datos()?.configuracion.regla;
    const usadas = regla ? [regla.base, ...(regla.topes ?? []).map((t) => t.referencia)] : [];
    for (const u of usadas) {
      const k = claveDeReferencia(u);
      if (u.tipo === 'cadena' && !out.some((o) => o.clave === k)) out.push({ clave: k, etiqueta: `${u.cadena} (no aparece cerca)` });
    }
    return out;
  }

  /** Las banderas sueltas, solo de las cadenas con más de una (Carrefour Express, Carrefour Market…). */
  protected opcionesDeBandera(): { clave: string; etiqueta: string }[] {
    return this.cadenasCerca()
      .filter((c) => c.banderas.length > 1)
      .flatMap((c) => c.banderas.map((b) => ({ clave: `bandera:${b.commerceId}:${b.bannerId}`, etiqueta: `${b.nombre} (${c.cadena})` })));
  }

  protected onModo(m: ModoSugerido): void {
    this.modoEdit.set(m);
    this.errorRegla.set(null);
  }

  protected onSentido(e: Event): void {
    this.sentido.set((e.target as HTMLSelectElement).value as 'menos' | 'igual' | 'mas');
  }

  protected agregarTope(): void {
    if (this.topesEdit().length >= 5) return;
    const otra = this.cadenasCerca().find((c) => `cadena:${c.cadena}` !== this.baseClave());
    this.topesEdit.set([...this.topesEdit(), { tipo: 'no_mas_caro', clave: otra ? `cadena:${otra.cadena}` : 'promedio' }]);
  }

  protected cambiarTope(i: number, cambio: Partial<{ tipo: TopeDeRegla['tipo']; clave: string }>): void {
    this.topesEdit.set(this.topesEdit().map((t, k) => (k === i ? { ...t, ...cambio } : t)));
  }

  protected sacarTope(i: number): void {
    this.topesEdit.set(this.topesEdit().filter((_, k) => k !== i));
  }

  protected valorDe(e: Event): string {
    return (e.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected guardarRegla(): void {
    const id = this.cuenta();
    const d = this.datos();
    if (id == null || !d || this.guardandoRegla()) return;
    const armada = this.reglaArmada();
    if (this.modoEdit() === 'competencia' && 'error' in armada) {
      this.errorRegla.set(armada.error);
      return;
    }
    const c = d.configuracion;
    this.guardandoRegla.set(true);
    this.errorRegla.set(null);
    this.api.guardarConfiguracion(id, {
      margenDefaultPct: c.margenDefaultPct, baseMargen: c.baseMargen, redondeoMultiplo: c.redondeoMultiplo,
      redondeoModo: c.redondeoModo, terminarEn9: c.terminarEn9, avisoCompetenciaPct: c.avisoCompetenciaPct,
      modo: this.modoEdit(),
      regla: 'error' in armada ? (c.regla ?? null) : armada.r,
    }).subscribe({
      next: () => {
        this.guardandoRegla.set(false);
        this.reglaAbierta.set(false);
        this.limpiarSeleccion();
        this.reglaLeida = false;
        this.recargarDesdeElPrincipio();
      },
      error: (err) => {
        this.guardandoRegla.set(false);
        this.errorRegla.set(mensajeDeError(err, 'No pudimos guardar la regla. Probá de nuevo.'));
      },
    });
  }

  // ------------------------------------------------------------------ ajuste de costos
  protected abrirAjuste(): void {
    this.ajusteAbierto.set(!this.ajusteAbierto());
    this.ajusteVista.set(null);
    this.ajusteListo.set(null);
    this.ajusteError.set(null);
  }

  protected onAjustePor(p: 'proveedor' | 'rubro'): void {
    this.ajustePor.set(p);
    this.ajusteId.set(null);
    this.ajusteVista.set(null);
  }

  protected onAjusteId(e: Event): void {
    const v = (e.target as HTMLSelectElement).value;
    this.ajusteId.set(v ? Number(v) : null);
    this.ajusteVista.set(null);
  }

  protected onAjustePct(e: Event): void {
    this.ajustePct.set((e.target as HTMLInputElement).value);
    this.ajusteVista.set(null);
  }

  protected onAjusteDesde(e: Event): void {
    this.ajusteDesde.set((e.target as HTMLInputElement).value);
  }

  protected ajustar(vistaPrevia: boolean): void {
    const id = this.cuenta();
    const objetivo = this.ajusteId();
    const pct = numeroONull(this.ajustePct());
    if (id == null || this.ajustando()) return;
    if (objetivo == null) {
      this.ajusteError.set(this.ajustePor() === 'proveedor' ? 'Elegí el proveedor.' : 'Elegí el rubro.');
      return;
    }
    if (pct == null || pct === 0) {
      this.ajusteError.set('Escribí el porcentaje (por ejemplo 8, o −5 si bajó).');
      return;
    }
    this.ajustando.set(true);
    this.ajusteError.set(null);
    const zona = this.destinoTipo() === 'zona' ? this.zonaId() : null;
    this.api.ajustarCostos({
      businessAccountId: id,
      proveedorId: this.ajustePor() === 'proveedor' ? objetivo : null,
      rubroId: this.ajustePor() === 'rubro' ? objetivo : null,
      porcentaje: pct,
      vigenteDesde: this.ajusteDesde() || null,
      zonaId: zona,
    }, vistaPrevia).subscribe({
      next: (r) => {
        this.ajustando.set(false);
        if (vistaPrevia) {
          this.ajusteVista.set(r);
          return;
        }
        this.ajusteVista.set(null);
        this.ajusteListo.set(r);
        // "El proveedor aumentó 8 %" → ahora, qué precios mover.
        if (this.ajustePor() === 'proveedor') {
          this.proveedorId.set(objetivo);
          this.rubroId.set(null);
        } else {
          this.rubroId.set(objetivo);
          this.proveedorId.set(null);
        }
        this.soloCambios.set(true);
        this.limpiarSeleccion();
        this.recargarDesdeElPrincipio();
      },
      error: (err) => {
        this.ajustando.set(false);
        this.ajusteError.set(mensajeDeError(err, 'No pudimos ajustar los costos. Probá de nuevo.'));
      },
    });
  }

  protected nombreDelAjuste(): string {
    const id = this.ajusteId();
    if (this.ajustePor() === 'proveedor') return this.proveedores().find((p) => p.id === id)?.nombre ?? '';
    return this.rubros().find((r) => r.id === id)?.nombre ?? '';
  }

  // ------------------------------------------------------------------ Excel (todas las páginas con los filtros de ahora)
  protected async descargarExcel(): Promise<void> {
    const id = this.cuenta();
    const d = this.destino();
    if (id == null || !d || this.exportando()) return;
    this.exportando.set(true);
    this.error.set(null);
    try {
      const items: SugeridoItem[] = [];
      for (let page = 1; ; page++) {
        const r = await firstValueFrom(this.api.sugeridos(id, d, {
          q: this.q(), rubroId: this.rubroId(), proveedorId: this.proveedorId(), soloCambios: this.soloCambios(), aviso: this.aviso(),
          page, pageSize: 500,
        }));
        items.push(...r.items);
        if (items.length >= r.total || r.items.length === 0) break;
      }
      const XLSX = await import('@e965/xlsx');
      const libro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(libro, XLSX.utils.json_to_sheet(filasExcelSugeridos(items)), 'Sugeridos');
      XLSX.writeFile(libro, `precios-sugeridos-${hoyIso()}.xlsx`);
    } catch (err) {
      this.error.set(mensajeDeError(err, 'No pudimos armar el Excel. Probá de nuevo.'));
    } finally {
      this.exportando.set(false);
    }
  }

  protected num(n: number): string {
    return n.toLocaleString('es-AR');
  }

  /** BP-209: "2,1 km", "12 km". */
  protected kmTexto(km: number): string {
    return km < 1 ? 'menos de 1 km' : `${km.toLocaleString('es-AR', { maximumFractionDigits: km < 10 ? 1 : 0 })} km`;
  }

  protected avisosDe(i: SugeridoItem): Aviso[] {
    return i.avisos.filter((a) => a !== 'sin_costo');
  }

  protected tituloDeAviso(i: SugeridoItem, a: Aviso): string {
    if (a === 'mayorista' && i.mayorista) return i.mayorista.texto;
    return a === 'dudosa' && i.motivoDudosa ? i.motivoDudosa : AVISOS[a].ayuda;
  }
}

function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
