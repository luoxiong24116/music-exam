# -*- coding: utf-8 -*-
"""生成含图片看图题的审核 PDF。"""
import json, subprocess
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable, Image
)
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER

pdfmetrics.registerFont(TTFont("Songti", "/System/Library/Fonts/Supplemental/Songti.ttc"))
pdfmetrics.registerFont(TTFont("Heiti", "/System/Library/Fonts/STHeiti Medium.ttc"))

OUT = "/Users/mac/WorkBuddy/音乐中考模拟试题/output/看图题导入审核.pdf"

# 从 qbank.js 提取新导入的看图题
node_code = '''
const fs=require("fs");
const s=fs.readFileSync("/Users/mac/WorkBuddy/音乐中考模拟试题/js/qbank.js","utf8");
const m=s.match(/QBANK\\s*=\\s*(\\[[\\s\\S]*?\\]);/);
const qb=eval(m[1]);
const news=qb.filter(q=>q.id>="Q02864"&&q.id<="Q02871");
console.log(JSON.stringify(news));
'''
result = subprocess.run(["node", "-e", node_code], capture_output=True, text=True)
questions = json.loads(result.stdout.strip())

LETTERS = ["A", "B", "C", "D"]

st_title = ParagraphStyle("title", fontName="Heiti", fontSize=20, leading=26,
                          alignment=TA_CENTER, textColor=colors.HexColor("#1a1a2e"))
st_sub = ParagraphStyle("sub", fontName="Songti", fontSize=10.5, leading=16,
                        alignment=TA_CENTER, textColor=colors.HexColor("#666666"))
st_q = ParagraphStyle("q", fontName="Songti", fontSize=11.5, leading=18,
                      textColor=colors.HexColor("#222222"))
st_op = ParagraphStyle("op", fontName="Songti", fontSize=10.5, leading=16,
                       leftIndent=14, textColor=colors.HexColor("#333333"))
st_ans = ParagraphStyle("ans", fontName="Songti", fontSize=9.5, leading=14,
                        leftIndent=14, textColor=colors.HexColor("#0a7d3c"))
st_meta = ParagraphStyle("meta", fontName="Songti", fontSize=8.5, leading=12,
                         textColor=colors.HexColor("#999999"))


def esc(s):
    return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


def build():
    doc = SimpleDocTemplate(OUT, pagesize=A4,
                            leftMargin=20*mm, rightMargin=20*mm,
                            topMargin=18*mm, bottomMargin=18*mm, title="看图题导入审核")
    story = []
    story.append(Paragraph("音乐中考 · 看图题导入审核", st_title))
    story.append(Spacer(1, 4))
    story.append(Paragraph(f"本次新增 {len(questions)} 道含图片题目（Q02864 ~ Q02871）", st_sub))
    story.append(Spacer(1, 6))
    story.append(HRFlowable(width="100%", thickness=1, color=colors.HexColor("#cccccc")))
    story.append(Spacer(1, 10))

    base = "/Users/mac/WorkBuddy/音乐中考模拟试题/"
    for idx, q in enumerate(questions, 1):
        story.append(Paragraph(f"{idx}. {esc(q['q'])}", st_q))
        story.append(Spacer(1, 4))
        # 图片
        img_rel = q.get("img", "")
        img_abs = base + img_rel
        import os
        if img_rel and os.path.exists(img_abs):
            try:
                im = Image(img_abs, width=100*mm, height=70*mm, kind="proportional")
                # 居中
                tbl = Table([[im]], colWidths=[170*mm])
                tbl.setStyle(TableStyle([
                    ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ]))
                story.append(tbl)
            except Exception as e:
                story.append(Paragraph(f"[图片无法加载: {img_rel}]", st_meta))
            story.append(Spacer(1, 4))
        # 选项
        for i, o in enumerate(q["op"]):
            mark = "　■" if i == q["an"] else "　□"
            story.append(Paragraph(f"{LETTERS[i]}. {esc(o)}{mark}", st_op))
        story.append(Spacer(1, 2))
        ans_letter = LETTERS[q["an"]] if 0 <= q["an"] < 4 else "?"
        story.append(Paragraph(f"<b>答案：{ans_letter}</b>　{esc(q.get('ex',''))}", st_ans))
        story.append(Paragraph(f"{esc(q.get('src',''))} · {q['id']} · 考点:{esc(q.get('kp',''))}", st_meta))
        story.append(Spacer(1, 10))

    doc.build(story)
    print("已生成:", OUT)


if __name__ == "__main__":
    build()
