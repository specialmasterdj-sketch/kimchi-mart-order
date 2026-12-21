/* Must-Stock ↔ 오더센터 연결 시험 — node _Claude_Tools/test_must_links.js <kfood-guide 폴더>
   2026-12-21 사장님: LOW/OUT → 취급하는 모든 벤더에 자동으로 → 한 곳에서 주문하면 전부에서 사라짐 → 들어오면 처음부터 반복 */
const fs = require('fs'), path = require('path'), A = require('assert'), ROOT = path.join(__dirname, '..'), KF = process.argv[2];
const J = f => JSON.parse(fs.readFileSync(f, 'utf8')), ML = require('../must-link.js'), map = J(path.join(ROOT, 'top1000-map.json')), info = J(path.join(ROOT, 'must-info.json')), alc = J(path.join(KF, 'top1000/alcohol.json'));
const now = Date.now(), DAY = 864e5, ek = s => s.replace(/[.#$\[\]\/]/g, '_');
for (const b of ['MIAMI', 'PEMBROKE_PINES', 'HOLLYWOOD', 'CORAL_SPRINGS', 'LASOLAS']) {
  const list = J(path.join(KF, 'top1000', b + '.json')), run = (counts, ordered) => { const d = { map, store: b, counts, ordered: ordered || {}, list, info, alc, now }; return [d, ML.compute(d)]; };
  const all = {}; list.items.forEach(p => { all[p.code] = { k: 'none', kts: now - DAY }; });
  // ① 전부 OUT → 한 품목도 빠지지 않고 어딘가의 오더 목록에 뜬다
  const [, r] = run(all), shown = new Set(); r.rows.forEach(x => shown.add(x.nolink ? x.code : x.item));
  let miss = 0, dupN = 0, prob = 0; const itemRows = {}; r.rows.forEach(x => { if (!x.nolink) (itemRows[x.item] = itemRows[x.item] || []).push(x); });
  for (const p of list.items) { const vs = ML.vendorsOf(map, p.code), un = r.rows.some(x => x.nolink && x.code === p.code); if (!vs.length && !un) miss++;
    if (!vs.length) continue;
    // ② 그 상품 하나만 OUT → 취급 벤더 전부에 뜬다
    const one = { [p.code]: { k: 'none', kts: now - DAY } }, [d1, r1] = run(one), got = new Set(r1.rows.map(x => x.v + '::' + x.pid)); if (!vs.every(v => got.has(v[0] + '::' + v[1]))) { prob++; continue; }
    if (new Set(vs.map(v => v[0])).size > 1) { dupN++; if (!r1.rows.every(x => x.dup.length)) prob++; }
    // ③ 아무 한 벤더에 주문 → 모든 벤더에서 부족 목록이 사라지고(입고 대기) Must-Stock 표시도 🛒 로
    const v = vs[vs.length - 1], ord = { [ek(v[0] + '::' + v[1])]: { ts: now - 3600e3, q: 1 } }, [, r2] = run(one, ord); if (r2.rows.some(x => x.s !== 'wait')) prob++;
    if (ML.toOrder(d1, r1, v[0], [v[1]]).indexOf(p.code) < 0) prob++;
    // ④ 입고(rcv) 뒤 다시 OUT → 다시 모든 벤더에 뜬다
    const [, r3] = run({ [p.code]: { k: 'none', kts: now - 60e3, rcv: now - 1800e3 } }, ord); if (r3.rows.length !== r1.rows.length || r3.rows.some(x => x.s !== 'out')) prob++; }
  console.log(b, '품목', list.items.length, '· 어디에도 안 뜨는 것', miss, '· 중복 아이템', dupN, '· 규칙 어긋남', prob); A.equal(miss, 0); A.equal(prob, 0);
}
// 같은 벤더 줄이 두 번 나오지 않는다 · 보내기 직전 확인
const R = [{ v:'a', pid:'1', item:'x', s:'out' }, { v:'b', pid:'2', item:'x', s:'out' }, { v:'a', pid:'3', item:'y', s:'low' }, { v:'a', pid:'4', item:'z', s:'wait' }], main = { x:{ v:'b' }, y:{ v:'a' } };
let m = ML.missing(R, 'a', main, () => false); A.deepEqual([m.must.map(x => x.pid), m.also.map(x => x.pid)], [['3'], ['1']]);
m = ML.missing(R, 'a', main, p => p === '3'); A.equal(m.must.length, 0);
console.log('통과');
