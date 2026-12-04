import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { environment } from '../../environments/environment';
import { AsistenteOmnivoxService, MARGEN_DEL_PASE_MS, leerPase, sirveTodavia } from './asistente-omnivox';

// BP-395 (4-dic-2026) -- el asistente dentro del panel de PreciosIQ (copia de las de BP-367): cuándo se monta, en qué
// orden y cómo se renueva el pase.
describe('asistente del panel de PreciosIQ (BP-395)', () => {
  const url = `${environment.apiBaseUrl}business/asistente/pase`;
  const env = environment as { asistenteCanalId: string };
  const w = window as unknown as { OmnivoxWidget?: unknown };
  let ctrl: HttpTestingController;
  let servicio: AsistenteOmnivoxService;
  let pasos: string[];
  let proveedor: (() => Promise<string | null>) | null;

  const enUnRato = (ms: number) => new Date(Date.now() + ms).toISOString();
  /** Deja correr las promesas encadenadas del servicio. */
  const asentar = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    ctrl = TestBed.inject(HttpTestingController);
    servicio = TestBed.inject(AsistenteOmnivoxService);
    pasos = [];
    proveedor = null;
    env.asistenteCanalId = 'canal-de-prueba';
    w.OmnivoxWidget = {
      init: (c: { channelId: string }) => { pasos.push(`init:${c.channelId}`); return Promise.resolve(); },
      teardown: () => { pasos.push('teardown'); },
      identify: (p: (() => Promise<string | null>) | null) => { pasos.push(p ? 'identify' : 'identify:null'); proveedor = p; },
    };
  });

  afterEach(() => {
    ctrl.verify();
    env.asistenteCanalId = '';
    delete w.OmnivoxWidget;
  });

  it('un pase sirve mientras le quede más que el margen', () => {
    const ahora = 1_000_000;
    expect(sirveTodavia(null, ahora)).toBeFalse();
    expect(sirveTodavia({ pase: 'p', venceMs: ahora + MARGEN_DEL_PASE_MS + 1 }, ahora)).toBeTrue();
    expect(sirveTodavia({ pase: 'p', venceMs: ahora + MARGEN_DEL_PASE_MS }, ahora)).toBeFalse();
    expect(sirveTodavia({ pase: 'p', venceMs: ahora - 1 }, ahora)).toBeFalse();
  });

  it('lee la respuesta del backend y descarta la que no se entiende', () => {
    expect(leerPase({ pase: 'pp1.a.b', vence: '2026-11-29T12:00:00Z' })).toEqual({ pase: 'pp1.a.b', venceMs: Date.parse('2026-11-29T12:00:00Z') });
    expect(leerPase({ pase: '', vence: '2026-11-29T12:00:00Z' })).toBeNull();
    expect(leerPase({ pase: 'pp1.a.b', vence: 'mañana' })).toBeNull();
    expect(leerPase({ vence: '2026-11-29T12:00:00Z' })).toBeNull();
    expect(leerPase(null)).toBeNull();
  });

  it('sin el id del canal no pide el pase ni monta nada', async () => {
    env.asistenteCanalId = '';
    await servicio.activar(7);
    ctrl.expectNone(url);
    expect(pasos).toEqual([]);
  });

  it('pide el pase, y recién con el pase: identify antes que init', async () => {
    const activando = servicio.activar(7);
    const pedido = ctrl.expectOne(url);
    expect(pedido.request.body).toEqual({ businessAccountId: 7 });
    expect(pasos).toEqual([]);   // todavía nada: sin pase no hay burbuja
    pedido.flush({ pase: 'pp1.uno.x', vence: enUnRato(10 * 60_000) });
    await activando;
    expect(pasos).toEqual(['teardown', 'identify', 'init:canal-de-prueba']);
    expect(await proveedor!()).toBe('pp1.uno.x');   // el guardado: no vuelve a pedir
    ctrl.expectNone(url);
  });

  it('si el backend no da el pase (plan, flag apagado), no aparece la burbuja', async () => {
    const activando = servicio.activar(7);
    ctrl.expectOne(url).flush({ error: 'Tu plan actual (Silver) no incluye el asistente.' }, { status: 402, statusText: 'Payment Required' });
    await activando;
    expect(pasos).toEqual([]);
  });

  it('con el pase por vencer, el proveedor pide otro; dos pedidos seguidos comparten uno solo', async () => {
    const activando = servicio.activar(7);
    ctrl.expectOne(url).flush({ pase: 'pp1.viejo.x', vence: enUnRato(30_000) });   // le quedan 30 s: menos que el margen
    await activando;
    const a = proveedor!();
    const b = proveedor!();
    await asentar();
    ctrl.expectOne(url).flush({ pase: 'pp1.nuevo.x', vence: enUnRato(10 * 60_000) });
    expect(await a).toBe('pp1.nuevo.x');
    expect(await b).toBe('pp1.nuevo.x');
  });

  it('si la renovación falla, el proveedor devuelve null (Omnivox pide iniciar sesión)', async () => {
    const activando = servicio.activar(7);
    ctrl.expectOne(url).flush({ pase: 'pp1.viejo.x', vence: enUnRato(30_000) });
    await activando;
    const a = proveedor!();
    await asentar();
    ctrl.expectOne(url).flush({}, { status: 401, statusText: 'Unauthorized' });
    expect(await a).toBeNull();
  });

  it('desactivar: identify(null), teardown, y el proveedor viejo ya no da nada', async () => {
    const activando = servicio.activar(7);
    ctrl.expectOne(url).flush({ pase: 'pp1.uno.x', vence: enUnRato(10 * 60_000) });
    await activando;
    const viejo = proveedor!;
    pasos.length = 0;
    servicio.desactivar();
    expect(pasos).toEqual(['identify:null', 'teardown']);
    expect(await viejo()).toBeNull();
    ctrl.expectNone(url);
  });

  it('si el usuario se va mientras se pedía el pase, no se monta', async () => {
    const activando = servicio.activar(7);
    const pedido = ctrl.expectOne(url);
    servicio.desactivar();
    pasos.length = 0;
    pedido.flush({ pase: 'pp1.uno.x', vence: enUnRato(10 * 60_000) });
    await activando;
    expect(pasos).toEqual([]);
  });

  it('un widget sin identify (versión vieja) no se monta', async () => {
    w.OmnivoxWidget = { init: () => { pasos.push('init'); return Promise.resolve(); }, teardown: () => { pasos.push('teardown'); } };
    const activando = servicio.activar(7);
    ctrl.expectOne(url).flush({ pase: 'pp1.uno.x', vence: enUnRato(10 * 60_000) });
    await activando;
    expect(pasos).toEqual([]);
  });
});
