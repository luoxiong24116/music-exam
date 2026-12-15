/* pet.js v3 UI 冒烟测试：3D角色接口/进度环/摸头每日上限/连击/气泡/毕业庆典：node tools/test-pet-ui.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');
let pass = 0, fail = 0;
function ok(c, l) { if (c) { pass++; console.log('  ✓', l); } else { fail++; console.log('  ✗', l); } }

function fakeEl(id) {
  return { id, innerHTML:'', textContent:'', value:'', style:{}, dataset:{}, children:[],
    classList:{ _s:new Set(), add(c){this._s.add(c)}, remove(c){this._s.delete(c)},
      toggle(c,f){ if(f===undefined)this._s.has(c)?this._s.delete(c):this._s.add(c); else f?this._s.add(c):this._s.delete(c) },
      contains(c){return this._s.has(c)} },
    querySelector(){return null}, querySelectorAll(){return []}, addEventListener(){},
    appendChild(c){this.children.push(c)}, removeChild(c){const i=this.children.indexOf(c);if(i>=0)this.children.splice(i,1)},
    closest(){return null}, getAttribute(){return null}, offsetWidth:1, onclick:null, src:'', onerror:null };
}
const els = {};
const store = {};
const ctx = {
  console, setTimeout:(f)=>{ try{f()}catch(e){console.log('timer err',e.message)} return 1; }, clearTimeout(){},
  setInterval(){return 1}, clearInterval(){},
  localStorage:{ getItem:k=>k in store?store[k]:null, setItem:(k,v)=>store[k]=String(v), removeItem:k=>delete store[k] },
  document:{
    getElementById:id=>(els[id]=els[id]||fakeEl(id)), querySelector:s=>(els[s]=els[s]||fakeEl(s)),
    querySelectorAll:()=>[], createElement:()=>fakeEl(), addEventListener(){}, readyState:'complete',
    body: fakeEl('body')
  },
  Date, Math, JSON, Promise, String, Number, Array, Object, Set, RegExp, Error,
  DB:{ ok:()=>false, pet:()=>Promise.resolve(null), ensurePet:()=>Promise.resolve(true),
    chooseSpecies:()=>Promise.resolve(true), applyRewards:()=>Promise.resolve(null),
    setCheckin:()=>Promise.resolve(true),
    setBadges:()=>Promise.resolve(true), setMilestones:()=>Promise.resolve(true) },
  window:null
};
ctx.window = ctx;
vm.createContext(ctx);
function load(f){ vm.runInContext(fs.readFileSync(path.join(ROOT,f),'utf8'), ctx); }
load('js/petdata.js');
load('js/pet3d.js');
load('js/pet.js');

console.log('== 装扮已取消 / 3D角色接口 ==');
const P = ctx.Pet;
const D3 = ctx.Pet3D;
ok(P.setOutfit === undefined && P.outfitSvg === undefined, '装扮接口已彻底移除');
ok(ctx.PET_PAT_DAILY_MAX === 5, '摸头每日上限常量为 5');
['mount','set','emote','active','pause','resume','resize'].forEach(k => ok(typeof D3[k]==='function', 'Pet3D.'+k+' 已导出'));
ok(D3.active() === false && D3.emote('happy') === false, '无 WebGL 时 3D 静默降级');

console.log('== 登录后渲染（含进度环/等级名）==');
P.setSid('U1');
P.afterLogin('U1','小明','2401班', function(){
  P.choose('cat', function(){
    P.refresh();
    ctx.document.getElementById('petImg'); // 确保元素已创建
    ok(els.petLv && els.petLv.textContent.indexOf('Lv1')>=0, 'Lv徽章显示 Lv1');
    ok(els.petName.textContent.indexOf('幼崽')>=0, '名字显示等级称号');
    ok(els.petRingFg.style.strokeDashoffset !== undefined, '进度环 dashoffset 已设置');
    ok(els.pet3d !== undefined, '3D 角色容器已存在');
    ok(els.petImg.style.display !== 'none', '无 WebGL 时回退静态图');

    console.log('== 答对连击 / 答错安慰 ==');
    P.onAnswer(1,1); P.onAnswer(1,1);
    ok(els.petBubble.textContent.length>0, '答对有气泡台词');
    P.onAnswer(1,1); // combo=3
    ok(ctx.document.body.children.some(c=>c.className==='pet-combo'), '3连击触发特效');
    ok(els.petBubble.textContent.indexOf('连')>=0 || els.petBubble.textContent.length>0, '连击台词');
    P.onWrong();
    ok(els.petBubble.textContent.length>0, '答错有安慰气泡');

    console.log('== 摸头每日 +5 上限 / 纯表演彩蛋 ==');
    const before = P.get().affection;
    P.pat();
    ok(P.get().affection === Math.min(100, before+1), '首次摸头 +1');
    // lastPatAt 节流 250ms，测试里直接推旧时间绕过
    for(let i=0;i<12;i++){ ctx.Date = class extends Date { constructor(){ super(); } static now(){ return Date.now()+1000*(i+1); } }; P.pat(); }
    ok(P.get().pat_count === 5, '连点后 pat_count 封顶 5');
    ok(P.get().affection === Math.min(100, before+5), '连点后亲密度最多 +5');
    ok(ctx.document.body.children.some(c=>c.className==='pet-egg'), '连点触发纯表演彩蛋');
    ok(P.get().affection === Math.min(100, before+5), '彩蛋不再额外加亲密度');

    console.log('== 食物加亲密度不加经验 ==');
    const st = P.get(); st.coins = 100;
    const expBefore = st.exp, affBefore = st.affection;
    P.buy('snack');
    ok(P.get().exp === expBefore, '食物不加经验');
    ok(P.get().affection > affBefore || P.get().affection === 100, '食物加亲密度');

    console.log('== 满级毕业庆典 ==');
    P.graduate();
    ok(ctx.document.body.children.some(c=>c.className==='pet-grad'), '毕业庆典全屏层已创建');

    console.log('\n结果: '+pass+' 通过 / '+fail+' 失败');
    process.exit(fail?1:0);
  });
});
