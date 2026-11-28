import { HttpErrorResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from './auth';

// Sin esto, cualquier ruta protegida (alta de comercio, dashboard, etc.) se renderizaba
// igual y recien fallaba al primer POST/GET con 401 -- ahora manda directo a /login si
// no hay sesion.
//
// E1.8 (16-ago-2026) -- hasValidSession() en vez de getAccessToken(): un token vencido
// (presente en localStorage pero con "exp" pasado) antes pasaba el guard igual y recien
// fallaba en el primer request real. Ahora un token vencido manda a /login como si no
// hubiera sesion.
//
// BP-365 (28-nov-2026) -- dos cambios:
//   - returnUrl, como DistribucionIQ (E4.7): antes mandaba a /login sin decir de donde venia, y despues del ingreso iba
//     siempre a /dashboard o /alta. Quien abria un link de invitacion sin sesion la perdia.
//   - token vencido pero con refresh: se renueva antes de entrar. Sin esto, con un token de 2 horas, todo el que vuelve
//     despues de un rato caeria en el ingreso. Si el backend rechaza el refresh, al ingreso; sin red, pasa y decide
//     el interceptor.
export const authGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  const router = inject(Router);
  const alIngreso = () => router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });

  if (authService.hasValidSession()) {
    return true;
  }
  if (!authService.getRefreshToken()) {
    return alIngreso();
  }
  return authService.renovarSesion().pipe(
    map(() => true),
    catchError((e: unknown) => {
      if (e instanceof HttpErrorResponse && (e.status === 401 || e.status === 400)) {
        authService.logout();
        return of(alIngreso());
      }
      return of(true);
    })
  );
};

// BP-282 (3-nov-2026) -- si el admin le blanqueo la contraseña, no deja pasar de "Cambiar contraseña" hasta que elija
// una propia. Va como canActivate (la primera entrada) y canActivateChild del shell (la navegacion entre pantallas).
// Es una ayuda de la interfaz: la API no frena nada mientras tanto.
export const RUTA_CAMBIAR_CONTRASENA = '/perfil/cambiar-contrasena';

export const cambioObligadoGuard: CanActivateFn = (_route, state) => {
  const authService = inject(AuthService);
  if (!authService.debeCambiarContrasena() || state.url.startsWith(RUTA_CAMBIAR_CONTRASENA)) return true;
  return inject(Router).createUrlTree([RUTA_CAMBIAR_CONTRASENA], { queryParams: { volver: state.url } });
};
