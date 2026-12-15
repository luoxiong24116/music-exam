/* 宠物+PK+教师端 集成桩测试：node tools/test-integration.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, l) { if (c) { pass++; console.log('  ✓', l); } else { fail++; console.log('  ✗', l); } }
function eq(a, b, l) { ok(JSON.stringify(a) === JSON.stringify(b), l + ' (实际' + JSON.stringify(a) + ')'); }

/* ---------- 模拟 localStorage / DOM ---------- */
function makeStore() {
  const m = {};
  return { getItem: k => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); },
    removeItem: k => { delete m[k]; }, _m: m };
}
function fakeEl(id) {
  return { id, innerHTML: '', textContent: '', value: '', style: {}, dataset: {},
    classList: { _s: new Set(), add(c){this._s.add(c)}, remove(c){this._s.delete(c)},
      toggle(c,f){ if(f===undefined) this._s.has(c)?this._s.delete(c):this._s.add(c); else f?this._s.add(c):this._s.delete(c); },
      contains(c){return this._s.has(c)} },
    querySelector(){ return null; }, querySelectorAll(){ return []; },
    addEventListener(){}, appendChild(){}, removeChild(){}, closest(){ return null; },
    getAttribute(){ return null; }, offsetWidth: 1, onclick: null };
}
function makeCtx(extra) {
  const els = {};
  const ctx = {
    console, setTimeout:(f)=>{ try{f()}catch(e){} return 1; }, clearTimeout(){},
    setInterval(){ return 1; }, clearInterval(){},
    localStorage: makeStore(), sessionStorage: makeStore(),
    document: {
      getElementById: id => (els[id] = els[id] || fakeEl(id)),
      querySelector: s => (els[s] = els[s] || fakeEl(s)),
      querySelectorAll: () => [], createElement: () => fakeEl(),
      addEventListener(){}, readyState: 'complete'
    },
    crypto: { subtle: { digest: () => Promise.resolve(new Uint8Array(32)) } },
    TextEncoder, Date, Math, JSON, Promise, String, Number, Array, Object, Set, RegExp, Error,
    location: { href: '', search: '', origin: 'https://x' },
    alert(){}, confirm(){ return true; }, window: null,
    _els: els
  };
  Object.assign(ctx, extra || {});
  ctx.window = ctx;
  vm.createContext(ctx);
  return ctx;
}
function load(ctx, f) { vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx); }

console.log('== petdata 纯函数集成 ==');
{
  const c = makeCtx();
  load(c, 'js/petdata.js');
  eq(c.stageFor(0), 0, '初始Lv1幼崽');
  eq(c.stageFor(40), 1, '40经验Lv2稚子');
  eq(c.stageFor(1500), 9, '1500经验Lv10传说满级');
  eq(c.rewardFor('wrong', 1).exp, 1, '错题经验仍+1');
  eq(c.rewardFor('wrong', 1).coins, 3, '错题积分+3');
  ok(c.PK_PUBLIC_QIDS.every(q => /^Q\d{5}$/.test(q)), '公共题qid格式正确');
}

console.log('== pet.js 离线队列与幂等补传 ==');
{
  /* 模拟 DB：离线入队，联网 flush 后服务端幂等返回 */
  let applied = [];
  const DB = {
    ok: () => true,
    pet: () => Promise.resolve({ sid:'S1', name:'甲', cls:'2401班', species:'cat', exp:0, coins:0,
      stage:0, correct_total:0, checkin_days:0, checkin_total:0, last_checkin:'', badges:[], outfit:{}, pk_win:0,pk_lose:0,pk_draw:0,pk_streak:0 }),
    ensurePet: () => Promise.resolve(true), chooseSpecies: () => Promise.resolve(true),
    applyRewards: o => { applied.push(o.txid); return Promise.resolve({
      sid:'S1', name:'甲', cls:'2401班', species:'cat', exp:o.p_d_exp||0, coins:o.p_d_coins||0,
      stage:c_stage(o.p_d_exp||0), correct_total:o.p_correct||0, checkin_days:0,checkin_total:0,last_checkin:'',
      badges:[],outfit:{},pk_win:0,pk_lose:0,pk_draw:0,pk_streak:0 }); },
    setCheckin: () => Promise.resolve(null), setOutfit: () => Promise.resolve(true),
    setBadges: () => Promise.resolve(true)
  };
  function c_stage(e){ for(let i=c.PET_LEVEL_EXP.length-1;i>=0;i--){ if(e>=c.PET_LEVEL_EXP[i]) return i; } return 0; }
  const c = makeCtx({ DB, ME:{sid:'S1',name:'甲',cls:'2401班'} });
  load(c, 'js/petdata.js');
  load(c, 'js/pet.js');
  /* 模拟答题得分（20经验） */
  c.Pet.setSid('S1');
  c.Pet.afterLogin('S1', '甲', '2401班', function (st) {
    ok(st && st.species === 'cat', '登录后拉到宠物档案');
    const g = c.Pet.commitSession({ txid:'sess_1', sid:'S1', dExp:20, dCoins:20, correct:20, kind:'normal' });
    eq(g, { exp:20, coins:30, correct:20 }, '提交20经验+20积分+每日达标10积分=30');
    eq(c.Pet.get().daily_count, 20, '今日答对计数20');
    eq(c.Pet.get().stage, 0, '经验20仍在Lv1（门槛40）');
    const g2 = c.Pet.commitSession({ txid:'sess_1', sid:'S1', dExp:20, dCoins:20, correct:20, kind:'normal' });
    /* 本地快照无服务端幂等，本地会重复——但 txid 相同，服务端 pet_tx 会去重。验证 txid 相同 */
    eq(c.Pet.get().exp, 40, '本地累积40（服务端靠txid去重）');
    eq(c.Pet.get().stage, 1, '累积40升到Lv2');
  });
  setTimeout(() => {
    ok(applied.includes('sess_1'), 'applyRewards 使用统一 txid');
    console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
    process.exit(fail ? 1 : 0);
  }, 50);
}
