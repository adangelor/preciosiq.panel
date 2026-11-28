import { HttpErrorResponse, HttpInterceptorFn, HttpRequest } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, switchMap, throwError } from 'rxjs';
import { environment } from '../../environments/environment';
import { AuthService } from './auth';

// Agrega el Bearer a los pedidos hacia nuestra propia API.
//
// BP-365 (28-nov-2026) -- y un 401 renueva la sesión y reintenta la request UNA vez (igual que la caja, BP-363, y
// buscaprecios.app, BP-18). Antes solo pegaba el token: con el token vencido cada pantalla mostraba "No se pudo
// cargar..." y nadie avisaba que había que volver a entrar.
//   - Una sola renovación aunque fallen varias requests juntas (AuthService.renovarSesion; el refresh rota).
//   - Si el backend rechaza el refresh (401/400): se cierra la sesión y se manda al ingreso, que vuelve a la pantalla.
//   - Si la renovación falla por red: no se cierra; la request devuelve su error de siempre.
//   - Las rutas de ingreso no se renuevan (un 401 ahí es "contraseña mal").
//   - El token va solo a apiBaseUrl. Antes iba a cualquier URL con "/api/" (por ejemplo, la de Omnivox de la landing).

const RUTAS_DE_SESION = [
  'identity/refreshtoken',
  'identity/login',
  'identity/register',
  'identity/startotp',
  'identity/verifyotp',
  'identity/google-login',
  'identity/forgot-password',
  'identity/reset-password',
];

const conToken = (req: HttpRequest<unknown>, token: string) =>
  req.clone({ setHeaders: { Authorization: `Bearer ${token}` } });

export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const authService = inject(AuthService);
  const token = authService.getAccessToken();
  const url = req.url.toLowerCase();

  if (!token || !url.startsWith(environment.apiBaseUrl.toLowerCase())) {
    return next(req);
  }
  const esDeSesion = RUTAS_DE_SESION.some((r) => url.includes(r));

  return next(conToken(req, token)).pipe(
    catchError((error: unknown) => {
      if (!(error instanceof HttpErrorResponse) || error.status !== 401 || esDeSesion) {
        return throwError(() => error);
      }

      // Otra request ya renovó mientras esta viajaba con el token viejo: reintentar con el nuevo.
      const actual = authService.getAccessToken();
      if (actual && actual !== token) {
        return next(conToken(req, actual));
      }

      return authService.renovarSesion().pipe(
        catchError((errorRenovacion: unknown) => {
          const rechazado =
            errorRenovacion instanceof HttpErrorResponse &&
            (errorRenovacion.status === 401 || errorRenovacion.status === 400);
          const sinRefresh = !(errorRenovacion instanceof HttpErrorResponse) && !authService.getRefreshToken();
          if (rechazado || sinRefresh) {
            authService.cerrarSesionVencida();
          }
          return throwError(() => error);
        }),
        // El reintento va directo a `next`: no vuelve a pasar por acá, así que es una sola vez.
        switchMap((nuevo) => next(conToken(req, nuevo)))
      );
    })
  );
};
