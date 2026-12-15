/* 教师端冒烟测试：登录后依次渲染四个面板，验证无异常、关键卡片齐全 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'teacher.html');
const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', e => errs.push(String(e.message || e)));
const dom = new JSDOM(fs.readFileSync(file, 'utf8'), {
  url: 'file://' + file, runScripts: 'dangerously', resources: 'usable',
  pretendToBeVisual: true, virtualConsole: vc
});
const win = dom.window;

const ready = () => new Promise((res, rej) => {
  const t0 = Date.now();
  (function p() {
    if (win.ST && typeof win.renderKb === 'function' && win.QBANK) return res();
    if (Date.now() - t0 > 20000) return rej(new Error('timeout'));
    setTimeout(p, 100);
  })();
});

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅', name); }
  else { fail++; console.log('  ❌', name, extra === undefined ? '' : JSON.stringify(extra).slice(0, 200)); }
}

(async () => {
  await ready();
  /* jsdom 没有 fetch：注入一个空响应桩，避免云接口调用把渲染打断 */
  win.fetch = function () {
    return Promise.resolve({
      ok: true, status: 200,
      headers: { get: function () { return 'application/json'; } },
      json: function () { return Promise.resolve([]); },
      text: function () { return Promise.resolve('[]'); }
    });
  };
  if (win.PACING) win.PACING.enabled = function () { return false; };
  const doc = win.document;

  // 造一份最小可用的数据
  const students = [
    { sid: '2401_001', name: '张三', cls: '2401班' },
    { sid: '2401_002', name: '李四', cls: '2401班' },
    { sid: '2402_001', name: '王五', cls: '2402班' }
  ];
  const records = [];
  for (let i = 0; i < 30; i++) {
    records.push({
      sid: students[i % 3].sid, name: students[i % 3].name, cls: students[i % 3].cls,
      kind: i % 5 === 0 ? 'exam' : 'practice',
      paper: i % 5 === 0 ? 'M3' : '自由练习',
      score: 30 + (i % 20), total: 50, correct: 20 + (i % 15), wrong: 5,
      used: i % 7 === 0 ? 12 : 400, done_at: new Date(Date.now() - i * 3600e3).toISOString(),
      detail: '[]'
    });
  }
  win.ST.students = students;
  win.ST.records = records;
  win.ST.pets = [];
  win.ST.exams = [];
  win.ST.cls = '';

  console.log('\n[1] 学情看板渲染');
  try { win.renderKb(); check('renderKb 无异常', true); }
  catch (e) { check('renderKb 无异常', false, e.message); }
  const kb = doc.getElementById('pane-kb').innerHTML;
  check('含「模考成绩合格情况」', kb.indexOf('合格') >= 0);
  check('含「重点帮扶名单」', kb.indexOf('帮扶') >= 0);
  check('含「答题准确率」', kb.indexOf('准确率') >= 0);
  check('含「疑似秒答」', kb.indexOf('秒答') >= 0);
  check('含「知识点掌握度」', kb.indexOf('知识点掌握度') >= 0);
  check('含「高频错题」', kb.indexOf('高频错题') >= 0);

  console.log('\n[2] 学生名单面板（含排行榜）');
  try { win.renderStu(); check('renderStu 无异常', true); }
  catch (e) { check('renderStu 无异常', false, e.message); }
  const stu = doc.getElementById('pane-stu').innerHTML;
  check('含「做题量最少 TOP 10」', stu.indexOf('做题量最少 TOP 10') >= 0);
  check('含「学生名单」', stu.indexOf('学生名单') >= 0);
  check('名单折叠树容器存在', !!doc.querySelector('#stu-org'));
  check('排行榜折叠树容器存在', !!doc.querySelector('#rankOrgStu'));
  /* 默认全部折叠：不平铺任何学生行 */
  check('默认折叠（无学生行平铺）', doc.querySelectorAll('#pane-stu tr[data-r]').length === 0);

  console.log('\n[3] 排行榜按班级折叠树');
  /* 展开学校 → 班级 → 学生，验证 2402班 单独列出 */
  const sHead = doc.querySelector('#rankOrgStu .org-school > .org-head');
  if (sHead) sHead.click();
  const cHead = doc.querySelector('#rankOrgStu .org-head[data-cl="2402班"]');
  check('展开学校后出现班级节点', !!cHead);
  if (cHead) cHead.click();
  const clsNode = doc.querySelector('#rankOrgStu .org-class:has(.org-head[data-cl="2402班"])');
  const rowsText = clsNode ? Array.from(clsNode.querySelectorAll('tr[data-r]')).map(function (r) { return r.textContent; }).join('|') : '';
  check('展开 2402班 后只显示该班学生', rowsText.indexOf('王五') >= 0 && rowsText.indexOf('张三') < 0, rowsText.slice(0, 120));

  console.log('\n[4] 试卷编辑 / 考试 / 音频面板');
  for (const [fn, name] of [['renderEd', '试卷编辑'], ['renderEx', '考试下发'], ['renderAu', '音频管理']]) {
    try { win[fn](); check(name + ' 渲染无异常', true); }
    catch (e) { check(name + ' 渲染无异常', false, e.message); }
  }

  console.log('\n[5] 关键模块已加载');
  check('GRADING 已加载', typeof win.GRADING === 'object');
  check('PACING 已加载', typeof win.PACING === 'object');
  check('RANK 配置存在', typeof win.RANK === 'object');
  check('GRADE_MIN_TOTAL=500', win.GRADE_MIN_TOTAL === 500, win.GRADE_MIN_TOTAL);

  console.log('\n结果: 通过 ' + pass + ' / 失败 ' + fail);
  if (errs.length) console.log('页面错误:', errs.slice(0, 5));
  process.exit(fail ? 1 : 0);
})();
