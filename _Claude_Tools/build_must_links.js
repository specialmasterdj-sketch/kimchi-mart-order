/* build_must_links.js — Must-Stock Items ↔ 오더센터 보조 자료 (2026-12-18 사장님 "1단계 시작": 모든 ❌ Out 이 오더 화면에 뜨게)
 *   node _Claude_Tools/build_must_links.js <kfood-guide 폴더>      ← build_top1000_map.py 다음에 돌린다
 *   ① top1000-link-extra.json (사람이 이름·용량까지 대조한 추가 연결) 을 top1000-map.json 에 얹는다
 *   ② top1000-img.json  = { 벤더: { 품번: 사진 } }
 *   ③ must-info.json    = { vn:[POS 거래처], ov:{POS 거래처: 오더센터 벤더}, i:{ 바코드숫자: [거래처번호, 사진] } } — 벤더 품번이 아직 없는 품목
 *   사진 머리글자: 'k:' kfood-guide/ · 'p:' 플래노그램 · 그 밖 = 이 앱 폴더 또는 https */
const fs = require('fs'), vm = require('vm'), path = require('path'), cp = require('child_process');
const ROOT = path.join(__dirname, '..'), KF = process.argv[2], R = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const ls = (d, p) => new Set(cp.execFileSync('git', ['-c', 'core.quotepath=off', '-C', d, 'ls-tree', '-r', '--name-only', 'HEAD', p], { encoding:'utf8', maxBuffer:1 << 28 }).split(/\r?\n/));
const O = ls(ROOT, 'images'), K = ls(KF, 'top500/photos');
const ctx = { console, document:{ addEventListener(){}, getElementById(){ return null; } }, setTimeout(){}, location:{} }; ctx.window = ctx; vm.createContext(ctx);
for (const f of ['products.js', 'pulmuone_products.js', 'rheebros_products.js', 'hanmi_products.js', 'cj_products.js', 'seoul_extra.js', 'seoul_new.js', 'vendor_barcodes.js'])
  vm.runInContext(R(f).replace(/^(const|let) /gm, 'var '), ctx);
vm.runInContext(R('wismettac.html').split('\n').find(l => l.startsWith('const PRODUCTS = [')).replace('const ', 'var '), ctx);
const cat = {};
const add = (v, l) => { for (const p of l || []) { const u = p && p.image, k = v + '::' + (p && p.id); if (!u || cat[k]) continue; if (!/^https?:/.test(u) && !O.has(decodeURI(u).split('?')[0])) continue; cat[k] = u; } };
add('rhee_full', ctx.RHEE_PRODUCTS); add('wang', ctx.HANMI_PRODUCTS); add('wang', ctx.CJ_PRODUCTS); add('wismettac', ctx.PRODUCTS); add('seoul_trading', ctx.__SEOUL_EXTRA); add('seoul_trading', ctx.__SEOUL_NEW);
for (const [v, o] of Object.entries(ctx.VENDORS)) add(v, o.products);
ctx.VENDORS.pulmuone = ctx.VENDORS.pulmuone || { products:ctx.PULMUONE_ITEMS.map(x => ({ id:String(x.plu), name:x.en, nameKr:x.ko, size:x.unit, image:x.image })) };

// 🥬 남대문 = namdaemun.html 의 모든 칸 (자연나라·오뚜기·풀무원·청정원·샘표 포함). 품번 = plu, 없으면 영문 이름 (namdaemun.html kmMustCart 와 같은 규칙)
const NDM = [], ndmBar = {}; { const c = { console, document:ctx.document, setTimeout(){}, location:{} }; c.window = c; vm.createContext(c);
  for (const f of ['jayone_products.js', 'ottogi_products.js', 'pulmuone_products.js', 'chungjungone_products.js', 'sempio_products.js']) vm.runInContext(R(f).replace(/^(const|let) /gm, 'var '), c);
  const h = R('namdaemun.html'), e = h.indexOf('// ============ BRANCHES'), s = h.lastIndexOf('<script>', e) + 8; vm.runInContext(h.slice(s, e).replace(/^(const|let) /gm, 'var '), c);
  // 포장 표기를 '박스/속포장/용량' 으로 맞춘다: 'Jayone 4X120G · 8/Box' → 8/4/120G · '500g*20' → 20/500g
  const pk0 = x => { const u = String(x.unit || ''); let m = u.match(/([\dXx.]+\s*(?:KG|G|ML|LB|OZ|L))\s*·\s*(\d+)\/Box/i); if (m) return m[2] + '/' + m[1].replace(/x/gi, '/'); m = u.match(/^([\d.]+\s*(?:KG|G|ML|L))\s*\*\s*(\d+)$/i); if (m) return m[2] + '/' + m[1]; m = u.match(/^(\d+)\s*PC\/(\d+)$/i); if (m) return m[2] + '/' + m[1] + 'PC'; return /\d\/[\d.]+ *(KG|G|ML|L|OZ)/i.test(u) ? u : /\d *(KG|G|ML|L|OZ|LB)/i.test(x.en) ? x.en : u; };
  for (const sec of c.SECTIONS) for (const x of sec.items || []) { const id = String(x.plu || x.en || ''); if (!id) continue; NDM.push({ id, name:x.en, nameKr:x.ko, size:pk0(x), image:x.image }); const b = x.barcode || (sec.id === 'ottogi' ? x.plu : ''); if (b) ndmBar[id] = b; } }
ctx.VENDORS.namdaemun = { products: NDM }; const ndmIds = new Set(NDM.map(x => x.id)); add('namdaemun', NDM);

const dig = c => String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, '');
const BR = ['MIAMI', 'PEMBROKE_PINES', 'HOLLYWOOD', 'CORAL_SPRINGS', 'LASOLAS'];
const items = (d, b) => { const f = path.join(KF, d, b + '.json'); return fs.existsSync(f) ? J(f).items || [] : []; };
const alc = items('top1000', 'alcohol');
const info = {};   // 바코드숫자 → { n, v, g, c:{지점:코드} }
const put = (p, b) => { const d = dig(p.code); if (!d) return; const x = info[d] = info[d] || { n:'', v:'', g:'', c:{} }; x.n = x.n || p.name || ''; x.v = x.v || String(p.vendor || '').trim().toUpperCase(); x.g = x.g || p.img || ''; (b ? [b] : BR).forEach(y => { if (!x.c[y]) x.c[y] = p.code; }); };
for (const b of BR) items('top1000', b).forEach(p => put(p, b));
alc.forEach(p => put(p));
const must = new Set(Object.keys(info));
items('box3000', 'MIAMI').concat(items('slow9500', 'MIAMI')).forEach(p => put(p));

// ① 추가 연결
const map = J(path.join(ROOT, 'top1000-map.json')); for (const p in map.vendors.namdaemun || {}) if (!ndmIds.has(p)) delete map.vendors.namdaemun[p];   // 옛 품번(products.js)은 남대문 화면에 없다
const ex = J(path.join(ROOT, 'top1000-link-extra.json')).vendors; let nx = 0;
for (const [v, m] of Object.entries(ex)) for (const [pid, iid] of Object.entries(m)) { if ((map.vendors[v] = map.vendors[v] || {})[pid]) continue; const x = info[iid.slice(1)]; if (!x) continue; map.vendors[v][pid] = iid; map.names[iid] = map.names[iid] || [x.n, '']; map.codes[iid] = map.codes[iid] || x.c; nx++; }
/* ①-2 2026-12-21 사장님 "머스트 스탁 아이템을 눌렀을 때 자동으로 오더센터로 연결, 여러 밴더가 팔면 모두에게"
     vendor_barcodes.js(POS·카탈로그 바코드 2.2만 쌍)로 5개 지점 상품 전체(1000 + 주류 + 3000 + 9500)를 잇는다.
     · 한 품번에 매장 상품이 여럿(낱개·묶음)이면 첫째는 vendors, 나머지는 more. 상태는 따로, 주문은 함께
     · 끝자리(체크디지트)만 있고 없는 같은 상품은 same 으로 하나
     · top1000-link-bad.json = 사람이 이름을 보고 틀렸다고 확인한 연결 (쌍둥이 코드까지 뺀다) */
const chk = b => { let s = 0; for (let i = 0; i < b.length; i++) s += +b[b.length - 1 - i] * (i % 2 ? 1 : 3); return (10 - s % 10) % 10; };
const exj = J(path.join(ROOT, 'top1000-link-extra.json')), badList = new Set();
const twin = d => { const o = []; if (info[d + chk(d)]) o.push(d + chk(d)); const b = d.slice(0, -1); if (b.length > 5 && info[b] && chk(b) === +d.slice(-1)) o.push(b); return o; };
for (const [v, m] of Object.entries(J(path.join(ROOT, 'top1000-link-bad.json')).vendors)) for (const [p, ds] of Object.entries(m)) ds.forEach(d => [d, d + chk(d), chk(d.slice(0, -1)) === +d.slice(-1) ? d.slice(0, -1) : ''].forEach(x => x && badList.add(v + '::' + p + '::' + x)));
const WRONG_ID = new Set(['rhee_full::19972K', 'walong::3604314', 'two_bros_food::JTA004', 'two_bros_food::FJT-103', 'wang::1020763', 'haitai::HT236551', 'wang::01015', 'walong::3604494', 'wang::08201', 'well_luck::91182', 'two_bros_food::HKT907', 'two_bros_food::KMN301', 'eastern_wine::3904']);   // 벤더·POS 쪽 바코드가 틀린 품번 (build_order_barcodes.js 와 같은 목록)
const pids = {}, padd = (v, l) => { for (const p of l || []) if (p && p.id != null) (pids[v] = pids[v] || new Map()).set(String(p.id), p); };
padd('rhee_full', ctx.RHEE_PRODUCTS); padd('wang', ctx.HANMI_PRODUCTS); padd('wang', ctx.CJ_PRODUCTS); padd('wismettac', ctx.PRODUCTS); padd('seoul_trading', ctx.__SEOUL_EXTRA); padd('seoul_trading', ctx.__SEOUL_NEW);
for (const [v, o] of Object.entries(ctx.VENDORS)) padd(v, o.products);
const links = {}, link = (v, p, d) => { if (v === 'namdaemun' && !ndmIds.has(p)) return; if (!badList.has(v + '::' + p + '::' + d)) { const a = (links[v] = links[v] || {})[p] = links[v][p] || []; if (a.indexOf('c' + d) < 0) a.push('c' + d); } };
for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) { if (i[0] !== 'c') { (links[v] = links[v] || {})[p] = [i]; continue; } link(v, p, i.slice(1)); }
for (const [v, m] of Object.entries(exj.more || {})) for (const [p, ds] of Object.entries(m)) ds.forEach(i => link(v, p, i.slice(1)));
for (const [v, l] of Object.entries(pids)) for (const [p, x] of l) if (!WRONG_ID.has(v + '::' + p)) for (const b of [ctx.kmVbc.find(v, p), x.upc || x.barcode, v === 'namdaemun' ? ndmBar[p] : '', v === 'fiko' ? p : '']) { const d = dig(b); if (d.length < 8) continue; (info[d] ? [d] : []).concat(twin(d)).forEach(y => link(v, p, y)); }
for (const p in links.pulmuone || {}) if (ndmIds.has(p)) links.pulmuone[p].forEach(i => link('namdaemun', p, i.slice(1)));   // 풀무원은 남대문 화면의 풀무원 칸에서도 산다
const same = {}; for (const d in info) { const t = twin(d).filter(x => x.length > d.length)[0]; if (t) same[t] = 'c' + d; }   // 끝자리 없는 쪽을 대표로
const canon = i => same[i.slice(1)] || i, old0 = map.vendors, oldN = map.names, oldC = map.codes; map.vendors = {}; map.more = {}; map.names = {}; map.codes = {};
for (const [v, m] of Object.entries(links)) for (const [p, a] of Object.entries(m)) {
  const o = old0[v] && old0[v][p], c = [...new Set((o && a.indexOf(o) >= 0 ? [o].concat(a) : a).map(canon))]; if (!c.length) continue;
  (map.vendors[v] = map.vendors[v] || {})[p] = c[0]; if (c.length > 1) (map.more[v] = map.more[v] || {})[p] = c.slice(1);
  c.forEach(i => { const x = info[i.slice(1)]; map.names[i] = oldN[i] || [x ? x.n : '', '']; });
}
for (const [i, c] of Object.entries(oldC)) if (map.names[canon(i)]) map.codes[canon(i)] = Object.assign({}, c, map.codes[canon(i)]);
map.same = {}; for (const [d, i] of Object.entries(same)) if (map.names[i]) map.same[d] = i;
map.alias = Object.fromEntries(Object.entries(map.alias || {}).map(([a, i]) => [a, canon(i)]));
for (const i in map.names) if (i[0] === 'c' && !must.has(i.slice(1)) && !oldN[i]) delete map.names[i];   // 나머지는 매장 목록의 이름을 쓴다 (용량)
map.asof = new Date().toISOString().slice(0, 10);
fs.writeFileSync(path.join(ROOT, 'top1000-map.json'), JSON.stringify(map));

// ② 사진
const pm = J(path.join(KF, 'top500/photos-map.json')), P = {}; for (const [c, s] of Object.entries(pm)) { const u = 'top500/photos/' + s + '.jpg'; if (K.has(u)) { P[c] = P[c] || u; P[dig(c)] = P[dig(c)] || u; } }
const ph = d => { for (const k of [d, d.slice(0, 11), d.slice(0, 12)]) if (P[k]) return 'k:' + P[k]; const g = (info[d] || {}).g || ''; return g.slice(0, 2) === 'o:' ? g.slice(2) : g.slice(0, 2) === 'u:' ? g.slice(2) : g.slice(0, 2) === 'x:' ? 'k:' + g.slice(2).replace(/^\.?\//, '') : g; };
const img = {}, sib = {}; for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) sib[i] = sib[i] || cat[v + '::' + p];
const xven = fs.existsSync(path.join(ROOT, 'must-vendors-extra.json')) ? J(path.join(ROOT, 'must-vendors-extra.json')) : {}; for (const d in info) if (!info[d].v && xven[d]) info[d].v = xven[d];   // 판매 보고서의 거래처 (상품 목록에 거래처가 빈 것)
let miss = 0; for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) { const u = cat[v + '::' + p] || (i[0] === 'c' && ph(i.slice(1))) || sib[i]; if (u) (img[v] = img[v] || {})[p] = u; else miss++; }
fs.writeFileSync(path.join(ROOT, 'top1000-img.json'), JSON.stringify(img));

// ③ 벤더 품번이 없는 품목 — POS 거래처 · 사진. 거래처 → 오더센터 벤더는 이미 연결된 품목들의 다수결(80% 이상, 5개 이상)
const linked = {}, lk = (i, v) => (linked[i] = linked[i] || new Set()).add(v); for (const [v, m] of Object.entries(map.vendors)) for (const i of Object.values(m)) lk(i, v); for (const [v, m] of Object.entries(map.more)) for (const a of Object.values(m)) a.forEach(i => lk(i, v)); for (const [d, i] of Object.entries(map.same)) linked['c' + d] = linked[i];
const vote = {}; for (const d in info) { const s = linked['c' + d], v = info[d].v; if (s && v) { const t = vote[v] = vote[v] || { n:0, by:{} }; t.n++; s.forEach(x => { t.by[x] = (t.by[x] || 0) + 1; }); } }
const ov = {}; for (const [v, t] of Object.entries(vote)) { const [x, n] = Object.entries(t.by).sort((a, b) => b[1] - a[1])[0]; if (t.n >= 5 && n / t.n >= 0.8) ov[v] = x; }
Object.assign(ov, { NDM:'namdaemun', 'WANG HANMI':'wang', HANMI:'wang', CJ:'wang', 'TWO BROS':'two_bros_food', 'K.C TRADING':'kc_trading', HAITAI:'haitai', 'GOLD COAST':'gold_coast', 'WEI CHUAN':'weichuan', PULMUONE:'pulmuone', EDEN:'eden', FRESHPOINT:'freshpoint', JB:'jb', KOCO:'koco_trading' }); for (const v in ov) if (!ctx.VENDORS[ov[v]] && !pids[ov[v]]) delete ov[v];   // 이름이 같은 거래처
const vn = [], vi = {}, out = {}; let mp = 0, mt = 0;
for (const d in info) { if (linked['c' + d]) continue; const x = info[d]; if (x.v && vi[x.v] == null) { vi[x.v] = vn.length; vn.push(x.v); } const u = ph(d); out[d] = u ? [x.v ? vi[x.v] : -1, u] : [x.v ? vi[x.v] : -1]; if (must.has(d)) { mt++; if (u) mp++; } }
fs.writeFileSync(path.join(ROOT, 'must-info.json'), JSON.stringify({ vn, ov, i:out }));
// ④ must-pack.json — 추천 수량 자료: pk{벤더:{품번:한 박스 판매단위 수}} · q{품목:[지점별 판매 개수]} (308일) · pv{품목: POS 거래처의 오더센터 벤더}
const { units } = require('./pack-units.js'), PR = {}, addp = (v, l) => { for (const p of l || []) PR[v + '::' + p.id] = PR[v + '::' + p.id] || p; };
addp('rhee_full', ctx.RHEE_PRODUCTS); addp('wang', ctx.HANMI_PRODUCTS); addp('wang', ctx.CJ_PRODUCTS); addp('wismettac', ctx.PRODUCTS); addp('seoul_trading', ctx.__SEOUL_EXTRA); addp('seoul_trading', ctx.__SEOUL_NEW);
for (const [v, o] of Object.entries(ctx.VENDORS)) addp(v, o.products);
const Q = {}; let days = 0;
BR.forEach((b, n) => { const seen = {}; for (const L of ['top1000', 'box3000', 'slow9500']) { const f = path.join(KF, L, b + '.json'); if (!fs.existsSync(f)) continue; const j = J(f); days = j.days || days; for (const p of j.items) { const d = dig(p.code); if (seen[d] || !p.qty) continue; seen[d] = 1; (Q[d] = Q[d] || [0, 0, 0, 0, 0])[n] = p.qty; } } });
const nmOf = i => (map.names[i] || [])[0] || (info[i.slice(1)] || {}).n || '', pk = {}, q = {}, pv = {}, unk = []; let np = 0, nn = 0;
for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) { const d = i.slice(1), x = PR[v + '::' + p] || {}, n = units(x.size || x.packSize || '', nmOf(i)); nn++; if (/^\s*EA\s*$/i.test(x.size || x.packSize || '')) (pk[v] = pk[v] || {})[p] = -1; else if (n) { (pk[v] = pk[v] || {})[p] = n; np++; } else unk.push(v + ' ' + p + ' | ' + nmOf(i) + ' | ' + (x.size || x.packSize || '')); [i].concat((map.more[v] || {})[p] || []).forEach(i => { const d = i.slice(1), dq = Q[d] || Q[d + chk(d)]; if (dq) q[i] = dq; const o = ov[(info[d] || {}).v]; if (o && map.vendors[o] && linked[i] && linked[i].has(o)) pv[i] = o; }); }
const wd = {}; for (const p of ctx.PRODUCTS) if (p.detailId && String(p.detailId) !== String(p.id)) wd[p.detailId] = p.id;   // 위스메택 장바구니는 detailId 로 저장된다
fs.writeFileSync(path.join(ROOT, 'must-pack.json'), JSON.stringify({ days, br: BR, pk, q, pv, wd }));
if (process.argv[3]) fs.writeFileSync(process.argv[3], unk.join('\n') + '\n#####\n' + Object.entries(pk).flatMap(([v, m]) => Object.entries(m).map(([p, n]) => n + ' <= ' + ((PR[v + '::' + p] || {}).size || (PR[v + '::' + p] || {}).packSize) + ' | ' + nmOf(map.vendors[v][p]) + ' | ' + v)).join('\n'));
console.log('입수 확인됨', np + '/' + nn, '· 판매량', Object.keys(q).length, '· POS 거래처', Object.keys(pv).length, '· 위스메택 번호', Object.keys(wd).length, fs.statSync(path.join(ROOT, 'must-pack.json')).size);
console.log('추가 연결', nx, '· 벤더 사진 없음', miss, '· 미연결 Must-Stock', mt, '(사진', mp + ')', '· must-info', Object.keys(out).length, fs.statSync(path.join(ROOT, 'must-info.json')).size);
console.log(ov); for (const b of BR) { const L = items('top1000', b); console.log(b, L.filter(p => linked['c' + dig(p.code)]).length + '/' + L.length); }
