#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 v2 站点多出的 200 道题并入主站题库（不改变已有题序、不重排已有题选项）"""
import re, json, sys, collections

MAIN = '/Users/mac/WorkBuddy/音乐中考模拟试题/js/qbank.js'
V2   = '/Users/mac/WorkBuddy/2026-11-30-21-13-20/音乐中考-线上源码快照/js/qbank.js'

def load(p, k):
    s = open(p, encoding='utf-8').read()
    m = re.search(r'var\s+' + k + r'\s*=\s*(\[.*?\]);', s, re.S)
    if not m:
        raise SystemExit('找不到 %s in %s' % (k, p))
    return json.loads(m.group(1)), s

main_groups, main_src = load(MAIN, 'GROUPS')
main_bank, _ = load(MAIN, 'QBANK')
v2_bank, _ = load(V2, 'QBANK')

have = {q['id'] for q in main_bank}
extra = [q for q in v2_bank if q['id'] not in have]
print('主站原题数 %d，v2 %d，待补 %d' % (len(main_bank), len(v2_bank), len(extra)))

# 去重校验
seen = set()
clean = []
for q in extra:
    qid = q['id']
    if qid in seen:
        print('  [跳过] 重复 id', qid); continue
    seen.add(qid); clean.append(q)
extra = clean

before = collections.Counter(q['an'] for q in main_bank)
merged = main_bank + extra
after = collections.Counter(q['an'] for q in merged)

# 组内小题引用校验
ids = {q['id'] for q in merged}
missing = set()
for g in main_groups:
    for q in (g.get('qs') or []):
        qid = q.get('id')
        if qid and qid not in ids:
            missing.add(qid)

dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))
out = ('/* 自动生成，请勿手改：node tools/gen2.js && node tools/gen3.js'
       '（本文件已由 gen4/gen5.js 增量追加教材新题） */\n'
       'var GROUPS = %s;\nvar QBANK = %s;\n' % (dump(main_groups), dump(merged)))
open(MAIN, 'w', encoding='utf-8').write(out)

print('写入完成：题 %d，组 %d，文件 %d 字节' % (len(merged), len(main_groups), len(out)))
print('答案分布 之前', dict(sorted(before.items())), '→ 之后', dict(sorted(after.items())))
print('组内小题引用缺失：', missing if missing else '无')
