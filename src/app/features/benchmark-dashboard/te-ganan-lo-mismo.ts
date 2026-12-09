import { Component, effect, inject, input, signal, untracked } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { LoMismoService, TeGananRespuesta } from '../../core/lo-mismo';

// BP-403 (9-dic-2026, bloque 5) -- la tarjeta "Te ganan en lo mismo" del Dashboard: cuántos productos de la sucursal están un
// 15 % o más arriba de la mediana de "lo mismo" (otras marcas, mismo tipo y tamaño) en su radio. Lleva a "Lo mismo en tu
// zona". Desde Inicial; en Gratis, el candado. Apagado (EquivalentesPaneles:Enabled) o sin datos: no aparece. El cálculo
// tarda unos segundos la primera vez (después queda una hora en el servidor): la tarjeta aparece cuando llega.
@Component({
  selector: 'app-te-ganan-lo-mismo',
  standalone: true,
  imports: [RouterLink],
  template: `
    @if (candado()) {
      <section class="te-ganan te-ganan--candado">
        <p><i class="fa-solid fa-lock" aria-hidden="true"></i> "Te ganan en lo mismo": dónde un producto de otra marca, del mismo
          tipo y tamaño, está más barato cerca tuyo. Desde el plan <strong>Inicial</strong>. <a routerLink="/plan">Ver los planes</a></p>
      </section>
    } @else if (datos(); as d) {
      @if (d.comparados > 0) {
        <section class="te-ganan" aria-labelledby="te-ganan-titulo">
          <div class="te-ganan__numero" [class.te-ganan__numero--cero]="d.items.length === 0">{{ d.items.length }}</div>
          <div class="te-ganan__texto">
            <h2 id="te-ganan-titulo">
              {{ d.items.length === 1 ? 'producto' : 'productos' }} {{ d.umbral }} % o más caros que "lo mismo" de otras marcas en tu zona
            </h2>
            <p class="te-ganan__sub">
              De {{ d.comparados }} productos con "lo mismo" cerca ({{ d.sucursalesDeLaCompetencia }} sucursales de cadenas en tu
              radio). Es lo que la app le muestra al consumidor en la ficha ("Lo mismo, más barato"). Aproximado.
            </p>
            <a routerLink="/precios/lo-mismo" [queryParams]="{ sucursal: branchId() }" class="te-ganan__btn">Ver cuáles</a>
          </div>
        </section>
      }
    }
  `,
  styles: `
    .te-ganan { display: flex; gap: 1rem; align-items: flex-start; padding: 1rem 1.25rem; margin: 0 0 1rem;
      border: 1px solid var(--border, #d0d7de); border-radius: 12px; background: var(--surface, #fff); }
    .te-ganan--candado { color: var(--text-2); font-size: 0.9rem; }
    .te-ganan__numero { font-size: 2rem; font-weight: 700; color: var(--danger, #b42318); min-width: 3rem; text-align: center; }
    .te-ganan__numero--cero { color: var(--success, #1a7f37); }
    .te-ganan__texto h2 { font-size: 1rem; margin: 0 0 0.25rem; }
    .te-ganan__sub { margin: 0 0 0.5rem; color: var(--text-2); font-size: 0.85rem; }
    .te-ganan__btn { font-weight: 600; }
  `,
})
export class TeGananLoMismoComponent {
  private readonly loMismo = inject(LoMismoService);

  readonly businessAccountId = input<number | null>(null);
  readonly branchId = input<string | null>(null);

  protected readonly datos = signal<TeGananRespuesta | null>(null);
  protected readonly candado = signal(false);

  constructor() {
    effect(() => {
      const cuenta = this.businessAccountId();
      const suc = this.branchId();
      if (cuenta == null || !suc) return;
      untracked(() => {
        this.datos.set(null);
        this.candado.set(false);
        this.loMismo.teGanan(cuenta, suc).subscribe({
          next: (r) => this.datos.set(r.datos),
          error: (e: HttpErrorResponse) => {
            this.datos.set(null);
            this.candado.set(e.status === 402);
          },
        });
      });
    });
  }
}
