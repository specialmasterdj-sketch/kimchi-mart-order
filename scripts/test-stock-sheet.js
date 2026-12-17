// 재고파악판(stock-sheet.html) — 주문앱 자료에서 바로 그려 인쇄 (2026-12-17)
const fs=require('fs'),path=require('path'); const root=path.join(__dirname,'..'); let fail=0; const ok=(c,m)=>{ if(!c){fail++;console.log('FAIL',m);} };
const V=new Function(fs.readFileSync(path.join(root,'products.js'),'utf8')+';return VENDORS')();
const sheet=fs.readFileSync(path.join(root,'stock-sheet.html'),'utf8'), idx=fs.readFileSync(path.join(root,'index.html'),'utf8');
for(const k of ['link','eastern_wine']){ ok(V[k]&&V[k].products.length>0,k+' exists');
  for(const p of V[k].products){ ok(p.image&&fs.existsSync(path.join(root,p.image)),k+' photo file '+p.id); } }
ok(/products\.js/.test(sheet)&&/vendor_barcodes\.js/.test(sheet),'sheet reads the order-app data');
ok(/window\.print\(\)/.test(sheet),'sheet has a print button');
ok(/@media print\{[\s\S]*\.bar\{display:none\}/.test(sheet),'toolbar hidden on paper');
ok(/var STOCK_SHEET_VENDORS = \{ link: 'link,eastern_wine', eastern_wine: 'link,eastern_wine' \}/.test(idx),'button only on Link / Eastern Wine');
ok(/stock-sheet\.html\?v=/.test(idx),'index links to the sheet');
ok(/data-l="en"/.test(sheet)&&/localStorage\.setItem\('kimchi_lang'/.test(sheet),'language switch KO/EN/ES');
console.log(fail?'stock-sheet FAILED '+fail:'stock-sheet OK'); process.exit(fail?1:0);
