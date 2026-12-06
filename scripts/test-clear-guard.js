// 🛡️ 2026-12-04 — 비우기 가드 + 위스메텍 되살리기
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
function grab(src,name){const i=src.indexOf('function '+name+'(');assert(i>=0,name);let d=0,j=src.indexOf('{',i);for(let k=j;k<src.length;k++){if(src[k]==='{')d++;else if(src[k]==='}'){d--;if(!d)return src.slice(i,k+1);}}}
const hub=fs.readFileSync(path.join(root,'hub.js'),'utf8');
const clearDenied=new Function(grab(hub,'normBranch')+grab(hub,'clearDenied')+'return clearDenied;')();
assert.equal(clearDenied({role:'MANAGER',branch:'HOLLYWOOD'},'MIAMI'),true,'다른 지점 매니저는 막는다');
assert.equal(clearDenied({role:'MANAGER',branch:'MIAMI'},'MIAMI'),false);
assert.equal(clearDenied({role:'staff',branch:'Pembroke Pines'},'PEMBROKE_PINES'),false,'표기만 다른 같은 지점');
assert.equal(clearDenied({role:'EXECUTIVE',branch:'HOLLYWOOD'},'MIAMI'),false,'임원은 예외');
assert.equal(clearDenied({role:'owner',branch:''},'MIAMI'),false);
assert.equal(clearDenied({role:'MANAGER'},'MIAMI'),false,'지점 모르면 예전처럼');
assert.equal(clearDenied({role:'MANAGER',branch:'MIAMI'},'ALL'),false);
const wis=fs.readFileSync(path.join(root,'wismettac.html'),'utf8');
const pick=new Function(grab(wis,'kmPickRestore')+'return kmPickRestore;')();
const hist={a:{ts:1,by:'x',cart:{'1':9}},b:{ts:5,by:'HAN',cart:{'10':2,'11__EA':3,'12':1}}};
let r=pick(hist,{'12':4});
assert.equal(r.entry.by,'HAN'); assert.deepEqual(r.add,{'10':2,'11__EA':3}); assert.equal(r.units,5);
assert.equal(pick(hist,{'10':1,'11__EA':1,'12':1}).types,0,'두 번 눌러도 안 불어난다');
assert.equal(pick(null,{}),null);
for(const f of ['index.html','hanmi.html','rheebros.html','namdaemun.html','wismettac.html']){const s=fs.readFileSync(path.join(root,f),'utf8');assert(s.includes('kmClearBlocked('),f);assert(s.includes('hub.js?v=20261206a'),f);}
const roleOk=new Function(grab(hub,'clearRoleOk')+'return clearRoleOk;')(), wordOk=new Function(grab(hub,'clearWordOk')+'return clearWordOk;')();
for(const r of ['MANAGER','ASSISTANT_MANAGER','ASSISTANT MANAGER','SUPERVISOR','OWNER','EXECUTIVE','manager']) assert.equal(roleOk({role:r}),true,r);
for(const r of ['CASHIER','STAFF','DELI','PRODUCE','CASHIER/STOCKER','',undefined]) assert.equal(roleOk({role:r}),false,String(r));
assert.equal(roleOk(null),false);
for(const w of ['비우기',' clear ','Vaciar']) assert.equal(wordOk(w),true,w);
for(const w of ['','y','ok','비우',null]) assert.equal(wordOk(w),false,String(w));
for(const f of ['index.html','hanmi.html','rheebros.html','namdaemun.html','wismettac.html']) assert(fs.readFileSync(path.join(root,f),'utf8').includes('kmClearConfirm(warn, types)'),f);
// 2026-12-06 숫자 입력
assert.equal(wordOk('82',82),true); assert.equal(wordOk(' 82 ',82),true); assert.equal(wordOk('81',82),false);
assert.equal(wordOk('',82),false); assert.equal(wordOk('0',0),false); assert.equal(wordOk('clear',82),true);
assert.equal(roleOk({isManager:true}),true); assert.equal(roleOk({role:'STAFF',isManager:false}),false);
console.log('ok clear-guard');
