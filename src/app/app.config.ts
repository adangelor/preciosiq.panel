import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { provideAnimationsAsync } from '@angular/platform-browser/animations/async';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth-interceptor';

// E1.7 (16-ago-2026) -- provideAnimationsAsync() hace falta para mat-sidenav (el drawer
// desliza con Angular Animations) -- mismo provider que ya usa distribucioniq.panel.
export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withInterceptors([authInterceptor])),
    provideAnimationsAsync(),
    // BP-365 (28-nov-2026): el pipe number sin locale salía en inglés (informe del Asesor: "1,234"). Como DistribucionIQ.
    { provide: LOCALE_ID, useValue: 'es-AR' },
  ],
};
