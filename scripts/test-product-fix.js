// 🔢 2026-12-15 — ✏️ 창에서 벤더 품번·바코드를 직접 고치기
// 사장님: "틀린 번호는 내가 수정할 수 있게 해줘. 틈날 때마다 내가 점검해 고칠 수 있게."
const fs=require('fs'),path=require('path'),assert=require('assert');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'product-images.js'),'utf8');
const window={}; const localStorage={getItem:()=>null};
new Function('window','localStorage','document',src)(window,localStorage,{});
const K=window.kmImg;
assert.equal(K.bcState(''),'empty');
assert.equal(K.bcState('8801043014144'),'ok','EAN-13');
assert.equal(K.bcState('020914818072'),'ok','UPC-A 12자리');
assert.equal(K.bcState('8801043014145'),'bad','검증 숫자 틀림');
assert.equal(K.bcState('880104301414'),'len','마지막 자리가 빠진 옛 코드는 검증 숫자가 우연히 맞아도 통과하지 못한다');
assert.equal(K.bcState('883298626271'),'ok','미국 UPC(88…)는 정상');
assert.equal(K.bcState('12345'),'len');
assert.equal(K.bcState('8801-0430 14144'),'ok','띄어쓰기·줄표는 무시');
const P=[{id:'A1',barcode:'111'},{id:'B.2',barcode:''},{id:'C3'}];
let n=K.applyFixTo(P,{'A1':{barcode:'8801043014144',code:'A1-NEW'},[K.fbKey('B.2')]:{barcode:'020914818072',code:'B.2'}});
assert.equal(n,2);
assert.deepEqual([P[0].barcode,P[0].vcode,P[0].id],['8801043014144','A1-NEW','A1'],'바코드·품번이 얹히고 id(열쇠)는 그대로');
assert.deepEqual([P[1].barcode,P[1].vcode],['020914818072',''],'품번이 id 와 같으면 따로 표시하지 않는다');
assert.equal(P[2].barcode,undefined,'정정 없는 품목은 그대로');
K.applyFixTo(P,{'A1':{barcode:'',code:'A1'}});
assert.equal(P[0].barcode,'','바코드를 비우는 정정도 된다 (틀린 것은 비운다)');
assert.equal(P[1].barcode,'','정정이 지워지면 원래 값으로 돌아온다');
K.applyFixTo(P,null); assert.equal(P[0].barcode,'111','정정을 다 지우면 원래 바코드');
assert(src.includes("PATH + '/' + FIXKEY + '/' + cur.vendor"),'저장 위치는 productImages/_fix/벤더/품번');
// 📷 폰 카메라 스캔 (2026-12-15)
assert.equal(K.bcNorm('0020914818072'),'020914818072','EAN-13 로 읽힌 UPC 는 앞의 0 하나를 뺀 12자리로');
assert.equal(K.bcNorm('8801043014144'),'8801043014144'); assert.equal(K.bcNorm(' 8801-043 014144 '),'8801043014144');
assert(src.includes("if (bcState(d) !== 'ok') return false;"),'검증 숫자가 맞는 값만 받는다');
assert(/function closeModal\(\)\{ stopScan\(\);/.test(src),'창을 닫으면 카메라도 끈다');
for(const f of ['index.html','hanmi.html','namdaemun.html','rheebros.html','wismettac.html']) assert(fs.readFileSync(path.join(root,f),'utf8').includes('product-images.js?v=20261215c'),f);
const idx=fs.readFileSync(path.join(root,'index.html'),'utf8'); assert(idx.includes('#${p.vcode || p.id}')&&idx.includes('pdEsc(p.vcode || p.id)'),'고친 품번을 카드·상세에 보여 준다');
// 벤더 전용 페이지: register 한 목록에도 정정이 얹힌다
assert.equal(typeof K.register,'function');
for(const [f,v] of [['hanmi.html','wang'],['rheebros.html','rhee_full'],['wismettac.html','wismettac']]) assert(fs.readFileSync(path.join(root,f),'utf8').includes("window.kmImg.register('"+v+"', PRODUCTS)"),f);
// 🖼 한미·CJ: 카탈로그 칸 그림 대신 상품 사진만 오려 낸 것을 쓴다 (2026-12-15)
for(const [fn,v] of [['hanmi_products.js','hanmi'],['cj_products.js','cj']]){
  const s=fs.readFileSync(path.join(root,fn),'utf8'); const m=s.match(new RegExp('"image":"images/'+v+'_p/[^"]+"','g'))||[];
  assert(m.length>250,fn+' 깨끗한 사진 수 '+m.length);
  for(const x of m.slice(0,40)) assert(fs.existsSync(path.join(root,x.slice(9,-1))),x);
}
console.log('product-fix OK');
