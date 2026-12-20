import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';

// BP-430 bloque 2 (20-dic-2026) -- "¿Bajó de verdad?": en cada evento (Hot Sale, CyberMonday, Black Friday, Navidad), qué
// hicieron las cadenas de cerca de la sucursal con lo que vende (lo que hizo cada bandera en el país).
// GET /api/business/prices/bajo-de-verdad. Desde Inicial, como el historial (402 en Gratis). Solo aparecen los eventos que
// se calcularon (el último cálculo de cada uno). Copia de distribucioniq.panel/src/app/core/bajo-de-verdad.ts.

export type ClaseEvento = 'verdad' | 'inflado' | 'poco' | 'subio' | 'nada';

export interface EventoCalculado {
  eventoId: number;
  nombre: string;
  desde: string;
  hasta: string;
  hastaDatos: string | null;
  parcial: boolean;
}

export interface BanderaEvento {
  commerceId: string;
  bannerId: string;
  cadena: string;
  productos: number;
  verdad: number;
  inflado: number;
  poco: number;
  subio: number;
  nada: number;
  /** La baja mediana de los "de verdad" contra un mes antes (%). */
  bajaMediana: number | null;
  /** La suba mediana de los inflados antes del evento (%). */
  subaPreviaMediana: number | null;
}

export interface CadenaDelProducto {
  commerceId: string;
  bannerId: string;
  cadena: string;
  clase: ClaseEvento;
  sucursales: number;
  /** El precio típico de 30 a 45 días antes. */
  referencia: number;
  /** El día anterior al evento. */
  antes: number;
  /** El más bajo del evento. */
  minimo: number;
  /** El último día del evento. */
  fin: number;
  minimoContraMes: number;
  antesContraMes: number;
  minimoContraAntes: number;
}

export interface ProductoEvento {
  ean: string;
  producto: string | null;
  cadenas: CadenaDelProducto[];
}

export interface ResultadoEvento {
  evento: EventoCalculado;
  totales: { productos: number; filas: number; verdad: number; inflado: number; poco: number; subio: number; nada: number };
  banderas: BanderaEvento[];
  productos: ProductoEvento[];
  productosRecortados: number;
}

export interface BajoDeVerdadRespuesta {
  eventos: EventoCalculado[];
  faltaScript: boolean;
  radioKm: number;
  banderasCerca?: number;
  sinUbicacion?: boolean;
  sinCadenasCerca?: boolean;
  resultado: ResultadoEvento | null;
}

export const CLASES: { clase: ClaseEvento; nombre: string; ayuda: string }[] = [
  { clase: 'verdad', nombre: 'Bajó de verdad', ayuda: 'El precio más bajo del evento quedó 5 % o más abajo del de un mes antes.' },
  { clase: 'inflado', nombre: 'Infló y bajó', ayuda: 'Lo subió 5 % o más en las semanas previas y en el evento quedó igual o más caro que un mes antes.' },
  { clase: 'poco', nombre: 'Bajó poco', ayuda: 'Bajó 3 % o más contra el día anterior, pero menos de 5 % contra un mes antes.' },
  { clase: 'subio', nombre: 'Subió', ayuda: 'En el último día del evento quedó 3 % o más arriba del día anterior.' },
  { clase: 'nada', nombre: 'Sin cambios', ayuda: 'Lo movió en el último mes y medio, pero no en el evento.' },
];

export function nombreClase(c: ClaseEvento): string {
  return CLASES.find((x) => x.clase === c)?.nombre ?? c;
}

/** +5,2 % / −3 % / 0 %. */
export function variacion(v: number): string {
  const r = Math.round(v * 10) / 10;
  if (r === 0) return '0 %';
  return (r > 0 ? '+' : '−') + Math.abs(r).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' %';
}

export function precio(v: number): string {
  return '$' + v.toLocaleString('es-AR', { maximumFractionDigits: 0 });
}

@Injectable({ providedIn: 'root' })
export class BajoDeVerdadService {
  private readonly http = inject(HttpClient);
  private readonly base = `${environment.apiBaseUrl}business/prices/bajo-de-verdad`;

  leer(businessAccountId: number, branchId: string, radioKm: number, eventoId?: number | null): Observable<BajoDeVerdadRespuesta> {
    let p = new HttpParams().set('businessAccountId', businessAccountId).set('branchId', branchId).set('radioKm', radioKm);
    if (eventoId) p = p.set('eventoId', eventoId);
    return this.http.get<BajoDeVerdadRespuesta>(this.base, { params: p });
  }
}
