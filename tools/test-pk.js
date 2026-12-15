/* PK v3 回合制实时对战 逻辑桩测试：node tools/test-pk.js */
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

/* 构造桩环境加载 petdata.js + pk.js */
const els = {};
function fakeEl() { return { innerHTML: '', textContent: '', style: {}, className: '', classList: { add(){}, remove(){}, toggle(){} },
  querySelector(){ return null; }, querySelectorAll(){ return []; }, addEventListener(){}, appendChild(){}, removeChild(){} }; }
const sandbox = {
  console,
  document: { getElementById: id => (els[id] = els[id] || fakeEl()), createElement: fakeEl,
    addEventListener(){}, querySelectorAll(){ return []; } },
  localStorage: { getItem(){ return null; }, setItem(){} },
  setInterval(){ return 1; }, clearInterval(){}, setTimeout(fn){ return 1; }, clearTimeout(){},
  Date, Math, JSON, Promise, String, Number, Array, Object,
  ME: { sid: 'S1', name: '甲', cls: '2401班' },
  S: null,
  DB: {
    ok: () => true,
    students: () => Promise.resolve([{ sid: 'S1', name: '甲' }, { sid: 'S2', name: '乙' }]),
    inbox: () => Promise.resolve([]), myActive: () => Promise.resolve([]),
    petsByClass: () => Promise.resolve([]),
    challenge: () => Promise.resolve(null),
    createChallenge: r => { sandbox._lastChallenge = r; return Promise.resolve(r); },
    acceptChallenge: () => Promise.resolve(true), rejectChallenge: () => Promise.resolve(true),
    challengeTurn: () => Promise.resolve(null), challengeFinish: () => Promise.resolve(null),
    consumePkQuota: () => Promise.resolve(true), practiceRound: () => Promise.resolve(null),
    pet: (sid) => Promise.resolve(sandbox._pets && sandbox._pets[sid])
  },
  Pet: { toast(m){ sandbox._toast = m; }, refresh(){}, evalBadges(){}, get(){ return null; } },
  show(name){ sandbox._screen = name; },
  renderUnit(){}, qids(u){ return u.type === 'group' ? u.qs.map(q => u.id + '#' + q._i) : [u.id]; },
  QMAP: {},
  wrongUnits(){ return []; },
  esc(s){ return String(s); }, fmtT(){ return ''; },
  PET_SPECIES: [{ id:'cat', name:'小猫', emoji:'🐱' },{ id:'dog', name:'小狗', emoji:'🐶' }]
};
/* 建立 QMAP：8 个公共单题 + 若干其他单题 */
const PUBLIC_IDS = ['Q00001','Q00002','Q00003','Q00004','Q00005','Q00008','Q00013','Q00018'];
PUBLIC_IDS.forEach((id, idx) => {
  sandbox.QMAP[id] = { unit: { type: 'single', id, bk: '', kp: [], q: { id, q: '公共题' + idx, t: 'C', op: ['a','b'], an: 0 } }, qi: 0 };
});
for (let i = 100; i < 110; i++) {
  const id = 'Q' + ('00000' + i).slice(-5);
  sandbox.QMAP[id] = { unit: { type: 'single', id, bk: '', kp: [], q: { id, q: '备用' + i, t: 'C', op: ['a','b'], an: 0 } }, qi: 0 };
}
sandbox.wrongUnits = function () {
  /* PK 只取 single 题（排除听辨 group），这里返回 3 道单题错题 */
  return [
    { type: 'single', id: 'Q00099', q: { id:'Q00099', q:'错题1', t:'C', op:['a','b'], an:0 } },
    { type: 'single', id: 'Q00100', q: { id:'Q00100', q:'错题2', t:'C', op:['a','b'], an:0 } },
    { type: 'single', id: 'Q00101', q: { id:'Q00101', q:'错题3', t:'J', op:['正确','错误'], an:0 } }
  ];
};
sandbox.QMAP['Q00099'] = { unit: { type:'single', id:'Q00099', bk:'', kp:[], q: { id:'Q00099', q:'错题1', t:'C', op:['a','b'], an:0 } }, qi: 0 };
sandbox.QMAP['Q00100'] = { unit: { type:'single', id:'Q00100', bk:'', kp:[], q: { id:'Q00100', q:'错题2', t:'C', op:['a','b'], an:0 } }, qi: 0 };
sandbox.QMAP['Q00101'] = { unit: { type:'single', id:'Q00101', bk:'', kp:[], q: { id:'Q00101', q:'错题3', t:'J', op:['正确','错误'], an:0 } }, qi: 0 };

sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/petdata.js'), 'utf8'), sandbox);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pk.js'), 'utf8'), sandbox);

console.log('== PK 常量 ==');
eq(sandbox.PK_TOTAL, 15, '总题数15');
eq(sandbox.PK_OWN_COUNT + sandbox.PK_PUBLIC_COUNT, 15, '7错题+8公共=15');
eq(sandbox.PK_MIN_TOTAL, 300, 'PK 累计答题门槛=300');

/* 通过 invite 触发 buildQids 与门槛/额度/正确率校验 */
console.log('== 邀请：累计答题未满300拒绝 ==');
sandbox._pets = { 'S1': { pk_quota: 1, correct_total: 30, total_answered: 299, species: 'cat' },
                  'S2': { pk_quota: 0, correct_total: 28, total_answered: 300, species: 'dog' } };
sandbox.PK.invite('S2', '乙');
setTimeout(() => {
  ok(sandbox._toast && sandbox._toast.indexOf('300') >= 0, '累计答题299时拒绝邀请');
  ok(!sandbox._lastChallenge, '未达门槛不创建挑战');

  console.log('== 邀请：对方答题未满300拒绝 ==');
  sandbox._pets = { 'S1': { pk_quota: 1, correct_total: 30, total_answered: 300, species: 'cat' },
                    'S2': { pk_quota: 0, correct_total: 28, total_answered: 200, species: 'dog' } };
  sandbox._toast = ''; sandbox._lastChallenge = null;
  sandbox.PK.invite('S2', '乙');
  setTimeout(() => {
    ok(sandbox._toast && sandbox._toast.indexOf('对方') >= 0 && sandbox._toast.indexOf('300') >= 0, '对方未达门槛拒绝邀请');
    ok(!sandbox._lastChallenge, '对方未达门槛不创建挑战');

    console.log('== 邀请：额度校验 ==');
    sandbox._pets = { 'S1': { pk_quota: 0, correct_total: 30, total_answered: 300, species: 'cat' } };
    sandbox._toast = ''; sandbox._lastChallenge = null;
    sandbox.PK.invite('S2', '乙');
    setTimeout(() => {
      ok(sandbox._toast && sandbox._toast.indexOf('次数不足') >= 0, '额度为0时拒绝邀请');
      ok(!sandbox._lastChallenge, '额度不足不创建挑战');

      console.log('== 邀请：正确率匹配 ==');
      /* 我 60%(180/300)，对手 10%(30/300)，差距 50% > 10% */
      sandbox._pets = { 'S1': { pk_quota: 1, correct_total: 180, total_answered: 300, species: 'cat' },
                        'S2': { pk_quota: 0, correct_total: 30, total_answered: 300, species: 'dog' } };
      sandbox._toast = ''; sandbox._lastChallenge = null;
      sandbox.PK.invite('S2', '乙');
      setTimeout(() => {
        /* 我 60%，对手 10%，差距 50% > 10% → 拒绝 */
        ok(sandbox._toast && sandbox._toast.indexOf('10%') >= 0, '正确率差距>10%拒绝');
        ok(!sandbox._lastChallenge, '正确率不符不创建挑战');

        console.log('== 邀请：通过并创建挑战 ==');
        /* 我 60%(180/300)，对手 56%(168/300)，差距 4% ≤ 10% */
        sandbox._pets = { 'S1': { pk_quota: 1, correct_total: 180, total_answered: 300, species: 'cat' },
                          'S2': { pk_quota: 0, correct_total: 168, total_answered: 300, species: 'dog' } };
    sandbox._toast = ''; sandbox._lastChallenge = null;
    sandbox.PK.invite('S2', '乙');
    setTimeout(() => {
      const c = sandbox._lastChallenge;
      ok(c, 'challenge 已创建');
      if (c) {
        eq(c.status, 'invited', '初始状态 invited');
        eq(c.hp_a, 100, '我方初始100血');
        eq(c.hp_b, 100, '对方初始100血');
        eq(c.turn, 'a', '挑战者先手');
        eq(c.qs_a.length, 15, 'qs_a 共15题');
        eq(c.qs_a.slice(7).join(','), PUBLIC_IDS.join(','), '公共题段一致');
        ok(new Set(c.qs_a).size === 15, '15题无重复');
      }

      console.log('== 进入对战场景 ==');
      const playing = Object.assign({}, c, { status:'playing', qs_b: c.qs_a, correct_a:0, correct_b:0 });
      sandbox.DB.challenge = () => Promise.resolve(playing);
      sandbox._pets = { 'S1': { species:'cat' }, 'S2': { species:'dog' } };
      sandbox.PK.enter(c.cid, 'a');
      setTimeout(() => {
        eq(sandbox._screen, 'battle', '进入 battle 场景');
        ok(els['btlMeHp'] && els['btlOppHp'], '血条元素已渲染');
        eq(els['btlMeName'].textContent, '甲', '我方姓名');
        eq(els['btlOppName'].textContent, '乙', '对方姓名');
        ok(els['btlMeAvatar'] && els['btlOppAvatar'], '宠物头像元素已渲染');
        ok(els['btlMeLv'] && els['btlOppLv'], '等级徽章元素已渲染');
        ok(els['btlMsg'], '消息栏元素已渲染');

        console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
        process.exit(fail ? 1 : 0);
      }, 30);
    }, 30);
  }, 30);
}, 30);
}, 30);
}, 30);
