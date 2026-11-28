// BP-365 (28-nov-2026) -- el returnUrl que viene en la URL lo puede escribir cualquiera: solo se aceptan rutas de este
// panel ("/algo"), nunca "//otro-sitio" ni "https://...", para que un link armado no mande a otro sitio después de
// entrar.
export function destinoSeguro(url: string | null | undefined): string | null {
  if (!url || !url.startsWith('/') || url.startsWith('//') || url.startsWith('/\\')) return null;
  if (url.startsWith('/login') || url.startsWith('/registrarme')) return null;
  return url;
}
