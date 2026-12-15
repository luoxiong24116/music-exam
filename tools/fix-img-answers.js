/* 修复图片题答案错位：shuffle-options.js 洗牌时只轮转了 op 和 an，漏掉了 imgs，
   导致图片题的文字选项与图片错位、答案指错图。
   本脚本按 op 顺序重新生成 imgs，使 imgs[i] 与 op[i] 一一对齐。
   用法：node tools/fix-img-answers.js */
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..');
const QF = path.join(ROOT, 'js/qbank.js');

const src = fs.readFileSync(QF, 'utf8');
const m = src.match(/var QBANK = (\[[\s\S]*?\]);/);
if (!m) { console.error('未找到 QBANK'); process.exit(1); }
const QBANK = JSON.parse(m[1]);

/* 乐器名 -> 图片文件名 */
const NAME2KEY = {
  '小提琴': 'violin', '大提琴': 'cello', '竖琴': 'harp',
  '长笛': 'flute', '单簧管': 'clarinet', '双簧管': 'oboe',
  '小号': 'trumpet', '圆号': 'horn', '长号': 'trombone',
  '定音鼓': 'timpani', '小军鼓': 'snare', '钹': 'cymbals',
  '二胡': 'erhu', '京胡': 'jinghu', '马头琴': 'morinkhuur', '板胡': 'banhu',
  '笛子': 'dizi', '唢呐': 'suona', '笙': 'sheng', '葫芦丝': 'hulusi', '箫': 'xiao',
  '琵琶': 'pipa', '古筝': 'guzheng', '扬琴': 'yangqin', '中阮': 'ruan', '古琴': 'guqin',
  '大锣': 'gong', '编钟': 'bianzhong'
};

let fixed = 0, skipped = 0, errors = [];

QBANK.forEach(function (q) {
  if (!q || !Array.isArray(q.imgs) || q.imgs.length === 0) return;

  const op = q.op || [];
  if (op.length !== q.imgs.length) {
    errors.push('选项与图片数量不一致: ' + q.q);
    return;
  }

  /* 判断题型：op 里是乐器名（可映射）还是"图A~D"标签 */
  const allInstrument = op.every(function (n) { return NAME2KEY.hasOwnProperty(n); });
  const allFig = op.every(function (n) { return /^图[A-D]$/.test(n); });

  let newImgs;
  if (allInstrument) {
    /* 乐器题：imgs[i] = instruments/{NAME2KEY[op[i]]}.png */
    newImgs = op.map(function (n) { return 'img/instruments/' + NAME2KEY[n] + '.png'; });
  } else if (allFig) {
    /* 意境题：op[i]="图X"，imgs[i] = key_X.jpg，key 从原 imgs 推断 */
    const key = q.imgs[0].split('/').pop().replace(/_\d+\.jpg$/, '');
    newImgs = op.map(function (t) {
      const num = 'ABCD'.indexOf(t.replace('图', '')) + 1;
      return 'img/' + key + '_' + num + '.jpg';
    });
  } else {
    skipped++;
    return;
  }

  if (JSON.stringify(newImgs) === JSON.stringify(q.imgs)) {
    skipped++;
    return;
  }

  q.imgs = newImgs;
  fixed++;
});

const newSrc = src.replace(/var QBANK = \[[\s\S]*?\];/, 'var QBANK = ' + JSON.stringify(QBANK) + ';');
fs.writeFileSync(QF, newSrc, 'utf8');

console.log('修复图片题 imgs 对齐：', fixed, '道');
console.log('无需修改 / 跳过：', skipped, '道');
if (errors.length) { console.log('错误:'); errors.forEach(e => console.log('  ' + e)); }

/* 校验：修复后 imgs[an] 是否指向正确图片 */
const sandbox = {};
require('vm').runInNewContext(newSrc, sandbox);
const QB2 = sandbox.QBANK || [];
let verifyErr = 0;
QB2.forEach(function (q) {
  if (!q.imgs || q.imgs.length === 0) return;
  if (q.an < 0 || q.an >= q.imgs.length) { verifyErr++; console.log('  an 越界: ' + q.q); }
});
console.log('校验 an 越界数:', verifyErr);
console.log('完成，已写入', QF);
