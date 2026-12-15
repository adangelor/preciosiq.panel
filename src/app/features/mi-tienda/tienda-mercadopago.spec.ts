import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { TiendaMercadoPagoComponent } from './tienda-mercadopago';
import { TiendaPedidosComponent } from './tienda-pedidos';
import { ConexionMercadoPago, PedidoTienda } from '../../core/tienda';
import { API } from './tienda-fixtures.spec';
import { ConfirmarService } from '../../layout/confirmar/confirmar';

// BP-314 (7-dic-2026) -- cobrar con Mercado Pago: la tarjeta de Mi tienda y confirmar / cobrar en los pedidos.
describe('Mercado Pago en la tienda (BP-314)', () => {
  let http: HttpTestingController;
  let query: Record<string, string> = {};

  const texto = (x: Element | null) => x?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const boton = (el: HTMLElement, t: string) =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent!.includes(t));

  beforeEach(() => {
    query = {};
    TestBed.configureTestingModule({
      imports: [TiendaMercadoPagoComponent, TiendaPedidosComponent],
      providers: [
        provideHttpClient(), provideHttpClientTesting(), provideRouter([]),
        { provide: ActivatedRoute, useFactory: () => ({ snapshot: { queryParamMap: convertToParamMap(query) } }) },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  // ------------------------------------------------------------------ la tarjeta
  function tarjeta(c: ConexionMercadoPago): { f: ComponentFixture<TiendaMercadoPagoComponent>; el: HTMLElement } {
    const f = TestBed.createComponent(TiendaMercadoPagoComponent);
    f.componentRef.setInput('tiendaId', 11);
    f.detectChanges();
    http.expectOne(`${API}/11/mercadopago`).flush(c);
    f.detectChanges();
    return { f, el: f.nativeElement };
  }

  it('con el cobro apagado en la plataforma no muestra nada', () => {
    const { el } = tarjeta({ disponible: false, planLoTiene: true, conectada: false });
    expect(texto(el)).toBe('');
  });

  it('sin conectar: explica, pide identidad verificada y ofrece conectar', () => {
    const { el } = tarjeta({ disponible: true, planLoTiene: true, conectada: false });
    expect(texto(el)).toContain('Cobrar con Mercado Pago');
    expect(texto(el)).toContain('nosotros no cobramos nada');
    expect(texto(el)).toContain('identidad verificada');
    expect(boton(el, 'Conectar Mercado Pago')).toBeTruthy();
  });

  it('conectar pide el link y va a Mercado Pago', () => {
    const { f, el } = tarjeta({ disponible: true, planLoTiene: true, conectada: false });
    const ir = spyOn(f.componentInstance as unknown as { ir(u: string): void }, 'ir').and.stub();
    boton(el, 'Conectar Mercado Pago')!.click();
    const r = http.expectOne(`${API}/11/mercadopago/conectar`);
    expect(r.request.method).toBe('POST');
    r.flush({ url: 'https://auth.mercadopago.com.ar/authorization?client_id=1' });
    f.detectChanges();
    expect(ir).toHaveBeenCalledWith('https://auth.mercadopago.com.ar/authorization?client_id=1');
  });

  it('conectada: lo dice, avisa si es de prueba y ofrece desconectar', () => {
    const { el } = tarjeta({ disponible: true, planLoTiene: true, conectada: true, conectadaAtUtc: '2026-12-07T15:00:00Z', venceAtUtc: '2027-06-05T15:00:00Z', pruebas: true });
    expect(texto(el)).toContain('Cuenta conectada el 7 de diciembre de 2026');
    expect(texto(el)).toContain('De prueba');
    expect(texto(el)).toContain('se renueva solo');
    expect(boton(el, 'Desconectar')).toBeTruthy();
  });

  it('sin el plan: candado', () => {
    const { el } = tarjeta({ disponible: true, planLoTiene: false, conectada: false });
    expect(texto(el)).toContain('Disponible desde el plan Inicial');
    expect(boton(el, 'Conectar Mercado Pago')).toBeFalsy();
  });

  it('la vuelta de Mercado Pago: "¡Listo!"', () => {
    query = { mercadopago: 'conectado' };
    const { el } = tarjeta({ disponible: true, planLoTiene: true, conectada: true, conectadaAtUtc: '2026-12-07T15:00:00Z', venceAtUtc: '2027-06-05T15:00:00Z' });
    expect(texto(el)).toContain('¡Listo! Tu cuenta de Mercado Pago quedó conectada.');
  });

  // ------------------------------------------------------------------ los pedidos
  const pedido = (cambios: Partial<PedidoTienda> = {}): PedidoTienda => ({
    codigo: 'ABC234', creadoAtUtc: '2026-12-07T15:00:00', entrega: 'retiro', total: 9000, renglones: 2, estado: 'visto',
    estadoAtUtc: '2026-12-07T15:00:00', costoEnvio: null,
    productos: [
      { ean: '779001', descripcion: 'Leche', presentacion: null, cantidad: 4, precioLista: 1500, total: 3000, promoTexto: '2x1' },
      { ean: '779002', descripcion: 'Pan', presentacion: null, cantidad: 3, precioLista: 2000, total: 6000, promoTexto: null },
    ],
    ...cambios,
  });

  function pedidos(lista: PedidoTienda[], mp: ConexionMercadoPago): { f: ComponentFixture<TiendaPedidosComponent>; el: HTMLElement } {
    const f = TestBed.createComponent(TiendaPedidosComponent);
    f.componentRef.setInput('tiendaId', 11);
    f.componentRef.setInput('slug', 'mag');
    f.componentRef.setInput('nombre', 'MAG');
    f.detectChanges();
    http.expectOne((r) => r.url === `${API}/11/pedidos`).flush(lista);
    http.expectOne(`${API}/11/mercadopago`).flush(mp);
    f.detectChanges();
    f.componentInstance.ngOnDestroy();   // sin el intervalo de 60 s en la prueba
    return { f, el: f.nativeElement };
  }

  const conectada: ConexionMercadoPago = { disponible: true, planLoTiene: true, conectada: true };

  it('con el cobro apagado no aparece "Confirmar pedido" (los pedidos siguen como antes)', () => {
    const { f, el } = pedidos([pedido()], { disponible: false, planLoTiene: true, conectada: false });
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(boton(el, 'Confirmar pedido')).toBeFalsy();
    expect(boton(el, 'Cancelar')).toBeTruthy();
  });

  it('confirmar: baja una cantidad y manda lo confirmado (y que se cobre)', () => {
    const { f, el } = pedidos([pedido()], conectada);
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    boton(el, 'Confirmar pedido')!.click();
    f.detectChanges();
    const inputs = el.querySelectorAll<HTMLInputElement>('.ped__cant');
    expect(inputs.length).toBe(2);
    inputs[1].value = '9';   // arriba de lo pedido: queda en lo pedido
    inputs[1].dispatchEvent(new Event('input'));
    inputs[1].value = '2';
    inputs[1].dispatchEvent(new Event('input'));
    f.detectChanges();
    boton(el, 'Confirmar y generar el link de pago')!.click();
    const r = http.expectOne(`${API}/11/pedidos/ABC234/confirmar`);
    expect(r.request.body).toEqual({ renglones: [{ ean: '779001', cantidad: 4 }, { ean: '779002', cantidad: 2 }], cobrar: true });
    r.flush({ codigo: 'ABC234', estado: 'confirmado', totalProductos: 7000, costoEnvio: null, total: 7000, cobro: null, cobroError: null });
    http.expectOne((x) => x.url === `${API}/11/pedidos`).flush([]);
  });

  it('esperando el pago: la etiqueta y "Copiar mensaje con el link"', () => {
    const p = pedido({
      estado: 'confirmado', totalConfirmado: 7000,
      cobro: { estado: 'esperando', monto: 7000, link: 'https://mp/x', venceAtUtc: '2026-12-09T15:00:00Z', pagadoAtUtc: null, medio: null, medioDetalle: null, cuotas: null, devueltoAtUtc: null },
    });
    const { f, el } = pedidos([p], conectada);
    expect(texto(el.querySelector('.ped__cobro'))).toBe('Esperando el pago');
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(boton(el, 'Copiar mensaje con el link')).toBeTruthy();
    expect((f.componentInstance as unknown as { mensajeDePago(p: PedidoTienda): string }).mensajeDePago(p))
      .toContain('Lo pagás con Mercado Pago acá:');
  });

  it('pagado: "Cancelar y devolver" en vez de "Cancelar", y avisa el medio', async () => {
    const p = pedido({
      estado: 'confirmado', totalConfirmado: 7000,
      cobro: { estado: 'pagado', monto: 7000, link: null, venceAtUtc: null, pagadoAtUtc: '2026-12-07T16:00:00Z', medio: 'credit_card', medioDetalle: 'visa', cuotas: 3, devueltoAtUtc: null },
    });
    const { f, el } = pedidos([p], conectada);
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(texto(el.querySelector('.ped__pago'))).toContain('con tarjeta de crédito en 3 cuotas');
    expect(boton(el, 'Cancelar y devolver')).toBeTruthy();
    expect(Array.from(el.querySelectorAll('button')).some((b) => texto(b) === 'Cancelar')).toBeFalse();
    boton(el, 'Cancelar y devolver')!.click();
    // 15-dic: pregunta con la ventana del panel (antes, confirm() del navegador).
    const preguntar = TestBed.inject(ConfirmarService);
    expect(preguntar.pedido()?.titulo).toBe('¿Cancelar el pedido ABC234?');
    expect(preguntar.pedido()?.advertencia).toBe('No se puede deshacer.');
    preguntar.responder(true);
    await f.whenStable();
    http.expectOne(`${API}/11/pedidos/ABC234/cancelar-y-devolver`).flush({ codigo: 'ABC234', estado: 'cancelado', cobro: 'devuelto' });
    http.expectOne((x) => x.url === `${API}/11/pedidos`).flush([]);
  });

  // 8-dic: el comercio tocó "Está listo" antes de confirmar y después no lo podía cobrar.
  it('con Mercado Pago, lo principal es "Confirmar pedido" y "Está listo" queda al costado', () => {
    const { f, el } = pedidos([pedido()], conectada);
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(boton(el, 'Confirmar pedido')!.classList).not.toContain('boton-secundario');
    expect(boton(el, 'Está listo')!.classList).toContain('boton-secundario');
  });

  it('un pedido listo sin cobro se puede cobrar igual', () => {
    const { f, el } = pedidos([pedido({ estado: 'preparado' })], conectada);
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(boton(el, 'Confirmar pedido')).toBeFalsy();
    boton(el, 'Cobrar con Mercado Pago')!.click();
    f.detectChanges();
    boton(el, 'Confirmar y generar el link de pago')!.click();
    const r = http.expectOne(`${API}/11/pedidos/ABC234/confirmar`);
    expect(r.request.body.cobrar).toBeTrue();
    r.flush({ codigo: 'ABC234', estado: 'preparado', totalProductos: 9000, costoEnvio: null, total: 9000, cobro: null, cobroError: null });
    http.expectOne((x) => x.url === `${API}/11/pedidos`).flush([]);
  });

  it('un pedido listo con el link vencido: "Generar otro link", no "Cobrar con Mercado Pago"', () => {
    const p = pedido({
      estado: 'preparado', totalConfirmado: 9000,
      cobro: { estado: 'vencido', monto: 9000, link: null, venceAtUtc: '2026-12-06T15:00:00Z', pagadoAtUtc: null, medio: null, medioDetalle: null, cuotas: null, devueltoAtUtc: null },
    });
    const { f, el } = pedidos([p], conectada);
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(boton(el, 'Cobrar con Mercado Pago')).toBeFalsy();
    expect(boton(el, 'Generar otro link')).toBeTruthy();
  });

  it('sin la cuenta conectada, un pedido listo no ofrece cobrar', () => {
    const { f, el } = pedidos([pedido({ estado: 'preparado' })], { disponible: true, planLoTiene: true, conectada: false });
    el.querySelector<HTMLButtonElement>('.ped__fila')!.click();
    f.detectChanges();
    expect(boton(el, 'Cobrar con Mercado Pago')).toBeFalsy();
  });
});
