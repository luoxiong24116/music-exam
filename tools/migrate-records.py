#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""从 v2 云库把主站缺少的作答记录迁到主站云库（按 sid+paper+done_at 去重）"""
import json, urllib.request, urllib.error, sys, time

MAIN = ('https://music-exam-24321.app.workbuddy.host',
        'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs')
V2 = ('https://music-exam-v2.app.workbuddy.host',
      'wbpk_tDyRGG04rKwut12PzSwp34_S7qNaHyzSyz2n5e99iP50n7mPKfGVGGn')

def fetch(base, key, table, select='*', page=1000):
    out, off = [], 0
    while True:
        url = '%s/.cloud/database/rest/%s?select=%s&limit=%d&offset=%d' % (base, table, select, page, off)
        req = urllib.request.Request(url, headers={'x-wb-webapp-access-key': key, 'Accept': 'application/json'})
        d = json.load(urllib.request.urlopen(req, timeout=90))
        out += d
        if len(d) < page:
            break
        off += page
    return out

def insert(base, key, table, rows, batch=200):
    ok = 0
    for i in range(0, len(rows), batch):
        chunk = rows[i:i + batch]
        body = json.dumps(chunk, ensure_ascii=False).encode('utf-8')
        req = urllib.request.Request(
            '%s/.cloud/database/rest/%s' % (base, table), data=body, method='POST',
            headers={'x-wb-webapp-access-key': key, 'Content-Type': 'application/json',
                     'Accept': 'application/json', 'Prefer': 'return=minimal'})
        try:
            urllib.request.urlopen(req, timeout=120)
            ok += len(chunk)
            print('  已写入 %d/%d' % (ok, len(rows)), flush=True)
        except urllib.error.HTTPError as e:
            print('  批次失败 %d-%d: %s %s' % (i, i + len(chunk), e.code, e.read()[:400].decode('utf-8', 'replace')))
            return ok
        except Exception as e:
            print('  批次异常: %r' % (e,))
            return ok
    return ok

def main():
    print('拉取主站 records ...')
    a = fetch(*MAIN, 'records', 'sid,paper,done_at')
    print('  主站 %d 条' % len(a))
    print('拉取 v2 records 全量 ...')
    b = fetch(*V2, 'records')
    print('  v2 %d 条' % len(b))

    have = {(x['sid'], x['paper'], x['done_at']) for x in a}
    todo = []
    for r in b:
        k = (r['sid'], r.get('paper'), r['done_at'])
        if k in have:
            continue
        have.add(k)
        r = {kk: vv for kk, vv in r.items() if kk != 'id'}
        todo.append(r)
    print('待迁入 %d 条' % len(todo))
    if not todo:
        return
    n = insert(*MAIN, 'records', todo)
    print('完成，成功 %d 条' % n)

if __name__ == '__main__':
    main()
