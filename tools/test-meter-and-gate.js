/* 简谱辨拍号题 + 速度题降频 + 准确率300门槛 冒烟测试：node tools/test-meter-and-gate.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } }
function load(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

console.log('== 1. 简谱题库数据正确 ==');
const ctx = { window: {}, document: undefined };
vm.createContext(ctx);
vm.runInContext(load('js/meterq.js'), ctx);
const M = ctx.METERQ;
ok(Array.isArray(M) && M.length >= 8, '简谱题数量 >= 8（实际 ' + M.length + '）');
ok(M.every(q => q.score && q.score.type === 'jianpu'), '全部为简谱渲染题');
ok(M.every(q => q.score.spec.hideMeter === true), '全部隐藏拍号（需学生判断）');
ok(M.every(q => q.score.spec.meter && /^\d+\/\d+$/.test(q.score.spec.meter)), '全部带合法拍号元数据');
ok(M.every(q => Array.isArray(q.op) && q.op.length === 4 && q.an >= 0 && q.an < 4), '四选项且答案合法');
ok(M.every(q => q.ex && q.ex.indexOf('正确答案') < 0), '解析存在且无冗余前缀');

/* 校验：每小节时值总和 == 拍号分子×(以分母为单位的换算) */
function noteVal(n) { let d = n.d || 1; if (n.dot) d *= 1.5; return d; }
const UNIT = { '2': 1, '3': 1, '4': 1, '8': 0.5, '16': 0.25 };
M.forEach(q => {
  const spec = q.score.spec;
  const [num, den] = spec.meter.split('/').map(Number);
  const expectBeats = num * UNIT[den];               /* 以四分音符为1拍 */
  const bars = spec.bars || [];
  const segs = []; let cur = [];
  spec.notes.forEach((n, i) => { cur.push(n); if (bars.indexOf(i) >= 0) { segs.push(cur); cur = []; } });
  if (cur.length) segs.push(cur);
  const sums = segs.map(seg => seg.reduce((a, n) => a + noteVal(n), 0));
  const good = sums.every(s => Math.abs(s - expectBeats) < 1e-6);
  ok(good, q.id + ' 每小节时值=' + expectBeats + '（实际 ' + sums.join(',') + '）与 ' + spec.meter + ' 一致');
  /* 正确选项文本须含正确拍号 */
  ok(q.op[q.an].indexOf(spec.meter) >= 0, q.id + ' 正确选项含 ' + spec.meter);
});

console.log('== 2. 简谱渲染（含隐藏拍号）==');
const nctx = { window: {}, console };
vm.createContext(nctx);
vm.runInContext(load('js/notation.js'), nctx);
const sample = M[0].score.spec;
const svgHide = nctx.Notation.jianpu(sample);
const shown = Object.assign({}, sample, { hideMeter: false });
const svgShow = nctx.Notation.jianpu(shown);
ok(typeof svgHide === 'string' && svgHide.indexOf('<svg') >= 0, '隐藏拍号版渲染出 SVG');
ok(svgHide.indexOf('2/4') < 0, '隐藏拍号版不含拍号数字');
ok(svgShow.indexOf('2/4') >= 0 || /2<\/text>/.test(svgShow), '显示拍号版含拍号');
ok(svgHide.indexOf('1=C') >= 0, '仍保留调号 1=C');
ok(svgHide.length > 800 && svgHide.indexOf('</svg>') > 0, 'SVG 内容完整（' + svgHide.length + ' 字符）');

console.log('== 3. 速度/情绪题降频逻辑 ==');
const h = load('student.html');
ok(/"情绪|速度|力度|渐强|渐弱/.test(h), '降频正则已注入学生端');
ok(/var SPE_KEEP = 0\.25/.test(h), '保留概率设为 0.25（大幅降低出现）');
ok(/题量不足时用未入选的速度\/情绪题补齐/.test(h), '题量不足有补齐兜底');

console.log('== 4. 累计准确率 300 题门槛 ==');
const pr = load('js/pass-rate.js');
ok(/var MIN_TOTAL = 300/.test(pr), '门槛常量 = 300');
ok(/unlocked\(d\) \{ return !!d && d\.total >= MIN_TOTAL/.test(pr), '解锁判定为 总答题>=300');
ok(/rate = open \? \(d\.rate \+ '%'\) : '未解锁'/.test(pr), '未解锁显示「未解锁」');
ok(/Math\.min\(100, Math\.round\(d\.total \/ MIN_TOTAL \* 100\)\)/.test(pr), '未解锁进度条按答题进度计算');
/* 实际执行门槛逻辑 */
const pctx = { window: {}, document: { getElementById: () => null } };
vm.createContext(pctx);
vm.runInContext(pr, pctx);
const PR = pctx.window.PassRate;
ok(PR.MIN_TOTAL === 300, '运行时暴露 MIN_TOTAL');
PR._setBase(299, 250);
ok(PR.get().rate === 84 && PR.isUnlocked() === false, '299题：算出84但不解锁');
PR._setBase(300, 250);
ok(PR.isUnlocked() === true, '300题：解锁');

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
