import { Component, OnInit, inject, signal } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { CsvImportService } from '../../core/csv-import';
import { CsvImportBatch, CsvImportGroup, DeshacerVistaPrevia, RevisionAplicada, RevisionProductos } from '../../core/csv-import.models';
import { BusinessContextService } from '../../core/business-context';
import { PromosParaConfirmarComponent } from '../../shared/promos-para-confirmar/promos-para-confirmar';
import { ConfirmarService } from '../../layout/confirmar/confirmar';

// BP-132 (16-oct-2026) -- una fila del historial: un lote suelto (carga a una sucursal, como siempre) o una carga
// agrupada (zona / todas las sucursales) que se despliega con el lote de cada sucursal.
type FilaHistorial =
  | { tipo: 'lote'; importedAt: string; lote: CsvImportBatch }
  | { tipo: 'grupo'; importedAt: string; grupo: CsvImportGroup };

// 30-nov-2026 -- lo que se daria de baja al aplicar el catalogo completo de una carga (un lote o una carga agrupada).
interface CatalogoPorConfirmar {
  batchId: number | null;
  groupId: number | null;
  destino: string;
  bajas: number;
  sospechoso: boolean;
  ejemplos: string[];
  porSucursal: { nombre: string; aplicado: boolean; bajas: number; publicadosAntes: number; vinieron: number }[];
}

// E5.5 (16-ago-2026) -- pedido de Andres tras un import real con el separador decimal
// mal configurado (~900% de mas en casi todos los precios): "como elimino los precios
// que cargo el ñato" + "deberia haber una pantalla donde pueda cargar las ultimas
// importaciones para desimportar si fuera necesario, ¿no?". Lista las ultimas 20
// corridas de carga masiva (BusinessCsvImportEndpoints.ListBatches) y permite deshacer
// una entera (UndoBatch) -- restaura el precio anterior de cada producto que la corrida
// actualizo y borra los que creo de cero.
//
// BP-132 (16-oct-2026) -- una carga a una zona o a todas las sucursales es UNA fila ("Zona Córdoba Capital · 3
// sucursales"), con Deshacer de la carga entera; desplegada, el lote de cada sucursal con su propio Deshacer.
// Con algun lote deshecho suelto, la carga dice "deshecha en parte".
@Component({
  selector: 'app-csv-import-history',
  standalone: true,
  imports: [RouterLink, DatePipe, DecimalPipe, PromosParaConfirmarComponent],
  templateUrl: './csv-import-history.html',
  styleUrl: './csv-import-history.scss',
})
export class CsvImportHistoryComponent implements OnInit {
  private readonly confirmar = inject(ConfirmarService);
  private readonly csvImportService = inject(CsvImportService);
  private readonly context = inject(BusinessContextService);

  private businessAccountId: number | null = null;

  protected readonly loadingContext = signal(true);
  protected readonly contextErrorMessage = signal<string | null>(null);
  protected readonly noAccountYet = signal(false);

  protected readonly loading = signal(false);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly filas = signal<FilaHistorial[]>([]);
  /** Cargas agrupadas desplegadas (por id de grupo). */
  protected readonly abiertos = signal<Record<number, boolean>>({});

  // Id del lote (o 'g' + id del grupo) que se esta deshaciendo ahora mismo -- deshabilita SOLO su boton, no
  // toda la pantalla (podrian ser lotes de sucursales distintas).
  protected readonly undoingId = signal<string | null>(null);
  protected readonly undoMessage = signal<string | null>(null);

  // BP-169 (19-oct-2026) -- promos de cada lote que quedaron "para confirmar" (de GET /batches) y el lote cuyo
  // panel para confirmarlas esta abierto. En una carga agrupada todos los lotes tienen la misma lista: se usa el primero.
  protected readonly sinConfirmar = signal<Record<number, number>>({});
  protected readonly promosAbiertas = signal<{ batchId: number; grupo: CsvImportGroup | null } | null>(null);

  protected cuenta(): number | null {
    return this.businessAccountId;
  }

  protected sinConfirmarDelGrupo(g: CsvImportGroup): { batchId: number; n: number } | null {
    const mapa = this.sinConfirmar();
    const lote = g.lotes.find((l) => !l.revertedAt && (mapa[l.id] ?? 0) > 0);
    return lote ? { batchId: lote.id, n: mapa[lote.id] } : null;
  }

  protected alternarPromos(batchId: number, grupo: CsvImportGroup | null = null): void {
    this.promosAbiertas.update((abierto) => (abierto?.batchId === batchId ? null : { batchId, grupo }));
    // El panel va debajo de la tabla: que se vea.
    setTimeout(() => document.getElementById('promos-para-confirmar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  /** Lo que quedo sin confirmar en el lote abierto (o en su carga agrupada). */
  protected alCambiarAbiertas(n: number): void {
    const abierto = this.promosAbiertas();
    if (!abierto) return;
    if (abierto.grupo) this.alCambiarPendientesDelGrupo(abierto.grupo, abierto.batchId, n);
    else this.alCambiarPendientes([abierto.batchId], n);
  }

  /** Lo que quedo sin confirmar en esos lotes (los de una carga agrupada cambian juntos). */
  protected alCambiarPendientes(batchIds: number[], n: number): void {
    this.sinConfirmar.update((mapa) => {
      const nuevo = { ...mapa };
      for (const id of batchIds) nuevo[id] = n;
      return nuevo;
    });
  }

  /**
   * En una carga agrupada cambia solo el lote cuya lista esta abierta (si se actualizaran todos, "el primero con
   * pendientes" pasaria a ser otro lote y el panel abierto se cerraria solo); cuando no queda ninguna, todos a cero
   * (el servidor las saca de todos los lotes de la carga).
   */
  protected alCambiarPendientesDelGrupo(g: CsvImportGroup, batchId: number, n: number): void {
    this.alCambiarPendientes(n === 0 ? g.lotes.map((l) => l.id) : [batchId], n);
  }

  ngOnInit(): void {
    this.context.load().subscribe({
      next: (ctx) => {
        this.loadingContext.set(false);
        if (!ctx) {
          this.noAccountYet.set(true);
          return;
        }
        this.businessAccountId = ctx.account.businessAccountId;
        this.loadBatches();
        this.cargarRevision();
      },
      error: () => {
        this.loadingContext.set(false);
        this.contextErrorMessage.set('No pudimos cargar tu cuenta. Probá recargar la página.');
      },
    });
  }

  protected loadBatches(): void {
    if (!this.businessAccountId) return;
    this.loading.set(true);
    this.errorMessage.set(null);

    forkJoin({
      batches: this.csvImportService.listBatches(this.businessAccountId),
      // Un backend sin BP-132 no tiene /groups: el historial sigue con los lotes, como antes.
      groups: this.csvImportService.listGroups(this.businessAccountId).pipe(catchError(() => of([] as CsvImportGroup[]))),
    }).subscribe({
      next: ({ batches, groups }) => {
        this.loading.set(false);
        const enGrupos = new Set(groups.map((g) => g.id));
        const filas: FilaHistorial[] = [
          ...groups.map((g) => ({ tipo: 'grupo' as const, importedAt: g.importedAt, grupo: g })),
          ...batches
            .filter((b) => !(b.groupId != null && enGrupos.has(b.groupId)))
            .map((b) => ({ tipo: 'lote' as const, importedAt: b.importedAt, lote: b })),
        ];
        filas.sort((a, b) => b.importedAt.localeCompare(a.importedAt));
        this.filas.set(filas);
        this.sinConfirmar.set(Object.fromEntries(batches.map((b) => [b.id, b.promosSinConfirmar ?? 0])));
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo cargar el historial de importaciones.');
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // BP-136 / BP-137 / BP-138 (16-oct-2026) -- "Revisar mis productos": las marcas que la carga puso desde la red y no
  // aparecen en el nombre (Rufino: "QSO PORT SALUT" con marca COLGATE KIDS), los EAN que en la red son otro producto y
  // la categoria por nombre. Primero se cuenta y se muestran ejemplos; "Corregir" aplica (el servidor guarda respaldo).
  // ─────────────────────────────────────────────────────────────
  protected readonly revision = signal<RevisionProductos | null>(null);
  protected readonly revisionAplicada = signal<RevisionAplicada | null>(null);
  protected readonly revisando = signal(false);

  /** Hay algo para corregir: marcas, o dudosos que todavia no estan marcados. */
  protected hayParaCorregir(r: RevisionProductos): boolean {
    return r.tablasListas && (r.marcasARevisar > 0 || (r.eanDudososPendientes ?? r.eanDudosos) > 0);
  }

  private cargarRevision(): void {
    if (!this.businessAccountId) return;
    this.csvImportService.getRevision(this.businessAccountId).subscribe({
      next: (r) => this.revision.set(r),
      error: () => this.revision.set(null),   // backend viejo: no se muestra
    });
  }

  protected async aplicarRevision(): Promise<void> {
    const r = this.revision();
    if (!this.businessAccountId || !r || this.revisando()) return;
    const ok = await this.confirmar.pedir({
      titulo: `¿Corregir ${r.marcasARevisar} marca${r.marcasARevisar === 1 ? '' : 's'} y marcar ${r.eanDudosos} EAN dudoso${r.eanDudosos === 1 ? '' : 's'}?`,
      detalle: 'Las marcas pasan a la que se lee en el nombre del producto, o quedan vacías. Se guarda un respaldo.',
      textoAccion: 'Corregir',
    });
    if (!ok) return;
    this.revisando.set(true);
    this.csvImportService.aplicarRevision(this.businessAccountId).subscribe({
      next: (res) => {
        this.revisando.set(false);
        this.revisionAplicada.set(res);
        this.cargarRevision();
      },
      error: (err) => {
        this.revisando.set(false);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo aplicar la revisión.');
      },
    });
  }

  // ─────────────────────────────────────────────────────────────
  // 30-nov-2026 -- catalogo completo desde el historial. Hasta aca solo se podia confirmar al terminar una carga hecha
  // a mano: las de la tarea automatica (BP-127) que pasaban el tope quedaban sin aplicar para siempre (MAG junto 2.341
  // en un mes y medio). Cuenta primero (aplicar = false) y aplica con confirmacion; el servidor lo deja solo en la
  // ultima planilla vigente de cada sucursal.
  // ─────────────────────────────────────────────────────────────
  protected readonly contandoCatalogo = signal(false);
  protected readonly aplicandoCatalogo = signal(false);
  protected readonly catalogo = signal<CatalogoPorConfirmar | null>(null);

  protected bajasDelGrupo(g: CsvImportGroup): number {
    return g.lotes.reduce((n, l) => n + (l.revertedAt ? 0 : (l.bajasCatalogo ?? 0)), 0);
  }

  /** Se aplica en todas las sucursales de la carga o en ninguna: cada una, pendiente y aplicable o ya aplicada. */
  protected catalogoDelGrupoSePuede(g: CsvImportGroup): boolean {
    return (
      !g.deshechaEnParte &&
      g.lotes.some((l) => l.catalogoSePuede) &&
      g.lotes.every((l) => l.catalogoSePuede || l.catalogoAplicadoAt)
    );
  }

  private pedirCatalogo(batchId: number | null, groupId: number | null, destino: string, aplicar: boolean): Observable<CatalogoPorConfirmar> {
    const cuenta = this.businessAccountId!;
    if (groupId != null) {
      return this.csvImportService.catalogoCompletoGrupo(groupId, cuenta, aplicar).pipe(
        map((r) => ({
          batchId,
          groupId,
          destino,
          // Las sucursales donde ya estaba aplicado no se vuelven a contar.
          bajas: r.porSucursal.reduce((n, s) => n + (s.aplicado && !aplicar ? 0 : s.bajas), 0),
          sospechoso: r.sospechoso,
          ejemplos: [...new Set(r.porSucursal.flatMap((s) => s.ejemplos))].slice(0, 10),
          porSucursal: r.porSucursal.map((s) => ({
            nombre: s.branchName,
            aplicado: s.aplicado,
            bajas: s.bajas,
            publicadosAntes: s.publicadosAntes,
            vinieron: s.vinieronEnElArchivo,
          })),
        })),
      );
    }
    return this.csvImportService.catalogoCompleto(batchId!, cuenta, aplicar).pipe(
      map((r) => ({
        batchId,
        groupId,
        destino,
        bajas: r.bajas,
        sospechoso: r.publicadosAntes > 0 && r.bajas > r.publicadosAntes / 2,
        ejemplos: r.ejemplos,
        porSucursal: [
          { nombre: destino, aplicado: r.aplicado, bajas: r.bajas, publicadosAntes: r.publicadosAntes, vinieron: r.vinieronEnElArchivo },
        ],
      })),
    );
  }

  protected contarCatalogo(batchId: number | null, groupId: number | null, destino: string): void {
    if (!this.businessAccountId || this.contandoCatalogo() || this.aplicandoCatalogo()) return;
    this.catalogo.set(null);
    this.errorMessage.set(null);
    this.undoMessage.set(null);
    this.contandoCatalogo.set(true);
    this.pedirCatalogo(batchId, groupId, destino, false).subscribe({
      next: (c) => {
        this.contandoCatalogo.set(false);
        this.catalogo.set(c);
        setTimeout(() => document.getElementById('catalogo-completo')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
      },
      error: (err) => {
        this.contandoCatalogo.set(false);
        this.mostrarError(err?.error?.error ?? 'No pudimos contar los productos que no vinieron en el archivo.');
      },
    });
  }

  protected aplicarCatalogo(): void {
    const c = this.catalogo();
    if (!c || !this.businessAccountId || this.aplicandoCatalogo()) return;
    this.errorMessage.set(null);
    this.aplicandoCatalogo.set(true);
    this.pedirCatalogo(c.batchId, c.groupId, c.destino, true).subscribe({
      next: () => {
        this.aplicandoCatalogo.set(false);
        this.catalogo.set(null);
        this.undoMessage.set(
          `Listo: ${c.bajas.toLocaleString('es-AR')} producto${c.bajas === 1 ? ' pasó' : 's pasaron'} a sin stock en ${c.destino}.`,
        );
        window.scrollTo({ top: 0, behavior: 'smooth' });
        this.loadBatches();
      },
      error: (err) => {
        this.aplicandoCatalogo.set(false);
        this.mostrarError(err?.error?.error ?? 'No se pudieron pasar a sin stock. Probá de nuevo.');
      },
    });
  }

  /** El mensaje de error va arriba de todo: que se vea aunque la tabla sea larga. */
  private mostrarError(mensaje: string): void {
    this.errorMessage.set(mensaje);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected destinoDeLaCarga(g: CsvImportGroup): string {
    const n = `${g.sucursales} sucursal${g.sucursales === 1 ? '' : 'es'}`;
    return g.destino === 'zona' ? `Zona ${g.zonaNombre ?? ''} · ${n}` : `Todas las sucursales · ${g.sucursales}`;
  }

  protected alternar(g: CsvImportGroup): void {
    this.abiertos.set({ ...this.abiertos(), [g.id]: !this.abiertos()[g.id] });
  }

  protected undo(batch: CsvImportBatch): void {
    const businessAccountId = this.businessAccountId;
    if (!businessAccountId || batch.revertedAt || this.undoingId()) return;

    // 4-dic-2026 -- primero lo que haria (sobre todo, lo que cambio DESPUES de esta carga y deshacer pisa).
    this.undoingId.set(String(batch.id));
    this.csvImportService
      .vistaPreviaDeshacerLote(batch.id, businessAccountId)
      .pipe(catchError(() => of(null)))
      .subscribe(async (v) => {
        const titulo = `¿Deshacer esta importación (${batch.totalRows} filas, ${batch.branchName})?`;
        if (!(await this.confirmar.pedir({ titulo, ...this.textoDeshacer(v), textoAccion: 'Deshacer', tono: 'danger' }))) {
          this.undoingId.set(null);
          return;
        }
        this.deshacerLote(batch, businessAccountId);
      });
  }

  /**
   * El detalle de la confirmacion (15-dic: va a la ventana del panel; el titulo es la pregunta). Sin vista previa (backend
   * viejo o error), el de siempre. Lo que se pierde (cambios posteriores) va en el aviso resaltado.
   */
  private textoDeshacer(v: DeshacerVistaPrevia | null): { detalle: string; advertencia: string } {
    if (!v) {
      return {
        detalle:
          'Se les va a restaurar el precio anterior a los productos actualizados, y se van a borrar los productos que la carga ' +
          'creó de cero.',
        advertencia: 'Esto no se puede deshacer.',
      };
    }
    const n = (k: number, uno: string, varios: string) => `${k.toLocaleString('es-AR')} ${k === 1 ? uno : varios}`;
    let detalle = `• ${n(v.aVolver, 'producto vuelve', 'productos vuelven')} al precio que tenían antes de esta carga.`;
    if (v.altas > 0) detalle += `\n• Se borran ${n(v.altas, 'producto', 'productos')} que la carga dio de alta.`;
    let advertencia = '';
    if (v.cambiaronDespues > 0) {
      advertencia =
        `Ojo: ${n(v.cambiaronDespues, 'producto cambió', 'productos cambiaron')} después de esta carga ` +
        `(por otra carga, Formación de precios o Cargar precio). Deshacer ${v.cambiaronDespues === 1 ? 'lo vuelve' : 'los vuelve'} ` +
        `al precio de antes de esta carga y se pierde ese cambio.` +
        (v.ejemplos.length ? ` Por ejemplo: ${v.ejemplos.map((e) => e.trim().replace(/\.+$/, '')).join(', ')}.` : '') +
        ' ';
    }
    return { detalle, advertencia: advertencia + 'Esto no se puede deshacer.' };
  }

  private deshacerLote(batch: CsvImportBatch, businessAccountId: number): void {
    this.catalogo.set(null);
    this.errorMessage.set(null);
    this.undoMessage.set(null);

    this.csvImportService.undoBatch(batch.id, businessAccountId).subscribe({
      next: (result) => {
        this.undoingId.set(null);
        this.undoMessage.set(
          `Listo: se restauraron ${result.restoredCount} precio${result.restoredCount === 1 ? '' : 's'} ` +
            `y se eliminaron ${result.deletedCount} producto${result.deletedCount === 1 ? '' : 's'} nuevo${result.deletedCount === 1 ? '' : 's'}.` +
            // 10-oct-2026 -- catalogo completo: lo que esta carga habia pasado a "sin stock".
            (result.reactivadosCount
              ? ` Volvieron a publicarse ${result.reactivadosCount} que esta carga había pasado a sin stock.`
              : '') +
            // BP-44 (10-oct-2026) -- las promos de la carga también se deshacen.
            (result.promosDesactivadas || result.promosReactivadas
              ? ` Promos: se quitaron ${result.promosDesactivadas ?? 0} que había cargado y volvieron ${result.promosReactivadas ?? 0} que había reemplazado.`
              : ''),
        );
        this.loadBatches();
      },
      error: (err) => {
        this.undoingId.set(null);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo deshacer la importación.');
      },
    });
  }

  // BP-132 -- deshacer la carga entera: cada sucursal que siga vigente (las ya deshechas sueltas no se tocan).
  protected undoGrupo(g: CsvImportGroup): void {
    const businessAccountId = this.businessAccountId;
    if (!businessAccountId || g.revertedAt || this.undoingId()) return;

    const vigentes = g.lotes.filter((l) => !l.revertedAt).map((l) => l.branchName);
    this.undoingId.set(`g${g.id}`);
    this.csvImportService
      .vistaPreviaDeshacerGrupo(g.id, businessAccountId)
      .pipe(catchError(() => of(null)))
      .subscribe(async (v) => {
        const titulo = `¿Deshacer esta carga (${g.totalRows} filas) en ${vigentes.join(', ')}?`;
        if (!(await this.confirmar.pedir({ titulo, ...this.textoDeshacer(v), textoAccion: 'Deshacer', tono: 'danger' }))) {
          this.undoingId.set(null);
          return;
        }
        this.deshacerGrupo(g, businessAccountId);
      });
  }

  private deshacerGrupo(g: CsvImportGroup, businessAccountId: number): void {
    this.catalogo.set(null);
    this.errorMessage.set(null);
    this.undoMessage.set(null);

    this.csvImportService.undoGroup(g.id, businessAccountId).subscribe({
      next: (r) => {
        this.undoingId.set(null);
        this.undoMessage.set(
          `${r.mensaje} Se restauraron ${r.restoredCount} precio${r.restoredCount === 1 ? '' : 's'} ` +
            `y se eliminaron ${r.deletedCount} producto${r.deletedCount === 1 ? '' : 's'} nuevo${r.deletedCount === 1 ? '' : 's'}.` +
            (r.reactivadosCount ? ` Volvieron a publicarse ${r.reactivadosCount} que la carga había pasado a sin stock.` : '') +
            (r.promosDesactivadas || r.promosReactivadas
              ? ` Promos: se quitaron ${r.promosDesactivadas} y volvieron ${r.promosReactivadas}.`
              : ''),
        );
        this.loadBatches();
      },
      error: (err) => {
        this.undoingId.set(null);
        this.errorMessage.set(err?.error?.error ?? 'No se pudo deshacer la carga.');
      },
    });
  }
}
