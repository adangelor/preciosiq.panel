import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// BP-403 (9-dic-2026, bloque 5) -- cliente de EquivalentesPreciosIqEndpoints.cs (/api/business/equivalentes): "lo mismo" en
// PreciosIQ, por sucursal y radio. "Lo mismo" = el mismo tipo de producto (clasificación GPC), con los mismos atributos y un
// tamaño parecido, de otras marcas; es aproximado. Solo cadenas (los otros comercios de la red no aparecen nunca). Todo detrás
// de EquivalentesPaneles:Enabled: apagado, 404.

export interface MasBarato {
  ean: string;
  producto: string | null;
  marca: string | null;
  precio: number;
  precioPorUnidad: number;
  cadena: string;
  sucursalNombre: string | null;
  metros: number;
}

export interface TeGana {
  ean: string;
  producto: string;
  tuPrecio: number;
  tuPrecioPorUnidad: number;
  unidadDePrecio: string;
  categoria: string | null;
  indice: number;
  medianaPorUnidad: number;
  equivalentes: number;
  ahorroPct: number;
  otro: MasBarato;
}

export interface TeGananRespuesta {
  radio: number;
  productosConGrupo: number;
  comparados: number;
  umbral: number;
  items: TeGana[];
  sucursalesDeLaCompetencia: number;
  conAlgoMasBarato: number;
}

export interface CategoriaGpc {
  categoria: string;
  productos: number;
  diferenciaPct: number;
  competidores: number;
  pocosParaComparar: boolean;
}

export interface CategoriasRespuesta {
  radio: number;
  productosEnLaLista: number;
  conCategoria: number;
  comparados: number;
  items: CategoriaGpc[];
}

export interface Hueco {
  grupoId: number;
  categoria: string;
  sucursales: number;
  productos: number;
  cadenas: number;
  cadenasQueLoTienen: string[];
}

export interface HuecosRespuesta {
  radio: number;
  sucursalesDeLaCompetencia: number;
  minimo: number;
  items: Hueco[];
}

export interface ConRadio<T> {
  radioDeDonde: string;
  datos: T;
}

@Injectable({ providedIn: 'root' })
export class LoMismoService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}business/equivalentes`;

  teGanan(businessAccountId: number, branchId: string): Observable<ConRadio<TeGananRespuesta>> {
    return this.http.get<ConRadio<TeGananRespuesta>>(`${this.base}/te-ganan`, { params: { businessAccountId, branchId } });
  }

  categorias(businessAccountId: number, branchId: string): Observable<ConRadio<CategoriasRespuesta>> {
    return this.http.get<ConRadio<CategoriasRespuesta>>(`${this.base}/categorias`, { params: { businessAccountId, branchId } });
  }

  huecos(businessAccountId: number, branchId: string): Observable<ConRadio<HuecosRespuesta>> {
    return this.http.get<ConRadio<HuecosRespuesta>>(`${this.base}/huecos`, { params: { businessAccountId, branchId } });
  }
}
