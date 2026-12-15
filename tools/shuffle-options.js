// 选项洗牌：把单选题正确选项均匀分布到 A/B/C/D，判断题(2选项)不动
// 策略：随机打乱题目顺序后循环分配目标位置(A/B/C/D)，既均匀又无规律
const fs = require('fs');
const path = '/Users/mac/WorkBuddy/音乐中考模拟试题/js/qbank.js';

let s = fs.readFileSync(path, 'utf8');

// 用括号配平精确定位数组边界
function sliceArray(text, startIdx) {
  // startIdx 指向 '['
  let depth = 0, inStr = false, esc = false;
  for (let i = startIdx; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (esc) { esc = false; }
      else if (c === '\\') { esc = true; }
      else if (c === '"') { inStr = false; }
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) return i; }
  }
  return -1;
}

function parseVar(varName) {
  const re = new RegExp('var\\s+' + varName + '\\s*=\\s*\\[');
  const m = s.match(re);
  if (!m) throw new Error('未找到 ' + varName);
  const start = s.indexOf('[', m.index);
  const end = sliceArray(s, start);
  if (end < 0) throw new Error(varName + ' 数组未闭合');
  const arrText = s.slice(start, end + 1);
  return { start, end, arr: JSON.parse(arrText) };
}

const gInfo = parseVar('GROUPS');
const qInfo = parseVar('QBANK');
const GROUPS = gInfo.arr;
const QBANK = qInfo.arr;

// 洗牌工具：把 op 轮转，使正确项 an 移到 newAn 位置
function rotate(op, oldAn, newAn) {
  const n = op.length;
  if (n !== 4) return op;
  const shift = ((newAn - oldAn) % n + n) % n;
  if (shift === 0) return op;
  const out = [];
  for (let i = 0; i < n; i++) out.push(op[(i - shift + n) % n]);
  return out;
}

// 可洗牌的题（4选项，含双空题）
const targets = QBANK.filter(q => q && (q.op || []).length === 4);
let before = { 0: 0, 1: 0, 2: 0, 3: 0 };
targets.forEach(q => before[q.an]++);
console.log('洗牌前 4选项题答案分布 A/B/C/D:', before[0], before[1], before[2], before[3]);

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const order = shuffle(targets);
order.forEach((q, idx) => {
  const newAn = idx % 4;
  const oldAn = q.an;
  if (oldAn !== newAn) {
    q.op = rotate(q.op, oldAn, newAn);
    q.an = newAn;
  }
  if (q.dual && q.dual.op && q.dual.op.length === 4 && typeof q.dual.an === 'number') {
    const oldD = q.dual.an;
    const newD = (idx + 2) % 4;
    if (oldD !== newD) {
      q.dual.op = rotate(q.dual.op, oldD, newD);
      q.dual.an = newD;
    }
  }
});

let after = { 0: 0, 1: 0, 2: 0, 3: 0 };
targets.forEach(q => after[q.an]++);
console.log('洗牌后 4选项题答案分布 A/B/C/D:', after[0], after[1], after[2], after[3]);

// 校验
let errs = [];
QBANK.forEach(q => {
  if ((q.op || []).length === 4) {
    if (q.an < 0 || q.an > 3) errs.push(q.id + ' an越界');
    if (new Set(q.op).size !== q.op.length) errs.push(q.id + ' 选项重复');
    if (q.dual && q.dual.op) {
      if (q.dual.an < 0 || q.dual.an > 3) errs.push(q.id + ' dual.an越界');
      if (new Set(q.dual.op).size !== q.dual.op.length) errs.push(q.id + ' dual选项重复');
    }
  }
});
console.log('校验错误数:', errs.length);
if (errs.length) errs.slice(0, 20).forEach(e => console.log('  ', e));

// 重建文件：GROUPS 在前，QBANK 在后（保持原顺序）
const newGROUPS = JSON.stringify(GROUPS);
const newQBANK = JSON.stringify(QBANK);

// 按位置替换：GROUPS 数组在 QBANK 之前
const newContent =
  s.slice(0, gInfo.start) + newGROUPS +
  s.slice(gInfo.end + 1, qInfo.start) + newQBANK +
  s.slice(qInfo.end + 1);

fs.writeFileSync(path, newContent, 'utf8');
console.log('已写入', path);
console.log('文件大小:', newContent.length, '(原', s.length, ')');
