// 장바구니는 바꾼 품목만 올린다 (2026-12-17 마이애미 "지난번 것으로 바뀌어 나온다")
const fs=require('fs'),path=require('path'); const root=path.join(__dirname,'..');
const D=require(path.join(root,'cart-delta.js')); let fail=0; const ok=(c,m)=>{ if(!c){fail++;console.log('FAIL',m);} };
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
ok(eq(D.delta({a:1,b:2},{a:1,b:3,c:1}),{b:3,c:1}),'changed + added only');
ok(eq(D.delta({a:1,b:2},{a:1}),{b:null}),'removed -> null');
ok(eq(D.delta({a:1},{a:1}),{}),'no change -> empty');
ok(eq(D.delta2({v:{a:1},w:{x:2}},{v:{a:2}}),{'v/a':2,'w/x':null}),'nested delta');
// 시나리오: 클라우드에는 새 주문, 이 기기는 지난주 장바구니를 들고 있다가 + 한 번 누름
let cloud={n1:5,n2:3};                      // 다른 사람이 방금 넣은 주문
const stale={old1:10,old2:4};               // 이 기기에 남아 있던 지난번 것
const trk=D.tracker(stale);
const after=Object.assign({},stale,{old1:11});   // + 한 번
const patch=trk.patch(after);
for(const k in patch){ if(patch[k]===null) delete cloud[k]; else cloud[k]=patch[k]; }
ok(cloud.n1===5&&cloud.n2===3,'new order survives a stale device');
ok(cloud.old2===undefined,'untouched stale item is NOT pushed back');
ok(cloud.old1===11,'only the tapped item is written');
ok(eq(trk.patch(after),{}),'second save with no change writes nothing');
// 쪽들이 통째 덮어쓰기를 더는 하지 않는다
for(const f of ['wismettac.html','hanmi.html','rheebros.html']){ const s=fs.readFileSync(path.join(root,f),'utf8');
  ok(/cart-delta\.js/.test(s),f+' loads cart-delta.js');
  ok(!/set\(ref\(db, path\(b, u\)\), clean\)/.test(s),f+' no whole-cart set');
  ok(/update\(ref\(db, path\(b, u\)\), patch\)/.test(s),f+' pushes a patch');
  ok(/_cartTrk\.reset\(remote\)/.test(s),f+' rebases on remote'); }
{ const s=fs.readFileSync(path.join(root,'cj.html'),'utf8'); ok(/update\(ref\(db, path\(b\)\), patch\)/.test(s)&&/import \{[^}]*\bupdate\b/.test(s),'cj patch + import'); }
{ const s=fs.readFileSync(path.join(root,'namdaemun.html'),'utf8'); ok(/update\(ref\(db, cartPath\(b\)\), patch\)/.test(s)&&/import \{[^}]*\bupdate\b/.test(s)&&!/set\(ref\(db, cartPath\(b\)\), clean\)/.test(s),'namdaemun patch + import'); }
{ const s=fs.readFileSync(path.join(root,'index.html'),'utf8');
  ok(!/set\(ref\(db, branchPath\(branchId, userKey\)\), clean\)/.test(s),'index no whole-cart set');
  ok(/update\(ref\(db, branchPath\(branchId, userKey\)\), patch\)/.test(s),'index pushes a patch');
  ok(/syncBase = encOrders\(next\)/.test(s),'index rebases on remote'); }
console.log(fail?"cart-delta FAILED "+fail:"cart-delta OK"); if(fail) process.exit(1);
// 🛟 안전망
{ const D2=require(path.join(root,'cart-delta.js')); let f2=0; const ok2=(c,m)=>{ if(!c){f2++;console.log('FAIL',m);} };
  global.localStorage={getItem:()=>JSON.stringify({name:'T'})};
  ok2(D2.lost({a:1,b:2,c:3},{a:1,b:1})===2,'lost counts missing + reduced');
  ok2(D2.backupPlan('MIAMI','v1',{a:1,b:2},{a:1,b:2,c:9},false,1000)===null,'nothing lost -> no backup');
  const p=D2.backupPlan('MIAMI','v1',{a:1,b:2,'c.1':3},{},false,2000);
  ok2(p&&p.path==='orders/MIAMI/_shared_history/v1/2000'&&p.value.types===3&&p.value.units===6&&p.value.cart['c%2E1']===3&&p.value.why==='자동백업(바뀜)','backup plan content');
  ok2(D2.backupPlan('MIAMI','v1',{a:1,b:2,c:3},{},false,3000)===null,'throttled within 5 min');
  ok2(D2.backupPlan('MIAMI','v1',{a:1,b:2,c:3},{},false,2000+6*60000)!==null,'allowed again after 5 min');
  for(const f of ['index.html','wismettac.html','hanmi.html','rheebros.html']) ok2(/kmCartBackupPlan\(/.test(fs.readFileSync(path.join(root,f),'utf8')),f+' has the safety backup');
  console.log(f2?'cart-backup FAILED':'cart-backup OK'); if(f2) process.exit(1); }
