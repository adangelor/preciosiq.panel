import { Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { AccionesDelAsistenteService, TarjetaDeAccion, enDonde } from '../../core/acciones-asistente';
import { pesos } from '../../core/formacion-form';

// BP-395 bloque 4 (6-dic-2026) -- la tarjeta de lo que propuso el asistente. Lo que muestra sale de la API con el EAN (nombre,
// precio de hoy, zona, familia), no del texto del modelo. Nada se hace sin el clic en el botón de la tarjeta.
@Component({
  selector: 'app-acciones-asistente',
  imports: [MatIconModule],
  template: `
    @for (t of acciones.tarjetas(); track t.accion.id) {
      <section class="acc" role="dialog" [attr.aria-label]="titulo(t)">
        <header class="acc__titulo">
          <mat-icon aria-hidden="true">{{ icono(t) }}</mat-icon>
          {{ titulo(t) }}
          <span class="acc__de">propuesto por el asistente</span>
        </header>
        @switch (t.estado) {
          @case ('armando') {
            <p class="acc__texto">Trayendo los datos de tu cuenta…</p>
          }
          @case ('error') {
            <p class="acc__texto acc__texto--error">{{ t.motivo }}</p>
            <div class="acc__botones">
              <button type="button" class="btn btn--ghost" (click)="acciones.descartar(t)">Cerrar</button>
            </div>
          }
          @case ('hecha') {
            <p class="acc__texto acc__texto--ok">{{ t.hecho }}</p>
            <div class="acc__botones">
              @if (t.tipo === 'precio') {
                <button type="button" class="btn btn--ghost" (click)="acciones.abrirCartelDelCambio(t)">Imprimir el cartel</button>
                <button type="button" class="btn btn--ghost" (click)="acciones.tareaDelCambio(t)">Tarea de colgarlo</button>
              }
              <button type="button" class="btn btn--ghost" (click)="acciones.descartar(t)">Cerrar</button>
            </div>
          }
          @default {
            @switch (t.tipo) {
              @case ('precio') {
                @if (t.datos?.productos?.[0]; as p) {
                  <dl class="acc__datos">
                    <dt>Producto</dt><dd>{{ p.producto }}@if (p.marca) { <span class="acc__marca"> · {{ p.marca }}</span> }</dd>
                    @if (p.sucursales.length === 1) {
                      <dt>Sucursal</dt><dd>{{ p.sucursales[0].sucursal }}</dd>
                      <dt>Hoy</dt><dd>{{ pesos(p.sucursales[0].precio) }}</dd>
                    } @else {
                      <dt>Sucursales</dt><dd>las {{ p.sucursales.length }} que lo tienen</dd>
                      <dt>Hoy</dt><dd>{{ rango(t) }}</dd>
                    }
                    <dt>Nuevo</dt><dd class="acc__nuevo">{{ pesos(t.nuevo) }}</dd>
                    @if (t.datos?.zona; as z) {
                      <dt>La zona</dt><dd>{{ pesos(z.precio) }} <span class="acc__marca">({{ z.cadenas }} {{ z.cadenas === 1 ? 'cadena' : 'cadenas' }} a {{ z.radio.toLocaleString('es-AR') }} m)</span></dd>
                    } @else if (t.datos?.zonaMotivo) {
                      <dt>La zona</dt><dd class="acc__marca">{{ t.datos?.zonaMotivo }}</dd>
                    }
                  </dl>
                  @if (t.datos?.familia; as f) {
                    <p class="acc__texto acc__texto--aviso">
                      Es guía de la familia{{ f.nombre ? ' ' + f.nombre : '' }}: con él se mueven {{ f.seguidores }}
                      {{ f.seguidores === 1 ? 'producto' : 'productos' }}.
                    </p>
                  }
                  @if (t.aviso) { <p class="acc__texto acc__texto--aviso">{{ t.aviso }}</p> }
                }
              }
              @case ('carteles') {
                <dl class="acc__datos">
                  <dt>Productos</dt><dd>{{ nombres(t) }}</dd>
                  @if (t.datos!.sucursales.length === 1) { <dt>Sucursal</dt><dd>{{ t.datos!.sucursales[0].nombre }}</dd> }
                </dl>
                @if (t.datos!.noEstan.length > 0) {
                  <p class="acc__texto acc__texto--aviso">{{ t.datos!.noEstan.length }} {{ t.datos!.noEstan.length === 1 ? 'código no está en tu lista: no sale' : 'códigos no están en tu lista: no salen' }}.</p>
                }
              }
              @case ('testigo') {
                <dl class="acc__datos">
                  <dt>Producto</dt><dd>{{ t.datos!.productos[0].producto }}</dd>
                  @if (t.testigos; as k) { <dt>Testigos hoy</dt><dd>{{ k.confirmados }} de {{ k.maximo }}</dd> }
                </dl>
              }
              @case ('asesor') {
                <p class="acc__cita">“{{ t.texto }}”</p>
                <p class="acc__nota">El Asesor lo tiene en cuenta en los próximos informes. Lo ves y lo sacás en el Dashboard.</p>
              }
            }
            <div class="acc__botones">
              <button type="button" class="btn" [disabled]="t.estado === 'haciendo'" (click)="acciones.confirmar(t)">
                {{ t.estado === 'haciendo' ? 'Guardando…' : boton(t) }}
              </button>
              @if (t.estado === 'lista') {
                <button type="button" class="btn btn--ghost" (click)="acciones.descartar(t)">Cancelar</button>
              }
            </div>
          }
        }
      </section>
    }
  `,
  styles: `
    :host {
      position: fixed;
      left: 1rem;
      bottom: 1rem;
      z-index: 1000;
      display: flex;
      flex-direction: column;
      gap: 0.6rem;
      max-width: min(26rem, calc(100vw - 2rem));
    }
    /* A la derecha del menú lateral (--sidebar-w, o el ancho de solo íconos) para no taparlo. */
    :host(.con-menu) { left: calc(var(--sidebar-w, 16rem) + 1rem); }
    :host(.con-menu-chico) { left: calc(var(--sidebar-w-collapsed, 4.5rem) + 1rem); }
    .acc {
      background: var(--bg-card, var(--surface, #fff));
      border: 1px solid var(--border, #d8dde3);
      border-radius: 10px;
      box-shadow: 0 6px 24px rgb(0 0 0 / 15%);
      padding: 0.8rem 0.9rem;
      font-size: 0.9rem;
    }
    .acc__titulo {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      font-weight: 600;
      flex-wrap: wrap;
      mat-icon { font-size: 1.15rem; width: 1.15rem; height: 1.15rem; color: var(--primary); }
    }
    .acc__de { font-weight: 400; font-size: 0.78rem; color: var(--text-3, #6b7280); }
    .acc__datos {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.2rem 0.6rem;
      margin: 0.6rem 0 0.2rem;
      dt { color: var(--text-3, #6b7280); }
      dd { margin: 0; }
    }
    .acc__nuevo { font-weight: 600; }
    .acc__marca { color: var(--text-3, #6b7280); font-size: 0.82rem; }
    .acc__texto { margin: 0.4rem 0 0; color: var(--text-2); }
    .acc__texto--error { color: var(--danger, #b3261e); }
    .acc__texto--aviso { color: var(--warning, #b56a0d); }
    .acc__texto--ok { color: var(--success, #1e7e34); }
    .acc__cita { margin: 0.6rem 0 0.2rem; font-style: italic; }
    .acc__botones { display: flex; flex-wrap: wrap; gap: 0.6rem; align-items: center; margin-top: 0.7rem; }
    .acc__nota { margin: 0.4rem 0 0; font-size: 0.78rem; color: var(--text-3, #6b7280); }
    @media print { :host { display: none; } }
  `,
})
export class AccionesAsistenteComponent {
  protected readonly acciones = inject(AccionesDelAsistenteService);
  protected readonly pesos = pesos;

  protected titulo(t: TarjetaDeAccion): string {
    switch (t.tipo) {
      case 'precio':
        return 'Cambiar un precio';
      case 'carteles':
        return 'Imprimir carteles';
      case 'testigo':
        return t.marcar ? 'Marcar un producto testigo' : 'Sacar un producto testigo';
      case 'asesor':
        return 'Un pedido para el Asesor';
    }
  }

  protected icono(t: TarjetaDeAccion): string {
    switch (t.tipo) {
      case 'precio':
        return 'sell';
      case 'carteles':
        return 'print';
      case 'testigo':
        return 'push_pin';
      case 'asesor':
        return 'lightbulb';
    }
  }

  protected boton(t: TarjetaDeAccion): string {
    switch (t.tipo) {
      case 'precio': {
        const n = t.datos?.productos[0]?.sucursales.filter((s) => s.precio !== t.nuevo).length ?? 0;
        return n > 1 ? `Cambiar en ${n} sucursales` : 'Cambiar el precio';
      }
      case 'carteles':
        return 'Abrir la hoja';
      case 'testigo':
        return t.marcar ? 'Marcarlo como testigo' : 'Sacarlo de los testigos';
      case 'asesor':
        return 'Dejarle el pedido';
    }
  }

  /** "$1.200 a $1.350" con varias sucursales (o uno solo si es el mismo en todas). */
  protected rango(t: TarjetaDeAccion): string {
    const precios = t.datos?.productos[0]?.sucursales.map((s) => s.precio) ?? [];
    if (precios.length === 0) return '—';
    const min = Math.min(...precios);
    const max = Math.max(...precios);
    return min === max ? pesos(min) : `${pesos(min)} a ${pesos(max)}`;
  }

  protected nombres(t: TarjetaDeAccion): string {
    const ps = t.datos?.productos ?? [];
    const n = ps.slice(0, 4).map((p) => p.producto);
    const resto = ps.length - n.length;
    return n.join(' · ') + (resto > 0 ? ` y ${resto} más` : '');
  }

  protected readonly enDonde = enDonde;
}
