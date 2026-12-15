# -*- coding: utf-8 -*-
"""生成「待删除题目审核清单」PDF：逐题列出题干、选项、正确答案。"""
import json, os
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.cidfonts import UnicodeCIDFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

try:
    pdfmetrics.registerFont(TTFont('STHeiti', '/System/Library/Fonts/STHeiti Medium.ttc', subfontIndex=0))
    FONT = 'STHeiti'
except Exception:
    pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
    FONT = 'STSong-Light'

data = json.load(open('/tmp/del-questions.json', encoding='utf-8'))

T_NAMES = {'C': '常识', 'J': '判断', 'Y': '乐理', 'S': '识谱', None: '听辨'}

# 分组
groups = {}
for q in data:
    t = q.get('t') or 'L'
    groups.setdefault(t, []).append(q)

order = ['J', 'C', 'Y', 'S', 'L']
titles = {'J': '判断题', 'C': '常识题', 'Y': '乐理题', 'S': '识谱题', 'L': '听辨题'}

styles = {
    'title': ParagraphStyle('title', fontName=FONT, fontSize=18, leading=24, spaceAfter=6, alignment=1),
    'sub': ParagraphStyle('sub', fontName=FONT, fontSize=10, leading=14, textColor=colors.HexColor('#666666'), alignment=1, spaceAfter=12),
    'h2': ParagraphStyle('h2', fontName=FONT, fontSize=14, leading=20, spaceBefore=10, spaceAfter=6, textColor=colors.HexColor('#1a1a1a')),
    'q': ParagraphStyle('q', fontName=FONT, fontSize=10.5, leading=16),
    'ans': ParagraphStyle('ans', fontName=FONT, fontSize=9.5, leading=14, textColor=colors.HexColor('#c0392b')),
}

def esc(s):
    if s is None: return ''
    return str(s).replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

doc = SimpleDocTemplate(
    os.path.join(ROOT, 'output', '待删除题目审核清单.pdf'),
    pagesize=A4, topMargin=18*mm, bottomMargin=18*mm,
    leftMargin=16*mm, rightMargin=16*mm,
    title='待删除题目审核清单'
)

story = []
story.append(Paragraph('待删除题目审核清单', styles['title']))
story.append(Paragraph('删除规则：题干含「作词 / 作曲 / 词作者 / 曲作者 / 词曲」的题目　|　共 %d 题　|　生成日期 2026-12-14' % len(data), styles['sub']))

story.append(Spacer(1, 4*mm))

seq = 0
for t in order:
    qs = groups.get(t, [])
    if not qs:
        continue
    story.append(Paragraph('%s（%d 题）' % (titles[t], len(qs)), styles['h2']))
    for q in qs:
        seq += 1
        op = q.get('op') or []
        an = q.get('an')
        lines = ['%d. %s' % (seq, esc(q.get('q', '')))]
        for i, o in enumerate(op):
            mark = '　← 答案' if i == an else ''
            lines.append('　　%s. %s%s' % (chr(ord('A')+i), esc(o), mark))
        body = '<br/>'.join(lines)
        story.append(Paragraph(body, styles['q']))
        story.append(Spacer(1, 2.5*mm))

doc.build(story)
print('已生成: output/待删除题目审核清单.pdf')
print('总题数:', len(data))
