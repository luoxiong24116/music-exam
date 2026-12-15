#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 v2 的 practice 全量导入主站（主站原数据是 v2 的子集，可安全替换）"""
import json, urllib.request, urllib.error, sys

MAIN = ('https://music-exam-24321.app.workbuddy.host',
        'wbpk_j9xIitf0fu2Te1TKVMpTEU_q3Zn48nXQO8ryo4CM4G1Wl9OYuvoBaYs')

rows = json.load(open('/tmp/v2_practice.json'))
clean = [{k: v for k, v in r.items() if k != 'id'} for r in rows]
print('待导入 %d 行' % len(clean))

batch = 1000
ok = 0
for i in range(0, len(clean), batch):
    chunk = clean[i:i + batch]
    body = json.dumps(chunk, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(
        '%s/.cloud/database/rest/practice' % MAIN[0], data=body, method='POST',
        headers={'x-wb-webapp-access-key': MAIN[1], 'Content-Type': 'application/json',
                 'Accept': 'application/json', 'Prefer': 'return=minimal'})
    try:
        urllib.request.urlopen(req, timeout=180)
        ok += len(chunk)
        print('  %d/%d' % (ok, len(clean)), flush=True)
    except urllib.error.HTTPError as e:
        print('失败 %d: %s %s' % (i, e.code, e.read()[:500].decode('utf-8', 'replace')))
        sys.exit(1)
print('完成 %d 行' % ok)
