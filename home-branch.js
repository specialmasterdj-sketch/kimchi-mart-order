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
  function normBranch(x){
    var b = String(x || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (b === 'LAS_OLAS') b = 'LASOLAS';
    return VALID.indexOf(b) >= 0 ? b : '';
  }
  /** 이번에 맞춰야 할 지점. 바꿀 필요 없으면 ''.  idle = 10분 넘게 안 쓰다 돌아옴 */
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
  window.kmOtherBranch = kmOtherBranch;
  function meBranch(){ try { var m = JSON.parse(localStorage.getItem('chat.me') || 'null'); return normBranch(m && m.branch); } catch(_){ return ''; } }
  function curBranch(){ try { return String(localStorage.getItem('km_branch') || '').toUpperCase(); } catch(_){ return ''; } }
  function seen(){ try { return +localStorage.getItem('km_branch_seen') || 0; } catch(_){ return 0; } }
  function stamp(){ try { localStorage.setItem('km_branch_seen', String(Date.now())); } catch(_){} }
  try {
    var url = new URLSearchParams(location.search).get('branch') || '';
    var homed = sessionStorage.getItem(HOMED_KEY) === '1';
    var last = seen(), idle = !last || (Date.now() - last > IDLE_MS);
    var b = kmHomeBranchPick(meBranch(), url, homed, idle);
    if (b) {
      if (localStorage.getItem('km_branch') !== b) localStorage.setItem('km_branch', b);
      sessionStorage.setItem(HOMED_KEY, '1');
    } else if (url) {
      sessionStorage.setItem(HOMED_KEY, '1');   // 링크로 지점을 지정해 들어온 경우 — 이 창에서는 그 지점 유지
    }
    stamp();
  } catch(e){}

  /* ---------- ② 다른 지점 표시 ---------- */
  function goHome(){
    var m = meBranch(); if (!m) return;
    try { localStorage.setItem('km_branch', m); sessionStorage.removeItem('km_other_ok'); } catch(_){}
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
      var key = cur + '|' + mine;
      if (pill.getAttribute('data-k') !== key){
        pill.setAttribute('data-k', key);
        pill.innerHTML = '⚠ 다른 지점: <span style="font-size:14px">' + (NAMES[cur] || cur) + '</span><br><span style="font-weight:600;opacity:.92">내 지점은 ' + (NAMES[mine] || mine) + '</span> '
          + '<button type="button" id="km-otherbr-go" style="margin-left:6px;border:0;border-radius:8px;background:#fff;color:#b45309;font:800 12px system-ui,sans-serif;padding:5px 9px;cursor:pointer">내 지점으로</button>';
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
      var yes = window.confirm('⚠ 지금 보고 있는 지점은 [' + (NAMES[cur] || cur) + '] 입니다.\n내 지점은 [' + (NAMES[mine] || mine) + '] 입니다.\n\n[' + (NAMES[cur] || cur) + '] 주문에 담을까요?\n\n· 확인 = ' + (NAMES[cur] || cur) + ' 주문에 담기\n· 취소 = 담지 않기 (왼쪽 아래 "내 지점으로" 를 누르면 내 지점으로 갑니다)');
      if (yes){ try { sessionStorage.setItem('km_other_ok', JSON.stringify({ b: cur, t: Date.now() })); } catch(_){} }
      else { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }
    } catch(_){}
  }
  var lastStamp = 0;
  function start(){
    paint();
    setInterval(paint, 1500);
    document.addEventListener('click', guard, true);
    document.addEventListener('click', function(){ var n = Date.now(); if (n - lastStamp > 30000){ lastStamp = n; stamp(); } }, false);
    /* ① 창을 닫지 않고 두었다가 10분 넘어 돌아오면 본인 지점으로 */
    document.addEventListener('visibilitychange', function(){
      if (document.visibilityState !== 'visible') return;
      try {
        var mine = meBranch(), cur = curBranch(), away = Date.now() - seen();
        stamp();
        if (away > IDLE_MS && kmOtherBranch(mine, cur)){ localStorage.setItem('km_branch', mine); sessionStorage.removeItem('km_other_ok'); location.reload(); }
      } catch(_){}
    });
    window.addEventListener('storage', function(ev){ if (ev.key === 'km_branch' || ev.key === 'chat.me') paint(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
