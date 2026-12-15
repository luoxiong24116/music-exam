# -*- coding: utf-8 -*-
"""生成本次桌面题库导入的题目 PDF（38 单选 + 16 题组）。"""
import json
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
)
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER

# 注册中文字体
pdfmetrics.registerFont(TTFont("Songti", "/System/Library/Fonts/Supplemental/Songti.ttc"))
pdfmetrics.registerFont(TTFont("Heiti", "/System/Library/Fonts/STHeiti Medium.ttc"))

OUT = "/Users/mac/WorkBuddy/音乐中考模拟试题/output/最新导入题库.pdf"

data = json.load(open("/tmp/latest-import.json", encoding="utf-8"))
singles = data["single"]
groups = data["groups"]

LETTERS = ["A", "B", "C", "D"]

# 册次映射
BK_CN = {
    "7A": "七年级上册", "7B": "七年级下册", "8A": "八年级上册",
    "8B": "八年级下册", "9A": "九年级上册", "9B": "九年级下册",
}

# 样式
st_title = ParagraphStyle("title", fontName="Heiti", fontSize=20, leading=26,
                          alignment=TA_CENTER, textColor=colors.HexColor("#1a1a2e"))
st_sub = ParagraphStyle("sub", fontName="Songti", fontSize=10.5, leading=16,
                        alignment=TA_CENTER, textColor=colors.HexColor("#666666"))
st_h2 = ParagraphStyle("h2", fontName="Heiti", fontSize=14, leading=20,
                       textColor=colors.HexColor("#1a1a2e"), spaceBefore=8, spaceAfter=4)
st_q = ParagraphStyle("q", fontName="Songti", fontSize=11, leading=17,
                      textColor=colors.HexColor("#222222"))
st_op = ParagraphStyle("op", fontName="Songti", fontSize=10.5, leading=16,
                       leftIndent=14, textColor=colors.HexColor("#333333"))
st_ans = ParagraphStyle("ans", fontName="Songti", fontSize=9.5, leading=14,
                        leftIndent=14, textColor=colors.HexColor("#0a7d3c"))
st_meta = ParagraphStyle("meta", fontName="Songti", fontSize=8.5, leading=12,
                         textColor=colors.HexColor("#999999"))


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def render_options(op, an):
    parts = []
    for i, o in enumerate(op):
        mark = "　■" if i == an else "　□"
        parts.append(f"{LETTERS[i]}. {esc(o)}")
    return "<br/>".join(parts)


def build():
    doc = SimpleDocTemplate(OUT, pagesize=A4,
                            leftMargin=20*mm, rightMargin=20*mm,
                            topMargin=18*mm, bottomMargin=18*mm,
                            title="最新导入题库")
    story = []

    # 封面标题
    story.append(Paragraph("音乐中考 · 最新导入题库", st_title))
    story.append(Spacer(1, 4))
    story.append(Paragraph(
        f"共 {len(singles)} 道单选题 + {len(groups)} 个聆听题组（含 {len(groups)} 道小题） · "
        f"合计 {len(singles) + len(groups)} 题", st_sub))
    story.append(Spacer(1, 6))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cccccc")))
    story.append(Spacer(1, 10))

    # 第一部分：单选题
    story.append(Paragraph(f"一、单选题（{len(singles)} 道）", st_h2))
    story.append(Spacer(1, 4))

    for idx, q in enumerate(singles, 1):
        bk = BK_CN.get(q["bk"], q["bk"])
        qline = f"{idx}. {esc(q['q'])}"
        story.append(Paragraph(qline, st_q))
        story.append(Spacer(1, 2))
        story.append(Paragraph(render_options(q["op"], q["an"]), st_op))
        story.append(Spacer(1, 2))
        ans_letter = LETTERS[q["an"]] if 0 <= q["an"] < 4 else "?"
        story.append(Paragraph(f"<b>答案：{ans_letter}</b>　{esc(q.get('ex',''))}", st_ans))
        story.append(Paragraph(f"{bk} 第{q['u']}单元 · {esc(q.get('kp',''))} · {q['id']}", st_meta))
        story.append(Spacer(1, 8))

    # 第二部分：聆听题组
    story.append(Spacer(1, 4))
    story.append(Paragraph(f"二、聆听题组（{len(groups)} 组）", st_h2))
    story.append(Spacer(1, 4))

    for idx, g in enumerate(groups, 1):
        bk = BK_CN.get(g["bk"], g["bk"])
        song = g.get("song") or g.get("n") or ""
        story.append(Paragraph(
            f"{idx}. 【{esc(song)}】 {esc(g.get('n',''))}", st_q))
        if g.get("au"):
            story.append(Paragraph(f"音频：{esc(g['au'])}", st_meta))
        story.append(Spacer(1, 2))
        for sq in g["qs"]:
            story.append(Paragraph(f"　· {esc(sq['q'])}", st_q))
            story.append(Spacer(1, 2))
            story.append(Paragraph(render_options(sq["op"], sq["an"]), st_op))
            story.append(Spacer(1, 2))
            ans_letter = LETTERS[sq["an"]] if 0 <= sq["an"] < 4 else "?"
            story.append(Paragraph(f"<b>答案：{ans_letter}</b>　{esc(sq.get('ex',''))}", st_ans))
        story.append(Paragraph(f"{bk} 第{g['u']}单元 · {g['id']}", st_meta))
        story.append(Spacer(1, 8))

    doc.build(story)
    print("已生成:", OUT)


if __name__ == "__main__":
    build()
