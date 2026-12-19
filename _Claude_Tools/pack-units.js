/* pack-units.js — 벤더 포장 표기 + POS 이름 → "한 박스 = POS 판매 단위 몇 개" (2026-12-18 2단계 추천 수량)
 *   POS 이름의 용량·묶음 표시와 맞을 때만 숫자를 준다. 애매하면 0 (화면에는 '입수 확인') */
const G = { G:1, GR:1, GM:1, KG:1000, OZ:28.35, FZ:29.57, FLOZ:29.57, LB:453.6, LBS:453.6, ML:1, L:1000, LT:1000 };
const W = '(\\d+(?:\\.\\d+)?)\\s*(FL\\.?\\s*OZ|FLOZ|LBS?|OZ|FZ|KG|GR|GM|G|ML|LT|L)(?![A-Z])';
const wt = s => { const o = []; for (const m of String(s).toUpperCase().matchAll(new RegExp(W, 'g'))) { const u = m[2].replace(/[.\s]/g, ''); o.push(+m[1] * (G[u] || 1)); } return o; };
const near = (a, b) => a > 0 && b > 0 && Math.abs(a - b) / Math.max(a, b) < 0.16;
function packOf(name) {   // POS 이름의 묶음 수 (4PK · 6 PACK · 6X4 · 5PCS …)
  const s = String(name).toUpperCase(), a = [];
  for (const m of s.matchAll(/(\d+)\s*(?:-|\s)?(?:PACKS?|PKS?|PK|P|PCS?|PC|CT|EA|BTLS?|SHTS?|SHEETS?|BAGS?)(?![A-Z])/g)) a.push(+m[1]);
  for (const m of s.matchAll(/(?:^|\s)(\d+)\s*X\s*(\d+)/g)) { a.push(+m[1]); a.push(+m[2]); }
  return a.filter(n => n > 1);
}
function units(size, name) {
  let s = String(size || '').toUpperCase().replace(/\(8 IN CS\)/, '').replace(/\s*·.*$/, '');
  const nw = wt(name), np = packOf(name);
  let m = s.match(/^([BC])(\d+)\s+[\d.]+OZ(?:\s+(\d+)P)?/);                       // 맥주: B24 12OZ 6P
  if (m) { const n = +m[2], p = +m[3] || 1; if (p === 1) return np.length ? 0 : n; return np.includes(p) ? n / p : 0; }
  const bun = s.match(/\((\d+)\s*팩\s*[X×]\s*(\d+)\)/i) || String(size || '').match(/\((\d+)팩\s*[x×]\s*(\d+)\)/);
  s = s.replace(/\(.*?\)/g, ' ').replace(/FL\.?\s*OZ/g, 'OZ').replace(/[×]/g, 'X').replace(/(?<=[\dA-Z])X(?=\d)/g, ' X ').replace(/(?:BAGS|BTLS|BOXES|PACKS|CANS|CUPS|PCS)\s*\/\s*CS/g, '').trim();
  const uw = wt(s)[0] || 0;
  // 개수들 = 무게 단위가 안 붙은 숫자 (앞에서 뒤로)
  const body = s.replace(new RegExp(W, 'g'), ' @ ').replace(/^[^\d@]*(?=[\d@])/, '');
  let c = [...body.matchAll(/(?:^|[\s\/X@#])(\d+)(?=\s*(?:[\/X]|$|\s|@|BAGS|BTLS|BOXES|PC|CT|EA|P\b))/g)].map(x => +x[1]).filter(n => n > 0);
  if (/\d\s*PC\b|PCS\b/.test(s) && !uw && c.length === 2) { const ok = !np.length || np.includes(c[1]) || near(np[0], c[1]); return ok ? c[0] : c[0]; }
  if (c.length > 1 && c[c.length - 1] === 1) c.pop();
  if (bun) { if (np.includes(+bun[1])) return +bun[2]; return np.length ? 0 : c[0] || 0; }
  const same = nw.some(w => near(w, uw));
  if (c.length === 1) {
    const n = c[0]; if (n < 2 || n > 300) return 0;
    if (!uw) return 0;
    if (!nw.length) return np.length ? 0 : n;
    if (same) return n;
    if (np.some(p => nw.some(w => near(w * p, uw)))) return n;                    // 이름은 낱개 무게, 표기는 묶음 무게
    return 0;
  }
  if (c.length === 2) {
    const [a, b] = c; if (a < 1 || b < 1 || a * b > 600) return 0;
    if (np.includes(b)) return a;                                                  // 4PK 로 판다
    if (np.length) return 0;
    if (same) return b > 6 ? a * b : 0;                                            // 속포장 6개 이하면 묶음으로 파는지 낱개로 파는지 모른다 (파라타 5장 등)
    if (nw.some(w => near(w, uw * b))) return a;                                   // 안쪽 묶음 전체 무게로 적힌 이름
    return 0;
  }
  return 0;
}
module.exports = { units, packOf };
if (require.main === module) {
  const A = require('assert'), t = (s, n, e) => A.strictEqual(units(s, n), e, s + ' | ' + n + ' → ' + units(s, n));
  t('CS 20X2.80 OZ', 'NS CHOCHUNG U-GUA 2.83OZ', 20); t('CS 8X4X4.76 OZ', 'OTG JIN JAJJANG 4PK', 8); t('CS 5X10X7.70 OZ', 'SL ICE TEA SHINE MUSCAT FLV 230ML', 50);
  t('4/6/3.17OZ', 'SY BULDAK CARBO TOKPOKKI BOWL 179G', 0); t('4/4/4.23 oz', 'NS SHIN RAMEN NOODLES 4PK', 4); t('6/6/210g', 'CJ COOKED WHITE RICE 6PK', 6);
  t('MAMA 6/30/55 G', 'MAMA(CHAND CLEAR SOUP) 55G', 180); t('HUNSTY 10/40PCS/25G', 'HUNSTY VEGETABLE SPRING ROLLS 40PCS', 10); t('SPRING HOME 40/50 PC', 'TYJ SPRING ROLL 6INC 50SHT', 40);
  t('12/ 18 OZ', 'SHIRAKIKU OYSTER SAUCE 18OZ', 12); t('8/ 10/ 3.1 OZ', 'MEIJI ALMOND CHOCOLATE 1.05OZ', 0); t('86g x 12', 'NS BOWL NOODLES SPICY SHRIMP 86G', 12); t('80GX24', 'HT OREO CINNAMON BUN 80G', 24);
  t('12x36 G', 'TAO TEMPURA SEAWEED CHILI & LIME 369G', 0); t('400g x 30bags/cs', 'BAMBOO TREE RICE NOODLE SMALL 400G', 30); t('22bags x 70g x 1/cs', 'LAYS WAVE POTATO CHIP SPICY 70G', 22); t('480ml x 15btls/cs', 'GF 480ML', 15);
  t('20 x 375ml · 13.5%', 'SEOUL SOJU - STRAWBERRY 375ML', 20); t('24 x 375ml (6팩 x 4) · 12%', 'ANDONG SOJU MELON FLV 375ML', 24); t('24 x 355ml (6팩 x 4) · 4.6%', 'OB PREMIER BEER CAN 6P', 4);
  t('B24 12OZ 6P', 'TSINGTAO 6X4', 4); t('C12 22OZ', 'SAPPORO SILVER 22OZ', 12); t('B24 12OZ 12P', 'SAPPORO BLACK 12OZ', 0); t('16.5oz/24', 'POCAS BUBBLE TEA 490ML', 24); t('10/16/4.5g', 'DW SEAWEED 16PK', 10);
  t('EA', 'COCA COLA 500ML', 0); t('', 'X 1L', 0); t('375ml · 13%', 'BEKSEJU 375ML', 0); t('8/840g', 'CJ SAUCE 840G', 8); t('6/5LB(2.26KG)', 'WG RED PEPPER 5LB', 6); t('5/10/4.05FLOZ(120ML)', 'GINSENG DRINK 4.05 OZ', 50);
  t('24x5x80 G', 'KAWAN ROTI PARATHA PLAIN 80G', 0); t('16/4/80g', 'LOTTE CORN DOG 80G', 0);
  console.log('pack-units 테스트 통과');
}
