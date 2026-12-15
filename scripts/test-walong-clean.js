// 와롱 주문 화면 정리(2026-12-15) 검사: 사진만 오려 낸 상품(clean)은 이름·사진 파일이 있고,
// 보통 칸으로 그려지며, 바코드는 검증 숫자가 맞는 풀바코드이고 와롱 안에서 겹치지 않는다.
const fs = require('fs'), path = require('path'); const root = path.join(__dirname, '..');
const V = new Function(fs.readFileSync(path.join(root, 'products.js'), 'utf8') + ';return VENDORS')();
const P = V.walong.products; let fail = 0; const bad = (m) => { fail++; console.log('FAIL', m); };
const ok = (b) => { if (!/^\d{12,13}$/.test(b)) return false; if (b.length === 12 && /^(880|45|49)/.test(b)) return false;
  const t = b.length === 13 ? b : '0' + b; let s = 0; for (let i = 0; i < 12; i++) s += (+t[i]) * (i % 2 ? 3 : 1); return (10 - s % 10) % 10 === +t[12]; };
const clean = P.filter(p => p.clean);
if (clean.length < 1900) bad('clean items too few: ' + clean.length);
for (const p of clean) {
  if (!p.name) bad('clean without name ' + p.id);
  if (p.catalog) bad('clean but still catalog ' + p.id);
  if (!/^images\/walong_p\//.test(p.image) || !fs.existsSync(path.join(root, p.image))) bad('missing photo ' + p.id);
  if (p.cellImage && !fs.existsSync(path.join(root, p.cellImage))) bad('missing original cell ' + p.id);
}
const seen = {};
for (const p of P) { if (!p.barcode) continue; if (!ok(p.barcode)) bad('invalid barcode ' + p.id + ' ' + p.barcode);
  if (seen[p.barcode] && seen[p.barcode] !== p.id) bad('duplicate barcode ' + p.barcode + ' ' + seen[p.barcode] + ' / ' + p.id); seen[p.barcode] = p.id; }
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
if (!html.includes("(p.catalog || p.category === 'wal-lkk') && !p.clean && !_userImg")) bad('index.html: clean items must render as normal tiles');
if (!html.includes('p.cellImage')) bad('index.html: detail popup should show the original catalog cell');
console.log(fail ? 'walong-clean FAILED ' + fail : 'walong-clean OK ' + clean.length + ' clean / ' + P.length + ', barcodes ' + Object.keys(seen).length);
process.exit(fail ? 1 : 0);
