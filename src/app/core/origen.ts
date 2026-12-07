import { HttpHeaders } from '@angular/common/http';

// BP-395 bloque 4 (6-dic-2026) -- lo que el usuario confirma en una tarjeta del asistente va a los endpoints de siempre con
// este encabezado, y el backend lo anota marcado en la actividad de la cuenta (ActivityTrackingMiddleware.OrigenHeader).

export const ENCABEZADO_DE_ORIGEN = 'X-Origen';

/** Las opciones del pedido: con el encabezado si viene del asistente, vacías si no. */
export function opcionesDeOrigen(desdeElAsistente: boolean): { headers?: HttpHeaders } {
  return desdeElAsistente ? { headers: new HttpHeaders({ [ENCABEZADO_DE_ORIGEN]: 'asistente' }) } : {};
}
