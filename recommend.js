/* 단위 이름 — 화면 언어 하나로만 (2026-12-19: 영어 화면에 한글이 섞여 보이던 것) */
window.kmUnit = function(u){
  var l = 'ko'; try { l = localStorage.getItem('kimchi_lang') || 'ko'; } catch(e){}
  var m = { cs:{ ko:'케이스 / CS', en:'Case / CS', es:'Caja / CS' }, ea:{ ko:'낱개 / pc', en:'Pieces / pc', es:'Unidades / pc' }, pl:{ ko:'파레트 / Pallet', en:'Pallet', es:'Tarima / Pallet' } }[u];
  return m[l] || m.en;
};
/* Owner-recommended products — single scope, owner-only.
   Only B.H.K (사장님) marks ⭐ products. Every staff member at every branch
   sees the same set: a strong yellow box around the card so the must-order
   items stand out while scrolling the catalog. Nobody but the owner can
   toggle, so once a product is marked it is effectively locked in.

   Storage (Firebase RTDB, same project as carts):
     recs_global/<vendor>/<productId> = { ts, by }

   Public API (window.kmRecs) is intentionally kept backward-compatible with
   the earlier two-scope version so existing vendor-page integrations keep
   working unchanged. The branch-scoped variants are now no-ops. */
(function(){
  // In-memory cache (set of productId strings). null until first snapshot.
  const state = {
    db: null,
    vendor: '',
    branch: '',
    globalIds: new Set(),   // star / TOP PICK (recs_global/<vendor>/<id>/ts)
    bestIds: new Set(),     // BEST ITEM — separate red mark (.../best)
    pcIds: new Set(),       // 🥬 낱개 전용 — 사장님이 지정하면 전 직원 낱개로만 주문 (.../pcOnly)
    pcMax: {},              // 🥬 그 상품 낱개 최대 몇 개 (.../pcOnly/max) — 0 = 제한 없음
    notes: {},          // { productId: "3cs over available" }
    listeners: [],
    fbOps: null,
    unsubGlobal: null,
    unsubNotes: null,
  };

  function me(){
    try { return JSON.parse(localStorage.getItem('chat.me') || 'null'); } catch(e){ return null; }
  }
  // Firebase RTDB keys may not contain . # $ [ ] / — FAF/AAF catalog ids like
  // "15.42000" made every star/BEST/memo write throw before reaching the
  // server (the mark looked ON, nothing was saved, and a reload wiped it).
  // Percent-encode those chars so any catalog id becomes a legal key.
  // Identity for normal ids (hanmi, rhee, ...), so existing marks keep
  // matching. Idempotent: an already-encoded "%2E" is left alone, so values
  // can safely pass through twice (e.g. localStorage-restored note keys).
  function fbKey(id){
    return String(id).replace(/[.#$\[\]\/]|%(?![0-9A-Fa-f]{2})/g,
      ch => '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  }
  function normName(n){ return (n || '').replace(/\s+/g,'').toUpperCase(); }
  function role(){ return ((me() || {}).role || '').trim().toUpperCase(); }

  // Owner-only marking. Anyone with OWNER role OR a name in the owner list
  // can pin ⭐. Everyone else SEES the badge but cannot toggle — once an
  // owner pins it, the mark is effectively locked.
  // Owner names match the chat.html / database.rules.json whitelist (DJ +
  // Sun Kim are both registered as owners as of 2026-05-28).
  const OWNER_ROLES = /^(OWNER|EXECUTIVE|오너|사장|대표|전무|BOSS|DUEÑO|PROPIETARIO|EJECUTIVO)$/i;
  const OWNER_NAMES = ['DJ','BHK','B.H.K','비에이치케이','SUNKIM','SUN KIM','선킴','김선'];

  function canMark(){
    const m = me() || {};
    if (OWNER_NAMES.includes(normName(m.name))) return true;
    return OWNER_ROLES.test(role());
  }

  function notify(){
    // Listeners all call the page's render() which swaps innerHTML —
    // that DOM swap resets scrollY to 0, snapping the page to the top
    // whenever the owner taps a star deep in the list. Save the scroll
    // position now and restore it on the next frame so star/best/memo
    // toggles stay in place across every vendor page that uses kmRecs.
    let sy = 0, hasWin = false;
    try { sy = window.scrollY || window.pageYOffset || 0; hasWin = true; } catch(e){}
    for (const fn of state.listeners){ try { fn(); } catch(e){ console.warn('rec listener failed', e); } }
    if (hasWin && sy > 0 && typeof requestAnimationFrame === 'function'){
      requestAnimationFrame(() => { try { window.scrollTo(0, sy); } catch(e){} });
    }
  }

  function setVendor(v){
    const next = String(v || '');
    if (state.vendor === next) return;
    state.vendor = next;
    state.globalIds = new Set();
    if (state.fbOps) subscribeGlobal();
    notify();
  }
  // setBranch kept as no-op for API compatibility with earlier vendor-page
  // integrations. Marks are now global-only — there is no per-branch scope.
  function setBranch(b){ state.branch = String(b || '').toUpperCase(); t5Start(); expStart(); }

  /* 🔴 Top 500 현재 없음 — 2026-10-25 사장님:
       "그로서리 Top 500 점검에서 없음(✗)이 나온 제품을 오더센터에서 계속 강조(깜빡임)해서
        실제 오더 → 매장 딜리버리까지 이어지게."
     - 연결표 top500-map.json (만들기: _Claude_Tools/build_top500_map.js — 바코드로만 맞춤)
         { vendors: { <vendor>: { <productId>: <Top 500 itemId> } } }
     - 점검 기록 inventory/keyItems/grocery/checks/<날짜>/<날짜>_<지점>_<구역>/s  { itemId: 'o'|'x'|'n' }
       오늘 점검한 품목은 오늘 결과만 본다(매일 백지에서 새로 체크). 오늘 아직 안 본 품목은
       어제 ✗ 를 이어서 강조한다 — 아침에 오더를 넣는 사람이 어제 빠진 것을 놓치지 않게.
     - 내 지점(km_branch) 기준. 지점이 없으면(오너 전체 보기) 표시하지 않는다. */
  //   ✅ 오더하면 사라진다: 이 지점이 그 품목(어느 벤더 상품이든 연결된 것)을 ✗ 표시 이후에 오더(보내기·메일·복사·비우기)하면
  //   expiry/<지점>/ordRecent/<벤더::품번> 에 남는 기록을 보고 모든 오더센터에서 즉시 깜빡임을 끈다.
  const T5 = { map: null, rev: null, out: new Set(), unsubs: [], key: '' };
  const T5_STORE = { CORAL_SPRINGS:'coral', HOLLYWOOD:'hollywood', LASOLAS:'lasolas', LAS_OLAS:'lasolas',
                     MIAMI:'miami', PEMBROKE_PINES:'pembroke', PEMBROKE:'pembroke', WEST_PALM:'wpb', WEST_PALM_BEACH:'wpb' };
  const T5_ZONES = ['dry', 'drinks', 'cold', 'frozen', 'alcohol'];
  const T5_WAIT = 7 * 86400000;   // 입고 대기 기본 1주일 (사장님 2026-10-25) — 벤더별로 바꿀 때 여기부터
  const t5md = ts => { const d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate(); };
  // 🌐 2026-10-25 사장님: "한국말만 나와, 영어·스패니쉬 버전이 안돼" — 페이지 언어(currentLang/LANG/kimchi_lang)를 따른다
  const T5T = {
    outB:    { ko:'🔴 Must-Stock Items 없음 · 오더!', en:'🔴 Must-Stock Items out · Order!', es:'🔴 Must-Stock Items agotado · ¡Pedir!' },
    outTip:  { ko:'Must-Stock Items — ❌ 없음 표시 또는 재고 🔴 긴급 — 오더하세요', en:'Must-Stock Items — marked ❌ Out or 🔴 critical count — please order', es:'Must-Stock Items — marcado ❌ No hay o 🔴 crítico — hagan el pedido' },
    lateB:   { ko:'🟠 입고 지연 · {d} 주문', en:'🟠 Late · ordered {d}', es:'🟠 Atrasado · pedido {d}' },
    lateTip: { ko:'{d} 주문했는데 1주일이 지나도 매장에 없음 — 다시 시키기 전에 벤더에 확인', en:'Ordered {d}, still not on the shelf after a week — call the vendor before reordering', es:'Pedido {d}, sigue sin estar en tienda tras una semana — llamen al proveedor antes de volver a pedir' },
    waitB:   { ko:'🟡 주문함 {d} · 입고 대기', en:'🟡 Ordered {d} · waiting', es:'🟡 Pedido {d} · en espera' },
    waitTip: { ko:'{d} 주문함{q} — {u} 까지 입고 대기. 다시 담지 마세요', en:'Ordered {d}{q} — waiting for delivery until {u}. Do not reorder', es:'Pedido {d}{q} — en espera de entrega hasta {u}. No vuelvan a pedir' },
    already: { ko:'이미 주문한 품목입니다', en:'This item was already ordered', es:'Este artículo ya fue pedido' },
    more:    { ko:'그래도 더 담을까요?', en:'Add more anyway?', es:'¿Agregar más de todos modos?' },
    head:    { ko:'🔴 Must-Stock Items 매장에 없음 · {n}개 품목', en:'🔴 Must-Stock Items out on shelf · {n} items', es:'🔴 Must-Stock Items sin producto · {n} artículos' },
    close:   { ko:'닫기', en:'Close', es:'Cerrar' },
    sub:     { ko:'Must-Stock Items — ❌ 없음 표시 또는 재고 🔴 긴급 품목 — 누르면 그 상품으로 바로 갑니다. 오더하면 🟡 입고 대기(1주일)로 바뀝니다.', en:'Must-Stock Items — marked ❌ Out or 🔴 critical count — tap to jump to the product. Once ordered they move to 🟡 waiting (1 week).', es:'Must-Stock Items — marcado ❌ No hay o 🔴 crítico — toquen para ir al producto. Al pedir pasan a 🟡 en espera (1 semana).' },
    out:     { ko:'🔴 없음 · 오더하세요', en:'🔴 Out · please order', es:'🔴 Sin producto · hagan el pedido' },
    lowB:    { ko:'🔸 조금 남음 · 미리 오더', en:'🔸 Running low · order now', es:'🔸 Queda poco · pedir ya' },
    lowTip:  { ko:'Must-Stock Items — 매장에 조금 남음 — 떨어지기 전에 오더하세요', en:'Must-Stock Items — only a few left — order before it runs out', es:'Must-Stock Items — quedan pocos — pidan antes de que se acabe' },
    low:     { ko:'🔸 조금 남음 · 떨어지기 전에 오더하세요', en:'🔸 Running low · order before it runs out', es:'🔸 Queda poco · pidan antes de que se acabe' },
    lowN:    { ko:' · 🔸 조금 남음 {n}', en:' · 🔸 low {n}', es:' · 🔸 queda poco {n}' },
    fabLow:  { ko:'🔸 Must-Stock Items 조금 남음 {n}', en:'🔸 Must-Stock Items low {n}', es:'🔸 Must-Stock Items queda poco {n}' },
    late:    { ko:'🟠 입고 지연 — 주문 1주일이 지나도 없음 · 벤더 확인', en:'🟠 Late delivery — still out a week after ordering · call the vendor', es:'🟠 Entrega atrasada — sigue sin llegar una semana después · llamen al proveedor' },
    wait:    { ko:'🟡 주문함 · 입고 대기 (1주일) — 다시 시키지 마세요', en:'🟡 Ordered · waiting for delivery (1 week) — do not reorder', es:'🟡 Pedido · en espera de entrega (1 semana) — no vuelvan a pedir' },
    ord:     { ko:'{d} 주문', en:'ordered {d}', es:'pedido {d}' },
    done:    { ko:'✓ 오더 완료', en:'✓ Order done', es:'✓ Pedido hecho' },
    none:    { ko:'지금은 없습니다', en:'Nothing missing right now', es:'No falta nada por ahora' },
    fab:     { ko:'🔴 Must-Stock Items 없음 {n}', en:'🔴 Must-Stock Items out {n}', es:'🔴 Must-Stock Items agotado {n}' },
    fabTip:  { ko:'Must-Stock Items — ❌ 없음 표시 또는 재고 🔴 긴급 — 눌러서 보기', en:'Must-Stock Items — marked ❌ Out or 🔴 critical count — tap to see', es:'Must-Stock Items — marcado ❌ No hay o 🔴 crítico — toquen para ver' },
    ask:     { ko:'「{n}」\n오더 완료로 표시할까요?\n\n→ 🟡 입고 대기(1주일)로 바뀌고 빨간 목록에서 빠집니다.\n   1주일이 지나도 매장에 없으면 🟠 입고 지연으로 다시 뜹니다.',
               en:'"{n}"\nMark this as ordered?\n\n→ It moves to 🟡 waiting for delivery (1 week) and leaves the red list.\n   If it is still not on the shelf after a week, it comes back as 🟠 late delivery.',
               es:'"{n}"\n¿Marcar como pedido?\n\n→ Pasa a 🟡 en espera de entrega (1 semana) y sale de la lista roja.\n   Si después de una semana sigue sin estar en tienda, vuelve como 🟠 entrega atrasada.' },
    fail:    { ko:'저장하지 못했습니다 — 다시 해 주세요 ({e})', en:'Could not save — please try again ({e})', es:'No se pudo guardar — intenten de nuevo ({e})' },
  };
  function t5Lang(){
    let l = '';
    try { if (typeof currentLang !== 'undefined') l = currentLang; } catch(e){}        // index.html
    try { if (!l && typeof LANG !== 'undefined') l = LANG; } catch(e){}                // rheebros·hanmi·wismettac·namdaemun
    if (!l) try { l = localStorage.getItem('kimchi_lang') || ''; } catch(e){}
    l = String(l || 'ko').toLowerCase().slice(0, 2);
    return (l === 'en' || l === 'es') ? l : 'ko';
  }
  function t5t(k, vars){ let t = (T5T[k] && (T5T[k][t5Lang()] || T5T[k].en)) || k; for (const [a, b] of Object.entries(vars || {})) t = t.split('{' + a + '}').join(b); return t; }
  const esc5 = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
  // 언어 버튼을 누르면 떠 있는 버튼 글자도 바로 바꾼다
  let __t5LastLang = '';
  if (typeof setInterval === 'function') setInterval(() => { const l = t5Lang(); if (l !== __t5LastLang) { __t5LastLang = l; try { t5Panel(); } catch(e){} } }, 1500);
  function t5Day(off){ return new Date(Date.now() - off * 86400000).toLocaleDateString('en-CA', { timeZone:'America/New_York' }); }
  /* 🔒 2026-12-25 사장님 "무조건 보안이 생명이야" — 판매량 목록은 공개 파일이 아니라 로그인한 직원만 읽는 곳(catalog/planogramStd)에 있다.
       filesV/<이름> = 버전, files/<이름> = { v, s:JSON 글 }. 같은 버전은 이 기기에 둔 것을 쓴다 (kfood-guide/km-pdata.js 와 같은 상자). */
  function t5Get(path, n){
    return new Promise((ok, no) => {
      let off = null, done = false;
      const end = f => x => { if (done) return; done = true; setTimeout(() => { try { off && off(); } catch(e){} }, 0); f(x); };
      off = state.fbOps.onValue(state.fbOps.ref(state.db, 'catalog/planogramStd/' + path), end(s => ok(s.val())), end(no));
    }).catch(e => { if (!(n > 0)) throw e; return new Promise(r => setTimeout(r, 1500)).then(() => t5Get(path, n - 1)); });   // 로그인 토큰이 늦게 붙으면 다시
  }
  async function t5Staff(name){
    const v = await t5Get('filesV/' + name, 8); if (!v) return null;
    const key = 'https://specialmasterdj-sketch.github.io/kfood-guide/__pdata/' + name + '?v=' + encodeURIComponent(v);
    let box = null; try { box = await caches.open('km-pdata-v1'); const hit = await box.match(key); if (hit) return await hit.json(); } catch(e){}
    const o = await t5Get('files/' + name, 2); if (!o || typeof o.s !== 'string') return null;
    const j = JSON.parse(o.s);
    if (box && o.v === v) try { for (const q of await box.keys()) if (q.url.indexOf('/__pdata/' + name + '?') > 0) await box.delete(q); await box.put(key, new Response(o.s, { headers: { 'Content-Type': 'application/json' } })); } catch(e){}
    return j;
  }
  function t5Start(){
    if (!T5.map) {
      T5.map = {};
      /* 📷 2026-12-18 사장님 "매장에 없음 목록이 사진이 없잖아 사진 넣어야지" — 벤더::품번 → 사진 주소 (오더 카드와 같은 카탈로그 사진) */
      fetch('top1000-img.json?v=20261221a').then(r => r.ok ? r.json() : null)
        .then(j => { if (j) { T5.img = j; if (document.getElementById('km-t5-sheet')) t5Open(); } }).catch(() => {});
      fetch('top1000-map.json?v=20261221a').then(r => r.ok ? r.json() : null)
        .then(j => {
          if (!j || !j.vendors) return;
          T5.map = j.vendors; T5.mapj = j;
          T5.names = j.names || {};
          T5.codes = j.codes || {};
          T5.alias = j.alias || {};
          // 거꾸로: Top 500 itemId → ordRecent 열쇠들 (order-log.js 의 itemKey 와 글자까지 같게)
          T5.rev = {};
          for (const [v, m] of Object.entries(j.vendors)) for (const [pid, item] of Object.entries(m))
            (T5.rev[item] = T5.rev[item] || []).push((v + '::' + pid).replace(/[.#$\[\]\/]/g, '_'));
          if (T5.recompute) T5.recompute(); else notify();
        }).catch(() => {});
    }
    /* 2026-12-06 사장님: "탑 500이 아니라 탑 1000으로" — 기준을 Top 1000 재고 점검(kfood-guide top500.html)으로.
         inventory/top500/<지점>/<원래코드> = { qty, ts }   (Top 1000 화면이 저장하는 개수)
         직원 저장소 top1000-<지점>            = 판매량(qty)·기간(days) → 안전재고 = max(round(일평균×3), 2)
       Top 1000 화면과 같은 규칙: 개수 < 안전재고/2 = 🔴 긴급 → 여기서 '없음'. 14일 넘게 다시 안 센 기록은 쓰지 않는다. */
    const store = ({ LAS_OLAS:'LASOLAS', PEMBROKE:'PEMBROKE_PINES' })[state.branch] || (T5_STORE[state.branch] ? state.branch : '');
    const key = store + '|' + t5Day(0);
    if (!state.fbOps || T5.key === key) return;
    T5.key = key;
    T5.unsubs.forEach(u => { try { u(); } catch(e){} });
    T5.unsubs = []; T5.out = new Set();
    if (!store) { notify(); return; }
    const { ref, onValue } = state.fbOps;
    let ordered = {}, counts = {}, sales = null, adds = {}, hide = {}, route = {}, alc = null, info = null, infoAsked = false;
    T5.ordered = null;
    t5Staff('top1000-' + store).then(j => { if (j && j.items) { sales = { days: +j.days || 90, q: {} }; T5.rank = {}; T5.store = store; j.items.forEach(it => { sales.q[it.code] = +it.qty || 0; T5.rank[it.code] = +it.rank || 0; }); sales.list = j; recompute(); } })
      .catch(() => {});
    t5Staff('top1000-alcohol').then(j => { alc = j; recompute(); }).catch(() => {});
    const recompute = () => {
      /* 🏆 2026-12-18 사장님 "1단계 시작" — 계산은 must-link.js 한 곳에서 (지점 현황판 vendor-order-center.html 과 같은 코드).
           벤더 품번이 연결되지 않은 ❌ 도 POS 거래처별로 빠짐없이 나온다. ⏳ 오더 뒤 1주일 🟡, 2주까지 🟠, 그 뒤 🔴. */
      if (!window.kmMustLink || !T5.map || !T5.codes) return;
      const d = T5.d = { map: T5.mapj, store, counts, ordered, adds, hide, alc, info, route, list: sales && sales.list };
      const res = T5.res = window.kmMustLink.compute(d), st = res.st, out = new Set();
      st.forEach((x, id) => { if (x.s === 'out' || x.s === 'late') out.add(id); });
      if (!infoAsked && res.rows.some(x => x.nolink)) {   // 거래처·사진은 연결 안 된 품목이 있을 때만 받는다
        infoAsked = true;
        fetch('must-info.json?v=20261221a').then(r => r.ok ? r.json() : null).then(j => { info = j; recompute(); if (document.getElementById('km-t5-sheet')) t5Open(); }).catch(() => {});
      }
      T5.prow = new Map(res.rows.map(x => [x.v + '::' + x.pid, x]));   // 벤더::품번 → 줄 (한 품번이 매장 상품 여럿을 채울 수 있어 줄로 찾는다)
      T5.out = out; T5.st = st; notify(); t5Panel();
      if (!T5.pre && res.rows.length) { T5.pre = true; setTimeout(() => { try { t5Load(); } catch(e){} }, 4000); }   // 보내기 직전 확인에 쓸 장바구니·추천 자료
    };
    T5.recompute = recompute;
    try {
      const u = onValue(ref(state.db, 'inventory/top500/' + store),
        snap => { counts = (snap && snap.val && snap.val()) || {}; recompute(); }, () => {});
      if (typeof u === 'function') T5.unsubs.push(u);
    } catch(e){}
    try {
      const u = onValue(ref(state.db, 'expiry/' + state.branch + '/ordRecent'),
        snap => { ordered = T5.ordered = (snap && snap.val && snap.val()) || {}; recompute(); }, () => {});
      if (typeof u === 'function') T5.unsubs.push(u);
    } catch(e){}
    // 사장님이 보낸 상품 · 이 지점에서 뺀 상품 · 오더처 메모
    [['inventory/top1000Add/' + store, v => { adds = v; }], ['inventory/top1000Hide/' + store, v => { hide = v; }], ['inventory/top1000Route', v => { route = v; }]].forEach(([p, f]) => {
      try { const u = onValue(ref(state.db, p), snap => { f((snap && snap.val && snap.val()) || {}); recompute(); }, () => {}); if (typeof u === 'function') T5.unsubs.push(u); } catch(e){}
    });
    // 자정이 지나면 날짜를 바꿔 다시 받는다 (화면을 켜 둔 채 다음 날이 돼도 백지부터)
    if (!T5.timer) T5.timer = setInterval(() => { if (T5.key && T5.key.split('|')[1] !== t5Day(0)) t5Start(); }, 60000);
  }
  /* 🔴 어디서나 보이게 — 2026-10-25 사장님: "어디에도 안 보여"
     수천 개 상품 사이에 깜빡이는 카드가 묻혀 있어서, 모든 오더 화면 왼쪽 아래에
     「🔴 Top 500 없음 N」 버튼을 띄운다. 누르면 벤더별 목록, 품목을 누르면
     그 벤더 화면으로 가서 품번으로 검색해 그 상품 하나만 보여 준다(?t5q=품번). */
  const T5_PAGE = { rhee_full:'rheebros.html', wismettac:'wismettac.html', wang:'hanmi.html', namdaemun:'namdaemun.html' };
  const T5_VNAME = { rhee_full:'Rhee Bros (리브)', wismettac:'Wismettac', wang:'Wang·Hanmi (왕·한미)', namdaemun:'Namdaemun (남대문)', gold_coast:'Gold Coast', kc_trading:'KC Trading', weichuan:'Wei Chuan', jfc:'JFC', eastland:'Eastland (이스트랜드)',
    seoul_trading:'Seoul Trading (서울)', well_luck:'Well Luck (웰럭)', walong:'Walong (왈롱)', ocm:'OCM', eastern_wine:'Eastern Wine', faf:'FAF',
    aaf:'AAF', pocas:'Pocas', two_bros_food:'Two Bros', haitai:'Haitai (해태)', link:'Link', freshpoint:'FreshPoint',
    koco_trading:'KOCO', jb:'JB', fiko:'FIKO', lucky8:'Lucky 8', pulmuone:'Pulmuone (풀무원)', eden:'Eden' };
  function t5List(){
    return (T5.res && T5.res.rows) || [];
  }
  // 벤더 품번이 없는 품목: 거래처가 오더센터에 있으면 그 벤더 화면으로, 아니면 Must-Stock Items 화면의 그 상품으로
  function t5GoNo(pid, ov){
    if (ov) { const pg = T5_PAGE[ov] || 'index.html'; location.href = pg + (pg === 'index.html' ? '?vendor=' + encodeURIComponent(ov) : ''); return; }
    location.href = 'https://specialmasterdj-sketch.github.io/kfood-guide/top500.html?top=1000&branch=' + encodeURIComponent(T5.d.store) + '&q=' + encodeURIComponent(window.kmMustLink.dig(pid));
  }
  // Must-Stock Items 화면의 ❌ → 🛒 (주문하면 저절로) — 여러 코드를 한 번에
  function t5SetOrd(codes){
    if (!codes.length || !T5.d) return Promise.resolve();
    const by = (me() || {}).name || '', kts = Date.now(), base = 'inventory/top500/' + T5.d.store, fb = window.__kmFb, p = {};
    codes.forEach(c => { p[c + '/k'] = 'ord'; p[c + '/kts'] = kts; p[c + '/kby'] = by; p[c + '/was'] = window.kmMustLink.wasOf((T5.d.counts || {})[c]); });
    if (fb && fb.update) return fb.update(fb.ref(fb.db, base), p);
    return Promise.all(Object.entries(p).map(([k, v]) => state.fbOps.set(state.fbOps.ref(state.db, base + '/' + k), v)));
  }
  function t5SameStore(b){ b = String(b || '').toUpperCase(); return !!T5.d && (({ LAS_OLAS:'LASOLAS', PEMBROKE:'PEMBROKE_PINES' })[b] || b) === T5.d.store; }
  /** 주문을 보냈을 때 order-log.js 가 부른다 — 주문한 품목이 Must-Stock 화면에서 ❌ 면 🛒 오더 진행 중으로 */
  function markOrdered(branch, vendor, ids){
    if (!t5SameStore(branch) || !T5.res) return;
    const cs = window.kmMustLink.toOrder(T5.d, T5.res, vendor, ids);
    if (cs.length) t5SetOrd(cs).catch(e => console.warn('[must-stock] 🛒 표시 실패', e));
  }
  /** 이 지점에서 이 품번을 마지막으로 주문한 시각 (기록을 못 읽었으면 null) */
  function orderedTs(branch, vendor, id){
    if (!t5SameStore(branch) || !T5.ordered) return null;
    const o = T5.ordered[(vendor + '::' + id).replace(/[.#$\[\]\/]/g, '_')]; return (o && +o.ts) || 0;
  }
  /** 장바구니 중 예전에 보낸 주문 그대로인 품번들 {품번: 시각} */
  function leftoverIds(branch, vendor, items){ return t5SameStore(branch) && T5.ordered ? window.kmMustLink.leftover(items, T5.ordered, vendor).ids : {}; }
  function t5Go(v, pid){
    const page = T5_PAGE[v] || 'index.html';
    const here = (location.pathname.split('/').pop() || 'index.html');
    const MC = window.kmMustCart, bd = page === here && MC && MC.brandOf && !MC.has(pid) ? MC.brandOf(pid) : '';   // 왕·한미 ↔ CJ 카탈로그가 다르면 그쪽으로 바꿔 연다
    if (bd) { MC.setBrand(bd); location.href = page + '?t5q=' + encodeURIComponent(pid); return; }
    if (page === here && (page !== 'index.html' || state.vendor === v)) { t5Search(pid); t5Close(); return; }
    location.href = page + (page === 'index.html' ? '?vendor=' + encodeURIComponent(v) + '&' : '?') + 't5q=' + encodeURIComponent(pid);
  }
  function t5Search(q){
    const box = document.getElementById('search-input-box') || document.getElementById('search') ||
                document.querySelector('input[type="search"]');
    if (!box) return false;
    if (window.kmMustCart && window.kmMustCart.show) try { window.kmMustCart.show(q); } catch(e){}   // 남대문: 그 상품이 있는 탭으로 먼저 바꾼다
    box.value = q;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    try { box.scrollIntoView({ block:'start' }); } catch(e){}
    return true;
  }
  /* ✓ 오더 완료 — 앱 밖(전화·벤더 사이트)에서 주문했을 때 그 지점 수퍼바이저 이상이 직접 넘긴다.
     ordRecent 에 주문 기록을 남겨 🟡 입고 대기(1주일)로 — 1주일 뒤에도 ✗ 면 🟠 지연으로 다시 뜬다. (2026-10-25 사장님) */
  function t5CanClear(){
    const m = me() || {}, r = String(m.role || '').toUpperCase();
    if (canMark()) return true;   // 오너·전무
    if (!/MANAGER|SUPERVISOR|GERENTE|매니저|점장|감독/.test(r)) return false;
    return String(m.branch || '').toUpperCase() === state.branch;
  }
  function t5MarkDone(v, pid){
    const item = T5.map && T5.map[v] && T5.map[v][pid], row = t5List().find(x => x.v === v && x.pid === pid);
    const nm = (row && row.nm) || (item && T5.names && T5.names[item]) || [pid, ''];
    if (!window.confirm(t5t('ask', { n: (t5Lang() === 'ko' ? (nm[1] || nm[0]) : nm[0]) || pid }))) return;
    if (!state.fbOps || !state.branch) return;
    if (row && row.nolink) { t5SetOrd([row.code]).then(() => t5Open()).catch(e => alert(t5t('fail', { e: (e && e.message) || e }))); return; }
    const ts = Date.now(), key = (v + '::' + pid).replace(/[.#$\[\]\/]/g, '_');
    const day = new Date(ts).toLocaleDateString('en-CA', { timeZone:'America/New_York' });
    state.fbOps.set(state.fbOps.ref(state.db, 'expiry/' + state.branch + '/ordRecent/' + key), { d: day, q: 0, ts, by: (me() || {}).name || '', manual: true })
      .then(() => { markOrdered(state.branch, v, [pid]); t5Open(); }).catch(e => alert(t5t('fail', { e: (e && e.message) || e })));
  }
  /* 사진 순서: 직원이 올린 사진 → 벤더 카탈로그 사진 → (없으면) 📷 빈 칸. 'k:' = kfood-guide 의 Must-Stock 사진 */
  function t5Img(v, pid, row){
    let u = '';
    if (row && row.nolink) { u = (T5.up && T5.up[pid]) || row.img || ''; if (u.slice(0, 2) === 'p:') return 'https://specialmasterdj-sketch.github.io/kfood-guide/planogram-std/img/' + u.slice(2) + '.jpg'; }
    if (row && row.nolink) return u.slice(0, 2) === 'k:' ? 'https://specialmasterdj-sketch.github.io/kfood-guide/' + u.slice(2) : u.slice(0, 2) === 'o:' ? u.slice(2) : u;
    try { u = (window.kmImg && window.kmImg.get(v, pid)) || ''; } catch(e){}
    if (!u) u = (T5.img && T5.img[v] && T5.img[v][pid]) || '';
    return u.slice(0, 2) === 'k:' ? 'https://specialmasterdj-sketch.github.io/kfood-guide/' + u.slice(2) : u;
  }
  // 직원이 Must-Stock 화면에서 올린 사진 (catalog/photos/<코드>) — 카탈로그 사진이 없는 품목만 하나씩
  function t5Uploads(rows){
    if (!state.fbOps) return;
    T5.up = T5.up || {};
    rows.filter(x => x.nolink && !x.img && T5.up[x.pid] === undefined).slice(0, 200).forEach(x => {
      T5.up[x.pid] = ''; let n = String(x.pid).replace(/\D/g, ''); while (n.length > 6 && n[0] === '0') n = n.slice(1);
      [...new Set([x.pid, n])].forEach(k => { if (!k || /[.#$\[\]\/]/.test(k)) return; try {
        const u = state.fbOps.onValue(state.fbOps.ref(state.db, 'catalog/photos/' + k), s => { const v = s && s.val && s.val(); if (typeof v === 'string' && !T5.up[x.pid]) { T5.up[x.pid] = v;
          document.querySelectorAll('#km-t5-sheet .km-t5-sh-it').forEach(b => { if (b.dataset.p === x.pid) { const i = document.createElement('img'); i.src = v; i.alt = ''; const h = b.querySelector('.km-t5-ph'); h.textContent = ''; h.appendChild(i); } }); }
          setTimeout(() => { if (typeof u === 'function') u(); }, 0); }, () => {}); } catch(e){} });
    });
  }
  /* 🛒 2단계 — 추천 수량과 '모두 담기'. 계산은 must-link.js plan(), 담기는 각 화면이 내놓는 window.kmMustCart */
  const T5S = {
    wk:     { ko:'주 {w}개 판매', en:'sells {w}/wk', es:'vende {w}/sem' },
    box:    { ko:'1박스 {u}개', en:'{u} per case', es:'{u} por caja' },
    nobox:  { ko:'1박스 개수 확인', en:'check case size', es:'revisar caja' },
    rec:    { ko:'추천 {n}박스', en:'suggest {n} cs', es:'sugerido {n} cj' },
    over:   { ko:'🎯 사장님 수량 {n}', en:'🎯 Owner qty {n}', es:'🎯 Cant. dueño {n}' },
    cart:   { ko:'🛒 {n} 담김', en:'🛒 {n} in cart', es:'🛒 {n} en carrito' },
    hub:    { ko:'🏬 라스올라스에서 받는 품목', en:'🏬 Comes from Las Olas', es:'🏬 Viene de Las Olas' },
    pc:     { ko:'🥬 낱개로만 주문', en:'🥬 Pieces only', es:'🥬 Solo por unidad' },
    other:  { ko:'{v} 장바구니에 있음', en:'already in {v} cart', es:'ya en carrito {v}' },
    late:   { ko:'이미 주문함 · 벤더 확인', en:'already ordered · call vendor', es:'ya pedido · llamar' },
    recv:   { ko:'🔁 {d}일 전 받음', en:'🔁 received {d}d ago', es:'🔁 recibido hace {d}d' },
    alt:    { ko:'주 거래처 {v}', en:'usually from {v}', es:'normalmente de {v}' },
    dup:    { ko:'같은 상품 #{p}', en:'same item as #{p}', es:'mismo que #{p}' },
    exp:    { ko:'⚠️ 유통기한 {n}번 지남', en:'⚠️ expired {n}x here', es:'⚠️ venció {n}x aquí' },
    slow:   { ko:'🐢 1박스 = {w}주치', en:'🐢 1 case = {w} weeks', es:'🐢 1 caja = {w} semanas' },
    nosale: { ko:'판매 기록 없음', en:'no sales record', es:'sin ventas' },
    nopack: { ko:'1박스 개수 확인', en:'check case size', es:'revisar caja' },
    ea:     { ko:'낱개 단위 벤더', en:'sold by each', es:'por unidad' },
    all:    { ko:'🛒 모두 담기 · {k}품목 {n}박스', en:'🛒 Add all · {k} items, {n} cases', es:'🛒 Agregar todo · {k} art., {n} cajas' },
    zero:   { ko:'담을 수량을 + 로 정하세요', en:'Set quantities with +', es:'Elija cantidades con +' },
    skip:   { ko:'확인 필요 {k}개는 자동으로 담지 않습니다 — 필요하면 + 를 누르세요', en:'{k} need a check and are not added — press + if needed', es:'{k} por revisar no se agregan — use + si hace falta' },
    go:     { ko:'{v} 화면에서 추천 수량으로 담기 →', en:'Add suggested qty in {v} →', es:'Agregar cantidades en {v} →' },
    brand:  { ko:'{v} 품목 {k}개 담으러 가기 →', en:'{k} {v} items — open {v} →', es:'{k} artículos {v} — abrir {v} →' },
    view:   { ko:'장바구니 보기 →', en:'View cart →', es:'Ver carrito →' },
    left:   { ko:'⚠️ 이 장바구니에 지난 주문과 똑같은 {k}품목이 남아 있습니다 (가장 많은 것: {d} 주문). 이미 보낸 주문이면 [장바구니 보기]에서 먼저 비우세요 — 그냥 보내면 또 주문됩니다.', en:'⚠️ {k} items identical to past orders are still in this cart (mostly {d}). If they were already sent, open [View cart] and clear it first — otherwise they will be ordered again.', es:'⚠️ Quedan {k} artículos iguales a pedidos anteriores en este carrito (la mayoría del {d}). Si ya se enviaron, abra [Ver carrito] y vacíelo primero — si no, se pedirán otra vez.' },
    has:    { ko:'장바구니에 이미 {k}품목이 있습니다', en:'{k} items already in this cart', es:'Ya hay {k} artículos en este carrito' },
    cartOld:{ ko:'🛒 {n} 담김 · {d} 주문 그대로', en:'🛒 {n} in cart · left from {d} order', es:'🛒 {n} en carrito · del pedido {d}' },
    ask:    { ko:'[{b}] {v} 장바구니에 {k}품목 {n}박스를 담을까요?\n\n담기만 합니다. 주문은 장바구니에서 확인한 뒤 보내세요.', en:'[{b}] Add {k} items ({n} cases) to the {v} cart?\n\nThis only fills the cart. Review it, then send the order.', es:'[{b}] ¿Agregar {k} artículos ({n} cajas) al carrito de {v}?\n\nSolo llena el carrito. Revíselo y luego envíe el pedido.' },
    added:  { ko:'✓ {k}품목을 담았습니다 — 장바구니에서 확인 후 주문하세요', en:'✓ {k} items added — review the cart, then order', es:'✓ {k} artículos agregados — revise y pida' },
  };
  const T5B = { MIAMI:['마이애미','Miami'], PEMBROKE_PINES:['펨브로크 파인즈','Pembroke Pines'], HOLLYWOOD:['할리우드','Hollywood'], CORAL_SPRINGS:['코럴 스프링스','Coral Springs'], LASOLAS:['라스올라스','Las Olas'], WEST_PALM:['웨스트 팜','West Palm'] };
  function t5s(k, vars){ let t = (T5S[k] && (T5S[k][t5Lang()] || T5S[k].en)) || k; for (const [a, b] of Object.entries(vars || {})) t = t.split('{' + a + '}').join(b); return t; }
  const t5CartBranch = () => { try { return (localStorage.getItem('km_branch') || '').toUpperCase(); } catch(e){ return ''; } };
  const t5Here = v => v === state.vendor && state.branch === t5CartBranch() && (T5_PAGE[v] || 'index.html') === (location.pathname.split('/').pop() || 'index.html') && !!window.kmMustCart;
  // 추천 자료와 지점 장바구니(벤더 전부)는 목록을 열 때만 읽는다
  function t5Load(){
    if (!T5.pack && !T5.packAsk) { T5.packAsk = true; fetch('must-pack.json?v=20261221a').then(r => r.ok ? r.json() : null).then(j => { T5.pack = j; t5Again(); }).catch(() => { T5.packAsk = false; }); }
    const b = state.branch; if (!state.fbOps || !b) return;
    const P = [['orders/' + b + '/_shared', ''], ['carts/rheebros/' + b + '/_shared', 'rhee_full'], ['carts/wismettac/' + b + '/_shared', 'wismettac'], ['carts/hanmi/' + b + '/_shared', 'wang'], ['carts/cj/' + b + '/_shared', 'wang'], ['expiry/' + b + '/recvRecent', '*']];
    const dec = k => { try { return decodeURIComponent(k); } catch(e){ return k; } }, C = {}; let left = P.length, R = {};
    const put = (v, o) => { for (const [k, q] of Object.entries(o || {})) if (+q > 0) C[v + '::' + dec(k).replace(/__(EA|PL)$/, '')] = +q; };
    P.forEach(([p, v]) => { let u, done = false; const fin = () => { if (done) return; done = true; setTimeout(() => { if (typeof u === 'function') u(); }, 0); if (!--left && state.branch === b) { T5.carts = C; T5.recv = R; T5.cartsB = b; t5Again(); } };
      try { u = state.fbOps.onValue(state.fbOps.ref(state.db, p), s => { if (done) return; const o = (s && s.val && s.val()) || {}; if (v === '*') R = o; else if (v) put(v, o); else for (const w of Object.keys(o)) if (!T5_PAGE[w]) put(w, o[w]); fin(); }, fin); } catch(e){ fin(); } });
  }
  // 지금 장바구니(공용 저장본) 에 옛 주문이 남았나
  function t5Left(v){
    const C = T5.carts || {}, c = {}; t5Wd();
    for (const k in C) if (k.indexOf(v + '::') === 0) c[k.slice(v.length + 2)] = C[k];
    return window.kmMustLink.leftover(c, T5.ordered, v);
  }
  function t5Wd(){   // 위스메택 장바구니 번호 → 품번
    const C = T5.carts; if (!T5.pack || !C || C === T5.cartsWd) return;
    const W = T5.pack.wd || {}, mv = []; for (const k in C) if (k.indexOf('wismettac::') === 0 && W[k.slice(11)]) mv.push([k, 'wismettac::' + W[k.slice(11)], C[k]]);
    mv.forEach(x => { delete C[x[0]]; }); mv.forEach(x => { C[x[1]] = x[2]; }); T5.cartsWd = C;
  }
  function t5Again(){ if (document.getElementById('km-t5-sheet')) t5Open(true); }
  function t5Plan(x){
    const here = t5Here(x.v), MC = window.kmMustCart, C = (T5.cartsB === state.branch && T5.carts) || {}, k = x.v + '::' + x.pid;
    t5Wd();
    const sib = t5List().find(y => y.item === x.item && y !== x && C[y.v + '::' + y.pid] > 0);
    const rr = T5.cartsB === state.branch && T5.recv && T5.recv[k.replace(/[.#$\[\]\/]/g, '_')], ra = rr && rr.d ? Math.floor((Date.now() - Date.parse(rr.d + 'T00:00:00')) / 864e5) : 99, r = ra <= 10 ? { ago: Math.max(0, ra) } : null, ex = here ? expInfo(x.pid) : null;
    const c = { pack: T5.pack, store: T5.d.store, over: here ? getOverQty(x.pid) : 0, pc: here && isPcOnly(x.pid), hub: !!(window.kmHub && window.kmHub.blocked(x.v, x.pid)),
      recv: r ? r.ago : null, exp: ex ? ex.n : 0, cart: (here && MC.get(x.pid)) || C[k] || 0, other: sib ? sib.v : '', main: T5.main[x.item] };
    const p = window.kmMustLink.plan(x, c), vn = v => String(T5_VNAME[v] || v).replace(/ \(.*/, '');
    const tv = { cart:{ n:c.cart }, other:{ v:vn(c.other) }, recv:{ d:c.recv }, alt:{ v:vn((c.main || {}).v) }, dup:{ p:(c.main || {}).pid }, exp:{ n:c.exp }, slow:{ w:Math.round(p.u / (p.wk || 1)) } }[p.why];
    p.tag = p.why && p.why !== 'wait' ? t5s(p.why, tv) : '';
    const lo = p.why === 'cart' && T5.left && T5.left[x.v] && T5.left[x.v].ids[x.pid]; if (lo) p.tag = t5s('cartOld', { n:c.cart, d:t5md(lo) });
    p.old = !!lo;
    p.here = here && MC.has(x.pid); p.brand = here && !p.here && MC.brandOf ? MC.brandOf(x.pid) : '';
    p.can = p.here && !/^(cart|hub|pc|wait)$/.test(p.why);
    const set = (T5.qty || {})[T5.d.store + '|' + k]; p.q = !p.can ? 0 : set === undefined ? p.sel : set;
    return p;
  }
  // 줄 아래 설명 + 수량 조절
  function t5PlanHTML(p){
    const w = p.wk >= 10 ? Math.round(p.wk) : Math.round(p.wk * 10) / 10;
    return '<span class="km-t5-pl">' + esc5([p.wk ? t5s('wk', { w }) : '', p.u > 0 ? t5s('box', { u:p.u }) : p.why === 'nopack' ? '' : t5s('nobox'), !p.tag ? (p.over ? t5s('over', { n:p.n }) : t5s('rec', { n:p.n })) : ''].filter(Boolean).join(' · ')) + '</span>' + (p.tag ? '<span class="km-t5-tag' + (p.why === 'cart' && !p.old ? ' ok' : '') + '">' + esc5(p.tag) + '</span>' : '');
  }
  /* 🔁 중복 아이템 — 2026-12-21 사장님: "같은 제품을 여러 밴더로부터 받을 경우엔 중복 아이템이라는 메세지, 모든 해당 밴더들에 동시에 연결,
       한 밴더에 오더 완료하면 자동으로 다른 밴더 오더 센터에서도 없어져야" — 사라지는 계산은 must-link.js 한 곳 */
  const T5D = {
    b:    { ko:'🔁 중복 아이템', en:'🔁 Duplicate item', es:'🔁 Artículo duplicado' },
    row:  { ko:'🔁 중복 아이템 · {v}에도 있음 — 한 곳에서만 주문', en:'🔁 Duplicate item · also at {v} — order from one only', es:'🔁 Duplicado · también en {v} — pedir a uno solo' },
    tip:  { ko:'{v}에도 있는 상품입니다. 한 벤더에 주문하면 다른 벤더 목록에서 자동으로 사라집니다.', en:'Also sold by {v}. Once you order from one vendor it disappears from the others.', es:'También lo vende {v}. Al pedirlo a uno, desaparece de los demás.' },
    nocat:{ ko:'이 벤더 카탈로그에 없음 · 벤더에게 직접 요청', en:'Not in this catalog · ask the vendor directly', es:'No está en el catálogo · pedir directo al proveedor' },
  };
  function t5DupT(k, x){ return (T5D[k][t5Lang()] || T5D[k].en).split('{v}').join((x.dup || []).map(v => String(T5_VNAME[v] || v).replace(/ \(.*/, '')).join(', ')); }
  /* 📤 보내기 직전 확인 — 2026-12-21 사장님: "매니저가 오더를 할 때 놓치지 말고 하도록 하는 핵심 보조 기능"
       이 벤더에서 사는 Must-Stock 부족 품목이 장바구니에 없으면 보여 준다. [담고 확인하기] 또는 [그대로 보내기] */
  const T5G = {
    h:    { ko:'⚠️ Must-Stock 부족 품목 {n}개가 이 주문에 없습니다', en:'⚠️ Short Must-Stock items not in this order: {n}', es:'⚠️ Productos Must-Stock que faltan en este pedido: {n}' },
    sub:  { ko:'매장에 없거나 조금 남은 품목입니다.', en:'These are out or low in your store.', es:'Están agotados o quedan pocos en su tienda.' },
    also: { ko:'🔁 다른 벤더에서도 살 수 있는 중복 아이템 {n}개는 목록에서 볼 수 있습니다.', en:'🔁 Duplicate items you can also order here: {n} — see the list.', es:'🔁 Duplicados que también se pueden pedir aquí: {n} — vea la lista.' },
    more: { ko:'외 {n}개', en:'+ {n} more', es:'+ {n} más' },
    see:  { ko:'🛒 목록 보고 담기', en:'🛒 See list and add', es:'🛒 Ver lista y agregar' },
    send: { ko:'그대로 보내기', en:'Send without them', es:'Enviar sin ellos' },
    q:    { ko:'이 주문을 벤더에 보냈나요?', en:'Did you send this order to the vendor?', es:'¿Ya envió este pedido al proveedor?' },
    y:    { ko:'✓ 보냄', en:'✓ Sent', es:'✓ Enviado' },
    n:    { ko:'아직', en:'Not yet', es:'Todavía no' },
    ok:   { ko:'🟡 입고 대기로 넘겼습니다', en:'🟡 Moved to waiting for delivery', es:'🟡 En espera de entrega' },
  };
  const t5g = (k, n) => (T5G[k][t5Lang()] || T5G[k].en).split('{n}').join(n);
  let t5Pass = { k:'', at:0 };
  function t5Missing(){
    const MC = window.kmMustCart, v = state.vendor; if (!MC || !v || !T5.res || !t5Here(v)) return { must: [], also: [] };
    T5.main = window.kmMustLink.mainVendor(t5List(), T5.ordered, (T5.pack || {}).pv); t5Wd();
    const C = (T5.cartsB === state.branch && T5.carts) || {};
    return window.kmMustLink.missing(t5List(), v, T5.main, pid => +MC.get(pid) > 0,
      x => !!(window.kmHub && window.kmHub.blocked(x.v, x.pid)) || t5List().some(y => y.item === x.item && y.v !== v && C[y.v + '::' + y.pid] > 0));
  }
  function t5Guard(go){
    const key = state.branch + '|' + state.vendor; let m;
    try { m = t5Missing(); } catch(e){ console.warn('[must-stock] guard', e); return go(); }
    if (!m.must.length || (t5Pass.k === key && Date.now() - t5Pass.at < 10 * 6e4)) return go();
    const old = document.getElementById('km-t5-guard'); if (old) old.remove();
    const d = document.createElement('div'); d.id = 'km-t5-guard';
    d.innerHTML = '<div role="dialog" aria-modal="true"><b>' + esc5(t5g('h', m.must.length)) + '</b><p>' + esc5(t5g('sub')) + '</p><ul>' +
      m.must.slice(0, 6).map(x => '<li>' + (x.s === 'out' ? '🔴 ' : '🔸 ') + esc5((t5Lang() === 'ko' && x.nm[1]) || x.nm[0] || x.pid) + '</li>').join('') + (m.must.length > 6 ? '<li>' + esc5(t5g('more', m.must.length - 6)) + '</li>' : '') + '</ul>' +
      (m.also.length ? '<p>' + esc5(t5g('also', m.also.length)) + '</p>' : '') +
      '<button type="button" data-g="see">' + esc5(t5g('see')) + '</button><button type="button" data-g="send">' + esc5(t5g('send')) + '</button></div>';
    d.addEventListener('click', e => {
      const b = e.target.closest('[data-g]'); if (e.target !== d && !b) return;
      d.remove(); if (!b) return;
      if (b.dataset.g === 'send') { t5Pass = { k: key, at: Date.now() }; go(); } else { T5.vf = state.vendor; t5Open(); }
    });
    document.body.appendChild(d); d.querySelector('button').focus();
  }
  // 화면마다 있는 보내기 함수(이메일·복사·인쇄·엑셀)를 감싼다. 안에서 서로 부를 때는 한 번만 묻는다.
  function t5Wrap(){
    ['emailWithPDF', 'emailOrder', 'copyOrderText', 'copyHtmlOrder', 'printOrder', 'downloadCSV'].forEach(n => {
      const f = window[n]; if (typeof f !== 'function' || f.__t5) return;
      const w = function(...a){ if (T5.busy) return f.apply(this, a); const me0 = this;
        t5Guard(() => { T5.busy = true; try { const r = f.apply(me0, a); if (/^(copyHtmlOrder|printOrder|downloadCSV)$/.test(n)) setTimeout(t5AskSent, 1500); return r; } finally { T5.busy = false; } }); };
      w.__t5 = 1; window[n] = w;
    });
  }
  // 인쇄·복사·엑셀은 '보냈다'가 아닐 수 있어 한 번 묻는다 — [보냄] 이면 주문 기록이 남아 모든 벤더 목록에서 사라진다
  function t5AskSent(){
    const v = state.vendor, b = state.branch, src = window.KM && window.KM.state && window.KM.state.orders && window.KM.state.orders[v]; if (!src || !t5Here(v)) return;
    const items = {}; for (const [k, q] of Object.entries(src)) if (+q > 0) { const id = k.replace(/__(EA|PL)$/, ''); items[id] = (items[id] || 0) + +q; }
    if (!Object.keys(items).length || document.getElementById('km-t5-sent')) return;
    const d = document.createElement('div'); d.id = 'km-t5-sent';
    d.innerHTML = '<span>' + esc5(t5g('q')) + '</span><button type="button" data-y="1">' + esc5(t5g('y')) + '</button><button type="button">' + esc5(t5g('n')) + '</button>';
    d.addEventListener('click', e => { const x = e.target.closest('button'); if (!x) return; d.remove(); if (x.dataset.y) { window.kmLogOrder(b, v, items, '보냄 확인'); _recToast(t5g('ok')); } });
    document.body.appendChild(d);
  }
  function t5Bar(v){
    const MC = window.kmMustCart, vn = String(T5_VNAME[v] || v).replace(/ \(.*/, '');
    const ps = t5List().filter(x => x.v === v && x.s !== 'wait' && !x.nolink).map(x => [x, t5Plan(x)]);
    if (!ps.length || v === '_none' || v.indexOf('pos:') === 0) return '';
    if (!t5Here(v)) return '<button type="button" class="km-t5-add" data-go="' + esc5(v) + '">' + esc5(t5s('go', { v:vn })) + '</button>';
    const can = ps.filter(y => y[1].can), on = can.filter(y => y[1].q > 0), n = on.reduce((a, y) => a + y[1].q, 0), chk = can.length - on.length, cart = ps.filter(y => y[1].why === 'cart').length;
    const br = {}; ps.forEach(y => { if (y[1].brand) br[y[1].brand] = (br[y[1].brand] || 0) + 1; });
    const L = T5.left[v] || { n:0, old:0 };
    let h = L.old ? '<p class="km-t5-warn">' + esc5(t5s('left', { k:L.old, d:t5md(L.ts) })) + '</p>' : L.n ? '<small>' + esc5(t5s('has', { k:L.n })) + '</small>' : '';
    if (can.length) h += '<button type="button" class="km-t5-add" data-qty-control="1" data-add="1"' + (on.length ? '' : ' disabled') + '>' + esc5(on.length ? t5s('all', { k:on.length, n }) : t5s('zero')) + '</button>';
    if (cart || L.n) h += '<button type="button" class="km-t5-add alt" data-cart="1">' + esc5(t5s('view')) + '</button>';
    for (const [b, k] of Object.entries(br)) h += '<button type="button" class="km-t5-add alt" data-brand="' + esc5(b) + '">' + esc5(t5s('brand', { v:(MC.brandName && MC.brandName(b)) || b, k })) + '</button>';
    if (chk) h += '<small>' + esc5(t5s('skip', { k:chk })) + '</small>';
    return h;
  }
  function t5AddAll(v){
    if (T5.cartsB !== state.branch) return;
    const on = t5List().filter(x => x.v === v && x.s !== 'wait' && !x.nolink).map(x => [x, t5Plan(x)]).filter(y => y[1].can && y[1].q > 0); if (!on.length) return;
    const m = {}; let n = 0; on.forEach(([x, p]) => { m[x.pid] = p.q; n += p.q; });
    const L = T5.left[v] || {};
    if (!t5Here(v)) return;
    if (!window.confirm((L.old ? t5s('left', { k:L.old, d:t5md(L.ts) }) + '\n\n' : '') + t5s('ask', { b:T5B[state.branch] ? T5B[state.branch][t5Lang() === 'ko' ? 0 : 1] : state.branch, v:String(T5_VNAME[v] || v).replace(/ \(.*/, ''), k:on.length, n }))) return;
    window.kmMustCart.add(m); on.forEach(([x]) => { delete T5.qty[T5.d.store + '|' + x.v + '::' + x.pid]; });
    _recToast(t5s('added', { k:on.length })); t5Open(true);
  }
  function t5Step(v, pid, dn, row){
    const x = t5List().find(y => y.v === v && y.pid === pid); if (!x) return;
    const p = t5Plan(x); if (!p.can) return;
    T5.qty = T5.qty || {}; const q = T5.qty[T5.d.store + '|' + v + '::' + pid] = Math.max(0, Math.min(99, p.q === 0 && dn > 0 && !p.over ? 1 : p.q + dn));
    row.querySelector('.km-t5-qn').textContent = q; row.classList.toggle('on', q > 0);
    const b = document.querySelector('#km-t5-sheet .km-t5-bar'); if (b) b.innerHTML = t5Bar(v);
  }
  function t5Close(){ const d = document.getElementById('km-t5-sheet'); if (d) d.remove(); }
  function t5Open(keep){
    const old = keep === true && document.querySelector('#km-t5-sheet .km-t5-sh-in'), top = old ? old.scrollTop : 0, ov = document.querySelector('#km-t5-sheet .km-t5-vf'), left = ov ? ov.scrollLeft : 0;
    t5Close();
    if (keep !== true) t5Load();
    T5.qty = T5.qty || {}; T5.left = {}; if (T5.carts && T5.cartsB === state.branch) [...new Set(t5List().map(x => x.v))].forEach(v => { T5.left[v] = t5Left(v); });
    T5.main = window.kmMustLink.mainVendor(t5List(), T5.ordered, (T5.pack || {}).pv);
    const all0 = t5List();
    const list = all0.filter(x => x.s !== 'wait'), nLow = new Set(list.filter(x => x.s === 'low').map(x => x.item)).size, nOut = new Set(list.map(x => x.item)).size - nLow;
    const VN = v => window.kmMustLink.vendorLabel(v, T5_VNAME, t5Lang());
    // 벤더 고르기 — 품목이 많아도 한 벤더씩 오더할 수 있게
    const vc = {}; for (const x of list) vc[x.v] = (vc[x.v] || 0) + 1;
    const vord = v => v === '_none' ? 1e6 : v.indexOf('pos:') === 0 ? 1e5 - (vc[v] || 0) : -(vc[v] || 0);
    const vks = Object.keys(vc).sort((a, b) => vord(a) - vord(b));
    if (T5.vf === undefined) T5.vf = state.vendor || '';   // 벤더 화면에서 열면 그 벤더부터
    if (T5.vf && !vc[T5.vf]) T5.vf = '';
    const all = T5.vf ? all0.filter(x => x.v === T5.vf) : all0;
    const esc = s => String(s || '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]));
    let h = '<div class="km-t5-sh-in"><div class="km-t5-sh-hd"><b>' + esc(t5t('head', { n: nOut }) + (nLow ? t5t('lowN', { n: nLow }) : '')) + '</b><button type="button" id="km-t5-x">' + esc(t5t('close')) + '</button></div>' +
      '<div class="km-t5-sh-sub">' + esc(state.branch) + ' · ' + esc(t5t('sub')) + '</div>';
    if (vks.length > 1) h += '<div class="km-t5-vf"><button type="button" data-vf=""' + (T5.vf ? '' : ' class="on"') + '>' + esc(({ ko:'전체', es:'Todos' })[t5Lang()] || 'All') + ' ' + new Set(list.map(x => x.item)).size + '</button>' +
      vks.map(v => '<button type="button" data-vf="' + esc(v) + '"' + (T5.vf === v ? ' class="on"' : '') + '>' + esc(VN(v)) + ' ' + vc[v] + '</button>').join('') + '</div>';
    const SEC = [
      ['out',  t5t('out'), ''],
      ['low',  t5t('low'), ' km-t5-sh-low'],
      ['late', t5t('late'), ' km-t5-sh-late'],
      ['wait', t5t('wait'), ' km-t5-sh-wait'],
    ];
    for (const [s, title, cls] of SEC) {
      const xs = all.filter(x => x.s === s); if (!xs.length) continue;
      h += '<div class="km-t5-sh-sec">' + esc(title) + ' · ' + new Set(xs.map(x => x.item)).size + '</div>';
      const byV = {}; for (const x of xs) (byV[x.v] = byV[x.v] || []).push(x);
      for (const [v, ys] of Object.entries(byV).sort((a, b) => vord(a[0]) - vord(b[0]))) {
        h += '<div class="km-t5-sh-v">' + esc(VN(v)) + ' · ' + ys.length + '</div>';
        for (const x of ys) { const p = x.nolink ? null : t5Plan(x); h += '<div class="km-t5-sh-row' + (p && p.q > 0 ? ' on' : '') + '" data-v="' + esc(x.v) + '" data-p="' + esc(x.pid) + '"><button type="button" class="km-t5-sh-it' + cls + '" data-v="' + esc(x.v) + '" data-p="' + esc(x.pid) + '"' + (x.nolink ? ' data-no="1" data-ov="' + esc(x.ov) + '"' : '') + '><i class="km-t5-ph">' + (t5Img(x.v, x.pid, x) ? '<img src="' + esc(t5Img(x.v, x.pid, x)) + '" alt="" loading="lazy" onerror="this.parentNode.textContent=\'📷\'">' : '📷') + '</i><span class="km-t5-tx"><b>' + esc(x.nm[0] || x.pid) + '</b><span>' + (t5Lang() === 'ko' ? (x.nm[1] ? esc(x.nm[1]) + ' · ' : '') : '') + (x.nolink ? '▮ ' + esc(window.kmMustLink.dig(x.pid)) : '#' + esc(x.pid)) + (x.ts ? ' · ' + esc(t5t('ord', { d: t5md(x.ts) })) : '') + '</span>' + (x.nolink && s !== 'wait' && x.ov ? '<span class="km-t5-tag">' + esc(t5DupT('nocat', x)) + '</span>' : '') + (s !== 'wait' && x.dup && x.dup.length ? '<span class="km-t5-tag dup">' + esc(t5DupT('row', x)) + '</span>' : '') + (p && s !== 'wait' && T5.pack ? t5PlanHTML(p) : '') + '</span></button><div class="km-t5-rt">' +
          (p && p.can && T5.pack ? '<div class="km-t5-st" data-qty-control="1"><button type="button" data-q="-1" aria-label="−">−</button><b class="km-t5-qn">' + p.q + '</b><button type="button" data-q="1" aria-label="+">+</button></div>' : '') +
          (s !== 'wait' && t5CanClear() ? '<button type="button" class="km-t5-done" data-v="' + esc(x.v) + '" data-p="' + esc(x.pid) + '">' + esc(t5t('done')) + '</button>' : '') + '</div></div>'; }
      }
    }
    if (!all0.length) h += '<div class="km-t5-sh-sub">' + esc(t5t('none')) + '</div>';
    const d = document.createElement('div');
    const bar = T5.vf && T5.pack && T5.carts && T5.cartsB === state.branch ? t5Bar(T5.vf) : '';
    d.id = 'km-t5-sheet'; d.innerHTML = h + (bar ? '<div class="km-t5-bar">' + bar + '</div>' : '') + '</div>';
    d.addEventListener('click', e => {
      if (e.target === d || e.target.id === 'km-t5-x') { t5Close(); return; }
      const qb = e.target.closest('[data-q]'); if (qb) { const w = qb.closest('.km-t5-sh-row'); t5Step(w.dataset.v, w.dataset.p, +qb.dataset.q, w); return; }
      const ab = e.target.closest('.km-t5-add');
      if (ab) {
        if (ab.dataset.add) t5AddAll(T5.vf);
        else if (ab.dataset.cart) { t5Close(); window.kmMustCart.open(); }
        else if (ab.dataset.brand) { window.kmMustCart.setBrand(ab.dataset.brand); location.href = 'hanmi.html?t5open=wang'; }
        else if (ab.dataset.go) { const g = ab.dataset.go, pg = T5_PAGE[g] || 'index.html'; location.href = pg + (pg === 'index.html' ? '?vendor=' + encodeURIComponent(g) + '&' : '?') + 't5open=' + encodeURIComponent(g); }
        return;
      }
      const vf = e.target.closest('[data-vf]'); if (vf) { T5.vf = vf.dataset.vf; const sl = vf.parentNode.scrollLeft; t5Open(true); const n = document.querySelector('#km-t5-sheet .km-t5-vf'), i = document.querySelector('#km-t5-sheet .km-t5-sh-in'); if (n) n.scrollLeft = sl; if (i) i.scrollTop = 0; return; }
      const dn = e.target.closest('.km-t5-done'); if (dn) { t5MarkDone(dn.dataset.v, dn.dataset.p); return; }
      const b = e.target.closest('.km-t5-sh-it'); if (b) { if (b.dataset.no) t5GoNo(b.dataset.p, b.dataset.ov); else t5Go(b.dataset.v, b.dataset.p); }
    });
    document.body.appendChild(d);
    if (top) d.firstChild.scrollTop = top;
    if (left) { const n = d.querySelector('.km-t5-vf'); if (n) n.scrollLeft = left; }
    t5Uploads(all);
  }
  function t5Panel(){
    if (typeof document === 'undefined' || !document.body) return;
    // 같은 품목을 여러 벤더에서 팔면 줄이 여러 개 — 버튼 숫자는 품목 수
    const n = new Set(t5List().filter(x => x.s === 'out' || x.s === 'late').map(x => x.item)).size, lo = new Set(t5List().filter(x => x.s === 'low').map(x => x.item)).size;
    let btn = document.getElementById('km-t5-fab');
    if (!n && !lo) { if (btn) btn.remove(); return; }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button'; btn.id = 'km-t5-fab';
      btn.addEventListener('click', t5Open);
      document.body.appendChild(btn);
    }
    btn.textContent = n ? t5t('fab', { n }) + (lo ? ' · 🔸 ' + lo : '') : t5t('fabLow', { n: lo });
    btn.title = t5t(n ? 'fabTip' : 'lowTip'); btn.classList.toggle('low', !n);
  }
  // 🛑 중복 오더 막기 — 🟡 입고 대기 카드의 + 버튼은 처음 한 번 확인을 받는다 (취소하면 수량 그대로)
  if (typeof document !== 'undefined') document.addEventListener('click', e => {
    const card = e.target && e.target.closest && e.target.closest('.km-t5-wait-card');
    if (!card || card.dataset.t5ok) return;
    const btn = e.target.closest('button'); if (!btn) return;
    const label = (btn.textContent || '').trim(), oc = btn.getAttribute('onclick') || '';
    const isPlus = label === '+' || /plus|inc/i.test(btn.className) || (/bump|setQty|addQty|changeQty|inc/i.test(oc) && !/-1|minus|dec/i.test(oc + btn.className) && label !== '−' && label !== '-');
    if (!isPlus) return;
    const b = card.querySelector('.km-t5-wait-badge');
    const msg = ((b && b.getAttribute('title')) || t5t('already')) + '\n\n' + t5t('more');
    if (window.confirm(msg)) { card.dataset.t5ok = '1'; return; }
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  }, true);

  // 목록에서 눌러 다른 화면으로 왔으면(?t5q=품번) 그 상품을 검색해 보여 준다
  function t5FromUrl(){
    let q = '', o = ''; try { const u = new URLSearchParams(location.search); q = u.get('t5q') || ''; o = u.get('t5open') || ''; } catch(e){}
    if (o) { let k = 0; const w = setInterval(() => { if (state.vendor === o && window.kmMustCart && t5List().length) { clearInterval(w); T5.vf = o; t5Open(); } else if (++k > 60) clearInterval(w); }, 300); }   // ?t5open=벤더 → 그 벤더 추천 목록을 바로 연다
    if (!q) return;
    let n = 0; const MC = window.kmMustCart, bd = MC && MC.brandOf && !MC.has(q) ? MC.brandOf(q) : '';
    if (bd) { MC.setBrand(bd); location.reload(); return; }
    const t = setInterval(() => { if (t5Search(q) || ++n > 40) clearInterval(t); }, 300);
  }
  if (typeof document !== 'undefined') {
    setTimeout(t5Wrap, 1500); window.addEventListener('load', () => setTimeout(t5Wrap, 300));
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(t5FromUrl, 800));
    else setTimeout(t5FromUrl, 800);
  }

  /* ⚠️ 유통기한 지나 버린 적 있는 상품 — 2026-10-28 사장님:
       "유통기한 관리에 나온 제품은 오더센터에서 오더할 때 반드시 경고. 벤더 하나씩, 같은 제품이면 그 지점 관리자에게."
     - 오더센터 상품 → 바코드: order-barcodes.json (만들기: _Claude_Tools/build_order_barcodes.js — 카탈로그 바코드 + POS 품번 다리,
       사진 대조로 틀린 연결 12건 제외, 2026-10-28 기준 유통기한 상품 844쌍 확인)
     - 매장의 유통기한 이력: expiry/<지점>/expHist { <바코드>: [지난 횟수, 개수 합, 마지막 날짜, 이름] } — 유통기한 관리 화면이 만들어 둔다
     - 내 지점(km_branch) 기준만. 지점이 없으면(오너 전체 보기) 표시하지 않는다.
     - 카드에 '⚠️ 유통기한 N번 지남' 띠, + 를 처음 누르면 확인 창(취소하면 수량 그대로). */
  const EXP = { bc: null, hist: {}, key: '', unsub: null };
  const EXPT = {
    badge: { ko:'⚠️ 유통기한 지남 {n}번', en:'⚠️ Expired {n}x before', es:'⚠️ Venció {n} veces' },
    tip:   { ko:'이 매장에서 유통기한이 지나 버린 적 {n}번 · 총 {q}개 · 마지막 {d}', en:'Expired at this store {n} times · {q} units total · last {d}', es:'Venció en esta tienda {n} veces · {q} unidades · última {d}' },
    ask:   { ko:'⚠️ 유통기한 경고\n「{p}」\n\n이 매장에서 유통기한이 지나 버린 적이 {n}번 있습니다 (총 {q}개, 마지막 {d}).\n팔리는 속도를 확인하고 꼭 필요한 만큼만 주문하세요.\n\n그래도 담을까요?',
             en:'⚠️ Expiry warning\n"{p}"\n\nThis item expired at this store {n} times ({q} units, last {d}).\nCheck how fast it sells and order only what you need.\n\nAdd it anyway?',
             es:'⚠️ Aviso de vencimiento\n"{p}"\n\nEste artículo venció en esta tienda {n} veces ({q} unidades, última {d}).\nRevisen qué tan rápido se vende y pidan solo lo necesario.\n\n¿Agregarlo de todos modos?' },
  };
  function expt(k, vars){ let t = (EXPT[k] && (EXPT[k][t5Lang()] || EXPT[k].en)) || k; for (const [a, b] of Object.entries(vars || {})) t = t.split('{' + a + '}').join(b); return t; }
  const expCd = b => { let s = 0; for (let i = 0; i < b.length; i++) s += (+b[b.length - 1 - i]) * (i % 2 ? 1 : 3); return (10 - s % 10) % 10; };
  function expStart(){
    if (!EXP.bc) {
      EXP.bc = {};
      fetch('order-barcodes.json?v=20261028a').then(r => r.ok ? r.json() : null)
        .then(j => { if (j && j.vendors) { EXP.bc = j.vendors; notify(); } }).catch(() => {});
    }
    const br = state.branch && state.branch !== 'ALL' ? state.branch : '';
    if (!state.fbOps || EXP.key === br) return;
    EXP.key = br;
    if (EXP.unsub) { try { EXP.unsub(); } catch(e){} EXP.unsub = null; }
    EXP.hist = {};
    if (!br) { notify(); return; }
    const { ref, onValue } = state.fbOps;
    try { EXP.unsub = onValue(ref(state.db, 'expiry/' + br + '/expHist'), snap => { EXP.hist = snap.val() || {}; notify(); }, () => {}); } catch(e){}
  }
  // 체크디지트 한 자리 차이만 같은 바코드로 본다 (Top 500 연결과 같은 규칙)
  function expInfo(productId){
    const m = EXP.bc && EXP.bc[state.vendor];
    const d = m && m[String(productId)];
    if (!d || !EXP.hist) return null;
    let h = EXP.hist[d];
    if (!h) { const body = d.slice(0, -1); if (expCd(body) === +d.slice(-1)) h = EXP.hist[body]; }
    if (!h) h = EXP.hist[d + expCd(d)];
    if (!Array.isArray(h) || !(h[0] > 0)) return null;
    const ds = String(h[2] || ''), md = ds.length >= 10 ? (+ds.slice(5, 7)) + '/' + (+ds.slice(8, 10)) + '/' + ds.slice(2, 4) : ds;
    return { n: h[0], q: h[1] || 0, d: md, name: h[3] || '' };
  }
  // 🛑 + 를 처음 누를 때 경고 (카드마다 한 번)
  if (typeof document !== 'undefined') document.addEventListener('click', e => {
    const card = e.target && e.target.closest && e.target.closest('.km-exp-card');
    if (!card || card.dataset.expok) return;
    const btn = e.target.closest('button'); if (!btn) return;
    const label = (btn.textContent || '').trim(), oc = btn.getAttribute('onclick') || '';
    const isPlus = label === '+' || /plus|inc/i.test(btn.className) || (/bump|setQty|addQty|changeQty|inc/i.test(oc) && !/-1|minus|dec/i.test(oc + btn.className) && label !== '−' && label !== '-');
    if (!isPlus) return;
    const b = card.querySelector('.km-exp-badge');
    const msg = (b && b.getAttribute('data-ask')) || '';
    if (!msg || window.confirm(msg)) { card.dataset.expok = '1'; return; }
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
  }, true);

  function isTop500Out(productId){
    const x = t5Row(productId);
    return !!(x && (x.s === 'out' || x.s === 'late'));
  }
  function t5Row(productId){ const P = T5.prow; return (P && (P.get(state.vendor + '::' + productId) || (state.vendor === 'namdaemun' && P.get('namdaemun::' + String(productId).replace(/^[a-z]+:/, ''))))) || null; }   // 남대문 카드 열쇠는 '칸:품번'
  // 'out' | 'low' | 'late' | 'wait' | ''
  function t5State(productId){
    const x = t5Row(productId);
    return x ? x.s : '';
  }
  // 🏆 2026-12-06 사장님: "오더센터에 같은 제품을 여러 밴더가 동시에 판매 — top1000 아이템이라는 별도의 표시가 필요"
  //   → 이 지점 Top 1000 에 드는 상품이면 어느 벤더 화면이든 '🏆 TOP 1000 #순위' (벤더마다 따로 이어진 같은 제품 모두)
  function t1kRank(productId){
    const m = T5.map && T5.map[state.vendor];
    const item = m && m[String(productId)];
    const code = item && T5.codes && T5.codes[item] && T5.store && T5.codes[item][T5.store];
    return (code && T5.rank && T5.rank[code]) || 0;
  }
  function t5Info(productId){
    return t5Row(productId);
  }

  function init({ db, vendor, branch, ref, set, onValue, remove }){
    if (!db || !vendor || !ref || !set || !onValue || !remove){
      console.warn('[kmRecs] init missing args — recommendations disabled');
      return;
    }
    state.db = db;
    state.vendor = String(vendor);
    state.branch = (branch || '').toString().toUpperCase();
    state.fbOps = { ref, set, onValue, remove };
    t5Start();
    expStart();
    // Hydrate from localStorage immediately so chips show even before the
    // first Firebase snapshot arrives (or if it never does because of auth).
    state.notes = Object.assign({}, _loadLocalNotes());
    // Deferred notify so vendor pages have time to register their subscribe()
    // listener between init() and the actual fire. Without this delay the
    // hydrated notes sit in state but never trigger a re-render.
    setTimeout(notify, 0);
    subscribeGlobal();
    subscribeNotes();
  }

  // Notes now live INSIDE recs_global/<vendor>/<id> as an extra `note` field
  // so they inherit the existing Firebase rules — no schema/rules deployment
  // needed. subscribeNotes is kept as an alias for backward compatibility.
  function subscribeNotes(){ /* merged into subscribeGlobal */ }

  function subscribeGlobal(){
    const { db, fbOps, vendor } = state;
    if (!fbOps || !vendor) return;
    if (state.unsubGlobal){ try { state.unsubGlobal(); } catch(e){} state.unsubGlobal = null; }
    if (state._retryT){ clearTimeout(state._retryT); state._retryT = null; }
    const path = 'recs_global/' + vendor;
    console.info('[kmRecs] subscribing to ' + path);
    state.unsubGlobal = fbOps.onValue(fbOps.ref(db, path), (snap) => {
      state._retryCount = 0;
      const v = snap.val() || {};
      // A product is "marked" only if it has a `ts` field — note-only entries
      // (without TOP PICK) must not flip the yellow box on.
      const marked = new Set();
      const best = new Set();
      const pcs = new Set();
      const pcMax = {};
      const notes = {};
      for (const id in v){
        const e = v[id];
        if (!e) continue;
        if (e.ts) marked.add(id);
        if (e.best) best.add(id);
        if (e.pcOnly){ pcs.add(id); const mx = parseInt(e.pcOnly.max, 10) || 0; if (mx > 0) pcMax[id] = mx; }
        if (e.note) notes[id] = String(e.note);
      }
      // Merge in any locally-saved notes that Firebase hasn't acked yet so
      // the chip stays visible even when the cross-device write fails (the
      // owner still wants to see their own memo while we figure out why).
      const localNotes = _loadLocalNotes();
      for (const id in localNotes){ if (!notes[id]) notes[id] = localNotes[id]; }
      // Skip notify() when the snapshot is byte-identical to what we already
      // have. The star/best toggles apply the change locally + call notify()
      // immediately, then write to Firebase; Firebase echoes the same data
      // back via onValue, which used to fire a second notify() and re-render
      // the whole list — scrolling the page back to the top mid-tap.
      const sameSet = (a, b) => {
        if (a.size !== b.size) return false;
        for (const x of a) if (!b.has(x)) return false;
        return true;
      };
      const sameNotes = (a, b) => {
        const ka = Object.keys(a), kb = Object.keys(b);
        if (ka.length !== kb.length) return false;
        for (const k of ka) if (a[k] !== b[k]) return false;
        return true;
      };
      if (sameSet(marked, state.globalIds) && sameSet(best, state.bestIds) && sameSet(pcs, state.pcIds) && JSON.stringify(pcMax) === JSON.stringify(state.pcMax) && sameNotes(notes, state.notes)){
        return;
      }
      state.globalIds = marked;
      state.bestIds = best;
      state.pcIds = pcs;
      state.pcMax = pcMax;
      state.notes = notes;
      console.info('[kmRecs] ' + path + ' snapshot:', marked.size, 'marked,', Object.keys(notes).length, 'notes (incl ' + Object.keys(localNotes).length + ' local)');
      notify();
    }, (err) => {
      console.warn('[kmRecs] read failed for ' + path + ':', err && err.message);
      // Read fails when the snapshot fires before Firebase auth restored the
      // user from IndexedDB, OR when the signed-in user is not approved in
      // database.rules.json. Retry a few times with backoff so an auth race
      // recovers, but stop after ~30s so we don't hammer Firebase forever
      // when the underlying issue is a missing approved status.
      // Even on read failure, re-notify so the page shows whatever we have
      // (localStorage-hydrated notes) instead of staying blank.
      notify();
      state._retryCount = (state._retryCount || 0) + 1;
      if (state._retryCount > 5){
        console.warn('[kmRecs] giving up after ' + state._retryCount + ' retries — check user approval / DB rules');
        return;
      }
      if (state._retryT) return;
      const delay = Math.min(15000, 1000 * Math.pow(2, state._retryCount - 1));
      state._retryT = setTimeout(() => {
        state._retryT = null;
        console.info('[kmRecs] retrying subscription (#' + state._retryCount + ') after read error');
        subscribeGlobal();
      }, delay);
    });
  }

  // Public refresh hook — vendor pages call this from onAuthStateChanged
  // so the subscription re-attaches with the freshly-restored auth token.
  function refresh(){
    if (state.fbOps && state.vendor){ subscribeGlobal(); subscribeNotes(); }
  }

  function isGlobal(productId){ return state.globalIds.has(fbKey(productId)); }
  function isBest(productId){ return state.bestIds.has(fbKey(productId)); }
  // 🥬 2026-11-02 사장님: "내가 낱개라고 지정하면 모든 직원들이 낱개로만 오더할 수 있도록 — 그 기능은 나만 보이게"
  //   recs_global/<vendor>/<id>/pcOnly — 별표·BEST 와 같은 자리라 규칙 배포 없이 전 지점 공통.
  //   켜지면 타일의 케이스 줄이 사라지고(이미 담긴 케이스는 빼기만 가능) 낱개 줄만 남는다.
  // 🥬 11-02 2차: "제품마다 낱개 몇 개로 오더하라" — 버튼 누르면 개수를 묻고, 직원은 그 개수까지만 낱개로 담는다.
  function _isKo(){ try { return (localStorage.getItem('kimchi_lang') || 'ko') === 'ko'; } catch(e){ return true; } }
  function isPcOnly(productId){ return state.pcIds.has(fbKey(productId)); }
  function pcMaxOf(productId){ return state.pcMax[fbKey(productId)] || 0; }
  function pcOnlyNote(productId){
    const mx = productId == null ? 0 : pcMaxOf(productId);
    if (!_isKo()) { const es = localStorage.getItem('kimchi_lang') === 'es'; return '<div class="km-pc-only">🥬 ' + (es ? 'Solo por unidad' : 'Pieces only') + (mx ? ' · max ' + mx + ' pc' : '') + '</div>'; }
    return '<div class="km-pc-only">🥬 낱개로만 주문' + (mx ? ' · 최대 ' + mx + '개' : '') +
           '<br><span style="font-weight:700;font-size:9.5px">Pieces only' + (mx ? ' · max ' + mx + ' pc' : '') + '</span></div>';
  }
  // 케이스 수량을 늘리려 하면 막는다 (줄이기·0 은 허용). 막았으면 true.
  function pcBlock(productId, next, cur){
    if (!isPcOnly(productId)) return false;
    if ((parseInt(next, 10) || 0) <= (parseInt(cur, 10) || 0)) return false;
    _recToast('🥬 이 상품은 낱개(pc)로만 주문합니다 — Pieces only');
    return true;
  }
  // 낱개(…__EA) 수량을 사장님이 정한 최대치로 자른다. 잘렸으면 알림.
  function pcClamp(productId, key, v){
    v = Math.max(0, parseInt(v, 10) || 0);
    if (!/__EA$/.test(String(key))) return v;
    const mx = isPcOnly(productId) ? pcMaxOf(productId) : 0;
    if (!mx || v <= mx) return v;
    _recToast('🥬 이 상품은 낱개 최대 ' + mx + '개까지 — Max ' + mx + ' pc');
    return mx;
  }
  function togglePcOnly(productId){
    if (!canMark()){ _recToast('⚠ 낱개 지정은 오너 전용입니다'); return; }
    if (!state.fbOps || !state.vendor){ _recToast('⚠ 기능 초기화 안 됨 (새로고침 해보세요)'); return; }
    const id = fbKey(productId);
    const basePath = 'recs_global/' + state.vendor + '/' + id;
    const wasOn = state.pcIds.has(id);
    const oldMax = state.pcMax[id] || 0;
    const ans = window.prompt('🥬 이 상품은 낱개 최대 몇 개까지 주문하게 할까요?\n(숫자 입력 → 전 지점 직원은 케이스 없이 그 개수까지만 낱개 주문)\n(0 또는 빈칸 → 낱개 지정 해제)', oldMax ? String(oldMax) : '');
    if (ans === null) return;   // 취소
    const mx = Math.max(0, Math.min(999, parseInt(String(ans).replace(/[^0-9]/g, ''), 10) || 0));
    const turnOff = mx === 0;
    if (turnOff && !wasOn) return;
    if (turnOff){ state.pcIds.delete(id); delete state.pcMax[id]; }
    else { state.pcIds.add(id); state.pcMax[id] = mx; }
    notify();
    const onErr = (e) => {
      console.warn('pcOnly toggle failed', e);
      if (wasOn) state.pcIds.add(id); else state.pcIds.delete(id);
      if (oldMax) state.pcMax[id] = oldMax; else delete state.pcMax[id];
      notify();
      _recToast('⚠ 낱개 지정 저장 실패: ' + ((e && e.message) || e));
    };
    try {
      if (turnOff) state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/pcOnly')).catch(onErr);
      else state.fbOps.set(state.fbOps.ref(state.db, basePath + '/pcOnly'), { ts: Date.now(), by: (me() || {}).name || '', max: mx }).catch(onErr);
      _recToast(turnOff ? '낱개 지정 해제 — 케이스 주문 다시 가능' : '🥬 낱개 최대 ' + mx + '개 — 전 지점 직원은 이 상품을 낱개 ' + mx + '개까지만 주문');
    } catch(e){ onErr(e); }
  }
  function getNote(productId){ return state.notes[fbKey(productId)] || ''; }

  // Owner-only — prompts for a short note (e.g. "3cs over available") and
  // stores it under recs_notes/<vendor>/<id>. Empty input clears the note.
  // 🆕 2026-06-08: replaced native window.prompt() with a custom in-page modal
  //   so it can't be silently blocked by Chrome's "prevent additional dialogs"
  //   toggle (which the owner accidentally hit, leaving the OK button dead).
  async function editNote(productId){
    if (!canMark()){
      _recToast('⚠ 메모 권한이 없습니다 (오너 전용)');
      return;
    }
    if (!state.fbOps || !state.vendor){
      _recToast('⚠ 메모 기능 초기화 안 됨');
      return;
    }
    const id = fbKey(productId);
    const current = state.notes[id] || '';
    const next = await _recPromptModal(
      'OVER 수량 입력',
      '예: 3cs, 5, 10box — 비우면 삭제',
      current
    );
    if (next === null) return; // user cancelled
    const text = String(next).trim().slice(0, 24);
    // Store the note as a child of recs_global/<vendor>/<id> so it shares the
    // already-deployed RTDB rules and survives a TOP PICK toggle on/off.
    const basePath = 'recs_global/' + state.vendor + '/' + id;
    const m = me() || {};
    // Persist locally FIRST so the chip stays visible even if Firebase rejects
    // or the network is flaky — owner still sees their own memo.
    if (text){ state.notes[id] = text; } else { delete state.notes[id]; }
    _saveLocalNote(id, text);
    notify();
    // 🆕 2026-06-08: 사장님 리포트 "확인 눌러도 반영 안 됨" — UX 무피드백 + 가끔
    //   Firebase 쓰기가 silent fail 하던 케이스 (BROKEN RICE 01077D 사례).
    //   해결: 진행 토스트 → Firebase 완료 후 결과 확정 토스트 (성공/실패).
    //   사용자가 토스트로 진짜 동기화 결과를 알 수 있음.
    _recToast('💾 ' + (text ? ('저장 중: ' + text) : '삭제 중...'));
    try {
      if (text){
        await state.fbOps.set(state.fbOps.ref(state.db, basePath + '/note'), text);
        await state.fbOps.set(state.fbOps.ref(state.db, basePath + '/noteBy'), m.name || 'unknown').catch(() => {});
        _recToast('✅ OVER 저장: ' + text);
      } else {
        await state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/note'));
        await state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/noteBy')).catch(() => {});
        _recToast('🗑 OVER 삭제');
      }
    } catch(e) {
      console.warn('note save failed', e);
      // DO NOT revert local state — keep the chip visible from localStorage.
      _recToast('⚠ Firebase 실패! 로컬엔 저장됨 — 다시 시도 권장: ' + ((e && e.message) || e));
    }
  }

  // localStorage backup so notes stay visible even when Firebase rejects /
  // is offline. Keyed per vendor so wang notes don't collide with rhee_full.
  function _localKey(){ return 'kmrecs_local_notes_' + (state.vendor || ''); }
  function _loadLocalNotes(){
    try {
      const raw = JSON.parse(localStorage.getItem(_localKey()) || '{}') || {};
      // Re-key through fbKey so notes saved before the encoding fix (raw
      // dotted ids) still line up with the encoded Firebase keys.
      const out = {};
      for (const k in raw) out[fbKey(k)] = raw[k];
      return out;
    } catch(e){ return {}; }
  }
  function _saveLocalNote(id, text){
    try {
      const map = _loadLocalNotes();
      if (text) map[id] = text; else delete map[id];
      localStorage.setItem(_localKey(), JSON.stringify(map));
    } catch(e){ console.warn('local note save failed', e); }
  }
  // Branch-scoped variants kept as no-ops so old vendor integrations still
  // load without error. They always return false / do nothing.
  function isBranch(/*productId*/){ return false; }
  // "추천만 보기" filter shows BOTH star (TOP PICK) and BEST ITEM marks so
  // first-time orderers can isolate every important product at once.
  function isRecommended(productId){ return isGlobal(productId) || isBest(productId); }

  function toggleGlobal(productId){
    if (!canMark()){
      _recToast('⚠ 별표 권한이 없습니다 (오너 전용)');
      return;
    }
    if (!state.fbOps || !state.vendor){
      _recToast('⚠ 별표 기능 초기화 안 됨 (새로고침 해보세요)');
      console.warn('[kmRecs] toggle blocked — fbOps/vendor missing', !!state.fbOps, state.vendor);
      return;
    }
    const id = fbKey(productId);
    const basePath = 'recs_global/' + state.vendor + '/' + id;
    const m = me() || {};
    const wasOn = state.globalIds.has(id);
    // Optimistic UI: flip the mark immediately so the click is visibly
    // responsive, then reconcile with the server. If the write is rejected
    // (e.g. RTDB rules block recs_global), revert and surface the error so
    // it is not silently swallowed.
    if (wasOn) state.globalIds.delete(id); else state.globalIds.add(id);
    notify();
    const onErr = (e) => {
      console.warn('rec toggle failed', e);
      if (wasOn) state.globalIds.add(id); else state.globalIds.delete(id);
      notify();
      _recToast('⚠ 별표 저장 실패: ' + ((e && e.message) || e) + ' — 권한/규칙 확인 필요');
    };
    // Write/remove only the ts+by child paths so an existing note attached
    // to the same product is preserved when toggling the star on/off.
    // try/catch: ref()/set() can ALSO throw synchronously (e.g. an invalid
    // path) — without it the failure was silent and the mark just vanished
    // on reload. Route every failure through onErr so a toast always shows.
    try {
      if (wasOn){
        state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/ts')).catch(onErr);
        state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/by')).catch(() => {});
      } else {
        state.fbOps.set(state.fbOps.ref(state.db, basePath + '/ts'), Date.now()).catch(onErr);
        state.fbOps.set(state.fbOps.ref(state.db, basePath + '/by'), m.name || 'unknown').catch(() => {});
      }
    } catch(e){ onErr(e); }
  }

  // BEST ITEM — a SEPARATE mark from the star, stored at
  // recs_global/<vendor>/<id>/best so it toggles independently of /ts (star)
  // and /note (memo). Owner-only, same optimistic-write pattern as the star.
  function toggleBest(productId){
    if (!canMark()){
      _recToast('⚠ BEST ITEM 권한이 없습니다 (오너 전용)');
      return;
    }
    if (!state.fbOps || !state.vendor){
      _recToast('⚠ 기능 초기화 안 됨 (새로고침 해보세요)');
      return;
    }
    const id = fbKey(productId);
    const basePath = 'recs_global/' + state.vendor + '/' + id;
    const m = me() || {};
    const wasOn = state.bestIds.has(id);
    if (wasOn) state.bestIds.delete(id); else state.bestIds.add(id);
    notify();
    const onErr = (e) => {
      console.warn('best toggle failed', e);
      if (wasOn) state.bestIds.add(id); else state.bestIds.delete(id);
      notify();
      _recToast('⚠ BEST ITEM 저장 실패: ' + ((e && e.message) || e) + ' — 권한/규칙 확인');
    };
    try {
      if (wasOn){
        state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/best')).catch(onErr);
        state.fbOps.remove(state.fbOps.ref(state.db, basePath + '/bestBy')).catch(() => {});
      } else {
        state.fbOps.set(state.fbOps.ref(state.db, basePath + '/best'), Date.now()).catch(onErr);
        state.fbOps.set(state.fbOps.ref(state.db, basePath + '/bestBy'), m.name || 'unknown').catch(() => {});
      }
    } catch(e){ onErr(e); }
  }

  // In-page prompt modal — replaces window.prompt() so Chrome's silent
  // "prevent additional dialogs" toggle can't dead-lock the OK button.
  // Returns a Promise that resolves to the entered string, or null on cancel.
  function _recPromptModal(title, hint, current){
    return new Promise((resolve) => {
      let resolved = false;
      const overlay = document.createElement('div');
      overlay.className = 'km-rec-prompt-overlay';
      overlay.innerHTML = (
        '<div class="km-rec-prompt-box" role="dialog" aria-modal="true">' +
          '<div class="km-rec-prompt-title"></div>' +
          '<div class="km-rec-prompt-hint"></div>' +
          '<input type="text" class="km-rec-prompt-input" maxlength="24" autocomplete="off">' +
          '<div class="km-rec-prompt-btns">' +
            '<button type="button" class="km-rec-prompt-cancel">취소</button>' +
            '<button type="button" class="km-rec-prompt-ok">확인</button>' +
          '</div>' +
        '</div>'
      );
      // Use textContent so untrusted strings can't inject HTML.
      overlay.querySelector('.km-rec-prompt-title').textContent = String(title || '');
      overlay.querySelector('.km-rec-prompt-hint').textContent  = String(hint  || '');
      const input = overlay.querySelector('.km-rec-prompt-input');
      input.value = current == null ? '' : String(current);
      document.body.appendChild(overlay);
      // Defer focus to next tick so iOS Safari actually shows the keyboard.
      setTimeout(() => { try { input.focus(); input.select(); } catch(e){} }, 30);
      const done = (val) => {
        if (resolved) return;
        resolved = true;
        try { overlay.remove(); } catch(e){}
        resolve(val);
      };
      // 🆕 2026-06-08: iOS PWA 에서 click 만으로는 가끔 OK 가 안 먹히는 케이스 보고.
      //   pointerup 도 동시 바인딩 — 둘 중 하나만 와도 done() 발동 (resolved 가드).
      //   pointerup 은 마우스·터치·펜 모두 통일된 이벤트.
      const okBtn = overlay.querySelector('.km-rec-prompt-ok');
      const cancelBtn = overlay.querySelector('.km-rec-prompt-cancel');
      const bindFire = (el, val) => {
        const fire = (e) => { try { e.preventDefault(); } catch(_){} done(typeof val === 'function' ? val() : val); };
        el.addEventListener('click', fire);
        el.addEventListener('pointerup', fire);
      };
      bindFire(okBtn,    () => input.value);
      bindFire(cancelBtn, null);
      // Click on the dim background = cancel (matches the cart/pd modal UX).
      overlay.addEventListener('click', (e) => { if (e.target === overlay) done(null); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter'){ e.preventDefault(); done(input.value); }
        else if (e.key === 'Escape'){ e.preventDefault(); done(null); }
      });
    });
  }

  // Small toast helper — reuses the host page's toast() if present, otherwise
  // falls back to a self-contained floating message so failures are visible.
  function _recToast(msg){
    try {
      if (typeof window.toast === 'function'){ window.toast(msg); return; }
    } catch(e){}
    try {
      let el = document.getElementById('km-rec-toast');
      if (!el){
        el = document.createElement('div');
        el.id = 'km-rec-toast';
        el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);' +
          'background:#1f2937;color:#fff;padding:10px 16px;border-radius:10px;font-size:13px;' +
          'font-weight:700;z-index:99999;box-shadow:0 6px 20px rgba(0,0,0,.3);max-width:90vw;text-align:center';
        document.body.appendChild(el);
      }
      el.textContent = msg;
      el.style.opacity = '1';
      clearTimeout(el._t);
      el._t = setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .4s'; }, 3000);
    } catch(e){ console.warn(msg); }
  }
  function toggleBranch(/*productId*/){ /* no-op — branch scope removed */ }

  function subscribe(fn){
    if (typeof fn === 'function') state.listeners.push(fn);
    return () => {
      const i = state.listeners.indexOf(fn);
      if (i >= 0) state.listeners.splice(i, 1);
    };
  }

  // --- HTML helpers used by every vendor catalog page ---

  // Class to splice into the host card element. Marked products get a
  // strong yellow box treatment (border + background tint + corner flag)
  // so staff notice them at a glance while scrolling the catalog.
  function cardClass(productId){
    let c = '';
    if (isGlobal(productId)) c += ' km-rec-card';       // star → yellow box
    if (isBest(productId))   c += ' km-rec-best-card';  // best → red outline
    if (t1kRank(productId))  c += ' km-t1k-card';       // 🏆 Top 1000
    const t5s = t5State(productId);
    if (t5s === 'out')  c += ' km-t5-out-card';    // 🔴 Top 500 매장에 없음 → 빨강 깜빡
    if (t5s === 'low')  c += ' km-t5-low-card';    // 🔸 조금 남음 → 주황 테두리, 깜빡이지 않음
    if (t5s === 'late') c += ' km-t5-late-card';   // 🟠 입고 지연 → 주황 깜빡
    if (t5s === 'wait') c += ' km-t5-wait-card';   // 🟡 입고 대기 → 노랑, 깜빡이지 않음
    if (expInfo(productId)) c += ' km-exp-card';   // ⚠️ 유통기한 지나 버린 적 있음
    return c;
  }

  // Visible to ALL users. Star (TOP PICK, orange) and BEST ITEM (red) are
  // independent badges — a product can show either, both, or neither.
  function badgeHTML(productId){
    let out = '';
    const rk = t1kRank(productId);
    if (rk) out += '<span class="km-t1k-badge" title="Must-Stock Items — ' + esc5(T5.store || '') + ' #' + rk + '">🏆 MUST-STOCK #' + rk + '</span>';
    const t5 = t5Info(productId);
    if (t5 && t5.s === 'out') out += '<span class="km-t5-out-badge" title="' + esc5(t5t('outTip')) + '">' + esc5(t5t('outB')) + '</span>';
    if (t5 && t5.s === 'low') out += '<span class="km-t5-out-badge km-t5-low-badge" title="' + esc5(t5t('lowTip')) + '">' + esc5(t5t('lowB')) + '</span>';
    if (t5 && t5.s === 'late') out += '<span class="km-t5-out-badge km-t5-late-badge" title="' + esc5(t5t('lateTip', { d: t5md(t5.ts) })) + '">' + esc5(t5t('lateB', { d: t5md(t5.ts) })) + '</span>';
    if (t5 && t5.s === 'wait') out += '<span class="km-t5-out-badge km-t5-wait-badge" title="' + esc5(t5t('waitTip', { d: t5md(t5.ts), q: t5.q ? ' (' + t5.q + ')' : '', u: t5md(t5.ts + T5_WAIT) })) + '">' + esc5(t5t('waitB', { d: t5md(t5.ts) })) + '</span>';
    if (t5 && t5.s !== 'wait' && t5.dup && t5.dup.length) out += '<span class="km-t5-dup" title="' + esc5(t5DupT('tip', t5)) + '">' + esc5(t5DupT('b', t5)) + '</span>';   // 🔁 중복 아이템
    const ex = expInfo(productId);
    if (ex) out += '<span class="km-exp-badge" title="' + esc5(expt('tip', ex)) + '" data-ask="' + esc5(expt('ask', { n: ex.n, q: ex.q, d: ex.d, p: ex.name })) + '">' + esc5(expt('badge', ex)) + '</span>';
    if (isGlobal(productId)) out += '<span class="km-rec-badge" title="TOP PICK — 추천">⭐ TOP PICK</span>';
    if (isBest(productId))   out += '<span class="km-rec-badge-best" title="BEST ITEM — 꼭 주문하세요 / Must order">⭐ BEST ITEM</span>';
    return out;
  }

  // Toggle button — only rendered for OWNER. Empty string for everyone else
  // (so other managers cannot un-mark a product the owner pinned).
  // Includes a second "memo" button so the owner can attach a short note
  // like "3cs over available" without needing a separate UI.
  function toggleHTML(productId){
    if (!canMark()) return '';
    const id = String(productId).replace(/'/g, "\\'");
    const on = isGlobal(productId);
    const onBest = isBest(productId);
    const hasNote = !!getNote(productId);
    const onPc = isPcOnly(productId);
    const pcMx = onPc ? pcMaxOf(productId) : 0;
    return (
      '<div class="km-rec-tools" onclick="event.stopPropagation()">' +
        '<button class="km-rec-tool' + (on ? ' on' : '') + '" ' +
                'onclick="event.stopPropagation();window.kmRecs.toggleGlobal(\'' + id + '\')" ' +
                'title="' + (on ? '추천(TOP PICK) 해제' : '⭐ 추천 마크 (TOP PICK)') + '">' +
          (on ? '⭐' : '☆') +
        '</button>' +
        '<button class="km-rec-tool km-rec-best-btn' + (onBest ? ' on' : '') + '" ' +
                'onclick="event.stopPropagation();window.kmRecs.toggleBest(\'' + id + '\')" ' +
                'title="' + (onBest ? 'BEST ITEM 해제' : 'BEST ITEM 표시 (빨간 라벨 · 전 지점)') + '">' +
          'BEST' +
        '</button>' +
        '<button class="km-rec-tool km-rec-note-btn' + (hasNote ? ' on' : '') + '" ' +
                'onclick="event.stopPropagation();window.kmRecs.editNote(\'' + id + '\')" ' +
                'title="' + (hasNote ? '메모 편집' : '메모 추가 (예: 3cs over available)') + '">' +
          '📝' +
        '</button>' +
        (!window.KM_PC_ONLY ? '' : (   // 🥬 낱개 전용 — 케이스 줄을 숨길 줄 아는 페이지에서만
        '<button class="km-rec-tool km-rec-pc-btn' + (onPc ? ' on' : '') + '" ' +
                'onclick="event.stopPropagation();window.kmRecs.togglePcOnly(\'' + id + '\')" ' +
                'title="' + (onPc ? '낱개 최대 개수 바꾸기 / 0 = 해제' : '낱개 지정 — 이 상품을 낱개 몇 개까지만 주문하게 (사장님만 보임)') + '">' +
          (onPc ? '🥬' + (pcMx || '') + (_isKo() ? (pcMx ? '개' : '낱개') : ' PC') : (_isKo() ? '낱개' : 'PC')) +
        '</button>')) +
      '</div>'
    );
  }

  // Pick the natural unit for a product when the owner types just a number.
  // Rice / grain SKUs 15 LB or heavier are sold by the bag; everything else
  // ships in cases. Looks at name + Korean name + category fields so it
  // works across all vendor product shapes (hanmi, wismettac, rheebros, …).
  function defaultUnit(p){
    if (!p) return 'cs';
    const blob = String(
      (p.name||'') + ' ' + (p.nameKr||'') + ' ' +
      (p.category||'') + ' ' + (p.categoryKr||'')
    ).toUpperCase();
    const isRiceGrain = /RICE|GRAIN|JASMINE|쌀|곡물/.test(blob);
    if (!isRiceGrain) return 'cs';
    const size = String(p.size || p.packSize || '');
    const lbMatch = size.match(/(\d+(?:\.\d+)?)\s*LB/i);
    const lbs = lbMatch ? parseFloat(lbMatch[1]) : 0;
    return lbs >= 15 ? 'bag' : 'cs';
  }

  // Visible to ALL users — shows the owner's minimum-order reference
  // ("OVER: 5cs"). Bare numbers get a default unit appended so the owner
  // can type just "5". defaultUnit is normally "cs" but vendor pages pass
  // "bag" for rice / grain SKUs 15 LB or larger.
  function noteHTML(productId, defaultUnitOverride){
    const text = getNote(productId);
    if (!text) return '';
    const unit = defaultUnitOverride || 'cs';
    const trimmed = String(text).trim();
    const display = /^\d+$/.test(trimmed) ? trimmed + unit : trimmed;
    const safe = display.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    return '<span class="km-rec-note" title="OVER: ' + safe + '"><span class="km-rec-note-prefix">OVER:</span>' + safe + '</span>';
  }

  // 🎯 2026-06-09 사장님 핵심 지시: OVER 가이드의 목적은 '저장' 이 아니라 외국
  //   매니저가 발주할 때 사장님이 정한 갯수를 케이스 입력란 옆에서 명확히 보고
  //   그대로 주문하는 것. 아래 3개가 그 핵심.
  //   - getOverQty: OVER note 의 앞 숫자만 추출 (배너 탭 시 자동입력용)
  //   - overLabel: "20cs" 형태 표시 텍스트 (숫자만이면 단위 붙임)
  //   - orderGuideHTML: 케이스 입력란 위에 들어갈 큰 발주 가이드 배너.
  //       탭하면 그 수량이 케이스 입력란에 바로 들어감.
  function getOverQty(productId){
    const t = getNote(productId);
    if (!t) return 0;
    const m = String(t).match(/\d+/);
    return m ? parseInt(m[0], 10) : 0;
  }
  function overLabel(productId, defaultUnitOverride){
    const text = getNote(productId);
    if (!text) return '';
    const unit = defaultUnitOverride || 'cs';
    const trimmed = String(text).trim();
    return /^\d+$/.test(trimmed) ? trimmed + unit : trimmed;
  }
  // tapExpr: 배너 탭 시 실행할 JS 식 문자열. '{q}' 를 OVER 수량으로 치환.
  //   페이지마다 수량설정 함수 시그니처가 달라 (setQty(id,n) vs setQty(vendor,id,n))
  //   페이지가 자기 호출식을 넘김. 예: "setQty('21189K',{q})".
  function orderGuideHTML(productId, defaultUnitOverride, tapExpr){
    const lbl = overLabel(productId, defaultUnitOverride);
    if (!lbl) return '';
    const qty = getOverQty(productId);
    const safe = lbl.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    const tappable = (qty > 0 && tapExpr);
    const onClick = tappable
      ? 'onclick="event.stopPropagation();' + String(tapExpr).split('{q}').join(String(qty)) + '"'
      : 'onclick="event.stopPropagation()"';
    return '<div class="km-over-guide" ' + onClick + ' title="ORDER ' + safe + '">' +
             '<span class="km-over-guide-flag">🎯 ORDER</span>' +
             '<span class="km-over-guide-qty">' + safe + '</span>' +
             (tappable ? '<span class="km-over-guide-tap">👆</span>' : '') +
           '</div>';
  }

  function injectStyles(){
    if (document.getElementById('km-rec-styles')) return;
    const css = document.createElement('style');
    css.id = 'km-rec-styles';
    css.textContent = (
      // 🔴 Top 500 매장에 없음 — 빨간 테두리가 깜빡인다 (움직임 줄이기 설정이면 고정)
      '@keyframes kmT5Flash{0%,100%{box-shadow:0 0 0 3px rgba(220,38,38,.95),0 0 14px rgba(220,38,38,.55)}50%{box-shadow:0 0 0 3px rgba(220,38,38,.15),0 0 0 rgba(220,38,38,0)}}' +
      '.km-t1k-badge{display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:999px;background:#1a5c3a;color:#fde68a;font-weight:900;font-size:11.5px;white-space:nowrap;letter-spacing:.2px}' +
      '.km-t1k-card{outline:2px solid #1a5c3a;outline-offset:-2px;border-radius:12px}' +
      '@keyframes kmT5Badge{0%,100%{opacity:1}50%{opacity:.45}}' +
      '.km-t5-out-card{animation:kmT5Flash 1s ease-in-out infinite !important;border-radius:12px;position:relative}' +
      '.km-t5-out-badge{display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:999px;background:#dc2626;color:#fff;font-weight:800;font-size:11.5px;animation:kmT5Badge 1s ease-in-out infinite}' +
      // 상품명 칸이 두 줄로 잘리는 앱(리브 등)에서 배지가 가려지지 않게 — 카드 사진 위에 띠로 띄운다
      '.km-t5-out-card .km-t5-out-badge{position:absolute;top:30px;left:6px;z-index:5;margin:0;box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap}' +
      '@media (prefers-reduced-motion:reduce){.km-t5-out-card{animation:none !important;box-shadow:0 0 0 3px #dc2626 !important}.km-t5-out-badge{animation:none}}' +
      '@keyframes kmT5Late{0%,100%{box-shadow:0 0 0 3px rgba(234,88,12,.95),0 0 14px rgba(234,88,12,.5)}50%{box-shadow:0 0 0 3px rgba(234,88,12,.15)}}' +
      '.km-t5-late-card{animation:kmT5Late 1.2s ease-in-out infinite !important;border-radius:12px;position:relative}' +
      '.km-t5-wait-card{box-shadow:0 0 0 3px #facc15 !important;border-radius:12px;position:relative}' +
      '.km-t5-late-badge{background:#ea580c !important}' +
      '.km-t5-dup{display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:999px;background:#1e40af;color:#fff;font-weight:800;font-size:11.5px}.km-t5-tag.dup{color:#1e40af !important;background:#eff6ff !important;border-color:#bfdbfe !important}' +
      '#km-t5-guard{position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px}#km-t5-guard>div{background:#fff;color:#111827;border-radius:14px;max-width:420px;width:100%;max-height:85vh;overflow:auto;padding:18px;box-sizing:border-box;font-size:14px;line-height:1.45}#km-t5-guard b{font-size:16.5px;color:#b91c1c}#km-t5-guard p{margin:6px 0;color:#4b5563}#km-t5-guard ul{margin:8px 0;padding:0;list-style:none}#km-t5-guard li{padding:5px 0;border-top:1px solid #f3f4f6;font-weight:700}#km-t5-guard button{display:block;width:100%;min-height:46px;margin-top:8px;border-radius:10px;border:1.5px solid #d1d5db;background:#fff;color:#111827;font-weight:800;font-size:15px;cursor:pointer}#km-t5-guard button[data-g=see]{background:#16a34a;border-color:#16a34a;color:#fff}' +
      '#km-t5-sent{position:fixed;left:12px;right:12px;bottom:16px;z-index:100000;margin:auto;max-width:460px;background:#111827;color:#fff;border-radius:12px;padding:12px 14px;display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:14px;font-weight:700;box-sizing:border-box}#km-t5-sent span{flex:1 1 180px}#km-t5-sent button{min-height:42px;padding:0 14px;border:0;border-radius:9px;background:#374151;color:#fff;font-weight:800;cursor:pointer}#km-t5-sent button[data-y]{background:#16a34a}' +
      // ⚠️ 유통기한 지나 버린 적 있음 — 갈색 점선 테두리 + 사진 위 띠 (깜빡이지 않음: 빨강 Top 500 과 구분)
      '.km-exp-card{outline:3px dashed #b45309;outline-offset:-3px;border-radius:12px;position:relative}' +
      '.km-exp-badge{display:inline-block;margin:2px 4px 2px 0;padding:3px 8px;border-radius:999px;background:#78350f;color:#fff;font-weight:800;font-size:11.5px;white-space:nowrap}' +
      '.km-exp-card .km-exp-badge{position:absolute;top:30px;left:6px;z-index:5;margin:0;box-shadow:0 2px 6px rgba(0,0,0,.25)}' +
      '.km-t5-out-card .km-exp-badge,.km-t5-late-card .km-exp-badge,.km-t5-wait-card .km-exp-badge{top:56px}' +
      '.km-t5-wait-badge{background:#facc15 !important;color:#713f12 !important;animation:none !important}' +
      '.km-t5-wait-card .km-t5-out-badge,.km-t5-late-card .km-t5-out-badge{position:absolute;top:30px;left:6px;z-index:5;margin:0;box-shadow:0 2px 6px rgba(0,0,0,.25);white-space:nowrap}' +
      '.km-t5-sh-row{display:flex;gap:6px;align-items:stretch}.km-t5-sh-row .km-t5-sh-it{flex:1;min-width:0}' +
      '.km-t5-done{flex:none;margin:4px 0;border:0;border-radius:10px;padding:0 12px;background:#16a34a;color:#fff;font-weight:800;font-size:12.5px;cursor:pointer;white-space:nowrap}' +
      '.km-t5-rt{flex:none;display:flex;flex-direction:column;gap:4px;margin:4px 0;width:104px}.km-t5-rt:empty{display:none}.km-t5-rt .km-t5-done{margin:0;flex:1;min-height:30px;padding:0 6px;background:#fff;color:#15803d;border:1px solid #86efac;font-size:12px}' +
      '.km-t5-st{display:flex;align-items:center;justify-content:space-between;border:1.5px solid #d1d5db;border-radius:10px;background:#fff;flex:1;min-height:40px}.km-t5-st button{width:34px;height:38px;border:0;background:none;font-size:20px;font-weight:800;color:#1a5c3a;cursor:pointer}.km-t5-st b{font-size:17px;color:#94a3b8;min-width:24px;text-align:center}' +
      '.km-t5-sh-row.on .km-t5-st{border-color:#16a34a;background:#f0fdf4}.km-t5-sh-row.on .km-t5-st b{color:#14532d}' +
      '.km-t5-sh-it .km-t5-pl{color:#334155;font-weight:600}.km-t5-sh-it .km-t5-tag{color:#92400e;background:#fef3c7;border-radius:6px;padding:1px 7px;font-weight:700}.km-t5-sh-it .km-t5-tag.ok{color:#14532d;background:#dcfce7}' +
      '.km-t5-bar{position:sticky;bottom:-20px;margin:12px -14px -20px;padding:10px 14px 14px;background:#fff;border-top:1px solid #e5e7eb;display:flex;flex-wrap:wrap;gap:6px;z-index:2}.km-t5-bar small{flex-basis:100%;font-size:12px;color:#64748b}' +
      '.km-t5-warn{flex-basis:100%;margin:0;padding:8px 10px;border-radius:10px;background:#fef2f2;border:1px solid #fecaca;color:#991b1b;font-size:12.5px;font-weight:700;line-height:1.45}' +
      '.km-t5-add{flex:1 1 200px;min-height:48px;border:0;border-radius:12px;background:#1a5c3a;color:#fff;font-size:15px;font-weight:800;cursor:pointer;padding:8px 12px}.km-t5-add:disabled{background:#e5e7eb;color:#6b7280;cursor:default}.km-t5-add.alt{background:#fff;color:#1a5c3a;border:1.5px solid #1a5c3a}' +
      '.km-t5-sh-sec{margin:14px 0 2px;font-weight:900;font-size:13.5px;color:#7c2d12}' +
      '.km-t5-low-card{box-shadow:0 0 0 2px #f59e0b !important;border-radius:12px;position:relative}.km-t5-low-badge{background:#b45309 !important;animation:none !important}.km-t5-sh-it.km-t5-sh-low{border-color:#fcd34d;background:#fffbeb}#km-t5-fab.low{background:#b45309 !important;animation:none !important}' +
      '.km-t5-sh-it.km-t5-sh-late{border-color:#fdba74;background:#fff7ed}.km-t5-sh-it.km-t5-sh-wait{border-color:#fde68a;background:#fefce8}' +
      '#km-t5-fab{position:fixed;left:12px;bottom:88px;z-index:150;border:0;border-radius:999px;padding:10px 16px;background:#dc2626;color:#fff;font-weight:900;font-size:14px;box-shadow:0 4px 14px rgba(220,38,38,.45);cursor:pointer;animation:kmT5Badge 1s ease-in-out infinite}' +
      '#km-t5-sheet{position:fixed;inset:0;z-index:9995;background:rgba(15,23,42,.55);display:flex;align-items:flex-end;justify-content:center}' +
      '.km-t5-sh-in{background:#fff;width:min(560px,100%);max-height:80vh;overflow:auto;border-radius:16px 16px 0 0;padding:14px 14px 20px}' +
      '.km-t5-sh-hd{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:16px;color:#b91c1c}' +
      '.km-t5-sh-hd button{flex:none;white-space:nowrap;border:0;background:#f1f5f9;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer}' +
      '.km-t5-sh-sub{font-size:12px;color:#64748b;margin:6px 0 4px}' +
      '.km-t5-sh-v{margin:12px 0 4px;font-weight:900;font-size:13px;color:#1a5c3a}' +
      '.km-t5-vf{display:flex;gap:6px;overflow-x:auto;padding:6px 0;position:sticky;top:-14px;background:#fff;z-index:2}.km-t5-vf button{flex:none;border:1px solid #d1d5db;background:#fff;border-radius:999px;padding:6px 12px;font-size:12.5px;font-weight:700;color:#374151;cursor:pointer;white-space:nowrap}.km-t5-vf button.on{background:#1a5c3a;border-color:#1a5c3a;color:#fff}' +
      '.km-t5-ph{flex:none;width:72px;height:72px;border-radius:8px;background:#fff;border:1px solid #e5e7eb;display:flex;align-items:center;justify-content:center;overflow:hidden;font-style:normal;font-size:22px;color:#94a3b8}' +
      '.km-t5-ph img{width:100%;height:100%;object-fit:contain;display:block}' +
      '.km-t5-tx{display:flex;flex-direction:column;align-items:flex-start;gap:2px;min-width:0}' +
      '.km-t5-sh-it{display:flex;align-items:center;gap:10px;width:100%;text-align:left;border:1.5px solid #fecaca;background:#fff5f5;border-radius:10px;padding:8px 10px;margin:4px 0;cursor:pointer}' +
      '.km-t5-sh-it b{font-size:13.5px;color:#111}.km-t5-sh-it span{font-size:12px;color:#64748b}' +
      // Yellow box around the whole card — meant to scream "발주 필수".
      '.km-rec-card{outline:1.5px solid #f59e0b !important;outline-offset:-1.5px;' +
        'background:linear-gradient(180deg,#fffbeb 0%,#fff7d6 100%) !important;' +
        'box-shadow:0 0 0 1px rgba(245,158,11,.25),0 4px 12px rgba(245,158,11,.18) !important;' +
        'position:relative}' +
      // Top-left corner flag (triangle) on every marked card
      '.km-rec-card::before{content:"⭐";position:absolute;top:0;left:0;width:34px;height:34px;' +
        'display:flex;align-items:center;justify-content:center;font-size:18px;' +
        'background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%);color:#fff;' +
        'clip-path:polygon(0 0,100% 0,0 100%);z-index:4;pointer-events:none;' +
        'text-shadow:0 1px 1px rgba(0,0,0,.3);padding:2px 0 0 2px}' +
      // Inline "TOP PICK" label
      // Star / TOP PICK badge — orange.
      '.km-rec-badge{display:inline-block;background:#f59e0b;color:#fff;padding:1px 5px;' +
        'border-radius:3px;font-size:9px;font-weight:700;letter-spacing:.5px;' +
        'margin:0 4px 3px 0;vertical-align:middle;box-shadow:0 1px 2px rgba(245,158,11,.35);text-transform:uppercase}' +
      // BEST ITEM badge — bold red with a gentle pulse so first-time orderers
      // cannot miss it. Independent of the star.
      '.km-rec-badge-best{display:inline-block;background:#dc2626;color:#fff;padding:2px 7px;' +
        'border-radius:4px;font-size:10.5px;font-weight:800;letter-spacing:.4px;' +
        'margin:0 0 3px 0;vertical-align:middle;box-shadow:0 1px 3px rgba(220,38,38,.45);' +
        'text-transform:uppercase;animation:kmRecPulse 2s ease-in-out infinite}' +
      '@keyframes kmRecPulse{0%,100%{box-shadow:0 1px 3px rgba(220,38,38,.45)}' +
        '50%{box-shadow:0 0 0 3px rgba(220,38,38,.18),0 1px 3px rgba(220,38,38,.45)}}' +
      // BEST ITEM card outline — red. Declared after .km-rec-card so a product
      // that is BOTH star+best keeps the yellow background but gets the red ring.
      '.km-rec-best-card{outline:2px solid #dc2626 !important;outline-offset:-2px;position:relative}' +
      // Owner-set "over: ___" reference (e.g., "over: 3cs"). Inline next to
      // the TOP PICK badge so ordering staff can see the minimum at a glance.
      '.km-rec-note{display:inline-block;background:#0369a1;color:#fff;padding:1px 6px;' +
        'border-radius:3px;font-size:9px;font-weight:700;letter-spacing:.3px;' +
        'margin-left:4px;vertical-align:middle;box-shadow:0 1px 2px rgba(3,105,161,.35);' +
        'text-transform:uppercase;white-space:nowrap;cursor:pointer}' +
      '.km-rec-note:hover{background:#075985}' +
      '.km-rec-note-prefix{opacity:.75;font-weight:600;margin-right:2px}' +
      // Owner-only toggle row — square buttons that flow normally below the
      // product name (instead of an absolute corner overlay that hides text).
      '.km-rec-tools{display:flex;gap:4px;justify-content:center;margin:4px 0;z-index:6}' +
      '.km-rec-tool{min-width:28px;height:24px;border-radius:4px;border:1.5px solid #d97706;' +
        'background:#fff;font-size:13px;line-height:1;cursor:pointer;padding:0 6px;' +
        'display:inline-flex;align-items:center;justify-content:center;font-family:inherit;' +
        'opacity:.85;transition:.12s}' +
      '.km-rec-tool:hover{opacity:1;background:#fef3c7}' +
      '.km-rec-tool.on{opacity:1;background:#fbbf24;color:#fff;border-color:#b45309;' +
        'box-shadow:0 0 0 2px rgba(245,158,11,.3)}' +
      // BEST ITEM toggle button — red text, fills solid red when on.
      '.km-rec-best-btn{border-color:#dc2626;color:#dc2626;font-size:9px;font-weight:800;letter-spacing:.3px}' +
      '.km-rec-best-btn:hover{background:#fee2e2}' +
      '.km-rec-pc-btn{border-color:#d97706;color:#b45309;font-size:9px;font-weight:800}' +
      '.km-rec-pc-btn.on{opacity:1;background:#f59e0b;color:#fff;border-color:#b45309}' +
      '.km-pc-only{margin:4px 0 2px;padding:5px 6px;border-radius:8px;background:#fff7ed;border:1px dashed #f59e0b;color:#b45309;font-size:10.5px;font-weight:800;text-align:center}' +
      '.km-rec-best-btn.on{opacity:1;background:#dc2626;color:#fff;border-color:#b91c1c;' +
        'box-shadow:0 0 0 2px rgba(220,38,38,.3)}' +
      // Header filter chip
      '.km-rec-filter{display:inline-flex;align-items:center;gap:6px;background:#fff8e1;border:1.5px solid #f59e0b;' +
        'border-radius:18px;padding:5px 12px;font-size:.82em;font-weight:700;color:#92400e;cursor:pointer;' +
        'user-select:none;font-family:inherit;margin-left:8px}' +
      '.km-rec-filter:hover{background:#fef3c7}' +
      '.km-rec-filter.active{background:#f59e0b;color:#fff;border-color:#d97706}' +
      '.km-rec-filter input{display:none}' +
      // Custom OVER-input modal — used by editNote so Chrome cannot dead-lock
      // the OK button via the silent "block additional dialogs" toggle.
      '.km-rec-prompt-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:100000;' +
        'display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;' +
        'animation:kmRecFade .15s ease-out}' +
      '@keyframes kmRecFade{from{opacity:0}to{opacity:1}}' +
      '.km-rec-prompt-box{background:#fff;border-radius:14px;max-width:380px;width:100%;padding:18px 18px 14px;' +
        'box-shadow:0 12px 40px rgba(0,0,0,.35);display:flex;flex-direction:column;gap:10px}' +
      '.km-rec-prompt-title{font-size:15px;font-weight:800;color:#1a1a1a;line-height:1.3}' +
      '.km-rec-prompt-hint{font-size:12.5px;color:#666;line-height:1.4}' +
      '.km-rec-prompt-input{width:100%;padding:11px 13px;border:1.5px solid #d4d4d8;border-radius:9px;' +
        'font-size:15px;font-weight:700;color:#222;outline:none;font-family:inherit;background:#fafafa;' +
        'transition:border-color .12s,background .12s}' +
      '.km-rec-prompt-input:focus{border-color:#f59e0b;background:#fff;box-shadow:0 0 0 3px rgba(245,158,11,.18)}' +
      '.km-rec-prompt-btns{display:flex;gap:8px;margin-top:4px}' +
      '.km-rec-prompt-btns button{flex:1;border:none;border-radius:9px;padding:11px 14px;font-size:13.5px;' +
        'font-weight:800;cursor:pointer;font-family:inherit;transition:transform .08s,opacity .12s}' +
      '.km-rec-prompt-btns button:active{transform:scale(0.97)}' +
      '.km-rec-prompt-cancel{background:#f1f5f9;color:#475569}' +
      '.km-rec-prompt-cancel:hover{background:#e2e8f0}' +
      '.km-rec-prompt-ok{background:linear-gradient(135deg,#f59e0b 0%,#d97706 100%);color:#fff;' +
        'box-shadow:0 2px 8px rgba(245,158,11,.35)}' +
      '.km-rec-prompt-ok:hover{opacity:.92}' +
      // 🎯 발주 가이드 배너 — 케이스 입력란 바로 위. 외국 매니저가 사장님이 정한
      //   OVER 갯수를 명확히 보고 탭하면 그 수량이 케이스 입력란에 자동 입력.
      //   파란색(기존 OVER 칩과 동일 계열) + 펄스로 주목도 ↑.
      '.km-over-guide{display:flex;align-items:center;justify-content:center;gap:5px;flex-wrap:wrap;' +
        'background:linear-gradient(135deg,#0369a1 0%,#0284c7 100%);color:#fff;border-radius:9px;' +
        'padding:6px 8px;margin:7px 0 2px;cursor:pointer;font-weight:800;line-height:1.1;' +
        'box-shadow:0 2px 7px rgba(3,105,161,.4);border:2px solid #075985;' +
        'animation:kmOverPulse 1.8s ease-in-out infinite}' +
      '.km-over-guide:active{transform:scale(.95)}' +
      '.km-over-guide-flag{font-size:9.5px;letter-spacing:.5px;opacity:.95}' +
      '.km-over-guide-qty{font-size:15px;letter-spacing:.3px}' +
      '.km-over-guide-tap{font-size:12px}' +
      '@keyframes kmOverPulse{0%,100%{box-shadow:0 2px 7px rgba(3,105,161,.4)}' +
        '50%{box-shadow:0 0 0 4px rgba(3,105,161,.22),0 2px 7px rgba(3,105,161,.4)}}'
    );
    document.head.appendChild(css);
  }

  // "추천만 보기" chip label per UI language — every vendor page passes its
  // own current language (ko/en/es) so the chip follows the page's switcher.
  const FILTER_LABELS = {
    ko: '추천만 보기',
    en: 'Top Picks Only',
    es: 'Solo recomendados',
  };
  function filterLabel(lang){
    return FILTER_LABELS[String(lang || '').toLowerCase()] || FILTER_LABELS.ko;
  }

  // `on` renders the chip pre-checked/active — pages that rebuild the chip on
  // every render() pass their filter state so the toggle survives the rewrite.
  function filterChipHTML(id, label, on){
    return (
      '<label class="km-rec-filter' + (on ? ' active' : '') + '" for="' + id + '" id="' + id + '_lbl">' +
        '<input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + ' onchange="this.parentElement.classList.toggle(\'active\', this.checked);window.dispatchEvent(new CustomEvent(\'km-rec-filter\',{detail:{id:this.id,on:this.checked}}))">' +
        '<span>⭐ ' + (label || 'TOP PICK만 보기') + '</span>' +
      '</label>'
    );
  }

  // --- 소프트 로그인 게이트 (no-kick) ---------------------------------
  // 2026-07-27 사장님 리포트: 발주 작업 중 느닷없이 로그인 화면으로 강제 이동.
  // 원인: Firebase 세션이 만료/복원 실패하면 각 벤더 페이지가 그 즉시
  // auth.html 로 location.replace — 보던 화면과 진행 중이던 작업 흐름이 끊김.
  // 해결: 이름이 등록된 기기(chat.me 존재)는 절대 강제 이동하지 않고,
  // 이 배너로만 재로그인을 안내한다. 화면·카트 입력은 그대로 유지되고,
  // 저장 동기화만 재로그인 후 다시 붙는다. 강제 이동은 "이 기기에서 한 번도
  // 로그인한 적 없는" 경우에만 남는다.
  function _hasLocalMe(){
    try {
      const m = JSON.parse(localStorage.getItem('chat.me') || 'null');
      return !!(m && String(m.name || '').trim());
    } catch(e){ return false; }
  }
  function _showReloginBanner(loginUrl){
    if (document.getElementById('km-relogin-banner')) return;
    const bar = document.createElement('div');
    bar.id = 'km-relogin-banner';
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:100001;display:flex;' +
      'align-items:center;justify-content:center;gap:10px;flex-wrap:wrap;padding:10px 14px;' +
      'background:linear-gradient(135deg,#b45309,#d97706);color:#fff;font-family:inherit;' +
      'font-size:13.5px;font-weight:700;box-shadow:0 3px 12px rgba(0,0,0,.25)';
    const msg = document.createElement('span');
    msg.textContent = '⚠️ 로그인 세션이 만료되었습니다 — 별표·카트 저장이 서버에 반영되지 않아요.';
    const btn = document.createElement('a');
    btn.textContent = '🔑 다시 로그인';
    btn.href = loginUrl || 'https://specialmasterdj-sketch.github.io/kfood-guide/auth.html';
    btn.style.cssText = 'background:#fff;color:#b45309;padding:6px 14px;border-radius:8px;' +
      'text-decoration:none;font-weight:800;white-space:nowrap';
    const x = document.createElement('button');
    x.textContent = '✕';
    x.title = '닫기 (보기만 계속)';
    x.style.cssText = 'background:none;border:none;color:#fff;font-size:15px;cursor:pointer;padding:4px 6px;opacity:.8';
    x.onclick = () => { try { bar.remove(); } catch(e){} };
    bar.append(msg, btn, x);
    const attach = () => { try { document.body.appendChild(bar); } catch(e){} };
    if (document.body) attach(); else document.addEventListener('DOMContentLoaded', attach);
  }
  function _hideReloginBanner(){
    const el = document.getElementById('km-relogin-banner');
    if (el){ try { el.remove(); } catch(e){} }
  }
  window.kmSoftGate = {
    hasLocalMe: _hasLocalMe,
    showReloginBanner: _showReloginBanner,
    hideReloginBanner: _hideReloginBanner,
  };

  // Public API — kept stable so vendor pages don't need to change.
  window.kmRecs = {
    leftoverIds,
    init, setVendor, setBranch, refresh,
    isGlobal, isBest, isBranch, isRecommended,
    toggleGlobal, toggleBest, toggleBranch,
    subscribe,
    badgeHTML, toggleHTML, filterChipHTML, filterLabel, cardClass,
    noteHTML, editNote, getNote, defaultUnit,
    getOverQty, overLabel, orderGuideHTML,
    beforeSend: t5Guard, canMark, isTop500Out, t5State, markOrdered, orderedTs,
    isPcOnly, pcOnlyNote, pcBlock, pcClamp, pcMaxOf, togglePcOnly,
  };

  if (document.readyState === 'loading'){
    document.addEventListener('DOMContentLoaded', injectStyles);
  } else {
    injectStyles();
  }
})();
