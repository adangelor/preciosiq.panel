// Espejo de Data/DTOs/PriceHistoryDtos.cs (E7.3).
export interface PriceHistoryPoint {
  capturedAt: string;
  listPrice: number;
  prevListPrice: number | null;
  priceDelta: number | null;
  source: 'sepa' | 'self_reported' | 'crowd' | string;
  changeType: string;
}

export interface PriceHistoryResponse {
  ean: string;
  branchId: string;
  days: number;
  points: PriceHistoryPoint[];
  /** BP-427: tu precio contra la inflación y el dólar (null sin cambios en la ventana o sin el IPC en el servidor). */
  contraInflacion?: ContraInflacion | null;
}

/** BP-433: el primer día en que el precio típico de una cadena de cerca se apartó más del umbral del que tenía al empezar. */
export interface MovimientoDeCadena {
  commerceId: string;
  bannerId: string;
  nombre: string;
  fecha: string;
  antes: number;
  despues: number;
  pct: number;
}

/** BP-433: una cadena que siguió a la primera (mismo sentido, hasta diasParaSeguir días después). */
export interface SeguidorDeCadena {
  commerceId: string;
  bannerId: string;
  nombre: string;
  fecha: string;
  pct: number;
  diasDespues: number;
}

export interface SeguimientoDeCadenas {
  primero: MovimientoDeCadena;
  siguieron: SeguidorDeCadena[];
  /** Nombres de las cadenas de cerca que tenían el producto y no la siguieron. */
  noSiguieron: string[];
  diasParaSeguir: number;
  /** false = todavía no pasaron diasParaSeguir días desde la primera: "no la siguieron" puede ser "todavía no". */
  ventanaCompleta: boolean;
}

/** BP-433: GET /api/business/prices/history/quien-movio. sinUbicacion = la sucursal no tiene coordenadas. */
export interface QuienMovioResponse {
  sinUbicacion?: boolean;
  ean?: string;
  dias?: number;
  desde?: string;
  hasta?: string;
  radioKm: number;
  cadenas?: number;
  sucursales?: number;
  umbralMovimientoPct?: number;
  movimientos?: MovimientoDeCadena[];
  seguimiento?: SeguimientoDeCadenas | null;
}

/**
 * BP-427: un precio contra la inflación (IPC del INDEC) y el dólar oficial (BCRA), entre el principio de la ventana y
 * hoy. Porcentajes con un decimal. enPesosDeHoyPct negativo = más barato que si hubiera seguido a la inflación.
 */
export interface ContraInflacion {
  desde: string;
  hasta: string;
  precioDesde: number;
  precioHasta: number;
  precioPct: number;
  inflacionPct: number;
  /** El INDEC publica con un mes y medio de atraso: el tramo final sale de la variación del último mes publicado. */
  inflacionEstimada: boolean;
  /** "2026-10". */
  ultimoMesIpc: string;
  precioSiInflacion: number;
  enPesosDeHoyPct: number;
  dolarDesde: number | null;
  dolarHasta: number | null;
  dolarPct: number | null;
  usdDesde: number | null;
  usdHasta: number | null;
  usdPct: number | null;
  linea: { date: string; price: number }[];
}
