#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""合并 pets / challenges / students 三表：v2 数据补进主站"""
import json, urllib.request, urllib.error, sys

MAIN = ('https://music-exam-24321.app.workbuddy.host',
        'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs')
V2 = ('https://music-exam-v2.app.workbuddy.host',
      'wbpk_tDyRGG04rKwut12PzSwp34_S7qNaHyzSyz2n5e99iP50n7mPKfGVGGn')

def fetch(base, key, table, select='*'):
    out, off = [], 0
    while True:
        url = '%s/.cloud/database/rest/%s?select=%s&limit=1000&offset=%d' % (base, table, select, off)
        req = urllib.request.Request(url, headers={'x-wb-webapp-access-key': key, 'Accept': 'application/json'})
        d = json.load(urllib.request.urlopen(req, timeout=90))
        out += d
        if len(d) < 1000:
            break
        off += 1000
    return out

def req(method, path, key, body=None, prefer='return=minimal'):
    data = json.dumps(body, ensure_ascii=False).encode('utf-8') if body is not None else None
    r = urllib.request.Request(MAIN[0] + path, data=data, method=method,
                               headers={'x-wb-webapp-access-key': key, 'Content-Type': 'application/json',
                                        'Accept': 'application/json', 'Prefer': prefer})
    return urllib.request.urlopen(r, timeout=90).read()

def post(table, rows):
    if not rows: return 0
    for r in rows:
        if table == 'pets':
            for k in ('daily_date', 'last_checkin', 'pat_date'):
                if r.get(k) is None:
                    r[k] = ''
    n = 0
    for i in range(0, len(rows), 200):
        chunk = rows[i:i + 200]
        req('POST', '/.cloud/database/rest/%s' % table, MAIN[1], chunk)
        n += len(chunk)
    return n

print('== pets ==')
a = {x['sid']: x for x in fetch(*MAIN, 'pets')}
b = {x['sid']: x for x in fetch(*V2, 'pets')}
print('主站 %d，v2 %d' % (len(a), len(b)))
new_rows, upd = [], 0
for sid, p in b.items():
    if sid not in a:
        new_rows.append(p)
    else:
        # 取 updated_at 较晚的一份；主站更新则保留
        ta, tb = a[sid].get('updated_at') or '', p.get('updated_at') or ''
        if tb > ta:
            body = {k: v for k, v in p.items() if k != 'sid'}
            req('PATCH', '/.cloud/database/rest/pets?sid=eq.%s' % sid, MAIN[1], body)
            upd += 1
print('新增宠物 %d，更新 %d' % (len(new_rows), upd))
post('pets', new_rows)

print('== challenges ==')
a = {x['cid']: x for x in fetch(*MAIN, 'challenges')}
b = {x['cid']: x for x in fetch(*V2, 'challenges')}
print('主站 %d，v2 %d' % (len(a), len(b)))
rows = [{k: v for k, v in x.items() if k != 'id'} for cid, x in b.items() if cid not in a]
print('待迁入 %d' % len(rows))
post('challenges', rows)

print('== students pwd_hash ==')
a = {x['sid']: x for x in fetch(*MAIN, 'students')}
b = {x['sid']: x for x in fetch(*V2, 'students')}
n = 0
for sid, s in a.items():
    if s.get('pwd_hash') in (None, 'None', '') and b.get(sid, {}).get('pwd_hash'):
        req('PATCH', '/.cloud/database/rest/students?sid=eq.%s' % sid, MAIN[1],
            {'pwd_hash': b[sid]['pwd_hash'], 'must_change': b[sid].get('must_change', False)})
        n += 1
print('补齐密码 %d 人' % n)
