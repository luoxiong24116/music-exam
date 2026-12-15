#!/usr/bin/env node
/* 期中考试卷选题：6 段音频 × 共 15 小题，每册≥1 段、侧重重点单元、难度约 基7/中6/难2，单选+判断
   输出 /tmp/midterm.json 供音频合成与 Word 生成使用 */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const { GROUPS, QBANK } = new Function(fs.readFileSync(path.join(ROOT, 'src/qbank.js'), 'utf8') + ';return {GROUPS,QBANK};')();

const norm = s => (s || '').replace(/[《》（）()·、，,。.！!？?：:；;"'“”‘’\s\-—～~]/g, '');
const songKey = g => norm(g.n.replace(/[（(].*$/, ''));

/* 候选：组内小题 + 同册同曲题库小题（判断题 / 中等·较难题） */
function candidates(g) {
  const key = norm(g.n);
  const fromG = g.qs.map(x => ({ ...x, from: 'group' }));
  const fromQ = QBANK.filter(x => {
    if (x.bk !== g.bk) return false;
    const tail = norm(String(x.src || '').split('·').pop());
    if (tail !== key && !tail.startsWith(key)) return false;
    return x.t === 'J' || (x.lv || 1) >= 2;
  }).map(x => ({ ...x, from: 'bank' }));
  return fromG.concat(fromQ);
}

/* 每段：gid + 显式选题规则（关键词依次匹配，命中即取） */
const PLAN = [
  { gid: 'G0015', picks: [                       /* 7A 黄河船夫曲 3 题 */
    { kw: '曲名是' }, { kw: '哪个地区' }, { kw: '劳动歌曲' }] },
  { gid: 'G0042', picks: [                       /* 7B 十送红军 3 题 */
    { kw: '曲名是' }, { kw: '革命民歌' }, { kw: '朱正本' }] },
  { gid: 'G0100', picks: [                       /* 8A 十面埋伏 3 题 */
    { kw: '出自作品' }, { kw: '是一首小调' }, { kw: '多少个小段落' }] },
  { gid: 'G0116', picks: [                       /* 8A 命运 2 题 */
    { kw: '曲名是' }, { kw: '怎样的信念' }] },
  { gid: 'G0140', picks: [                       /* 8B 春江花月夜 2 题 */
    { kw: '出自作品' }, { kw: '由大提琴主奏' }] },
  { gid: 'G0188', picks: [                       /* 9A 梁祝 2 题 */
    { kw: '出自作品' }, { kw: '哪三部分组成' }] },
];

const passages = [];
PLAN.forEach(p => {
  const g = GROUPS.find(x => x.id === p.gid);
  if (!g) throw new Error('未找到题组 ' + p.gid);
  const pool = candidates(g);
  const used = new Set();
  const qs = [];
  p.picks.forEach(r => {
    const x = pool.find(c => !used.has(c.q) && c.q.includes(r.kw));
    if (!x) console.log('!! 未命中', p.gid, g.n, r.kw);
    else { used.add(x.q); qs.push(x); }
  });
  passages.push({
    gid: g.id, book: g.bc, unit: g.u, song: g.n, variant: g.variant || '',
    audio: g.au.file, qs
  });
});

let no = 0;
const lvC = { 1: 0, 2: 0, 3: 0 }, tC = {};
passages.forEach(p => p.qs.forEach(q => {
  q.no = ++no;
  lvC[q.lv || 1]++;
  const t = q.t === 'J' ? '判断' : (q.dual ? '两空' : '单选');
  tC[t] = (tC[t] || 0) + 1;
}));
console.log('共 %d 题；难度 基础%d/中等%d/较难%d；题型 %s', no, lvC[1], lvC[2], lvC[3],
  Object.keys(tC).map(k => tC[k] + k).join(' / '));
passages.forEach((p, i) => {
  const a = p.qs[0].no, b = p.qs[p.qs.length - 1].no;
  p.range = `第${a}~${b}题`;
  p.intro = `聆听下面一段音频，完成第${a}至第${b}题。`;
  console.log('\n第%d段 %s《%s》（%s）', i + 1, p.book, p.song, p.range);
  p.qs.forEach(q => console.log('  %d. [%s|lv%s|%s] %s -> %s',
    q.no, q.t === 'J' ? '判断' : (q.dual ? '两空' : '单选'), q.lv || 1, q.kp, q.q, (q.op || [])[q.an]));
});
if (no !== 15) { console.log('!! 题数不等于 15'); process.exit(1); }
fs.writeFileSync('/tmp/midterm.json', JSON.stringify({ passages }, null, 1), 'utf8');
console.log('\n写出 /tmp/midterm.json');
