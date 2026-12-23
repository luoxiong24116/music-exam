/* =============================================================================
   PK · 好友对战（学生端）v4 · 抢答模式
   依赖：cloud.js / petdata.js / student.html 提供的全局函数与状态
   规则：
   - 门槛：累计答题（与主页「总合格率」同一份 records 口径）满 500 题即可开战
   - 无正确率限制：任何正确率的同学都可以互相约战/应战
   - 额度：自由练习交卷满 2 轮 → 解锁 1 次 PK；发起对战时消耗 1 点额度
   - 对战：双方 100 血；⚡抢答模式——双方同时作答，无需等回合；
           答对 → 对手 -10 血；答错 → 自己 -10 血；血量归零即结束
   - 统计：对战作答由服务端结算时写入 records / 宠物累计，和外面口径一致
   - 奖励：胜 +10 经验 / 败 +3 / 平 +5（由服务端结算时发放）
   - 互动：抢答命中/失误、对手作答、连击均有宠物动作+气泡；另有
           加油/挑衅/转圈/防御 4 个互动按钮（纯表演，不影响血量与胜负）
   ========================================================================== */
window.PK_MIN_TOTAL = 500;         /* 开启 PK 的累计答题门槛 */
window.PK = (function () {
  var PK_MIN_TOTAL = window.PK_MIN_TOTAL || 500;
  var pollTimer = null;
  var watchingCid = '';      /* 当前对局 */
  var mySide = 'a';          /* 我在对局中的方位 */
  var lastActionAt = 0;      /* 服务端最后行动时间（用于超时判断） */
  var timeoutAsked = false;
  var PK_TIMEOUT_MS = 8 * 60 * 1000;   /* 超时判定：8 分钟双方都无动作 */
  var curQid = '', curU = null, curQ = null;
  var answering = false;     /* 正在提交/展示本题反馈 */
  var usedQids = {};         /* 本局已答过的 qid（避免重复出题） */
  var battleState = null;
  var settledShown = false;
  var streak = 0;            /* 本次抢答连续答对计数 */
  var idleTick = 0;          /* 轮询节拍（随机互动台词） */

  function me() { return window.ME || { sid: '', name: '', cls: '' }; }
  function byId(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
  function fmtT(ts) { try { var d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate() + ' ' + d.getHours() + ':' + ('0' + d.getMinutes()).slice(-2); } catch (e) { return ''; } }
  function inverse(r) { return r === 'win' ? 'lose' : r === 'lose' ? 'win' : 'draw'; }

  /* ---------- 宠物互动动作 / 台词 / 气泡 ---------- */
  var BATTLE_LINES = {
    myOpen: ['抢答开始！看我速度！', '准备好了，先下手为强！', '手速与实力，我都要赢！'],
    oppOpen: ['放马过来吧！', '我可不会让着你！', '看谁先答对！'],
    meOk: ['抢到了！', '答对啦！', '漂亮！'],
    meWrong: ['啊…手滑了', '这题有点难', '下次一定抢到！'],
    meCombo: ['手感来了！', '再来再来！', '这就是节奏！'],
    meComboHot: ['无人能挡！！', '状态拉满！', '继续连击！'],
    oppHurt: ['哎呀！', '好痛！', '这题失手了…'],
    oppLaugh: ['嘿嘿～', '抢不过我吧！', '再接再厉！'],
    oppAttack: ['抢到啦！', '答对了，接招！', '这就是手速！'],
    oppMiss: ['啊…又错了', '失误失误', '别得意太早！'],
    oppTaunted: ['哼！别得意！', '你等着！', '可恶～'],
    cheer: ['加油！加油！', '冲呀——！', '胜利属于我们！'],
    taunt: ['有本事再来一题！', '哼哼，怕了吧～', '看招！'],
    spin: ['转个圈圈给你看～', '风火轮启动！', '转呀转～'],
    guard: ['铁壁防御！', '打不到我～', '稳住，我们能赢！'],
    meIdle: ['稳住，下一题一定抢到！', '专注专注！', '别慌，按节奏来～'],
    oppIdle: ['你在犹豫什么？', '我等你哦～', '手速呢？']
  };
  var ANIM_CLASSES = ['attack', 'hurt', 'taunt', 'cheer', 'spin', 'guard', 'laugh', 'sad', 'combo'];
  function pickLine(a) { return a[Math.floor(Math.random() * a.length)]; }
  function hasCls(el, c) {
    if (!el) return false;
    if (el.classList && typeof el.classList.contains === 'function') return el.classList.contains(c);
    return (' ' + (el.className || '') + ' ').indexOf(' ' + c + ' ') >= 0;
  }
  function hasAnim(el) {
    if (!el) return false;
    for (var i = 0; i < ANIM_CLASSES.length; i++) if (hasCls(el, ANIM_CLASSES[i])) return true;
    return false;
  }
  function say(side, text) {
    var el = byId(side === 'me' ? 'btlMeSay' : 'btlOppSay');
    if (!el || !text) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(el._sayT);
    el._sayT = setTimeout(function () { el.classList.remove('show'); }, 1700);
  }
  function setAnim(side, cls, ms) {
    var el = byId(side === 'me' ? 'btlMePet' : 'btlOppPet');
    if (!el) return;
    ANIM_CLASSES.forEach(function (c) { if (c !== cls) el.classList.remove(c); });
    el.classList.remove('ready');
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el._animT);
    el._animT = setTimeout(function () {
      el.classList.remove(cls);
      if (battleState && !battleState.settled) el.classList.add('ready');
    }, ms || 650);
  }
  function clearPetAnim() {
    ['btlMePet', 'btlOppPet'].forEach(function (id) {
      var el = byId(id); if (!el) return;
      ANIM_CLASSES.forEach(function (c) { el.classList.remove(c); });
      clearTimeout(el._animT);
    });
  }

  /* ---------- 统计（与主页「总合格率」同口径：按 records 累计） ---------- */
  function rateOf(t, c) {
    t = Number(t) || 0; c = Number(c) || 0;
    if (t <= 0) return null;
    return Math.round(Math.min(c, t) / t * 100);
  }
  function statMap(rows) {
    var m = {};
    (rows || []).forEach(function (r) {
      if (!r || !r.sid) return;
      var t = Number(r.total) || 0, c = Number(r.correct) || 0;
      if (t <= 0) return;
      if (!m[r.sid]) m[r.sid] = { t: 0, c: 0 };
      m[r.sid].t += t;
      m[r.sid].c += Math.max(0, Math.min(c, t));
    });
    return m;
  }
  function statOf(m, sid) { return (m && m[sid]) || { t: 0, c: 0 }; }
  /* 累计作答是否满 500 题（PK 准入门槛） */
  function totalDone(st) { return ((st && st.t) || 0) >= PK_MIN_TOTAL; }

  /* ---------- 抽题 ---------- */
  function shuffle(a) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }
  /* 从自己错题中打乱取 N 个 qid；不足则用公共题库补足。
     只取单题（single）且不带音频（au）的题，跳过听辨题组（battle 场景无音频播放器） */
  function ownWrongQids(n) {
    var pool = [];
    try {
      var units = window.wrongUnits ? window.wrongUnits() : [];
      units.forEach(function (u) {
        if (!u || u.type !== 'single') return;   /* 只取单题，排除听辨题组 */
        if (u.au && (u.au.file || u.au.song)) return;  /* 排除带音频的单题 */
        if (window.qids) pool = pool.concat(window.qids(u));
      });
    } catch (e) {}
    pool = shuffle(pool).filter(function (x, i, a) { return a.indexOf(x) === i; });
    pool = pool.filter(function (q) { return window.PK_PUBLIC_QIDS.indexOf(q) < 0; });
    return pool.slice(0, n);
  }
  function allBankQids() {
    var bank = [];
    if (window.QMAP) {
      Object.keys(QMAP).forEach(function (k) {
        var u = QMAP[k] && QMAP[k].unit;
        if (!u) return;
        /* 只取纯文本单题：排除听辨题组（group）与任何带音频（au）的题 */
        if (u.type !== 'single') return;
        if (u.au && (u.au.file || u.au.song)) return;
        if (window.PK_PUBLIC_QIDS.indexOf(k) >= 0) return;
        bank.push(k);
      });
    }
    return bank;
  }
  /* 生成对局题库：7 自己错题 + 8 公共题；错题不足时从题库单题补足 */
  function buildQids() {
    var own = ownWrongQids(window.PK_OWN_COUNT);
    if (own.length < window.PK_OWN_COUNT) {
      var bank = shuffle(allBankQids());
      for (var i = 0; own.length < window.PK_OWN_COUNT && i < bank.length; i++) {
        if (own.indexOf(bank[i]) < 0) own.push(bank[i]);
      }
    }
    var pub = window.PK_PUBLIC_QIDS.slice(0, window.PK_PUBLIC_COUNT);
    var all = own.concat(pub).filter(function (x, i, a) { return a.indexOf(x) === i; });
    return all;
  }
  /* 按 qid 取单个 unit（用于抢答逐题渲染） */
  function unitByQid(qid) {
    var hit = window.QMAP && QMAP[qid];
    if (!hit) return null;
    if (hit.unit.type === 'group') {
      var q = cloneQ(hit.unit.qs[hit.qi], hit.qi);
      return { type: 'single', id: qid, bk: hit.unit.bk || '', maxPlay: 0, kp: hit.unit.kp || [], q: q };
    }
    return { type: 'single', id: hit.unit.id, bk: hit.unit.bk || '', maxPlay: 0, kp: hit.unit.kp || [], q: cloneQ(hit.unit.q, 0) };
  }
  function cloneQ(q, i) {
    var c = {};
    for (var k in q) if (Object.prototype.hasOwnProperty.call(q, k)) c[k] = q[k];
    c._i = i;
    return c;
  }

  /* ---------- 宠物图标 ---------- */
  function speciesEmoji(species) {
    var list = window.PET_SPECIES || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === species) return list[i].emoji;
    return '🐱';
  }

  /* ---------- 大厅 ---------- */
  function lobby() {
    show('pk');
    var box = byId('pkBox');
    if (!box) return;
    if (!DB.ok()) { box.innerHTML = '<div class="empty">PK 需要联网，请检查网络后重试。</div>'; return; }
    box.innerHTML = '<div class="empty">正在加载本班同学与挑战…</div>';
    Promise.all([
      DB.students(me().cls),
      DB.inbox(me().sid, me().cls),
      DB.myActive(me().sid),
      DB.pet(me().sid),
      DB.recordsAll({ cls: me().cls })
    ]).then(function (r) {
      var students = r[0] || [], inbox = r[1] || [], active = r[2] || [], myPet = r[3], rows = r[4] || [];
      var sm = statMap(rows);
      var mySt = statOf(sm, me().sid);
      var myTotal = mySt.t, myRate = rateOf(mySt.t, mySt.c);
      var myQuota = myPet ? (myPet.pk_quota || 0) : 0;
      var myRounds = myPet ? (myPet.practice_rounds || 0) : 0;
      var gateOk = totalDone(mySt);                  /* 累计答题满 500 才能 PK */
      var nextQuotaAt = myRounds % 2 === 0 ? 2 : 1;  /* 距下一次解锁还差几轮 */

      var invites = inbox.filter(function (c) { return c.status === 'invited'; });
      var playing = inbox.filter(function (c) { return c.status === 'playing'; })
        .concat(active.filter(function (c) { return c.status === 'playing'; }));
      var done = inbox.filter(function (c) { return c.status === 'finished'; })
        .concat(active.filter(function (c) { return c.status === 'finished'; }));

      var html = '';
      /* 我的 PK 状态卡片 */
      html += '<div class="pk-status">'
        + '<div class="row"><span>累计答题</span><b>' + myTotal + ' / ' + PK_MIN_TOTAL + ' 题' + (gateOk ? ' ✅' : ' 🔒') + '</b></div>'
        + '<div class="row"><span>我的总合格率</span><b>' + (myRate == null ? '暂无记录' : myRate + '%') + '</b></div>'
        + '<div class="row"><span>可发起 PK 次数</span><b>' + myQuota + '</b></div>'
        + '<div class="row"><span>自由练习轮数</span><b>' + myRounds + ' 轮</b></div>'
        + (gateOk ? ''
          : '<p class="pk-gate">🔒 累计答满 ' + PK_MIN_TOTAL + ' 题才能开启 PK，还差 <b>' + (PK_MIN_TOTAL - myTotal) + '</b> 题。继续练习吧！</p>')
        + '<p class="muted">规则：累计答题满 ' + PK_MIN_TOTAL + ' 题即可开战，不限制正确率；⚡抢答模式——双方同时作答，'
        + '答对让对手 -10 血，答错自己 -10 血，先打空对手血量者胜；每完成 2 轮自由练习解锁 1 次 PK'
        + (myQuota < 1 ? '（再练 ' + nextQuotaAt + ' 轮即可解锁）' : '') + '。</p>'
        + '</div>';

      html += '<div class="sec-t">📥 收到的挑战（' + invites.length + '）</div>';
      html += invites.length ? invites.map(function (c) {
        var oppSt = statOf(sm, c.challenger_sid);
        var oppOk = totalDone(oppSt);
        var canAccept = gateOk && oppOk;
        var why = !gateOk ? '答题未满' + PK_MIN_TOTAL : (!oppOk ? '对方答题未满' + PK_MIN_TOTAL : '');
        return '<div class="item"><div class="tt"><b>' + esc(c.challenger_name || '同学') + '</b>'
          + '<span>邀请你 PK · ' + fmtT(c.created_at)
          + (why ? ' · ⚠️ ' + why : '') + '</span></div>'
          + '<button class="btn sm" onclick="PK.reject(\'' + c.cid + '\')">拒绝</button>'
          + (canAccept
            ? '<button class="btn pri sm" onclick="PK.accept(\'' + c.cid + '\')">应战</button>'
            : '<button class="btn sm" disabled title="' + why + '">应战🔒</button>')
          + '</div>';
      }).join('') : '<p class="muted">暂无挑战</p>';

      html += '<div class="sec-t" style="margin-top:16px">⚔️ 进行中（' + playing.length + '）</div>';
      html += playing.length ? playing.map(function (c) {
        var isMine = c.challenger_sid === me().sid;
        var opp = isMine ? c.opponent_name : c.challenger_name;
        return '<div class="item"><div class="tt"><b>vs ' + esc(opp || '同学') + '</b>'
          + '<span>' + statusText(c) + '</span></div>'
          + '<button class="btn pri sm" onclick="PK.enter(\'' + c.cid + '\',\'' + (isMine ? 'a' : 'b') + '\')">进入对战</button></div>';
      }).join('') : '<p class="muted">暂无进行中的对战</p>';

      html += '<div class="sec-t" style="margin-top:16px">📨 发起挑战（本班同学）</div>';
      var others = students.filter(function (s) { return s.sid !== me().sid; });
      html += others.length ? '<div class="list">' + others.map(function (s) {
        var st = statOf(sm, s.sid);
        var or = rateOf(st.t, st.c);
        var oppOk = totalDone(st);
        var canInvite = gateOk && oppOk && myQuota >= 1;
        var why = !gateOk ? '答题未满' + PK_MIN_TOTAL : (!oppOk ? '对方答题未满' + PK_MIN_TOTAL
          : (myQuota < 1 ? '无PK次数' : ''));
        return '<div class="item"><div class="tt"><b>' + esc(s.name) + '</b>'
          + '<span>' + esc(s.cls) + ' · 答题 ' + st.t + ' · 合格率 ' + (or == null ? '—' : or + '%')
          + (why ? '（' + why + '）' : '') + '</span></div>'
          + (canInvite
            ? '<button class="btn sm" onclick="PK.invite(\'' + esc(s.sid) + '\',\'' + esc(s.name) + '\')">邀请</button>'
            : '<button class="btn sm" disabled title="' + why + '">邀请🔒</button>')
          + '</div>';
      }).join('') + '</div>' : '<p class="muted">本班暂无其他同学</p>';

      if (done.length) {
        html += '<div class="sec-t" style="margin-top:16px">✅ 最近战绩</div>' + done.slice(0, 10).map(function (c) {
          var mine = c.challenger_sid === me().sid ? c.result
            : (c.opponent_sid === me().sid ? inverse(c.result) : '');
          return '<div class="item"><div class="tt"><b>' + esc((c.challenger_sid === me().sid ? c.opponent_name : c.challenger_name) || '同学')
            + '</b><span>' + (mine === 'win' ? '🎉 胜' : mine === 'lose' ? '惜败' : '平局') + '</span></div></div>';
        }).join('');
      }
      box.innerHTML = html;
    }).catch(function () { box.innerHTML = '<div class="err">加载失败，<a href="javascript:PK.lobby()">重试</a></div>'; });
  }

  function statusText(c) {
    if (c.status === 'finished') return '已结束';
    if (c.status === 'invited') return '待应战';
    return '抢答中 · 血 ' + (c.hp_a || 0) + ':' + (c.hp_b || 0);
  }

  /* ---------- 发起 / 应战 / 拒绝 ---------- */
  function invite(opSid, opName) {
    if (!DB.ok()) { Pet.toast('PK 需要联网'); return; }
    Promise.all([
      DB.pet(me().sid),
      DB.recordsAll({ sid: me().sid }),
      DB.recordsAll({ sid: opSid })
    ]).then(function (r) {
      var mp = r[0];
      var mineSt = statOf(statMap(r[1]), me().sid);
      var oppSt = statOf(statMap(r[2]), opSid);
      if (!totalDone(mineSt)) {
        Pet.toast('累计答满 ' + PK_MIN_TOTAL + ' 题才能开启 PK，你还差 ' + (PK_MIN_TOTAL - mineSt.t) + ' 题');
        return;
      }
      var myQuota = mp ? (mp.pk_quota || 0) : 0;
      if (myQuota < 1) { Pet.toast('PK 次数不足，先完成 2 轮自由练习解锁吧'); return; }
      if (!totalDone(oppSt)) {
        Pet.toast('对方累计答题未满 ' + PK_MIN_TOTAL + ' 题，暂不能对战');
        return;
      }
      var mine = buildQids();
      var cid = 'C' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      DB.createChallenge({
        cid: cid, cls: me().cls,
        challenger_sid: me().sid, challenger_name: me().name,
        opponent_sid: opSid, opponent_name: opName,
        status: 'invited', public_qids: window.PK_PUBLIC_QIDS.slice(0, window.PK_PUBLIC_COUNT),
        qs_a: mine, qs_b: [], ans_a: [], ans_b: [],
        correct_a: 0, correct_b: 0, score_a: 0, score_b: 0,
        hp_a: 100, hp_b: 100, turn: 'a',
        settled: false, result: ''
      }).then(function (created) {
        if (!created) { Pet.toast('发起失败，请重试'); return; }
        DB.consumePkQuota(me().sid).then(function () {
          Pet.toast('已向 ' + opName + ' 发起挑战（消耗 1 次 PK 机会）');
          lobby();
        });
      });
    });
  }
  function accept(cid) {
    if (!DB.ok()) { Pet.toast('PK 需要联网'); return; }
    DB.challenge(cid).then(function (c) {
      if (!c) { Pet.toast('挑战不存在'); return; }
      Promise.all([
        DB.recordsAll({ sid: me().sid }),
        DB.recordsAll({ sid: c.challenger_sid })
      ]).then(function (r) {
        var mineSt = statOf(statMap(r[0]), me().sid);
        var oppSt = statOf(statMap(r[1]), c.challenger_sid);
        if (!totalDone(mineSt)) {
          Pet.toast('累计答满 ' + PK_MIN_TOTAL + ' 题才能应战，你还差 ' + (PK_MIN_TOTAL - mineSt.t) + ' 题');
          return;
        }
        if (!totalDone(oppSt)) {
          Pet.toast('对方累计答题未满 ' + PK_MIN_TOTAL + ' 题，不能应战');
          return;
        }
        var mine = buildQids();
        DB.acceptChallenge(cid, mine).then(function (ok) {
          Pet.toast(ok ? '已应战，进入抢答对战！' : '应战失败，请重试');
          if (ok) enter(cid, 'b'); else lobby();
        });
      });
    });
  }
  function reject(cid) {
    DB.rejectChallenge(cid).then(function () { Pet.toast('已拒绝'); lobby(); });
  }

  /* ---------- 进入对战场景 ---------- */
  function enter(cid, side) {
    DB.challenge(cid).then(function (c) {
      if (!c) { Pet.toast('对战不存在'); return; }
      if (c.status !== 'playing') {
        if (c.status === 'invited') { Pet.toast('对方尚未应战'); return; }
        if (c.status === 'finished' && c.settled) { showResult(c, side); return; }
        Pet.toast('对战状态异常'); return;
      }
      watchingCid = cid;
      mySide = side;
      settledShown = false;
      timeoutAsked = false;
      curQid = ''; curU = null; curQ = null; answering = false;
      usedQids = {};
      streak = 0; idleTick = 0;
      battleState = c;
      var isA = side === 'a';
      var oppName = isA ? c.opponent_name : c.challenger_name;

      /* 初始化战斗场景 UI */
      byId('btlMeName').textContent = me().name || '我';
      byId('btlOppName').textContent = oppName || '同学';
      byId('btlMePetName').textContent = (me().name || '我') + '的宠物';
      byId('btlOppPetName').textContent = (oppName || '同学') + '的宠物';

      /* 宠物物种 + 等级（头像/血条栏 + 大立绘） */
      Promise.all([DB.pet(me().sid), DB.pet(isA ? c.opponent_sid : c.challenger_sid)]).then(function (r) {
        var mp = r[0], op = r[1];
        var meEmoji = speciesEmoji(mp ? mp.species : '');
        var opEmoji = speciesEmoji(op ? op.species : '');
        byId('btlMeSprite').textContent = meEmoji;
        byId('btlOppSprite').textContent = opEmoji;
        byId('btlMeAvatar').textContent = meEmoji;
        byId('btlOppAvatar').textContent = opEmoji;
        var meStage = mp ? (mp.stage || 0) : 0, opStage = op ? (op.stage || 0) : 0;
        byId('btlMeLv').textContent = 'Lv.' + (meStage + 1);
        byId('btlOppLv').textContent = 'Lv.' + (opStage + 1);
      });

      show('battle');
      paintBattle(c, side);
      startPoll();
      askQuestion();
      setTimeout(function () { if (battleState && !battleState.settled && watchingCid === cid) say('me', pickLine(BATTLE_LINES.myOpen)); }, 320);
      setTimeout(function () { if (battleState && !battleState.settled && watchingCid === cid) say('opp', pickLine(BATTLE_LINES.oppOpen)); }, 1200);
    });
  }

  /* ---------- 战斗场景渲染（仅血条/状态；不重绘题目） ---------- */
  function paintBattle(c, side) {
    var isA = side === 'a';
    var myHp = isA ? c.hp_a : c.hp_b;
    var oppHp = isA ? c.hp_b : c.hp_a;
    myHp = Math.max(0, myHp || 0);
    oppHp = Math.max(0, oppHp || 0);

    /* 血条 */
    var meBar = byId('btlMeHp'), oppBar = byId('btlOppHp');
    if (meBar) { meBar.style.width = myHp + '%'; meBar.className = myHp <= 30 ? 'low' : ''; }
    if (oppBar) { oppBar.style.width = oppHp + '%'; oppBar.className = oppHp <= 30 ? 'low' : ''; }
    byId('btlMeHpNum').textContent = myHp + ' / 100';
    byId('btlOppHpNum').textContent = oppHp + ' / 100';

    var myC = isA ? c.correct_a : c.correct_b;
    var oppC = isA ? c.correct_b : c.correct_a;
    var turnEl = byId('btlTurn');
    var msgEl = byId('btlMsg');
    if (c.settled) {
      if (turnEl) {
        turnEl.className = 'battle-turn';
        turnEl.innerHTML = '<span class="turn-pill">对战已结束</span>';
      }
      if (msgEl) msgEl.innerHTML = '对战已结束，正在结算…';
    } else {
      if (turnEl) {
        turnEl.className = 'battle-turn mine';
        turnEl.innerHTML = '<span class="turn-pill">⚡ 抢答中！答对让对手 -10 血</span>';
      }
      if (msgEl) msgEl.innerHTML = '双方同时作答 · 答错自己 -10 血 · 我方答对 <b>' + (myC || 0) + '</b> 题，对手答对 <b>' + (oppC || 0) + '</b> 题';
    }

    /* 宠物状态：待命呼吸动画；结算时清掉所有临时动作，不打断抢答/互动动作 */
    var mePet = byId('btlMePet'), oppPet = byId('btlOppPet');
    if (mePet) {
      if (c.settled) { mePet.classList.remove('ready'); clearPetAnim(); }
      else if (!hasAnim(mePet)) mePet.classList.add('ready');
    }
    if (oppPet) {
      if (c.settled) { oppPet.classList.remove('ready'); clearPetAnim(); }
      else if (!hasAnim(oppPet)) oppPet.classList.add('ready');
    }
  }

  /* ---------- 抢答出题 ---------- */
  function nextQid() {
    if (!battleState) return '';
    var myQs = (mySide === 'a' ? battleState.qs_a : battleState.qs_b) || [];
    if (!myQs.length) myQs = (window.PK_PUBLIC_QIDS || []).slice();
    for (var i = 0; i < myQs.length; i++) {
      if (!usedQids[myQs[i]]) return myQs[i];
    }
    usedQids = {};   /* 池内用完则重置 */
    return myQs[0] || '';
  }
  function askQuestion() {
    if (!battleState || battleState.settled) return;
    var qBox = byId('btlQuestion');
    if (!qBox) return;
    var qid = nextQid();
    if (!qid) { qBox.innerHTML = '<div class="battle-hint">题目准备中…</div>'; return; }
    var u = unitByQid(qid);
    if (!u) { qBox.innerHTML = '<div class="battle-hint">题目加载失败，请稍后…</div>'; return; }
    usedQids[qid] = 1;
    curQid = qid; curU = u; curQ = u.q;
    var q = u.q;
    var skillHtml = (q.op || []).map(function (t, i) {
      var img = q.imgs && q.imgs[i];
      return '<button class="battle-skill" data-i="' + i + '">'
        + '<span class="k">' + 'ABCD'[i] + '</span>'
        + (img ? '<img loading="lazy" src="' + esc(encodeURI(img)) + '" alt="' + esc(t) + '">'
              : '<span class="txt">' + esc(t) + '</span>')
        + '</button>';
    }).join('');
    var scoreHtml = '';
    if (q.score && window.svgFor) {
      var a = window.svgFor(q.score), b = q.score2 ? window.svgFor(q.score2) : '';
      if (a) scoreHtml = '<div class="scorebox">' + a + (b ? ('<div class="scorelb" style="margin-top:10px">低声部</div><div class="scorebox">' + b + '</div>') : '') + '</div>';
    }
    var tn = (window.typeName ? window.typeName(q.t) : '单选题');
    var hasImg = !!(q.imgs && q.imgs.length);
    qBox.innerHTML = '<div class="card"><div class="sq">'
      + '<div class="sq-h">' + esc(tn) + ' · ⚡ 抢答出招</div>'
      + '<div class="qtext">' + esc(q.q) + '</div>'
      + scoreHtml
      + '<div class="skillbar' + (hasImg ? '' : (q.op && q.op.length === 2 ? ' one' : '')) + '">' + skillHtml + '</div>'
      + '<div id="btlExp"></div>'
      + '</div></div>';
    Array.prototype.forEach.call(qBox.querySelectorAll('.battle-skill'), function (btn) {
      btn.onclick = function () {
        var i = parseInt(btn.getAttribute('data-i'), 10);
        answer(qid, u, q, i);
      };
    });
  }

  /* 答题：判定对错 → 上报服务端（抢答模式随时可答） */
  function answer(qid, u, q, pick) {
    if (answering || !battleState || battleState.settled) return;
    if (qid !== curQid) return;
    answering = true;
    var ok = (pick === q.an);
    var qBox = byId('btlQuestion');
    if (qBox) {
      Array.prototype.forEach.call(qBox.querySelectorAll('.battle-skill'), function (b) {
        var i = parseInt(b.getAttribute('data-i'), 10);
        b.disabled = true;
        if (i === q.an) b.classList.add('right');
        else if (i === pick) b.classList.add('wrong');
      });
      var exp = qBox.querySelector('#btlExp');
      if (exp) {
        var right = (q.op || [])[q.an] || '';
        exp.innerHTML = '<div class="battle-exp ' + (ok ? 'ok' : 'no') + '">'
          + (ok ? '⚡ 抢答命中！对方 -10 血' : '✗ 抢答落空，自己 -10 血')
          + '　正确答案：' + esc(right) + (q.ex ? '<br>' + esc(q.ex) : '') + '</div>';
      }
    }
    fx(ok);
    if (ok) {
      streak++;
      attackOpp();
      say('me', pickLine(streak >= 3 ? BATTLE_LINES.meComboHot : (streak >= 2 ? BATTLE_LINES.meCombo : BATTLE_LINES.meOk)));
      if (streak >= 2) {
        setAnim('me', 'combo', 750);
        var fxEl = byId('btlFx'); if (fxEl) fxEl.textContent = '🔥×' + streak;
      }
    } else {
      streak = 0;
      hurtSelf();
      say('me', pickLine(BATTLE_LINES.meWrong));
    }

    DB.challengeTurn(watchingCid, mySide, ok, qid).then(function (c) {
      if (!c) { answering = false; Pet.toast('提交失败，请重试'); return; }
      battleState = c;
      if (c.settled) { paintBattle(c, mySide); stopPoll(); showResult(c, mySide); return; }
      paintBattle(c, mySide);
      setTimeout(function () {
        answering = false; curQid = ''; curU = null; curQ = null;
        if (battleState && !battleState.settled) askQuestion();
      }, 900);
    }).catch(function () {
      answering = false;
      Pet.toast('网络异常，请重试');
    });
  }

  /* 战斗特效 */
  function fx(ok) {
    var el = byId('btlFx');
    if (!el) return;
    el.textContent = ok ? '💥' : '💔';
    el.className = 'battle-fx show';
    setTimeout(function () { el.className = 'battle-fx'; }, 900);
  }
  function attackOpp() {
    setAnim('me', 'attack', 560);
    setAnim('opp', 'hurt', 600);
    say('opp', pickLine(BATTLE_LINES.oppHurt));
  }
  function hurtSelf() {
    setAnim('me', 'hurt', 600);
    setAnim('opp', 'laugh', 560);
    say('opp', pickLine(BATTLE_LINES.oppLaugh));
  }

  /* 互动动作：纯表演，不影响血量与胜负 */
  function act(name) {
    if (!battleState || battleState.settled) return;
    var ms = { cheer: 700, taunt: 700, spin: 900, guard: 700 }[name];
    if (!ms) return;
    setAnim('me', name, ms);
    say('me', pickLine(BATTLE_LINES[name] || ['交给我吧！']));
    if (name === 'taunt') {
      setAnim('opp', 'sad', 650);
      say('opp', pickLine(BATTLE_LINES.oppTaunted));
    }
  }

  /* ---------- 轮询对手状态 ---------- */
  function startPoll() {
    stopPoll();
    pollTimer = setInterval(function () {
      if (!watchingCid || !DB.ok()) return;
      DB.challenge(watchingCid).then(function (c) {
        if (!c) return;
        if (c.settled) { battleState = c; stopPoll(); showResult(c, mySide); return; }
        var prev = battleState;
        var isA2 = mySide === 'a';
        var myHpNow = isA2 ? (c.hp_a || 0) : (c.hp_b || 0);
        var oppHpNow = isA2 ? (c.hp_b || 0) : (c.hp_a || 0);
        var myHpPrev = prev && !prev.settled ? (isA2 ? (prev.hp_a || 0) : (prev.hp_b || 0)) : myHpNow;
        var oppHpPrev = prev && !prev.settled ? (isA2 ? (prev.hp_b || 0) : (prev.hp_a || 0)) : oppHpNow;
        battleState = c;
        /* 对手作答反馈：我方掉血=对手抢答命中；对手掉血=对手答错 */
        if (myHpNow < myHpPrev) {
          setAnim('opp', 'attack', 520); setAnim('me', 'hurt', 560);
          say('opp', pickLine(BATTLE_LINES.oppAttack));
        } else if (oppHpNow < oppHpPrev) {
          setAnim('opp', 'hurt', 560);
          say('opp', pickLine(BATTLE_LINES.oppMiss));
        }
        idleTick++;
        if (idleTick % 6 === 0 && !hasAnim(byId('btlMePet')) && !hasAnim(byId('btlOppPet')) && Math.random() < 0.65) {
          if (Math.random() < 0.5) say('me', pickLine(BATTLE_LINES.meIdle));
          else say('opp', pickLine(BATTLE_LINES.oppIdle));
        }
        if (c.last_action_at) {
          try { lastActionAt = new Date(c.last_action_at).getTime(); } catch (e) {}
        }
        paintBattle(c, mySide);
        /* 双方都超过 8 分钟没有动作 → 服务端按血量/答对数判定超时 */
        if (lastActionAt && (Date.now() - lastActionAt) >= PK_TIMEOUT_MS && !timeoutAsked) {
          timeoutAsked = true;
          DB.challengeTimeout(watchingCid).then(function (cc) {
            if (cc && cc.settled) { stopPoll(); showResult(cc, mySide); }
          }).catch(function () {});
        }
      }).catch(function () {});
    }, 3000);
  }
  function stopPoll() {
    if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    clearPetAnim();
    ['btlMeSay', 'btlOppSay'].forEach(function (id) {
      var el = byId(id); if (el) { el.classList.remove('show'); clearTimeout(el._sayT); }
    });
    lastActionAt = 0; timeoutAsked = false;
  }

  /* ---------- 结算 ---------- */
  function showResult(c, side) {
    if (settledShown) return;
    settledShown = true;
    var isA = side === 'a';
    var mine = isA ? c.result : inverse(c.result);
    var myHp = isA ? c.hp_a : c.hp_b;
    var oppHp = isA ? c.hp_b : c.hp_a;
    var myCorrect = isA ? c.correct_a : c.correct_b;
    var oppCorrect = isA ? c.correct_b : c.correct_a;
    var myAns = (isA ? c.ans_a : c.ans_b) || [];
    var myTotal = myAns.length;

    if (byId('rsTitle')) byId('rsTitle').textContent = mine === 'win' ? '🎉 PK 胜利！' : (mine === 'lose' ? 'PK 结束 · 惜败' : 'PK 结束 · 平局');
    if (byId('rsSub')) byId('rsSub').textContent = '你剩余血量 ' + (myHp || 0) + '，对手 ' + (oppHp || 0)
      + '　你答对 ' + myCorrect + ' 题，对手答对 ' + oppCorrect + ' 题';
    if (byId('rsPetGain')) byId('rsPetGain').textContent = '🐾 本次获得 +' + pkReward(mine) + ' 经验';
    if (byId('rsOk')) byId('rsOk').textContent = myCorrect + ' / ' + myTotal;
    if (byId('rsRate')) byId('rsRate').textContent = myTotal ? (Math.round(myCorrect / myTotal * 100) + '%') : '—';
    if (byId('rsScore')) byId('rsScore').textContent = (myHp || 0) + ' 血';
    if (byId('rsUsed')) byId('rsUsed').textContent = '抢答';
    if (byId('rsWeak')) byId('rsWeak').innerHTML = '<span class="badge g">好友PK 作答已计入累计答题与总合格率</span>';

    /* 刷新宠物快照与总合格率（PK 记录已由服务端落库） */
    if (DB.ok() && window.Pet) {
      DB.pet(me().sid).then(function (p) {
        if (p && window.Pet.get) {
          var st = window.Pet.get();
          if (st) { ['exp','coins','affection','stage','correct_total','total_answered','pk_win','pk_lose','pk_draw','pk_streak','badges'].forEach(function (k) { if (p[k] !== undefined) st[k] = p[k]; }); }
        }
        Pet.refresh();
        Pet.evalBadges();
      });
    }
    if (window.PassRate) PassRate.refresh(me().sid);
    show('result');
  }
  function pkReward(r) { return r === 'win' ? 10 : r === 'lose' ? 3 : 5; }

  return {
    lobby: lobby, invite: invite, accept: accept, reject: reject, enter: enter,
    stopPoll: stopPoll, startPoll: startPoll, act: act
  };
})();
