/* 会话级模拟：模拟真实练习流程（答题→下一题→上一题回看→再下一题），
   复现「回看已答题时选项全部禁用、无任何反馈 = 看起来卡死」以及其它状态问题 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'student.html');
const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', e => errs.push(String(e.message || e)));
const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'file://' + file, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc });
const win = dom.window;

const ready = () => new Promise((res, rej) => {
  const t0 = Date.now();
  (function p() {
    if (win.ALL && win.ALL.length && typeof win.renderUnit === 'function') return res();
    if (Date.now() - t0 > 20000) return rej(new Error('boot timeout'));
    setTimeout(p, 100);
  })();
});

(async () => {
  await ready();
  if (win.PACING) win.PACING.enabled = function () { return false; };  /* 关掉思考倒计时，专测可点性 */
  win.PassRate = { bump() {}, commit() {} };
  win.Pet = null;

  const units = win.ALL.slice(0, 40);           // 取 40 个单元做会话
  units.forEach(win.resetUnit);
  win.S = { kind: 'practice', rewardKind: 'normal', paper: 't', units, idx: 0, maxPlay: 0, limitSec: 0, startedAt: Date.now(), perQ: 1, totalScore: 0, results: [], doneAll: 0, petGain: { exp: 0, coins: 0, correct: 0 } };
  win.renderUnit();

  const doc = win.document;
  const body = () => doc.getElementById('qBody');
  const stats = { frozenOnFirst: [], revisitNoFeedback: [], dupUnits: [] };

  // 重复单元检查
  const ids = units.map(u => u.id);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  if (dup.length) stats.dupUnits.push(...dup);

  // 顺序作答
  for (let k = 0; k < units.length; k++) {
    win.S.idx = k; win.renderUnit();
    const u = units[k];
    const opts = body().querySelectorAll('.opt');
    const disabled = Array.from(opts).filter(o => o.disabled).length;
    if (!opts.length || disabled === opts.length) { stats.frozenOnFirst.push({ id: u.id, opts: opts.length, disabled }); continue; }
    if (u.type === 'single') {
      opts[0].click();
      if (u.q.dual) { const b = body().querySelector('.opt[data-slot="b"]'); if (b) b.click(); }
    } else {
      u.qs.forEach((q, i) => {
        const a = body().querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="a"]');
        if (a) a.click();
        if (q.dual) { const b = body().querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="b"]'); if (b) b.click(); }
      });
      win.submitGroup();
    }
  }

  // 回看：从最后回到第 0 题，检查是否"全禁用且无任何反馈"
  for (let k = units.length - 1; k >= 0; k--) {
    win.S.idx = k; win.renderUnit();
    const u = units[k];
    const opts = body().querySelectorAll('.opt');
    const allDisabled = opts.length && Array.from(opts).every(o => o.disabled);
    const hasMark = body().querySelector('.opt.right, .opt.wrong');
    const hasExp = body().querySelector('.exp');
    if (allDisabled && !hasMark && !hasExp) stats.revisitNoFeedback.push({ id: u.id, type: u.type });
  }

  console.log('单元数:', units.length);
  console.log('重复单元:', stats.dupUnits.length, stats.dupUnits.slice(0, 10));
  console.log('首次渲染即全部禁用（真·卡死）:', stats.frozenOnFirst.length);
  stats.frozenOnFirst.slice(0, 10).forEach(x => console.log('   ', JSON.stringify(x)));
  console.log('回看时「选项全禁用 + 无对错标记 + 无解析」= 看起来卡死:', stats.revisitNoFeedback.length, '/', units.length);
  stats.revisitNoFeedback.slice(0, 10).forEach(x => console.log('   ', x.id, x.type));
  console.log('页面错误:', errs.filter(e => !/fetch is unavailable/.test(e)).slice(0, 5));
  process.exit(0);
})().catch(e => { console.error('失败:', e.message); process.exit(1); });
