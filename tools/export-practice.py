#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""导出 v2 practice 全量到本地，并对比主站 (sid,qid) 覆盖差异"""
import json, urllib.request, sys

MAIN = ('https://music-exam-24321.app.workbuddy.host',
        'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs')
V2 = ('https://music-exam-v2.app.workbuddy.host',
      'wbpk_tDyRGG04rKwut12PzSwp34_S7qNaHyzSyz2n5e99iP50n7mPKfGVGGn')

def fetch(base, key, table, select='*', page=1000):
    out, off = [], 0
    while True:
        url = '%s/.cloud/database/rest/%s?select=%s&limit=%d&offset=%d' % (base, table, select, page, off)
        req = urllib.request.Request(url, headers={'x-wb-webapp-access-key': key, 'Accept': 'application/json'})
        d = json.load(urllib.request.urlopen(req, timeout=120))
        out += d
        print('  %s %d' % (table, len(out)), flush=True)
        if len(d) < page:
            break
        off += page
    return out

a = fetch(*MAIN, 'practice')
b = fetch(*V2, 'practice')
json.dump(b, open('/tmp/v2_practice.json', 'w'), ensure_ascii=False)
json.dump(a, open('/tmp/main_practice.json', 'w'), ensure_ascii=False)
ka = {(x['sid'], x['qid']) for x in a}
kb = {(x['sid'], x['qid']) for x in b}
only_main = ka - kb
print('主站 %d 行 / %d 键' % (len(a), len(ka)))
print('v2   %d 行 / %d 键' % (len(b), len(kb)))
print('仅主站有键 %d' % len(only_main))
print('仅v2有键 %d' % len(kb - ka))
print('交集 %d' % len(ka & kb))
json.dump(sorted(map(list, only_main)), open('/tmp/only_main_keys.json', 'w'), ensure_ascii=False)
