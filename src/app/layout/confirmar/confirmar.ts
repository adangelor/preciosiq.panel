import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injectable,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';

// 15-dic-2026 -- la confirmación del panel, en vez del confirm() del navegador.
//
// El confirm() nativo sale con "preciosiq.com says", botones en inglés y la cara del sistema operativo: en un producto
// que se vende, parece un error. Este dice qué va a pasar con nombre y número ("¿Borrar la zona «Centro»?"), con los
// botones en castellano y los colores del panel. El host va una sola vez en app.html. Es el mismo del panel de
// DistribucionIQ (distribucioniq.panel/src/app/layout/confirmar): si se cambia uno, cambiar el otro.

export interface OpcionesConfirmar {
  titulo: string;
  /** Qué va a pasar, en una o dos frases. Respeta los saltos de línea. */
  detalle: string;
  /** El texto del botón que confirma ("Sacar", "Borrar", "Guardar igual"). */
  textoAccion?: string;
  /** 'danger' para lo que borra o no se puede deshacer. */
  tono?: 'primary' | 'danger';
  /** Lo que conviene saber antes, resaltado. */
  advertencia?: string;
}

interface Pedido extends OpcionesConfirmar {
  resolver: (ok: boolean) => void;
}

@Injectable({ providedIn: 'root' })
export class ConfirmarService {
  readonly pedido = signal<Pedido | null>(null);

  /** Abre la confirmación; resuelve true si eligen la acción, false si cancelan (botón, Escape o clic afuera). */
  pedir(opciones: OpcionesConfirmar): Promise<boolean> {
    // Si había otra abierta, se cancela: nunca dos a la vez.
    this.responder(false);
    return new Promise<boolean>((resolve) => this.pedido.set({ ...opciones, resolver: resolve }));
  }

  responder(ok: boolean): void {
    const actual = this.pedido();
    if (!actual) return;
    this.pedido.set(null);
    actual.resolver(ok);
  }
}

@Component({
  selector: 'app-confirmar-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (confirmar.pedido(); as p) {
      <div class="fondo" (click)="confirmar.responder(false)">
        <div
          class="dialogo"
          [class.dialogo--danger]="p.tono === 'danger'"
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="confirmar-titulo"
          aria-describedby="confirmar-detalle"
          (click)="$event.stopPropagation()"
        >
          <h2 id="confirmar-titulo">{{ p.titulo }}</h2>
          <p id="confirmar-detalle" class="dialogo__detalle">{{ p.detalle }}</p>
          @if (p.advertencia) {
            <p class="dialogo__advertencia">{{ p.advertencia }}</p>
          }
          <div class="dialogo__acciones">
            <button type="button" class="btn btn--ghost" (click)="confirmar.responder(false)">Cancelar</button>
            <button
              #accion
              type="button"
              class="btn"
              [class.btn--primary]="p.tono !== 'danger'"
              [class.btn--danger]="p.tono === 'danger'"
              (click)="confirmar.responder(true)"
            >
              {{ p.textoAccion ?? 'Confirmar' }}
            </button>
          </div>
        </div>
      </div>
    }
  `,
  styles: [
    `
      .fondo {
        position: fixed;
        inset: 0;
        background: rgba(9, 12, 26, 0.55);
        display: grid;
        place-items: center;
        padding: 1.5rem;
        z-index: 2000;
      }
      .dialogo {
        background: var(--bg-card);
        border: 1px solid var(--border);
        border-top: 4px solid var(--primary);
        border-radius: var(--radius, 0.5rem);
        box-shadow: var(--shadow-lg);
        padding: 1.5rem;
        width: 100%;
        max-width: 28rem;
      }
      .dialogo--danger {
        border-top-color: var(--danger);
      }
      h2 {
        font-size: 1.0625rem;
        margin: 0 0 0.5rem;
        color: var(--text);
      }
      .dialogo__detalle {
        margin: 0;
        color: var(--text-2);
        font-size: 0.875rem;
        line-height: 1.55;
        white-space: pre-line;
      }
      .dialogo__advertencia {
        margin: 0.75rem 0 0;
        padding: 0.625rem 0.75rem;
        border-radius: var(--radius-sm, 0.375rem);
        background: var(--warning-soft);
        color: var(--warning);
        font-size: 0.8125rem;
        line-height: 1.5;
      }
      .dialogo__acciones {
        display: flex;
        justify-content: flex-end;
        gap: 0.5rem;
        margin-top: 1.5rem;
      }
    `,
  ],
  host: {
    '(document:keydown.escape)': 'confirmar.responder(false)',
  },
})
export class ConfirmarHostComponent {
  protected readonly confirmar = inject(ConfirmarService);
  private readonly accion = viewChild<ElementRef<HTMLButtonElement>>('accion');

  constructor() {
    // El foco va al botón de la acción al abrir: si no, Enter y Tab siguen operando sobre la página de atrás.
    effect(() => {
      if (this.confirmar.pedido()) setTimeout(() => this.accion()?.nativeElement?.focus(), 0);
    });
  }
}
