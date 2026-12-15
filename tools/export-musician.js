/* 抽取「音乐家」类题目，输出 JSON 供 PDF 生成脚本使用
 *
 * 口径与「学生端 · 自由练习 → 勾选知识点：音乐家」完全一致：
 *   - 文字题：QBANK 中 kp === "音乐家" 的题（235 道）
 *   - 聆听题：GROUP kp 含「音乐家」的题组被整组带入（26 组 / 95 道小题）
 * 总计 330 道，即自由练习实际抽到的题量。
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const src = fs.readFileSync(path.join(ROOT, 'js/qbank.js'), 'utf8');

function grab(name) {
  const m = src.match(new RegExp('var ' + name + '\\s*=\\s*(\\[[\\s\\S]*?\\]);'));
  if (!m) throw new Error(name + ' 未找到');
  return eval(m[1]);
}
const QBANK = grab('QBANK');
const GROUPS = grab('GROUPS');
const uniq = a => { const o = {}, r = []; a.forEach(x => { if (x && !o[x]) { o[x] = 1; r.push(x); } }); return r; };
const clean = s => (s || '').replace(/\s+/g, ' ').trim();

/* ---------- 一、文字题 ---------- */
const mus = QBANK.filter(q => q.kp === '音乐家');

function bucketOf(t) {
  if (/词作者是/.test(t)) return 'lyricist';
  if (/曲作者是/.test(t)) return 'composer';
  if (/代表作/.test(t)) return 'works';
  if (/国籍/.test(t)) return 'nationality';
  return 'general';
}
const BUCKETS = [
  { key: 'composer',    title: '曲作者辨识', desc: '依据作品判断其作曲者' },
  { key: 'lyricist',    title: '词作者辨识', desc: '依据作品判断其作词者' },
  { key: 'works',       title: '代表作品',   desc: '由音乐家判断其代表作品' },
  { key: 'nationality', title: '国籍与身份', desc: '音乐家的国别归属' },
  { key: 'general',     title: '音乐家综合', desc: '生平、称号、作品背景等综合判断' },
];
const buckets = BUCKETS.map(b => ({ ...b, items: [] }));
mus.forEach(q => {
  buckets.find(x => x.key === bucketOf(q.q)).items.push({
    q: clean(q.q), op: q.op.map(clean), an: q.an,
    ex: clean(q.ex), src: clean(q.src), bk: q.bk || '', lv: q.lv || 1, id: q.id || '',
  });
});
let n = 0;
const ordered = buckets.filter(b => b.items.length);
ordered.forEach(b => b.items.forEach(it => { it.no = ++n; }));

/* ---------- 二、聆听题组 ----------
 * 题库已按需求清除「曲作者 / 词作者 / 国籍」三类题（见 tools/purge-musician.js），
 * 聆听题组（GROUPS）保留在题库中供学生端练习，但不再编入本册。
 */
const WITH_APPENDIX = false;
const raw = [];
GROUPS.forEach(g => {
  const kp = uniq((g.kp || []).concat((g.qs || []).map(q => q.kp).filter(Boolean)));
  if (kp.indexOf('音乐家') < 0) return;
  raw.push({
    bk: g.bk || '',
    unit: clean(g.bc || '') + (g.u ? ' 第' + g.u + '单元' : ''),
    audio: (g.au && g.au.file) || '',
    song: clean(g.n || ''),
    items: (g.qs || []).map(q => ({
      q: clean(q.q), op: q.op.map(clean), an: q.an,
      ex: clean(q.ex), src: clean(q.src), kp: q.kp || '', lv: q.lv || 1,
    })),
  });
});
const seen = new Set();
const deduped = raw.filter(g => {
  const key = g.song + '|' + g.audio + '|' + g.items.map(i => i.q).join('#');
  if (seen.has(key)) return false;
  seen.add(key);
  return true;
});
const droppedGroups = raw.length - deduped.length;
const droppedQs = raw.reduce((s, g) => s + g.items.length, 0)
               - deduped.reduce((s, g) => s + g.items.length, 0);

const appendix = WITH_APPENDIX ? deduped.map((g, i) => {
  const items = g.items.map(it => ({ ...it, no: ++n }));
  return {
    code: 'A-' + String(i + 1).padStart(2, '0'),
    unit: g.unit, bk: g.bk, audio: g.audio, song: g.song, items,
  };
}) : [];

/* 统计：涉及的音乐家（从「关于X的描述」「X的代表作」中提取人名去重） */
const creators = new Set();
mus.forEach(q => {
  let m = q.q.match(/关于(.+?)的描述/);
  if (m) creators.add(m[1]);
  m = q.q.match(/是(.+?)的代表作/);
  if (m) creators.add(m[1]);
});
const gradeMap = { '7A': '七年级上', '7B': '七年级下', '8A': '八年级上', '8B': '八年级下', '9A': '九年级上', '9B': '九年级下' };
const grades = {};
mus.forEach(q => { const g = gradeMap[q.bk] || '复习纲要'; grades[g] = (grades[g] || 0) + 1; });
const appQ = appendix.reduce((s, a) => s + a.items.length, 0);

const out = {
  generatedAt: new Date().toISOString().slice(0, 10),
  total: n,
  mainCount: mus.length,
  appCount: appQ,
  appGroups: appendix.length,
  rawAppGroups: raw.length,
  rawAppCount: raw.reduce((s, g) => s + g.items.length, 0),
  dupGroups: droppedGroups,
  dupQs: droppedQs,
  creators: creators.size,
  buckets: ordered,
  appendix,
  grades,
  answerDist: [0, 1, 2, 3].map(i => mus.filter(q => q.an === i).length),
};

fs.mkdirSync(path.join(ROOT, 'output'), { recursive: true });
const outPath = path.join(ROOT, 'output', 'musician-questions.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 1), 'utf8');

console.log('导出完成:', outPath);
console.log('总计:', out.total, '= 文字题', out.mainCount, '+ 聆听题', out.appCount,
            '（' + out.appGroups + ' 组）');
console.log('已去除重复题组:', out.dupGroups, '组 /', out.dupQs, '题');
console.log('线上自由练习口径为', out.mainCount + out.rawAppCount, '题（含重复），去重后', out.total, '题');
console.log('涉及创作者:', out.creators);
ordered.forEach(b => console.log('  ' + b.title + ':', b.items.length));
console.log('答案分布 A/B/C/D(文字题):', out.answerDist.join('/'));
