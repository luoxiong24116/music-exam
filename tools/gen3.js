#!/usr/bin/env node
/* =============================================================================
   tools/gen3.js —— 题库后处理与扩充（三期）
   1. 删除全部教材结构题（kp=教材结构）
   2. 修复题面泄露答案（如《绣荷包（山西民歌）》地区题）
   3. 判断题全量校验修复（张冠李戴却张冠对的，如《十面埋伏》独奏曲）
   4. 识谱题力度记号：选项去字母、答案与谱例对齐（S020/S023/S025 等）
   5. 按 基础/中等/较难 三级打标（lv:1/2/3），新增中等题与较难题
   6. 新增情景图片题（8 首歌曲，imgs 字段）
   输入: src/qbank.js src/scoreq.js src/books/*.json audio/manifest.json
   输出: src/qbank.js src/scoreq.js（就地更新）
   运行: node tools/gen3.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const B = p => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));
const load = f => new Function(fs.readFileSync(path.join(ROOT, f), 'utf8') + ';return {GROUPS:typeof GROUPS!=="undefined"?GROUPS:null,QBANK:typeof QBANK!=="undefined"?QBANK:null,SCOREQ:typeof SCOREQ!=="undefined"?SCOREQ:null};')();

const { GROUPS, QBANK } = load('src/qbank.js');
let { SCOREQ } = load('src/scoreq.js');
/* 幂等：丢弃上次运行时追加的 S061+，随后重新生成 */
SCOREQ = SCOREQ.filter(x => parseInt(String(x.id).slice(1), 10) <= 60);
const BOOKS = ['7A', '7B', '8A', '8B', '9A'].map(b => B(`src/books/${b}.json`));
const COMMON = B('src/books/common.json');
const SONGS = [];
BOOKS.forEach(bk => bk.songs.forEach(s => SONGS.push(Object.assign({ b: bk.book, bc: bk.bookCn }, s))));
const byName = {}; SONGS.forEach(s => { byName[s.b + '|' + s.n] = s; });
const songOf = (bk, n) => byName[bk + '|' + n] || SONGS.find(s => s.n === n);

/* ---------- 确定性随机 ---------- */
let _s = 20261031;
const rnd = () => { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length) % a.length];
const shuffle = a => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[c[i], c[j]] = [c[j], c[i]]; } return c; };
const pickN = (a, n) => { const c = a.slice(), o = []; while (o.length < n && c.length) o.push(c.splice(Math.floor(rnd() * c.length), 1)[0]); return o; };
const norm = s => (s || '').replace(/[《》（）()·、，,。.！!？?：:；;"'“”‘’\s\-—～~]/g, '');
const qq = s => '《' + s + '》';

/* =============================================================================
   一、删除教材结构题
   ========================================================================== */
const beforeQ = QBANK.length;
const qb1 = QBANK.filter(x => x.kp !== '教材结构');
let gDel = 0;
GROUPS.forEach(g => {
  const k = g.qs.filter(x => x.kp !== '教材结构' && !/出自.*第.+单元|哪一个单元|哪一册教材/.test(x.q));
  gDel += g.qs.length - k.length; g.qs = k;
});
console.log('[1] 删除教材结构题：单题 %d 道，题组小题 %d 道', beforeQ - qb1.length, gDel);

/* =============================================================================
   二、修复题面泄露答案（曲名括号内含地区/体裁关键词）
   ========================================================================== */
function stripParens(name) { return name.replace(/[（(][^（）()]*[)）]/g, ''); }
const LEAK_WORDS = [];
SONGS.forEach(s => { if (s.region) LEAK_WORDS.push(s.region.replace(/民歌|一带|地区/g, '')); });
const LW = Array.from(new Set(LEAK_WORDS.filter(x => x && x.length >= 2)));
let leakFix = 0;
function fixLeak(qobj) {
  const stem = qobj.q || '';
  // 曲名括号内成分出现在任一选项关键词中 -> 剥掉括号
  const m = stem.match(/《([^》]+)》/);
  if (!m) return;
  const pm = m[1].match(/^(.*?)[（(]([^（）()]+)[)）]$/);
  if (!pm) return;
  const inside = pm[2];
  const hit = (qobj.op || []).some(o => {
    const k = String(o).replace(/地区|民歌|一带|风格/g, '');
    return k.length >= 2 && (inside.includes(k) || k.includes(inside.replace(/民歌/g, '')));
  });
  if (hit) {
    qobj.q = stem.replace(m[0], qq(pm[1]));
    leakFix++;
  }
}
qb1.forEach(fixLeak);
GROUPS.forEach(g => g.qs.forEach(fixLeak));
console.log('[2] 修复题面泄露：%d 道', leakFix);

/* =============================================================================
   三、判断题全量校验（语义等价守护）
   ========================================================================== */
/* 语义等价组：组内词互相视为同一概念 */
const EQUIV = [
  ['独奏', '独奏曲', '琵琶独奏', '古筝独奏曲', '二胡独奏曲', '唢呐独奏曲', '小提琴独奏曲', '钢琴独奏'],
  ['合唱', '合唱曲'], ['民歌', '山歌', '小调'], // 注意：山歌/小调是民歌的子类，单独处理
];
function sameSem(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const na = norm(a), nb = norm(b);
  if (!na || !nb) return false;
  if (na.includes(nb) || nb.includes(na)) return true;
  /* 独奏/独唱/合奏 等表演形式与体裁互判 */
  const solo = x => /独奏|独唱/.test(x);
  if ((solo(na) && /独奏曲|独奏/.test(nb)) || (solo(nb) && /独奏曲|独奏/.test(na))) return true;
  if (/合奏/.test(na) && /合奏曲|合奏/.test(nb)) return true;
  if (/民歌/.test(na) && /民歌/.test(nb)) return true;
  return false;
}
/* 该曲目的全部真实属性值集合 */
function truths(s) {
  return [s.genre, s.composer, s.lyric, s.region, s.inst, s.form, s.meter, s.key, s.tempo, s.emo]
    .filter(Boolean).map(String);
}
/* 判断：陈述中的属性值是否与该曲真实属性语义一致 */
function statementIsTrue(s, attrRe, value) {
  const t = truths(s);
  return t.some(v => sameSem(v, value)) ||
    (attrRe === 'composer' && s.composer && norm(s.composer).includes(norm(value))) ||
    (attrRe === 'inst' && s.inst && norm(s.inst).includes(norm(value)));
}

let jFix = 0, jDrop = 0;
const qb2 = [];
qb1.forEach(x => {
  if (x.t !== 'J') { qb2.push(x); return; }
  /* 解析：判断下列说法是否正确：《曲名》是一首X。/ 曲作者是X。/ 是X民歌。/ 由X主奏。 */
  const q = x.q;
  const s = SONGS.find(sg => q.includes(qq(sg.n)) || q.includes(qq(stripParens(sg.n))));
  if (!s) { qb2.push(x); return; }
  let attr = null, val = null, m;
  if ((m = q.match(/是一首(.+?)。/))) { attr = 'genre'; val = m[1]; }
  else if ((m = q.match(/曲作者是(.+?)。/))) { attr = 'composer'; val = m[1]; }
  else if ((m = q.match(/由(.+?)作曲。/))) { attr = 'composer'; val = m[1]; }
  else if ((m = q.match(/是(.+?民歌)。/))) { attr = 'region'; val = m[1] + '民歌'; }
  else if ((m = q.match(/由(.+?)主奏。/))) { attr = 'inst'; val = m[1]; }
  else if ((m = q.match(/属于(.+?)这一体裁。/))) { attr = 'genre'; val = m[1]; }
  else if ((m = q.match(/具有(.+?)的音乐风格。/))) { attr = 'region'; val = m[1]; }
  if (!attr) { qb2.push(x); return; }
  const actuallyTrue = statementIsTrue(s, attr, val);
  const claimed = x.an === 0; // an=0 表示系统判定"正确"
  if (actuallyTrue === claimed) { qb2.push(x); return; }
  /* 系统判定与事实不符：修复 */
  if (actuallyTrue && !claimed) {
    /* 原题为"错误陈述"但其实为真 -> 改成"正确"判断 */
    x.an = 0;
    x.ex = '正确答案：正确。' + (s.bc || '') + ' 第' + (s.u || '') + '单元 · ' + s.n + '，该表述与教材相符。';
    jFix++;
    qb2.push(x);
  } else {
    /* 原题为"正确陈述"但其实为假 -> 直接删除（陈述本身是假的，保留会误导） */
    jDrop++;
  }
});
console.log('[3] 判断题校验：修复 %d 道，删除 %d 道', jFix, jDrop);

/* =============================================================================
   四、识谱题力度记号修复：选项去字母 + 答案与谱例对齐
   ========================================================================== */
const DYN = { ppp: '最弱', pp: '很弱', p: '弱', mp: '中弱', mf: '中强', f: '强', ff: '很强', fff: '最强', sf: '突强', fp: '强后突弱', cresc: '渐强', dim: '渐弱' };
const CN2DYN = {}; Object.keys(DYN).forEach(k => { CN2DYN[DYN[k]] = k; });
function dynOfMarks(q) {
  const mk = (((q.score || {}).spec || {}).marks || []).filter(mk => DYN[mk.t]);
  return mk.map(mk => DYN[mk.t]);
}
function cnOfOption(o) {
  /* "中强（mf）"->"中强"；"p、mf、f"->"弱、中强、强"；"渐弱"->"渐弱" */
  return String(o).replace(/[（(][a-zA-Z.]+[)）]/g, '').replace(/[a-z]+/gi, t => DYN[t] || t).replace(/\s+/g, '');
}
let sFix = 0;
SCOREQ.forEach(x => {
  const exp = dynOfMarks(x);
  if (!exp.length) return;
  /* 选项中文化 */
  const oldOps = x.op.slice();
  x.op = x.op.map(cnOfOption);
  /* 期望答案：按谱例顺序 */
  const want = exp.join('、');
  let idx = x.op.findIndex(o => o.replace(/、|，/g, '') === want.replace(/、|，/g, ''));
  if (idx < 0) {
    /* 找不到完全匹配 -> 替换掉一个最不像的选项 */
    const repIdx = x.op.findIndex((o, i) => i !== x.an);
    x.op[repIdx >= 0 ? repIdx : 0] = want;
    idx = repIdx >= 0 ? repIdx : 0;
  }
  if (idx !== x.an || oldOps.join() !== x.op.join()) sFix++;
  x.an = idx;
  x.ex = '正确答案：' + want + '。谱例音符下方标注的力度记号为 ' +
    (((x.score || {}).spec || {}).marks || []).filter(mk => DYN[mk.t]).map(mk => mk.t).join(' 与 ') +
    '（' + want + '），其余选项的力度等级与谱例不符。';
});
console.log('[4] 力度记号识谱题修复：%d 道', sFix);

/* =============================================================================
   五、难度打标（lv: 1基础 2中等 3较难）
   ========================================================================== */
const LV1_KP = ['听辨·曲名', '速度力度', '乐器音色', '调式调号', '节奏节拍', '音乐常识', '体裁', '民歌', '基本乐理', '人声分类', '音乐家'];
function tagLv(q, base) {
  if (q.lv) return q;
  let lv = base || 1;
  if (q.dual) lv = Math.max(lv, 2);
  if (q.kp === '作品结构') lv = Math.max(lv, 2);
  if (q.kp === '创作手法') lv = Math.max(lv, 2);
  q.lv = lv; return q;
}
GROUPS.forEach(g => g.qs.forEach(x => tagLv(x, 1)));
qb2.forEach(x => {
  let lv = 1;
  if (x.kp === '音乐家' && /下列哪首作品|代表作/.test(x.q)) lv = 2;
  if (x.kp === '基本乐理' && /关于“/.test(x.q)) lv = 2;
  if (x.kp === '音乐知识') lv = 2;
  if (/下列作品中|哪首作品是/.test(x.q)) lv = Math.max(lv, 2);
  x.lv = lv;
});
SCOREQ.forEach(x => {
  let lv = 1;
  if (/分别是|有？$/.test(x.q)) lv = 2;
  if (/对比观察|创作手法|顺序/.test(x.q)) lv = 2;
  if (x.kp === '创作手法') lv = 3 > 2 && /变奏|重复/.test(x.q) ? 3 : 2;
  x.lv = lv;
});

/* =============================================================================
   六、新增中等 / 较难题
   ========================================================================== */
let nid = 0;
const maxId = qb2.reduce((m, x) => Math.max(m, parseInt(String(x.id).replace(/\D/g, ''), 10) || 0), 0);
nid = maxId;
const NEW = [];
function addQ(o) { o.id = 'Q' + String(++nid).padStart(5, '0'); NEW.push(o); }
function mkC(qst, right, pool, opt) {
  const ops = shuffle([right].concat(pool.filter(x => x !== right && norm(x) !== norm(right)).slice(0, 3)));
  while (ops.length < 4) ops.push('以上都不对');
  return Object.assign({ t: 'C', q: qst, op: ops, an: ops.indexOf(right) }, opt || {});
}
const CRAFTS = ['鱼咬尾', '同头换尾', '换头合尾', '变奏', '模进', '螺蛳结顶', '重复'];

/* ---------- A 创作手法（曲目级） ---------- */
const CRAFT_Q = [
  { n: '放马山歌', b: '7A', stem: '《放马山歌》的乐句“一句比一句短”，这种结构采用的创作手法是？', right: '螺蛳结顶', ex: '教材指出《放马山歌》结构采用“螺蛳结顶”，乐句一句比一句短。' },
  { n: '青春舞曲', b: '7A', stem: '《青春舞曲》前一句的尾音与后一句的首音相同，这种创作手法叫？', right: '鱼咬尾', ex: '前后乐句首尾同音相接，如同“咬”住前句尾巴，称为鱼咬尾。' },
  { n: '春江花月夜', b: '8B', stem: '民乐合奏《春江花月夜》由引子、主题乐段、主题的多次____及尾声构成。', right: '变奏', ex: '教材标注：乐曲由引子、主题乐段、主题的多次变奏及尾声构成。' },
];
CRAFT_Q.forEach(c => {
  const s = songOf(c.b, c.n);
  addQ(mkC(c.stem, c.right, CRAFTS.filter(x => x !== c.right), {
    lv: 2, ex: c.ex, src: (s ? s.bc + ' 第' + s.u + '单元 · ' : '') + c.n, kp: '创作手法', bk: c.b, u: s ? s.u : 0, focus: true
  }));
});
/* 素材来源 */
addQ(mkC('小提琴协奏曲《梁山伯与祝英台》以我国哪种戏曲的音调为素材？', '越剧', ['黄梅戏', '豫剧', '京剧'], {
  lv: 2, ex: '教材标注：全曲以越剧音调为素材，将戏曲音乐与西方交响音乐形式有机融合。', src: '九上 第4单元 · 梁山伯与祝英台', kp: '创作手法', bk: '9A', u: 4, focus: true
}));
addQ(mkC('《好汉歌》的曲调素材取自我国哪首民歌？', '《王大娘钉缸》', ['《谁不说俺家乡好》', '《绣荷包》', '《月儿弯弯照九州》'], {
  lv: 2, ex: '教材标注：《好汉歌》以我国北方广为流传的民间曲调（如河南民歌《王大娘钉缸》）创作而成。', src: '八下 第5单元 · 好汉歌', kp: '创作手法', bk: '8B', u: 5, focus: false
}));

/* ---------- B 弱起 / 乐句结构 ---------- */
addQ(mkC('《我们走在大路上》“极具动力的句式”指的是？', '弱起句式', ['切分句式', '附点句式', '连音句式'], {
  lv: 2, ex: '教材提示：注意歌曲极具动力的弱起句式，用豪迈的情绪演唱。', src: '七上 第1单元 · 我们走在大路上', kp: '音乐知识', bk: '7A', u: 1, focus: true
}));
addQ(mkC('《到敌人后方去》第Ⅰ、Ⅲ段的乐句有什么共同特点？', '都是弱起乐句', ['都是顶真乐句', '都是扩充乐句', '都是散板乐句'], {
  lv: 2, ex: '教材提示：演唱时注意Ⅰ、Ⅲ段的弱起乐句与Ⅱ段中附点音符的表现力。', src: '八下 第1单元 · 到敌人后方去', kp: '音乐知识', bk: '8B', u: 1, focus: true
}));
addQ(mkC('维吾尔族民歌《阿瓦尔古丽》由几个乐句组成？', '四个', ['两个', '三个', '五个'], {
  lv: 2, ex: '教材标注：这首民歌由四个长短不一的乐句组成。', src: '八上 第2单元 · 阿瓦尔古丽', kp: '作品结构', bk: '8A', u: 2, focus: true
}));
addQ(mkC('《阿瓦尔古丽》第一、三、四乐句的尾音都落在哪个音上？', '2（re）', ['1（do）', '3（mi）', '5（sol）'], {
  lv: 3, ex: '教材标注：第一、三、四句的尾音均落在“2”音上，颇具维吾尔民族音乐韵味。', src: '八上 第2单元 · 阿瓦尔古丽', kp: '作品结构', bk: '8A', u: 2, focus: true
}));

/* ---------- C 编钟编磬 / 八音 ---------- */
addQ(mkC('《楚商》欣赏中，教材要求我们分辨哪两种乐器不同的声音特点？', '编钟与编磬', ['编钟与古筝', '编磬与扬琴', '编钟与大鼓'], {
  lv: 2, ex: '教材要求：欣赏《楚商》时分辨编钟与编磬不同的声音特点。', src: '七上 第2单元 · 楚商', kp: '乐器音色', bk: '7A', u: 2, focus: true
}));
addQ(mkC('曾侯乙编钟出土于哪里？', '湖北随州', ['湖南长沙', '陕西西安', '河南安阳'], {
  lv: 2, ex: '教材标注：曾侯乙编钟出土于湖北随州，为战国时期文物，一套65件。', src: '七上 第2单元 · 楚商', kp: '音乐知识', bk: '7A', u: 2, focus: true
}));
addQ(mkC('按古代“八音”分类，编钟、编磬分别属于哪两类？', '金、石', ['丝、竹', '匏、土', '革、木'], {
  lv: 3, ex: '八音为金、石、丝、竹、匏、土、革、木；钟为金类，磬为石类，故钟磬之声又称“金石之声”。', src: '七上 第2单元 · 楚商', kp: '音乐知识', bk: '7A', u: 2, focus: true
}));

/* ---------- D 文化意蕴 / 出处 / 剧情 ---------- */
const CULTURE = [
  { n: '春江花月夜（歌曲）', b: '8B', stem: '歌曲《春江花月夜》的唱词源自哪位诗人的同名长诗？', right: '张若虚', pool: ['李白', '白居易', '苏轼'], ex: '教材标注：以唐代诗人张若虚同名长诗为唱词。' },
  { n: '阳关三叠', b: '8B', stem: '《阳关三叠》的歌词源自哪位诗人的送别诗？', right: '王维', pool: ['李白', '杜甫', '王昌龄'], ex: '歌词源自唐代王维《送元二使安西》（“劝君更尽一杯酒，西出阳关无故人”）。' },
  { n: '葬花吟', b: '8B', stem: '《葬花吟》是哪部电视剧的插曲，词作者是谁？', right: '《红楼梦》·曹雪芹', pool: ['《西游记》·吴承恩', '《水浒传》·施耐庵', '《三国演义》·罗贯中'], ex: '《葬花吟》为电视剧《红楼梦》插曲，歌词出自曹雪芹笔下林黛玉的《葬花吟》。' },
  { n: '滚滚长江东逝水', b: '8B', stem: '《滚滚长江东逝水》是哪部电视剧的片头曲？', right: '《三国演义》', pool: ['《水浒传》', '《红楼梦》', '《西游记》'], ex: '电视剧《三国演义》片头曲，〔明〕杨慎词，谷建芬曲，男中音独唱。' },
  { n: '思乡曲', b: '7B', stem: '教材建议以《思乡曲》呈示段和再现段为音乐背景，朗诵哪位诗人的《乡愁》？', right: '余光中', pool: ['艾青', '舒婷', '戴望舒'], ex: '教材“音乐与诗综合体验”：以《思乡曲》为背景音乐，有表情地朗诵余光中的现代诗《乡愁》。' },
  { n: '渔舟唱晚', b: '7B', stem: '“渔舟唱晚，响穷彭蠡之滨”出自哪位诗人的名篇？', right: '王勃《滕王阁序》', pool: ['李白《将进酒》', '杜甫《登高》', '范仲淹《岳阳楼记》'], ex: '古筝曲《渔舟唱晚》描绘夕阳西下、渔歌四起、渔夫荡桨归舟的情景，曲名意境出自王勃《滕王阁序》。' },
  { n: '十面埋伏', b: '8A', stem: '琵琶古曲《十面埋伏》描绘的是哪一历史事件？', right: '楚汉战争垓下决战', pool: ['三国赤壁之战', '秦末巨鹿之战', '宋金郾城之战'], ex: '教材标注：乐曲生动描绘公元前202年楚汉战争垓下决战中汉军击溃楚军的情景。' },
  { n: '十面埋伏', b: '8A', stem: '《十面埋伏》全曲分为多少个小段落？', right: '十三个', pool: ['八个', '十个', '十二个'], ex: '教材标注：全曲十三个小段落（列营、吹打、点将……得胜回营）。', lv: 3 },
  { n: '赛龙夺锦', b: '9A', stem: '广东音乐《赛龙夺锦》开头由什么乐器吹出号召性的引子，表示比赛开始？', right: '大唢呐', pool: ['竹笛', '笙', '箫'], ex: '教材标注：大唢呐吹起号召性引子（散板），表现端午佳节赛龙舟的欢乐情景。' },
  { n: '孤独的牧羊人', b: '9A', stem: '《孤独的牧羊人》典型的演唱风格是？', right: '约德尔唱法（真假声交替）', pool: ['咏叹调唱法', '呼麦唱法', '吟唱调'], ex: '教材标注：歌曲为典型的瑞士阿尔卑斯山区“约德尔”民歌风格，具有旋律跨度大、真假声交替等特点。' },
  { n: '孤独的牧羊人', b: '9A', stem: '《孤独的牧羊人》是哪部电影的插曲？', right: '《音乐之声》', pool: ['《音乐人生》', '《海上钢琴师》', '《放牛班的春天》'], ex: '电影《音乐之声》插曲，〔美〕哈默斯坦词，罗杰斯曲。' },
  { n: '红梅赞', b: '8A', stem: '《红梅赞》选自哪部歌剧？', right: '歌剧《江姐》', pool: ['歌剧《白毛女》', '歌剧《洪湖赤卫队》', '舞剧《红色娘子军》'], ex: '歌剧《江姐》选段，根据小说《红岩》改编，借红梅傲雪象征革命先烈坚贞不屈的气节。' },
  { n: '北风吹', b: '8A', stem: '《北风吹》选自哪部歌剧，唱段表现了谁的心情？', right: '歌剧《白毛女》·喜儿', pool: ['歌剧《江姐》·江姐', '歌剧《白毛女》·杨白劳', '舞剧《红色娘子军》·吴琼花'], ex: '歌剧《白毛女》选段，表现喜儿天真期盼爹爹回家过年的心情。' },
  { n: '甘洒热血写春秋', b: '8A', stem: '《甘洒热血写春秋》选自哪部现代京剧，表现的是哪位英雄人物？', right: '《智取威虎山》·杨子荣', pool: ['《沙家浜》·郭建光', '《红灯记》·李玉和', '《杜鹃山》·雷刚'], ex: '现代京剧《智取威虎山》选段，表现侦察英雄杨子荣深入匪巢、誓夺胜利的豪情壮志。' },
  { n: '要学那泰山顶上一青松', b: '8B', stem: '《要学那泰山顶上一青松》选自哪部现代京剧？', right: '《沙家浜》', pool: ['《智取威虎山》', '《红灯记》', '《海港》'], ex: '现代京剧《沙家浜》选段，唱词以青松比喻十八名新四军伤病员。' },
  { n: '夜深沉', b: '8B', stem: '京剧曲牌《夜深沉》主要展现哪种乐器的表现力？', right: '京胡', pool: ['二胡', '板胡', '高胡'], ex: '教材标注：《夜深沉》是主要展现京胡表现力的乐曲，曾用于《击鼓骂曹》《霸王别姬》。' },
  { n: '唱脸谱', b: '7B', stem: '《唱脸谱》是一首运用什么音乐元素创作的通俗歌曲？', right: '京剧音乐元素', pool: ['越剧音乐元素', '黄梅戏音乐元素', '豫剧音乐元素'], ex: '教材标注：运用京剧音乐元素创作的一首通俗歌曲，带我们走进京剧脸谱的艺术世界。' },
  { n: '红色娘子军（序曲）', b: '8B', stem: '舞剧《红色娘子军》中，被洪常青救出并成长为红军战士的主人公是？', right: '吴琼花', pool: ['喜儿', '江姐', '韩英'], ex: '教材剧情介绍：丫鬟吴琼花不堪南霸天压迫逃跑，被红军娘子军连党代表洪常青救出并指引参加红军。' },
  { n: '天鹅湖（场景）', b: '9A', stem: '《天鹅湖》的曲作者是？', right: '柴科夫斯基', pool: ['贝多芬', '莫扎特', '肖邦'], ex: '舞剧《天鹅湖》由俄国作曲家柴科夫斯基创作。' },
  { n: '饮酒歌', b: '9A', stem: '《饮酒歌》选自威尔第的哪部歌剧？', right: '《茶花女》', pool: ['《卡门》', '《图兰朵》', '《唐璜》'], ex: '歌剧《茶花女》选曲，〔意〕威尔第曲。' },
  { n: '东方的高高山冈上', b: '9A', stem: '《东方的高高山冈上》选自普契尼的哪部歌剧？', right: '《图兰朵》', pool: ['《茶花女》', '《卡门》', '《蝴蝶夫人》'], ex: '歌剧《图兰朵》选段音乐主题，〔意〕普契尼曲。' },
  { n: '二泉映月', b: '7B', stem: '《二泉映月》的作者华彦钧，人们更熟悉他的哪个称呼？', right: '阿炳', pool: ['刘天华', '瞎子阿炳', '吕文成'], ex: '教材标注：华彦钧（1893—1950）即民间音乐家阿炳。' },
  { n: '百鸟朝凤', b: '7B', stem: '唢呐曲《百鸟朝凤》最常见的演奏技法是？', right: '循环换气法', pool: ['滑音技法', '打音技法', '泛音技法'], ex: '教材标注：“循环换气法”是唢呐最常见的演奏方法，乐曲表现百鸟和鸣的生动景象。' },
  { n: '沃尔塔瓦河', b: '9A', stem: '《沃尔塔瓦河》出自斯美塔那的哪部交响诗套曲，是第几乐章？', right: '《我的祖国》·第二乐章', pool: ['《我的祖国》·第一乐章', '《舍赫拉查德》·第二乐章', '《培尔·金特》·第一组曲'], ex: '教材标注：交响诗套曲《我的祖国》第二乐章。' },
  { n: '黄河船夫曲', b: '9A', stem: '钢琴协奏曲《黄河》第一乐章《黄河船夫曲》的原曲作者是？', right: '冼星海', pool: ['聂耳', '马可', '贺绿汀'], ex: '教材标注：冼星海原曲，殷承宗、储望华、盛礼洪、刘庄改编。' },
  { n: '红旗颂', b: '9A', stem: '《红旗颂》引子尾部，低音乐器奏出了哪首歌曲的庄严音调？', right: '《中华人民共和国国歌》', pool: ['《歌唱祖国》', '《中国人民解放军进行曲》', '《国际歌》'], ex: '教材标注：在铜管乐器奏出的引子尾部，低音乐器奏出庄严的国歌音调。', lv: 3 },
  { n: '青少年管弦乐队指南（片段）', b: '7B', stem: '《青少年管弦乐队指南》第二部分共有多少个变奏段落，变奏十三由哪组乐器奏出？', right: '十三个·打击乐器', pool: ['十二个·铜管乐器', '十三个·木管乐器', '十一个·弓弦乐器'], ex: '教材标注：第二部分有十三个变奏段落，变奏十三由打击乐器奏出。', lv: 3 },
  { n: '如歌的行板', b: '8B', stem: '听完《如歌的行板》后说“我已经接触到忍受苦难的人民的灵魂深处”的文豪是？', right: '列夫·托尔斯泰', pool: ['高尔基', '契诃夫', '普希金'], ex: '教材标注：1877年列夫·托尔斯泰听后作此评价。', lv: 3 },
  { n: '如歌的行板', b: '8B', stem: '《如歌的行板》的音乐主题源自哪首民歌？', right: '《夜歌》（《万尼亚坐在沙发上》）', pool: ['《三套车》', '《伏尔加船夫曲》', '《喀秋莎》'], ex: '教材标注：1869年柴科夫斯基偶然听见泥瓦匠唱出民歌《夜歌》，将其作为音乐主题。', lv: 3 },
  { n: '四渡赤水出奇兵', b: '7B', stem: '《四渡赤水出奇兵》是《长征组歌》中的第几首？', right: '第四首', pool: ['第二首', '第三首', '第六首'], ex: '教材标注：《长征组歌》之四，萧华词。' },
  { n: '斯卡博罗集市', b: '9A', stem: '《斯卡博罗集市》原是哪国民歌？', right: '英国民歌', pool: ['美国民歌', '苏格兰民歌', '爱尔兰民歌'], ex: '教材标注：英国民歌，〔美〕保罗·西蒙、阿特·加芬克尔改编。' },
  { n: '第五交响曲（“命运”）（第一乐章）', b: '8A', stem: '《第五交响曲（“命运”）》充分表达了作曲家怎样的信念？', right: '从黑暗走向光明、通过斗争走向胜利', pool: ['对田园生活的热爱', '对爱情的忠贞不渝', '对战争的控诉与反思'], ex: '教材标注：充分表达了贝多芬从黑暗走向光明、通过斗争走向胜利的坚定信念。' },
];
CULTURE.forEach(c => {
  const s = songOf(c.b, c.n);
  addQ(mkC(c.stem, c.right, c.pool, {
    lv: c.lv || 2, ex: c.ex, src: (s ? s.bc + ' 第' + s.u + '单元 · ' : '') + c.n,
    kp: '文化意蕴', bk: c.b, u: s ? s.u : 0, focus: s ? s.focus : true
  }));
});

/* ---------- E 曲式结构（较难） ---------- */
addQ(mkC('《卡门序曲》的曲式结构是？', '回旋曲式', ['奏鸣曲式', '变奏曲式', '三部曲式'], {
  lv: 3, ex: '教材标注：乐曲为回旋曲式结构，基本主题（A）与两个插部主题（B、C）交替出现。', src: '九上 第5单元 · 卡门序曲', kp: '作品结构', bk: '9A', u: 5, focus: true
}));
addQ(mkC('《卡门序曲》中，基本主题（A）与第一插部（B）、第二插部（C）的呈现顺序是？', 'A—B—A—C—A', ['A—B—C—A—B', 'A—A—B—C—A', 'B—A—C—A—B'], {
  lv: 3, ex: '回旋曲式的特点是基本主题多次再现，与不同插部交替：A—B—A—C—A。', src: '九上 第5单元 · 卡门序曲', kp: '作品结构', bk: '9A', u: 5, focus: true
}));
addQ(mkC('小提琴协奏曲《梁山伯与祝英台》由引子和哪三部分组成？', '相爱—抗婚—化蝶', ['相识—送别—化蝶', '相爱—楼台会—哭灵', '结拜—抗婚—投坟'], {
  lv: 3, ex: '教材标注：全曲由引子和“相爱—抗婚—化蝶”三部分组成。', src: '九上 第4单元 · 梁山伯与祝英台', kp: '作品结构', bk: '9A', u: 4, focus: true
}));
addQ(mkC('《如歌的行板》全曲分为三个部分，其第三部分是？', '第一部分的再现', ['新主题的呈示', '第二部分的发展', '尾声'], {
  lv: 3, ex: '教材标注：第三部分为第一部分的再现。', src: '八下 第4单元 · 如歌的行板', kp: '作品结构', bk: '8B', u: 4, focus: true
}));
addQ(mkC('交响诗《沃尔塔瓦河》中，作曲家用小标题描绘的段落不包括下列哪个？', '月光下的凤尾竹', ['森林狩猎', '乡村婚礼', '圣·约翰峡谷的激流'], {
  lv: 3, ex: '教材标注的小标题：沃尔塔瓦河之源、音乐主题、森林狩猎、乡村婚礼、月光下的精灵之舞、圣·约翰峡谷的激流、宽阔的河流、维舍拉德城堡。', src: '九上 第4单元 · 沃尔塔瓦河', kp: '作品结构', bk: '9A', u: 4, focus: true
}));

/* ---------- F 力度记号排序（乐理） ---------- */
const DYN_SEQ = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];
const DYN_CN2 = { ppp: '最弱', pp: '很弱', p: '弱', mp: '中弱', mf: '中强', f: '强', ff: '很强', fff: '最强' };
(function () {
  const right = ['pp', 'p', 'mp', 'mf', 'f', 'ff'].map(x => DYN_CN2[x]).join('—');
  const wrongs = [
    ['pp', 'p', 'mf', 'mp', 'f', 'ff'],
    ['p', 'pp', 'mp', 'mf', 'f', 'ff'],
    ['pp', 'p', 'mp', 'mf', 'ff', 'f'],
  ].map(a => a.map(x => DYN_CN2[x]).join('—'));
  const ops = shuffle([right].concat(wrongs));
  addQ({ t: 'Y', q: '下列力度记号由弱到强排列正确的是？', op: ops, an: ops.indexOf(right), lv: 2, ex: '正确答案：' + right + '。力度由弱到强依次为 ppp pp p mp mf f ff fff。', src: '复习纲要 · 力度记号', kp: '基本乐理', bk: '', u: 0, focus: true });
})();
(function () {
  const right = '中强（mf）';
  const ops = shuffle([right, '强（f）', '中弱（mp）', '很强（ff）'].map(x => x.replace(/[（(][a-z]+[)）]/, '')));
  addQ({ t: 'Y', q: '“弱、中强、强”三个力度等级，用力度记号依次表示正确的是？', op: shuffle(['p、mf、f', 'p、f、mf', 'mp、mf、f', 'pp、mf、f']), an: 0, lv: 2, ex: '正确答案：p、mf、f。弱=p，中强=mf，强=f。', src: '复习纲要 · 力度记号', kp: '基本乐理', bk: '', u: 0, focus: true });
  const o2 = shuffle(['p、mf、f', 'p、f、mf', 'mp、mf、f', 'pp、mf、f']);
  NEW[NEW.length - 1].op = o2; NEW[NEW.length - 1].an = o2.indexOf('p、mf、f');
})();

/* ---------- G 五声调式 ---------- */
addQ({ t: 'Y', q: '中国民族五声调式中“宫、商、角、徵、羽”五个音，对应的唱名依次是？', op: shuffle(['do re mi sol la', 'do mi fa la ti', 'do re fa sol la', 'do re mi fa sol']), an: 0, lv: 2, ex: '正确答案：do re mi sol la。宫=do，商=re，角=mi，徵=sol，羽=la。', src: '复习纲要 · 五声调式', kp: '基本乐理', bk: '', u: 0, focus: true });
(function () { const o = NEW[NEW.length - 1]; o.an = o.op.indexOf('do re mi sol la'); })();

/* ---------- H 音乐厅礼仪（素养） ---------- */
addQ(mkC('走进音乐厅观看演出，下列做法正确的是？', '衣着整洁庄重，安静欣赏，乐曲结束后鼓掌', ['被精彩表演打动，随时站起来鼓掌喝彩', '把零食饮料带入厅内边吃边看', '有事提前退场时从舞台前方穿行'], {
  lv: 1, ex: '音乐厅礼仪：衣着整洁、安静欣赏、曲终鼓掌，迟到或退场应在幕间进行。', src: '复习纲要 · 音乐素养', kp: '音乐素养', bk: '', u: 0, focus: true
}));

/* ---------- I 综合说法题（较难，一题考多点） ---------- */
const SYNTH = [
  { n: '梁山伯与祝英台', b: '9A', right: '全曲以越剧音调为素材，由何占豪、陈钢作曲', wrong: ['全曲以黄梅戏音调为素材，由何占豪、陈钢作曲', '这是一部多乐章交响曲', '乐曲由“相爱—送别—化蝶”三部分组成'] },
  { n: '卡门序曲（基本主题）', b: '9A', right: '乐曲为回旋曲式，情绪热烈、辉煌', wrong: ['乐曲为奏鸣曲式，情绪热烈、辉煌', '这是一首圆舞曲', '乐曲描绘斗牛场狂热喧闹的场景，曲作者是威尔第'] },
  { n: '沃尔塔瓦河', b: '9A', right: '这是交响诗套曲《我的祖国》的第二乐章，作者是斯美塔那', wrong: ['这是交响诗套曲《我的祖国》的第一乐章，作者是斯美塔那', '这是德沃夏克旅居美国时创作的交响曲', '乐曲用3/4拍描绘河流景象'] },
  { n: '二泉映月', b: '7B', right: '这是一首二胡独奏曲，作者是民间音乐家阿炳（华彦钧）', wrong: ['这是一首小提琴独奏曲，作者是马思聪', '这首乐曲情绪欢快活泼', '作者华彦钧的代表作还有《光明行》'] },
  { n: '甘洒热血写春秋', b: '8A', right: '这是现代京剧《智取威虎山》选段，节拍为1/4拍（有板无眼）', wrong: ['这是现代京剧《沙家浜》选段', '这是传统京剧《霸王别姬》选段', '唱段表现的是郭建光带领伤病员坚持斗争'] },
  { n: '红梅赞', b: '8A', right: '这是歌剧《江姐》选段，根据小说《红岩》改编', wrong: ['这是歌剧《白毛女》选段', '这是舞剧《红色娘子军》选段', '歌曲表现喜儿盼望过年的心情'] },
  { n: '青春舞曲', b: '7A', right: '这是一首维吾尔族民歌，由王洛宾译配', wrong: ['这是一首哈萨克族民歌', '这首歌的情绪是深情、哀婉的', '这首歌的曲作者是马可'] },
  { n: '如歌的行板', b: '8B', right: '这是柴科夫斯基《第一弦乐四重奏》第二乐章', wrong: ['这是一首钢琴三重奏作品', '音乐主题源自民歌《三套车》', '乐曲情绪明亮欢快'] },
  { n: '赛龙夺锦', b: '9A', right: '这是广东音乐，表现端午赛龙舟的情景', wrong: ['这是江南丝竹音乐', '乐曲表现春节舞狮的情景', '引子由古筝奏出'] },
  { n: '夜深沉', b: '8B', right: '这是京剧曲牌，主要展现京胡的表现力', wrong: ['这是一首古筝独奏曲', '这首乐曲节拍为4/4拍', '它曾用于京剧《贵妃醉酒》'] },
];
SYNTH.forEach(c => {
  const s = songOf(c.b, c.n);
  const nm = c.n.replace(/（.*?）/g, '');
  const ops = shuffle([c.right].concat(c.wrong));
  addQ({ t: 'C', q: '下列关于' + qq(nm) + '的说法，正确的是？', op: ops, an: ops.indexOf(c.right), lv: 3, ex: '正确答案：' + c.right + '。其余选项均与教材不符。', src: (s ? s.bc + ' 第' + s.u + '单元 · ' : '') + c.n, kp: '综合鉴赏', bk: c.b, u: s ? s.u : 0, focus: true });
});

/* ---------- J 情景图片题（8 首） ---------- */
const IMGQ = [
  { key: 'shisonghongjun', n: '十送红军', b: '7B', scene: '山间小路上，乡亲们打着火把、提着干粮，依依不舍送别红军队伍' },
  { key: 'siduchishui', n: '四渡赤水出奇兵', b: '7B', scene: '激流奔腾的赤水河畔，红军战士乘木船夜渡，军旗猎猎' },
  { key: 'huanghechuanfu', n: '黄河船夫曲', b: '9A', scene: '黄河激流中，艄公们奋力划桨撑船，与风浪搏斗' },
  { key: 'caoyuan', n: '美丽的草原我的家', b: '7B', scene: '辽阔的内蒙古草原上，蒙古包旁羊群如云，牧民骑马放牧' },
  { key: 'xiuhebao', n: '绣荷包', b: '7B', scene: '窑洞窗前，姑娘坐在灯下低头一针一线绣荷包' },
  { key: 'yimengshan', n: '沂蒙山小调', b: '8B', scene: '沂蒙山区青山叠翠、梯田层层，牧羊人在山坡上放牧' },
  { key: 'voltava', n: '沃尔塔瓦河', b: '9A', scene: '一条大河穿过森林与田野，流经捷克乡村的城堡与教堂' },
  { key: 'kamen', n: '卡门序曲', b: '9A', scene: '西班牙斗牛场内人声鼎沸，斗牛士身着盛装入场' },
];
IMGQ.forEach((c) => {
  const s = songOf(c.b, c.n);
  /* 四幅图顺序打乱（_1 为正确场景），正确答案位置随机 */
  const order = shuffle([0, 1, 2, 3]);
  const anIdx = order.indexOf(0);
  addQ({
    t: 'C', q: '下列哪幅图片的场景最符合' + qq(c.n) + '所表现的意境？',
    op: ['图A', '图B', '图C', '图D'], an: anIdx, lv: 2,
    imgs: order.map(i => 'img/' + c.key + '_' + (i + 1) + '.jpg'),
    ex: '正确答案：图' + 'ABCD'[anIdx] + '。' + qq(c.n) + '表现的是：' + c.scene + '。',
    src: (s ? s.bc + ' 第' + s.u + '单元 · ' : '') + c.n, kp: '文化意蕴', bk: c.b, u: s ? s.u : 0, focus: true
  });
});

console.log('[6] 新增中等/较难题：%d 道（中等 %d / 较难 %d）',
  NEW.length, NEW.filter(x => x.lv === 2).length, NEW.filter(x => x.lv === 3).length);

/* ---------- K 中等题扩充 ---------- */
/* K1 一题两空（词曲作者 / 作曲+乐器 / 体裁+形式） */
(function () {
  const comps = Array.from(new Set(SONGS.map(s => s.composer).filter(Boolean)));
  const lyrs = Array.from(new Set(SONGS.map(s => s.lyric).filter(Boolean)));
  const insts = ['二胡', '琵琶', '古筝', '古琴', '唢呐', '笛子', '京胡', '板胡', '小提琴', '大提琴', '长笛', '单簧管', '双簧管', '小号', '圆号', '钢琴', '编钟', '竖笛'];
  const genres = ['民歌', '山歌', '小调', '进行曲', '协奏曲', '交响诗', '序曲', '歌剧选曲', '舞剧选曲', '现代京剧', '交响曲', '艺术歌曲', '古曲', '广东音乐'];
  const forms = ['独唱', '齐唱', '合唱', '领唱与合唱', '独奏', '重奏', '合奏', '协奏', '管弦乐合奏', '民族管弦乐合奏', '女中音独唱', '男中音独唱'];
  function distract2(right, pool) {
    return pool.filter(x => x && x !== right && !norm(x).includes(norm(right)) && !norm(right).includes(norm(x)));
  }
  let made = 0;
  const shuffledSongs = shuffle(SONGS.slice());
  shuffledSongs.forEach(s => {
    if (made >= 110) return;
    const src = s.bc + ' 第' + s.u + '单元 · ' + s.n;
    const nm = qq(s.n);
    if (s.lyric && s.composer && s.lyric !== s.composer) {
      const op1 = shuffle([s.lyric].concat(distract2(s.lyric, lyrs).slice(0, 3)));
      const op2 = shuffle([s.composer].concat(distract2(s.composer, comps).slice(0, 3)));
      if (op1.length < 4 || op2.length < 4) return;
      addQ({ t: 'C', q: nm + '的词作者是____，曲作者是____。', op: op1, an: op1.indexOf(s.lyric), dual: { op: op2, an: op2.indexOf(s.composer) }, lv: 2, ex: '正确答案：' + s.lyric + ' / ' + s.composer + '。' + nm + '由' + s.lyric + '作词、' + s.composer + '作曲。', src, kp: '音乐家', bk: s.b, u: s.u, focus: s.focus });
      made++;
    } else if (s.composer && s.inst && /二胡|琵琶|古筝|古琴|唢呐|笛|京胡|板胡|小提琴|大提琴|长笛|单簧管|双簧管|小号|圆号|钢琴|编钟/.test(s.inst)) {
      const op1 = shuffle([s.composer].concat(distract2(s.composer, comps).slice(0, 3)));
      const op2 = shuffle([s.inst].concat(distract2(s.inst, insts).slice(0, 3)));
      if (op1.length < 4 || op2.length < 4) return;
      addQ({ t: 'C', q: nm + '的曲作者是____，主奏乐器是____。', op: op1, an: op1.indexOf(s.composer), dual: { op: op2, an: op2.indexOf(s.inst) }, lv: 2, ex: '正确答案：' + s.composer + ' / ' + s.inst + '。', src, kp: '音乐家', bk: s.b, u: s.u, focus: s.focus });
      made++;
    } else if (s.genre && s.form) {
      const op1 = shuffle([s.genre].concat(distract2(s.genre, genres).slice(0, 3)));
      const op2 = shuffle([s.form].concat(distract2(s.form, forms).slice(0, 3)));
      if (op1.length < 4 || op2.length < 4) return;
      addQ({ t: 'C', q: nm + '的体裁是____，演唱（演奏）形式是____。', op: op1, an: op1.indexOf(s.genre), dual: { op: op2, an: op2.indexOf(s.form) }, lv: 2, ex: '正确答案：' + s.genre + ' / ' + s.form + '。', src, kp: '音乐常识', bk: s.b, u: s.u, focus: s.focus });
      made++;
    }
  });
})();
/* K2 情境描述找曲名（中等） */
const SCENE2 = [
  { n: '渔舟唱晚', b: '7B', scene: '夕阳西下、晚霞斑斓、渔歌四起，渔夫荡桨归舟的欢悦情景' },
  { n: '百鸟朝凤', b: '7B', scene: '大自然中百鸟和鸣的生动景象' },
  { n: '十面埋伏', b: '8A', scene: '楚汉战争垓下决战中汉军击溃楚军的历史情景' },
  { n: '赛龙夺锦', b: '9A', scene: '端午佳节赛龙舟、万船竞发你追我赶的欢乐情景' },
  { n: '江河水', b: '8A', scene: '旧社会妇女的悲惨遭遇，如泣如诉' },
  { n: '沃尔塔瓦河', b: '9A', scene: '河流从涓涓细流汇聚成浩荡大河的景象以及沿岸风光' },
  { n: '卡门序曲（基本主题）', b: '9A', scene: '斗牛场狂热、喧闹的场景' },
  { n: '美丽的草原我的家', b: '7B', scene: '草原的辽阔美丽与牧民的幸福生活，宁静恬美' },
  { n: '第五交响曲（“命运”）（第一乐章）', b: '8A', scene: '从黑暗走向光明、通过斗争走向胜利的坚定信念' },
  { n: '红旗颂', b: '9A', scene: '1949年中华人民共和国成立时五星红旗升起的庄严情景' },
  { n: '十送红军', b: '7B', scene: '根据地百姓依依不舍送别红军的深情' },
  { n: '过雪山草地', b: '7B', scene: '红军长征途中翻雪山、过草地的艰难与豪情' },
];
SCENE2.forEach(c => {
  const s = songOf(c.b, c.n);
  const pool = shuffle(SONGS.filter(x => x.b === c.b && x.n !== c.n).map(x => x.n)).slice(0, 3);
  if (pool.length < 3) return;
  const nm = c.n.replace(/（.*?）/g, '');
  const ops = shuffle([nm].concat(pool.map(x => x.replace(/（.*?）/g, '')))).filter((v, i, a) => a.indexOf(v) === i);
  while (ops.length < 4) ops.push(pick(SONGS).n.replace(/（.*?）/g, ''));
  addQ({ t: 'C', q: '下列哪首作品表现（描绘）了“' + c.scene + '”？', op: ops.map(qq), an: ops.indexOf(nm), lv: 2, ex: '正确答案：' + qq(nm) + '。' + (s && s.bg ? s.bg.slice(0, 80) : ''), src: (s ? s.bc + ' 第' + s.u + '单元 · ' : '') + c.n, kp: '文化意蕴', bk: c.b, u: s ? s.u : 0, focus: true });
});
/* K3 乐器组“不属于”（中等） */
(function () {
  const INS = COMMON.instruments || {};
  Object.keys(INS).forEach(cat => {
    INS[cat].forEach(grp => {
      const others = INS[cat].filter(g => g.g !== grp.g).reduce((a, g) => a.concat(g.list), []);
      const wrong = pick(others); if (!wrong) return;
      const pool = grp.list.filter(x => x !== wrong);
      const ops = shuffle([wrong].concat(shuffle(pool).slice(0, 3)));
      addQ({ t: 'Y', q: '下列乐器中，不属于' + grp.g + '的是？', op: ops, an: ops.indexOf(wrong), lv: 2, ex: '正确答案：' + wrong + '。' + wrong + '不属于' + cat + '的' + grp.g + '。', src: '复习纲要 · 乐器分类', kp: '乐器音色', bk: '', u: 0, focus: true });
    });
  });
})();
/* K4 音乐家描述题（中等/较难） */
(function () {
  const MS = COMMON.musicians || [];
  MS.forEach(m => {
    if (!m.id || !m.nat) return;
    const others = MS.filter(x => x.n !== m.n);
    /* 正确描述 */
    const right = '他是' + (m.id.includes('，') ? m.id : m.id) + '，' + (m.life || '') + '，' + m.nat + '人';
    const w1 = '他是' + m.id + '，' + (m.life || '') + '，' + pick(others.filter(x => x.nat && x.nat !== m.nat)).nat + '人';
    const w2m = pick(others);
    const w2 = '他是' + w2m.id + '，' + (w2m.life || '') + '，' + (w2m.nat || m.nat) + '人';
    const w3 = '他被称为“' + pick(['交响乐之父', '圆舞曲之王', '音乐神童', '钢琴诗人']) + '”，代表作有' + (m.works || []).join('、');
    const wrongs = Array.from(new Set([w1, w2, w3])).filter(w => w !== right).slice(0, 3);
    if (wrongs.length < 3) return;
    /* 找描述错误的一项（较难题） */
    const ops = shuffle([right].concat(wrongs));
    addQ({ t: 'Y', q: '下列关于' + m.n + '的描述，正确的是？', op: ops, an: ops.indexOf(right), lv: 2, ex: '正确答案：' + right + '。', src: '复习纲要 · 音乐家', kp: '音乐家', bk: '', u: 0, focus: true });
  });
})();
console.log('[6+] 中等题扩充后新增总量：%d', NEW.length);

/* =============================================================================
   七、识谱题新增：出现最多的音符 ×6 + 节奏型辨识 ×4
   ========================================================================== */
const NOTE_NAMES = { 0.25: '十六分音符', 0.5: '八分音符', 1: '四分音符', 2: '二分音符', 4: '全音符' };
let snid = SCOREQ.reduce((m, x) => Math.max(m, parseInt(x.id.slice(1), 10)), 0);
function addS(o) { o.id = 'S' + String(++snid).padStart(3, '0'); o.t = 'S'; o.bk = ''; o.u = 0; o.focus = true; SCOREQ.push(o); }
/* 最多音符：构造已知数量的音列 */
const mostCases = [
  { ds: [1, 0.5, 0.5, 1, 0.5, 0.5, 1], right: '八分音符', meter: '2/4' },
  { ds: [1, 1, 0.5, 0.5, 1, 1, 2], right: '四分音符', meter: '4/4' },
  { ds: [0.25, 0.25, 0.25, 0.25, 1, 0.25, 0.25, 0.25, 0.25, 1], right: '十六分音符', meter: '2/4' },
  { ds: [0.5, 0.5, 1, 0.5, 0.5, 1, 0.5, 0.5], right: '八分音符', meter: '2/4' },
  { ds: [2, 1, 1, 2, 1, 1], right: '四分音符', meter: '4/4' },
  { ds: [1, 0.5, 0.5, 0.5, 0.5, 1, 0.5, 0.5], right: '八分音符', meter: '3/4' },
];
mostCases.forEach(c => {
  const pitches = ['5', '3', '6', '5', '1', '3', '2', '5', '6', '1', '2', '3'];
  const notes = c.ds.map((d, i) => ({ p: pitches[i % pitches.length], d, oct: 0, dot: false, rest: false }));
  const ops = shuffle([c.right].concat(['四分音符', '八分音符', '十六分音符', '二分音符'].filter(x => x !== c.right)));
  addS({
    q: '识读下面的乐谱，乐谱中出现次数最多的音符是？',
    score: { type: 'jianpu', spec: { meter: c.meter, notes, key: '1=C' } },
    op: ops, an: ops.indexOf(c.right), lv: 2,
    ex: '正确答案：' + c.right + '。数一数谱例中各类时值的音符个数，' + c.right + '出现次数最多。',
    src: '复习纲要 · 音符时值', kp: '基本乐理'
  });
});
/* 节奏型辨识 */
const RHY = [
  { name: '切分节奏', notes: [{ p: '5', d: 0.5 }, { p: '5', d: 1 }, { p: '5', d: 0.5 }, { p: '3', d: 2 }], ex: '中间长、两边短，重音落在中间的长音上，是切分节奏的特点。' },
  { name: '附点节奏', notes: [{ p: '5', d: 1, dot: true }, { p: '3', d: 0.5 }, { p: '5', d: 1, dot: true }, { p: '1', d: 0.5 }], ex: '带附点的音符时值延长一半，形成“长—短”的动力性节奏。' },
  { name: '连续十六分音符节奏', notes: [{ p: '5', d: 0.25 }, { p: '6', d: 0.25 }, { p: '5', d: 0.25 }, { p: '3', d: 0.25 }, { p: '2', d: 0.25 }, { p: '3', d: 0.25 }, { p: '2', d: 0.25 }, { p: '1', d: 0.25 }], ex: '四个十六分音符一拍，节奏紧凑密集。' },
  { name: '前八后十六节奏', notes: [{ p: '5', d: 0.5 }, { p: '6', d: 0.25 }, { p: '5', d: 0.25 }, { p: '3', d: 1 }, { p: '2', d: 0.5 }, { p: '3', d: 0.25 }, { p: '2', d: 0.25 }, { p: '1', d: 1 }], ex: '前半拍一个八分音符，后半拍两个十六分音符，合称“前八后十六”。' },
];
RHY.forEach(c => {
  const ops = shuffle([c.name].concat(['切分节奏', '附点节奏', '连续十六分音符节奏', '前八后十六节奏', '三连音节奏'].filter(x => x !== c.name)).slice(0, 4));
  addS({
    q: '识读下面的乐谱，这段旋律主要运用了哪种节奏型？',
    score: { type: 'jianpu', spec: { meter: '2/4', notes: c.notes.map(n => Object.assign({ oct: 0, dot: false, rest: false }, n)), key: '1=C' } },
    op: ops, an: ops.indexOf(c.name), lv: 2,
    ex: '正确答案：' + c.name + '。' + c.ex,
    src: '复习纲要 · 节奏', kp: '节奏节拍'
  });
});
console.log('[7] 识谱题新增 10 道，SCOREQ 共 %d 道', SCOREQ.length);

/* =============================================================================
   八、写出
   ========================================================================== */
let ALLQ = qb2.concat(NEW);
/* 通用去重：选项按 norm 去重（修复 Q01850 国籍、Q00060 中速稍慢标点差异等） */
const NATS = ['中国', '法国', '德国', '奥地利', '波兰', '俄罗斯', '捷克', '意大利', '英国', '美国', '挪威', '芬兰'];
const TEMPOS = ['中速', '稍慢', '稍快', '慢板', '行板', '快板', '广板', '小行板', '进行曲速度', '自由地', '中速稍快', '中速稍慢', '深情地', '欢快地'];
let dupFix = 0;
for (let qi = ALLQ.length - 1; qi >= 0; qi--) {
  const x = ALLQ[qi];
  const pool = /国籍/.test(x.q) ? NATS : (/速度|术语/.test(x.q) ? TEMPOS : NATS.concat(TEMPOS));
  const seen = new Set();
  for (let i = 0; i < x.op.length; i++) {
    const k = norm(String(x.op[i]));
    if (seen.has(k)) {
      const cand = pool.find(n => !x.op.some(o => norm(String(o)) === norm(n)) && norm(n) !== norm(String(x.op[x.an])));
      if (cand) { x.op[i] = cand; dupFix++; }
      else { ALLQ.splice(qi, 1); dupFix++; break; }
    }
    seen.add(k);
  }
}
if (dupFix) console.log('[去重] 修复/删除 %d 处选项重复', dupFix);

/* -----------------------------------------------------------------------------
   近义选项清理：A 与 B 互相包含（重奏~弦乐四重奏、中速~中速稍快、阿炳~瞎子阿炳）
   会造成“两个都对”的两可题 —— 用同题型选项池替换，无法替换则删除
   -------------------------------------------------------------------------- */
const stemKey = q => String(q || '').replace(/《[^》]+》/g, '《…》');
const POOL = new Map();
function addPool(x) {
  if (!x || !x.op) return;
  const k = stemKey(x.q);
  if (!POOL.has(k)) POOL.set(k, new Set());
  x.op.forEach(o => POOL.get(k).add(String(o)));
}
ALLQ.forEach(addPool);
GROUPS.forEach(g => g.qs.forEach(addPool));
const simi = (a, b) => {
  const na = norm(a), nb = norm(b);
  return na.length >= 2 && nb.length >= 2 && (na.includes(nb) || nb.includes(na));
};
const NEAR = { fix: 0, del: 0 };
function nearIdx(x) {
  for (let i = 0; i < x.op.length; i++)
    for (let j = 0; j < x.op.length; j++)
      if (i !== j && simi(x.op[i], x.op[j])) return i === x.an ? j : i;
  return -1;
}
function fixNear(arr) {
  const out = [];
  arr.forEach(x => {
    if (!x.op || x.op.length < 2 || /^图/.test(String(x.op[x.an]))) { out.push(x); return; }
    let bad = nearIdx(x), guard = 0;
    while (bad >= 0 && guard++ < 6) {
      const cands = Array.from(POOL.get(stemKey(x.q)) || []);
      const pick = cands.find(c => c !== x.op[bad] && !simi(c, x.op[x.an])
        && !x.op.some((o, k) => k !== bad && simi(c, o)));
      if (!pick) break;
      x.op[bad] = pick; NEAR.fix++;
      bad = nearIdx(x);
    }
    if (bad >= 0) { NEAR.del++; return; }
    out.push(x);
  });
  return out;
}
const nNear = ALLQ.length;
ALLQ = fixNear(ALLQ);
let gNear = 0;
GROUPS.forEach(g => { const k = fixNear(g.qs); gNear += g.qs.length - k.length; g.qs = k; });
console.log('[近义选项] 替换 %d 处，删除单题 %d 道、题组小题 %d 道', NEAR.fix, nNear - ALLQ.length, gNear);

/* -----------------------------------------------------------------------------
   硬性清理（与 audit.js 同源规则）：含“音程/和弦”、题面直接泄露答案 -> 删除
   -------------------------------------------------------------------------- */
const NBAD = { chord: 0, leak: 0 };
function hardBad(x) {
  if (/音程|和弦/.test(x.q + (x.op || []).join(''))) { NBAD.chord++; return true; }
  if (/调号/.test(x.q) || x.kp === '调式调号') { NBAD.key = (NBAD.key || 0) + 1; return true; }
  const right = String((x.op || [])[x.an] || '');
  const rk = norm(right).replace(/地区|民歌|一带|风格|记号/g, '');
  if (x.t !== 'J' && rk.length >= 3 && !/^(图|第)/.test(right) && !/^(正确|错误)$/.test(right)
      && !norm(x.q).includes('《' + rk)) {
    const stemNoTitle = x.q.replace(/《[^》]+》/g, '');
    if (norm(stemNoTitle).includes(rk)) { NBAD.leak++; return true; }
  }
  return false;
}
const nAll = ALLQ.length;
ALLQ = ALLQ.filter(x => !hardBad(x));
let gHard = 0;
GROUPS.forEach(g => {
  const k = g.qs.filter(x => !hardBad(x));
  gHard += g.qs.length - k.length; g.qs = k;
});
console.log('[硬清理] 单题删除 %d 道（和弦/音程 %d，题面泄露 %d），题组小题删除 %d 道',
  nAll - ALLQ.length, NBAD.chord, NBAD.leak, gHard);

/* 全局校验 */
let warn = 0;
ALLQ.forEach(x => {
  if (!(x.an >= 0 && x.an < x.op.length)) { console.log('  !! 答案越界', x.id, x.q); warn++; }
  if (/音程|和弦/.test(x.q)) { console.log('  !! 含禁用词', x.id, x.q); warn++; }
  const dd = x.op.filter((o, i) => x.op.indexOf(o) !== i);
  if (dd.length) { console.log('  !! 选项重复', x.id, dd[0]); warn++; }
});
const lvC = { 1: 0, 2: 0, 3: 0 };
ALLQ.forEach(x => lvC[x.lv || 1]++);
let glv = { 1: 0, 2: 0, 3: 0 };
GROUPS.forEach(g => g.qs.forEach(x => glv[x.lv || 1]++));
console.log('难度分布：单题 基础%d/中等%d/较难%d；题组 基础%d/中等%d/较难%d', lvC[1], lvC[2], lvC[3], glv[1], glv[2], glv[3]);

const out1 = '/* 自动生成，请勿手改：node tools/gen2.js && node tools/gen3.js */\n'
  + 'var GROUPS = ' + JSON.stringify(GROUPS) + ';\n'
  + 'var QBANK = ' + JSON.stringify(ALLQ) + ';\n';
fs.writeFileSync(path.join(ROOT, 'src/qbank.js'), out1, 'utf8');
const out2 = '/* 自动生成，请勿手改：node tools/gen3.js */\nvar SCOREQ = ' + JSON.stringify(SCOREQ, null, 1) + ';\n'
  + "if (typeof window !== 'undefined') { window.SCOREQ = SCOREQ; }\n";
fs.writeFileSync(path.join(ROOT, 'src/scoreq.js'), out2, 'utf8');
console.log('写出 src/qbank.js %.0f KB（单题 %d，题组 %d 组 %d 小题）  src/scoreq.js %.0f KB',
  Buffer.byteLength(out1, 'utf8') / 1024, ALLQ.length, GROUPS.length,
  GROUPS.reduce((n, g) => n + g.qs.length, 0), Buffer.byteLength(out2, 'utf8') / 1024);
console.log('校验告警：%d 条', warn);
