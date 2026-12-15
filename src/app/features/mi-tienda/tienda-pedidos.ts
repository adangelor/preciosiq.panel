import { Component, computed, effect, inject, input, OnDestroy, OnInit, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AvisosService } from '../../core/avisos';
import { EstadoCobro, EstadoPedido, PedidoTienda, TiendaService, detalleEnvio } from '../../core/tienda';
import { PedidoChatComponent } from './pedido-chat';
import { ConfirmarService } from '../../layout/confirmar/confirmar';

const enteros = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const unidades = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
const pesos = (n: number) => '$' + enteros.format(n);

/** "2026-10-16T13:10:05" (UTC sin Z) -> "16 oct, 10:10". */
function cuando(utc: string): string {
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? utc : `${utc}Z`);
  return d.toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

const ETIQUETA: Record<EstadoPedido, string> = {
  nuevo: 'Nuevo',
  visto: 'Visto',
  confirmado: 'Confirmado',
  preparado: 'Listo',
  entregado: 'Entregado',
  cancelado: 'Cancelado',
};

// BP-314 -- el cobro con Mercado Pago del pedido.
const COBRO: Record<EstadoCobro, string> = {
  esperando: 'Esperando el pago',
  pagado: 'Pagado',
  rechazado: 'Pago rechazado',
  vencido: 'Link vencido',
  devuelto: 'Devuelto',
};

const MEDIO: Record<string, string> = {
  credit_card: 'tarjeta de crédito',
  debit_card: 'tarjeta de débito',
  account_money: 'dinero en cuenta',
  prepaid_card: 'tarjeta prepaga',
  ticket: 'efectivo',
};

/**
 * BP-130 (16-oct-2026) -- los pedidos que entraron por misuper.app, guardados con su codigo. Al abrir uno
 * se marca "visto" (la persona lo ve en su link); despues, "Listo", "Entregado" o "Cancelar". Sin datos
 * de quien pidio: el nombre y la direccion vienen en su WhatsApp, buscando el codigo.
 * BP-167 (19-oct-2026) -- una tienda por cuenta: cada pedido dice de que sucursal es, y `sucursal` filtra (?sucursal=).
 */
@Component({
  selector: 'app-tienda-pedidos',
  standalone: true,
  imports: [PedidoChatComponent, RouterLink],
  template: `
    <section class="ped" [attr.aria-labelledby]="'ped-titulo-' + tiendaId()">
      <h3 class="ped__titulo" [id]="'ped-titulo-' + tiendaId()">
        Pedidos de tu tienda
        @if (nuevos() > 0) { <span class="ped__nuevos">{{ nuevos() }} {{ nuevos() === 1 ? 'nuevo' : 'nuevos' }}</span> }
      </h3>
      @if (error()) {
        <p class="hint">No pudimos cargar los pedidos. Probá de nuevo en un rato.</p>
      } @else if (pedidos(); as lista) {
        @if (lista.length === 0) {
          <p class="hint">
            @if (sucursal()) {
              Todavía no entró ningún pedido para esta sucursal en los últimos 30 días.
            } @else {
              Todavía no entró ningún pedido en los últimos 30 días. Cuando alguien toque "Pedir por WhatsApp" en tu
              tienda, te llega el WhatsApp con el código y el pedido aparece acá.
            }
          </p>
        } @else {
          <p class="hint">
            Los últimos 30 días. El código es el mismo que viene en el WhatsApp del cliente: ahí están su nombre y,
            si es para enviar, la dirección.
          </p>
          <ul class="ped__lista">
            @for (p of lista; track p.codigo) {
              <li class="ped__item" [class.ped__item--nuevo]="p.estado === 'nuevo'">
                <button type="button" class="ped__fila" (click)="abrir(p)" [attr.aria-expanded]="abierto() === p.codigo">
                  <span class="ped__id">
                    <span class="ped__codigo">{{ p.codigo }}</span>
                    @if (p.envioFueraDelRadio) {
                      <!-- BP-193: el cliente midio su ubicacion y quedo mas lejos que el radio. Lo arreglan por WhatsApp. -->
                      <span class="ped__fuera" title="El cliente está más lejos que tu radio de envío">Fuera de la zona</span>
                    }
                  </span>
                  <span class="ped__cuando">
                    {{ cuando(p.creadoAtUtc) }}
                    @if (mostrarSucursal() && p.sucursalNombre) { · <span class="ped__sucursal">{{ p.sucursalNombre }}</span> }
                    @if (p.clienteNombre) { · {{ p.clienteNombre }} }
                    @if (p.mensajesSinLeer) { <span class="ped__sinleer" [attr.aria-label]="p.mensajesSinLeer + ' mensajes sin leer'">{{ p.mensajesSinLeer }}</span> }
                  </span>
                  <span class="ped__entrega">{{ p.entrega === 'retiro' ? 'Retira' : 'Envío' }}</span>
                  <span class="ped__total">{{ pesos(p.totalConfirmado ?? p.total) }}</span>
                  <span class="ped__estado" [attr.data-estado]="p.estado">
                    {{ etiqueta[p.estado] }}
                    @if (p.cobro) { <span class="ped__cobro" [attr.data-cobro]="p.cobro.estado">{{ cobroEtiqueta[p.cobro.estado] }}</span> }
                  </span>
                </button>
                @if (abierto() === p.codigo) {
                  <div class="ped__detalle">
                    @if (mostrarSucursal() && p.sucursalNombre) {
                      <!-- BP-167: tambien aca, porque en el celular la linea de la fecha no se ve. -->
                      <p class="hint">Pedido para la sucursal <strong>{{ p.sucursalNombre }}</strong>.</p>
                    }
                    @if (detalleEnvio(p); as envio) {
                      <p class="hint ped__envio">
                        {{ envio }}
                        @if (p.envioFueraDelRadio) { · <strong class="ped__fuera-texto">fuera de tu zona de envío</strong>: coordinalo con el cliente. }
                      </p>
                    }
                    <table class="ped__tabla">
                      <thead><tr><th>Producto</th><th class="num">Cant.</th><th class="num">Total</th></tr></thead>
                      <tbody>
                        @for (r of p.productos; track r.ean) {
                          <tr [class.ped__sacado]="r.cantidadConfirmada === 0">
                            <td>
                              {{ r.descripcion }}
                              <small>{{ r.presentacion ? r.presentacion + ' · ' : '' }}{{ pesos(r.precioLista) }} c/u · {{ r.ean }}</small>
                              @if ((r.cantidadConfirmada != null ? r.promoTextoConfirmado : r.promoTexto); as promo) { <small class="ped__promo">{{ promo }}</small> }
                            </td>
                            <td class="num">
                              @if (confirmando() === p.codigo) {
                                <!-- BP-314: al confirmar, solo se puede bajar (o poner 0 = no lo tengo). -->
                                <input class="ped__cant" type="number" min="0" [max]="r.cantidad" [step]="r.cantidad % 1 === 0 ? 1 : 0.001"
                                       [value]="cantidades()[r.ean] ?? r.cantidad" [attr.aria-label]="'Cantidad de ' + r.descripcion"
                                       (input)="cambiarCantidad(r.ean, $any($event.target).value, r.cantidad)" />
                              } @else if (r.cantidadConfirmada != null && r.cantidadConfirmada !== r.cantidad) {
                                <s>{{ cant(r.cantidad) }}</s> {{ cant(r.cantidadConfirmada) }}
                              } @else {
                                {{ cant(r.cantidad) }}
                              }
                            </td>
                            <td class="num">{{ pesos(r.totalConfirmado ?? r.total) }}</td>
                          </tr>
                        }
                      </tbody>
                      <tfoot>
                        @if (p.entrega === 'envio' && (p.costoEnvioConfirmado ?? p.costoEnvio)) {
                          <tr><td colspan="2">Envío</td><td class="num">{{ pesos((p.costoEnvioConfirmado ?? p.costoEnvio)!) }}</td></tr>
                        }
                        <tr>
                          <td colspan="2">{{ p.totalConfirmado != null ? 'Total confirmado' : 'Total estimado' }}</td>
                          <td class="num">{{ pesos(totalDe(p)) }}</td>
                        </tr>
                      </tfoot>
                    </table>
                    @if (confirmando() === p.codigo) {
                      <p class="hint">
                        Bajá la cantidad (o poné 0) de lo que no tengas. El total se recalcula con tus promos.
                        @if (mpListo()) { Al confirmar, se genera el link para que tu cliente lo pague con Mercado Pago. }
                      </p>
                      <div class="ped__acciones">
                        <button type="button" (click)="confirmar(p)" [disabled]="guardando()">
                          {{ guardando() ? 'Confirmando…' : mpListo() ? 'Confirmar y generar el link de pago' : 'Confirmar el pedido' }}
                        </button>
                        <button type="button" class="boton-secundario" (click)="confirmando.set(null)" [disabled]="guardando()">Volver</button>
                      </div>
                    }
                    @if (p.cobro; as c) {
                      <!-- BP-314: el cobro con Mercado Pago. -->
                      <div class="ped__pago" [attr.data-cobro]="c.estado">
                        <p>
                          <strong>{{ cobroEtiqueta[c.estado] }}</strong> · {{ pesos(c.monto) }}
                          @if (c.estado === 'pagado' && c.pagadoAtUtc) { · {{ cuando(c.pagadoAtUtc) }}{{ medio(c) }} }
                          @if (c.estado === 'esperando' && c.venceAtUtc) { · el link vence el {{ cuando(c.venceAtUtc) }} }
                          @if (c.estado === 'devuelto') { · se le devolvió al cliente por Mercado Pago }
                        </p>
                        <div class="ped__acciones">
                          @if (c.link) {
                            <button type="button" class="boton-secundario" (click)="copiarMensaje(p)">Copiar mensaje con el link</button>
                          }
                          @if ((c.estado === 'vencido' || c.estado === 'rechazado') && (p.estado === 'confirmado' || p.estado === 'preparado') && mpListo()) {
                            <button type="button" class="boton-secundario" (click)="otroLink(p)" [disabled]="guardando()">Generar otro link</button>
                          }
                          @if (c.estado === 'esperando' || c.estado === 'rechazado') {
                            <button type="button" class="boton-secundario" (click)="reconsultar(p)" [disabled]="guardando()">Actualizar</button>
                          }
                        </div>
                      </div>
                    }
                    @if (cobroError()?.codigo === p.codigo) { <p class="form-error">{{ cobroError()!.texto }}</p> }
                    @if (p.tieneChat) {
                      <app-pedido-chat [tiendaId]="tiendaId()" [codigo]="p.codigo" (marcadoListo)="marcarLocal(p.codigo, 'preparado')" />
                    } @else {
                      <p class="hint">El cliente mandó este pedido al WhatsApp de tu almacén: contestale desde ahí.</p>
                    }
                    <div class="ped__acciones">
                      @if (puedeConfirmar(p)) {
                        <!-- BP-314: confirmar lo que hay (y cobrarlo con Mercado Pago si la tienda lo tiene). Con el cobro
                             apagado en la plataforma, los pedidos siguen como antes. Uno ya listo y sin cobro se cobra igual. -->
                        <button type="button" (click)="empezarConfirmar(p)" [disabled]="guardando()">
                          {{ p.estado === 'preparado' ? 'Cobrar con Mercado Pago' : 'Confirmar pedido' }}
                        </button>
                      }
                      @if (p.estado !== 'preparado' && p.estado !== 'entregado' && p.estado !== 'cancelado') {
                        <!-- BP-151: con el WhatsApp central, el aviso le sale solo; si no, se abre WhatsApp con el mensaje escrito.
                             BP-314: si se puede cobrar con Mercado Pago, lo principal es confirmar; "Está listo" queda al costado. -->
                        <button type="button" [class.boton-secundario]="mpListo() && puedeConfirmar(p)" (click)="listo(p)" [disabled]="guardando()">Está listo</button>
                      }
                      @if (p.estado !== 'entregado' && p.estado !== 'cancelado') {
                        <button type="button" class="boton-secundario" (click)="marcar(p, 'entregado')" [disabled]="guardando()">Entregado</button>
                      }
                      <!-- BP-150: la hoja para armar el pedido (se imprime o se guarda como PDF). -->
                      <a class="boton-secundario" [routerLink]="['/pedidos/imprimir', tiendaId(), p.codigo]" target="_blank">Imprimir</a>
                      @if (p.estado === 'preparado' && !p.tieneChat) {
                        <a class="boton-secundario" [href]="whatsappListo(p)" target="_blank" rel="noopener">Avisarle por WhatsApp</a>
                      }
                      <a class="boton-secundario" [href]="link(p.codigo)" target="_blank" rel="noopener">Ver como el cliente ↗</a>
                      @if (p.estado !== 'entregado' && p.estado !== 'cancelado') {
                        @if (p.cobro?.estado === 'pagado') {
                          <button type="button" class="boton-secundario boton-peligro" (click)="cancelarYDevolver(p)" [disabled]="guardando()">Cancelar y devolver</button>
                        } @else {
                          <button type="button" class="boton-secundario boton-peligro" (click)="marcar(p, 'cancelado')" [disabled]="guardando()">Cancelar</button>
                        }
                      }
                    </div>
                    @if (avisoListo()?.codigo === p.codigo) { <p class="hint ped__avisado">{{ avisoListo()!.texto }}</p> }
                  </div>
                }
              </li>
            }
          </ul>
        }
      } @else {
        <p class="hint">Cargando pedidos…</p>
      }
    </section>
  `,
  styleUrl: './tienda-pedidos.scss',
})
export class TiendaPedidosComponent implements OnInit, OnDestroy {
  private readonly preguntar = inject(ConfirmarService);   // "confirmar" ya es confirmar el pedido
  private readonly tienda = inject(TiendaService);

  readonly tiendaId = input.required<number>();
  readonly slug = input.required<string>();
  /** BP-151: el nombre de la tienda, para el mensaje de "tu pedido esta listo". */
  readonly nombre = input<string>('');
  /** BP-167: solo los pedidos de esta sucursal (null = todos). */
  readonly sucursal = input<string | null>(null);
  /** BP-167: con varias sucursales en la tienda, cada pedido dice de cual es. */
  readonly mostrarSucursal = input(false);

  protected readonly pedidos = signal<PedidoTienda[] | null>(null);
  protected readonly error = signal(false);
  protected readonly abierto = signal<string | null>(null);
  protected readonly guardando = signal(false);
  protected readonly avisoListo = signal<{ codigo: string; texto: string } | null>(null);
  private readonly avisos = inject(AvisosService);
  protected readonly nuevos = computed(() => (this.pedidos() ?? []).filter((p) => p.estado === 'nuevo').length);

  // BP-314 -- confirmar y cobrar con Mercado Pago.
  /** El cobro esta prendido en la plataforma (se ofrece "Confirmar pedido"). */
  protected readonly mpDisponible = signal(false);
  /** Y ademas esta tienda tiene la cuenta conectada y vigente: confirmar genera el link. */
  protected readonly mpListo = signal(false);
  protected readonly confirmando = signal<string | null>(null);
  protected readonly cantidades = signal<Record<string, number>>({});
  protected readonly cobroError = signal<{ codigo: string; texto: string } | null>(null);
  protected readonly cobroEtiqueta = COBRO;

  protected readonly etiqueta = ETIQUETA;
  protected readonly pesos = pesos;
  protected readonly detalleEnvio = detalleEnvio;
  protected readonly cuando = cuando;
  protected readonly cant = (n: number) => unidades.format(n);

  private intervalo?: ReturnType<typeof setInterval>;

  constructor() {
    // BP-167: al cambiar el filtro de sucursal, la lista se vuelve a pedir (y se ve "Cargando…" mientras tanto).
    effect(() => {
      this.tiendaId();
      this.sucursal();
      untracked(() => {
        this.pedidos.set(null);
        this.abierto.set(null);
        this.cargar();
      });
    });
  }

  ngOnInit(): void {
    // BP-131: pedidos y mensajes nuevos sin recargar la pagina.
    this.intervalo = setInterval(() => this.cargar(), 60_000);
    // BP-314: si el cobro con Mercado Pago esta prendido y la tienda conectada. Un backend anterior da error: nada cambia.
    this.tienda.mercadoPago(this.tiendaId()).subscribe({
      next: (e) => {
        this.mpDisponible.set(e.disponible);
        this.mpListo.set(e.disponible && e.planLoTiene && e.conectada && !e.hayQueReconectar);
      },
      error: () => { this.mpDisponible.set(false); this.mpListo.set(false); },
    });
  }

  ngOnDestroy(): void {
    if (this.intervalo) clearInterval(this.intervalo);
  }

  private cargar(): void {
    const sucursal = this.sucursal();
    this.tienda.pedidos(this.tiendaId(), 30, sucursal).subscribe({
      // Si mientras tanto cambio el filtro, esta respuesta ya no va.
      next: (lista) => { if (sucursal === this.sucursal()) { this.pedidos.set(lista); this.error.set(false); } },
      error: () => { if (!this.pedidos()) this.error.set(true); },
    });
  }

  /** Cambia el estado en la lista sin volver a pedirla (lo que el servidor ya hizo). */
  protected marcarLocal(codigo: string, estado: EstadoPedido): void {
    this.pedidos.update((lista) => (lista ?? []).map((x) => (x.codigo === codigo ? { ...x, estado } : x)));
  }

  protected link(codigo: string): string {
    return this.tienda.urlPedido(this.slug(), codigo);
  }

  /** Abrir un pedido lo marca "visto" (si era nuevo): quien pidio lo ve en su link. */
  protected abrir(p: PedidoTienda): void {
    this.abierto.set(this.abierto() === p.codigo ? null : p.codigo);
    // El chat se marca leido al abrirse (lo hace el servidor al traerlo).
    if (this.abierto() === p.codigo && p.mensajesSinLeer)
      this.pedidos.update((lista) => (lista ?? []).map((x) => (x.codigo === p.codigo ? { ...x, mensajesSinLeer: 0 } : x)));
    if (this.abierto() === p.codigo && p.estado === 'nuevo') this.marcar(p, 'visto');
    // BP-149: la campanita y el numerito del menu bajan al toque (el servidor ya lo marco visto o leido).
    if (this.abierto() === p.codigo && (p.estado === 'nuevo' || p.mensajesSinLeer)) setTimeout(() => this.avisos.refrescar(), 1500);
  }

  /**
   * BP-151 -- "Esta listo". Si el cliente escribio por el WhatsApp central (hay chat), le sale la plantilla
   * aprobada "tu pedido esta listo" (y queda preparado). Si mando el pedido al WhatsApp del almacen, no
   * tenemos su numero: se abre WhatsApp con el mensaje escrito y el almacenero elige el chat. La ventana se
   * abre en el mismo toque (despues de esperar al servidor, el navegador la bloquearia).
   */
  protected listo(p: PedidoTienda): void {
    if (p.tieneChat) {
      this.guardando.set(true);
      this.tienda.avisarListo(this.tiendaId(), p.codigo).subscribe({
        next: () => {
          this.marcarLocal(p.codigo, 'preparado');
          this.guardando.set(false);
          this.avisoListo.set({ codigo: p.codigo, texto: 'Listo. Le avisamos por WhatsApp que puede pasar a buscarlo.' });
        },
        error: () => {
          // Sin el aviso (OmniVox caido, plantilla sin aprobar...) igual queda listo: lo ve en su link.
          this.marcar(p, 'preparado');
          this.avisoListo.set({ codigo: p.codigo, texto: 'Quedó listo, pero no pudimos mandarle el WhatsApp. Escribile desde el chat.' });
        },
      });
      return;
    }
    window.open(this.whatsappListo(p), '_blank', 'noopener');
    this.marcar(p, 'preparado');
    this.avisoListo.set({ codigo: p.codigo, texto: 'Se abrió WhatsApp con el aviso escrito: elegí el chat del cliente y mandalo.' });
  }

  /** wa.me sin numero: WhatsApp abre con el texto y el almacenero elige a quien. */
  protected whatsappListo(p: PedidoTienda): string {
    const de = this.nombre() ? ` de ${this.nombre()}` : '';
    const texto =
      `¡Hola! Tu pedido ${p.codigo}${de} ya está listo. ` +
      (p.entrega === 'retiro' ? 'Podés pasar a buscarlo cuando quieras.' : 'En un rato sale para tu casa.') +
      ` Lo ves acá: ${this.link(p.codigo)}`;
    return `https://wa.me/?text=${encodeURIComponent(texto)}`;
  }

  protected marcar(p: PedidoTienda, estado: Exclude<EstadoPedido, 'nuevo' | 'confirmado'>): void {
    this.guardando.set(true);
    this.cobroError.set(null);
    this.tienda.cambiarEstadoPedido(this.tiendaId(), p.codigo, estado).subscribe({
      next: (r) => {
        this.pedidos.update((lista) => (lista ?? []).map((x) => (x.codigo === p.codigo ? { ...x, estado: r.estado } : x)));
        this.guardando.set(false);
        // BP-314: cancelar corta el link de pago en el servidor; se vuelve a pedir la lista para verlo.
        if (estado === 'cancelado' && p.cobro) this.cargar();
      },
      error: (err) => {
        this.guardando.set(false);
        // BP-314: un pedido que ya se pago se cancela con "Cancelar y devolver".
        if (err?.status === 409) {
          this.cobroError.set({ codigo: p.codigo, texto: err?.error?.error ?? 'Este pedido ya está pagado.' });
          this.cargar();
        }
      },
    });
  }

  // ------------------------------------------------------------------ BP-314: confirmar y cobrar
  protected totalDe(p: PedidoTienda): number {
    const envio = p.entrega === 'envio' ? (p.costoEnvioConfirmado ?? p.costoEnvio ?? 0) : 0;
    return (p.totalConfirmado ?? p.total) + envio;
  }

  protected medio(c: { medio: string | null; cuotas: number | null }): string {
    const m = c.medio ? MEDIO[c.medio] ?? c.medio : null;
    if (!m) return '';
    return ` con ${m}${c.cuotas && c.cuotas > 1 ? ` en ${c.cuotas} cuotas` : ''}`;
  }

  /** BP-314: se puede confirmar (y cobrar) uno nuevo o visto; y uno ya listo sin cobro, si la tienda cobra con Mercado Pago (8-dic). */
  protected puedeConfirmar(p: PedidoTienda): boolean {
    if (!this.mpDisponible() || this.confirmando() === p.codigo) return false;
    if (p.estado === 'nuevo' || p.estado === 'visto') return true;
    return p.estado === 'preparado' && this.mpListo() && !p.cobro;
  }

  protected empezarConfirmar(p: PedidoTienda): void {
    this.cobroError.set(null);
    this.cantidades.set(Object.fromEntries(p.productos.map((r) => [r.ean, r.cantidad])));
    this.confirmando.set(p.codigo);
  }

  /** Solo se puede bajar: lo que se escriba arriba de lo pedido queda en lo pedido (y abajo de 0, en 0). */
  protected cambiarCantidad(ean: string, valor: string, maximo: number): void {
    const n = Number(String(valor).replace(',', '.'));
    const cant = Number.isFinite(n) ? Math.min(Math.max(n, 0), maximo) : maximo;
    this.cantidades.update((c) => ({ ...c, [ean]: cant }));
  }

  protected confirmar(p: PedidoTienda): void {
    const cantidades = this.cantidades();
    const renglones = p.productos.map((r) => ({ ean: r.ean, cantidad: cantidades[r.ean] ?? r.cantidad }));
    this.guardando.set(true);
    this.cobroError.set(null);
    this.tienda.confirmarPedido(this.tiendaId(), p.codigo, renglones, this.mpListo()).subscribe({
      next: (r) => {
        this.guardando.set(false);
        this.confirmando.set(null);
        if (r.cobroError) this.cobroError.set({ codigo: p.codigo, texto: r.cobroError });
        this.cargar();
      },
      error: (err) => {
        this.guardando.set(false);
        this.cobroError.set({ codigo: p.codigo, texto: err?.error?.error ?? 'No se pudo confirmar el pedido. Probá de nuevo.' });
      },
    });
  }

  protected otroLink(p: PedidoTienda): void {
    this.guardando.set(true);
    this.cobroError.set(null);
    this.tienda.nuevoLinkDePago(this.tiendaId(), p.codigo).subscribe({
      next: () => { this.guardando.set(false); this.cargar(); },
      error: (err) => {
        this.guardando.set(false);
        this.cobroError.set({ codigo: p.codigo, texto: err?.error?.error ?? err?.error?.title ?? 'Mercado Pago no generó el link. Probá de nuevo en un rato.' });
      },
    });
  }

  protected reconsultar(p: PedidoTienda): void {
    this.guardando.set(true);
    this.tienda.reconsultarCobro(this.tiendaId(), p.codigo).subscribe({
      next: () => { this.guardando.set(false); this.cargar(); },
      error: () => this.guardando.set(false),
    });
  }

  protected async cancelarYDevolver(p: PedidoTienda): Promise<void> {
    const monto = p.cobro ? pesos(p.cobro.monto) : '';
    if (!(await this.preguntar.pedir({
      titulo: `¿Cancelar el pedido ${p.codigo}?`,
      detalle: `Se le devuelven ${monto} al cliente por Mercado Pago, desde tu cuenta.`,
      advertencia: 'No se puede deshacer.',
      textoAccion: 'Cancelar y devolver',
      tono: 'danger',
    }))) return;
    this.guardando.set(true);
    this.cobroError.set(null);
    this.tienda.cancelarYDevolver(this.tiendaId(), p.codigo).subscribe({
      next: () => { this.guardando.set(false); this.cargar(); },
      error: (err) => {
        this.guardando.set(false);
        this.cobroError.set({ codigo: p.codigo, texto: err?.error?.error ?? 'No se pudo devolver el pago. El pedido sigue sin cancelar.' });
      },
    });
  }

  /** El mensaje para pegar en el WhatsApp con el cliente: la pagina del pedido tiene el boton para pagar. */
  protected mensajeDePago(p: PedidoTienda): string {
    const de = this.nombre() ? ` de ${this.nombre()}` : '';
    const total = p.cobro ? pesos(p.cobro.monto) : pesos(this.totalDe(p));
    return `¡Hola! Confirmamos tu pedido ${p.codigo}${de}. Total: ${total}. Lo pagás con Mercado Pago acá: ${this.link(p.codigo)}`;
  }

  protected copiarMensaje(p: PedidoTienda): void {
    const texto = this.mensajeDePago(p);
    navigator.clipboard?.writeText(texto).then(
      () => this.avisoListo.set({ codigo: p.codigo, texto: 'Mensaje copiado: pegalo en el chat de WhatsApp con tu cliente.' }),
      () => this.avisoListo.set({ codigo: p.codigo, texto }),
    ) ?? this.avisoListo.set({ codigo: p.codigo, texto });
  }
}
