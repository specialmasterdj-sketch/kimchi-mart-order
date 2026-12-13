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
  /** 이번에 맞춰야 할 지점. 바꿀 필요 없으면 ''. */
  function kmHomeBranchPick(meBranch, urlBranch, alreadyHomed){
    if (alreadyHomed) return '';
    if (String(urlBranch || '').trim()) return '';
    var b = String(meBranch || '').trim().toUpperCase().replace(/[\s-]+/g, '_');
    if (b === 'LAS_OLAS') b = 'LASOLAS';
    return VALID.indexOf(b) >= 0 ? b : '';
  }
  window.kmHomeBranchPick = kmHomeBranchPick;
  try {
    var url = new URLSearchParams(location.search).get('branch') || '';
    var homed = sessionStorage.getItem('km_branch_homed') === '1';
    var me = null;
    try { me = JSON.parse(localStorage.getItem('chat.me') || 'null'); } catch(_){}
    var b = kmHomeBranchPick(me && me.branch, url, homed);
    if (b) {
      if (localStorage.getItem('km_branch') !== b) localStorage.setItem('km_branch', b);
      sessionStorage.setItem('km_branch_homed', '1');
    } else if (url) {
      sessionStorage.setItem('km_branch_homed', '1');   // 링크로 지점을 지정해 들어온 경우 — 이 창에서는 그 지점 유지
    }
  } catch(e){}
})();
