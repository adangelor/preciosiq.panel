import { Routes } from '@angular/router';
import { adminGuard } from './core/admin-guard';
import { authGuard, cambioObligadoGuard } from './core/auth-guard';
import { encargadoGuard } from './core/encargado-guard';
import { guestGuard } from './core/guest-guard';
import { abrirChatOmnivox, cerrarChatOmnivox } from './features/landing/chat-omnivox';

export const routes: Routes = [
  {
    // Raiz del SPA = landing publica de PreciosIQ (antes vivia como vista Razor en
    // Buscaprecios.web). pathMatch: 'full' explicito (16-ago-2026): necesario ahora que
    // existe otra ruta con path: '' mas abajo (el shell de panel-header, ver E1.6) --
    // sin esto la landing podria pisar el matching de las rutas del shell.
    // guestGuard (16-ago-2026, E1.8): si ya hay sesion valida, no tiene sentido mostrar
    // la landing de nuevo -- va directo a /dashboard.
    path: '',
    pathMatch: 'full',
    loadComponent: () => import('./features/landing/landing').then((m) => m.LandingComponent),
    title: 'PreciosIQ — Inteligencia de precios para tu negocio',
    // BP-395 (4-dic-2026): Preciosa, el chat de venta, solo acá: se monta al entrar y se saca al salir (chat-omnivox.ts).
    canActivate: [guestGuard, abrirChatOmnivox],
    canDeactivate: [cerrarChatOmnivox],
  },
  {
    path: 'login',
    loadComponent: () => import('./features/login/login').then((m) => m.LoginComponent),
    title: 'PreciosIQ — Ingresar',
    canActivate: [guestGuard],
  },
  {
    path: 'registrarme',
    loadComponent: () => import('./features/register/register').then((m) => m.RegisterComponent),
    title: 'PreciosIQ — Crear cuenta',
    canActivate: [guestGuard],
  },
  {
    path: 'recuperar-contrasena',
    loadComponent: () =>
      import('./features/forgot-password/forgot-password').then((m) => m.ForgotPasswordComponent),
    title: 'PreciosIQ — Recuperar contraseña',
    canActivate: [guestGuard],
  },
  {
    // Alta de comercio: antes vivia en la raiz ('') cuando la raiz todavia no tenia
    // landing publica. Requiere sesion (StartOtp/VerifyOtp/Google ya te crea el
    // ApplicationUser; esto crea el BusinessAccount sobre ese usuario).
    path: 'alta',
    loadComponent: () =>
      import('./features/business-signup/business-signup').then((m) => m.BusinessSignupComponent),
    title: 'PreciosIQ — Alta de comercio',
    canActivate: [authGuard, cambioObligadoGuard],
  },
  {
    // BP-71 (08-oct-2026) -- el cartel A5 para la vidriera, FUERA del shell (sin menu) para que se
    // imprima limpio. Va antes de la ruta del shell: path '' con children agarraria todo lo demas.
    path: 'mi-tienda/cartel/:branchId',
    loadComponent: () => import('./features/mi-tienda/cartel').then((m) => m.CartelTiendaComponent),
    title: 'PreciosIQ — Cartel de la tienda',
    // BP-365 (28-nov-2026): las rutas de impresión estaban fuera del shell y solo con authGuard, así que no pasaban por el
    // cambio obligado de contraseña ni por el del Encargado. Los carteles de góndola (abajo) NO llevan encargadoGuard: el
    // Encargado los imprime desde /carteles.
    canActivate: [authGuard, cambioObligadoGuard, encargadoGuard],
  },
  {
    // BP-181 (21-oct-2026) -- carteles de góndola para imprimir, FUERA del shell (como el cartel de la tienda).
    path: 'precios/carteles',
    loadComponent: () => import('./features/precios-formacion/carteles').then((m) => m.CartelesGondolaComponent),
    title: 'PreciosIQ — Carteles de góndola',
    canActivate: [authGuard, cambioObligadoGuard],
  },
  {
    // BP-150 (17-oct-2026) -- la hoja para armar un pedido, FUERA del shell (como el cartel) para que se
    // imprima limpia.
    path: 'pedidos/imprimir/:tiendaId/:codigo',
    loadComponent: () => import('./features/pedidos/pedido-imprimir').then((m) => m.PedidoImprimirComponent),
    title: 'PreciosIQ — Pedido para armar',
    canActivate: [authGuard, cambioObligadoGuard, encargadoGuard],
  },
  {
    // BP-180 bloque 3 (22-oct-2026) -- la orden de compra para imprimir o PDF, FUERA del shell (como la hoja del pedido).
    path: 'compras/ordenes/imprimir/:id',
    loadComponent: () => import('./features/gestion/orden-imprimir').then((m) => m.OrdenImprimirComponent),
    title: 'PreciosIQ — Orden de compra',
    canActivate: [authGuard, cambioObligadoGuard, encargadoGuard],
  },
  {
    // E1.6 (16-ago-2026) -- shell con logo/nombre del comercio + nav, envolviendo TODAS
    // las pantallas que ya asumen una cuenta creada (a diferencia de 'alta', que arriba
    // queda afuera del shell a proposito). Patron identico al app-shell de
    // distribucioniq.panel: path: '' + children, sin componente propio en la ruta padre
    // aparte del shell mismo.
    path: '',
    loadComponent: () => import('./layout/panel-header/panel-header').then((m) => m.PanelHeaderComponent),
    canActivate: [authGuard, cambioObligadoGuard],
    // BP-282: tambien al moverse entre pantallas. BP-226: el Encargado de sucursal solo ve Mis tareas (encargadoGuard).
    canActivateChild: [cambioObligadoGuard, encargadoGuard],
    children: [
      {
        path: 'sucursales/nueva',
        loadComponent: () =>
          import('./features/branch-signup/branch-signup').then((m) => m.BranchSignupComponent),
        title: 'PreciosIQ — Agregar sucursal',
      },
      {
        path: 'precios/cargar',
        loadComponent: () =>
          import('./features/price-upsert/price-upsert').then((m) => m.PriceUpsertComponent),
        title: 'PreciosIQ — Cargar precio',
      },
      // BP-164 (18-oct-2026) -- el "Benchmark instantaneo" se unifico con el dashboard: los links viejos van ahi.
      { path: 'benchmark', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'sucursales',
        loadComponent: () =>
          import('./features/branches-list/branches-list').then((m) => m.BranchesListComponent),
        title: 'PreciosIQ — Mis sucursales',
      },
      {
        // BP-71 (08-oct-2026) -- la tienda online de cada sucursal en misuper.app.
        path: 'mi-tienda',
        loadComponent: () => import('./features/mi-tienda/mi-tienda').then((m) => m.MiTiendaComponent),
        title: 'PreciosIQ — Mi tienda online',
      },
      {
        // BP-148 (17-oct-2026) -- los pedidos de todas las tiendas de la cuenta, con su propio item de menu.
        path: 'pedidos',
        loadComponent: () => import('./features/pedidos/pedidos').then((m) => m.PedidosComponent),
        title: 'PreciosIQ — Pedidos',
      },
      // BP-181 (21-oct-2026) -- formación de precios: costo + margen contra la competencia (Avanzado y Cadena).
      {
        path: 'precios/formacion',
        loadComponent: () => import('./features/precios-formacion/formacion').then((m) => m.FormacionPreciosComponent),
        title: 'PreciosIQ — Formación de precios',
      },
      // BP-226 (8-nov-2026) -- tareas con foto para las sucursales (Cadena): la casa central y el encargado.
      {
        path: 'tareas',
        loadComponent: () => import('./features/tareas/tareas').then((m) => m.TareasComponent),
        title: 'PreciosIQ — Tareas a sucursales',
      },
      {
        path: 'tareas/:id',
        loadComponent: () => import('./features/tareas/tarea-detalle').then((m) => m.TareaDetalleComponent),
        title: 'PreciosIQ — Tarea',
      },
      {
        path: 'mis-tareas',
        loadComponent: () => import('./features/mis-tareas/mis-tareas').then((m) => m.MisTareasComponent),
        title: 'PreciosIQ — Mis tareas',
      },
      // BP-219 (8-nov-2026) -- el margen real: del costo a lo que de verdad se cobró (Avanzado y Cadena).
      {
        path: 'precios/margen',
        loadComponent: () => import('./features/precios-margen/margen').then((m) => m.MargenComponent),
        title: 'PreciosIQ — Margen real',
      },
      // BP-221 (8-nov-2026) -- familias de precio: todos los sabores al mismo precio, o atados al guía (Avanzado y Cadena).
      {
        path: 'precios/familias',
        loadComponent: () => import('./features/precios-familias/familias').then((m) => m.FamiliasPrecioComponent),
        title: 'PreciosIQ — Familias de precio',
      },
      {
        // BP-209 (28-oct-2026) -- lo que un mayorista cerca vende más barato que el proveedor (Avanzado y Cadena).
        path: 'precios/mayoristas',
        loadComponent: () =>
          import('./features/precios-mayoristas/mayoristas-mas-baratos').then((m) => m.MayoristasMasBaratosComponent),
        title: 'PreciosIQ — Más barato en un mayorista cerca',
      },
      {
        // BP-403 (9-dic-2026) -- "Lo mismo en tu zona": te ganan en lo mismo, por categoría (GPC) y huecos de surtido.
        path: 'precios/lo-mismo',
        loadComponent: () => import('./features/lo-mismo/lo-mismo').then((m) => m.LoMismoComponent),
        title: 'PreciosIQ — Lo mismo en tu zona',
      },
      {
        path: 'precios/formacion/configuracion',
        loadComponent: () => import('./features/precios-formacion/configuracion').then((m) => m.FormacionConfiguracionComponent),
        title: 'PreciosIQ — Configuración de la formación de precios',
      },
      {
        path: 'precios/carga-masiva',
        loadComponent: () => import('./features/csv-import/csv-import').then((m) => m.CsvImportComponent),
        title: 'PreciosIQ — Carga masiva CSV',
      },
      {
        // E5.5 (16-ago-2026) -- historial de importaciones + deshacer.
        path: 'precios/importaciones',
        loadComponent: () =>
          import('./features/csv-import-history/csv-import-history').then((m) => m.CsvImportHistoryComponent),
        title: 'PreciosIQ — Historial de importaciones',
      },
      {
        // 17-sep-2026 -- administrar los mapeos de columnas de la carga masiva.
        path: 'precios/mapeos',
        loadComponent: () => import('./features/csv-mappings/csv-mappings').then((m) => m.CsvMappingsComponent),
        title: 'PreciosIQ — Mapeos de columnas',
      },
      {
        // E13 (25-ago-2026) -- unidades vendidas por CSV, para el nivel Ganancia del Asesor.
        path: 'ventas/cargar',
        loadComponent: () => import('./features/sales-import/sales-import').then((m) => m.SalesImportComponent),
        title: 'PreciosIQ — Cargar ventas',
      },
      {
        // BP-430 bloque 2 (20-dic-2026) -- ¿BAJÓ DE VERDAD?: en cada evento, qué hicieron las cadenas de cerca con lo que
        // vende la sucursal. Desde Inicial.
        path: 'precios/bajo-de-verdad',
        loadComponent: () => import('./features/bajo-de-verdad/bajo-de-verdad').then((m) => m.BajoDeVerdadComponent),
        title: 'PreciosIQ — ¿Bajó de verdad?',
      },
      {
        path: 'precios/historial',
        loadComponent: () =>
          import('./features/price-history/price-history').then((m) => m.PriceHistoryComponent),
        title: 'PreciosIQ — Historial de precio',
      },
      // 5-nov-2026 -- elegir productos sueltos para sus carteles (la hoja para imprimir sigue siendo precios/carteles).
      {
        path: 'carteles',
        loadComponent: () =>
          import('./features/carteles-elegir/carteles-elegir').then((m) => m.CartelesElegirComponent),
        title: 'PreciosIQ — Carteles de góndola',
      },
      // BP-178 (21-oct-2026) -- Gestión: la ficha de artículo de la cuenta, rubros y proveedores (ERP para cadenas).
      {
        path: 'gestion/articulos',
        loadComponent: () => import('./features/gestion/articulos').then((m) => m.ArticulosComponent),
        title: 'PreciosIQ — Artículos',
      },
      {
        // 'nuevo' = alta; un numero = la ficha de ese articulo.
        path: 'gestion/articulos/:id',
        loadComponent: () => import('./features/gestion/articulo-ficha').then((m) => m.ArticuloFichaComponent),
        title: 'PreciosIQ — Artículo',
      },
      // BP-179 bloque 7 (21-oct-2026) -- Gestión → Stock: listado valorizado e historial, ingreso, recuento, mermas y
      // transferencias (Avanzado y Cadena).
      {
        path: 'gestion/stock',
        loadComponent: () => import('./features/gestion-stock/stock').then((m) => m.StockComponent),
        title: 'PreciosIQ — Stock',
      },
      {
        path: 'gestion/stock/ingreso',
        loadComponent: () => import('./features/gestion-stock/stock-movimiento').then((m) => m.StockMovimientoComponent),
        data: { tipo: 'ingreso' },
        title: 'PreciosIQ — Recepción sin orden',
      },
      {
        path: 'gestion/stock/mermas',
        loadComponent: () => import('./features/gestion-stock/stock-movimiento').then((m) => m.StockMovimientoComponent),
        data: { tipo: 'merma' },
        title: 'PreciosIQ — Mermas',
      },
      {
        path: 'gestion/stock/recuento',
        loadComponent: () => import('./features/gestion-stock/stock-recuento').then((m) => m.StockRecuentoComponent),
        title: 'PreciosIQ — Recuento',
      },
      {
        path: 'gestion/stock/transferencias',
        loadComponent: () => import('./features/gestion-stock/stock-transferencias').then((m) => m.StockTransferenciasComponent),
        title: 'PreciosIQ — Transferencias',
      },
      {
        path: 'gestion/rubros',
        loadComponent: () => import('./features/gestion/rubros').then((m) => m.RubrosComponent),
        title: 'PreciosIQ — Rubros',
      },
      {
        path: 'gestion/proveedores',
        loadComponent: () => import('./features/gestion/proveedores').then((m) => m.ProveedoresComponent),
        title: 'PreciosIQ — Proveedores',
      },
      {
        // BP-180 -- la lista del proveedor: su código, el bulto, el costo y la bonificación de cada artículo.
        path: 'gestion/proveedores/:id',
        loadComponent: () => import('./features/gestion/proveedor-lista').then((m) => m.ProveedorListaComponent),
        title: 'PreciosIQ — Lista del proveedor',
      },
      {
        // BP-180 bloque 3 -- órdenes de compra: el listado, una nueva y una existente.
        path: 'gestion/compras/ordenes',
        loadComponent: () => import('./features/gestion/ordenes').then((m) => m.OrdenesComponent),
        title: 'PreciosIQ — Órdenes de compra',
      },
      {
        path: 'gestion/compras/ordenes/nueva',
        loadComponent: () => import('./features/gestion/orden').then((m) => m.OrdenComponent),
        title: 'PreciosIQ — Orden de compra nueva',
      },
      {
        path: 'gestion/compras/ordenes/:id',
        loadComponent: () => import('./features/gestion/orden').then((m) => m.OrdenComponent),
        title: 'PreciosIQ — Orden de compra',
      },
      {
        // BP-180 bloque 4 -- recepción de mercadería (contra una orden o sin orden) y devolución al proveedor.
        path: 'gestion/compras/recepciones',
        loadComponent: () => import('./features/gestion/recepciones').then((m) => m.RecepcionesComponent),
        title: 'PreciosIQ — Recepciones',
      },
      {
        // ?orden= (contra una orden) o ?tipo=sin_orden|devolucion&sucursal=&proveedor=: crea el borrador y pasa a /:id.
        path: 'gestion/compras/recepciones/nueva',
        loadComponent: () => import('./features/gestion/recepcion').then((m) => m.RecepcionComponent),
        title: 'PreciosIQ — Recepción',
      },
      {
        path: 'gestion/compras/recepciones/:id',
        loadComponent: () => import('./features/gestion/recepcion').then((m) => m.RecepcionComponent),
        title: 'PreciosIQ — Recepción',
      },
      {
        // BP-180 bloque 5 -- facturas y notas de los proveedores.
        path: 'gestion/compras/comprobantes',
        loadComponent: () => import('./features/gestion/comprobantes').then((m) => m.ComprobantesComponent),
        title: 'PreciosIQ — Comprobantes de proveedores',
      },
      {
        // ?proveedor=&recepcion=&tipo= (desde una recepción o una devolución).
        path: 'gestion/compras/comprobantes/nueva',
        loadComponent: () => import('./features/gestion/comprobante').then((m) => m.ComprobanteComponent),
        title: 'PreciosIQ — Cargar comprobante',
      },
      {
        path: 'gestion/compras/comprobantes/:id',
        loadComponent: () => import('./features/gestion/comprobante').then((m) => m.ComprobanteComponent),
        title: 'PreciosIQ — Comprobante',
      },
      {
        // BP-180 bloque 7 -- Libro IVA compras del mes, Excel y archivos para ARCA.
        path: 'gestion/compras/libro-iva',
        loadComponent: () => import('./features/gestion/libro-iva').then((m) => m.LibroIvaComponent),
        title: 'PreciosIQ — Libro IVA compras',
      },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./features/benchmark-dashboard/benchmark-dashboard').then((m) => m.BenchmarkDashboardComponent),
        title: 'PreciosIQ — Dashboard de benchmarking',
      },
      {
        // BP-352 (24-nov-2026) -- alertas de precio sobre los productos testigo (desde Pyme). El Encargado ve las de su sucursal.
        path: 'alertas',
        loadComponent: () => import('./features/alertas/alertas').then((m) => m.AlertasComponent),
        title: 'PreciosIQ — Alertas',
      },
      {
        // BP-78 (13-oct-2026) -- los productos por los que el cliente compara: el Asesor los trata aparte.
        path: 'testigos',
        loadComponent: () => import('./features/key-products/key-products').then((m) => m.KeyProductsComponent),
        title: 'PreciosIQ — Productos testigo',
      },
      {
        // BP-77 (14-oct-2026) -- grupos de sucursales que comparten lista: el Asesor da un informe por zona.
        path: 'zonas',
        loadComponent: () => import('./features/price-zones/price-zones').then((m) => m.PriceZonesComponent),
        title: 'PreciosIQ — Zonas de precio',
      },
      {
        path: 'plan',
        loadComponent: () => import('./features/upgrade-plan/upgrade-plan').then((m) => m.UpgradePlanComponent),
        title: 'PreciosIQ — Tu plan',
      },
      {
        // E-Cuenta (17-ago-2026) -- "Perfil" del menu de cuenta (avatar en el toolbar,
        // ver layout/account-menu). Nombre/apellido + foto; cambiar contraseña vive
        // aparte en la ruta de abajo.
        path: 'perfil',
        loadComponent: () => import('./features/profile/profile').then((m) => m.ProfileComponent),
        title: 'PreciosIQ — Tu perfil',
      },
      {
        // BP-428 bloque 1 (17-dic-2026) -- "Conectá tu IA": claves para que Claude, Claude Code o Cursor consulten
        // buscaprecios.online/mcp en nombre de la cuenta. Solo Cadena; las maneja el administrador.
        path: 'conecta-tu-ia',
        loadComponent: () => import('./features/conecta-tu-ia/conecta-tu-ia').then((m) => m.ConectaTuIaComponent),
        title: 'PreciosIQ — Conectá tu IA',
      },
      {
        path: 'perfil/cambiar-contrasena',
        loadComponent: () =>
          import('./features/change-password/change-password').then((m) => m.ChangePasswordComponent),
        title: 'PreciosIQ — Cambiar contraseña',
      },
      {
        // E-Cuenta (17-ago-2026) -- "Usuarios" del menu lateral: invitar/quitar gente
        // de la cuenta. Mismo backend generico que distribucioniq.panel
        // (AccountUsersEndpoints.cs) -- ver core/account-users.ts.
        path: 'usuarios',
        loadComponent: () => import('./features/account-users/account-users').then((m) => m.AccountUsersComponent),
        title: 'PreciosIQ — Usuarios de la cuenta',
      },
      {
        // E-Cuenta (17-ago-2026) -- "Datos del negocio" del menu lateral: corregir lo
        // cargado en el onboarding (razon social, CUIT, logo, domicilio). NO incluye
        // lat/long -- eso ya vive en /sucursales (E2.3).
        path: 'negocio',
        loadComponent: () =>
          import('./features/business-profile/business-profile').then((m) => m.BusinessProfileComponent),
        title: 'PreciosIQ — Datos del negocio',
      },
      {
        // Aceptar una invitacion -- ruta hija del shell a proposito: quien acepta ya
        // tiene que estar logueado (authGuard del padre se encarga), aunque la cuenta
        // invitada puede ser nueva (recien creada al loguearse con ese mail).
        path: 'invitacion/:token',
        loadComponent: () =>
          import('./features/accept-invitation/accept-invitation').then((m) => m.AcceptInvitationComponent),
        title: 'PreciosIQ — Aceptar invitación',
      },
      {
        // E10.5 (18-ago-2026) -- pantalla de admin (trials de plan) para Andres. El
        // link solo aparece en el menu si isAdmin() (ver panel-header), y adminGuard
        // manda a /dashboard a cualquiera sin el rol "Admins" -- la seguridad real la
        // hace el backend (policy "AdminsOnly" en AdminBusinessAccountEndpoints.cs).
        path: 'admin/cuentas',
        loadComponent: () => import('./features/admin-trials/admin-trials').then((m) => m.AdminTrialsComponent),
        title: 'PreciosIQ — Admin: trials de plan',
        canActivate: [adminGuard],
      },
    ],
  },
];
