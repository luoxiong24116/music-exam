/* 全量点击模拟：把题库里每一道题都真实渲染并点一遍，
   找出「点了没反应 / 抛异常 / 无法完成」的题。 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'student.html');
const html = fs.readFileSync(file, 'utf8');

const vc = new VirtualConsole();
const errors = [];
vc.on('jsdomError', e => errors.push('jsdomError: ' + (e.message || e)));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

const dom = new JSDOM(html, {
  url: 'file://' + file,
  runScripts: 'dangerously',
  resources: 'usable',
  pretendToBeVisual: true,
  virtualConsole: vc,
});
const win = dom.window;

function waitReady(timeout = 20000) {
  return new Promise((res, rej) => {
    const t0 = Date.now();
    (function poll() {
      if (win.ALL && win.ALL.length && win.S !== undefined && typeof win.renderUnit === 'function') return res();
      if (Date.now() - t0 > timeout) return rej(new Error('boot 超时'));
      setTimeout(poll, 100);
    })();
  });
}

(async () => {
  await waitReady();
  if (win.PACING) win.PACING.enabled = function () { return false; };  /* 关掉思考倒计时，专测可点性 */
  const ALL = win.ALL;
  console.log('题库单元数:', ALL.length, '| QB:', win.QB.length, '| GR:', win.GR.length, '| SQ:', win.SQ.length);

  // 静音副作用
  win.PassRate = win.PassRate || {};
  win.PassRate.bump = function () {};
  win.Pet = null;

  const fails = [];
  const warn = [];

  function runUnit(unit) {
    win.resetUnit(unit);
    win.S = {
      kind: 'practice', rewardKind: 'normal', paper: 'test', units: [unit], idx: 0,
      maxPlay: 0, limitSec: 0, startedAt: Date.now(), perQ: 1, totalScore: 0,
      results: [], doneAll: 0, petGain: { exp: 0, coins: 0, correct: 0 },
    };
    let err = null;
    try { win.renderUnit(); } catch (e) { err = 'renderUnit 抛错: ' + e.message; return { err }; }

    const body = win.document.getElementById('qBody');
    const opts = Array.from(body.querySelectorAll('.opt'));
    if (!opts.length) return { err: '渲染后没有任何选项' };

    // 模拟真实点击：先点第一个选项（单题会立即判定）
    try { opts[0].click(); } catch (e) { return { err: '点击抛错: ' + e.message }; }

    if (unit.type === 'single') {
      if (!unit._done) {
        // 双空题需要点第二空
        const q = unit.q;
        if (q && q.dual) {
          const b = body.querySelector('.opt[data-slot="b"]');
          try { if (b) b.click(); } catch (e) { return { err: '第二空点击抛错: ' + e.message }; }
        }
      }
      if (!unit._done) return { err: '点击后仍未判定（_done 未置位）' };
      return { err: null };
    }

    // 题组：每题都要点一次，然后提交
    try {
      unit.qs.forEach((q, i) => {
        const a = body.querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="a"]');
        if (a) a.click();
        if (q.dual) {
          const b = body.querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="b"]');
          if (b) b.click();
        }
      });
      if (!win.allAnswered(unit)) {
        return { err: '题组无法全部作答（allAnswered=false）' };
      }
      win.submitGroup();
    } catch (e) { return { err: '题组点击/提交抛错: ' + e.message }; }
    if (!unit._done) return { err: '题组提交后仍未判定' };
    return { err: null };
  }

  ALL.forEach((unit, k) => {
    const r = runUnit(unit);
    if (r.err) fails.push({ id: unit.id, type: unit.type, err: r.err, q: (unit.q && unit.q.q) || (unit.qs && unit.qs[0] && unit.qs[0].q) || '' });
  });

  console.log('\n=== 失败题目 ===');
  console.log('共', fails.length, '个单元');
  fails.slice(0, 60).forEach(f => console.log('  [' + f.type + ']', f.id, '|', f.err, '|', String(f.q).slice(0, 40)));

  console.log('\n=== 页面运行期错误 ===');
  console.log('共', errors.length);
  errors.slice(0, 20).forEach(e => console.log('  ', e.slice(0, 200)));

  fs.writeFileSync(path.join(ROOT, 'output/click-test-fails.json'), JSON.stringify(fails, null, 1));
  process.exit(0);
})().catch(e => { console.error('测试启动失败:', e.message); process.exit(1); });
