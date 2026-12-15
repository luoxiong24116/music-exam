/* 端到端：完整跑一遍自由练习（抽题→逐题作答→交卷），确认能正常走到结算页 */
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
const ready = () => new Promise((res, rej) => { const t0 = Date.now(); (function p() { if (win.ALL && win.ALL.length && typeof win.renderUnit === 'function') return res(); if (Date.now() - t0 > 20000) return rej(new Error('timeout')); setTimeout(p, 100); })(); });

(async () => {
  await ready();
  if (win.PACING) win.PACING.enabled = function () { return false; };  /* 关掉思考倒计时，专测可点性 */
  const doc = win.document;
  const body = () => doc.getElementById('qBody');

  // 模拟已登录
  win.ME.sid = 'test'; win.ME.name = '测试'; win.ME.cls = '2401班';
  win.F.n = 20; win.F.mode = 'all';
  win.startPractice();

  let guard = 0;
  while (win.screen === 'quiz' && guard++ < 200) {
    const u = win.S.units[win.S.idx];
    if (!u._done) {
      const opts = body().querySelectorAll('.opt:not([disabled])');
      if (u.type === 'single') {
        if (opts[0]) opts[0].click();
        if (u.q && u.q.dual && !u._done) { const b = body().querySelector('.opt[data-slot="b"]'); if (b) b.click(); }
      } else {
        u.qs.forEach((q, i) => {
          const a = body().querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="a"]:not([disabled])');
          if (a) a.click();
          if (q.dual) { const b = body().querySelector('.sq[data-qi="' + i + '"] .opt[data-slot="b"]:not([disabled])'); if (b) b.click(); }
        });
        if (!u._done) doc.getElementById('btnSubmit').onclick();
      }
    }
    if (!u._done) { console.log('❌ 第', win.S.idx + 1, '题无法完成:', u.id); break; }
    win.nextUnit();
  }

  console.log('最终界面:', win.screen, '| 作答单元:', win.S.idx + 1, '/', win.S.units.length);
  console.log('结算标题:', doc.getElementById('rsTitle') && doc.getElementById('rsTitle').textContent);
  console.log('答对/总数:', doc.getElementById('rsOk') && doc.getElementById('rsOk').textContent);
  console.log('结果条目数:', win.S.results.length);
  console.log('页面错误:', errs.filter(e => !/fetch is unavailable/.test(e)).slice(0, 5));
  process.exit(win.screen === 'result' ? 0 : 1);
})().catch(e => { console.error('失败:', e.message); process.exit(1); });
