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
