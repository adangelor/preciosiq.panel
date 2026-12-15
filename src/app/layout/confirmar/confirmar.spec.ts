import { TestBed } from '@angular/core/testing';
import { ConfirmarService } from './confirmar';

describe('ConfirmarService (15-dic, en vez del confirm del navegador)', () => {
  let servicio: ConfirmarService;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    servicio = TestBed.inject(ConfirmarService);
  });

  it('abre con el pedido y resuelve true al confirmar', async () => {
    const respuesta = servicio.pedir({ titulo: '¿Borrar la zona «Centro»?', detalle: 'x', tono: 'danger' });
    expect(servicio.pedido()?.titulo).toBe('¿Borrar la zona «Centro»?');
    servicio.responder(true);
    expect(await respuesta).toBeTrue();
    expect(servicio.pedido()).toBeNull();
  });

  it('resuelve false al cancelar', async () => {
    const respuesta = servicio.pedir({ titulo: 't', detalle: 'd' });
    servicio.responder(false);
    expect(await respuesta).toBeFalse();
  });

  it('un pedido nuevo cancela el que estaba abierto', async () => {
    const primero = servicio.pedir({ titulo: 'uno', detalle: 'd' });
    const segundo = servicio.pedir({ titulo: 'dos', detalle: 'd' });
    expect(await primero).toBeFalse();
    expect(servicio.pedido()?.titulo).toBe('dos');
    servicio.responder(true);
    expect(await segundo).toBeTrue();
  });

  it('responder sin nada abierto no hace nada', () => {
    expect(() => servicio.responder(true)).not.toThrow();
  });
});
