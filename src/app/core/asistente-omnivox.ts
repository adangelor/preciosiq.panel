import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../environments/environment';
import { AccionesDelAsistenteService } from './acciones-asistente';
import { idiomaActual } from './idioma';

// BP-395 (4-dic-2026) -- EL ASISTENTE DENTRO DEL PANEL DE PRECIOSIQ: la burbuja de Omnivox con la identidad del usuario.
// Copia de distribucioniq.panel core/asistente-omnivox.ts (BP-367), con el pase de PreciosIQ (POST business/asistente/pase).
//
// Quien ya entró al panel le pregunta "¿cómo estoy en Casa Central?" y Omnivox consulta la API de Buscaprecios COMO ESE
// USUARIO (su cuenta, sus sucursales, su plan). Para eso el panel pide un pase corto (con la sesión de siempre) y se lo da
// al widget con OmnivoxWidget.identify(proveedor). El widget llama al proveedor antes de cada pedido: acá se le devuelve el
// pase guardado mientras le quede más de un minuto, y si no se pide otro.
//
// - Es OTRO canal que el de la landing (Preciosa, features/landing/chat-omnivox.ts): Preciosa vende, este contesta con los
//   datos de la cuenta. El script es el mismo; al pasar de uno a otro se desmonta y se vuelve a montar.
// - El pase vive en memoria: ni localStorage ni sessionStorage.
// - No se monta nada si falta el id del canal (environment.asistenteCanalId), si el plan no lo incluye o es Encargado (lo
//   decide el encabezado con el estado del plan) o si el backend no da el pase (flag apagado: 404; plan: 402).
// - identify va ANTES de init: si el chat se abre sin identidad, el primer pedido sale sin pase y Omnivox empieza una
//   conversación nueva (guía de Omnivox, docs/widget-identidad.md).
// - En local el chat anda solo en http://localhost:4200 o 4300 (el CORS de Omnivox): en el 4201 no aparece.

const API = 'https://omnivox.chat';
const SCRIPT = `${API}/js/omnivox.widget.js`;
const RAIZ_DEL_WIDGET = 'omnivox-widget-root';
/** Con menos de esto por delante, se pide un pase nuevo en vez de mandar uno que puede vencer en el camino. */
export const MARGEN_DEL_PASE_MS = 60_000;

type Proveedor = () => Promise<string | null>;

interface OmnivoxWidgetApi {
  // BP-443: lang pide el idioma del widget y de las respuestas (lo que el widget no conoce lo ignora).
  init(config: { channelId: string; apiBaseUrl: string; position?: 'bottom-right' | 'bottom-left'; lang?: string }): Promise<void>;
  teardown(): void;
  identify?(proveedor: Proveedor | null): void;
}

function widget(): OmnivoxWidgetApi | undefined {
  return (window as unknown as { OmnivoxWidget?: OmnivoxWidgetApi }).OmnivoxWidget;
}

export interface PaseGuardado {
  pase: string;
  venceMs: number;
}

/** Un pase guardado sirve si le queda más que el margen. */
export function sirveTodavia(p: PaseGuardado | null, ahoraMs: number): p is PaseGuardado {
  return p !== null && p.venceMs - ahoraMs > MARGEN_DEL_PASE_MS;
}

/** La respuesta de POST asistente/pase -> lo que se guarda; null si no trae un pase o una fecha que se entienda. */
export function leerPase(r: { pase?: unknown; vence?: unknown } | null | undefined): PaseGuardado | null {
  if (!r || typeof r.pase !== 'string' || r.pase.length === 0 || typeof r.vence !== 'string') return null;
  const venceMs = Date.parse(r.vence);
  return Number.isFinite(venceMs) ? { pase: r.pase, venceMs } : null;
}

@Injectable({ providedIn: 'root' })
export class AsistenteOmnivoxService {
  private readonly http = inject(HttpClient);
  private readonly url = `${environment.apiBaseUrl}business/asistente/pase`;
  /** BP-395 bloque 4: las acciones que propone el asistente (tarjetas del panel). */
  private readonly acciones = inject(AccionesDelAsistenteService);

  private cuenta: number | null = null;
  private guardado: PaseGuardado | null = null;
  private pidiendo: Promise<PaseGuardado | null> | null = null;
  private esperandoMontaje: MutationObserver | null = null;

  /**
   * Muestra el asistente para esta cuenta. Pide el primer pase antes de montar nada: si el backend no lo da (flag
   * apagado, plan, sin configurar), no aparece ninguna burbuja.
   */
  async activar(businessAccountId: number): Promise<void> {
    const canal = environment.asistenteCanalId;
    if (!canal || this.cuenta === businessAccountId) return;
    this.cuenta = businessAccountId;
    this.guardado = null;
    this.esperandoMontaje?.disconnect();
    this.esperandoMontaje = null;
    const primero = await this.pedir(businessAccountId);
    if (!primero || this.cuenta !== businessAccountId) return;   // sin pase, o ya se fue de la pantalla
    await this.cargarScript();
    if (this.cuenta !== businessAccountId) return;
    const w = widget();
    if (!w?.identify) return;   // un widget viejo sin identidad: mejor nada que un asistente que no sabe quién es
    w.teardown();               // por si quedó montado el chat de la landing (Preciosa)
    w.identify(() => this.pase());
    // BP-395 bloque 4: antes de init, para no perder una propuesta que el widget avise al reabrir una conversación.
    this.acciones.escuchar(businessAccountId);
    await w.init({ channelId: canal, apiBaseUrl: API, position: 'bottom-right', lang: idiomaActual() });
    if (this.cuenta !== businessAccountId) this.sacar();
  }

  /** Saca el asistente y olvida el pase: al cerrar sesión, al cambiar de cuenta o al salir de las pantallas con menú. */
  desactivar(): void {
    if (this.cuenta === null) return;
    this.cuenta = null;
    this.guardado = null;
    this.pidiendo = null;
    this.acciones.dejar();
    this.sacar();
  }

  /** Lo que el widget llama antes de cada pedido. null = sin sesión (Omnivox contesta que hay que iniciar sesión). */
  private async pase(): Promise<string | null> {
    const cuenta = this.cuenta;
    if (cuenta === null) return null;
    if (sirveTodavia(this.guardado, Date.now())) return this.guardado.pase;
    return (await this.pedir(cuenta))?.pase ?? null;
  }

  /** Un solo pedido a la vez: el widget puede preguntar dos veces seguidas (mensaje y sondeo). */
  private pedir(cuenta: number): Promise<PaseGuardado | null> {
    this.pidiendo ??= firstValueFrom(this.http.post<{ pase?: unknown; vence?: unknown }>(this.url, { businessAccountId: cuenta }))
      .then((r) => leerPase(r))
      .catch(() => null)
      .then((p) => {
        this.pidiendo = null;
        if (this.cuenta === cuenta) this.guardado = p;
        return this.cuenta === cuenta ? p : null;
      });
    return this.pidiendo;
  }

  private cargarScript(): Promise<void> {
    if (widget()) return Promise.resolve();
    return new Promise((resolve) => {
      let s = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT}"]`);
      if (!s) {
        // Sin data-channel: el script no se monta solo, así identify llega antes que init.
        s = document.createElement('script');
        s.src = SCRIPT;
        s.async = true;
        document.body.appendChild(s);
      }
      s.addEventListener('load', () => resolve(), { once: true });
      s.addEventListener('error', () => resolve(), { once: true });   // sin script no hay widget(): activar() no monta nada
    });
  }

  private sacar(): void {
    const w = widget();
    w?.identify?.(null);
    const estabaMontado = !!document.getElementById(RAIZ_DEL_WIDGET);
    w?.teardown();
    if (estabaMontado || !w) return;
    // El widget se monta después de pedir su configuración: si el usuario salió en ese rato, se lo saca cuando aparezca.
    this.esperandoMontaje?.disconnect();
    this.esperandoMontaje = new MutationObserver(() => {
      if (!document.getElementById(RAIZ_DEL_WIDGET)) return;
      this.esperandoMontaje?.disconnect();
      this.esperandoMontaje = null;
      if (this.cuenta === null) widget()?.teardown();
    });
    this.esperandoMontaje.observe(document.body, { childList: true });
    setTimeout(() => { this.esperandoMontaje?.disconnect(); this.esperandoMontaje = null; }, 15_000);
  }
}
