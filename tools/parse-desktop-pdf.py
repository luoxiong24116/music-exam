#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
解析桌面《音乐中考题库.pdf》，提取全部题目为结构化 JSON。
按页归属册次/单元，逐题识别题干、选项、答案标注、音频段号。
"""
import pymupdf, re, json, os

PDF = "/Users/mac/Desktop/音乐中考题库/音乐中考题库.pdf"
OUT = "/Users/mac/WorkBuddy/音乐中考模拟试题/output/desktop-questions.json"

doc = pymupdf.open(PDF)

# 页 → 册次映射（1-based 页码）
# 第3-14 七上；15-18 七下；19-24 八下；25 九上；26-41 真题模拟卷
def page_bk(p):
    if 3 <= p <= 14: return "7A"
    if 15 <= p <= 18: return "7B"
    if 19 <= p <= 24: return "8B"
    if 25 <= p <= 25: return "9A"
    return "EXAM"

# 单元标题 → 单元号（用于 u 字段）
unit_assign = {
    "7A": [
        ("第一单元", 1), ("第二单元", 2), ("第三单元", 3),
        ("第四单元", 4), ("第五单元", 5),
    ],
    "7B": [
        ("第二单元", 2), ("第三单元", 3), ("第四单元", 4), ("第六单元", 6),
    ],
    "8B": [
        ("第一单元", 1), ("第三单元", 3), ("音乐基础理论", 0),
    ],
    "9A": [
        ("第一单元", 1), ("第二单元", 2), ("第四单元", 4),
    ],
}

# 逐页读取，记录每页的单元标题
page_texts = []
for i in range(doc.page_count):
    page_texts.append(doc[i].get_text())

# 全量输出到文件
with open("/tmp/pdf_full.txt", "w", encoding="utf-8") as f:
    for i, t in enumerate(page_texts):
        f.write("\n\n========== 第%d页 ==========\n" % (i + 1))
        f.write(t)

# 逐页处理：识别单元，然后提取题目
questions = []

# 监听标记（聆听第N段）
listen_re = re.compile(r'聆听第?\s*([零一二三四五六七八九十\d]+)\s*段?音乐')

for pidx, text in enumerate(page_texts):
    page_no = pidx + 1
    bk = page_bk(page_no)
    if bk == "EXAM":
        u = 0
    else:
        u = 0
        for title, unum in unit_assign.get(bk, []):
            if title in text:
                u = unum
                break

    # 提取本页的聆听标记
    listens = listen_re.findall(text)

    # 输出每页信息供后续处理（这里先做粗提取）
    questions.append({
        "page": page_no,
        "bk": bk,
        "u": u,
        "text": text,
        "listens": listens,
    })

# 保存结构化页数据
out = {"pages": questions, "total_pages": doc.page_count}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, indent=1)

# 统计
from collections import Counter
bk_cnt = Counter(q["bk"] for q in questions)
print("页数:", doc.page_count)
print("册次分布:", dict(bk_cnt))
print("已写出:", OUT)
