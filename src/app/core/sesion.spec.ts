import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ActivatedRouteSnapshot, Router, RouterStateSnapshot } from '@angular/router';
import { firstValueFrom, isObservable } from 'rxjs';
import { environment } from '../../environments/environment';
import { authInterceptor } from './auth-interceptor';
import { authGuard } from './auth-guard';
import { destinoSeguro } from './destino';

// BP-365 (28-nov-2026) -- renovación de sesión del panel: interceptor, guard y returnUrl.
const ACCESS = 'retailiq.accessToken';
const REFRESH = 'retailiq.refreshToken';

/** Un JWT de mentira con el "exp" pedido (la firma no se mira del lado del cliente). */
const jwt = (expSeg: number) =>
  'h.' + btoa(JSON.stringify({ exp: expSeg })).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_') + '.s';
const vigente = () => jwt(Math.floor(Date.now() / 1000) + 3600);
const vencido = () => jwt(Math.floor(Date.now() / 1000) - 60);

describe('sesión del panel (BP-365)', () => {
  const api = environment.apiBaseUrl;
  const refreshUrl = `${api}identity/RefreshToken`;
  let http: HttpClient;
  let ctrl: HttpTestingController;
  let navegar: jasmine.Spy;

  const limpiar = () => [ACCESS, REFRESH].forEach((k) => localStorage.removeItem(k));
  const sesion = (access: string | null, refresh: string | null = 'r1') => {
    if (access) localStorage.setItem(ACCESS, access);
    if (refresh) localStorage.setItem(REFRESH, refresh);
  };
  const correrGuard = (url: string) =>
    TestBed.runInInjectionContext(() =>
      authGuard({} as ActivatedRouteSnapshot, { url } as RouterStateSnapshot)
    );
  const resultado = async (r: unknown) => (isObservable(r) ? firstValueFrom(r) : r);

  beforeEach(() => {
    limpiar();
    navegar = jasmine.createSpy('navigate').and.resolveTo(true);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        {
          provide: Router,
          useValue: {
            url: '/invitacion/abc',
            navigate: navegar,
            createUrlTree: (cmds: unknown[], extras: unknown) => ({ cmds, extras }),
          },
        },
      ],
    });
    http = TestBed.inject(HttpClient);
    ctrl = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    ctrl.verify();
    limpiar();
  });

  // ------------------------------------------------------------------ interceptor
  it('un 401 renueva, guarda los tokens nuevos y reintenta con el nuevo', async () => {
    sesion('viejo');
    const p = firstValueFrom(http.get(`${api}business/accounts/me`));
    const primera = ctrl.expectOne(`${api}business/accounts/me`);
    expect(primera.request.headers.get('Authorization')).toBe('Bearer viejo');
    primera.flush(null, { status: 401, statusText: 'Unauthorized' });

    const renovar = ctrl.expectOne(refreshUrl);
    expect(renovar.request.body).toEqual({ refreshToken: 'r1' });
    renovar.flush({ accessToken: 'nuevo', refreshToken: 'r2' });

    const reintento = ctrl.expectOne(`${api}business/accounts/me`);
    expect(reintento.request.headers.get('Authorization')).toBe('Bearer nuevo');
    reintento.flush({ ok: true });

    expect(await p).toEqual({ ok: true });
    expect(localStorage.getItem(ACCESS)).toBe('nuevo');
    expect(localStorage.getItem(REFRESH)).toBe('r2');
  });

  it('dos 401 a la vez hacen UNA sola renovación', async () => {
    sesion('viejo');
    const a = firstValueFrom(http.get(`${api}a`));
    const b = firstValueFrom(http.get(`${api}b`));
    ctrl.expectOne(`${api}a`).flush(null, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne(`${api}b`).flush(null, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne(refreshUrl).flush({ accessToken: 'nuevo', refreshToken: 'r2' });
    ctrl.expectOne(`${api}a`).flush('A');
    ctrl.expectOne(`${api}b`).flush('B');
    expect(await a).toBe('A');
    expect(await b).toBe('B');
  });

  it('refresh rechazado: cierra la sesión y manda al ingreso con returnUrl y aviso', async () => {
    sesion('viejo');
    const p = firstValueFrom(http.get(`${api}x`));
    ctrl.expectOne(`${api}x`).flush(null, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne(refreshUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect((await p.catch((e) => e)).status).toBe(401);
    expect(localStorage.getItem(ACCESS)).toBeNull();
    expect(navegar).toHaveBeenCalledWith(['/login'], {
      queryParams: { vencida: 1, returnUrl: '/invitacion/abc' },
    });
  });

  it('renovación sin red: no cierra la sesión', async () => {
    sesion('viejo');
    const p = firstValueFrom(http.get(`${api}x`));
    ctrl.expectOne(`${api}x`).flush(null, { status: 401, statusText: 'Unauthorized' });
    ctrl.expectOne(refreshUrl).error(new ProgressEvent('error'), { status: 0 });
    expect((await p.catch((e) => e)).status).toBe(401);
    expect(localStorage.getItem(ACCESS)).toBe('viejo');
    expect(navegar).not.toHaveBeenCalled();
  });

  it('un 401 del ingreso no renueva (es "contraseña mal")', async () => {
    sesion('viejo');
    const p = firstValueFrom(http.post(`${api}identity/login`, {}));
    ctrl.expectOne(`${api}identity/login`).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect((await p.catch((e) => e)).status).toBe(401);
    ctrl.expectNone(refreshUrl);
  });

  it('el token no viaja a otros hosts aunque tengan "/api/" (Omnivox)', () => {
    sesion('viejo');
    http.get('https://omnivox.chat/api/v1/public/agenda').subscribe();
    const req = ctrl.expectOne('https://omnivox.chat/api/v1/public/agenda');
    expect(req.request.headers.has('Authorization')).toBeFalse();
    req.flush({});
  });

  // ------------------------------------------------------------------ guard
  it('guard: token vigente pasa sin pedir nada', async () => {
    sesion(vigente());
    expect(await resultado(correrGuard('/cobertura'))).toBeTrue();
    ctrl.expectNone(refreshUrl);
  });

  it('guard: token vencido con refresh renueva y pasa (no echa al que vuelve después de un rato)', async () => {
    sesion(vencido());
    const r = resultado(correrGuard('/cobertura'));
    ctrl.expectOne(refreshUrl).flush({ accessToken: vigente(), refreshToken: 'r2' });
    expect(await r).toBeTrue();
  });

  it('guard: refresh rechazado manda al ingreso con returnUrl', async () => {
    sesion(vencido());
    const r = resultado(correrGuard('/invitacion/abc'));
    ctrl.expectOne(refreshUrl).flush(null, { status: 401, statusText: 'Unauthorized' });
    expect(await r).toEqual({ cmds: ['/login'], extras: { queryParams: { returnUrl: '/invitacion/abc' } } } as never);
    expect(localStorage.getItem(REFRESH)).toBeNull();
  });

  it('guard: sin sesión manda al ingreso con returnUrl', async () => {
    expect(await resultado(correrGuard('/invitacion/abc'))).toEqual({
      cmds: ['/login'],
      extras: { queryParams: { returnUrl: '/invitacion/abc' } },
    } as never);
  });

  // ------------------------------------------------------------------ returnUrl
  it('destinoSeguro: solo rutas de este panel', () => {
    expect(destinoSeguro('/invitacion/abc')).toBe('/invitacion/abc');
    expect(destinoSeguro('/cobertura?x=1')).toBe('/cobertura?x=1');
    expect(destinoSeguro('https://otro.com')).toBeNull();
    expect(destinoSeguro('//otro.com')).toBeNull();
    expect(destinoSeguro('/\\otro.com')).toBeNull();
    expect(destinoSeguro('/login')).toBeNull();
    expect(destinoSeguro(null)).toBeNull();
    expect(destinoSeguro('')).toBeNull();
  });
});
