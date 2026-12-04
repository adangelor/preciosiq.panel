// Espejo de Data/DTOs/CsvImportDtos.cs (E5).
import { PromoRule } from './business-price.models';

// E12 (19-ago-2026) -- columnas de promo opcionales en el mapeo, mismo tratamiento que
// descriptionColumn/brandColumn: si quedan null, esta carga masiva no toca esa promo
// (ver updatePromo1/updatePromo2 en BusinessCsvImportEndpoints.cs).
export interface CsvMapping {
  id: number;
  name: string;
  delimiter: string;
  decimalSeparator: string;
  eanColumn: string;
  descriptionColumn: string | null;
  brandColumn: string | null;
  priceColumn: string;
  presentationQuantityColumn: string | null;
  presentationUnitColumn: string | null;
  promo1UnitPriceColumn: string | null;
  promo1TextColumn: string | null;
  promo2UnitPriceColumn: string | null;
  promo2TextColumn: string | null;
  // E13 (25-ago-2026) -- costos de proveedor, opcionales (alimentan el Asesor).
  costPriceColumn: string | null;
  costPriceWithTaxColumn: string | null;
  supplierColumn: string | null;
  costValidFromColumn: string | null;
  // BP-38 (16-sep-2026) -- "llevando desde" / "llevando hasta" de la promo (opcionales).
  promoMinQtyColumn?: string | null;
  promoMaxQtyColumn?: string | null;
  // 17-sep-2026 -- descuento % (crea una regla de porcentaje) y administracion de mapeos.
  promoPercentColumn?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
  archivedAt?: string | null;
  timesUsed?: number;
  lastUsedAt?: string | null;
  // 10-oct-2026 -- "Esta planilla es mi catálogo completo": al terminar la carga, lo publicado que no
  // vino en el archivo pasa a "sin stock" (sale de la app; misuper.app lo muestra sin precio).
  catalogoCompleto?: boolean;
  // BP-77 (14-oct-2026) -- columna con el nombre de la zona de precio del costo (vacia = toda la cuenta).
  costZoneColumn?: string | null;
  // BP-169 (19-oct-2026) -- columna con la mecanica de la promo ("2x1", "3x2", "2da 50"): la regla sale de ahi y gana
  // sobre la leyenda, que queda como texto del cartel.
  promoMecanicaColumn?: string | null;
  // BP-178 (21-oct-2026) -- columnas de la ficha de artículo (solo con el plan que la trae: hasGestionArticulos).
  codigoInternoColumn?: string | null;
  ivaColumn?: string | null;
  rubroColumn?: string | null;
  unidadesPorBultoColumn?: string | null;
  eanBultoColumn?: string | null;
  margenColumn?: string | null;
}

// 17-sep-2026 -- "probar este mapeo con un archivo": no carga nada, solo dice que columnas
// encuentra, cuales faltan y como interpretaria las primeras filas.
export interface CsvMappingTestColumn {
  campo: string;
  columna: string;
  encontrada: boolean;
}

export interface CsvMappingTestRow {
  rowNumber: number;
  ean: string | null;
  description: string | null;
  listPrice: number | null;
  promo1UnitPrice: number | null;
  promoPercent: number | null;
  promoMinQty: number | null;
  promoMaxQty: number | null;
  motivo: string | null;
}

export interface CsvMappingTestResult {
  mappingId: number;
  name: string;
  headers: string[];
  detectedDelimiter: string;
  delimiterCoincide: boolean;
  encontradas: number;
  faltantes: number;
  columnas: CsvMappingTestColumn[];
  muestra: CsvMappingTestRow[];
  avisos: string[];
}

export interface CsvPreviewResponse {
  headers: string[];
  sampleRows: string[][];
  detectedDelimiter: string;
  savedMappings: CsvMapping[];
}

export interface SaveCsvMappingRequest {
  businessAccountId: number;
  name: string;
  delimiter: string;
  decimalSeparator: string;
  eanColumn: string;
  descriptionColumn: string | null;
  brandColumn: string | null;
  priceColumn: string;
  presentationQuantityColumn: string | null;
  presentationUnitColumn: string | null;
  promo1UnitPriceColumn: string | null;
  promo1TextColumn: string | null;
  promo2UnitPriceColumn: string | null;
  promo2TextColumn: string | null;
  // E13 (25-ago-2026) -- costos de proveedor, opcionales (alimentan el Asesor).
  costPriceColumn: string | null;
  costPriceWithTaxColumn: string | null;
  supplierColumn: string | null;
  costValidFromColumn: string | null;
  // BP-38 (16-sep-2026)
  promoMinQtyColumn: string | null;
  promoMaxQtyColumn: string | null;
  // 17-sep-2026 -- descuento %.
  promoPercentColumn: string | null;
  // 10-oct-2026 -- ver CsvMapping.catalogoCompleto.
  catalogoCompleto?: boolean;
  // BP-77 -- ver CsvMapping.costZoneColumn.
  costZoneColumn?: string | null;
  // BP-169 -- ver CsvMapping.promoMecanicaColumn.
  promoMecanicaColumn?: string | null;
  // BP-178 -- ver CsvMapping.codigoInternoColumn.
  codigoInternoColumn?: string | null;
  ivaColumn?: string | null;
  rubroColumn?: string | null;
  unidadesPorBultoColumn?: string | null;
  eanBultoColumn?: string | null;
  margenColumn?: string | null;
}

export interface CsvImportRowError {
  rowNumber: number;
  reason: string;
}

// E5.4 (16-ago-2026) -- pedido de Andres despues de un import real que le disparo casi
// todos los precios +900% (separador decimal mal configurado en el mapeo): "si el
// sistema detecta que tengo precios 993% encima de la general, avisame". referenceType
// dice contra que se comparo -- 'previous' (lo que la cuenta ya tenia cargado para ese
// EAN) o 'zone' (promedio de competidores cercanos, para EANs sin precio propio previo).
// E12 -- priceField distingue si la anomalia salio del precio de lista o de una promo.
// No hay señal 'zone' para promos (ver comentario en el DTO backend) -- solo ListPrice
// puede traer referenceType 'zone'.
export interface CsvImportPriceAnomaly {
  ean: string;
  description: string | null;
  newPrice: number;
  referencePrice: number;
  referenceType: 'previous' | 'zone';
  priceField: 'ListPrice' | 'Promo1' | 'Promo2';
  // BP-132 (16-oct-2026) -- en una carga a varias sucursales, en cuales aparecio (BranchId). "Corregir" aplica a
  // esas. null en la carga a una sola sucursal.
  sucursales?: string[] | null;
}

export interface CsvImportResult {
  totalRows: number;
  created: number;
  updated: number;
  failed: number;
  errors: CsvImportRowError[];
  priceAnomalies: CsvImportPriceAnomaly[];
  // E5.5 -- id de dbo.CsvImportBatch para esta corrida, para poder ofrecer "Deshacer
  // esta importación" directo desde la pantalla de resultado.
  batchId: number;
  // E5.7 (25-ago-2026) -- carga por lotes. created/updated/failed son ACUMULADOS del
  // lote; errors/priceAnomalies solo los de las filas de esta llamada. nextOffset =
  // desde donde seguir, null cuando terminó (o cortó por cupo de plan).
  processedRows: number;
  nextOffset: number | null;
  stoppedByPlanLimit: boolean;
  // E13 -- costos de proveedor insertados en esta llamada (el panel los suma).
  costsLoaded: number;
  // BP-38 (16-sep-2026) -- promos de ESTA llamada (el panel las suma). Con la columna de
  // precio promo mapeada, cada fila crea o desactiva una regla (la que cobra la caja).
  // promosIgnoradas = filas cuyo precio se cargo pero la promo no, con el motivo por fila.
  promosIgnoradas?: number;
  promosIgnoradasDetalle?: CsvImportRowError[] | null;
  promoRulesSaved?: number;
  promoRulesDeactivated?: number;
  // 17-sep-2026 -- la promo se cargo igual, pero hay algo para avisar (la fila traia precio
  // promo y descuento % a la vez y gano el precio).
  promosConAviso?: number;
  promosConAvisoDetalle?: CsvImportRowError[] | null;
  // BP-77 (14-oct-2026) -- filas con costo de una zona que la cuenta no tiene: el precio se cargo, el costo no.
  costosZonaDesconocida?: CsvImportRowError[] | null;
  // BP-135 (16-oct-2026) -- filas de esta llamada dadas de alta con marca vacia (la fila no la traia y ni la red ni
  // el nombre la daban; antes eran error). reason = "EAN · nombre". El panel las suma.
  altasSinMarca?: number;
  altasSinMarcaDetalle?: CsvImportRowError[] | null;
  // BP-136 -- altas donde la marca que la red tiene para el EAN no se uso (no aparece en el nombre).
  marcasDeRedDescartadas?: number;
  marcasDeRedDescartadasDetalle?: CsvImportRowError[] | null;
  // BP-137 -- filas cuyo EAN en la red es otro producto: el tablero no las compara.
  eanDudosos?: number;
  eanDudososDetalle?: CsvImportRowError[] | null;
  // BP-132 (16-oct-2026) -- carga a una zona o a todas las sucursales: groupId (va en las tandas siguientes en
  // vez de batchId) y lo de cada sucursal, acumulado. Ahi created/updated suman las sucursales y failed son
  // las filas del archivo con error, contadas una vez. null en la carga a una sola sucursal.
  groupId?: number | null;
  porSucursal?: CsvImportSucursalResult[] | null;
  // BP-169 (19-oct-2026) -- promos de esta llamada que quedaron "para confirmar" (la leyenda o la mecanica hablan de
  // cantidad y no se entendieron): no se creo regla y la de la sucursal se bajo. Guardadas = quedaron en el lote (false =
  // falta el script del servidor: solo vienen aca). El panel las suma.
  promosParaConfirmar?: number;
  promosParaConfirmarDetalle?: PromoParaConfirmar[] | null;
  promosParaConfirmarGuardadas?: boolean;
  // BP-178 (21-oct-2026) -- fichas de artículo de esta llamada (con el plan que las trae): creadas, completadas con las
  // columnas nuevas, y los datos que no se entendieron (la fila se cargó igual). El panel las suma.
  articulosCreados?: number;
  articulosActualizados?: number;
  articulosAvisos?: CsvImportRowError[] | null;
  /** BP-221 -- seguidores de familias de precio que se movieron con su guía (sumando sucursales). */
  actualizadosPorFamilias?: number;
}

// BP-169 -- una promo de la carga "para confirmar". reglaPropuesta: la que se pudo armar (null = ninguna).
export interface PromoParaConfirmar {
  fila: number;
  ean: string;
  descripcion: string | null;
  leyenda: string | null;
  precioPlanilla: number | null;
  precioLista: number;
  reglaPropuesta: Partial<PromoRule> | null;
  motivo: string;
}

// BP-169 -- GET /batches/{id}/promos. groupId: la carga agrupada del lote (confirmar aplica en todas sus sucursales).
export interface PromosParaConfirmarResponse {
  batchId: number;
  groupId: number | null;
  guardadas: boolean;
  promos: PromoParaConfirmar[];
}

// BP-169 -- POST /batches/{id}/promos. regla null = sin promo.
export interface PromoConfirmada {
  ean: string;
  regla: PromoRule | null;
}

export interface ConfirmarPromosResponse {
  confirmadas: number;
  descartadas: number;
  reglasGuardadas: number;
  pendientes: PromoParaConfirmar[];
}

export interface CsvImportSucursalResult {
  branchId: string;
  branchName: string;
  batchId: number;
  created: number;
  updated: number;
  failed: number;
  stoppedByPlanLimit: boolean;
}

// BP-132 -- a que sucursales va la carga.
export type CsvImportDestino =
  | { tipo: 'sucursal'; branchId: string }
  | { tipo: 'zona'; priceZoneId: number }
  | { tipo: 'todas' };

export interface CsvImportChunkOptions {
  offset: number;
  limit: number;
  batchId: number | null;
  groupId?: number | null;   // BP-132: desde la segunda tanda de una carga agrupada
  simulacionId?: number | null;   // BP-220: "Confirmar" una simulación (en /run) o seguirla (en /simular)
  aplicarReglaDeFamilias?: boolean;   // BP-221: los seguidores que vienen con su guía van al precio de la regla
}

// BP-220 (8-nov-2026) -- simular la carga por planilla antes de aplicarla (BusinessCsvImportEndpoints.Simulacion.cs).
export interface SimulacionResumen {
  simulacionId: number;
  destino: 'sucursal' | 'zona' | 'todas';
  destinoNombre: string;
  sucursales: number;
  fileName: string | null;
  totalRows: number;
  filasLeidas: number;
  suben: number;
  bajan: number;
  iguales: number;
  nuevos: number;
  errores: number;
  debajoDelCosto: number;
  multiplicados: number;
  subenMucho: number;
  bajanMucho: number;
  avisoPct: number;
  medianaSubaPct: number | null;   // la mediana: un x10 no mueve el número de toda la carga
  medianaBajaPct: number | null;
  conCosto: number;
  margenAntes: number | null;      // mediana del margen de los que cambian
  margenDespues: number | null;
  vencida: boolean;
  venceAtUtc: string;
  confirmadaAtUtc: string | null;
  /** BP-221 -- seguidores que se mueven con su guía, y los que la planilla saca de la regla de su familia. */
  porFamilias?: number;
  rompenFamilia?: number;
}

export interface SimularTandaResponse {
  simulacionId: number;
  totalRows: number;
  processedRows: number;
  nextOffset: number | null;
  resumen: SimulacionResumen | null;
}

export type SimulacionTipo = 'sube' | 'baja' | 'igual' | 'nuevo' | 'error';

export interface SimulacionCompetencia {
  minimo: number | null;
  referencia: number | null;
  maximo: number | null;
  cadenas: number;
  nacionalMasBarata: number | null;
  cadenaMasBarata: string | null;
  avisos: string[];
}

export interface SimulacionFila {
  branchId: string;
  sucursal: string | null;
  rowNumber: number;
  ean: string | null;
  descripcion: string | null;
  tipo: SimulacionTipo;
  origen?: 'planilla' | 'familia';   // BP-221
  precioAntes: number | null;
  precioNuevo: number | null;
  difPct: number | null;
  costoGondola: number | null;
  margenAntes: number | null;
  margenDespues: number | null;
  alertas: string[];
  error: string | null;
  promo: string | null;
  esTestigo: boolean;
  competencia: SimulacionCompetencia | null;
}

export interface SimulacionFilasResponse {
  total: number;
  page: number;
  pageSize: number;
  conCompetencia: boolean;
  items: SimulacionFila[];
}

export interface SimulacionCompetenciaResumen {
  disponible: boolean;
  sinCompetencia: string | null;
  comparables: number;
  porArribaDelMaximo: number;
  debajoDelMinimo: number;
  dejanDeSerLosMasBaratos: number;
  testigosQueSeMueven: number;
  avisoPct: number;
  radioMetros: number;
}

export interface VerificarSimulacionResponse {
  vencida: boolean;
  cambiaronEntretanto: number;
  ejemplos: { branchId: string; sucursal: string | null; ean: string; antes: number | null; hoy: number | null }[];
}

export interface SimulacionFiltros {
  filtro: string;
  sucursal: string | null;
  q: string;
  page: number;
  pageSize: number;
  conCompetencia: boolean;
}

// E5.5 (16-ago-2026) -- pedido de Andres tras el incidente real de import con separador
// decimal mal configurado ("como elimino los precios que cargo el ñato"): historial de
// importaciones + poder deshacer una corrida completa.
export interface CsvImportBatch {
  id: number;
  branchId: string;
  branchName: string;
  fileName: string | null;
  totalRows: number;
  created: number;
  updated: number;
  failed: number;
  importedAt: string;
  revertedAt: string | null;
  groupId?: number | null;   // BP-132: la carga agrupada de la que es parte (null = una sola sucursal)
  promosSinConfirmar?: number;   // BP-169: promos que quedaron "para confirmar" en este lote
  // 30-nov-2026 -- catálogo completo desde el historial (un backend anterior no los manda: no hay botón).
  catalogoSePuede?: boolean;
  catalogoAplicadoAt?: string | null;
  bajasCatalogo?: number | null;
}

// BP-132 (16-oct-2026) -- GET /groups: una carga a una zona o a todas las sucursales, con el lote de cada una.
export interface CsvImportGroup {
  id: number;
  destino: 'zona' | 'todas';
  priceZoneId: number | null;
  zonaNombre: string | null;
  sucursales: number;
  fileName: string | null;
  totalRows: number;
  created: number;
  updated: number;
  failed: number;
  importedAt: string;
  revertedAt: string | null;
  deshechaEnParte: boolean;
  lotes: CsvImportBatch[];
}

export interface UndoCsvImportGroupResult {
  groupId: number;
  restoredCount: number;
  deletedCount: number;
  reactivadosCount: number;
  promosDesactivadas: number;
  promosReactivadas: number;
  revertedAt: string;
  lotesDeshechos: number;
  lotesYaDeshechos: number;
  mensaje: string;
}

// BP-132 -- catalogo completo de una carga agrupada: las bajas de cada sucursal en una sola confirmacion.
export interface CatalogoCompletoSucursal {
  branchId: string;
  branchName: string;
  batchId: number;
  aplicado: boolean;
  sospechoso: boolean;
  bajas: number;
  publicadosAntes: number;
  vinieronEnElArchivo: number;
  ejemplos: string[];
  aplicadoAt: string | null;
}

export interface CatalogoCompletoGrupoResult {
  groupId: number;
  aplicado: boolean;
  sospechoso: boolean;
  bajas: number;
  porSucursal: CatalogoCompletoSucursal[];
}

// 4-dic-2026 -- GET /batches/{id}/undo-preview y /groups/{id}/undo-preview: lo que haria deshacer, para la confirmacion.
export interface DeshacerVistaPrevia {
  aVolver: number; // productos que vuelven al precio de antes de la carga
  altas: number; // productos que la carga creo y se borran
  cambiaronDespues: number; // productos que despues cambio otra carga o alguien a mano: deshacer los pisa
  ejemplos: string[]; // hasta 5 nombres de esos
}

export interface UndoCsvImportBatchResult {
  restoredCount: number;
  deletedCount: number;
  revertedAt: string;
  // 10-oct-2026 -- productos que esta carga habia pasado a "sin stock" y volvieron a publicarse.
  reactivadosCount?: number;
  // BP-44 (10-oct-2026) -- reglas de promo que la carga había creado (se apagan) y reemplazado (vuelven).
  promosDesactivadas?: number;
  promosReactivadas?: number;
}

// 10-oct-2026 -- POST /batches/{id}/catalogo-completo. aplicar = false solo cuenta (para preguntar).
export interface CatalogoCompletoResult {
  batchId: number;
  aplicado: boolean;
  bajas: number;
  publicadosAntes: number;
  vinieronEnElArchivo: number;
  ejemplos: string[];
  aplicadoAt: string | null;
}

// BP-136 / BP-137 / BP-138 (16-oct-2026) -- "Revisar mis productos" (GET /csv-import/revision).
export interface RevisionProductos {
  tablasListas: boolean;
  productosRevisados: number;
  marcasARevisar: number;
  ejemplosMarcas: { ean: string; descripcion: string | null; marcaActual: string; marcaPropuesta: string }[];
  eanDudosos: number;
  ejemplosDudosos: { ean: string; descripcion: string; nombreRed: string }[];
  categoriasAdivinadas: number;
  // Los dudosos que todavia no estan marcados (los marcados ya no se comparan; "Corregir" marca el resto).
  eanDudososPendientes?: number;
}

export interface RevisionAplicada {
  marcasCorregidas: number;
  eanDudosos: number;
  categoriasAdivinadas: number;
}
