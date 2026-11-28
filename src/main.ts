import { registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

// BP-365 (28-nov-2026): todo el panel con formato argentino, como DistribucionIQ (25-nov); ver LOCALE_ID en app.config.ts.
registerLocaleData(localeEsAr, 'es-AR');

bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
