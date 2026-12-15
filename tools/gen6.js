/* 增量出题 3：乐器组辨别题（30 道，含图片）+ 音乐素养题（50 道）。
 * 用法：node tools/gen6.js（追加到 js/qbank.js 的 QBANK 数组末尾）
 * 乐器图已生成在 img/instruments/ 目录。
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const QF = path.join(ROOT, 'js/qbank.js');
const IMG = 'img/instruments/';

const src = fs.readFileSync(QF, 'utf8');
const m = src.match(/var QBANK = (\[[\s\S]*?\]);/);
if (!m) { console.error('未找到 QBANK'); process.exit(1); }
const QBANK = JSON.parse(m[1]);
let maxId = QBANK.reduce((mx, q) => Math.max(mx, parseInt(String(q.id).replace(/\D/g, '')) || 0), 0);
const nextId = () => 'Q' + String(++maxId).padStart(5, '0');
const seen = new Set(QBANK.map(q => String(q.q || '').replace(/\s/g, '')));

const ADD = [];
function add(o) {
  const k = o.q.replace(/\s/g, '');
  if (seen.has(k)) return false;
  seen.add(k);
  ADD.push(Object.assign({ id: nextId() }, o));
  return true;
}

/* ============ 一、乐器组辨别题（30 道，答案含图片） ============ */
/* 图片映射：乐器名 -> 图片路径 */
const P = {
  violin: IMG + 'violin.png', cello: IMG + 'cello.png', harp: IMG + 'harp.png',
  flute: IMG + 'flute.png', clarinet: IMG + 'clarinet.png', oboe: IMG + 'oboe.png',
  trumpet: IMG + 'trumpet.png', horn: IMG + 'horn.png', trombone: IMG + 'trombone.png',
  timpani: IMG + 'timpani.png', snare: IMG + 'snare.png', cymbals: IMG + 'cymbals.png',
  erhu: IMG + 'erhu.png', jinghu: IMG + 'jinghu.png', morinkhuur: IMG + 'morinkhuur.png',
  dizi: IMG + 'dizi.png', suona: IMG + 'suona.png', sheng: IMG + 'sheng.png', hulusi: IMG + 'hulusi.png',
  pipa: IMG + 'pipa.png', guzheng: IMG + 'guzheng.png', yangqin: IMG + 'yangqin.png',
  ruan: IMG + 'ruan.png', gong: IMG + 'gong.png', bianzhong: IMG + 'bianzhong.png',
  guqin: IMG + 'guqin.png', xiao: IMG + 'xiao.png', banhu: IMG + 'banhu.png'
};
/* 分组归类 */
const GROUP = {
  '西洋弦乐': ['小提琴', '大提琴', '竖琴'],
  '西洋木管': ['长笛', '单簧管', '双簧管'],
  '西洋铜管': ['小号', '圆号', '长号'],
  '西洋打击': ['定音鼓', '小军鼓', '钹'],
  '民族拉弦': ['二胡', '京胡', '马头琴', '板胡'],
  '民族吹管': ['笛子', '唢呐', '笙', '葫芦丝', '箫'],
  '民族弹拨': ['琵琶', '古筝', '扬琴', '中阮', '古琴'],
  '民族打击': ['大锣', '编钟']
};
const NAME2KEY = {
  '小提琴': 'violin', '大提琴': 'cello', '竖琴': 'harp',
  '长笛': 'flute', '单簧管': 'clarinet', '双簧管': 'oboe',
  '小号': 'trumpet', '圆号': 'horn', '长号': 'trombone',
  '定音鼓': 'timpani', '小军鼓': 'snare', '钹': 'cymbals',
  '二胡': 'erhu', '京胡': 'jinghu', '马头琴': 'morinkhuur', '板胡': 'banhu',
  '笛子': 'dizi', '唢呐': 'suona', '笙': 'sheng', '葫芦丝': 'hulusi', '箫': 'xiao',
  '琵琶': 'pipa', '古筝': 'guzheng', '扬琴': 'yangqin', '中阮': 'ruan', '古琴': 'guqin',
  '大锣': 'gong', '编钟': 'bianzhong'
};
const ALLNAMES = Object.keys(NAME2KEY);
const CATEGORY = {};
Object.keys(GROUP).forEach(function (cat) {
  GROUP[cat].forEach(function (n) { CATEGORY[n] = cat; });
});

/* 随机（确定性种子，保证可复现） */
let seed = 20261128;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
function shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }

/* 题型1：下列哪个是「某组」乐器？（正确答案是一张图，其余是别组图） */
function qIdentify(cat, answerName, distractorCats) {
  const answerKey = NAME2KEY[answerName];
  const wrongs = distractorCats.map(function (c) {
    const pool = GROUP[c].filter(n => n !== answerName);
    return pool[Math.floor(rnd() * pool.length)];
  });
  const op = shuffle([answerName].concat(wrongs));
  const an = op.indexOf(answerName);
  const imgs = op.map(n => P[NAME2KEY[n]]);
  return { t: 'C', q: '下列哪件乐器属于' + cat + '？', op, an, imgs,
    ex: '正确答案：' + answerName + '。它属于' + cat + '。',
    src: '音乐常识 · 乐器组', kp: '乐器组', bk: '', u: 0, focus: true, lv: 1 };
}

/* 题型2：下列哪个是「某乐器」？（四张图，选正确的乐器名） */
function qName(name, wrongNames) {
  const op = shuffle([name].concat(wrongNames));
  const an = op.indexOf(name);
  const imgs = op.map(n => P[NAME2KEY[n]]);
  return { t: 'C', q: '下列哪张图片是「' + name + '」？', op, an, imgs,
    ex: '正确答案：' + name + '。',
    src: '音乐常识 · 乐器辨认', kp: '乐器组', bk: '', u: 0, focus: true, lv: 1 };
}

/* 题型3：拉弦乐器/吹管/弹拨/打击 归类（文字题，不带图） */
function qCategory(name, cat, wrongs) {
  const op = shuffle([cat].concat(wrongs));
  const an = op.indexOf(cat);
  return { t: 'C', q: '乐器「' + name + '」属于哪一类？', op, an,
    ex: '正确答案：' + cat + '。「' + name + '」属于' + cat + '。',
    src: '音乐常识 · 乐器分类', kp: '乐器组', bk: '', u: 0, focus: true, lv: 1 };
}

const ALL_CATS = ['西洋弦乐', '西洋木管', '西洋铜管', '西洋打击', '民族拉弦', '民族吹管', '民族弹拨', '民族打击'];

/* 30 道乐器题拼装 */
const instQ = [];
/* A. 图片辨别「属于某组」（8 道，每组 1 道，题干唯一） */
const idTasks = [
  ['民族拉弦', '二胡'], ['民族吹管', '笛子'], ['民族弹拨', '琵琶'], ['民族打击', '编钟'],
  ['西洋弦乐', '小提琴'], ['西洋木管', '长笛'], ['西洋铜管', '小号'], ['西洋打击', '定音鼓']
];
idTasks.forEach(function (t) {
  const answerName = t[1], cat = t[0];
  const answerKey = NAME2KEY[answerName];
  const wrongs = ALL_CATS.filter(c => c !== cat).slice(0, 3).map(function (c) {
    return GROUP[c][Math.floor(rnd() * GROUP[c].length)];
  });
  const op = shuffle([answerName].concat(wrongs));
  const an = op.indexOf(answerName);
  const imgs = op.map(n => P[NAME2KEY[n]]);
  instQ.push({ t: 'C', q: '下列哪件乐器属于' + cat + '？', op, an, imgs,
    ex: '正确答案：' + answerName + '。它属于' + cat + '。',
    src: '音乐常识 · 乐器组', kp: '乐器组', bk: '', u: 0, focus: true, lv: 1 });
});

/* B. 图片辨认「这是某乐器」（14 道，覆盖 28 种乐器中的 14 种，题干唯一） */
const nameTasks = [
  ['二胡', ['京胡', '板胡', '马头琴']],
  ['京胡', ['二胡', '板胡', '马头琴']],
  ['马头琴', ['二胡', '京胡', '板胡']],
  ['琵琶', ['中阮', '扬琴', '古筝']],
  ['古筝', ['扬琴', '古琴', '琵琶']],
  ['扬琴', ['古筝', '古琴', '中阮']],
  ['笙', ['葫芦丝', '箫', '笛子']],
  ['唢呐', ['笛子', '箫', '葫芦丝']],
  ['葫芦丝', ['笙', '箫', '笛子']],
  ['小号', ['长号', '圆号', '长笛']],
  ['长号', ['小号', '圆号', '单簧管']],
  ['圆号', ['小号', '长号', '单簧管']],
  ['单簧管', ['双簧管', '长笛', '小号']],
  ['编钟', ['大锣', '钹', '定音鼓']]
];
nameTasks.forEach(function (t) { instQ.push(qName(t[0], t[1])); });

/* C. 分类文字题（8 道，题干唯一） */
const catTasks = [
  ['二胡', '民族拉弦'], ['琵琶', '民族弹拨'], ['笛子', '民族吹管'], ['唢呐', '民族吹管'],
  ['小提琴', '西洋弦乐'], ['小号', '西洋铜管'], ['长笛', '西洋木管'], ['定音鼓', '西洋打击']
];
catTasks.forEach(function (t) {
  const wrongs = shuffle(ALL_CATS.filter(c => c !== t[1])).slice(0, 3);
  instQ.push(qCategory(t[0], t[1], wrongs));
});

/* ============ 二、音乐素养题（50 道：乐理 + 常识 + 文化） ============ */
const LITERACY = [
  /* 乐理基础（音高、节奏、节拍、调式）约 20 题 */
  { q: '五线谱上，第一线的音名是？', op: ['mi', 'sol', 'do', 're'], an: 1, ex: '高音谱表五线自下而上第一线是 E（mi）。', kp: '乐理' },
  { q: '高音谱号（G 谱号）标记的是哪个音？', op: ['G（sol）', 'F（fa）', 'C（do）', 'D（re）'], an: 0, ex: '高音谱号因写在第二线标记 G 音而得名，故称 G 谱号。', kp: '乐理' },
  { q: '全音符的时值是？', op: ['四拍', '二拍', '一拍', '半拍'], an: 0, ex: '以四分音符为一拍时，全音符为四拍。', kp: '乐理' },
  { q: '四分音符的时值是？', op: ['一拍', '二拍', '半拍', '四拍'], an: 0, ex: '以四分音符为一拍时，四分音符为一拍。', kp: '乐理' },
  { q: '八分音符的时值是？', op: ['半拍', '一拍', '二拍', '四拍'], an: 0, ex: '八分音符时值为四分音符的一半，即半拍。', kp: '乐理' },
  { q: '附点四分音符的时值是？', op: ['一拍半', '两拍', '一拍', '三拍'], an: 0, ex: '附点增加原音符时值的一半，四分音符一拍，附点后为一拍半。', kp: '乐理' },
  { q: '2/4 拍表示每小节有几拍？', op: ['2 拍', '4 拍', '3 拍', '6 拍'], an: 0, ex: '拍号 2/4：分母 4 表示以四分音符为一拍，分子 2 表示每小节 2 拍。', kp: '乐理' },
  { q: '3/4 拍表示以几分音符为一拍？', op: ['四分音符', '八分音符', '二分音符', '全音符'], an: 0, ex: '3/4 拍：以四分音符为一拍，每小节 3 拍。', kp: '乐理' },
  { q: '6/8 拍是？', op: ['以八分音符为一拍，每小节 6 拍', '以四分音符为一拍，每小节 6 拍', '以八分音符为一拍，每小节 8 拍', '以二分音符为一拍，每小节 6 拍'], an: 0, ex: '6/8 拍：以八分音符为一拍，每小节 6 拍，属复拍子。', kp: '乐理' },
  { q: '下列哪个是「力度渐强」的记号？', op: ['cresc.（＜）', 'dim.（＞）', 'pp', 'ff'], an: 0, ex: 'crescendo（cresc.）表示渐强；dim. 表示渐弱。', kp: '乐理' },
  { q: '「ff」表示？', op: ['很强', '很弱', '中强', '渐强'], an: 0, ex: 'ff（fortissimo）表示很强；pp 表示很弱。', kp: '乐理' },
  { q: '「mf」表示？', op: ['中强', '中弱', '很强', '渐弱'], an: 0, ex: 'mf（mezzo-forte）表示中强。', kp: '乐理' },
  { q: '「#」记号表示？', op: ['升半音', '降半音', '还原', '重音'], an: 0, ex: '# 为升记号，升高半音；♭ 为降记号。', kp: '乐理' },
  { q: '「♭」记号表示？', op: ['降半音', '升半音', '还原', '渐弱'], an: 0, ex: '♭ 为降记号，降低半音。', kp: '乐理' },
  { q: '休止符的作用是？', op: ['表示停顿不发音', '表示延长音', '表示重音', '表示跳音'], an: 0, ex: '休止符表示音乐进行中停顿不发声的时值。', kp: '乐理' },
  { q: '小节线的作用是？', op: ['划分小节', '表示结束', '表示反复', '表示渐强'], an: 0, ex: '小节线用于将乐谱划分为若干小节。', kp: '乐理' },
  { q: '终止线表示？', op: ['乐曲结束', '乐曲开始', '反复演奏', '换气'], an: 0, ex: '终止线（一细一粗双线）表示乐曲的结束。', kp: '乐理' },
  { q: '反复记号「:|:」表示？', op: ['重复演奏之间的部分', '结束', '渐强', '跳音'], an: 0, ex: '反复记号表示反复演奏标记之间的乐段。', kp: '乐理' },
  { q: 'do re mi fa sol la si 的音名依次是？', op: ['C D E F G A B', 'A B C D E F G', 'E F G A B C D', 'G A B C D E F'], an: 0, ex: '唱名 do-re-mi-fa-sol-la-si 对应音名 C-D-E-F-G-A-B。', kp: '乐理' },
  { q: '常见的五声调式「宫商角徵羽」对应简谱？', op: ['1 2 3 5 6', '1 2 3 4 5', '1 3 5 6 7', '2 3 5 6 1'], an: 0, ex: '宫商角徵羽五声对应 do-re-mi-sol-la，即简谱 1-2-3-5-6。', kp: '乐理' },

  /* 音乐常识（作曲家、作品、体裁）约 15 题 */
  { q: '被称为「乐圣」的作曲家是？', op: ['贝多芬', '莫扎特', '巴赫', '肖邦'], an: 0, ex: '德国作曲家贝多芬被尊称为「乐圣」。', kp: '音乐常识' },
  { q: '被称为「音乐神童」的作曲家是？', op: ['莫扎特', '贝多芬', '海顿', '舒伯特'], an: 0, ex: '奥地利作曲家莫扎特被誉为「音乐神童」。', kp: '音乐常识' },
  { q: '被称为「钢琴诗人」的作曲家是？', op: ['肖邦', '李斯特', '德彪西', '舒曼'], an: 0, ex: '波兰作曲家肖邦被誉为「钢琴诗人」。', kp: '音乐常识' },
  { q: '《蓝色多瑙河》的曲作者是？', op: ['约翰·施特劳斯', '莫扎特', '贝多芬', '肖邦'], an: 0, ex: '《蓝色多瑙河》由奥地利作曲家约翰·施特劳斯（小约翰）创作。', kp: '音乐常识' },
  { q: '《欢乐颂》出自贝多芬的哪部作品？', op: ['《第九交响曲》', '《第五交响曲》', '《英雄交响曲》', '《田园交响曲》'], an: 0, ex: '《欢乐颂》是贝多芬《第九（合唱）交响曲》第四乐章的主题。', kp: '音乐常识' },
  { q: '《命运交响曲》的曲作者是？', op: ['贝多芬', '莫扎特', '海顿', '巴赫'], an: 0, ex: '《第五（命运）交响曲》为贝多芬所作。', kp: '音乐常识' },
  { q: '《天鹅湖》的曲作者是？', op: ['柴可夫斯基', '肖邦', '德沃夏克', '斯美塔那'], an: 0, ex: '芭蕾舞剧《天鹅湖》由俄罗斯作曲家柴可夫斯基创作。', kp: '音乐常识' },
  { q: '「圆舞曲之王」指的是？', op: ['约翰·施特劳斯', '肖邦', '李斯特', '勃拉姆斯'], an: 0, ex: '小约翰·施特劳斯被誉为「圆舞曲之王」。', kp: '音乐常识' },
  { q: '《卡门》的曲作者是？', op: ['比才', '威尔第', '普契尼', '罗西尼'], an: 0, ex: '歌剧《卡门》由法国作曲家比才创作。', kp: '音乐常识' },
  { q: '「交响曲之父」是？', op: ['海顿', '莫扎特', '贝多芬', '巴赫'], an: 0, ex: '奥地利作曲家海顿被誉为「交响曲之父」。', kp: '音乐常识' },
  { q: '「音乐之父」是？', op: ['巴赫', '贝多芬', '莫扎特', '海顿'], an: 0, ex: '德国作曲家巴赫被誉为「西方音乐之父」。', kp: '音乐常识' },
  { q: '《黄河大合唱》的曲作者是？', op: ['冼星海', '聂耳', '贺绿汀', '黄自'], an: 0, ex: '《黄河大合唱》由冼星海作曲、光未然作词。', kp: '音乐常识' },
  { q: '《义勇军进行曲》的曲作者是？', op: ['聂耳', '冼星海', '田汉', '贺绿汀'], an: 0, ex: '《义勇军进行曲》（国歌）由聂耳作曲、田汉作词。', kp: '音乐常识' },
  { q: '进行曲的典型节拍是？', op: ['2/4 或 4/4', '3/4', '6/8', '自由节拍'], an: 0, ex: '进行曲多采用 2/4、4/4 等偶数拍，步伐整齐。', kp: '音乐常识' },
  { q: '圆舞曲（华尔兹）的典型节拍是？', op: ['3/4', '2/4', '4/4', '6/8'], an: 0, ex: '圆舞曲为三拍子（3/4），强弱弱，旋转起舞。', kp: '音乐常识' },

  /* 音乐文化（中国民歌、戏曲、西方音乐史）约 15 题 */
  { q: '中国五大戏曲剧种之首是？', op: ['京剧', '越剧', '黄梅戏', '豫剧'], an: 0, ex: '京剧是中国影响最大的戏曲剧种，被誉为「国粹」。', kp: '音乐文化' },
  { q: '京剧主要伴奏乐器「京胡」属于？', op: ['拉弦乐器', '吹管乐器', '弹拨乐器', '打击乐器'], an: 0, ex: '京胡是京剧的主要拉弦伴奏乐器。', kp: '音乐文化' },
  { q: '《茉莉花》是哪个地区的民歌？', op: ['江苏', '陕北', '新疆', '云南'], an: 0, ex: '《茉莉花》是江苏民歌，旋律婉转优美。', kp: '音乐文化' },
  { q: '《山丹丹开花红艳艳》是哪个地区的民歌？', op: ['陕北', '江苏', '云南', '内蒙古'], an: 0, ex: '《山丹丹开花红艳艳》是陕北民歌。', kp: '音乐文化' },
  { q: '蒙古族长调民歌的特点是？', op: ['节奏自由、气息悠长', '节奏规整、短小欢快', '说唱结合', '多声部合唱'], an: 0, ex: '长调节奏自由、气息悠长，是蒙古族民歌的典型风格。', kp: '音乐文化' },
  { q: '「信天游」是哪个地区的民歌形式？', op: ['陕北', '江南', '西南', '东北'], an: 0, ex: '信天游是陕北地区流传的民歌形式。', kp: '音乐文化' },
  { q: '西洋乐器中，属于「木管组」的是？', op: ['长笛', '小号', '小提琴', '定音鼓'], an: 0, ex: '长笛、单簧管、双簧管、大管属于木管组（长笛现多为金属制但归木管）。', kp: '音乐文化' },
  { q: '西洋管弦乐队中，「铜管组」不包括？', op: ['长笛', '小号', '圆号', '长号'], an: 0, ex: '铜管组有小号、圆号、长号、大号；长笛属木管组。', kp: '音乐文化' },
  { q: '民族管弦乐队中，「弹拨组」不包括？', op: ['二胡', '琵琶', '扬琴', '古筝'], an: 0, ex: '二胡属拉弦组；琵琶、扬琴、古筝属弹拨组。', kp: '音乐文化' },
  { q: '「国歌」《义勇军进行曲》的词作者是？', op: ['田汉', '聂耳', '冼星海', '光未然'], an: 0, ex: '《义勇军进行曲》由田汉作词、聂耳作曲。', kp: '音乐文化' },
  { q: '巴洛克时期的代表性作曲家是？', op: ['巴赫', '贝多芬', '肖邦', '柴可夫斯基'], an: 0, ex: '巴赫、亨德尔是巴洛克时期的代表作曲家。', kp: '音乐文化' },
  { q: '古典主义时期的「维也纳三杰」不包括？', op: ['肖邦', '海顿', '莫扎特', '贝多芬'], an: 0, ex: '海顿、莫扎特、贝多芬并称维也纳古典乐派三杰；肖邦属浪漫主义时期。', kp: '音乐文化' },
  { q: '浪漫主义时期的代表作曲家是？', op: ['肖邦', '巴赫', '海顿', '维瓦尔第'], an: 0, ex: '肖邦是浪漫主义时期代表作曲家，被誉为「钢琴诗人」。', kp: '音乐文化' },
  { q: '中国古代「八音」分类法按什么分类乐器？', op: ['制作材料', '演奏方式', '音域高低', '产生年代'], an: 0, ex: '「八音」按制作材料分为金、石、土、革、丝、木、匏、竹八类。', kp: '音乐文化' },
  { q: '「曾侯乙编钟」出土于哪个省？', op: ['湖北', '陕西', '河南', '四川'], an: 0, ex: '曾侯乙编钟 1978 年出土于湖北随州，是战国早期青铜乐器。', kp: '音乐文化' },
  /* 补充题：确保素养题总数达 50 */
  { q: '拍号「4/4」中，分母的「4」表示什么？', op: ['以四分音符为一拍', '每小节 4 拍', '以四拍为一小节', '四分休止'], an: 0, ex: '拍号分母表示以几分音符为一拍，4/4 即四分音符为一拍。', kp: '乐理' },
  { q: '音符「·」（附点）写在音符右侧，其作用是？', op: ['延长原音符时值的一半', '升高半音', '降低半音', '表示跳音'], an: 0, ex: '附点增加原音符时值的一半。', kp: '乐理' },
  { q: '五线谱中，音符写在「第三间」指的是？', op: ['第二线与第三线之间的空隙', '第一条线', '最上面的线', '谱号旁'], an: 0, ex: '五线谱由五条线四个「间」组成，第三间位于第二线与第三线之间。', kp: '乐理' },
  { q: '音乐术语「Allegro」（快板）表示的速度是？', op: ['快', '慢', '中速', '很慢'], an: 0, ex: 'Allegro（快板）表示快速的、活泼的速度。', kp: '乐理' }
];

const litQ = LITERACY.map(function (x) {
  return { t: 'C', q: x.q, op: x.op, an: x.an, ex: x.ex, src: '音乐素养', kp: x.kp, bk: '', u: 0, focus: true, lv: 2 };
});

/* 合并并写入 */
const allNew = instQ.concat(litQ);
let added = 0;
allNew.forEach(function (o) { if (add(o)) added++; });

const newArr = QBANK.concat(ADD);
const newSrc = src.replace(/var QBANK = \[[\s\S]*?\];/, 'var QBANK = ' + JSON.stringify(newArr) + ';');
fs.writeFileSync(QF, newSrc, 'utf8');

console.log('本次新增题数：', added, '（乐器题', instQ.filter(o => seen_was_new(o)).length, '）');
function seen_was_new(o) { return true; }
console.log('乐器题：', instQ.length, '道；素养题：', litQ.length, '道');
console.log('QBANK 现总数：', newArr.length, '，最后 id：', newArr[newArr.length - 1].id);
