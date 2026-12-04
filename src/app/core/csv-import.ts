import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  CatalogoCompletoGrupoResult,
  CatalogoCompletoResult,
  ConfirmarPromosResponse,
  PromoConfirmada,
  PromosParaConfirmarResponse,
  CsvImportBatch,
  CsvImportChunkOptions,
  CsvImportDestino,
  CsvImportGroup,
  CsvImportResult,
  CsvMapping,
  CsvMappingTestResult,
  CsvPreviewResponse,
  SaveCsvMappingRequest,
  UndoCsvImportBatchResult,
  DeshacerVistaPrevia,
  UndoCsvImportGroupResult,
  RevisionAplicada,
  RevisionProductos,
  SimulacionCompetenciaResumen,
  SimulacionFilasResponse,
  SimulacionFiltros,
  SimulacionResumen,
  SimularTandaResponse,
  VerificarSimulacionResponse,
} from './csv-import.models';

// Cliente de BusinessCsvImportEndpoints.cs (E5).
@Injectable({ providedIn: 'root' })
export class CsvImportService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}business/csv-import`;

  preview(businessAccountId: number, file: File): Observable<CsvPreviewResponse> {
    const form = new FormData();
    form.append('businessAccountId', String(businessAccountId));
    form.append('file', file);
    return this.http.post<CsvPreviewResponse>(`${this.baseUrl}/preview`, form);
  }

  saveMapping(request: SaveCsvMappingRequest): Observable<CsvMapping> {
    return this.http.post<CsvMapping>(`${this.baseUrl}/mappings`, request);
  }

  // 17-sep-2026 -- administrar mapeos (pantalla "Mapeos"). Los archivados solo se piden
  // cuando el usuario los quiere ver: en la carga masiva nunca aparecen.
  listMappings(businessAccountId: number, incluirArchivados = false): Observable<CsvMapping[]> {
    return this.http.get<CsvMapping[]>(`${this.baseUrl}/mappings`, {
      params: { businessAccountId: String(businessAccountId), incluirArchivados: String(incluirArchivados) },
    });
  }

  updateMapping(mappingId: number, request: SaveCsvMappingRequest): Observable<CsvMapping> {
    return this.http.put<CsvMapping>(`${this.baseUrl}/mappings/${mappingId}`, request);
  }

  archiveMapping(mappingId: number, businessAccountId: number): Observable<CsvMapping> {
    return this.http.post<CsvMapping>(`${this.baseUrl}/mappings/${mappingId}/archive`, { businessAccountId });
  }

  restoreMapping(mappingId: number, businessAccountId: number): Observable<CsvMapping> {
    return this.http.post<CsvMapping>(`${this.baseUrl}/mappings/${mappingId}/restore`, { businessAccountId });
  }

  // Probar un mapeo con un archivo: no carga nada.
  testMapping(mappingId: number, businessAccountId: number, file: File): Observable<CsvMappingTestResult> {
    const form = new FormData();
    form.append('businessAccountId', String(businessAccountId));
    form.append('file', file);
    return this.http.post<CsvMappingTestResult>(`${this.baseUrl}/mappings/${mappingId}/test`, form);
  }

  // E5.7 (25-ago-2026) -- con `chunk` procesa solo `limit` filas desde `offset`; el
  // archivo viaja entero cada vez (el backend es sin estado a proposito, lo re-parsea).
  // Sin `chunk` procesa todo en una llamada, como antes -- y se cuelga con archivos
  // grandes, que es justo lo que esto arregla.
  // BP-132 (16-oct-2026) -- el destino puede ser una sucursal (un string, como siempre), una zona de precio o todas
  // las sucursales; en una carga agrupada, desde la segunda tanda va groupId en vez de batchId.
  run(
    businessAccountId: number,
    destino: string | CsvImportDestino,
    mappingId: number,
    file: File,
    chunk?: CsvImportChunkOptions,
  ): Observable<CsvImportResult> {
    const form = new FormData();
    form.append('businessAccountId', String(businessAccountId));
    const d: CsvImportDestino = typeof destino === 'string' ? { tipo: 'sucursal', branchId: destino } : destino;
    if (d.tipo === 'sucursal') form.append('branchId', d.branchId);
    else if (d.tipo === 'zona') form.append('priceZoneId', String(d.priceZoneId));
    else form.append('todasLasSucursales', 'true');
    form.append('mappingId', String(mappingId));
    form.append('file', file);
    if (chunk) {
      form.append('offset', String(chunk.offset));
      form.append('limit', String(chunk.limit));
      if (chunk.groupId != null) form.append('groupId', String(chunk.groupId));
      else if (chunk.batchId !== null) form.append('batchId', String(chunk.batchId));
      if (chunk.simulacionId != null) form.append('simulacionId', String(chunk.simulacionId));   // BP-220
      if (chunk.aplicarReglaDeFamilias) form.append('aplicarReglaDeFamilias', 'true');            // BP-221
    }
    return this.http.post<CsvImportResult>(`${this.baseUrl}/run`, form);
  }

  // BP-220 (8-nov-2026) -- simular la carga antes de aplicarla. Mismo cuerpo que run (el archivo viaja entero en cada
  // tanda); desde la segunda va el simulacionId de la primera. No escribe ningún precio.
  simular(
    businessAccountId: number,
    destino: CsvImportDestino,
    mappingId: number,
    file: File,
    offset: number,
    limit: number,
    simulacionId: number | null,
  ): Observable<SimularTandaResponse> {
    const form = new FormData();
    form.append('businessAccountId', String(businessAccountId));
    if (destino.tipo === 'sucursal') form.append('branchId', destino.branchId);
    else if (destino.tipo === 'zona') form.append('priceZoneId', String(destino.priceZoneId));
    else form.append('todasLasSucursales', 'true');
    form.append('mappingId', String(mappingId));
    form.append('file', file);
    form.append('offset', String(offset));
    form.append('limit', String(limit));
    if (simulacionId !== null) form.append('simulacionId', String(simulacionId));
    return this.http.post<SimularTandaResponse>(`${this.baseUrl}/simular`, form);
  }

  simulacion(simulacionId: number, businessAccountId: number): Observable<SimulacionResumen> {
    return this.http.get<SimulacionResumen>(`${this.baseUrl}/simulaciones/${simulacionId}`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  simulacionFilas(simulacionId: number, businessAccountId: number, f: SimulacionFiltros): Observable<SimulacionFilasResponse> {
    const params: Record<string, string> = {
      businessAccountId: String(businessAccountId),
      filtro: f.filtro,
      page: String(f.page),
      pageSize: String(f.pageSize),
      conCompetencia: String(f.conCompetencia),
    };
    if (f.sucursal) params['sucursal'] = f.sucursal;
    if (f.q.trim()) params['q'] = f.q.trim();
    return this.http.get<SimulacionFilasResponse>(`${this.baseUrl}/simulaciones/${simulacionId}/filas`, { params });
  }

  simulacionCompetencia(simulacionId: number, businessAccountId: number): Observable<SimulacionCompetenciaResumen> {
    return this.http.get<SimulacionCompetenciaResumen>(`${this.baseUrl}/simulaciones/${simulacionId}/competencia`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  verificarSimulacion(simulacionId: number, businessAccountId: number): Observable<VerificarSimulacionResponse> {
    return this.http.post<VerificarSimulacionResponse>(`${this.baseUrl}/simulaciones/${simulacionId}/verificar`, { businessAccountId });
  }

  // E5.5 -- historial de importaciones + deshacer.
  listBatches(businessAccountId: number): Observable<CsvImportBatch[]> {
    return this.http.get<CsvImportBatch[]>(`${this.baseUrl}/batches`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  // BP-132 -- cargas agrupadas (zona / todas): historial, deshacer entera y catalogo completo de una vez.
  listGroups(businessAccountId: number): Observable<CsvImportGroup[]> {
    return this.http.get<CsvImportGroup[]>(`${this.baseUrl}/groups`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  undoGroup(groupId: number, businessAccountId: number): Observable<UndoCsvImportGroupResult> {
    return this.http.post<UndoCsvImportGroupResult>(`${this.baseUrl}/groups/${groupId}/undo`, { businessAccountId });
  }

  catalogoCompletoGrupo(groupId: number, businessAccountId: number, aplicar: boolean): Observable<CatalogoCompletoGrupoResult> {
    return this.http.post<CatalogoCompletoGrupoResult>(`${this.baseUrl}/groups/${groupId}/catalogo-completo`, {
      businessAccountId,
      aplicar,
    });
  }

  // BP-136 / 137 / 138 -- revisar mis productos: marcas de la red que no aparecen en el nombre, EAN dudosos y
  // categoria por nombre. GET solo cuenta; aplicar corrige (con respaldo en el servidor).
  getRevision(businessAccountId: number): Observable<RevisionProductos> {
    return this.http.get<RevisionProductos>(`${this.baseUrl}/revision`, { params: { businessAccountId: String(businessAccountId) } });
  }

  aplicarRevision(businessAccountId: number): Observable<RevisionAplicada> {
    return this.http.post<RevisionAplicada>(`${this.baseUrl}/revision/aplicar`, { businessAccountId });
  }

  // BP-169 (19-oct-2026) -- las promos de una carga que quedaron "para confirmar", y confirmarlas (regla) o
  // descartarlas (null). En una carga agrupada, confirmar aplica en todas sus sucursales.
  promosParaConfirmar(batchId: number, businessAccountId: number): Observable<PromosParaConfirmarResponse> {
    return this.http.get<PromosParaConfirmarResponse>(`${this.baseUrl}/batches/${batchId}/promos`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  confirmarPromos(batchId: number, businessAccountId: number, promos: PromoConfirmada[]): Observable<ConfirmarPromosResponse> {
    return this.http.post<ConfirmarPromosResponse>(`${this.baseUrl}/batches/${batchId}/promos`, { businessAccountId, promos });
  }

  // 4-dic-2026 -- antes de deshacer: cuantos vuelven, cuantas altas se borran y cuantos cambiaron despues (solo lee).
  vistaPreviaDeshacerLote(batchId: number, businessAccountId: number): Observable<DeshacerVistaPrevia> {
    return this.http.get<DeshacerVistaPrevia>(`${this.baseUrl}/batches/${batchId}/undo-preview`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  vistaPreviaDeshacerGrupo(groupId: number, businessAccountId: number): Observable<DeshacerVistaPrevia> {
    return this.http.get<DeshacerVistaPrevia>(`${this.baseUrl}/groups/${groupId}/undo-preview`, {
      params: { businessAccountId: String(businessAccountId) },
    });
  }

  undoBatch(batchId: number, businessAccountId: number): Observable<UndoCsvImportBatchResult> {
    return this.http.post<UndoCsvImportBatchResult>(`${this.baseUrl}/batches/${batchId}/undo`, {
      businessAccountId,
    });
  }

  // 10-oct-2026 -- catalogo completo: con aplicar = false solo cuenta lo que se daria de baja
  // (lo publicado que no vino en el archivo); con true lo pasa a "sin stock".
  catalogoCompleto(batchId: number, businessAccountId: number, aplicar: boolean): Observable<CatalogoCompletoResult> {
    return this.http.post<CatalogoCompletoResult>(`${this.baseUrl}/batches/${batchId}/catalogo-completo`, {
      businessAccountId,
      aplicar,
    });
  }
}
