/* home-branch.js — 🏠 오더앱을 열면 '본인 로그인 지점'으로 시작 (2026-12-13)

   신고: "오더 앱을 열면 자기 지점이 나오게 해줘. 방금 열었더니 계속 코럴로 나와 다 지울 뻔했어.
          자기가 로그인한 지점으로 들어가게 해줘."
   원인: 지점은 이 기기에서 마지막으로 고른 값(km_branch)을 그대로 썼다 — 누가 코럴을 보고 나가면
         다음 사람도, 다음 날도 코럴 장바구니가 열렸다.
   고침: 앱을 새로 열 때(탭·앱 창마다 한 번) 로그인 계정의 지점(chat.me.branch)으로 맞춘다.
         · 그 뒤에 지점 버튼으로 직접 바꾼 것은 앱을 닫을 때까지 유지 (다른 벤더 페이지로 가도 안 돌아감)
         · 주소에 ?branch=… 가 붙어 온 링크(오더센터 등)는 그 지점이 우선
         · 로그인 지점을 모르면 건드리지 않는다
   모든 오더 페이지에서 km_branch 를 읽기 전에 실행돼야 한다 (head 에서 동기 로드). */
(function(){
  var VALID = ['MIAMI','PEMBROKE_PINES','HOLLYWOOD','CORAL_SPRINGS','LASOLAS','WEST_PALM'];
  /* 🔴 2026-12-15 사장님: "지금도 오더앱을 열면 로그인한 지점이 안 뜨고 다른 지점으로 뜬다. 이러다 확인 안 하면
     다른 지점에 오더하겠어. 지난주에 내가 오더 안 한 게 추가돼 필요 이상으로 배달이 와서 손해가 엄청나."
     12/13 판은 '창을 새로 열 때 한 번'만 맞췄다 — 앱 창을 며칠씩 닫지 않고 쓰면 한 번 바꾼 지점이 계속 남았다.
     고침:
       ① 10분 넘게 쓰지 않다가 다시 열거나 돌아오면 다시 본인 지점으로 (창을 안 닫아도)
       ② 본인 지점이 아닌 곳을 보고 있으면 화면 둘레에 주황 테두리 + '내 지점으로' 버튼
       ③ 본인 지점이 아닌 곳에서 수량을 넣으려 하면 먼저 한 번 묻는다 (10분 동안 유효)
     매니저·임원이 다른 지점 주문을 대신 넣는 것은 그대로 된다 — 다만 '모르고' 넣을 수는 없게 한다. */
  var IDLE_MS = 10 * 60 * 1000;
  // 열쇠 이름을 바꾸면 이미 열려 있는 모든 창이 한 번 다시 로그인 지점으로 맞춰진다.
  // (12/15: 창을 안 닫고 쓰던 기기에 예전 표시가 남아 펨브록이 계속 떴다 → 2 로 올림)
  var HOMED_KEY = 'km_branch_homed2';
  var NAMES = { MIAMI:'마이애미', PEMBROKE_PINES:'펨브로크 파인즈', HOLLYWOOD:'할리우드', CORAL_SPRINGS:'코럴 스프링스', LASOLAS:'라스올라스', WEST_PALM:'웨스트 팜' };
  var NAMES_EN = { MIAMI:'Miami', PEMBROKE_PINES:'Pembroke Pines', HOLLYWOOD:'Hollywood', CORAL_SPRINGS:'Coral Springs', LASOLAS:'Las Olas', WEST_PALM:'West Palm' };
  function lang(){ try { return localStorage.getItem('kimchi_lang') || 'ko'; } catch(_){ return 'ko'; } }
  function nm(b){ return (lang() === 'ko' ? NAMES[b] : NAMES_EN[b]) || b; }
  function L(ko, en, es){ var l = lang(); return l === 'ko' ? ko : l === 'es' ? es : en; }
  function normBranch(x){
    var b = String(x || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (b === 'LAS_OLAS') b = 'LASOLAS';
    return VALID.indexOf(b) >= 0 ? b : '';
  }
  /* 🔴 2026-12-15 (3차) 사장님: "아직 팜브록으로 나오네."
     앞의 두 번이 왜 안 먹었나:
       · 각 주문 페이지에는 예전부터 "주소에 ?branch=X 가 있으면 km_branch 를 X 로 덮어쓴다" 는 코드가 있고,
         그 코드가 이 파일보다 **나중에** 돈다 → 여기서 할리우드로 맞춰도 곧바로 주소의 펨브록으로 되돌아갔다.
       · 그 주소는 '벤더 오더 센타' 가 기기에 남은 지점으로 붙여 보낸 것이었다.
     새 규칙 (창·세션 표시를 쓰지 않는다 — 단순하게):
       다른 지점은 **사람이 방금 직접 고른 경우에만** 유지한다. 그 밖에는 언제나 로그인 지점.
       · '직접 고름' = 화면을 누른 직후(3초 안)에 km_branch 가 바뀐 것. 그때 km_branch_pick 에 적어 둔다.
       · 고른 지점은 계속 쓰는 동안 유지되고, 10분 동안 아무것도 안 누르면 풀린다.
       · 로그인 지점으로 맞출 때는 주소의 ?branch= 도 지운다 (뒤에 도는 예전 코드가 되돌리지 못하게). */
  function kmHomeDecide(mine, cur, urlBranch, pick, now){
    mine = normBranch(mine);
    if (!mine) return { set: '', strip: false };
    var want = String(urlBranch || '').trim().toUpperCase() || String(cur || '').toUpperCase();
    if (!want || want === mine) return { set: (String(cur || '').toUpperCase() === mine ? '' : mine), strip: false };
    var okPick = !!(pick && String(pick.b || '').toUpperCase() === want && (now - (+pick.t || 0)) < IDLE_MS);
    if (okPick) return { set: '', strip: false };          // 방금 직접 고른 다른 지점 — 그대로 둔다
    return { set: mine, strip: !!String(urlBranch || '').trim() };
  }
  /** (예전 이름 — 테스트·다른 화면 호환) 이번에 맞춰야 할 지점. 바꿀 필요 없으면 ''. */
  function kmHomeBranchPick(meBranch, urlBranch, alreadyHomed, idle){
    if (alreadyHomed && !idle) return '';
    if (String(urlBranch || '').trim()) return '';
    return normBranch(meBranch);
  }
  /** 다른 지점을 보고 있나 — 내 지점을 모르거나 전체(ALL) 보기면 false */
  function kmOtherBranch(mine, cur){
    mine = normBranch(mine); cur = String(cur || '').toUpperCase();
    return !!(mine && cur && cur !== 'ALL' && cur !== 'UNASSIGNED' && cur !== mine);
  }
  window.kmHomeBranchPick = kmHomeBranchPick;
  window.kmHomeDecide = kmHomeDecide;
  window.kmOtherBranch = kmOtherBranch;
  function meBranch(){ try { var m = JSON.parse(localStorage.getItem('chat.me') || 'null'); return normBranch(m && m.branch); } catch(_){ return ''; } }
  function curBranch(){ try { return String(localStorage.getItem('km_branch') || '').toUpperCase(); } catch(_){ return ''; } }
  function seen(){ try { return +localStorage.getItem('km_branch_seen') || 0; } catch(_){ return 0; } }
  function stamp(){ try { localStorage.setItem('km_branch_seen', String(Date.now())); } catch(_){} }
  function getPick(){ try { return JSON.parse(localStorage.getItem('km_branch_pick') || 'null'); } catch(_){ return null; } }
  var rawSet = null;
  try { rawSet = Storage.prototype.setItem; } catch(_){}
  function setLS(k, v){ try { if (rawSet) rawSet.call(localStorage, k, v); else localStorage.setItem(k, v); } catch(_){} }
  try {
    var sp = new URLSearchParams(location.search);
    var url = sp.get('branch') || '';
    var d = kmHomeDecide(meBranch(), curBranch(), url, getPick(), Date.now());
    if (d.set) setLS('km_branch', d.set);
    if (d.strip){
      sp.delete('branch');
      var q = sp.toString();
      try { history.replaceState(null, '', location.pathname + (q ? '?' + q : '') + location.hash); } catch(_){}
    }
    stamp();
  } catch(e){}
  /* 사람이 직접 지점을 고른 것을 알아챈다: 화면을 누른 지 3초 안에 km_branch 가 바뀌면 '직접 고름' 으로 적는다 */
  var lastTap = 0;
  try {
    if (rawSet) Storage.prototype.setItem = function(k, v){
      try {
        if (this === localStorage && k === 'km_branch' && Date.now() - lastTap < 3000){
          rawSet.call(localStorage, 'km_branch_pick', JSON.stringify({ b: String(v || '').toUpperCase(), t: Date.now() }));
        }
      } catch(_){}
      return rawSet.apply(this, arguments);
    };
  } catch(_){}

  /* ---------- ② 다른 지점 표시 ---------- */
  function goHome(){
    var m = meBranch(); if (!m) return;
    try { setLS('km_branch', m); localStorage.removeItem('km_branch_pick'); sessionStorage.removeItem('km_other_ok'); } catch(_){}
    try { var sp2 = new URLSearchParams(location.search); if (sp2.get('branch')){ sp2.delete('branch'); var q2 = sp2.toString(); history.replaceState(null, '', location.pathname + (q2 ? '?' + q2 : '') + location.hash); } } catch(_){}
    location.reload();
  }
  function paint(){
    try {
      var mine = meBranch(), cur = curBranch(), on = kmOtherBranch(mine, cur);
      var fr = document.getElementById('km-otherbr-frame'), pill = document.getElementById('km-otherbr');
      if (!on){ if (fr) fr.remove(); if (pill) pill.remove(); return; }
      if (!document.body) return;
      if (!fr){
        fr = document.createElement('div'); fr.id = 'km-otherbr-frame';
        fr.style.cssText = 'position:fixed;inset:0;border:6px solid #f59e0b;pointer-events:none;z-index:99990;box-sizing:border-box';
        document.body.appendChild(fr);
      }
      if (!pill){
        pill = document.createElement('div'); pill.id = 'km-otherbr';
        pill.style.cssText = 'position:fixed;left:10px;bottom:112px;z-index:160;background:#b45309;color:#fff;border-radius:12px;padding:8px 10px 8px 12px;font:800 12.5px/1.35 system-ui,"Malgun Gothic",sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.35);max-width:76vw';
        document.body.appendChild(pill);
      }
      var key = cur + '|' + mine + '|' + lang();
      if (pill.getAttribute('data-k') !== key){
        pill.setAttribute('data-k', key);
        pill.innerHTML = '⚠ ' + L('다른 지점', 'Other store', 'Otra tienda') + ': <span style="font-size:14px">' + nm(cur) + '</span><br><span style="font-weight:600;opacity:.92">' + L('내 지점은', 'My store:', 'Mi tienda:') + ' ' + nm(mine) + '</span> '
          + '<button type="button" id="km-otherbr-go" style="margin-left:6px;border:0;border-radius:8px;background:#fff;color:#b45309;font:800 12px system-ui,sans-serif;padding:5px 9px;cursor:pointer">' + L('내 지점으로', 'Go to my store', 'Ir a mi tienda') + '</button>';
        var go = document.getElementById('km-otherbr-go'); if (go) go.onclick = function(e){ e.stopPropagation(); goHome(); };
      }
    } catch(e){}
  }
  /* ---------- ③ 다른 지점에 수량을 넣기 전에 묻는다 ---------- */
  function okFor(cur){
    try { var o = JSON.parse(sessionStorage.getItem('km_other_ok') || 'null'); return !!(o && o.b === cur && Date.now() - o.t < IDLE_MS); } catch(_){ return false; }
  }
  function guard(e){
    try {
      var mine = meBranch(), cur = curBranch();
      if (!kmOtherBranch(mine, cur)) return;
      var t = e.target && e.target.closest ? e.target.closest('.qty-btn, .qbtn, .qty-input, .qnum, .ea-btn, [data-qty-control]') : null;
      if (!t || (t.closest && t.closest('#km-otherbr'))) return;
      if (okFor(cur)) return;
      var yes = window.confirm(lang() !== 'ko' ? L('', '⚠ You are viewing [' + nm(cur) + '].\nYour store is [' + nm(mine) + '].\n\nAdd this to the [' + nm(cur) + '] order?\n\n· OK = add to ' + nm(cur) + '\n· Cancel = do not add', '⚠ Está viendo [' + nm(cur) + '].\nSu tienda es [' + nm(mine) + '].\n\n¿Agregar al pedido de [' + nm(cur) + ']?\n\n· Aceptar = agregar a ' + nm(cur) + '\n· Cancelar = no agregar') : '⚠ 지금 보고 있는 지점은 [' + (NAMES[cur] || cur) + '] 입니다.\n내 지점은 [' + (NAMES[mine] || mine) + '] 입니다.\n\n[' + (NAMES[cur] || cur) + '] 주문에 담을까요?\n\n· 확인 = ' + (NAMES[cur] || cur) + ' 주문에 담기\n· 취소 = 담지 않기 (왼쪽 아래 "내 지점으로" 를 누르면 내 지점으로 갑니다)');
      if (yes){ try { sessionStorage.setItem('km_other_ok', JSON.stringify({ b: cur, t: Date.now() })); } catch(_){} }
      else { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
    } catch(_){}
  }
  var lastStamp = 0;
  function start(){
    paint();
    setInterval(paint, 1500);
    // 누른 시각 — 캡처 단계에서 먼저 적어야 뒤따르는 km_branch 변경을 '직접 고름' 으로 알아본다
    document.addEventListener('pointerdown', function(){ lastTap = Date.now(); }, true);
    document.addEventListener('click', function(){ lastTap = Date.now(); }, true);
    document.addEventListener('click', guard, true);
    document.addEventListener('click', function(){
      var n = Date.now();
      if (n - lastStamp > 30000){
        lastStamp = n; stamp();
        // 다른 지점을 직접 골라 계속 쓰는 중이면 유지 시간을 늘린다
        try { var p = getPick(), cur = curBranch(); if (p && String(p.b).toUpperCase() === cur && kmOtherBranch(meBranch(), cur)) setLS('km_branch_pick', JSON.stringify({ b: cur, t: n })); } catch(_){}
      }
    }, false);
    /* 창을 닫지 않고 두었다가 돌아왔을 때도 같은 규칙 */
    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState !== 'visible') return;
      try {
        var mine = meBranch(), cur = curBranch();
        var d = kmHomeDecide(mine, cur, '', getPick(), Date.now());
        stamp();
        if (d.set && kmOtherBranch(mine, cur)){ setLS('km_branch', d.set); sessionStorage.removeItem('km_other_ok'); location.reload(); }
      } catch(_){}
    });
    window.addEventListener('storage', function(ev){ if (ev.key === 'km_branch' || ev.key === 'chat.me') paint(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
