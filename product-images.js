/* ============================================================
   product-images.js  —  window.kmImg
   주문 센터(index.html 등) 상품 카드의 "직원이 직접 올린 사진" 모듈.
   - 사진 없는 상품에 📷 촬영 / 📁 파일 / 🔗 URL / Ctrl+V 붙여넣기로 사진 추가
   - Firebase Storage 업로드 → URL 을 RTDB productImages/{vendor}/{id} 에 저장
     (Storage 실패 시 base64 dataURL 폴백 → 항상 동작)
   - 공유 주문이라 모두가 같은 사진을 봄. recommend.js 와 같은 패턴.
   2026-06-28 신규.
   ============================================================ */
(function(){
  const PATH = 'productImages';
  let FB = null;          // { db, ref, set, get, onValue, remove, storage, sRef, uploadBytes, getDownloadURL }
  let MAP = {};           // MAP[vendor][fbKey(id)] = url | dataURL
  // Firebase RTDB keys may not contain . # $ [ ] / — FAF/AAF ids like
  // "15.42000" would make every photo save throw. Same encoding as
  // recommend.js fbKey: percent-encode, identity for normal ids, idempotent.
  function fbKey(id){
    return String(id).replace(/[.#$\[\]\/]|%(?![0-9A-Fa-f]{2})/g,
      function(ch){ return '%' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'); });
  }
  let onChange = null;
  let cur = { vendor:'', id:'', name:'' };
  let pending = null;     // { kind:'blob'|'url', blob?, dataUrl?, url? }

  /* ---------- init / sync ---------- */
  function init(fb){ FB = fb; ensureModal(); }
  function subscribe(cb){ onChange = cb; load(); }

  function load(){
    if (!FB || !FB.onValue) return;
    try {
      FB.onValue(FB.ref(FB.db, PATH), function(snap){
        MAP = snap.val() || {};
        applyAllFixes();   // 🔢 품번·바코드 정정을 상품 목록에 얹는다
        if (typeof onChange === 'function') { try { onChange(); } catch(e){} }
      });
    } catch(e){ console.warn('[kmImg] load failed', e); }
  }

  function get(vendor, id){
    try { const u = (MAP[vendor] && MAP[vendor][fbKey(id)]); return (typeof u === 'string') ? u : ''; } catch(e){ return ''; }
  }

  /* ---------- 🔢 품번·바코드 정정 (2026-12-15) ----------
     사장님: "인보이스 비교할 때 벤더 제품번호와 바코드 번호가 중요하니 꼭 들어가게 해주고,
              틀린 번호는 내가 수정할 수 있게 해줘. 틈날 때마다 내가 점검해 고칠 수 있게."
     ✏️ 창에서 벤더 품번과 바코드를 고쳐 저장하면 모든 기기에 바로 반영된다.
     저장 위치: productImages/_fix/{vendor}/{id} = { barcode, code, by, ts }
       · 사진과 같은 곳 아래라 새 DB 규칙이 필요 없다 ('_fix' 는 벤더 이름과 겹치지 않는다)
       · 상품의 열쇠(id)는 바꾸지 않는다 — 장바구니·추천·사진이 모두 id 로 묶여 있어서.
         고친 품번은 p.vcode 로 얹어 화면과 주문서에 보여 준다.
     고친 값은 Claude 가 주기적으로 products.js 에 옮겨 적는다(그때 _fix 항목은 지워도 된다). */
  const FIXKEY = '_fix';
  // 벤더 전용 페이지(한미·리브로스·위스메텍)는 VENDORS 가 없고 자기 PRODUCTS 배열만 있다 — register 로 알려 준다
  const REG = {};
  function register(vendor, products){ if (vendor && products) { REG[vendor] = { products: products }; applyAllFixes(); } }
  function vend(v){ try { return REG[v] || (typeof VENDORS !== 'undefined' && VENDORS[v]) || (window.VENDORS && window.VENDORS[v]) || null; } catch(e){ return null; } }
  function fixOf(vendor, id){ try { const f = MAP[FIXKEY] && MAP[FIXKEY][vendor] && MAP[FIXKEY][vendor][fbKey(id)]; return (f && typeof f === 'object') ? f : null; } catch(e){ return null; } }
  /** 바코드 상태: 'empty' | 'ok'(12·13자리, 검증 자릿수 맞음) | 'len'(자릿수 이상) | 'bad'(검증 자릿수 틀림) */
  function bcState(s){
    const b = String(s == null ? '' : s).replace(/\D/g, '');
    if (!b) return 'empty';
    if (b.length !== 12 && b.length !== 13) return 'len';
    // 880…(한국)·45/49…(일본) 로 시작하는 12자리는 13자리 바코드에서 마지막 자리가 빠진 옛 코드다.
    // 열 번에 한 번은 검증 숫자가 우연히 맞아 떨어지므로 자릿수로 먼저 걸러 낸다.
    if (b.length === 12 && /^(880|45|49)/.test(b)) return 'len';
    const t = b.length === 13 ? b : '0' + b;
    let sum = 0; for (let i = 0; i < 12; i++) sum += (+t[i]) * (i % 2 ? 3 : 1);
    return ((10 - sum % 10) % 10) === +t[12] ? 'ok' : 'bad';
  }
  /** 정정 내용을 상품 목록에 얹는다. 원래 값은 _bc0 에 한 번만 보관(정정을 지우면 되돌아온다). */
  function applyFixTo(products, fixes){
    let n = 0;
    (products || []).forEach(function(p){
      if (!p) return;
      const f = fixes && fixes[fbKey(p.id)];
      if (p._bc0 === undefined) p._bc0 = p.barcode || '';
      if (f && typeof f === 'object'){
        p.barcode = (typeof f.barcode === 'string') ? f.barcode : p._bc0;
        p.vcode   = (typeof f.code === 'string' && f.code && f.code !== String(p.id)) ? f.code : '';
        p._fixed  = 1; n++;
      } else if (p._fixed){
        p.barcode = p._bc0; p.vcode = ''; p._fixed = 0;
      }
    });
    return n;
  }
  function applyAllFixes(){
    try {
      const F = MAP[FIXKEY] || {};
      const names = {}; Object.keys(F).forEach(function(v){ names[v] = 1; });
      try { if (typeof VENDORS !== 'undefined') Object.keys(VENDORS).forEach(function(v){ names[v] = 1; }); } catch(e){}
      Object.keys(REG).forEach(function(v){ names[v] = 1; });
      Object.keys(names).forEach(function(v){ const o = vend(v); if (o && o.products) applyFixTo(o.products, F[v] || null); });
    } catch(e){ console.warn('[kmImg] fix apply', e); }
  }
  function canFix(){
    try {
      const m = JSON.parse(localStorage.getItem('chat.me') || 'null') || {};
      return /OWNER|EXECUTIVE|MANAGER|SUPERVISOR/.test(String(m.role || '').toUpperCase()) || m.isManager === true;
    } catch(e){ return false; }
  }
  function meName(){ try { return (JSON.parse(localStorage.getItem('chat.me') || 'null') || {}).name || ''; } catch(e){ return ''; } }

  /* ---------- card overlay button ---------- */
  function btnHtml(vendor, id, hasImg){
    const v = String(vendor).replace(/'/g,'');
    const i = String(id).replace(/'/g,'');
    const cls = hasImg ? 'kmimg-btn has' : 'kmimg-btn';
    const label = hasImg ? '✏️' : '📷';
    const title = hasImg ? '사진 교체 · 품번/바코드 수정' : '사진 추가 · 품번/바코드 수정';
    return '<button class="'+cls+'" title="'+title+'" onclick="event.stopPropagation();window.kmImg.openModal(\''+v+'\',\''+i+'\')">'+label+'</button>';
  }

  /* ---------- image compression ---------- */
  function compress(srcDataUrl, maxDim, quality){
    return new Promise(function(resolve, reject){
      const img = new Image();
      img.onload = function(){
        let w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h){ reject(new Error('빈 이미지')); return; }
        const scale = Math.min(1, maxDim / Math.max(w, h));
        w = Math.round(w*scale); h = Math.round(h*scale);
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#ffffff'; ctx.fillRect(0,0,w,h);
        ctx.drawImage(img, 0, 0, w, h);
        try {
          c.toBlob(function(blob){
            const dataUrl = c.toDataURL('image/jpeg', quality);
            resolve({ blob: blob, dataUrl: dataUrl });
          }, 'image/jpeg', quality);
        } catch(e){ reject(e); }   // tainted canvas (CORS)
      };
      img.onerror = function(){ reject(new Error('이미지 로드 실패')); };
      // 같은 출처/ dataURL 은 그대로, 외부 URL 은 CORS 시도
      if (/^https?:/i.test(srcDataUrl)) img.crossOrigin = 'anonymous';
      img.src = srcDataUrl;
    });
  }

  function fileToDataUrl(file){
    return new Promise(function(resolve, reject){
      const r = new FileReader();
      r.onload = function(){ resolve(r.result); };
      r.onerror = reject;
      r.readAsDataURL(file);
    });
  }

  async function setPendingFromDataUrl(dataUrl){
    try {
      const out = await compress(dataUrl, 500, 0.72);
      pending = { kind:'blob', blob: out.blob, dataUrl: out.dataUrl };
      showPreview(out.dataUrl);
    } catch(e){
      toast('이미지 처리 실패: ' + (e.message||e), true);
    }
  }

  async function setPendingFromUrl(url){
    url = String(url||'').trim();
    if (!/^https?:\/\//i.test(url)){ toast('http(s) 로 시작하는 이미지 주소를 넣어주세요', true); return; }
    // CORS 허용되면 압축·재호스팅, 막히면 URL 그대로 저장(표시는 됨)
    try {
      const out = await compress(url, 500, 0.72);
      pending = { kind:'blob', blob: out.blob, dataUrl: out.dataUrl };
      showPreview(out.dataUrl);
    } catch(e){
      pending = { kind:'url', url: url };
      showPreview(url);
    }
  }

  /* ---------- save / delete ---------- */
  async function saveFix(){
    // 번호 칸이 바뀌었을 때만 쓴다. 반환: true = 저장함
    if (!canFix() || !modalEl) return false;
    const codeEl = modalEl.querySelector('#kmimg-code'), bcEl = modalEl.querySelector('#kmimg-bc');
    if (!codeEl || !bcEl) return false;
    const code = String(codeEl.value || '').trim(), bc = String(bcEl.value || '').replace(/[\s-]/g, '');
    if (code === cur.code0 && bc === cur.bc0) return false;
    if (bc && /\D/.test(bc)) throw new Error('바코드는 숫자만 넣어 주세요');
    const st = bcState(bc);
    if ((st === 'len' || st === 'bad') && !window.confirm(
        (st === 'len' ? '바코드 자릿수가 맞지 않습니다 (' + bc.length + '자리 — 마지막 자리가 빠졌을 수 있습니다).' : '바코드 마지막 자리(검증 숫자)가 맞지 않습니다 — 한 자리 잘못 들어갔을 수 있습니다.')
        + '\n그래도 이대로 저장할까요?')) throw new Error('저장 취소');
    const rec = { barcode: bc, code: code || String(cur.id), by: meName(), ts: Date.now() };
    await FB.set(FB.ref(FB.db, PATH + '/' + FIXKEY + '/' + cur.vendor + '/' + fbKey(cur.id)), rec);
    if (!MAP[FIXKEY]) MAP[FIXKEY] = {};
    if (!MAP[FIXKEY][cur.vendor]) MAP[FIXKEY][cur.vendor] = {};
    MAP[FIXKEY][cur.vendor][fbKey(cur.id)] = rec;
    applyAllFixes();
    return true;
  }
  async function save(){
    if (!cur.vendor || !cur.id){ toast('상품 정보 없음', true); return; }
    if (!pending){
      // 📷 사진 없이 품번·바코드만 고친 경우
      setBusy(true);
      try {
        const did = await saveFix();
        if (!did){ toast('바뀐 내용이 없습니다 — 사진을 고르거나 번호를 고쳐 주세요', true); return; }
        if (typeof onChange === 'function') onChange();
        closeModal(); toast('품번·바코드 저장됨 ✓');
      } catch(e){ toast('저장 실패: ' + (e.message||e), true); }
      finally { setBusy(false); }
      return;
    }
    setBusy(true);
    let finalUrl = '';
    try {
      if (pending.kind === 'url'){
        finalUrl = pending.url;                                  // 외부 URL 그대로
      } else if (pending.kind === 'blob'){
        // 1순위 Storage 업로드 → URL
        if (FB && FB.storage && FB.sRef && FB.uploadBytes && FB.getDownloadURL && pending.blob){
          try {
            const path = 'product-images/' + cur.vendor + '/' + fbKey(cur.id) + '.jpg';
            const r = FB.sRef(FB.storage, path);
            await FB.uploadBytes(r, pending.blob, { contentType:'image/jpeg' });
            finalUrl = await FB.getDownloadURL(r);
          } catch(se){
            console.warn('[kmImg] storage 실패 → base64 폴백', se);
          }
        }
        if (!finalUrl) finalUrl = pending.dataUrl;               // 폴백: base64 RTDB 저장
      }
      if (!finalUrl){ throw new Error('저장할 이미지 없음'); }
      await FB.set(FB.ref(FB.db, PATH + '/' + cur.vendor + '/' + fbKey(cur.id)), finalUrl);
      // 로컬 즉시 반영(스냅샷 도착 전)
      if (!MAP[cur.vendor]) MAP[cur.vendor] = {};
      MAP[cur.vendor][fbKey(cur.id)] = finalUrl;
      let fixed = false; try { fixed = await saveFix(); } catch(fe){ toast('사진은 저장, 번호는 저장 안 됨: ' + (fe.message||fe), true); }
      if (typeof onChange === 'function') onChange();
      closeModal();
      toast(fixed ? '사진·번호 저장됨 ✓' : '사진 저장됨 ✓');
    } catch(e){
      toast('저장 실패: ' + (e.message||e), true);
    } finally {
      setBusy(false);
    }
  }

  async function del(){
    if (!cur.vendor || !cur.id) return;
    if (!confirm('이 상품 사진을 삭제할까요?')) return;
    setBusy(true);
    try {
      await FB.remove(FB.ref(FB.db, PATH + '/' + cur.vendor + '/' + fbKey(cur.id)));
      if (MAP[cur.vendor]) delete MAP[cur.vendor][fbKey(cur.id)];
      if (typeof onChange === 'function') onChange();
      closeModal();
      toast('삭제됨');
    } catch(e){ toast('삭제 실패: ' + (e.message||e), true); }
    finally { setBusy(false); }
  }

  /* ---------- modal UI ---------- */
  let modalEl = null;
  function ensureModal(){
    if (modalEl) return;
    const style = document.createElement('style');
    style.textContent = [
      '.kmimg-btn{position:absolute;top:4px;right:4px;z-index:6;width:30px;height:30px;border-radius:8px;border:none;',
        'background:transparent;color:#fff;font-size:18px;line-height:30px;text-align:center;cursor:pointer;padding:0;filter:drop-shadow(0 1px 2px rgba(0,0,0,.6))}',
      '.kmimg-btn.has{background:transparent}',
      '.kmimg-btn:hover{transform:scale(1.18)}',
      '.kmimg-overlay{position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px}',
      '.kmimg-box{background:#fff;border-radius:14px;max-width:380px;width:100%;padding:18px;box-shadow:0 10px 40px rgba(0,0,0,.3);font-family:inherit}',
      '.kmimg-title{font-size:17px;font-weight:800;color:#111;margin-bottom:2px}',
      '.kmimg-sub{font-size:12px;color:#666;margin-bottom:10px;word-break:break-word}',
      '.kmimg-preview{width:100%;height:160px;border:2px dashed #d1d5db;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#9ca3af;font-size:13px;overflow:hidden;background:#fafafa;margin-bottom:12px}',
      '.kmimg-preview img{max-width:100%;max-height:100%;object-fit:contain}',
      '.kmimg-row{display:flex;gap:8px;margin-bottom:9px}',
      '.kmimg-row button{flex:1;padding:10px 6px;border-radius:8px;border:1px solid #d1d5db;background:#f3f4f6;font-size:13px;font-weight:700;cursor:pointer;font-family:inherit}',
      '.kmimg-row input{flex:1;padding:9px 10px;border-radius:8px;border:1px solid #d1d5db;font-size:13px;font-family:inherit;min-width:0}',
      '.kmimg-row .primary{background:#1a5c3a;color:#fff;border-color:#1a5c3a}',
      '.kmimg-row .danger{background:#fff;color:#dc2626;border-color:#f3b4b4}',
      '.kmimg-hint{font-size:11px;color:#9ca3af;text-align:center;margin:2px 0 12px}',
      '.kmimg-box.busy{opacity:.5;pointer-events:none}',
      '.kmimg-fix{border-top:1px solid #e5e7eb;margin:4px 0 10px;padding-top:10px}',
      '.kmimg-fix label{display:block;font-size:11.5px;font-weight:800;color:#374151;margin:0 0 3px}',
      '.kmimg-fix input{width:100%;padding:9px 10px;border-radius:8px;border:1px solid #d1d5db;font-size:15px;font-family:ui-monospace,Menlo,Consolas,monospace;letter-spacing:.4px;margin-bottom:8px;box-sizing:border-box}',
      '.kmimg-fix input:disabled{background:#f3f4f6;color:#6b7280}',
      '.kmimg-bcrow{display:flex;gap:8px;align-items:flex-start}',
      '.kmimg-bcrow input{flex:1;min-width:0}',
      '.kmimg-bcrow button{flex:0 0 auto;padding:9px 11px;border-radius:8px;border:1px solid #1a5c3a;background:#1a5c3a;color:#fff;font-size:13px;font-weight:800;cursor:pointer;font-family:inherit;white-space:nowrap}',
      '.kmimg-bcrow button.on{background:#b91c1c;border-color:#b91c1c}',
      '.kmimg-bcrow button:disabled{opacity:.45}',
      '.kmimg-scanbox{position:relative;height:150px;border-radius:10px;overflow:hidden;background:#000;margin:0 0 8px}',
      '.kmimg-scanbox video{width:100%;height:100%;object-fit:cover;display:block}',
      '.kmimg-scanbox i{position:absolute;left:8%;right:8%;top:50%;height:2px;background:#ef4444;box-shadow:0 0 6px #ef4444}',
      '.kmimg-scanbox span{position:absolute;left:0;right:0;bottom:5px;text-align:center;color:#fff;font-size:11px;font-weight:700;text-shadow:0 1px 3px #000}',
      '.kmimg-bcst{font-size:11.5px;font-weight:700;margin:-4px 0 6px;min-height:15px}',
      '.kmimg-bcst.ok{color:#15803d}.kmimg-bcst.bad{color:#b91c1c}.kmimg-bcst.len{color:#b45309}.kmimg-bcst.empty{color:#9ca3af}'
    ].join('');
    document.head.appendChild(style);

    modalEl = document.createElement('div');
    modalEl.className = 'kmimg-overlay';
    modalEl.style.display = 'none';
    modalEl.innerHTML = [
      '<div class="kmimg-box" id="kmimg-box">',
      '  <div class="kmimg-title">사진 · 품번 · 바코드</div>',
      '  <div class="kmimg-sub" id="kmimg-prod"></div>',
      '  <div class="kmimg-preview" id="kmimg-preview">미리보기 — 사진을 고르거나 붙여넣기</div>',
      '  <div class="kmimg-row">',
      '    <button id="kmimg-cam">📷 촬영</button>',
      '    <button id="kmimg-file">📁 파일</button>',
      '  </div>',
      '  <div class="kmimg-row">',
      '    <input id="kmimg-url" type="text" inputmode="url" placeholder="🔗 인터넷 이미지 주소(URL)">',
      '    <button id="kmimg-url-go" style="flex:0 0 64px">가져오기</button>',
      '  </div>',
      '  <div class="kmimg-hint">또는 이 창에서 <b>Ctrl+V</b> 로 사진 붙여넣기</div>',
      '  <div class="kmimg-fix" id="kmimg-fix">',
      '    <label for="kmimg-code">벤더 품번 (Item #)</label>',
      '    <input id="kmimg-code" type="text" autocomplete="off" autocapitalize="characters">',
      '    <label for="kmimg-bc">바코드 (풀바코드 · 스캐너로 찍어도 됩니다)</label>',
      '    <div class="kmimg-bcrow">',
      '      <input id="kmimg-bc" type="text" inputmode="numeric" autocomplete="off" placeholder="예: 8801043014144">',
      '      <button type="button" id="kmimg-scan">📷 스캔</button>',
      '    </div>',
      '    <div class="kmimg-scanbox" id="kmimg-scanbox" style="display:none"><video id="kmimg-video" playsinline muted></video><i></i><span>바코드를 빨간 선에 맞춰 주세요</span></div>',
      '    <div class="kmimg-bcst empty" id="kmimg-bcst"></div>',
      '  </div>',
      '  <div class="kmimg-row">',
      '    <button id="kmimg-del" class="danger" style="flex:0 0 64px">삭제</button>',
      '    <button id="kmimg-cancel">취소</button>',
      '    <button id="kmimg-save" class="primary">저장</button>',
      '  </div>',
      '</div>',
      '<input type="file" id="kmimg-cam-input" accept="image/*" capture="environment" style="display:none">',
      '<input type="file" id="kmimg-file-input" accept="image/*" style="display:none">'
    ].join('');
    document.body.appendChild(modalEl);

    const $ = function(id){ return modalEl.querySelector('#'+id); };
    $('kmimg-cam').onclick   = function(){ $('kmimg-cam-input').click(); };
    $('kmimg-file').onclick  = function(){ $('kmimg-file-input').click(); };
    $('kmimg-cam-input').onchange  = onPick;
    $('kmimg-file-input').onchange = onPick;
    $('kmimg-url-go').onclick = function(){ setPendingFromUrl($('kmimg-url').value); };
    $('kmimg-url').onkeydown  = function(e){ if (e.key === 'Enter'){ e.preventDefault(); setPendingFromUrl($('kmimg-url').value); } };
    $('kmimg-save').onclick   = save;
    $('kmimg-bc').oninput     = paintBc;
    $('kmimg-scan').onclick   = function(){ if (SCAN.on) stopScan(); else startScan(); };
    // 스캐너는 숫자를 치고 Enter 를 보낸다 — 창이 닫히거나 사진 붙여넣기로 새지 않게 여기서 멈춘다
    $('kmimg-bc').onkeydown   = function(e){ if (e.key === 'Enter'){ e.preventDefault(); paintBc(); } };
    $('kmimg-bc').addEventListener('paste', function(e){ e.stopPropagation(); });
    $('kmimg-code').addEventListener('paste', function(e){ e.stopPropagation(); });
    $('kmimg-del').onclick    = del;
    $('kmimg-cancel').onclick = closeModal;
    modalEl.addEventListener('click', function(e){ if (e.target === modalEl) closeModal(); });
    modalEl.addEventListener('paste', onPaste);

    async function onPick(e){
      const f = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!f) return;
      const dataUrl = await fileToDataUrl(f);
      setPendingFromDataUrl(dataUrl);
    }
    async function onPaste(e){
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i=0;i<items.length;i++){
        if (items[i].type && items[i].type.indexOf('image') === 0){
          const f = items[i].getAsFile();
          if (f){ e.preventDefault(); const d = await fileToDataUrl(f); setPendingFromDataUrl(d); return; }
        }
      }
      // 텍스트로 URL 붙여넣은 경우
      const txt = e.clipboardData && e.clipboardData.getData('text');
      if (txt && /^https?:\/\/\S+\.(png|jpe?g|webp|gif)/i.test(txt.trim())){
        e.preventDefault(); modalEl.querySelector('#kmimg-url').value = txt.trim(); setPendingFromUrl(txt.trim());
      }
    }
  }

  function showPreview(src){
    const p = modalEl.querySelector('#kmimg-preview');
    p.innerHTML = '<img src="'+String(src).replace(/"/g,'&quot;')+'" alt="">';
  }
  function setBusy(b){
    const box = modalEl.querySelector('#kmimg-box');
    if (box) box.classList.toggle('busy', !!b);
  }
  /* ---------- 📷 폰 카메라로 바코드 읽기 (2026-12-15) ----------
     사장님: 매장을 돌며 폰으로 점검 — 숫자를 손으로 치지 않고 카메라로 비추면 들어가게.
     · 안드로이드 크롬: 내장 BarcodeDetector (빠름)
     · 아이폰 등: ZXing 을 그때 내려받아 사용 (상품조회 앱과 같은 라이브러리)
     · 검증 숫자가 맞는 12·13자리만 받는다 — 흐릿하게 읽힌 값이 들어가지 않게.
     · UPC 는 앞의 0 하나를 뺀 12자리로 통일 (POS·오더앱 표기와 같게) */
  const SCAN = { on:false, stream:null, timer:0, reader:null };
  function bcNorm(raw){
    const d = String(raw == null ? '' : raw).replace(/\D/g, '');
    return (d.length === 13 && d[0] === '0') ? d.slice(1) : d;
  }
  function loadZX(){
    if (typeof ZXing !== 'undefined') return Promise.resolve();
    if (loadZX._p) return loadZX._p;
    loadZX._p = new Promise(function(res, rej){
      const sc = document.createElement('script');
      sc.src = 'https://unpkg.com/@zxing/library@0.19.1/umd/index.min.js';
      sc.onload = function(){ res(); };
      sc.onerror = function(){ loadZX._p = null; rej(new Error('스캔 모듈을 내려받지 못했습니다 (인터넷 확인)')); };
      document.head.appendChild(sc);
    });
    return loadZX._p;
  }
  function stopScan(){
    SCAN.on = false;
    try { clearTimeout(SCAN.timer); } catch(e){}
    try { if (SCAN.reader) SCAN.reader.reset(); } catch(e){}
    try { if (SCAN.stream) SCAN.stream.getTracks().forEach(function(t){ t.stop(); }); } catch(e){}
    SCAN.stream = null; SCAN.reader = null;
    if (!modalEl) return;
    try {
      const v = modalEl.querySelector('#kmimg-video'); v.pause && v.pause(); v.srcObject = null;
      modalEl.querySelector('#kmimg-scanbox').style.display = 'none';
      const b = modalEl.querySelector('#kmimg-scan'); b.classList.remove('on'); b.textContent = '📷 스캔';
    } catch(e){}
  }
  function scanGot(raw){
    const d = bcNorm(raw);
    if (bcState(d) !== 'ok') return false;       // 덜 읽힌 값은 버리고 계속 본다
    modalEl.querySelector('#kmimg-bc').value = d;
    paintBc();
    try { if (navigator.vibrate) navigator.vibrate(80); } catch(e){}
    stopScan();
    toast('바코드 읽음: ' + d + ' — 저장을 눌러 주세요');
    return true;
  }
  async function startScan(){
    if (!modalEl || SCAN.on) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia){ toast('이 기기·브라우저에서는 카메라를 쓸 수 없습니다', true); return; }
    const video = modalEl.querySelector('#kmimg-video'), btn = modalEl.querySelector('#kmimg-scan');
    SCAN.on = true; btn.classList.add('on'); btn.textContent = '■ 중지';
    modalEl.querySelector('#kmimg-scanbox').style.display = '';
    const want = { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false };
    try {
      if ('BarcodeDetector' in window){
        SCAN.stream = await navigator.mediaDevices.getUserMedia(want);
        if (!SCAN.on){ stopScan(); return; }
        video.srcObject = SCAN.stream; await video.play();
        const det = new window.BarcodeDetector({ formats: ['ean_13', 'upc_a', 'ean_8', 'upc_e'] });
        const tick = async function(){
          if (!SCAN.on) return;
          try { const r = await det.detect(video); for (let i = 0; i < r.length; i++){ if (scanGot(r[i].rawValue)) return; } } catch(e){}
          SCAN.timer = setTimeout(tick, 140);
        };
        tick();
      } else {
        await loadZX();
        if (!SCAN.on){ stopScan(); return; }
        SCAN.reader = new ZXing.BrowserMultiFormatReader();
        await SCAN.reader.decodeFromConstraints(want, video, function(res){ if (SCAN.on && res) scanGot(res.getText()); });
      }
    } catch(e){
      stopScan();
      toast(/NotAllowed|Permission/i.test(String(e && e.name) + String(e && e.message)) ? '카메라 권한이 꺼져 있습니다 — 브라우저 설정에서 카메라를 허용해 주세요' : ('카메라를 열 수 없습니다: ' + (e.message || e)), true);
    }
  }
  function paintBc(){
    if (!modalEl) return;
    const el = modalEl.querySelector('#kmimg-bc'), st = modalEl.querySelector('#kmimg-bcst');
    const s = bcState(el.value);
    st.className = 'kmimg-bcst ' + s;
    st.textContent = s === 'ok' ? '✓ 자릿수·검증 숫자 맞음' : s === 'bad' ? '✗ 마지막 자리(검증 숫자)가 맞지 않습니다' : s === 'len' ? '△ 자릿수가 맞지 않습니다 — 마지막 자리 확인 (지금 ' + String(el.value).replace(/\D/g,'').length + '자리)' : '바코드 없음';
  }
  function openModal(vendor, id){
    ensureModal();
    cur = { vendor: vendor, id: id, name: '', code0: '', bc0: '' };
    pending = null;
    const sub = modalEl.querySelector('#kmimg-prod');
    let nm = '';
    try {
      const v = vend(vendor);
      const prod = v && v.products && v.products.find(function(p){ return String(p.id) === String(id); });
      if (prod){
        nm = (prod.name || prod.nameKr || '') + '  ·  #' + (prod.vcode || id);
        cur.code0 = String(prod.vcode || id); cur.bc0 = String(prod.barcode || '');
      } else { cur.code0 = String(id); }
    } catch(e){}
    try {
      const ok = canFix(), cEl = modalEl.querySelector('#kmimg-code'), bEl = modalEl.querySelector('#kmimg-bc');
      cEl.value = cur.code0; bEl.value = cur.bc0; cEl.disabled = !ok; bEl.disabled = !ok;
      stopScan(); modalEl.querySelector('#kmimg-scan').disabled = !ok;
      const f = fixOf(vendor, id);
      modalEl.querySelector('#kmimg-fix').title = f ? ('마지막 수정: ' + (f.by || '') + ' · ' + new Date(f.ts || 0).toLocaleDateString()) : '';
      paintBc();
    } catch(e){}
    sub.textContent = nm || ('#' + id);
    modalEl.querySelector('#kmimg-url').value = '';
    const existing = get(vendor, id);
    const prev = modalEl.querySelector('#kmimg-preview');
    if (existing) prev.innerHTML = '<img src="'+existing.replace(/"/g,'&quot;')+'" alt="">';
    else prev.innerHTML = '미리보기 — 사진을 고르거나 붙여넣기';
    modalEl.querySelector('#kmimg-del').style.display = existing ? '' : 'none';
    modalEl.style.display = 'flex';
    // 붙여넣기 받도록 포커스
    setTimeout(function(){ try { modalEl.querySelector('#kmimg-box').focus(); } catch(e){} }, 30);
  }
  function closeModal(){ stopScan(); if (modalEl) modalEl.style.display = 'none'; pending = null; }

  /* ---------- toast ---------- */
  function toast(msg, isErr){
    try {
      let t = document.getElementById('kmimg-toast');
      if (!t){
        t = document.createElement('div');
        t.id = 'kmimg-toast';
        t.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);background:#111;color:#fff;padding:10px 18px;border-radius:8px;font-size:13px;z-index:10001;box-shadow:0 4px 12px rgba(0,0,0,.3);max-width:90vw;text-align:center';
        document.body.appendChild(t);
      }
      t.style.background = isErr ? '#b91c1c' : '#111';
      t.textContent = msg;
      t.style.opacity = '1';
      clearTimeout(t._h);
      t._h = setTimeout(function(){ t.style.opacity = '0'; }, 2600);
    } catch(e){ if (isErr) alert(msg); }
  }

  window.kmImg = { init:init, subscribe:subscribe, register:register, get:get, btnHtml:btnHtml, openModal:openModal,
                  fix:fixOf, bcState:bcState, bcNorm:bcNorm, applyFixTo:applyFixTo, fbKey:fbKey };
})();
