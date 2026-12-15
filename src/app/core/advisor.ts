import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { opcionesDeOrigen } from './origen';
import {
  AdvisorReportResponse,
  KeyProductSearchItem,
  KeyProductSuggestionsResponse,
  KeyProductsChangeResponse,
  KeyProductsResponse,
  PriceZoneDeleteResponse,
  PriceZonesResponse,
} from './advisor.models';

/** BP-347 -- los pedidos activos de la cuenta y los temas que el Asesor entendió ("mas" y "menos"). */
export interface PreferenciasDelAsesor {
  preferencias: { id: number; texto: string; quien: string | null; createdAtUtc: string }[];
  mas: string[];
  menos: string[];
}

// Cliente de /api/business/advisor (BusinessAdvisorEndpoints.cs) -- Asesor de
// Precios, fase 1. La llamada al LLM ocurre SIEMPRE server-side (la API key jamas
// llega al navegador); este servicio solo pide el informe ya generado.
@Injectable({ providedIn: 'root' })
export class AdvisorService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}business/advisor`;

  /** De una sucursal ({ branchId }) o, desde BP-77, de una zona de precio ({ priceZoneId }). */
  generateReport(
    businessAccountId: number,
    de: { branchId: string } | { priceZoneId: number },
    maxDistanceMeters: number,
    refresh = false,
  ): Observable<AdvisorReportResponse> {
    return this.http.post<AdvisorReportResponse>(`${this.baseUrl}/report`, null, {
      params: { businessAccountId, ...de, maxDistanceMeters, refresh },
    });
  }

  // ---- BP-77: zonas de precio ----

  getPriceZones(businessAccountId: number): Observable<PriceZonesResponse> {
    return this.http.get<PriceZonesResponse>(`${this.baseUrl}/price-zones`, { params: { businessAccountId } });
  }

  createPriceZone(businessAccountId: number, nombre: string, branchIds: string[]): Observable<PriceZonesResponse> {
    return this.http.post<PriceZonesResponse>(`${this.baseUrl}/price-zones`, { businessAccountId, nombre, branchIds });
  }

  /** nombre o branchIds en null = no tocar ese campo. */
  updatePriceZone(
    businessAccountId: number,
    zoneId: number,
    nombre: string | null,
    branchIds: string[] | null,
  ): Observable<PriceZonesResponse> {
    return this.http.put<PriceZonesResponse>(`${this.baseUrl}/price-zones/${zoneId}`, { businessAccountId, nombre, branchIds });
  }

  deletePriceZone(businessAccountId: number, zoneId: number): Observable<PriceZoneDeleteResponse> {
    return this.http.delete<PriceZoneDeleteResponse>(`${this.baseUrl}/price-zones/${zoneId}`, { params: { businessAccountId } });
  }

  /** BP-298: el 👎 puede traer su por qué (motivos rápidos y/o texto); lo lee el equipo en el admin. */
  submitFeedback(reportId: number, thumbsUp: boolean, motivos: string[] = [], texto: string | null = null): Observable<{ ok: boolean; queja?: boolean }> {
    return this.http.post<{ ok: boolean; queja?: boolean }>(`${this.baseUrl}/report/${reportId}/feedback`, { thumbsUp, motivos, texto });
  }

  // ---- BP-347: lo que la cuenta le pide al Asesor (como BP-288 en DistribucionIQ) ----

  preferencias(businessAccountId: number): Observable<PreferenciasDelAsesor> {
    return this.http.get<PreferenciasDelAsesor>(`${this.baseUrl}/preferencias`, { params: { businessAccountId } });
  }

  pedir(businessAccountId: number, texto: string, desdeElAsistente = false): Observable<PreferenciasDelAsesor> {
    return this.http.post<PreferenciasDelAsesor>(`${this.baseUrl}/preferencias`, { businessAccountId, texto },
      opcionesDeOrigen(desdeElAsistente));
  }

  sacarPedido(businessAccountId: number, id: number): Observable<void> {
    return this.http.delete<void>(`${this.baseUrl}/preferencias/${id}`, { params: { businessAccountId } });
  }

  // ---- BP-78: productos testigo ----

  /** Los testigos confirmados. Con branchId, cada uno trae su posicion contra la referencia de ese radio. */
  getKeyProducts(
    businessAccountId: number,
    branchId: string | null,
    maxDistanceMeters: number,
  ): Observable<KeyProductsResponse> {
    const params: Record<string, string | number> = { businessAccountId, maxDistanceMeters };
    if (branchId) params['branchId'] = branchId;
    return this.http.get<KeyProductsResponse>(`${this.baseUrl}/key-products`, { params });
  }

  /** La sugerencia. No graba nada: se confirma con addKeyProducts. */
  getKeyProductSuggestions(businessAccountId: number): Observable<KeyProductSuggestionsResponse> {
    return this.http.get<KeyProductSuggestionsResponse>(`${this.baseUrl}/key-products/suggestions`, {
      params: { businessAccountId },
    });
  }

  searchKeyProductCandidates(businessAccountId: number, q: string): Observable<KeyProductSearchItem[]> {
    return this.http.get<KeyProductSearchItem[]>(`${this.baseUrl}/key-products/search`, {
      params: { businessAccountId, q },
    });
  }

  addKeyProducts(
    businessAccountId: number,
    eans: string[],
    origen: 'sugerido' | 'manual',
    desdeElAsistente = false,
  ): Observable<KeyProductsChangeResponse> {
    return this.http.post<KeyProductsChangeResponse>(`${this.baseUrl}/key-products`, { businessAccountId, eans, origen },
      opcionesDeOrigen(desdeElAsistente));
  }

  removeKeyProduct(businessAccountId: number, ean: string, desdeElAsistente = false): Observable<KeyProductsChangeResponse> {
    return this.http.delete<KeyProductsChangeResponse>(`${this.baseUrl}/key-products`, {
      params: { businessAccountId, ean },
      ...opcionesDeOrigen(desdeElAsistente),
    });
  }
}
