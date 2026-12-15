/* 逐选项点击测试：每题每个选项、双空题两空组合都点一遍，验证是否真的能选中/判定 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');

const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'student.html');
const html = fs.readFileSync(file, 'utf8');
const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', e => errs.push(String(e.message || e)));
const dom = new JSDOM(html, { url: 'file://' + file, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc });
const win = dom.window;

function ready() {
  return new Promise((res, rej) => {
    const t0 = Date.now();
    (function p() {
      if (win.ALL && win.ALL.length && typeof win.renderUnit === 'function') return res();
      if (Date.now() - t0 > 20000) return rej(new Error('boot timeout'));
      setTimeout(p, 100);
    })();
  });
}

(async () => {

  await ready();
  if (win.PACING) win.PACING.enabled = function () { return false; };  /* 关掉思考倒计时，专测选项可点性 */
  win.PassRate = { bump() {} };
  win.Pet = null;
  const ALL = win.ALL;
  const problems = [];

  function fresh(unit) {
    win.resetUnit(unit);
    win.S = { kind: 'practice', rewardKind: 'normal', paper: 't', units: [unit], idx: 0, maxPlay: 0, limitSec: 0, startedAt: Date.now(), perQ: 1, totalScore: 0, results: [], doneAll: 0, petGain: { exp: 0, coins: 0, correct: 0 } };
    win.renderUnit();
    return win.document.getElementById('qBody');
  }

  ALL.forEach(unit => {
    // 1) 单题：每个选项都单独测一次，必须能判定
    if (unit.type === 'single') {
      const q = unit.q;
      const n = (q.op || []).length;
      for (let i = 0; i < n; i++) {
        let body;
        try { body = fresh(unit); } catch (e) { problems.push({ id: unit.id, kind: 'render', msg: e.message }); break; }
        const btn = body.querySelector('.opt[data-slot="a"][data-i="' + i + '"]');
        if (!btn) { problems.push({ id: unit.id, kind: 'missing-opt', msg: '选项 ' + i + ' 未渲染' }); continue; }
        try { btn.click(); } catch (e) { problems.push({ id: unit.id, kind: 'click-throw', msg: '选项' + i + ':' + e.message }); continue; }
        if (!q.dual) {
          if (!unit._done) problems.push({ id: unit.id, kind: 'no-judge', msg: '点选项' + i + '后未判定' });
        } else {
          // 双空：再点第二空每个选项
          if (unit._done) problems.push({ id: unit.id, kind: 'early-judge', msg: '双空题点第一空就判定' });
          const nb = (q.dual.op || []).length;
          for (let j = 0; j < nb; j++) {
            let b2;
            try { b2 = fresh(unit); } catch (e) { break; }
            const a1 = b2.querySelector('.opt[data-slot="a"][data-i="' + i + '"]');
            const a2 = b2.querySelector('.opt[data-slot="b"][data-i="' + j + '"]');
            if (!a2) { problems.push({ id: unit.id, kind: 'missing-dual-opt', msg: '第二空选项' + j + '未渲染' }); continue; }
            a1.click(); a2.click();
            if (!unit._done) problems.push({ id: unit.id, kind: 'no-judge-dual', msg: '双空 a' + i + '/b' + j + ' 未判定' });
          }
        }
      }
      return;
    }

    // 2) 题组：每个小题的每个选项都试一次，最后必须能 allAnswered + 提交
    let body;
    try { body = fresh(unit); } catch (e) { problems.push({ id: unit.id, kind: 'render', msg: e.message }); return; }
    for (let qi = 0; qi < unit.qs.length; qi++) {
      const q = unit.qs[qi];
      const opts = body.querySelectorAll('.sq[data-qi="' + qi + '"] .opt[data-slot="a"]');
      if (!opts.length) { problems.push({ id: unit.id, kind: 'group-no-opt', msg: '小题' + qi + ' 无选项' }); continue; }
      for (let i = 0; i < (q.op || []).length; i++) {
        const btn = body.querySelector('.sq[data-qi="' + qi + '"] .opt[data-slot="a"][data-i="' + i + '"]');
        if (!btn) { problems.push({ id: unit.id, kind: 'group-missing-opt', msg: '小题' + qi + ' 选项' + i + '未渲染' }); continue; }
        btn.click();
        const sel = body.querySelector('.sq[data-qi="' + qi + '"] .opt[data-slot="a"][data-i="' + i + '"]');
        if (!sel.classList.contains('sel')) problems.push({ id: unit.id, kind: 'group-no-sel', msg: '小题' + qi + ' 选项' + i + ' 点击后无选中态' });
        if (unit._done) { problems.push({ id: unit.id, kind: 'group-early-done', msg: '题组点第一个选项就判定' }); break; }
      }
      if (q.dual) {
        const b = body.querySelector('.sq[data-qi="' + qi + '"] .opt[data-slot="b"][data-i="0"]');
        if (!b) problems.push({ id: unit.id, kind: 'group-missing-dual', msg: '小题' + qi + ' 第二空未渲染' });
        else b.click();
      }
    }
    if (!win.allAnswered(unit)) {
      const miss = [];
      unit.qs.forEach((q, i) => { const a = (unit._ans || {})[i]; if (!a || a.a === undefined) miss.push(i); else if (q.dual && (a.b === undefined || a.b === null)) miss.push(i + '(b)'); });
      problems.push({ id: unit.id, kind: 'group-incomplete', msg: '无法全部作答，缺: ' + miss.join(',') });
      return;
    }
    try { win.submitGroup(); } catch (e) { problems.push({ id: unit.id, kind: 'submit-throw', msg: e.message }); return; }
    if (!unit._done) problems.push({ id: unit.id, kind: 'group-no-done', msg: '提交后未判定' });
  });

  const byKind = {};
  problems.forEach(p => { byKind[p.kind] = (byKind[p.kind] || 0) + 1; });
  console.log('单元总数:', ALL.length, '| 问题条目:', problems.length);
  console.log('按类型:', JSON.stringify(byKind, null, 1));
  const ids = [...new Set(problems.map(p => p.id))];
  console.log('涉及题目数:', ids.length);
  console.log('前 40 条:');
  problems.slice(0, 40).forEach(p => console.log('  ', p.id, p.kind, p.msg));
  console.log('\n涉及题目 id 前 80:', ids.slice(0, 80).join(','));
  console.log('\n页面错误:', errs.filter(e => !/fetch is unavailable/.test(e)).slice(0, 5));
  fs.writeFileSync(path.join(ROOT, 'output/click-problems.json'), JSON.stringify({ problems, ids }, null, 1));
  process.exit(0);
})().catch(e => { console.error('失败:', e.message); process.exit(1); });
