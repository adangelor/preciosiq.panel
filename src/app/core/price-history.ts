import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { PriceHistoryResponse, QuienMovioResponse } from './price-history.models';

// Cliente de GET /api/business/prices/history (E7.3).
@Injectable({ providedIn: 'root' })
export class PriceHistoryService {
  private readonly http = inject(HttpClient);
  private readonly baseUrl = `${environment.apiBaseUrl}business/prices/history`;

  get(businessAccountId: number, branchId: string, ean: string, days = 180): Observable<PriceHistoryResponse> {
    return this.http.get<PriceHistoryResponse>(this.baseUrl, {
      params: { businessAccountId, branchId, ean, days },
    });
  }

  /** BP-433: quién movió primero el precio entre las cadenas de cerca de la sucursal, y quién lo siguió. */
  quienMovio(businessAccountId: number, branchId: string, ean: string, radioKm: number): Observable<QuienMovioResponse> {
    return this.http.get<QuienMovioResponse>(`${this.baseUrl}/quien-movio`, {
      params: { businessAccountId, branchId, ean, radioKm },
    });
  }
}
