/* 回归测试：验证「点不动」三类场景已修复 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'student.html');
const vc = new VirtualConsole();
const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'file://' + file, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc });
const win = dom.window;
const ready = () => new Promise((res, rej) => { const t0 = Date.now(); (function p() { if (win.ALL && win.ALL.length && typeof win.renderUnit === 'function') return res(); if (Date.now() - t0 > 20000) return rej(new Error('timeout')); setTimeout(p, 100); })(); });

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅', name); }
  else { fail++; console.log('  ❌', name, extra === undefined ? '' : JSON.stringify(extra)); }
}

(async () => {
  await ready();
  /* 关掉答题节奏节流：本测试验证的是「点不动」修复，不是倒计时行为 */
  if (win.PACING) win.PACING.enabled = function () { return false; };
  win.PassRate = { bump() {}, commit() {} };
  win.Pet = null;
  const doc = win.document;
  const body = () => doc.getElementById('qBody');
  const toast = () => doc.getElementById('qToast');

  // 选几个有代表性的单元：单选、双空、题组
  const single = win.ALL.find(u => u.type === 'single' && !u.q.dual && !u.q.imgs && !u.q.img);
  const dual = win.ALL.find(u => u.type === 'single' && u.q.dual);
  const group = win.ALL.find(u => u.type === 'group' && u.qs.length >= 2);

  function newSession(units) {
    units.forEach(win.resetUnit);
    win.S = { kind: 'practice', rewardKind: 'normal', paper: 't', units, idx: 0, maxPlay: 0, limitSec: 0, startedAt: Date.now(), perQ: 1, totalScore: 0, results: [], answered: {}, doneAll: 0, petGain: { exp: 0, coins: 0, correct: 0 } };
    win.renderUnit();
  }

  console.log('\n[1] 残留 _done（上一轮/共享对象脏状态）→ 必须能正常作答');
  single._done = true; single._ans = { 0: { a: 2 } };
  newSession([single]);
  check('渲染时自愈清零 _done', !single._done);
  body().querySelector('.opt[data-i="1"]').click();
  check('点击后立即判定', !!single._done);
  check('出现对错标记', !!body().querySelector('.opt.right'));

  console.log('\n[2] 回看已作答的题 → 必须显示作答结果，而不是一片点不动');
  const units2 = [single, group];
  newSession(units2);
  body().querySelector('.opt[data-i="0"]').click();          // 答第 1 题
  win.S.idx = 1; win.renderUnit();                            // 第 2 题（题组）
  group.qs.forEach((q, i) => {
    const a = body().querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="a"]');
    if (a) a.click();
    if (q.dual) { const b = body().querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="b"]'); if (b) b.click(); }
  });
  win.submitGroup();
  win.S.idx = 0; win.renderUnit();                            // 回到第 1 题
  check('回看有对错标记', !!body().querySelector('.opt.right'));
  check('回看有解析', !!body().querySelector('.exp'));
  check('回看标注「本题已作答」', (body().textContent || '').indexOf('本题已作答') >= 0);
  body().querySelector('.opt[data-i="3"]').click();           // 再点一次
  const opt3 = body().querySelector('.opt[data-i="3"]');
  const gaveFeedback = (opt3 && opt3.disabled) || (!toast().classList.contains('hide') && /已作答/.test(toast().textContent));
  check('回看点击有反馈（选项已禁用/提示已作答），不是静默', gaveFeedback);

  console.log('\n[3] 未作答就点「下一题」→ 给提示且不跳题');
  const g2 = win.ALL.find(u => u.type === 'group' && u.qs.length >= 2);
  newSession([g2, single]);
  win.S.idx = 0; win.renderUnit();
  win.nextUnit();
  check('不跳题', win.S.idx === 0);
  check('提示未答完', !toast().classList.contains('hide') && /没选完/.test(toast().textContent), toast().textContent);
  check('「下一题」按钮可点（不灰）', doc.getElementById('btnNext').disabled === false);

  console.log('\n[4] 题组只答一部分点「提交」→ 提示具体小题');
  const g3 = win.ALL.find(u => u.type === 'group' && u.qs.length >= 3);
  newSession([g3]);
  body().querySelector('.sq[data-qi="0"] .opt[data-slot="a"]').click();
  doc.getElementById('btnSubmit').onclick();
  check('未提交（_done 仍为 false）', !g3._done);
  check('提示第 2 小题未选', /第 2 小题/.test(toast().textContent), toast().textContent);

  console.log('\n[5] 双空题只选第一空 → 提示选第二空');
  if (dual) {
    newSession([dual]);
    body().querySelector('.opt[data-slot="a"][data-i="0"]').click();
    check('未提前判定', !dual._done);
    check('提示选第二空', /第二空/.test(toast().textContent), toast().textContent);
    const b = body().querySelector('.opt[data-slot="b"][data-i="1"]');
    b.click();
    check('两空选完即判定', !!dual._done);
  } else { console.log('  （题库无双空题，跳过）'); }

  console.log('\n[6] 全部题组：未作答时「提交」按钮不再是灰的');
  const bad = win.ALL.filter(u => u.type === 'group').filter(u => {
    newSession([u]);
    return doc.getElementById('btnSubmit').disabled === true;
  }).length;
  check('所有题组未作答时提交按钮均可点', bad === 0, { bad });

  console.log('\n结果: 通过 ' + pass + ' / 失败 ' + fail);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('失败:', e.message); process.exit(1); });
