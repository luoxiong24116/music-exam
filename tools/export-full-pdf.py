# -*- coding: utf-8 -*-
"""导出音乐中考完整题库为单一大 PDF（分类分段编号 + 附答案）。
用 reportlab Platypus 直接生成，中文用系统 STHeiti 字体。
"""
import json, subprocess, os
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.platypus import (SimpleDocTemplate, Paragraph, Spacer, PageBreak,
                                Table, TableStyle, HRFlowable)
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.cidfonts import UnicodeCIDFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# ---- 注册中文字体 ----
try:
    pdfmetrics.registerFont(TTFont('STHeiti', '/System/Library/Fonts/STHeiti Medium.ttc', subfontIndex=0))
    FONT = 'STHeiti'
    FBOLD = 'STHeiti'
except Exception:
    pdfmetrics.registerFont(UnicodeCIDFont('STSong-Light'))
    FONT = 'STSong-Light'
    FBOLD = 'STSong-Light'

def load_js_var(path, var):
    code = open(path, encoding='utf-8').read()
    script = code + "\nprocess.stdout.write(JSON.stringify(%s));" % var
    p = subprocess.run(['node', '-e', script], capture_output=True, text=True)
    if p.returncode != 0:
        raise RuntimeError(p.stderr)
    return json.loads(p.stdout)

QBANK = load_js_var(os.path.join(ROOT, 'js/qbank.js'), 'QBANK')
GROUPS = load_js_var(os.path.join(ROOT, 'js/qbank.js'), 'GROUPS')
PAPERS2 = load_js_var(os.path.join(ROOT, 'js/papers2.js'), 'PAPERS2')

TY = {'C': '常识单选', 'J': '判断题', 'Y': '乐理题', 'S': '识谱题'}
BK_ORDER = ['7A', '7B', '8A', '8B', '9A', 'EXAM', '']
BK_NAME = {'7A': '七年级上册', '7B': '七年级下册', '8A': '八年级上册',
           '8B': '八年级下册', '9A': '九年级上册', 'EXAM': '综合/真题', '': '其他/通用'}
LTR = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']

def esc(s):
    return s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')

def opt_text(q):
    if q.get('imgs'):
        files = [os.path.basename(p) for p in q['imgs']]
        out = []
        for i, f in enumerate(files):
            lab = q['op'][i] if i < len(q['op']) else '图%s' % LTR[i]
            out.append('%s.〔图：%s〕' % (LTR[i], f))
        return out
    if q.get('img'):
        return ['（见图片：%s）' % os.path.basename(q['img'])]
    return ['%s. %s' % (LTR[i], t) for i, t in enumerate(q.get('op', []))]

def answer_text(q):
    an = q.get('an')
    if an is None:
        return '无'
    op = q.get('op', [])
    if q.get('imgs'):
        if 0 <= an < len(q.get('imgs', [])):
            return '%s（%s）' % (os.path.basename(q['imgs'][an]), LTR[an])
        return LTR[an]
    if 0 <= an < len(op):
        return '%s. %s' % (LTR[an], op[an])
    return LTR[an]

# ---- 样式 ----
S_TITLE = ParagraphStyle('t', fontName=FONT, fontSize=18, leading=24, alignment=1, spaceAfter=2)
S_SUB = ParagraphStyle('s', fontName=FONT, fontSize=10, leading=14, alignment=1, textColor=colors.HexColor('#666666'), spaceAfter=8)
S_H2 = ParagraphStyle('h2', fontName=FBOLD, fontSize=14, leading=18, textColor=colors.white,
                      backColor=colors.HexColor('#333333'), spaceBefore=10, spaceAfter=6,
                      borderPadding=(4, 6, 4, 6))
S_H3 = ParagraphStyle('h3', fontName=FBOLD, fontSize=11, leading=15, textColor=colors.HexColor('#0b5394'),
                      spaceBefore=8, spaceAfter=3)
S_Q = ParagraphStyle('q', fontName=FONT, fontSize=10, leading=14, spaceAfter=1)
S_ANS = ParagraphStyle('a', fontName=FONT, fontSize=9, leading=12, textColor=colors.HexColor('#0a7d2c'), leftIndent=18, spaceAfter=3)
S_GRP = ParagraphStyle('g', fontName=FBOLD, fontSize=10.5, leading=14, textColor=colors.HexColor('#1a1a1a'), spaceBefore=4)
S_META = ParagraphStyle('m', fontName=FONT, fontSize=8.5, leading=12, textColor=colors.HexColor('#888888'))

def build_story():
    story = []
    story.append(Paragraph('音乐中考模拟试题 · 全题库', S_TITLE))
    story.append(Paragraph('共 %d 道客观小题 + %d 个听辨题组 + %d 套模拟卷 · 分类分段编号 · 附答案'
                           % (len(QBANK), len(GROUPS), len(PAPERS2)), S_SUB))

    # 目录
    story.append(Paragraph('目　录', S_H2))
    toc = [
        '第一部分　客观题（常识单选 / 判断题 / 乐理题 / 识谱题，按册别分段编号）',
        '第二部分　听辨题组（按册别，题组-小题 两级编号）',
        '第三部分　模拟卷（共 %d 套，按卷内小题编号）' % len(PAPERS2),
    ]
    for t in toc:
        story.append(Paragraph('　' + t, S_Q))

    # ============ 第一部分：客观题 ============
    story.append(Paragraph('第一部分　客观题', S_H2))
    for tkey in ['C', 'J', 'Y', 'S']:
        items = [q for q in QBANK if q.get('t') == tkey]
        if not items:
            continue
        by_bk = {}
        for q in items:
            by_bk.setdefault(q.get('bk', ''), []).append(q)
        for bk in BK_ORDER:
            if bk not in by_bk:
                continue
            story.append(Paragraph('%s · %s（%d 题）' % (TY[tkey], BK_NAME.get(bk, bk), len(by_bk[bk])), S_H3))
            for i, q in enumerate(by_bk[bk], 1):
                opts = opt_text(q)
                txt = '<b>%d.</b> %s<br/>%s' % (i, esc(q.get('q', '')), '<br/>'.join('　　' + esc(o) for o in opts))
                story.append(Paragraph(txt, S_Q))
                story.append(Paragraph('答案：%s' % esc(answer_text(q)), S_ANS))

    # ============ 第二部分：听辨题组 ============
    story.append(Paragraph('第二部分　听辨题组', S_H2))
    by_bk = {}
    for g in GROUPS:
        by_bk.setdefault(g.get('bk', ''), []).append(g)
    gidx = 0
    for bk in BK_ORDER:
        if bk not in by_bk:
            continue
        story.append(Paragraph('听辨题组 · %s（%d 组）' % (BK_NAME.get(bk, bk), len(by_bk[bk])), S_H3))
        for g in by_bk[bk]:
            gidx += 1
            au = g.get('au') or {}
            song = au.get('song') or g.get('n') or ''
            story.append(Paragraph('题组 %d · %s（音频：%s）' % (gidx, esc(song), esc(au.get('file', g.get('id', '')))), S_GRP))
            for j, s in enumerate(g.get('qs', []), 1):
                opts = opt_text(s)
                txt = '<b>%d-%d.</b> %s<br/>%s' % (gidx, j, esc(s.get('q', '')), '<br/>'.join('　　' + esc(o) for o in opts))
                story.append(Paragraph(txt, S_Q))
                story.append(Paragraph('答案：%s' % esc(answer_text(s)), S_ANS))

    # ============ 第三部分：模拟卷 ============
    story.append(Paragraph('第三部分　模拟卷', S_H2))
    for p in PAPERS2:
        story.append(Paragraph(esc(p.get('title', p.get('id', ''))), S_H3))
        if p.get('desc'):
            story.append(Paragraph(esc(p['desc']), S_META))
        pi = 0
        for passage in p.get('passages', []):
            song = (passage.get('au') or {}).get('song', '')
            story.append(Paragraph('音频片段：%s' % esc(song), S_GRP))
            for s in passage.get('qs', []):
                pi += 1
                opts = opt_text(s)
                txt = '<b>%d.</b> %s<br/>%s' % (pi, esc(s.get('q', '')), '<br/>'.join('　　' + esc(o) for o in opts))
                story.append(Paragraph(txt, S_Q))
                story.append(Paragraph('答案：%s' % esc(answer_text(s)), S_ANS))
    return story

out_pdf = os.path.join(ROOT, 'output', '音乐中考全题库-分类编码.pdf')
os.makedirs(os.path.dirname(out_pdf), exist_ok=True)
doc = SimpleDocTemplate(out_pdf, pagesize=A4, topMargin=16*mm, bottomMargin=16*mm,
                        leftMargin=14*mm, rightMargin=14*mm,
                        title='音乐中考全题库', author='WorkBuddy')

def footer(canvas, docobj):
    canvas.saveState()
    canvas.setFont(FONT, 8)
    canvas.setFillColor(colors.HexColor('#999999'))
    canvas.drawCentredString(A4[0] / 2, 8 * mm, '第 %d 页' % docobj.page)
    canvas.restoreState()

doc.build(build_story(), onFirstPage=footer, onLaterPages=footer)
print('PDF 已生成:', out_pdf)
print('大小: %.1f KB' % (os.path.getsize(out_pdf) / 1024))
