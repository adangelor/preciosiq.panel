import { TraductorDePantalla, juntarEspacios, patronDe } from './idioma';
import { DICCIONARIO_ZH } from './idioma-zh';

// BP-443: el traductor de la pantalla (core/idioma.ts).
describe('idioma: el traductor de la pantalla', () => {
  const t = new TraductorDePantalla({
    exactos: { 'Tu precio': '您的价格', 'Cadena': '连锁版', 'y': '和', 'Inteligencia de precios': '价格情报' },
    conPartes: {
      'Te ganan en {0} productos': '有 {0} 个商品比你便宜',
      'Página {0} de {1}': '第 {0} 页，共 {1} 页',
      '{0} de {1} cuentas': '{1} 个账户中的 {0} 个',
      'Tu precio{~0}': '您的价格{0}',
      '{0} producto{s}': '{0} 件商品',
      'PreciosIQ — {0}': 'PreciosIQ — {0}',
    },
  });

  it('junta los espacios como el navegador', () => {
    expect(juntarEspacios('  Tu\n     precio  ')).toBe('Tu precio');
    expect(t.traducir('\n   Tu   precio\n')).toBe('您的价格');
  });

  it('traduce textos exactos, también los cortos', () => {
    expect(t.traducir('Cadena')).toBe('连锁版');
    expect(t.traducir('y')).toBe('和');
  });

  it('deja null lo que no está', () => {
    expect(t.traducir('Coca-Cola 2,25 L')).toBeNull();
  });

  it('traduce con partes y respeta otro orden en el destino', () => {
    expect(t.traducir('Te ganan en 12 productos')).toBe('有 12 个商品比你便宜');
    expect(t.traducir('Página 3 de 10')).toBe('第 3 页，共 10 页');
    expect(t.traducir('4 de 9 cuentas')).toBe('9 个账户中的 4 个');
  });

  it('{~0} solo toma lo que no son letras (la flechita de orden)', () => {
    expect(t.traducir('Tu precio ▲')).toBe('您的价格 ▲');
    expect(t.traducir('Tu precio')).toBe('您的价格');
    expect(t.traducir('Tu precio promedio')).toBeNull();
  });

  it('{s} acepta singular y plural', () => {
    expect(t.traducir('1 producto')).toBe('1 件商品');
    expect(t.traducir('5 productos')).toBe('5 件商品');
  });

  it('una parte que cambia también se busca en el diccionario', () => {
    expect(t.traducir('PreciosIQ — Inteligencia de precios')).toBe('PreciosIQ — 价格情报');
  });

  it('patronDe guarda cuánto texto fijo tiene (los más largos se prueban primero)', () => {
    expect(patronDe('Tu precio{~0}', 'x').literal).toBe('Tu precio'.length);
  });

  it('traduce la página y lo que Angular agrega después, sin tocar lo marcado translate="no" ni los íconos', async () => {
    const raiz = document.createElement('div');
    raiz.innerHTML = `
      <p>Tu precio</p>
      <span translate="no">Tu precio</span>
      <mat-icon>Tu precio</mat-icon>
      <input placeholder="Tu precio">
      <p>Te ganan en <strong>3</strong> productos</p>`;
    document.body.appendChild(raiz);
    const tr = new TraductorDePantalla({ exactos: { 'Tu precio': '您的价格' }, conPartes: {} });
    tr.empezar(raiz);
    expect(raiz.querySelector('p')!.textContent).toBe('您的价格');
    expect(raiz.querySelector('span')!.textContent).toBe('Tu precio');
    expect(raiz.querySelector('mat-icon')!.textContent).toBe('Tu precio');
    expect(raiz.querySelector('input')!.getAttribute('placeholder')).toBe('您的价格');

    const nuevo = document.createElement('b');
    nuevo.textContent = 'Tu precio';
    raiz.appendChild(nuevo);
    const texto = raiz.querySelector('p')!.firstChild as Text;
    texto.nodeValue = 'Tu precio';   // Angular actualiza el mismo nodo
    await new Promise((r) => setTimeout(r));
    expect(nuevo.textContent).toBe('您的价格');
    expect(texto.nodeValue).toBe('您的价格');
    expect(tr.faltantes()).toContain('Te ganan en');
    tr.parar();
    raiz.remove();
  });

  it('el diccionario chino arma todos sus patrones y no tiene claves vacías', () => {
    expect(() => new TraductorDePantalla(DICCIONARIO_ZH)).not.toThrow();
    for (const [k, v] of Object.entries(DICCIONARIO_ZH.exactos)) {
      expect(k.trim().length).withContext(k).toBeGreaterThan(0);
      expect(v.trim().length).withContext(k).toBeGreaterThan(0);
    }
    for (const [k, v] of Object.entries(DICCIONARIO_ZH.conPartes)) {
      // Cada {n} del destino tiene que estar en el origen.
      for (const m of v.matchAll(/\{(\d+)\}/g)) {
        expect(new RegExp(`\\{~?${m[1]}\\}`).test(k)).withContext(k).toBeTrue();
      }
    }
  });
  it('traduce oración por oración cuando el texto entero no está, y deja en castellano las que no conoce', () => {
    const t = new TraductorDePantalla({
      exactos: {},
      conPartes: { 'Hace un mes costaba {0}.': '一个月前售价 {0}。', 'De {0} cadenas cerca, la mitad lo tiene a {1} o más.': '附近 {0} 家，一半在 {1} 或以上。' },
    });
    expect(t.traducir('Hace un mes costaba $ 3.850. De 3 cadenas cerca, la mitad lo tiene a $ 3.299 o más.')).toBe(
      '一个月前售价 $ 3.850。附近 3 家，一半在 $ 3.299 或以上。',
    );
    expect(t.traducir('Hace un mes costaba $ 10. Algo que no está.')).toBe('一个月前售价 $ 10。 Algo que no está.');
    expect(t.traducir('Nada conocido. Tampoco esto.')).toBeNull();
    // Un nombre con punto ("SH. Pantene") no es otra oración si separando no se traduce nada.
    const p = new TraductorDePantalla({ exactos: {}, conPartes: { 'La promo de {0} se lleva el {1} %.': '促销让 {0} 损失 {1}%。' } });
    expect(p.traducir('La promo de SH. Pantene x 400 ml. se lleva el 71 %.')).toBe('促销让 SH. Pantene x 400 ml. 损失 71%。');
  });

  it('una parte puede ser otra frase con partes (un nivel)', () => {
    const t = new TraductorDePantalla({
      exactos: {},
      conPartes: { 'En {0}, a {1} km, sale {2}.': '在 {0}（{1} 公里），售价 {2}。', '{0} (misma cadena)': '{0}（同一连锁）' },
    });
    expect(t.traducir('En Maxi (misma cadena), a 2 km, sale $ 2.200.')).toBe('在 Maxi（同一连锁）（2 公里），售价 $ 2.200。');
  });
});
