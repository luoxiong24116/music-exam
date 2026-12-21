/* PK v4 抢答模式逻辑桩测试：node tools/test-pk-v12.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function eq(a, b, label) {
  if (JSON.stringify(a) === JSON.stringify(b)) { pass++; console.log('  ✓', label); }
  else { fail++; console.log('  ✗', label, '实际', JSON.stringify(a), '期望', JSON.stringify(b)); }
}
function ok(c, l) { eq(!!c, true, l); }

const els = {};
function fakeEl(id) {
  return {
    id, innerHTML: '', textContent: '', style: {}, className: '',
    classList: { add() {}, remove() {}, toggle() {} },
    querySelector() { return null; }, querySelectorAll() { return []; },
    addEventListener() {}, appendChild() {}, removeChild() {}
  };
}
function el(id) { return els[id] = els[id] || fakeEl(id); }

const pending = [];
const sandbox = {
  console,
  document: { getElementById: el, createElement: fakeEl, addEventListener() {}, querySelectorAll() { return []; } },
  localStorage: { getItem() { return null; }, setItem() {} },
  setInterval() { return 1; }, clearInterval() {},
  setTimeout(fn) { pending.push(fn); return 1; }, clearTimeout() {},
  Date, Math, JSON, Promise, String, Number, Array, Object, Set,
  ME: { sid: 'S1', name: '甲', cls: '2401班' },
  DB: {
    ok: () => true,
    students: () => Promise.resolve([{ sid: 'S1', name: '甲', cls: '2401班' }, { sid: 'S2', name: '乙', cls: '2401班' }]),
    inbox: () => Promise.resolve([]), myActive: () => Promise.resolve([]),
    pet: (sid) => Promise.resolve(sandbox._myPet),
    recordsAll: (o) => {
      if (o && o.cls) return Promise.resolve(sandbox._classRecords || []);
      return Promise.resolve((sandbox._records && sandbox._records[o.sid]) || []);
    },
    challenge: () => Promise.resolve(sandbox._ch),
    createChallenge: r => { sandbox._lastChallenge = r; return Promise.resolve(r); },
    acceptChallenge: () => Promise.resolve(true), rejectChallenge: () => Promise.resolve(true),
    challengeTurn: (cid, side, okv, qid) => { sandbox._turns.push({ cid, side, ok: okv, qid }); return Promise.resolve(sandbox._turnResp); },
    challengeTimeout: () => Promise.resolve(null),
    consumePkQuota: () => Promise.resolve(true), practiceRound: () => Promise.resolve(null)
  },
  Pet: { toast(m) { sandbox._toast = m; }, refresh() {}, evalBadges() {}, get() { return null; } },
  show(name) { sandbox._screen = name; },
  renderUnit() {},
  qids(u) { return u.type === 'group' ? u.qs.map(q => u.id + '#' + q._i) : [u.id]; },
  wrongUnits() { return []; },
  QMAP: {},
  esc(s) { return String(s == null ? '' : s); },
  fmtT() { return ''; },
  PET_SPECIES: [{ id: 'cat', name: '小猫', emoji: '🐱' }, { id: 'dog', name: '小狗', emoji: '🐶' }],
  svgFor() { return ''; }
};
sandbox.window = sandbox;

const PUBLIC_IDS = ['Q00001', 'Q00002', 'Q00003', 'Q00004', 'Q00005', 'Q00008', 'Q00013', 'Q00018'];
PUBLIC_IDS.forEach((id, idx) => {
  sandbox.QMAP[id] = { unit: { type: 'single', id, bk: '', kp: [], q: { id, q: '公共题' + idx, t: 'C', op: ['a', 'b'], an: 0 } }, qi: 0 };
});
for (let i = 100; i < 120; i++) {
  const id = 'Q' + ('00000' + i).slice(-5);
  sandbox.QMAP[id] = { unit: { type: 'single', id, bk: '', kp: [], q: { id, q: '备用' + i, t: 'C', op: ['a', 'b'], an: 0 } }, qi: 0 };
}
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/petdata.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pk.js'), 'utf8'), sandbox);

sandbox._turns = [];
sandbox._toast = '';
sandbox._lastChallenge = null;

function flush() {
  return new Promise(res => setImmediate(res));
}
async function ticks(n) { for (let i = 0; i < n; i++) await flush(); }

(async () => {
  console.log('== 门槛与规则 ==');
  eq(sandbox.PK_MIN_TOTAL, 500, '累计答题门槛=500');

  /* 我 520 题 / 对手 510 题，正确率差距极大（90% vs 20%）也能邀请（无正确率限制） */
  sandbox._myPet = { pk_quota: 2, species: 'cat' };
  sandbox._records = {
    S1: [{ sid: 'S1', total: 520, correct: 468 }],
    S2: [{ sid: 'S2', total: 510, correct: 102 }]
  };
  sandbox._toast = ''; sandbox._lastChallenge = null;
  sandbox.PK.invite('S2', '乙');
  await ticks(8);
  ok(sandbox._lastChallenge, '正确率差距大也能创建挑战（无正确率限制）');
  if (sandbox._lastChallenge) eq(sandbox._lastChallenge.qs_a.length, 15, 'qs_a 共15题');

  console.log('== 累计答题未满 500 拒绝 ==');
  sandbox._records = {
    S1: [{ sid: 'S1', total: 499, correct: 200 }],
    S2: [{ sid: 'S2', total: 600, correct: 300 }]
  };
  sandbox._toast = ''; sandbox._lastChallenge = null;
  sandbox.PK.invite('S2', '乙');
  await ticks(8);
  ok(sandbox._toast && sandbox._toast.indexOf('500') >= 0, '未满500提示拒绝');
  ok(!sandbox._lastChallenge, '未满500不创建挑战');

  console.log('== 大厅：按 records 口径展示，与主页同源 ==');
  sandbox._myPet = { pk_quota: 1, practice_rounds: 3, species: 'cat' };
  sandbox._classRecords = [
    { sid: 'S1', total: 600, correct: 420 },
    { sid: 'S2', total: 500, correct: 100 }
  ];
  sandbox.PK.lobby();
  await ticks(8);
  const html = el('pkBox').innerHTML;
  ok(html.indexOf('600') >= 0, '大厅累计答题取 records 合计 600');
  ok(html.indexOf('70%') >= 0, '大厅总合格率 420/600=70%');
  ok(html.indexOf('20%') >= 0, '同学列表显示对方 100/500=20%');
  ok(html.indexOf('不限制正确率') >= 0, '规则文案注明不限制正确率');
  ok(html.indexOf('抢答') >= 0, '规则文案注明抢答模式');

  console.log('== 抢答对战：无需等回合，随时可答 ==');
  sandbox._myPet = { species: 'cat' };
  sandbox._ch = {
    cid: 'C1', status: 'playing', cls: '2401班',
    challenger_sid: 'S1', challenger_name: '甲', opponent_sid: 'S2', opponent_name: '乙',
    qs_a: sandbox._lastChallenge ? sandbox._lastChallenge.qs_a : PUBLIC_IDS.slice(),
    qs_b: [], ans_a: [], ans_b: [], correct_a: 0, correct_b: 0,
    hp_a: 100, hp_b: 100, turn: 'b', settled: false, result: ''
  };
  sandbox._turnResp = Object.assign({}, sandbox._ch, { hp_b: 90, correct_a: 1 });
  const btns = [];
  for (let i = 0; i < 2; i++) {
    const b = { i, disabled: false, cls: [], classList: { add(c) { b.cls.push(c); }, remove() {} },
      getAttribute(k) { return k === 'data-i' ? String(i) : null; }, onclick: null };
    btns.push(b);
  }
  const expEl = { innerHTML: '' };
  el('btlQuestion').querySelectorAll = () => btns;
  el('btlQuestion').querySelector = () => expEl;
  sandbox.PK.enter('C1', 'a');
  await ticks(8); await flush(); await flush();
  eq(sandbox._screen, 'battle', '进入 battle 场景');
  const q0 = el('btlQuestion').innerHTML;
  ok(q0.indexOf('抢答出招') >= 0, '渲染抢答题卡');
  ok(q0.indexOf('battle-skill') >= 0, '渲染技能按钮');
  ok(el('btlTurn').innerHTML.indexOf('抢答') >= 0, '状态提示为抢答中');
  eq(el('btlMeHp').style.width, '100%', '初始血量 100%');

  /* 点击抢答：即使服务端 turn='b' 也允许提交（抢答不校验回合） */
  sandbox._turns.length = 0;
  ok(typeof btns[0].onclick === 'function', '技能按钮已绑定点击');
  btns[0].onclick();   /* 选第一个选项（QMAP 公共题 an=0 → 答对） */
  await ticks(4);
  eq(sandbox._turns.length, 1, '提交了一次抢答');
  ok(sandbox._turns[0] && sandbox._turns[0].side === 'a' && sandbox._turns[0].ok === true, '抢答命中上报 ok=true');
  ok(btns[0].disabled && btns[0].cls.indexOf('right') >= 0, '答对后选项高亮并锁定');
  ok(expEl.innerHTML.indexOf('对方 -10 血') >= 0, '反馈文案为抢答命中');
  eq(el('btlMeHp').style.width, '100%', '答对后我方血量不变');
  eq(el('btlOppHp').style.width, '90%', '对手血量降到 90%');
  ok(pending.length > 0, '安排了下一题延时');
  /* 下一题：触发延时（按钮反馈/动画/切题）后继续出题 */
  while (pending.length) pending.shift()();
  await ticks(4);
  ok(el('btlQuestion').innerHTML.indexOf('抢答出招') >= 0 || el('btlQuestion').innerHTML.indexOf('题目') >= 0, '作答后继续出下一题');

  console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
