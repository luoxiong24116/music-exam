/* 从题库中删除「音乐家」类里的 曲作者 / 词作者 / 国籍 三类题
 * 保留：代表作品、音乐家综合；聆听题组（GROUPS）完全不动。
 * 用法：node tools/purge-musician.js [--dry]
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DRY = process.argv.includes('--dry');
const FILES = ['js/qbank.js', 'src/qbank.js'];

const catOf = q => {
  if (/词作者是/.test(q.q)) return 'lyricist';
  if (/曲作者是/.test(q.q)) return 'composer';
  if (/国籍/.test(q.q)) return 'nationality';
  return null;                       // 代表作品 / 音乐家综合 → 保留
};
const LABEL = { composer: '曲作者', lyricist: '词作者', nationality: '国籍' };

/* 从 startIdx（指向 '['）开始做括号配平，返回数组结束位置 */
function findArrayEnd(s, startIdx) {
  let depth = 0, inStr = false, esc = false;
  for (let i = startIdx; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '[') depth++;
    else if (ch === ']') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

let totalDel = 0;
FILES.forEach(rel => {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { console.log('跳过（不存在）:', rel); return; }
  const s = fs.readFileSync(file, 'utf8');

  const mk = s.match(/var QBANK\s*=\s*/);
  if (!mk) { console.log('未找到 QBANK:', rel); return; }
  const arrStart = s.indexOf('[', mk.index + mk[0].length);
  const arrEnd = findArrayEnd(s, arrStart);
  if (arrEnd < 0) { console.log('数组未闭合:', rel); return; }

  const literal = s.slice(arrStart, arrEnd + 1);
  const QBANK = eval(literal);

  const removed = QBANK.filter(q => q.kp === '音乐家' && catOf(q));
  const kept = QBANK.filter(q => !(q.kp === '音乐家' && catOf(q)));

  const tally = {};
  removed.forEach(q => { const c = catOf(q); tally[c] = (tally[c] || 0) + 1; });

  console.log(`${rel}: ${QBANK.length} → ${kept.length}（删除 ${removed.length}）`,
              JSON.stringify(Object.fromEntries(
                Object.entries(tally).map(([k, v]) => [LABEL[k], v]))));

  if (!DRY) {
    const out = s.slice(0, arrStart) + JSON.stringify(kept) + s.slice(arrEnd + 1);
    fs.writeFileSync(file, out, 'utf8');
  }
  totalDel += removed.length;
});

console.log(DRY ? '（演练模式，未写入）' : '完成');
console.log('剩余音乐家题:', DRY ? '-' : (() => {
  const s = fs.readFileSync(path.join(ROOT, 'js/qbank.js'), 'utf8');
  const mk = s.match(/var QBANK\s*=\s*/);
  const st = s.indexOf('[', mk.index + mk[0].length);
  const Q = eval(s.slice(st, findArrayEnd(s, st) + 1));
  return Q.filter(q => q.kp === '音乐家').length + ' 道 / 题库共 ' + Q.length + ' 道';
})());
