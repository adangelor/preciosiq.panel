import { Diccionario } from './idioma';

// BP-430 bloque 2 (20-dic-2026) -- diccionario chino de "¿Bajó de verdad?" (los eventos contra las cadenas de cerca).
// Reglas y glosario en core/idioma-zh.ts (cadena 连锁超市, sucursal 门店). Los nombres de las cadenas, de los productos y de
// los eventos (Hot Sale, CyberMonday, Black Friday) no se traducen; "Navidad" sí.
export const ZH_EVENTOS: Diccionario = {
  exactos: {
    '¿Bajó de verdad?': '真的降价了吗？',
    'En cada evento (Hot Sale, CyberMonday, Black Friday, Navidad), qué hicieron las cadenas de cerca con lo que vendés: si lo bajaron de verdad contra el precio de un mes antes, si lo subieron antes para después "bajarlo", si lo subieron o si no lo tocaron.':
      '在每个促销活动（Hot Sale、CyberMonday、Black Friday、圣诞节）中，附近的连锁超市如何处理您销售的商品：是否比一个月前的价格真正降价，是否先涨价再“降价”，是否涨价，或是否没有变动。',
    'Cadenas a': '连锁超市范围',
    'Evento': '活动',
    'Viene desde el plan': '起始方案：',
    'Ver planes →': '查看方案 →',
    'Mirando qué hicieron las cadenas de cerca en el evento…': '正在查看附近连锁超市在活动中的动态…',
    'No pudimos ver qué hicieron las cadenas de cerca.': '无法获取附近连锁超市的动态。',
    'Todavía no hay eventos calculados. Apenas termine el cálculo del próximo evento lo vas a ver acá.':
      '目前还没有计算完成的活动。下一个活动计算完成后会显示在这里。',
    'Tu sucursal no tiene la ubicación cargada, así que no sabemos qué cadenas tiene cerca.':
      '您的门店尚未设置位置，因此无法确定附近有哪些连锁超市。',
    'Productos tuyos que movieron': '被调价的您的商品',
    'Bajaron de verdad': '真正降价',
    'Inflaron y bajaron': '先涨后降',
    'Subieron': '涨价',
    'Ninguna cadena de cerca movió lo que vendés en este evento.': '在此活动中，附近没有连锁超市调整您销售的商品价格。',
    'Por cadena': '按连锁超市',
    'Cadena de cerca': '附近的连锁超市',
    'Bajó de verdad': '真正降价',
    'Infló y bajó': '先涨后降',
    'Bajó poco': '小幅降价',
    'Subió': '涨价',
    'Sin cambios': '无变化',
    'Baja típica': '典型降幅',
    'Ver sus productos': '查看其商品',
    'De lo que bajó de verdad: la baja del medio contra un mes antes': '真正降价的商品：与一个月前相比的中位降幅',
    'Producto por producto': '逐个商品',
    'Todas las cadenas': '所有连锁超市',
    'Todo': '全部',
    'Qué hizo': '调价情况',
    'Buscar por producto o código': '按商品或条码搜索',
    'Nada con esos filtros.': '没有符合筛选条件的结果。',
    'Un mes antes': '一个月前',
    'Día anterior': '前一天',
    'Mínimo del evento': '活动最低价',
    'Último día': '最后一天',
    'El precio típico de 30 a 45 días antes (mediana de las sucursales de la cadena)': '30 至 45 天前的典型价格（该连锁超市各门店的中位数）',
    'El día anterior al evento': '活动前一天',
    'El más bajo durante el evento': '活动期间的最低价',
    'El último día del evento': '活动最后一天',
    'Contra un mes antes': '与一个月前相比',
    'Ver 50 más': '再显示 50 条',
    'El precio más bajo del evento quedó 5 % o más abajo del de un mes antes.': '活动最低价比一个月前低 5% 或以上。',
    'Lo subió 5 % o más en las semanas previas y en el evento quedó igual o más caro que un mes antes.':
      '活动前几周涨价 5% 或以上，活动期间价格与一个月前持平或更高。',
    'Bajó 3 % o más contra el día anterior, pero menos de 5 % contra un mes antes.': '比前一天降价 3% 或以上，但比一个月前降幅不到 5%。',
    'En el último día del evento quedó 3 % o más arriba del día anterior.': '活动最后一天的价格比前一天高 3% 或以上。',
    'Lo movió en el último mes y medio, pero no en el evento.': '最近一个半月有调价，但活动期间没有。',
    'Es lo que hizo cada cadena en el país (la mediana de sus sucursales que tienen el producto, 3 o más), no solo la sucursal de cerca. El precio es el que paga la gente: la promo informada si es menor que la lista. Coto no informa sus descuentos al SEPA.':
      '这是每家连锁超市在全国的做法（销售该商品的门店中位数，至少 3 家），而不只是附近的门店。价格为顾客实际支付的价格：若申报的促销价低于标价，则取促销价。Coto 不向 SEPA 申报折扣。',
    'Navidad 2026': '2026 圣诞节',
    'producto-cadena': '商品-连锁超市组合',
  },
  conPartes: {
    'Del {0} al {1}.': '{0} 至 {1}。',
    'en {0} cadenas ({1} producto-cadena)': '涉及 {0} 家连锁超市（{1} 个商品-连锁超市组合）',
    'Con datos hasta el {0}.': '数据截至 {0}。',
    'Cadenas a {0} km o menos: {1}.': '{0} 公里内的连锁超市：{1} 家。',
    '{0} km': '{0} 公里',
    'No hay cadenas a {0} km o menos. Probá con un radio más grande.': '{0} 公里内没有连锁超市。请尝试扩大半径。',
    'Se muestran los {0} productos con más movimiento; {1} más quedaron afuera.': '显示调价最多的 {0} 个商品；另有 {1} 个未显示。',
  },
};
