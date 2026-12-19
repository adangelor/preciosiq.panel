import { Component } from '@angular/core';
import { cambiarIdioma, idiomaActual } from '../../core/idioma';

// BP-443 (19-dic-2026) -- el botón para pasar el panel a chino y volver (core/idioma.ts). Muestra el OTRO idioma, escrito
// en ese idioma: quien no lee castellano reconoce "中文" y quien no lee chino reconoce "Español". translate="no": el
// traductor de la pantalla no lo toca.
@Component({
  selector: 'app-selector-idioma',
  standalone: true,
  template: `
    <button
      type="button"
      class="selector-idioma"
      translate="no"
      [attr.lang]="otro === 'zh' ? 'zh-CN' : 'es'"
      [attr.aria-label]="otro === 'zh' ? '中文 (chino)' : 'Español (castellano)'"
      (click)="cambiar()"
    >
      {{ otro === 'zh' ? '中文' : 'Español' }}
    </button>
  `,
  styles: `
    .selector-idioma {
      background: none;
      border: 1px solid currentColor;
      border-radius: 999px;
      color: inherit;
      cursor: pointer;
      font: inherit;
      font-size: 13px;
      font-weight: 600;
      line-height: 1;
      opacity: 0.8;
      padding: 6px 12px;
      white-space: nowrap;
    }
    .selector-idioma:hover {
      opacity: 1;
    }
  `,
})
export class SelectorIdiomaComponent {
  readonly otro = idiomaActual() === 'zh' ? 'es' : 'zh';

  cambiar(): void {
    cambiarIdioma(this.otro);
  }
}
