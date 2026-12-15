import { Component, inject, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdvisorService } from '../../core/advisor';

// BP-298 (14-dic-2026) -- el 👎 con su por qué. Al tocar "No me sirvió" se abre esta caja: qué estuvo mal en ESTE informe
// (motivos rápidos y/o un texto). Lo lee el equipo para mejorar el Asesor de todos; no cambia el próximo informe de la
// cuenta (eso es la caja de pedidos de abajo, BP-347). Hace falta un motivo o un texto de 10 letras.
// Los códigos son los de QuejasDelAsesor.Motivos en el backend.
export const MOTIVOS_DE_QUEJA: ReadonlyArray<{ codigo: string; texto: string }> = [
  { codigo: 'numero', texto: 'Un número está mal' },
  { codigo: 'no_sirve', texto: 'Una recomendación no sirve' },
  { codigo: 'se_repite', texto: 'Se repite' },
  { codigo: 'falta', texto: 'Le falta algo' },
  { codigo: 'tono', texto: 'El tono' },
  { codigo: 'largo', texto: 'Es muy largo' },
];

export const MIN_TEXTO_QUEJA = 10;

@Component({
  selector: 'app-queja-del-informe',
  standalone: true,
  imports: [FormsModule],
  template: `
    <div class="queja" role="group" aria-labelledby="queja-titulo">
      <p id="queja-titulo" class="queja__titulo">¿Qué estuvo mal en este informe?</p>
      <p class="queja__ayuda">Lo lee el equipo para mejorar el Asesor. Elegí uno o más, o contanos con tus palabras.</p>
      <div class="queja__motivos">
        @for (m of motivos; track m.codigo) {
          <button type="button" class="queja__motivo" [class.elegido]="elegidos().includes(m.codigo)"
                  [attr.aria-pressed]="elegidos().includes(m.codigo)" (click)="alternar(m.codigo)">{{ m.texto }}</button>
        }
      </div>
      <textarea rows="2" maxlength="1000" [(ngModel)]="texto" name="queja-texto" aria-label="Qué estuvo mal, con tus palabras"
                placeholder="Por ejemplo: dice que la gaseosa está cara y es la más barata de la zona."></textarea>
      @if (error()) { <p class="queja__error">{{ error() }}</p> }
      <div class="queja__acciones">
        <button type="button" class="queja__cancelar" (click)="cancelada.emit()" [disabled]="enviando()">Cancelar</button>
        <button type="button" class="queja__enviar" (click)="enviar()" [disabled]="!puedeEnviar() || enviando()">
          {{ enviando() ? 'Enviando…' : 'Enviar' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .queja { margin-top: 0.75rem; padding: 0.75rem; border: 1px solid var(--border); border-radius: 10px; background: var(--bg-card); }
    .queja__titulo { margin: 0; font-weight: 600; font-size: 0.95rem; }
    .queja__ayuda { margin: 0.2rem 0 0.6rem; font-size: 0.8rem; color: var(--text-3); }
    .queja__motivos { display: flex; flex-wrap: wrap; gap: 0.4rem; margin-bottom: 0.6rem; }
    .queja__motivo { border: 1px solid var(--border); background: transparent; color: var(--text-2); border-radius: 999px; padding: 0.3rem 0.75rem; font: inherit; font-size: 0.82rem; cursor: pointer; }
    .queja__motivo.elegido { border-color: var(--primary); background: var(--primary); color: #fff; }
    textarea { width: 100%; box-sizing: border-box; font: inherit; font-size: 0.9rem; padding: 0.4rem 0.5rem; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-input); color: var(--text); }
    .queja__acciones { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 0.5rem; }
    .queja__cancelar { border: 1px solid var(--border); background: transparent; color: var(--text-2); border-radius: 8px; padding: 0.4rem 0.9rem; font-size: 0.85rem; cursor: pointer; }
    .queja__enviar { border: 1px solid var(--primary); background: var(--primary); color: #fff; border-radius: 8px; padding: 0.4rem 0.9rem; font-size: 0.85rem; cursor: pointer; }
    .queja__enviar:disabled, .queja__cancelar:disabled { opacity: 0.5; cursor: default; }
    .queja__error { color: var(--danger); font-size: 0.85rem; margin: 0.35rem 0 0; }
  `,
})
export class QuejaDelInformeComponent {
  private readonly advisor = inject(AdvisorService);

  readonly reportId = input.required<number>();
  readonly enviada = output<void>();
  readonly cancelada = output<void>();

  protected readonly motivos = MOTIVOS_DE_QUEJA;
  protected readonly elegidos = signal<string[]>([]);
  protected texto = '';
  protected readonly enviando = signal(false);
  protected readonly error = signal<string | null>(null);

  protected alternar(codigo: string): void {
    this.elegidos.update((l) => (l.includes(codigo) ? l.filter((c) => c !== codigo) : [...l, codigo]));
  }

  protected puedeEnviar(): boolean {
    return this.elegidos().length > 0 || this.texto.trim().length >= MIN_TEXTO_QUEJA;
  }

  protected enviar(): void {
    if (!this.puedeEnviar()) return;
    this.enviando.set(true);
    this.error.set(null);
    this.advisor.submitFeedback(this.reportId(), false, this.elegidos(), this.texto.trim() || null).subscribe({
      next: () => {
        this.enviando.set(false);
        this.enviada.emit();
      },
      error: (e) => {
        this.enviando.set(false);
        this.error.set(e?.error?.error ?? 'No se pudo enviar. Probá de nuevo en un rato.');
      },
    });
  }
}
