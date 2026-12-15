/* Pet 纯函数桩测试：node tools/test-pet.js */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = path.join(__dirname, '..');

let pass = 0, fail = 0;
function eq(actual, expected, label) {
  if (JSON.stringify(actual) === JSON.stringify(expected)) { pass++; console.log('  ✓', label); }
  else { fail++; console.log('  ✗', label, '实际', JSON.stringify(actual), '期望', JSON.stringify(expected)); }
}
function ok(cond, label) { eq(!!cond, true, label); }

const ctx = { window: undefined, console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(ROOT, 'js/petdata.js'), 'utf8'), ctx);

console.log('== 10 级门槛 stageFor（前快后慢，满级1500）==');
eq(ctx.PET_LEVEL_EXP, [0,40,110,210,340,500,690,910,1160,1500], '门槛数组');
eq(ctx.stageFor(0), 0, 'exp=0 Lv1幼崽');
eq(ctx.stageFor(39), 0, 'exp=39 仍Lv1');
eq(ctx.stageFor(40), 1, 'exp=40 Lv2稚子（边界）');
eq(ctx.stageFor(109), 1, 'exp=109 Lv2');
eq(ctx.stageFor(110), 2, 'exp=110 Lv3少年');
eq(ctx.stageFor(500), 5, 'exp=500 Lv6英姿');
eq(ctx.stageFor(1160), 8, 'exp=1160 Lv9王者');
eq(ctx.stageFor(1499), 8, 'exp=1499 仍Lv9');
eq(ctx.stageFor(1500), 9, 'exp=1500 Lv10传说（满级）');
eq(ctx.stageFor(99999), 9, 'exp超大 封顶Lv10');

console.log('== 每级增量递增（前快后慢）==');
let incs = ctx.PET_LEVEL_EXP.slice(1).map((v,i)=>v-ctx.PET_LEVEL_EXP[i]);
let strictlyIncreasing = incs.every((v,i)=> i===0 || v>incs[i-1]);
ok(strictlyIncreasing, '增量严格递增: ' + incs.join(','));
eq(ctx.PET_LEVEL_EXP[9], 1500, '满级正好1500题');

console.log('== 形态映射 petArtStage ==');
eq(ctx.petArtStage(0), 0, 'Lv1用幼年图');
eq(ctx.petArtStage(1), 0, 'Lv2用幼年图');
eq(ctx.petArtStage(2), 1, 'Lv3用成长期图');
eq(ctx.petArtStage(4), 1, 'Lv5用成长期图');
eq(ctx.petArtStage(5), 2, 'Lv6用成年图');
eq(ctx.petArtStage(9), 2, 'Lv10用成年图+光环');

console.log('== 奖励 rewardFor（经验恒1倍，积分错题3倍）==');
eq(ctx.rewardFor('normal', 1), { exp: 1, coins: 1 }, '普通答对 +1经验/+1积分');
eq(ctx.rewardFor('wrong', 1), { exp: 1, coins: 3 }, '错题答对 +1经验/+3积分');
eq(ctx.rewardFor('wrong', 2), { exp: 2, coins: 6 }, '错题2题 +2经验/+6积分');
eq(ctx.rewardFor('paper', 1), { exp: 1, coins: 1 }, '模考每题 +1/+1');
eq(ctx.rewardFor('pk', 1), { exp: 0, coins: 0 }, 'PK 不走每题奖励（防双计）');

console.log('== 打卡 checkinCalc ==');
eq(ctx.checkinCalc('', 0, '2026-11-22'), { changed: true, days: 1 }, '首次打卡 ->1');
eq(ctx.checkinCalc('2026-11-21', 3, '2026-11-22'), { changed: true, days: 4 }, '昨天连续 ->+1');
eq(ctx.checkinCalc('2026-11-22', 5, '2026-11-22'), { changed: false, days: 5 }, '今天已打卡 ->不变');
eq(ctx.checkinCalc('2026-11-18', 7, '2026-11-22'), { changed: true, days: 1 }, '断签 ->重置1');

console.log('== 亲密度 affectionAct ==');
eq(ctx.affectionAct(0), 0, '0 普通');
eq(ctx.affectionAct(19), 0, '19 仍普通');
eq(ctx.affectionAct(20), 1, '20 蹭手');
eq(ctx.affectionAct(60), 3, '60 翻肚皮');
eq(ctx.affectionAct(100), 5, '100 最佳搭档');
eq(ctx.affectionAct(999), 5, '超上限封顶');

console.log('== 徽章 evalBadgeCodes（5里程碑+毕业+搭档+PK3+打卡）==');
eq(ctx.evalBadgeCodes({ exp: 1500, correct_total: 1200, affection: 100, pk_streak: 3, checkin_days: 7 }),
  ['M100','M300','M500','M800','M1200','GRADUATE','BUDDY','PK3','CHECKIN7'], '全达成9徽章');
eq(ctx.evalBadgeCodes({ exp: 10, correct_total: 5, affection: 3, pk_streak: 0, checkin_days: 1 }), [], '未达成无徽章');
eq(ctx.evalBadgeCodes({ exp: 200, correct_total: 300 }),
  ['M100','M300'], '300题解锁前两里程碑');

console.log('== PK 胜负奖励（经验5/2/3，积分30/10/20）==');
eq(ctx.pkReward('win'), 5, '胜 +5经验');
eq(ctx.pkReward('lose'), 2, '负 +2经验');
eq(ctx.pkReward('draw'), 3, '平 +3经验');
eq(ctx.pkCoin('win'), 30, '胜 +30积分');
eq(ctx.pkCoin('lose'), 10, '负 +10积分');
eq(ctx.pkCoin('draw'), 20, '平 +20积分');

console.log('== 台词抽取 petLine ==');
ok(ctx.petLine('ok', 0).length > 0, '答对台词非空');
ok(ctx.petLine('combo10', 0).indexOf('十连') >= 0, '十连击台词含"十连"');
ok(ctx.PET_LINES.login.length >= 2, '登录台词多条');

console.log('== 常量合理性 ==');
eq(ctx.PET_LEVEL_NAMES.length, 10, '10个等级称号');
eq(ctx.PET_BADGES.length, 9, '9个徽章');
eq(ctx.PET_FOODS.length, 3, '3档食物');
ok(ctx.PET_FOODS.every(f => f.affection > 0 && !f.exp), '食物只加亲密度不加经验');
eq(ctx.PET_DAILY_GOAL, 20, '每日20题');
eq(ctx.PET_DAILY_BONUS, 10, '达标+10积分');

console.log('== 公共题 ID 与题库一致性 ==');
const qsrc = fs.readFileSync(path.join(ROOT, 'js/qbank.js'), 'utf8');
const QM = qsrc.match(/var QBANK = (\[[\s\S]*?\]);\s*$/m);
const Q = JSON.parse(QM[1]);
const ids = new Set(Q.map(q => q.id));
ctx.PK_PUBLIC_QIDS.forEach(qid => ok(ids.has(qid), '公共题 ' + qid + ' 存在于题库'));
eq(ctx.PK_PUBLIC_QIDS.length, ctx.PK_PUBLIC_COUNT, '公共题数量');
eq(ctx.PK_OWN_COUNT + ctx.PK_PUBLIC_COUNT, ctx.PK_TOTAL, '错题+公共=总题数');

console.log('\n结果: ' + pass + ' 通过 / ' + fail + ' 失败');
process.exit(fail ? 1 : 0);
