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
for (const f of ['products.js', 'pulmuone_products.js', 'rheebros_products.js', 'hanmi_products.js', 'cj_products.js', 'seoul_extra.js', 'seoul_new.js'])
  vm.runInContext(R(f).replace(/^(const|let) /gm, 'var '), ctx);
vm.runInContext(R('wismettac.html').split('\n').find(l => l.startsWith('const PRODUCTS = [')).replace('const ', 'var '), ctx);
const cat = {};
const add = (v, l) => { for (const p of l || []) { const u = p && p.image, k = v + '::' + (p && p.id); if (!u || cat[k]) continue; if (!/^https?:/.test(u) && !O.has(decodeURI(u).split('?')[0])) continue; cat[k] = u; } };
add('rhee_full', ctx.RHEE_PRODUCTS); add('wang', ctx.HANMI_PRODUCTS); add('wang', ctx.CJ_PRODUCTS); add('wismettac', ctx.PRODUCTS); add('seoul_trading', ctx.__SEOUL_EXTRA); add('seoul_trading', ctx.__SEOUL_NEW);
for (const [v, o] of Object.entries(ctx.VENDORS)) add(v, o.products);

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
const map = J(path.join(ROOT, 'top1000-map.json')), ex = J(path.join(ROOT, 'top1000-link-extra.json')).vendors; let nx = 0;
for (const [v, m] of Object.entries(ex)) for (const [pid, iid] of Object.entries(m)) { if ((map.vendors[v] = map.vendors[v] || {})[pid]) continue; const x = info[iid.slice(1)]; if (!x) continue; map.vendors[v][pid] = iid; map.names[iid] = map.names[iid] || [x.n, '']; map.codes[iid] = map.codes[iid] || x.c; nx++; }
fs.writeFileSync(path.join(ROOT, 'top1000-map.json'), JSON.stringify(map));

// ② 사진
const pm = J(path.join(KF, 'top500/photos-map.json')), P = {}; for (const [c, s] of Object.entries(pm)) { const u = 'top500/photos/' + s + '.jpg'; if (K.has(u)) { P[c] = P[c] || u; P[dig(c)] = P[dig(c)] || u; } }
const ph = d => { for (const k of [d, d.slice(0, 11), d.slice(0, 12)]) if (P[k]) return 'k:' + P[k]; const g = (info[d] || {}).g || ''; return g.slice(0, 2) === 'o:' ? g.slice(2) : g.slice(0, 2) === 'u:' ? g.slice(2) : g.slice(0, 2) === 'x:' ? 'k:' + g.slice(2).replace(/^\.?\//, '') : g; };
const img = {}, sib = {}; for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) sib[i] = sib[i] || cat[v + '::' + p];
let miss = 0; for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) { const u = cat[v + '::' + p] || (i[0] === 'c' && ph(i.slice(1))) || sib[i]; if (u) (img[v] = img[v] || {})[p] = u; else miss++; }
fs.writeFileSync(path.join(ROOT, 'top1000-img.json'), JSON.stringify(img));

// ③ 벤더 품번이 없는 품목 — POS 거래처 · 사진. 거래처 → 오더센터 벤더는 이미 연결된 품목들의 다수결(80% 이상, 5개 이상)
const linked = {}; for (const [v, m] of Object.entries(map.vendors)) for (const i of Object.values(m)) (linked[i] = linked[i] || new Set()).add(v);
const vote = {}; for (const d in info) { const s = linked['c' + d], v = info[d].v; if (s && v) { const t = vote[v] = vote[v] || { n:0, by:{} }; t.n++; s.forEach(x => { t.by[x] = (t.by[x] || 0) + 1; }); } }
const ov = {}; for (const [v, t] of Object.entries(vote)) { const [x, n] = Object.entries(t.by).sort((a, b) => b[1] - a[1])[0]; if (t.n >= 5 && n / t.n >= 0.8) ov[v] = x; }
Object.assign(ov, { NDM:'namdaemun', 'WANG HANMI':'wang', HANMI:'wang', CJ:'wang', 'TWO BROS':'two_bros_food', 'K.C TRADING':'kc_trading', HAITAI:'haitai', 'GOLD COAST':'gold_coast', 'WEI CHUAN':'weichuan', PULMUONE:'pulmuone', EDEN:'eden', FRESHPOINT:'freshpoint', JB:'jb', KOCO:'koco_trading' });   // 이름이 같은 거래처
const vn = [], vi = {}, out = {}; let mp = 0, mt = 0;
for (const d in info) { if (linked['c' + d]) continue; const x = info[d]; if (x.v && vi[x.v] == null) { vi[x.v] = vn.length; vn.push(x.v); } const u = ph(d); out[d] = u ? [x.v ? vi[x.v] : -1, u] : [x.v ? vi[x.v] : -1]; if (must.has(d)) { mt++; if (u) mp++; } }
fs.writeFileSync(path.join(ROOT, 'must-info.json'), JSON.stringify({ vn, ov, i:out }));
// ④ must-pack.json — 추천 수량 자료: pk{벤더:{품번:한 박스 판매단위 수}} · q{품목:[지점별 판매 개수]} (308일) · pv{품목: POS 거래처의 오더센터 벤더}
const { units } = require('./pack-units.js'), PR = {}, addp = (v, l) => { for (const p of l || []) PR[v + '::' + p.id] = PR[v + '::' + p.id] || p; };
addp('rhee_full', ctx.RHEE_PRODUCTS); addp('wang', ctx.HANMI_PRODUCTS); addp('wang', ctx.CJ_PRODUCTS); addp('wismettac', ctx.PRODUCTS); addp('seoul_trading', ctx.__SEOUL_EXTRA); addp('seoul_trading', ctx.__SEOUL_NEW);
for (const [v, o] of Object.entries(ctx.VENDORS)) addp(v, o.products);
const Q = {}; let days = 0;
BR.forEach((b, n) => { const seen = {}; for (const L of ['top1000', 'box3000', 'slow9500']) { const f = path.join(KF, L, b + '.json'); if (!fs.existsSync(f)) continue; const j = J(f); days = j.days || days; for (const p of j.items) { const d = dig(p.code); if (seen[d] || !p.qty) continue; seen[d] = 1; (Q[d] = Q[d] || [0, 0, 0, 0, 0])[n] = p.qty; } } });
const pk = {}, q = {}, pv = {}, unk = []; let np = 0, nn = 0;
for (const [v, m] of Object.entries(map.vendors)) for (const [p, i] of Object.entries(m)) { const d = i.slice(1), x = PR[v + '::' + p] || {}, n = units(x.size || x.packSize || '', (map.names[i] || [''])[0]); nn++; if (/^\s*EA\s*$/i.test(x.size || x.packSize || '')) (pk[v] = pk[v] || {})[p] = -1; else if (n) { (pk[v] = pk[v] || {})[p] = n; np++; } else unk.push(v + ' ' + p + ' | ' + (map.names[i] || [''])[0] + ' | ' + (x.size || x.packSize || '')); if (Q[d]) q[i] = Q[d]; const o = ov[(info[d] || {}).v]; if (o && map.vendors[o] && linked[i] && linked[i].has(o)) pv[i] = o; }
const wd = {}; for (const p of ctx.PRODUCTS) if (map.vendors.wismettac[p.id] && p.detailId && String(p.detailId) !== String(p.id)) wd[p.detailId] = p.id;   // 위스메택 장바구니는 detailId 로 저장된다
fs.writeFileSync(path.join(ROOT, 'must-pack.json'), JSON.stringify({ days, br: BR, pk, q, pv, wd }));
if (process.argv[3]) fs.writeFileSync(process.argv[3], unk.join('\n') + '\n#####\n' + Object.entries(pk).flatMap(([v, m]) => Object.entries(m).map(([p, n]) => n + ' <= ' + ((PR[v + '::' + p] || {}).size || (PR[v + '::' + p] || {}).packSize) + ' | ' + map.names[map.vendors[v][p]][0] + ' | ' + v)).join('\n'));
console.log('입수 확인됨', np + '/' + nn, '· 판매량', Object.keys(q).length, '· POS 거래처', Object.keys(pv).length, '· 위스메택 번호', Object.keys(wd).length, fs.statSync(path.join(ROOT, 'must-pack.json')).size);
console.log('추가 연결', nx, '· 벤더 사진 없음', miss, '· 미연결 Must-Stock', mt, '(사진', mp + ')', '· must-info', Object.keys(out).length, fs.statSync(path.join(ROOT, 'must-info.json')).size);
console.log(ov); for (const b of BR) { const L = items('top1000', b); console.log(b, L.filter(p => linked['c' + dig(p.code)]).length + '/' + L.length); }
