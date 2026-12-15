#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
v2 → 主站 增量同步

用途：主站（当前账号，wbapp_j9xIitf0fu2Te1TKVMpTEU）是唯一维护的站点，
但学生手里可能还留着 v2 旧链接（music-exam-v2，属于另一个账号，无法再发布）。
跑一次这个脚本，就把 v2 上新增的作答记录、练习进度、宠物、对战补进主站。

可重复执行，按业务键去重，不会产生重复数据：
  records    (sid, paper, done_at)
  practice   (sid, qid)       —— ok_cnt 取两边较大值
  pets       sid              —— 取 updated_at 较新的一份
  challenges cid

用法：
  python3 tools/sync-from-v2.py            # 只同步，不打印明细
  python3 tools/sync-from-v2.py --dry-run  # 只统计差量，不写入
"""
import json, sys, urllib.request, urllib.error

MAIN = ('https://music-exam-24321.app.workbuddy.host',
        'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs')
V2 = ('https://music-exam-v2.app.workbuddy.host',
      'wbpk_tDyRGG04rKwut12PzSwp34_S7qNaHyzSyz2n5e99iP50n7mPKfGVGGn')

DRY = '--dry-run' in sys.argv


def fetch(base, key, table, select='*', page=1000):
    out, off = [], 0
    while True:
        url = '%s/.cloud/database/rest/%s?select=%s&limit=%d&offset=%d' % (base, table, select, page, off)
        req = urllib.request.Request(url, headers={'x-wb-webapp-access-key': key, 'Accept': 'application/json'})
        d = json.load(urllib.request.urlopen(req, timeout=120))
        out += d
        if len(d) < page:
            break
        off += page
    return out


def call(method, path, body=None, prefer='return=minimal'):
    data = json.dumps(body, ensure_ascii=False).encode('utf-8') if body is not None else None
    r = urllib.request.Request(MAIN[0] + path, data=data, method=method,
                               headers={'x-wb-webapp-access-key': MAIN[1],
                                        'Content-Type': 'application/json',
                                        'Accept': 'application/json', 'Prefer': prefer})
    return urllib.request.urlopen(r, timeout=180).read()


def post(table, rows, batch=200):
    n = 0
    for i in range(0, len(rows), batch):
        call('POST', '/.cloud/database/rest/%s' % table, rows[i:i + batch])
        n += len(rows[i:i + batch])
    return n


def main():
    # ---- records ----
    a = fetch(*MAIN, 'records', 'sid,paper,done_at')
    b = fetch(*V2, 'records')
    have = {(x['sid'], x.get('paper'), x['done_at']) for x in a}
    todo = []
    for r in b:
        k = (r['sid'], r.get('paper'), r['done_at'])
        if k in have:
            continue
        have.add(k)
        todo.append({kk: vv for kk, vv in r.items() if kk != 'id'})
    print('records: 主站 %d，v2 %d，待补 %d' % (len(a), len(b), len(todo)))
    if todo and not DRY:
        print('  写入 %d 条' % post('records', todo))

    # ---- practice ----
    a = fetch(*MAIN, 'practice', 'sid,qid,ok,ok_cnt,ts')
    b = fetch(*V2, 'practice')
    amap = {(x['sid'], x['qid']): x for x in a}
    add, upd = [], 0
    for r in b:
        k = (r['sid'], r['qid'])
        cur = amap.get(k)
        if cur is None:
            add.append({kk: vv for kk, vv in r.items() if kk != 'id'})
        else:
            if (r.get('ok_cnt') or 0) > (cur.get('ok_cnt') or 0):
                upd += 1
                if not DRY:
                    call('PATCH', '/.cloud/database/rest/practice?sid=eq.%s&qid=eq.%s' % (r['sid'], r['qid']),
                         {'ok_cnt': r['ok_cnt'], 'ok': r.get('ok', 0)})
    print('practice: 主站 %d，v2 %d，待新增 %d，待更新 ok_cnt %d' % (len(a), len(b), len(add), upd))
    if add and not DRY:
        print('  写入 %d 条' % post('practice', add))

    # ---- pets ----
    a = {x['sid']: x for x in fetch(*MAIN, 'pets')}
    b = fetch(*V2, 'pets')
    newp, up = [], 0
    for p in b:
        cur = a.get(p['sid'])
        if cur is None:
            newp.append(p)
        elif (p.get('updated_at') or '') > (cur.get('updated_at') or ''):
            up += 1
            if not DRY:
                body = {k: v for k, v in p.items() if k != 'sid'}
                for k in ('daily_date', 'last_checkin', 'pat_date'):
                    if body.get(k) is None:
                        body[k] = ''
                call('PATCH', '/.cloud/database/rest/pets?sid=eq.%s' % p['sid'], body)
    print('pets: 新增 %d，更新 %d' % (len(newp), up))
    if newp and not DRY:
        for p in newp:
            for k in ('daily_date', 'last_checkin', 'pat_date'):
                if p.get(k) is None:
                    p[k] = ''
        post('pets', newp)

    # ---- challenges ----
    a = {x['cid'] for x in fetch(*MAIN, 'challenges', 'cid')}
    b = fetch(*V2, 'challenges')
    add = [{k: v for k, v in x.items() if k != 'id'} for x in b if x['cid'] not in a]
    print('challenges: 待补 %d' % len(add))
    if add and not DRY:
        print('  写入 %d 条' % post('challenges', add))

    print('完成' + ('（演练模式，未写入）' if DRY else ''))


if __name__ == '__main__':
    main()
