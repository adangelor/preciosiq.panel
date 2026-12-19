import { Diccionario } from './idioma';

// BP-433 (19-dic-2026) -- diccionario chino de "Quién movió primero cerca tuyo" en el Historial de precio. Reglas y
// glosario en core/idioma-zh.ts (cadena 连锁超市, sucursal 门店). Los nombres de las cadenas no se traducen.
export const ZH_HISTORIAL: Diccionario = {
  exactos: {
    'Quién movió primero cerca tuyo': '附近谁率先调价',
    'Radio:': '半径：',
    '· últimos 30 días': '· 最近 30 天',
    'Mirando qué hicieron las cadenas de cerca…': '正在查看附近连锁超市的动态…',
    'No pudimos ver qué hicieron las cadenas de cerca.': '无法获取附近连锁超市的动态。',
    'Tu sucursal no tiene la ubicación cargada, así que no sabemos qué cadenas tiene cerca.':
      '您的门店尚未设置位置，因此无法确定附近有哪些连锁超市。',
    'lo bajó': '降价',
    'lo subió': '涨价',
    'Lo siguieron:': '跟进的连锁超市：',
    'No lo siguieron:': '没有跟进：',
    'No hay otras cadenas cerca con este producto para comparar.': '附近没有其他销售此商品的连锁超市可供比较。',
  },
  conPartes: {
    // Con "pasó": el traductor solo toca textos con alguna palabra de 3 letras o más ("el 21/11 (de $1 a $2)" no la tiene).
    'el {0}: pasó de ${1} a ${2}.': '（{0}，从 ${1} 调至 ${2}）。',
    '{0} (el mismo día, {1} %)': '{0}（同一天，{1}%）',
    '{0} (al día siguiente, {1} %)': '{0}（第二天，{1}%）',
    '{0} ({1} días después, {2} %)': '{0}（{1} 天后，{2}%）',
    'Todavía no pasaron {0} días: puede que lo sigan.': '还不到 {0} 天：之后可能会跟进。',
    'Un cambio cuenta si el precio de la cadena se movió más de {0} %; seguirlo es moverse en el mismo sentido hasta {1} días después.':
      '连锁超市价格变动超过 {0}% 才算调价；在之后 {1} 天内朝同一方向调价即为跟进。',
    'Precio de lista informado al SEPA. Cadenas con este producto a {0} km o menos: {1} ({2} sucursales).':
      '依据向 SEPA 申报的标价。半径 {0} 公里内销售此商品的连锁超市：{1} 家（{2} 家门店）。',
    'No hay cadenas con este producto a {0} km o menos. Probá con un radio más grande.':
      '半径 {0} 公里内没有销售此商品的连锁超市。请尝试扩大半径。',
    'Ninguna cadena de cerca ({0}) cambió su precio más de {1} % en estos 30 días.':
      '附近的连锁超市（{0} 家）在这 30 天内价格变动均未超过 {1}%。',
  },
};
