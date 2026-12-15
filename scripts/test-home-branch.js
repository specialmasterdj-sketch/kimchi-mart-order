// 🏠 오더앱은 로그인 지점으로 연다 — 다른 지점은 사람이 방금 직접 고른 경우에만 (2026-12-13 → 12-15 3차)
// 신고(12/13): "열었더니 계속 코럴로 나와 다 지울 뻔했어."
// 신고(12/15): "아직 팜브록으로 나오네. 이러다 다른 지점에 오더하겠어 — 지난주에 필요 이상으로 배달이 왔다."
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'home-branch.js'),'utf8');
function run(me,km,search,pick){
  const ls={}, ss={}; if(me) ls['chat.me']=JSON.stringify(me); if(km) ls['km_branch']=km; if(pick) ls['km_branch_pick']=JSON.stringify(pick);
  const mk=o=>({getItem:k=>(k in o?o[k]:null),setItem:(k,v)=>{o[k]=String(v)},removeItem:k=>{delete o[k]}});
  const localStorage=mk(ls), sessionStorage=mk(ss);
  const location={search:search||'',pathname:'/kimchi-mart-order/hanmi.html',hash:''};
  const history={replaceState:(a,b,u)=>{ const i=u.indexOf('?'); location.search=i<0?'':u.slice(i); }};
  const Storage={prototype:{setItem:function(k,v){ this.setItem===undefined; }}};
  // 실제 브라우저처럼: Storage.prototype.setItem 이 localStorage 에 쓴다
  Storage.prototype.setItem=function(k,v){ (this===localStorage?ls:ss)[k]=String(v); };
  const window={}; const document={readyState:'loading',addEventListener(){} };
  new Function('window','localStorage','sessionStorage','location','URLSearchParams','document','history','Storage',src)(window,localStorage,sessionStorage,location,URLSearchParams,document,history,Storage);
  // 뒤에 도는 예전 코드(applyUrlBranch) 흉내: 주소에 branch 가 남아 있으면 km_branch 를 덮어쓴다
  const b=(new URLSearchParams(location.search).get('branch')||'').toUpperCase(); if(b) ls['km_branch']=b;
  return {km:ls['km_branch']||'',search:location.search,w:window};
}
const BHK={name:'B.H.K',role:'EXECUTIVE',branch:'HOLLYWOOD'}, now=Date.now();
let r=run(BHK,'CORAL_SPRINGS');
assert.equal(r.km,'HOLLYWOOD','기기에 코럴이 남아 있어도 로그인 지점으로 연다');
r=run({name:'Ana',role:'MANAGER',branch:'MIAMI'},'');
assert.equal(r.km,'MIAMI','지점이 비어 있던 기기도 로그인 지점으로');
// 🔴 12/15 신고 재현: 벤더 오더 센타가 ?branch=PEMBROKE_PINES 를 붙여 보냈고, 페이지의 예전 코드가 그 값으로 덮어썼다
r=run(BHK,'PEMBROKE_PINES','?branch=PEMBROKE_PINES');
assert.equal(r.km,'HOLLYWOOD','주소로 다른 지점이 넘어와도 직접 고른 게 아니면 로그인 지점');
assert.equal(r.search,'','주소의 ?branch= 도 지운다 — 뒤에 도는 예전 코드가 되돌리지 못하게');
r=run(BHK,'HOLLYWOOD','?branch=PEMBROKE_PINES&v=7');
assert.equal(r.km,'HOLLYWOOD'); assert.equal(r.search,'?v=7','다른 주소 값은 남긴다');
// 사람이 방금 직접 펨브록을 골랐다 → 유지 (임원이 다른 지점 주문을 대신 넣는 경우)
r=run(BHK,'PEMBROKE_PINES','?branch=PEMBROKE_PINES',{b:'PEMBROKE_PINES',t:now-60000});
assert.equal(r.km,'PEMBROKE_PINES','1분 전에 직접 고른 지점은 유지'); assert.equal(r.search,'?branch=PEMBROKE_PINES');
r=run(BHK,'PEMBROKE_PINES','',{b:'PEMBROKE_PINES',t:now-11*60000});
assert.equal(r.km,'HOLLYWOOD','고른 지 10분 넘게 안 쓰면 풀린다');
r=run(BHK,'PEMBROKE_PINES','?branch=PEMBROKE_PINES',{b:'MIAMI',t:now-60000});
assert.equal(r.km,'HOLLYWOOD','고른 지점과 다른 지점이 넘어오면 로그인 지점');
r=run(BHK,'HOLLYWOOD','?branch=HOLLYWOOD'); assert.equal(r.km,'HOLLYWOOD'); assert.equal(r.search,'?branch=HOLLYWOOD','내 지점 주소는 그대로');
r=run(null,'CORAL_SPRINGS','?branch=MIAMI'); assert.equal(r.km,'MIAMI','로그인 정보가 없으면 예전 동작 그대로');
r=run({name:'x',branch:'ALL'},'MIAMI'); assert.equal(r.km,'MIAMI','모르는 지점 값이면 건드리지 않는다');
assert.equal(r.w.kmOtherBranch('HOLLYWOOD','PEMBROKE_PINES'),true); assert.equal(r.w.kmOtherBranch('HOLLYWOOD','HOLLYWOOD'),false); assert.equal(r.w.kmOtherBranch('','MIAMI'),false);
assert.deepEqual(r.w.kmHomeDecide('Pembroke Pines','MIAMI','',null,now),{set:'PEMBROKE_PINES',strip:false});
assert(src.includes("document.addEventListener('click', guard, true)"),'다른 지점에 수량을 넣기 전에 묻는다');
assert(src.includes("k === 'km_branch' && Date.now() - lastTap < 3000"),'누른 직후 바뀐 지점만 직접 고른 것으로 적는다');
for(const f of ['index.html','hanmi.html','cj.html','rheebros.html','namdaemun.html','wismettac.html']){
  const s=fs.readFileSync(path.join(root,f),'utf8'); const i=s.indexOf('home-branch.js'); assert(i>=0,f+' 에 home-branch.js 가 없다');
  const j=s.search(/getItem\('km_branch'\)|getItem\(BRANCH_KEY\)|applyUrlBranch/); assert(j<0||i<j,f+': km_branch 를 읽기 전에 로드돼야 한다');
}
console.log('home-branch OK');
