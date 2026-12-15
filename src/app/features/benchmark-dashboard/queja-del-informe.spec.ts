import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AdvisorService } from '../../core/advisor';
import { MOTIVOS_DE_QUEJA, QuejaDelInformeComponent } from './queja-del-informe';

// BP-298 (14-dic-2026) -- la caja del 👎: hace falta un motivo o 10 letras; manda el pulgar abajo con el por qué.
describe('QuejaDelInformeComponent (BP-298)', () => {
  let llamadas: unknown[][];
  let falla: boolean;

  function crear() {
    llamadas = [];
    TestBed.configureTestingModule({
      imports: [QuejaDelInformeComponent],
      providers: [
        {
          provide: AdvisorService,
          useValue: {
            submitFeedback: (...a: unknown[]) => {
              llamadas.push(a);
              return falla ? throwError(() => ({ error: { error: 'Motivo desconocido: x.' } })) : of({ ok: true, queja: true });
            },
          },
        },
      ],
    });
    const f = TestBed.createComponent(QuejaDelInformeComponent);
    f.componentRef.setInput('reportId', 42);
    f.detectChanges();
    return f;
  }

  function botones(el: HTMLElement): HTMLButtonElement[] {
    return Array.from(el.querySelectorAll('button'));
  }

  beforeEach(() => (falla = false));

  it('muestra los seis motivos del backend y "Enviar" arranca deshabilitado', () => {
    const f = crear();
    const el: HTMLElement = f.nativeElement;
    expect(el.querySelectorAll('.queja__motivo').length).toBe(6);
    expect(MOTIVOS_DE_QUEJA.map((m) => m.codigo)).toEqual(['numero', 'no_sirve', 'se_repite', 'falta', 'tono', 'largo']);
    expect((el.querySelector('.queja__enviar') as HTMLButtonElement).disabled).toBeTrue();
  });

  it('con un motivo se puede enviar; manda thumbsUp false con los motivos y avisa que se envió', () => {
    const f = crear();
    const el: HTMLElement = f.nativeElement;
    let enviada = 0;
    f.componentInstance.enviada.subscribe(() => enviada++);
    botones(el).find((b) => b.textContent?.includes('Se repite'))!.click();
    f.detectChanges();
    const enviar = el.querySelector('.queja__enviar') as HTMLButtonElement;
    expect(enviar.disabled).toBeFalse();
    enviar.click();
    expect(llamadas).toEqual([[42, false, ['se_repite'], null]]);
    expect(enviada).toBe(1);
  });

  it('sin motivo hacen falta 10 letras de texto', () => {
    const f = crear();
    const c = f.componentInstance as any;
    c.texto = 'muy corto';
    expect(c.puedeEnviar()).toBeFalse();
    c.texto = '  dice cualquier cosa  ';
    expect(c.puedeEnviar()).toBeTrue();
    c.enviar();
    expect(llamadas).toEqual([[42, false, [], 'dice cualquier cosa']]);
  });

  it('tocar dos veces un motivo lo saca', () => {
    const f = crear();
    const c = f.componentInstance as any;
    c.alternar('tono');
    c.alternar('largo');
    c.alternar('tono');
    expect(c.elegidos()).toEqual(['largo']);
  });

  it('si el servidor rechaza, muestra el error y no avisa que se envió', () => {
    falla = true;
    const f = crear();
    const c = f.componentInstance as any;
    let enviada = 0;
    f.componentInstance.enviada.subscribe(() => enviada++);
    c.alternar('numero');
    c.enviar();
    f.detectChanges();
    expect(enviada).toBe(0);
    expect((f.nativeElement as HTMLElement).querySelector('.queja__error')?.textContent).toContain('Motivo desconocido');
  });

  it('cancelar no manda nada', () => {
    const f = crear();
    let canceladas = 0;
    f.componentInstance.cancelada.subscribe(() => canceladas++);
    botones(f.nativeElement).find((b) => b.textContent?.includes('Cancelar'))!.click();
    expect(canceladas).toBe(1);
    expect(llamadas.length).toBe(0);
  });
});
