# -*- coding: utf-8 -*-
"""生成《音乐家专题题库》PDF —— 封面 / 说明 / 试题 / 答案速查 / 详细解析

排版要点：
1. 每道题渲染为「单张扁平表格」(题干跨列 + 选项两列)，不使用嵌套表格，
   也不使用 KeepTogether，避免分页时整块内容被静默丢弃。
2. 页眉所属板块通过两遍构建确定：第一遍记录「页码 → 板块」，第二遍按记录绘制。
3. 中文段落一律左对齐，不使用两端对齐，避免字距被强行拉伸。
"""
import json, os, re, tempfile
from reportlab.lib.pagesizes import A4
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER, TA_RIGHT, TA_JUSTIFY
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfbase.pdfmetrics import stringWidth
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph,
                                Spacer, Table, TableStyle, PageBreak, Flowable,
                                NextPageTemplate)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'output', 'musician-questions.json')
OUT = os.path.join(ROOT, 'output', '音乐家专题题库.pdf')

SONG = '/System/Library/Fonts/Supplemental/Songti.ttc'
for nm, idx in (('SongtiBlack', 0), ('SongtiBold', 1), ('Songti', 6)):
    pdfmetrics.registerFont(TTFont(nm, SONG, subfontIndex=idx))
for nm in ('Songti', 'SongtiBold', 'SongtiBlack'):
    pdfmetrics.registerFontFamily(nm, normal=nm, bold='SongtiBold',
                                  italic=nm, boldItalic='SongtiBold')

INK    = colors.HexColor('#1B3A57')
ACCENT = colors.HexColor('#A67C3D')
DARK   = colors.HexColor('#222222')
GRAY   = colors.HexColor('#6E6E6E')
FAINT  = colors.HexColor('#B5B5B5')
RULE   = colors.HexColor('#D8D4CC')
STRIPE = colors.HexColor('#F6F4F0')

PAGE_W, PAGE_H = A4
LM, RM, TM, BM = 54, 54, 66, 58
AVAIL = PAGE_W - LM - RM


def esc(s):
    return (s or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;')


def S(name, **kw):
    base = dict(fontName='Songti', fontSize=10, leading=15, textColor=DARK, alignment=TA_LEFT)
    base.update(kw)
    return ParagraphStyle(name, **base)


st_stem  = S('stem',  fontSize=10.5, leading=16.2)
st_opt   = S('opt',   fontSize=9.6,  leading=13.9, textColor=colors.HexColor('#2C2C2C'))
st_ans   = S('ans',   fontSize=9.2,  leading=14.8)
st_ansn  = S('ansn',  fontName='SongtiBold', fontSize=8.8, leading=14.8,
             textColor=ACCENT, alignment=TA_RIGHT)
st_body  = S('body',  fontSize=10,   leading=18.5)
st_small = S('small', fontSize=8,    leading=11.5, textColor=GRAY)
st_h2    = S('h2',    fontName='SongtiBold', fontSize=13, leading=20,
             textColor=INK, spaceBefore=6, spaceAfter=8)
st_th    = S('th',    fontName='SongtiBold', fontSize=8.8, leading=13,
             textColor=colors.white, alignment=TA_CENTER)
st_cell  = S('cell',  fontSize=8.8, leading=13.5)
st_cellc = S('cellc', fontSize=8.8, leading=13.5, alignment=TA_CENTER)
st_li    = S('li',    fontSize=9.8, leading=18, leftIndent=12, firstLineIndent=-12)


class Mark(Flowable):
    """零高度标记：仅用于在第一遍构建中记录当前页码所属板块"""
    def __init__(self, title):
        Flowable.__init__(self)
        self.title = title
        self.width = 0
        self.height = 0
    def wrap(self, aw, ah):
        return 0, 0
    def draw(self):
        pass


class SectionBand(Flowable):
    """板块标题带：左侧色条 + 标题 + 说明 + 题数"""
    def __init__(self, index, title, desc, count):
        Flowable.__init__(self)
        self.index, self.title, self.desc, self.count = index, title, desc, count
        self.height = 34
    def wrap(self, aw, ah):
        self.width = aw
        return aw, self.height
    def draw(self):
        c = self.canv
        c.setFillColor(INK)
        c.rect(0, 9, 3.4, 21, stroke=0, fill=1)
        c.setFont('SongtiBlack', 14.5)
        c.setFillColor(INK)
        label = '%s　%s' % (self.index, self.title)
        c.drawString(13, 17, label)
        w = stringWidth(label, 'SongtiBlack', 14.5)
        c.setFont('Songti', 8.5)
        c.setFillColor(FAINT)
        c.drawString(13 + w + 12, 18, self.desc)
        c.setFillColor(ACCENT)
        c.drawRightString(self.width, 18, '共 %d 题' % self.count)
        c.setStrokeColor(RULE)
        c.setLineWidth(0.6)
        c.line(0, 4, self.width, 4)


class Doc(BaseDocTemplate):
    def __init__(self, *a, **kw):
        self.bands = list(kw.pop('bands', None) or [])   # [(page, label)] 板块起点
        self.marks = list(kw.pop('marks', None) or [])   # [(page, label)] 大标题起点
        self.recording = kw.pop('recording', False)
        BaseDocTemplate.__init__(self, *a, **kw)
    def afterFlowable(self, f):
        if isinstance(f, SectionBand):
            label = '%s　%s' % (f.index, f.title)
            if self.recording:
                self.bands.append((self.page, label))
            bm = 'sec-%d' % f.count
            self.canv.bookmarkPage(bm)
            try:
                self.canv.addOutlineEntry('%s %s（%d题）' % (f.index, f.title, f.count),
                                          bm, level=0, closed=False)
            except Exception:
                pass
        elif isinstance(f, Mark):
            if self.recording:
                self.marks.append((self.page, f.title))


def section_of(page, bands, marks):
    """页眉归属：本页板块 > 本页大标题 > 此前最近的一次分区起点"""
    same = [l for p, l in bands if p == page]
    if same:
        return same[0]
    sm = [l for p, l in marks if p == page]
    if sm:
        return sm[-1]
    cands = [(p, 1, l) for p, l in bands if p < page] + [(p, 0, l) for p, l in marks if p < page]
    if not cands:
        return ''
    cands.sort(key=lambda x: (x[0], x[1]))
    return cands[-1][2]


def make_on_body(get_section):
    def on_body(c, doc):
        c.saveState()
        c.setFont('Songti', 7.8)
        c.setFillColor(FAINT)
        c.drawString(LM, PAGE_H - 40, '音乐家专题题库')
        sec = get_section(doc.page)
        if sec:
            c.drawRightString(PAGE_W - RM, PAGE_H - 40, sec)
        c.setStrokeColor(RULE)
        c.setLineWidth(0.5)
        c.line(LM, PAGE_H - 46, PAGE_W - RM, PAGE_H - 46)
        c.setFont('Songti', 9)
        c.setFillColor(GRAY)
        c.drawCentredString(PAGE_W / 2, 30, '— %d —' % doc.page)
        c.setFont('Songti', 7.2)
        c.setFillColor(FAINT)
        c.drawRightString(PAGE_W - RM, 30, '音乐中考 · 音乐家专题')
        c.restoreState()
    return on_body


def on_cover(c, doc):
    data = doc.data
    c.saveState()
    c.setStrokeColor(ACCENT); c.setLineWidth(1.6)
    c.line(LM, PAGE_H - 72, PAGE_W - RM, PAGE_H - 72)
    c.setFont('Songti', 8.2); c.setFillColor(GRAY)
    c.drawString(LM, PAGE_H - 88, '初中音乐 · 中考复习专题资料')

    c.setFillColor(INK); c.setFont('SongtiBlack', 41)
    c.drawString(LM, PAGE_H - 190, '音乐家专题题库')
    c.setFillColor(ACCENT)
    c.rect(LM, PAGE_H - 208, 46, 3, stroke=0, fill=1)

    c.setFont('Songti', 11.4); c.setFillColor(GRAY)
    c.drawString(LM, PAGE_H - 236, '全 %d 道音乐家类题目 · 附答案速查与逐题解析' % data['total'])
    c.setFont('Songti', 9.2); c.setFillColor(FAINT)
    c.drawString(LM, PAGE_H - 256, '题型涵盖曲作者、词作者、代表作品、国籍身份与音乐家综合认知')

    # 中部引语
    c.setFont('Songti', 9.6); c.setFillColor(colors.HexColor('#8C8C8C'))
    c.drawCentredString(PAGE_W / 2, 452, '每一部作品背后，都有一位值得记住的名字。')
    c.setStrokeColor(colors.HexColor('#E4E0D8')); c.setLineWidth(0.6)
    tw = stringWidth('每一部作品背后，都有一位值得记住的名字。', 'Songti', 9.6)
    c.line(LM, 457, PAGE_W / 2 - tw / 2 - 14, 457)
    c.line(PAGE_W / 2 + tw / 2 + 14, 457, PAGE_W - RM, 457)

    # 五线谱装饰
    staff_y = 340
    c.setStrokeColor(colors.HexColor('#EFECE6')); c.setLineWidth(0.7)
    for i in range(5):
        c.line(LM, staff_y + i * 7.2, PAGE_W - RM, staff_y + i * 7.2)

    def note(x, y, filled=True, flag=False):
        c.setFillColor(ACCENT if filled else colors.white)
        c.setStrokeColor(ACCENT); c.setLineWidth(1.0)
        c.saveState(); c.translate(x, y); c.rotate(-22)
        c.ellipse(-4.6, -3.2, 4.6, 3.2, stroke=1, fill=1); c.restoreState()
        c.setStrokeColor(ACCENT); c.setLineWidth(1.1)
        c.line(x + 4.2, y + 1.2, x + 4.2, y + 26)
        if flag:
            p = c.beginPath(); p.moveTo(x + 4.2, y + 26)
            p.curveTo(x + 12, y + 21, x + 12, y + 14, x + 5.2, y + 12)
            c.drawPath(p, stroke=1, fill=0)

    note(LM + 30, staff_y + 1.2, flag=True)
    note(LM + 52, staff_y + 8.4)
    note(LM + 74, staff_y + 15.6)
    note(LM + 118, staff_y + 4, filled=False)
    note(LM + 140, staff_y + 11.2)

    # 统计
    stats = [('%d' % data['total'], '总题数'), ('%d' % data['creators'], '涉及创作者'),
             ('%d' % len(data['buckets']), '题型板块'), ('6 + 1', '教材册次')]
    bw = AVAIL / 4.0
    for i, (v, k) in enumerate(stats):
        x = LM + i * bw
        c.setFillColor(INK); c.setFont('SongtiBlack', 27)
        c.drawString(x, 200, v)
        c.setFillColor(GRAY); c.setFont('Songti', 8.6)
        c.drawString(x, 184, k)
        if i:
            c.setStrokeColor(RULE); c.setLineWidth(0.6)
            c.line(x - 16, 182, x - 16, 214)

    c.setStrokeColor(RULE); c.setLineWidth(0.6)
    c.line(LM, 78, PAGE_W - RM, 78)
    c.setFont('Songti', 8); c.setFillColor(GRAY)
    c.drawString(LM, 62, '生成日期：%s' % data['generatedAt'])
    c.drawRightString(PAGE_W - RM, 62, '题目来源：初中音乐教材 · 中考复习纲要')
    c.restoreState()


CN = ['一', '二', '三', '四', '五', '六', '七', '八']


def build_story(data):
    story = []
    story.append(NextPageTemplate('body'))
    story.append(PageBreak())

    # ---------- 使用说明 ----------
    story.append(Mark('使用说明'))
    story.append(Paragraph('使用说明', S('t1', fontName='SongtiBlack', fontSize=17,
                                        leading=24, textColor=INK, spaceAfter=8)))
    HAS_APP = data.get('appCount', 0) > 0
    if HAS_APP:
        story.append(Paragraph(
            '本册汇编初中音乐中考复习范围内全部音乐家类题目，共 %d 题：其中可独立作答的文字题 %d 道，'
            '另 %d 道来自 %d 个聆听题组（勾选音乐家时整组带入，需配合音频使用），单列为附录。'
            % (data['total'], data['mainCount'], data['appCount'], data['appGroups']), st_body))
        if data.get('dupQs'):
            story.append(Paragraph(
                '源题库中另有 %d 个聆听题组与本书附录完全重复（同曲目、同音频、同题干，共 %d 题），'
                '线上自由练习会把它们一并抽出，故线上显示题量为 %d；本册已去重，仅保留一份。'
                % (data['dupGroups'], data['dupQs'], data['mainCount'] + data['rawAppCount']), st_body))
    else:
        story.append(Paragraph(
            '本册汇编初中音乐中考复习范围内音乐家类题目中「代表作品」与「音乐家综合」两个板块，共 %d 题，'
            '涉及 %d 位中外音乐家。曲作者、词作者、国籍三类题已从题库中清除，不再收录。'
            % (data['total'], data['creators']), st_body))
    story.append(Spacer(1, 12))

    rows = [[Paragraph('板块', st_th), Paragraph('内容', st_th),
             Paragraph('题数', st_th), Paragraph('编号范围', st_th)]]
    acc = 0
    for i, b in enumerate(data['buckets'], 1):
        s, e = acc + 1, acc + len(b['items'])
        rows.append([Paragraph('%s　%s' % (CN[i - 1], b['title']), st_cell),
                     Paragraph(b['desc'], st_cell),
                     Paragraph(str(len(b['items'])), st_cellc),
                     Paragraph('%d – %d' % (s, e), st_cellc)])
        acc = e
    if HAS_APP:
        sa, ea = acc + 1, acc + data['appCount']
        rows.append([Paragraph('附　聆听题组', st_cell),
                     Paragraph('配合音频使用，整组题目', st_cell),
                     Paragraph(str(data['appCount']), st_cellc),
                     Paragraph('%d – %d' % (sa, ea), st_cellc)])
        acc = ea
    rows.append([Paragraph('<b>合计</b>', st_cell), Paragraph('—', st_cell),
                 Paragraph('<b>%d</b>' % acc, st_cellc),
                 Paragraph('1 – %d' % acc, st_cellc)])
    t = Table(rows, colWidths=[128, 208, 62, AVAIL - 398], repeatRows=1)
    t.setStyle(TableStyle([
        ('BACKGROUND', (0, 0), (-1, 0), INK),
        ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
        ('TOPPADDING', (0, 0), (-1, -1), 6.5),
        ('BOTTOMPADDING', (0, 0), (-1, -1), 6.5),
        ('LEFTPADDING', (0, 0), (-1, -1), 8),
        ('RIGHTPADDING', (0, 0), (-1, -1), 8),
        ('LINEBELOW', (0, 1), (-1, -2), 0.4, RULE),
        ('LINEABOVE', (0, -1), (-1, -1), 0.9, ACCENT),
        ('BACKGROUND', (0, -1), (-1, -1), STRIPE),
        ('ROWBACKGROUNDS', (0, 1), (-1, -2), [colors.white, colors.HexColor('#FBFBF9')]),
    ]))
    story.append(t)
    story.append(Spacer(1, 18))

    story.append(Paragraph('编排体例', st_h2))
    _rules = ['<b>试题部分</b>（第 1 – %d 题）：分板块编排，每题四个选项，仅一处正确。' % data['mainCount']]
    if HAS_APP:
        _rules.append('<b>附录·聆听题组</b>（第 %d – %d 题）：按音频编号分组，需播放对应音频后作答；'
                      '音频对照表见篇末。' % (data['mainCount'] + 1, data['total']))
    _rules += ['<b>答案速查</b>：一页表格，按题号顺序排列，供快速核对与批改。',
               '<b>详细解析</b>：逐题给出正确选项、判断依据与教材出处，可直接用于讲评。']
    for txt in _rules:
        story.append(Paragraph('·　' + txt, st_li))
    story.append(Spacer(1, 10))

    story.append(Paragraph('难度与分布', st_h2))
    gtxt = '　'.join(['%s %d 题' % (k, v) for k, v in data['grades'].items()])
    story.append(Paragraph('按教材册次分布：' + esc(gtxt) + '。', st_body))
    story.append(Paragraph('正确答案分布：A %d 题、B %d 题、C %d 题、D %d 题。'
                           '可用于零提示的闭卷自测。' % tuple(data['answerDist']),
                           S('p2', fontSize=10, leading=18.5, spaceBefore=8)))
    story.append(Spacer(1, 10))

    story.append(Paragraph('建议用法', st_h2))
    if HAS_APP:
        n12 = len(data['buckets'][0]['items']) + len(data['buckets'][1]['items'])
        _use = ('第一遍按板块顺序完成；第二遍只做错题，结合解析回看教材原单元；'
                '第三遍使用答案速查表限时自测。曲作者与词作者两个板块合计 %d 题，'
                '占文字题的八成以上，属中考高频考点，建议优先攻克。附录聆听题组宜配合音频在课堂上使用。' % n12)
    else:
        _use = ('先按板块顺序通读，把每位音乐家与其代表作、生平特征对应起来；'
                '再用答案速查表遮住答案限时自测，错题回到详细解析核查依据。'
                '本册题目量小而针对性集中，适合考前一周反复精练。')
    story.append(Paragraph(_use, st_body))

    # ---------- 试题 ----------
    story.append(PageBreak())
    story.append(Mark('试题'))
    story.append(Paragraph('试　题', S('t2', fontName='SongtiBlack', fontSize=18,
                                      leading=26, textColor=INK, spaceAfter=3)))
    story.append(Paragraph('共 %d 题　·　每题 4 个选项，只有一项正确' % data['total'],
                           S('sub2', fontSize=9, leading=14, textColor=GRAY, spaceAfter=8)))
    story.append(Spacer(1, 4))

    half = AVAIL / 2.0
    for bi, b in enumerate(data['buckets']):
        if bi > 0:
            story.append(PageBreak())
        story.append(SectionBand(CN[bi], b['title'], b['desc'], len(b['items'])))
        story.append(Spacer(1, 4))
        for it in b['items']:
            stem = Paragraph('<b>%d．</b>　%s' % (it['no'], esc(it['q'])), st_stem)
            opts = [Paragraph('%s．　%s' % ('ABCD'[j], esc(o)), st_opt) for j, o in enumerate(it['op'])]
            data_rows = [[stem, ''],
                         [opts[0], opts[1]],
                         [opts[2], opts[3]]]
            qt = Table(data_rows, colWidths=[half, half], splitByRow=0)
            qt.setStyle(TableStyle([
                ('SPAN', (0, 0), (1, 0)),
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 6),
                ('TOPPADDING', (0, 0), (-1, 0), 0),
                ('BOTTOMPADDING', (0, 0), (-1, 0), 3),
                ('TOPPADDING', (0, 1), (-1, -1), 1.2),
                ('BOTTOMPADDING', (0, 1), (-1, -1), 1.2),
            ]))
            story.append(qt)
            story.append(Spacer(1, 8.5))

    if HAS_APP:
        # ---------- 附录：聆听题组 ----------
        story.append(PageBreak())
        story.append(Mark('附录　聆听题组'))
        story.append(Paragraph('附录　聆听题组', S('t2b', fontName='SongtiBlack', fontSize=18,
                                                 leading=26, textColor=INK, spaceAfter=3)))
        story.append(Paragraph(
            '第 %d – %d 题　·　共 %d 组 / %d 题　·　需先播放对应音频再作答，音频对照表见篇末'
            % (data['mainCount'] + 1, data['total'], data['appGroups'], data['appCount']),
            S('sub2b', fontSize=9, leading=14, textColor=GRAY, spaceAfter=8)))
        story.append(Spacer(1, 4))

        for grp in data['appendix']:
            head = Table([[Paragraph('音频 %s' % grp['code'],
                                     S('gc', fontName='SongtiBold', fontSize=9.2, leading=14, textColor=ACCENT)),
                           Paragraph(esc(grp['unit']),
                                     S('gu', fontSize=8.4, leading=14, textColor=FAINT, alignment=TA_RIGHT))]],
                         colWidths=[AVAIL * 0.42, AVAIL * 0.58])
            head.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (-1, -1), 0),
                ('TOPPADDING', (0, 0), (-1, -1), 3),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 2),
                ('LINEBELOW', (0, 0), (-1, -1), 0.5, RULE),
            ]))
            story.append(head)
            story.append(Spacer(1, 4))
            for it in grp['items']:
                stem = Paragraph('<b>%d．</b>　%s' % (it['no'], esc(it['q'])), st_stem)
                opts = [Paragraph('%s．　%s' % ('ABCD'[j], esc(o)), st_opt) for j, o in enumerate(it['op'])]
                qt = Table([[stem, ''], [opts[0], opts[1]], [opts[2], opts[3]]],
                           colWidths=[half, half], splitByRow=0)
                qt.setStyle(TableStyle([
                    ('SPAN', (0, 0), (1, 0)),
                    ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                    ('LEFTPADDING', (0, 0), (-1, -1), 0),
                    ('RIGHTPADDING', (0, 0), (-1, -1), 6),
                    ('TOPPADDING', (0, 0), (-1, 0), 0),
                    ('BOTTOMPADDING', (0, 0), (-1, 0), 3),
                    ('TOPPADDING', (0, 1), (-1, -1), 1.2),
                    ('BOTTOMPADDING', (0, 1), (-1, -1), 1.2),
                ]))
                story.append(qt)
                story.append(Spacer(1, 7))
            story.append(Spacer(1, 6))

    # ---------- 答案速查 ----------
    story.append(PageBreak())
    story.append(Mark('答案速查'))
    story.append(Paragraph('答案速查', S('t3', fontName='SongtiBlack', fontSize=18,
                                        leading=26, textColor=INK, spaceAfter=3)))
    story.append(Paragraph('按题号顺序排列，每题答案为其正确选项字母',
                           S('sub3', fontSize=9, leading=14, textColor=GRAY, spaceAfter=12)))
    flat = [it for b in data['buckets'] for it in b['items']]
    COLS = 10
    grid, col = [], []
    for it in flat:
        col.append(Paragraph('%d　<b>%s</b>' % (it['no'], 'ABCD'[it['an']]),
                             S('g', fontSize=8.8, leading=12.4, alignment=TA_CENTER)))
        if len(col) == COLS:
            grid.append(col); col = []
    if col:
        grid.append(col + [''] * (COLS - len(col)))
    at = Table(grid, colWidths=[AVAIL / COLS] * COLS)
    style = [('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
             ('TOPPADDING', (0, 0), (-1, -1), 5.4),
             ('BOTTOMPADDING', (0, 0), (-1, -1), 5.4),
             ('GRID', (0, 0), (-1, -1), 0.35, RULE),
             ('BOX', (0, 0), (-1, -1), 0.9, INK)]
    for r in range(len(grid)):
        if r % 2 == 1:
            style.append(('BACKGROUND', (0, r), (-1, r), colors.HexColor('#FBFAF7')))
    at.setStyle(TableStyle(style))
    story.append(at)
    story.append(Spacer(1, 14))
    story.append(Paragraph('提示：本表仅用于核对，建议先独立完成试题后再查阅，以免影响自测效果。',
                           S('tip', fontSize=8.6, leading=13, textColor=GRAY)))

    if HAS_APP:
        # ---- 答案速查（附录） ----
        story.append(PageBreak())
        story.append(Mark('答案速查·聆听题'))
        story.append(Paragraph('答案速查（二）聆听题',
                               S('t3b', fontName='SongtiBlack', fontSize=15, leading=23,
                                 textColor=INK, spaceAfter=3)))
        story.append(Paragraph('第 %d – %d 题' % (data['mainCount'] + 1, data['total']),
                               S('sub3b', fontSize=9, leading=14, textColor=GRAY, spaceAfter=10)))
        app_items = [it for g in data['appendix'] for it in g['items']]
        grid2, col2 = [], []
        for it in app_items:
            col2.append(Paragraph('%d　<b>%s</b>' % (it['no'], 'ABCD'[it['an']]),
                                  S('g2', fontSize=8.8, leading=12.4, alignment=TA_CENTER)))
            if len(col2) == COLS:
                grid2.append(col2); col2 = []
        if col2:
            grid2.append(col2 + [''] * (COLS - len(col2)))
        at2 = Table(grid2, colWidths=[AVAIL / COLS] * COLS)
        s2 = [('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
              ('TOPPADDING', (0, 0), (-1, -1), 5.4),
              ('BOTTOMPADDING', (0, 0), (-1, -1), 5.4),
              ('GRID', (0, 0), (-1, -1), 0.35, RULE),
              ('BOX', (0, 0), (-1, -1), 0.9, INK)]
        for r in range(len(grid2)):
            if r % 2 == 1:
                s2.append(('BACKGROUND', (0, r), (-1, r), colors.HexColor('#FBFAF7')))
        at2.setStyle(TableStyle(s2))
        story.append(at2)

    if HAS_APP:
        # ---- 音频索引 ----
        story.append(PageBreak())
        story.append(Mark('音频索引'))
        story.append(Paragraph('音频索引（教师用）',
                               S('ah', fontName='SongtiBold', fontSize=11.5, leading=18,
                                 textColor=ACCENT, spaceAfter=2)))
        story.append(Paragraph('按附录编号查对应曲目，播放后即可使用前页题组',
                               S('ah2', fontSize=8.4, leading=13, textColor=GRAY, spaceAfter=7)))
        arows = [[Paragraph('编号', st_th), Paragraph('单元', st_th),
                  Paragraph('曲目', st_th), Paragraph('题量', st_th)]]
        for g in data['appendix']:
            arows.append([Paragraph(g['code'], st_cellc),
                          Paragraph(esc(g['unit']), st_cell),
                          Paragraph(esc(g['song']), st_cell),
                          Paragraph(str(len(g['items'])), st_cellc)])
        aT = Table(arows, colWidths=[62, 150, AVAIL - 254, 42], repeatRows=1)
        aT.setStyle(TableStyle([
            ('BACKGROUND', (0, 0), (-1, 0), INK),
            ('VALIGN', (0, 0), (-1, -1), 'MIDDLE'),
            ('TOPPADDING', (0, 0), (-1, -1), 3.6),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 3.6),
            ('LEFTPADDING', (0, 0), (-1, -1), 6),
            ('RIGHTPADDING', (0, 0), (-1, -1), 6),
            ('LINEBELOW', (0, 1), (-1, -1), 0.35, RULE),
            ('ROWBACKGROUNDS', (0, 1), (-1, -1), [colors.white, colors.HexColor('#FBFBF9')]),
        ]))
        story.append(aT)

    # ---------- 详细解析 ----------
    story.append(PageBreak())
    story.append(Mark('详细解析'))
    story.append(Paragraph('详细解析', S('t4', fontName='SongtiBlack', fontSize=18,
                                        leading=26, textColor=INK, spaceAfter=3)))
    story.append(Paragraph('逐题给出正确选项与判断依据，末尾括号内为教材出处',
                           S('sub4', fontSize=9, leading=14, textColor=GRAY, spaceAfter=10)))

    def clean_ex(ex, right=''):
        """去掉解析开头的「正确答案：……」以及与之重复的正确选项文本"""
        t = (ex or '').strip()
        t = re.sub(r'^正确答案[：:]\s*', '', t)
        if right:
            if t.startswith(right):
                t = t[len(right):]
            elif t.rstrip('。．') == right.rstrip('。．'):
                t = ''
        t = t.lstrip('。．，、；: 　')
        return t.strip()

    for bi, b in enumerate(data['buckets']):
        story.append(Paragraph('%s　%s（%d 题）' % (CN[bi], b['title'], len(b['items'])),
                               S('h3', fontName='SongtiBold', fontSize=11, leading=18,
                                 textColor=ACCENT, spaceBefore=12, spaceAfter=6)))
        rows = []
        for it in b['items']:
            letter = 'ABCD'[it['an']]
            right = it['op'][it['an']]
            ex = clean_ex(it['ex'], right)
            body = '<b><font color="#1B3A57">%s．%s</font></b>' % (letter, esc(right))
            if ex:
                body += '　' + esc(ex)
            if it['src'] and it['src'] not in ex:
                body += ' <font size="7.4" color="#8A8A8A">（%s）</font>' % esc(it['src'])
            rows.append([Paragraph('%d' % it['no'], st_ansn), Paragraph(body, st_ans)])
        tt = Table(rows, colWidths=[22, AVAIL - 22])
        tt.setStyle(TableStyle([
            ('VALIGN', (0, 0), (-1, -1), 'TOP'),
            ('LEFTPADDING', (0, 0), (-1, -1), 0),
            ('RIGHTPADDING', (0, 0), (0, -1), 8),
            ('RIGHTPADDING', (1, 0), (1, -1), 0),
            ('TOPPADDING', (0, 0), (-1, -1), 3.8),
            ('BOTTOMPADDING', (0, 0), (-1, -1), 3.8),
        ]))
        story.append(tt)

    if HAS_APP:
        # ---- 附录解析 ----
        story.append(PageBreak())
        story.append(Mark('附录解析'))
        story.append(Paragraph('附录解析（聆听题组）',
                               S('t5', fontName='SongtiBlack', fontSize=15, leading=23,
                                 textColor=INK, spaceAfter=3)))
        story.append(Paragraph('第 %d – %d 题　·　正确选项与判断依据'
                               % (data['mainCount'] + 1, data['total']),
                               S('sub5', fontSize=9, leading=14, textColor=GRAY, spaceAfter=10)))
        for grp in data['appendix']:
            story.append(Paragraph('%s　%s' % (grp['code'], esc(grp['unit'])),
                                   S('h4', fontName='SongtiBold', fontSize=9.6, leading=16,
                                     textColor=ACCENT, spaceBefore=8, spaceAfter=4)))
            rows = []
            for it in grp['items']:
                letter = 'ABCD'[it['an']]
                right = it['op'][it['an']]
                ex = clean_ex(it['ex'], right)
                body = '<b><font color="#1B3A57">%s．%s</font></b>' % (letter, esc(right))
                if ex:
                    body += '　' + esc(ex)
                if it['src'] and it['src'] not in ex:
                    body += ' <font size="7.4" color="#8A8A8A">（%s）</font>' % esc(it['src'])
                rows.append([Paragraph('%d' % it['no'], st_ansn), Paragraph(body, st_ans)])
            tt = Table(rows, colWidths=[26, AVAIL - 26])
            tt.setStyle(TableStyle([
                ('VALIGN', (0, 0), (-1, -1), 'TOP'),
                ('LEFTPADDING', (0, 0), (-1, -1), 0),
                ('RIGHTPADDING', (0, 0), (0, -1), 8),
                ('RIGHTPADDING', (1, 0), (1, -1), 0),
                ('TOPPADDING', (0, 0), (-1, -1), 3.2),
                ('BOTTOMPADDING', (0, 0), (-1, -1), 3.2),
            ]))
            story.append(tt)

    story.append(Spacer(1, 18))
    story.append(Paragraph('— 全册完 —', S('end', fontSize=9, leading=14,
                                          textColor=FAINT, alignment=TA_CENTER)))
    return story


def build(bands=None, marks=None, recording=False, target=None):
    data = json.load(open(DATA, encoding='utf-8'))
    out = target or OUT
    doc = Doc(out, pagesize=A4, leftMargin=LM, rightMargin=RM, topMargin=TM, bottomMargin=BM,
              title='音乐家专题题库', author='音乐中考',
              subject='初中音乐中考 · 音乐家类题目汇编',
              bands=bands, marks=marks, recording=recording)
    doc.data = data

    def get_section(page):
        return section_of(page, doc.bands, doc.marks)

    cover_frame = Frame(LM, BM, AVAIL, PAGE_H - TM - BM, id='cf')
    body_frame = Frame(LM, BM, AVAIL, PAGE_H - TM - BM - 6, id='bf',
                       leftPadding=0, rightPadding=0, topPadding=0, bottomPadding=0)
    doc.addPageTemplates([
        PageTemplate(id='cover', frames=[cover_frame], onPage=on_cover),
        PageTemplate(id='body', frames=[body_frame], onPage=make_on_body(get_section)),
    ])
    doc.build(build_story(data))
    return doc


if __name__ == '__main__':
    tmp = os.path.join(tempfile.gettempdir(), 'musician_pass1.pdf')
    d1 = build(recording=True, target=tmp)
    bands, marks = list(d1.bands), list(d1.marks)
    build(bands=bands, marks=marks, recording=False, target=OUT)
    if os.path.exists(tmp):
        os.remove(tmp)
    print('PDF 已生成:', OUT)
    print('总页数: %d  大小: %.1f KB' % (d1.page, os.path.getsize(OUT) / 1024))
    print('页眉分区:', dict(sorted({p: l for p, l in bands}.items())))
