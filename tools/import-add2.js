// 补导入 2 道遗漏的纯文字知识题
const fs = require('fs');

const newQuestions = [
  {
    id: 'Q02862',
    t: 'C',
    q: '在声乐艺术中，人声根据音色、音域等特征可分为不同声部。歌曲《吐鲁番的葡萄熟了》的演唱者的人声类型属于（　）',
    op: ['童声', '女中音', '女高音', '男中音'],
    an: 1,
    ex: '正确答案：女中音。《吐鲁番的葡萄熟了》由女中音歌唱家关牧村演唱。',
    src: '七上 第2单元 · 人声分类',
    kp: '人声分类',
    bk: '7A',
    u: 2,
    focus: true,
    lv: 1
  },
  {
    id: 'Q02863',
    t: 'C',
    q: '《姑苏行》是竹笛独奏曲中的经典名作，结合民族乐器的音色特征判断，该曲的主奏乐器是（　）',
    op: ['笙', '竹笛', '管子', '唢呐'],
    an: 1,
    ex: '正确答案：竹笛。《姑苏行》是竹笛独奏曲，音色清脆悠扬。',
    src: '七上 第3单元 · 乐器音色',
    kp: '乐器音色',
    bk: '7A',
    u: 3,
    focus: true,
    lv: 1
  }
];

// 备份
const ts = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
fs.copyFileSync('js/qbank.js', `backup/qbank-before-add2-${ts}.js`);
fs.copyFileSync('src/qbank.js', `backup/src-qbank-before-add2-${ts}.js`);

for (const file of ['js/qbank.js', 'src/qbank.js']) {
  let s = fs.readFileSync(file, 'utf8');
  const idx = s.lastIndexOf('];');
  if (idx === -1) { console.error(file, '未找到数组结尾'); continue; }
  const jsonArr = newQuestions.map(q => JSON.stringify(q)).join(',');
  s = s.slice(0, idx) + ',' + jsonArr + s.slice(idx);
  fs.writeFileSync(file, s, 'utf8');
  console.log(file, '已插入', newQuestions.length, '道单选');
}

// 验证
const vm = require('vm');
const code = fs.readFileSync('js/qbank.js', 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(code, ctx);
console.log('QBANK 总数:', ctx.QBANK.length);
const added = ctx.QBANK.filter(q => ['Q02862', 'Q02863'].includes(q.id));
for (const q of added) {
  console.log(q.id, '|', q.q.slice(0, 20), '| 答案:', q.op[q.an]);
}
