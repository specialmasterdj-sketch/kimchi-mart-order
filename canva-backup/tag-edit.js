/* ============================================================
   tag-edit.js — Canva 가격표 "한 장씩" 고치기 (2026-12-14 사장님: "전반적으로 뜯어 고쳐, 쉽게 바꾸고 프린트 되게")
   - 페이지에서 가격표 한 장을 누르면 → 그 가격표만 크게 열림
   - 가격·제목을 적으면 옛 글자 자리를 지우고 같은 크기로 새로 새김 (미리보기 바로)
   - 지점마다 다른 가격 (기본 = 지금 지점, '모든 지점 같게' 체크 시 공용)
   - 저장된 가격표는 '🏷️ 고친 가격표' 에서 언제든 다시 열고 · 골라서 실제 크기로 작게 인쇄
   - 인쇄는 숨긴 iframe 에 사진만 넣고 다 뜬 뒤 인쇄 (앱 창·아이패드에서도 동작)
   저장: price-tag-sessions/tag-edits/{지점|ALL}/{디자인~페이지~x~y} = {d,p,c,pb,tb,tl,pc,price,title,by,at}
   ============================================================ */
(function () {
  const BRS = [['MIAMI', '마이애미'], ['PEMBROKE_PINES', '펨브로크'], ['HOLLYWOOD', '할리우드'],
               ['CORAL_SPRINGS', '코럴'], ['LASOLAS', '라스올라스'], ['WEST_PALM', '웨스트팜']];
  const BR_NAME = Object.assign(Object.fromEntries(BRS), { ALL: '모든 지점' });
  const TE_PATH = 'price-tag-sessions/tag-edits';
  let TBR = localStorage.getItem('kmTagBranch') || localStorage.getItem('km_branch') || 'MIAMI';
  if (!BR_NAME[TBR]) TBR = 'MIAMI';   // ALL = 모든 지점 같게
  let TE = {};                 // TE[지점|ALL][key] = rec
  let TE_AT = 0;
  let PICK = JSON.parse(localStorage.getItem('kmTagPick') || '[]');   // 인쇄할 가격표 key 목록
  const savePick = () => localStorage.setItem('kmTagPick', JSON.stringify(PICK));

  // ---------- 스타일 + 화면 ----------
  const css = document.createElement('style');
  css.textContent = `
  #btnEdit,#btnPrintFlat,#btnSaveFlat,#lockNote,#btnAddOv,#btnClearOv,#btnDoneOv{display:none!important}
  .lb-stage .ov{display:none!important}
  .lb-stage{cursor:pointer}
  .te-tb{display:flex;gap:6px;align-items:center}
  .te-tb select,.te-tb button{font:700 14px system-ui;border-radius:8px;border:0;padding:8px 12px;cursor:pointer}
  .te-tb select{background:#fff;color:#111}
  .te-tb button{background:#1f2937;color:#fff}
  .te-tb button.hot{background:#16a34a}
  #teFab{position:fixed;left:14px;bottom:14px;z-index:900;background:#16a34a;color:#fff;border:0;border-radius:999px;padding:12px 18px;font:800 15px system-ui;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer}
  .te-dlg{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:3000;display:none;align-items:center;justify-content:center;padding:10px}
  .te-dlg.show{display:flex}
  .te-box{background:#fff;border-radius:14px;width:min(560px,100%);max-height:96vh;overflow:auto;padding:14px;font:15px system-ui;color:#111}
  .te-hd{display:flex;align-items:center;gap:8px;margin-bottom:8px}
  .te-hd b{font-size:17px;flex:1}
  .te-hd select{font:700 14px system-ui;padding:6px 8px;border-radius:8px;border:1px solid #cbd5e1}
  .te-x{border:0;background:#e5e7eb;border-radius:8px;font-size:20px;width:36px;height:36px;cursor:pointer}
  .te-prev{background:#f1f5f9;border-radius:10px;padding:6px;text-align:center}
  .te-prev canvas{max-width:100%;max-height:44vh;cursor:crosshair;background:#fff}
  .te-tip{font-size:12px;color:#64748b;margin:4px 0 8px}
  .te-row{display:flex;gap:8px;margin:6px 0}
  .te-row label{flex:1;font-weight:800;font-size:13px;color:#334155}
  .te-row input,.te-row textarea{width:100%;box-sizing:border-box;font:800 20px system-ui;padding:8px 10px;border:2px solid #111;border-radius:10px;margin-top:3px}
  .te-row textarea{font-size:16px;resize:vertical}
  .te-pick{display:flex;gap:6px;margin:6px 0}
  .te-pick button{flex:1;border:1px solid #cbd5e1;background:#fff;border-radius:8px;padding:7px;font:700 13px system-ui;cursor:pointer}
  .te-pick button.on{background:#fef3c7;border-color:#f59e0b}
  .te-all{display:flex;align-items:center;gap:6px;font-weight:700;font-size:14px;margin:6px 0}
  .te-acts{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}
  .te-acts button{border:0;border-radius:10px;padding:12px;font:800 15px system-ui;cursor:pointer;background:#e5e7eb}
  .te-acts .ok{background:#16a34a;color:#fff}
  .te-acts .pr{background:#2563eb;color:#fff}
  .te-note{font-size:12px;color:#b45309;font-weight:700;min-height:16px}
  .te-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px;margin-top:8px}
  .te-card{border:2px solid #e5e7eb;border-radius:10px;padding:6px;cursor:pointer;position:relative;background:#fff}
  .te-card.on{border-color:#16a34a;background:#f0fdf4}
  .te-card img{width:100%;display:block;border-radius:6px;background:#f8fafc;min-height:60px}
  .te-card .nm{font:800 13px system-ui;margin-top:4px}
  .te-card .sub{font-size:11px;color:#64748b}
  .te-card .ck{position:absolute;top:8px;right:8px;width:22px;height:22px;border-radius:6px;background:#fff;border:2px solid #16a34a;font:900 15px/18px system-ui;text-align:center;color:#16a34a}
  .te-card .op{position:absolute;top:8px;left:8px;border:0;border-radius:6px;background:rgba(17,24,39,.8);color:#fff;font:700 11px system-ui;padding:3px 6px;cursor:pointer}
  .te-lhd{display:flex;gap:6px;flex-wrap:wrap;align-items:center}
  .te-lhd button{border:0;border-radius:8px;padding:9px 12px;font:800 14px system-ui;cursor:pointer;background:#e5e7eb}
  .te-lhd .pr{background:#2563eb;color:#fff}
  #teInl{position:absolute;z-index:20;display:none;border:2px solid #8b3dff;border-radius:3px;box-shadow:0 0 0 1px rgba(255,255,255,.8)}
  #teInl.show{display:block}
  #teInl.blank{background:rgba(139,61,255,.18)}
  #teInlBar{position:absolute;left:50%;top:calc(100% + 10px);transform:translateX(-50%);display:flex;gap:4px;background:#fff;border-radius:8px;box-shadow:0 2px 10px rgba(0,0,0,.3);padding:4px;white-space:nowrap}
  #teInlBar button{border:0;background:#f1f5f9;border-radius:6px;padding:7px 10px;font:700 13px system-ui;cursor:pointer;color:#111}
  #teInlBar button:hover{background:#ede9fe}
  #teCtx{position:fixed;z-index:3000;display:none;background:#fff;border-radius:10px;box-shadow:0 6px 24px rgba(0,0,0,.3);padding:6px;min-width:230px}
  #teCtx button{display:block;width:100%;text-align:left;border:0;background:none;padding:9px 12px;font:600 14px system-ui;border-radius:6px;cursor:pointer;color:#111}
  #teCtx button:hover{background:#f1f5f9}
  #teSFab{position:fixed;left:14px;bottom:66px;z-index:900;background:#7c3aed;color:#fff;border:0;border-radius:999px;padding:12px 18px;font:800 15px system-ui;box-shadow:0 4px 14px rgba(0,0,0,.25);cursor:pointer}
  .te-sheet-wrap{background:#e2e8f0;padding:14px;border-radius:10px;max-height:62vh;overflow:auto}
  .te-shbar{display:flex;gap:8px;align-items:center;margin:0 0 8px}
  .te-shbar input{flex:1;font:800 16px system-ui;padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px}
  .te-shbar span{font:600 12px system-ui;color:#16a34a;white-space:nowrap}
  #teShBox{margin:8px 0;background:#f1f5f9;border-radius:10px;padding:8px;max-height:46vh;overflow:auto}
  .te-shlist{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
  .te-shit{background:#fff;border:2px solid #e2e8f0;border-radius:10px;padding:9px}
  .te-shit.on{border-color:#7c3aed}
  .te-shit .nm{font:800 15px system-ui;margin-bottom:3px}
  .te-shit .mt{font:500 12px system-ui;color:#64748b;margin-bottom:7px}
  .te-shit .bt{display:flex;gap:5px;flex-wrap:wrap}
  .te-shit button{border:0;border-radius:7px;padding:7px 9px;font:700 13px system-ui;cursor:pointer;background:#e5e7eb}
  .te-shit button[data-open]{background:#7c3aed;color:#fff}
  .te-pg{position:relative;background:#fff;margin:0 auto 14px;box-shadow:0 2px 10px rgba(0,0,0,.2)}
  .te-pg .it{position:absolute;outline:1px dashed #94a3b8}
  .te-pg .it img{width:100%;height:100%;display:block}
  .te-pg .it .rm{position:absolute;right:-9px;top:-9px;width:22px;height:22px;border-radius:50%;border:0;background:#ef4444;color:#fff;font:700 13px system-ui;cursor:pointer;line-height:22px;padding:0}
  .te-pg .it .dup{position:absolute;right:16px;top:-9px;width:22px;height:22px;border-radius:50%;border:0;background:#7c3aed;color:#fff;font:700 14px system-ui;cursor:pointer;line-height:22px;padding:0}
  #teHov{position:absolute;z-index:19;display:none;border:2px solid #8b3dff;border-radius:4px;pointer-events:none;background:rgba(139,61,255,.07)}
  #teHov::after{content:attr(data-l);position:absolute;left:-2px;top:-22px;background:#8b3dff;color:#fff;font:800 12px system-ui;padding:2px 7px;border-radius:5px 5px 5px 0;white-space:nowrap}
  .lb-stage.te-text{cursor:text}
  #tePhm{position:fixed;z-index:4000;display:none;transform:translate(-50%,-50%);gap:6px;background:#fff;padding:6px;border-radius:10px;box-shadow:0 4px 16px rgba(0,0,0,.35)}
  #tePhm.show{display:flex}
  #tePhm button{border:0;border-radius:8px;padding:9px 12px;font:800 14px system-ui;cursor:pointer;background:#8b3dff;color:#fff}
  #tePhm button[data-a=undo]{background:#e5e7eb;color:#111}
  #teInlIn{position:absolute;inset:0;box-sizing:border-box;margin:0;padding:0 2px;background:transparent;color:transparent;caret-color:#8b3dff;font-weight:800;font-family:Arial,Helvetica,sans-serif;text-align:center;outline:none;white-space:pre-wrap;word-break:normal;overflow-wrap:break-word;line-height:1.08;display:flex;flex-direction:column;justify-content:center;cursor:text;-webkit-user-select:text;user-select:text}
  #teInl.txt #teInlIn{background:#fff;color:#111}
  #teInlIn::selection,#teInlIn *::selection{background:rgba(139,61,255,.3)}
  #teInl .te-read{position:absolute;left:0;bottom:calc(100% + 4px);background:#8b3dff;color:#fff;font:700 12px system-ui;padding:2px 8px;border-radius:6px;white-space:nowrap}
  #teInl #teInlUndo{position:absolute;right:-14px;top:-14px;width:26px;height:26px;border:0;border-radius:50%;background:#fff;color:#444;font:700 15px system-ui;box-shadow:0 1px 5px rgba(0,0,0,.35);cursor:pointer;padding:0;line-height:26px}
  .tbadge{position:absolute;left:4px;bottom:22px;background:#16a34a;color:#fff;font:800 11px system-ui;border-radius:6px;padding:2px 5px;z-index:2}
  `;
  document.head.appendChild(css);

  const brOpts = (sel) => BRS.map(([k, n]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${n}</option>`).join('');

  // 라이트박스 툴바: 지점 + 이 페이지 인쇄 + 고친 가격표
  const tb = document.querySelector('#lb .toolbar');
  const tbx = document.createElement('div');
  tbx.className = 'te-tb';
  tbx.innerHTML = `<select id="teTbBr" title="지점">${brOpts(TBR)}<option value="ALL"${TBR === 'ALL' ? ' selected' : ''}>모든 지점 같게</option></select>
    <button onclick="tePrintPage()">🖨️ 이 페이지 인쇄</button>
    <button class="hot" onclick="teOpenList()">🏷️ 고친 가격표 <span class="teN">0</span></button>`;
  tb.appendChild(tbx);
  const hint = document.getElementById('lbHint');
  if (hint) hint.textContent = '👉 가격이나 제목 글자를 누르고 새로 적으면 끝 — 자동 저장';

  const fab = document.createElement('button');
  fab.id = 'teFab';
  fab.innerHTML = '🏷️ 고친 가격표 <span class="teN">0</span>';
  fab.onclick = () => teOpenList();
  document.body.appendChild(fab);

  const dlg = document.createElement('div');
  dlg.className = 'te-dlg'; dlg.id = 'teDlg';
  dlg.innerHTML = `<div class="te-box">
    <div class="te-hd"><b>🏷️ 가격표 고치기</b><select id="teBr">${brOpts(TBR)}</select><button class="te-x" onclick="teClose()">×</button></div>
    <div class="te-prev"><canvas id="teCv"></canvas></div>
    <div class="te-tip">고칠 자리가 틀리면 아래 버튼을 고르고 사진에서 그 글자를 누르세요</div>
    <div class="te-pick"><button data-m="price" class="on">💲 가격 자리 지정</button><button data-m="title">🔤 제목 자리 지정</button></div>
    <div class="te-row"><label>새 가격<input id="tePrice" inputmode="decimal" autocomplete="off" placeholder="예: 5.99 · 2/$5"></label></div>
    <div class="te-row"><label>새 제목 (바꿀 때만 · 줄바꿈 가능)<textarea id="teTitle" rows="2" placeholder="비워두면 원래 제목 그대로"></textarea></label></div>
    <label class="te-all"><input type="checkbox" id="teAll"> 모든 지점 같은 가격으로</label>
    <div class="te-note" id="teNote"></div>
    <div class="te-acts">
      <button onclick="teReset()">↩️ 원래대로</button>
      <button onclick="teAddPick()">🧺 인쇄할 것에 담기</button>
      <button class="pr" onclick="tePrintOne()">🖨️ 이 가격표 인쇄</button>
      <button class="ok" onclick="teSave()">✅ 저장</button>
    </div></div>`;
  document.body.appendChild(dlg);

  const ldlg = document.createElement('div');
  ldlg.className = 'te-dlg'; ldlg.id = 'teLDlg';
  ldlg.innerHTML = `<div class="te-box" style="width:min(900px,100%)">
    <div class="te-hd"><b>🏷️ 고친 가격표</b><select id="teLBr">${brOpts(TBR)}</select><button class="te-x" onclick="document.getElementById('teLDlg').classList.remove('show')">×</button></div>
    <div class="te-lhd"><button onclick="tePickAll(true)">✔ 모두 고르기</button><button onclick="tePickAll(false)">✕ 모두 빼기</button>
      <button class="pr" onclick="tePrintPicked()">🖨️ 고른 것 인쇄 (<span id="tePN">0</span>장, 실제 크기)</button>
      <button style="background:#7c3aed;color:#fff" onclick="tePickToSheet()">📋 고른 것 → 인쇄 페이지에 담기</button></div>
    <div class="te-tip">카드를 눌러 고르기 · '열기' 로 다시 고치기 · 인쇄는 원래 가격표 크기 그대로 종이에 빽빽하게</div>
    <div class="te-list" id="teList"></div></div>`;
  document.body.appendChild(ldlg);
  [dlg, ldlg].forEach(d => {
    d.addEventListener('keydown', e => e.stopPropagation());
    d.addEventListener('click', e => { if (e.target === d) d.classList.remove('show'); });
  });

  // ---------- 페이지 사진 픽셀 ----------
  const PD = new Map();
  async function pageData(id, page) {
    const k = id + ':' + page;
    if (PD.has(k)) return PD.get(k);
    const num = String(page).padStart(3, '0');
    const im = await loadImg(`designs/${id}/p${num}.webp`);
    const W = im.naturalWidth, H = im.naturalHeight;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(im, 0, 0);
    const data = g.getImageData(0, 0, W, H).data;
    const ink = new Uint8Array(W * H), mid = new Uint8Array(W * H);
    for (let i = 0, j = 0; i < data.length; i += 4, j++) {
      const r = data[i], gg = data[i + 1], b = data[i + 2];
      const lum = 0.299 * r + 0.587 * gg + 0.114 * b;
      ink[j] = (lum < 120 || (r > 150 && gg < 90 && b < 90)) ? 1 : 0;
      if (!ink[j] && lum < 200) mid[j] = 1;   // 사진의 중간색 (글자 아님)
    }
    const P = { im, W, H, data, ink, mid, dpi: W < H ? W / 8.5 : W / 11 };
    PD.set(k, P);
    if (PD.size > 4) PD.delete(PD.keys().next().value);
    return P;
  }

  // ---------- 점선 칸 찾기 ----------
  function gridLines(P) {
    if (P.grid) return P.grid;
    const { W, H, ink } = P;
    const col = new Int32Array(W), row = new Int32Array(H);
    for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) if (ink[o + x]) { col[x]++; row[y]++; } }
    // 점선 = 같은 길이 점이 고르게 반복 (점 길이 들쭉날쭉 정도 cv 가 작음). 사진 가장자리는 cv 가 큼
    const cvOf = (get, len) => {
      const runs = []; let cur = 0;
      for (let i = 0; i < len; i++) { if (get(i)) cur++; else if (cur) { runs.push(cur); cur = 0; } }
      if (cur) runs.push(cur);
      if (runs.length < 12) return 9;
      const m = runs.reduce((a, b) => a + b, 0) / runs.length;
      return Math.sqrt(runs.reduce((a, b) => a + (b - m) ** 2, 0) / runs.length) / m;
    };
    const pick = (sum, n, len, lineGet) => {
      const out = []; const D = Math.max(6, Math.round(n * 0.006));
      for (let i = 0; i < n; i++) {
        const nb = Math.max(i - D >= 0 ? sum[i - D] : 0, i + D < n ? sum[i + D] : 0);
        if (sum[i] >= len * 0.22 && sum[i] - nb >= len * 0.15) {
          if (out.length && i - out[out.length - 1][1] <= 4) out[out.length - 1][1] = i; else out.push([i, i]);
        }
      }
      const lines = [];
      for (const [a, b] of out) {
        let best = -1, bcv = 9;
        for (let i = Math.max(0, a - 8); i <= Math.min(n - 1, b + 8); i++) {
          if (sum[i] < len * 0.3) continue;
          const cv = cvOf(lineGet(i), len);
          if (cv < bcv) { bcv = cv; best = i; }
        }
        let solid = -1;   // 꽉 찬 실선 (큰 간판 두 장 나누는 줄)
        for (let i = Math.max(0, a - 3); i <= Math.min(n - 1, b + 3); i++) if (sum[i] >= len * 0.75 && (solid < 0 || sum[i] > sum[solid])) solid = i;
        if (best >= 0 && bcv < 0.45) lines.push(best); else if (solid >= 0) lines.push(solid);
      }
      return lines;
    };
    const xs = pick(col, W, H, x => y => ink[y * W + x]), ys = pick(row, H, W, y => x => ink[y * W + x]);
    // 얇은 색 테두리 실선 (분홍·보라 등 큰 간판 테두리) — 연한 색도 줄로 인정
    const { data } = P;
    const cN = new Int32Array(W), rN = new Int32Array(H);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      if (0.299 * r + 0.587 * g + 0.114 * b < 238 || Math.max(r, g, b) - Math.min(r, g, b) > 40) { cN[x]++; rN[y]++; }
    }
    const thin = (sum, n, len, have) => {
      const D = Math.max(8, Math.round(n * 0.008));
      for (let i = D; i < n - D; i++) {
        if (sum[i] < len * 0.6 || Math.max(sum[i - D], sum[i + D]) > len * 0.3) continue;
        if (sum[i] < sum[i - 1] || sum[i] < sum[i + 1]) continue;
        if (!have.some(v => Math.abs(v - i) < D * 2)) have.push(i);
      }
      return have.sort((a, b) => a - b);
    };
    P.grid = { xs: thin(cN, W, H, xs), ys: thin(rN, H, W, ys) };
    return P.grid;
  }
  function cellAt(P, px, py) {
    const { xs, ys } = gridLines(P);
    const X = [0, ...xs, P.W], Y = [0, ...ys, P.H];
    let x0 = 0, x1 = P.W, y0 = 0, y1 = P.H;
    for (const x of X) { if (x <= px) x0 = Math.max(x0, x); else { x1 = x; break; } }
    for (const y of Y) { if (y <= py) y0 = Math.max(y0, y); else { y1 = y; break; } }
    if (x1 - x0 < P.W * 0.12) { x0 = 0; x1 = P.W; }
    if (y1 - y0 < P.H * 0.06) { y0 = 0; y1 = P.H; }
    return [x0, y0, x1 - x0, y1 - y0];
  }


  // 글자 줄 넓히기 (갤러리 growBox 와 같은 방식 — 큰 간판의 큰 글씨까지 되도록 칸 크기 기준)
  function grow(P, sx, sy, cell) {
    const { W, H, ink, mid } = P;
    const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? ink[y * W + x] : 0;
    const md = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? mid[y * W + x] : 0;
    const maxW = Math.round(cell ? cell[2] : W * 0.45), maxH = Math.round(cell ? cell[3] * 0.6 : W * 0.14);
    const colInk = (x0, x1, y) => { let m = 0; for (let x = x0; x <= x1; x++) m += md(x, y); if (m > (x1 - x0 + 1) * 0.3) return false; for (let x = x0; x <= x1; x++) if (at(x, y)) return true; return false; };
    const rowInk = (y0, y1, x) => { let m = 0; for (let y = y0; y <= y1; y++) m += md(x, y); if (m > (y1 - y0 + 1) * 0.3) return false; for (let y = y0; y <= y1; y++) if (at(x, y)) return true; return false; };
    let L = sx - 2, Rr = sx + 2, T = sy, B = sy;
    for (let it = 0; it < 4; it++) {
      let gap = 0; T = sy; for (let y = sy - 1; y > sy - maxH && y >= 0; y--) { if (colInk(L, Rr, y)) { T = y; gap = 0; } else if (++gap > 2) break; }
      gap = 0; B = sy; for (let y = sy + 1; y < sy + maxH && y < H; y++) { if (colInk(L, Rr, y)) { B = y; gap = 0; } else if (++gap > 2) break; }
      const h = B - T + 1, gapMax = Math.max(4, Math.round(Math.min(h * 0.3, cell ? cell[2] * 0.035 : 1e9)));
      const isBorder = (x, g) => { if (g < h * 0.12) return false; let n = 0; for (let y = T; y <= B; y++) n += at(x, y); return n >= (B - T + 1) * 0.75 && !rowInk(T, B, x + (x < sx ? -3 : 3)); };
      gap = 0; let nL = sx; for (let x = sx - 1; x > sx - maxW && x >= 0; x--) { if (rowInk(T, B, x)) { if (isBorder(x, gap)) break; nL = x; gap = 0; } else if (++gap > gapMax) break; }
      gap = 0; let nR = sx; for (let x = sx + 1; x < sx + maxW && x < W; x++) { if (rowInk(T, B, x)) { if (isBorder(x, gap)) break; nR = x; gap = 0; } else if (++gap > gapMax) break; }
      if (nL === L && nR === Rr) break;
      L = nL; Rr = nR;
    }
    return { x: L, y: T, w: Rr - L + 1, h: B - T + 1 };
  }

  // 상자 양옆의 사진 조각 잘라내기 (중간색이 많거나 글자 없는 세로줄)
  function trim(P, r) {
    const bad = x => { let m = 0, k = 0; for (let y = r.y; y < r.y + r.h; y++) { const j = y * P.W + x; m += P.mid[j]; k += P.ink[j]; } return m > r.h * 0.12 || k === 0; };
    let L = r.x, R = r.x + r.w - 1;
    while (L < R && bad(L)) L++;
    while (R > L && bad(R)) R--;
    return { x: L, y: r.y, w: R - L + 1, h: r.h };
  }
  // ---------- 칸 안의 글자 줄 찾기 → 가격(가장 큰 줄) · 제목(그 위 줄들) ----------
  function textLike(P, r) {
    const { W, data, ink } = P;
    let n = 0, wh = 0, other = 0, green = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const j = y * W + x, i = j * 4;
      const R = data[i], G = data[i + 1], B = data[i + 2];
      if (G > 110 && R < 110 && B < 110) green++;
      if (ink[j]) { n++; continue; }
      if (0.299 * R + 0.587 * G + 0.114 * B > 205) wh++; else other++;
    }
    const t = r.w * r.h;
    return n / t > 0.05 && n / t < 0.8 && other / t < 0.14 && green / t < 0.01;
  }
  function detect(P, cell) {
    const [cx, cy, cw, ch] = cell;
    const ins = Math.round(Math.min(cw, ch) * 0.03);
    const X0 = cx + ins, X1 = cx + cw - ins, Y0 = cy + ins, Y1 = cy + ch - ins;
    const step = Math.max(3, Math.round(ch / 70));
    const boxes = [], rej = [];
    const inside = (L, x, y) => L.some(b => x >= b.x - 1 && x <= b.x + b.w + 1 && y >= b.y - 1 && y <= b.y + b.h + 1);
    for (let y = Y0; y < Y1; y += step) for (let x = X0; x < X1; x += step) {
      if (!P.ink[y * P.W + x] || inside(boxes, x, y) || inside(rej, x, y)) continue;
      const g = trim(P, grow(P, x, y, cell));
      if (!g) continue;
      const r = { x: Math.max(X0, g.x), y: Math.max(Y0, g.y) };
      r.w = Math.min(X1, g.x + g.w) - r.x; r.h = Math.min(Y1, g.y + g.h) - r.y;
      if (r.w < 3 || r.h < 3) { rej.push(g); continue; }
      const logo = r.y + r.h < cy + ch * 0.25 && r.x + r.w < cx + cw * 0.5;
      const colored = rr => { let m = 0, t = 0; for (let yy = rr.y; yy < rr.y + rr.h; yy += 2) for (let xx = rr.x; xx < rr.x + rr.w; xx += 2) { const q = (yy * P.W + xx) * 4; t++;
        if (!P.ink[yy * P.W + xx] && Math.max(P.data[q], P.data[q + 1], P.data[q + 2]) - Math.min(P.data[q], P.data[q + 1], P.data[q + 2]) > 45) m++; } return t ? m / t : 0; };
      if (r.h > ch * 0.42 && r.w <= cw * 0.92) {
        // 사진이 같이 붙었으면 누른 점 둘레의 사진 색 없는 세로줄만 남김
        const colC = xx => { let m = 0; for (let yy = r.y; yy < r.y + r.h; yy += 2) { const q = (yy * P.W + xx) * 4;
          if (!P.ink[yy * P.W + xx] && Math.max(P.data[q], P.data[q + 1], P.data[q + 2]) - Math.min(P.data[q], P.data[q + 1], P.data[q + 2]) > 45) m++; } return m > r.h * 0.02; };
        if (colored(r) >= 0.03 && !colC(x)) {
          let a0 = x, a1 = x; while (a0 > r.x && !colC(a0 - 1)) a0--; while (a1 < r.x + r.w - 1 && !colC(a1 + 1)) a1++;
          r.x = a0; r.w = a1 - a0 + 1;
        }
      }
      if (r.h > ch * 0.42 && r.w <= cw * 0.92 && r.w >= ch * 0.03 && colored(r) < 0.03) {   // 줄 간격이 거의 없어 여러 줄이 붙은 글자 → 빈 가로줄에서 나눠 각각 봄
        const segs = []; let s0 = -1;
        for (let yy = r.y; yy <= r.y + r.h; yy++) {
          let n = 0; if (yy < r.y + r.h) for (let xx = r.x; xx < r.x + r.w; xx++) n += P.ink[yy * P.W + xx];
          if (n && s0 < 0) s0 = yy; else if (!n && s0 >= 0) { segs.push([s0, yy - 1]); s0 = -1; }
        }
        let got = 0;
        for (const [a0, a1] of segs) {
          const sh = a1 - a0 + 1; if (sh < ch * 0.03 || sh > ch * 0.3) continue;
          let L = 1e9, R = -1;
          for (let yy = a0; yy <= a1; yy++) for (let xx = r.x; xx < r.x + r.w; xx++) if (P.ink[yy * P.W + xx]) { if (xx < L) L = xx; if (xx > R) R = xx; }
          const sb = { x: L, y: a0, w: R - L + 1, h: sh };
          const hit = boxes.some(o => sb.x < o.x + o.w && o.x < sb.x + sb.w && sb.y < o.y + o.h && o.y < sb.y + sb.h);   // 이미 찾은 글자와 겹치면 버림
          if (!hit && sb.w >= sb.h * 0.45 && colored(sb) < 0.03 && textLike(P, sb)) { boxes.push(sb); got++; }
        }
        if (got) continue;
      }
      if (r.h > ch * 0.42 || r.w > cw * 0.92) { rej.push({ x: x - step * 2, y: y - step * 2, w: step * 4, h: step * 4 }); continue; }   // 사진 덩어리 — 그 점만 건너뜀
      if (logo || r.h < ch * 0.03 || r.w < r.h * 0.45 || !textLike(P, r)) { rej.push(r.w > cw * 0.5 || r.h > ch * 0.2 ? { x: x - step * 2, y: y - step * 2, w: step * 4, h: step * 4 } : r); continue; }
      boxes.push(r);
    }
    // 사진 속 글자(상품 포장 로고 등) 빼기: 둘레에 사진색이 많으면 가격표 글자가 아님
    const ringMid = r => {
      const pd = Math.max(4, Math.round(r.h * 0.3));
      const xa = Math.max(cx, r.x - pd), xb = Math.min(cx + cw, r.x + r.w + pd), ya = Math.max(cy, r.y - pd), yb2 = Math.min(cy + ch, r.y + r.h + pd);
      let m = 0, t = 0;
      for (let y = ya; y < yb2; y += 2) for (let x = xa; x < xb; x += 2) {
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) continue;
        t++; if (P.mid[y * P.W + x]) m++;
      }
      return t ? m / t : 0;
    };
    const seen = new Set();
    for (let i = boxes.length - 1; i >= 0; i--) {
      const b = boxes[i], k = b.x + ',' + b.y + ',' + b.w + ',' + b.h;
      if (seen.has(k) || ringMid(b) > 0.12) boxes.splice(i, 1); else seen.add(k);
    }
    window.__teDbg = { boxes, rej: rej.slice(0, 80) };
    if (!boxes.length) return {};
    const low = boxes.filter(b => b.y + b.h / 2 > cy + ch * 0.5);   // 가격은 거의 항상 칸 아래쪽
    let cand = low.length ? low : boxes;
    // 글자들이 모인 세로 줄에서 멀리 떨어진 덩어리(어두운 상품 사진 등)는 가격 후보에서 뺌
    const mids = boxes.map(b => b.x + b.w / 2).sort((a, b) => a - b), mx = mids[mids.length >> 1];
    const inCol = cand.filter(b => Math.abs(b.x + b.w / 2 - mx) < cw * 0.32);
    if (inCol.length) cand = inCol;
    const pb = cand.reduce((a, b) => (b.h > a.h * 1.05 || (b.h >= a.h * 0.95 && b.y > a.y)) ? b : a);
    // 제목 줄 = 가격 위, 가격과 같은 세로 줄(왼쪽으로 사진 쪽까지 넘어가지 않게)
    const lo = pb.x - pb.w * 0.3, hi = pb.x + pb.w * 1.3;
    let tl = boxes.filter(b => b !== pb && b.y + b.h <= pb.y + pb.h * 0.3 && b.x >= pb.x - pb.w * 0.4 && b.x + b.w / 2 >= lo && b.x + b.w / 2 <= hi);
    if (!tl.length) tl = boxes.filter(b => b !== pb && b.y + b.h <= pb.y + pb.h * 0.3 && b.x + b.w / 2 >= pb.x - pb.w * 0.9 && b.x + b.w / 2 <= pb.x + pb.w * 1.9);
    const out = { pb: [pb.x, pb.y, pb.w, pb.h], pc: inkColor(P, pb), sup: ch >= P.H * 0.3 ? 1 : 0 };
    if (tl.length) {
      const x = Math.min(...tl.map(b => b.x)), y = Math.min(...tl.map(b => b.y));
      const x2 = Math.max(...tl.map(b => b.x + b.w)), y2 = Math.max(...tl.map(b => b.y + b.h));
      const hs = tl.map(b => b.h).sort((a, b) => a - b);
      // 제목 = 첫 줄부터 가격 바로 위까지 그 글자 칸 전체 (작은 줄·용량 줄도 빠짐없이)
      const yb = pb.y - Math.max(4, Math.round(pb.h * 0.12));
      let bx0 = x, bx1 = x2, by1 = y2;
      const xa = Math.max(X0, x - Math.round(cw * 0.03)), xb = Math.min(X1, x2 + Math.round(cw * 0.03));
      const clean = j => !P.mid[j - 3] && !P.mid[j + 3] && !P.mid[j - 3 * P.W] && !P.mid[j + 3 * P.W];
      for (let yy = y2; yy < yb; yy++) {
        let md = 0; for (let xx = xa; xx < xb; xx++) md += P.mid[yy * P.W + xx];
        if (md > (xb - xa) * 0.05) break;   // 사진 만나면 제목 칸 끝 (큰 간판: 제목 밑에 사진)
        for (let xx = xa; xx < xb; xx++) {
          const j = yy * P.W + xx;
          if (P.ink[j] && clean(j)) { if (yy > by1) by1 = yy; if (xx < bx0) bx0 = xx; if (xx > bx1) bx1 = xx; }
        }
      }
      // 같은 줄에서 빠진 앞·뒤 단어까지 (단어 사이 띄어쓰기 정도 틈만 건너뜀)
      const tlh = hs[hs.length >> 1], gmax = Math.max(4, Math.round(tlh * 0.8));
      const colMid = xx => { let m = 0; for (let yy = y; yy <= by1; yy++) { const j = yy * P.W + xx, q = j * 4; if (P.ink[j]) continue;   // 사진·로고 색 (글자 가장자리 회색은 제외)
        const r = P.data[q], g = P.data[q + 1], bl = P.data[q + 2]; if (Math.max(r, g, bl) - Math.min(r, g, bl) > 45) m++; } return m > (by1 - y + 1) * 0.1; };
      const colHas = xx => { for (let yy = y; yy <= by1; yy++) if (P.ink[yy * P.W + xx]) return true; return false; };
      for (let xx = bx0 - 1, gap = 0; xx > X0; xx--) { if (colMid(xx)) break; if (colHas(xx)) { bx0 = xx; gap = 0; } else if (++gap > gmax) break; }
      for (let xx = bx1 + 1, gap = 0; xx < X1; xx++) { if (colMid(xx)) break; if (colHas(xx)) { bx1 = xx; gap = 0; } else if (++gap > gmax) break; }
      out.tb = [bx0, y, bx1 - bx0 + 1, by1 - y + 1]; out.tl = tlh;
    }
    return out;
  }
  function inkColor(P, r) {
    let red = 0, n = 0;
    for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) {
      const j = y * P.W + x; if (!P.ink[j]) continue; n++;
      const i = j * 4; if (P.data[i] > 150 && P.data[i + 1] < 100 && P.data[i + 2] < 100) red++;
    }
    return n && red / n > 0.4 ? '#d71920' : '#111111';
  }

  // ---------- 새 글자 새기기 ----------
  const FONT = (w, fs) => `${w} ${Math.max(6, fs).toFixed(1)}px Arial, Helvetica, sans-serif`;
  function wrap(g, text, fs, maxW) {
    g.font = FONT(800, fs);
    const lines = [];
    for (const para of String(text).split(/\n/)) {
      const words = para.trim().split(/\s+/).filter(Boolean);
      let cur = '';
      for (const w of words) {
        const t = cur ? cur + ' ' + w : w;
        if (g.measureText(t).width <= maxW || !cur) cur = t; else { lines.push(cur); cur = w; }
      }
      if (cur) lines.push(cur);
    }
    return lines;
  }
  function paintRec(g, rec) {
    const ph = rec.img && rec.ib && PIMG.get(photoKey(rec));
    if (ph) { const [x, y, w, h] = rec.ib; g.fillStyle = '#fff'; g.fillRect(x, y, w, h); g.drawImage(ph, x, y, w, h); }
    const [cx, cy, cw, ch] = rec.c;
    const ins = Math.round(Math.min(cw, ch) * 0.03);
    const colL = cx + ins, colR = cx + cw - ins;
    const span = (ctr, w) => { const half = Math.min(ctr - colL, colR - ctr); return Math.max(w, half * 2); };
    if (rec.title && rec.tb) {
      const [x, y, w, h] = rec.tb;
      const ctr = x + w / 2, maxW = span(ctr, w);
      let fs = (rec.tl || h) / 0.74, lines;
      for (let i = 0; i < 40; i++) {
        lines = wrap(g, rec.title, fs, maxW);
        const widest = Math.max(...lines.map(l => g.measureText(l).width));
        if (lines.length * fs * 1.08 <= h * 1.05 + fs * 0.2 && widest <= maxW) break;
        fs *= 0.93;
      }
      g.font = FONT(800, fs);
      const widest = Math.max(w, ...lines.map(l => g.measureText(l).width));
      const pad = Math.round(fs * 0.12);
      g.fillStyle = '#fff';
      g.fillRect(Math.max(colL, ctr - widest / 2 - pad), y - pad, Math.min(colR - colL, widest + pad * 2), h + pad * 2);
      g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
      const lh = fs * 1.08, top = y + h / 2 - (lines.length * lh) / 2;
      lines.forEach((l, i) => g.fillText(l, ctr, top + lh * (i + 0.5)));
    }
    if (rec.price && rec.pb) {
      const [x, y, w, h] = rec.pb;
      const ctr = x + w / 2, maxW = Math.min(span(ctr, w), w * 1.12);   // 원래 가격 크기 안에 자동으로 맞춤
      const m = rec.sup && /^(\$?\d+)\.(\d\d)$/.exec(rec.price);   // 큰 간판: $11⁹⁹ 처럼 센트 작게 위로
      let fs = h / 0.72;
      const meas = f => { g.font = FONT(800, f); if (!m) return g.measureText(rec.price).width;
        const a = g.measureText(m[1]).width; g.font = FONT(800, f * 0.55); return a + g.measureText(m[2]).width + f * 0.04; };
      let tw = meas(fs);
      if (tw > maxW) { fs *= maxW / tw; tw = meas(fs); }
      const pad = Math.round(h * 0.14);
      const bw = Math.min(colR - colL, Math.max(w + pad * 0.6, tw + pad * 2));
      g.fillStyle = '#fff';
      g.fillRect(Math.max(colL, ctr - bw / 2), y - pad, bw, h + pad * 2);
      g.fillStyle = rec.pc || '#111';
      if (!m) { g.font = FONT(800, fs); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(rec.price, ctr, y + h / 2 + fs * 0.03); }
      else {
        const x0 = ctr - tw / 2; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.font = FONT(800, fs); const base = y + h; g.fillText(m[1], x0, base);
        const a = g.measureText(m[1]).width; g.font = FONT(800, fs * 0.55); g.fillText(m[2], x0 + a + fs * 0.04, base - fs * 0.72 + fs * 0.55 * 0.72);
      }
    }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }

  // ---------- 바꾼 상품 사진 (가격표 목록과 따로 저장: tag-photos/{지점|ALL}/{key} = 작은 jpg) ----------
  const PH_PATH = 'price-tag-sessions/tag-photos';
  const PIMG = new Map();   // photoKey → 다 뜬 Image
  const photoKey = rec => (rec.imgBr || rec._br || TBR) + '/' + (rec.key || keyOf(rec.d, rec.p, rec.c)) + '@' + rec.img;
  async function ensurePhotos(recs) {
    await Promise.all(recs.filter(r => r.img && r.ib && !PIMG.has(photoKey(r))).map(async r => {
      try {
        const k = r.key || keyOf(r.d, r.p, r.c);
        const res = await fetch(`${FB_DB}/${PH_PATH}/${r.imgBr || r._br || TBR}/${encodeURIComponent(k)}.json`, { cache: 'no-store' });
        const v = res.ok ? await res.json() : null;
        if (v && v.at === r.img && v.src) PIMG.set(photoKey(r), await loadImg(v.src));
      } catch (e) {}
    }));
  }
  // 고른 사진 → 사진 자리 크기에 딱 맞게(비율 유지, 흰 배경) 작은 jpg
  function fitPhoto(im, w, h) {
    const sc = Math.min(1, 900 / Math.max(w, h)), W = Math.round(w * sc), H = Math.round(h * sc);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
    const r = Math.min(W / im.naturalWidth, H / im.naturalHeight), dw = im.naturalWidth * r, dh = im.naturalHeight * r;
    g.imageSmoothingQuality = 'high'; g.drawImage(im, (W - dw) / 2, (H - dh) / 2, dw, dh);
    let q = 0.85, src = c.toDataURL('image/jpeg', q);
    while (src.length > 150000 && q > 0.45) { q -= 0.1; src = c.toDataURL('image/jpeg', q); }
    return src;
  }

  // ---------- 김치 로고 절반 크기 (사장님 12/15) ----------
  // 칸 왼쪽 위의 색 있는 로고 글자 띠를 찾아 지우고, 같은 왼쪽 위 자리에 절반 크기로 다시 그림 (가운데 큰 간판 로고는 건드리지 않음)
  const LOGO_SCALE = 0.5;
  const satOf = (d, q) => Math.max(d[q], d[q + 1], d[q + 2]) - Math.min(d[q], d[q + 1], d[q + 2]);
  // 페이지 전체에서 김치 로고 찾기: 초록 글자 띠 + 오른쪽 끝 빨간 고추, 가로로 긴 모양
  function findLogos(P) {
    if (P.logoList) return P.logoList;
    const { W, H, data: d } = P, S = 2, gw = Math.floor(W / S), gh = Math.floor(H / S);
    const m = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) { const q = ((j * S) * W + i * S) * 4; if (satOf(d, q) > 70) m[j * gw + i] = 1; }
    const gap = Math.round(W * 0.012 / S);   // 글자 사이 틈 메우기
    const md = new Uint8Array(m);
    for (let j = 0; j < gh; j++) { let last = -1e9; for (let i = 0; i < gw; i++) if (m[j * gw + i]) { if (i - last > 1 && i - last <= gap) for (let k = last + 1; k < i; k++) md[j * gw + k] = 1; last = i; } }
    const seen = new Uint8Array(gw * gh), out = [];
    for (let s0 = 0; s0 < gw * gh; s0++) {
      if (!md[s0] || seen[s0]) continue;
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1; const st = [s0]; seen[s0] = 1;
      while (st.length) {
        const v = st.pop(), i = v % gw, j = (v / gw) | 0;
        if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= gw || jj >= gh) continue;
          const w = jj * gw + ii; if (md[w] && !seen[w]) { seen[w] = 1; st.push(w); }
        }
      }
      const bx = x0 * S, by = y0 * S, bw = (x1 - x0 + 1) * S, bh = (y1 - y0 + 1) * S;
      if (bh < H * 0.018 || bh > H * 0.06 || bw < bh * 2.3 || bw > bh * 4.3) continue;
      let sat = 0, green = 0, redR = 0;
      for (let y = by; y < by + bh; y += 2) for (let x = bx; x < bx + bw; x += 2) {
        const q = (y * W + x) * 4; if (satOf(d, q) <= 70) continue; sat++;
        const r = d[q], g = d[q + 1], b = d[q + 2];
        if (g > r && g > b) green++; else if (r > g + 60 && r > b + 60 && x > bx + bw * 0.78) redR++;
      }
      const pd = Math.round(bh * 0.15);   // 고추 끝·글자 가장자리까지
      if (sat && green / sat > 0.55 && redR / sat > 0.02) {
        const box = [Math.max(0, bx - pd), Math.max(0, by - pd), Math.min(W - bx + pd, bw + pd * 2), Math.min(H - by + pd, bh + pd * 2)];
        box.core = [bx - 2, by - 2, bw + 4, bh + 4]; out.push(box);
      }
    }
    return (P.logoList = out);
  }
  const hits = (b, c) => b[0] < c[0] + c[2] && c[0] < b[0] + b[2] && b[1] < c[1] + c[3] && c[1] < b[1] + b[3];
  function logoBox(P, c) { return findLogos(P).find(b => hits(b, c)) || null; }
  function shrinkLogo(g, P, c, ox = 0, oy = 0) { for (const b of findLogos(P)) if (hits(b, c)) shrinkBox(g, b, ox, oy); }
  function shrinkBox(g, b, ox = 0, oy = 0) {   // ox,oy = 이 캔버스가 페이지에서 시작하는 자리 (가격표 한 장 캔버스용)
    const [x, y, w, h] = b, src = g.getImageData(x - ox, y - oy, w, h), d = src.data;
    const lg = new ImageData(w, h), ld = lg.data;
    const mask = new Uint8Array(w * h);
    const cr = b.core || b;
    for (let i = 0, j = 0; i < d.length; i += 4, j++) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const px = x + j % w, py = y + ((j / w) | 0);
      const inCore = px >= cr[0] && px < cr[0] + cr[2] && py >= cr[1] && py < cr[1] + cr[3];
      const s2 = Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
      if (lum < 245 && (inCore || (s2 > 40 && (d[i] > d[i + 2] + 30 || d[i + 1] > d[i + 2] + 30)))) {   /* 둘레는 로고 색(빨강·초록)만 */ mask[j] = 1; ld[i] = d[i]; ld[i + 1] = d[i + 1]; ld[i + 2] = d[i + 2]; ld[i + 3] = Math.min(255, Math.round((255 - lum) * 2.2)); }
    }
    for (let j = 0; j < mask.length; j++) if (mask[j]) { const i = j * 4; d[i] = d[i + 1] = d[i + 2] = 255; }
    g.putImageData(src, x - ox, y - oy);
    const t = document.createElement('canvas'); t.width = w; t.height = h; t.getContext('2d').putImageData(lg, 0, 0);
    g.imageSmoothingQuality = 'high';
    g.drawImage(t, x - ox, y - oy, w * LOGO_SCALE, h * LOGO_SCALE);
  }
  function shrinkLogos(g, P) { for (const b of findLogos(P)) shrinkBox(g, b); }

  // ---------- 저장 데이터 ----------
  const keyOf = (id, page, c) => `${id}~${page}~${c[0]}~${c[1]}`;
  function eff(key) {
    const b = (TE[TBR] || {})[key], a = (TE.ALL || {})[key];
    if (b) return Object.assign({ _br: TBR }, b);
    if (a) return Object.assign({ _br: 'ALL' }, a);
    return null;
  }
  function allKeys() { return [...new Set([...Object.keys(TE[TBR] || {}), ...Object.keys(TE.ALL || {})])]; }
  function recsForPage(id, page) {
    const pre = id + '~' + page + '~';
    return allKeys().filter(k => k.startsWith(pre)).map(k => Object.assign({ key: k }, eff(k))).filter(r => r.c);
  }
  async function loadTE(force) {
    if (!force && Date.now() - TE_AT < 20000) return;
    try {
      await waitAuthHelper();
      const r = await fetch(`${FB_DB}/${TE_PATH}.json?t=${Date.now()}`, { cache: 'no-store' });
      if (r.ok) { TE = (await r.json()) || {}; TE_AT = Date.now(); await ensurePhotos(allKeys().map(k => Object.assign({ key: k }, eff(k)))); }
    } catch (e) {}
    updCounts();
  }
  function updCounts() {
    const n = allKeys().length;
    document.querySelectorAll('.teN').forEach(s => s.textContent = n);
    badgeThumbs();
  }
  function badgeThumbs() {
    const cnt = {};
    for (const k of allKeys()) { const [id, p] = k.split('~'); cnt[id + ':' + p] = (cnt[id + ':' + p] || 0) + 1; }
    document.querySelectorAll('.design.open .page-card').forEach(card => {
      const id = card.closest('.design').dataset.id, page = card.dataset.page;
      let b = card.querySelector('.tbadge'); const n = cnt[id + ':' + page] || 0;
      if (n && !b) { b = document.createElement('span'); b.className = 'tbadge'; card.appendChild(b); }
      if (b) { if (n) b.textContent = '🏷️ ' + n; else b.remove(); }
    });
  }

  // ---------- 합친 사진 (옛 가격 박스 + 고친 가격표) ----------
  function drawLegacy(g, id, page, W, H) {
    for (const ov of (OVERLAYS[ovKey(id, page)] || [])) {
      const fs = (ov.fontSize || 0.10) * W;
      g.font = `900 ${fs}px "Arial Black", Arial, sans-serif`;
      const text = String(ov.text || ''), padX = fs * 0.3, padY = fs * 0.15;
      const tw = g.measureText(text).width;
      const x = (+ov.x || 0) * W, y = (+ov.y || 0) * H;
      const bw = Math.max(tw + padX * 2, fs, (+ov.w || 0) * W), bh = Math.max(fs * 1.05 + padY * 2, (+ov.h || 0) * H);
      g.fillStyle = '#fff'; g.fillRect(x, y, bw, bh);
      g.fillStyle = '#dc2626'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, x + bw / 2, y + bh / 2 + fs * 0.04);
    }
    g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  }
  async function composite(id, page, preview) {
    const P = await pageData(id, page);
    const c = document.createElement('canvas'); c.width = P.W; c.height = P.H;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, P.W, P.H); g.drawImage(P.im, 0, 0);
    shrinkLogos(g, P);
    let recs = recsForPage(id, page);
    if (preview) { const pk = keyOf(id, page, preview.c); recs = recs.filter(r => r.key !== pk); recs.push(preview); }
    await ensurePhotos(recs);
    for (const rec of recs) {
      const [x, y, w, h] = rec.c;
      g.fillStyle = '#fff'; g.fillRect(x, y, w, h);
      g.drawImage(P.im, x, y, w, h, x, y, w, h);   // 그 칸은 깨끗한 원본에서 다시 (옛 박스 지움)
      shrinkLogo(g, P, rec.c);
      paintRec(g, rec);
    }
    return { c, P };
  }
  function tagCanvas(P, rec) {
    const [x, y, w, h] = rec.c;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
    g.drawImage(P.im, x, y, w, h, 0, 0, w, h);
    shrinkLogo(g, P, rec.c, x, y);
    g.translate(-x, -y); paintRec(g, rec);
    return c;
  }

  // ---------- 라이트박스: 누르면 그 한 장 ----------
  let LB_URL = null, LB_SEQ = 0;
  async function refreshLb(preview) {
    const item = LB_LIST[LB_IDX]; if (!item) return;
    const seq = ++LB_SEQ;
    const img = document.getElementById('lbImg');
    const has = true;   // 로고 줄이기 때문에 항상 합친 사진
    if (!has) { const num = String(item.page).padStart(3, '0'); const src = `designs/${item.id}/p${num}.webp`; if (!img.src.endsWith(src)) img.src = src; return; }
    try {
      const { c } = await composite(item.id, item.page, preview);
      if (seq !== LB_SEQ) return;
      c.toBlob(b => { if (seq !== LB_SEQ || !b) return; if (LB_URL) URL.revokeObjectURL(LB_URL); LB_URL = URL.createObjectURL(b); img.onload = null; img.src = LB_URL; }, 'image/jpeg', 0.92);
    } catch (e) {}
  }
  const _show = showLb;
  showLb = function () { if (INL) commitInline(); _show(); refreshLb(); loadTE().then(() => refreshLb()); };
  document.getElementById('lbStage').addEventListener('click', e => {
    const stage = e.currentTarget;
    if (stage.classList.contains('editing')) return;
    const img = document.getElementById('lbImg');
    const r = img.getBoundingClientRect();
    const fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
    if (e.target.closest && e.target.closest('#teInl')) return;
    // 누르는 순간 바로 입력 준비 (아이패드 키보드도 바로 뜨게) — 위치는 글자 찾은 뒤 맞춤
    if (INL) commitInline();
    if (ME.canEdit) {
      const inp = document.getElementById('teInlIn'), sr = stage.getBoundingClientRect();
      inp.value = ''; TYPED = false; CLICK = { x: e.clientX, y: e.clientY }; inl.classList.remove('txt');
      Object.assign(inl.style, { left: (e.clientX - sr.left - 40) + 'px', top: (e.clientY - sr.top - 15) + 'px', width: '80px', height: '30px' });
      inl.classList.add('show', 'blank'); inp.focus();
    }
    inlineAt(fx, fy);
  });
  document.getElementById('teTbBr').onchange = e => setBranch(e.target.value);
  function setBranch(b) {
    TBR = b; localStorage.setItem('kmTagBranch', b);
    ['teTbBr', 'teBr', 'teLBr'].forEach(id => { const s = document.getElementById(id); if (s) s.value = b; });
    updCounts(); refreshLb();
  }
  document.getElementById('teLBr').onchange = e => { setBranch(e.target.value); renderList(); };


  // ---------- 캔바처럼: 글자를 누르면 그 자리에서 바로 고치기 ----------
  // 가격·제목 글자를 누름 → 그 자리에 입력칸 → 적고 Enter(또는 다른 곳 누름) → 같은 자리·같은 크기로 바뀌고 자동 저장
  const DET = {};
  const inl = document.createElement('div');
  inl.id = 'teInl';
  inl.innerHTML = '<div id="teInlIn" contenteditable="true" spellcheck="false" autocapitalize="characters"></div><button id="teInlUndo" title="원래 글자로">↺</button><div id="teInlBar"><button id="teInlCopy">📋 이 가격표 복사</button></div>';
  document.getElementById('lbStage').appendChild(inl);
  // 글자칸 = 진짜 글자 편집기 (누른 자리에 커서, 마우스로 끌어 고르기, 화살표·지우기 그대로)
  const EDI = document.getElementById('teInlIn');
  Object.defineProperty(EDI, 'value', {
    get() { return this.innerText.replace(/\u00a0/g, ' ').replace(/\s*\n\s*/g, ' ').replace(/ +/g, ' ').trim(); },
    set(v) { this.textContent = v; }
  });
  EDI.select = function () { const r = document.createRange(); r.selectNodeContents(this); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); };
  EDI.addEventListener('paste', e => {   // 붙여넣기는 글자만
    if (!INL) return;
    e.preventDefault(); e.stopPropagation();
    document.execCommand('insertText', false, (e.clipboardData.getData('text/plain') || '').replace(/\s+/g, ' '));
  });
  function caretAt(x, y) {   // 화면의 (x,y) 자리에 커서 놓기
    let node = null, off = 0;
    if (document.caretPositionFromPoint) { const cp = document.caretPositionFromPoint(x, y); if (cp) { node = cp.offsetNode; off = cp.offset; } }
    else if (document.caretRangeFromPoint) { const cr = document.caretRangeFromPoint(x, y); if (cr) { node = cr.startContainer; off = cr.startOffset; } }
    const sl = getSelection(), r = document.createRange();
    if (node && EDI.contains(node) && node !== EDI) { r.setStart(node, off); r.collapse(true); }
    else { r.selectNodeContents(EDI); r.collapse(false); }
    sl.removeAllRanges(); sl.addRange(r);
  }
  // ---------- 사진 속 원래 글자 읽기 (처음 한 번 글자읽기 도구를 불러옴) ----------
  let OCR_W = null;
  function ocrWorker() {
    if (OCR_W) return OCR_W;
    return (OCR_W = new Promise((ok, no) => {
      const go = () => window.Tesseract.createWorker('eng').then(async w => { await w.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' }); ok(w); }, no);
      if (window.Tesseract) return go();
      const sc = document.createElement('script');
      sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
      sc.onload = go; sc.onerror = () => { OCR_W = null; no(new Error('ocr load')); };
      document.head.appendChild(sc);
    }));
  }
  const OCR_CACHE = {}; let RAW_OCR = '';
  async function readText(P, box, which, sup) {
    const ck = P.id + '|' + box.join(',');
    if (ck in OCR_CACHE) return OCR_CACHE[ck];
    const [x, y, w, h] = box, pd = Math.round(Math.max(4, h * 0.08));
    const k = Math.max(0.12, Math.min(4, 70 / Math.max(1, which === 'price' ? h : (h / Math.max(1, Math.round(h / ((box.tl || h) * 1.25)))))));
    const X = Math.max(0, x - pd), Y = Math.max(0, y - pd), W = Math.min(P.W - X, w + pd * 2), H = Math.min(P.H - Y, h + pd * 2);
    const cv = document.createElement('canvas'); cv.width = Math.round(W * k); cv.height = Math.round(H * k);
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
    // 검정·빨강 글자만 남기고 흰 바탕 (사진·색 무늬 지움)
    const t = document.createElement('canvas'); t.width = W; t.height = H; const tg = t.getContext('2d');
    const id = tg.createImageData(W, H), dd = id.data;
    for (let yy = 0; yy < H; yy++) for (let xx = 0; xx < W; xx++) {
      const j = (Y + yy) * P.W + X + xx, i = (yy * W + xx) * 4, on = P.ink[j];
      dd[i] = dd[i + 1] = dd[i + 2] = on ? 0 : 255; dd[i + 3] = 255;
    }
    tg.putImageData(id, 0, 0);
    g.imageSmoothingQuality = 'high'; g.drawImage(t, 0, 0, cv.width, cv.height);
    let txt = '';
    try {
      const w = await ocrWorker();
      const r = await w.recognize(cv);
      RAW_OCR = r.data.text;
      txt = (r.data.text || '').replace(/[|_~`]/g, '').replace(/\s+/g, ' ').trim();
      if (which === 'price') {
        txt = txt.replace(/[Ss](?=\d)/g, '$').replace(/[Oo](?=\d|$)/g, '0').replace(/\s+/g, ' ');
        const m = txt.match(/\d+\s*\/\s*\$\s*\d+(?:\.\d{2})?/) || txt.match(/\$\s*\d+(?:\.\d{2})?(?:\s*\/\s*[A-Za-z]{1,3})?/) || txt.match(/\d+\.\d{2}(?:\s*\/\s*[A-Za-z]{1,3})?/);
        txt = m ? m[0].replace(/\s+/g, '') : '';
        if (sup && /^\$?\d{3,}$/.test(txt)) txt = txt.replace(/(\d\d)$/, '.$1');
      } else {
        const up = (txt.match(/[A-Z]/g) || []).length, lo = (txt.match(/[a-z]/g) || []).length;
        if (up > lo * 4) txt = txt.replace(/l/g, 'I').replace(/(\d)0Z\b/g, '$1OZ').replace(/(\d)02\b/g, '$1OZ');
        txt = txt.replace(/\bWAS(?=\$?\d)/g, 'WAS ');
        if (txt.replace(/[^A-Za-z0-9]/g, '').length < 2) txt = '';
      }
    } catch (e) { glog('ocrFail', { msg: String(e && e.message) }); }
    return (OCR_CACHE[ck] = txt);
  }
  inl.addEventListener('keydown', e => e.stopPropagation());
  inl.addEventListener('click', e => e.stopPropagation());
  const fmtP = v => { v = fmtPrice(v); return /^\d/.test(v) && !/^\d+\s*\/\s*\$/.test(v) ? '$' + v : v; };   // 3.49/LB → $3.49/LB (2/$5 는 그대로)
  let INL = null, TYPED = false, CLICK = null;   // { key, which, rec, P }
  const near = (b, px, py, m) => b && px >= b[0] - m && px <= b[0] + b[2] + m && py >= b[1] - m && py <= b[1] + b[3] + m;
  // 정교하게 안 눌러도 됨: 글자 근처 빈자리 어디든 → 가까운 쪽(제목/가격). 사진 위는 안 잡음
  // 칸 안의 사진 덩어리 찾기 (가격·제목 글자 밖의 색 있는 큰 덩어리) → 그 사각형 안은 안 잡음
  function photoRects(P, c, rec) {
    const k = c.join(',');
    P.photos = P.photos || {};
    if (P.photos[k]) return P.photos[k];
    const [cx, cy, cw, ch] = c, ins = Math.round(Math.min(cw, ch) * 0.04), S = Math.max(3, Math.round(ch / 140));
    const gw = Math.floor((cw - ins * 2) / S), gh = Math.floor((ch - ins * 2) / S);
    const pad = Math.round(ch * 0.015);
    const inTxt = (x, y) => [rec.pb, rec.tb].some(b => b && x >= b[0] - pad && x <= b[0] + b[2] + pad && y >= b[1] - pad && y <= b[1] + b[3] + pad);
    const on = new Uint8Array(gw * gh);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const x = cx + ins + i * S, y = cy + ins + j * S;
      if (inTxt(x, y)) continue;
      const q = (y * P.W + x) * 4, r = P.data[q], g = P.data[q + 1], bl = P.data[q + 2];
      if (0.299 * r + 0.587 * g + 0.114 * bl < 232 || Math.max(r, g, bl) - Math.min(r, g, bl) > 30) on[j * gw + i] = 1;
    }
    // 작은 틈은 메우기 (사진 속 흰 부분)
    const fill = new Uint8Array(on);
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) if (!on[j * gw + i]) {
      let n = 0; for (let d = 1; d <= 2; d++) { if (on[j * gw + i - d]) n++; if (on[j * gw + i + d]) n++; if (j - d >= 0 && on[(j - d) * gw + i]) n++; if (j + d < gh && on[(j + d) * gw + i]) n++; }
      if (n >= 4) fill[j * gw + i] = 1;
    }
    const seen = new Uint8Array(gw * gh), out = [];
    for (let s0 = 0; s0 < gw * gh; s0++) {
      if (!fill[s0] || seen[s0]) continue;
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0; const st = [s0]; seen[s0] = 1;
      while (st.length) {
        const v = st.pop(), i = v % gw, j = (v / gw) | 0; n++;
        if (i < x0) x0 = i; if (i > x1) x1 = i; if (j < y0) y0 = j; if (j > y1) y1 = j;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= gw || jj >= gh) continue;
          const w = jj * gw + ii; if (fill[w] && !seen[w]) { seen[w] = 1; st.push(w); }
        }
      }
      const bw = (x1 - x0 + 1) * S, bh = (y1 - y0 + 1) * S;
      if (n * S * S > cw * ch * 0.02 && bw > cw * 0.12 && bh > ch * 0.12)
        out.push([cx + ins + x0 * S, cy + ins + y0 * S, bw, bh]);
    }
    return (P.photos[k] = out);
  }
  function zoneAt(rec, c, px, py, P, det) {
    const pb = rec.pb, tb = rec.tb;
    if (!pb && !tb) return null;
    const m = Math.round(c[3] * 0.04);
    if (P && !near(pb, px, py, 0) && photoRects(P, c, det || rec).some(b => near(b, px, py, 0))) return null;   // 사진 위
    if (near(pb, px, py, m)) return 'price';
    if (near(tb, px, py, m)) return 'title';
    const left = Math.min(pb ? pb[0] : 1e9, tb ? tb[0] : 1e9) - Math.round(c[2] * 0.06);
    const sidePhoto = P && photoRects(P, c, det || rec).some(b => b[0] + b[2] / 2 < left);   // 사진이 글자 왼쪽에 있는 가격표만
    if (sidePhoto && px < left) return null;   // 글자 왼쪽 = 사진·로고 쪽
    const dist = b => b ? Math.hypot(Math.max(b[0] - px, 0, px - b[0] - b[2]), Math.max(b[1] - py, 0, py - b[1] - b[3])) : 1e9;
    const dp = dist(pb), dt = dist(tb);
    if (Math.min(dp, dt) > c[3] * 0.22) return null;
    if (pb && tb) {   // 제목과 가격 사이 빈자리 → 가운데 선 기준
      const split = (tb[1] + tb[3] + pb[1]) / 2;
      if (px >= Math.min(pb[0], tb[0]) - m && py > tb[1] && py < pb[1] + pb[3]) return py >= split ? 'price' : 'title';
    }
    return dp <= dt ? 'price' : 'title';
  }
  function photoAt(P, c, det, px, py) {
    const rs = photoRects(P, c, det).filter(b => near(b, px, py, Math.round(c[3] * 0.02)));
    if (!rs.length) return null;
    // 여러 덩어리(사진 두 장 등)면 묶어서 한 자리로 — 같은 줄 높이에 있는 것끼리
    const all = photoRects(P, c, det).filter(b => b[1] < rs[0][1] + rs[0][3] && rs[0][1] < b[1] + b[3]);
    const x0 = Math.min(...all.map(b => b[0])), y0 = Math.min(...all.map(b => b[1]));
    const x1 = Math.max(...all.map(b => b[0] + b[2])), y1 = Math.max(...all.map(b => b[1] + b[3]));
    return [x0, y0, x1 - x0, y1 - y0];
  }
  // 사진 누름 → 바꾼 적 없으면 바로 사진 고르기, 있으면 [다른 사진][원래 사진] 작은 메뉴
  const phm = document.createElement('div'); phm.id = 'tePhm';
  phm.innerHTML = '<button data-a="pick">📷 다른 사진</button><button data-a="undo">↺ 원래 사진</button>';
  document.body.appendChild(phm);
  const phIn = document.createElement('input'); phIn.type = 'file'; phIn.accept = 'image/*'; phIn.style.display = 'none';
  document.body.appendChild(phIn);
  let PH_T = null;
  function photoMenu(t, rec) {
    if (!ME.canEdit) { showToast('🔒 매니저 로그인 시 사진 변경', true); return; }
    PH_T = t;
    if (!rec.img) { phIn.value = ''; phIn.click(); return; }
    const img = document.getElementById('lbImg'), ir = img.getBoundingClientRect();
    const P = PD.get(t.item.id + ':' + t.item.page), sx = ir.width / P.W, sy = ir.height / P.H;
    Object.assign(phm.style, { left: (ir.left + (t.rect[0] + t.rect[2] / 2) * sx) + 'px', top: (ir.top + (t.rect[1] + t.rect[3] / 2) * sy) + 'px' });
    phm.classList.add('show');
  }
  phm.addEventListener('click', e => {
    const a = e.target.dataset && e.target.dataset.a; if (!a) return;
    e.stopPropagation(); phm.classList.remove('show');
    if (a === 'pick') { phIn.value = ''; phIn.click(); } else if (a === 'undo') setPhoto(PH_T, null);
  });
  document.addEventListener('mousedown', e => { if (!phm.contains(e.target)) phm.classList.remove('show'); }, true);
  phIn.addEventListener('change', () => { const f = phIn.files && phIn.files[0]; if (f && PH_T) setPhoto(PH_T, f); });
  // PC: 사진 위에 마우스 대고 Ctrl+V → 복사한 사진으로 바로 바꿈
  document.addEventListener('paste', e => {
    if (!HOV_PH || !document.getElementById('lbStage').offsetParent) return;
    const it = [...(e.clipboardData ? e.clipboardData.items : [])].find(i => i.type.startsWith('image/'));
    if (!it) return;
    e.preventDefault();
    if (!ME.canEdit) { showToast('🔒 매니저 로그인 시 사진 변경', true); return; }
    setPhoto(HOV_PH, it.getAsFile());
  });
  async function setPhoto(t, file) {
    const { item, key, c, rect } = t;
    const P = await pageData(item.id, item.page);
    const det = DET[key] || (DET[key] = Object.assign({ d: item.id, p: item.page, c }, detect(P, c)));
    const cur = eff(key);
    const rec = Object.assign({}, det, cur || {});
    const br = TBR;
    try {
      if (file) {
        showToast('📷 사진 넣는 중…');
        const url = URL.createObjectURL(file);
        const im = await loadImg(url); URL.revokeObjectURL(url);
        const src = fitPhoto(im, rect[2], rect[3]), at = Date.now();
        const r1 = await fetch(`${FB_DB}/${PH_PATH}/${br}/${encodeURIComponent(key)}.json`,
          { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src, at, by: ME.name || '?' }) });
        if (!r1.ok) throw new Error(r1.status);
        rec.img = at; rec.imgBr = br; rec.ib = rect;
        PIMG.set(photoKey(Object.assign({ key }, rec)), await loadImg(src));
      } else {
        rec.img = 0; rec.imgBr = null; rec.ib = null;
      }
      const body = (rec.price || rec.title || rec.img) ? { d: item.id, p: item.page, c: rec.c, pb: rec.pb || null, tb: rec.tb || null, tl: rec.tl || null,
        pc: rec.pc || null, sup: rec.sup || 0, price: rec.price || '', title: rec.title || '', img: rec.img || 0, ib: rec.ib || null, imgBr: rec.imgBr || null,
        by: ME.name || '?', at: Date.now() } : null;
      const res = await fetch(`${FB_DB}/${TE_PATH}/${br}/${encodeURIComponent(key)}.json`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(res.status);
      TE[br] = TE[br] || {};
      if (body) TE[br][key] = body; else delete TE[br][key];
      if (body && !PICK.includes(key)) { PICK.push(key); savePick(); }
      if (!body) { PICK = PICK.filter(k => k !== key); savePick(); }
      updCounts(); refreshLb();
      showToast(file ? `✅ 사진 바뀜 · ${BR_NAME[br]}` : '↺ 원래 사진으로');
      glog('phSave', { br, on: !!file });
    } catch (e) {
      glog('phSaveFail', { msg: String(e.message) });
      alert('⚠️ 사진 저장 실패 — 인터넷·로그인 확인 후 다시 (' + e.message + ')');
    }
  }
  async function inlineAt(fx, fy) {
    const item = LB_LIST[LB_IDX]; if (!item) return;
    if (INL) await commitInline();
    if (!ME.canEdit) { inl.classList.remove('show'); showToast('🔒 매니저 로그인 시 가격 수정', true); return; }
    const P = await pageData(item.id, item.page);
    const px = Math.round(fx * P.W), py = Math.round(fy * P.H);
    const c = cellAt(P, px, py);
    if (c[3] > P.H * 0.9 && c[2] < P.W * 0.9) { inl.classList.remove('show'); return; }   // 칸 사이 점선 위 → 아무 것도 안 함
    const key = keyOf(item.id, item.page, c);
    const det = DET[key] || (DET[key] = Object.assign({ d: item.id, p: item.page, c }, detect(P, c)));
    const cur = eff(key);
    const rec = Object.assign({}, det, cur || {});
    if (!rec.pb && det.pb) rec.pb = det.pb;
    if (!rec.tb && det.tb) { rec.tb = det.tb; rec.tl = det.tl; }
    let which = zoneAt(rec, c, px, py, P, det);
    if (!which) { const ph = photoAt(P, c, det, px, py); if (ph) { inl.classList.remove('show'); return photoMenu({ item, key, c, rect: ph }, rec); } }
    if (!which && (rec.pb || rec.tb)) { inl.classList.remove('show'); return; }   // 사진도 글자도 아닌 곳
    if (!which) {   // 자동으로 못 잡은 글자 → 누른 글자 줄을 그대로 사용
      let b = null;
      for (let d = 0; d <= Math.round(c[2] * 0.04) && !b; d += 2) for (const [dx, dy] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) {
        const x = px + dx, y = py + dy;
        if (x > 0 && y > 0 && x < P.W && y < P.H && P.ink[y * P.W + x]) { b = trim(P, grow(P, x, y, c)); if (b) break; }
      }
      if (!b) { inl.classList.remove('show'); showToast('글자 위를 눌러 주세요', true); return; }
      const big = rec.pb ? b.h >= rec.pb[3] * 0.6 : b.h >= c[3] * 0.12;
      if (big) { rec.pb = [b.x, b.y, b.w, b.h]; rec.pc = inkColor(P, b); which = 'price'; }
      else { rec.tb = [b.x, b.y, b.w, b.h]; rec.tl = b.h; which = 'title'; }
    }
    const me = INL = { key, which, rec, P, item, orig: null };
    const box = which === 'price' ? rec.pb : rec.tb;
    const inp = document.getElementById('teInlIn');
    inp.inputMode = which === 'price' ? 'decimal' : 'text';
    hov.style.display = 'none';
    const saved = (which === 'price' ? rec.price : rec.title) || '';
    const show = (text) => {   // 글자 넣고 → 누른 자리에 커서
      if (INL !== me || TYPED) return;
      inp.value = text;
      placeInline(box, P, which, rec, !!text);
      inl.classList.add('show'); inl.classList.toggle('blank', !text); inl.classList.toggle('txt', !!text);
      inp.focus();
      if (CLICK) caretAt(CLICK.x, CLICK.y); else inp.select();
    };
    if (TYPED) { placeInline(box, P, which, rec, true); inl.classList.add('show', 'txt'); inl.classList.remove('blank'); inp.dispatchEvent(new Event('input')); }
    else if (saved) show(saved);
    else {
      placeInline(box, P, which, rec, false);
      inl.classList.add('show'); inl.classList.remove('txt');
      inp.focus(); inp.textContent = '';
      const tag = document.createElement('div'); tag.className = 'te-read'; tag.textContent = '🔎 글자 읽는 중… (바로 적어도 됩니다)'; inl.appendChild(tag);
      const b2 = box.slice(); b2.tl = rec.tl;
      readText(P, b2, which, rec.sup).then(t => { tag.remove(); if (INL === me) { me.orig = t; if (!TYPED) show(t); } });
    }
    glog('inlOpen', { which });
  }
  function placeInline(box, P, which, rec, wide) {   // 글자 자리 그대로, 같은 글씨 크기로 보이는 편집기
    const img = document.getElementById('lbImg'), st = document.getElementById('lbStage');
    const ir = img.getBoundingClientRect(), sr = st.getBoundingClientRect();
    const sx = ir.width / P.W, sy = ir.height / P.H, pd = 4;
    let [bx, by, bw, bh] = box;
    if (wide && rec && rec.c) {   // 적으면 사진과 같은 폭으로 줄바꿈 (칸 안쪽 폭까지)
      const [cx, , cw, ch] = rec.c, ins = Math.round(Math.min(cw, ch) * 0.03), colL = cx + ins, colR = cx + cw - ins;
      const ctr = bx + bw / 2, half = Math.min(ctr - colL, colR - ctr), mw = Math.max(bw, half * 2);
      if (which === 'title') { bx = ctr - mw / 2; bw = mw; }
      else { const pw = Math.min(mw, bw * 1.12); bx = ctr - pw / 2; bw = pw; }
    }
    const w = bw * sx + pd * 2, h = bh * sy + pd * 2;
    inl.style.left = (ir.left - sr.left + bx * sx - pd) + 'px';
    inl.style.top = (ir.top - sr.top + by * sy - pd) + 'px';
    inl.style.width = w + 'px'; inl.style.minHeight = h + 'px'; inl.style.height = 'auto';
    const fs = which === 'price' ? box[3] / 0.72 : (which === 'title' && rec && rec.tl ? rec.tl / 0.74 : box[3] * 0.9);
    const ed = document.getElementById('teInlIn');
    ed.style.fontSize = Math.max(11, fs * sy) + 'px';
    ed.style.position = 'relative'; ed.style.minHeight = h + 'px'; ed.style.color = '';
    ed.style.color = which === 'price' && rec && rec.pc === '#d71920' ? '#d71920' : '';
    ed.style.whiteSpace = which === 'price' ? 'nowrap' : '';
    ED_FIT = which === 'price' ? { base: Math.max(11, fs * sy), maxW: bw * sx } : null;
    fitEd();
  }
  let ED_FIT = null; const MCV = document.createElement('canvas').getContext('2d');
  function fitEd() {   // 가격은 한 줄 — 길어지면 글씨를 줄여 칸에 맞춤 (사진에 새겨질 때와 같게)
    if (!ED_FIT) return;
    const ed = document.getElementById('teInlIn'); let f = ED_FIT.base;
    MCV.font = `800 ${f}px Arial, Helvetica, sans-serif`;
    const tw = MCV.measureText(ed.value || '$0.00').width + 6;
    if (tw > ED_FIT.maxW) f *= ED_FIT.maxW / tw;
    ed.style.fontSize = f + 'px';
  }
  // 마우스만 대면: 글자 위에 얇은 선이 미리 보임 (캔바와 같음)
  const hov = document.createElement('div'); hov.id = 'teHov';
  document.getElementById('lbStage').appendChild(hov);
  let HOV_T = 0, HOV_BUSY = false, HOV_PH = null;
  document.getElementById('lbStage').addEventListener('mousemove', e => {
    if (HOV_BUSY || Date.now() - HOV_T < 60) return;
    HOV_T = Date.now(); HOV_BUSY = true;
    hoverAt(e).finally(() => { HOV_BUSY = false; });
  });
  document.getElementById('lbStage').addEventListener('mouseleave', () => { hov.style.display = 'none'; });
  async function hoverAt(e) {
    const st = document.getElementById('lbStage');
    const item = LB_LIST[LB_IDX]; if (!item || !ME.canEdit) return;
    const img = document.getElementById('lbImg'), ir = img.getBoundingClientRect();
    const fx = (e.clientX - ir.left) / ir.width, fy = (e.clientY - ir.top) / ir.height;
    const off = () => { hov.style.display = 'none'; st.classList.remove('te-text'); };
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return off();
    const P = await pageData(item.id, item.page);
    const px = Math.round(fx * P.W), py = Math.round(fy * P.H);
    const c = cellAt(P, px, py), key = keyOf(item.id, item.page, c);
    const det = DET[key] || (DET[key] = Object.assign({ d: item.id, p: item.page, c }, detect(P, c)));
    const rec = Object.assign({}, det, eff(key) || {});
    const z = zoneAt(rec, c, px, py, P, det);
    const ph = !z && photoAt(P, c, det, px, py);
    const box = z === 'price' ? rec.pb : z === 'title' ? rec.tb : ph || null;
    HOV_PH = ph ? { item, key, c, rect: ph } : null;
    if (!box || (INL && INL.key === key && INL.which === z)) return off();
    hov.dataset.l = z === 'price' ? '💲 가격 고치기' : z === 'title' ? '✏️ 제목 고치기' : (rec.img ? '📷 사진 바꾸기 · ↺ 원래대로' : '📷 사진 바꾸기 (누르기 · Ctrl+V)');
    const sr = st.getBoundingClientRect(), sx = ir.width / P.W, sy = ir.height / P.H;
    Object.assign(hov.style, { display: 'block', left: (ir.left - sr.left + box[0] * sx - 4) + 'px', top: (ir.top - sr.top + box[1] * sy - 4) + 'px',
      width: (box[2] * sx + 8) + 'px', height: (box[3] * sy + 8) + 'px' });
    st.classList.add('te-text');
  }
  let LIVE_T = null;
  document.getElementById('teInlIn').addEventListener('input', () => {   // 적는 동안 사진에도 바로 보이게
    TYPED = true;
    fitEd();
    if (!INL) return;
    if (!inl.classList.contains('txt')) { inl.classList.add('txt'); inl.querySelectorAll('.te-read').forEach(x => x.remove()); }
    const v = document.getElementById('teInlIn').value;
    inl.classList.remove('blank');
    if (INL.which === 'price') INL.rec.price = fmtP(v); else INL.rec.title = v.trim();
    clearTimeout(LIVE_T); LIVE_T = setTimeout(() => refreshLb(INL && INL.rec), 40);
  });
  document.getElementById('teInlIn').addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); commitInline(); }
    else if (e.key === 'Escape') { e.preventDefault(); commitInline(); }
  });
  document.getElementById('teInlUndo').onclick = () => { document.getElementById('teInlIn').value = ''; commitInline(); };
  document.addEventListener('mousedown', e => { if (INL && !inl.contains(e.target) && !e.target.closest('#lbStage')) commitInline(); }, true);
  function cancelInline() { INL = null; inl.classList.remove('show'); refreshLb(); }
  async function commitInline() {
    if (!INL) return;
    const { key, which, rec, item, orig } = INL;
    INL = null; inl.classList.remove('show', 'txt'); inl.querySelectorAll('.te-read').forEach(x => x.remove());
    let v = document.getElementById('teInlIn').value;
    const sv = (which === 'price' ? (TE[TBR] || {})[key]?.price : (TE[TBR] || {})[key]?.title) || '';
    if (orig && !sv && v.replace(/\s/g, '').toUpperCase() === orig.replace(/\s/g, '').toUpperCase()) v = '';   // 읽기만 하고 안 고침 → 원래 그대로
    if (which === 'price') rec.price = fmtP(v); else rec.title = v.trim();
    const br = TBR;
    const body = (rec.price || rec.title || rec.img) ? { d: item.id, p: item.page, c: rec.c, pb: rec.pb || null, tb: rec.tb || null, tl: rec.tl || null,
      pc: rec.pc || null, sup: rec.sup || 0, price: rec.price || '', title: rec.title || '', img: rec.img || 0, ib: rec.ib || null, imgBr: rec.imgBr || null, by: ME.name || '?', at: Date.now() } : null;
    const prev = (TE[br] || {})[key];
    if (!prev && !body) { refreshLb(); return; }
    if (prev && body && prev.price === body.price && prev.title === body.title && (prev.img || 0) === body.img) { refreshLb(); return; }
    TE[br] = TE[br] || {};
    if (body) TE[br][key] = body; else delete TE[br][key];
    updCounts(); refreshLb();
    try {
      const res = await fetch(`${FB_DB}/${TE_PATH}/${br}/${encodeURIComponent(key)}.json`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(res.status);
      if (body && !PICK.includes(key)) { PICK.push(key); savePick(); }
      if (!body) { PICK = PICK.filter(k => k !== key); savePick(); }
      showToast(body ? `✅ 저장됨 · ${BR_NAME[br]}` : '↩ 원래 글자로');
      glog('inlSave', { br, which });
    } catch (e) {
      glog('inlSaveFail', { msg: String(e.message) });
      alert('⚠️ 저장 실패 — 인터넷·로그인 확인 후 다시 (' + e.message + ')');
    }
  }
  // ---------- 가격표 편집 창 ----------
  let CUR = null;   // { P, id, page, key, rec, mode }
  async function openTag(fx, fy) {
    const item = LB_LIST[LB_IDX]; if (!item) return;
    await loadTE();
    const P = await pageData(item.id, item.page);
    const c = cellAt(P, Math.round(fx * P.W), Math.round(fy * P.H));
    const key = keyOf(item.id, item.page, c);
    const old = eff(key);
    const rec = old ? Object.assign({}, old) : Object.assign({ d: item.id, p: item.page, c }, detect(P, c));
    CUR = { P, id: item.id, page: item.page, key, rec, mode: 'price', title: item.title };
    document.getElementById('tePrice').value = rec.price || '';
    document.getElementById('teTitle').value = rec.title || '';
    document.getElementById('teAll').checked = old ? old._br === 'ALL' : false;
    document.getElementById('teBr').value = TBR;
    setMode('price');
    note(old ? `✏️ ${old._br === 'ALL' ? '모든 지점' : BR_NAME[TBR]} 가격 — ${old.by || ''} ${fmtD(old.at)}` :
               (!rec.pb ? '가격 글자를 못 찾았어요 — 사진에서 가격을 눌러 주세요' : ''));
    if (!ME.canEdit) note('🔒 매니저 로그인 시 저장 가능 (인쇄는 누구나)');
    dlg.classList.add('show');
    drawPrev();
    glog('teOpen', { key });
    setTimeout(() => document.getElementById('tePrice').focus(), 60);
  }
  const fmtD = at => { if (!at) return ''; const d = new Date(at); return (d.getMonth() + 1) + '/' + d.getDate(); };
  function note(t) { document.getElementById('teNote').textContent = t || ''; }
  function setMode(m) { if (CUR) CUR.mode = m; dlg.querySelectorAll('.te-pick button').forEach(b => b.classList.toggle('on', b.dataset.m === m)); }
  dlg.querySelectorAll('.te-pick button').forEach(b => b.onclick = () => {
    setMode(b.dataset.m);
    if (CUR && b.dataset.m === 'title') { CUR.rec.tb = null; drawPrev(); note('제목 글자 줄을 차례로 누르세요 (여러 줄이면 모두)'); }
    else note('가격 글자를 누르세요');
  });
  function readInputs() {
    if (!CUR) return;
    CUR.rec.price = fmtPrice(document.getElementById('tePrice').value);
    CUR.rec.title = document.getElementById('teTitle').value.trim().toUpperCase();
  }
  ['tePrice', 'teTitle'].forEach(id => document.getElementById(id).addEventListener('input', () => { readInputs(); drawPrev(); }));
  document.getElementById('tePrice').addEventListener('keydown', e => { if (e.key === 'Enter') teSave(); });
  document.getElementById('teBr').onchange = e => { setBranch(e.target.value); if (CUR) { const o = eff(CUR.key); if (o) { CUR.rec = Object.assign({}, o); document.getElementById('tePrice').value = o.price || ''; document.getElementById('teTitle').value = o.title || ''; } drawPrev(); } };
  function drawPrev(outline = true) {
    if (!CUR) return;
    const cv = document.getElementById('teCv');
    const t = tagCanvas(CUR.P, CUR.rec);
    cv.width = t.width; cv.height = t.height;
    const g = cv.getContext('2d'); g.drawImage(t, 0, 0);
    if (!outline) return;
    const [cx, cy] = CUR.rec.c;
    g.setLineDash([8, 6]); g.lineWidth = Math.max(2, t.width / 250);
    if (CUR.rec.pb && !CUR.rec.price) { g.strokeStyle = '#f59e0b'; const [x, y, w, h] = CUR.rec.pb; g.strokeRect(x - cx - 3, y - cy - 3, w + 6, h + 6); }
    if (CUR.rec.tb && !CUR.rec.title) { g.strokeStyle = '#3b82f6'; const [x, y, w, h] = CUR.rec.tb; g.strokeRect(x - cx - 3, y - cy - 3, w + 6, h + 6); }
  }
  document.getElementById('teCv').addEventListener('click', e => {
    if (!CUR) return;
    const cv = e.currentTarget, r = cv.getBoundingClientRect();
    const px = Math.round(CUR.rec.c[0] + (e.clientX - r.left) / r.width * cv.width);
    const py = Math.round(CUR.rec.c[1] + (e.clientY - r.top) / r.height * cv.height);
    let b = null;   // 누른 곳 가까운 글자에서 시작
    const R = Math.round(CUR.rec.c[2] * 0.04);
    for (let d = 0; d <= R && !b; d += 2) for (const [dx, dy] of [[0, 0], [d, 0], [-d, 0], [0, d], [0, -d]]) {
      if (CUR.P.ink[(py + dy) * CUR.P.W + px + dx]) { b = trim(CUR.P, grow(CUR.P, px + dx, py + dy, CUR.rec.c)); break; }
    }
    if (!b) return;
    const box = [b.x, b.y, b.w, b.h];
    if (CUR.mode === 'price') { CUR.rec.pb = box; CUR.rec.pc = inkColor(CUR.P, b); note('✓ 가격 자리 지정됨'); }
    else {
      const t = CUR.rec.tb;
      if (!t) { CUR.rec.tb = box; CUR.rec.tl = b.h; }
      else { const x = Math.min(t[0], b.x), y = Math.min(t[1], b.y); CUR.rec.tb = [x, y, Math.max(t[0] + t[2], b.x + b.w) - x, Math.max(t[1] + t[3], b.y + b.h) - y]; CUR.rec.tl = Math.min(CUR.rec.tl || b.h, b.h); }
      note('✓ 제목 자리 지정됨 (더 누르면 늘어남)');
    }
    drawPrev();
  });

  window.teClose = () => { dlg.classList.remove('show'); CUR = null; };
  window.teSave = async () => {
    if (!CUR) return;
    readInputs();
    if (!ME.canEdit) { alert('🔒 매니저 로그인이 필요합니다'); return; }
    const all = document.getElementById('teAll').checked;
    const br = all ? 'ALL' : TBR;
    const r = CUR.rec;
    const body = (r.price || r.title || r.img) ? { d: CUR.id, p: CUR.page, c: r.c, pb: r.pb || null, tb: r.tb || null, tl: r.tl || null, pc: r.pc || null, sup: r.sup || 0,
      price: r.price || '', title: r.title || '', img: r.img || 0, ib: r.ib || null, imgBr: r.imgBr || null, by: ME.name || '?', at: Date.now() } : null;
    if (body && r.price && !r.pb) { alert('가격 자리를 먼저 지정해 주세요 (사진에서 옛 가격을 누르기)'); return; }
    if (body && r.title && !r.tb) { alert('제목 자리를 먼저 지정해 주세요 (🔤 제목 자리 지정 → 사진에서 제목 누르기)'); return; }
    try {
      const res = await fetch(`${FB_DB}/${TE_PATH}/${br}/${encodeURIComponent(CUR.key)}.json`,
        { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(res.status);
      TE[br] = TE[br] || {};
      if (body) TE[br][CUR.key] = body; else delete TE[br][CUR.key];
      // 모든 지점으로 저장하면 이 지점만의 옛 값은 지움 (헷갈리지 않게)
      if (all && TE[TBR] && TE[TBR][CUR.key]) {
        await fetch(`${FB_DB}/${TE_PATH}/${TBR}/${encodeURIComponent(CUR.key)}.json`, { method: 'DELETE' });
        delete TE[TBR][CUR.key];
      }
      if (body && !PICK.includes(CUR.key)) { PICK.push(CUR.key); savePick(); }
      glog('teSave', { br, key: CUR.key });
      showToast(body ? `✅ 저장됨 — ${all ? '모든 지점' : BR_NAME[TBR]}` : '↩️ 원래대로 저장됨');
      updCounts(); refreshLb(); teClose();
    } catch (e) {
      glog('teSaveFail', { msg: String(e.message) });
      alert('⚠️ 저장 실패 — 인터넷·로그인 확인 후 다시 (' + e.message + ')');
    }
  };
  window.teReset = async () => {
    if (!CUR) return;
    document.getElementById('tePrice').value = ''; document.getElementById('teTitle').value = '';
    readInputs();
    const br = eff(CUR.key) ? eff(CUR.key)._br : TBR;
    document.getElementById('teAll').checked = br === 'ALL';
    PICK = PICK.filter(k => k !== CUR.key); savePick();
    await teSave();
  };
  window.teAddPick = () => {
    if (!CUR) return;
    if (!PICK.includes(CUR.key)) { PICK.push(CUR.key); savePick(); }
    showToast('🧺 인쇄할 것에 담김 — 🏷️ 고친 가격표에서 인쇄');
  };

  // ---------- 인쇄 (숨긴 iframe — 사진이 다 뜬 뒤 인쇄) ----------
  function printHtml(bodyHtml, extraCss) {
    const old = document.getElementById('tePrintFrame'); if (old) old.remove();
    const f = document.createElement('iframe');
    f.id = 'tePrintFrame';
    f.style.cssText = 'position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0';
    document.body.appendChild(f);
    const d = f.contentDocument;
    d.open();
    d.write(`<!doctype html><html><head><meta charset="utf-8"><style>
      @page{size:letter;margin:0.25in} html,body{margin:0;padding:0;background:#fff}
      img{display:block} ${extraCss || ''}</style></head><body>${bodyHtml}</body></html>`);
    d.close();
    const imgs = [...d.images];
    Promise.all(imgs.map(im => im.complete ? 1 : new Promise(r => { im.onload = im.onerror = r; }))).then(() => {
      setTimeout(() => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { alert('인쇄 창을 못 열었어요: ' + e.message); } }, 150);
    });
  }
  async function tagsHtml(keys) {
    const out = [];
    for (const k of keys) {
      const rec = eff(k); if (!rec || !rec.c) continue;
      const P = await pageData(rec.d, rec.p);
      const c = tagCanvas(P, rec);
      out.push(`<img class="t" src="${c.toDataURL('image/png')}" style="width:${(c.width / P.dpi).toFixed(3)}in;height:${(c.height / P.dpi).toFixed(3)}in">`);
    }
    return out.join('');
  }
  const TAG_CSS = '.t{display:inline-block;margin:0 0.04in 0.04in 0;vertical-align:top;break-inside:avoid;outline:1px dashed #999}';
  window.tePrintOne = async () => {
    if (!CUR) return;
    readInputs();
    const P = CUR.P, c = tagCanvas(P, CUR.rec);
    glog('tePrint', { n: 1 });
    printHtml(`<img class="t" src="${c.toDataURL('image/png')}" style="width:${(c.width / P.dpi).toFixed(3)}in;height:${(c.height / P.dpi).toFixed(3)}in">`, TAG_CSS);
  };
  window.tePrintPicked = async () => {
    const keys = PICK.filter(k => eff(k));
    if (!keys.length) { alert('고른 가격표가 없습니다'); return; }
    glog('tePrint', { n: keys.length });
    showToast('🖨️ 인쇄 준비 중…');
    printHtml(await tagsHtml(keys), TAG_CSS);
  };
  window.tePrintPage = async () => {
    const item = LB_LIST[LB_IDX]; if (!item) return;
    glog('tePrintPage');
    const { c } = await composite(item.id, item.page);
    printHtml(`<img src="${c.toDataURL('image/jpeg', 0.95)}" style="width:8in;max-height:10.4in;object-fit:contain;margin:0 auto">`);
  };
  // 예전 '인쇄 모음' (페이지 여러 장) 도 같은 방식으로 — 고친 가격 들어간 사진으로
  window.printBag = async function () {
    if (!BAG.length) { alert('인쇄할 페이지가 없습니다. 먼저 페이지를 선택하세요.'); return; }
    await loadShared(); await loadTE(true);
    const layout = parseInt(document.getElementById('layoutSel').value, 10) || 1;
    showToast('🖨️ 인쇄 준비 중…');
    const cells = [];
    for (const it of BAG) { const { c } = await composite(it.id, it.page); cells.push(c.toDataURL('image/jpeg', 0.92)); }
    const cols = layout >= 4 ? 2 : 1, rows = Math.ceil(layout / cols);
    const pages = [];
    for (let i = 0; i < cells.length; i += layout) {
      pages.push(`<div class="pg">${cells.slice(i, i + layout).map(s => `<div class="cl"><img src="${s}"></div>`).join('')}</div>`);
    }
    glog('printBag', { n: BAG.length });
    printHtml(pages.join(''), `.pg{width:8in;height:10.45in;display:grid;grid-template-columns:repeat(${cols},1fr);grid-template-rows:repeat(${rows},1fr);gap:0.08in;page-break-after:always;break-after:page}
      .cl{display:flex;align-items:center;justify-content:center;overflow:hidden}.cl img{max-width:100%;max-height:100%;object-fit:contain}`);
  };

  // ---------- 고친 가격표 목록 ----------
  window.teOpenList = async () => {
    await loadTE(true);
    document.getElementById('teLBr').value = TBR;
    ldlg.classList.add('show');
    renderList();
  };
  window.tePickAll = on => { PICK = on ? allKeys() : []; savePick(); renderList(); };
  async function renderList() {
    const keys = allKeys().sort((a, b) => (eff(b).at || 0) - (eff(a).at || 0));
    const box = document.getElementById('teList');
    document.getElementById('tePN').textContent = PICK.filter(k => eff(k)).length;
    if (!keys.length) { box.innerHTML = '<div style="color:#64748b;padding:14px">아직 고친 가격표가 없습니다 — 페이지에서 가격표를 눌러 고치세요</div>'; return; }
    box.innerHTML = keys.map(k => {
      const r = eff(k), on = PICK.includes(k);
      const d = DESIGNS.find(x => x.id === r.d);
      return `<div class="te-card${on ? ' on' : ''}" data-k="${escHtml(k)}"><img alt=""><span class="ck">${on ? '✓' : ''}</span>
        <button class="op" data-open="1">페이지 열기</button>
        <div class="nm">${escHtml(r.price || '')} ${escHtml(r.title || '')}</div>
        <div class="sub">${r._br === 'ALL' ? '모든 지점' : BR_NAME[TBR]} · ${escHtml((d && d.title) || r.d)} p${r.p} · ${escHtml(r.by || '')} ${fmtD(r.at)}</div></div>`;
    }).join('');
    box.querySelectorAll('.te-card').forEach(card => {
      const k = card.dataset.k;
      card.onclick = e => {
        if (e.target.dataset.open) { openFromList(k); return; }
        PICK = PICK.includes(k) ? PICK.filter(x => x !== k) : [...PICK, k]; savePick();
        card.classList.toggle('on'); card.querySelector('.ck').textContent = PICK.includes(k) ? '✓' : '';
        document.getElementById('tePN').textContent = PICK.filter(x => eff(x)).length;
      };
    });
    for (const card of box.querySelectorAll('.te-card')) {   // 작은 사진은 하나씩 그림
      const r = eff(card.dataset.k);
      try { const P = await pageData(r.d, r.p); const c = tagCanvas(P, r); const s = document.createElement('canvas');
        const sc = 300 / c.width; s.width = 300; s.height = Math.round(c.height * sc); s.getContext('2d').drawImage(c, 0, 0, s.width, s.height);
        card.querySelector('img').src = s.toDataURL('image/jpeg', 0.85); } catch (e) {}
    }
  }
  async function openFromList(k) {
    const r = eff(k); if (!r) return;
    ldlg.classList.remove('show');
    openLb(r.d, r.p);
  }



  // ---------- 인쇄 페이지 만들기: 가격표 한 장씩 복사해서 한 페이지에 모아 인쇄 ----------
  let SHEET = JSON.parse(localStorage.getItem('kmTagSheet') || '[]');   // [{ d, p, c, key }]
  // 인쇄 페이지 보관함: 만든 인쇄 페이지는 자동 저장 → 다시 열기·고치기·새로 만들기 (지점별, 모든 기기에서 보임)
  const SH_PATH = 'price-tag-sessions/tag-sheets';
  let SHEET_ID = localStorage.getItem('kmTagSheetId') || '', SHEET_NAME = localStorage.getItem('kmTagSheetName') || '';
  let SHEETS = {}, SH_T = null;
  const shDate = t => { const d = new Date(t); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0'); };
  const newSheetName = () => { const d = new Date(); return `${BR_NAME[TBR]} ${d.getMonth() + 1}/${d.getDate()} 인쇄 #${Object.keys(SHEETS).length + 1}`; };
  const saveSheet = () => {
    localStorage.setItem('kmTagSheet', JSON.stringify(SHEET)); updSheetN();
    clearTimeout(SH_T); SH_T = setTimeout(pushSheet, 600);   // 고칠 때마다 자동 저장
  };
  async function pushSheet(extra) {
    if (!SHEET.length && !SHEET_ID) return;
    if (!SHEET_ID) { SHEET_ID = Date.now().toString(36); localStorage.setItem('kmTagSheetId', SHEET_ID); }
    if (!SHEET_NAME) { SHEET_NAME = newSheetName(); localStorage.setItem('kmTagSheetName', SHEET_NAME); }
    const old = SHEETS[SHEET_ID] || {};
    const body = Object.assign({ name: SHEET_NAME, items: SHEET, n: SHEET.length, br: TBR, by: ME.name || '?', at: Date.now(), made: old.made || Date.now(), printed: old.printed || 0 }, extra || {});
    SHEETS[SHEET_ID] = body;
    try {
      const r = await fetch(`${FB_DB}/${SH_PATH}/${TBR}/${SHEET_ID}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (!r.ok) throw new Error(r.status);
      setSaved('✅ 자동 저장됨 ' + shDate(body.at));
    } catch (e) { setSaved('⚠️ 저장 실패 — 인터넷·로그인 확인 (이 기기엔 남아 있음)'); }
  }
  function setSaved(t) { const el = document.getElementById('teShSaved'); if (el) el.textContent = t; }
  async function loadSheets() {
    try { const r = await fetch(`${FB_DB}/${SH_PATH}/${TBR}.json?t=${Date.now()}`, { cache: 'no-store' }); if (r.ok) SHEETS = (await r.json()) || {}; } catch (e) {}
    return SHEETS;
  }
  const sfab = document.createElement('button'); sfab.id = 'teSFab';
  sfab.innerHTML = '🖨️ 인쇄 페이지 <span id="teSN">0</span>';
  sfab.onclick = () => teOpenSheet();
  document.body.appendChild(sfab);
  function updSheetN() { const n = document.getElementById('teSN'); if (n) n.textContent = SHEET.length; }
  updSheetN();
  async function copyTag(item, c, n) {
    for (let i = 0; i < (n || 1); i++) SHEET.push({ d: item.id, p: item.page, c, key: keyOf(item.id, item.page, c) });
    saveSheet();
    showToast(`📋 복사됨 → 인쇄 페이지 ${SHEET.length}장`);
    glog('sheetAdd', { n: n || 1 });
  }
  document.getElementById('teInlCopy').onclick = async e => {
    e.stopPropagation();
    if (!INL) return;
    const { item, rec } = INL;
    await commitInline();
    copyTag(item, rec.c, 1);
  };
  // 오른쪽 클릭(캔바처럼) → 복사 메뉴
  const ctx = document.createElement('div'); ctx.id = 'teCtx';
  ctx.innerHTML = `<button data-n="1">📋 이 가격표 복사 → 인쇄 페이지</button><button data-n="2">📋 2장 복사</button><button data-n="4">📋 4장 복사</button><button data-open="1">🖨️ 인쇄 페이지 열기</button>`;
  document.body.appendChild(ctx);
  let CTX_T = null;
  document.getElementById('lbStage').addEventListener('contextmenu', async e => {
    const item = LB_LIST[LB_IDX]; if (!item) return;
    const img = document.getElementById('lbImg'), ir = img.getBoundingClientRect();
    const fx = (e.clientX - ir.left) / ir.width, fy = (e.clientY - ir.top) / ir.height;
    if (fx < 0 || fy < 0 || fx > 1 || fy > 1) return;
    e.preventDefault();
    const P = await pageData(item.id, item.page);
    CTX_T = { item, c: cellAt(P, Math.round(fx * P.W), Math.round(fy * P.H)) };
    Object.assign(ctx.style, { display: 'block', left: Math.min(e.clientX, innerWidth - 250) + 'px', top: Math.min(e.clientY, innerHeight - 200) + 'px' });
  });
  ctx.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    ctx.style.display = 'none';
    if (b.dataset.open) { teOpenSheet(); return; }
    if (CTX_T) copyTag(CTX_T.item, CTX_T.c, +b.dataset.n);
  });
  document.addEventListener('mousedown', e => { if (!ctx.contains(e.target)) ctx.style.display = 'none'; }, true);
  document.addEventListener('keydown', e => {   // 선택된 가격표에서 Ctrl+C
    if (INL && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c' && !document.getElementById('teInlIn').value) { e.preventDefault(); document.getElementById('teInlCopy').click(); }
  }, true);

  // 레터 용지(8 x 10.5 인치 쓸 자리)에 실제 크기 그대로 줄줄이 채우기
  const PG_W = 8, PG_H = 10.5, GAP = 0.06;
  async function sheetLayout() {
    const out = [];
    for (let i = 0; i < SHEET.length; i++) {
      const it = SHEET[i];
      try {
        const P = await pageData(it.d, it.p);
        const rec = Object.assign({ c: it.c }, eff(it.key) || {}, { c: it.c });
        const cv = tagCanvas(P, rec);
        let w = cv.width / P.dpi, h = cv.height / P.dpi;
        if (w > PG_W || h > PG_H) { const k = Math.min(PG_W / w, PG_H / h); w *= k; h *= k; }
        out.push({ i, w, h, src: cv.toDataURL('image/jpeg', 0.93) });
      } catch (e) {}
    }
    const pages = []; let pg = [], x = 0, y = 0, rowH = 0;
    for (const t of out) {
      if (x > 0 && x + t.w > PG_W + 0.001) { x = 0; y += rowH + GAP; rowH = 0; }
      if (y > 0 && y + t.h > PG_H + 0.001) { pages.push(pg); pg = []; x = 0; y = 0; rowH = 0; }
      pg.push(Object.assign({ x, y }, t));
      x += t.w + GAP; rowH = Math.max(rowH, t.h);
    }
    if (pg.length) pages.push(pg);
    return pages;
  }
  const sdlg = document.createElement('div');
  sdlg.className = 'te-dlg'; sdlg.id = 'teSDlg';
  sdlg.innerHTML = `<div class="te-box" style="width:min(760px,100%)">
    <div class="te-hd"><b>🖨️ 인쇄 페이지 만들기</b><button class="te-x" onclick="document.getElementById('teSDlg').classList.remove('show')">×</button></div>
    <div class="te-shbar"><input id="teShName" placeholder="인쇄 페이지 이름" autocomplete="off"><span id="teShSaved"></span></div>
    <div class="te-lhd"><button onclick="teSheetNew()">＋ 새 인쇄 페이지</button><button onclick="teSheetBox()">📂 저장된 인쇄 페이지 <span id="teShCnt">0</span></button>
      <button onclick="teSheetClear()">🗑️ 모두 비우기</button><button class="pr" onclick="teSheetPrint()">🖨️ 인쇄 (<span id="teSPN">0</span>쪽)</button></div>
    <div id="teShBox" style="display:none"></div>
    <div class="te-tip">페이지에서 가격표를 누르고 <b>📋 이 가격표 복사</b> (또는 오른쪽 클릭) → 여기 모입니다. 실제 크기 그대로 종이에 채워집니다. ⊕ 한 장 더 · ✕ 빼기 · <b>고칠 때마다 자동 저장</b></div>
    <div class="te-sheet-wrap" id="teSheet"></div></div>`;
  document.body.appendChild(sdlg);
  sdlg.addEventListener('keydown', e => e.stopPropagation());
  sdlg.addEventListener('click', e => { if (e.target === sdlg) sdlg.classList.remove('show'); });
  window.teOpenSheet = async () => {
    sdlg.classList.add('show'); document.getElementById('teShBox').style.display = 'none';
    document.getElementById('teShName').value = SHEET_NAME || '';
    renderSheet();
    await loadSheets(); updShCnt();
    if (SHEET_ID && SHEETS[SHEET_ID]) setSaved('✅ 저장됨 ' + shDate(SHEETS[SHEET_ID].at));
    if (!SHEET_NAME) document.getElementById('teShName').placeholder = newSheetName();
  };
  const updShCnt = () => { const n = document.getElementById('teShCnt'); if (n) n.textContent = Object.keys(SHEETS).length; };
  document.getElementById('teShName').addEventListener('input', e => {
    SHEET_NAME = e.target.value.trim(); localStorage.setItem('kmTagSheetName', SHEET_NAME);
    clearTimeout(SH_T); SH_T = setTimeout(pushSheet, 800);
  });
  function setCurrent(id, sh) {
    SHEET_ID = id || ''; SHEET_NAME = sh ? sh.name || '' : ''; SHEET = sh ? (sh.items || []).slice() : [];
    localStorage.setItem('kmTagSheetId', SHEET_ID); localStorage.setItem('kmTagSheetName', SHEET_NAME);
    localStorage.setItem('kmTagSheet', JSON.stringify(SHEET)); updSheetN();
    document.getElementById('teShName').value = SHEET_NAME;
    document.getElementById('teShName').placeholder = newSheetName();
    setSaved(sh ? '✅ 저장됨 ' + shDate(sh.at) : '');
  }
  window.teSheetNew = async () => {   // 지금 것은 이미 자동 저장돼 있음 → 빈 새 페이지
    clearTimeout(SH_T); if (SHEET.length) await pushSheet();
    setCurrent('', null);
    document.getElementById('teShBox').style.display = 'none';
    renderSheet(); showToast('＋ 새 인쇄 페이지 — 가격표를 📋 복사해서 담으세요');
  };
  window.teSheetBox = async () => {
    const box = document.getElementById('teShBox');
    if (box.style.display !== 'none') { box.style.display = 'none'; return; }
    box.style.display = 'block'; box.innerHTML = '<div style="padding:8px;color:#475569">불러오는 중…</div>';
    await loadSheets(); updShCnt();
    const ids = Object.keys(SHEETS).sort((a, b) => (SHEETS[b].at || 0) - (SHEETS[a].at || 0));
    box.innerHTML = !ids.length ? '<div style="padding:10px;color:#475569">아직 저장된 인쇄 페이지가 없습니다</div>' :
      '<div class="te-shlist">' + ids.map(id => { const s = SHEETS[id];
        return `<div class="te-shit${id === SHEET_ID ? ' on' : ''}"><div class="nm">${(s.name || '이름 없음').replace(/</g, '&lt;')}</div>
          <div class="mt">${s.n || 0}장 · ${shDate(s.at || 0)} 저장${s.printed ? ' · 🖨️ ' + shDate(s.printed) + ' 인쇄' : ''} · ${(s.by || '').replace(/</g, '&lt;')}</div>
          <div class="bt"><button data-open="${id}">📂 열기·고치기</button><button data-copy="${id}">📄 복사해서 새로</button><button data-del="${id}">🗑️</button></div></div>`; }).join('') + '</div>';
    box.onclick = async e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.open) { clearTimeout(SH_T); if (SHEET.length && SHEET_ID !== b.dataset.open) await pushSheet(); setCurrent(b.dataset.open, SHEETS[b.dataset.open]); box.style.display = 'none'; renderSheet(); }
      else if (b.dataset.copy) { clearTimeout(SH_T); if (SHEET.length) await pushSheet(); const src = SHEETS[b.dataset.copy];
        setCurrent('', { name: (src.name || '') + ' (복사)', items: src.items || [] }); await pushSheet(); box.style.display = 'none'; renderSheet(); showToast('📄 복사본 만들었어요 — 고쳐서 쓰세요'); }
      else if (b.dataset.del) {
        const s = SHEETS[b.dataset.del];
        if (!confirm(`'${s.name || '이름 없음'}' 인쇄 페이지를 지울까요? (가격표 자체는 그대로, 되돌릴 수 없음)`)) return;
        try { await fetch(`${FB_DB}/${SH_PATH}/${TBR}/${b.dataset.del}.json`, { method: 'DELETE' }); } catch (er) {}
        delete SHEETS[b.dataset.del];
        if (b.dataset.del === SHEET_ID) setCurrent('', null), renderSheet();
        box.style.display = 'none'; teSheetBox();
      }
    };
  };
  window.tePickToSheet = () => {
    const keys = PICK.filter(k => eff(k));
    if (!keys.length) { alert('고른 가격표가 없습니다'); return; }
    for (const k of keys) { const r = eff(k); SHEET.push({ d: r.d, p: r.p, c: r.c, key: k }); }
    saveSheet(); ldlg.classList.remove('show'); teOpenSheet();
    showToast(`📋 ${keys.length}장 담음 → 인쇄 페이지`);
  };
  window.teSheetClear = () => { if (SHEET.length && confirm('이 인쇄 페이지의 가격표를 모두 뺄까요?')) { SHEET = []; saveSheet(); renderSheet(); } };
  async function renderSheet() {
    const box = document.getElementById('teSheet');
    if (!SHEET.length) { box.innerHTML = '<div style="padding:18px;color:#475569;background:#fff;border-radius:8px">아직 비어 있습니다 — 갤러리 페이지에서 가격표를 누르고 📋 이 가격표 복사</div>'; document.getElementById('teSPN').textContent = 0; return; }
    box.innerHTML = '<div style="padding:10px;color:#475569">준비 중…</div>';
    const pages = await sheetLayout();
    document.getElementById('teSPN').textContent = pages.length;
    const pw = Math.min(660, box.clientWidth - 30 || 660), sc = pw / 8.5;
    box.innerHTML = pages.map((pg, n) => `<div class="te-pg" style="width:${pw}px;height:${11 * sc}px">${pg.map(t =>
      `<div class="it" style="left:${(0.25 + t.x) * sc}px;top:${(0.25 + t.y) * sc}px;width:${t.w * sc}px;height:${t.h * sc}px"><img src="${t.src}"><button class="dup" data-dup="${t.i}" title="한 장 더">+</button><button class="rm" data-rm="${t.i}" title="빼기">✕</button></div>`).join('')}
      <div style="position:absolute;right:6px;bottom:4px;font:600 11px system-ui;color:#94a3b8">${n + 1} / ${pages.length}</div></div>`).join('');
    box.onclick = e => {
      const rm = e.target.dataset.rm, dup = e.target.dataset.dup;
      if (rm != null) { SHEET.splice(+rm, 1); saveSheet(); renderSheet(); }
      else if (dup != null) { SHEET.splice(+dup + 1, 0, Object.assign({}, SHEET[+dup])); saveSheet(); renderSheet(); }
    };
  }
  window.teSheetPrint = async () => {
    if (!SHEET.length) { alert('인쇄 페이지가 비어 있습니다'); return; }
    showToast('🖨️ 인쇄 준비 중…');
    const pages = await sheetLayout();
    glog('sheetPrint', { n: SHEET.length, pages: pages.length });
    clearTimeout(SH_T); pushSheet({ printed: Date.now() });   // 인쇄한 것도 보관함에 남음
    printHtml(pages.map(pg => `<div class="pg">${pg.map(t =>
      `<img src="${t.src}" style="position:absolute;left:${t.x.toFixed(3)}in;top:${t.y.toFixed(3)}in;width:${t.w.toFixed(3)}in;height:${t.h.toFixed(3)}in;outline:1px dashed #999">`).join('')}</div>`).join(''),
      '.pg{position:relative;width:8in;height:10.5in;page-break-after:always;break-after:page;overflow:hidden}.pg:last-child{page-break-after:auto;break-after:auto}');
  };
  // ---------- 예전 떠 있는 가격 박스 → 새 방식으로 옮기기 (한 번) ----------
  // 예전 박스는 전 지점 공용이었으므로 '모든 지점' 값으로. 옮긴 뒤 원본은 backup 에 보관하고 지움
  async function migrateLegacy() {
    if (!ME.canEdit) return;
    const keys = Object.keys(OVERLAYS).filter(k => (OVERLAYS[k] || []).length && SHARED_META[k]);
    for (const k of keys) {
      const i = k.lastIndexOf(':'), id = k.slice(0, i), pg = +k.slice(i + 1);
      if (!DESIGNS.find(d => d.id === id)) continue;
      try {
        const P = await pageData(id, pg);
        const orig = { list: OVERLAYS[k], by: SHARED_META[k].by || '', at: SHARED_META[k].at || 0 };
        for (const ov of OVERLAYS[k]) {
          const fs = (ov.fontSize || 0.1) * P.W;
          const cx = ov.w ? (ov.x + ov.w / 2) * P.W : ov.x * P.W + fs * String(ov.text || '').length * 0.3;
          const cy = ov.h ? (ov.y + ov.h / 2) * P.H : ov.y * P.H + fs * 0.6;
          const c = cellAt(P, Math.round(cx), Math.round(cy)), key = keyOf(id, pg, c);
          if ((TE.ALL || {})[key]) continue;
          const det = detect(P, c); if (!det.pb) continue;
          const body = { d: id, p: pg, c, pb: det.pb, tb: det.tb || null, tl: det.tl || null, pc: det.pc, sup: det.sup || 0,
            price: fmtPrice(ov.text), title: '', by: orig.by || '?', at: orig.at || Date.now() };
          const r = await fetch(`${FB_DB}/${TE_PATH}/ALL/${encodeURIComponent(key)}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
          if (!r.ok) throw new Error(r.status);
          TE.ALL = TE.ALL || {}; TE.ALL[key] = body;
        }
        await fetch(`${FB_DB}/price-tag-sessions/gallery-overlays-backup/${id}/p${pg}.json`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(orig) });
        const d = await fetch(`${FB_DB}/${SHARED_PATH}/${id}/p${pg}.json`, { method: 'DELETE' });
        if (d.ok) { delete OVERLAYS[k]; delete SHARED_META[k]; saveOverlaysLocal(); }
        glog('migrated', { k });
      } catch (e) { glog('migrateFail', { k, msg: String(e.message) }); }
    }
    updCounts(); markEditedCards();
  }
  // 갤러리 목록 작은 사진에도 '🏷️ N' 표시
  const _mark = markEditedCards;
  markEditedCards = function () { _mark(); badgeThumbs(); };
  window.flattenPage = async (id, page) => (await composite(id, page)).c;   // 예전 인쇄도 로고 줄인 사진으로
  window.__te = { tagCanvas, get RAW_OCR() { return RAW_OCR; }, readText, ocrWorker, DET, logoBox, findLogos, shrinkLogo, zoneAt, photoRects, photoAt, setPhoto, ensurePhotos, PIMG, cellAt, detect, grow, trim, textLike, pageData, composite, tagCanvas, eff, get TE() { return TE; }, loadTE, recsForPage };
  (async () => {
    await loadTE(true);
    for (let i = 0; i < 60 && !ME.uid; i++) await new Promise(r => setTimeout(r, 150));
    await loadShared();
    await migrateLegacy();
    refreshLb();
  })();
})();
