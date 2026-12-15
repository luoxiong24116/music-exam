# -*- coding: utf-8 -*-
"""PDF 成品校验：题号完整性、答案一致性、解析覆盖、页眉分区"""
import json, os, re
import pymupdf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PDF = os.path.join(ROOT, 'output', '音乐家专题题库.pdf')
DATA = os.path.join(ROOT, 'output', 'musician-questions.json')

doc = pymupdf.open(PDF)
data = json.load(open(DATA, encoding='utf-8'))
flat = [it for b in data['buckets'] for it in b['items']]
flat += [it for g in data['appendix'] for it in g['items']]
EXPECT = set(range(1, len(flat) + 1))
ok = True

def norm(s):
    return s.replace('\u3000', '').replace(' ', '').strip()

_pages = [[norm(l) for l in doc[i].get_text().split('\n')[:10]] for i in range(doc.page_count)]

def find(tag):
    t = norm(tag)
    for i, ls in enumerate(_pages):
        if t in ls:
            return i
    return None

p_app   = find('附录　聆听题组')
p_ans   = find('答案速查')
p_ansap = find('答案速查（二）聆听题')
p_par   = find('详细解析')
p_pap   = find('附录解析（聆听题组）')

print('总页数:', doc.page_count)
print('区块页:', dict(附录=(p_app or 0) + 1, 答案速查=(p_ans or 0) + 1,
                     聆听答案=(p_ansap or 0) + 1, 详细解析=(p_par or 0) + 1,
                     附录解析=(p_pap or 0) + 1))

# 1) 题目编号（试题 + 附录）
qtxt = ''.join(doc[i].get_text() for i in range(2, p_ans))
qnums = [int(m.group(1)) for m in re.finditer(r'(?m)^(\d{1,3})．', qtxt)]
r1 = qnums == list(range(1, len(flat) + 1))
print('[1] 题目 1-%d 连续递增: %s | 实际 %d 道' % (len(flat), r1, len(qnums)))
ok &= r1

# 2) 答案速查（主 + 附录）
atxt = ''.join(doc[i].get_text() for i in range(p_ans, p_par))
pairs = dict((int(a), b) for a, b in
             re.findall(r'(\d{1,3})[ \u3000]+([ABCD])(?![A-Za-z])', atxt))
r2 = set(pairs) == EXPECT
mism = [(it['no'], 'ABCD'[it['an']], pairs.get(it['no'])) for it in flat
        if pairs.get(it['no']) != 'ABCD'[it['an']]]
print('[2] 答案速查 1-%d 齐全: %s | 缺 %d | 与源数据不符 %d'
      % (len(flat), r2, len(EXPECT - set(pairs)), len(mism)))
ok &= r2 and not mism

# 3) 详细解析（主 + 附录）
xtxt = ''.join(doc[i].get_text() for i in range(p_par, doc.page_count))
xpairs = [(int(a), b) for a, b in re.findall(r'(?m)^(\d{1,3})\s*([ABCD])．', xtxt)]
xmap = dict(xpairs)
r3 = set(xmap) == EXPECT
xm = [(it['no'], 'ABCD'[it['an']], xmap.get(it['no'])) for it in flat
      if xmap.get(it['no']) != 'ABCD'[it['an']]]
print('[3] 解析覆盖 1-%d: %s | 条目 %d | 答案不符 %d'
      % (len(flat), r3, len(xpairs), len(xm)))
if xm:
    print('    样本:', xm[:5])
ok &= r3 and not xm

# 4) 音频索引条数
if p_ansap is not None:
    idx = doc[p_ansap + 1].get_text() if p_ansap + 1 < doc.page_count else ''
    codes = re.findall(r'A-\d{2}', idx)
    print('[4] 音频索引编号数:', len(set(codes)), '| 应为', len(data['appendix']))

# 5) 空页
empty = [i + 1 for i in range(doc.page_count) if len(doc[i].get_text().strip()) < 20]
print('[5] 空页:', empty if empty else '无')
ok &= not empty

print('\n结论:', '全部通过' if ok else '存在问题')
