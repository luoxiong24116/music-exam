/* 教师端「做题量最少 TOP10（每班各列 · 折叠树）」测试 */
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('jsdom');
const ROOT = path.resolve(__dirname, '..');
const file = path.join(ROOT, 'teacher.html');
const vc = new VirtualConsole();
const errs = [];
vc.on('jsdomError', e => errs.push(String(e.message || e)));
const dom = new JSDOM(fs.readFileSync(file, 'utf8'), { url: 'file://' + file, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole: vc });
const win = dom.window;

let pass = 0, fail = 0;
function check(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅', name); }
  else { fail++; console.log('  ❌', name, extra === undefined ? '' : JSON.stringify(extra)); }
}

setTimeout(() => {
  const doc = win.document;
  // 造数据：2401班 12 人（题量 0..1100），2402班 8 人；均归赤马中学
  const students = [];
  for (let i = 0; i < 12; i++) students.push({ sid: 'a' + i, name: '甲' + i, cls: '2401班', school: '赤马中学' });
  for (let i = 0; i < 8; i++) students.push({ sid: 'b' + i, name: '乙' + i, cls: '2402班', school: '赤马中学' });
  const records = [];
  students.forEach((s, idx) => {
    const q = (idx * 97) % 1100;         // 不同题量
    if (q > 0) records.push({ sid: s.sid, name: s.name, cls: s.cls, total: q, correct: 1, done_at: new Date(Date.now() - idx * 3600e3).toISOString() });
  });
  win.ST.students = students;
  win.ST.records = records;
  win.ST.cls = '';
  win.ST.open = {};

  win.renderStu();
  const box = doc.getElementById('rankOrgStu');
  check('排行榜折叠树容器已渲染', !!box);

  // 默认全部折叠：不渲染任何学生行
  let rows = box ? box.querySelectorAll('tr[data-r]') : [];
  check('默认全部折叠（无学生行平铺）', rows.length === 0, { n: rows.length });

  // 学校节点存在
  const schools = box ? box.querySelectorAll('.org-school') : [];
  check('学校节点已渲染', schools.length === 1, { n: schools.length });

  // 展开学校 → 出现班级节点，但仍无学生行
  const schoolHead = box && box.querySelector('.org-school > .org-head');
  check('学校头部可点击', !!schoolHead);
  if (schoolHead) schoolHead.click();
  rows = box.querySelectorAll('tr[data-r]');
  const classNodes = box.querySelectorAll('.org-class');
  check('展开学校后出现班级节点', classNodes.length === 2, { n: classNodes.length });
  check('展开学校后仍无学生行（班级未展开）', rows.length === 0, { n: rows.length });

  // 展开 2401班 → 该班 12 人里最少 10 人
  const clsHead = box.querySelector('.org-class .org-head[data-cl="2401班"]');
  check('2401班 班级头部存在', !!clsHead);
  if (clsHead) clsHead.click();
  const clsNode1 = box.querySelector('.org-class:has(.org-head[data-cl="2401班"])');
  let rows1 = clsNode1 ? clsNode1.querySelectorAll('tr[data-r]') : [];
  check('2401班 共 12 人 → 列出最少 10 人', rows1.length === 10, { n: rows1.length });
  // 每行班级列 index=3 均为 2401班
  check('2401班 列出的行班级正确', Array.from(rows1).every(tr => tr.children[3].textContent === '2401班'));

  // 2401班 内部按题量升序
  const qs1 = Array.from(rows1).map(tr => parseInt(tr.children[4].textContent, 10));
  check('2401班 按累计题量升序', qs1.every((v, i) => i === 0 || qs1[i - 1] <= v), qs1);
  // 题量最少（0 题未作答）者排最前
  check('从未作答者（0 题）排最前', qs1[0] === 0, { first: qs1[0] });

  // 展开 2402班 → 该班 8 人全列出
  const clsHead2 = box.querySelector('.org-class .org-head[data-cl="2402班"]');
  if (clsHead2) clsHead2.click();
  const clsNode2 = box.querySelector('.org-class:has(.org-head[data-cl="2402班"])');
  const rows2 = clsNode2 ? clsNode2.querySelectorAll('tr[data-r]') : [];
  check('2402班 共 8 人 → 列出 8 人', rows2.length === 8, { n: rows2.length });

  // 班级元信息文案
  const meta1 = box.querySelector('.org-class .org-head[data-cl="2401班"] .org-meta');
  check('班级元信息标注「列出最少 10 人」', !!meta1 && /共 12 人/.test(meta1.textContent) && /列出最少 10 人/.test(meta1.textContent), meta1 && meta1.textContent);

  // 展开状态 scope='rank' 独立，不污染名单树（stu scope）
  check('rank 展开状态独立（名单树默认折叠）', !win.ST.open[win.orgKeySchool('赤马中学', 'stu')]);

  // 时间戳
  const at = doc.getElementById('rankAtStu');
  check('显示自动刷新时间', !!at && /更新于 \d{2}:\d{2}:\d{2}/.test(at.textContent), at && at.textContent);
  check('说明含自动刷新周期', !!at && /每 30 秒自动刷新/.test(at.textContent));

  // 局部刷新：renderRankInto 保留已展开状态，且不重建整页
  win.ST.records.push({ sid: 'a0', name: '甲0', cls: '2401班', total: 5000, correct: 1, done_at: new Date().toISOString() });
  const paneBefore = doc.getElementById('pane-stu').innerHTML.length;
  win.renderRankInto();
  const clsNode1b = box.querySelector('.org-class:has(.org-head[data-cl="2401班"])');
  const stillOpen = clsNode1b ? clsNode1b.querySelectorAll('tr[data-r]') : [];
  check('局部刷新后保留展开状态', stillOpen.length === 10, { n: stillOpen.length });
  // 甲0 题量变 5000，应从最少 10 人中消失（不再是 0 题垫底）
  const ids = Array.from(stillOpen).map(tr => tr.dataset.r);
  check('刷新后题量变化反映到榜（a0 已升到最多不再垫底）', ids.indexOf('a0') < 0, { ids });
  check('局部刷新不重建整页', Math.abs(doc.getElementById('pane-stu').innerHTML.length - paneBefore) < 200);

  // 断网时刷新不崩
  win.refreshRecords().then(ok => {
    check('云未连接时刷新安全返回', ok === false, { ok });
    check('自动刷新定时器已启动', !!win.RANK.timer);
    console.log('\n结果: 通过 ' + pass + ' / 失败 ' + fail);
    console.log('页面错误:', errs.filter(e => !/fetch is unavailable|Not implemented/.test(e)).slice(0, 3));
    process.exit(fail ? 1 : 0);
  });
}, 1200);
