#!/usr/bin/env node
// 导入桌面题库解析出的题目到 qbank.js
// 处理逻辑：
// 1. 剔除 23 道依赖音频/图片/乐谱但无音频的题
// 2. 4 道真聆听题（伏尔加船夫曲/十面埋伏/翻身的日子/彩云追月）→ GROUPS 题组（带音频）
// 3. 其余保留题 → QBANK 单选题
const fs = require('fs');
const path = require('path');

const ROOT = '/Users/mac/WorkBuddy/音乐中考模拟试题';
const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'output/desktop-parsed-v2.json'), 'utf-8'));
const qs = data.questions;

// 待剔除关键词
const dropKeys = [
  '吐鲁番的葡萄熟了', '打猪草', '阳春白雪', '看右图', '姑苏行',
  '该音乐片段的主奏乐器', '磅礴的气势', '惊愕交响曲', '该段音乐描绘',
  '下列关于该歌曲片段的描述', '默唱', '旋律自由奔放', '茉莉花',
  '识读下面的乐谱', '富人', '穷人', '在灿烂阳光下', '最符合乐曲意境的曲名',
  '该唱段选自哪个剧目', '该唱段选自哪个剧目（花鼓戏）', '该唱段选自', '该唱段选自（歌剧选段）',
  '该乐曲的作者及国籍',
];

const toDrop = qs.filter(q => dropKeys.some(k => q.q.includes(k)));
const toKeep = qs.filter(q => !dropKeys.some(k => q.q.includes(k)));

// 16 道有音频的题 → 建聆听题组；无音频的保留题 → 单选
const listenQs = toKeep.filter(q => q.audio);
const choiceQs = toKeep.filter(q => !q.audio);

console.log('总保留:', toKeep.length, '| 聆听建组:', listenQs.length, '| 单选:', choiceQs.length, '| 剔除:', toDrop.length);

const BK_CN = { '7A': '七上', '7B': '七下', '8B': '八下', '9A': '九上', 'EXAM': '真题模拟卷' };

// 歌曲名提取（从音频路径取文件名去扩展名）
function songFromAudio(a) {
  if (!a) return '';
  return path.basename(a).replace(/\.mp3$/, '');
}

// 读取现有文件
let qbank = fs.readFileSync(path.join(ROOT, 'js/qbank.js'), 'utf-8');
let srcQbank = fs.readFileSync(path.join(ROOT, 'src/qbank.js'), 'utf-8');

// ========== 1. 生成 QBANK 单选题 ==========
let nextId = 2824;
const newChoice = choiceQs.map(q => {
  const bk = q.bk;
  const unit = q.u || 0;
  const src = `${BK_CN[bk] || bk} · ${q.kp}`;
  const obj = {
    id: 'Q' + String(nextId).padStart(5, '0'),
    t: 'C',
    q: q.q,
    op: q.op,
    an: q.an,
    ex: q.ex,
    src: src,
    kp: q.kp,
    bk: bk,
    u: unit,
    focus: true,
    lv: 1,
  };
  nextId++;
  return obj;
});

// ========== 2. 生成 GROUPS 聆听题组 ==========
let nextGid = 218;
const newGroups = listenQs.map(q => {
  const gid = 'G' + String(nextGid).padStart(4, '0');
  const bk = q.bk;
  const unit = q.u || 0;
  const bc = BK_CN[bk] || bk;
  const song = songFromAudio(q.audio);
  const group = {
    id: gid,
    bk: bk,
    bc: bc,
    u: unit,
    focus: true,
    kp: [q.kp],
    n: song,
    variant: '',
    au: {
      file: q.audio,
      song: song,
      variant: '',
      label: '主题片段',
    },
    qs: [{
      q: q.q,
      op: q.op,
      an: q.an,
      ex: '正确答案：' + q.op[q.an] + '。' + q.ex,
      src: `${bc} · ${q.kp}`,
      kp: q.kp,
      lv: 1,
    }],
  };
  nextGid++;
  return group;
});

// ========== 3. 插入到文件 ==========
// QBANK 插入
function insertQBANK(fileContent) {
  const idx = fileContent.lastIndexOf('];');
  if (idx === -1) throw new Error('未找到 QBANK 数组结尾');
  const arr = newChoice.map(o => JSON.stringify(o)).join(',');
  if (arr) return fileContent.slice(0, idx) + ',' + arr + fileContent.slice(idx);
  return fileContent;
}

// GROUPS 插入（GROUPS 数组在 var QBANK 之前结束）
function insertGROUPS(fileContent) {
  // GROUPS 数组结束位置：在 "var QBANK" 之前的最后一个 ];
  const qbankIdx = fileContent.indexOf('var QBANK');
  const groupsPart = fileContent.slice(0, qbankIdx);
  const gIdx = groupsPart.lastIndexOf('];');
  if (gIdx === -1) throw new Error('未找到 GROUPS 数组结尾');
  const arr = newGroups.map(o => JSON.stringify(o)).join(',');
  if (!arr) return fileContent;
  return fileContent.slice(0, gIdx) + ',' + arr + fileContent.slice(gIdx);
}

// 备份
const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const backupDir = path.join(ROOT, 'backup');
if (!fs.existsSync(backupDir)) fs.mkdirSync(backupDir, { recursive: true });
fs.writeFileSync(path.join(backupDir, 'qbank-before-import-' + ts + '.js'), qbank);
fs.writeFileSync(path.join(backupDir, 'src-qbank-before-import-' + ts + '.js'), srcQbank);

// 写入
qbank = insertGROUPS(qbank);
qbank = insertQBANK(qbank);
srcQbank = insertGROUPS(srcQbank);
srcQbank = insertQBANK(srcQbank);

fs.writeFileSync(path.join(ROOT, 'js/qbank.js'), qbank, 'utf-8');
fs.writeFileSync(path.join(ROOT, 'src/qbank.js'), srcQbank, 'utf-8');

console.log('\n=== 导入完成 ===');
console.log('新增单选题:', newChoice.length, '(ID Q02824 ~ Q' + String(nextId - 1).padStart(5, '0') + ')');
console.log('新增聆听题组:', newGroups.length, '(ID G0218 ~ G' + String(nextGid - 1).padStart(4, '0') + ')');
console.log('剔除题目:', toDrop.length);
console.log('备份文件:', 'backup/qbank-before-import-' + ts + '.js');
