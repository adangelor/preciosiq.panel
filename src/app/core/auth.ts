import { HttpClient } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, finalize, map, shareReplay, tap, throwError, timeout } from 'rxjs';
import { environment } from '../../environments/environment';
import {
  ChangePasswordRequest,
  ChangePasswordResponse,
  ForgotPasswordRequest,
  ForgotPasswordResponse,
  GoogleLoginRequest,
  GoogleLoginResponse,
  PasswordLoginRequest,
  PasswordLoginResponse,
  RegisterRequest,
  RegisterResponse,
  ResetPasswordRequest,
  ResetPasswordResponse,
  StartOtpRequest,
  StartOtpResponse,
  VerifyOtpRequest,
  VerifyOtpResponse,
} from './auth.models';

// Login del panel: tres caminos, mismo resultado (accessToken/refreshToken/user) --
// contraseña (default), OTP por mail o Google. El token queda en localStorage para
// que el interceptor (ver auth-interceptor.ts) lo agregue como Bearer.
const ACCESS_TOKEN_KEY = 'retailiq.accessToken';
const REFRESH_TOKEN_KEY = 'retailiq.refreshToken';
// BP-282 -- "tiene que cambiar la contraseña" (la blanqueo el admin). La pone el login o el perfil; la saca el cambio.
const DEBE_CAMBIAR_KEY = 'retailiq.debeCambiarContrasena';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly identityUrl = `${environment.apiBaseUrl}identity`;

  readonly isAuthenticated = signal(this.hasValidSession());

  // E10.5 (18-ago-2026) -- "Admins" ya existe como rol de ASP.NET Identity en el
  // backend (Database/Make_Admin.sql, policy "AdminsOnly") y TokenService.cs ya mete
  // los roles del usuario como claims en el JWT -- esto solo lee ese claim del lado
  // del cliente para poder mostrar/ocultar la pantalla de admin (AdminBusinessAccountEndpoints.cs
  // igual revalida todo server-side; esto es SOLO para no mostrar un link que va a
  // devolver 403 si el usuario no es admin).
  readonly isAdmin = signal(this.hasRole('Admins'));

  startOtp(request: StartOtpRequest): Observable<StartOtpResponse> {
    return this.http.post<StartOtpResponse>(`${this.identityUrl}/StartOtp`, request);
  }

  verifyOtp(request: VerifyOtpRequest): Observable<VerifyOtpResponse> {
    return this.http
      .post<VerifyOtpResponse>(`${this.identityUrl}/VerifyOtp`, request)
      .pipe(tap((response) => this.storeSession(response)));
  }

  googleLogin(request: GoogleLoginRequest): Observable<GoogleLoginResponse> {
    return this.http
      .post<GoogleLoginResponse>(`${this.identityUrl}/google-login`, request)
      .pipe(tap((response) => this.storeSession(response)));
  }

  register(request: RegisterRequest): Observable<RegisterResponse> {
    return this.http
      .post<RegisterResponse>(`${this.identityUrl}/register`, request)
      .pipe(tap((response) => this.storeSession(response)));
  }

  passwordLogin(request: PasswordLoginRequest): Observable<PasswordLoginResponse> {
    return this.http
      .post<PasswordLoginResponse>(`${this.identityUrl}/login`, request)
      .pipe(tap((response) => this.storeSession(response)));
  }

  forgotPassword(request: ForgotPasswordRequest): Observable<ForgotPasswordResponse> {
    return this.http.post<ForgotPasswordResponse>(`${this.identityUrl}/forgot-password`, request);
  }

  resetPassword(request: ResetPasswordRequest): Observable<ResetPasswordResponse> {
    return this.http
      .post<ResetPasswordResponse>(`${this.identityUrl}/reset-password`, request)
      .pipe(tap(() => this.marcarDebeCambiar(false)));
  }

  // BP-282 (3-nov-2026) -- cambiar la contraseña sabiendo la actual, sin mail.
  changePassword(request: ChangePasswordRequest): Observable<ChangePasswordResponse> {
    return this.http
      .post<ChangePasswordResponse>(`${this.identityUrl}/change-password`, request)
      .pipe(tap(() => this.marcarDebeCambiar(false)));
  }

  /** BP-282 -- true: el admin le blanqueo la contraseña y el panel no deja pasar de "Cambiar contraseña". */
  debeCambiarContrasena(): boolean {
    return localStorage.getItem(DEBE_CAMBIAR_KEY) === '1';
  }

  marcarDebeCambiar(debe: boolean): void {
    if (debe) localStorage.setItem(DEBE_CAMBIAR_KEY, '1');
    else localStorage.removeItem(DEBE_CAMBIAR_KEY);
  }

  getAccessToken(): string | null {
    return localStorage.getItem(ACCESS_TOKEN_KEY);
  }

  getRefreshToken(): string | null {
    return localStorage.getItem(REFRESH_TOKEN_KEY);
  }

  // E1.8 (16-ago-2026) -- pedido explicito de Andres: "si tiene token y es valido".
  // authGuard (y ahora guestGuard) usaban solo "hay un token en localStorage" como
  // sinonimo de sesion valida -- un token vencido pasaba igual y recien fallaba al
  // primer 401 real contra la API. Esto decodifica el JWT (sin verificar firma, eso
  // solo lo puede hacer el backend) y chequea el claim "exp" contra la hora local.
  hasValidSession(): boolean {
    const token = this.getAccessToken();
    return token !== null && !this.isTokenExpired(token);
  }

  private isTokenExpired(token: string): boolean {
    const payload = this.decodeJwtPayload(token);
    if (!payload || typeof payload.exp !== 'number') {
      // Sin "exp" decodificable: no podemos asegurar que vencio -- se trata como
      // valido y que el interceptor/401 real corte la sesion si el backend lo rechaza.
      return payload === null;
    }
    return payload.exp * 1000 <= Date.now();
  }

  private decodeJwtPayload(token: string): { exp?: number; role?: string | string[] } | null {
    try {
      const base64Url = token.split('.')[1];
      if (!base64Url) return null;
      const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
      const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
      return JSON.parse(atob(padded));
    } catch {
      return null; // token corrupto/no parseable -- tratarlo como invalido
    }
  }

  // ------------------------------------------------------------------ renovación (BP-365)
  // 28-nov-2026 -- igual que DistribucionIQ, la caja (BP-363) y buscaprecios.app (BP-18). Antes el refresh se guardaba
  // y nadie lo usaba: con el token vencido, cada pantalla mostraba "No se pudo cargar..." sin decir que había que volver
  // a entrar. Hoy el token dura 365 días (TokenService), así que no se notaba; esto es lo que permite achicarlo (BP-362).
  private readonly router = inject(Router);
  private renovacionEnCurso$: Observable<string> | null = null;

  /**
   * Pide un access token nuevo con el refresh guardado. Cada renovación ROTA el refresh (el viejo deja de servir), así
   * que hay UNA sola en curso y todas las requests la esperan.
   */
  renovarSesion(): Observable<string> {
    if (this.renovacionEnCurso$) return this.renovacionEnCurso$;
    const refreshToken = this.getRefreshToken();
    if (!refreshToken) return throwError(() => new Error('No hay refresh token guardado'));
    this.renovacionEnCurso$ = this.http
      .post<{ accessToken: string; refreshToken?: string }>(`${this.identityUrl}/RefreshToken`, { refreshToken })
      .pipe(
        timeout(15000),
        map((r) => {
          if (!r?.accessToken) throw new Error('RefreshToken respondió sin accessToken');
          localStorage.setItem(ACCESS_TOKEN_KEY, r.accessToken);
          if (r.refreshToken) localStorage.setItem(REFRESH_TOKEN_KEY, r.refreshToken);
          this.isAuthenticated.set(true);
          this.isAdmin.set(this.hasRole('Admins'));   // los roles vienen en el token nuevo
          return r.accessToken;
        }),
        finalize(() => (this.renovacionEnCurso$ = null)),
        shareReplay({ bufferSize: 1, refCount: false })
      );
    return this.renovacionEnCurso$;
  }

  /** El backend rechazó el refresh: se cierra y se manda al ingreso, que vuelve a esta pantalla después de entrar. */
  cerrarSesionVencida(): void {
    if (!this.getAccessToken() && !this.getRefreshToken()) return;
    const volver = this.router.url;
    this.logout();
    void this.router.navigate(['/login'], {
      queryParams: { vencida: 1, ...(volver && !volver.startsWith('/login') ? { returnUrl: volver } : {}) },
    });
  }

  // E10.5 -- TokenService.cs manda los roles como Claim(ClaimTypes.Role, ...), que el
  // JwtSecurityTokenHandler serializa en el JWT bajo la clave corta "role" (uno solo
  // como string, dos o mas como array -- por eso el chequeo cubre ambos casos).
  private hasRole(role: string): boolean {
    const token = this.getAccessToken();
    if (!token) return false;
    const payload = this.decodeJwtPayload(token);
    if (!payload?.role) return false;
    return Array.isArray(payload.role) ? payload.role.includes(role) : payload.role === role;
  }

  logout(): void {
    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(DEBE_CAMBIAR_KEY);
    this.isAuthenticated.set(false);
    this.isAdmin.set(false);
  }

  private storeSession(response: VerifyOtpResponse | GoogleLoginResponse): void {
    localStorage.setItem(ACCESS_TOKEN_KEY, response.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, response.refreshToken);
    this.marcarDebeCambiar(response.user?.debeCambiarContrasena === true);   // BP-282
    this.isAuthenticated.set(true);
    this.isAdmin.set(this.hasRole('Admins'));
  }
}
