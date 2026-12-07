/* hub.js — 🏬 라스올라스 경유 품목 (2026-09-19)

   전무님: "물품들을 선정해 벤더에게 직접 오더 못 하게 하고 라스올라스 지점으로 오더하게
   해서 라스올라스에서 각 지점으로 보내는 방법 … 오더 앱에서 그 물품들을 클릭하면
   라스올라스 공동 오더 앱에 들어오게." 배경: 지점마다 박스로 받아 20%만 팔고 버린다.

   · 경유 지정/해제 — DJ · Sun Kim · B.H.K(김병호 전무)만 (2026-10-29, Sun Kim 10-30 추가). 다른 사람에겐 버튼이 안 보인다.
   · 지정되면 라스올라스가 아닌 지점의 장바구니에 이미 담긴 것도 페이지가 자동으로 뺀다.
     상품 타일의 [🏬 경유 지정] 버튼. 박스 입수(1박스 몇 개)를 물어 함께 저장.
   · 라스올라스가 아닌 지점 — 경유 품목은 +/− 대신 [🏬 라스올라스에 요청] 버튼.
     누르면 kfood-guide Route to Las Olas(hollywood-route.html)가 그 품목을 연 채로 열린다 (2026-10-29, 전엔 공동 오더 앱).
     setQty 로 들어오는 다른 길(숫자패드 등)도 guard() 가 막는다 — 단, 줄이는 건 허용
     (지정 전에 담아둔 것을 뺄 수 있게).
   · 라스올라스 — 평소처럼 벤더 장바구니에 담는다 (박스로 사서 나눠 보내는 곳).

   저장: shareOrders/_items/{벤더}__{품번} — 공동 오더 앱과 같은 노드라 RTDB 규칙이
   이미 게시돼 있다(shareOrders, 승인 직원 read/write). 품번의 . # $ [ ] / 는 키로 못 쓰므로
   recommend.js 와 같은 방식으로 %XX 인코딩.
*/
(function(){
  // 🏬 2026-10-29: 요청은 Route to Las Olas 페이지로 — 지점별 요청 모음·진행 추적·✅ Received 가 한곳에
  const HUB_APP = 'https://specialmasterdj-sketch.github.io/kfood-guide/hollywood-route.html';
  const ORDER_APP = 'https://specialmasterdj-sketch.github.io/kimchi-mart-order/';
  const HUB_BRANCH = 'LASOLAS';
  const S = { items: {}, listeners: [], fb: null, lookup: null, vendorName: '', vendorNameKr: '' };

  function fbKey(id){
    return String(id).replace(/[.#$\[\]\/]|%(?![0-9A-Fa-f]{2})/g,
      ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  }
  function baseId(pid){ return String(pid || '').replace(/__(EA|PL)$/, ''); }   // 낱개·파레트 줄도 같은 상품
  function key(vendor, pid){ return String(vendor) + '__' + fbKey(baseId(pid)); }
  function branch(){ try { return (localStorage.getItem('km_branch') || '').toUpperCase(); } catch(e){ return ''; } }
  function me(){ try { return JSON.parse(localStorage.getItem('chat.me') || 'null') || {}; } catch(e){ return {}; } }
  // 🔐 2026-10-29 사장님: "route via Las Olas 버튼은 김병호 전무와 나에게만 — 다른 사람들에게는 보이면 안 돼."
  //   예전엔 추천(⭐)과 같은 권한(오너·임원 전원)이었다 → 이제 DJ · B.H.K(김병호) 두 사람만.
  //   이름은 auth-gate 가 지켜 준다(오너·임원 이름은 진짜 그 계정이 로그인했을 때만 붙는다) + 역할도 함께 본다.
  const ROUTERS = ['DJ', 'SUNKIM', '선킴', '썬킴', 'B.H.K', 'BHK', '비에이치케이', '김병호', 'BYUNGHOKIM'];   // 2026-10-30 Sun Kim(OWNER) 추가
  function normName(n){ return String(n || '').replace(/\s+/g, '').toUpperCase(); }
  function role(){ return String(me().role || '').trim().toUpperCase(); }
  function canMark(){ return /^(OWNER|EXECUTIVE)$/.test(role()) && ROUTERS.includes(normName(me().name)); }
  // 🔐 2026-10-29: 지점은 '본인 지점' 으로 판단한다. 오더 앱 지점 선택(km_branch)이나 주소 ?branch=HOLLYWOOD 로
  //   라스올라스인 척하면 막힘이 풀리던 구멍. 지점을 넘나드는 건 오너·임원만(auth-gate 와 같은 선) —
  //   그 밖의 직원은 서버가 정해 준 chat.me.branch 가 이긴다.
  function effBranch(){
    if (/^(OWNER|EXECUTIVE)$/.test(role())) return branch();
    return String(me().branch || '').toUpperCase() || branch();
  }
  function lang(){ try { return localStorage.getItem('kimchi_lang') || 'ko'; } catch(e){ return 'ko'; } }
  function T(ko, en, es){ const l = lang(); return l === 'en' ? en : l === 'es' ? es : ko; }
  function esc(x){ return String(x == null ? '' : x).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function notify(){ S.listeners.forEach(fn => { try { fn(); } catch(e){ console.warn('[kmHub] listener', e); } }); }

  function init(fb){
    if (!fb || !fb.db || !fb.ref || !fb.onValue){ console.warn('[kmHub] init missing args'); return; }
    S.fb = fb;
    fb.onValue(fb.ref(fb.db, 'shareOrders/_items'), snap => {
      S.items = snap.val() || {};
      notify();
    }, err => console.warn('[kmHub] 경유 품목 불러오기 실패', err && err.message));
  }
  function item(vendor, pid){ const it = S.items[key(vendor, pid)]; return (it && it.active !== false) ? it : null; }
  function isHub(vendor, pid){ return !!item(vendor, pid); }
  function blocked(vendor, pid){ return isHub(vendor, pid) && effBranch() !== HUB_BRANCH; }
  function reqUrl(vendor, pid){
    return HUB_APP + '?req=' + encodeURIComponent(key(vendor, pid)) + (branch() ? '&branch=' + encodeURIComponent(branch()) : '');
  }

  function badgeHTML(vendor, pid){
    if (!isHub(vendor, pid)) return '';
    return '<div class="km-hub-badge">🏬 ' + T('라스올라스 경유', 'Via Las Olas', 'Vía Las Olas') + '</div>';
  }
  function toggleHTML(vendor, pid){
    if (!canMark()) return '';
    const on = isHub(vendor, pid);
    return '<button type="button" class="km-hub-toggle' + (on ? ' on' : '') + '" ' +
      'onclick="event.stopPropagation();kmHub.toggle(\'' + esc(vendor) + '\',\'' + esc(String(pid).replace(/'/g, "\\'")) + '\')">' +
      (on ? '🏬 ' + T('라스올라스 해제', 'Remove Las Olas', 'Quitar Las Olas') : '🏬 ' + T('Route 라스올라스', 'Route via Las Olas', 'Vía Las Olas')) + '</button>';
  }
  // 라스올라스가 아닌 지점의 +/− 자리
  // 🔒 2026-12-06 사장님: "라우트를 누른 아이템은 다른 지점에서 오더할 수 없게" — 요청 버튼 없이 잠금만 (라스올라스가 대표 오더해서 나눠 줌)
  //   + 사장님 같은 날: "지점에서 라우트 라스올라스에 와서 클릭하는 목적은 낱개를 얻기 위함" → 벤더 오더는 잠그고, 낱개 받기 버튼
  function requestHTML(vendor, pid){
    return '<div class="km-hub-lock">🔒 ' + T('벤더 오더 불가 — 라스올라스 품목', 'No vendor order — Las Olas item', 'No pedir al proveedor — Las Olas') + '</div>' +
      '<a class="km-hub-req" href="' + esc(reqUrl(vendor, pid)) + '" onclick="event.stopPropagation()">🏬 ' +
      T('라스올라스에서 낱개 받기', 'Get units from Las Olas', 'Pedir unidades a Las Olas') + ' →</a>' +
      '<div class="km-hub-note">' + T('필요한 낱개 수만 적으면 라스올라스가 트럭으로 보내 줍니다', 'Enter the units you need — Las Olas sends them by truck', 'Ponga las unidades — Las Olas las envía en camión') + '</div>';
  }
  // setQty 앞에서 부른다. true 면 막은 것.
  function guard(vendor, pid, nextQty, curQty){
    if (!blocked(vendor, pid)) return false;
    if (!(nextQty > (curQty || 0))) return false;           // 줄이기·지우기는 허용
    if (confirm(T('🔒 라스올라스 품목입니다 — 벤더에 직접 오더할 수 없습니다.\n\nRoute to Las Olas 에서 낱개로 받을까요?',
                  '🔒 Las Olas item — cannot be ordered from the vendor.\n\nGet units from Las Olas in Route to Las Olas?',
                  '🔒 Producto de Las Olas — no se pide al proveedor.\n\n¿Pedir unidades en Route to Las Olas?'))) location.href = reqUrl(vendor, pid);
    return true;
  }
  async function toggle(vendor, pid){
    if (!canMark()) return;
    if (!S.fb || !S.fb.set){ alert(T('아직 연결 중입니다. 잠시 후 다시 눌러주세요.', 'Still connecting — try again.', 'Conectando — intente de nuevo.')); return; }
    const id = baseId(pid), k = key(vendor, id);
    const ref = S.fb.ref(S.fb.db, 'shareOrders/_items/' + k);
    try {
      if (isHub(vendor, id)){
        if (!confirm(T('라스올라스 경유를 해제할까요?\n(지점들이 다시 벤더에 직접 주문하게 됩니다)', 'Remove Las Olas routing?', '¿Quitar vía Las Olas?'))) return;
        await S.fb.set(ref, null);
        return;
      }
      const V = window.VENDORS || (typeof VENDORS !== 'undefined' ? VENDORS : {});
      const vend = V[vendor] || {};
      let p = null;
      try { if (S.lookup) p = S.lookup(vendor, id); } catch(e){}
      p = p || (vend.products || []).find(x => String(x.id) === String(id)) || {};
      const size = p.size || p.packSize || p.unit || '';
      // 2026-12-06 사장님: Route to Las Olas 는 전부 1CS 단위 — 박스당 개수 묻지 않고 바로 지정
      let img = p.image || '';
      if (img && !/^(https?:|data:)/.test(img)) img = ORDER_APP + img.replace(/^\.?\//, '');
      await S.fb.set(ref, {
        vendor: vendor, vendorName: vend.name || S.vendorName || vendor, vendorNameKr: vend.nameKr || S.vendorNameKr || '',
        pid: String(id), name: p.name || p.nameKr || String(id), nameKr: p.nameKr || '',
        size: size, brand: p.brand || '', barcode: p.barcode || '', price: p.price || 0,
        image: img, caseSize: 0, unit: 'CS', active: true,
        // 2026-12-07 사장님 "드라이·냉장 섞이면 안 돼 — 정확해야": 오더센터 카테고리·카탈로그 쪽을 같이 저장 → Route 가 같은 순서로 묶는다
        category: String(p.category || ''), categoryKr: String(p.categoryKr || ((window.HANMI_PRODUCTS || []).find(x => String(x.id) === String(id)) || {}).categoryKr || ''), catPage: +p.catalogPage || 0,
        by: me().name || '', ts: Date.now()
      });
    } catch(e){
      alert(T('저장 실패: ', 'Save failed: ', 'Error: ') + ((e && e.message) || e));
    }
  }
  function subscribe(fn){ S.listeners.push(fn); }
  // 벤더 전용 페이지(한미·이브라더스·위스메탁·남대문)는 VENDORS 가 없어서 상품 찾는 법을 알려준다
  function config(o){ o = o || {}; if (o.lookup) S.lookup = o.lookup; if (o.vendorName) S.vendorName = o.vendorName; if (o.vendorNameKr) S.vendorNameKr = o.vendorNameKr; }
  function count(){ return Object.keys(S.items).filter(k => S.items[k] && S.items[k].active !== false).length; }

  // 스타일 — 페이지 CSS 를 건드리지 않게 여기서 넣는다
  try {
    const css = document.createElement('style');
    css.textContent =
      '.km-hub-badge{display:inline-block;margin:3px 0;background:#ecfdf5;color:#166534;border:1px solid #86efac;border-radius:10px;padding:2px 8px;font-size:10.5px;font-weight:800}' +
      '.km-hub-toggle{display:block;width:100%;margin:4px 0;border:1px dashed #16a34a;background:#fff;color:#166534;border-radius:8px;padding:4px 6px;font-size:10.5px;font-weight:800;cursor:pointer;font-family:inherit}' +
      '.km-hub-toggle.on{background:#dcfce7;border-style:solid}' +
      '.km-hub-lock{display:block;text-align:center;margin-top:6px;background:#fee2e2;color:#991b1b;border:1.5px solid #fca5a5;border-radius:10px;padding:9px 6px;font-size:12.5px;font-weight:900}' +
      '.km-hub-req{display:block;text-align:center;margin-top:6px;background:linear-gradient(135deg,#16a34a,#15803d);color:#fff;border-radius:10px;padding:9px 6px;font-size:12.5px;font-weight:900;text-decoration:none}' +
      '.km-hub-note{font-size:9.5px;color:#166534;text-align:center;margin-top:3px;font-weight:600;line-height:1.35}';
    (document.head || document.documentElement).appendChild(css);
  } catch(e){}

  // 🛡️ 2026-12-04 전무님: "다른 지점에서 들어와 지우는 것도 막아줘."
  //   마이애미 위스메텍 카트(80종)가 통째로 비워진 사고 뒤. 장바구니 [비우기]는 그 지점 사람만 —
  //   지점을 넘나들 수 있는 오너·임원은 예외. 본인 지점은 서버가 정해 준 chat.me.branch 로 본다
  //   (오더 앱 지점 선택 km_branch 는 누구나 바꿀 수 있어서 믿지 않는다).
  function normBranch(x){ return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function clearDenied(meObj, cartBranch){
    const r = String((meObj && meObj.role) || '').trim().toUpperCase();
    if (/^(OWNER|EXECUTIVE)$/.test(r)) return false;
    const mine = normBranch(meObj && meObj.branch), cart = normBranch(cartBranch);
    if (!mine || !cart || cart === 'ALL') return false;      // 지점을 모르면 막지 않는다 (예전과 같게)
    return mine !== cart;
  }
  window.kmClearDenied = clearDenied;
  // 🛡️ 2026-12-04 전무님 "그렇게 해줘" — ① 비우기는 매니저급 이상만 ② '비우기' 를 직접 쳐야 지워진다.
  //   마이애미 매니저가 보내지도 않은 80종을 실수로 비운 사고. 확인창 [확인] 한 번은 습관처럼 눌린다.
  //   코럴은 수퍼바이저가 발주·비우기를 하므로(기록 확인) 수퍼바이저까지 허용한다.
  function clearRoleOk(meObj){
    const r = String((meObj && meObj.role) || '').toUpperCase();
    // 오래된 로그인 기록엔 role 이 비어 있고 isManager 만 있는 기기가 있다 — 그것도 매니저로 본다
    return /OWNER|EXECUTIVE|MANAGER|SUPERVISOR/.test(r) || !!(meObj && meObj.isManager === true);
  }
  // 🔧 2026-12-06 전무님: "마이애미 지우기가 안된데." — 한국어 화면에서 '비우기' 를 한글로 쳐야 했는데
  //   매장 PC·폰에 한글 자판이 없으면 칠 방법이 없었다(12/04 이후 비운 기록 0건).
  //   → 어느 자판으로도 칠 수 있는 **숫자(장바구니 종 수)** 로 바꾼다. 단어(비우기/CLEAR/VACIAR)도 계속 받는다.
  function clearWordOk(typed, types){
    const w = String(typed == null ? '' : typed).trim().toUpperCase();
    if (w === '비우기' || w === 'CLEAR' || w === 'VACIAR') return true;
    const n = +types;
    return n > 0 && /^\d+$/.test(w) && +w === n;
  }
  window.kmClearRoleOk = clearRoleOk; window.kmClearWordOk = clearWordOk;
  /** confirm(warn) 대신 쓴다 — 종 수(숫자)를 맞게 쳐야 true. types 를 모르면 예전 확인창 한 번. */
  window.kmClearConfirm = function(warn, types){
    const n = +types;
    if (!(n > 0) || typeof prompt !== 'function') return confirm(String(warn || ''));
    const typed = prompt(String(warn || '') + '\n\n' + T('👉 정말 비우려면 아래 칸에 숫자 ' + n + ' 을 입력하고 [확인]을 누르세요.',
                                                       '👉 To really clear it, type the number ' + n + ' below and press OK.',
                                                       '👉 Para vaciarlo de verdad, escribe el número ' + n + ' abajo y pulsa OK.'), '');
    if (typed == null) return false;
    if (clearWordOk(typed, n)) return true;
    alert(T('숫자 ' + n + ' 을 입력하지 않아 비우지 않았습니다.\n다시 [비우기]를 누르고 ' + n + ' 을 입력하세요.',
            'Not cleared — you did not type ' + n + '.\nPress Clear again and type ' + n + '.',
            'No se vació — no escribiste ' + n + '.\nPulsa Vaciar otra vez y escribe ' + n + '.'));
    return false;
  };
  /** 비우기 직전에 부른다 — 막아야 하면 알림을 띄우고 true */
  window.kmClearBlocked = function(cartBranch){
    try {
      if (!clearRoleOk(me())){
        alert(T('🚫 장바구니 비우기는 매니저·수퍼바이저 이상만 할 수 있습니다.\n매니저에게 요청하세요.',
                '🚫 Only managers and supervisors can clear the cart.\nAsk your manager.',
                '🚫 Solo gerentes y supervisores pueden vaciar el carrito.\nPídelo a tu gerente.'));
        return true;
      }
      if (!clearDenied(me(), cartBranch)) return false;
      alert(T('🚫 다른 지점의 장바구니는 비울 수 없습니다.\n\n이 장바구니: ' + cartBranch + '\n내 지점: ' + (me().branch || '?') + '\n\n그 지점 매니저에게 요청하세요.',
              '🚫 You cannot clear another store\'s cart.\n\nThis cart: ' + cartBranch + '\nYour store: ' + (me().branch || '?') + '\n\nAsk that store\'s manager.',
              '🚫 No puedes vaciar el carrito de otra tienda.\n\nEste carrito: ' + cartBranch + '\nTu tienda: ' + (me().branch || '?') + '\n\nPídelo al gerente de esa tienda.'));
      return true;
    } catch(e){ return false; }
  };

  window.kmHub = { init, isHub, blocked, canMark, badgeHTML, toggleHTML, requestHTML, guard, toggle, subscribe, config, count, key };
})();
