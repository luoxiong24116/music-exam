#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
生成桌面题库 Excel 审核清单。
列：序号、册次、单元、题干、选项A-D、拟定答案、解析、音频对应、知识点、查重结果、存疑标注、备注
"""
import json, re
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

data = json.load(open("/Users/mac/WorkBuddy/音乐中考模拟试题/output/desktop-parsed-v2.json", encoding="utf-8"))
qs = data["questions"]

# 加载现有题干做查重
existing = set()
for line in open("/tmp/existing_q.txt", encoding="utf-8"):
    existing.add(line.strip())

def norm(s):
    return re.sub(r"[，。、：；（）()\s·\“\”\"'\.\?？!！—\-]", "", s)

existing_norm = set(norm(x) for x in existing)

BK_CN = {"7A": "七上", "7B": "七下", "8B": "八下", "9A": "九上", "EXAM": "真题模拟卷"}
KP_CN = {
    "音乐家": "音乐家", "乐器音色": "乐器音色", "乐器组": "乐器组", "人声分类": "人声分类",
    "音乐常识": "音乐常识", "体裁": "体裁", "民歌": "民歌", "文化意蕴": "文化意蕴",
    "基本乐理": "基本乐理", "作品结构": "作品结构", "创作手法": "创作手法",
    "速度力度": "速度力度", "音乐素养": "音乐素养", "综合鉴赏": "综合鉴赏",
}

wb = Workbook()
ws = wb.active
ws.title = "桌面题库审核清单"

# 表头（首列「剔除」用于勾选标记：选 ☑ 表示这道题不要）
headers = ["剔除", "序号", "册次", "单元", "题干", "选项A", "选项B", "选项C", "选项D",
           "拟定答案", "解析", "音频对应", "知识点", "查重结果", "存疑", "备注"]
ws.append(headers)

# 表头样式
header_fill = PatternFill(start_color="4472C4", end_color="4472C4", fill_type="solid")
header_font = Font(color="FFFFFF", bold=True, size=11)
thin = Side(style="thin", color="D0D0D0")
border = Border(left=thin, right=thin, top=thin, bottom=thin)

for col in range(1, len(headers) + 1):
    c = ws.cell(row=1, column=col)
    c.fill = header_fill
    c.font = header_font
    c.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    c.border = border

# 数据
doubt_fill = PatternFill(start_color="FFF2CC", end_color="FFF2CC", fill_type="solid")  # 存疑淡黄
dup_fill = PatternFill(start_color="FCE4EC", end_color="FCE4EC", fill_type="solid")   # 重复淡红
drop_fill = PatternFill(start_color="E7E6E6", end_color="E7E6E6", fill_type="solid")  # 剔除灰

# 待剔除关键词（与 import-desktop.js 保持一致）
DROP_KEYS = [
    "吐鲁番的葡萄熟了", "打猪草", "阳春白雪", "看右图", "姑苏行",
    "该音乐片段的主奏乐器", "磅礴的气势", "惊愕交响曲", "该段音乐描绘",
    "下列关于该歌曲片段的描述", "默唱", "旋律自由奔放", "茉莉花",
    "识读下面的乐谱", "富人", "穷人", "在灿烂阳光下", "最符合乐曲意境的曲名",
    "该唱段选自哪个剧目", "该唱段选自哪个剧目（花鼓戏）", "该唱段选自", "该唱段选自（歌剧选段）",
    "该乐曲的作者及国籍",
]
def is_drop(q):
    return any(k in q["q"] for k in DROP_KEYS)

for i, q in enumerate(qs, 1):
    nq = norm(q["q"])
    is_dup = nq in existing_norm
    dup_label = "重复" if is_dup else "新增"
    dropped = is_drop(q)

    op = q["op"] + [""] * (4 - len(q["op"]))
    ans_letter = "ABCD"[q["an"]] if q["an"] is not None and 0 <= q["an"] < 4 else "?"

    row = [
        "☑" if dropped else "",
        i,
        BK_CN.get(q["bk"], q["bk"]),
        q["u"] if q["u"] else "—",
        q["q"],
        op[0], op[1], op[2], op[3],
        ans_letter,
        q["ex"],
        q["audio"] if q.get("audio") else "",
        KP_CN.get(q["kp"], q["kp"]),
        dup_label,
        "已剔除" if dropped else "",
        q.get("note", ""),
    ]
    ws.append(row)

    # 行样式
    row_idx = i + 1
    for col in range(1, len(headers) + 1):
        c = ws.cell(row=row_idx, column=col)
        c.border = border
        c.alignment = Alignment(vertical="top", wrap_text=True)
        if col in (2, 3, 4, 10, 14):
            c.alignment = Alignment(horizontal="center", vertical="top", wrap_text=True)
        if is_dup:
            c.fill = dup_fill
        elif dropped:
            c.fill = drop_fill

# 首列「剔除」数据验证：下拉选择 ☑ 表示剔除
dv = DataValidation(type="list", formula1='"☑,"', allow_blank=True, showDropDown=False)
dv.error = "请选择 ☑ 表示剔除，或留空表示保留"
dv.errorTitle = "无效输入"
ws.add_data_validation(dv)
dv.add(f"A2:A{len(qs) + 1}")

# 列宽
widths = [6, 6, 10, 6, 42, 20, 20, 20, 20, 9, 32, 22, 10, 9, 8, 20]
for i, w in enumerate(widths, 1):
    ws.column_dimensions[get_column_letter(i)].width = w

# 冻结首两列（剔除 + 序号），滚动时始终可见
ws.freeze_panes = "C2"

# 汇总 sheet
ws2 = wb.create_sheet("汇总")
ws2.append(["统计项", "数值"])
summary = [
    ["总题数", len(qs)],
    ["已关联音频", sum(1 for q in qs if q.get("audio"))],
    ["重复题", sum(1 for q in qs if norm(q["q"]) in existing_norm)],
    ["新增题", sum(1 for q in qs if norm(q["q"]) not in existing_norm)],
]
for k, v in summary:
    ws2.append([k, v])

# 册次分布
from collections import Counter
bk = Counter(BK_CN.get(q["bk"], q["bk"]) for q in qs)
ws2.append([])
ws2.append(["册次", "题数"])
for k, v in bk.most_common():
    ws2.append([k, v])

ws2.column_dimensions["A"].width = 20
ws2.column_dimensions["B"].width = 12

out = "/Users/mac/WorkBuddy/音乐中考模拟试题/output/桌面题库审核清单.xlsx"
wb.save(out)
print("已生成:", out)
print("总题数:", len(qs))
