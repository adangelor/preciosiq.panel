import {
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { BreakpointObserver } from '@angular/cdk/layout';
import { filter, map } from 'rxjs';
import { MatSidenavContainer, MatSidenavModule } from '@angular/material/sidenav';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/auth';
import { ThemeService } from '../../core/theme';
import { BusinessAccountService } from '../../core/business-account';
import { BusinessSubscriptionService } from '../../core/business-subscription';
import { SubscriptionStatusResponse } from '../../core/business-subscription.models';
import { BusinessAccountResponse, resolveLogoUrl } from '../../core/business-account.models';
import { AccountMenuComponent } from '../account-menu/account-menu';
import { AvisosService } from '../../core/avisos';
import { CampanitaComponent } from '../campanita/campanita';
import { AvisosCuentaComponent } from '../avisos-cuenta/avisos-cuenta';
import { GESTION_VISIBLE } from '../../core/gestion-contexto';
import { ROL_ENCARGADO } from '../../core/encargado-guard';
import { TareasService } from '../../core/tareas';
import { AlertasService } from '../../core/alertas';
import { AsistenteOmnivoxService } from '../../core/asistente-omnivox';
import { AccionesAsistenteComponent } from '../acciones-asistente/acciones-asistente';

// E1.7 (16-ago-2026) -- pedido de Andres: unificar interfaz con distribucioniq.panel
// (menu lateral + barra superior sticky con logo/usuario), en vez del header simple sin
// drawer que tenia esta pantalla hasta ayer. Mismo componente exacto que el app-shell de
// DistribucionIQ (mat-sidenav-container/mat-toolbar/mat-nav-list, Angular Material real,
// BreakpointObserver para mobile vs. desktop), solo con los items de nav propios de
// PreciosIQ y BusinessAccountService en vez de ProductoraAccountService. Login/registrarme/
// recuperar-contrasena/alta quedan AFUERA del shell a proposito, mismo criterio que alla:
// son pantallas de antes de tener (o de estar creando) la cuenta.
import { SelectorIdiomaComponent } from '../selector-idioma/selector-idioma';
@Component({
  selector: 'app-panel-header',
  standalone: true,
  imports: [
    CampanitaComponent,
    SelectorIdiomaComponent, // BP-443
    AvisosCuentaComponent, // BP-196: carteles de cobro (gracia) y de mail sin confirmar
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    MatSidenavModule,
    MatIconModule,
    AccountMenuComponent,
    AccionesAsistenteComponent, // BP-395 bloque 4: las tarjetas de lo que propone el asistente
  ],
  templateUrl: './panel-header.html',
  styleUrl: './panel-header.scss',
})
export class PanelHeaderComponent implements OnInit, OnDestroy {
  private readonly authService = inject(AuthService);
  /** BP-395: el asistente de Omnivox con la identidad del usuario; solo en las pantallas con menú y si el plan lo trae. */
  private readonly asistente = inject(AsistenteOmnivoxService);
  private readonly businessAccountService = inject(BusinessAccountService);
  private readonly subscriptionService = inject(BusinessSubscriptionService);
  private readonly breakpointObserver = inject(BreakpointObserver);
  // Publico: el template lo usa para el toggle claro/oscuro de la barra de arriba.
  protected readonly themeService = inject(ThemeService);

  protected readonly razonSocial = signal<string | null>(null);
  protected readonly logoUrl = signal<string | null>(null);

  /**
   * 23-oct-2026 (reestructura de precios) -- el menu marca con el plan que hace falta lo que la cuenta no tiene
   * (contratado + trial). No lo esconde: la pantalla explica y ofrece subir de plan. Sin el dato (falla, o un backend
   * viejo que no manda el tilde) no se marca nada.
   */
  private readonly planStatus = signal<SubscriptionStatusResponse | null>(null);
  protected readonly faltaTienda = computed(() => this.planStatus()?.hasTiendaOnline === false);
  protected readonly faltaGestion = computed(() => this.planStatus()?.hasGestionArticulos === false);
  /** Gestión en el menú o no (ver GESTION_VISIBLE): escondida el 24-oct-2026, de nuevo a la vista el 11-dic-2026. */
  protected readonly gestionVisible = GESTION_VISIBLE;
  protected readonly faltaFormacion = computed(() => this.planStatus()?.hasFormacionPrecios === false);
  /** BP-226 -- el Encargado de sucursal ve un menú corto (Mis tareas). La seguridad la pone el backend. */
  protected readonly esEncargado = computed(() => this.cuentas()[0]?.rol === ROL_ENCARGADO);
  /** BP-226 -- "Tareas a sucursales" aparece con más de una sucursal (decisión F); sin el plan Cadena, con la etiqueta. */
  protected readonly muestraTareas = computed(() => (this.planStatus()?.currentBranchCount ?? 0) > 1);
  protected readonly faltaTareas = computed(() => this.planStatus()?.hasTareasSucursales === false);
  /** BP-428 -- "Conectá tu IA" (solo Cadena): sin el plan, con la etiqueta. */
  protected readonly faltaConectorIa = computed(() => this.planStatus()?.hasConectorIa === false);

  /**
   * BP-226 bloque 7 (9-nov-2026) -- el globito de las tareas: al Encargado, lo que le falta responder; a la casa central,
   * las respuestas que esperan su revisión. Se pide al entrar, al cambiar de pantalla (como mucho cada 20 s), cada 2
   * minutos y apenas alguien responde o revisa. Si falla, no se muestra nada.
   */
  private readonly tareas = inject(TareasService);
  private readonly router = inject(Router);
  protected readonly tareasContador = signal(0);
  private tareasPedidoEn = 0;

  private refrescarTareas(forzar = false): void {
    const cuenta = this.cuentas()[0];
    if (!cuenta) return;
    const encargado = cuenta.rol === ROL_ENCARGADO;
    if (!encargado && !(this.muestraTareas() && this.planStatus()?.hasTareasSucursales)) return;
    if (!forzar && Date.now() - this.tareasPedidoEn < 20000) return;
    this.tareasPedidoEn = Date.now();
    this.tareas.contador(cuenta.businessAccountId).subscribe({
      next: (c) => this.tareasContador.set(encargado ? c.pendientes : c.paraRevisar),
      error: () => this.tareasContador.set(0),
    });
  }

  /**
   * BP-352 (24-nov-2026) -- el globito de las alertas de precio: las que no leyó (la línea de base no cuenta). Se pide con
   * el mismo ritmo que el de las tareas. Sin el plan no se pide; si falla, no se muestra nada.
   */
  private readonly alertas = inject(AlertasService);
  protected readonly alertasContador = signal(0);
  protected readonly tieneAlertas = computed(() => this.planStatus()?.hasAlertas === true);
  protected readonly faltaAlertas = computed(() => this.planStatus()?.hasAlertas === false);
  private alertasPedidoEn = 0;

  private refrescarAlertas(forzar = false): void {
    const cuenta = this.cuentas()[0];
    if (!cuenta || !this.tieneAlertas()) return;
    if (!forzar && Date.now() - this.alertasPedidoEn < 20000) return;
    this.alertasPedidoEn = Date.now();
    this.alertas.contador(cuenta.businessAccountId).subscribe({
      next: (c) => this.alertasContador.set(c.sinLeer),
      error: () => this.alertasContador.set(0),
    });
  }
  protected resolveLogoUrl = resolveLogoUrl;

  // E10.5 -- solo para mostrar/ocultar el link "Admin: trials" del menu. La
  // seguridad real la hace el backend (policy "AdminsOnly"), esto es cosmetico.
  protected readonly isAdmin = this.authService.isAdmin;

  // Responsive con BreakpointObserver, identico a distribucioniq.panel: en desktop el
  // sidenav es "side" (fijo, empuja el contenido) y arranca abierto; en mobile es "over"
  // (flota encima) y arranca cerrado, con boton de hamburguesa. sidenavOpened es la
  // UNICA fuente de verdad de si esta abierto -- un effect() lo resetea SOLO cuando
  // isMobile() cambia de verdad (cruzar el breakpoint), para no pelear con el toggle manual.
  protected readonly isMobile = toSignal(
    this.breakpointObserver.observe('(max-width: 768px)').pipe(map((result) => result.matches)),
    { initialValue: false },
  );

  protected readonly sidenavOpened = signal(true);

  // 19-ago-2026 -- pedido de Andres: boton de colapsar/expandir el menu lateral (con
  // icono de caret, estilo SB Admin 2) en vez de solo poder ocultarlo/mostrarlo entero
  // en mobile. Colapsado, el sidenav se reduce a solo los iconos (sin texto) -- ver
  // .shell__sidenav--collapsed en el scss. Solo tiene sentido en desktop (mode "side");
  // en mobile el sidenav ya se oculta entero con el toggle de hamburguesa existente, asi
  // que ahi se ignora (no se muestra el boton de colapsar, ver panel-header.html).
  protected readonly sidenavCollapsed = signal(false);

  // 25-ago-2026 -- "solo iconos" es la combinacion real que le importa al template: en
  // mobile el drawer nunca se colapsa (se oculta entero), asi que el title de los links
  // (el tooltip nativo que reemplaza al texto oculto) solo va cuando esto da true.
  protected readonly iconsOnly = computed(() => !this.isMobile() && this.sidenavCollapsed());

  // No "required": el effect de abajo corre antes de que la vista este armada, y ahi las
  // queries todavia no resolvieron. Se chequea en cada frame.
  private readonly container = viewChild(MatSidenavContainer);
  private readonly sidenavEl = viewChild('sidenavEl', { read: ElementRef });
  private readonly destroyRef = inject(DestroyRef);
  private marginSyncFrame: number | null = null;

  constructor() {
    effect(() => {
      this.sidenavOpened.set(!this.isMobile());
    });

    // 25-ago-2026 -- bug de fondo del colapso: mat-sidenav-container mide el ancho del
    // drawer UNA vez (al abrirse / cambiar de modo) y con eso fija el margin-left del
    // contenido. Al angostar el drawer por CSS, el contenido se quedaba con el margen del
    // ancho viejo y aparecia un hueco entre el menu colapsado y la pagina. Aca, cada vez
    // que cambia el estado, se le pide al container que re-mida mientras dura la
    // transicion de ancho (frame a frame), asi el contenido acompaña al drawer en vez de
    // saltar al final. Se corta solo cuando el ancho deja de moverse.
    effect(() => {
      this.sidenavCollapsed();
      this.isMobile();
      this.syncContentMargins();
    });

    this.destroyRef.onDestroy(() => {
      if (this.marginSyncFrame !== null) cancelAnimationFrame(this.marginSyncFrame);
    });
  }

  protected toggleCollapse(): void {
    this.sidenavCollapsed.update((collapsed) => !collapsed);
  }

  private syncContentMargins(): void {
    if (typeof requestAnimationFrame === 'undefined') return;
    if (this.marginSyncFrame !== null) cancelAnimationFrame(this.marginSyncFrame);

    let lastWidth = -1;
    let stableFrames = 0;
    let frames = 0;

    const tick = (): void => {
      this.marginSyncFrame = null;
      const container = this.container();
      const el = this.sidenavEl()?.nativeElement as HTMLElement | undefined;
      if (!container || !el) return;
      container.updateContentMargins();
      const width = el.offsetWidth;
      stableFrames = width === lastWidth ? stableFrames + 1 : 0;
      lastWidth = width;
      frames++;
      // 3 frames quietos = termino la transicion. El tope de 60 (~1s) es solo por si
      // el navegador nunca la corre (reduced-motion, pestaña en segundo plano).
      if (stableFrames < 3 && frames < 60) {
        this.marginSyncFrame = requestAnimationFrame(tick);
      }
    };
    this.marginSyncFrame = requestAnimationFrame(tick);
  }

  /** BP-395: al salir de las pantallas con menú (los carteles para imprimir, la landing, el ingreso) el asistente se va. */
  ngOnDestroy(): void {
    this.asistente.desactivar();
  }

  ngOnInit(): void {
    // Best-effort: si falla (o todavia no hay cuenta) el shell se ve igual, solo sin
    // nombre/logo de marca en el header -- no bloquea la navegacion.
    this.businessAccountService.getMine().subscribe({
      next: (accounts) => {
        if (accounts.length === 0) return;
        this.cuentas.set(accounts);   // BP-88: la elegida viene primera (ver BusinessAccountService.getMine)
        this.razonSocial.set(accounts[0].razonSocial);
        this.logoUrl.set(accounts[0].logoUrl);
        // BP-226: el Encargado no ve la tienda ni sus pedidos (el backend se los cierra): no se vigilan.
        if (accounts[0].rol !== ROL_ENCARGADO) this.avisos.vigilar(accounts[0].businessAccountId);
        this.subscriptionService.getStatus(accounts[0].businessAccountId).subscribe({
          next: (s) => {
            this.planStatus.set(s);
            this.refrescarTareas(true);
            this.refrescarAlertas(true);
            // BP-395: Avanzado y Cadena (con la prueba). El Encargado no. Sin eso ni se pide el pase.
            if (s.hasAsistente && accounts[0].rol !== ROL_ENCARGADO) void this.asistente.activar(accounts[0].businessAccountId);
          },
          error: () => {},
        });
        // BP-226 bloque 7: el globito de las tareas.
        if (accounts[0].rol === ROL_ENCARGADO) this.refrescarTareas(true);
        const sub = this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => { this.refrescarTareas(); this.refrescarAlertas(); });
        const cambio = this.tareas.cambios.subscribe(() => this.refrescarTareas(true));
        const leidas = this.alertas.cambios.subscribe(() => this.refrescarAlertas(true));   // BP-352
        const cada = setInterval(() => { this.refrescarTareas(true); this.refrescarAlertas(true); }, 120000);
        this.destroyRef.onDestroy(() => { sub.unsubscribe(); cambio.unsubscribe(); leidas.unsubscribe(); clearInterval(cada); });
      },
      error: () => {},
    });
  }

  /**
   * BP-131 (16-oct-2026) -- el numerito al lado de "Pedidos": pedidos nuevos de misuper.app y mensajes de
   * clientes sin leer. BP-149: lo mira AvisosService (el mismo que alimenta la campanita), al entrar y cada
   * minuto. Si falla, no se muestra nada.
   */
  private readonly avisos = inject(AvisosService);
  protected readonly pendientes = this.avisos.deLaTienda;

  /** BP-88: empresas del usuario, la elegida primero. El selector aparece solo si hay más de una. */
  protected readonly cuentas = signal<BusinessAccountResponse[]>([]);

  protected cambiarCuenta(businessAccountId: string): void {
    const id = Number(businessAccountId);
    if (!id || id === this.cuentas()[0]?.businessAccountId) return;
    this.asistente.desactivar();   // BP-395: el pase es de la cuenta que se deja
    this.businessAccountService.elegirCuenta(id);
    window.location.reload();
  }

  // 25-ago-2026 -- pedido de Andres: la hamburguesa de arriba hace lo mismo que el caret
  // de abajo. En desktop (mode "side") colapsa/expande a solo-iconos en vez de esconder
  // el menu entero; en mobile (mode "over") sigue abriendo y cerrando el drawer, que es
  // lo unico que tiene sentido en una pantalla chica.
  protected toggleSidenav(): void {
    if (this.isMobile()) {
      this.sidenavOpened.update((opened) => !opened);
      return;
    }
    this.toggleCollapse();
  }
}
