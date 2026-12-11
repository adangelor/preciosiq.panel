import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Router, provideRouter } from '@angular/router';
import { environment } from '../../environments/environment';
import {
  AccionesDelAsistenteService, DatosDeLaAccion, enDonde, leerAccion, lista, precioRaro, saltoGrande, textoDelCambio,
} from './acciones-asistente';

// BP-395 bloque 4 (6-dic-2026) -- lo que hace el panel de PreciosIQ con las acciones que propone el asistente.
describe('acciones del asistente de PreciosIQ (BP-395 bloque 4)', () => {
  const api = environment.apiBaseUrl;
  const w = window as unknown as { OmnivoxWidget?: unknown };
  let ctrl: HttpTestingController;
  let acciones: AccionesDelAsistenteService;
  let router: Router;
  let resultados: { id: string; ok: boolean; texto?: string }[];

  const evento = (id: string, nombre: string, parametros: Record<string, unknown>, escribe = false) =>
    ({ event: 'action_proposed', data: { accion: { id, nombre, escribe, parametros } } });
  const asentar = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
  const datos = (o: Partial<DatosDeLaAccion> = {}): DatosDeLaAccion => ({
    todas: false,
    sucursales: [{ branchId: '999-5-1', nombre: 'Centro' }],
    productos: [{
      ean: '7790001', producto: 'Leche La Serenísima 1 l', marca: 'La Serenísima',
      sucursales: [{ branchId: '999-5-1', sucursal: 'Centro', precio: 1900, promo2Precio: null, promo2Texto: 'Llevando 2' }],
    }],
    noEstan: [],
    zona: { precio: 1800, minimo: 1700, maximo: 1950, cadenas: 4, radio: 3000 },
    zonaMotivo: null,
    familia: { nombre: 'Leches 1 l', seguidores: 2 },
    ...o,
  });

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])] });
    ctrl = TestBed.inject(HttpTestingController);
    acciones = TestBed.inject(AccionesDelAsistenteService);
    router = TestBed.inject(Router);
    resultados = [];
    w.OmnivoxWidget = {
      actionResult: (id: string, r: { ok: boolean; texto?: string }) => { resultados.push({ id, ...r }); return Promise.resolve(true); },
    };
    spyOn(router, 'navigateByUrl').and.returnValue(Promise.resolve(true));
    spyOn(router, 'navigate').and.returnValue(Promise.resolve(true));
    acciones.escuchar(5);
  });

  afterEach(() => {
    acciones.dejar();
    ctrl.verify();
    delete w.OmnivoxWidget;
  });

  it('lee solo los action_proposed con la forma esperada', () => {
    expect(leerAccion(evento('a1', 'ir', { ruta: '/dashboard' }))?.nombre).toBe('ir');
    expect(leerAccion({ event: 'message_received', data: {} })).toBeNull();
    expect(leerAccion({ event: 'action_proposed', data: { accion: { nombre: 'ir' } } })).toBeNull();
    expect(lista(['1', ' 1 ', '', 2, '3'])).toEqual(['1', '3']);
  });

  it('los textos: dónde, el precio raro y lo que se le cuenta al asistente', () => {
    expect(enDonde(['Centro'])).toBe('en Centro');
    expect(enDonde(['Centro', 'Norte'])).toBe('en Centro y Norte');
    expect(enDonde(['A', 'B', 'C'])).toBe('en 3 sucursales');
    expect(precioRaro(6000, 1800)).toContain('3 veces');
    expect(precioRaro(500, 1800)).toContain('un tercio');
    expect(precioRaro(1700, 1800)).toBeNull();
    expect(precioRaro(1700, null)).toBeNull();
    expect(saltoGrande(9500, 3050)).toContain('211 % más que hoy');
    expect(saltoGrande(1000, 3050)).toContain('67 % menos que hoy');
    expect(saltoGrande(3200, 3050)).toBeNull();
    const r = textoDelCambio('Leche', 1750, [{ sucursal: 'Centro', antes: 1900, movidos: 2, familia: 'Leches 1 l' }], []);
    expect(r.ok).toBeTrue();
    expect(r.texto).toContain('Cambié Leche a');
    expect(r.texto).toContain('en Centro');
    expect(r.texto).toContain('2 productos de la familia Leches 1 l');
    const f = textoDelCambio('Leche', 1750, [], [{ sucursal: 'Centro', motivo: 'sin permiso.' }]);
    expect(f).toEqual({ ok: false, texto: 'No se cambió el precio en Centro: sin permiso.' });
  });

  it('ir: navega a una pantalla de la lista y lo cuenta; a otra no', async () => {
    await acciones.recibir(evento('a1', 'ir', { ruta: '/precios/formacion' }));
    expect(router.navigateByUrl).toHaveBeenCalledWith('/precios/formacion');
    expect(resultados).toEqual([{ id: 'a1', ok: true, texto: 'Abrí Formación de precios.' }]);
    await acciones.recibir(evento('a2', 'ir', { ruta: '/usuarios' }));
    expect(resultados[1]).toEqual({ id: 'a2', ok: false, texto: 'Esa pantalla no está en el panel.' });
  });

  it('ir: lleva a las pantallas de Gestión (Artículos, para bajar el Excel)', async () => {
    await acciones.recibir(evento('a1', 'ir', { ruta: '/gestion/articulos' }));
    expect(router.navigateByUrl).toHaveBeenCalledWith('/gestion/articulos');
    expect(resultados).toEqual([{ id: 'a1', ok: true, texto: 'Abrí Artículos.' }]);
  });

  it('la misma acción dos veces se atiende una sola', async () => {
    await acciones.recibir(evento('a1', 'ir', { ruta: '/tareas' }));
    await acciones.recibir(evento('a1', 'ir', { ruta: '/tareas' }));
    expect(resultados.length).toBe(1);
  });

  it('una acción que el panel no conoce: lo dice', async () => {
    await acciones.recibir(evento('a1', 'deshacer_carga', {}));
    expect(resultados).toEqual([{ id: 'a1', ok: false, texto: 'El panel todavía no sabe hacer eso.' }]);
  });

  it('cambiar_precio: la tarjeta sale de la API; al confirmar va al PUT de siempre, marcado, con la promo 2 como estaba', async () => {
    const p = acciones.recibir(evento('a1', 'cambiar_precio', { producto: '7790001', precio: '1750', sucursal: 'centro' }, true));
    await asentar();
    const g = ctrl.expectOne((r) => r.url === `${api}business/asistente/acciones/datos`);
    expect(g.request.params.get('eans')).toBe('7790001');
    expect(g.request.params.get('sucursal')).toBe('centro');
    expect(g.request.params.get('precio')).toBe('1750');
    g.flush(datos());
    await p;
    const t = acciones.tarjetas()[0];
    expect(t.estado).toBe('lista');
    expect(t.nuevo).toBe(1750);
    expect(resultados).toEqual([]);   // sin el clic no pasa nada

    const c = acciones.confirmar(t);
    await asentar();
    const put = ctrl.expectOne(`${api}business/prices`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.headers.get('X-Origen')).toBe('asistente');
    expect(put.request.body).toEqual(jasmine.objectContaining({
      businessAccountId: 5, branchId: '999-5-1', ean: '7790001', listPrice: 1750, promo2UnitPrice: null, promo2Text: 'Llevando 2',
    }));
    put.flush({ previousListPrice: 1900, movidosPorFamilia: 2, familia: 'Leches 1 l' });
    await c;
    expect(acciones.tarjetas()[0].estado).toBe('hecha');
    expect(resultados.length).toBe(1);
    expect(resultados[0].ok).toBeTrue();
    expect(resultados[0].texto).toContain('en Centro');
  });

  it('cambiar_precio: si ya está a ese precio no hay tarjeta para confirmar', async () => {
    const p = acciones.recibir(evento('a1', 'cambiar_precio', { producto: '7790001', precio: 1900 }, true));
    await asentar();
    ctrl.expectOne((r) => r.url === `${api}business/asistente/acciones/datos`).flush(datos());
    await p;
    expect(acciones.tarjetas()[0].estado).toBe('error');
    expect(resultados[0].ok).toBeFalse();
    expect(resultados[0].texto).toContain('ya está a');
  });

  it('cambiar_precio: sucursal ambigua -> pide cuál, con las candidatas', async () => {
    const p = acciones.recibir(evento('a1', 'cambiar_precio', { producto: '7790001', precio: 1750 }, true));
    await asentar();
    ctrl.expectOne((r) => r.url === `${api}business/asistente/acciones/datos`)
      .flush({ motivo: 'x', candidatas: ['Centro', 'Norte'] }, { status: 409, statusText: 'Conflict' });
    await p;
    expect(resultados[0]).toEqual({ id: 'a1', ok: false, texto: 'Hay que decir en qué sucursal: Centro, Norte (o en todas).' });
  });

  it('cancelar una tarjeta se cuenta como no hecho', async () => {
    const p = acciones.recibir(evento('a1', 'pedido_asesor', { texto: 'No me sugieras bajar las gaseosas' }, true));
    await p;
    const t = acciones.tarjetas()[0];
    expect(t.estado).toBe('lista');
    await acciones.descartar(t);
    expect(acciones.tarjetas().length).toBe(0);
    expect(resultados).toEqual([{ id: 'a1', ok: false, texto: 'Cancelado.' }]);
  });

  it('pedido_asesor: al confirmar va a preferencias, marcado', async () => {
    await acciones.recibir(evento('a1', 'pedido_asesor', { texto: 'No me sugieras bajar las gaseosas' }, true));
    const c = acciones.confirmar(acciones.tarjetas()[0]);
    await asentar();
    const post = ctrl.expectOne(`${api}business/advisor/preferencias`);
    expect(post.request.headers.get('X-Origen')).toBe('asistente');
    expect(post.request.body).toEqual({ businessAccountId: 5, texto: 'No me sugieras bajar las gaseosas' });
    post.flush({ preferencias: [] });
    await c;
    expect(resultados[0].ok).toBeTrue();
  });

  it('testigo: con el tope lleno no se ofrece marcar', async () => {
    const p = acciones.recibir(evento('a1', 'testigo', { producto: '7790001', marcar: true }, true));
    await asentar();
    ctrl.expectOne((r) => r.url === `${api}business/asistente/acciones/datos`).flush(datos({ zona: null, familia: null }));
    await asentar();
    ctrl.expectOne((r) => r.url === `${api}business/advisor/key-products`)
      .flush({ tablaLista: true, confirmados: 150, maximo: 150, metaPct: 0, umbralBajarRestoPct: 0, resumen: null, items: [] });
    await p;
    expect(acciones.tarjetas()[0].estado).toBe('error');
    expect(resultados[0].texto).toContain('el tope');
  });

  it('tarea_carteles: abre el alta de la tarea armada, sin tarjeta', async () => {
    await acciones.recibir(evento('a1', 'tarea_carteles', { productos: ['7790001', '7790002'] }));
    expect(router.navigate).toHaveBeenCalledWith(['/tareas'], jasmine.objectContaining({
      queryParams: { eans: '7790001,7790002', origen: 'carteles' },
    }));
    expect(resultados[0].ok).toBeTrue();
    expect(acciones.tarjetas().length).toBe(0);
  });
});
