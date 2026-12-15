// 🏠 2026-12-13 — 오더앱을 열면 본인 로그인 지점으로 시작
// 신고: "열었더니 계속 코럴로 나와 다 지울 뻔했어. 자기가 로그인한 지점으로 들어가게 해줘."
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'home-branch.js'),'utf8');
function run(me,km,search,homed,seenAgoMin){
  const ls={}, ss={}; if(me) ls['chat.me']=JSON.stringify(me); if(km) ls['km_branch']=km; if(homed) ss['km_branch_homed2']='1';
  if(seenAgoMin!==undefined) ls['km_branch_seen']=String(Date.now()-seenAgoMin*60000);
  const st=o=>({getItem:k=>(k in o?o[k]:null),setItem:(k,v)=>{o[k]=String(v)}});
  const window={};
  const document={readyState:'loading',addEventListener(){} };
  new Function('window','localStorage','sessionStorage','location','URLSearchParams','document',src)(window,st(ls),st(ss),{search:search||''},URLSearchParams,document);
  return {km:ls['km_branch']||'',homed:ss['km_branch_homed2']||'',pick:window.kmHomeBranchPick,other:window.kmOtherBranch,seen:ls['km_branch_seen']};
}
let r=run({name:'B.H.K',role:'EXECUTIVE',branch:'HOLLYWOOD'},'CORAL_SPRINGS');
assert.equal(r.km,'HOLLYWOOD','신고 재현: 기기에 코럴이 남아 있어도 로그인 지점(할리우드)으로 연다');
r=run({name:'Ana',role:'MANAGER',branch:'MIAMI'},'');
assert.equal(r.km,'MIAMI','지점이 비어 있던 기기도 로그인 지점으로');
r=run({name:'B.H.K',role:'EXECUTIVE',branch:'HOLLYWOOD'},'CORAL_SPRINGS','',true,2);
assert.equal(r.km,'CORAL_SPRINGS','이 창에서 직접 코럴로 바꾼 뒤 (2분 전까지 쓰던 중) 다른 벤더 페이지로 가도 유지');
// 🔴 2026-12-15 신고 재현: 앱 창을 닫지 않고 두었더니 며칠째 펨브로크로 열린다
r=run({name:'B.H.K',role:'EXECUTIVE',branch:'HOLLYWOOD'},'PEMBROKE_PINES','',true,45);
assert.equal(r.km,'HOLLYWOOD','10분 넘게 안 쓰다 다시 열면 창을 안 닫았어도 로그인 지점으로');
r=run({name:'B.H.K',role:'EXECUTIVE',branch:'HOLLYWOOD'},'PEMBROKE_PINES','',true);
assert.equal(r.km,'HOLLYWOOD','마지막 사용 기록이 없으면 로그인 지점으로'); assert(r.seen,'사용 시각을 남긴다');
assert.equal(r.other('HOLLYWOOD','PEMBROKE_PINES'),true,'다른 지점을 보고 있으면 경고 대상');
assert.equal(r.other('HOLLYWOOD','HOLLYWOOD'),false); assert.equal(r.other('','MIAMI'),false,'내 지점을 모르면 경고하지 않는다'); assert.equal(r.other('HOLLYWOOD','ALL'),false);
assert(src.includes("document.addEventListener('click', guard, true)"),'다른 지점에 수량을 넣기 전에 묻는다');
r=run({name:'B.H.K',role:'EXECUTIVE',branch:'HOLLYWOOD'},'MIAMI','?branch=MIAMI');
assert.equal(r.km,'MIAMI','링크로 지점을 지정해 들어오면 그 지점'); assert.equal(r.homed,'1');
r=run(null,'CORAL_SPRINGS'); assert.equal(r.km,'CORAL_SPRINGS','로그인 정보가 없으면 건드리지 않는다');
r=run({name:'x',branch:'ALL'},'MIAMI'); assert.equal(r.km,'MIAMI','모르는 지점 값이면 건드리지 않는다');
assert.equal(r.pick('Pembroke Pines','',false),'PEMBROKE_PINES'); assert.equal(r.pick('las olas','',false),'LASOLAS');
for(const f of ['index.html','hanmi.html','cj.html','rheebros.html','namdaemun.html','wismettac.html']){
  const s=fs.readFileSync(path.join(root,f),'utf8'); const i=s.indexOf('home-branch.js'); assert(i>=0,f+' 에 home-branch.js 가 없다');
  const j=s.search(/getItem\('km_branch'\)|getItem\(BRANCH_KEY\)|applyUrlBranch/); assert(j<0||i<j,f+': km_branch 를 읽기 전에 로드돼야 한다');
}
console.log('home-branch OK');
