#!/usr/bin/env node
/* =============================================================================
   tools/genpapers.js —— 由题组库 + 单题库组装 10 套「真题结构」模考卷（三期）
   结构：一套卷 = 8 段音频（passage），每段 2–5 道小题，共 25 小题，每题 2 分
   难度坡度：每套 基础≈50% / 中等≈35% / 较难≈15%
   特色：图片题、识谱题、文化意蕴题按曲目注入对应音频题组（对齐长沙真题形式）
   输入: src/qbank.js (GROUPS/QBANK)  src/scoreq.js (SCOREQ)  audio/manifest.json
   输出: src/papers2.js (var PAPERS2)
   运行: node tools/gen2.js && node tools/gen3.js && node tools/genpapers.js
   ========================================================================== */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');

const { GROUPS, QBANK } = new Function(
  fs.readFileSync(path.join(ROOT, 'src/qbank.js'), 'utf8') + ';return {GROUPS,QBANK};'
)();
const { SCOREQ } = new Function(
  fs.readFileSync(path.join(ROOT, 'src/scoreq.js'), 'utf8') + ';return {SCOREQ};'
)();

let _s = 20261031;
const rnd = () => { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; };
const shuffle = a => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1));[c[i], c[j]] = [c[j], c[i]]; } return c; };

const GPOOL = GROUPS.filter(g => fs.existsSync(path.join(ROOT, g.au.file)) && g.qs.length >= 2);
const BOOKS = ['7A', '7B', '8A', '8B', '9A'];
const CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];

/* 单题索引：按"曲名"挂到题组（src 末尾即曲名） */
function songKeyOf(q) {
  const m = (q.src || '').match(/·\s*(.+)$/);
  return m ? m[1].replace(/（.*?）/g, '') : '';
}
const SPECIAL = QBANK.filter(x => (x.lv || 1) >= 2 && x.t !== 'J');
const specialBySong = {};
SPECIAL.forEach(x => {
  const k = songKeyOf(x); if (!k) return;
  (specialBySong[x.bk + '|' + k] = specialBySong[x.bk + '|' + k] || []).push(x);
});
const SQ = SCOREQ.slice();

const Q_EARLY = { '7A': 2, '7B': 2, '8B': 2, '8A': 1, '9A': 1 };
const Q_MID = { '7A': 2, '7B': 1, '8A': 2, '8B': 2, '9A': 1 };
const Q_LATE = { '7A': 1, '7B': 1, '8A': 2, '8B': 2, '9A': 2 };
const quotaOf = i => (i < 3 ? Q_EARLY : i < 7 ? Q_MID : Q_LATE);

const usedG = new Set();
function pickForBook(bk, n) {
  const cand = GPOOL.filter(g => g.bk === bk && !usedG.has(g.id));
  const scored = cand.map(g => ({ g, s: (g.focus ? 100 : 0) + rnd() * 8 })).sort((a, b) => b.s - a.s);
  return scored.slice(0, n).map(x => x.g);
}

/* 从题组中挑小题：基础为主，控制数量 */
function takeQs(g, n) {
  const qs = g.qs.slice();
  const basic = qs.filter(x => (x.lv || 1) === 1);
  const mid = qs.filter(x => (x.lv || 1) === 2);
  const out = [];
  /* 优先保证曲名题在 */
  const name = qs.find(x => x.kp === '听辨·曲名' || /曲名/.test(x.q));
  if (name && n > 0) { out.push(name); n--; }
  const rest = shuffle(basic.filter(x => !out.includes(x)));
  while (n > 0 && rest.length) { out.push(rest.shift()); n--; }
  const rest2 = shuffle(mid.filter(x => !out.includes(x)));
  while (n > 0 && rest2.length) { out.push(rest2.shift()); n--; }
  const rest3 = shuffle(qs.filter(x => !out.includes(x)));
  while (n > 0 && rest3.length) { out.push(rest3.shift()); n--; }
  return out;
}

const papers = [];
const usedSpecial = new Set();
let sqIdx = 0;
for (let i = 0; i < 10; i++) {
  const quota = quotaOf(i);
  let picks = [];
  BOOKS.forEach(b => { picks = picks.concat(pickForBook(b, quota[b] || 0)); });
  if (picks.length < 8) picks = picks.concat(shuffle(GPOOL.filter(g => !usedG.has(g.id) && !picks.includes(g))).slice(0, 8 - picks.length));
  /* 重点单元>=6 */
  let guard = 0;
  while (picks.filter(g => g.focus).length < 6 && guard++ < 50) {
    const idx = picks.findIndex(g => !g.focus);
    if (idx < 0) break;
    const alt = shuffle(GPOOL.filter(g => g.focus && !usedG.has(g.id) && !picks.includes(g)))[0];
    if (!alt) break;
    picks[idx] = alt;
  }
  picks.forEach(g => usedG.add(g.id));

  /* 每段基础小题 2 道 -> 16；剩余 9 道注入特色题 */
  const passages = picks.map(g => ({ gid: g.id, au: g.au, bk: g.bk, song: g.n.replace(/（.*?）/g, ''), qs: takeQs(g, 2) }));
  let total = passages.reduce((a, p) => a + p.qs.length, 0);

  /* 1) 特色题（中等/较难）：图片题每卷 1 道；较难题允许跨卷复用；中等题优先匹配本卷曲目 */
  const songSet = new Set(picks.map(g => g.bk + '|' + g.n.replace(/（.*?）/g, '')));
  const chosen = [];
  /* 图片题：每卷一道（无需曲目匹配，可挂任意段落）；8 道用完后允许复用 */
  let imgCand = SPECIAL.filter(x => x.imgs && !usedSpecial.has(x.id));
  if (!imgCand.length) imgCand = shuffle(SPECIAL.filter(x => x.imgs));
  if (imgCand.length) { const x = imgCand[0]; chosen.push(x); usedSpecial.add(x.id); }
  /* 较难题：允许跨卷复用，但同卷不重复 */
  const hardAll = SPECIAL.filter(x => (x.lv || 1) >= 3);
  shuffle(hardAll.filter(x => !chosen.includes(x))).slice(0, 3).forEach(x => chosen.push(x));
  /* 中等题：先曲目匹配（不重复消耗），后全局兜底（允许复用） */
  const matched = [];
  songSet.forEach(k => {
    (specialBySong[k] || []).forEach(x => {
      if (!usedSpecial.has(x.id) && (x.lv || 1) === 2) matched.push(x);
    });
  });
  shuffle(matched).slice(0, 4).forEach(x => { chosen.push(x); usedSpecial.add(x.id); });
  /* 识谱题：每卷 1–2 道（中等为主） */
  let sqTake = 0;
  while (chosen.length < 9 && sqIdx < SQ.length && sqTake < 2) {
    const x = SQ[sqIdx++];
    if (chosen.some(c => c.q === x.q)) continue;
    chosen.push(x); sqTake++;
  }
  /* 全局中等兜底（用完后允许跨卷复用，但同卷不重复） */
  if (chosen.length < 9) {
    let more = shuffle(SPECIAL.filter(x => (x.lv || 1) === 2 && !usedSpecial.has(x.id) && !chosen.includes(x)));
    if (more.length < 3) more = more.concat(shuffle(SPECIAL.filter(x => (x.lv || 1) === 2 && !chosen.includes(x))));
    while (chosen.length < 9 && more.length) { const x = more.shift(); chosen.push(x); usedSpecial.add(x.id); }
  }

  /* 把特色题注入 passage：曲名匹配的挂本段，其余轮转 */
  const rest = [];
  chosen.forEach(x => {
    const k = x.bk + '|' + songKeyOf(x);
    const p = songSet.has(k) ? passages.find(pp => pp.bk + '|' + pp.song === k) : null;
    const qq = { q: x.q, op: x.op, an: x.an, ex: x.ex, src: x.src, kp: x.kp, lv: x.lv || 2 };
    if (x.dual) qq.dual = x.dual;
    if (x.imgs) qq.imgs = x.imgs;
    if (x.score) qq.score = x.score;
    if (x.score2) qq.score2 = x.score2;
    if (p && p.qs.length < 5) p.qs.push(qq); else rest.push(qq);
  });
  let pi = 0;
  rest.forEach(qq => {
    for (let k = 0; k < 8; k++) {
      const p = passages[(pi + k) % 8];
      if (p.qs.length < 5) { p.qs.push(qq); pi = (pi + k + 1) % 8; return; }
    }
  });

  /* 不足 25 道的从题组补小题，超出则裁剪 */
  total = passages.reduce((a, p) => a + p.qs.length, 0);
  for (const p of passages) {
    const g = GPOOL.find(x => x.id === p.gid);
    while (total < 25 && p.qs.length < 5) {
      const extra = g.qs.find(x => !p.qs.some(y => y.q === x.q));
      if (!extra) break;
      p.qs.push(extra); total++;
    }
  }
  while (total > 25) {
    const p = passages.slice().sort((a, b) => b.qs.length - a.qs.length)[0];
    if (p.qs.length <= 2) break;
    /* 优先裁基础题 */
    const idx = p.qs.map((x, i) => [x, i]).filter(([x]) => (x.lv || 1) === 1).map(([, i]) => i).pop();
    p.qs.splice(idx === undefined ? p.qs.length - 1 : idx, 1); total--;
  }

  /* 统计难度 */
  const lv = { 1: 0, 2: 0, 3: 0 };
  passages.forEach(p => p.qs.forEach(x => lv[x.lv || 1]++));
  papers.push({
    id: 'M' + (i + 1),
    title: '音乐学业水平考试模拟卷（' + CN[i] + '）',
    desc: '按长沙市音乐学业水平考试题型结构组卷：8 段音频，25 小题，每小题 2 分，满分 50 分',
    totalScore: 50, limitMin: 25, passages
  });
  console.log('%s 小题%d  基础%d/中等%d/较难%d  重点题组%d/8  含图%d 含谱%d',
    'M' + (i + 1), total, lv[1], lv[2], lv[3],
    picks.filter(g => g.focus).length,
    passages.reduce((a, p) => a + p.qs.filter(x => x.imgs).length, 0),
    passages.reduce((a, p) => a + p.qs.filter(x => x.score).length, 0));
}

const out = '/* 自动生成，请勿手改：node tools/genpapers.js */\n'
  + '/* 真题结构：8 段音频，全卷 25 小题，每小题 2 分，满分 50 分；难度坡度 基础50/中等35/较难15 */\n'
  + 'var PAPERS2 = ' + JSON.stringify(papers, null, 1) + ';\n';
fs.writeFileSync(path.join(ROOT, 'src/papers2.js'), out, 'utf8');
console.log('写出 src/papers2.js %.0f KB', Buffer.byteLength(out, 'utf8') / 1024);
