import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AdvisorService } from './advisor';
import { BusinessPriceService } from './business-price';
import { pesos } from './formacion-form';

// BP-395 bloque 4 (6-dic-2026) -- LAS ACCIONES DEL ASISTENTE DE PRECIOSIQ: el asistente propone, el panel confirma y hace.
// Copia del esquema de distribucioniq.panel core/acciones-asistente.ts (BP-367 bloque 4).
//
// Omnivox valida la propuesta (acción declarada en el canal, parámetros con su tipo, EAN "vistos" en la charla) y el widget
// la avisa con el evento `omnivox:widget` / `action_proposed` (guía de Omnivox: docs/widget-acciones.md). Omnivox no
// escribe nada: el panel dibuja SU tarjeta con datos que fue a buscar a SU API (el nombre y el precio de hoy salen del EAN,
// GET business/asistente/acciones/datos, no del texto del modelo), lo que el usuario confirma va al endpoint DE SIEMPRE con
// la sesión del panel (marcado con X-Origen: asistente) y el panel cuenta qué pasó con `OmnivoxWidget.actionResult(id,
// { ok, texto })`, para que el asistente no diga nunca que hizo algo que no se hizo.
//
// Las acciones:
//   - ir { ruta }                                   -> navegar, sin tarjeta, solo a las pantallas de la lista;
//   - cambiar_precio { producto, precio, sucursal? } -> tarjeta: hoy, el nuevo, la zona, la familia; PUT business/prices;
//   - carteles { productos, sucursal? }              -> tarjeta: "Abrir la hoja" (otra pestaña: necesita el clic);
//   - tarea_carteles { productos }                   -> abre el alta de la tarea armada (/tareas?eans=&origen=carteles):
//                                                       las sucursales y la fecha se eligen y se manda ahí;
//   - testigo { producto, marcar }                   -> tarjeta: el producto y cuántos testigos quedan; key-products;
//   - pedido_asesor { texto }                        -> tarjeta: el texto; POST advisor/preferencias.
// Afuera a propósito: deshacer una carga, el plan, usuarios y sucursales.

/** Lo que trae `data.accion` del evento. */
export interface AccionPropuesta {
  id: string;
  nombre: string;
  escribe: boolean;
  parametros: Record<string, unknown>;
}

export interface ResultadoDeAccion {
  ok: boolean;
  texto: string;
}

/** Las pantallas a las que el asistente puede llevar (la misma lista que el canal; el panel igual tiene la suya). */
export const RUTAS_DEL_ASISTENTE: Readonly<Record<string, string>> = {
  '/dashboard': 'el Dashboard',
  '/precios/cargar': 'Cargar precio',
  '/precios/carga-masiva': 'la carga masiva',
  '/precios/importaciones': 'Importaciones',
  '/precios/historial': 'el historial de precios',
  '/precios/formacion': 'Formación de precios',
  '/precios/margen': 'Margen',
  '/precios/familias': 'Familias de precio',
  '/precios/mayoristas': 'Mayoristas cerca',
  '/precios/lo-mismo': 'Lo mismo en tu zona',   // BP-403
  '/ventas/cargar': 'Cargar ventas',
  '/carteles': 'Carteles de góndola',
  '/tareas': 'Tareas',
  '/alertas': 'Alertas',
  '/testigos': 'Productos testigo',
  '/zonas': 'Zonas de precio',
  '/sucursales': 'Sucursales',
  '/mi-tienda': 'Mi tienda',
  '/pedidos': 'Pedidos',
  '/plan': 'Mi plan',
  // 11-dic-2026 -- Gestión vuelve a la vista (GESTION_VISIBLE): sin estas, "llevame a Artículos" contestaba
  // "Esa pantalla no está en el panel". Lo que trae el plan lo sigue diciendo cada pantalla (y el 402).
  '/gestion/articulos': 'Artículos',
  '/gestion/stock': 'Stock',
  '/gestion/rubros': 'Rubros',
  '/gestion/proveedores': 'Proveedores',
  '/gestion/compras/ordenes': 'Órdenes de compra',
  '/gestion/compras/recepciones': 'Recepciones',
  '/gestion/compras/comprobantes': 'Comprobantes de compra',
  '/gestion/compras/libro-iva': 'Libro IVA compras',
};

/** El evento del widget -> la acción propuesta; null si no es `action_proposed` o no tiene la forma esperada. */
export function leerAccion(detail: unknown): AccionPropuesta | null {
  const d = detail as { event?: unknown; data?: { accion?: unknown } } | null;
  if (!d || d.event !== 'action_proposed') return null;
  const a = d.data?.accion as Partial<AccionPropuesta> | undefined;
  if (!a || typeof a.id !== 'string' || a.id.length === 0 || typeof a.nombre !== 'string') return null;
  const p = a.parametros;
  return {
    id: a.id,
    nombre: a.nombre,
    escribe: a.escribe === true,
    parametros: p && typeof p === 'object' && !Array.isArray(p) ? (p as Record<string, unknown>) : {},
  };
}

export function texto(v: unknown): string | null {
  return typeof v === 'string' && v.trim().length > 0 ? v.trim() : null;
}

export function numero(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function lista(v: unknown): string[] {
  const l = Array.isArray(v) ? v : typeof v === 'string' ? [v] : [];
  return [...new Set(l.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).map((x) => x.trim()))];
}

export function booleano(v: unknown): boolean | null {
  if (v === true || v === 'true') return true;
  if (v === false || v === 'false') return false;
  return null;
}

/** El motivo que da el backend (`{ motivo }` o `{ error }`), o uno genérico. */
export function motivoDelError(e: unknown, siNo: string): string {
  const cuerpo = e instanceof HttpErrorResponse ? (e.error as { motivo?: unknown; error?: unknown } | null) : null;
  const m = cuerpo?.motivo ?? cuerpo?.error;
  return typeof m === 'string' && m.trim().length > 0 ? m.trim() : siNo;
}

// ---- lo que contesta GET business/asistente/acciones/datos ----

export interface PrecioEnSucursal {
  branchId: string;
  sucursal: string;
  precio: number;
  promo2Precio: number | null;
  promo2Texto: string | null;
}

export interface ProductoDeLaAccion {
  ean: string;
  producto: string;
  marca: string | null;
  sucursales: PrecioEnSucursal[];
}

export interface DatosDeLaAccion {
  todas: boolean;
  sucursales: { branchId: string; nombre: string }[];
  productos: ProductoDeLaAccion[];
  noEstan: string[];
  zona: { precio: number; minimo: number | null; maximo: number | null; cadenas: number; radio: number } | null;
  zonaMotivo: string | null;
  familia: { nombre: string | null; seguidores: number } | null;
}

/** Un precio 3 veces o más, o un tercio o menos, del de la zona: casi siempre un error de tipeo (la misma regla del asistente). */
export function precioRaro(nuevo: number, zona: number | null | undefined): string | null {
  if (!zona || zona <= 0) return null;
  if (nuevo >= zona * 3) return `Ojo: ${pesos(nuevo)} es 3 veces o más el de la zona (${pesos(zona)}). ¿Está bien tipeado?`;
  if (nuevo <= zona / 3) return `Ojo: ${pesos(nuevo)} es un tercio o menos del de la zona (${pesos(zona)}). ¿Está bien tipeado?`;
  return null;
}

/** Un cambio de la mitad o más contra el precio de hoy (de $3.050 a $9.500): también suele ser un error de tipeo. */
export function saltoGrande(nuevo: number, hoy: number | null | undefined): string | null {
  if (!hoy || hoy <= 0) return null;
  const pct = Math.round((nuevo / hoy - 1) * 100);
  if (Math.abs(pct) < 50) return null;
  return `Ojo: es un ${Math.abs(pct).toLocaleString('es-AR')} % ${pct > 0 ? 'más' : 'menos'} que hoy (${pesos(hoy)}). ¿Está bien tipeado?`;
}

/** "en Centro" / "en Centro y Norte" / "en 3 sucursales". */
export function enDonde(nombres: string[]): string {
  if (nombres.length === 0) return '';
  if (nombres.length === 1) return `en ${nombres[0]}`;
  if (nombres.length === 2) return `en ${nombres[0]} y ${nombres[1]}`;
  return `en ${nombres.length} sucursales`;
}

/** El texto para el asistente después de cambiar el precio (lo lee tal cual: nada de "listo" si algo falló). */
export function textoDelCambio(
  producto: string,
  nuevo: number,
  hechas: { sucursal: string; antes: number | null; movidos: number; familia: string | null }[],
  fallas: { sucursal: string; motivo: string }[],
): ResultadoDeAccion {
  if (hechas.length === 0) {
    const f = fallas[0];
    return { ok: false, texto: f ? `No se cambió el precio ${enDonde([f.sucursal])}: ${f.motivo}` : 'No se cambió el precio.' };
  }
  const antes = hechas.length === 1 && hechas[0].antes != null ? ` (antes ${pesos(hechas[0].antes)})` : '';
  const movidos = hechas.reduce((n, h) => n + h.movidos, 0);
  const familia = hechas.find((h) => h.familia)?.familia;
  let t = `Cambié ${producto} a ${pesos(nuevo)} ${enDonde(hechas.map((h) => h.sucursal))}${antes}.`;
  if (movidos > 0) t += ` Con él se movieron ${movidos} ${movidos === 1 ? 'producto' : 'productos'} de la familia${familia ? ` ${familia}` : ''}.`;
  if (fallas.length > 0) t += ` No se pudo ${enDonde(fallas.map((f) => f.sucursal))}: ${fallas[0].motivo}`;
  return { ok: true, texto: t };
}

// ---- las tarjetas ----

export type TipoDeTarjeta = 'precio' | 'carteles' | 'testigo' | 'asesor';

/** Una tarjeta en pantalla. */
export interface TarjetaDeAccion {
  accion: AccionPropuesta;
  tipo: TipoDeTarjeta;
  estado: 'armando' | 'lista' | 'haciendo' | 'hecha' | 'error';
  datos?: DatosDeLaAccion;
  /** cambiar_precio: el precio nuevo. */
  nuevo?: number;
  /** testigo: marcar (true) o sacar (false); cuántos hay y el tope; si ya lo era. */
  marcar?: boolean;
  testigos?: { confirmados: number; maximo: number; yaLoEs: boolean };
  /** pedido_asesor: el texto. */
  texto?: string;
  /** El aviso (precio raro) o, con estado 'error', por qué no; con 'hecha', lo que pasó. */
  aviso?: string;
  motivo?: string;
  hecho?: string;
}

interface WidgetConResultado {
  actionResult?(id: string, r: { ok: boolean; texto?: string }): Promise<boolean>;
}

@Injectable({ providedIn: 'root' })
export class AccionesDelAsistenteService {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly precios = inject(BusinessPriceService);
  private readonly asesor = inject(AdvisorService);
  private readonly urlDatos = `${environment.apiBaseUrl}business/asistente/acciones/datos`;

  /** Las tarjetas que dibuja el shell (una por propuesta). */
  readonly tarjetas = signal<TarjetaDeAccion[]>([]);

  private cuenta: number | null = null;
  /** Las que ya se atendieron en esta carga de la página (el widget no repite, pero por las dudas). */
  private readonly vistas = new Set<string>();
  /** Las que ya tienen resultado: una sola vez por acción (Omnivox también lo controla). */
  private readonly contestadas = new Set<string>();
  private readonly oyente = (e: Event) => void this.recibir((e as CustomEvent).detail);

  /** Empieza a escuchar para esta cuenta (lo llama el asistente al montarse). */
  escuchar(cuenta: number): void {
    if (this.cuenta === null) document.addEventListener('omnivox:widget', this.oyente);
    this.cuenta = cuenta;
  }

  /** Deja de escuchar y saca las tarjetas (al cerrar sesión o cambiar de cuenta). Las que quedaron sin contestar, el
   * asistente las ve "sin resultado todavía": no dice que se hicieron. */
  dejar(): void {
    document.removeEventListener('omnivox:widget', this.oyente);
    this.cuenta = null;
    this.tarjetas.set([]);
  }

  /** Lo que hace el panel con cada propuesta. Público para las pruebas. */
  async recibir(detail: unknown): Promise<void> {
    const a = leerAccion(detail);
    if (!a || this.cuenta === null || this.vistas.has(a.id)) return;
    this.vistas.add(a.id);
    switch (a.nombre) {
      case 'ir':
        return this.ir(a);
      case 'cambiar_precio':
        return this.armarPrecio(a);
      case 'carteles':
        return this.armarCarteles(a);
      case 'tarea_carteles':
        return this.tareaCarteles(a);
      case 'testigo':
        return this.armarTestigo(a);
      case 'pedido_asesor':
        return this.armarPedido(a);
      default:
        await this.contestar(a.id, { ok: false, texto: 'El panel todavía no sabe hacer eso.' });
    }
  }

  // ---- sin tarjeta ----

  private async ir(a: AccionPropuesta): Promise<void> {
    const ruta = texto(a.parametros['ruta']);
    const nombre = ruta ? RUTAS_DEL_ASISTENTE[ruta] : undefined;
    if (!ruta || !nombre) {
      await this.contestar(a.id, { ok: false, texto: 'Esa pantalla no está en el panel.' });
      return;
    }
    const fue = await this.router.navigateByUrl(ruta).catch(() => false);
    await this.contestar(a.id, fue ? { ok: true, texto: `Abrí ${nombre}.` } : { ok: false, texto: `No pude abrir ${nombre}.` });
  }

  /** El alta de la tarea armada, como desde Carteles de góndola: las sucursales y la fecha se eligen ahí y se manda ahí. */
  private async tareaCarteles(a: AccionPropuesta): Promise<void> {
    const eans = lista(a.parametros['productos']);
    if (eans.length === 0) {
      await this.contestar(a.id, { ok: false, texto: 'Faltan los productos de la tarea.' });
      return;
    }
    const fue = await this.router
      .navigate(['/tareas'], { queryParams: { eans: eans.join(','), origen: 'carteles' }, onSameUrlNavigation: 'reload' })
      .catch(() => false);
    await this.contestar(a.id, fue
      ? { ok: true, texto: `Abrí el alta de la tarea de colgar ${eans.length === 1 ? 'el cartel' : `los ${eans.length} carteles`}: falta elegir las sucursales y la fecha, y mandarla.` }
      : { ok: false, texto: 'No pude abrir Tareas.' });
  }

  // ---- con tarjeta: armar ----

  private async armarPrecio(a: AccionPropuesta): Promise<void> {
    const ean = texto(a.parametros['producto']);
    const nuevo = numero(a.parametros['precio']);
    if (!ean || nuevo === null || nuevo <= 0) {
      await this.contestar(a.id, { ok: false, texto: 'Faltan el producto o el precio nuevo.' });
      return;
    }
    const nuevoRedondo = Math.round(nuevo * 100) / 100;
    const t: TarjetaDeAccion = { accion: a, tipo: 'precio', estado: 'armando', nuevo: nuevoRedondo };
    this.poner(t);
    const datos = await this.datos(a, [ean], texto(a.parametros['sucursal']), nuevoRedondo);
    if (!datos) return;
    const p = datos.productos[0];
    if (!p || p.sucursales.length === 0) {
      return this.fallar(t, `Ese producto no está cargado ${enDonde(datos.sucursales.map((s) => s.nombre))}: desde el asistente no se dan altas.`);
    }
    const cambian = p.sucursales.filter((s) => s.precio !== nuevoRedondo);
    if (cambian.length === 0) return this.fallar(t, `${p.producto} ya está a ${pesos(nuevoRedondo)} ${enDonde(p.sucursales.map((s) => s.sucursal))}.`);
    const hoy = cambian.length === 1 ? cambian[0].precio : Math.min(...cambian.map((s) => s.precio));
    const aviso = precioRaro(nuevoRedondo, datos.zona?.precio) ?? saltoGrande(nuevoRedondo, hoy);
    this.poner({ ...t, estado: 'lista', datos, aviso: aviso ?? undefined });
  }

  private async armarCarteles(a: AccionPropuesta): Promise<void> {
    const eans = lista(a.parametros['productos']);
    if (eans.length === 0) {
      await this.contestar(a.id, { ok: false, texto: 'Faltan los productos de los carteles.' });
      return;
    }
    const t: TarjetaDeAccion = { accion: a, tipo: 'carteles', estado: 'armando' };
    this.poner(t);
    const datos = await this.datos(a, eans, texto(a.parametros['sucursal']), null);
    if (!datos) return;
    if (datos.productos.length === 0) return this.fallar(t, 'Ninguno de esos productos está cargado en tus sucursales.');
    this.poner({ ...t, estado: 'lista', datos });
  }

  private async armarTestigo(a: AccionPropuesta): Promise<void> {
    const ean = texto(a.parametros['producto']);
    const marcar = booleano(a.parametros['marcar']);
    if (!ean || marcar === null) {
      await this.contestar(a.id, { ok: false, texto: 'Faltan el producto o si es marcarlo o sacarlo.' });
      return;
    }
    const t: TarjetaDeAccion = { accion: a, tipo: 'testigo', estado: 'armando', marcar };
    this.poner(t);
    const datos = await this.datos(a, [ean], null, null);
    if (!datos) return;
    if (datos.productos.length === 0) return this.fallar(t, 'Ese producto no está cargado en tus sucursales.');
    try {
      const k = await firstValueFrom(this.asesor.getKeyProducts(this.cuenta!, null, 3000));
      if (!k.tablaLista) return this.fallar(t, 'Los productos testigo todavía no están disponibles en este servidor.');
      const yaLoEs = k.items.some((i) => i.ean === ean);
      if (marcar && yaLoEs) return this.fallar(t, `${datos.productos[0].producto} ya es testigo.`);
      if (!marcar && !yaLoEs) return this.fallar(t, `${datos.productos[0].producto} no es testigo.`);
      if (marcar && k.confirmados >= k.maximo) return this.fallar(t, `Ya tenés ${k.confirmados} testigos, el tope: sacá uno antes de sumar otro.`);
      this.poner({ ...t, estado: 'lista', datos, testigos: { confirmados: k.confirmados, maximo: k.maximo, yaLoEs } });
    } catch (e) {
      return this.fallar(t, motivoDelError(e, 'No pude leer tus productos testigo.'));
    }
  }

  private async armarPedido(a: AccionPropuesta): Promise<void> {
    const t = texto(a.parametros['texto']);
    if (!t) {
      await this.contestar(a.id, { ok: false, texto: 'Falta el pedido para el Asesor.' });
      return;
    }
    this.poner({ accion: a, tipo: 'asesor', estado: 'lista', texto: t.slice(0, 500) });
  }

  /** GET acciones/datos; si falla, la tarjeta queda con el motivo y el asistente lo sabe. */
  private async datos(a: AccionPropuesta, eans: string[], sucursal: string | null, precio: number | null): Promise<DatosDeLaAccion | null> {
    const params: Record<string, string | number> = { businessAccountId: this.cuenta!, eans: eans.join(',') };
    if (sucursal) params['sucursal'] = sucursal;
    if (precio !== null) params['precio'] = precio;
    try {
      return await firstValueFrom(this.http.get<DatosDeLaAccion>(this.urlDatos, { params }));
    } catch (e) {
      const cand = e instanceof HttpErrorResponse && e.status === 409 ? (e.error as { candidatas?: unknown } | null)?.candidatas : null;
      const motivo = Array.isArray(cand) && cand.length > 0
        ? `Hay que decir en qué sucursal: ${cand.join(', ')} (o en todas).`
        : motivoDelError(e, 'No pude traer los datos para la tarjeta.');
      const t = this.tarjetas().find((x) => x.accion.id === a.id);
      if (t) await this.fallar(t, motivo);
      else await this.contestar(a.id, { ok: false, texto: motivo });
      return null;
    }
  }

  // ---- con tarjeta: confirmar ----

  /** El botón principal de la tarjeta. */
  async confirmar(t: TarjetaDeAccion): Promise<void> {
    const actual = this.tarjetas().find((x) => x.accion.id === t.accion.id);
    if (!actual || actual.estado !== 'lista' || this.cuenta === null) return;
    switch (actual.tipo) {
      case 'precio':
        return this.cambiarPrecio(actual);
      case 'carteles':
        return this.abrirCarteles(actual);
      case 'testigo':
        return this.cambiarTestigo(actual);
      case 'asesor':
        return this.dejarPedido(actual);
    }
  }

  private async cambiarPrecio(t: TarjetaDeAccion): Promise<void> {
    const p = t.datos!.productos[0];
    const nuevo = t.nuevo!;
    this.poner({ ...t, estado: 'haciendo' });
    const hechas: { sucursal: string; antes: number | null; movidos: number; familia: string | null }[] = [];
    const fallas: { sucursal: string; motivo: string }[] = [];
    // Una sucursal por vez (cada una mueve su familia); la promo 2 viaja como está, para no borrarla (el PUT la reemplaza).
    for (const s of p.sucursales.filter((x) => x.precio !== nuevo)) {
      try {
        const r = await firstValueFrom(this.precios.upsert({
          businessAccountId: this.cuenta!,
          branchId: s.branchId,
          ean: p.ean,
          listPrice: nuevo,
          promo2UnitPrice: s.promo2Precio,
          promo2Text: s.promo2Texto,
        }, true));
        hechas.push({ sucursal: s.sucursal, antes: r.previousListPrice ?? s.precio, movidos: r.movidosPorFamilia ?? 0, familia: r.familia ?? null });
      } catch (e) {
        fallas.push({ sucursal: s.sucursal, motivo: motivoDelError(e, 'no se pudo guardar.') });
      }
    }
    const r = textoDelCambio(p.producto, nuevo, hechas, fallas);
    this.poner({ ...t, estado: r.ok ? 'hecha' : 'error', hecho: r.ok ? r.texto : undefined, motivo: r.ok ? undefined : r.texto });
    await this.contestar(t.accion.id, r);
  }

  /** Otra pestaña con la hoja de siempre (necesita el clic del usuario: el navegador no abre pestañas solas). */
  private async abrirCarteles(t: TarjetaDeAccion): Promise<void> {
    const d = t.datos!;
    const eans = d.productos.map((p) => p.ean);
    const branchId = d.sucursales.length === 1 ? d.sucursales[0].branchId : d.productos[0].sucursales[0]?.branchId;
    const url = this.router.serializeUrl(this.router.createUrlTree(['/precios/carteles'], { queryParams: { eans: eans.join(','), branchId } }));
    const ventana = window.open(url, '_blank');
    this.sacar(t.accion.id);
    await this.contestar(t.accion.id, ventana
      ? { ok: true, texto: `Abrí la hoja de carteles con ${eans.length === 1 ? 'un producto' : `${eans.length} productos`} en otra pestaña: falta imprimirla.` }
      : { ok: false, texto: 'El navegador no dejó abrir la otra pestaña.' });
  }

  private async cambiarTestigo(t: TarjetaDeAccion): Promise<void> {
    const p = t.datos!.productos[0];
    this.poner({ ...t, estado: 'haciendo' });
    try {
      if (t.marcar) {
        const r = await firstValueFrom(this.asesor.addKeyProducts(this.cuenta!, [p.ean], 'manual', true));
        if (r.agregados === 0) {
          const motivo = r.fueraDeTope > 0 ? 'Llegaste al tope de testigos.' : r.noSonPropios > 0 ? 'Ese producto no es de tu lista.' : 'No se sumó.';
          return this.fallar({ ...t, estado: 'haciendo' }, motivo);
        }
        return this.hecha(t, `Marqué ${p.producto} como testigo: ahora son ${r.confirmados}.`);
      }
      const r = await firstValueFrom(this.asesor.removeKeyProduct(this.cuenta!, p.ean, true));
      return this.hecha(t, `Saqué ${p.producto} de los testigos: quedan ${r.confirmados}.`);
    } catch (e) {
      return this.fallar(t, motivoDelError(e, 'No se pudo cambiar el testigo.'));
    }
  }

  private async dejarPedido(t: TarjetaDeAccion): Promise<void> {
    this.poner({ ...t, estado: 'haciendo' });
    try {
      await firstValueFrom(this.asesor.pedir(this.cuenta!, t.texto!, true));
      return this.hecha(t, 'Le dejé el pedido al Asesor: lo tiene en cuenta en los próximos informes.');
    } catch (e) {
      return this.fallar(t, motivoDelError(e, 'No se pudo dejar el pedido.'));
    }
  }

  /** "Cancelar" (o cerrar una que ya terminó, que ya tiene su resultado). */
  async descartar(t: TarjetaDeAccion): Promise<void> {
    this.sacar(t.accion.id);
    if (t.estado === 'armando' || t.estado === 'lista') await this.contestar(t.accion.id, { ok: false, texto: 'Cancelado.' });
  }

  /** Después de cambiar un precio: la hoja con ese cartel (en otra pestaña, por el clic). */
  abrirCartelDelCambio(t: TarjetaDeAccion): void {
    const p = t.datos?.productos[0];
    if (!p) return;
    const branchId = t.datos!.sucursales.length === 1 ? t.datos!.sucursales[0].branchId : p.sucursales[0]?.branchId;
    const url = this.router.serializeUrl(this.router.createUrlTree(['/precios/carteles'], { queryParams: { eans: p.ean, branchId } }));
    window.open(url, '_blank');
  }

  /** Después de cambiar un precio: el alta de la tarea de colgar el cartel. */
  async tareaDelCambio(t: TarjetaDeAccion): Promise<void> {
    const p = t.datos?.productos[0];
    if (!p) return;
    this.sacar(t.accion.id);
    await this.router.navigate(['/tareas'], { queryParams: { eans: p.ean, origen: 'carteles' }, onSameUrlNavigation: 'reload' });
  }

  // ---- de a una ----

  private async hecha(t: TarjetaDeAccion, txt: string): Promise<void> {
    this.poner({ ...t, estado: 'hecha', hecho: txt });
    await this.contestar(t.accion.id, { ok: true, texto: txt });
  }

  private async fallar(t: TarjetaDeAccion, motivo: string): Promise<void> {
    this.poner({ ...t, estado: 'error', motivo });
    await this.contestar(t.accion.id, { ok: false, texto: motivo });
  }

  private poner(t: TarjetaDeAccion): void {
    if (this.cuenta === null) return;   // se fue de la cuenta mientras se armaba
    const resto = this.tarjetas().filter((x) => x.accion.id !== t.accion.id);
    this.tarjetas.set([...resto, t]);
  }

  private sacar(id: string): void {
    this.tarjetas.set(this.tarjetas().filter((x) => x.accion.id !== id));
  }

  private async contestar(id: string, r: ResultadoDeAccion): Promise<void> {
    if (this.contestadas.has(id)) return;
    this.contestadas.add(id);
    const w = (window as unknown as { OmnivoxWidget?: WidgetConResultado }).OmnivoxWidget;
    try {
      await w?.actionResult?.(id, { ok: r.ok, texto: r.texto.slice(0, 300) });
    } catch {
      /* si no quedó asentado, el asistente lo ve "sin resultado todavía": no se dice que se hizo */
    }
  }
}
