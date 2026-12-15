# -*- coding: utf-8 -*-
"""生成「待删除题目审核清单」PDF：答案恰好为「歌曲」的题。"""
import json, os
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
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

data = json.load(open('/tmp/exact-song.json', encoding='utf-8'))

styles = {
    'title': ParagraphStyle('title', fontName=FONT, fontSize=18, leading=26, spaceAfter=6, alignment=1),
    'sub': ParagraphStyle('sub', fontName=FONT, fontSize=10, leading=14, textColor=colors.HexColor('#666666'), alignment=1, spaceAfter=14),
    'q': ParagraphStyle('q', fontName=FONT, fontSize=11, leading=18, spaceAfter=3),
}

def esc(s):
    if s is None: return ''
    return str(s).replace('&','&amp;').replace('<','&lt;').replace('>','&gt;')

doc = SimpleDocTemplate(
    os.path.join(ROOT, 'output', '待删除题目审核清单.pdf'),
    pagesize=A4, topMargin=20*mm, bottomMargin=20*mm,
    leftMargin=18*mm, rightMargin=18*mm,
    title='待删除题目审核清单'
)

story = []
story.append(Paragraph('待删除题目审核清单', styles['title']))
story.append(Paragraph('删除规则：答案恰好为「歌曲」二字的题目　|　共 %d 题　|　生成日期 2026-12-14' % len(data), styles['sub']))

for i, q in enumerate(data, 1):
    op = q.get('op') or []
    an = q.get('an')
    lines = ['%d. %s' % (i, esc(q.get('q','')))]
    for j, o in enumerate(op):
        mark = '　← 答案' if j == an else ''
        lines.append('　　%s. %s%s' % (chr(ord('A')+j), esc(o), mark))
    story.append(Paragraph('<br/>'.join(lines), styles['q']))
    story.append(Spacer(1, 5*mm))

doc.build(story)
print('已生成: output/待删除题目审核清单.pdf')
print('总题数:', len(data))
