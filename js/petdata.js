/* =============================================================================
   宠物成长系统 · 常量目录与纯函数（学生端 / 教师端共用）
   决策来源：grill-me 六轮确认。
   经验 = 答对题数为主（每题+1），PK 另给少量；积分可消费；亲密度靠摸头/喂食。
   v2：10 级前快后慢，满级 1500 题。
   ========================================================================== */
var PET_DATA_VERSION = 2;

/* 10 级累计经验门槛（经验≈累计答对题数），增量递增 = 前快后慢 */
var PET_LEVEL_EXP = [0, 40, 110, 210, 340, 500, 690, 910, 1160, 1500];
var PET_LEVEL_NAMES = ['幼崽', '稚子', '少年', '青锐', '健硕', '英姿', '骁勇', '睿智', '王者', '传说'];
var PET_LEVEL_EMOJI = ['🐣', '🌱', '⭐', '💫', '💪', '🎖️', '⚔️', '🛡️', '👑', '🏆'];
/* 兼容旧引用 */
var PET_STAGES = PET_LEVEL_NAMES;
var PET_STAGE_EMOJI = PET_LEVEL_EMOJI;

/* 图片形态映射：Lv1-2幼年 / Lv3-5成长 / Lv6-10成年（Lv9-10前端加光环） */
function petArtStage(lv) {
  lv = lv || 0;
  if (lv <= 1) return 0;      /* baby */
  if (lv <= 4) return 1;      /* grow */
  return 2;                   /* adult */
}

var PET_SPECIES = [
  { id: 'cat',    name: '小猫', emoji: '🐱' },
  { id: 'dog',    name: '小狗', emoji: '🐶' },
  { id: 'rabbit', name: '小兔', emoji: '🐰' },
  { id: 'dragon', name: '小龙', emoji: '🐉' }
];

/* 商店：食物现在加亲密度，不加经验；积分消耗不变 */
var PET_FOODS = [
  { id: 'snack',  name: '小食', emoji: '🍎', price: 5,  affection: 5 },
  { id: 'cookie', name: '零食', emoji: '🍪', price: 15, affection: 15 },
  { id: 'feast',  name: '大餐', emoji: '🍖', price: 30, affection: 30 }
];

/* 互动：点宠物摸头，每日累计上限 5 点亲密度（服务端 pet_apply 同步限制） */
var PET_PAT_DAILY_MAX = 5;

/* 亲密度分阶段解锁的动作（0-100，每20一档） */
var PET_AFFECTION_ACTS = [
  { at: 0,   name: '普通',   emoji: '🐾', line: '你好呀！' },
  { at: 20,  name: '蹭手',   emoji: '🤗', line: '嘿嘿，再摸摸～' },
  { at: 40,  name: '打呼噜', emoji: '😽', line: '呼噜呼噜…好舒服' },
  { at: 60,  name: '翻肚皮', emoji: '🙈', line: '肚皮给你看！' },
  { at: 80,  name: '撒娇',   emoji: '🥰', line: '最喜欢你啦！' },
  { at: 100, name: '最佳搭档', emoji: '💞', line: '我们是最好的搭档！' }
];
var PET_MAX_AFFECTION = 100;

/* 里程碑（累计答对题数） */
var PET_MILESTONES = [100, 300, 500, 800, 1200];
var PET_DAILY_GOAL = 20;       /* 每日答对目标 */
var PET_DAILY_BONUS = 10;      /* 达标奖励积分 */

/* 成就徽章目录（纯展示，持有状态存 pets.badges） */
var PET_BADGES = [
  { code: 'M100',   name: '百题初成', emoji: '💯', desc: '累计答对 100 道题' },
  { code: 'M300',   name: '三百里程', emoji: '🎯', desc: '累计答对 300 道题' },
  { code: 'M500',   name: '半程达人', emoji: '🏅', desc: '累计答对 500 道题' },
  { code: 'M800',   name: '八百征程', emoji: '🥇', desc: '累计答对 800 道题' },
  { code: 'M1200',  name: '千题王者', emoji: '👑', desc: '累计答对 1200 道题' },
  { code: 'GRADUATE', name: '传说毕业', emoji: '🎓', desc: '宠物达到 Lv10 传说' },
  { code: 'BUDDY',  name: '最佳搭档', emoji: '💞', desc: '亲密度达到 100' },
  { code: 'PK3',    name: '三连胜',   emoji: '⚔️', desc: 'PK 三连胜' },
  { code: 'CHECKIN7', name: '七日坚持', emoji: '🔥', desc: '连续打卡 7 天' }
];

/* 场景化台词（音乐点缀，不打断答题） */
var PET_LINES = {
  login:    ['今天也要元气满满哦！', '准备好练耳了吗？♪', '我在这儿等你好久啦～', '新的音符，新的开始！'],
  ok:       ['答对啦，真棒！', '这个节拍你抓住了！♪', '漂亮！继续加油～', '好耳力！👏'],
  wrong:    ['没关系，再想想～', '这首有点难呢，我们再来！', '别灰心，错一次记住一辈子♪', '慢慢来，我陪着你'],
  combo3:   ['三连对！状态来了！', '连续三题，节奏感满分♪', '势不可挡！'],
  combo5:   ['五连对！你是音乐小天才！', '太强啦，五连击！🎵', '这波操作我给满分！'],
  combo10:  ['十连对！！传说中的绝对音感？！', '十连击！我要为你鼓掌！👏', '你就是今天的音符之王♪'],
  levelup:  ['我又变强啦！', '升级！新形态get✓', '谢谢你的陪伴，我长大啦！'],
  pet:      ['好舒服呀～', '嘿嘿，最喜欢摸头了', '再摸一下嘛～'],
  eat:      ['真好吃！谢谢你！', '吃饱饱，有力气啦♪', '这个味道我喜欢！'],
  daily:    ['今天的20题目标达成！你真棒！', '完成每日目标，我们去看星星吧♪', '今日任务完成，明天见！'],
  full:     ['我们走到传说啦！谢谢你一路陪伴！', '满级啦！这是我们的故事♪']
};

/* PK 公共题：从题库中挑选 8 个稳定的单题 qid */
var PK_PUBLIC_QIDS = ['Q00001', 'Q00002', 'Q00003', 'Q00004', 'Q00005', 'Q00008', 'Q00013', 'Q00018'];
var PK_OWN_COUNT = 7;
var PK_PUBLIC_COUNT = 8;
var PK_TOTAL = 15;
var PK_PER_Q = 10;
var PK_LIMIT_SEC = 480;

/* 奖励口径：经验统一每题+1（严格≈答对题数）；积分按行为类型 */
function rewardFor(kind, count) {
  count = count || 1;
  var perCoin = 1;
  if (kind === 'wrong') perCoin = 3;       /* 错题攻克积分3倍，经验仍1倍 */
  else if (kind === 'paper') perCoin = 1;
  else if (kind === 'pk') return { exp: 0, coins: 0 };  /* PK 由结算 RPC 一次性发 */
  return { exp: count, coins: perCoin * count };
}

/* 经验 -> 等级索引 0..9 */
function stageFor(exp) {
  exp = exp || 0;
  for (var i = PET_LEVEL_EXP.length - 1; i >= 0; i--) {
    if (exp >= PET_LEVEL_EXP[i]) return i;
  }
  return 0;
}
/* 本级起点 / 下一级门槛 */
function levelBounds(lv) {
  lv = lv || 0;
  var cur = PET_LEVEL_EXP[lv] || 0;
  var next = PET_LEVEL_EXP[lv + 1];
  return { cur: cur, next: next || null };
}

/* 本地日期 YYYY-MM-DD（避开 UTC 时区偏差） */
function localDate(d) {
  d = d || new Date();
  var p = function (n) { return ('0' + n).slice(-2); };
  return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}
function prevDate(dateStr) {
  var d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() - 1);
  return localDate(d);
}

/* 打卡连续天数计算 */
function checkinCalc(last, days, today) {
  today = today || localDate();
  if (last === today) return { changed: false, days: days || 0 };
  if (last === prevDate(today)) return { changed: true, days: (days || 0) + 1 };
  return { changed: true, days: 1 };
}

/* 亲密度 -> 当前解锁动作索引 */
function affectionAct(aff) {
  aff = aff || 0;
  var idx = 0;
  for (var i = 0; i < PET_AFFECTION_ACTS.length; i++) {
    if (aff >= PET_AFFECTION_ACTS[i].at) idx = i;
  }
  return idx;
}

/* 徽章判定：输入 pets 快照，返回本次应解锁的 code 列表 */
function evalBadgeCodes(pet) {
  var got = [], c = pet.correct_total || 0, lv = stageFor(pet.exp || 0);
  PET_MILESTONES.forEach(function (m) {
    if (c >= m) got.push('M' + m);
  });
  if (lv >= PET_LEVEL_EXP.length - 1) got.push('GRADUATE');
  if ((pet.affection || 0) >= PET_MAX_AFFECTION) got.push('BUDDY');
  if ((pet.pk_streak || 0) >= 3) got.push('PK3');
  if ((pet.checkin_days || 0) >= 7) got.push('CHECKIN7');
  return got;
}

/* 胜负奖励经验（积分另按胜负给） */
function pkReward(result) {
  if (result === 'win') return 5;
  if (result === 'lose') return 2;
  return 3;
}
/* 胜负奖励积分 */
function pkCoin(result) {
  if (result === 'win') return 30;
  if (result === 'lose') return 10;
  return 20;
}

/* 台词抽取 */
function petLine(scene, seed) {
  var arr = PET_LINES[scene] || PET_LINES.ok;
  var n = arr.length || 1;
  var i = (typeof seed === 'number' ? seed : Math.floor(Math.random() * 1000)) % n;
  return arr[i];
}

if (typeof window !== 'undefined') {
  window.PET_DATA_VERSION = PET_DATA_VERSION;
  window.PET_LEVEL_EXP = PET_LEVEL_EXP;
  window.PET_LEVEL_NAMES = PET_LEVEL_NAMES;
  window.PET_LEVEL_EMOJI = PET_LEVEL_EMOJI;
  window.PET_STAGES = PET_STAGES;
  window.PET_STAGE_EMOJI = PET_STAGE_EMOJI;
  window.petArtStage = petArtStage;
  window.PET_SPECIES = PET_SPECIES;
  window.PET_FOODS = PET_FOODS;
  window.PET_PAT_DAILY_MAX = PET_PAT_DAILY_MAX;
  window.PET_AFFECTION_ACTS = PET_AFFECTION_ACTS;
  window.PET_MAX_AFFECTION = PET_MAX_AFFECTION;
  window.PET_MILESTONES = PET_MILESTONES;
  window.PET_DAILY_GOAL = PET_DAILY_GOAL;
  window.PET_DAILY_BONUS = PET_DAILY_BONUS;
  window.PET_BADGES = PET_BADGES;
  window.PET_LINES = PET_LINES;
  window.PK_PUBLIC_QIDS = PK_PUBLIC_QIDS;
  window.PK_OWN_COUNT = PK_OWN_COUNT;
  window.PK_PUBLIC_COUNT = PK_PUBLIC_COUNT;
  window.PK_TOTAL = PK_TOTAL;
  window.PK_PER_Q = PK_PER_Q;
  window.PK_LIMIT_SEC = PK_LIMIT_SEC;
  window.rewardFor = rewardFor;
  window.stageFor = stageFor;
  window.levelBounds = levelBounds;
  window.localDate = localDate;
  window.prevDate = prevDate;
  window.checkinCalc = checkinCalc;
  window.affectionAct = affectionAct;
  window.evalBadgeCodes = evalBadgeCodes;
  window.pkReward = pkReward;
  window.pkCoin = pkCoin;
  window.petLine = petLine;
}
