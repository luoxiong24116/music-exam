/* 模拟卷在线编辑器 冒烟测试：node tools/test-paper-editor.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, m) { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } }
function load(f) { return fs.readFileSync(path.join(ROOT, f), 'utf8'); }

/* 极简 DOM 模拟 */
function mkEl(id) {
  return {
    id, innerHTML: '', textContent: '', value: '', className: '', _attr: {},
    style: {}, children: [], classList: { add(){}, remove(){}, toggle(){} },
    getAttribute(k) { return this._attr[k] || null; },
    setAttribute(k, v) { this._attr[k] = v; },
    querySelectorAll() { return []; },
    closest() { return null; },
    addEventListener() {},
    onclick: null, oninput: null
  };
}
const els = {};
const document = {
  getElementById: id => (els[id] = els[id] || mkEl(id)),
  createElement: () => mkEl('tmp'),
  querySelectorAll: () => [],
  addEventListener() {}
};
const store = {};
const localStorage = {
  getItem: k => (store[k] !== undefined ? store[k] : null),
  setItem: (k, v) => { store[k] = String(v); },
  removeItem: k => { delete store[k]; }
};
let savedPapers = [];
const DB = {
  ok: () => true,
  papers: () => Promise.resolve([]),
  savePaper: p => { savedPapers.push(JSON.parse(JSON.stringify(p))); return Promise.resolve(true); }
};
const { PAPERS2 } = new Function(load('js/papers2.js') + ';return {PAPERS2};')();

const sandbox = {
  window: {}, document, localStorage, DB, PAPERS2, console,
  setTimeout, clearTimeout, confirm: () => true,
  Blob: function () {}, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }
};
sandbox.window = sandbox;   /* 让 window.PaperEditor 落到 sandbox 上 */
vm.createContext(sandbox);
vm.runInContext(load('js/paper-editor.js'), sandbox);
const PE = sandbox.PaperEditor;


function PAPERS_TITLES_OK(ps){
  const want={M13:'七上模拟卷',M14:'七下模拟卷',M15:'八上模拟卷',M16:'八下模拟卷',M17:'九上模拟卷'};
  return Object.keys(want).every(id=>{const p=ps.find(x=>x.id===id);return p&&p.title===want[id];});
}
console.log('== 1. 载入与数据准备 ==');
ok(!!PE, 'PaperEditor 已暴露');
const papers = PE.getPapers();
ok(papers.length === 17, '载入 17 套卷（10 套真题结构 + M11/M12 + M13~M17 按册模拟卷，实际 ' + papers.length + '）');
ok(PAPERS_TITLES_OK(papers), 'M13~M17 标题依次为七上/七下/八上/八下/九上模拟卷');
ok(papers[0].passages.length === 8, '第 1 套含 8 段音频');
ok(papers[0].passages.reduce((a,g)=>a+g.qs.length,0) === 24, '第 1 套含 24 小题（数据实际值）');

console.log('== 2. 渲染编辑器（卷面/段落/题目/双空/图片）==');
PE.init();
ok(els['pe-list'] && els['pe-list'].innerHTML.indexOf('M1') >= 0, '左侧列出试卷');
const edHtml = els['pe-editor'].innerHTML;
ok(edHtml.indexOf('卷面设置') >= 0, '渲染卷面设置');
ok(edHtml.indexOf('音频段落') >= 0, '渲染音频段落');
ok(edHtml.indexOf('正确答案') >= 0, '渲染答案输入');
ok(edHtml.indexOf('解析') >= 0, '渲染解析输入');
ok(edHtml.indexOf('第二空') >= 0 || edHtml.indexOf('添加第二空') >= 0, '渲染双空支持');
ok(edHtml.indexOf('图片路径') >= 0, '渲染图片题支持');
ok(edHtml.indexOf('<audio') >= 0, '渲染音频播放器');

console.log('== 3. 修改答案 / 解析 / 卷面（通过 DOM 事件委托）==');
const p0 = PE.getPapers()[0];
const fakeEl = {
  getAttribute: k => ({ 'data-key':'q_an','data-gi':'0','data-qi':'0' })[k],
  value: '3', closest: () => null
};
els['pe-editor'].oninput({ target: fakeEl });
ok(p0.passages[0].qs[0].an === 3, '答案改为 3 生效');
ok(!!store['mzzk_paper_editor_draft'], '改动自动暂存本机草稿');

console.log('== 4. 同步到云端 ==');
els['pe-editor'] = els['pe-editor'] || mkEl('pe-editor');
PE.sync();
setTimeout(() => {
  ok(savedPapers.length === 1, '调用一次云端保存');
  ok(savedPapers[0].passages[0].qs[0].an === 3, '保存内容含修改后的答案');
  ok(!store['mzzk_paper_editor_draft'], '同步后清除本机草稿');

  console.log('== 5. 学生端云端覆盖逻辑 ==');
  const s = load('student.html');
  ok(s.indexOf('function loadCloudPapers()') >= 0, '学生端有云端试卷加载函数');
  ok(s.indexOf('DB.papers()') >= 0, '调用云端读取');
  ok(s.indexOf('PP = PP.map(') >= 0, '用云端卷覆盖本地 PP');
  ok(s.indexOf('loadCloudPapers();   /* 拉取') >= 0, '启动时自动拉取');
  ok(s.indexOf('未编辑过的卷仍用原数据') >= 0, '本地兜底保留');

  console.log('== 6. 云端表与接口 ==');
  const c = load('js/cloud.js');
  ok(c.indexOf('papers: function ()') >= 0, 'DB.papers 已定义');
  ok(c.indexOf('savePaper: function (p)') >= 0, 'DB.savePaper 已定义');
  ok(c.indexOf("from('papers')") >= 0, '操作 papers 表');

  console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
}, 50);
