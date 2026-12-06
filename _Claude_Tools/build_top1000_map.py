# build_top1000_map.py — 그로서리 Top 1000(벨라 POS, kfood-guide/top1000/<지점>.json) ↔ 오더센터 상품 연결표
# 2026-12-06 사장님: "탑 500이 아니라 탑 1000으로 바꾸어야지" — 오더센터 🔴 품절 목록·깜빡임을 Top 1000 기준으로.
#   python -X utf8 _Claude_Tools/build_top1000_map.py <kfood-guide 폴더>
#   → top1000-map.json { asof, vendors:{v:{pid:itemId}}, codes:{itemId:{지점:원래코드}}, names:{itemId:[이름,'']} }
# 오더센터 상품 → 바코드는 order-barcodes.json(카탈로그 + POS 벤더품번 다리, 10/28 사진 대조 검수본)을 그대로 쓴다.
# 바코드 숫자로만 맞춘다(이름으로 맞추지 않음). 한쪽에만 체크디지트가 붙은 경우는 체크디지트가 맞을 때만 연결.
import json, os, sys, datetime
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
KF = sys.argv[1]
BR = ['MIAMI', 'PEMBROKE_PINES', 'HOLLYWOOD', 'CORAL_SPRINGS', 'LASOLAS']
dig = lambda s: ''.join(c for c in str(s or '') if c.isdigit()).lstrip('0')
def chk(body):
    s = sum(int(body[len(body) - 1 - i]) * (1 if i % 2 else 3) for i in range(len(body)))
    return (10 - s % 10) % 10
top, codes, names = {}, {}, {}
for b in BR:
    p = os.path.join(KF, 'top1000', b + '.json')
    if not os.path.exists(p): continue
    for it in json.load(open(p, encoding='utf-8')).get('items', []):
        d = dig(it.get('code'))
        if len(d) < 6: continue
        iid = 'c' + d
        top.setdefault(d, iid)
        codes.setdefault(iid, {})[b] = it['code']
        names.setdefault(iid, [it.get('name', ''), ''])
trim = {}
for d, iid in top.items(): trim.setdefault(d[:-1], (iid, d))
def find(src):
    d = dig(src)
    if len(d) < 6: return None
    if d in top: return top[d]
    body = d[:-1]
    if body in top and chk(body) == int(d[-1]): return top[body]
    t = trim.get(d)
    if t and chk(d) == int(t[1][-1]): return t[0]
    return None
ob = json.load(open(os.path.join(ROOT, 'order-barcodes.json'), encoding='utf-8'))
vendors = {}
for v, m in ob['vendors'].items():
    for pid, bc in m.items():
        iid = find(bc)
        if iid: vendors.setdefault(v, {})[pid] = iid
# 매일 하는 그로서리 점검(✗, key-grocery = 옛 Top 500 목록)도 함께 쓴다 — 지점들이 실제로 매일 하는 점검이라.
#   같은 오더센터 상품이 양쪽에 있으면 Top 1000 id 로 합치고(alias), Top 1000 에 없는 상품은 옛 id 그대로 둔다.
old = json.load(open(os.path.join(ROOT, 'top500-map.json'), encoding='utf-8'))
alias = {}
for v, m in old['vendors'].items():
    for pid, oid in m.items():
        nid = vendors.get(v, {}).get(pid)
        if nid: alias[oid] = nid
        else: vendors.setdefault(v, {})[pid] = oid
for oid, nm in old.get('names', {}).items(): names.setdefault(oid, nm)
linked = {i for m in vendors.values() for i in m.values()}
names = {i: n for i, n in names.items() if i in linked}
codes = {i: c for i, c in codes.items() if i in linked}
out = {'asof': datetime.date.today().isoformat(), 'vendors': vendors, 'codes': codes, 'names': names, 'alias': alias}
json.dump(out, open(os.path.join(ROOT, 'top1000-map.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('Top 1000 items (5 stores):', len(top), '· linked total (with daily-check items):', len(linked), '· alias', len(alias))
for b in BR:
    n = sum(1 for i in linked if b in codes.get(i, {}))
    tot = len(json.load(open(os.path.join(KF, 'top1000', b + '.json'), encoding='utf-8'))['items'])
    print(' ', b, n, '/', tot)
for v, m in sorted(vendors.items(), key=lambda x: -len(x[1])): print('  ', v, len(m))
