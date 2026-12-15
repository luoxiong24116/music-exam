/* 教师端成绩解锁门槛测试：node tools/test-teacher-grade-gate.js */
const fs = require('fs');
const vm = require('vm');
let pass = 0, fail = 0;
function ok(cond, msg) { if (cond) { pass++; console.log('  ✓ ' + msg); } else { fail++; console.log('  ✗ ' + msg); } }

const html = fs.readFileSync('teacher.html', 'utf8');
/* 抽取门槛相关函数定义做隔离测试 */
const src = [
  'function rate(r) { return r >= 80 ? "g" : (r >= 60 ? "y" : "r"); }',
  'function pct(a, b) { return b ? Math.round(a * 100 / b) : 0; }'
].join('\n') + '\n' +
  (html.match(/var GRADE_MIN_TOTAL = 300;[\s\S]*?function gradeRateHtml[\s\S]*?\n\}/) || [''])[0];
const ctx = { console };
vm.createContext(ctx);
vm.runInContext(src, ctx);

console.log('== 门槛常量与学生端一致 ==');
const prJs = fs.readFileSync('js/pass-rate.js', 'utf8');
const studentMin = (prJs.match(/var MIN_TOTAL = (\d+)/) || [])[1];
ok(ctx.GRADE_MIN_TOTAL === 300, '教师端门槛 = 300');
ok(Number(studentMin) === ctx.GRADE_MIN_TOTAL, '学生端 MIN_TOTAL(' + studentMin + ') 与教师端一致');

console.log('== 299/300 边界 ==');
ok(ctx.gradeUnlocked(0) === false, '0 题未解锁');
ok(ctx.gradeUnlocked(299) === false, '299 题未解锁');
ok(ctx.gradeUnlocked(300) === true, '300 题解锁');
ok(ctx.gradeUnlocked(1200) === true, '超过 300 题解锁');
ok(ctx.gradeRate(60, 299) === '未解锁', '299 题显示未解锁而非 20%');
ok(ctx.gradeRate(60, 300) === '20%', '300 题显示真实正确率 20%');
ok(ctx.gradeRate(0, 0) === '未解锁', '0 题除零不显示 0%');

console.log('== HTML 渲染分支 ==');
ok(ctx.gradeRateHtml(60, 299).indexOf('未解锁') >= 0, '299 题 HTML 显示未解锁');
ok(ctx.gradeRateHtml(60, 299).indexOf('20%') < 0, '299 题 HTML 不含真实数值');
ok(ctx.gradeRateHtml(60, 300).indexOf('20%') >= 0, '300 题 HTML 含真实数值');

console.log('== 教师端各处均已接入门槛 ==');
ok(html.indexOf('gradeRateHtml(b.ok, b.qs)') >= 0, '学生明细表正确率列已接门槛');
ok(html.indexOf('gradeRate(b.ok, b.qs)') >= 0, 'CSV 导出正确率列已接门槛');
ok(html.indexOf("gradeRate(ok, qs)") >= 0, '个人报告累计正确率已接门槛');
ok(html.indexOf('gradeUnlocked(qs)') >= 0, '个人报告解锁提示已接门槛');

console.log('== 单次成绩按学生端口径保留 ==');
ok(html.indexOf("rate(pct(r.correct, r.total))") >= 0, '单次作答记录正确率保留（本轮成绩不受门槛影响）');
ok(html.indexOf("pct(r.correct, r.total) + '%</span>") >= 0, '单次作答记录仍显示分值');

console.log('\n结果：' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
