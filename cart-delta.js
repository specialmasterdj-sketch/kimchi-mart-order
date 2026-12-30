/* 🧩 장바구니는 "바꾼 것만" 올린다 (2026-12-17)
 *
 * 마이애미: "오더한 것이 저장이 안 되고 다른 지난번 것으로 바뀌어 나온다"
 *
 * 왜 그랬나
 *   지점마다 장바구니가 하나(공유)인데, 수량을 하나 바꿀 때마다 **그 기기가 들고 있는 장바구니 전체**를
 *   통째로 덮어썼다(set). 그래서 옛 내용을 들고 있던 기기 — 며칠 만에 연 폰, 잠자다 깬 창, 인터넷이
 *   잠깐 끊겼던 컴퓨터 — 에서 누가 + 한 번만 눌러도 그 옛 장바구니가 통째로 올라가, 다른 사람이
 *   방금 넣은 주문이 사라지고 지난번 것이 되돌아왔다.
 *
 * 어떻게 고쳤나
 *   기기가 "마지막으로 맞춰 본 장바구니(base)"를 기억해 두고, 저장할 때 그것과 달라진 품목만 올린다
 *   (update). 손대지 않은 품목은 건드리지 않으므로, 옛 내용을 들고 있는 기기라도 남의 주문을 못 지운다.
 *
 * 쓰는 쪽: index.html · wismettac.html · hanmi.html · rheebros.html · cj.html · namdaemun.html
 */
(function(){
  'use strict';
  function copy(c){ var o = {}; for (var k in (c || {})){ var q = +c[k]; if (q > 0) o[k] = q; } return o; }
  /** base → cur 로 가는 데 필요한 변경만. 바뀐 수량 = 그 수량, 빠진 품목 = null(지우기) */
  function delta(base, cur){
    var b = base || {}, c = cur || {}, p = {}, k;
    for (k in c){ if (+c[k] > 0 && +c[k] !== (+b[k] || 0)) p[k] = +c[k]; }
    for (k in b){ if (+b[k] > 0 && !(+c[k] > 0)) p[k] = null; }
    return p;
  }
  /** 벤더 → 품목 두 겹짜리(index.html). 열쇠는 "벤더/품목" — update 의 여러 경로 쓰기 */
  function delta2(base, cur){
    var b = base || {}, c = cur || {}, p = {}, v, d, k;
    for (v in c){ d = delta(b[v], c[v]); for (k in d) p[v + '/' + k] = d[k]; }
    for (v in b){ if (!c[v]){ d = delta(b[v], {}); for (k in d) p[v + '/' + k] = d[k]; } }
    return p;
  }
  function copy2(c){ var o = {}; for (var v in (c || {})){ var x = copy(c[v]); if (Object.keys(x).length) o[v] = x; } return o; }
  /** 한 겹짜리 장바구니용 기억 장치 */
  function tracker(initial){
    var base = copy(initial);
    return {
      reset: function(c){ base = copy(c); },
      patch: function(cur){ var p = delta(base, cur); base = copy(cur); return p; },
      base: function(){ return copy(base); }
    };
  }
  /* 🛟 안전망 — 다른 기기에서 온 내용으로 이 화면의 장바구니가 바뀔 때, 사라지거나 줄어드는 품목이
   *    3개 이상이면 바뀌기 전 장바구니를 통째로 남겨 둔다 (orders/{지점}/_shared_history/{벤더}/{시각},
   *    why='자동백업(바뀜)'). 몇 시간 주문한 것이 날아가도 되찾을 수 있게. 같은 장바구니는 5분에 한 번만. */
  function lost(local, remote){
    var n = 0, l = local || {}, r = remote || {};
    for (var k in l){ if (+l[k] > 0 && !((+r[k] || 0) >= +l[k])) n++; }
    return n;
  }
  var lastBk = {};
  function backupDue(tag, now){ now = now || Date.now(); if (lastBk[tag] && now - lastBk[tag] < 5 * 60000) return false; lastBk[tag] = now; return true; }
  function encKey(k){ return String(k).replace(/[.#$\[\]\/]|%(?![0-9A-Fa-f]{2})/g, function(ch){ return '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'); }); }
  /** 남길 것이 있으면 {path, value} 를, 없으면 null 을 돌려준다. 쓰기는 부르는 쪽(파이어베이스를 든 쪽)이 한다. */
  function backupPlan(branch, vendor, local, remote, alreadyEncoded, now){
    var loc = copy(local);
    if (!branch || !vendor || lost(loc, remote) < 3) return null;
    if (!backupDue(branch + ':' + vendor, now)) return null;
    var ts = now || Date.now(), cart = {}, units = 0, by = '';
    for (var k in loc){ cart[alreadyEncoded ? k : encKey(k)] = loc[k]; units += loc[k]; }
    try { by = (JSON.parse(localStorage.getItem('chat.me') || 'null') || {}).name || ''; } catch(e){}
    return { path: 'orders/' + branch + '/_shared_history/' + vendor + '/' + ts,
             value: { ts: ts, by: by || 'unknown', why: '자동백업(바뀜)', types: Object.keys(cart).length, units: units, cart: cart } };
  }
  /* 📮 아직 서버에 닿지 않은 변경 — 잃어버리지 않게 적어 둔다 (2026-12-30)
   *
   * 헐리우드: "1시간 동안 오더한 게 없어져 버렸네. 저장이 안 되고." (같은 일이 여러 번)
   *
   * 왜 그랬나
   *   로그인 세션이 끊기면(주황 띠 "로그인 세션이 만료되었습니다") 화면은 그대로 쓸 수 있지만 저장은 서버에서
   *   거절된다. 그런데 앱은 보내자마자 "보냈다"고 치고 넘어가서, 거절된 변경을 다시 보내지 않았다.
   *   그 상태로 계속 담다가 다시 로그인하거나 연결이 돌아오면, 서버에 있던 옛 장바구니가 화면을 통째로
   *   바꿔 버려 그동안 담은 것이 사라졌다.
   *
   * 어떻게 고쳤나
   *   보낸 변경을 이 기기에 적어 두고(journal), 서버가 "받았다"고 답할 때만 지운다.
   *   · 저장할 때마다 아직 답을 못 받은 변경을 같이 다시 보낸다 (앱이 15초마다 저장하므로 저절로 재시도).
   *   · 서버 장바구니를 받으면 그 위에 아직 안 닿은 변경을 다시 얹는다 — 화면에서 사라지지 않는다.
   *   · 화면을 닫았다 열어도 남는다. 하루가 지난 것은 버린다 (며칠 묵은 기기가 옛 주문을 되살리지 않게).
   *   열쇠는 "벤더/품번"(서버 경로 그대로), 값은 수량 또는 null(빼기).
   */
  var UNSENT_TTL = 24 * 60 * 60 * 1000;
  function unsentStore(storage, branch){
    var KEY = 'km_cart_unsent_' + branch;
    function load(now){
      var o = {}; try { o = JSON.parse(storage.getItem(KEY) || '{}') || {}; } catch(e){ o = {}; }
      now = now || Date.now(); var ch = false;
      for (var k in o){ if (!o[k] || typeof o[k] !== 'object' || now - (+o[k].t || 0) > UNSENT_TTL){ delete o[k]; ch = true; } }
      if (ch) save(o);
      return o;
    }
    function save(o){ try { if (Object.keys(o).length) storage.setItem(KEY, JSON.stringify(o)); else storage.removeItem(KEY); } catch(e){} }
    return {
      /** 방금 보낸 변경을 적는다 */
      add: function(patch, now){ var o = load(now), t = now || Date.now(); for (var k in patch) o[k] = { q: patch[k], t: t }; save(o); },
      /** 서버가 받았다고 답한 변경을 지운다 (그 사이 같은 품목을 또 바꿨으면 남긴다) */
      ack: function(patch){ var o = load(); for (var k in patch){ if (o[k] && o[k].q === patch[k]) delete o[k]; } save(o); },
      /** 이번에 보낼 묶음에, 아직 답 못 받은 변경을 같이 싣는다. cur = 지금 화면 장바구니 {벤더:{품번:수량}} (인코딩된 열쇠) */
      resend: function(patch, cur, now){
        var o = load(now), ch = false;
        for (var k in o){
          if (k in patch) continue;
          var i = k.indexOf('/'), v = k.slice(0, i), id = k.slice(i + 1), have = +((cur[v] || {})[id]) || 0, q = o[k].q;
          if ((q === null && have === 0) || (q !== null && have === +q)) patch[k] = q;   // 화면이 아직 그 상태면 다시 보낸다
          else { delete o[k]; ch = true; }                                                // 그 뒤로 또 바뀌었으면 새 변경이 대신한다
        }
        if (ch) save(o);
        return patch;
      },
      /** 서버에서 받은 장바구니(next, 인코딩된 열쇠) 위에 아직 안 닿은 변경을 얹는다. 얹은 개수를 돌려준다 */
      overlay: function(next, now){
        var o = load(now), n = 0, ch = false;
        for (var k in o){
          var i = k.indexOf('/'), v = k.slice(0, i), id = k.slice(i + 1), have = +((next[v] || {})[id]) || 0, q = o[k].q;
          if (q === null){ if (have > 0){ delete next[v][id]; n++; } else { delete o[k]; ch = true; } }   // 서버에서도 이미 빠졌으면 끝
          else if (have !== +q){ (next[v] = next[v] || {})[id] = +q; n++; }
          else { delete o[k]; ch = true; }                                                                // 서버에 이미 닿았으면 끝
        }
        if (ch) save(o);
        return n;
      },
      size: function(){ return Object.keys(load()).length; }
    };
  }
  if (typeof window !== 'undefined') window.kmCartUnsent = function(branch){ return unsentStore(window.localStorage, branch); };
  if (typeof window !== 'undefined'){ window.kmCartLost = lost; window.kmCartBackupPlan = backupPlan; window.kmCartDelta = delta; window.kmCartDelta2 = delta2; window.kmCartCopy = copy; window.kmCartCopy2 = copy2; window.kmCartTracker = tracker; }
  if (typeof module !== 'undefined' && module.exports) module.exports = { delta: delta, delta2: delta2, copy: copy, copy2: copy2, tracker: tracker, lost: lost, backupPlan: backupPlan, unsentStore: unsentStore };
})();
