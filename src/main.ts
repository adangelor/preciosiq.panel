import { registerLocaleData } from '@angular/common';
import localeEsAr from '@angular/common/locales/es-AR';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { arrancarIdioma } from './app/core/idioma';

// BP-365 (28-nov-2026): todo el panel con formato argentino, como DistribucionIQ (25-nov); ver LOCALE_ID en app.config.ts.
registerLocaleData(localeEsAr, 'es-AR');

// BP-443: en chino, el diccionario y el traductor de la pantalla arrancan antes del primer dibujo (en castellano no hace nada).
arrancarIdioma()
  .catch((err) => console.error(err))
  .then(() => bootstrapApplication(App, appConfig))
  .catch((err) => console.error(err));
