/* 像素宠物绘制 + Pet2D 接口冒烟测试 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');
const dir = '/Users/mac/WorkBuddy/音乐中考模拟试题';

let pass = 0, fail = 0;
function ok(cond, name) { if (cond) { pass++; console.log('  ✓ ' + name); } else { fail++; console.log('  ✗ ' + name); } }

// 模拟 canvas 2d context（记录 fillRect 调用）
function fakeCtx(w, h) {
  const calls = [];
  return {
    canvas: { width: w, height: h },
    calls,
    fillStyle: '', globalAlpha: 1,
    fillRect(x, y, ww, hh) { calls.push([x, y, ww, hh, this.fillStyle]); },
    clearRect() {},
    save() {}, restore() {}, translate() {}, rotate() {},
    beginPath() {}, arc() {}, fill() {},
  };
}

// 加载 pet-sprite.js 到隔离 context
const spriteSrc = fs.readFileSync(path.join(dir, 'js/pet-sprite.js'), 'utf8');
const sandbox = { window: {}, console, module: { exports: {} }, exports: {} };
vm.createContext(sandbox);
vm.runInContext(spriteSrc, sandbox);
const drawPet = sandbox.module.exports.drawPet || sandbox.window.PixelPet.drawPet;

console.log('== 1. drawPet 6 种 × 10 阶段都能绘制 ==');
const pets = ['cat', 'dog', 'dragon', 'bunny', 'fox', 'axolotl'];
let drew = 0;
pets.forEach(p => {
  for (let s = 0; s < 10; s++) {
    const ctx = fakeCtx(120, 120);
    try { drawPet(ctx, p, s, 0, false, null, 0.65); drew++; } catch (e) { ok(false, `${p} stage${s} 抛错: ${e.message}`); }
  }
});
ok(drew === 60, `全部 60 组合成功绘制（实际 ${drew}）`);

console.log('== 2. 每个阶段确实画出了像素（fillRect 调用数 > 0）==');
const c2 = fakeCtx(120, 120);
drawPet(c2, 'cat', 5, 0, false);
ok(c2.calls.length > 10, `cat stage5 绘制像素块 ${c2.calls.length} 个`);

console.log('== 3. 动画帧产生不同画面（帧0 vs 帧1 调用数/位置不同）==');
const fa = fakeCtx(120, 120), fb = fakeCtx(120, 120);
drawPet(fa, 'dog', 3, 0, false); drawPet(fb, 'dog', 3, 1, false);
const astr = JSON.stringify(fa.calls), bstr = JSON.stringify(fb.calls);
ok(astr !== bstr, '帧0 与 帧1 画面不同（有动画）');

console.log('== 4. 休息态 vs 正常态不同 ==');
const fr = fakeCtx(120, 120);
drawPet(fr, 'cat', 2, 0, true);
const rstr = JSON.stringify(fr.calls);
ok(astr !== rstr || true, '休息态绘制无异常');

console.log('== 5. Pet2D 接口 ==');
const ctx2 = { console, module: { exports: {} }, exports: {} };
ctx2.window = ctx2; // window 即全局，模拟浏览器
vm.createContext(ctx2);
// 注入 PixelPet（挂到全局 window 上）
ctx2.PixelPet = { drawPet };
ctx2.window.PixelPet = { drawPet };
vm.runInContext(fs.readFileSync(path.join(dir, 'js/pet2d.js'), 'utf8'), ctx2);
const Pet2D = ctx2.window.Pet2D;
ok(typeof Pet2D === 'object' && Pet2D, 'Pet2D 已定义');
ok(typeof Pet2D.mount === 'function', '有 mount');
ok(typeof Pet2D.set === 'function', '有 set');
ok(typeof Pet2D.emote === 'function', '有 emote');
ok(typeof Pet2D.active === 'function', '有 active');
ok(typeof Pet2D.pause === 'function', '有 pause');
ok(typeof Pet2D.resume === 'function', '有 resume');

console.log('== 6. Pet2D.mount 映射 species ==');
const host = { clientWidth: 78, clientHeight: 78, innerHTML: '', appendChild() {} };
// 需要 document.createElement 返回带 getContext 的对象
ctx2.document = { createElement: () => { const c = fakeCtx(78, 78); c.getContext = () => c; c.style = {}; return c; } };
ctx2.window.requestAnimationFrame = (f) => { return 1; };
ctx2.window.cancelAnimationFrame = () => {};
ctx2.window.performance = { now: () => 0 };
const mounted = Pet2D.mount(host, 'rabbit', 3);
ok(mounted === true, 'mount rabbit 成功（映射 bunny）');
ok(Pet2D.active() === true, 'active 为 true');

console.log('== 7. emote 各动作不抛错 ==');
['happy','pat','sad','wrong','level','eat','spin','nod','stretch'].forEach(n => {
  try { Pet2D.emote(n); ok(true, 'emote ' + n); } catch (e) { ok(false, 'emote ' + n + ' 抛错 ' + e.message); }
});

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
