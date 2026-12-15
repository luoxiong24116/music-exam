/* 增量出题 2：从 src/books/*.json 的教材曲目字段批量生成（作曲家/词作者/体裁/速度/乐器/演奏形式）。
 * 只进练习题库；完全不出调号(key)与音程和弦。用法：node tools/gen5.js（在 gen4 之后运行）
 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const QF = path.join(ROOT, 'src/qbank.js');
const BKCN = { '7A': '七上', '7B': '七下', '8A': '八上', '8B': '八下', '9A': '九上' };

const src = fs.readFileSync(QF, 'utf8');
const { GROUPS, QBANK } = new Function(src + ';return {GROUPS:GROUPS,QBANK:QBANK};')();
let maxId = QBANK.reduce((m, q) => Math.max(m, parseInt(String(q.id).replace(/\D/g, '')) || 0), 0);
const nextId = () => 'Q' + String(++maxId).padStart(5, '0');

const seen = new Set();
QBANK.forEach(q => seen.add(String(q.q || '').replace(/\s/g, '')));
const ADD = [];
const rnd = (() => { let s = 20261122; return () => ((s = (s * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); })();
function shuffle(a) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function pickN(arr, n, exclude) {
  const pool = Array.from(new Set(arr.filter(x => x && x !== exclude && String(x).length <= 22 && String(x).length >= 2)));
  return shuffle(pool).slice(0, n);
}
/* answer 为正确答案文本；自动洗牌并重算 an */
function add(bk, u, kp, t, q, answer, wrongs, ex, lv) {
  const k = q.replace(/\s/g, '');
  if (seen.has(k) || wrongs.length < 3 || new Set(wrongs).size < 3) return;
  const op = shuffle([answer].concat(wrongs.slice(0, 3)));
  const an = op.indexOf(answer);
  if (an < 0 || new Set(op).size !== 4) return;
  seen.add(k);
  ADD.push({ t, q, op, an, ex: ex || ('教材标注' + q.replace(/的.*/, '') + '为' + answer + '。'),
    src: (BKCN[bk] || '') + ' 第' + u + '单元 · 教材曲目',
    kp, bk, u, focus: [1, 2, 4].indexOf(+u) >= 0, id: nextId(), lv: lv || 2 });
}

/* 干扰项池：从现有题库音乐家/体裁题中收集，保证来自教材语境 */
let ALL_COMP = Array.from(new Set(QBANK.filter(q => q.kp === '音乐家')
  .flatMap(q => (q.op || []).filter(x => /^[\u4e00-\u9fff·、]{2,9}$/.test(x)))));
if (ALL_COMP.length < 10) ALL_COMP = ['聂耳', '冼星海', '印青', '曹火星', '贝多芬', '莫扎特', '肖邦', '比才', '斯美塔那', '德沃夏克'];
const ALL_LYRIC = ['乔羽', '阎肃', '瞿琮', '萧华', '蒋开儒', '曹火星', '张月谭', '陈哲', '任卫新', '王莘'];
const ALL_GENRE = ['进行曲', '小调', '民歌', '舞曲', '圆舞曲', '交响诗', '协奏曲', '歌剧选曲', '民族管弦乐曲', '苏州评弹', '京剧', '儿歌', '颂歌', '山歌'];
const ALL_TEMPO = ['进行曲速度', '中速稍慢', '慢板', '小快板', '行板', '稍快', '中速', '宽广地', '活泼跳跃地', '稍慢、亲切地'];
const ALL_INST = ['唢呐', '二胡', '琵琶', '古琴', '编钟与编磬', '扬琴', '笛子', '小提琴', '小号', '钢琴', '大提琴', '长笛'];
const ALL_FORM = ['独唱', '合唱', '独奏', '管弦乐合奏', '民族管弦乐合奏', '弦乐四重奏', '协奏', '轮唱', '重唱', '表演唱'];

for (const bk of ['7A', '7B', '8A', '8B', '9A']) {
  const book = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/books', bk + '.json'), 'utf8'));
  for (const s of book.songs) {
    const u = +s.u || 0;
    const nm = '《' + s.n + '》';
    if (s.composer && s.composer.length >= 2 && s.composer.length <= 14) {
      add(bk, u, '音乐家', 'C', nm + '的曲作者是？', s.composer, pickN(ALL_COMP, 3, s.composer), '教材标注' + nm + '曲作者为' + s.composer + '。', 2);
    }
    if (s.lyric && s.lyric.length >= 2 && s.lyric.length <= 12 && s.lyric !== s.composer) {
      add(bk, u, '音乐家', 'C', nm + '的词作者是？', s.lyric, pickN(ALL_LYRIC, 3, s.lyric), '教材标注' + nm + '词作者为' + s.lyric + '。', 2);
    }
    if (s.genre && s.genre.length >= 2 && s.genre.length <= 12) {
      add(bk, u, '体裁', 'C', nm + '的体裁是？', s.genre, pickN(ALL_GENRE, 3, s.genre), '教材标注' + nm + '体裁为' + s.genre + '。', 2);
    }
    if (s.tempo && s.tempo.length >= 3 && s.tempo.length <= 14 && /速度|板|中速|稍|快|慢|行|地/.test(s.tempo)) {
      add(bk, u, '速度力度', 'C', nm + '的速度（情绪）术语是？', s.tempo, pickN(ALL_TEMPO, 3, s.tempo), '教材标注' + nm + '为' + s.tempo + '。', 2);
    }
    if (s.inst && s.inst.length >= 2 && s.inst.length <= 14) {
      add(bk, u, '乐器音色', 'C', nm + '的主要演奏乐器是？', s.inst, pickN(ALL_INST, 3, s.inst), '教材标注' + nm + '主奏乐器为' + s.inst + '。', 2);
    }
    if (s.form && s.form.length >= 3 && s.form.length <= 16 && !/^[1-7]=[A-G]$/.test(s.form) && !/^\d+\/\d+$/.test(s.form)) {
      add(bk, u, '体裁', 'C', nm + '的表演形式是？', s.form, pickN(ALL_FORM, 3, s.form), '教材标注' + nm + '表演形式为' + s.form + '。', 2);
    }
    if (s.region && s.region.length >= 2 && s.region.length <= 12) {
      const ALL_REGION = ['陕北', '内蒙古', '藏族', '新疆', '鄂豫皖', '四川', '云南', '河北', '山东', '江苏', '山西', '东北'];
      add(bk, u, '民歌', 'C', nm + '是哪个地区（民族）的民歌？', s.region, pickN(ALL_REGION, 3, s.region), '教材标注' + nm + '为' + s.region + '民歌。', 2);
    }
  }
}

const stat = { 1: 0, 2: 0, 3: 0 };
ADD.forEach(q => stat[q.lv || 1]++);
const byKp = {};
ADD.forEach(q => byKp[q.kp] = (byKp[q.kp] || 0) + 1);
/* 校验：无调号/音程/和弦题 */
const bad = ADD.filter(q => /调号|音程|和弦|1=[A-G]/.test(q.q + q.op.join('') + q.ex));
if (bad.length) { console.error('!! 发现禁用内容题', bad.length, bad.slice(0, 2)); process.exit(1); }

const OUT = QBANK.concat(ADD);
const header = '/* 自动生成，请勿手改：node tools/gen2.js && node tools/gen3.js（本文件已由 gen4/gen5.js 增量追加教材新题） */\n';
const body = header + 'var GROUPS = ' + JSON.stringify(GROUPS) + ';\nvar QBANK = ' + JSON.stringify(OUT) + ';\n';
fs.writeFileSync(QF, body);
fs.writeFileSync(path.join(ROOT, 'js/qbank.js'), body);
console.log('[gen5] 从教材曲目新增 %d 道', ADD.length);
console.log('[gen5] 难度 基础%d 中等%d 较难%d', stat[1], stat[2], stat[3]);
console.log('[gen5] 题型', JSON.stringify(byKp));
console.log('[gen5] 题库总量 %d 道', OUT.length);
