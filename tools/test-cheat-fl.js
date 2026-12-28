/* 作弊防控专项测试：node tools/test-cheat-fl.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { JSDOM } = require('./node_modules/jsdom');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function ok(c, n, e) { if (c) { pass++; console.log('  ✓', n); } else { fail++; console.log('  ✗', n, e === undefined ? '' : JSON.stringify(e)); } }

const qsrc = fs.readFileSync(path.join(ROOT, 'js/qbank.js'), 'utf8');
const { GROUPS, QBANK } = new Function(qsrc + ';return {GROUPS,QBANK};')();

console.log('== 1. 题库 215 道情绪速度题已删除 ==');
ok(QBANK.length === 1357, 'QBANK = 1357（删 304 独立题）', QBANK.length);
ok(GROUPS.length === 238, 'GROUPS = 238', GROUPS.length);
const gqs = GROUPS.reduce((a, g) => a + g.qs.length, 0);
ok(gqs === 475, '听辨小题 = 475（删 304 中的 28 + 215 情绪题 → 共删 243 小题）', gqs);
ok(!GROUPS.some(g => g.qs.some(q => /^这段音乐带给我们的音乐情绪（速度）感受是[？?]?$/.test(String(q.q || '').trim()))), '无任何「情绪（速度）感受」题');
ok(!QBANK.some(q => /^《[^》]+》的速度（情绪）术语是[？?]?$/.test(String(q.q || '').trim())), '无任何「速度（情绪）术语」题');

console.log('== 2. cloud.js 新增接口存在 ==');
const cctx = { window: {}, crypto: require('crypto').webcrypto, TextEncoder, console };
vm.createContext(cctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/cloud.js'), 'utf8'), cctx);
ok(typeof cctx.DB.flagsOf === 'function', 'DB.flagsOf');
ok(typeof cctx.DB.setFlags === 'function', 'DB.setFlags');
ok(typeof cctx.DB.getSetting === 'function', 'DB.getSetting');
ok(typeof cctx.DB.setSetting === 'function', 'DB.setSetting');
ok(cctx.DB.students.toString().includes('cheat_flag,rapid_flag'), 'DB.students 查询含标记列');
ok(cctx.DB.students.toString().includes('lock_flag'), 'DB.students 查询含系统锁定列');
ok(typeof cctx.DB.setLock === 'function', 'DB.setLock（系统自动锁定）');
ok(typeof cctx.DB.cancelLock === 'function', 'DB.cancelLock（教师解除锁定并取消倒计时）');
ok(cctx.DB.flagsOf.toString().includes('lock_flag'), 'DB.flagsOf 查询系统锁定');

console.log('== 3. 教师端作弊防控面板 ==');
const tHtml = fs.readFileSync(path.join(ROOT, 'teacher.html'), 'utf8');
const tdom = new JSDOM(tHtml, {
  runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
  beforeParse(w) {
    w.alert = () => {}; w.confirm = () => true; w.scrollTo = () => {};
    w.HTMLMediaElement.prototype.play = () => Promise.resolve();
    w.HTMLMediaElement.prototype.pause = () => {};
    w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
    w.DB = {
      ok: () => false,
      students: () => Promise.resolve([
        { sid: '2401_001', name: '张三', cls: '2401班', school: '赤马中学', cheat_flag: 1, rapid_flag: 0 },
        { sid: '2401_002', name: '李四', cls: '2401班', school: '赤马中学', cheat_flag: 0, rapid_flag: 1 },
        { sid: '2402_003', name: '王五', cls: '2402班', school: '赤马中学', cheat_flag: 0, rapid_flag: 0 }
      ]),
      records: () => Promise.resolve([]),
      exams: () => Promise.resolve([]),
      petsByClass: () => Promise.resolve([]),
      snapshots: () => Promise.resolve([]),
      getSetting: (k, def) => Promise.resolve('5'),
      setSetting: () => Promise.resolve(true),
      flagsOf: () => Promise.resolve({ cheat: false, rapid: false }),
      setFlags: () => Promise.resolve(true),
      paceExempt: () => Promise.resolve(false),
      setPaceExempt: () => Promise.resolve(true),
      setLock: () => Promise.resolve(true),
      cancelLock: () => Promise.resolve(true),
      delFastRecords: () => Promise.resolve(0)
    };
    w.cloudInit = () => null;
    w.sessionStorage.setItem('mzzk_teacher', JSON.stringify({ user: 'admin', pass: 'x' }));
  }
});
(async () => {
  try {
    const tw = tdom.window, td = tw.document;
    await new Promise(r => setTimeout(r, 300));
    // jsdom 不加载外链脚本，注入 PACING 与 ST 数据以直接测试 renderFl
    const pctx = { window: tw };
    vm.createContext(pctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pacing.js'), 'utf8'), pctx);
    if (!tw.PACING) tw.PACING = pctx.PACING;
    tw.ST.students = [
      { sid: '2401_001', name: '张三', cls: '2401班', school: '赤马中学', cheat_flag: 1, rapid_flag: 0 },
      { sid: '2401_002', name: '李四', cls: '2401班', school: '赤马中学', cheat_flag: 0, rapid_flag: 1 },
      { sid: '2402_003', name: '王五', cls: '2402班', school: '赤马中学', cheat_flag: 0, rapid_flag: 0 }
    ];
    tw.ST.fastSec = 5;
    ok(!!td.querySelector('.tb[data-t="fl"]'), '教师端有「作弊防控」tab');
    ok(!!td.getElementById('pane-fl'), '教师端有 pane-fl 容器');
    ok(typeof tw.renderFl === 'function', 'renderFl 函数存在');
    ok(typeof tw.flagBadges === 'function', 'flagBadges 函数存在');
    ok(tHtml.includes("'fl'") , 'tab 切换列表含 fl');
    // 切到作弊防控
    tw.ST.tab = 'fl';
    tw.renderFl();
    const pane = td.getElementById('pane-fl');
    ok(pane.innerHTML.includes('快速刷题判定秒数'), '显示秒数阈值设置');
    ok(td.getElementById('fl-sec').value === '5', '阈值来自云端设置 5 秒', td.getElementById('fl-sec').value);
    ok(pane.innerHTML.includes('手动标记作弊 / 快速刷题'), '显示手动标记区');
    ok(pane.innerHTML.includes('张三') && pane.innerHTML.includes('李四') && pane.innerHTML.includes('王五'), '列出全部学生');
    ok(pane.innerHTML.includes('🚫 作弊') && pane.innerHTML.includes('⚡ 快速刷题'), '显示已有标记徽章');
    ok(pane.querySelectorAll('[data-fl="cheat"]').length === 3, '每人有「标记作弊」按钮');
    ok(pane.querySelectorAll('[data-fl="rapid"]').length === 3, '每人有「标记快速刷题」按钮');
    ok(pane.innerHTML.includes('已标记：作弊 <b>1</b> 人 · 快速刷题 <b>1</b> 人'), '汇总人数正确');
    ok(tHtml.includes('window.PACING.FAST_S = sec'), 'loadAll 同步 PACING.FAST_S 逻辑存在');
    // 点击标记按钮（异步）
    let setCalls = [];
    tw.DB.setFlags = (sid, cheat, rapid) => { setCalls.push([sid, cheat, rapid]); return Promise.resolve(true); };
    pane.querySelector('[data-fl="cheat"][data-sid="2401_002"]').click();
    await new Promise(r => setTimeout(r, 50));
    ok(setCalls.length === 1 && setCalls[0][0] === '2401_002' && setCalls[0][1] === 1 && setCalls[0][2] === null, '点击标记作弊调用 DB.setFlags', setCalls);
    // 取消已有标记
    setCalls = [];
    tw.renderFl();
    td.querySelector('#pane-fl [data-fl="cheat"][data-sid="2401_001"]').click();
    await new Promise(r => setTimeout(r, 50));
    ok(setCalls.length === 1 && setCalls[0][1] === 0, '再次点击取消标记', setCalls);
    // 保存秒数
    let secCalls = [];
    tw.DB.setSetting = (k, v) => { secCalls.push([k, v]); return Promise.resolve(true); };
    td.getElementById('fl-sec').value = '7';
    td.getElementById('fl-sec-save').click();
    await new Promise(r => setTimeout(r, 50));
    ok(secCalls.length === 1 && secCalls[0][0] === 'fast_sec' && String(secCalls[0][1]) === '7', '保存秒数阈值到云端', secCalls);
    ok(tw.PACING.FAST_S === 7, '保存后 PACING.FAST_S 同步为 7', tw.PACING.FAST_S);

    console.log('== 3b. 系统自动锁定与教师解除 ==');
    let unlockCalls = [];
    tw.DB.cancelLock = (sid) => { unlockCalls.push(sid); return Promise.resolve(true); };
    const wangwu = tw.ST.students.filter(x => x.sid === '2402_003')[0];
    wangwu.lock_flag = 1; wangwu.lock_reason = '0.1 秒内连续作答 2 题'; wangwu.lock_at = '2026-12-28T15:40:00.000Z';
    tw.renderFl();
    let pane2 = td.getElementById('pane-fl');
    ok(pane2.innerHTML.includes('系统自动锁定名单'), '显示「系统自动锁定名单」区块');
    ok(pane2.innerHTML.includes('🔒 系统锁定'), '被锁学生显示「🔒 系统锁定」徽章');
    ok(pane2.innerHTML.includes('0.1 秒内连续作答 2 题'), '显示系统锁定原因');
    ok(pane2.innerHTML.includes('系统锁定 <b>1</b> 人'), '汇总显示系统锁定 1 人');
    ok(pane2.innerHTML.includes('0.1 秒</b>（连续答两道题）'), '说明 0.1 秒自动锁定规则');
    ok(pane2.innerHTML.includes('解除只能由老师在本页操作'), '说明解除只能由老师在教师端操作');
    let ub = pane2.querySelector('[data-unlock="2402_003"]');
    ok(!!ub, '被锁学生有解除按钮');
    ok(ub && ub.textContent.includes('解除'), '解除按钮文案正确');
    ub.click();
    await new Promise(r => setTimeout(r, 60));
    ok(unlockCalls.length === 1 && unlockCalls[0] === '2402_003', '点击解除调用 DB.cancelLock(sid)', unlockCalls);
    ok(wangwu.lock_flag === 0 && wangwu.cheat_flag === 0 && wangwu.rapid_flag === 0, '解除后清除锁定与手动标记');
    ok(wangwu.pace_exempt === 1, '解除后设置倒计时豁免 pace_exempt=1');
    pane2 = td.getElementById('pane-fl');
    ok(pane2.innerHTML.includes('当前没有被系统自动锁定的学生'), '解除后名单清空');

    console.log('== 4. 学生端联动 ==');
    const sHtml = fs.readFileSync(path.join(ROOT, 'student.html'), 'utf8');
    ok(sHtml.includes('id="flagNotice"'), '学生端有标记提示条');
    ok(sHtml.includes('function meFlagged()'), 'meFlagged 函数存在');
    ok(sHtml.includes('DB.flagsOf(sid)'), '学生登录拉取标记');
    ok(sHtml.includes("DB.getSetting('fast_sec'"), '学生登录拉取秒数阈值');
    const sdom = new JSDOM(sHtml, {
      runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
      beforeParse(w) {
        w.alert = () => {}; w.confirm = () => true; w.scrollTo = () => {};
        w.HTMLMediaElement.prototype.play = () => Promise.resolve();
        w.HTMLMediaElement.prototype.pause = () => {};
        w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve([]) });
        w.DB = {
          ok: () => false,
          students: () => Promise.resolve([]),
          records: () => Promise.resolve([]),
          practice: () => Promise.resolve([]),
          flagsOf: () => Promise.resolve({ cheat: true, rapid: false }),
          getSetting: () => Promise.resolve('6'),
          paceExempt: () => Promise.resolve(true),
          localGet: () => ({}), localSet: () => {}
        };
        w.cloudInit = () => null;
      }
    });
    await new Promise(r => setTimeout(r, 200));
    const sw = sdom.window;
    const spctx = { window: sw }; vm.createContext(spctx);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/pacing.js'), 'utf8'), spctx);
    if (!sw.PACING) sw.PACING = spctx.PACING;
    sw.ME = { sid: '2401_001', name: '张三', cls: '2401班', paceExempt: true, cheatFlag: true, rapidFlag: false, fastSec: 6 };
    sw.S = { kind: 'practice', pkMode: false, units: [], idx: 0 };
    ok(sw.meFlagged() === true, 'meFlagged 识别作弊标记');
    ok(sw.paceOn() === true, '被标记学生即便 paceExempt 也强制启用倒计时');
    sw.ME.cheatFlag = false; sw.ME.rapidFlag = false;
    ok(sw.meFlagged() === false && sw.paceOn() === false, '未标记且豁免时倒计时关闭');
    sw.ME.paceExempt = false;
    ok(sw.paceOn() === true, '未标记但无豁免时正常启用倒计时');
    sw.ME.rapidFlag = true;
    ok(sw.meFlagged() === true, 'meFlagged 识别快速刷题标记');

    console.log('== 5. 系统自动锁定（0.1 秒内连续答两题） ==');
    ok(sHtml.includes('function cheatTouchAnswer()'), 'cheatTouchAnswer 检测函数存在');
    ok(sHtml.includes('var CHEAT_GAP_MS = 100;'), '阈值 0.1 秒（100ms）');
    ok(sHtml.includes('function autoLockCheat('), 'autoLockCheat 锁定函数存在');
    ok(sHtml.includes('DB.setLock(ME.sid, reason)'), '自动锁定写入云端 DB.setLock');
    ok(sHtml.includes('f.locked'), '登录/拉取标记识别云端锁定');
    ok(!sHtml.includes('cancelLock') && !sHtml.includes('DB.setLock(ME.sid, 0'), '学生端无解除锁定入口');
    let lockCalls = [];
    sw.DB.ok = () => true;
    sw.DB.setLock = (sid, reason) => { lockCalls.push([sid, reason]); return Promise.resolve(true); };
    sw.ME = { sid: '2401_001', name: '张三', cls: '2401班', paceExempt: true, cheatFlag: false, rapidFlag: false, lockFlag: false, fastSec: 6 };
    sw.S = { kind: 'practice', pkMode: false, units: [], idx: 0 };
    sw.CHEAT.lastAt = sw.cheatNow() - 150;
    ok(sw.cheatTouchAnswer() === false && !sw.ME.lockFlag, '相邻作答间隔 150ms 不触发锁定');
    sw.CHEAT.lastAt = sw.cheatNow() - 50;
    ok(sw.cheatTouchAnswer() === true && sw.ME.lockFlag === true, '间隔 50ms（<0.1 秒）连续答两题自动锁定');
    await new Promise(r => setTimeout(r, 20));
    ok(lockCalls.length === 1 && lockCalls[0][0] === '2401_001' && lockCalls[0][1].includes('0.1 秒'), '自动锁定写入云端并带原因', lockCalls);
    ok(sw.ME.lockReason.includes('0.1 秒'), '本地记录锁定原因');
    ok(sw.meFlagged() === true, '系统锁定计入 meFlagged');
    ok(sw.paceOn() === true, '系统锁定后即便 paceExempt 也强制倒计时');
    ok(sw.cheatTouchAnswer() === false, '已锁定后不重复上报');
    ok(sHtml.includes("ME.lockFlag = !!(hit && hit.lock_flag)"), '登录时从名单读取锁定状态');
    ok(sHtml.includes('if (e.repeat) return;'), '键盘长按连发不计入连续作答');

    console.log('\n===== RESULT:', pass, 'passed,', fail, 'failed =====');
    if (fail) process.exitCode = 1;
  } catch (e) { console.log('EXCEPTION', e.stack || e); process.exitCode = 1; }
})();
