/* =========================================================================
   练习题库生成器（Node 运行，产出 src/qbank.js）
   用法：node tools/gen.js
   结构：模板 + 素材槽 + 干扰项池 → 确定性生成（同一份数据永远得到同一批题）
   配额：听辨 400 / 常识 1000 / 判断 400 / 乐理 200 = 2000
   ========================================================================= */
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..');

/* ---------- 载入数据层 ---------- */
const win = {};
const D = new Function('window', 'module',
  fs.readFileSync(ROOT + '/src/data.js', 'utf8') + '\n' +
  fs.readFileSync(ROOT + '/src/extra.js', 'utf8') + '\n' +
  ';return {SONGS:SONGS,KNOWLEDGE:KNOWLEDGE,BOOKS:BOOKS,MELODY:MELODY,TIMBRES:TIMBRES,UNITS:(window.UNITS||UNITS),INSTR:(window.INSTR||INSTR)};'
)(win, {});
const SONGS = D.SONGS, KNOW = D.KNOWLEDGE, BOOKS = D.BOOKS, MELODY = D.MELODY, TIMB = D.TIMBRES, INSTR = D.INSTR;
const BS = { '7A': '七上', '7B': '七下', '8A': '八上', '8B': '八下', '9A': '九上' };

/* ---------- 确定性随机 ---------- */
let _s = 1;
function seed(str) { _s = 2166136261; for (let i = 0; i < String(str).length; i++) { _s ^= String(str).charCodeAt(i); _s = (_s * 16777619) >>> 0; } _s = _s || 1; }
function rnd() { _s = (_s * 1664525 + 1013904223) >>> 0; return _s / 4294967296; }
function ri(n) { return Math.floor(rnd() * n) % n; }
function shuf(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = ri(i + 1); const t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
function pickN(pool, n, excl) {
  const p = pool.filter(x => !(excl || []).includes(x));
  return shuf(p).slice(0, n);
}
/* 去重池 */
function uniq(a) { return a.filter((x, i) => a.indexOf(x) === i); }

/* ---------- 素材 ---------- */
const ALL = SONGS;
const MELIDS = Object.keys(MELODY);
function melSong(id) { return ALL.filter(s => s.m === id)[0] || { n: MELODY[id].n, b: MELODY[id].b, g: '', f: '', u: 1 }; }
/* 作曲家（仅创作型，排除民歌/古曲/剧目出处） */
function composer(s) {
  const a = (s.a || '').trim(); if (!a) return null;
  if (/民歌|古曲|民间|编配|移植|改编|整理|编曲|选曲|舞剧|歌剧|京剧|电影|电视/.test(a)) return null;
  if (/^《/.test(a)) return null;
  const m = a.match(/^([一-龥A-Za-z·．.\-]{2,10}?)(?:曲|词|作曲|作词)?(?:[／/、，,]|$)/);
  if (!m) return null;
  return m[1].replace(/[曲词]$/, '').trim() || null;
}
const COMPOSERS = uniq(ALL.map(composer).filter(Boolean));
/* 体裁池 */
const GENRES = uniq(ALL.map(s => s.g));
/* 演出形式池 */
const FORMS = uniq(ALL.map(s => s.f));
/* 地区池 */
const AREAS = uniq(ALL.map(s => s.d).filter(Boolean));
/* 情绪池（取前半段） */
function emo(s) { return (s.e || '').split(/[，,]/)[0]; }
const EMOS = uniq(ALL.map(emo).filter(Boolean));
/* 主奏乐器池 */
const INSTS = uniq(ALL.map(s => s.i).filter(Boolean));
/* 知识点 */
const KITEMS = []; KNOW.forEach(g => g.items.forEach(it => { if (it.v.length <= 42 && it.k.length <= 16) KITEMS.push({ g: g.g, k: it.k, v: it.v }); }));
/* 音色 */
const TIDS = Object.keys(TIMB);
function tname(id) { return TIMB[id].name.split('（')[0]; }
function tgroup(id) { return TIMB[id].group; }
const TGROUPS = uniq(TIDS.map(tgroup));

/* ---------- 题干用曲名（带册标注，避免同名歧义） ---------- */
const DUPN = (function () { const m = {}; ALL.forEach(s => m[s.n] = (m[s.n] || 0) + 1); return Object.keys(m).filter(k => m[k] > 1); })();
function sn(s) { return DUPN.indexOf(s.n) >= 0 ? '《' + s.n + '》（' + BS[s.b] + '）' : '《' + s.n + '》'; }
function src(s) { return BS[s.b] + '第' + s.u + '单元 ' + sn(s); }
function ksrc(g) { return '教材知识点：' + g; }

/* ---------- 题构造器 ---------- */
let Q = [], _idc = {};
function mk(o) {
  let id = o.id; if (_idc[id]) id = id + '_' + (++_idc[id]); _idc[id] = 1;
  Q.push({
    id: id, t: o.t, q: o.q, op: o.op, an: o.an, ex: o.ex, src: o.src,
    kp: o.kp || '综合', bk: o.bk || '', au: o.au || null, lv: o.lv || 1
  });
}
/* 四选项：把正确项放进随机位置 */
function opts(right, wrongs) {
  const w = shuf(uniq(wrongs.filter(x => x && x !== right))).slice(0, 3);
  while (w.length < 3) w.push('——');
  const arr = shuf([right].concat(w));
  return { op: arr, an: arr.indexOf(right) };
}
/* 取样：候选不足时用变体补足（换一批干扰项） */
function take(cands, need, tag) {
  const out = []; let i = 0;
  while (out.length < need) { for (const c of cands) { if (out.length >= need) break; out.push(c(i++)); } if (i > need * 40) break; }
  return out;
}

/* =========================================================================
   一、听辨题 400
   ========================================================================= */
/* L1 旋律辨曲名 148 = 37×4 */
(function () {
  MELIDS.forEach(function (id, mi) {
    const s = melSong(id), M = MELODY[id];
    const pool = ALL.filter(x => x.n !== s.n).map(x => x.n.split('（')[0]);
    for (let v = 0; v < 4; v++) {
      seed('L1' + id + v);
      const o = opts(s.n.split('（')[0], pickN(pool, 3 + v * 2));
      mk({
        id: 'L1' + id + 'v' + v, t: 'L',
        q: '听旋律，这首作品的曲名是？',
        op: o.op, an: o.an,
        ex: '正确答案：' + s.n + '。' + (M.l && !/[：:]|主题|乐章|动机|调/.test(M.l) ? '首句："' + M.l + '"；' : '') + (s.k || (s.g + '，' + s.f)),
        src: src(s), kp: '作品听辨', bk: s.b, au: { k: 'melody', id: id }, lv: 1
      });
    }
  });
})();

/* L2 旋律辨情绪/速度 74 = 37×2 */
(function () {
  for (let v = 0; v < 2; v++) {
    MELIDS.forEach(function (id) {
      const s = melSong(id); seed('L2' + id + v);
      const o = opts(emo(s), pickN(EMOS, 4 + v));
      mk({
        id: 'L2' + id + 'v' + v, t: 'L',
        q: '听旋律，这段音乐的情绪与速度特点是？',
        op: o.op, an: o.an,
        ex: '正确答案：' + s.e + '。《' + s.n + '》作为' + s.g + '，' + (s.k ? s.k + '。' : '整体' + s.e + '。'),
        src: src(s), kp: '情绪速度', bk: s.b, au: { k: 'melody', id: id }, lv: 2
      });
    });
  }
})();

/* L3 旋律辨体裁/类别 74 = 37×2 */
(function () {
  for (let v = 0; v < 2; v++) {
    MELIDS.forEach(function (id) {
      const s = melSong(id); seed('L3' + id + v);
      const o = opts(s.g, pickN(GENRES, 4 + v));
      mk({
        id: 'L3' + id + 'v' + v, t: 'L',
        q: '听旋律，这段音乐属于哪种体裁（类别）？',
        op: o.op, an: o.an,
        ex: '正确答案：' + s.g + '。《' + s.n + '》' + (s.k || ('收录于' + BS[s.b] + '第' + s.u + '单元')) + '。',
        src: src(s), kp: '体裁类别', bk: s.b, au: { k: 'melody', id: id }, lv: 2
      });
    });
  }
})();

/* L4 音色辨乐器 24 + 辨乐器类别 24 = 48 */
(function () {
  TIDS.forEach(function (id) {
    for (let v = 0; v < 2; v++) {
      seed('L4a' + id + v);
      const pool = TIDS.filter(x => x !== id).map(tname);
      const o = opts(tname(id), pickN(pool, 3 + v));
      mk({
        id: 'L4a' + id + 'v' + v, t: 'L',
        q: '听音色，演奏这段音乐的是哪件乐器？',
        op: o.op, an: o.an,
        ex: '正确答案：' + tname(id) + '（属于' + tgroup(id) + '）。听辨要点：注意起音方式、余音长短与泛音色彩。',
        src: '教材知识点：中国民族乐器 / 西洋管弦乐队', kp: '乐器音色', au: { k: 'timbre', id: id }, lv: 1
      });
    }
    for (let v = 0; v < 2; v++) {
      seed('L4b' + id + v);
      const o = opts(tgroup(id), pickN(TGROUPS, 3 + v));
      mk({
        id: 'L4b' + id + 'v' + v, t: 'L',
        q: '听音色，这段音乐由哪一类乐器演奏？',
        op: o.op, an: o.an,
        ex: '正确答案：' + tgroup(id) + '。代表性乐器为' + tname(id) + '，其发声方式与音色特征具有该类乐器的典型性。',
        src: '教材知识点：乐器分类', kp: '乐器音色', au: { k: 'timbre', id: id }, lv: 2
      });
    }
  });
})();

/* L5 节奏拍号 20 = 4×5 */
(function () {
  const MET = ['2/4', '3/4', '4/4', '6/8'];
  const BPM = { '2/4': 96, '3/4': 108, '4/4': 88, '6/8': 116 };
  const RULE = {
    '2/4': '以四分音符为一拍，每小节两拍，强弱规律为"强、弱"',
    '3/4': '以四分音符为一拍，每小节三拍，强弱规律为"强、弱、弱"',
    '4/4': '以四分音符为一拍，每小节四拍，强弱规律为"强、弱、次强、弱"',
    '6/8': '以八分音符为一拍，每小节六拍，强弱规律为"强、弱、弱、次强、弱、弱"'
  };
  MET.forEach(function (m) {
    for (let v = 0; v < 5; v++) {
      seed('L5' + m + v);
      const o = opts(m, MET);
      mk({
        id: 'L5' + m.replace('/', '') + 'v' + v, t: 'L',
        q: '听节奏，这段音乐的拍号是？',
        op: o.op, an: o.an,
        ex: '正确答案：' + m + '。' + RULE[m] + '。听辨时先找出循环出现的重音，再数清一个循环里有几拍。',
        src: '教材知识点：五线谱识读（三）·拍号', kp: '节奏节拍', au: { k: 'rhythm', meter: m, bpm: BPM[m] + v * 4 }, lv: 2
      });
    }
  });
})();

/* L6 力度与速度对比 12 = 4类×3 */
(function () {
  const KINDS = [
    { mod: 'tempo', val: 1.4, right: '速度变快', w: ['速度变慢', '力度变强', '力度变弱'] },
    { mod: 'tempo', val: 0.68, right: '速度变慢', w: ['速度变快', '力度变强', '力度变弱'] },
    { mod: 'dyn', val: 2.2, right: '力度变强', w: ['力度变弱', '速度变快', '速度变慢'] },
    { mod: 'dyn', val: 0.4, right: '力度变弱', w: ['力度变强', '速度变快', '速度变慢'] }
  ];
  KINDS.forEach(function (K, ki) {
    const ids = shuf(MELIDS).slice(0, 3);
    ids.forEach(function (id, v) {
      const s = melSong(id); seed('L6' + ki + v);
      const o = opts(K.right, K.w);
      mk({
        id: 'L6' + ki + 'v' + v, t: 'L',
        q: '听两段音乐，第二段与第一段相比发生了什么变化？',
        op: o.op, an: o.an,
        ex: '正确答案：' + K.right + '。两段演奏的是同一段旋律，只有' + (K.mod === 'tempo' ? '速度' : '力度') + '不同——' +
          (K.mod === 'tempo' ? '速度即音乐进行的快慢' : '力度即音乐的强弱程度') + '，二者都是塑造音乐形象的重要手段。',
        src: src(s) + '（对比听辨）', kp: '速度力度', bk: s.b,
        au: { k: 'cmp', id: id, mod: K.mod, val: K.val }, lv: 3
      });
    });
  });
})();

/* L7 音程 12 */
(function () {
  const IV = [
    { b: 2, n: '大二度', d: '含一个全音' }, { b: 3, n: '小三度', d: '含一个全音一个半音' },
    { b: 4, n: '大三度', d: '含两个全音' }, { b: 5, n: '纯四度', d: '含两个全音一个半音' },
    { b: 7, n: '纯五度', d: '含三个全音一个半音' }, { b: 8, n: '小六度', d: '含四个全音' },
    { b: 9, n: '大六度', d: '含四个全音一个半音' }, { b: 12, n: '纯八度', d: '两音音名相同、相距八个音级' },
    { b: 0, n: '纯一度', d: '两音音高完全相同' }, { b: 1, n: '小二度', d: '含一个半音' },
    { b: 10, n: '小七度', d: '含五个全音' }, { b: 11, n: '大七度', d: '含五个全音一个半音' }
  ];
  IV.forEach(function (x, i) {
    seed('L7' + i);
    const o = opts(x.n, IV.filter(y => y.n !== x.n).map(y => y.n));
    mk({
      id: 'L7_' + i, t: 'L',
      q: '听两个先后奏出的音，它们之间的音程是？',
      op: o.op, an: o.an,
      ex: '正确答案：' + x.n + '。' + x.d + '。听辨时可用熟悉的歌曲作参照，如大二度像 do—re，纯五度像 do—sol。',
      src: '教材知识点：音程', kp: '音程和弦', au: { k: 'interval', a: 0, b: x.b, together: false }, lv: 3
    });
  });
})();

/* L8 和弦 12 = 4种×3 */
(function () {
  const CH = [
    { n: '大三和弦', notes: [0, 4, 7], d: '根音到三音为大三度、三音到五音为小三度，色彩明亮' },
    { n: '小三和弦', notes: [0, 3, 7], d: '根音到三音为小三度、三音到五音为大三度，色彩柔和' },
    { n: '减三和弦', notes: [0, 3, 6], d: '由两个小三度叠置，音响紧张不稳定' },
    { n: '增三和弦', notes: [0, 4, 8], d: '由两个大三度叠置，音响扩张有紧张感' }
  ];
  CH.forEach(function (c, i) {
    for (let v = 0; v < 3; v++) {
      seed('L8' + i + v);
      const o = opts(c.n, CH.filter(x => x.n !== c.n).map(x => x.n));
      mk({
        id: 'L8_' + i + 'v' + v, t: 'L',
        q: '听一个同时奏出的三和弦，它的性质是？',
        op: o.op, an: o.an,
        ex: '正确答案：' + c.n + '。' + c.d + '。大三和弦明亮，小三和弦柔和，增减三和弦都有不稳定感。',
        src: '教材知识点：和弦与和声', kp: '音程和弦', au: { k: 'chord', notes: c.notes }, lv: 3
      });
    }
  });
})();

/* =========================================================================
   二、常识单选题 1000
   ========================================================================= */
/* C1 曲目→册别 90 */
(function () {
  const cands = shuf(ALL).slice(0, 90);
  cands.forEach(function (s, i) {
    seed('C1' + i);
    const o = opts(BS[s.b], Object.keys(BS).filter(b => b !== s.b).map(b => BS[b]));
    mk({
      id: 'C1_' + i, t: 'C', q: sn(s) + '收录在教材的哪一册？', op: o.op, an: o.an,
      ex: '正确答案：' + BS[s.b] + '。' + sn(s) + '是' + (BOOKS[s.b]) + '第' + s.u + '单元的' + s.g + '作品。',
      src: src(s), kp: '作品常识', bk: s.b, lv: 1
    });
  });
})();

/* C2 曲目→体裁 100 */
(function () {
  const cands = shuf(ALL).slice(0, 100);
  cands.forEach(function (s, i) {
    seed('C2' + i);
    const o = opts(s.g, pickN(GENRES, 5));
    mk({
      id: 'C2_' + i, t: 'C', q: sn(s) + '属于哪种音乐体裁（类别）？', op: o.op, an: o.an,
      ex: '正确答案：' + s.g + '。' + sn(s) + '（' + BS[s.b] + '）：' + (s.k || (s.f + '，' + s.e)) + '。',
      src: src(s), kp: '体裁类别', bk: s.b, lv: 1
    });
  });
})();

/* C3 曲目→演唱（演奏）形式 90 */
(function () {
  const cands = shuf(ALL).slice(0, 90);
  cands.forEach(function (s, i) {
    seed('C3' + i);
    const o = opts(s.f, pickN(FORMS, 5));
    mk({
      id: 'C3_' + i, t: 'C', q: sn(s) + '的演唱（演奏）形式是？', op: o.op, an: o.an,
      ex: '正确答案：' + s.f + '。演唱形式包括独唱、齐唱、对唱、重唱、轮唱、合唱等；' + sn(s) + '采用的是' + s.f + '。',
      src: src(s), kp: '演唱形式', bk: s.b, lv: 1
    });
  });
})();

/* C4 曲目→作者 120 */
(function () {
  const withC = ALL.map(s => ({ s: s, c: composer(s) })).filter(x => x.c);
  const out = [];
  let i = 0;
  while (out.length < 120) { for (const x of withC) { if (out.length >= 120) break; out.push(x); } i++; if (i > 5) break; }
  out.forEach(function (x, idx) {
    seed('C4' + idx);
    const o = opts(x.c, pickN(COMPOSERS, 5));
    mk({
      id: 'C4_' + idx, t: 'C', q: sn(x.s) + '的作曲者（作者）是？', op: o.op, an: o.an,
      ex: '正确答案：' + x.c + '。' + sn(x.s) + '——' + x.s.a + '。',
      src: src(x.s), kp: '音乐家', bk: x.s.b, lv: 2
    });
  });
})();

/* C5 曲目→地区/民族 80 */
(function () {
  const withD = ALL.filter(s => s.d);
  const out = []; let i = 0;
  while (out.length < 80) { for (const s of withD) { if (out.length >= 80) break; out.push(s); } i++; if (i > 5) break; }
  out.forEach(function (s, idx) {
    seed('C5' + idx);
    const o = opts(s.d, pickN(AREAS, 5));
    mk({
      id: 'C5_' + idx, t: 'C', q: sn(s) + '是哪个地区（民族）的音乐？', op: o.op, an: o.an,
      ex: '正确答案：' + s.d + '。' + sn(s) + '（' + s.g + '）' + (s.a ? '，' + s.a : '') + '，具有鲜明的' + s.d + '地方特色。',
      src: src(s), kp: '民歌', bk: s.b, lv: 2
    });
  });
})();

/* C6 曲目→单元主题 60 */
(function () {
  const cands = shuf(ALL).slice(0, 60);
  cands.forEach(function (s, i) {
    seed('C6' + i);
    const others = uniq(ALL.map(x => x.un)).filter(x => x !== s.un);
    const o = opts(s.un, pickN(others, 4));
    mk({
      id: 'C6_' + i, t: 'C', q: sn(s) + '属于教材中的哪个单元？', op: o.op, an: o.an,
      ex: '正确答案：' + s.un + '。该单元以' + s.un.split(' ')[1] + '为主题组织作品。',
      src: src(s), kp: '作品常识', bk: s.b, lv: 2
    });
  });
})();

/* C7 曲目→主奏乐器 60 */
(function () {
/* 主奏乐器：只保留具体乐器与人声声部，排除"管弦乐队/合唱"这类编制名 */
const BAD_INST = ['管弦乐队', '民族管弦乐队', '民族器乐', '弦乐队', '合唱', '对唱', '京剧唱腔', '弦乐四重奏', '男女声二重唱'];
const withI = ALL.filter(s => s.i && BAD_INST.indexOf(s.i) < 0);
const out = []; let i = 0;
while (out.length < 60) { for (const s of withI) { if (out.length >= 60) break; out.push(s); } i++; if (i > 8) break; }
  out.forEach(function (s, idx) {
    seed('C7' + idx);
    const o = opts(s.i, pickN(INSTS.concat(['钢琴', '小提琴', '长笛', '小号', '大提琴']), 5));
    mk({
      id: 'C7_' + idx, t: 'C', q: sn(s) + '的主奏乐器（声部）是？', op: o.op, an: o.an,
      ex: '正确答案：' + s.i + '。' + sn(s) + '为' + s.f + '，主奏（主唱）声部为' + s.i + '。',
      src: src(s), kp: '民族器乐', bk: s.b, lv: 2
    });
  });
})();

/* C8 作者→曲目 60 */
(function () {
  const map = {};
  ALL.forEach(s => { const c = composer(s); if (c) { (map[c] = map[c] || []).push(s); } });
  const cs = Object.keys(map).filter(c => map[c].length >= 1);
  const out = []; let i = 0;
  while (out.length < 60) { for (const c of cs) { if (out.length >= 60) break; out.push(c); } i++; if (i > 5) break; }
  out.forEach(function (c, idx) {
    seed('C8' + idx);
    const s = shuf(map[c])[0];
    const others = ALL.filter(x => x.n !== s.n && composer(x) !== c).map(x => x.n.split('（')[0]);
    const o = opts(s.n.split('（')[0], pickN(others, 4));
    mk({
      id: 'C8_' + idx, t: 'C', q: '下列哪一首是' + c + '的作品？', op: o.op, an: o.an,
      ex: '正确答案：' + s.n + '。' + s.a + '。' + c + '还创作（参与创作）了本册其他作品，可对照教材目录记忆。',
      src: src(s), kp: '音乐家', bk: s.b, lv: 3
    });
  });
})();

/* C9 体裁→曲目 40 */
(function () {
  const byG = {}; ALL.forEach(s => { (byG[s.g] = byG[s.g] || []).push(s); });
  const gs = shuf(Object.keys(byG));
  const out = []; let i = 0;
  while (out.length < 40) { for (const g of gs) { if (out.length >= 40) break; out.push(g); } i++; if (i > 6) break; }
  out.forEach(function (g, idx) {
    seed('C9' + idx);
    const s = shuf(byG[g])[0];
    const others = ALL.filter(x => x.g !== g).map(x => x.n.split('（')[0]);
    const o = opts(s.n.split('（')[0], pickN(others, 4));
    const sameList = byG[g].slice(0, 4).map(x => x.n.split('（')[0]).join('、');
    mk({
      id: 'C9_' + idx, t: 'C', q: '下列作品中，属于「' + g + '」的是？', op: o.op, an: o.an,
      ex: '正确答案：' + s.n + '。教材中同属' + g + '的作品还有：' + sameList + '。',
      src: src(s), kp: '体裁类别', bk: s.b, lv: 2
    });
  });
})();

/* C10 知识点：概念→含义 200 */
(function () {
  const out = []; let i = 0;
  while (out.length < 200) { for (const it of KITEMS) { if (out.length >= 200) break; out.push(it); } i++; if (i > 6) break; }
  out.forEach(function (it, idx) {
    seed('C10' + idx);
    const same = KNOW.filter(g => g.g === it.g)[0].items.filter(x => x.k !== it.k).map(x => x.v);
    const o = opts(it.v, same.concat(pickN(KITEMS.filter(x => x.g !== it.g).map(x => x.v), 2)));
    mk({
      id: 'C10_' + idx, t: 'C', q: '「' + it.k + '」指的是什么？', op: o.op, an: o.an,
      ex: '正确答案：' + it.v + '。出自' + it.g + '，是初中音乐学业考查的常见考点。',
      src: ksrc(it.g), kp: it.g.replace(/（.*?）/g, ''), lv: 2
    });
  });
})();

/* C11 知识点：含义→概念 60 */
(function () {
  const out = []; let i = 0;
  while (out.length < 60) { for (const it of KITEMS) { if (out.length >= 60) break; out.push(it); } i++; if (i > 4) break; }
  out.forEach(function (it, idx) {
    seed('C11' + idx);
    const same = KNOW.filter(g => g.g === it.g)[0].items.filter(x => x.k !== it.k).map(x => x.k);
    const o = opts(it.k, same.concat(pickN(KITEMS.filter(x => x.g !== it.g).map(x => x.k), 2)));
    mk({
      id: 'C11_' + idx, t: 'C', q: '以下描述「' + it.v.slice(0, 22) + (it.v.length > 22 ? '……' : '') + '」对应的概念是？', op: o.op, an: o.an,
      ex: '正确答案：' + it.k + '。' + it.v + '。',
      src: ksrc(it.g), kp: it.g.replace(/（.*?）/g, ''), lv: 3
    });
  });
})();

/* C12 乐器→分类 40 */
(function () {
  const flat = []; Object.keys(INSTR).forEach(g => INSTR[g].forEach(i => flat.push({ g: g, i: i })));
  const out = []; let k = 0;
  while (out.length < 40) { for (const x of flat) { if (out.length >= 40) break; out.push(x); } k++; if (k > 3) break; }
  const GMAP = { '吹管': '中国民族乐器·吹管组', '拉弦': '中国民族乐器·拉弦组', '弹拨': '中国民族乐器·弹拨组', '打击': '中国民族乐器·打击组', '木管': '西洋管弦乐队·木管组', '铜管': '西洋管弦乐队·铜管组', '弦乐': '西洋管弦乐队·弦乐组', '西洋打击': '西洋管弦乐队·打击乐组' };
  out.forEach(function (x, idx) {
    seed('C12' + idx);
    const o = opts(GMAP[x.g], Object.keys(GMAP).filter(g => g !== x.g).map(g => GMAP[g]));
    mk({
      id: 'C12_' + idx, t: 'C', q: '「' + x.i + '」属于下列哪一类乐器？', op: o.op, an: o.an,
      ex: '正确答案：' + GMAP[x.g] + '。' + x.i + '属于' + x.g + '类乐器，其发声方式与音色具有该类乐器的典型特征。',
      src: '教材知识点：' + GMAP[x.g], kp: '乐器音色', lv: 1
    });
  });
})();

/* =========================================================================
   三、判断题 400
   ========================================================================= */
/* J1 曲目属性·正确陈述 150 */
(function () {
  const facts = [
    { f: s => sn(s) + '是' + s.g + '。', why: s => sn(s) + '的体裁（类别）为' + s.g, kp: '体裁类别' },
    { f: s => sn(s) + '采用' + s.f + '的演唱（演奏）形式。', why: s => sn(s) + '的演唱（演奏）形式为' + s.f, kp: '演唱形式' },
    { f: s => sn(s) + '选自' + BS[s.b] + '第' + s.u + '单元。', why: s => sn(s) + '收录于' + BOOKS[s.b] + '第' + s.u + '单元', kp: '作品常识' }
  ];
  const out = []; let i = 0;
  while (out.length < 150) {
    for (const s of ALL) { for (const F of facts) { if (out.length >= 150) break; out.push({ s: s, F: F }); } if (out.length >= 150) break; }
    i++; if (i > 4) break;
  }
  out.forEach(function (x, idx) {
    seed('J1' + idx);
    mk({
      id: 'J1_' + idx, t: 'J', q: x.F.f(x.s), op: ['正确', '错误'], an: 0,
      ex: '正确答案：正确。' + x.F.why(x.s) + '，说法正确。',
      src: src(x.s), kp: x.F.kp, bk: x.s.b, lv: 1
    });
  });
})();

/* J2 曲目属性·错误陈述（张冠李戴）120 */
(function () {
  const kinds = [
    { mkq: (s, w) => sn(s) + '是' + w + '。', pick: s => pickN(GENRES.filter(g => g !== s.g), 1)[0], why: s => '它属于' + s.g, kp: '体裁类别' },
    { mkq: (s, w) => sn(s) + '采用' + w + '的演唱（演奏）形式。', pick: s => pickN(FORMS.filter(f => f !== s.f), 1)[0], why: s => '它采用的是' + s.f, kp: '演唱形式' },
    { mkq: (s, w) => sn(s) + '选自' + w + '。', pick: s => pickN(Object.keys(BS).filter(b => b !== s.b).map(b => BS[b]), 1)[0], why: s => '它收录于' + BS[s.b], kp: '作品常识' }
  ];
  const out = []; let i = 0;
  while (out.length < 120) {
    for (const s of ALL) {
      for (const K of kinds) {
        if (out.length >= 120) break;
        seed('J2p' + s.b + s.n + K.kp + i);
        const w = K.pick(s); if (!w) continue;
        out.push({ s: s, K: K, w: w });
      }
      if (out.length >= 120) break;
    }
    i++; if (i > 5) break;
  }
  out.forEach(function (x, idx) {
    seed('J2' + idx);
    mk({
      id: 'J2_' + idx, t: 'J', q: x.K.mkq(x.s, x.w), op: ['正确', '错误'], an: 1,
      ex: '正确答案：错误。' + x.K.why(x.s) + '，题干说法张冠李戴。',
      src: src(x.s), kp: x.K.kp, bk: x.s.b, lv: 2
    });
  });
})();

/* J3 知识点判断 80（正误各半） */
(function () {
  const out = []; let i = 0;
  while (out.length < 80) { for (const it of KITEMS) { if (out.length >= 80) break; out.push(it); } i++; if (i > 3) break; }
  out.forEach(function (it, idx) {
    seed('J3' + idx);
    const right = idx % 2 === 0;
    let q, ex;
    if (right) { q = it.k + '：' + it.v + '。'; ex = '正确答案：正确。' + it.k + '——' + it.v + '，说法正确。'; }
    else {
      const other = pickN(KITEMS.filter(x => x.k !== it.k && x.g === it.g), 1)[0] || pickN(KITEMS.filter(x => x.k !== it.k), 1)[0];
      q = it.k + '：' + other.v + '。';
      ex = '正确答案：错误。' + it.k + '指的是「' + it.v + '」，题干中的描述不是它的含义。';
    }
    mk({
      id: 'J3_' + idx, t: 'J', q: q, op: ['正确', '错误'], an: right ? 0 : 1,
      ex: ex, src: ksrc(it.g), kp: it.g.replace(/（.*?）/g, ''), lv: 2
    });
  });
})();

/* J4 乐理与术语判断 50 */
(function () {
  const T = [
    ['全音符的时值是 4 拍（以四分音符为一拍）。', 0, '全音符为 4 拍，二分音符 2 拍，四分音符 1 拍，八分音符半拍。', '五线谱识读（二）'],
    ['附点的作用是增长原音符时值的一半。', 0, '附点增长原时值的一半，如附点四分音符为 1 拍半。', '五线谱识读（二）'],
    ['4/4 拍的强弱规律是"强、弱、弱"。', 1, '4/4 拍强弱规律为"强、弱、次强、弱"；"强、弱、弱"是 3/4 拍。', '五线谱识读（三）'],
    ['3/4 拍表示以四分音符为一拍，每小节三拍。', 0, '拍号下方数字表示以几分音符为一拍，上方表示每小节几拍。', '五线谱识读（三）'],
    ['6/8 拍属于单拍子。', 1, '6/8 拍由两个三拍子组合而成，属于复拍子。', '节奏与节拍'],
    ['高音谱号又称 G 谱号。', 0, '高音谱号由 G 演变而来，又称 G 谱号，确定第二线为 g1。', '五线谱识读（一）'],
    ['升号（♯）表示将基本音级降低半音。', 1, '升号表示升高半音；降号（♭）才表示降低半音。', '五线谱识读（四）'],
    ['小三度含一个全音和一个半音。', 0, '小三度为 3 个半音（一个全音加一个半音），如 la—do。', '音程'],
    ['大三和弦的色彩比小三和弦明亮。', 0, '大三和弦根音到三音为大三度，色彩明亮；小三和弦柔和。', '和弦与和声'],
    ['Allegro 表示慢速。', 1, 'Allegro 是快板，表示快速活泼；慢速常用 Adagio（柔板）、Largo（广板）。', '速度术语'],
    ['p 是弱的记号，f 是强的记号。', 0, 'p（piano）弱，f（forte）强；pp 很弱，ff 很强。', '力度术语'],
    ['cresc. 表示渐强。', 0, 'cresc.（crescendo）渐强，dim.（diminuendo）渐弱。', '力度术语'],
    ['rit. 表示渐快。', 1, 'rit.（ritardando）表示渐慢；渐快是 accel.。', '速度术语'],
    ['五声调式由宫、商、角、徵、羽五个音构成。', 0, '五声调式是中国民族音乐的基础，依次为宫商角徵羽。', '音阶与调式'],
    ['羽调式以 sol（徵）为主音。', 1, '羽调式以 la（羽）为主音；徵调式才以 sol 为主音。', '音阶与调式'],
    ['京剧四大行当是生、旦、净、丑。', 0, '生、旦、净、丑是京剧的四大行当。', '京剧常识'],
    ['京胡是京剧文场的主要伴奏乐器。', 0, '京剧文场以京胡、京二胡、月琴为主，武场以鼓板锣钹为主。', '京剧常识'],
    ['二胡属于弹拨乐器。', 1, '二胡用弓毛摩擦琴弦发声，属于拉弦乐器；弹拨乐器如琵琶、古筝。', '中国民族乐器·拉弦'],
    ['管子属于吹管乐器。', 0, '管子为双簧吹管乐器，音色悲凉，代表曲目《江河水》。', '中国民族乐器·吹管'],
    ['长笛属于铜管乐器。', 1, '长笛属于木管组；铜管组包括小号、圆号、长号、大号。', '西洋管弦乐队·木管'],
    ['小提琴属于弦乐组。', 0, '弦乐组由小提琴、中提琴、大提琴、低音提琴组成。', '西洋管弦乐队·弦乐与打击'],
    ['交响曲通常由四个乐章组成。', 0, '交响曲是大型管弦乐套曲，古典时期定型为四个乐章。', '西洋音乐体裁（二）'],
    ['协奏曲由独奏乐器与乐队协同演奏。', 0, '协奏曲通常三个乐章，由一件独奏乐器与管弦乐队协同。', '西洋音乐体裁（二）'],
    ['《二泉映月》是琵琶曲。', 1, '《二泉映月》是华彦钧（阿炳）创作的二胡曲；琵琶武曲代表是《十面埋伏》。', '中国民族乐器·拉弦'],
    ['换头合尾是指乐段开头变化、结尾相同。', 0, '《春江花月夜》运用了换头合尾的手法。', '中国创作手法与影视音乐'],
    ['山歌的节奏自由、高亢嘹亮。', 0, '山歌在山野间演唱，节奏自由悠长；小调结构规整、委婉细腻。', '中国民歌'],
    ['号子多在劳动中演唱，一领众和。', 0, '号子伴随劳动，节奏鲜明，常采用一领众和的形式。', '中国民歌'],
    ['歌剧《白毛女》是中国民族歌剧的代表作。', 0, '《白毛女》融民歌、戏曲与西洋技法，是中国民族歌剧里程碑。', '歌剧与舞剧'],
    ['《卡门序曲》的作曲者是威尔第。', 1, '《卡门序曲》作曲者是法国作曲家比才；威尔第的代表作是《茶花女》。', '中外音乐家'],
    ['《第九交响曲（自新大陆）》是德沃夏克的作品。', 0, '德沃夏克是捷克作曲家，该曲第二乐章主题被填词为《念故乡》。', '中外音乐家'],
    ['《黄河大合唱》的作曲者是聂耳。', 1, '《黄河大合唱》由冼星海作曲；聂耳的代表作是《义勇军进行曲》。', '中外音乐家'],
    ['合唱是两个以上声部、每组多人演唱的形式。', 0, '合唱分声部，每个声部由多人演唱；重唱则是每人一个声部。', '音乐常识·综合'],
    ['轮唱是各声部先后唱同一旋律。', 0, '轮唱各声部相隔一定时间先后进入，唱同一旋律。', '音乐常识·综合'],
    ['音色是辨别不同人声与乐器的标志。', 0, '音色即声音的特色，是听辨乐器与人声的重要依据。', '音乐常识·综合'],
    ['三连音是把一拍平均分成三份。', 0, '三连音用三个等长音符代替原来的二等分。', '节奏与节拍'],
    ['切分音会改变原来的强弱规律。', 0, '切分音把重音移到弱拍或弱位，打破常规强弱。', '节奏与节拍'],
    ['影视音乐只起到点缀作用，与情节无关。', 1, '影视音乐能渲染气氛、刻画人物、推动情节、结构全片。', '中国创作手法与影视音乐'],
    ['变奏是保留主题骨干并加以变化的创作手法。', 0, '《青少年管弦乐队指南》即采用变奏手法介绍乐队。', '中国创作手法与影视音乐'],
    ['低音谱号又称 F 谱号。', 0, '低音谱号两点夹住第四线，确定第四线为小字组 f。', '五线谱识读（一）'],
    ['八分音符的时值是半拍。', 0, '以四分音符为一拍时，八分音符为半拍，十六分音符为四分之一拍。', '五线谱识读（二）'],
    ['同头换尾是乐句开头相同、结尾变化。', 0, '同头换尾与换头合尾是两种不同的民族音乐发展手法。', '中国创作手法与影视音乐'],
    ['室内乐通常由大型管弦乐队演奏。', 1, '室内乐由少数乐器、每件乐器一个声部演奏，如弦乐四重奏。', '西洋音乐体裁（二）'],
    ['舞剧以舞蹈为主要表现手段。', 0, '舞剧以舞蹈为主，音乐是其重要组成部分，如《天鹅湖》。', '歌剧与舞剧'],
    ['《沃尔塔瓦河》是交响诗。', 0, '斯美塔那的《沃尔塔瓦河》出自交响诗套曲《我的祖国》。', '西洋音乐体裁（二）'],
    ['音乐剧《音乐之声》的作曲者是理查德·罗杰斯。', 0, '《孤独的牧羊人》出自音乐剧《音乐之声》，罗杰斯作曲。', '中外音乐家'],
    ['古琴有七根弦。', 0, '古琴七弦，音色古朴深沉，代表曲目《梅花三弄》。', '中国民族乐器·弹拨'],
    ['唢呐音色低沉浑厚，适合表现哀伤。', 1, '唢呐音色高亢明亮，常用于民间喜庆，《百鸟朝凤》是其代表。', '中国民族乐器·吹管'],
    ['人声可分为男声、女声和童声。', 0, '人声按性别与年龄分为男声、女声、童声，各有高低之分。', '人声的分类（七上）'],
    ['齐唱是众人同唱同一旋律。', 0, '齐唱众人同唱一个旋律；合唱则分声部。', '音乐常识·综合'],
    ['《黄河大合唱》的第一乐章是《黄河船夫曲》。', 0, '冼星海《黄河大合唱》共八个乐章，第一乐章即《黄河船夫曲》。', '中外音乐家']
  ];
  T.forEach(function (x, i) {
    mk({
      id: 'J4_' + i, t: 'J', q: x[0], op: ['正确', '错误'], an: x[1],
      ex: '正确答案：' + (x[1] === 0 ? '正确' : '错误') + '。' + x[2], src: '教材知识点：' + x[3], kp: x[3].replace(/（.*?）/g, ''), lv: 2
    });
  });
})();

/* =========================================================================
   四、乐理知识题 200
   ========================================================================= */
/* Y1 音符与休止符时值 35 */
(function () {
  const N = [
    ['全音符', '4 拍', ['2 拍', '3 拍', '1 拍']], ['二分音符', '2 拍', ['4 拍', '1 拍', '半拍']],
    ['四分音符', '1 拍', ['2 拍', '半拍', '4 拍']], ['八分音符', '半拍', ['1 拍', '2 拍', '四分之一拍']],
    ['十六分音符', '四分之一拍', ['半拍', '1 拍', '2 拍']], ['附点四分音符', '1 拍半（1.5 拍）', ['2 拍', '1 拍', '半拍']],
    ['附点二分音符', '3 拍', ['2 拍', '4 拍', '1 拍半']], ['附点八分音符', '四分之三拍（0.75 拍）', ['半拍', '1 拍', '四分之一拍']]
  ];
  const out = []; let i = 0;
  while (out.length < 35) { for (const n of N) { if (out.length >= 35) break; out.push(n); } i++; if (i > 8) break; }
  out.forEach(function (n, idx) {
    seed('Y1' + idx);
    const o = opts(n[1], n[2]);
    mk({
      id: 'Y1_' + idx, t: 'C', q: '以四分音符为一拍时，' + n[0] + '的时值是？', op: o.op, an: o.an,
      ex: '正确答案：' + n[1] + '。附点表示增长原时值的一半，各音符时值成倍递减：全音符 4 拍 → 二分 2 拍 → 四分 1 拍 → 八分半拍 → 十六分四分之一拍。',
      src: '教材知识点：五线谱识读（二）', kp: '乐理基础', lv: 1
    });
  });
})();

/* Y2 拍号与强弱规律 35 */
(function () {
  const M = [
    ['2/4', '以四分音符为一拍，每小节二拍', '强、弱', '进行曲、队列歌曲常用，如《中国人民解放军进行曲》'],
    ['3/4', '以四分音符为一拍，每小节三拍', '强、弱、弱', '圆舞曲常用拍号，具有旋转感'],
    ['4/4', '以四分音符为一拍，每小节四拍', '强、弱、次强、弱', '最常用的拍号，表现力宽广'],
    ['6/8', '以八分音符为一拍，每小节六拍', '强、弱、弱、次强、弱、弱', '具有摇曳荡漾的感觉，常用于船歌']
  ];
  const out = []; let i = 0;
  while (out.length < 35) { for (const m of M) { if (out.length >= 35) break; out.push(m); } i++; if (i > 12) break; }
  out.forEach(function (m, idx) {
    seed('Y2' + idx);
    if (idx % 2 === 0) {
      const o = opts(m[1], M.filter(x => x[0] !== m[0]).map(x => x[1]));
      mk({ id: 'Y2_' + idx, t: 'C', q: '拍号「' + m[0] + '」表示的含义是？', op: o.op, an: o.an, ex: '正确答案：' + m[1] + '。' + m[3] + '。', src: '教材知识点：五线谱识读（三）', kp: '节奏节拍', lv: 1 });
    } else {
      const o = opts(m[2], M.filter(x => x[0] !== m[0]).map(x => x[2]));
      mk({ id: 'Y2_' + idx, t: 'C', q: '「' + m[0] + '」拍的强弱规律是？', op: o.op, an: o.an, ex: '正确答案：' + m[2] + '。' + m[3] + '。', src: '教材知识点：五线谱识读（三）', kp: '节奏节拍', lv: 2 });
    }
  });
})();

/* Y3 音阶与调式 30 */
(function () {
  const S = [
    ['五声调式由哪五个音构成？', '宫、商、角、徵、羽', ['do、re、mi、fa、sol', '宫、商、角、变徵、羽', 'do、re、mi、sol、la'], '五声调式是中国民族音乐的基础，五个音依次为宫商角徵羽。', '音阶与调式'],
    ['以 do（宫）为主音的五声调式称为？', '宫调式', ['徵调式', '羽调式', '商调式'], '宫调式以 do 为主音，色彩明亮稳定。', '音阶与调式'],
    ['以 sol（徵）为主音的五声调式称为？', '徵调式', ['宫调式', '羽调式', '角调式'], '徵调式是中国民歌中最常见的调式之一。', '音阶与调式'],
    ['以 la（羽）为主音的五声调式称为？', '羽调式', ['宫调式', '徵调式', '商调式'], '羽调式色彩柔和偏暗淡，如陕北、内蒙古民歌中常见。', '音阶与调式'],
    ['大调式主音与其上方三度音构成什么音程？', '大三度', ['小三度', '纯四度', '大二度'], '大三度使大调色彩明亮；小调为小三度，色彩柔和。', '音阶与调式'],
    ['小调式的主音唱作哪个唱名？', 'la', ['do', 'sol', 'mi'], '小调式以 la 为主音，与大调式色彩形成对比。', '音阶与调式'],
    ['把调式中的音按高低顺序排列起来叫做？', '音阶', ['音程', '和弦', '音列'], '音阶由主音到主音按高低顺序排列。', '音阶与调式'],
    ['写在谱号后、拍号前的升降记号叫做？', '调号', ['拍号', '临时变音记号', '反复记号'], '调号表示乐曲的调高，决定了乐曲用哪些音。', '音阶与调式']
  ];
  const out = []; let i = 0;
  while (out.length < 30) { for (const s of S) { if (out.length >= 30) break; out.push(s); } i++; if (i > 6) break; }
  out.forEach(function (s, idx) {
    seed('Y3' + idx);
    const o = opts(s[1], s[2]);
    mk({ id: 'Y3_' + idx, t: 'C', q: s[0], op: o.op, an: o.an, ex: '正确答案：' + s[1] + '。' + s[3], src: '教材知识点：' + s[4], kp: '调式音阶', lv: 2 });
  });
})();

/* Y4 音程 30 */
(function () {
  const I = [
    ['do—mi', '大三度', ['小三度', '纯四度', '大二度'], 'do—mi 含两个全音，为大三度。', '音程'],
    ['la—do', '小三度', ['大三度', '纯四度', '小二度'], 'la—do 含一个全音一个半音，为小三度。', '音程'],
    ['do—sol', '纯五度', ['纯四度', '大三度', '小六度'], 'do—sol 含三个全音一个半音，为纯五度。', '音程'],
    ['do—do（高八度）', '纯八度', ['纯一度', '纯五度', '大七度'], '相距八个音级、音名相同的两音为纯八度。', '音程'],
    ['do—re', '大二度', ['小二度', '大三度', '小三度'], 'do—re 含一个全音，为大二度。', '音程'],
    ['mi—fa', '小二度', ['大二度', '小三度', '纯一度'], 'mi—fa 只含一个半音，为小二度。', '音程'],
    ['两音先后发声形成的音程称为？', '旋律音程', ['和声音程', '复音程', '单音程'], '先后发声为旋律音程，同时发声为和声音程。', '音程'],
    ['两音同时发声形成的音程称为？', '和声音程', ['旋律音程', '等音程', '复音程'], '和声音程同时发声，音响更为融合。', '音程'],
    ['音程的单位是？', '度', ['拍', '半音', '级'], '音程以"度"为单位计数音级。', '音程']
  ];
  const out = []; let i = 0;
  while (out.length < 30) { for (const x of I) { if (out.length >= 30) break; out.push(x); } i++; if (i > 5) break; }
  out.forEach(function (x, idx) {
    seed('Y4' + idx);
    const o = opts(x[1], x[2]);
    mk({ id: 'Y4_' + idx, t: 'C', q: x[0].indexOf('的') >= 0 || x[0].indexOf('称为') >= 0 || x[0].indexOf('单位是') >= 0 ? x[0] : '音程「' + x[0] + '」是几度？', op: o.op, an: o.an, ex: '正确答案：' + x[1] + '。' + x[3], src: '教材知识点：' + x[4], kp: '音程和弦', lv: 2 });
  });
})();

/* Y5 和弦 25 */
(function () {
  const C = [
    ['由三个音按三度关系叠置而成的和弦称为？', '三和弦', ['七和弦', '音程', '和音'], '三个音按三度叠置即为三和弦。', '和弦与和声'],
    ['大三和弦的音程结构是？', '大三度 + 小三度', ['小三度 + 大三度', '小三度 + 小三度', '大三度 + 大三度'], '大三和弦下方大三度、上方小三度，色彩明亮。', '和弦与和声'],
    ['小三和弦的音程结构是？', '小三度 + 大三度', ['大三度 + 小三度', '小三度 + 小三度', '大三度 + 大三度'], '小三和弦下方小三度、上方大三度，色彩柔和。', '和弦与和声'],
    ['由两个小三度叠置而成的和弦是？', '减三和弦', ['增三和弦', '大三和弦', '小三和弦'], '减三和弦音响紧张，有向内收缩感。', '和弦与和声'],
    ['由两个大三度叠置而成的和弦是？', '增三和弦', ['减三和弦', '大三和弦', '小三和弦'], '增三和弦音响扩张，有强烈紧张感。', '和弦与和声'],
    ['建立在调式主音上的和弦称为？', '主和弦', ['属和弦', '下属和弦', '重属和弦'], '主和弦是调式中最稳定的和弦，乐曲常结束在主和弦上。', '和弦与和声'],
    ['三个或三个以上不同音高的音同时结合称为？', '和弦', ['音程', '音阶', '和声'], '和弦是三个及以上音的同时结合；两个音为音程。', '和弦与和声']
  ];
  const out = []; let i = 0;
  while (out.length < 25) { for (const x of C) { if (out.length >= 25) break; out.push(x); } i++; if (i > 5) break; }
  out.forEach(function (x, idx) {
    seed('Y5' + idx);
    const o = opts(x[1], x[2]);
    mk({ id: 'Y5_' + idx, t: 'C', q: x[0], op: o.op, an: o.an, ex: '正确答案：' + x[1] + '。' + x[3], src: '教材知识点：' + x[4], kp: '音程和弦', lv: 3 });
  });
})();

/* Y6 速度与力度术语 45 */
(function () {
  const T = [
    ['Allegro', '快板，快速活泼', ['柔板，慢速', '中板，中速', '急板，很快'], '速度术语', '速度术语'],
    ['Adagio', '柔板，慢速从容', ['快板，快速', '急板，很快', '行板，稍慢'], '速度术语', '速度术语'],
    ['Andante', '行板，稍慢如行走', ['快板，快速', '广板，很慢', '急板，很快'], '速度术语', '速度术语'],
    ['Moderato', '中板，中速', ['快板，快速', '柔板，慢速', '庄板，极慢'], '速度术语', '速度术语'],
    ['Presto', '急板，很快', ['柔板，慢速', '行板，稍慢', '中板，中速'], '速度术语', '速度术语'],
    ['Largo', '广板，很慢宽广', ['急板，很快', '快板，快速', '中板，中速'], '速度术语', '速度术语'],
    ['Grave', '庄板，极慢沉重', ['急板，很快', '行板，稍慢', '快板，快速'], '速度术语', '速度术语'],
    ['rit.（ritardando）', '渐慢', ['渐快', '恢复原速', '突强'], '速度术语', '速度术语'],
    ['accel.（accelerando）', '渐快', ['渐慢', '恢复原速', '渐强'], '速度术语', '速度术语'],
    ['a tempo', '恢复原来的速度', ['渐慢', '渐快', '渐弱'], '速度术语', '速度术语'],
    ['p（piano）', '弱', ['强', '中弱', '很弱'], '力度术语', '力度术语'],
    ['f（forte）', '强', ['弱', '中强', '很强'], '力度术语', '力度术语'],
    ['mp（mezzo piano）', '中弱', ['中强', '很强', '很弱'], '力度术语', '力度术语'],
    ['mf（mezzo forte）', '中强', ['中弱', '很强', '很弱'], '力度术语', '力度术语'],
    ['pp（pianissimo）', '很弱', ['很强', '中弱', '中强'], '力度术语', '力度术语'],
    ['ff（fortissimo）', '很强', ['很弱', '中强', '中弱'], '力度术语', '力度术语'],
    ['cresc.（crescendo）', '渐强', ['渐弱', '突强', '渐快'], '力度术语', '力度术语'],
    ['dim.（diminuendo）', '渐弱', ['渐强', '突强', '渐慢'], '力度术语', '力度术语'],
    ['sf（sforzando）', '突强，特强', ['渐强', '渐弱', '中强'], '力度术语', '力度术语']
  ];
  const out = []; let i = 0;
  while (out.length < 45) { for (const x of T) { if (out.length >= 45) break; out.push(x); } i++; if (i > 4) break; }
  out.forEach(function (x, idx) {
    seed('Y6' + idx);
    const o = opts(x[1], x[2]);
    mk({
      id: 'Y6_' + idx, t: 'C', q: '音乐术语「' + x[0] + '」的含义是？', op: o.op, an: o.an,
      ex: '正确答案：' + x[1] + '。' + (x[3] === '速度术语' ? '速度表示音乐进行的快慢，' : '力度表示音乐的强弱程度，') + '是塑造音乐形象的重要手段。',
      src: '教材知识点：' + x[4], kp: '速度力度', lv: 2
    });
  });
})();

/* ---------- 知识点标签归一化（看板分析用，统一为 12 类） ---------- */
const KPMAP = {
  '作品常识': '作品常识', '作品听辨': '作品常识', '体裁类别': '体裁类别', '演唱形式': '演唱形式',
  '音乐家': '音乐家', '中外音乐家': '音乐家', '中外作曲家': '音乐家',
  '民歌': '中国民歌', '中国民歌': '中国民歌',
  '乐器音色': '乐器常识', '民族器乐': '乐器常识', '中国民族乐器': '乐器常识',
  '中国民族乐器·吹管': '乐器常识', '中国民族乐器·拉弦': '乐器常识', '中国民族乐器·弹拨': '乐器常识', '中国民族乐器·打击': '乐器常识',
  '西洋管弦乐队·木管': '乐器常识', '西洋管弦乐队·铜管': '乐器常识', '西洋管弦乐队·弦乐与打击': '乐器常识', '西洋管弦乐队常见乐器': '乐器常识',
  '音程和弦': '音程和弦', '音程': '音程和弦', '和弦与和声': '音程和弦',
  '情绪速度': '速度力度', '速度力度': '速度力度', '速度术语': '速度力度', '力度术语': '速度力度', '速度用语': '速度力度', '力度记号': '速度力度',
  '五线谱识读': '乐理基础', '乐理基础': '乐理基础', '常见记号': '乐理基础',
  '节奏节拍': '节奏节拍', '节奏与节拍': '节奏节拍',
  '调式音阶': '调式音阶', '音阶与调式': '调式音阶',
  '京剧常识': '戏曲与歌剧', '歌剧与舞剧': '戏曲与歌剧',
  '曲式与结构': '音乐常识', '音乐体裁': '音乐常识', '西洋音乐体裁': '音乐常识',
  '中国创作手法与影视音乐': '音乐常识', '音乐编创手法': '音乐常识', '人声的分类': '演唱形式',
  '音乐常识·综合': '音乐常识', '综合': '音乐常识'
};
Q.forEach(function (q) {
  q.kp = KPMAP[q.kp] || '音乐常识';
  if (/京剧|戏曲|歌剧|舞剧|曲艺/.test(q.kp)) q.kp = '戏曲与歌剧';
});

/* ---------- 输出 ---------- */
/* 打散顺序（按 id 哈希，稳定） */
Q = Q.sort(function (a, b) {
  const h = s => { let x = 0; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) >>> 0; return x; };
  return (h(a.id) % 9973) - (h(b.id) % 9973);
});

const stat = { L: 0, C: 0, J: 0 };
Q.forEach(q => stat[q.t]++);
console.log('总题数:', Q.length, '| 听辨', stat.L, '单选', stat.C, '判断', stat.J);
const kps = {}; Q.forEach(q => kps[q.kp] = (kps[q.kp] || 0) + 1);
console.log('知识点分布:', Object.entries(kps).sort((a, b) => b[1] - a[1]).map(x => x[0] + '×' + x[1]).join('  '));
const pref = {}; Q.forEach(q => { const p = q.id.replace(/_\d+$/, '').replace(/v\d+$/, ''); pref[p] = (pref[p] || 0) + 1; });
console.log('模板题数:', Object.entries(pref).map(x => x[0] + '=' + x[1]).join(' '));
const ids = Q.map(q => q.id);
console.log('ID 唯一:', new Set(ids).size === ids.length);
const bad = Q.filter(q => !q.op || q.op.length < 2 || q.an < 0 || q.an >= q.op.length || new Set(q.op).size !== q.op.length || !q.ex || !q.src);
console.log('异常题:', bad.length, bad.slice(0, 3).map(x => x.id + ':' + x.q).join(' | '));

function esc(s) { return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, ' '); }
const lines = Q.map(q => {
  let s = "{id:'" + q.id + "',t:'" + q.t + "',q:'" + esc(q.q) + "',op:[" + q.op.map(o => "'" + esc(o) + "'").join(',') + "],an:" + q.an;
  s += ",ex:'" + esc(q.ex) + "',src:'" + esc(q.src) + "',kp:'" + esc(q.kp) + "',bk:'" + q.bk + "',lv:" + (q.lv || 1);
  if (q.au) s += ",au:" + JSON.stringify(q.au);
  return s + '}';
});
const out = '/* ===========================================================\n' +
  '   练习题库（2000 题）—— 由 tools/gen.js 依据教材数据自动生成\n' +
  '   题型：听辨 / 常识单选 / 判断 / 乐理；每题含解析与教材出处\n' +
  '   修改请改 tools/gen.js 后重新生成，勿直接手改本文件\n' +
  '   =========================================================== */\n' +
  'const QBANK = [\n' + lines.join(',\n') + '\n];\n';
fs.writeFileSync(ROOT + '/src/qbank.js', out, 'utf8');
console.log('已写出 src/qbank.js  ' + (out.length / 1024).toFixed(0) + ' KB');
