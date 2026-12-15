// 🔢 2026-12-15 — 벤더 품번 ↔ 바코드 표 (vendor_barcodes.js)
// 사장님: "벤더코드와 바코드 번호를 오더앱에 만들어 저장해 가자. 인보이스가 오면 벤더코드로 바코드를 찾는다."
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const window={}; new Function('window',fs.readFileSync(path.join(root,'vendor_barcodes.js'),'utf8'))(window);
const D=window.KM_VBC,K=window.kmVbc;
const ok=b=>{ if(!/^\d{12,13}$/.test(b)) return false; if(b.length===12&&/^(880|45|49)/.test(b)) return false; const t=b.length===13?b:'0'+b; let s=0; for(let i=0;i<12;i++) s+=(+t[i])*(i%2?3:1); return (10-s%10)%10===+t[12]; };
let n=0,bad=[];
for(const v of Object.keys(D.v)){ const keys=Object.keys(D.v[v]); assert.equal(D.s[v].length,keys.length,v+' 출처 길이'); for(const k of keys){ n++; if(!ok(D.v[v][k])) bad.push(v+':'+k+':'+D.v[v][k]); assert.equal(k,K.norm(k,v),'열쇠는 정규화된 품번 '+v+':'+k); } }
assert.equal(n,D.count); assert(n>15000,'건수 '+n);
assert.deepEqual(bad,[],'풀바코드가 아닌 값이 있으면 안 된다');
assert.equal(K.norm('HK 1027'),'HK1027'); assert.equal(K.norm('01.85202'),'185202'); assert.equal(K.norm('HT237223','haitai'),'237223'); assert.equal(K.norm('WC-1-46366','weichuan'),'146366'); assert.equal(K.norm('00000'),'00000');
assert.equal(K.find('wang','80435'),'031146022823','한미 80435 순라면 — 카탈로그의 자체 코드가 아니라 POS 의 실제 바코드');
assert.equal(K.find('cj','80435'),K.find('wang','80435'),'CJ 페이지는 한미와 같은 표를 본다');
const P=[{id:'80435',barcode:'087703804357',barcodeDisplay:'0 87703 80435 7'},{id:'ZZZ999',barcode:'111'},{id:'80435',barcode:'x',_fixed:1,_bc0:'x'}];
assert.equal(K.applyTo('wang',P),1);
assert.deepEqual([P[0].barcode,P[0].barcodeDisplay],['031146022823','031146022823']);
assert.equal(P[1].barcode,'111','표에 없는 품번은 그대로');
assert.deepEqual([P[2].barcode,P[2]._bc0],['x','031146022823'],'✏️ 로 고친 값이 우선 — 원래 값만 표의 값으로 바뀐다');
assert.equal(K.applyTo('wang',P),0,'두 번 얹지 않는다');
for(const f of ['index.html','hanmi.html','cj.html','rheebros.html','wismettac.html']){ const s=fs.readFileSync(path.join(root,f),'utf8'); assert(s.includes('vendor_barcodes.js?v='),f); assert(/kmVbc\.apply(To|Vendor)\(/.test(s),f+' 에서 얹는다'); }
console.log('vendor-barcodes OK',n);
