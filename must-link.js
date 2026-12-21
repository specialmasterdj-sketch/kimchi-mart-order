/* must-link.js — Must-Stock Items 표시(✅❌🛒) → 오더 화면 목록 계산 (한 곳에서만)
 * 2026-12-18 사장님 "1단계 시작": 벤더 품번이 연결된 품목만 빨간 목록에 떠서 Out 의 절반 넘게 빠졌다
 *   → 연결 안 된 품목도 POS 거래처별로 (거래처도 없으면 '벤더 지정 필요') 모두 보여 준다.
 * 쓰는 곳: recommend.js(오더 앱 전체) · kfood-guide/vendor-order-center.html(지점 현황판)
 *
 * 규칙 (지점마다)
 *   ❌ 없음(7일 안)            → 🔴 out
 *   🛒 오더 진행 중 · 주문 기록 → 7일까지 🟡 wait, 14일까지 🟠 late, 그 뒤 다시 🔴
 *   ✅ 있음(7일 안, 개수보다 나중) → 빠짐
 *   표시 없음 → 개수(14일 안)가 안전재고 절반 미만이면 🔴 (벤더가 연결된 품목만)
 */
(function (root) {
  'use strict';
  var DAY = 864e5, WAIT = 7 * DAY;
  function dig(c) { return String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, ''); }
  function hk(c) { return 'c' + String(c).replace(/\D/g, ''); }          // 목록 빼기(top1000Hide) 열쇠
  function ek(s) { return String(s).replace(/[.#$\[\]\/]/g, '_'); }      // ordRecent · 메모 열쇠

  /* 연결표 거꾸로: 품목 → [벤더, 품번] 전부. 2026-12-21 사장님 "해당 제품을 취급하는 모든 밴더들의 오더센터로 연결"
       map.vendors {벤더:{품번:품목}} + map.more {벤더:{품번:[품목…]}} (한 품번이 낱개·묶음처럼 매장 상품 여럿을 채울 때)
       map.same {바코드숫자:품목} = 끝자리만 다른 같은 상품 (하나로 본다) */
  function revOf(map) {
    if (map._rev) return map._rev;
    var rev = {}, put = function (i, v, p) { (rev[i] = rev[i] || []).push([v, p]); };
    Object.keys(map.vendors || {}).forEach(function (v) { var m = map.vendors[v]; Object.keys(m).forEach(function (p) { put(m[p], v, p); }); });
    Object.keys(map.more || {}).forEach(function (v) { var m = map.more[v]; Object.keys(m).forEach(function (p) { m[p].forEach(function (i) { put(i, v, p); }); }); });
    try { Object.defineProperty(map, '_rev', { value: rev }); } catch (e) {}
    return rev;
  }
  function itemsOf(map, v, p) { var a = ((map.vendors || {})[v] || {})[p], b = ((map.more || {})[v] || {})[p] || []; return a ? [a].concat(b) : b; }
  function sameOf(map, i) { return (map.same || {})[String(i).slice(1)] || i; }

  /* d = { map, store, counts, ordered, list(top1000/<지점>.json), adds, hide, alc, info, route, now }
     → { rows:[{v,pid,item,s,ts,q,nm,code,nolink,ov,w}], st:Map(item→{s,ts,q}), codes:{item:[코드]} } */
  function compute(d) {
    var now = d.now || Date.now(), map = d.map || {}, vendors = map.vendors || {}, names = map.names || {}, counts = d.counts || {}, ordered = d.ordered || {}, hide = d.hide || {};
    var rev = revOf(map);
    var inv = {}; Object.keys(map.codes || {}).forEach(function (i) { var c = map.codes[i][d.store]; if (c != null) inv[c] = i; });
    function itemOf(code) { var i = sameOf(map, inv[code] || 'c' + dig(code)); return (inv[code] || L[code]) && rev[i] ? i : ''; }   // 지점 목록에 없는 상품은 연결만 되어 있어도 띄우지 않는다

    // 이 지점 Must-Stock 목록 (km-must-stock.js 와 같은 규칙) — 연결 안 된 품목은 이 목록에 있는 것만
    var L = {}, seen = {}, days = (d.list && +d.list.days) || 90;
    ((d.list && d.list.items) || []).forEach(function (p) { L[p.code] = { n: p.name || '', v: p.vendor || '', q: +p.qty || 0 }; seen[dig(p.code)] = 1; });
    Object.keys(d.adds || {}).forEach(function (k) { var a = d.adds[k]; if (a && a.code && !L[a.code]) { L[String(a.code)] = { n: a.name || '', v: '', q: 0 }; seen[dig(a.code)] = 1; } });
    ((d.alc && d.alc.items) || []).forEach(function (a) { var r = +((a.st || {})[d.store]) || 0, k = dig(a.code); if (k && !seen[k] && r && r <= 100) { seen[k] = 1; L[a.code] = { n: a.name || '', v: '', q: 0 }; } });

    var st = new Map(), codes = {}, best = {}, rcv = {}, un = [];
    Object.keys(counts).forEach(function (code) {
      var c = counts[code]; if (!c || typeof c !== 'object' || hide[hk(code)]) return;
      var iid = itemOf(code);
      if (iid) {
        (codes[iid] = codes[iid] || []).push(code);
        if (+c.rcv > (rcv[iid] || 0)) rcv[iid] = +c.rcv;   // 📦 입고 확인 시각 (비었던 품목에 ✅ 있음) — 그 전 주문은 끝난 것
        var t = Math.max(+c.kts || 0, +c.ts || 0); if (!best[iid] || t > best[iid].t) best[iid] = { t: t, c: c, code: code };   // 같은 상품이 두 코드로 있으면 나중 것
      } else if (L[code] && (c.k === 'none' || c.k === 'low' || c.k === 'ord')) {
        var kt = +c.kts || 0, age = now - kt, s = '';
        if (c.k !== 'ord') s = age < WAIT ? (c.k === 'low' ? 'low' : 'out') : ''; else s = age < WAIT ? 'wait' : age < 2 * WAIT ? 'late' : '';
        if (s) un.push({ code: code, s: s, ts: c.k === 'ord' ? kt : 0 });
      }
    });
    Object.keys(best).forEach(function (iid) {
      var c = best[iid].c, code = best[iid].code, kt = +c.kts || 0, age = now - kt, ordTs = 0, low = 0;
      if (c.k === 'ord' && age < 2 * WAIT) ordTs = kt;
      else if (c.k === 'none' && age < WAIT) { /* ❌ */ }
      else if (c.k === 'low' && age < WAIT) low = 1;   // 🔸 조금 남음 — 떨어지기 전에 미리 오더
      else if (c.k === 'have' && age < WAIT && kt >= (+c.ts || 0)) return;
      else {
        if (!d.list || typeof c.qty !== 'number' || now - (+c.ts || 0) > 2 * WAIT) return;
        if (!(c.qty < Math.max(Math.round(((L[code] || {}).q || 0) / days * 3), 2) / 2)) return;
      }
      var last = ordTs ? { ts: ordTs, q: 0 } : null;
      (rev[iid] || []).forEach(function (r) { var o = ordered[ek(r[0] + '::' + r[1])]; if (o && +o.ts > (rcv[iid] || 0) && (!last || +o.ts > +last.ts)) last = o; });
      var a = last ? now - last.ts : Infinity;
      st.set(iid, { s: a < WAIT ? 'wait' : a < 2 * WAIT ? 'late' : low ? 'low' : 'out', ts: last ? +last.ts : 0, q: last ? last.q || 0 : 0 });
    });

    // 품목 하나 → 취급하는 모든 벤더에 한 줄씩. dup = 같은 품목을 파는 다른 벤더 (중복 아이템 — 한 곳에서 주문하면 st 가 바뀌어 전부 사라진다)
    var rows = [], at = {}, RANK = { out: 3, low: 2, late: 1, wait: 0 };
    st.forEach(function (x, i) {
      var vs = []; (rev[i] || []).forEach(function (r) { if (vs.indexOf(r[0]) < 0) vs.push(r[0]); });
      (rev[i] || []).forEach(function (r) {
        var k = r[0] + '::' + r[1], y = { v: r[0], pid: r[1], item: i, s: x.s, ts: x.ts, q: x.q, nm: (L[best[i].code] || {}).n ? [L[best[i].code].n, (names[i] || [])[1] || ''] : names[i] || ['', ''], code: best[i].code, was: wasOf(best[i].c), dup: vs.filter(function (z) { return z !== r[0]; }) };
        if (at[k] === undefined) { at[k] = rows.length; rows.push(y); }
        else if (RANK[y.s] > RANK[rows[at[k]].s]) rows[at[k]] = y;   // 낱개·묶음이 한 품번을 쓰면 더 급한 쪽으로 한 줄만
      });
    });
    var info = d.info || {}, I = info.i || {}, vn = info.vn || [], ov = info.ov || {}, route = d.route || {};
    un.forEach(function (u) {
      var l = L[u.code], m = I[dig(u.code)] || [], w = ((route[hk(u.code)] || route['c' + dig(u.code)]) || {}).w || '';
      var pv = String(w || l.v || (m[0] >= 0 ? vn[m[0]] : '') || '').trim(), PV = pv.toUpperCase();
      rows.push({ v: !w && ov[PV] ? ov[PV] : pv ? 'pos:' + (w ? pv : PV) : '_none', pid: u.code, item: 'u' + u.code, s: u.s, ts: u.ts, q: 0, nm: [l.n, ''], code: u.code, was: wasOf(counts[u.code]), nolink: 1, ov: ov[PV] || '', w: w, img: m[1] || '' });
    });
    return { rows: rows, st: st, codes: codes };
  }

  /* 주문한 벤더 품번들 → Must-Stock 화면에서 ❌ 로 남아 있는 코드 (🛒 로 바꿀 것) */
  function toOrder(d, res, vendor, ids) {
    var now = d.now || Date.now(), out = [];
    (ids || []).forEach(function (id) { itemsOf(d.map || {}, vendor, id).forEach(function (i) { ((res && res.codes[i]) || []).forEach(function (c) { var x = (d.counts || {})[c]; if (x && (x.k === 'none' || x.k === 'low') && now - (+x.kts || 0) < WAIT && out.indexOf(c) < 0) out.push(c); }); }); });
    return out;
  }
  /* 🛒 로 바꿀 때 주문 직전 매대 상태를 남긴다 — 비어 있었으면(none) ✅ 있음 = 입고, 남아 있었으면(low·have) 한 번 묻는다 */
  function wasOf(c) { return !c || !c.k ? null : c.k === 'ord' ? (c.was || null) : c.k; }
  /* 🛒 2단계 (2026-12-18 사장님 "2단계 시작") — 추천 수량: 사장님 OVER 수량이 있으면 그대로, 없으면 이 지점 2주치 판매량 ÷ 한 박스 입수
     c = { pack(must-pack.json), store, over, pc, hub, recv(며칠 전 입고), exp(유통기한 지난 횟수), cart, other(다른 벤더 장바구니), main(주 거래처) }
     → { n 추천, sel 자동으로 담을 수량(0 = 사람이 확인), why, wk 주당 판매, u 한 박스 개수 } */
  function plan(x, c) {
    var k = c.pack || {}, u = ((k.pk || {})[x.v] || {})[x.pid] || 0, bi = (k.br || []).indexOf(c.store), q = ((k.q || {})[x.item] || [])[bi] || 0, wk = q / (k.days || 308) * 7;
    var n = c.over > 0 ? c.over : (u > 0 && wk > 0 ? Math.min(30, Math.max(1, Math.round(wk * 2 / u))) : 1);
    var why = c.cart > 0 ? 'cart' : c.hub ? 'hub' : c.pc ? 'pc' : c.other ? 'other' : x.s === 'wait' ? 'wait' : x.s === 'late' ? 'late' : c.recv != null ? 'recv' : (c.main && c.main.v !== x.v) ? 'alt' : (c.main && c.main.pid !== x.pid) ? 'dup' : c.exp ? 'exp' : '';
    if (!why && !(c.over > 0)) why = u < 0 ? 'ea' : !wk ? 'nosale' : (u > 0 && u / wk > 12) ? 'slow' : (!u && wk < 2) ? 'nopack' : '';
    return { n: n, sel: why ? 0 : n, why: why, wk: wk, u: u, over: c.over > 0 };
  }
  /* 같은 품목을 여러 벤더가 팔 때 한 곳에서만 자동으로 담는다 — 마지막으로 주문한 벤더 → POS 거래처 → 첫 번째 */
  function mainVendor(rows, ordered, pv) {
    var by = {}, out = {};
    (rows || []).forEach(function (x) { if (!x.nolink) (by[x.item] = by[x.item] || []).push(x); });
    Object.keys(by).forEach(function (i) {
      var ys = by[i], b = null, t = 0;
      ys.forEach(function (x) { var o = (ordered || {})[ek(x.v + '::' + x.pid)]; if (o && +o.ts > t) { t = +o.ts; b = x; } });
      if (!b && pv && pv[i]) b = ys.filter(function (x) { return x.v === pv[i]; })[0] || null;
      b = b || ys[0]; out[i] = { v: b.v, pid: b.pid };
    });
    return out;
  }
  /* 장바구니에 남은 '이미 보낸 주문' 찾기 — 한 번에 보낸 주문(같은 시각 기록)과 수량까지 같은 품목이 5개 이상이면 옛 주문으로 본다
     cart = {품번: 수량}, → { n 장바구니 품목 수, old 옛 주문 그대로인 수, ts 그중 가장 많은 주문의 시각, ids } */
  function leftover(cart, ordered, v) {
    var ks = Object.keys(cart || {}).filter(function (p) { return +cart[p] > 0; }), g = {}, old = 0, ts = 0, top = 0, ids = {};
    ks.forEach(function (p) { var o = (ordered || {})[ek(v + '::' + p)]; if (o && +o.ts && +o.q === +cart[p]) (g[o.ts] = g[o.ts] || []).push(p); });
    Object.keys(g).forEach(function (t) { if (g[t].length < 5) return; old += g[t].length; g[t].forEach(function (p) { ids[p] = +t; }); if (g[t].length > top) { top = g[t].length; ts = +t; } });
    return { n: ks.length, old: old, ts: ts, ids: ids };
  }
  /* 이 상품 코드의 벤더들 [[벤더, 품번]…] — Must-Stock Items 화면·주문 기록 확인용 */
  function vendorsOf(map, code) { return revOf(map)[sameOf(map, 'c' + dig(code))] || []; }
  /* 주문을 보내기 직전: 이 벤더에서 살 수 있는데 장바구니에 없는 Must-Stock 부족 품목.
     must = 이 벤더에서 사던 것(또는 여기서만 파는 것) · also = 다른 벤더에서 주로 사는 중복 아이템. other(x) = 다른 벤더 장바구니에 이미 있음 */
  function missing(rows, v, main, has, other) {
    var a = [], b = [], got = {};
    (rows || []).forEach(function (x) { if (x.v === v && has(x.pid)) got[x.item] = 1; });
    (rows || []).forEach(function (x) {
      if (x.v !== v || x.nolink || (x.s !== 'out' && x.s !== 'low') || got[x.item] || (other && other(x))) return;
      got[x.item] = 1; (!main[x.item] || main[x.item].v === v ? a : b).push(x);
    });
    return { must: a, also: b };
  }
  function vendorLabel(v, names, lang) {
    if (v === '_none') return ({ ko: '📍 벤더 지정 필요', es: '📍 Falta indicar proveedor' })[lang] || '📍 Vendor needed';
    if (v.indexOf('pos:') === 0) return v.slice(4) + ' · ' + (({ ko: '품번 연결 안 됨', es: 'sin código enlazado' })[lang] || 'code not linked');
    return (names && names[v]) || v;
  }
  var api = { compute: compute, toOrder: toOrder, wasOf: wasOf, plan: plan, mainVendor: mainVendor, leftover: leftover, vendorsOf: vendorsOf, itemsOf: itemsOf, missing: missing, vendorLabel: vendorLabel, dig: dig };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.kmMustLink = api;
})(typeof window !== 'undefined' ? window : this);
