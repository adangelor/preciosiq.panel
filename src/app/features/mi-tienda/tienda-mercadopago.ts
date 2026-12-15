import { Component, OnInit, inject, input, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ConexionMercadoPago, TiendaService } from '../../core/tienda';
import { ConfirmarService } from '../../layout/confirmar/confirmar';

/** "2026-12-07T15:00:00Z" -> "7 de diciembre de 2026". */
function fecha(utc: string | null | undefined): string {
  if (!utc) return '';
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(utc) ? utc : `${utc}Z`);
  return d.toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });
}

/**
 * BP-314 (7-dic-2026) -- "Cobrar con Mercado Pago": el comercio conecta SU cuenta de Mercado Pago y, cuando confirma un
 * pedido, el cliente lo paga desde la pagina del pedido. La plata va directo a su cuenta y no cobramos comision. Con
 * el cobro apagado en la plataforma (o sin la aplicacion cargada) la tarjeta no se muestra.
 * Conectar abre Mercado Pago en la misma ventana; la vuelta trae ?mercadopago=conectado (o error y motivo).
 */
@Component({
  selector: 'app-tienda-mercadopago',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (estado(); as e) {
      @if (e.disponible) {
        <section class="mp" [attr.aria-labelledby]="'mp-' + tiendaId()">
          <h3 [id]="'mp-' + tiendaId()"><i class="fa-solid fa-credit-card" aria-hidden="true"></i> Cobrar con Mercado Pago</h3>
          <p class="hint">
            Cuando confirmás un pedido, tu cliente lo paga con Mercado Pago desde el link del pedido: tarjeta, débito o
            dinero en cuenta. La plata va directo a tu cuenta; nosotros no cobramos nada. Lo de Mercado Pago es lo de
            siempre de tu cuenta.
          </p>
          @if (vuelta(); as v) {
            <p [class]="v.ok ? 'mp__ok' : 'form-error'" role="status">{{ v.texto }}</p>
          }
          @if (!e.planLoTiene) {
            <p class="aviso">Disponible desde el plan Inicial. <a routerLink="/plan">Ver planes →</a></p>
          } @else if (e.conectada) {
            <p class="mp__estado">
              <span class="mp__punto" aria-hidden="true"></span>
              Cuenta conectada{{ e.conectadaAtUtc ? ' el ' + fecha(e.conectadaAtUtc) : '' }}.
              @if (e.pruebas) { <span class="mp__pruebas">De prueba</span> }
            </p>
            @if (e.aviso) {
              <p class="aviso">{{ e.aviso }}</p>
            } @else {
              <p class="hint">El permiso dura hasta el {{ fecha(e.venceAtUtc) }} y se renueva solo.</p>
            }
            <div class="mp__botones">
              @if (e.hayQueReconectar) {
                <button type="button" (click)="conectar()" [disabled]="trabajando()">Volver a conectar</button>
              }
              <button type="button" class="boton-secundario boton-peligro" (click)="desconectar()" [disabled]="trabajando()">Desconectar</button>
            </div>
          } @else {
            @if (e.aviso) { <p class="aviso">{{ e.aviso }}</p> }
            <p class="hint">
              Te lleva a Mercado Pago para que autorices a misuper.app a crear los cobros de tus pedidos. Tu cuenta tiene
              que tener la identidad verificada. Nunca vemos tu contraseña.
            </p>
            <button type="button" (click)="conectar()" [disabled]="trabajando()">
              {{ trabajando() ? 'Abriendo Mercado Pago…' : 'Conectar Mercado Pago' }}
            </button>
          }
          @if (error()) { <p class="form-error">{{ error() }}</p> }
        </section>
      }
    }
  `,
  styles: [`
    .mp { margin-top: 1.5rem; }
    .mp__estado { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; margin: .5rem 0; }
    .mp__punto { width: .6rem; height: .6rem; border-radius: 50%; background: var(--success, #2ba36b); }
    .mp__pruebas { font-size: .75rem; padding: .1rem .45rem; border-radius: 999px; background: var(--warning-bg, #fff4e0); color: var(--warning, #a15c00); }
    .mp__ok { color: var(--success, #2ba36b); font-weight: 600; }
    .mp__botones { display: flex; gap: .5rem; flex-wrap: wrap; margin-top: .5rem; }
  `],
})
export class TiendaMercadoPagoComponent implements OnInit {
  private readonly confirmar = inject(ConfirmarService);
  private readonly tienda = inject(TiendaService);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  readonly tiendaId = input.required<number>();

  protected readonly estado = signal<ConexionMercadoPago | null>(null);
  protected readonly trabajando = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly vuelta = signal<{ ok: boolean; texto: string } | null>(null);
  protected readonly fecha = fecha;

  ngOnInit(): void {
    const q = this.route.snapshot.queryParamMap;
    const mp = q.get('mercadopago');
    if (mp === 'conectado') this.vuelta.set({ ok: true, texto: '¡Listo! Tu cuenta de Mercado Pago quedó conectada.' });
    else if (mp === 'error') this.vuelta.set({ ok: false, texto: q.get('motivo') || 'No se pudo conectar Mercado Pago.' });
    if (mp) {
      // Se saca de la direccion para que recargar no repita el aviso.
      this.router.navigate([], { relativeTo: this.route, queryParams: { mercadopago: null, motivo: null }, queryParamsHandling: 'merge', replaceUrl: true });
    }
    this.cargar();
  }

  private cargar(): void {
    this.tienda.mercadoPago(this.tiendaId()).subscribe({
      next: (e) => this.estado.set(e),
      error: () => this.estado.set(null),   // backend anterior o sin el script: la tarjeta no aparece
    });
  }

  protected conectar(): void {
    this.trabajando.set(true);
    this.error.set(null);
    this.tienda.conectarMercadoPago(this.tiendaId()).subscribe({
      next: (r) => this.ir(r.url),
      error: (err) => {
        this.trabajando.set(false);
        this.error.set(err?.error?.error ?? 'No se pudo abrir Mercado Pago. Probá de nuevo en un rato.');
      },
    });
  }

  /** Mercado Pago se abre en la misma ventana y vuelve a Mi tienda. */
  protected ir(url: string): void {
    window.location.assign(url);
  }

  protected async desconectar(): Promise<void> {
    if (!(await this.confirmar.pedir({
      titulo: '¿Desconectar Mercado Pago?',
      detalle: 'Tus clientes no van a poder pagar los pedidos con Mercado Pago hasta que la vuelvas a conectar. Los pagos que ya entraron no cambian.',
      textoAccion: 'Desconectar',
      tono: 'danger',
    }))) return;
    this.trabajando.set(true);
    this.tienda.desconectarMercadoPago(this.tiendaId()).subscribe({
      next: () => { this.trabajando.set(false); this.vuelta.set(null); this.cargar(); },
      error: () => { this.trabajando.set(false); this.error.set('No se pudo desconectar. Probá de nuevo.'); },
    });
  }
}
