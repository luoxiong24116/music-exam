#!/usr/bin/env node
/* =============================================================================
   题库生成器 v2 —— 题组化 / 真实音频驱动 / 多角度 / 单元1·2·4重点
   输入: src/books/*.json  src/audio_map.json
   输出: src/qbank.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const B = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), 'utf8'));

const BOOKCN = { '7A': '七上', '7B': '七下', '8A': '八上', '8B': '八下', '9A': '九上' };

/* ---------- 载入 ---------- */
const BOOKS = ['7A', '7B', '8A', '8B', '9A'].map(b => B(`src/books/${b}.json`));
const COMMON = B('src/books/common.json');
const AUDIO_RAW = B('audio/manifest.json').map(a => ({
  b: a.book, bc: a.bookCn, n: a.song, v: a.variant, inst: a.inst,
  out: a.out, dur: a.len, start: a.start
}));

/* ---------- 曲目扁平化 ---------- */
const SONGS = [];
BOOKS.forEach(bk => {
  const focus = {};
  (bk.units || []).forEach(u => { focus[u.u] = !!u.focus; });
  (bk.songs || []).forEach(s => {
    SONGS.push(Object.assign({}, s, { b: bk.book, bc: bk.bookCn, focus: focus[s.u] !== false }));
  });
});
const byBook = {}; SONGS.forEach(s => { (byBook[s.b] = byBook[s.b] || []).push(s); });
const byName = {}; SONGS.forEach(s => { byName[s.n] = s; });

/* ---------- 工具 ---------- */
const norm = s => (s || '').replace(/[《》（）()·、，,。.！!？?：:；;"'“”‘’\s\-—～~]/g, '');
const uniq = a => Array.from(new Set(a.filter(x => x)));
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const q = s => '《' + s + '》';

/* 确定性随机 */
let _s = 20261031;
const rnd = () => { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; };
const pick = a => a[Math.floor(rnd() * a.length) % a.length];
const pickN = (a, n) => {
  const c = a.slice(), o = [];
  while (o.length < n && c.length) o.push(c.splice(Math.floor(rnd() * c.length), 1)[0]);
  return o;
};
const shuffle = a => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[c[i], c[j]] = [c[j], c[i]]; } return c; };

const AUDIO = AUDIO_RAW;

/* 音频索引：曲名 -> 素材列表 */
const AIDX = {};
AUDIO_RAW.forEach(a => { const k = a.b + '|' + norm(a.n); (AIDX[k] = AIDX[k] || []).push(a); });

/* 曲名里的“变体”成分（基本主题/引子/爱情主题/云南民歌…） */
const VARWORDS = ['基本主题', '第一插部主题', '第二插部主题', '第三插部主题', '爱情主题',
  '引子', '尾声', '第一乐段', '音乐主题1', '音乐主题', '云南民歌', '山西民歌'];
function splitSong(n) {
  /* “（片段）/（选段）/（节选）”只是标注，先剥掉再匹配音频，避免误含其他曲目（如 少年 ⊂ 青少年管弦乐队指南） */
  const m = n.match(/[（(]([^（）()]+)[)）]\s*$/);
  if (m && VARWORDS.some(w => m[1].includes(w))) return { core: n.slice(0, m.index).trim(), v: m[1] };
  return { core: n.replace(/[（(](片段|选段|节选|选曲)[)）]\s*$/, '').trim(), v: null };
}
function audiosOf(song) {
  const { core, v } = splitSong(song.n);
  let r = AUDIO_RAW.filter(a => a.b === song.b && norm(a.n) === norm(core));
  if (!r.length) r = AUDIO_RAW.filter(a => a.b === song.b &&
    (norm(a.n).includes(norm(core)) || norm(core).includes(norm(a.n))));
  if (v) {
    /* 曲目本身已指明变体：取对应变体的音频 + 整首音频（整首用于出"曲名"题） */
    const ex = r.filter(a => a.v === v || v.includes(a.v) || (a.v !== '整首' && a.v.includes(v)));
    if (ex.length) return ex.concat(r.filter(a => a.v === '整首').slice(0, 1));
    const whole = r.filter(a => a.v === '整首');
    return whole.length ? whole : [];
  }
  /* 曲目未指明变体：整首优先，其次保留各主题片段（用于出"是哪个部分"题） */
  const whole = r.filter(a => a.v === '整首');
  if (!whole.length) return r.length <= 3 ? r : r.slice(0, 1);
  return whole.concat(r.filter(a => a.v !== '整首').slice(0, 3));
}

let matched = 0; SONGS.forEach(s => { if (audiosOf(s).length) matched++; });
console.log('曲目 %d 首，其中有音频 %d 首，音频素材 %d 条', SONGS.length, matched, AUDIO.length);

/* ---------- 干扰项池 ---------- */
const ALLN = SONGS.map(s => s.n);
const POOL = {
  emo: ['欢快活泼', '深情优美', '威武雄壮', '哀婉忧伤', '高亢嘹亮', '轻松跳跃', '庄重肃穆', '诙谐风趣',
    '抒情如歌', '热烈辉煌', '清新明朗', '豪迈有力', '恬静安详', '激昂奋进'],
  genre: ['民歌', '山歌', '小调', '号子', '进行曲', '协奏曲', '交响诗', '序曲', '舞剧音乐', '歌剧选曲',
    '京剧选段', '民族管弦乐曲', '管弦乐曲', '独奏曲', '室内乐', '影视音乐', '交响曲', '圆舞曲', '组曲', '艺术歌曲'],
  form: ['独唱', '齐唱', '合唱', '领唱加齐唱', '二重唱', '对唱', '独奏', '重奏', '合奏', '协奏',
    '管弦乐合奏', '民族管弦乐合奏', '军乐合奏', '弦乐四重奏', '钢琴三重奏'],
  meter: ['2/4', '3/4', '4/4', '3/8', '6/8', '1/4', '散板'],
  key: ['1=C', '1=D', '1=E', '1=F', '1=G', '1=A', '1=♭B', '1=♭E', '1=♭A', '1=♯F'],
  region: ['陕北', '云南', '四川', '江苏', '江西', '湖南', '山西', '甘肃', '海南黎族', '内蒙古', '新疆', '乌孜别克族', '哈萨克族', '藏族', '维吾尔族', '广西'],
  tempo: ['中速', '稍慢', '稍快', '慢板', '行板', '快板', '进行曲速度', '自由地', '中速稍快', '中速稍慢', '深情地', '欢悦地'],
  instCN: ['二胡', '琵琶', '古筝', '古琴', '唢呐', '笛子', '笙', '扬琴', '京胡', '板胡', '三弦', '梆笛', '曲笛'],
  instWE: ['小提琴', '大提琴', '长笛', '单簧管', '双簧管', '小号', '圆号', '长号', '钢琴', '竖琴', '定音鼓', '短笛', '巴松管'],
  voice: ['男高音', '男中音', '男低音', '女高音', '女中音', '女低音', '童声'],
  craft: ['鱼咬尾', '同头换尾', '换头合尾', '变奏', '模进', '螺蛳结顶', '重复', '对比', '加花'],
};
const composers = uniq(SONGS.map(s => s.composer).concat(COMMON.musicians.map(m => m.n)));
const lyricists = uniq(SONGS.map(s => s.lyric));

function distract(right, pool, n = 3, exclude = []) {
  const r = String(right || '');
  const all = uniq(pool).filter(x => x && String(x) !== r && !exclude.includes(x));
  /* 排除互为子串的近义重复（如"管弦乐"/"管弦乐曲"、"热烈"/"热烈辉煌"） */
  const clean = all.filter(x => { const a = String(x); return !(a.includes(r) || (r.length > 1 && r.includes(a))); });
  return pickN(clean.length >= n ? clean : all, n);
}
function mkq(stem, right, pool, n = 3) {
  const op = shuffle([right].concat(distract(right, pool, n)));
  return { q: stem, op, an: op.indexOf(right) };
}
function srcOf(s) { return `${s.bc} 第${s.u}单元 · ${s.n}`; }

/* =============================================================================
   一、题组 GROUPS（真实音频驱动）
   ========================================================================== */
const GROUPS = [];
let gid = 0;

const THEME_LABEL = { '基本主题': '基本主题', '第一插部主题': '第一插部主题', '第二插部主题': '第二插部主题', '爱情主题': '爱情主题', '引子': '引子', '音乐主题': '音乐主题', '音乐主题1': '音乐主题1', '云南民歌': '云南民歌版', '山西民歌': '山西民歌版' };

function buildGroup(song, au) {
  const qs = [];
  const isTheme = au.v !== '整首';
  const label = THEME_LABEL[au.v] || (au.v !== '整首' ? au.v : '');
  const songName = song.n + (isTheme ? '（' + label + '）' : '');
  const src = srcOf(song);
  const angles = [];

  /* 1 曲名 / 主题辨识 */
  if (isTheme) {
    const core = splitSong(song.n).core;
    const sib = AUDIO_RAW.filter(a => a.b === song.b && norm(a.n) === norm(core) && a.v !== au.v)
      .map(a => THEME_LABEL[a.v] || a.v).filter(x => x && x !== '整首');
    if (sib.length >= 2) {
      const extra = ['尾声', '结尾段', '前奏'].filter(x => x !== label && !sib.includes(x));
      const op = shuffle([label].concat(distract(label, sib.concat(extra), 3)));
      qs.push({ q: `聆听音乐片段，这段是${q(core)}的哪个部分？`, op, an: op.indexOf(label),
        ex: `正确答案：${label}。${song.bg || song.emo || ''}`.slice(0, 160), src, kp: '作品结构' });
      angles.push('结构');
    }
  } else {
    const core = splitSong(song.n).core;              /* 整首音频 -> 用不带变体的曲名作答 */
    const sameU = SONGS.filter(s => s.u === song.u && s.b === song.b && splitSong(s.n).core !== core).map(s => splitSong(s.n).core);
    const pool = sameU.length >= 3 ? sameU : ALLN.map(n => splitSong(n).core).filter(n => n !== core);
    const op = shuffle([core].concat(distract(core, pool, 3)));
    qs.push({ q: '聆听音乐片段，这段音乐的曲名是？', op: op.map(q), an: op.indexOf(core),
      ex: `正确答案：${q(core)}。${(song.emo ? '情绪' + song.emo + '；' : '')}${src}`, src, kp: '听辨·曲名' });
    angles.push('曲名');
  }

  const EMOPOOL = uniq(SONGS.map(s => (s.emo || s.tempo || '').split(/[（(]/)[0].trim())
  .filter(x => x && x.length <= 12)).concat(POOL.emo);

/* 2 情绪 / 速度 */
  const rawEmo = (song.emo || song.tempo || '').trim();
  if (rawEmo) {
    const right = rawEmo.length > 12 ? rawEmo.split(/[、,，]/)[0].trim() : rawEmo;
    const op = shuffle([right].concat(distract(right, EMOPOOL, 3)));
    qs.push({ q: '这段音乐带给我们的音乐情绪（速度）感受是？', op, an: op.indexOf(right),
      ex: `正确答案：${right}。教材标注该曲为“${song.tempo || song.emo}”。`, src, kp: '速度力度' });
    angles.push('情绪');
  }

  /* 3 主奏乐器 / 乐器组 */
  const inst = song.inst || (au.inst || '').split('·')[0];
  if (inst && /二胡|琵琶|古筝|古琴|唢呐|笛|笙|扬琴|京胡|板胡|三弦|小提琴|大提琴|长笛|单簧管|双簧管|小号|圆号|钢琴|编钟/.test(inst)) {
    const cn = POOL.instCN.includes(inst);
    const pool = cn ? POOL.instCN : POOL.instWE;
    const op = shuffle([inst].concat(distract(inst, pool, 3)));
    qs.push({ q: '这段音乐的主奏乐器是？', op, an: op.indexOf(inst),
      ex: `正确答案：${inst}。${src}；${inst}属于${cn ? '中国民族乐器' : '西洋乐器'}。`, src, kp: '乐器音色' });
    angles.push('乐器');
  }

  /* 4 演奏 / 演唱形式 */
  if (song.form) {
    const op = shuffle([song.form].concat(distract(song.form, POOL.form, 3)));
    qs.push({ q: '这段音乐的演唱（演奏）形式是？', op, an: op.indexOf(song.form),
      ex: `正确答案：${song.form}。${src}`, src, kp: '音乐常识' });
    angles.push('形式');
  }

  /* 5 体裁 */
  if (song.genre) {
    const op = shuffle([song.genre].concat(distract(song.genre, POOL.genre, 3)));
    qs.push({ q: '这段音乐的体裁属于？', op, an: op.indexOf(song.genre),
      ex: `正确答案：${song.genre}。${src}`, src, kp: '体裁' });
    angles.push('体裁');
  }

  /* 6 作曲者（可与曲名合成一题两空） */
  if (song.composer && qs.length) {
    const op = shuffle([song.composer].concat(distract(song.composer, composers, 3)));
    qs.push({ q: '这段音乐的曲作者是？', op, an: op.indexOf(song.composer),
      ex: `正确答案：${song.composer}。${song.lyric ? song.lyric + '词，' : ''}${song.composer}曲。`, src, kp: '音乐家' });
    angles.push('作者');
  }

  /* 7 地域 / 民族 */
  if (song.region) {
    const rg = song.region.replace(/民歌|地区|一带/g, '').trim();
    if (rg) {
      const op = shuffle([rg].concat(distract(rg, POOL.region, 3)));
      qs.push({ q: '这段音乐具有哪个地区（民族）的音乐风格？', op: op.map(x => x + '地区'), an: op.indexOf(rg),
        ex: `正确答案：${rg}。${song.region}，${src}`, src, kp: '民歌' });
      angles.push('地域');
    }
  }

  /* 8 人声类别（仅声乐作品） */
  if (song.mode === '唱') {
    const vc = COMMON.voices.find(v => norm(v.song).includes(norm(song.n).slice(0, 3)) || norm(song.n).includes(norm(v.song).slice(0, 3)));
    const right = vc ? vc.t : null;
    if (right) {
      const op = shuffle([right].concat(distract(right, POOL.voice, 3)));
      qs.push({ q: '演唱者的音色属于哪一人声类别？', op, an: op.indexOf(right),
        ex: `正确答案：${right}（${vc.f}）。参考曲目${q(vc.song)}。`, src, kp: '人声分类' });
      angles.push('人声');
    }
  }

  if (qs.length < 2) return null;
  // 一题两空：把「曲名 + 主奏乐器」合并
  if (qs.length >= 2 && (qs[0].kp === '听辨·曲名' || qs[0].kp === '作品结构') && qs.find(x => x.kp === '乐器音色')) {
    const a = qs[0], b = qs.find(x => x.kp === '乐器音色');
    a.dual = { op: b.op, an: b.an };
    a.q = a.q.replace('这段音乐的曲名是？', '这段音乐出自作品____，主奏乐器是____。')
      .replace('这段是' + q(song.n) + '的哪个部分？', '这段是' + q(song.n) + '的____，其主奏乐器是____。');
    qs.splice(qs.indexOf(b), 1);
  }
  return {
    id: 'G' + String(++gid).padStart(4, '0'),
    bk: song.b, bc: song.bc, u: song.u, focus: song.focus,
    kp: uniq(qs.map(x => x.kp)),
    n: song.n, variant: label,
    au: { file: 'audio/' + au.out, song: song.n, variant: label, label: isTheme ? label : '主题片段' },
    qs: qs.slice(0, 4)
  };
}

/* 重点单元多产题组 */
const order = [];
SONGS.forEach(s => {
  const aus = audiosOf(s);
  if (!aus.length) return;
  const times = s.focus ? 2 : 1;
  for (let i = 0; i < times; i++) aus.forEach(a => order.push({ s, a }));
});
order.forEach(({ s, a }) => { const g = buildGroup(s, a); if (g) GROUPS.push(g); });
let gq = GROUPS.reduce((n, g) => n + g.qs.length, 0);
console.log('题组 %d 组 / %d 小题', GROUPS.length, gq);

/* =============================================================================
   二、单题：常识 C / 判断 J / 乐理 Y
   ========================================================================== */
const SOLO = [];
let sid = 0;
const add = o => { o.id = 'Q' + String(++sid).padStart(5, '0'); SOLO.push(o); };
const srct = s => `${s.bc} 第${s.u}单元 · ${s.n}`;

/* 属性问答模板 */
const ATTR = [
  /* 调号不纳入出题范围（老师要求），原 key 模板已移除 */
  { f: 'meter', t: s => `${q(s.n)}的拍号是？`, p: () => POOL.meter, kp: '节奏节拍', ex: s => `教材标注${q(s.n)}为${s.meter}拍。` },
  { f: 'tempo', t: s => `${q(s.n)}的速度（情绪）术语是？`, p: () => POOL.tempo, kp: '速度力度', ex: s => `教材标注${q(s.n)}为“${s.tempo}”。` },
  { f: 'composer', t: s => `${q(s.n)}的曲作者是？`, p: () => composers, kp: '音乐家', ex: s => `${q(s.n)}由${s.lyric ? s.lyric + '作词、' : ''}${s.composer}作曲。` },
  { f: 'lyric', t: s => `${q(s.n)}的词作者是？`, p: () => lyricists, kp: '音乐家', ex: s => `${q(s.n)}由${s.lyric}作词${s.composer ? '、' + s.composer + '作曲' : ''}。` },
  { f: 'genre', t: s => `${q(s.n)}的体裁是？`, p: () => POOL.genre, kp: '体裁', ex: s => `${q(s.n)}属于${s.genre}。` },
  { f: 'form', t: s => `${q(s.n)}的演唱（演奏）形式是？`, p: () => POOL.form, kp: '音乐常识', ex: s => `${q(s.n)}为${s.form}。` },
  { f: 'region', t: s => `${q(s.n)}是哪个地区（民族）的民歌？`, p: () => POOL.region.map(x => x + '地区'), kp: '民歌', ex: s => `${q(s.n)}是${s.region}。` },
  { f: 'inst', t: s => `${q(s.n)}的主奏乐器是？`, p: () => POOL.instCN.concat(POOL.instWE), kp: '乐器音色', ex: s => `${q(s.n)}由${s.inst}演奏。` },
  { f: 'u', t: s => `${q(s.n)}出自教材的哪一个单元主题？`, kp: '教材结构', p: () => [], ex: s => `${q(s.n)}位于${s.bc}第${s.u}单元。` },
  { f: 'b', t: s => `${q(s.n)}出自哪一册教材？`, kp: '教材结构', p: () => Object.values(BOOKCN), ex: s => `${q(s.n)}出自${s.bc}。` },
];

function attrQuestions(s) {
  ATTR.forEach(A => {
    const v = s[A.f];
    if (!v) return;
    if (A.f === 'u') {
      const bk = BOOKS.find(b => b.book === s.b);
      const nums = bk.units.map(u => u.u);
      const right = '第' + s.u + '单元';
      const op = shuffle([right].concat(distract(right, nums.map(n => '第' + n + '单元'), 3)));
      if (op.length < 3) return;
      add({ t: 'C', q: `${q(s.n)}出自${s.bc}的哪一个单元？`, op, an: op.indexOf(right),
        ex: `${q(s.n)}位于${s.bc}${right}“${(bk.units.find(u => u.u === s.u) || {}).title || ''}”。`,
        src: srct(s), kp: '教材结构', bk: s.b, u: s.u, focus: s.focus });
      return;
    }
    const right = A.f === 'region' ? v.replace(/民歌|一带/g, '').trim() + '地区' : v;
    const pool = A.p();
    if (!pool.length) return;
    const op = shuffle([right].concat(distract(right, pool, 3)));
    add({ t: 'C', q: A.t(s), op, an: op.indexOf(right), ex: A.ex(s), src: srct(s), kp: A.kp, bk: s.b, u: s.u, focus: s.focus });
  });
}

/* 反向题：由作者/体裁/乐器 找曲目 */
function reverseQuestions() {
  const byComp = {}; SONGS.forEach(s => { if (s.composer) (byComp[s.composer] = byComp[s.composer] || []).push(s.n); });
  Object.keys(byComp).forEach(c => {
    if (byComp[c].length !== 1) return;
    const s = SONGS.find(x => x.composer === c);
    const op = shuffle([s.n].concat(distract(s.n, ALLN, 3)));
    add({ t: 'C', q: `下列哪首作品是${c}创作的？`, op: op.map(q), an: op.indexOf(s.n), ex: `${q(s.n)}由${c}作曲。`, src: srct(s), kp: '音乐家', bk: s.b, u: s.u, focus: s.focus });
  });
  const byGenre = {}; SONGS.forEach(s => { if (s.genre) (byGenre[s.genre] = byGenre[s.genre] || []).push(s); });
  Object.keys(byGenre).forEach(g => {
    const list = byGenre[g];
    if (list.length > 3) return;
    const s = list[0];
    const op = shuffle([s.n].concat(distract(s.n, ALLN.filter(n => !list.some(x => x.n === n)), 3)));
    add({ t: 'C', q: `下列作品中，属于${g}的是？`, op: op.map(q), an: op.indexOf(s.n), ex: `${q(s.n)}属于${g}。`, src: srct(s), kp: '体裁', bk: s.b, u: s.u, focus: s.focus });
  });
  const byInst = {}; SONGS.forEach(s => { if (s.inst) (byInst[s.inst] = byInst[s.inst] || []).push(s); });
  Object.keys(byInst).forEach(i => {
    const list = byInst[i]; if (list.length > 2) return;
    const s = list[0];
    const op = shuffle([s.n].concat(distract(s.n, ALLN.filter(n => !list.some(x => x.n === n)), 3)));
    add({ t: 'C', q: `下列作品中由${i}主奏的是？`, op: op.map(q), an: op.indexOf(s.n), ex: `${q(s.n)}由${i}演奏。`, src: srct(s), kp: '乐器音色', bk: s.b, u: s.u, focus: s.focus });
  });
}

/* 判断题 */
function judgeQuestions() {
  const cand = SONGS.filter(s => s.genre || s.composer || s.region || s.inst || s.form);
  cand.forEach(s => {
    const facts = [
      s.genre && [`${q(s.n)}是一首${s.genre}。`, `${q(s.n)}属于${s.genre}这一体裁。`],
      s.composer && [`${q(s.n)}的曲作者是${s.composer}。`, `《${s.n}》由${s.composer}作曲。`],
      s.region && [`${q(s.n)}是${s.region}。`, `${q(s.n)}具有${s.region.replace(/民歌/, '')}的音乐风格。`],
      s.inst && [`${q(s.n)}由${s.inst}主奏。`, `${q(s.n)}是一首${s.inst}作品。`],
    ].filter(Boolean);
    if (!facts.length) return;
    const [t] = pick(facts);
    add({ t: 'J', q: `判断下列说法是否正确：${t}`, op: ['正确', '错误'], an: 0,
      ex: `正确答案：正确。${srct(s)}`, src: srct(s), kp: '音乐常识', bk: s.b, u: s.u, focus: s.focus });
    /* 张冠李戴：换一个错误属性值 */
    const wrongs = [];
    if (s.genre) { const o = distract(s.genre, POOL.genre, 1)[0]; if (o) wrongs.push(`${q(s.n)}是一首${o}。`); }
    if (s.composer) { const o = distract(s.composer, composers, 1)[0]; if (o) wrongs.push(`${q(s.n)}的曲作者是${o}。`); }
    if (s.region) { const o = distract(s.region.replace(/民歌|一带/g, '').trim(), POOL.region, 1)[0]; if (o) wrongs.push(`${q(s.n)}是${o}民歌。`); }
    if (s.inst) { const o = distract(s.inst, POOL.instCN.concat(POOL.instWE), 1)[0]; if (o) wrongs.push(`${q(s.n)}由${o}主奏。`); }
    const w = pick(wrongs);
    if (w) add({ t: 'J', q: `判断下列说法是否正确：${w}`, op: ['正确', '错误'], an: 1,
      ex: `正确答案：错误。该说法张冠李戴，${srct(s)}的正确信息见教材。`, src: srct(s), kp: '音乐常识', bk: s.b, u: s.u, focus: s.focus });
    /* 单元归属判断 */
    const bk = BOOKS.find(b => b.book === s.b);
    const ut = (bk.units.find(u => u.u === s.u) || {}).title;
    if (ut) {
      add({ t: 'J', q: `判断下列说法是否正确：${q(s.n)}出自${s.bc}“${ut}”单元。`, op: ['正确', '错误'], an: 0,
        ex: `正确答案：正确。${srct(s)}，单元主题为“${ut}”。`, src: srct(s), kp: '教材结构', bk: s.b, u: s.u, focus: s.focus });
      const otherU = bk.units.filter(u => u.u !== s.u);
      if (otherU.length) {
        const ou = pick(otherU);
        add({ t: 'J', q: `判断下列说法是否正确：${q(s.n)}出自${s.bc}“${ou.title}”单元。`, op: ['正确', '错误'], an: 1,
          ex: `正确答案：错误。${q(s.n)}实际出自${s.bc}第${s.u}单元“${ut}”。`, src: srct(s), kp: '教材结构', bk: s.b, u: s.u, focus: s.focus });
      }
    }
  });
}

/* 乐理 / 资料专属题 */
function theoryQuestions() {
  (COMMON.theory || []).forEach(g => {
    /* 预先剔除含“音程/和弦”的条目（含干扰项，避免专业化考点出现） */
    const items = g.items.filter(it => it.v && it.v.length >= 3 && !/音程|和弦/.test(it.k + it.v));
    items.forEach(it => {
    /* 正问：释义 -> 名称（释义里若直接出现名称，会泄露答案，跳过） */
    if (!new RegExp(it.k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(it.v)) {
    const names = items.map(x => x.k).filter(x => x !== it.k);
    if (names.length >= 3) {
      const op = shuffle([it.k].concat(pickN(names, 3)));
      add({ t: 'Y', q: `${it.v}`, op, an: op.indexOf(it.k), ex: `正确答案：${it.k}。${it.v}`, src: '复习纲要 · ' + g.g, kp: '基本乐理', bk: '', u: 0, focus: true });
    }
    /* 反问：名称 -> 释义（选项限 34 字，避免长句干扰项） */
    const vals = items.map(x => x.v).filter(x => x !== it.v && x.length <= 34);
    if (vals.length >= 3) {
      const op = shuffle([it.v.slice(0, 34)].concat(pickN(vals, 3)));
      add({ t: 'Y', q: `下列关于“${it.k}”的表述，正确的是？`, op, an: op.indexOf(it.v.slice(0, 34)),
        ex: `正确答案：${it.v}`, src: '复习纲要 · ' + g.g, kp: '基本乐理', bk: '', u: 0, focus: true });
    }
    }
  });
  });

  /* 人声分类 */
  (COMMON.voices || []).forEach(v => {
    const others = COMMON.voices.filter(x => x.t !== v.t);
    const op1 = shuffle([v.t].concat(pickN(others.map(x => x.t), 3)));
    add({ t: 'Y', q: `音色特点为“${v.f}”的人声类别是？`, op: op1, an: op1.indexOf(v.t),
      ex: `正确答案：${v.t}（${v.f}），参考曲目${q(v.song)}。`, src: '复习纲要 · 人声的分类', kp: '人声分类', bk: '', u: 0, focus: true });
    const op2 = shuffle([v.song].concat(pickN(others.map(x => x.song).concat(ALLN), 3)));
    add({ t: 'Y', q: `下列曲目中，适合表现${v.t}音色特点的是？`, op: op2.map(q), an: op2.indexOf(v.song),
      ex: `正确答案：${q(v.song)}。${v.t}音色${v.f}。`, src: '复习纲要 · 人声的分类', kp: '人声分类', bk: '', u: 0, focus: true });
  });

  /* 乐器分类 */
  const INS = COMMON.instruments || {};
  Object.keys(INS).forEach(cat => INS[cat].forEach(grp => {
    grp.list.forEach(nm => {
      const allGroups = INS[cat].map(g => g.g);
      const op = shuffle([grp.g].concat(distract(grp.g, allGroups, 3)));
      add({ t: 'Y', q: `${nm}属于哪一类${cat === '中国乐器' ? '中国' : '西洋'}乐器？`, op, an: op.indexOf(grp.g),
        ex: `正确答案：${grp.g}。${nm}属于${cat}中的${grp.g}。`, src: '复习纲要 · 乐器分类', kp: '乐器音色', bk: '', u: 0, focus: true });
    });
    /* 反向：由乐器组找乐器 */
    const others = INS[cat].filter(g => g.g !== grp.g);
    grp.list.forEach(nm => {
      const pool = others.reduce((a, g) => a.concat(g.list), []);
      const op = shuffle([nm].concat(distract(nm, pool, 3)));
      add({ t: 'Y', q: `下列乐器中，属于${grp.g}的是？`, op, an: op.indexOf(nm),
        ex: `正确答案：${nm}。${nm}属于${cat}中的${grp.g}。`,
        src: '复习纲要 · 乐器分类', kp: '乐器音色', bk: '', u: 0, focus: true });
    });
  }));

  /* 室内乐 */
  (COMMON.chamber || []).forEach(c => {
    if (!c.v || c.v.length < 4) return;
    const others = COMMON.chamber.filter(x => x.k !== c.k && x.v.length < 40).map(x => x.v);
    if (others.length < 3) return;
    const op = shuffle([c.v].concat(pickN(others, 3)));
    add({ t: 'Y', q: `关于“${c.k}”，下列表述正确的是？`, op, an: op.indexOf(c.v), ex: `正确答案：${c.v}`, src: '复习纲要 · 室内乐', kp: '音乐常识', bk: '', u: 0, focus: true });
  });

  /* 音乐家 */
  (COMMON.musicians || []).forEach(m => {
    const others = COMMON.musicians.filter(x => x.n !== m.n);
    if (others.length < 3) return;
    if (m.nat) {
      const op = shuffle([m.nat].concat(pickN(uniq(others.map(x => x.nat).filter(Boolean)), 3)));
      add({ t: 'Y', q: `作曲家${m.n}的国籍是？`, op, an: op.indexOf(m.nat),
        ex: `正确答案：${m.nat}。${m.n}（${m.life}），${m.id}。`, src: '复习纲要 · 音乐家', kp: '音乐家', bk: '', u: 0, focus: true });
    }
    if (m.works && m.works.length) {
      const allW = uniq(COMMON.musicians.reduce((a, x) => a.concat(x.works || []), []));
      const right = m.works[0];
      const op = shuffle([right].concat(distract(right, allW, 3)));
      add({ t: 'Y', q: `下列哪部作品是${m.n}的代表作？`, op, an: op.indexOf(right),
        ex: `正确答案：${right}。${m.n}（${m.life}），${m.id}。`, src: '复习纲要 · 音乐家', kp: '音乐家', bk: '', u: 0, focus: true });
    }
  });
}

/* 教材知识点题 */
function knowledgeQuestions() {
  BOOKS.forEach(bk => (bk.knowledge || []).forEach(g => g.items.forEach(it => {
    if (!it.v || it.v.length < 5 || it.v.length > 40) return;
    if (/音程/.test(it.k + it.v)) return;
    const vals = g.items.map(x => x.v).filter(x => x !== it.v && x.length >= 5 && x.length <= 40);
    if (vals.length < 3) return;
    const op = shuffle([it.v].concat(pickN(vals, 3)));
    add({ t: 'Y', q: `下列关于“${it.k}”的表述，正确的是？`, op, an: op.indexOf(it.v),
      ex: `正确答案：${it.v}`, src: `${bk.bookCn} · ${g.g}`, kp: '音乐知识', bk: bk.book, u: 0, focus: true });
  })));
}

/* ---------- 生成 ---------- */
const focusSongs = SONGS.filter(s => s.focus);
const restSongs = SONGS.filter(s => !s.focus);
const wseq = [];
for (let i = 0; i < 4; i++) wseq.push(...focusSongs);
wseq.push(...restSongs);
const seenAttr = new Set();
wseq.forEach(s => { const k = s.b + s.n; if (seenAttr.has(k)) return; seenAttr.add(k); attrQuestions(s); });
reverseQuestions();
judgeQuestions();
theoryQuestions();
knowledgeQuestions();

console.log('单题 %d 道（常识 %d / 判断 %d / 乐理 %d）', SOLO.length,
  SOLO.filter(x => x.t === 'C').length, SOLO.filter(x => x.t === 'J').length, SOLO.filter(x => x.t === 'Y').length);
console.log('小题总计 %d', gq + SOLO.length);

/* =============================================================================
   输出
   ========================================================================== */
const out = '/* 自动生成，请勿手改：node tools/gen2.js */\n'
  + 'var GROUPS = ' + JSON.stringify(GROUPS) + ';\n'
  + 'var QBANK = ' + JSON.stringify(SOLO) + ';\n';
fs.writeFileSync(path.join(ROOT, 'src/qbank.js'), out, 'utf8');
console.log('写入 src/qbank.js  %.1f KB', Buffer.byteLength(out, 'utf8') / 1024);
