import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// BP-428 bloque 1 (17-dic-2026) -- las claves de "Conectá tu IA" (ConectorIaClavesEndpoints.cs del backend). Cadena; solo
// el administrador de la cuenta las ve, las crea y las revoca. La clave en claro llega UNA vez, en la respuesta de crear.

export interface ConectorIaClave {
  id: number;
  nombre: string;
  prefijo: string;
  creadaPor: string;
  creadaAtUtc: string;
  ultimoUsoAtUtc: string | null;
  revocadaAtUtc: string | null;
}

export interface ConectorIaEstado {
  habilitada: boolean;
  producto: string;
  plan: string;
  planQueLoIncluye: string;
  esAdministrador: boolean;
  maximo: number;
  url: string;
  claves: ConectorIaClave[];
}

export interface ConectorIaClaveCreada {
  clave: ConectorIaClave;
  enClaro: string;
}

@Injectable({ providedIn: 'root' })
export class ConectorIaService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}conector-ia/claves`;

  estado(businessAccountId: number): Observable<ConectorIaEstado> {
    return this.http.get<ConectorIaEstado>(this.url, { params: { businessAccountId } });
  }

  crear(businessAccountId: number, nombre: string): Observable<ConectorIaClaveCreada> {
    return this.http.post<ConectorIaClaveCreada>(this.url, { businessAccountId, nombre });
  }

  revocar(businessAccountId: number, id: number): Observable<void> {
    return this.http.delete<void>(`${this.url}/${id}`, { params: { businessAccountId } });
  }
}
