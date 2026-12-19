import { inject } from '@angular/core';
import { CanActivateFn, CanDeactivateFn } from '@angular/router';
import { AuthService } from '../../core/auth';
import { idiomaActual } from '../../core/idioma';

// BP-395 (4-dic-2026) -- Preciosa, el chat de venta de Omnivox, SOLO en la landing. Hasta hoy se montaba sola desde
// index.html (data-channel) en TODAS las páginas y el canal la mostraba solo en "/" (widgetShowRoutes en Omnivox). Con el
// asistente del panel (core/asistente-omnivox.ts) eso no sirve: los dos comparten el script, y el init de Preciosa, que
// espera su configuración, podía montarse DESPUÉS del asistente. Ahora se monta al entrar a la landing y se saca al salir,
// como el chat de la landing de DistribucionIQ (de donde se copió esto). Para el visitante no cambia nada.
//
// Canal "Preciosa" del tenant preciosiq. En local anda en http://localhost:4200 o 4300 (el CORS de Omnivox).
const CANAL = 'bf0994ff-2a87-4a14-9331-17391874b925';
const API = 'https://omnivox.chat';
const SCRIPT = `${API}/js/omnivox.widget.js`;
const RAIZ_DEL_WIDGET = 'omnivox-widget-root'; // el div que el widget agrega al body

interface OmnivoxWidgetApi {
  // BP-443: lang pide el idioma del widget y de las respuestas (lo que el widget no conoce lo ignora).
  init(config: { channelId: string; apiBaseUrl: string; position?: 'bottom-right' | 'bottom-left'; lang?: string }): Promise<void>;
  teardown(): void;
}

function widget(): OmnivoxWidgetApi | undefined {
  return (window as unknown as { OmnivoxWidget?: OmnivoxWidgetApi }).OmnivoxWidget;
}

let enLanding = false;
let esperandoMontaje: MutationObserver | null = null;

function mostrar(): void {
  enLanding = true;
  esperandoMontaje?.disconnect();
  esperandoMontaje = null;

  if (!document.querySelector(`script[src="${SCRIPT}"]`)) {
    // Primera vez: el script se monta solo con su data-channel.
    const s = document.createElement('script');
    s.src = SCRIPT;
    s.async = true;
    s.dataset['channel'] = CANAL;
    s.dataset['position'] = 'bottom-right';
    s.dataset['lang'] = idiomaActual();   // BP-443
    document.body.appendChild(s);
    return;
  }

  // Volviendo a la landing: el script ya esta cargado y al salir se desmonto. Si todavia esta montado, init no hace
  // nada; si el script aun no termino de bajar, se monta solo al llegar.
  void widget()?.init({ channelId: CANAL, apiBaseUrl: API, position: 'bottom-right', lang: idiomaActual() });
}

function ocultar(): void {
  enLanding = false;
  const estabaMontado = !!document.getElementById(RAIZ_DEL_WIDGET);
  widget()?.teardown();
  if (estabaMontado) return;

  // El widget se monta despues de pedir su configuracion a Omnivox. Si el visitante sale de la landing en ese rato
  // (o antes de que baje el script), se montaria afuera: se espera a que aparezca y se lo saca.
  esperandoMontaje?.disconnect();
  esperandoMontaje = new MutationObserver(() => {
    if (!document.getElementById(RAIZ_DEL_WIDGET)) return;
    esperandoMontaje?.disconnect();
    esperandoMontaje = null;
    if (!enLanding) widget()?.teardown();
  });
  esperandoMontaje.observe(document.body, { childList: true });
}

/** canActivate de la landing: muestra el chat. Nunca bloquea la navegacion. */
export const abrirChatOmnivox: CanActivateFn = () => {
  // Con sesión, guestGuard (que va en la misma ruta) lo manda al panel: Preciosa no tiene que aparecer ahí.
  if (!inject(AuthService).hasValidSession()) mostrar();
  return true;
};

/** canDeactivate de la landing: saca el chat al irse a cualquier otra ruta. Nunca bloquea la navegacion. */
export const cerrarChatOmnivox: CanDeactivateFn<unknown> = () => {
  ocultar();
  return true;
};
